from bson import ObjectId

from app.repositories.project_repository import ProjectRepository


class ProjectService:
    def __init__(self, db):
        self.db = db
        self.repository = ProjectRepository(db)

    async def _validate_organization(self, organization_id: str):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active",
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

    async def _validate_employees(
        self,
        organization_id: str,
        owner_id: str,
        member_ids: list[str],
    ):
        employee_ids = set(member_ids)
        employee_ids.add(owner_id)

        for employee_id in employee_ids:
            if not ObjectId.is_valid(employee_id):
                raise ValueError("Invalid employee ID")

            employee = await self.db.employees.find_one({
                "_id": ObjectId(employee_id),
                "organization_id": ObjectId(organization_id),
                "status": "active",
            })

            if not employee:
                raise ValueError(
                    f"Employee {employee_id} not found or inactive "
                    "in this organization"
                )

    @staticmethod
    def _serialize(project):
        if not project:
            return None

        project["id"] = str(project.pop("_id"))
        project["organization_id"] = str(project["organization_id"])

        for field in ("owner_id",):
            if project.get(field) is not None:
                project[field] = str(project[field])

        project["member_ids"] = [
            str(member_id)
            for member_id in project.get("member_ids", [])
        ]

        return project

    async def create_project(
        self,
        organization_id: str,
        project_data: dict,
    ):
        await self._validate_organization(organization_id)

        await self._validate_employees(
            organization_id,
            project_data["owner_id"],
            project_data.get("member_ids", []),
        )

        project = await self.repository.create(
            organization_id,
            project_data,
        )

        return self._serialize(project)

    async def get_project(
        self,
        organization_id: str,
        project_id: str,
        employee_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        project = await self.repository.get_by_id(
            organization_id,
            project_id,
        )

        serialized = self._serialize(project)
        if employee_id is not None and serialized and (
            serialized.get("owner_id") != employee_id
            and employee_id not in serialized.get("member_ids", [])
        ):
            return None
        return serialized

    async def get_all_projects(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        employee_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        projects = await self.repository.get_all(
            organization_id,
            skip,
            limit,
            employee_id,
        )

        return [self._serialize(project) for project in projects]

    async def update_project(
        self,
        organization_id: str,
        project_id: str,
        update_data: dict,
    ):
        await self._validate_organization(organization_id)

        existing = await self.repository.get_by_id(
            organization_id,
            project_id,
        )

        if not existing:
            return None

        owner_id = update_data.get("owner_id", existing["owner_id"])
        member_ids = update_data.get(
            "member_ids",
            existing.get("member_ids", []),
        )

        await self._validate_employees(
            organization_id,
            owner_id,
            member_ids,
        )

        project = await self.repository.update(
            organization_id,
            project_id,
            update_data,
        )

        return self._serialize(project)

    async def update_project_status(
        self,
        organization_id: str,
        project_id: str,
        new_status: str,
    ):
        await self._validate_organization(organization_id)

        allowed_transitions = {
            "planned": {"active", "archived"},
            "active": {"completed", "archived"},
            "completed": set(),
            "archived": set(),
        }

        existing = await self.repository.get_by_id(
            organization_id,
            project_id,
        )

        if not existing:
            return None

        current_status = existing["status"]

        if new_status not in allowed_transitions.get(current_status, set()):
            raise ValueError(
                f"Cannot change project status from "
                f"{current_status} to {new_status}"
            )

        project = await self.repository.update_status(
            organization_id,
            project_id,
            new_status,
        )

        return self._serialize(project)
