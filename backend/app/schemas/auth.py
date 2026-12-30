from pydantic import BaseModel, Field, EmailStr, ConfigDict, field_validator
from app.core.public_codes import valid_org
import re

class LoginRequest(BaseModel):

    organization_id: str = Field(
        min_length=7,
        max_length=24
    )

    email: str = Field(min_length=1, max_length=320)

    @field_validator("email")
    @classmethod
    def login_identifier(cls, value):
        from pydantic import TypeAdapter
        value = value.strip()
        if re.fullmatch(r"EMP_?[0-9]{1,25}", value, re.I):
            return value.upper()
        return TypeAdapter(EmailStr).validate_python(value)

    password: str = Field(
        min_length=1,
        max_length=128
    )

    model_config = ConfigDict(extra="forbid")

    @field_validator("organization_id")
    @classmethod
    def validate_organization_id(cls, value):

        if not valid_org(value):
            raise ValueError("Invalid organization ID")

        return value


class AuthUserResponse(BaseModel):
    organization_code: str | None = None
    public_code: str | None = None
    id: str
    organization_id: str
    email: EmailStr
    role_ids: list[str] = Field(default_factory=list)
    role_names: list[str] = Field(default_factory=list)
    employee_id: str | None = None
    status: str


class LoginResponse(BaseModel):

    access_token: str
    token_type: str = "bearer"
    user: AuthUserResponse
