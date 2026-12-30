import re
from datetime import datetime, timezone
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel
from typing import Literal
from pymongo.errors import PyMongoError
from app.db.dependencies import get_database
from app.schemas.organization import (
    OrganizationCreate,
    OrganizationResponse,
    OrganizationUpdate,
    OrganizationStatusUpdate
)
from app.services.organization_service import (
    OrganizationService
)
from app.api.dependencies.platform_auth import (
    get_current_platform_admin
)

from app.schemas.organization_admin import (
    OrganizationAdminCreateRequest,
    OrganizationAdminResponse
)

from app.services.organization_admin_service import (
    OrganizationAdminService
)

class SafeOrganizationRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def safe_handler(request):
            try:
                return await handler(request)
            except RequestValidationError as exc:
                # Never echo submitted passwords or other input values.
                raise HTTPException(
                    status_code=422,
                    detail=[
                        {"loc": error["loc"], "msg": error["msg"], "type": error["type"]}
                        for error in exc.errors()
                    ],
                ) from None

        return safe_handler


class OrganizationPage(BaseModel):
    items: list[OrganizationResponse]
    total: int
    page: int
    page_size: int


class PlatformSummary(BaseModel):
    organizations: int
    active_organizations: int
    inactive_organizations: int
    employees: int
    organization_admins: int


class AdminStatusUpdate(BaseModel):
    status: Literal["active", "inactive"]


def organization_response(doc):
    return {
        "id": str(doc["_id"]),
        "name": doc["name"],
        "organization_code": doc.get("organization_code"),
        "slug": doc["slug"],
        "timezone": doc["timezone"],
        "currency": doc["currency"],
        "working_days": doc.get("working_days", []),
        "status": doc["status"],
    }


def admin_response(doc):
    return {
        "id": str(doc["_id"]),
        "organization_id": str(doc["organization_id"]),
        "full_name": doc["full_name"],
        "email": doc["email"],
        "public_code": doc.get("public_code"),
        "role_ids": [str(role) for role in doc.get("role_ids", [])],
        "status": doc["status"],
    }


async def org_admin_role(db):
    role = await db.roles.find_one({
        "scope": "organization", "name": "org_admin", "is_system": True
    })
    if not role:
        raise HTTPException(503, "Organization admin role is not initialized")
    return role["_id"]


async def require_organization(db, organization_id):
    if not ObjectId.is_valid(organization_id):
        raise HTTPException(404, "Organization not found")
    org_id = ObjectId(organization_id)
    if not await db.organizations.find_one({"_id": org_id}, {"_id": 1}):
        raise HTTPException(404, "Organization not found")
    return org_id


router = APIRouter(
    prefix="/organizations",
    tags=["Organizations"],
    route_class=SafeOrganizationRoute,
    dependencies=[
        Depends(get_current_platform_admin)
    ]
)


@router.post(
    "",
    response_model=OrganizationResponse,
    status_code=status.HTTP_201_CREATED
)
async def create_organization(
    organization_data: OrganizationCreate,
    db=Depends(get_database)
):

    service = OrganizationService(db)

    try:

        organization = await service.create_organization(
            organization_data.model_dump()
        )

        return {
            "id": str(organization["_id"]),
            "name": organization["name"],
            "organization_code": organization.get("organization_code"),
            "slug": organization["slug"],
            "timezone": organization["timezone"],
            "currency": organization["currency"],
            "working_days": organization.get("working_days", []),
            "status": organization["status"]
        }

    except ValueError as error:

        raise HTTPException(
            status_code=409,
            detail=str(error)
        )

    except PyMongoError:

        raise HTTPException(
            status_code=500,
            detail="Database operation failed"
        )


@router.get("/session")
async def platform_session(admin=Depends(get_current_platform_admin)):
    return {key: admin[key] for key in ("id", "full_name", "email", "role", "status")}


@router.get("/summary", response_model=PlatformSummary)
async def platform_summary(db=Depends(get_database)):
    role_id = await org_admin_role(db)
    return {
        "organizations": await db.organizations.count_documents({}),
        "active_organizations": await db.organizations.count_documents({"status": "active"}),
        "inactive_organizations": await db.organizations.count_documents({"status": "inactive"}),
        "employees": await db.employees.count_documents({}),
        "organization_admins": await db.users.count_documents({"role_ids": role_id}),
    }


@router.get("", response_model=OrganizationPage)
async def list_organizations(
    search: str = Query(default="", max_length=100),
    state: Literal["active", "inactive"] | None = None,
    page: int = Query(default=1, ge=1, le=100000),
    page_size: int = Query(default=10, ge=1, le=100),
    db=Depends(get_database),
):
    filters = {}
    if state:
        filters["status"] = state
    if search.strip():
        pattern = {"$regex": re.escape(search.strip()), "$options": "i"}
        filters["$or"] = [{"name": pattern}, {"slug": pattern}, {"organization_code": pattern}]
        if ObjectId.is_valid(search.strip()):
            filters["$or"].append({"_id": ObjectId(search.strip())})
    total = await db.organizations.count_documents(filters)
    docs = await db.organizations.find(filters).sort(
        [("name", 1), ("_id", 1)]
    ).skip((page - 1) * page_size).limit(page_size).to_list(length=page_size)
    return {"items": [organization_response(doc) for doc in docs],
            "total": total, "page": page, "page_size": page_size}


