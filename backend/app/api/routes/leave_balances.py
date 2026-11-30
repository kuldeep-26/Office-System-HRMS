
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    status
)

from app.db.dependencies import get_database
from app.api.dependencies.permissions import (
    get_current_organization_user,
    require_permission
)

from app.schemas.leave_balance import LeaveBalanceInitialize
from app.services.leave_balance_service import LeaveBalanceService


router = APIRouter(
    prefix="/leave-balances",
    tags=["Leave Balance Management"]
)


# --------------------------------------------------
# LEAVE BALANCE SERVICE DEPENDENCY
# --------------------------------------------------

def get_leave_balance_service(
    db=Depends(get_database)
):
    return LeaveBalanceService(db)


# --------------------------------------------------
# INITIALIZE EMPLOYEE LEAVE BALANCE
# --------------------------------------------------

@router.post(
    "/initialize",
    status_code=status.HTTP_201_CREATED
)
async def initialize_leave_balance(
    balance_data: LeaveBalanceInitialize,
    current_user=Depends(
        require_permission("leave_balance:initialize")
    ),
    service: LeaveBalanceService = Depends(
        get_leave_balance_service
    )
):

    try:
        return await service.initialize_balance(
            organization_id=str(
                current_user["organization_id"]
            ),
            employee_id=balance_data.employee_id,
            leave_type_id=balance_data.leave_type_id,
            year=balance_data.year
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )


# --------------------------------------------------
# EMPLOYEE: GET OWN LEAVE BALANCES
# --------------------------------------------------

@router.get("/my")
async def get_my_leave_balances(
    year: int = Query(ge=2000, le=2100),
    current_user=Depends(
        require_permission("leave_balance:self_read")
    ),
    service: LeaveBalanceService = Depends(
        get_leave_balance_service
    )
):

    employee_id = current_user.get("employee_id")

    if not employee_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is not linked to an employee"
        )

    try:
        return await service.get_employee_balances(
            organization_id=str(
                current_user["organization_id"]
            ),
            employee_id=employee_id,
            year=year
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )


# --------------------------------------------------
# HR / ADMIN: GET EMPLOYEE LEAVE BALANCES
# --------------------------------------------------

@router.get("/employee/{employee_id}")
async def get_employee_leave_balances(
    employee_id: str,
    year: int = Query(ge=2000, le=2100),
    current_user=Depends(
        require_permission("leave_balance:read")
    ),
    service: LeaveBalanceService = Depends(
        get_leave_balance_service
    )
):

    try:
        return await service.get_employee_balances(
            organization_id=str(
                current_user["organization_id"]
            ),
            employee_id=employee_id,
            year=year
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        )
