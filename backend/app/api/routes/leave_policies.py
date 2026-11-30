
from bson import ObjectId
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    status,
    Request
)

from app.db.dependencies import get_database
from app.api.dependencies.permissions import require_permission
from app.services.leave_policy_service import LeavePolicyService

from app.schemas.leave_policy import (
    LeavePolicyCreate,
    LeavePolicyUpdate,
    LeavePolicyStatusUpdate
)


router = APIRouter(
    prefix="/leave-policies",
    tags=["Leave Policy Management"]
)


def get_leave_policy_service(
    request: Request,
    db=Depends(get_database)
):
    return LeavePolicyService(
        db,
        request.app.state.mongo_client
    )


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_leave_policy(
    policy_data: LeavePolicyCreate,
    current_user=Depends(
        require_permission("leave_policy:create")
    ),
    service: LeavePolicyService = Depends(
        get_leave_policy_service
    )
):
    try:
        return await service.create_policy(
            str(current_user["organization_id"]),
            policy_data.model_dump(exclude_unset=True)
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        )


@router.get("/")
async def get_all_leave_policies(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    policy_status: str | None = Query(
        default=None,
        alias="status",
        pattern="^(active|inactive)$"
    ),
    current_user=Depends(
        require_permission("leave_policy:read")
    ),
    service: LeavePolicyService = Depends(
        get_leave_policy_service
    )
):
    return await service.get_all_policies(
        str(current_user["organization_id"]),
        skip,
        limit,
        policy_status
    )


@router.get("/leave-type/{leave_type_id}")
async def get_policies_by_leave_type(
    leave_type_id: str,
    policy_status: str | None = Query(
        default=None,
        alias="status",
        pattern="^(active|inactive)$"
    ),
    current_user=Depends(
        require_permission("leave_policy:read")
    ),
    service: LeavePolicyService = Depends(
        get_leave_policy_service
    )
):
    if not ObjectId.is_valid(leave_type_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid leave type ID"
        )

    try:
        return await service.get_policies_by_leave_type(
            str(current_user["organization_id"]),
            leave_type_id,
            policy_status
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc)
        )


@router.get("/{policy_id}")
async def get_leave_policy(
    policy_id: str,
    current_user=Depends(
        require_permission("leave_policy:read")
    ),
    service: LeavePolicyService = Depends(
        get_leave_policy_service
    )
):
    if not ObjectId.is_valid(policy_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid leave policy ID"
        )

    policy = await service.get_policy(
        str(current_user["organization_id"]),
        policy_id
    )

    if not policy:
        raise HTTPException(
            status_code=404,
            detail="Leave policy not found"
        )

    return policy


@router.put("/{policy_id}")
async def update_leave_policy(
    policy_id: str,
    policy_data: LeavePolicyUpdate,
    current_user=Depends(
        require_permission("leave_policy:update")
    ),
    service: LeavePolicyService = Depends(
        get_leave_policy_service
    )
):
    if not ObjectId.is_valid(policy_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid leave policy ID"
        )

    try:
        policy = await service.update_policy(
            str(current_user["organization_id"]),
            policy_id,
            policy_data.model_dump(exclude_unset=True)
        )

        if not policy:
            raise HTTPException(
                status_code=404,
                detail="Leave policy not found"
            )

        return policy

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        )


@router.patch("/{policy_id}/status")
async def update_leave_policy_status(
    policy_id: str,
    status_data: LeavePolicyStatusUpdate,
    current_user=Depends(
        require_permission("leave_policy:update")
    ),
    service: LeavePolicyService = Depends(
        get_leave_policy_service
    )
):
    if not ObjectId.is_valid(policy_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid leave policy ID"
        )

    try:
        policy = await service.update_policy_status(
            str(current_user["organization_id"]),
            policy_id,
            status_data.status
        )

        if not policy:
            raise HTTPException(
                status_code=404,
                detail="Leave policy not found"
            )

        return policy

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        )
