from app.core.public_codes import assign_code
from datetime import datetime, timezone

from bson import ObjectId


class TaskRepository:
    def __init__(self, db):
        self.collection = db.tasks

    @staticmethod
    def _serialize(task: dict | None) -> dict | None:
        if not task:
            return None

        task["id"] = str(task.pop("_id"))

        for field in ("organization_id", "project_id", "assignee_id", "created_by"):
            if task.get(field) is not None:
                task[field] = str(task[field])

        return task

    @staticmethod
    def _prepare_data(task_data: dict) -> dict:
        data = dict(task_data)

        for field in ("project_id", "assignee_id", "created_by"):
            if data.get(field) is not None:
                data[field] = ObjectId(data[field])

        if data.get("due_date") is not None:
            data["due_date"] = data["due_date"].isoformat()

        return data

    async def create(self, organization_id: str, task_data: dict) -> dict:
        now = datetime.now(timezone.utc)
        data = self._prepare_data(task_data)

        data.update({
            "organization_id": ObjectId(organization_id),
            "status": "todo",
            "status_history": [{
                "status": "todo",
                "changed_by": ObjectId(task_data["created_by"]),
                "changed_at": now,
            }],
            "created_at": now,
            "updated_at": now,
        })

        await assign_code(self.collection, data)
        result = await self.collection.insert_one(data)
        return self._serialize(
            await self.collection.find_one({"_id": result.inserted_id})
        )

    async def get_by_id(self, organization_id: str, task_id: str) -> dict | None:
        if not ObjectId.is_valid(task_id):
            return None

        task = await self.collection.find_one({
            "_id": ObjectId(task_id),
            "organization_id": ObjectId(organization_id),
        })
        return self._serialize(task)

    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        assignee_id: str | None = None,
    ) -> list[dict]:
        query = {
            "organization_id": ObjectId(organization_id),
        }

        if assignee_id is not None:
            if not ObjectId.is_valid(assignee_id):
                return []
            query["assignee_id"] = ObjectId(assignee_id)

        cursor = (
            self.collection.find(query)
            .sort("created_at", -1)
            .skip(skip)
            .limit(limit)
        )

        return [self._serialize(task) async for task in cursor]
    
    async def update(
        self,
        organization_id: str,
        task_id: str,
        update_data: dict,
    ) -> dict | None:
        if not ObjectId.is_valid(task_id):
            return None

        data = self._prepare_data(update_data)
        data["updated_at"] = datetime.now(timezone.utc)

        await self.collection.update_one(
            {
                "_id": ObjectId(task_id),
                "organization_id": ObjectId(organization_id),
            },
            {"$set": data},
        )

        return await self.get_by_id(organization_id, task_id)

    async def update_status(
        self,
        organization_id: str,
        task_id: str,
        new_status: str,
        changed_by: str,
    ) -> dict | None:
        if not ObjectId.is_valid(task_id):
            return None

        now = datetime.now(timezone.utc)

        await self.collection.update_one(
            {
                "_id": ObjectId(task_id),
                "organization_id": ObjectId(organization_id),
            },
            {
                "$set": {
                    "status": new_status,
                    "updated_at": now,
                },
                "$push": {
                    "status_history": {
                        "status": new_status,
                        "changed_by": ObjectId(changed_by),
                        "changed_at": now,
                    }
                },
            },
        )

        return await self.get_by_id(organization_id, task_id)

    async def count_open_by_organization(
        self,
        organization_id: str,
    ) -> int:
        if not ObjectId.is_valid(organization_id):
            return 0

        return await self.collection.count_documents({
            "organization_id": ObjectId(organization_id),
            "status": {
                "$in": ["todo", "in_progress"]
            },
        })