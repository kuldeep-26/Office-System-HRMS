
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.db.dependencies import get_database
from app.api.dependencies.permissions import require_permission
from app.services.holiday_service import HolidayService

from app.schemas.holiday import (
    HolidayCreate,
    HolidayUpdate,
    HolidayStatusUpdate,
)


router = APIRouter(
    prefix="/holidays",
    tags=["Holiday Management"]
)


def get_holiday_service(db=Depends(get_database)):
    return HolidayService(db)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_holiday(
    holiday_data: HolidayCreate,
    current_user=Depends(require_permission("holiday:create")),
    service: HolidayService = Depends(get_holiday_service),
):
    try:
        return await service.create_holiday(
            str(current_user["organization_id"]),
            holiday_data.model_dump(exclude_unset=True)
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )


@router.get("/")
async def get_all_holidays(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    holiday_status: str | None = Query(
        default=None,
        alias="status",
        pattern="^(active|inactive)$"
    ),
    year: int | None = Query(default=None, ge=2000, le=2100),
    current_user=Depends(require_permission("holiday:read")),
    service: HolidayService = Depends(get_holiday_service),
):
    try:
        return await service.get_holidays(
            str(current_user["organization_id"]),
            skip,
            limit,
            holiday_status,
            year
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )


@router.get("/{holiday_id}")
async def get_holiday(
    holiday_id: str,
    current_user=Depends(require_permission("holiday:read")),
    service: HolidayService = Depends(get_holiday_service),
):
    if not ObjectId.is_valid(holiday_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid holiday ID"
        )

    try:
        return await service.get_holiday(
            str(current_user["organization_id"]),
            holiday_id
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc)
        )


@router.put("/{holiday_id}")
async def update_holiday(
    holiday_id: str,
    holiday_data: HolidayUpdate,
    current_user=Depends(require_permission("holiday:update")),
    service: HolidayService = Depends(get_holiday_service),
):
    if not ObjectId.is_valid(holiday_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid holiday ID"
        )

    try:
        return await service.update_holiday(
            str(current_user["organization_id"]),
            holiday_id,
            holiday_data.model_dump(exclude_unset=True)
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )


@router.patch("/{holiday_id}/status")
async def update_holiday_status(
    holiday_id: str,
    status_data: HolidayStatusUpdate,
    current_user=Depends(require_permission("holiday:update")),
    service: HolidayService = Depends(get_holiday_service),
):
    if not ObjectId.is_valid(holiday_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid holiday ID"
        )

    try:
        return await service.update_holiday_status(
            str(current_user["organization_id"]),
            holiday_id,
            status_data.status
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc)
        )
