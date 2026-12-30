from app.core.public_codes import assign_code
from datetime import datetime, timezone
from decimal import Decimal

from bson import ObjectId
from bson.decimal128 import Decimal128


class SalaryStructureRepository:
    def __init__(self, db):
        self.collection = db.salary_structures

    def _serialize_document(self, value):
        if isinstance(value, ObjectId):
            return str(value)

        if isinstance(value, Decimal128):
            return str(value.to_decimal())

        if isinstance(value, Decimal):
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

    def _prepare_data(self, salary_structure_data: dict) -> dict:
        data = salary_structure_data.copy()

        # Convert optional employee/grade references.
        for field in ("employee_id", "grade_id"):
            value = data.get(field)
            if value is not None:
                data[field] = ObjectId(value)

        # Store component money/percentage values as Decimal128.
        components = []
        for component in data.get("components", []):
            item = component.copy()

            for field in ("amount", "percentage"):
                value = item.get(field)
                if isinstance(value, Decimal):
                    item[field] = Decimal128(value)

            components.append(item)

        data["components"] = components

        # Store dates consistently as ISO date strings.
        for field in ("effective_from", "effective_to"):
            value = data.get(field)
            if value is not None and hasattr(value, "isoformat"):
                data[field] = value.isoformat()

        return data

    async def create(
        self,
        organization_id: str,
        salary_structure_data: dict,
    ):
        data = self._prepare_data(salary_structure_data)
        data["organization_id"] = ObjectId(organization_id)

        now = datetime.now(timezone.utc)
        data["status"] = "active"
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
        salary_structure_id: str,
    ):
        if not ObjectId.is_valid(salary_structure_id):
            return None

        document = await self.collection.find_one({
            "_id": ObjectId(salary_structure_id),
            "organization_id": ObjectId(organization_id),
        })

        return self._serialize_document(document) if document else None

    async def get_effective_for_employee(
        self,
        organization_id: str,
        employee_id: str,
        period_start: str,
        period_end: str,
    ):
        if not ObjectId.is_valid(organization_id):
            return None

        if not ObjectId.is_valid(employee_id):
            return None

        document = await self.collection.find_one(
            {
                "organization_id": ObjectId(organization_id),
                "employee_id": ObjectId(employee_id),
                "status": "active",
                "effective_from": {"$lte": period_end},
                "$or": [
                    {"effective_to": None},
                    {"effective_to": {"$gte": period_start}},
                ],
            },
            sort=[("effective_from", -1)],
        )

        return self._serialize_document(document) if document else None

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

    async def get_for_employee_on_date(
        self,
        organization_id: str,
        employee_id: str,
        payroll_date,
    ):
        if not ObjectId.is_valid(organization_id):
            return None

        if not ObjectId.is_valid(employee_id):
            return None

        if hasattr(payroll_date, "isoformat"):
            payroll_date = payroll_date.isoformat()

        document = await self.collection.find_one(
            {
                "organization_id": ObjectId(organization_id),
                "employee_id": ObjectId(employee_id),
                "status": "active",
                "effective_from": {"$lte": payroll_date},
                "$or": [
                    {"effective_to": None},
                    {"effective_to": {"$gte": payroll_date}},
                ],
            },
            sort=[("effective_from", -1)],
        )

        return self._serialize_document(document) if document else None