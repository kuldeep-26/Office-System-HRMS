from bson import ObjectId

from app.repositories.payroll_repository import PayrollRepository


class PayrollService:
    def __init__(self, db):
        self.db = db
        self.repository = PayrollRepository(db)

    async def _validate_organization(self, organization_id: str):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active",
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

    async def create(
        self,
        organization_id: str,
        payroll_run_data: dict,
    ):
        await self._validate_organization(organization_id)

        period_start = payroll_run_data.get("period_start")
        period_end = payroll_run_data.get("period_end")

        if not period_start or not period_end:
            raise ValueError("period_start and period_end are required")

        if period_end < period_start:
            raise ValueError("period_end cannot be earlier than period_start")

        duplicate = await self.db.payroll_runs.find_one({
            "organization_id": ObjectId(organization_id),
            "period_start": period_start.isoformat(),
            "period_end": period_end.isoformat(),
        })

        if duplicate:
            raise ValueError(
                "A payroll run already exists for this organization and period"
            )

        return await self.repository.create(
            organization_id,
            payroll_run_data,
        )

    async def get_by_id(
        self,
        organization_id: str,
        payroll_run_id: str,
    ):
        await self._validate_organization(organization_id)

        return await self.repository.get_by_id(
            organization_id,
            payroll_run_id,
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

    async def save_employee_results(
        self,
        organization_id: str,
        payroll_run_id: str,
        employee_results: list[dict],
    ):
        await self._validate_organization(organization_id)

        payroll_run = await self.repository.get_by_id(
            organization_id,
            payroll_run_id,
        )

        if not payroll_run:
            raise ValueError("Payroll run not found")

        if payroll_run.get("status") != "draft":
            raise ValueError(
                "Employee results can only be saved to a draft payroll run"
            )

        if not isinstance(employee_results, list):
            raise ValueError("employee_results must be a list")

        return await self.repository.save_employee_results(
            organization_id,
            payroll_run_id,
            employee_results,
        )