from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.permissions import require_permission
from app.db.dependencies import get_database
from app.schemas.payroll import PayrollRunCreate
from app.services.payroll_service import PayrollService


router = APIRouter(
    prefix="/payroll",
    tags=["Payroll Management"],
)


def get_payroll_service(db=Depends(get_database)):
    return PayrollService(db)


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_payroll_run(
    payroll_data: PayrollRunCreate,
    current_user=Depends(require_permission("payroll:manage")),
    service: PayrollService = Depends(get_payroll_service),
):
    try:
        return await service.create(
            organization_id=str(current_user["organization_id"]),
            payroll_run_data=payroll_data.model_dump(exclude_unset=True),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.get("/")
async def get_payroll_runs(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user=Depends(require_permission("payroll:read")),
    service: PayrollService = Depends(get_payroll_service),
):
    return await service.get_all(
        organization_id=str(current_user["organization_id"]),
        skip=skip,
        limit=limit,
    )


@router.get("/{payroll_run_id}")
async def get_payroll_run(
    payroll_run_id: str,
    current_user=Depends(require_permission("payroll:read")),
    service: PayrollService = Depends(get_payroll_service),
):
    if not ObjectId.is_valid(payroll_run_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payroll run ID",
        )

    payroll_run = await service.get_by_id(
        organization_id=str(current_user["organization_id"]),
        payroll_run_id=payroll_run_id,
    )

    if not payroll_run:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payroll run not found",
        )

    return payroll_run

@router.post("/{payroll_run_id}/calculate")
async def calculate_payroll_run(
    payroll_run_id: str,
    current_user=Depends(require_permission("payroll:manage")),
    service: PayrollService = Depends(get_payroll_service),
):
    if not ObjectId.is_valid(payroll_run_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid payroll run ID",
        )

    try:
        return await service.calculate_payroll_run(
            str(current_user["organization_id"]),
            payroll_run_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))