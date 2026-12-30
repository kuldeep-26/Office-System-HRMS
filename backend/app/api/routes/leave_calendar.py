from datetime import date, datetime, timezone
from decimal import Decimal
from hashlib import sha256
from typing import Literal
from zoneinfo import ZoneInfo

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.api.routes.attendance_reports import organization, report
from app.api.routes.organization_settings import require_org_admin
from app.api.routes.leave_balance_transactions import get_leave_balance_transaction_service
from app.db.dependencies import get_database
from app.services.calendar_rules import credit, rollover, payout, value
from app.services.leave_balance_service import LeaveBalanceService
from app.services.holiday_service import HolidayService

router = APIRouter(prefix="/leave-calendar", tags=["Leave planning"])


def check(user, permission):
    if permission not in user["permissions"]:
        raise HTTPException(403, "Missing permission " + permission)


def local_day(org):
    return datetime.now(ZoneInfo(org["timezone"])).date()


@router.get("")
async def calendar(year: int | None = Query(None, ge=2000, le=2100),
                   user=Depends(require_org_admin), db=Depends(get_database)):
    check(user, "holiday:read")
    check(user, "leave_balance:read")
    org = await organization(db, user)
    today = local_day(org)
    year = year or today.year
    q = {"organization_id": org["_id"]}
    items = await db.holidays.find({**q, "holiday_date": {
        "$gte": f"{year}-01-01", "$lte": f"{year}-12-31"}}).sort("holiday_date", 1).to_list(length=None)
    branches = await db.branches.find(q).sort("branch_name", 1).to_list(length=None)
    types = await db.leave_types.find({**q, "status": "active"}).sort("leave_name", 1).to_list(length=None)
    return dict(year=year, today=today, holidays=[HolidayService._serialize(h) for h in items],
                branches=[dict(id=str(b["_id"]), name=b["branch_name"], active=b["status"]=="active") for b in branches],
                types=[dict(id=str(t["_id"]), name=t["leave_name"]) for t in types],
                payroll="payroll:manage" in user["permissions"])


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    code: str = Field(min_length=1, max_length=60)
    leave_type: str = Field(pattern="^[a-fA-F0-9]{24}$")
    action: Literal["balance", "monthly", "carry", "comp", "cash"]
    day: date | None = None
    days: Decimal = Field(default=Decimal(0), ge=0, le=365, decimal_places=2)
    rate: Decimal = Field(default=Decimal(0), ge=0, le=99999999, decimal_places=2)
    reference: str = Field(default="", max_length=40, pattern="^[a-zA-Z0-9_-]*$")
    confirm: str | None = None


@router.post("/review")
async def review(body: Action, user=Depends(require_org_admin), db=Depends(get_database),
                 ledger=Depends(get_leave_balance_transaction_service)):
    check(user, "leave_balance:read")
    org = await organization(db, user)
    today = local_day(org)
    q = {"organization_id": org["_id"]}
    person = await db.employees.find_one({**q, "employee_code": body.code, "status": "active"})
    if not person:
        raise HTTPException(404, "Active employee code not found")
    key = {**q, "employee_id": person["_id"], "leave_type_id": ObjectId(body.leave_type)}
    bal = await db.leave_balances.find_one({**key, "year": today.year})
    info = dict(employee_id=str(person["_id"]), name=person["full_name"], year=today.year)
    if not bal:
        return {**info, "initialize": True}
    fields = ("available_balance", "pending", "used", "accrued", "carry_forward", "adjusted")
    info.update({k: str(value(bal[k])) for k in fields})
    if body.action == "balance":
        return info
    check(user, "leave_balance:transaction_create")
    policy = await db.leave_policies.find_one({**q, "_id": bal["policy_id"],
        "leave_type_id": key["leave_type_id"], "status": "active"})
    if not policy:
        raise HTTPException(409, "No active linked policy")
    if (LeaveBalanceService._to_date(policy["effective_from"]) > today or
        (policy.get("effective_to") and LeaveBalanceService._to_date(policy["effective_to"]) < today)):
        raise HTTPException(409, "Policy is outside its effective dates")
    prior = None
    direction = None
    available = value(bal["available_balance"])
    try:
        if body.action == "monthly":
            target = LeaveBalanceService._calculate_initial_accrual(
                policy, date.fromisoformat(person["joining_date"]), today.year, today)
            days = credit(bal, policy, target)
            kind, reason = "credit", f"Monthly credit through {today:%Y-%m}"
            token = f"month:{bal['_id']}:{today:%Y-%m}"
        elif body.action == "carry":
            prior = await db.leave_balances.find_one({**key, "year": today.year-1})
            days = rollover(bal, policy, prior)
            kind, reason = "carry_forward", f"Carry from closed year {today.year-1}"
            token = f"carry:{bal['_id']}"
        elif body.action == "comp":
            if not body.day or body.day.year != today.year or body.day > today or body.days not in (Decimal("0.5"), 1):
                raise ValueError("Choose a worked day this year and 0.5 or 1 day")
            rows = await report(db, org, body.day, body.day, person["_id"])
            if not rows or rows[0]["status"] not in ("Holiday worked", "Weekly off worked") or not rows[0]["worked"]:
                raise ValueError("No eligible completed holiday or weekly-off shift")
            if datetime.fromisoformat(rows[0]["last"]) >= datetime.now(timezone.utc):
                raise ValueError("Checkout must be in the past")
            if await db.payroll_runs.find_one({**q, "attendance_ot_keys": f"{person['_id']}/{body.day}"}):
                raise ValueError("Overtime already posted for this date")
            days = body.days
            kind, direction = "adjustment", "credit"
            reason = f"Compensatory leave for {body.day} ({rows[0]['worked']} min)"
            token = f"comp:{person['_id']}:{body.day}"
        else:
            check(user, "payroll:manage")
            if len(body.reference) < 3:
                raise ValueError("Enter an approved payout reference")
            days = body.days
            total = payout(days, body.rate, available)
            if total <= 0:
                raise ValueError("Payout rounds to zero")
            kind = "debit"
            reason = f"Encashment {body.reference.upper()} at {body.rate} per day, total {total}. External settlement"
            token = f"cash:{person['_id']}:{body.reference.upper()}"
        if days <= 0:
            raise ValueError("No credit due under this policy")
        after = available + (-days if kind == "debit" else days)
        if kind != "debit" and after + value(bal["pending"]) > value(policy["max_balance"]):
            raise ValueError("Credit would exceed the policy maximum")
        if await db.leave_balance_transactions.find_one({**q, "idempotency_key": token}):
            raise ValueError("Already recorded. Review transaction history.")
        preview = sha256(f"{bal['_id']}|{info}|{reason}|{days}|{after}|{token}".encode()).hexdigest()
        if body.confirm is None:
            return {**info, "preview": preview, "reason": reason, "days": str(days), "after": str(after)}
        if body.confirm != preview:
            raise ValueError("Preview changed. Review again.")

        async def guard(session, employee, current, active_policy):
            if current != bal or employee != person or active_policy != policy:
                raise ValueError("Balance, policy or employee changed. Review again.")
            if prior and await db.leave_balances.find_one(
                    {**key, "year": today.year-1}, session=session) != prior:
                raise ValueError("Previous balance changed. Review again.")

        await ledger.create_transaction(str(org["_id"]), user, dict(
            employee_id=person["_id"], leave_type_id=key["leave_type_id"], year=today.year,
            transaction_type=kind, adjustment_direction=direction, amount=days, reason=reason,
            reference_type="manual", idempotency_key=token), guard=guard)
        return {"posted": True, "after": str(after)}
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
