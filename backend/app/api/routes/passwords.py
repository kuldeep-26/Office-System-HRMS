"""Password recovery and rotation for organization users and platform admins.

Reset state lives on the account document. One single-document conditional
update consumes a token, changes the hash and increments the session version.
No TTL index on account collections: expiry is enforced in the update filter.
"""
import hashlib
import logging
import re
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Literal
from urllib.parse import urlencode, urlsplit

from bson import ObjectId
from app.core.public_codes import resolve_org, valid_org
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from starlette.concurrency import run_in_threadpool

from app.api.dependencies.permissions import get_current_organization_user, require_permission
from app.api.dependencies.platform_auth import get_current_platform_admin
from app.core.config import PROJECT_ROOT, settings
from app.core.security import hash_password, verify_password
from app.db.dependencies import get_database

class SafePasswordRoute(APIRoute):
    """Do not echo submitted credentials or reset tokens in validation errors."""
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request):
            try:
                return await handler(request)
            except RequestValidationError:
                raise HTTPException(422, "Invalid password recovery fields. Check the account, code and password requirements.") from None

        return handle


router = APIRouter(prefix="/password", tags=["Password security"], route_class=SafePasswordRoute)
logger = logging.getLogger(__name__)
Scope = Literal["organization", "platform"]
GENERIC = {"message": "If the account is eligible, a password reset email will be sent."}
CHANGED = {"message": "Password updated. Sign in again on all devices."}


class MailSettings(BaseSettings):
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_MODE: Literal["starttls", "ssl"] = "starttls"
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: SecretStr = SecretStr("")
    SMTP_FROM: str = ""
    RESET_PUBLIC_URL: str = "http://localhost:5173"
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env",
                                      env_file_encoding="utf-8", extra="ignore", case_sensitive=True)


def configured_mail() -> MailSettings:
    mail = MailSettings()
    parts = urlsplit(mail.RESET_PUBLIC_URL)
    valid_url = (parts.scheme == "https" or
                 (settings.ENVIRONMENT != "production" and parts.scheme == "http"
                  and parts.hostname in ("localhost", "127.0.0.1")))
    if (not mail.SMTP_HOST or not mail.SMTP_FROM or not valid_url or not parts.hostname
            or parts.username or parts.password or parts.fragment or parts.query
            or (bool(mail.SMTP_USERNAME) != bool(mail.SMTP_PASSWORD.get_secret_value()))):
        raise HTTPException(503, "Password recovery email is not configured. Contact support.")
    return mail


class ForgotRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scope: Scope = "organization"
    organization_id: str | None = None
    email: EmailStr

    @model_validator(mode="after")
    def scope_check(self):
        if self.scope == "organization" and not valid_org(self.organization_id):
            raise ValueError("A valid organization ID is required")
        if self.scope == "platform" and self.organization_id is not None:
            raise ValueError("Organization ID is not used for platform accounts")
        return self


class NewPassword(BaseModel):
    model_config = ConfigDict(extra="forbid")
    new_password: SecretStr = Field(min_length=15, max_length=128)
    confirm_password: SecretStr = Field(min_length=15, max_length=128)

    @model_validator(mode="after")
    def matches(self):
        if self.new_password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("Passwords do not match")
        return self


class ResetRequest(NewPassword):
    scope: Scope = "organization"
    token: SecretStr = Field(min_length=68, max_length=68)


class ChangeRequest(NewPassword):
    current_password: SecretStr = Field(min_length=1, max_length=128)

    @model_validator(mode="after")
    def different(self):
        if self.current_password.get_secret_value() == self.new_password.get_secret_value():
            raise ValueError("Choose a different password")
        return self


def now():
    return datetime.now(timezone.utc)


def digest(token: str):
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def scope_collection(db, scope: Scope):
    return db.users if scope == "organization" else db.platform_admins


def identity_filter(account: dict, scope: Scope):
    query = {"_id": account["_id"], "status": "active"}
    if scope == "organization":
        query["organization_id"] = account["organization_id"]
    else:
        query["role"] = "super_admin"
    return query


async def eligible(db, account, scope):
    if not account or account.get("status") != "active":
        return False
    if scope == "platform":
        return account.get("role") == "super_admin"
    return bool(await db.organizations.find_one(
        {"_id": account["organization_id"], "status": "active"}, {"_id": 1}))


