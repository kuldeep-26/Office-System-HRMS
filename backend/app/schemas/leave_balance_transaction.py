
from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from bson import ObjectId
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator
)


class LeaveBalanceTransactionCreate(BaseModel):

    model_config = ConfigDict(extra="forbid")

    employee_id: str
    leave_type_id: str
    year: int = Field(ge=2000, le=2100)

    transaction_type: Literal[
        "credit",
        "debit",
        "carry_forward",
        "adjustment",
        "reversal"
    ]

    amount: Decimal = Field(
        gt=0,
        max_digits=8,
        decimal_places=2
    )

    reason: str = Field(
        min_length=3,
        max_length=500
    )

    reference_type: Optional[
        Literal[
            "manual",
            "leave_request",
            "policy",
            "carry_forward",
            "reversal"
        ]
    ] = "manual"

    reference_id: Optional[str] = None

    adjustment_direction: Optional[
        Literal["credit", "debit"]
    ] = None

    idempotency_key: str = Field(
        min_length=8,
        max_length=100
    )

    @field_validator("employee_id", "leave_type_id")
    @classmethod
    def validate_object_ids(cls, value):

        value = value.strip()

        if not ObjectId.is_valid(value):
            raise ValueError("Invalid MongoDB ObjectId")

        return value

    @field_validator("reference_id")
    @classmethod
    def validate_reference_id(cls, value):

        if value is not None:
            value = value.strip()

            if not ObjectId.is_valid(value):
                raise ValueError("Invalid reference ID")

        return value

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value):

        value = value.strip()

        if not value:
            raise ValueError("Reason cannot be empty")

        return value

    @field_validator("idempotency_key")
    @classmethod
    def validate_idempotency_key(cls, value):

        value = value.strip()

        if not value:
            raise ValueError("Idempotency key cannot be empty")

        return value

    @model_validator(mode="after")
    def validate_transaction_rules(self):

        if self.transaction_type == "adjustment":
            if self.adjustment_direction is None:
                raise ValueError(
                    "Adjustment direction must be credit or debit"
                )
        elif self.adjustment_direction is not None:
            raise ValueError(
                "Adjustment direction is only allowed for adjustment transactions"
            )

        if self.transaction_type == "reversal":
            if self.reference_id is None:
                raise ValueError(
                    "Reversal must reference the original transaction"
                )

            if self.reference_type != "reversal":
                raise ValueError(
                    "Reversal reference type must be reversal"
                )

        return self


class LeaveBalanceTransactionResponse(BaseModel):

    id: str
    organization_id: str
    employee_id: str
    leave_type_id: str
    balance_id: str

    year: int

    transaction_type: str
    amount: Decimal

    previous_balance: Decimal
    new_balance: Decimal

    reason: str

    reference_type: Optional[str] = None
    reference_id: Optional[str] = None

    idempotency_key: str
    created_by: str
    created_at: datetime
