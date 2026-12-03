from decimal import Decimal, ROUND_HALF_UP
from datetime import date, timedelta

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

    @staticmethod
    def count_unpaid_leave_days(
        leave_requests: list[dict],
        working_days: list[str],
        holidays: list[dict],
        period_start: date,
        period_end: date,
    ) -> int:
        if period_end < period_start:
            raise ValueError("period_end cannot be before period_start")

        scheduled_days = {
            day.strip().lower()
            for day in working_days
        }

        valid_weekdays = {
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        }

        if not scheduled_days.issubset(valid_weekdays):
            raise ValueError("working_days contains an invalid weekday")

        holiday_dates = {
            date.fromisoformat(holiday["holiday_date"])
            if isinstance(holiday["holiday_date"], str)
            else holiday["holiday_date"]
            for holiday in holidays
            if holiday.get("status", "active") == "active"
        }

        unpaid_dates = set()

        for leave_request in leave_requests:
            if leave_request.get("status") != "approved":
                continue

            if leave_request.get("is_paid", True):
                continue

            leave_start = date.fromisoformat(leave_request["start_date"])
            leave_end = date.fromisoformat(leave_request["end_date"])

            overlap_start = max(leave_start, period_start)
            overlap_end = min(leave_end, period_end)

            current_date = overlap_start

            while current_date <= overlap_end:
                weekday_name = current_date.strftime("%A").lower()

                if (
                    weekday_name in scheduled_days
                    and current_date not in holiday_dates
                ):
                    unpaid_dates.add(current_date)

                current_date += timedelta(days=1)

        return len(unpaid_dates)

    @staticmethod
    def count_scheduled_working_days(
        working_days: list[str],
        holidays: list[dict],
        period_start: date,
        period_end: date,
    ) -> int:
        if period_end < period_start:
            raise ValueError("period_end cannot be before period_start")

        scheduled_weekdays = {
            day.strip().lower()
            for day in working_days
        }

        valid_weekdays = {
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        }

        if not scheduled_weekdays:
            raise ValueError("working_days must contain at least one weekday")

        if not scheduled_weekdays.issubset(valid_weekdays):
            raise ValueError("working_days contains an invalid weekday")

        holiday_dates = {
            date.fromisoformat(holiday["holiday_date"])
            for holiday in holidays
            if holiday.get("status") == "active"
            and holiday.get("holiday_date")
        }

        total = 0
        current_date = period_start

        while current_date <= period_end:
            weekday_name = current_date.strftime("%A").lower()

            if (
                weekday_name in scheduled_weekdays
                and current_date not in holiday_dates
            ):
                total += 1

            current_date += timedelta(days=1)

        return total