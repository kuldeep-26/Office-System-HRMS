import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock
from unittest.mock import Mock

import pytest
from bson import ObjectId
from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.testclient import TestClient
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError

from app.api.routes import passwords as p
from app.api.dependencies import permissions, platform_auth
from app.core import security

PASS = "a long unique passphrase"
OID, ORG = ObjectId(), ObjectId()
TOKEN = str(OID) + "." + "a" * 43
ACCOUNT = {"_id": OID, "organization_id": ORG, "status": "active",
           "email": "worker@example.com", "password_hash": "old_hash"}

def db_for(account=ACCOUNT, modified=1):
    return SimpleNamespace(
        users=SimpleNamespace(find_one=AsyncMock(return_value=account),
                              update_one=AsyncMock(return_value=SimpleNamespace(modified_count=modified))),
        organizations=SimpleNamespace(find_one=AsyncMock(return_value={"_id": ORG, "status": "active"})),
        platform_admins=SimpleNamespace(find_one=AsyncMock(return_value=account),
                                       update_one=AsyncMock(return_value=SimpleNamespace(modified_count=modified))),
    )

def test_invalid_confirmation():
    with pytest.raises(ValidationError):
        p.ResetRequest(token=TOKEN, new_password=PASS, confirm_password="another long password")

def test_public_validation_does_not_echo_secret():
    app = FastAPI()
    app.include_router(p.router)
    app.dependency_overrides[p.get_database] = lambda: db_for()
    response = TestClient(app).post("/password/reset", json={"token": "sensitive-input", "new_password": PASS, "confirm_password": "mismatch"})
    assert response.status_code == 422
    assert "sensitive-input" not in response.text and PASS not in response.text

def test_email_issuance_hash_and_cooldown(monkeypatch):
    db = db_for()
    mail = SimpleNamespace(RESET_PUBLIC_URL="https://hrms.example.com")
    sent = Mock()
    monkeypatch.setattr(p, "send_email", sent)
    asyncio.run(p.issue_reset(db, ACCOUNT, "organization", mail))
    query, update = db.users.update_one.call_args.args
    body = sent.call_args.args[-1]
    token = body.split("reset code into the employee app:\n", 1)[1].splitlines()[0]
    assert len(token) == 68 and p.digest(token) == update["$set"]["password_reset"]["digest"]
    assert token not in repr(update)
    assert "$or" in query
    assert "https://hrms.example.com/#password-reset=" in body

def test_reset_atomic_and_revokes(monkeypatch):
    db = db_for()
    monkeypatch.setattr(p, "hash_password", lambda _: "new_hash")
    payload = p.ResetRequest(token=TOKEN, new_password=PASS, confirm_password=PASS)
    assert asyncio.run(p.apply_reset(db, payload)) == p.CHANGED
    query, update = db.users.update_one.call_args.args
    assert query["organization_id"] == ORG
    assert query["password_reset.digest"] == p.digest(TOKEN)
    assert "$gt" in query["password_reset.expires_at"]
    assert update["$inc"] == {"token_version": 1}
    assert update["$unset"] == {"password_reset": ""}
    assert update["$set"]["password_hash"] == "new_hash"

@pytest.mark.parametrize("account,modified", [(None, 1), (ACCOUNT, 0)])
def test_invalid_or_already_consumed(monkeypatch, account, modified):
    monkeypatch.setattr(p, "hash_password", lambda _: "new_hash")
    with pytest.raises(HTTPException) as ex:
        asyncio.run(p.apply_reset(db_for(account, modified), p.ResetRequest(token=TOKEN, new_password=PASS, confirm_password=PASS)))
    assert ex.value.status_code == 400

def test_wrong_current_password(monkeypatch):
    monkeypatch.setattr(p, "verify_password", lambda *_: False)
    db = db_for()
    payload = p.ChangeRequest(current_password="wrong", new_password=PASS, confirm_password=PASS)
    with pytest.raises(HTTPException) as ex:
        asyncio.run(p.change_account(db, payload, {"id": str(OID), "organization_id": str(ORG)}, "organization"))
    assert ex.value.status_code == 400
    db.users.update_one.assert_not_called()

def test_successful_change(monkeypatch):
    monkeypatch.setattr(p, "verify_password", lambda *_: True)
    monkeypatch.setattr(p, "hash_password", lambda _: "new_hash")
    db = db_for()
    payload = p.ChangeRequest(current_password="old", new_password=PASS, confirm_password=PASS)
    assert asyncio.run(p.change_account(db, payload, {"id": str(OID), "organization_id": str(ORG)}, "organization")) == p.CHANGED
    query, update = db.users.update_one.call_args.args
    assert query["password_hash"] == "old_hash"
    assert update["$inc"]["token_version"] == 1

def test_organization_old_jwt_rejected(monkeypatch):
    monkeypatch.setattr(security.settings, "JWT_SECRET_KEY", "unit-test-only-" * 4)
    token = security.create_access_token(str(OID), str(ORG))
    db = db_for({**ACCOUNT, "token_version": 1})
    with pytest.raises(HTTPException) as ex:
        asyncio.run(permissions.get_current_organization_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token), db))
    assert ex.value.status_code == 401

def test_platform_old_jwt_rejected(monkeypatch):
    monkeypatch.setattr(security.settings, "JWT_SECRET_KEY", "unit-test-only-" * 4)
    token = security.create_platform_access_token(str(OID))
    db = db_for({**ACCOUNT, "token_version": 1, "role": "super_admin"})
    with pytest.raises(HTTPException) as ex:
        asyncio.run(platform_auth.get_current_platform_admin(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token), db))
    assert ex.value.status_code == 401

def test_admin_assistance_role_guard():
    with pytest.raises(HTTPException) as ex:
        asyncio.run(p.employee_reset(str(OID), BackgroundTasks(), {"role_names":["manager"]}, db_for()))
    assert ex.value.status_code == 403
