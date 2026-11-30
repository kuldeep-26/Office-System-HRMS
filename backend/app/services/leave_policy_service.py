from bson.decimal128 import Decimal128
from datetime import date, datetime, timezone

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.repositories.leave_policy_repository import LeavePolicyRepository


class LeavePolicyService:

    def __init__(self, db, mongo_client):
        self.db = db
        self.mongo_client = mongo_client
        self.repository = LeavePolicyRepository(db)

    async def _validate_organization(self, organization_id):

        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active"
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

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

    @staticmethod
    def _serialize(policy):
        if not policy:
            return None

        policy = policy.copy()

        policy["_id"] = str(policy["_id"])
        policy["organization_id"] = str(policy["organization_id"])
        policy["leave_type_id"] = str(policy["leave_type_id"])

        for field in (
            "annual_entitlement",
            "carry_forward_limit",
            "max_balance"
        ):
            value = policy.get(field)

            if isinstance(value, Decimal128):
                policy[field] = value.to_decimal()

        for field in ("effective_from", "effective_to"):
            value = policy.get(field)

            if isinstance(value, datetime):
                policy[field] = value.date().isoformat()
            elif isinstance(value, date):
                policy[field] = value.isoformat()

        for field in ("created_at", "updated_at"):
            value = policy.get(field)

            if isinstance(value, datetime):
                policy[field] = value.isoformat()

        return policy

    @staticmethod
    def _dates_overlap(
        first_start,
        first_end,
        second_start,
        second_end
    ):
        first_end = first_end or date.max
        second_end = second_end or date.max

        return (
            first_start <= second_end
            and second_start <= first_end
        )

    async def _check_policy_overlap(
        self,
        organization_id,
        leave_type_id,
        effective_from,
        effective_to,
        exclude_policy_id=None,
        session=None
    ):

        policies = await self.repository.get_by_leave_type(
            organization_id,
            leave_type_id,
            status="active",
            session=session
        )

        for existing in policies:

            if (
                exclude_policy_id
                and str(existing["_id"]) == str(exclude_policy_id)
            ):
                continue

            existing_start = existing["effective_from"]
            existing_end = existing.get("effective_to")

            if isinstance(existing_start, datetime):
                existing_start = existing_start.date()

            if isinstance(existing_end, datetime):
                existing_end = existing_end.date()

            if self._dates_overlap(
                effective_from,
                effective_to,
                existing_start,
                existing_end
            ):
                raise ValueError(
                    "An active leave policy already exists "
                    "for this leave type during the selected dates"
                )


    async def create_policy(
        self,
        organization_id,
        policy_data
    ):
        await self._validate_organization(organization_id)

        await self._validate_leave_type(
            organization_id,
            policy_data["leave_type_id"]
        )

        async def transaction_callback(session):
            lock_acquired = await self.repository.acquire_policy_lock(
                organization_id,
                policy_data["leave_type_id"],
                session
            )

            if not lock_acquired:
                raise ValueError(
                    "Active leave type not found in this organization"
                )

            await self._check_policy_overlap(
                organization_id,
                policy_data["leave_type_id"],
                policy_data["effective_from"],
                policy_data.get("effective_to"),
                session=session
            )

            policy = await self.repository.create(
                organization_id,
                policy_data,
                session=session
            )

            return self._serialize(policy)

        try:
            async with self.mongo_client.start_session() as session:
                return await session.with_transaction(
                    transaction_callback
                )

        except DuplicateKeyError:
            raise ValueError(
                "A conflicting leave policy already exists"
            )


    async def get_policy(
        self,
        organization_id,
        policy_id
    ):

        await self._validate_organization(organization_id)

        policy = await self.repository.get_by_id(
            organization_id,
            policy_id
        )

        return self._serialize(policy)

    async def get_all_policies(
        self,
        organization_id,
        skip=0,
        limit=20,
        status=None
    ):

        await self._validate_organization(organization_id)

        policies = await self.repository.get_all(
            organization_id,
            skip,
            limit,
            status
        )

        return [
            self._serialize(policy)
            for policy in policies
        ]

    async def get_policies_by_leave_type(
        self,
        organization_id,
        leave_type_id,
        status=None
    ):

        await self._validate_organization(organization_id)

        await self._validate_leave_type(
            organization_id,
            leave_type_id
        )

        policies = await self.repository.get_by_leave_type(
            organization_id,
            leave_type_id,
            status
        )

        return [
            self._serialize(policy)
            for policy in policies
        ]

    async def update_policy(
        self,
        organization_id,
        policy_id,
        update_data
    ):
        await self._validate_organization(organization_id)

        if not update_data:
            raise ValueError(
                "At least one field is required for update"
            )

        # Null is allowed only for effective_to,
        # because None means the policy has no end date.
        for field, value in update_data.items():
            if value is None and field != "effective_to":
                raise ValueError(
                    f"{field} cannot be null"
                )

        async def transaction_callback(session):

            existing = await self.repository.get_by_id(
                organization_id,
                policy_id,
                session=session
            )

            if not existing:
                return None

            leave_type_id = str(existing["leave_type_id"])

            lock_acquired = await self.repository.acquire_policy_lock(
                organization_id,
                leave_type_id,
                session
            )

            if not lock_acquired:
                raise ValueError(
                    "Active leave type not found"
                )

            merged = {
                **existing,
                **update_data
            }

            # Normalize dates before comparison.
            effective_from = merged["effective_from"]
            effective_to = merged.get("effective_to")

            if isinstance(effective_from, datetime):
                effective_from = effective_from.date()

            if isinstance(effective_to, datetime):
                effective_to = effective_to.date()

            if merged["max_balance"] < merged["annual_entitlement"]:
                raise ValueError(
                    "Maximum balance cannot be less than annual entitlement"
                )

            if merged["carry_forward_enabled"]:
                if merged["carry_forward_limit"] <= 0:
                    raise ValueError(
                        "Carry-forward limit must be greater than zero"
                    )
            elif merged["carry_forward_limit"] != 0:
                raise ValueError(
                    "Carry-forward limit must be zero when disabled"
                )

            if merged["carry_forward_limit"] > merged["max_balance"]:
                raise ValueError(
                    "Carry-forward limit cannot exceed maximum balance"
                )

            if (
                effective_to is not None
                and effective_to < effective_from
            ):
                raise ValueError(
                    "Effective end date cannot be earlier than start date"
                )

            if existing["status"] == "active":
                await self._check_policy_overlap(
                    organization_id,
                    leave_type_id,
                    effective_from,
                    effective_to,
                    exclude_policy_id=policy_id,
                    session=session
                )

            policy = await self.repository.update(
                organization_id,
                policy_id,
                update_data,
                session=session
            )

            return self._serialize(policy) if policy else None

        try:
            async with self.mongo_client.start_session() as session:
                return await session.with_transaction(
                    transaction_callback
                )

        except DuplicateKeyError:
            raise ValueError(
                "A conflicting leave policy already exists"
            )

    async def update_policy_status(
        self,
        organization_id,
        policy_id,
        new_status
    ):
        await self._validate_organization(organization_id)

        async def transaction_callback(session):

            existing = await self.repository.get_by_id(
                organization_id,
                policy_id,
                session=session
            )

            if not existing:
                return None

            leave_type_id = str(existing["leave_type_id"])

            lock_acquired = await self.repository.acquire_policy_lock(
                organization_id,
                leave_type_id,
                session
            )

            if not lock_acquired:
                raise ValueError(
                    "Active leave type not found"
                )

            if new_status == "active":

                effective_from = existing["effective_from"]
                effective_to = existing.get("effective_to")

                if isinstance(effective_from, datetime):
                    effective_from = effective_from.date()

                if isinstance(effective_to, datetime):
                    effective_to = effective_to.date()

                await self._check_policy_overlap(
                    organization_id,
                    leave_type_id,
                    effective_from,
                    effective_to,
                    exclude_policy_id=policy_id,
                    session=session
                )

            policy = await self.repository.update_status(
                organization_id,
                policy_id,
                new_status,
                session=session
            )

            return self._serialize(policy) if policy else None

        try:
            async with self.mongo_client.start_session() as session:
                return await session.with_transaction(
                    transaction_callback
                )

        except DuplicateKeyError:
            raise ValueError(
                "A conflicting leave policy already exists"
            )