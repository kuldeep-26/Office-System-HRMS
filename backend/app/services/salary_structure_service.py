from bson import ObjectId
from datetime import date
from app.repositories.salary_structure_repository import (
    SalaryStructureRepository,
)


class SalaryStructureService:
    def __init__(self, db):
        self.db = db
        self.repository = SalaryStructureRepository(db)

    async def _validate_organization(self, organization_id: str):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active",
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

    async def _validate_assignment(self, organization_id: str, data: dict):
        organization_object_id = ObjectId(organization_id)

        employee_id = data.get("employee_id")
        if employee_id is not None:
            if not ObjectId.is_valid(employee_id):
                raise ValueError("Invalid employee_id")

            employee = await self.db.employees.find_one({
                "_id": ObjectId(employee_id),
                "organization_id": organization_object_id,
                "status": "active",
            })

            if not employee:
                raise ValueError(
                    "Employee not found, inactive, or belongs to another organization"
                )

        grade_id = data.get("grade_id")
        if grade_id is not None:
            if not ObjectId.is_valid(grade_id):
                raise ValueError("Invalid grade_id")

            # The project ZIP does not currently include a grade module.
            # This lookup assumes a grades collection will be implemented.
            grade = await self.db.grades.find_one({
                "_id": ObjectId(grade_id),
                "organization_id": organization_object_id,
                "status": "active",
            })

            if not grade:
                raise ValueError(
                    "Grade not found, inactive, or belongs to another organization"
                )

    async def create(
        self,
        organization_id: str,
        salary_structure_data: dict,
    ):
        await self._validate_organization(organization_id)
        await self._validate_assignment(
            organization_id,
            salary_structure_data,
        )

        return await self.repository.create(
            organization_id,
            salary_structure_data,
        )

    async def get_by_id(
        self,
        organization_id: str,
        salary_structure_id: str,
    ):
        await self._validate_organization(organization_id)

        return await self.repository.get_by_id(
            organization_id,
            salary_structure_id,
        )

    async def get_all(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
    ):
        await self._validate_organization(organization_id)

        if skip < 0:
            raise ValueError("skip cannot be negative")

        if limit < 1 or limit > 100:
            raise ValueError("limit must be between 1 and 100")

        return await self.repository.get_all(
            organization_id,
            skip,
            limit,
        )

    async def get_effective_for_employee(
        self,
        organization_id: str,
        employee_id: str,
        period_start: date,
        period_end: date,
    ):
        await self._validate_organization(organization_id)

        if period_end < period_start:
            raise ValueError("period_end cannot be earlier than period_start")

        return await self.repository.get_effective_for_employee(
            organization_id=organization_id,
            employee_id=employee_id,
            period_start=period_start.isoformat(),
            period_end=period_end.isoformat(),
        )