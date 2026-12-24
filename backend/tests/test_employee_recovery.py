import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from bson import ObjectId
from fastapi import HTTPException

from app.api.routes import passwords as p

ORG = ObjectId()
ROLE = ObjectId()
CURRENT = {"organization_id": str(ORG), "role_names": ["hr_manager"]}

def database(rows, role=True):
    cursor = SimpleNamespace(to_list=AsyncMock(return_value=rows))
    return SimpleNamespace(
        roles=SimpleNamespace(find_one=AsyncMock(return_value={"_id": ROLE} if role else None)),
        employees=SimpleNamespace(aggregate=AsyncMock(return_value=cursor)),
    )

def test_lookup_rejects_employee_or_manager():
    for roles in (["employee"], ["manager"], ["super_admin"], []):
        db = database([])
        with pytest.raises(HTTPException) as result:
            asyncio.run(p.search_employee_recovery_accounts(
                p.EmployeeRecoverySearch(), {**CURRENT, "role_names": roles}, db))
        assert result.value.status_code == 403
        db.roles.find_one.assert_not_called()
        db.employees.aggregate.assert_not_called()

def test_lookup_scope_projection_and_search():
    employee_id = str(ObjectId())
    row = {"id": employee_id, "employee_code": "EMP004", "full_name": "Test Employee",
           "email": "test@example.com", "password_hash": "not-returned"}
    db = database([row, row])
    result = asyncio.run(p.search_employee_recovery_accounts(
        p.EmployeeRecoverySearch(search="test+.*", skip=20, limit=1), CURRENT, db))
    pipeline = db.employees.aggregate.call_args.args[0]
    assert pipeline[0]["$match"]["organization_id"] == ORG
    assert pipeline[0]["$match"]["status"] == "active"
    account_match = pipeline[1]["$lookup"]["pipeline"][0]["$match"]
    assert account_match["organization_id"] == ORG
    assert account_match["role_ids"] == [ROLE]
    assert account_match["status"] == "active"
    assert {"$eq": ["$employee_id", "$$employee_id"]} in account_match["$expr"]["$and"]
    assert {"$eq": ["$_id", "$$linked_id"]} in account_match["$expr"]["$and"]
    assert pipeline[1]["$lookup"]["pipeline"][1] == {"$project": {"_id": 0, "email": 1}}
    search = pipeline[3]["$match"]["$or"]
    assert search[2]["account.email"]["$regex"] == r"test\+\.\*"
    assert {"$skip": 20} in pipeline and {"$limit": 2} in pipeline
    assert result == {"items": [{k: row[k] for k in ("id", "employee_code", "full_name", "email")}], "has_more": True}

def test_missing_employee_role_returns_empty():
    db = database([], role=False)
    assert asyncio.run(p.search_employee_recovery_accounts(p.EmployeeRecoverySearch(), CURRENT, db)) == {
        "items": [], "has_more": False,
    }
    db.employees.aggregate.assert_not_called()

def test_lookup_empty_page():
    db = database([])
    assert asyncio.run(p.search_employee_recovery_accounts(p.EmployeeRecoverySearch(), CURRENT, db)) == {
        "items": [], "has_more": False,
    }
