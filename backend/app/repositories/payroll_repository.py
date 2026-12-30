from app.core.public_codes import assign_code
from datetime import datetime, timezone

from bson import ObjectId
from decimal import Decimal
from bson.decimal128 import Decimal128


class PayrollRepository:
    def __init__(self, db):
        self.collection = db.payroll_runs

    def _prepare_document(self, value):
        if isinstance(value, Decimal):
            return Decimal128(value)

        if isinstance(value, dict):
            return {
                key: self._prepare_document(item)
                for key, item in value.items()
            }

        if isinstance(value, list):
            return [self._prepare_document(item) for item in value]

        return value

    def _serialize_document(self, value):
        if isinstance(value, ObjectId):
            return str(value)

        if isinstance(value, Decimal128):
            return str(value.to_decimal())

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

    async def create(
        self,
        organization_id: str,
        payroll_run_data: dict,
    ):
        data = payroll_run_data.copy()

        for field in ("period_start", "period_end"):
            value = data.get(field)
            if value is not None and hasattr(value, "isoformat"):
                data[field] = value.isoformat()

        data["organization_id"] = ObjectId(organization_id)

        now = datetime.now(timezone.utc)
        data["status"] = "draft"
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
        payroll_run_id: str,
    ):
        if not ObjectId.is_valid(payroll_run_id):
            return None

        document = await self.collection.find_one({
            "_id": ObjectId(payroll_run_id),
            "organization_id": ObjectId(organization_id),
        })

        return self._serialize_document(document) if document else None

    async def save_employee_results(
        self,
        organization_id: str,
        payroll_run_id: str,
        employee_results: list[dict],
    ):
        if not ObjectId.is_valid(organization_id):
            return None

        if not ObjectId.is_valid(payroll_run_id):
            return None

        results = self._prepare_document(employee_results)

        write = await self.collection.update_one(
            {
                "_id": ObjectId(payroll_run_id),
                "organization_id": ObjectId(organization_id),
                "status": "draft",
                "attendance_ot_keys.0": {"$exists": False},
            },
            {
                "$set": {
                    "employee_results": results,
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )

        if not write.matched_count:
            raise ValueError("Draft unavailable or reviewed overtime exists. Remove overtime entries before recalculating.")

        return await self.get_by_id(
            organization_id,
            payroll_run_id,
        )

    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
    ):
        cursor = self.collection.find({
            "organization_id": ObjectId(organization_id),
        }).sort("created_at", -1)

        documents = await cursor.skip(skip).limit(limit).to_list(
            length=limit
        )

        return self._serialize_document(documents)

    async def update_status(
        self,
        organization_id: str,
        payroll_run_id: str,
        expected_status: str,
        new_status: str,
        remarks: str | None = None,
    ):
        if not ObjectId.is_valid(organization_id):
            return None

        if not ObjectId.is_valid(payroll_run_id):
            return None

        update_fields = {
            "status": new_status,
            "updated_at": datetime.now(timezone.utc),
        }

        if remarks is not None:
            update_fields["status_remarks"] = remarks

        result = await self.collection.update_one(
            {
                "_id": ObjectId(payroll_run_id),
                "organization_id": ObjectId(organization_id),
                "status": expected_status,
            },
            {"$set": update_fields, **({"$unset": {"attendance_ot_keys": ""}} if new_status == "rejected" else {})},
        )

        if result.modified_count != 1:
            return None

        return await self.get_by_id(
            organization_id,
            payroll_run_id,
        )