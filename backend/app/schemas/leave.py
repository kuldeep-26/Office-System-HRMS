
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator
)


class LeaveTypeCreate(BaseModel):

    model_config = ConfigDict(extra="forbid")

    leave_code: str = Field(
        min_length=2,
        max_length=30
    )

    leave_name: str = Field(
        min_length=2,
        max_length=100
    )

    description: str | None = Field(
        default=None,
        max_length=500
    )

    is_paid: bool = True

    requires_document: bool = False

    @field_validator("leave_code")
    @classmethod
    def validate_leave_code(cls, value):
        value = value.strip().upper()

        if not value:
            raise ValueError("Leave code cannot be empty")

        return value

    @field_validator("leave_name")
    @classmethod
    def validate_leave_name(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Leave name cannot be empty")

        return value

    @field_validator("description")
    @classmethod
    def validate_description(cls, value):
        if value is None:
            return value

        value = value.strip()

        return value or None


class LeaveTypeUpdate(BaseModel):

    model_config = ConfigDict(extra="forbid")

    leave_code: str | None = Field(
        default=None,
        min_length=2,
        max_length=30
    )

    leave_name: str | None = Field(
        default=None,
        min_length=2,
        max_length=100
    )

    description: str | None = Field(
        default=None,
        max_length=500
    )

    is_paid: bool | None = None

    requires_document: bool | None = None

    @field_validator("leave_code")
    @classmethod
    def validate_leave_code(cls, value):
        if value is None:
            return value

        value = value.strip().upper()

        if not value:
            raise ValueError("Leave code cannot be empty")

        return value

    @field_validator("leave_name")
    @classmethod
    def validate_leave_name(cls, value):
        if value is None:
            return value

        value = value.strip()

        if not value:
            raise ValueError("Leave name cannot be empty")

        return value

    @field_validator("description")
    @classmethod
    def validate_description(cls, value):
        if value is None:
            return value

        value = value.strip()

        return value or None


class LeaveTypeStatusUpdate(BaseModel):

    model_config = ConfigDict(extra="forbid")

    status: Literal["active", "inactive"]


class LeaveTypeResponse(BaseModel):

    id: str
    organization_id: str
    leave_code: str
    leave_name: str
    description: str | None = None
    is_paid: bool
    requires_document: bool
    status: Literal["active", "inactive"]
    created_at: str
    updated_at: str
