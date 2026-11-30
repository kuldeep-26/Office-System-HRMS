
from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.repositories.leave_type_repository import LeaveTypeRepository


class LeaveTypeService:

    def __init__(self, db):
        self.db = db
        self.repository = LeaveTypeRepository(db)

    async def _validate_organization(self, organization_id):

        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active"
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

    async def _check_duplicate(
        self,
        organization_id,
        leave_data,
        exclude_id=None
    ):

        query_base = {
            "organization_id": ObjectId(organization_id)
        }

        if exclude_id:
            query_base["_id"] = {
                "$ne": ObjectId(exclude_id)
            }

        if "leave_code" in leave_data:
            code_query = {
                **query_base,
                "normalized_code": (
                    leave_data["leave_code"].strip().casefold()
                )
            }

            existing_code = await self.db.leave_types.find_one(
                code_query
            )

            if existing_code:
                raise ValueError("Leave code already exists")

        if "leave_name" in leave_data:
            name_query = {
                **query_base,
                "normalized_name": (
                    leave_data["leave_name"].strip().casefold()
                )
            }

            existing_name = await self.db.leave_types.find_one(
                name_query
            )

            if existing_name:
                raise ValueError("Leave name already exists")

    @staticmethod
    def _serialize(leave_type):

        if not leave_type:
            return None

        leave_type["id"] = str(leave_type.pop("_id"))

        leave_type["organization_id"] = str(
            leave_type["organization_id"]
        )

        return leave_type

    async def create_leave_type(
        self,
        organization_id,
        leave_type_data
    ):

        await self._validate_organization(organization_id)

        await self._check_duplicate(
            organization_id,
            leave_type_data
        )

        try:
            leave_type = await self.repository.create(
                organization_id,
                leave_type_data
            )

            return self._serialize(leave_type)

        except DuplicateKeyError:
            raise ValueError(
                "Leave code or leave name already exists"
            )

    async def get_leave_type(
        self,
        organization_id,
        leave_type_id
    ):

        await self._validate_organization(organization_id)

        leave_type = await self.repository.get_by_id(
            organization_id,
            leave_type_id
        )

        return self._serialize(leave_type)

    async def get_all_leave_types(
        self,
        organization_id,
        skip=0,
        limit=20,
        status=None
    ):

        await self._validate_organization(organization_id)

        leave_types = await self.repository.get_all(
            organization_id,
            skip,
            limit,
            status
        )

        return [
            self._serialize(leave_type)
            for leave_type in leave_types
        ]

    async def update_leave_type(
        self,
        organization_id,
        leave_type_id,
        update_data
    ):

        await self._validate_organization(organization_id)

        existing = await self.repository.get_by_id(
            organization_id,
            leave_type_id
        )

        if not existing:
            return None

        if not update_data:
            raise ValueError(
                "At least one field is required for update"
            )

        for field in ("leave_code", "leave_name", "is_paid",
                      "requires_document"):
            if field in update_data and update_data[field] is None:
                raise ValueError(
                    f"{field} cannot be null"
                )

        await self._check_duplicate(
            organization_id,
            update_data,
            exclude_id=leave_type_id
        )

        try:
            leave_type = await self.repository.update(
                organization_id,
                leave_type_id,
                update_data
            )

            return self._serialize(leave_type)

        except DuplicateKeyError:
            raise ValueError(
                "Leave code or leave name already exists"
            )

    async def update_leave_type_status(
        self,
        organization_id,
        leave_type_id,
        new_status
    ):

        await self._validate_organization(organization_id)

        leave_type = await self.repository.update_status(
            organization_id,
            leave_type_id,
            new_status
        )

        return self._serialize(leave_type)
