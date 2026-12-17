
from bson import ObjectId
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
from app.services.leave_request_service import LeaveRequestService

from app.schemas.leave_request import (
    LeaveRequestCreate,
    LeaveRequestUpdate,
    LeaveRequestReview,
)


router = APIRouter(
    prefix="/leave-requests",
    tags=["Leave Request Management"],
)


def get_leave_request_service(
    request: Request,
    db=Depends(get_database),
):
    mongo_client = request.app.state.mongo_client

    return LeaveRequestService(db, mongo_client)

def get_authenticated_employee_id(current_user):
    employee_id = current_user.get("employee_id")

    if not employee_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is not linked to an employee record",
        )

    return str(employee_id)


# ---------------------------------------------------------
# CREATE LEAVE REQUEST
# ---------------------------------------------------------

@router.post(
    "/",
    status_code=status.HTTP_201_CREATED,
)
async def create_leave_request(
    request_data: LeaveRequestCreate,
    current_user=Depends(
        require_permission("leave_request:create")
    ),
    service: LeaveRequestService = Depends(
        get_leave_request_service
    ),
):
    try:
        return await service.create_leave_request(
            str(current_user["organization_id"]),
            get_authenticated_employee_id(current_user),
            request_data.model_dump(),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


# ---------------------------------------------------------
# GET MY LEAVE REQUESTS
# ---------------------------------------------------------

@router.get("/my")
async def get_my_leave_requests(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    request_status: str | None = Query(
        default=None,
        alias="status",
        pattern="^(pending|approved|rejected|cancelled)$",
    ),
    current_user=Depends(
        require_permission("leave_request:self_read")
    ),
    service: LeaveRequestService = Depends(
        get_leave_request_service
    ),
):
    try:
        return await service.get_employee_requests(
            str(current_user["organization_id"]),
            get_authenticated_employee_id(current_user),
            skip,
            limit,
            request_status,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )

@router.get("/")
async def get_organization_leave_requests(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    request_status: str | None = Query(
        default=None,
        alias="status",
        pattern="^(pending|approved|rejected|cancelled)$",
    ),
    employee_id: str | None = Query(default=None),
    current_user=Depends(
        require_permission("leave_request:review")
    ),
    service: LeaveRequestService = Depends(
        get_leave_request_service
    ),
):
    try:
        return await service.get_organization_requests(
            str(current_user["organization_id"]),
            skip=skip,
            limit=limit,
            status=request_status,
            employee_id=employee_id,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.get("/pending-count")
async def get_pending_leave_request_count(
    current_user=Depends(
        require_permission("leave_request:review")
    ),
    service: LeaveRequestService = Depends(
        get_leave_request_service
    ),
):
    return {
        "total": await service.get_pending_request_count(
            str(current_user["organization_id"])
        )
    }

# ---------------------------------------------------------
# UPDATE PENDING LEAVE REQUEST
# ---------------------------------------------------------

@router.put("/{request_id}")
async def update_leave_request(
    request_id: str,
    request_data: LeaveRequestUpdate,
    current_user=Depends(
        require_permission("leave_request:update")
    ),
    service: LeaveRequestService = Depends(
        get_leave_request_service
    ),
):
    if not ObjectId.is_valid(request_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid leave request ID",
        )

    try:
        return await service.update_leave_request(
            str(current_user["organization_id"]),
            get_authenticated_employee_id(current_user),
            request_id,
            request_data.model_dump(exclude_unset=True),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


# ---------------------------------------------------------
# APPROVE OR REJECT LEAVE REQUEST
# ---------------------------------------------------------

@router.patch("/{request_id}/review")
async def review_leave_request(
    request_id: str,
    review_data: LeaveRequestReview,
    current_user=Depends(
        require_permission("leave_request:review")
    ),
    service: LeaveRequestService = Depends(
        get_leave_request_service
    ),
):
    if not ObjectId.is_valid(request_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid leave request ID",
        )

    try:
        return await service.review_leave_request(
            str(current_user["organization_id"]),
            request_id,
            str(current_user["id"]),
            review_data.model_dump(exclude_unset=True),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


# ---------------------------------------------------------
# CANCEL PENDING LEAVE REQUEST
# ---------------------------------------------------------

@router.patch("/{request_id}/cancel")
async def cancel_leave_request(
    request_id: str,
    current_user=Depends(
        require_permission("leave_request:cancel")
    ),
    service: LeaveRequestService = Depends(
        get_leave_request_service
    ),
):
    if not ObjectId.is_valid(request_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid leave request ID",
        )

    try:
        return await service.cancel_leave_request(
            str(current_user["organization_id"]),
            get_authenticated_employee_id(current_user),
            request_id,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
