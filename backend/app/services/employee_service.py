
from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.repositories.employee_repository import EmployeeRepository


class EmployeeService:

    def __init__(self, db):
        self.db = db
        self.repository = EmployeeRepository(db)

    async def _validate_organization(self, organization_id):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active"
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

    async def _validate_references(
        self,
        organization_id,
        data,
        employee_id=None
    ):
        organization_object_id = ObjectId(organization_id)

        reference_collections = {
            "user_id": "users",
            "department_id": "departments",
            "designation_id": "designations",
            "branch_id": "branches"
        }

        # Validate user, department, designation and branch
        for field, collection_name in reference_collections.items():
            reference_id = data.get(field)

            if reference_id is None:
                continue

            if not ObjectId.is_valid(reference_id):
                raise ValueError(f"Invalid {field}")

            query = {
                "_id": ObjectId(reference_id),
                "organization_id": organization_object_id
            }

            document = await self.db[collection_name].find_one(query)

            if not document:
                raise ValueError(
                    f"Invalid {field}: record not found in this organization"
                )

            if document.get("status") != "active":
                raise ValueError(f"The linked {field} is inactive")

            # A user can only be linked to one employee
            if field == "user_id":
                duplicate_query = {
                    "organization_id": organization_object_id,
                    "user_id": ObjectId(reference_id)
                }

                # Exclude the employee currently being updated
                if employee_id is not None:
                    duplicate_query["_id"] = {
                        "$ne": ObjectId(employee_id)
                    }

                existing_employee = await self.db.employees.find_one(
                    duplicate_query
                )

                if existing_employee:
                    raise ValueError(
                        "This user is already linked to another employee"
                    )

        # Validate reporting manager
        manager_id = data.get("reporting_manager_id")

        if manager_id is not None:
            if not ObjectId.is_valid(manager_id):
                raise ValueError("Invalid reporting_manager_id")

            manager_object_id = ObjectId(manager_id)

            # An employee cannot report to themselves
            if (
                employee_id is not None
                and manager_object_id == ObjectId(employee_id)
            ):
                raise ValueError(
                    "An employee cannot be their own reporting manager"
                )

            manager = await self.db.employees.find_one({
                "_id": manager_object_id,
                "organization_id": organization_object_id,
                "status": "active"
            })

            if not manager:
                raise ValueError(
                    "Reporting manager not found, inactive, "
                    "or does not belong to this organization"
                )

    @staticmethod
    def _serialize(employee):
        if not employee:
            return None

        for field in (
            "_id",
            "organization_id",
            "user_id",
            "department_id",
            "designation_id",
            "branch_id",
            "reporting_manager_id"
        ):
            if employee.get(field) is not None:
                employee[field] = str(employee[field])

        employee["id"] = employee.pop("_id")

        return employee

    async def create_employee(self, organization_id, employee_data):
        await self._validate_organization(organization_id)

        await self._validate_references(
            organization_id,
            employee_data
        )

        try:
            employee = await self.repository.create(
                organization_id,
                employee_data
            )

            return self._serialize(employee)

        except DuplicateKeyError:
            raise ValueError("Employee code already exists")

    async def get_employee(
        self,
        organization_id,
        employee_id
    ):
        await self._validate_organization(
            organization_id
        )

        employee = await self.repository.get_by_id(
            organization_id,
            employee_id
        )

        if not employee:
            return None

        employees = await self._serialize_with_names(
            organization_id,
            [employee]
        )

        return employees[0]

    async def get_all_employees(
        self,
        organization_id,
        skip=0,
        limit=20
    ):
        await self._validate_organization(
            organization_id
        )

        employees = await self.repository.get_all(
            organization_id,
            skip,
            limit
        )

        return await self._serialize_with_names(
            organization_id,
            employees
        )

    async def update_employee(
        self,
        organization_id,
        employee_id,
        update_data
    ):
        await self._validate_organization(organization_id)

        existing = await self.repository.get_by_id(
            organization_id,
            employee_id
        )

        if not existing:
            return None

        if "employee_code" in update_data:
            if update_data.pop("employee_code") != existing.get("employee_code"):
                raise ValueError("Employee code cannot be changed")
        await self._validate_references(
            organization_id,
            update_data,
            employee_id=employee_id
        )

        try:
            employee = await self.repository.update(
                organization_id,
                employee_id,
                update_data
            )

            return self._serialize(employee)

        except DuplicateKeyError:
            raise ValueError("Employee code already exists")

    async def update_employee_status(
        self,
        organization_id,
        employee_id,
        status
    ):
        await self._validate_organization(organization_id)

        employee = await self.repository.update_status(
            organization_id,
            employee_id,
            status
        )

        return self._serialize(employee)

    async def get_employee_count(
        self,
        organization_id: str
    ) -> int:
        await self._validate_organization(organization_id)

        return await self.repository.count_by_organization(
            organization_id
        )

    async def _serialize_with_names(
        self,
        organization_id,
        employees
    ):
        employees = [
            self._serialize(employee)
            for employee in employees
            if employee is not None
        ]

        for kind, collection in (("department", "departments"), ("designation", "designations"), ("branch", "branches")):
            ids = {ObjectId(e[kind + "_id"]) for e in employees if e.get(kind + "_id")}
            if not ids:
                continue
            rows = await self.db[collection].find(
                {"organization_id": ObjectId(organization_id), "_id": {"$in": list(ids)}},
                {"public_code": 1},
            ).to_list(length=len(ids))
            lookup = {str(row["_id"]): row.get("public_code") for row in rows}
            for employee in employees:
                employee[kind + "_code"] = lookup.get(employee.get(kind + "_id"))

        user_ids = {
            ObjectId(employee["user_id"])
            for employee in employees
            if not employee.get("full_name")
            and employee.get("user_id")
            and ObjectId.is_valid(employee["user_id"])
        }

        if not user_ids:
            return employees

        users = await self.db.users.find(
            {
                "_id": {"$in": list(user_ids)},
                "organization_id": ObjectId(
                    organization_id
                )
            },
            {
                "_id": 1,
                "full_name": 1
            }
        ).to_list(length=len(user_ids))

        name_lookup = {
            str(user["_id"]): user.get("full_name")
            for user in users
        }

        for employee in employees:
            if not employee.get("full_name"):
                employee["full_name"] = name_lookup.get(
                    employee.get("user_id")
                )

        return employees