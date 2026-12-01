
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    status,
)

from app.db.dependencies import get_database
from app.api.dependencies.permissions import require_permission

from app.schemas.leave_balance_transaction import (
    LeaveBalanceTransactionCreate,
)
from app.services.leave_balance_transaction_service import (
    LeaveBalanceTransactionService,
)


router = APIRouter(
    prefix="/leave-balance-transactions",
    tags=["Leave Balance Transactions"],
)


# --------------------------------------------------
# LEAVE BALANCE TRANSACTION SERVICE DEPENDENCY
# --------------------------------------------------

def get_leave_balance_transaction_service(
    request: Request,
    db=Depends(get_database),
):
    mongo_client = request.app.state.mongo_client

    return LeaveBalanceTransactionService(
        db,
        mongo_client,
    )


# --------------------------------------------------
# CREATE LEAVE BALANCE TRANSACTION
# --------------------------------------------------

@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
)
async def create_leave_balance_transaction(
    transaction_data: LeaveBalanceTransactionCreate,
    current_user=Depends(
        require_permission("leave_balance:transaction_create")
    ),
    service: LeaveBalanceTransactionService = Depends(
        get_leave_balance_transaction_service
    ),
):
    try:
        return await service.create_transaction(
            organization_id=str(current_user["organization_id"]),
            current_user=current_user,
            data=transaction_data,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


# --------------------------------------------------
# EMPLOYEE: GET OWN TRANSACTION HISTORY
# --------------------------------------------------

@router.get("/my")
async def get_my_leave_balance_transactions(
    year: int = Query(ge=2000, le=2100),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_user=Depends(
        require_permission("leave_balance:self_read")
    ),
    service: LeaveBalanceTransactionService = Depends(
        get_leave_balance_transaction_service
    ),
):
    employee_id = current_user.get("employee_id")

    if not employee_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is not linked to an employee",
        )

    try:
        return await service.get_employee_transactions(
            organization_id=str(current_user["organization_id"]),
            employee_id=str(employee_id),
            year=year,
            skip=skip,
            limit=limit,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


# --------------------------------------------------
# HR / ADMIN: GET EMPLOYEE TRANSACTION HISTORY
# --------------------------------------------------

@router.get("/employee/{employee_id}")
async def get_employee_leave_balance_transactions(
    employee_id: str,
    year: int = Query(ge=2000, le=2100),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    current_user=Depends(
        require_permission("leave_balance:transaction_read")
    ),
    service: LeaveBalanceTransactionService = Depends(
        get_leave_balance_transaction_service
    ),
):
    try:
        return await service.get_employee_transactions(
            organization_id=str(current_user["organization_id"]),
            employee_id=employee_id,
            year=year,
            skip=skip,
            limit=limit,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


# --------------------------------------------------
# HR / ADMIN: GET TRANSACTIONS FOR A SPECIFIC BALANCE
# --------------------------------------------------

@router.get("/balance/{balance_id}")
async def get_leave_balance_transaction_history(
    balance_id: str,
    current_user=Depends(
        require_permission("leave_balance:transaction_read")
    ),
    service: LeaveBalanceTransactionService = Depends(
        get_leave_balance_transaction_service
    ),
):
    try:
        return await service.get_balance_transactions(
            organization_id=str(current_user["organization_id"]),
            balance_id=balance_id,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
