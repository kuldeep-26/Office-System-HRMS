from datetime import date
from typing import Literal

from bson import ObjectId
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


TaskPriority = Literal["low", "medium", "high", "urgent"]
TaskStatus = Literal["todo", "in_progress", "completed", "cancelled"]


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    project_id: str
    assignee_id: str
    due_date: date
    priority: TaskPriority = "medium"

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be empty")
        return value

    @field_validator("project_id", "assignee_id")
    @classmethod
    def validate_object_ids(cls, value: str) -> str:
        if not ObjectId.is_valid(value):
            raise ValueError("Invalid ObjectId")
        return value


class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    assignee_id: str | None = None
    due_date: date | None = None
    priority: TaskPriority | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be empty")
        return value

    @field_validator("assignee_id")
    @classmethod
    def validate_assignee_id(cls, value: str | None) -> str | None:
        if value is not None and not ObjectId.is_valid(value):
            raise ValueError("Invalid assignee ObjectId")
        return value


class TaskStatusUpdate(BaseModel):
    status: TaskStatus


class TaskResponse(BaseModel):
    public_code: str | None = None
    id: str
    organization_id: str
    project_id: str
    title: str
    description: str | None = None
    assignee_id: str
    created_by: str
    due_date: date
    priority: TaskPriority
    status: TaskStatus
    status_history: list[dict] = Field(default_factory=list)