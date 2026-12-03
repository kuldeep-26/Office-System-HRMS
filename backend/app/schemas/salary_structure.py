from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SalaryComponent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)
    component_type: Literal["earning", "deduction"]
    calculation_type: Literal["fixed", "percentage"]

    amount: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=2
    )
    percentage: Decimal | None = Field(
        default=None, ge=0, le=100, max_digits=5, decimal_places=2
    )
    percentage_of: str | None = Field(default=None, min_length=1, max_length=100)

    is_taxable: bool = True
    is_active: bool = True

    @model_validator(mode="after")
    def validate_calculation(self):
        if self.calculation_type == "fixed":
            if self.amount is None or self.percentage is not None:
                raise ValueError(
                    "Fixed components require amount and must not include percentage"
                )
            if self.percentage_of is not None:
                raise ValueError("Fixed components must not include percentage_of")

        elif self.calculation_type == "percentage":
            if self.percentage is None or self.percentage_of is None:
                raise ValueError(
                    "Percentage components require percentage and percentage_of"
                )
            if self.amount is not None:
                raise ValueError("Percentage components must not include amount")

        return self


class SalaryStructureCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)

    # Provide exactly one: employee-specific or grade-based.
    employee_id: str | None = None
    grade_id: str | None = None

    currency: str = Field(min_length=3, max_length=3)
    components: list[SalaryComponent] = Field(min_length=1)

    effective_from: date
    effective_to: date | None = None

    @model_validator(mode="after")
    def validate_structure(self):
        if bool(self.employee_id) == bool(self.grade_id):
            raise ValueError(
                "Provide exactly one of employee_id or grade_id"
            )

        if self.effective_to and self.effective_to < self.effective_from:
            raise ValueError("effective_to cannot be earlier than effective_from")

        names = [component.name.strip().lower() for component in self.components]
        if len(names) != len(set(names)):
            raise ValueError("Component names must be unique within a salary structure")

        self.currency = self.currency.upper()
        return self