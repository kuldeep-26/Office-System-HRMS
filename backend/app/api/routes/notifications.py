from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies.permissions import require_permission
from app.db.dependencies import get_database
from app.services.notification_service import NotificationService


router = APIRouter(
    prefix="/notifications",
    tags=["Notification Management"],
)


def get_notification_service(db=Depends(get_database)):
    return NotificationService(db)


@router.get("/")
async def get_my_notifications(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    unread_only: bool = Query(False),
    current_user=Depends(require_permission("notification:read")),
    service: NotificationService = Depends(get_notification_service),
):
    try:
        return await service.get_my_notifications(
            organization_id=str(current_user["organization_id"]),
            recipient_user_id=str(current_user["id"]),
            skip=skip,
            limit=limit,
            unread_only=unread_only,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.patch("/{notification_id}/read")
async def mark_notification_as_read(
    notification_id: str,
    current_user=Depends(require_permission("notification:update")),
    service: NotificationService = Depends(get_notification_service),
):
    if not ObjectId.is_valid(notification_id):
        raise HTTPException(status_code=400, detail="Invalid notification ID")

    try:
        notification = await service.mark_as_read(
            organization_id=str(current_user["organization_id"]),
            notification_id=notification_id,
            recipient_user_id=str(current_user["id"]),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found")

    return notification