from decimal import Decimal

import pytest

from app.services.payroll_calculator import PayrollCalculator


def test_calculates_fixed_earnings_and_unpaid_leave():
    components = [
        {
            "name": "Basic Salary",
            "component_type": "earning",
            "calculation_type": "fixed",
            "amount": Decimal("30000"),
            "is_active": True,
            "is_taxable": True,
        },
        {
            "name": "Transport Allowance",
            "component_type": "earning",
            "calculation_type": "fixed",
            "amount": Decimal("2000"),
            "is_active": True,
            "is_taxable": True,
        },
    ]

    result = PayrollCalculator.calculate_employee_pay(
        components=components,
        scheduled_working_days=22,
        unpaid_leave_days=2,
    )

    assert result["gross_pay"] == Decimal("32000.00")
    assert result["unpaid_leave_deduction"] == Decimal("2909.09")
    assert result["net_pay"] == Decimal("29090.91")


def test_calculates_percentage_component_from_prior_component():
    components = [
        {
            "name": "Basic Salary",
            "component_type": "earning",
            "calculation_type": "fixed",
            "amount": Decimal("30000"),
            "is_active": True,
        },
        {
            "name": "Housing Allowance",
            "component_type": "earning",
            "calculation_type": "percentage",
            "percentage": Decimal("10"),
            "percentage_of": "Basic Salary",
            "is_active": True,
        },
    ]

    result = PayrollCalculator.calculate_employee_pay(
        components=components,
        scheduled_working_days=22,
    )

    assert result["gross_pay"] == Decimal("33000.00")


def test_rejects_percentage_component_with_unknown_base():
    components = [
        {
            "name": "Housing Allowance",
            "component_type": "earning",
            "calculation_type": "percentage",
            "percentage": Decimal("10"),
            "percentage_of": "Missing Component",
            "is_active": True,
        },
    ]

    with pytest.raises(ValueError, match="unknown or not-yet-calculated"):
        PayrollCalculator.calculate_employee_pay(
            components=components,
            scheduled_working_days=22,
        )


def test_rejects_zero_scheduled_working_days():
    with pytest.raises(ValueError, match="at least 1"):
        PayrollCalculator.calculate_employee_pay(
            components=[],
            scheduled_working_days=0,
        )