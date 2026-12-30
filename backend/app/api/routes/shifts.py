import re
from datetime import datetime, timezone
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError
from app.api.routes.organization_settings import require_org_admin
from app.core.public_codes import assign_code
from app.db.dependencies import get_database
from app.services.shift_service import ShiftInput

router = APIRouter(prefix="/shifts", tags=["Shift management"])
Kind = Literal["employees", "departments"]


class Change(ShiftInput):
    version: int = Field(ge=1)
    status: Literal["active", "inactive"]


class Assignment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str | None = Field(pattern=r"^SHF_[0-9]{3,19}$")
    previous: str | None = Field(pattern=r"^SHF_[0-9]{3,19}$")


def public(row):
    return {k: row[k] for k in (*ShiftInput.model_fields, "public_code", "status", "version")}


@router.get("")
async def list_shifts(user=Depends(require_org_admin), db=Depends(get_database)):
    oid = ObjectId(user["organization_id"])
    org = await db.organizations.find_one({"_id": oid, "status": "active"})
    if not org:
        raise HTTPException(404, "Organization unavailable")
    try:
        ZoneInfo(org["timezone"])
    except (KeyError, TypeError, ZoneInfoNotFoundError, ValueError):
        raise HTTPException(409, "Check the organization timezone and server timezone data") from None
    rows = await db.shifts.find({"organization_id": oid}).sort("name_key", 1).to_list(length=None)
    return {"timezone": org["timezone"], "working_days": org.get("working_days", []),
            "items": [public(row) for row in rows]}


@router.post("", status_code=201)
async def create_shift(body: ShiftInput, user=Depends(require_org_admin), db=Depends(get_database)):
    now = datetime.now(timezone.utc)
    row = {**body.model_dump(), "organization_id": ObjectId(user["organization_id"]),
           "status": "active", "name_key": body.name.casefold(), "version": 1,
           "created_at": now, "updated_at": now, "updated_by": user["id"]}
    await assign_code(db.shifts, row)
    try:
        await db.shifts.insert_one(row)
    except DuplicateKeyError:
        raise HTTPException(409, "Shift name or code already exists") from None
    return public(row)


@router.put("/{code}")
async def change_shift(code: str, body: Change, user=Depends(require_org_admin), db=Depends(get_database)):
    criteria = {"organization_id": ObjectId(user["organization_id"]),
                "public_code": code, "version": body.version}
    changes = {**body.model_dump(exclude={"version"}), "name_key": body.name.casefold(),
               "updated_at": datetime.now(timezone.utc), "updated_by": user["id"]}
    try:
        result = await db.shifts.update_one(criteria, {"$set": changes, "$inc": {"version": 1}})
    except DuplicateKeyError:
        raise HTTPException(409, "Shift name already exists") from None
    if result.matched_count != 1:
        raise HTTPException(409, "Shift changed or unavailable. Refresh before editing.")
    return {"public_code": code, "version": body.version + 1}


@router.get("/targets/{kind}")
async def targets(kind: Kind, search: str = Query("", max_length=100),
                  page: int = Query(1, ge=1, le=100000),
                  user=Depends(require_org_admin), db=Depends(get_database)):
    oid = ObjectId(user["organization_id"])
    employee = kind == "employees"
    name, code = ("full_name", "employee_code") if employee else ("department_name", "public_code")
    query = {"organization_id": oid, "status": "active"}
    if search.strip():
        pattern = {"$regex": re.escape(search.strip()), "$options": "i"}
        query["$or"] = [{name: pattern}, {code: pattern}]
    projection = {name: 1, code: 1, "department_id": 1, "assigned_shift_code": 1}
    rows = await db[kind].find(query, projection).sort([(code, 1), ("_id", 1)]).skip(
        (page - 1) * 20).limit(21).to_list(length=21)
    defaults = {}
    if employee:
        ids = [row["department_id"] for row in rows if row.get("department_id")]
        if ids:
            departments = await db.departments.find(
                {"organization_id": oid, "status": "active", "_id": {"$in": ids}},
                {"assigned_shift_code": 1}).to_list(length=len(ids))
            defaults = {row["_id"]: row.get("assigned_shift_code") for row in departments}
    return {"more": len(rows) > 20, "items": [
        {"id": str(row["_id"]), "name": row.get(name), "code": row.get(code),
         "direct": row.get("assigned_shift_code"),
         "inherited": defaults.get(row.get("department_id"))}
        for row in rows[:20]]}


@router.put("/targets/{kind}/{target_id}")
async def assign_shift(kind: Kind, target_id: str, body: Assignment,
                       user=Depends(require_org_admin), db=Depends(get_database)):
    oid = ObjectId(user["organization_id"])
    if not ObjectId.is_valid(target_id):
        raise HTTPException(404, "Invalid target")
    if body.code and not await db.shifts.find_one(
        {"organization_id": oid, "public_code": body.code, "status": "active"}, {"_id": 1}
    ):
        raise HTTPException(409, "Choose an active shift in this organization")
    query = {"organization_id": oid, "_id": ObjectId(target_id),
             "status": "active", "assigned_shift_code": body.previous}
    update = {"$set": {"assigned_shift_code": body.code, "updated_at": datetime.now(timezone.utc)}}
    result = await db[kind].update_one(query, update)
    if result.matched_count != 1:
        raise HTTPException(409, "Assignment changed or target unavailable. Refresh and retry.")
    return {"code": body.code}
