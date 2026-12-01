
from datetime import date, timedelta


class LeaveCalculator:

    @staticmethod
    def calculate_working_days(
        start_date: date,
        end_date: date,
        working_days: list[str],
        holidays: list[dict]
    ) -> int:
        if end_date < start_date:
            raise ValueError("End date cannot be before start date")

        if not working_days:
            raise ValueError(
                "Organization working days are not configured"
            )

        valid_weekdays = {
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        }

        normalized_working_days = {
            day.strip().lower() for day in working_days
        }

        if not normalized_working_days.issubset(valid_weekdays):
            raise ValueError("Invalid organization working-day configuration")

        holiday_dates = {
            date.fromisoformat(holiday["holiday_date"])
            if isinstance(holiday["holiday_date"], str)
            else holiday["holiday_date"]
            for holiday in holidays
        }

        weekday_names = [
            "monday",
            "tuesday",
            "wednesday",
            "thursday",
            "friday",
            "saturday",
            "sunday",
        ]

        total_days = 0
        current_date = start_date

        while current_date <= end_date:

            weekday_name = weekday_names[current_date.weekday()]

            if (
                weekday_name in normalized_working_days
                and current_date not in holiday_dates
            ):
                total_days += 1

            current_date += timedelta(days=1)

        if total_days == 0:
            raise ValueError(
                "Selected leave period contains no working days"
            )

        return total_days
