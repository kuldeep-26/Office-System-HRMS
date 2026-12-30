from app.services.calendar_rules import applies

from datetime import date, datetime, timezone
from decimal import Decimal

from bson import ObjectId
from bson.decimal128 import Decimal128

from app.repositories.leave_request_repository import LeaveRequestRepository
from app.repositories.leave_balance_repository import LeaveBalanceRepository
from app.repositories.leave_balance_transaction_repository import (
    LeaveBalanceTransactionRepository,
)
from app.repositories.leave_policy_repository import LeavePolicyRepository
from app.repositories.employee_repository import EmployeeRepository


class LeaveRequestService:

    def __init__(self, db, mongo_client):
        self.db = db
        self.mongo_client = mongo_client

        self.request_repo = LeaveRequestRepository(db)
        self.balance_repo = LeaveBalanceRepository(db)
        self.transaction_repo = LeaveBalanceTransactionRepository(db)
        self.policy_repo = LeavePolicyRepository(db)
        self.employee_repo = EmployeeRepository(db)

    # ---------------------------------------------------------
    # COMMON HELPERS
    # ---------------------------------------------------------

    @staticmethod
    def _to_decimal(value):
        if isinstance(value, Decimal128):
            return value.to_decimal()

        if isinstance(value, Decimal):
            return value

        return Decimal(str(value or 0))

    @staticmethod
    def _serialize_request(document):
        if document is None:
            return None

        result = document.copy()

        result["id"] = str(result.pop("_id"))
        result["organization_id"] = str(result["organization_id"])
        result["employee_id"] = str(result["employee_id"])
        result["leave_type_id"] = str(result["leave_type_id"])

        if result.get("reviewed_by"):
            result["reviewed_by"] = str(result["reviewed_by"])

        for field in ("created_at", "updated_at", "reviewed_at"):
            if result.get(field):
                result[field] = result[field].isoformat()

        return result

    @staticmethod
    def _parse_date(value):
        if isinstance(value, datetime):
            return value.date()

        if isinstance(value, date):
            return value

        return date.fromisoformat(str(value))

    async def _validate_organization(
        self,
        organization_id,
        session=None,
    ):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        options = {}
        if session is not None:
            options["session"] = session

        organization = await self.db.organizations.find_one(
            {
                "_id": ObjectId(organization_id),
                "status": "active",
            },
            **options,
        )

        if organization is None:
            raise ValueError("Active organization not found")

        working_days = organization.get("working_days")

        if not working_days:
            raise ValueError(
                "Organization working days are not configured"
            )

        return organization

    async def _validate_employee(
        self,
        organization_id,
        employee_id,
        session=None,
    ):
        if not ObjectId.is_valid(employee_id):
            raise ValueError("Invalid employee ID")

        options = {}
        if session is not None:
            options["session"] = session

        employee = await self.db.employees.find_one(
            {
                "_id": ObjectId(employee_id),
                "organization_id": ObjectId(organization_id),
                "status": "active",
            },
            **options,
        )

        if employee is None:
            raise ValueError("Active employee not found")

        joining_date = employee.get("joining_date")

        if not joining_date:
            raise ValueError("Employee joining date is required")

        joining_date = self._parse_date(joining_date)

        return employee, joining_date

    async def _validate_leave_type(
        self,
        organization_id,
        leave_type_id,
        session=None,
    ):
        if not ObjectId.is_valid(leave_type_id):
            raise ValueError("Invalid leave type ID")

        options = {}
        if session is not None:
            options["session"] = session

        leave_type = await self.db.leave_types.find_one(
            {
                "_id": ObjectId(leave_type_id),
                "organization_id": ObjectId(organization_id),
                "status": "active",
            },
            **options,
        )

        if leave_type is None:
            raise ValueError("Active leave type not found")

        return leave_type

    async def _acquire_employee_lock(
        self,
        organization_id,
        employee_id,
        session,
    ):
        query = {
            "_id": ObjectId(employee_id),
            "organization_id": ObjectId(organization_id),
            "status": "active",
        }

        existing = await self.db.employees.find_one(
            query,
            session=session,
        )

        print("DATABASE:", self.db.name)
        print("EMPLOYEE COLLECTION:", self.db.employees.name)
        print("EMPLOYEE MATCH FOUND:", existing is not None)

        if existing is None:
            print("EMPLOYEE LOOKUP QUERY:", query)
            raise ValueError(
                "Employee not found in application database"
            )

        result = await self.db.employees.update_one(
            query,
            {
                "$inc": {
                    "leave_request_revision": 1,
                }
            },
            session=session,
        )

        print("EMPLOYEE LOCK MATCHED:", result.matched_count)

        if result.matched_count != 1:
            raise ValueError("Unable to acquire employee lock")

    # ---------------------------------------------------------
    # WORKING DAY CALCULATION
    # ---------------------------------------------------------

    async def _calculate_yearly_breakdown(
        self,
        organization_id,
        start_date,
        end_date,
        working_days,
        employee_id,
        session=None,
    ):
        if end_date < start_date:
            raise ValueError("End date cannot be before start date")

        weekday_numbers = {
            "monday": 0,
            "tuesday": 1,
            "wednesday": 2,
            "thursday": 3,
            "friday": 4,
            "saturday": 5,
            "sunday": 6,
        }

        normalized_days = {
            day.strip().lower()
            for day in working_days
        }

        if not normalized_days or not normalized_days.issubset(
            weekday_numbers
        ):
            raise ValueError(
                "Organization working days are invalid"
            )

        options = {}
        if session is not None:
            options["session"] = session

        holiday_cursor = self.db.holidays.find(
            {
                "organization_id": ObjectId(organization_id),
                "status": "active",
                "holiday_date": {
                    "$gte": start_date.isoformat(),
                    "$lte": end_date.isoformat(),
                },
            },
            **options,
        )

        holidays = await holiday_cursor.to_list(length=None)

        person = await self.db.employees.find_one(
            {"organization_id": ObjectId(organization_id), "_id": ObjectId(employee_id)},
            {"branch_id": 1}, **options)
        if not person:
            raise ValueError("Employee unavailable")
        holidays = [h for h in holidays if applies(h, person)]
        holiday_dates = {
            self._parse_date(item["holiday_date"])
            for item in holidays
        }

        breakdown = {}

        current = start_date

        while current <= end_date:
            weekday_name = current.strftime("%A").lower()

            if (
                weekday_name in normalized_days
                and current not in holiday_dates
            ):
                breakdown[current.year] = (
                    breakdown.get(current.year, 0) + 1
                )

            from datetime import timedelta
            current += timedelta(days=1)

        if not breakdown:
            raise ValueError(
                "Selected leave period contains no working days"
            )

        return [
            {
                "year": year,
                "total_days": total_days,
            }
            for year, total_days in sorted(breakdown.items())
        ]

    # ---------------------------------------------------------
    # POLICY AND BALANCE VALIDATION
    # ---------------------------------------------------------

    async def _get_year_balance(
        self,
        organization_id,
        employee_id,
        leave_type_id,
        year,
        start_date,
        end_date,
        session=None,
    ):
        balance = await self.balance_repo.get_by_employee_leave_type(
            organization_id,
            employee_id,
            leave_type_id,
            year,
            session=session,
        )

        if balance is None:
            raise ValueError(
                f"Leave balance is not initialized for year {year}"
            )

        policy_id = balance.get("policy_id")

        if not policy_id:
            raise ValueError(
                f"Leave balance has no linked policy for year {year}"
            )

        policy = await self.policy_repo.get_by_id(
            organization_id,
            str(policy_id),
            session=session,
        )

        if policy is None or policy.get("status") != "active":
            raise ValueError(
                f"Active leave policy not found for year {year}"
            )

        effective_from = policy.get("effective_from")
        effective_to = policy.get("effective_to")

        if isinstance(effective_from, datetime):
            effective_from = effective_from.date()

        if isinstance(effective_to, datetime):
            effective_to = effective_to.date()

        if effective_from and start_date < effective_from:
            raise ValueError(
                f"Leave policy does not cover the requested dates in {year}"
            )

        if effective_to and end_date > effective_to:
            raise ValueError(
                f"Leave policy does not cover the requested dates in {year}"
            )

        return balance, policy

    async def _reserve_yearly_balances(
        self,
        organization_id,
        employee_id,
        leave_type_id,
        yearly_breakdown,
        start_date,
        end_date,
        session,
    ):
        reservations = []

        for item in yearly_breakdown:
            year = item["year"]
            amount = Decimal(str(item["total_days"]))

            year_start = max(start_date, date(year, 1, 1))
            year_end = min(end_date, date(year, 12, 31))

            balance, _ = await self._get_year_balance(
                organization_id,
                employee_id,
                leave_type_id,
                year,
                year_start,
                year_end,
                session=session,
            )

            updated_balance = await self.balance_repo.reserve_pending(
                organization_id,
                str(balance["_id"]),
                amount,
                session=session,
            )

            if updated_balance is None:
                raise ValueError(
                    f"Insufficient available leave balance for year {year}"
                )

            reservations.append({
                "year": year,
                "balance_id": str(balance["_id"]),
                "amount": amount,
            })

        return reservations

    async def _release_reservations(
        self,
        organization_id,
        reservations,
        session,
    ):
        for item in reservations:
            balance = await self.balance_repo.get_by_id(
                organization_id,
                item["balance_id"],
                session=session,
            )

            if balance is None:
                raise ValueError(
                    "Leave balance not found while releasing reservation"
                )

            amount = Decimal(str(item["total_days"]))

            pending = self._to_decimal(balance.get("pending"))
            available = self._to_decimal(
                balance.get("available_balance")
            )

            if pending < amount:
                raise ValueError(
                    "Reserved pending balance is inconsistent"
                )

            await self.balance_repo.update(
                organization_id,
                item["balance_id"],
                {
                    "pending": pending - amount,
                    "available_balance": available + amount,
                },
                session=session,
            )

    # ---------------------------------------------------------
    # CREATE LEAVE REQUEST
    # ---------------------------------------------------------

    async def create_leave_request(
        self,
        organization_id,
        employee_id,
        request_data,
    ):
        start_date = self._parse_date(request_data["start_date"])
        end_date = self._parse_date(request_data["end_date"])
        leave_type_id = request_data["leave_type_id"]

        async def transaction_callback(session):
            await self._acquire_employee_lock(
                organization_id,
                employee_id,
                session,
            )

            organization = await self._validate_organization(
                organization_id,
                session,
            )

            _, joining_date = await self._validate_employee(
                organization_id,
                employee_id,
                session,
            )

            if start_date < joining_date:
                raise ValueError(
                    "Leave cannot start before employee joining date"
                )

            await self._validate_leave_type(
                organization_id,
                leave_type_id,
                session,
            )

            overlapping = await self.request_repo.get_overlapping(
                organization_id,
                employee_id,
                start_date,
                end_date,
                session=session,
            )

            if overlapping:
                raise ValueError(
                    "Leave request overlaps with an existing pending or approved request"
                )

            yearly_breakdown = await self._calculate_yearly_breakdown(
                organization_id,
                start_date,
                end_date,
                organization["working_days"],
                employee_id,
                session=session,
            )

            reservations = await self._reserve_yearly_balances(
                organization_id,
                employee_id,
                leave_type_id,
                yearly_breakdown,
                start_date,
                end_date,
                session,
            )

            total_days = sum(
                item["total_days"]
                for item in yearly_breakdown
            )

            data = {
                "leave_type_id": leave_type_id,
                "start_date": start_date,
                "end_date": end_date,
                "reason": request_data["reason"],
                "total_days": total_days,
                "yearly_breakdown": yearly_breakdown,
            }

            created = await self.request_repo.create(
                organization_id,
                employee_id,
                data,
                session=session,
            )

            return self._serialize_request(created)

        async with self.mongo_client.start_session() as session:
            return await session.with_transaction(
                transaction_callback
            )

    # ---------------------------------------------------------
    # UPDATE PENDING LEAVE REQUEST
    # ---------------------------------------------------------

    async def update_leave_request(
        self,
        organization_id,
        employee_id,
        request_id,
        update_data,
    ):
        async def transaction_callback(session):
            await self._acquire_employee_lock(
                organization_id,
                employee_id,
                session,
            )

            existing = await self.request_repo.get_by_employee_and_id(
                organization_id,
                employee_id,
                request_id,
                session=session,
            )

            if existing is None or existing.get("status") != "pending":
                raise ValueError(
                    "Pending leave request not found"
                )

            organization = await self._validate_organization(
                organization_id,
                session,
            )

            _, joining_date = await self._validate_employee(
                organization_id,
                employee_id,
                session,
            )

            start_date = self._parse_date(
                update_data.get(
                    "start_date",
                    existing["start_date"],
                )
            )

            end_date = self._parse_date(
                update_data.get(
                    "end_date",
                    existing["end_date"],
                )
            )

            if end_date < start_date:
                raise ValueError(
                    "End date cannot be before start date"
                )

            if start_date < joining_date:
                raise ValueError(
                    "Leave cannot start before employee joining date"
                )

            overlapping = await self.request_repo.get_overlapping(
                organization_id,
                employee_id,
                start_date,
                end_date,
                exclude_request_id=request_id,
                session=session,
            )

            if overlapping:
                raise ValueError(
                    "Updated leave period overlaps with another request"
                )

            yearly_breakdown = await self._calculate_yearly_breakdown(
                organization_id,
                start_date,
                end_date,
                organization["working_days"],
                employee_id,
                session=session,
            )

            old_breakdown = existing.get("yearly_breakdown")

            if not old_breakdown:
                raise ValueError(
                    "Existing request has no yearly balance breakdown"
                )

            old_reservations = [
                {
                    "year": item["year"],
                    "balance_id": str(
                        (
                            await self._get_year_balance(
                                organization_id,
                                employee_id,
                                existing["leave_type_id"],
                                item["year"],
                                date(item["year"], 1, 1),
                                date(item["year"], 12, 31),
                                session=session,
                            )
                        )[0]["_id"]
                    ),
                    "total_days": item["total_days"],
                }
                for item in old_breakdown
            ]

            await self._release_reservations(
                organization_id,
                old_reservations,
                session,
            )

            await self._reserve_yearly_balances(
                organization_id,
                employee_id,
                str(existing["leave_type_id"]),
                yearly_breakdown,
                start_date,
                end_date,
                session,
            )

            total_days = sum(
                item["total_days"]
                for item in yearly_breakdown
            )

            data = {
                "start_date": start_date,
                "end_date": end_date,
                "total_days": total_days,
                "yearly_breakdown": yearly_breakdown,
            }

            if "reason" in update_data:
                data["reason"] = update_data["reason"]

            updated = await self.request_repo.update(
                organization_id,
                request_id,
                data,
                session=session,
            )

            if updated is None:
                raise ValueError(
                    "Unable to update leave request"
                )

            return self._serialize_request(updated)

        async with self.mongo_client.start_session() as session:
            return await session.with_transaction(
                transaction_callback
            )

    # ---------------------------------------------------------
    # APPROVE / REJECT LEAVE REQUEST
    # ---------------------------------------------------------

    async def review_leave_request(
        self,
        organization_id,
        request_id,
        reviewed_by,
        review_data,
    ):
        new_status = review_data["status"]
        review_comment = review_data.get("review_comment")

        async def transaction_callback(session):
            request = await self.request_repo.get_by_id(
                organization_id,
                request_id,
                session=session,
            )

            if request is None or request.get("status") != "pending":
                raise ValueError(
                    "Pending leave request not found"
                )

            breakdown = request.get("yearly_breakdown")

            if not breakdown:
                raise ValueError(
                    "Leave request has no yearly balance breakdown"
                )

            for item in breakdown:
                year = item["year"]
                amount = Decimal(str(item["total_days"]))

                balance = await self.balance_repo.get_by_employee_leave_type(
                    organization_id,
                    str(request["employee_id"]),
                    str(request["leave_type_id"]),
                    year,
                    session=session,
                )

                if balance is None:
                    raise ValueError(
                        f"Leave balance not found for year {year}"
                    )

                pending = self._to_decimal(
                    balance.get("pending")
                )

                used = self._to_decimal(
                    balance.get("used")
                )

                if pending < amount:
                    raise ValueError(
                        f"Reserved pending balance is inconsistent for year {year}"
                    )

                balance_id = str(balance["_id"])

                if new_status == "approved":
                    await self.balance_repo.update(
                        organization_id,
                        balance_id,
                        {
                            "pending": pending - amount,
                            "used": used + amount,
                        },
                        session=session,
                    )

                    available_after = self._to_decimal(
                        balance.get("available_balance")
                    )

                    await self.transaction_repo.create(
                        organization_id,
                        {
                            "employee_id": str(request["employee_id"]),
                            "leave_type_id": str(request["leave_type_id"]),
                            "balance_id": balance_id,
                            "year": year,
                            "transaction_type": "debit",
                            "amount": amount,
                            "previous_balance": available_after,
                            "new_balance": available_after,
                            "reason": (
                                f"Approved leave request {request_id}"
                            ),
                            "reference_type": "leave_request",
                            "reference_id": request_id,
                            "idempotency_key": (
                                f"leave-approval-{request_id}-{year}"
                            ),
                            "created_by": reviewed_by,
                        },
                        session=session,
                    )

                else:
                    available = self._to_decimal(
                        balance.get("available_balance")
                    )

                    await self.balance_repo.update(
                        organization_id,
                        balance_id,
                        {
                            "pending": pending - amount,
                            "available_balance": available + amount,
                        },
                        session=session,
                    )

            updated = await self.request_repo.review(
                organization_id,
                request_id,
                new_status,
                reviewed_by,
                review_comment,
                session=session,
            )

            if updated is None:
                raise ValueError(
                    "Unable to review leave request"
                )

            return self._serialize_request(updated)

        async with self.mongo_client.start_session() as session:
            return await session.with_transaction(
                transaction_callback
            )

    # ---------------------------------------------------------
    # CANCEL PENDING LEAVE REQUEST
    # ---------------------------------------------------------

    async def cancel_leave_request(
        self,
        organization_id,
        employee_id,
        request_id,
    ):
        async def transaction_callback(session):
            await self._acquire_employee_lock(
                organization_id,
                employee_id,
                session,
            )

            request = await self.request_repo.get_by_employee_and_id(
                organization_id,
                employee_id,
                request_id,
                session=session,
            )

            if request is None or request.get("status") != "pending":
                raise ValueError(
                    "Pending leave request not found"
                )

            breakdown = request.get("yearly_breakdown")

            if not breakdown:
                raise ValueError(
                    "Leave request has no yearly balance breakdown"
                )

            reservations = []

            for item in breakdown:
                balance = await self.balance_repo.get_by_employee_leave_type(
                    organization_id,
                    employee_id,
                    str(request["leave_type_id"]),
                    item["year"],
                    session=session,
                )

                if balance is None:
                    raise ValueError(
                        f"Leave balance not found for year {item['year']}"
                    )

                reservations.append({
                    "year": item["year"],
                    "balance_id": str(balance["_id"]),
                    "total_days": item["total_days"],
                })

            await self._release_reservations(
                organization_id,
                reservations,
                session,
            )

            cancelled = await self.request_repo.cancel(
                organization_id,
                employee_id,
                request_id,
                session=session,
            )

            if cancelled is None:
                raise ValueError(
                    "Unable to cancel leave request"
                )

            return self._serialize_request(cancelled)

        async with self.mongo_client.start_session() as session:
            return await session.with_transaction(
                transaction_callback
            )

    # ---------------------------------------------------------
    # GET EMPLOYEE LEAVE REQUESTS
    # ---------------------------------------------------------

    async def get_employee_requests(
        self,
        organization_id,
        employee_id,
        skip=0,
        limit=20,
        status=None,
    ):
        requests = await self.request_repo.get_by_employee(
            organization_id,
            employee_id,
            skip=skip,
            limit=limit,
            status=status,
        )

        return [
            self._serialize_request(item)
            for item in requests
        ]

    async def get_organization_requests(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        status: str | None = None,
        employee_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        requests = await self.request_repo.get_all(
            organization_id,
            skip=skip,
            limit=limit,
            status=status,
            employee_id=employee_id,
        )

        return [
            self._serialize_request(item)
            for item in requests
        ]


    async def get_pending_request_count(
        self,
        organization_id: str,
    ) -> int:
        await self._validate_organization(organization_id)

        return await self.request_repo.count_pending_by_organization(
            organization_id
        )