@router.get("/{organization_id}/admins", response_model=list[OrganizationAdminResponse])
async def list_organization_admins(organization_id: str, db=Depends(get_database)):
    org_id = await require_organization(db, organization_id)
    role_id = await org_admin_role(db)
    docs = await db.users.find(
        {"organization_id": org_id, "role_ids": role_id},
        {"full_name": 1, "email": 1, "organization_id": 1, "role_ids": 1, "public_code": 1, "status": 1},
    ).sort([("full_name", 1), ("_id", 1)]).to_list(length=None)
    return [admin_response(doc) for doc in docs]


@router.patch("/{organization_id}/admins/{admin_id}/status", response_model=OrganizationAdminResponse)
async def update_admin_status(
    organization_id: str, admin_id: str, data: AdminStatusUpdate,
    db=Depends(get_database),
):
    org_id = await require_organization(db, organization_id)
    role_id = await org_admin_role(db)
    if not ObjectId.is_valid(admin_id):
        raise HTTPException(404, "Organization admin not found")
    # Restrict this action to dedicated org-admin accounts, not employee accounts.
    filters = {"_id": ObjectId(admin_id), "organization_id": org_id,
               "role_ids": [role_id], "employee_id": None}
    projection = {"full_name": 1, "email": 1, "organization_id": 1,
                  "role_ids": 1, "public_code": 1, "status": 1}
    await db.users.update_one(
        {**filters, "status": {"$ne": data.status}},
        {"$set": {"status": data.status, "updated_at": datetime.now(timezone.utc)},
         "$inc": {"token_version": 1}},
    )
    doc = await db.users.find_one(filters, projection)
    if not doc:
        raise HTTPException(404, "Dedicated organization admin not found")
    return admin_response(doc)


@router.get(
    "/{organization_id}",
    response_model=OrganizationResponse
)
async def get_organization(
    organization_id: str,
    db=Depends(get_database)
):

    service = OrganizationService(db)

    try:

        organization = await service.get_organization(
            organization_id
        )

        return {
            "id": str(organization["_id"]),
            "name": organization["name"],
            "organization_code": organization.get("organization_code"),
            "slug": organization["slug"],
            "timezone": organization["timezone"],
            "currency": organization["currency"],
            "working_days": organization.get("working_days", []),
            "status": organization["status"]
        }

    except ValueError:

        raise HTTPException(
            status_code=404,
            detail="Organization not found"
        )

    except PyMongoError:

        raise HTTPException(
            status_code=500,
            detail="Database operation failed"
        )

@router.patch("/{organization_id}", response_model=OrganizationResponse)
async def update_organization(
    organization_id: str,
    organization_data: OrganizationUpdate,
    db=Depends(get_database)
):
    service = OrganizationService(db)

    update_data = organization_data.model_dump(exclude_unset=True)

    try:
        organization = await service.update_organization(
            organization_id,
            update_data
        )

        return {
            "id": str(organization["_id"]),
            "name": organization["name"],
            "organization_code": organization.get("organization_code"),
            "slug": organization["slug"],
            "timezone": organization["timezone"],
            "currency": organization["currency"],
            "working_days": organization.get("working_days", []),
            "status": organization["status"]
        }

    except ValueError as error:
        message = str(error)

        error_status = (
            409 if "already exists" in message
            else 404 if "not found" in message
            else 400
        )

        raise HTTPException(status_code=error_status, detail=message)

    except PyMongoError:
        raise HTTPException(
            status_code=500,
            detail="Database operation failed"
        )


@router.patch("/{organization_id}/status", response_model=OrganizationResponse)
async def update_organization_status(
    organization_id: str,
    status_data: OrganizationStatusUpdate,
    db=Depends(get_database)
):
    service = OrganizationService(db)

    try:
        organization = await service.update_organization_status(
            organization_id,
            status_data.status
        )

        return {
            "id": str(organization["_id"]),
            "name": organization["name"],
            "organization_code": organization.get("organization_code"),
            "slug": organization["slug"],
            "timezone": organization["timezone"],
            "currency": organization["currency"],
            "working_days": organization.get("working_days", []),
            "status": organization["status"]
        }

    except ValueError:
        raise HTTPException(
            status_code=404,
            detail="Organization not found"
        )

    except PyMongoError:
        raise HTTPException(
            status_code=500,
            detail="Database operation failed"
        )


@router.post(
    "/{organization_id}/admins",
    response_model=OrganizationAdminResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Organization Admin"
)
async def create_organization_admin(
    organization_id: str,
    request: OrganizationAdminCreateRequest,
    db=Depends(get_database)
):

    service = OrganizationAdminService(db)

    try:
        return await service.create_admin(
            organization_id=organization_id,
            full_name=request.full_name,
            email=str(request.email),
            password=request.password
        )

    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error)
        )

    except RuntimeError as error:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(error)
        )
