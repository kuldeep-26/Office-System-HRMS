from bson import ObjectId

from app.repositories.task_repository import TaskRepository
from app.services.notification_service import NotificationService


class TaskService:
    def __init__(self, db):
        self.db = db
        self.repository = TaskRepository(db)

    async def _validate_organization(self, organization_id: str):
        if not ObjectId.is_valid(organization_id):
            raise ValueError("Invalid organization ID")

        organization = await self.db.organizations.find_one({
            "_id": ObjectId(organization_id),
            "status": "active",
        })

        if not organization:
            raise ValueError("Organization not found or inactive")

    async def _get_project(self, organization_id: str, project_id: str):
        if not ObjectId.is_valid(project_id):
            raise ValueError("Invalid project ID")

        project = await self.db.projects.find_one({
            "_id": ObjectId(project_id),
            "organization_id": ObjectId(organization_id),
        })

        if not project:
            raise ValueError("Project not found in this organization")

        if project.get("status") in {"completed", "archived"}:
            raise ValueError("Cannot create or modify tasks in a completed or archived project")

        return project

    async def _validate_assignee(
        self,
        organization_id: str,
        assignee_id: str,
        project: dict,
    ):
        if not ObjectId.is_valid(assignee_id):
            raise ValueError("Invalid assignee ID")

        employee = await self.db.employees.find_one({
            "_id": ObjectId(assignee_id),
            "organization_id": ObjectId(organization_id),
            "status": "active",
        })

        if not employee:
            raise ValueError("Assignee not found or inactive in this organization")

        project_members = {
            str(member_id)
            for member_id in project.get("member_ids", [])
        }
        project_members.add(str(project.get("owner_id")))

        if assignee_id not in project_members:
            raise ValueError("Assignee must be a member or owner of the project")

    @staticmethod
    def _serialize(task: dict | None) -> dict | None:
        if not task:
            return None

        if "_id" in task:
            task["id"] = str(task.pop("_id"))
        elif "id" in task:
            task["id"] = str(task["id"])
        else:
            raise ValueError("Task document is missing its ID")

        for field in ("organization_id", "project_id", "assignee_id", "created_by"):
            if task.get(field) is not None:
                task[field] = str(task[field])

        task["status_history"] = [
            {
                **entry,
                "changed_by": str(entry["changed_by"])
                if entry.get("changed_by") is not None
                else None,
                "changed_at": entry["changed_at"].isoformat()
                if hasattr(entry.get("changed_at"), "isoformat")
                else entry.get("changed_at"),
            }
            for entry in task.get("status_history", [])
        ]

        return task

    async def create_task(
        self,
        organization_id: str,
        created_by: str,
        task_data: dict,
    ):
        await self._validate_organization(organization_id)

        project = await self._get_project(
            organization_id,
            task_data["project_id"],
        )

        await self._validate_assignee(
            organization_id,
            task_data["assignee_id"],
            project,
        )

        if not ObjectId.is_valid(created_by):
            raise ValueError("Invalid creator user ID")

        creator = await self.db.users.find_one({
            "_id": ObjectId(created_by),
            "organization_id": ObjectId(organization_id),
            "status": "active",
        })

        if not creator:
            raise ValueError(
                "Creator user not found or inactive in this organization"
            )

        task_data["created_by"] = created_by

        # Save the task first.
        task = await self.repository.create(organization_id, task_data)
        serialized_task = self._serialize(task)

        # Notify the assigned employee after the task has been saved.

        notification_service = NotificationService(self.db)
        await notification_service.create_for_employee(
            organization_id=organization_id,
            employee_id=str(task_data["assignee_id"]),
            notification_type="task_assigned",
            title="New task assigned",
            message=f'You have been assigned a task: {task_data["title"]}',
            related_task_id=serialized_task["id"],
        )

        return serialized_task

    async def get_task(
        self,
        organization_id: str,
        task_id: str,
        employee_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        task = await self.repository.get_by_id(
            organization_id,
            task_id,
        )

        if not task:
            return None

        # Employee-linked users may only view tasks assigned to them.
        if employee_id is not None and task["assignee_id"] != employee_id:
            return None

        return self._serialize(task)
    
    async def get_all_tasks(
        self,
        organization_id: str,
        skip: int = 0,
        limit: int = 20,
        employee_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        tasks = await self.repository.get_all(
            organization_id,
            skip,
            limit,
            assignee_id=employee_id,
        )

        return [self._serialize(task) for task in tasks]
    
    async def update_task(
        self,
        organization_id: str,
        task_id: str,
        update_data: dict,
        employee_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        existing = await self.repository.get_by_id(organization_id, task_id)
        if not existing:
            return None

        # Employee-linked users can update only tasks assigned to them.
        # Organization admins (employee_id=None) retain organization-wide access.
        if employee_id is not None and existing["assignee_id"] != employee_id:
            return None

        project = await self._get_project(
            organization_id,
            existing["project_id"],
        )

        previous_assignee_id = str(existing["assignee_id"])
        new_assignee_id = str(
            update_data.get("assignee_id", existing["assignee_id"])
        )

        await self._validate_assignee(
            organization_id,
            new_assignee_id,
            project,
        )

        task = await self.repository.update(
            organization_id,
            task_id,
            update_data,
        )

        if not task:
            return None

        serialized_task = self._serialize(task)

        # Notify the new assignee only when the assignment actually changed.
        if new_assignee_id != previous_assignee_id:
            from app.services.notification_service import NotificationService

            notification_service = NotificationService(self.db)
            await notification_service.create_for_employee(
                organization_id=organization_id,
                employee_id=new_assignee_id,
                notification_type="task_assigned",
                title="Task assigned to you",
                message=f'You have been assigned a task: {serialized_task["title"]}',
                related_task_id=serialized_task["id"],
            )

        return serialized_task

    async def update_task_status(
        self,
        organization_id: str,
        task_id: str,
        new_status: str,
        changed_by: str,
        employee_id: str | None = None,
    ):
        await self._validate_organization(organization_id)

        existing = await self.repository.get_by_id(organization_id, task_id)
        if not existing:
            return None

        # Employee-linked users can change status only on tasks assigned to them.
        # Organization admins (employee_id=None) retain organization-wide access.
        if employee_id is not None and existing["assignee_id"] != employee_id:
            return None

        if not ObjectId.is_valid(changed_by):
            raise ValueError("Invalid user ID")

        user = await self.db.users.find_one({
            "_id": ObjectId(changed_by),
            "organization_id": ObjectId(organization_id),
            "status": "active",
        })

        if not user:
            raise ValueError(
                "User not found or inactive in this organization"
            )

        allowed_transitions = {
            "todo": {"in_progress", "cancelled"},
            "in_progress": {"completed", "cancelled", "todo"},
            "completed": set(),
            "cancelled": set(),
        }

        current_status = existing["status"]
        if new_status not in allowed_transitions.get(current_status, set()):
            raise ValueError(
                f"Cannot change task status from {current_status} to {new_status}"
            )

        task = await self.repository.update_status(
            organization_id,
            task_id,
            new_status,
            changed_by,
        )

        if not task:
            return None

        serialized_task = self._serialize(task)

        # Notify the creator, unless they are the user who changed the status.
        creator_user_id = str(existing["created_by"])
        if creator_user_id != changed_by:
            from app.repositories.notification_repository import (
                NotificationRepository,
            )

            notification_repository = NotificationRepository(self.db)
            await notification_repository.create({
                "organization_id": ObjectId(organization_id),
                "recipient_user_id": ObjectId(creator_user_id),
                "notification_type": "task_status_changed",
                "title": "Task status updated",
                "message": (
                    f'Task "{serialized_task["title"]}" status changed '
                    f'from {current_status} to {new_status}.'
                ),
                "related_task_id": ObjectId(serialized_task["id"]),
                "is_read": False,
            })

        return serialized_task

    async def get_open_task_count(
        self,
        organization_id: str,
    ) -> int:
        await self._validate_organization(organization_id)

        return await self.repository.count_open_by_organization(
            organization_id
        )