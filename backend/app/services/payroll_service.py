from app.services.calendar_rules import applies
from bson import ObjectId
from app.repositories.leave_request_repository import LeaveRequestRepository
from app.repositories.leave_type_repository import LeaveTypeRepository
from app.repositories.holiday_repository import HolidayRepository
from app.repositories.payroll_repository import PayrollRepository
from datetime import date
from app.repositories.salary_structure_repository import SalaryStructureRepository
from app.services.payroll_calculator import PayrollCalculator

class PayrollService:
    def __init__(self, db):
        self.db = db
        self.repository = PayrollRepository(db)
        self.leave_request_repository = LeaveRequestRepository(db)
        self.leave_type_repository = LeaveTypeRepository(db)
        self.salary_structure_repository = SalaryStructureRepository(db)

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

    async def get_unpaid_leave_requests(
        self,
        organization_id: str,
        employee_id: str,
        period_start,
        period_end,
    ) -> list[dict]:
        requests = await self.leave_request_repository.get_approved_overlapping(
            organization_id,
            employee_id,
            period_start,
            period_end,
        )

        unpaid_requests = []

        for leave_request in requests:
            leave_type_id = leave_request.get("leave_type_id")

            if not leave_type_id:
                continue

            leave_type = await self.leave_type_repository.get_by_id(
                organization_id,
                str(leave_type_id),
            )

            if not leave_type:
                continue

            enriched_request = {
                **leave_request,
                "is_paid": leave_type.get("is_paid", True),
            }

            unpaid_requests.append(enriched_request)

        return unpaid_requests

    async def get_payroll_calendar(
        self,
        organization_id: str,
        period_start,
        period_end,
    ) -> dict:
        await self._validate_organization(organization_id)

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active",
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

        working_days = organization.get("working_days")

        if not working_days:
            raise ValueError(
                "Organization working_days must be configured before payroll"
            )

        holiday_repository = HolidayRepository(self.db)
        holidays = await holiday_repository.get_active_between(
            organization_id,
            period_start,
            period_end,
        )

        return {
            "working_days": working_days,
            "holidays": holidays,
        }

    async def calculate_employee_result(
        self,
        organization_id: str,
        payroll_run_id: str,
        employee_id: str,
    ) -> dict:
        payroll_run = await self.get_by_id(
            organization_id,
            payroll_run_id,
        )

        if not payroll_run:
            raise ValueError("Payroll run not found")

        if payroll_run.get("status") != "draft":
            raise ValueError("Only draft payroll runs can be calculated")

        period_start = date.fromisoformat(payroll_run["period_start"])
        period_end = date.fromisoformat(payroll_run["period_end"])

        employee = await self.db.employees.find_one({
            "_id": ObjectId(employee_id),
            "organization_id": ObjectId(organization_id),
            "status": "active",
        })

        if not employee:
            raise ValueError("Active employee not found")

        salary_structure = (
            await self.salary_structure_repository.get_for_employee_on_date(
                organization_id,
                employee_id,
                period_start,
            )
        )

        if not salary_structure:
            raise ValueError(
                f"No active salary structure found for employee {employee_id}"
            )

        calendar = await self.get_payroll_calendar(
            organization_id,
            period_start,
            period_end,
        )

        calendar["holidays"] = [h for h in calendar["holidays"] if applies(h, employee)]
        scheduled_days = PayrollCalculator.count_scheduled_working_days(
            calendar["working_days"],
            calendar["holidays"],
            period_start,
            period_end,
        )

        if scheduled_days == 0:
            raise ValueError("Payroll period has no scheduled working days")

        leave_requests = await self.get_unpaid_leave_requests(
            organization_id,
            employee_id,
            period_start,
            period_end,
        )

        unpaid_leave_days = PayrollCalculator.count_unpaid_leave_days(
            leave_requests,
            calendar["working_days"],
            calendar["holidays"],
            period_start,
            period_end,
        )

        calculation = PayrollCalculator.calculate_employee_pay(
            components=salary_structure["components"],
            scheduled_working_days=scheduled_days,
            unpaid_leave_days=unpaid_leave_days,
        )

        return {
            "employee_id": employee_id,
            "salary_structure_id": salary_structure["_id"],
            "currency": salary_structure["currency"],
            **calculation,
        }

    async def calculate_payroll_run(
        self,
        organization_id: str,
        payroll_run_id: str,
    ):
        payroll_run = await self.get_by_id(
            organization_id,
            payroll_run_id,
        )

        if not payroll_run:
            raise ValueError("Payroll run not found")

        if payroll_run.get("status") != "draft":
            raise ValueError("Only draft payroll runs can be calculated")

        employees = await self.db.employees.find(
            {
                "organization_id": ObjectId(organization_id),
                "status": "active",
            },
            {"_id": 1},
        ).to_list(length=None)

        if not employees:
            raise ValueError("No active employees found for this organization")

        employee_results = []

        for employee in employees:
            employee_id = str(employee["_id"])

            result = await self.calculate_employee_result(
                organization_id,
                payroll_run_id,
                employee_id,
            )

            employee_results.append(result)

        return await self.save_employee_results(
            organization_id,
            payroll_run_id,
            employee_results,
        )

    async def update_payroll_status(
        self,
        organization_id: str,
        payroll_run_id: str,
        new_status: str,
        remarks: str | None = None,
    ):
        payroll_run = await self.get_by_id(
            organization_id,
            payroll_run_id,
        )

        if not payroll_run:
            raise ValueError("Payroll run not found")

        current_status = payroll_run.get("status")

        allowed_transitions = {
            "draft": {"pending_approval"},
            "pending_approval": {"approved", "rejected"},
        }

        if new_status not in allowed_transitions.get(current_status, set()):
            raise ValueError(
                f"Cannot change payroll status from "
                f"{current_status} to {new_status}"
            )

        if current_status == "draft" and new_status == "pending_approval":
            if not payroll_run.get("employee_results"):
                raise ValueError(
                    "Calculate payroll before submitting for approval"
                )

        updated_run = await self.repository.update_status(
            organization_id=organization_id,
            payroll_run_id=payroll_run_id,
            expected_status=current_status,
            new_status=new_status,
            remarks=remarks,
        )

        if not updated_run:
            raise ValueError(
                "Payroll status was not updated; it may have changed concurrently"
            )

        return updated_run

    async def get_employee_payslip(
        self,
        organization_id: str,
        payroll_run_id: str,
        employee_id: str,
    ) -> dict:
        payroll_run = await self.get_by_id(
            organization_id,
            payroll_run_id,
        )

        if not payroll_run:
            raise ValueError("Payroll run not found")

        if payroll_run.get("status") != "approved":
            raise ValueError("Payslip is only available for approved payroll runs")

        employee_result = next(
            (
                result
                for result in payroll_run.get("employee_results", [])
                if result.get("employee_id") == employee_id
            ),
            None,
        )

        if not employee_result:
            raise ValueError("Payslip not found for this employee")

        return {
            "payroll_run_id": payroll_run_id,
            "period_start": payroll_run["period_start"],
            "period_end": payroll_run["period_end"],
            **employee_result,
        }