from app.core.public_codes import assign_code

from datetime import datetime, timezone

from bson import ObjectId


class LeaveRequestRepository:

    def __init__(self, db):
        self.collection = db.leave_requests

    # CREATE LEAVE REQUEST
    async def create(
        self,
        organization_id: str,
        employee_id: str,
        leave_request_data: dict,
        session=None,
    ):
        data = leave_request_data.copy()

        data["organization_id"] = ObjectId(organization_id)
        data["employee_id"] = ObjectId(employee_id)
        data["leave_type_id"] = ObjectId(data["leave_type_id"])

        # Store dates as ISO strings (YYYY-MM-DD).
        for field in ("start_date", "end_date"):
            value = data.get(field)
            if hasattr(value, "isoformat"):
                data[field] = value.isoformat()

        now = datetime.now(timezone.utc)

        data["status"] = "pending"
        data["review_comment"] = None
        data["reviewed_by"] = None
        data["reviewed_at"] = None
        data["created_at"] = now
        data["updated_at"] = now

        options = {}
        if session is not None:
            options["session"] = session

        await assign_code(self.collection, data)
        result = await self.collection.insert_one(
            data,
            **options,
        )

        return await self.get_by_id(
            organization_id,
            str(result.inserted_id),
            session=session,
        )

    # GET LEAVE REQUEST BY ID
    async def get_by_id(
        self,
        organization_id: str,
        request_id: str,
        session=None,
    ):
        if not ObjectId.is_valid(request_id):
            return None

        options = {}
        if session is not None:
            options["session"] = session

        return await self.collection.find_one(
            {
                "_id": ObjectId(request_id),
                "organization_id": ObjectId(organization_id),
            },
            **options,
        )

    # GET EMPLOYEE LEAVE REQUEST BY ID
    async def get_by_employee_and_id(
        self,
        organization_id: str,
        employee_id: str,
        request_id: str,
        session=None,
    ):
        if (
            not ObjectId.is_valid(employee_id)
            or not ObjectId.is_valid(request_id)
        ):
            return None

        options = {}
        if session is not None:
            options["session"] = session

        return await self.collection.find_one(
            {
                "_id": ObjectId(request_id),
                "organization_id": ObjectId(organization_id),
                "employee_id": ObjectId(employee_id),
            },
            **options,
        )

    # GET EMPLOYEE LEAVE REQUESTS
    async def get_by_employee(
        self,
        organization_id: str,
        employee_id: str,
        skip: int = 0,
        limit: int = 20,
        status: str | None = None,
        session=None,
    ):
        if not ObjectId.is_valid(employee_id):
            return []

        query = {
            "organization_id": ObjectId(organization_id),
            "employee_id": ObjectId(employee_id),
        }

        if status is not None:
            query["status"] = status

        options = {}
        if session is not None:
            options["session"] = session

        cursor = self.collection.find(
            query,
            **options,
        ).sort(
            [
                ("created_at", -1),
                ("_id", -1),
            ]
        )

        return await cursor.skip(skip).limit(limit).to_list(
            length=limit,
        )

    # GET ALL ORGANIZATION LEAVE REQUESTS
    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        status: str | None = None,
        employee_id: str | None = None,
        session=None,
    ):
        query = {
            "organization_id": ObjectId(organization_id),
        }

        if status is not None:
            query["status"] = status

        if employee_id is not None:
            if not ObjectId.is_valid(employee_id):
                return []

            query["employee_id"] = ObjectId(employee_id)

        options = {}
        if session is not None:
            options["session"] = session

        cursor = self.collection.find(
            query,
            **options,
        ).sort(
            [
                ("created_at", -1),
                ("_id", -1),
            ]
        )

        return await cursor.skip(skip).limit(limit).to_list(
            length=limit,
        )

    # UPDATE LEAVE REQUEST
    async def update(
        self,
        organization_id: str,
        request_id: str,
        update_data: dict,
        session=None,
    ):
        if not ObjectId.is_valid(request_id):
            return None

        data = update_data.copy()

        for field in ("start_date", "end_date"):
            value = data.get(field)
            if hasattr(value, "isoformat"):
                data[field] = value.isoformat()

        data["updated_at"] = datetime.now(timezone.utc)

        options = {}
        if session is not None:
            options["session"] = session

        result = await self.collection.update_one(
            {
                "_id": ObjectId(request_id),
                "organization_id": ObjectId(organization_id),
                "status": "pending",
            },
            {
                "$set": data,
            },
            **options,
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            request_id,
            session=session,
        )

    # REVIEW LEAVE REQUEST
    async def review(
        self,
        organization_id: str,
        request_id: str,
        new_status: str,
        reviewed_by: str,
        review_comment: str | None = None,
        session=None,
    ):
        if (
            not ObjectId.is_valid(request_id)
            or not ObjectId.is_valid(reviewed_by)
        ):
            return None

        now = datetime.now(timezone.utc)

        options = {}
        if session is not None:
            options["session"] = session

        result = await self.collection.update_one(
            {
                "_id": ObjectId(request_id),
                "organization_id": ObjectId(organization_id),
                "status": "pending",
            },
            {
                "$set": {
                    "status": new_status,
                    "reviewed_by": ObjectId(reviewed_by),
                    "review_comment": review_comment,
                    "reviewed_at": now,
                    "updated_at": now,
                }
            },
            **options,
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            request_id,
            session=session,
        )

    # CANCEL PENDING LEAVE REQUEST
    async def cancel(
        self,
        organization_id: str,
        employee_id: str,
        request_id: str,
        session=None,
    ):
        if (
            not ObjectId.is_valid(employee_id)
            or not ObjectId.is_valid(request_id)
        ):
            return None

        now = datetime.now(timezone.utc)

        options = {}
        if session is not None:
            options["session"] = session

        result = await self.collection.update_one(
            {
                "_id": ObjectId(request_id),
                "organization_id": ObjectId(organization_id),
                "employee_id": ObjectId(employee_id),
                "status": "pending",
            },
            {
                "$set": {
                    "status": "cancelled",
                    "updated_at": now,
                }
            },
            **options,
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            request_id,
            session=session,
        )


    
    # CHECK OVERLAPPING LEAVE REQUESTS
    async def get_overlapping(
        self,
        organization_id: str,
        employee_id: str,
        start_date,
        end_date,
        exclude_request_id: str | None = None,
        session=None,
    ):
        if not ObjectId.is_valid(employee_id):
            return []

        if hasattr(start_date, "isoformat"):
            start_date = start_date.isoformat()

        if hasattr(end_date, "isoformat"):
            end_date = end_date.isoformat()

        query = {
            "organization_id": ObjectId(organization_id),
            "employee_id": ObjectId(employee_id),
            "status": {
                "$in": ["pending", "approved"]
            },
            "start_date": {
                "$lte": end_date
            },
            "end_date": {
                "$gte": start_date
            }
        }

        if exclude_request_id is not None:
            if not ObjectId.is_valid(exclude_request_id):
                return []

            query["_id"] = {
                "$ne": ObjectId(exclude_request_id)
            }

        options = {}

        if session is not None:
            options["session"] = session

        cursor = self.collection.find(
            query,
            **options
        )

        return await cursor.to_list(length=None)


    async def get_approved_overlapping(
        self,
        organization_id: str,
        employee_id: str,
        start_date,
        end_date,
    ):
        if (
            not ObjectId.is_valid(organization_id)
            or not ObjectId.is_valid(employee_id)
        ):
            return []

        if hasattr(start_date, "isoformat"):
            start_date = start_date.isoformat()

        if hasattr(end_date, "isoformat"):
            end_date = end_date.isoformat()

        cursor = self.collection.find(
            {
                "organization_id": ObjectId(organization_id),
                "employee_id": ObjectId(employee_id),
                "status": "approved",
                "start_date": {"$lte": end_date},
                "end_date": {"$gte": start_date},
            }
        )

        return await cursor.to_list(length=None)

    async def count_pending_by_organization(
        self,
        organization_id: str,
    ) -> int:
        if not ObjectId.is_valid(organization_id):
            return 0

        return await self.collection.count_documents({
            "organization_id": ObjectId(organization_id),
            "status": "pending",
        })