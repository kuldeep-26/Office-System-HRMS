from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class NotificationResponse(BaseModel):
    public_code: str | None = None
    model_config = ConfigDict(from_attributes=True)

    id: str
    organization_id: str
    recipient_user_id: str
    notification_type: str
    title: str
    message: str
    related_task_id: str | None = None
    is_read: bool = False
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse]
    total: int


class NotificationReadUpdate(BaseModel):
    is_read: bool = True