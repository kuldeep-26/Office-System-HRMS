
from datetime import date
from decimal import Decimal
from typing import Literal

from bson import ObjectId
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator
)


class LeavePolicyCreate(BaseModel):

    model_config = ConfigDict(extra="forbid")

    leave_type_id: str

    annual_entitlement: Decimal = Field(
        ge=0,
        le=365,
        max_digits=6,
        decimal_places=2
    )

    accrual_frequency: Literal["yearly", "monthly"] = "yearly"

    carry_forward_enabled: bool = False

    carry_forward_limit: Decimal = Field(
        default=Decimal("0"),
        ge=0,
        le=365,
        max_digits=6,
        decimal_places=2
    )

    max_balance: Decimal = Field(
        ge=0,
        le=365,
        max_digits=6,
        decimal_places=2
    )

    minimum_service_days: int = Field(
        default=0,
        ge=0,
        le=3650
    )

    effective_from: date

    effective_to: date | None = None

    @field_validator("leave_type_id")
    @classmethod
    def validate_leave_type_id(cls, value):
        value = value.strip()

        if not ObjectId.is_valid(value):
            raise ValueError("Invalid leave type ID")

        return value

    @model_validator(mode="after")
    def validate_policy_rules(self):

        if (
            self.effective_to is not None
            and self.effective_to < self.effective_from
        ):
            raise ValueError(
                "Effective end date cannot be earlier than start date"
            )

        if self.carry_forward_enabled:
            if self.carry_forward_limit <= 0:
                raise ValueError(
                    "Carry-forward limit must be greater than zero "
                    "when carry-forward is enabled"
                )
        elif self.carry_forward_limit != 0:
            raise ValueError(
                "Carry-forward limit must be zero when carry-forward "
                "is disabled"
            )

        if self.max_balance < self.annual_entitlement:
            raise ValueError(
                "Maximum balance cannot be less than annual entitlement"
            )

        if self.carry_forward_limit > self.max_balance:
            raise ValueError(
                "Carry-forward limit cannot exceed maximum balance"
            )

        return self


class LeavePolicyUpdate(BaseModel):

    model_config = ConfigDict(extra="forbid")

    annual_entitlement: Decimal | None = Field(
        default=None,
        ge=0,
        le=365,
        max_digits=6,
        decimal_places=2
    )

    accrual_frequency: Literal["yearly", "monthly"] | None = None

    carry_forward_enabled: bool | None = None

    carry_forward_limit: Decimal | None = Field(
        default=None,
        ge=0,
        le=365,
        max_digits=6,
        decimal_places=2
    )

    max_balance: Decimal | None = Field(
        default=None,
        ge=0,
        le=365,
        max_digits=6,
        decimal_places=2
    )

    minimum_service_days: int | None = Field(
        default=None,
        ge=0,
        le=3650
    )

    effective_from: date | None = None

    effective_to: date | None = None

    @model_validator(mode="after")
    def validate_effective_dates(self):

        if (
            self.effective_from is not None
            and self.effective_to is not None
            and self.effective_to < self.effective_from
        ):
            raise ValueError(
                "Effective end date cannot be earlier than start date"
            )

        return self


class LeavePolicyStatusUpdate(BaseModel):

    model_config = ConfigDict(extra="forbid")

    status: Literal["active", "inactive"]


class LeavePolicyResponse(BaseModel):

    id: str
    organization_id: str
    leave_type_id: str

    annual_entitlement: Decimal
    accrual_frequency: Literal["yearly", "monthly"]

    carry_forward_enabled: bool
    carry_forward_limit: Decimal

    max_balance: Decimal
    minimum_service_days: int

    effective_from: str
    effective_to: str | None = None

    status: Literal["active", "inactive"]

    created_at: str
    updated_at: str
