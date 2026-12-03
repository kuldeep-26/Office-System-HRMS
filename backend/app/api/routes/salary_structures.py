from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.permissions import require_permission
from app.db.dependencies import get_database
from app.schemas.salary_structure import SalaryStructureCreate
from app.services.salary_structure_service import SalaryStructureService


router = APIRouter(
    prefix="/salary-structures",
    tags=["Salary Structure Management"],
)


def get_salary_structure_service(db=Depends(get_database)):
    return SalaryStructureService(db)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_salary_structure(
    structure_data: SalaryStructureCreate,
    current_user=Depends(require_permission("salary_structure:create")),
    service: SalaryStructureService = Depends(get_salary_structure_service),
):
    try:
        return await service.create(
        organization_id=str(current_user["organization_id"]),
        salary_structure_data=structure_data.model_dump(exclude_unset=True),
    )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.get("/")
async def get_salary_structures(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user=Depends(require_permission("salary_structure:read")),
    service: SalaryStructureService = Depends(get_salary_structure_service),
):
    return await service.get_all(
        organization_id=str(current_user["organization_id"]),
        skip=skip,
        limit=limit,
    )


@router.get("/{structure_id}")
async def get_salary_structure(
    structure_id: str,
    current_user=Depends(require_permission("salary_structure:read")),
    service: SalaryStructureService = Depends(get_salary_structure_service),
):
    if not ObjectId.is_valid(structure_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid salary structure ID",
        )

    structure = await service.get_by_id(
        organization_id=str(current_user["organization_id"]),
        salary_structure_id=structure_id,
    )

    if not structure:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Salary structure not found",
        )

    return structure