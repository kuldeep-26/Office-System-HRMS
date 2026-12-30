from datetime import date
from typing import Literal

from bson import ObjectId
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


ProjectStatus = Literal["planned", "active", "completed", "archived"]


class ProjectCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    owner_id: str
    member_ids: list[str] = Field(default_factory=list)
    start_date: date | None = None
    due_date: date | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Project name cannot be empty")
        return value

    @field_validator("owner_id")
    @classmethod
    def validate_owner_id(cls, value):
        value = value.strip()
        if not ObjectId.is_valid(value):
            raise ValueError("Invalid owner_id")
        return value

    @field_validator("member_ids")
    @classmethod
    def validate_member_ids(cls, values):
        cleaned = []
        for value in values:
            value = value.strip()
            if not ObjectId.is_valid(value):
                raise ValueError("Invalid member_id")
            if value not in cleaned:
                cleaned.append(value)
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value):
        if value is None:
            return value
        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def validate_dates(self):
        if (
            self.start_date is not None
            and self.due_date is not None
            and self.due_date < self.start_date
        ):
            raise ValueError("Project due_date cannot be before start_date")
        return self


class ProjectUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    owner_id: str | None = None
    member_ids: list[str] | None = None
    start_date: date | None = None
    due_date: date | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Project name cannot be empty")
        return value

    @field_validator("owner_id")
    @classmethod
    def validate_owner_id(cls, value):
        if value is None:
            return value
        value = value.strip()
        if not ObjectId.is_valid(value):
            raise ValueError("Invalid owner_id")
        return value

    @field_validator("member_ids")
    @classmethod
    def validate_member_ids(cls, values):
        if values is None:
            return values

        cleaned = []
        for value in values:
            value = value.strip()
            if not ObjectId.is_valid(value):
                raise ValueError("Invalid member_id")
            if value not in cleaned:
                cleaned.append(value)
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value):
        if value is None:
            return value
        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def validate_dates(self):
        if (
            self.start_date is not None
            and self.due_date is not None
            and self.due_date < self.start_date
        ):
            raise ValueError("Project due_date cannot be before start_date")
        return self


class ProjectStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ProjectStatus


class ProjectResponse(BaseModel):
    public_code: str | None = None
    id: str
    organization_id: str
    name: str
    description: str | None = None
    owner_id: str
    member_ids: list[str] = Field(default_factory=list)
    start_date: str | None = None
    due_date: str | None = None
    status: ProjectStatus