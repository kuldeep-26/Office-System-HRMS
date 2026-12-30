from datetime import date
from typing import Literal
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field, model_validator


PayrollRunStatus = Literal["draft", "pending_approval", "approved", "rejected"]


class PayrollRunCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    period_start: date
    period_end: date

    @model_validator(mode="after")
    def validate_period(self):
        if self.period_end < self.period_start:
            raise ValueError("period_end cannot be earlier than period_start")
        return self


class PayrollRunStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["pending_approval", "approved", "rejected"]
    remarks: str | None = Field(default=None, max_length=500)


class PayrollRunResponse(BaseModel):
    public_code: str | None = None
    model_config = ConfigDict(extra="forbid")

    id: str
    organization_id: str
    period_start: date
    period_end: date
    status: PayrollRunStatus

class PayrollComponentResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)
    component_type: Literal["earning", "deduction"]
    amount: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    is_taxable: bool = True


class PayrollEmployeeResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    employee_id: str
    salary_structure_id: str
    currency: str = Field(min_length=3, max_length=3)

    earnings: list[PayrollComponentResult]
    deductions: list[PayrollComponentResult]

    gross_pay: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    unpaid_leave_days: int = Field(ge=0)
    unpaid_leave_deduction: Decimal = Field(
        ge=0, max_digits=14, decimal_places=2
    )
    net_pay: Decimal = Field(max_digits=14, decimal_places=2)