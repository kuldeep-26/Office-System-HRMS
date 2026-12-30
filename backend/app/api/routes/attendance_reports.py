from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from bson import ObjectId
from bson.decimal128 import Decimal128
from pymongo.errors import DuplicateKeyError
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from app.api.routes.organization_settings import require_org_admin
from app.db.dependencies import get_database
from app.services.calendar_rules import mark_holiday
from app.services.attendance_rules import Rules, amount, summarize

router = APIRouter(prefix="/attendance-reports", tags=["Attendance automation"])


async def organization(db, user):
    org = await db.organizations.find_one(
        {"_id": ObjectId(user["organization_id"]), "status": "active"},
        {"timezone": 1, "attendance_rules": 1})
    if not org:
        raise HTTPException(404, "Active organization unavailable")
    try:
        ZoneInfo(org["timezone"])
    except (KeyError, TypeError, ValueError, ZoneInfoNotFoundError):
        raise HTTPException(409, "Invalid organization timezone") from None
    return org


def policy(org):
    return Rules.model_validate(org.get("attendance_rules") or {}).model_dump()


@router.get("/rules")
async def get_rules(user=Depends(require_org_admin), db=Depends(get_database)):
    org = await organization(db, user)
    today = datetime.now(ZoneInfo(org["timezone"])).date()
    return {"rules": policy(org), "timezone": org["timezone"], "today": today.isoformat(),
            "can_pay": "payroll:manage" in user["permissions"]}


@router.put("/rules")
async def save_rules(body: Rules, user=Depends(require_org_admin), db=Depends(get_database)):
    org = await organization(db, user)
    result = await db.organizations.update_one(
        {"_id": org["_id"], "status": "active"},
        {"$set": {"attendance_rules": body.model_dump(), "attendance_rules_by": user["id"],
                  "updated_at": datetime.now(timezone.utc)}})
    if not result.matched_count:
        raise HTTPException(409, "Organization unavailable")
    return body


async def report(db, org, start, end, employee=None):
    if not 0 <= (end-start).days <= 30 or start.year < 1900 or end.year > 9900:
        raise HTTPException(422, "Choose a date range of 1 to 31 days")
    oid = org["_id"]
    # Pad for changes of timezone, night shifts, corrections and neighbouring sessions.
    query = {"organization_id": oid, "event_time": {
        "$gte": datetime.combine(start-timedelta(days=3), time.min, timezone.utc),
        "$lt": datetime.combine(end+timedelta(days=4), time.min, timezone.utc)}}
    if employee:
        query["employee_id"] = employee
    cursor = await db.attendance_records.aggregate([
        {"$match": query},
        {"$lookup": {"from": "attendance_corrections", "localField": "_id",
                     "foreignField": "original_event_id",
                     "pipeline": [{"$match": {"organization_id": oid, "status": "applied"}},
                                  {"$project": {"_id": 1}}], "as": "replaced"}},
        {"$match": {"replaced": []}},
        {"$project": {"employee_id": 1, "session_id": 1, "event_type": 1,
                      "event_time": 1, "shift": 1}}, {"$limit": 25001}])
    events = await cursor.to_list(length=25001)
    if len(events) > 25000:
        raise HTTPException(422, "Too many events. Filter by employee code or shorten the period.")
    rows = summarize(events, org["timezone"], start.isoformat(), end.isoformat(), policy(org))
    ids = list({ObjectId(row["employee_id"]) for row in rows})
    staff = await db.employees.find(
        {"organization_id": oid, "_id": {"$in": ids}},
        {"full_name": 1, "employee_code": 1, "branch_id": 1}).to_list(length=None)
    holidays = await db.holidays.find({"organization_id": oid, "status": "active",
        "holiday_date": {"$gte": start.isoformat(), "$lte": end.isoformat()}}).to_list(length=None)
    dates = {h["holiday_date"]: h for h in holidays}
    people = {str(p["_id"]): p for p in staff}
    for row in rows:
        person = people.get(row["employee_id"], {})
        mark_holiday(row, dates.get(row["date"]), person)
        row.update(name=person.get("full_name") or "Employee", code=person.get("employee_code") or "")
    return sorted(rows, key=lambda x: (x["date"], x["code"]), reverse=True)


@router.get("")
async def read_report(start: date, end: date, code: str = Query("", max_length=30),
                      user=Depends(require_org_admin), db=Depends(get_database)):
    org = await organization(db, user)
    eid = None
    if code.strip():
        person = await db.employees.find_one(
            {"organization_id": org["_id"], "employee_code": code.strip()}, {"_id": 1})
        if not person:
            raise HTTPException(404, "Employee code not found. Check capitalization.")
        eid = person["_id"]
    return await report(db, org, start, end, eid)


class Review(BaseModel):
    model_config = ConfigDict(extra="forbid")
    payroll: str = Field(pattern=r"^PAY_[0-9]{3,19}$")
    employee: str = Field(pattern=r"^[a-fA-F0-9]{24}$")
    day: date
    rate: str = Field(pattern=r"^[0-9]{1,8}(?:\.[0-9]{1,2})?$")
    taxable: bool = Field(strict=True)
    minutes: int = Field(strict=True, ge=1, le=1440)
    confirm: str | None = None


