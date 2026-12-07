from bson import ObjectId

from app.repositories.notification_repository import NotificationRepository


class NotificationService:
    def __init__(self, db):
        self.db = db
        self.repository = NotificationRepository(db)

    async def _validate_organization(self, organization_id: str):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active",
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

    async def _serialize(self, notification: dict):
        if not notification:
            return None

        notification["id"] = str(notification.pop("_id"))
        notification["organization_id"] = str(notification["organization_id"])
        notification["recipient_user_id"] = str(notification["recipient_user_id"])

        if notification.get("related_task_id") is not None:
            notification["related_task_id"] = str(notification["related_task_id"])

        return notification

    async def create_for_employee(
        self,
        organization_id: str,
        employee_id: str,
        notification_type: str,
        title: str,
        message: str,
        related_task_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        if not ObjectId.is_valid(employee_id):
            raise ValueError("Invalid employee ID")

        employee = await self.db.employees.find_one({
            "_id": ObjectId(employee_id),
            "organization_id": ObjectId(organization_id),
            "status": "active",
        })

        if not employee:
            raise ValueError("Employee not found or inactive in this organization")

        user_id = employee.get("user_id")
        if not user_id:
            raise ValueError("Employee does not have a linked user account")

        if not ObjectId.is_valid(str(user_id)):
            raise ValueError("Employee has an invalid linked user ID")

        user = await self.db.users.find_one({
            "_id": ObjectId(str(user_id)),
            "organization_id": ObjectId(organization_id),
            "status": "active",
        })

        if not user:
            raise ValueError("Linked user not found or inactive in this organization")

        notification_data = {
            "organization_id": ObjectId(organization_id),
            "recipient_user_id": ObjectId(str(user_id)),
            "notification_type": notification_type,
            "title": title,
            "message": message,
            "related_task_id": (
                ObjectId(related_task_id)
                if related_task_id is not None and ObjectId.is_valid(related_task_id)
                else None
            ),
            "is_read": False,
        }

        notification = await self.repository.create(notification_data)
        return await self._serialize(notification)

    async def get_my_notifications(
        self,
        organization_id: str,
        recipient_user_id: str,
        skip: int = 0,
        limit: int = 20,
        unread_only: bool = False,
    ):
        await self._validate_organization(organization_id)

        notifications = await self.repository.get_for_recipient(
            organization_id,
            recipient_user_id,
            skip=skip,
            limit=limit,
            unread_only=unread_only,
        )

        total = await self.repository.count_for_recipient(
            organization_id,
            recipient_user_id,
            unread_only=unread_only,
        )

        return {
            "items": [
                await self._serialize(notification)
                for notification in notifications
            ],
            "total": total,
        }

    async def mark_as_read(
        self,
        organization_id: str,
        notification_id: str,
        recipient_user_id: str,
    ):
        await self._validate_organization(organization_id)

        notification = await self.repository.mark_as_read(
            organization_id,
            notification_id,
            recipient_user_id,
        )

        return await self._serialize(notification)