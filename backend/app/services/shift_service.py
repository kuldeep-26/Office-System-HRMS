"""Shift rules and immutable attendance snapshots. All input clock times are local."""
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import BaseModel, ConfigDict, Field, model_validator

DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
CLOCK = r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$"


def minutes(value):
    t = time.fromisoformat(value)
    return t.hour * 60 + t.minute


class ShiftInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=80)
    start: str = Field(pattern=CLOCK)
    end: str = Field(pattern=CLOCK)
    break_minutes: int = Field(ge=0, lt=1440, strict=True)
    grace_minutes: int = Field(ge=0, lt=1440, strict=True)
    days: list[str] = Field(min_length=1, max_length=7)

    @model_validator(mode="after")
    def validate_schedule(self):
        duration = (minutes(self.end) - minutes(self.start)) % 1440
        if not duration:
            raise ValueError("Start and end times must differ")
        if self.break_minutes >= duration or self.grace_minutes >= duration:
            raise ValueError("Break and grace must each be shorter than the shift")
        if len(set(self.days)) != len(self.days) or not set(self.days) <= set(DAYS):
            raise ValueError("Choose distinct days of the week")
        return self


def snapshot(shift, source, zone_name, instant, *, capture_off=False):
    if not shift or shift.get("status") != "active":
        return None
    try:
        zone = ZoneInfo(zone_name)
    except (ZoneInfoNotFoundError, ValueError, TypeError):
        return None
    local = instant.astimezone(zone)
    day = local.date()
    overnight = shift["end"] < shift["start"]
    if overnight and local.time() < time.fromisoformat(shift["end"]):
        day -= timedelta(days=1)
    off = DAYS[day.weekday()] not in shift["days"]
    if off and not capture_off:
        return None
    def at(date, hhmm):
        wall = datetime.combine(date, time.fromisoformat(hhmm), tzinfo=zone)
        return wall.astimezone(timezone.utc).astimezone(zone)
    start = at(day, shift["start"])
    end = at(day + timedelta(days=int(overnight)), shift["end"])
    return {
        "weekly_off": off, "code": shift["public_code"], "name": shift["name"], "source": source,
        "work_date": day.isoformat(), "timezone": zone_name,
        "start": start.isoformat(), "end": end.isoformat(),
        "break_minutes": shift["break_minutes"], "grace_minutes": shift["grace_minutes"],
    }


async def attendance_shift(db, org_id, employee_id, instant, session):
    org = await db.organizations.find_one(
        {"_id": org_id, "status": "active"}, {"timezone": 1, "attendance_rules": 1}, session=session)
    employee = await db.employees.find_one(
        {"organization_id": org_id, "_id": employee_id, "status": "active"},
        {"assigned_shift_code": 1, "department_id": 1}, session=session)
    if not org or not employee:
        return None
    code = employee.get("assigned_shift_code")
    source = "employee"
    if not code and employee.get("department_id"):
        department = await db.departments.find_one(
            {"organization_id": org_id, "_id": employee["department_id"], "status": "active"},
            {"assigned_shift_code": 1}, session=session)
        code = (department or {}).get("assigned_shift_code")
        source = "department"
    if not code:
        return None
    shift = await db.shifts.find_one(
        {"organization_id": org_id, "public_code": code, "status": "active"}, session=session)
    from app.services.attendance_rules import Rules
    result = snapshot(shift, source, org.get("timezone"), instant, capture_off=True)
    if result:
        result["rules"] = Rules.model_validate(org.get("attendance_rules") or {}).model_dump()
    return result
