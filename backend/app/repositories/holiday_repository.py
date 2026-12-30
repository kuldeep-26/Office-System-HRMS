from app.core.public_codes import assign_code

from datetime import datetime, timezone

from bson import ObjectId


class HolidayRepository:

    def __init__(self, db):
        self.collection = db.holidays

    # CREATE HOLIDAY
    async def create(
        self,
        organization_id: str,
        holiday_data: dict
    ):
        data = holiday_data.copy()

        data["organization_id"] = ObjectId(organization_id)

        # Store dates consistently as YYYY-MM-DD strings.
        if hasattr(data.get("holiday_date"), "isoformat"):
            data["holiday_date"] = data["holiday_date"].isoformat()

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

    # GET HOLIDAY BY ID
    async def get_by_id(
        self,
        organization_id: str,
        holiday_id: str
    ):
        if not ObjectId.is_valid(holiday_id):
            return None

        return await self.collection.find_one({
            "_id": ObjectId(holiday_id),
            "organization_id": ObjectId(organization_id)
        })

    # GET HOLIDAY BY DATE
    async def get_by_date(
        self,
        organization_id: str,
        holiday_date
    ):
        if hasattr(holiday_date, "isoformat"):
            holiday_date = holiday_date.isoformat()

        return await self.collection.find_one({
            "organization_id": ObjectId(organization_id),
            "holiday_date": holiday_date
        })

    # GET ALL HOLIDAYS
    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        status: str | None = None,
        year: int | None = None
    ):
        query = {
            "organization_id": ObjectId(organization_id)
        }

        if status is not None:
            query["status"] = status

        if year is not None:
            query["holiday_date"] = {
                "$gte": f"{year}-01-01",
                "$lte": f"{year}-12-31"
            }

        cursor = self.collection.find(query)
        cursor = cursor.sort("holiday_date", 1)

        return await cursor.skip(skip).limit(limit).to_list(
            length=limit
        )

    # GET ACTIVE HOLIDAYS WITHIN A DATE RANGE
    async def get_active_between(
        self,
        organization_id: str,
        start_date,
        end_date
    ):
        if hasattr(start_date, "isoformat"):
            start_date = start_date.isoformat()

        if hasattr(end_date, "isoformat"):
            end_date = end_date.isoformat()

        cursor = self.collection.find({
            "organization_id": ObjectId(organization_id),
            "status": "active",
            "holiday_date": {
                "$gte": start_date,
                "$lte": end_date
            }
        })

        cursor = cursor.sort("holiday_date", 1)

        return await cursor.to_list(length=None)

    # UPDATE HOLIDAY
    async def update(
        self,
        organization_id: str,
        holiday_id: str,
        update_data: dict
    ):
        if not ObjectId.is_valid(holiday_id):
            return None

        data = update_data.copy()

        if hasattr(data.get("holiday_date"), "isoformat"):
            data["holiday_date"] = data["holiday_date"].isoformat()

        data["updated_at"] = datetime.now(timezone.utc)

        result = await self.collection.update_one(
            {
                "_id": ObjectId(holiday_id),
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
            holiday_id
        )

    # UPDATE HOLIDAY STATUS
    async def update_status(
        self,
        organization_id: str,
        holiday_id: str,
        new_status: str
    ):
        if not ObjectId.is_valid(holiday_id):
            return None

        result = await self.collection.update_one(
            {
                "_id": ObjectId(holiday_id),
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
            holiday_id
        )
