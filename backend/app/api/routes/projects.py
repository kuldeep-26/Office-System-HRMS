from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.permissions import require_permission
from app.db.dependencies import get_database
from app.schemas.project import (
    ProjectCreate,
    ProjectUpdate,
    ProjectStatusUpdate,
)
from app.services.project_service import ProjectService


router = APIRouter(
    prefix="/projects",
    tags=["Project Management"],
)


def get_project_service(db=Depends(get_database)):
    return ProjectService(db)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_project(
    project_data: ProjectCreate,
    current_user=Depends(require_permission("project:create")),
    service: ProjectService = Depends(get_project_service),
):
    try:
        return await service.create_project(
            organization_id=str(current_user["organization_id"]),
            project_data=project_data.model_dump(exclude_unset=True),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.get("/")
async def get_all_projects(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user=Depends(require_permission("project:read")),
    service: ProjectService = Depends(get_project_service),
):
    return await service.get_all_projects(
        organization_id=str(current_user["organization_id"]),
        skip=skip,
        limit=limit,
        employee_id=(
            current_user.get("employee_id")
            if "employee" in set(current_user.get("role_names", []))
            else None
        ),
    )


@router.get("/{project_id}")
async def get_project(
    project_id: str,
    current_user=Depends(require_permission("project:read")),
    service: ProjectService = Depends(get_project_service),
):
    if not ObjectId.is_valid(project_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid project ID",
        )

    project = await service.get_project(
        organization_id=str(current_user["organization_id"]),
        project_id=project_id,
        employee_id=(
            current_user.get("employee_id")
            if "employee" in set(current_user.get("role_names", []))
            else None
        ),
    )

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    return project


@router.put("/{project_id}")
async def update_project(
    project_id: str,
    project_data: ProjectUpdate,
    current_user=Depends(require_permission("project:update")),
    service: ProjectService = Depends(get_project_service),
):
    if not ObjectId.is_valid(project_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid project ID",
        )

    try:
        project = await service.update_project(
            organization_id=str(current_user["organization_id"]),
            project_id=project_id,
            update_data=project_data.model_dump(exclude_unset=True),
        )

        if not project:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found",
            )

        return project

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.patch("/{project_id}/status")
async def update_project_status(
    project_id: str,
    status_data: ProjectStatusUpdate,
    current_user=Depends(require_permission("project:update")),
    service: ProjectService = Depends(get_project_service),
):
    if not ObjectId.is_valid(project_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid project ID",
        )

    try:
        project = await service.update_project_status(
            organization_id=str(current_user["organization_id"]),
            project_id=project_id,
            new_status=status_data.status,
        )

        if not project:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found",
            )

        return project

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
