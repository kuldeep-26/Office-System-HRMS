from app.core.public_codes import assign_code
from datetime import datetime, timezone

from bson import ObjectId


class ProjectRepository:
    def __init__(self, db):
        self.collection = db.projects

    def _serialize_document(self, value):
        if isinstance(value, ObjectId):
            return str(value)

        if isinstance(value, datetime):
            return value.isoformat()

        if isinstance(value, dict):
            return {
                key: self._serialize_document(item)
                for key, item in value.items()
            }

        if isinstance(value, list):
            return [self._serialize_document(item) for item in value]

        return value

    def _prepare_data(self, project_data: dict) -> dict:
        data = project_data.copy()

        if data.get("owner_id") is not None:
            data["owner_id"] = ObjectId(data["owner_id"])

        data["member_ids"] = [
            ObjectId(member_id)
            for member_id in data.get("member_ids", [])
        ]

        for field in ("start_date", "due_date"):
            value = data.get(field)
            if value is not None and hasattr(value, "isoformat"):
                data[field] = value.isoformat()

        return data

    async def create(
        self,
        organization_id: str,
        project_data: dict,
    ):
        data = self._prepare_data(project_data)
        data["organization_id"] = ObjectId(organization_id)

        now = datetime.now(timezone.utc)
        data["status"] = "planned"
        data["created_at"] = now
        data["updated_at"] = now

        await assign_code(self.collection, data)
        result = await self.collection.insert_one(data)

        return await self.get_by_id(
            organization_id,
            str(result.inserted_id),
        )

    async def get_by_id(
        self,
        organization_id: str,
        project_id: str,
    ):
        if not ObjectId.is_valid(project_id):
            return None

        document = await self.collection.find_one({
            "_id": ObjectId(project_id),
            "organization_id": ObjectId(organization_id),
        })

        return self._serialize_document(document) if document else None

    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        employee_id: str | None = None,
    ):
        query = {
            "organization_id": ObjectId(organization_id),
        }
        if employee_id is not None:
            employee_object_id = ObjectId(employee_id)
            query["$or"] = [
                {"owner_id": employee_object_id},
                {"member_ids": employee_object_id},
            ]

        cursor = self.collection.find(query).sort("created_at", -1)

        documents = await cursor.skip(skip).limit(limit).to_list(
            length=limit
        )

        return self._serialize_document(documents)

    async def update(
        self,
        organization_id: str,
        project_id: str,
        update_data: dict,
    ):
        if not ObjectId.is_valid(project_id):
            return None

        data = self._prepare_data(update_data)
        data["updated_at"] = datetime.now(timezone.utc)

        result = await self.collection.update_one(
            {
                "_id": ObjectId(project_id),
                "organization_id": ObjectId(organization_id),
            },
            {"$set": data},
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            project_id,
        )

    async def update_status(
        self,
        organization_id: str,
        project_id: str,
        new_status: str,
    ):
        if not ObjectId.is_valid(project_id):
            return None

        result = await self.collection.update_one(
            {
                "_id": ObjectId(project_id),
                "organization_id": ObjectId(organization_id),
            },
            {
                "$set": {
                    "status": new_status,
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            project_id,
        )
