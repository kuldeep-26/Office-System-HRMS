from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.permissions import require_permission
from app.db.dependencies import get_database
from app.schemas.task import TaskCreate, TaskUpdate, TaskStatusUpdate
from app.services.task_service import TaskService


router = APIRouter(
    prefix="/tasks",
    tags=["Task Management"],
)


def get_task_service(db=Depends(get_database)):
    return TaskService(db)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_task(
    task_data: TaskCreate,
    current_user=Depends(require_permission("task:create")),
    service: TaskService = Depends(get_task_service),
):
    try:
        return await service.create_task(
            organization_id=str(current_user["organization_id"]),
            created_by=str(current_user["id"]),
            task_data=task_data.model_dump(exclude_unset=True),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.get("/")
async def get_all_tasks(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user=Depends(require_permission("task:read")),
    service: TaskService = Depends(get_task_service),
):
    return await service.get_all_tasks(
        organization_id=str(current_user["organization_id"]),
        employee_id=current_user.get("employee_id"),
        skip=skip,
        limit=limit,
    )

@router.get("/open-count")
async def get_open_task_count(
    current_user=Depends(require_permission("task:read")),
    service: TaskService = Depends(get_task_service),
):
    return {
        "total": await service.get_open_task_count(
            str(current_user["organization_id"])
        )
    }

@router.get("/{task_id}")
async def get_task(
    task_id: str,
    current_user=Depends(require_permission("task:read")),
    service: TaskService = Depends(get_task_service),
):
    if not ObjectId.is_valid(task_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid task ID",
        )

    task = await service.get_task(
        organization_id=str(current_user["organization_id"]),
        employee_id=current_user.get("employee_id"),
        task_id=task_id,
    )

    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )

    return task


@router.put("/{task_id}")
async def update_task(
    task_id: str,
    task_data: TaskUpdate,
    current_user=Depends(require_permission("task:update")),
    service: TaskService = Depends(get_task_service),
):
    if not ObjectId.is_valid(task_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid task ID",
        )

    try:
        task = await service.update_task(
            organization_id=str(current_user["organization_id"]),
            task_id=task_id,
            update_data=task_data.model_dump(exclude_unset=True),
            employee_id=current_user.get("employee_id")
        )

        if not task:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Task not found",
            )

        return task

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.patch("/{task_id}/status")
async def update_task_status(
    task_id: str,
    status_data: TaskStatusUpdate,
    current_user=Depends(require_permission("task:update")),
    service: TaskService = Depends(get_task_service),
):
    if not ObjectId.is_valid(task_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid task ID",
        )

    try:
        task = await service.update_task_status(
            organization_id=str(current_user["organization_id"]),
            task_id=task_id,
            new_status=status_data.status,
            changed_by=str(current_user["id"]),
            employee_id=current_user.get("employee_id")
        )

        if not task:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Task not found",
            )

        return task

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )