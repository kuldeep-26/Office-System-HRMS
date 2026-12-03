from datetime import datetime, timezone
from decimal import Decimal

from bson import ObjectId
from bson.decimal128 import Decimal128


class SalaryStructureRepository:
    def __init__(self, db):
        self.collection = db.salary_structures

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

        return await self.collection.find_one({
            "_id": ObjectId(salary_structure_id),
            "organization_id": ObjectId(organization_id),
        })

    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
    ):
        cursor = self.collection.find({
            "organization_id": ObjectId(organization_id),
        }).sort("created_at", -1)

        return await cursor.skip(skip).limit(limit).to_list(
            length=limit
        )