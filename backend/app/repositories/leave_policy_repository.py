from app.core.public_codes import assign_code
from bson.decimal128 import Decimal128
from decimal import Decimal
from datetime import date, datetime, time, timezone

from bson import ObjectId


class LeavePolicyRepository:

    def __init__(self, db):
        self.collection = db.leave_policies
        self.leave_types = db.leave_types

    async def create(
        self,
        organization_id: str,
        policy_data: dict,
        session=None
    ):
        options = {}

        if session is not None:
            options["session"] = session

        data = policy_data.copy()

        data["organization_id"] = ObjectId(organization_id)
        data["leave_type_id"] = ObjectId(data["leave_type_id"])

        data["effective_from"] = self._normalize_policy_date(
            data["effective_from"]
        )

        data["effective_to"] = self._normalize_policy_date(
            data.get("effective_to")
        )

        for field in (
            "annual_entitlement",
            "carry_forward_limit",
            "max_balance"
        ):
            value = data[field]
            if isinstance(value, Decimal):
                data[field] = Decimal128(value)

        now = datetime.now(timezone.utc)

        data["status"] = "active"
        data["created_at"] = now
        data["updated_at"] = now

        await assign_code(self.collection, data)
        result = await self.collection.insert_one(
            data,
            **options
        )

        return await self.get_by_id(
            organization_id,
            str(result.inserted_id),
            session=session
        )

    async def get_by_id(
        self,
        organization_id: str,
        policy_id: str,
        session=None
    ):
        if not ObjectId.is_valid(policy_id):
            return None

        options = {}

        if session is not None:
            options["session"] = session

        return await self.collection.find_one(
            {
                "_id": ObjectId(policy_id),
                "organization_id": ObjectId(organization_id)
            },
            **options
        )

    async def get_by_leave_type(
        self,
        organization_id: str,
        leave_type_id: str,
        status: str | None = None,
        session=None
    ):
        if not ObjectId.is_valid(leave_type_id):
            return []

        options = {}

        if session is not None:
            options["session"] = session

        query = {
            "organization_id": ObjectId(organization_id),
            "leave_type_id": ObjectId(leave_type_id)
        }

        if status is not None:
            query["status"] = status

        cursor = self.collection.find(
            query,
            **options
        ).sort(
            [("effective_from", -1), ("_id", -1)]
        )

        return await cursor.to_list(length=100)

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

        cursor = self.collection.find(query).sort(
            [("created_at", -1), ("_id", -1)]
        )

        return await cursor.skip(skip).limit(limit).to_list(
            length=limit
        )

    async def update(
        self,
        organization_id: str,
        policy_id: str,
        update_data: dict,
        session=None
    ):
        if not ObjectId.is_valid(policy_id):
            return None

        options = {}

        if session is not None:
            options["session"] = session

        data = update_data.copy()

        for field in ("effective_from", "effective_to"):
            if field in data:
                data[field] = self._normalize_policy_date(data[field])

        for field in (
            "annual_entitlement",
            "carry_forward_limit",
            "max_balance"
        ):
            if field in data and isinstance(data[field], Decimal):
                data[field] = Decimal128(data[field])

        data["updated_at"] = datetime.now(timezone.utc)

        result = await self.collection.update_one(
            {
                "_id": ObjectId(policy_id),
                "organization_id": ObjectId(organization_id)
            },
            {"$set": data},
            **options
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            policy_id,
            session=session
        )

    async def update_status(
        self,
        organization_id: str,
        policy_id: str,
        new_status: str,
        session=None
    ):
        if not ObjectId.is_valid(policy_id):
            return None

        options = {}

        if session is not None:
            options["session"] = session

        result = await self.collection.update_one(
            {
                "_id": ObjectId(policy_id),
                "organization_id": ObjectId(organization_id)
            },
            {
                "$set": {
                    "status": new_status,
                    "updated_at": datetime.now(timezone.utc)
                }
            },
            **options
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            policy_id,
            session=session
        )

    @staticmethod
    def _normalize_policy_date(value):
        if value is None:
            return None

        if isinstance(value, datetime):
            if value.tzinfo is None:
                return value.replace(tzinfo=timezone.utc)

            return value.astimezone(timezone.utc)

        if isinstance(value, date):
            return datetime.combine(
                value,
                time.min,
                tzinfo=timezone.utc
            )

        raise ValueError("Invalid policy date")

    async def acquire_policy_lock(
        self,
        organization_id: str,
        leave_type_id: str,
        session
    ):
        if not ObjectId.is_valid(organization_id):
            return False

        if not ObjectId.is_valid(leave_type_id):
            return False

        result = await self.leave_types.update_one(
            {
                "_id": ObjectId(leave_type_id),
                "organization_id": ObjectId(organization_id),
                "status": "active"
            },
            {
                "$inc": {
                    "policy_revision": 1
                }
            },
            session=session
        )

        return result.matched_count == 1
