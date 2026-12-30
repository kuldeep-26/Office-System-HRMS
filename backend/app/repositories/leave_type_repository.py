from app.core.public_codes import assign_code

from datetime import datetime, timezone

from bson import ObjectId


class LeaveTypeRepository:

    def __init__(self, db):
        self.collection = db.leave_types

    # CREATE LEAVE TYPE
    async def create(
        self,
        organization_id: str,
        leave_type_data: dict
    ):

        data = leave_type_data.copy()

        data["organization_id"] = ObjectId(organization_id)

        data["normalized_code"] = (
            data["leave_code"].strip().casefold()
        )

        data["normalized_name"] = (
            data["leave_name"].strip().casefold()
        )

        now = datetime.now(timezone.utc)

        data["status"] = "active"
        data["created_at"] = now
        data["updated_at"] = now

        await assign_code(self.collection, data)
        result = await self.collection.insert_one(data)

        return await self.get_by_id(
            organization_id,
            str(result.inserted_id)
        )

    # GET LEAVE TYPE BY ID
    async def get_by_id(
        self,
        organization_id: str,
        leave_type_id: str
    ):

        if not ObjectId.is_valid(leave_type_id):
            return None

        return await self.collection.find_one({
            "_id": ObjectId(leave_type_id),
            "organization_id": ObjectId(organization_id)
        })

    # GET LEAVE TYPE BY CODE
    async def get_by_code(
        self,
        organization_id: str,
        leave_code: str
    ):

        normalized_code = leave_code.strip().casefold()

        return await self.collection.find_one({
            "organization_id": ObjectId(organization_id),
            "normalized_code": normalized_code
        })

    # GET ALL LEAVE TYPES
    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        status: str | None = None
    ):

        query = {
            "organization_id": ObjectId(organization_id)
        }

        if status is not None:
            query["status"] = status

        cursor = self.collection.find(query)

        cursor = cursor.sort("created_at", -1)

        return await cursor.skip(skip).limit(limit).to_list(
            length=limit
        )

    # UPDATE LEAVE TYPE
    async def update(
        self,
        organization_id: str,
        leave_type_id: str,
        update_data: dict
    ):

        if not ObjectId.is_valid(leave_type_id):
            return None

        data = update_data.copy()

        if "leave_code" in data:
            data["normalized_code"] = (
                data["leave_code"].strip().casefold()
            )

        if "leave_name" in data:
            data["normalized_name"] = (
                data["leave_name"].strip().casefold()
            )

        data["updated_at"] = datetime.now(timezone.utc)

        result = await self.collection.update_one(
            {
                "_id": ObjectId(leave_type_id),
                "organization_id": ObjectId(organization_id)
            },
            {
                "$set": data
            }
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            leave_type_id
        )

    # UPDATE LEAVE TYPE STATUS
    async def update_status(
        self,
        organization_id: str,
        leave_type_id: str,
        new_status: str
    ):

        if not ObjectId.is_valid(leave_type_id):
            return None

        result = await self.collection.update_one(
            {
                "_id": ObjectId(leave_type_id),
                "organization_id": ObjectId(organization_id)
            },
            {
                "$set": {
                    "status": new_status,
                    "updated_at": datetime.now(timezone.utc)
                }
            }
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            leave_type_id
        )
