
from datetime import datetime, timezone
from decimal import Decimal

from bson import ObjectId
from bson.decimal128 import Decimal128
from pymongo.errors import DuplicateKeyError

from app.repositories.leave_balance_repository import LeaveBalanceRepository
from app.repositories.leave_balance_transaction_repository import (
    LeaveBalanceTransactionRepository,
)


class LeaveBalanceTransactionService:
    def __init__(self, db, mongo_client):
        self.db = db
        self.mongo_client = mongo_client

        self.balance_repository = LeaveBalanceRepository(db)
        self.transaction_repository = LeaveBalanceTransactionRepository(db)

    @staticmethod
    def _decimal(value):
        if isinstance(value, Decimal128):
            return value.to_decimal()
        if isinstance(value, Decimal):
            return value
        if value is None:
            return Decimal("0")
        return Decimal(str(value))

    @staticmethod
    def _serialize(transaction):
        if not transaction:
            return None

        result = dict(transaction)

        for field in (
            "_id",
            "organization_id",
            "employee_id",
            "leave_type_id",
            "balance_id",
            "reference_id",
            "created_by",
        ):
            if result.get(field) is not None:
                result[field] = str(result[field])

        for field in ("amount", "previous_balance", "new_balance"):
            if field in result:
                value = result[field]
                if isinstance(value, Decimal128):
                    result[field] = value.to_decimal()
                elif value is not None:
                    result[field] = Decimal(str(value))

        if result.get("created_at"):
            result["created_at"] = result["created_at"].isoformat()

        return result

    @staticmethod
    def _to_object_id(value, field_name):
        if isinstance(value, ObjectId):
            return value

        if not ObjectId.is_valid(value):
            raise ValueError(f"Invalid {field_name}")

        return ObjectId(value)

    @staticmethod
    def _transaction_effect(transaction_type, adjustment_direction=None):
        """
        Returns the balance component affected and its signed effect.

        Positive effect increases the component.
        Negative effect decreases the component.
        """
        if transaction_type == "credit":
            return "accrued", 1

        if transaction_type == "debit":
            return "used", 1

        if transaction_type == "carry_forward":
            return "carry_forward", 1

        if transaction_type == "adjustment":
            if adjustment_direction == "credit":
                return "adjusted", 1
            if adjustment_direction == "debit":
                return "adjusted", -1

        raise ValueError("Unsupported transaction type")

    @staticmethod
    def _available_balance(balance_data):
        return (
            LeaveBalanceTransactionService._decimal(
                balance_data.get("opening_balance")
            )
            + LeaveBalanceTransactionService._decimal(
                balance_data.get("accrued")
            )
            + LeaveBalanceTransactionService._decimal(
                balance_data.get("carry_forward")
            )
            + LeaveBalanceTransactionService._decimal(
                balance_data.get("adjusted")
            )
            - LeaveBalanceTransactionService._decimal(
                balance_data.get("used")
            )
            - LeaveBalanceTransactionService._decimal(
                balance_data.get("pending")
            )
        )

    @staticmethod
    def _same_idempotent_request(existing, request_data):
        existing_amount = LeaveBalanceTransactionService._decimal(
            existing.get("amount")
        )
        requested_amount = LeaveBalanceTransactionService._decimal(
            request_data.get("amount")
        )

        existing_reference = existing.get("reference_id")
        requested_reference = request_data.get("reference_id")

        if existing_reference is not None:
            existing_reference = str(existing_reference)

        if requested_reference is not None:
            requested_reference = str(requested_reference)

        return (
            str(existing.get("employee_id")) == str(request_data["employee_id"])
            and str(existing.get("leave_type_id"))
            == str(request_data["leave_type_id"])
            and existing.get("year") == request_data["year"]
            and existing.get("transaction_type")
            == request_data["transaction_type"]
            and existing_amount == requested_amount
            and existing.get("reason") == request_data["reason"]
            and existing.get("reference_type")
            == request_data.get("reference_type")
            and existing_reference == requested_reference
            and existing.get("adjustment_direction")
            == request_data.get("adjustment_direction")
        )

    async def _get_existing_idempotent_transaction(
        self, organization_id, request_data
    ):
        existing = await self.transaction_repository.get_by_idempotency_key(
            str(organization_id),
            request_data["idempotency_key"],
        )

        if not existing:
            return None

        if not self._same_idempotent_request(existing, request_data):
            raise ValueError(
                "This idempotency key has already been used for a different request"
            )

        return self._serialize(existing)

    async def create_transaction(self, organization_id, current_user, data, *, guard=None):
        organization_id = self._to_object_id(
            organization_id, "organization_id"
        )

        created_by = self._to_object_id(
            current_user.get("id"), "current user id"
        )

        request_data = (
            data.model_dump()
            if hasattr(data, "model_dump")
            else dict(data)
        )

        employee_id = self._to_object_id(
            request_data["employee_id"], "employee_id"
        )
        leave_type_id = self._to_object_id(
            request_data["leave_type_id"], "leave_type_id"
        )

        amount = self._decimal(request_data["amount"])
        if amount <= 0:
            raise ValueError("Transaction amount must be greater than zero")

        request_data["employee_id"] = employee_id
        request_data["leave_type_id"] = leave_type_id
        request_data["amount"] = amount

        if request_data.get("reference_id"):
            request_data["reference_id"] = self._to_object_id(
                request_data["reference_id"], "reference_id"
            )

        existing = await self._get_existing_idempotent_transaction(
            organization_id, request_data
        )
        if existing:
            return existing

        async def transaction_callback(session):
            # Check idempotency again inside the transaction.
            existing_transaction = (
                await self.transaction_repository.get_by_idempotency_key(
                    str(organization_id),
                    request_data["idempotency_key"],
                    session=session,
                )
            )

            if existing_transaction:
                if not self._same_idempotent_request(
                    existing_transaction, request_data
                ):
                    raise ValueError(
                        "This idempotency key has already been used "
                        "for a different request"
                    )
                return self._serialize(existing_transaction)

            organization = await self.db.organizations.find_one(
                {"_id": organization_id, "status": "active"},
                session=session,
            )
            if not organization:
                raise ValueError("Organization not found or inactive")

            employee = await self.db.employees.find_one(
                {
                    "_id": employee_id,
                    "organization_id": organization_id,
                    "status": "active",
                },
                session=session,
            )
            if not employee:
                raise ValueError("Active employee not found in this organization")

            leave_type = await self.db.leave_types.find_one(
                {
                    "_id": leave_type_id,
                    "organization_id": organization_id,
                    "status": "active",
                },
                session=session,
            )
            if not leave_type:
                raise ValueError("Active leave type not found in this organization")

            balance = await self.balance_repository.get_by_employee_leave_type(
                str(organization_id),
                str(employee_id),
                str(leave_type_id),
                request_data["year"],
                session=session,
            )
            if not balance:
                raise ValueError("Leave balance not found for this employee and year")

            balance_id = balance["_id"]
            previous_balance = self._available_balance(balance)

            transaction_type = request_data["transaction_type"]
            adjustment_direction = request_data.get("adjustment_direction")
            reference_id = request_data.get("reference_id")

            component, effect = None, None

            if transaction_type == "reversal":
                if not reference_id:
                    raise ValueError(
                        "A reversal must reference the original transaction"
                    )

                original = await self.transaction_repository.get_by_id(
                    str(organization_id),
                    str(reference_id),
                    session=session,
                )

                if not original:
                    raise ValueError("Original transaction not found")

                if original.get("transaction_type") == "reversal":
                    raise ValueError("A reversal transaction cannot be reversed")

                if (
                    original.get("balance_id") != balance_id
                    or original.get("employee_id") != employee_id
                    or original.get("leave_type_id") != leave_type_id
                    or original.get("year") != request_data["year"]
                ):
                    raise ValueError(
                        "Original transaction does not belong to this balance"
                    )

                original_amount = self._decimal(original.get("amount"))
                if amount != original_amount:
                    raise ValueError(
                        "A reversal must use the full original transaction amount"
                    )

                existing_reversal = (
                    await self.transaction_repository.collection.find_one(
                        {
                            "organization_id": organization_id,
                            "transaction_type": "reversal",
                            "reference_id": reference_id,
                        },
                        session=session,
                    )
                )
                if existing_reversal:
                    raise ValueError(
                        "This transaction has already been reversed"
                    )

                original_component, original_effect = (
                    self._transaction_effect(
                        original["transaction_type"],
                        original.get("adjustment_direction"),
                    )
                )

                component = original_component
                effect = -original_effect

            else:
                component, effect = self._transaction_effect(
                    transaction_type,
                    adjustment_direction,
                )

            # Carry-forward must follow the active balance policy.
            policy = await self.db.leave_policies.find_one(
                {
                    "_id": balance["policy_id"],
                    "organization_id": organization_id,
                    "status": "active",
                },
                session=session,
            )
            if not policy:
                raise ValueError("The balance's active leave policy was not found")

            if guard:
                await guard(session, employee, balance, policy)

            if transaction_type == "carry_forward":
                if not policy.get("carry_forward_enabled", False):
                    raise ValueError(
                        "Carry-forward is disabled for this leave policy"
                    )

                carry_forward_limit = self._decimal(
                    policy.get("carry_forward_limit")
                )
                current_carry_forward = self._decimal(
                    balance.get("carry_forward")
                )

                if current_carry_forward + amount > carry_forward_limit:
                    raise ValueError(
                        "Carry-forward amount exceeds the policy limit"
                    )

            # Calculate the updated component and resulting balance.
            updated_balance = dict(balance)
            current_component = self._decimal(balance.get(component))
            updated_balance[component] = current_component + (
                amount * Decimal(effect)
            )

            if self._decimal(updated_balance[component]) < 0:
                raise ValueError(
                    f"Transaction would make the {component} balance negative"
                )

            new_balance = self._available_balance(updated_balance)

            if new_balance < 0:
                raise ValueError("Insufficient available leave balance")

            max_balance = policy.get("max_balance")
            if max_balance is not None:
                max_balance = self._decimal(max_balance)
                if new_balance > max_balance:
                    raise ValueError(
                        "Transaction would exceed the policy maximum balance"
                    )

            update_data = {
                component: updated_balance[component],
                "available_balance": new_balance,
                "updated_at": datetime.now(timezone.utc),
            }

            await self.balance_repository.update(
                str(organization_id),
                str(balance_id),
                update_data,
                session=session,
            )

            transaction_data = {
                "employee_id": str(employee_id),
                "leave_type_id": str(leave_type_id),
                "balance_id": str(balance_id),
                "year": request_data["year"],
                "transaction_type": transaction_type,
                "amount": amount,
                "previous_balance": previous_balance,
                "new_balance": new_balance,
                "reason": request_data["reason"],
                "reference_type": request_data.get("reference_type"),
                "reference_id": str(reference_id) if reference_id else None,
                "idempotency_key": request_data["idempotency_key"],
                "created_by": str(created_by),
            }

            if adjustment_direction:
                transaction_data["adjustment_direction"] = adjustment_direction

            created_transaction = await self.transaction_repository.create(
                str(organization_id),
                transaction_data,
                session=session,
            )

            return self._serialize(created_transaction)

        try:
            async with self.mongo_client.start_session() as session:
                result = await session.with_transaction(transaction_callback)
                return result

        except DuplicateKeyError:
            # A concurrent request may have inserted the same idempotency key.
            existing = await self._get_existing_idempotent_transaction(
                organization_id, request_data
            )
            if existing:
                return existing

            raise ValueError(
                "A duplicate transaction was detected. "
                "Check whether this transaction has already been processed."
            )

    async def get_employee_transactions(
        self, organization_id, employee_id, year, skip=0, limit=50
    ):
        organization_id = self._to_object_id(
            organization_id, "organization_id"
        )
        employee_id = self._to_object_id(employee_id, "employee_id")

        transactions = await self.transaction_repository.get_by_employee(
            str(organization_id),
            str(employee_id),
            year,
            skip=skip,
            limit=limit,
        )

        return [self._serialize(item) for item in transactions]

    async def get_balance_transactions(self, organization_id, balance_id):
        organization_id = self._to_object_id(
            organization_id, "organization_id"
        )
        balance_id = self._to_object_id(balance_id, "balance_id")

        transactions = await self.transaction_repository.get_by_balance(
            str(organization_id),
            str(balance_id),
        )

        return [self._serialize(item) for item in transactions]
