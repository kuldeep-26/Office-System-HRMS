
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.db.dependencies import get_database
from app.api.dependencies.permissions import require_permission
from app.services.leave_type_service import LeaveTypeService

from app.schemas.leave import (
    LeaveTypeCreate,
    LeaveTypeUpdate,
    LeaveTypeStatusUpdate,
)


router = APIRouter(
    prefix="/leave-types",
    tags=["Leave Type Management"]
)


def get_leave_type_service(db=Depends(get_database)):
    return LeaveTypeService(db)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_leave_type(
    leave_type_data: LeaveTypeCreate,
    current_user=Depends(require_permission("leave_type:create")),
    service: LeaveTypeService = Depends(get_leave_type_service),
):
    try:
        return await service.create_leave_type(
            str(current_user["organization_id"]),
            leave_type_data.model_dump(exclude_unset=True)
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )


@router.get("/")
async def get_all_leave_types(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    leave_status: str | None = Query(
        default=None,
        alias="status",
        pattern="^(active|inactive)$"
    ),
    current_user=Depends(require_permission("leave_type:read")),
    service: LeaveTypeService = Depends(get_leave_type_service),
):
    return await service.get_all_leave_types(
        str(current_user["organization_id"]),
        skip,
        limit,
        leave_status
    )


@router.get("/{leave_type_id}")
async def get_leave_type(
    leave_type_id: str,
    current_user=Depends(require_permission("leave_type:read")),
    service: LeaveTypeService = Depends(get_leave_type_service),
):
    if not ObjectId.is_valid(leave_type_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid leave type ID"
        )

    leave_type = await service.get_leave_type(
        str(current_user["organization_id"]),
        leave_type_id
    )

    if not leave_type:
        raise HTTPException(
            status_code=404,
            detail="Leave type not found"
        )

    return leave_type


@router.put("/{leave_type_id}")
async def update_leave_type(
    leave_type_id: str,
    leave_type_data: LeaveTypeUpdate,
    current_user=Depends(require_permission("leave_type:update")),
    service: LeaveTypeService = Depends(get_leave_type_service),
):
    if not ObjectId.is_valid(leave_type_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid leave type ID"
        )

    try:
        leave_type = await service.update_leave_type(
            str(current_user["organization_id"]),
            leave_type_id,
            leave_type_data.model_dump(exclude_unset=True)
        )

        if not leave_type:
            raise HTTPException(
                status_code=404,
                detail="Leave type not found"
            )

        return leave_type

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        )


@router.patch("/{leave_type_id}/status")
async def update_leave_type_status(
    leave_type_id: str,
    status_data: LeaveTypeStatusUpdate,
    current_user=Depends(require_permission("leave_type:update")),
    service: LeaveTypeService = Depends(get_leave_type_service),
):
    if not ObjectId.is_valid(leave_type_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid leave type ID"
        )

    leave_type = await service.update_leave_type_status(
        str(current_user["organization_id"]),
        leave_type_id,
        status_data.status
    )

    if not leave_type:
        raise HTTPException(
            status_code=404,
            detail="Leave type not found"
        )

    return leave_type
