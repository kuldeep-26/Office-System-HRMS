from app.core.public_codes import assign_code

from datetime import datetime, timezone
from decimal import Decimal

from bson import ObjectId
from bson.decimal128 import Decimal128


class LeaveBalanceTransactionRepository:

    def __init__(self, db):
        self.collection = db.leave_balance_transactions

    @staticmethod
    def _to_decimal128(value):
        if isinstance(value, Decimal):
            return Decimal128(value)
        return value

    async def create(
        self,
        organization_id,
        transaction_data,
        session=None
    ):

        data = transaction_data.copy()

        object_id_fields = (
            "employee_id",
            "leave_type_id",
            "balance_id",
            "created_by"
        )

        for field in object_id_fields:
            data[field] = ObjectId(data[field])

        if data.get("reference_id"):
            data["reference_id"] = ObjectId(
                data["reference_id"]
            )

        data["organization_id"] = ObjectId(
            organization_id
        )

        decimal_fields = (
            "amount",
            "previous_balance",
            "new_balance"
        )

        for field in decimal_fields:
            data[field] = self._to_decimal128(
                data[field]
            )

        data["created_at"] = datetime.now(timezone.utc)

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
        transaction_id,
        session=None
    ):

        if not ObjectId.is_valid(transaction_id):
            return None

        options = {}

        if session is not None:
            options["session"] = session

        return await self.collection.find_one(
            {
                "_id": ObjectId(transaction_id),
                "organization_id": ObjectId(
                    organization_id
                )
            },
            **options
        )

    async def get_by_idempotency_key(
        self,
        organization_id,
        idempotency_key,
        session=None
    ):

        options = {}

        if session is not None:
            options["session"] = session

        return await self.collection.find_one(
            {
                "organization_id": ObjectId(
                    organization_id
                ),
                "idempotency_key": idempotency_key
            },
            **options
        )

    async def get_by_employee(
        self,
        organization_id,
        employee_id,
        year,
        skip=0,
        limit=50,
        session=None
    ):

        if not ObjectId.is_valid(employee_id):
            return []

        options = {}

        if session is not None:
            options["session"] = session

        cursor = self.collection.find(
            {
                "organization_id": ObjectId(
                    organization_id
                ),
                "employee_id": ObjectId(employee_id),
                "year": year
            },
            **options
        ).sort(
            [
                ("created_at", -1),
                ("_id", -1)
            ]
        )

        return await cursor.skip(skip).limit(limit).to_list(
            length=limit
        )

    async def get_by_balance(
        self,
        organization_id,
        balance_id,
        session=None
    ):

        if not ObjectId.is_valid(balance_id):
            return []

        options = {}

        if session is not None:
            options["session"] = session

        cursor = self.collection.find(
            {
                "organization_id": ObjectId(
                    organization_id
                ),
                "balance_id": ObjectId(balance_id)
            },
            **options
        ).sort(
            [
                ("created_at", 1),
                ("_id", 1)
            ]
        )

        return await cursor.to_list(length=500)

