from datetime import datetime, timezone

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.api.dependencies.permissions import get_current_organization_user
from app.db.dependencies import get_database

router = APIRouter(
    prefix="/organization-settings",
    tags=["Organization Settings"],
)


class CompanyProfile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    legal_name: str = Field(min_length=2, max_length=150)
    contact_email: EmailStr | None = None
    phone: str = Field(default="", max_length=30)
    address: str = Field(default="", max_length=300)
    city: str = Field(default="", max_length=100)
    state: str = Field(default="", max_length=100)
    postal_code: str = Field(default="", max_length=20)
    country: str = Field(default="", max_length=100)


async def require_org_admin(
    user=Depends(get_current_organization_user),
):
    if "org_admin" not in user.get("role_names", []):
        raise HTTPException(403, "Organization administrator required")
    return user


async def get_active_org(db, user):
    # Organization comes from the authenticated user, never the request body.
    org_id = ObjectId(user["organization_id"])
    org = await db.organizations.find_one({
        "_id": org_id,
        "status": "active",
    })
    if not org:
        raise HTTPException(404, "Active organization not found")
    return org


async def settings_response(db, org):
    profile = CompanyProfile.model_validate(
        org.get("profile") or {"legal_name": org["name"]}
    ).model_dump(mode="json")

    async def exists(collection):
        return await db[collection].find_one(
            {"organization_id": org["_id"], "status": "active"},
            {"_id": 1},
        ) is not None

    steps = [
        {
            "key": "profile",
            "label": "Company profile",
            "complete": bool(profile["contact_email"] and profile["city"]
                             and profile["country"]),
            "section": "Settings",
        },
        {
            "key": "calendar",
            "label": "Working calendar configured",
            "complete": bool(org.get("timezone") and org.get("currency")
                             and org.get("working_days")),
            "section": None,
        },
    ]
    for collection, label, section in [
        ("branches", "First active branch", "Branches"),
        ("departments", "First active department", "Departments"),
        ("designations", "First active designation", "Designations"),
        ("employees", "First active employee", "Employees"),
        ("leave_types", "First active leave type", "Leave"),
        ("leave_policies", "First active leave policy", "Leave"),
    ]:
        steps.append({
            "key": collection,
            "label": label,
            "complete": await exists(collection),
            "section": section,
        })

    return {
        "organization": {
            "id": str(org["_id"]),
            "name": org["name"],
            "slug": org["slug"],
            "organization_code": org.get("organization_code"),
            "timezone": org.get("timezone", ""),
            "currency": org.get("currency", ""),
            "working_days": org.get("working_days", []),
            "status": org["status"],
        },
        "profile": profile,
        "onboarding": steps,
    }


@router.get("")
async def get_settings(
    user=Depends(require_org_admin),
    db=Depends(get_database),
):
    org = await get_active_org(db, user)
    return await settings_response(db, org)


@router.put("/profile")
async def save_profile(
    profile: CompanyProfile,
    user=Depends(require_org_admin),
    db=Depends(get_database),
):
    org = await get_active_org(db, user)
    result = await db.organizations.update_one(
        {"_id": org["_id"], "status": "active"},
        {"$set": {
            "profile": profile.model_dump(mode="json"),
            "updated_at": datetime.now(timezone.utc),
        }},
    )
    if not result.matched_count:
        raise HTTPException(404, "Active organization not found")
    return {"profile": profile.model_dump(mode="json")}
