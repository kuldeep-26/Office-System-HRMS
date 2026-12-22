"""Organization-scoped settings for the existing admin portal.

Platform organization creation, slug, status, and admin provisioning remain
in the original platform-authenticated organizations router.
"""

from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pymongo import ReturnDocument
from pymongo.errors import PyMongoError

from app.api.dependencies.permissions import get_current_organization_user
from app.db.dependencies import get_database
from app.schemas.organization import OrganizationResponse, Weekday

router = APIRouter(prefix="/organization-settings", tags=["Organization Settings"])


class OrganizationSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=100)
    timezone: str = Field(min_length=1, max_length=100)
    currency: str = Field(min_length=3, max_length=3)
    working_days: list[Weekday] = Field(min_length=1, max_length=7)

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("Use a valid IANA timezone, e.g. Asia/Kolkata") from exc
        return value

    @field_validator("currency")
    @classmethod
    def valid_currency(cls, value: str) -> str:
        if not value.isascii() or not value.isalpha():
            raise ValueError("Currency must be three ASCII letters")
        return value.upper()

    @field_validator("working_days")
    @classmethod
    def unique_days(cls, values: list[Weekday]) -> list[Weekday]:
        if len(values) != len(set(values)):
            raise ValueError("Working days cannot contain duplicates")
        order = ["monday", "tuesday", "wednesday", "thursday",
                 "friday", "saturday", "sunday"]
        return [day for day in order if day in values]


async def require_org_admin(current_user=Depends(get_current_organization_user)):
    if "org_admin" not in current_user.get("role_names", []):
        raise HTTPException(status_code=403, detail="Organization admin access required")
    if not ObjectId.is_valid(current_user.get("organization_id")):
        raise HTTPException(status_code=403, detail="Invalid organization context")
    return current_user


def org_filter(current_user: dict) -> dict:
    # Tenant is derived from the validated session, never request data.
    return {"_id": ObjectId(current_user["organization_id"]), "status": "active"}


def serialize(document: dict | None) -> dict:
    if not document:
        raise HTTPException(status_code=404, detail="Active organization not found")
    return {
        "id": str(document["_id"]),
        "name": document["name"],
        "slug": document["slug"],
        "timezone": document["timezone"],
        "currency": document["currency"],
        "working_days": document.get("working_days", []),
        "status": document["status"],
    }


@router.get("/", response_model=OrganizationResponse)
async def get_organization_settings(
    current_user=Depends(require_org_admin),
    db=Depends(get_database),
):
    try:
        document = await db.organizations.find_one(org_filter(current_user))
    except PyMongoError as exc:
        raise HTTPException(status_code=500, detail="Database operation failed") from exc
    return serialize(document)


@router.put("/", response_model=OrganizationResponse)
async def update_organization_settings(
    payload: OrganizationSettingsUpdate,
    current_user=Depends(require_org_admin),
    db=Depends(get_database),
):
    update = payload.model_dump()
    update["updated_at"] = datetime.now(timezone.utc)
    try:
        document = await db.organizations.find_one_and_update(
            org_filter(current_user),
            {"$set": update},
            return_document=ReturnDocument.AFTER,
        )
    except PyMongoError as exc:
        raise HTTPException(status_code=500, detail="Database operation failed") from exc
    return serialize(document)