@router.post("/overtime")
async def overtime(body: Review, user=Depends(require_org_admin), db=Depends(get_database)):
    if "payroll:manage" not in user["permissions"]:
        raise HTTPException(403, "Payroll permission required")
    org = await organization(db, user)
    oid, day = org["_id"], body.day.isoformat()
    run = await db.payroll_runs.find_one({"organization_id": oid, "public_code": body.payroll,
        "status": "draft", "period_start": {"$lte": day}, "period_end": {"$gte": day}})
    if not run:
        raise HTTPException(404, "Choose a draft payroll covering this date")
    matches = [(i, r) for i,r in enumerate(run.get("employee_results") or [])
               if str(r["employee_id"]) == body.employee]
    if len(matches) != 1:
        raise HTTPException(409, "Calculate draft payroll for this employee first")
    i, result = matches[0]
    rows = await report(db, org, body.day, body.day, ObjectId(body.employee))
    if len(rows) != 1 or rows[0]["overtime"] != body.minutes:
        raise HTTPException(409, "Attendance changed. Refresh the report.")
    if datetime.fromisoformat(rows[0]["last"]) >= datetime.now(timezone.utc):
        raise HTTPException(409, "Checkout must be in the past")
    if await db.leave_balance_transactions.find_one({"organization_id": oid,
            "idempotency_key": f"comp:{ObjectId(body.employee)}:{day}"}):
        raise HTTPException(409, "Compensatory leave already recorded for this date")
    token = body.employee + "/" + day
    if token in run.get("attendance_ot_keys", []):
        raise HTTPException(409, "Overtime already added for this employee and date")
    if await db.payroll_runs.find_one({"organization_id": oid, "attendance_ot_keys": token,
            "status": {"$exists": True}}, {"_id": 1}):
        raise HTTPException(409, "This date is already posted to another payroll")
    extra = amount(body.minutes, body.rate)
    if extra <= 0:
        raise HTTPException(422, "Enter a positive hourly rate")
    net = Decimal(str(result["net_pay"]))
    gross = Decimal(str(result["gross_pay"]))
    currency = result["currency"]
    summary = f"{body.payroll} · {day} · {rows[0]['code']} · {body.minutes} min at {body.rate}/h · {currency} +{extra} · net {net} → {net+extra} · taxable {body.taxable}"
    if body.confirm is None:
        return {"preview": summary}
    if body.confirm != summary:
        raise HTTPException(409, "Preview expired. Review the updated payroll.")
    key = f"employee_results.{i}."
    event = {"key": token, "by": user["id"], "at": datetime.now(timezone.utc),
             "minutes": body.minutes, "rate": body.rate, "amount": str(extra), "taxable": body.taxable}
    item = {"name": "Overtime " + day, "amount": Decimal128(extra),
            "component_type": "earning", "is_taxable": body.taxable, "attendance_key": token}
    try:
        changed = await db.payroll_runs.update_one(
            {"_id": run["_id"], "organization_id": oid, "status": "draft",
             "employee_results": run["employee_results"], "attendance_ot_keys": {"$ne": token}},
            {"$set": {key+"net_pay": Decimal128(net+extra), key+"gross_pay": Decimal128(gross+extra),
                      "updated_at": event["at"]},
             "$push": {key+"earnings": item, "attendance_ot_keys": token, "attendance_ot_log": event}})
    except DuplicateKeyError:
        raise HTTPException(409, "Overtime already posted in a payroll run") from None
    if not changed.matched_count:
        raise HTTPException(409, "Draft changed. Refresh before posting.")
    return {"message": "Overtime added to draft " + body.payroll}





@router.delete("/overtime/{payroll}/{employee}/{day}")
async def undo(payroll: str, employee: str, day: date, user=Depends(require_org_admin),
               db=Depends(get_database)):
    if "payroll:manage" not in user["permissions"]:
        raise HTTPException(403, "Payroll permission required")
    oid = ObjectId(user["organization_id"])
    token = employee + "/" + day.isoformat()
    query = {"organization_id": oid, "public_code": payroll, "status": "draft",
             "attendance_ot_keys": token}
    run = await db.payroll_runs.find_one(query)
    if not run:
        raise HTTPException(404, "No matching overtime entry in this draft")
    for i, result in enumerate(run["employee_results"]):
        if str(result["employee_id"]) != employee:
            continue
        parts = [x for x in result["earnings"] if x.get("attendance_key") == token]
        if len(parts) != 1:
            break
        value = Decimal(str(parts[0]["amount"]))
        key = f"employee_results.{i}."
        now = datetime.now(timezone.utc)
        changed = await db.payroll_runs.update_one(
            {**query, "_id": run["_id"], "employee_results": run["employee_results"]},
            {"$set": {key+field: Decimal128(Decimal(str(result[field])) - value)
                      for field in ("gross_pay", "net_pay")} | {"updated_at": now},
             "$pull": {"attendance_ot_keys": token, key+"earnings": {"attendance_key": token}},
             "$push": {"attendance_ot_log": {"undo": token, "at": now, "by": user["id"]}}})
        if changed.matched_count:
            return {"message": "Overtime removed from draft " + payroll}
        break
    raise HTTPException(409, "Draft changed. Review the payroll.")
