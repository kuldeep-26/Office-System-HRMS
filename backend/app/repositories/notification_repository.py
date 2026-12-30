from app.core.public_codes import assign_code
from datetime import datetime, timezone

from bson import ObjectId


class NotificationRepository:

    def __init__(self, db):
        self.collection = db.notifications

    async def create(self, notification_data: dict):
        now = datetime.now(timezone.utc)

        notification_data["created_at"] = now
        notification_data.setdefault("is_read", False)

        await assign_code(self.collection, notification_data)
        result = await self.collection.insert_one(notification_data)

        return await self.get_by_id(
            str(notification_data["organization_id"]),
            str(result.inserted_id),
        )

    async def get_by_id(
        self,
        organization_id: str,
        notification_id: str,
    ):
        if not ObjectId.is_valid(organization_id):
            return None

        if not ObjectId.is_valid(notification_id):
            return None

        return await self.collection.find_one({
            "_id": ObjectId(notification_id),
            "organization_id": ObjectId(organization_id),
        })

    async def get_for_recipient(
        self,
        organization_id: str,
        recipient_user_id: str,
        skip: int = 0,
        limit: int = 20,
        unread_only: bool = False,
    ):
        if not ObjectId.is_valid(organization_id):
            return []

        if not ObjectId.is_valid(recipient_user_id):
            return []

        query = {
            "organization_id": ObjectId(organization_id),
            "recipient_user_id": ObjectId(recipient_user_id),
        }

        if unread_only:
            query["is_read"] = False

        cursor = self.collection.find(query).sort("created_at", -1)

        return await cursor.skip(skip).limit(limit).to_list(length=limit)

    async def count_for_recipient(
        self,
        organization_id: str,
        recipient_user_id: str,
        unread_only: bool = False,
    ):
        if not ObjectId.is_valid(organization_id):
            return 0

        if not ObjectId.is_valid(recipient_user_id):
            return 0

        query = {
            "organization_id": ObjectId(organization_id),
            "recipient_user_id": ObjectId(recipient_user_id),
        }

        if unread_only:
            query["is_read"] = False

        return await self.collection.count_documents(query)

    async def mark_as_read(
        self,
        organization_id: str,
        notification_id: str,
        recipient_user_id: str,
    ):
        if not all(ObjectId.is_valid(value) for value in (
            organization_id,
            notification_id,
            recipient_user_id,
        )):
            return None

        result = await self.collection.find_one_and_update(
            {
                "_id": ObjectId(notification_id),
                "organization_id": ObjectId(organization_id),
                "recipient_user_id": ObjectId(recipient_user_id),
            },
            {
                "$set": {
                    "is_read": True,
                    "read_at": datetime.now(timezone.utc),
                }
            },
            return_document=True,
        )

        return result