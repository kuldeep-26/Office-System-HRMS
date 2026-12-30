
from datetime import date
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)


class LeaveRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    leave_type_id: str
    start_date: date
    end_date: date
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("leave_type_id")
    @classmethod
    def validate_leave_type_id(cls, value):
        from bson import ObjectId

        value = value.strip()

        if not ObjectId.is_valid(value):
            raise ValueError("Invalid leave_type_id")

        return value

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Leave reason cannot be empty")

        return value

    @model_validator(mode="after")
    def validate_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("End date cannot be before start date")

        return self


class LeaveRequestUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_date: date | None = None
    end_date: date | None = None
    reason: str | None = Field(default=None, min_length=3, max_length=500)

    @field_validator("reason")
    @classmethod
    def validate_reason(cls, value):
        if value is None:
            return value

        value = value.strip()

        if not value:
            raise ValueError("Leave reason cannot be empty")

        return value

    @model_validator(mode="after")
    def validate_dates(self):
        if (
            self.start_date is not None
            and self.end_date is not None
            and self.end_date < self.start_date
        ):
            raise ValueError("End date cannot be before start date")

        return self


class LeaveRequestReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["approved", "rejected"]
    review_comment: str | None = Field(default=None, max_length=500)

    @field_validator("review_comment")
    @classmethod
    def validate_review_comment(cls, value):
        if value is None:
            return value

        value = value.strip()
        return value or None


class LeaveRequestResponse(BaseModel):
    public_code: str | None = None
    id: str
    organization_id: str
    employee_id: str
    leave_type_id: str

    start_date: str
    end_date: str
    total_days: int

    reason: str
    status: Literal[
        "pending",
        "approved",
        "rejected",
        "cancelled",
    ]

    review_comment: str | None = None
    reviewed_by: str | None = None
    reviewed_at: str | None = None

    created_at: str
    updated_at: str
