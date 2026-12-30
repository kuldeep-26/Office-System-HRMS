"""Human-readable references. ObjectIds remain the only foreign keys."""
import re
from bson import ObjectId
from pymongo import ReturnDocument

PREFIX = {
    "organizations": "ORG", "employees": "EMP", "departments": "DEPT", "shifts": "SHF",
    "branches": "BR", "designations": "DESG", "users": "USR",
    "attendance_records": "ATT", "attendance_corrections": "COR",
    "documents": "DOC", "holidays": "HOL", "leave_requests": "LV",
    "leave_policies": "LP", "leave_types": "LT", "leave_balances": "LB",
    "leave_balance_transactions": "LBT", "payroll_runs": "PAY",
    "salary_structures": "SAL", "projects": "PRJ", "tasks": "TSK",
    "notifications": "NTF", "platform_admins": "PAD",
}
GLOBAL = {"organizations", "platform_admins"}


def field_for(name):
    return {"organizations": "organization_code", "employees": "employee_code"}.get(name, "public_code")


def valid_org(value):
    return isinstance(value, str) and bool(re.fullmatch(r"(?:[0-9a-f]{24}|ORG_[0-9]{3,19})", value.strip(), re.I))


async def resolve_org(db, value):
    if not valid_org(value):
        return None
    value = value.strip()
    if ObjectId.is_valid(value):
        return ObjectId(value)
    row = await db.organizations.find_one({"organization_code": value.upper()}, {"_id": 1})
    return row["_id"] if row else None


async def setup_indexes(db):
    for name in PREFIX:
        if name == "employees":
            # Existing unique_employee_code_per_org already covers this field.
            continue
        field = field_for(name)
        keys = [] if name in GLOBAL else [("organization_id", 1)]
        await db[name].create_index(
            keys + [(field, 1)], unique=True, name="public_ref_v1",
            partialFilterExpression={field: {"$type": "string"}},
        )


def scope_for(name, doc):
    if name in GLOBAL:
        return {}
    if not isinstance(doc.get("organization_id"), ObjectId):
        raise ValueError(f"{name}: missing or invalid organization reference")
    return {"organization_id": doc["organization_id"]}


def sequence(name, scope, prefix):
    return f"{name}:{scope.get('organization_id', 'global')}:{prefix}"


async def assign_code(collection, doc, *, admin_role=None):
    name, db = collection.name, collection.database
    field = field_for(name)
    scope = scope_for(name, doc)
    prefix = PREFIX[name]
    if name == "users":
        if admin_role is None:
            role = await db.roles.find_one({"name": "org_admin", "scope": "organization", "is_system": True}, {"_id": 1})
            admin_role = role["_id"] if role else None
        if admin_role and admin_role in doc.get("role_ids", []):
            prefix = "ADM"
    key = sequence(name, scope, prefix)
    while True:
        counter = await db.public_code_counters.find_one_and_update(
            {"_id": key}, {"$inc": {"value": 1}}, upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        code = f"{prefix}_{counter['value']:03d}"
        if not await collection.find_one({**scope, field: code}, {"_id": 1}):
            doc[field] = code
            return code