def send_email(mail, recipient, subject, body):
    """TLS certificate verification is enabled. Never log message content."""
    message = EmailMessage()
    message["From"] = mail.SMTP_FROM
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(body)
    context = ssl.create_default_context()
    if mail.SMTP_MODE == "ssl":
        with smtplib.SMTP_SSL(mail.SMTP_HOST, mail.SMTP_PORT, timeout=12, context=context) as server:
            if mail.SMTP_USERNAME:
                server.login(mail.SMTP_USERNAME, mail.SMTP_PASSWORD.get_secret_value())
            server.send_message(message)
    else:
        with smtplib.SMTP(mail.SMTP_HOST, mail.SMTP_PORT, timeout=12) as server:
            server.ehlo()
            server.starttls(context=context)
            server.ehlo()
            if mail.SMTP_USERNAME:
                server.login(mail.SMTP_USERNAME, mail.SMTP_PASSWORD.get_secret_value())
            server.send_message(message)


async def issue_reset(db, account, scope, mail):
    stamp = now()
    token = f'{account["_id"]}.{secrets.token_urlsafe(32)}'
    query = identity_filter(account, scope)
    query["$or"] = [
        {"password_reset.sent_at": {"$exists": False}},
        {"password_reset.sent_at": {"$lte": stamp - timedelta(minutes=2)}},
    ]
    hashed = digest(token)
    collection = scope_collection(db, scope)
    result = await collection.update_one(query, {"$set": {"password_reset": {
        "digest": hashed, "expires_at": stamp + timedelta(minutes=20), "sent_at": stamp,
    }}})
    if result.modified_count != 1:
        return
    link = mail.RESET_PUBLIC_URL.rstrip("/") + "/#" + urlencode(
        {"password-reset": token, "scope": scope})
    try:
        await run_in_threadpool(send_email, mail, account["email"], "Office HRMS password reset",
            f"A password reset was requested. Use this link within 20 minutes:\n{link}\n\n"
            f"Or paste this reset code into the employee app:\n{token}\n\n"
            "If you did not request this, ignore this message. Your password has not changed.")
    except Exception:
        # A failed send must not expose the token in logs, or invalidate a newer token.
        await collection.update_one({"_id": account["_id"], "password_reset.digest": hashed},
                                    {"$unset": {"password_reset": ""}})
        logger.warning("Password reset email delivery failed")


async def recover_account(db, payload, mail):
    try:
        query = {"email": str(payload.email).strip().lower(), "status": "active"}
        if payload.scope == "organization":
            query["organization_id"] = await resolve_org(db, payload.organization_id)
            if query["organization_id"] is None:
                return
        else:
            query["role"] = "super_admin"
        account = await scope_collection(db, payload.scope).find_one(query)
        if await eligible(db, account, payload.scope):
            await issue_reset(db, account, payload.scope, mail)
    except Exception:
        logger.warning("Password recovery background task failed")


@router.post("/forgot", status_code=202)
async def forgot(payload: ForgotRequest, background: BackgroundTasks, db=Depends(get_database)):
    mail = configured_mail()
    # Same quick public response whether the email is registered or not.
    background.add_task(recover_account, db, payload, mail)
    return GENERIC


def password_update(new_hash):
    return {"$set": {"password_hash": new_hash, "updated_at": now(), "password_changed_at": now()},
            "$inc": {"token_version": 1}, "$unset": {"password_reset": ""}}


async def apply_reset(db, payload):
    token = payload.token.get_secret_value()
    if not re.fullmatch(r"[0-9a-f]{24}\.[A-Za-z0-9_-]{43}", token):
        raise HTTPException(400, "Invalid or expired reset code")
    collection = scope_collection(db, payload.scope)
    query = {"_id": ObjectId(token.split(".")[0]), "status": "active",
             "password_reset.digest": digest(token),
             "password_reset.expires_at": {"$gt": now()}}
    if payload.scope == "platform":
        query["role"] = "super_admin"
    account = await collection.find_one(query)
    if not await eligible(db, account, payload.scope):
        raise HTTPException(400, "Invalid or expired reset code")
    new_hash = await run_in_threadpool(hash_password, payload.new_password.get_secret_value())
    query.update(identity_filter(account, payload.scope))
    query["password_reset.expires_at"] = {"$gt": now()}
    result = await collection.update_one(query, password_update(new_hash))
    if result.modified_count != 1:
        raise HTTPException(400, "Invalid or expired reset code")
    return CHANGED


@router.post("/reset")
async def reset(payload: ResetRequest, db=Depends(get_database)):
    return await apply_reset(db, payload)


async def change_account(db, payload, current, scope):
    collection = scope_collection(db, scope)
    query = {"_id": ObjectId(current["id"]), "status": "active"}
    if scope == "organization":
        query["organization_id"] = ObjectId(current["organization_id"])
    else:
        query["role"] = "super_admin"
    account = await collection.find_one(query)
    if not await eligible(db, account, scope):
        raise HTTPException(403, "Account unavailable")
    if account.get("token_version", 0) != current.get("token_version", 0):
        raise HTTPException(401, "Session expired. Sign in again.")
    valid = await run_in_threadpool(verify_password, payload.current_password.get_secret_value(),
                                    account["password_hash"])
    if not valid:
        raise HTTPException(400, "Current password is incorrect")
    query["password_hash"] = account["password_hash"]
    query["token_version"] = account["token_version"] if "token_version" in account else {"$exists": False}
    new_hash = await run_in_threadpool(hash_password, payload.new_password.get_secret_value())
    result = await collection.update_one(query, password_update(new_hash))
    if result.modified_count != 1:
        raise HTTPException(409, "Account changed. Sign in again and retry.")
    return CHANGED


