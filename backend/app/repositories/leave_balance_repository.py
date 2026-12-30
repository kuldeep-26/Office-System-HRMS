from app.core.public_codes import assign_code

from datetime import datetime, timezone

from bson import ObjectId
from bson.decimal128 import Decimal128
from decimal import Decimal


class LeaveBalanceRepository:

    def __init__(self, db):
        self.collection = db.leave_balances

    @staticmethod
    def _to_decimal128(value):
        if isinstance(value, Decimal):
            return Decimal128(value)
        return value

    async def create(self, organization_id, balance_data, session=None):

        data = balance_data.copy()

        data["organization_id"] = ObjectId(organization_id)
        data["employee_id"] = ObjectId(data["employee_id"])
        data["leave_type_id"] = ObjectId(data["leave_type_id"])
        data["policy_id"] = ObjectId(data["policy_id"])

        decimal_fields = (
            "opening_balance",
            "accrued",
            "carry_forward",
            "adjusted",
            "used",
            "pending",
            "available_balance"
        )

        for field in decimal_fields:
            data[field] = self._to_decimal128(data[field])

        now = datetime.now(timezone.utc)

        data["created_at"] = now
        data["updated_at"] = now

        options = {}
        if session is not None:
            options["session"] = session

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
        organization_id,
        balance_id,
        session=None
    ):

        if not ObjectId.is_valid(balance_id):
            return None

        options = {}
        if session is not None:
            options["session"] = session

        return await self.collection.find_one(
            {
                "_id": ObjectId(balance_id),
                "organization_id": ObjectId(organization_id)
            },
            **options
        )

    async def get_by_employee_leave_type(
        self,
        organization_id,
        employee_id,
        leave_type_id,
        year,
        session=None
    ):

        if (
            not ObjectId.is_valid(employee_id)
            or not ObjectId.is_valid(leave_type_id)
        ):
            return None

        options = {}
        if session is not None:
            options["session"] = session

        return await self.collection.find_one(
            {
                "organization_id": ObjectId(organization_id),
                "employee_id": ObjectId(employee_id),
                "leave_type_id": ObjectId(leave_type_id),
                "year": year
            },
            **options
        )

    async def get_by_employee(
        self,
        organization_id,
        employee_id,
        year,
        session=None
    ):

        if not ObjectId.is_valid(employee_id):
            return []

        options = {}
        if session is not None:
            options["session"] = session

        cursor = self.collection.find(
            {
                "organization_id": ObjectId(organization_id),
                "employee_id": ObjectId(employee_id),
                "year": year
            },
            **options
        ).sort(
            [("leave_type_id", 1)]
        )

        return await cursor.to_list(length=100)

    async def update(
        self,
        organization_id,
        balance_id,
        update_data,
        session=None
    ):

        if not ObjectId.is_valid(balance_id):
            return None

        data = update_data.copy()

        decimal_fields = (
            "opening_balance",
            "accrued",
            "carry_forward",
            "adjusted",
            "used",
            "pending",
            "available_balance"
        )

        for field in decimal_fields:
            if field in data:
                data[field] = self._to_decimal128(data[field])

        data["updated_at"] = datetime.now(timezone.utc)

        options = {}
        if session is not None:
            options["session"] = session

        result = await self.collection.update_one(
            {
                "_id": ObjectId(balance_id),
                "organization_id": ObjectId(organization_id)
            },
            {"$set": data},
            **options
        )

        if result.matched_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            balance_id,
            session=session
        )

    
    # ATOMIC PENDING BALANCE RESERVATION

    async def reserve_pending(
        self,
        organization_id: str,
        balance_id: str,
        amount,
        session=None,
    ):
        if not ObjectId.is_valid(balance_id):
            return None

        amount_decimal = (
            amount.to_decimal()
            if isinstance(amount, Decimal128)
            else Decimal(str(amount))
        )

        if amount_decimal <= 0:
            raise ValueError("Reservation amount must be greater than zero")

        positive_amount = Decimal128(amount_decimal)
        negative_amount = Decimal128(-amount_decimal)

        options = {}

        if session is not None:
            options["session"] = session

        result = await self.collection.update_one(
            {
                "_id": ObjectId(balance_id),
                "organization_id": ObjectId(organization_id),
                "available_balance": {
                    "$gte": positive_amount
                },
            },
            {
                "$inc": {
                    "pending": positive_amount,
                    "available_balance": negative_amount,
                },
                "$set": {
                    "updated_at": datetime.now(timezone.utc)
                },
            },
            **options,
        )

        if result.modified_count == 0:
            return None

        return await self.get_by_id(
            organization_id,
            balance_id,
            session=session,
        )

