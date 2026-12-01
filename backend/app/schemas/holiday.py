
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class HolidayCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=100)
    holiday_date: date
    description: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Holiday name cannot be empty")

        return value

    @field_validator("description")
    @classmethod
    def validate_description(cls, value):
        if value is None:
            return None

        value = value.strip()
        return value or None


class HolidayUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=100)
    holiday_date: date | None = None
    description: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        if value is None:
            raise ValueError("Holiday name cannot be null")

        value = value.strip()

        if not value:
            raise ValueError("Holiday name cannot be empty")

        return value

    @field_validator("description")
    @classmethod
    def validate_description(cls, value):
        if value is None:
            return None

        value = value.strip()
        return value or None


class HolidayStatusUpdate(BaseModel):
    status: Literal["active", "inactive"]


class HolidayResponse(BaseModel):
    id: str
    organization_id: str
    name: str
    holiday_date: date
    description: str | None = None
    status: Literal["active", "inactive"]
    created_at: str
    updated_at: str