@router.post("/change")
async def change(payload: ChangeRequest, current=Depends(get_current_organization_user), db=Depends(get_database)):
    return await change_account(db, payload, current, "organization")


@router.post("/platform/change")
async def platform_change(payload: ChangeRequest, current=Depends(get_current_platform_admin), db=Depends(get_database)):
    return await change_account(db, payload, current, "platform")


async def issue_employee_reset(db, account, mail):
    try:
        await issue_reset(db, account, "organization", mail)
    except Exception:
        logger.warning("Employee password recovery background task failed")


class EmployeeRecoverySearch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    search: str = Field(default="", max_length=100)
    skip: int = Field(default=0, ge=0, le=100000)
    limit: int = Field(default=20, ge=1, le=50)


def recovery_org(current):
    if not set(current.get("role_names", [])) & {"org_admin", "hr_manager"}:
        raise HTTPException(403, "Not authorized")
    return ObjectId(current["organization_id"])


@router.post("/employees/recovery-accounts/search")
async def search_employee_recovery_accounts(
    payload: EmployeeRecoverySearch,
    current=Depends(require_permission("employee:create")),
    db=Depends(get_database),
):
    """Only active, linked, employee-only accounts within the caller's organization."""
    org = recovery_org(current)
    role = await db.roles.find_one(
        {"scope": "organization", "name": "employee", "is_system": True},
        {"_id": 1},
    )
    if not role:
        return {"items": [], "has_more": False}

    pipeline = [
        {"$match": {"organization_id": org, "status": "active", "user_id": {"$type": "objectId"}}},
        {"$lookup": {
            "from": "users",
            "let": {"linked_id": "$user_id", "employee_id": "$_id"},
            "pipeline": [
                {"$match": {
                    "organization_id": org,
                    "status": "active",
                    "role_ids": [role["_id"]],
                    "email": {"$type": "string", "$ne": ""},
                    "$expr": {"$and": [
                        {"$eq": ["$_id", "$$linked_id"]},
                        {"$eq": ["$employee_id", "$$employee_id"]},
                    ]},
                }},
                {"$project": {"_id": 0, "email": 1}},
            ],
            "as": "account",
        }},
        {"$unwind": "$account"},
    ]
    term = payload.search.strip()
    if term:
        pattern = {"$regex": re.escape(term), "$options": "i"}
        pipeline.append({"$match": {"$or": [
            {"full_name": pattern},
            {"employee_code": pattern},
            {"account.email": pattern},
        ]}})
    pipeline.extend([
        {"$sort": {"employee_code": 1, "_id": 1}},
        {"$skip": payload.skip},
        {"$limit": payload.limit + 1},
        {"$project": {
            "_id": 0,
            "id": {"$toString": "$_id"},
            "employee_code": 1,
            "full_name": 1,
            "email": "$account.email",
        }},
    ])
    cursor = await db.employees.aggregate(pipeline)
    records = await cursor.to_list(length=payload.limit + 1)
    # Explicit output allowlist, even if a future pipeline change adds fields.
    items = [
        {key: record.get(key) for key in ("id", "employee_code", "full_name", "email")}
        for record in records[:payload.limit]
    ]
    return {"items": items, "has_more": len(records) > payload.limit}


@router.post("/employees/{employee_id}/send-reset", status_code=202)
async def employee_reset(employee_id: str, background: BackgroundTasks,
                         current=Depends(require_permission("employee:create")), db=Depends(get_database)):
    org = recovery_org(current)
    if not ObjectId.is_valid(employee_id):
        raise HTTPException(400, "Invalid employee ID")
    emp = await db.employees.find_one({"_id": ObjectId(employee_id), "organization_id": org, "status": "active"})
    if not emp or not emp.get("user_id"):
        raise HTTPException(404, "Active linked employee account not found")
    account = await db.users.find_one({"_id": emp["user_id"], "organization_id": org,
                                      "employee_id": emp["_id"], "status": "active"})
    role = await db.roles.find_one({"scope": "organization", "name": "employee", "is_system": True})
    if not account or not role or set(account.get("role_ids", [])) != {role["_id"]}:
        raise HTTPException(404, "Eligible employee-only account not found")
    mail = configured_mail()
    background.add_task(issue_employee_reset, db, account, mail)
    return GENERIC
