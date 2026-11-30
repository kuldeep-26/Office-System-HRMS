
from datetime import datetime
from decimal import Decimal
from typing import Literal

from bson import ObjectId
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator
)


class LeaveBalanceInitialize(BaseModel):

    model_config = ConfigDict(extra="forbid")

    employee_id: str
    leave_type_id: str
    year: int = Field(ge=2000, le=2100)

    @field_validator("employee_id", "leave_type_id")
    @classmethod
    def validate_object_ids(cls, value):
        value = value.strip()

        if not ObjectId.is_valid(value):
            raise ValueError("Invalid MongoDB ObjectId")

        return value


class LeaveBalanceResponse(BaseModel):

    id: str
    organization_id: str
    employee_id: str
    leave_type_id: str
    policy_id: str

    year: int

    opening_balance: Decimal
    accrued: Decimal
    carry_forward: Decimal
    adjusted: Decimal

    used: Decimal
    pending: Decimal
    available_balance: Decimal

    created_at: datetime
    updated_at: datetime
