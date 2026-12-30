from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.permissions import require_permission, get_current_organization_user
from app.db.dependencies import get_database
from app.schemas.payroll import PayrollRunCreate, PayrollRunStatusUpdate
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


@router.get("/my-payslips")
async def list_my_payslips(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    current_user=Depends(get_current_organization_user),
    db=Depends(get_database),
):
    """List approved payroll periods containing only the linked employee."""
    employee_id = current_user.get("employee_id")
    if not employee_id or not ObjectId.is_valid(employee_id):
        raise HTTPException(status_code=403, detail="Account is not linked to an employee")
    organization_id = ObjectId(current_user["organization_id"])
    employee = await db.employees.find_one({
        "_id": ObjectId(employee_id),
        "organization_id": organization_id,
        "status": "active",
    }, {"_id": 1})
    if not employee:
        raise HTTPException(status_code=403, detail="Active employee profile required")
    criteria = {
        "organization_id": organization_id,
        "status": "approved",
        "employee_results.employee_id": str(employee_id),
    }
    cursor = db.payroll_runs.find(criteria, {
        "_id": 1, "public_code": 1, "period_start": 1, "period_end": 1,
    }).sort([("period_end", -1), ("_id", -1)]).skip(skip).limit(limit)
    runs = await cursor.to_list(length=limit)
    return {
        "items": [
            {
                "payroll_run_id": str(run["_id"]),
                "public_code": run.get("public_code"),
                "period_start": run["period_start"],
                "period_end": run["period_end"],
            }
            for run in runs
        ],
        "total": await db.payroll_runs.count_documents(criteria),
    }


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


@router.patch("/{payroll_run_id}/status")
async def update_payroll_status(
    payroll_run_id: str,
    status_data: PayrollRunStatusUpdate,
    current_user=Depends(require_permission("payroll:manage")),
    service: PayrollService = Depends(get_payroll_service),
):
    if not ObjectId.is_valid(payroll_run_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payroll run ID",
        )

    try:
        return await service.update_payroll_status(
            organization_id=str(current_user["organization_id"]),
            payroll_run_id=payroll_run_id,
            new_status=status_data.status,
            remarks=status_data.remarks,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )

@router.get("/{payroll_run_id}/my-payslip")
async def get_my_payslip(
    payroll_run_id: str,
    current_user=Depends(get_current_organization_user),
    service: PayrollService = Depends(get_payroll_service),
    db=Depends(get_database),
):
    if payroll_run_id.upper().startswith("PAY_") and current_user.get("employee_id"):
        run = await db.payroll_runs.find_one({
            "organization_id": ObjectId(current_user["organization_id"]),
            "public_code": payroll_run_id.upper(),
            "status": "approved",
            "employee_results.employee_id": str(current_user["employee_id"]),
        }, {"_id": 1})
        if not run:
            raise HTTPException(404, "Payslip unavailable")
        payroll_run_id = str(run["_id"])
    if not ObjectId.is_valid(payroll_run_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payroll run ID",
        )

    employee_id = current_user.get("employee_id")

    if not employee_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is not linked to an employee",
        )

    try:
        return await service.get_employee_payslip(
            organization_id=current_user["organization_id"],
            payroll_run_id=payroll_run_id,
            employee_id=employee_id,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )