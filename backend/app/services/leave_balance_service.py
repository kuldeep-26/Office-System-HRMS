
from datetime import date, datetime
from zoneinfo import ZoneInfo
from decimal import Decimal

from bson import ObjectId
from bson.decimal128 import Decimal128
from pymongo.errors import DuplicateKeyError

from app.repositories.employee_repository import EmployeeRepository
from app.repositories.leave_policy_repository import LeavePolicyRepository
from app.repositories.leave_balance_repository import LeaveBalanceRepository


class LeaveBalanceService:

    def __init__(self, db):
        self.db = db
        self.employee_repository = EmployeeRepository(db)
        self.policy_repository = LeavePolicyRepository(db)
        self.repository = LeaveBalanceRepository(db)

    # --------------------------------------------------
    # ORGANIZATION VALIDATION
    # --------------------------------------------------

    async def _validate_organization(self, organization_id):

        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active"
        })

        if not organization:
            raise ValueError("Active organization not found")

        return organization

    # --------------------------------------------------
    # EMPLOYEE VALIDATION
    # --------------------------------------------------

    async def _validate_employee(
        self,
        organization_id,
        employee_id
    ):

        if not ObjectId.is_valid(employee_id):
            raise ValueError("Invalid employee ID")

        employee = await self.employee_repository.get_by_id(
            organization_id,
            employee_id
        )

        if not employee:
            raise ValueError(
                "Employee does not belong to this organization"
            )

        if employee.get("status") != "active":
            raise ValueError("Employee is not active")

        joining_date = employee.get("joining_date")

        if not joining_date:
            raise ValueError(
                "Employee joining date is required"
            )

        try:
            joining_date = date.fromisoformat(joining_date)
        except (TypeError, ValueError):
            raise ValueError(
                "Employee joining date must use YYYY-MM-DD format"
            )

        return employee, joining_date

    # --------------------------------------------------
    # LEAVE TYPE VALIDATION
    # --------------------------------------------------

    async def _validate_leave_type(
        self,
        organization_id,
        leave_type_id
    ):

        if not ObjectId.is_valid(leave_type_id):
            raise ValueError("Invalid leave type ID")

        leave_type = await self.db.leave_types.find_one({
            "_id": ObjectId(leave_type_id),
            "organization_id": ObjectId(organization_id),
            "status": "active"
        })

        if not leave_type:
            raise ValueError(
                "Active leave type not found in this organization"
            )

        return leave_type

    # --------------------------------------------------
    # DATE NORMALIZATION
    # --------------------------------------------------

    @staticmethod
    def _to_date(value):

        if isinstance(value, datetime):
            return value.date()

        if isinstance(value, date):
            return value

        raise ValueError("Invalid policy date")

    # --------------------------------------------------
    # POLICY SELECTION
    # --------------------------------------------------

    async def _get_applicable_policy(
        self,
        organization_id,
        leave_type_id,
        year
    ):

        policies = await self.policy_repository.get_by_leave_type(
            organization_id,
            leave_type_id,
            status="active"
        )

        year_start = date(year, 1, 1)
        year_end = date(year, 12, 31)

        applicable_policies = []

        for policy in policies:

            policy_start = self._to_date(
                policy["effective_from"]
            )

            policy_end = policy.get("effective_to")

            if policy_end is not None:
                policy_end = self._to_date(policy_end)

            if (
                policy_start <= year_end
                and (
                    policy_end is None
                    or policy_end >= year_start
                )
            ):
                applicable_policies.append(policy)

        if not applicable_policies:
            raise ValueError(
                "No active leave policy exists for this leave type and year"
            )

        if len(applicable_policies) > 1:
            raise ValueError(
                "Multiple active policies apply to this year. "
                "Please resolve the policy date ranges."
            )

        return applicable_policies[0]

    # --------------------------------------------------
    # SERVICE ELIGIBILITY
    # --------------------------------------------------

    @staticmethod
    def _is_service_eligible(
        joining_date,
        minimum_service_days,
        as_of_date
    ):

        service_days = (as_of_date - joining_date).days

        return service_days >= minimum_service_days

    # --------------------------------------------------
    # INITIAL ACCRUAL CALCULATION
    # --------------------------------------------------


    @staticmethod
    def _calculate_initial_accrual(
        policy,
        joining_date,
        year,
        today
    ):
        annual_entitlement = policy["annual_entitlement"]

        if isinstance(annual_entitlement, Decimal128):
            annual_entitlement = annual_entitlement.to_decimal()
        else:
            annual_entitlement = Decimal(str(annual_entitlement))

        minimum_service_days = int(
            policy.get("minimum_service_days", 0)
        )

        policy_start = LeaveBalanceService._to_date(
            policy["effective_from"]
        )

        policy_end = policy.get("effective_to")

        if policy_end is not None:
            policy_end = LeaveBalanceService._to_date(policy_end)

        year_start = date(year, 1, 1)
        year_end = date(year, 12, 31)

        # Check whether the policy applies to the requested year.
        if (
            policy_start > year_end
            or (policy_end is not None and policy_end < year_start)
        ):
            return Decimal("0.00")

        frequency = policy["accrual_frequency"]

        # YEARLY ACCRUAL
        if frequency == "yearly":

            if (
                policy_start <= year_start
                and (policy_end is None or policy_end >= year_start)
                and joining_date <= year_start
                and LeaveBalanceService._is_service_eligible(
                    joining_date,
                    minimum_service_days,
                    year_start
                )
            ):
                return annual_entitlement

            return Decimal("0.00")

        # MONTHLY ACCRUAL
        if frequency == "monthly":

            accrual_start = max(
                year_start,
                policy_start,
                joining_date
            )

            accrual_end = min(
                year_end,
                policy_end or year_end,
                today
            )

            if accrual_end < accrual_start:
                return Decimal("0.00")

            monthly_entitlement = annual_entitlement / Decimal("12")
            total = Decimal("0.00")

            current_month = date(
                accrual_start.year,
                accrual_start.month,
                1
            )

            while current_month <= accrual_end:

                if (
                    current_month >= policy_start
                    and (policy_end is None or current_month <= policy_end)
                    and current_month >= joining_date
                    and LeaveBalanceService._is_service_eligible(
                        joining_date,
                        minimum_service_days,
                        current_month
                    )
                ):
                    total += monthly_entitlement

                if current_month.month == 12:
                    current_month = date(
                        current_month.year + 1,
                        1,
                        1
                    )
                else:
                    current_month = date(
                        current_month.year,
                        current_month.month + 1,
                        1
                    )

            return total.quantize(Decimal("0.01"))

        raise ValueError("Unsupported accrual frequency")


    # --------------------------------------------------
    # SERIALIZATION
    # --------------------------------------------------

    @staticmethod
    def _serialize(balance):

        if not balance:
            return None

        balance = balance.copy()

        balance["id"] = str(balance.pop("_id"))
        balance["organization_id"] = str(
            balance["organization_id"]
        )
        balance["employee_id"] = str(
            balance["employee_id"]
        )
        balance["leave_type_id"] = str(
            balance["leave_type_id"]
        )
        balance["policy_id"] = str(
            balance["policy_id"]
        )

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

            value = balance.get(field, Decimal("0.00"))

            if isinstance(value, Decimal128):
                balance[field] = value.to_decimal()
            elif not isinstance(value, Decimal):
                balance[field] = Decimal(str(value))

        for field in ("created_at", "updated_at"):

            value = balance.get(field)

            if isinstance(value, datetime):
                balance[field] = value.isoformat()

        return balance

    # --------------------------------------------------
    # INITIALIZE EMPLOYEE LEAVE BALANCE
    # --------------------------------------------------

    async def initialize_balance(
        self,
        organization_id,
        employee_id,
        leave_type_id,
        year
    ):

        org = await self._validate_organization(organization_id)

        if not 2000 <= year <= 2100:
            raise ValueError("Invalid leave year")

        employee, joining_date = await self._validate_employee(
            organization_id,
            employee_id
        )

        await self._validate_leave_type(
            organization_id,
            leave_type_id
        )

        existing = await self.repository.get_by_employee_leave_type(
            organization_id,
            employee_id,
            leave_type_id,
            year
        )

        if existing:
            raise ValueError(
                "Leave balance is already initialized for this employee, "
                "leave type and year"
            )

        policy = await self._get_applicable_policy(
            organization_id,
            leave_type_id,
            year
        )

        minimum_service_days = int(
            policy.get("minimum_service_days", 0)
        )

        # If the employee has not yet completed the required
        # service period by the end of the requested year,
        # do not initialize the balance.

        year_end = date(year, 12, 31)

        if not self._is_service_eligible(
            joining_date,
            minimum_service_days,
            year_end
        ):
            raise ValueError(
                "Employee does not meet the minimum service "
                "requirement for this leave policy"
            )

        today = datetime.now(ZoneInfo(org.get("timezone") or "UTC")).date()

        accrued = self._calculate_initial_accrual(
            policy,
            joining_date,
            year,
            today
        )

        zero = Decimal("0.00")

        balance_data = {
            "employee_id": employee_id,
            "leave_type_id": leave_type_id,
            "policy_id": str(policy["_id"]),
            "year": year,

            "opening_balance": zero,
            "accrued": accrued,
            "carry_forward": zero,
            "adjusted": zero,

            "used": zero,
            "pending": zero,

            "available_balance": accrued
        }

        try:

            balance = await self.repository.create(
                organization_id,
                balance_data
            )

            return self._serialize(balance)

        except DuplicateKeyError:
            raise ValueError(
                "Leave balance already exists for this employee, "
                "leave type and year"
            )

    # --------------------------------------------------
    # GET EMPLOYEE LEAVE BALANCES
    # --------------------------------------------------

    async def get_employee_balances(
        self,
        organization_id,
        employee_id,
        year
    ):

        await self._validate_organization(organization_id)

        await self._validate_employee(
            organization_id,
            employee_id
        )

        if not 2000 <= year <= 2100:
            raise ValueError("Invalid leave year")

        balances = await self.repository.get_by_employee(
            organization_id,
            employee_id,
            year
        )

        return [
            self._serialize(balance)
            for balance in balances
        ]
