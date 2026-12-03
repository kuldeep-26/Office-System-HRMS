from decimal import Decimal, ROUND_HALF_UP


class PayrollCalculator:
    MONEY_PLACES = Decimal("0.01")

    @classmethod
    def money(cls, value: Decimal) -> Decimal:
        return value.quantize(
            cls.MONEY_PLACES,
            rounding=ROUND_HALF_UP,
        )

    @classmethod
    def calculate_employee_pay(
        cls,
        components: list[dict],
        scheduled_working_days: int,
        unpaid_leave_days: int = 0,
    ) -> dict:
        if scheduled_working_days < 1:
            raise ValueError("scheduled_working_days must be at least 1")

        if unpaid_leave_days < 0:
            raise ValueError("unpaid_leave_days cannot be negative")

        if unpaid_leave_days > scheduled_working_days:
            raise ValueError(
                "unpaid_leave_days cannot exceed scheduled_working_days"
            )

        calculated_components = {}
        earnings = []
        deductions = []

        for component in components:
            if not component.get("is_active", True):
                continue

            name = component["name"]
            component_type = component["component_type"]
            calculation_type = component["calculation_type"]

            if calculation_type == "fixed":
                amount = Decimal(str(component["amount"]))

            elif calculation_type == "percentage":
                base_name = component["percentage_of"]

                if base_name not in calculated_components:
                    raise ValueError(
                        f"Percentage component '{name}' references "
                        f"unknown or not-yet-calculated component '{base_name}'"
                    )

                percentage = Decimal(str(component["percentage"]))
                base_amount = calculated_components[base_name]
                amount = base_amount * percentage / Decimal("100")

            else:
                raise ValueError(
                    f"Unsupported calculation_type: {calculation_type}"
                )

            amount = cls.money(amount)
            calculated_components[name] = amount

            result = {
                "name": name,
                "component_type": component_type,
                "amount": amount,
                "is_taxable": component.get("is_taxable", True),
            }

            if component_type == "earning":
                earnings.append(result)
            elif component_type == "deduction":
                deductions.append(result)
            else:
                raise ValueError(
                    f"Unsupported component_type: {component_type}"
                )

        gross_pay = cls.money(
            sum((item["amount"] for item in earnings), Decimal("0"))
        )

        total_deductions = cls.money(
            sum((item["amount"] for item in deductions), Decimal("0"))
        )

        daily_rate = gross_pay / Decimal(scheduled_working_days)
        unpaid_leave_deduction = cls.money(
            daily_rate * Decimal(unpaid_leave_days)
        )

        net_pay = cls.money(
            gross_pay - total_deductions - unpaid_leave_deduction
        )

        return {
            "earnings": earnings,
            "deductions": deductions,
            "gross_pay": gross_pay,
            "unpaid_leave_days": unpaid_leave_days,
            "unpaid_leave_deduction": unpaid_leave_deduction,
            "net_pay": net_pay,
        }