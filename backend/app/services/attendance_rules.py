"""Compute workday summaries from effective events. No writes or payroll decisions."""
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo
from pydantic import BaseModel, ConfigDict, Field

class Rules(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    half_day_below_percent: int = Field(default=75, ge=0, le=100)
    overtime_min_minutes: int = Field(default=30, ge=1, le=1440)
    early_tolerance_minutes: int = Field(default=0, ge=0, le=720)
    deduct_break: bool = False


def utc(t):
    if isinstance(t, str):
        t = datetime.fromisoformat(t)
    return t.replace(tzinfo=timezone.utc) if t.tzinfo is None else t.astimezone(timezone.utc)


def amount(minutes, rate):
    return (Decimal(minutes) * Decimal(rate) / 60).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def summarize(events, zone, start, end, fallback):
    sessions = defaultdict(list)
    groups = defaultdict(list)
    for e in events:
        sessions[(str(e["employee_id"]), e.get("session_id") or str(e["_id"]))].append(e)
    for (person, _), rows in sessions.items():
        ins = [e for e in rows if e["event_type"] == "check_in"]
        outs = [e for e in rows if e["event_type"] == "check_out"]
        first = (ins or outs or rows)[0]
        shift = first.get("shift") or next((e["shift"] for e in rows if e.get("shift")), None)
        begin = utc(first["event_time"])
        day = shift["work_date"] if shift else begin.astimezone(ZoneInfo(zone)).date().isoformat()
        if not start <= day <= end:
            continue
        finish = utc(outs[0]["event_time"]) if outs else None
        issue = None
        if not first.get("session_id"):
            issue = "Review punches"
        elif len(ins) == 1 and not outs:
            issue = "Open session"
        elif len(ins) != 1 or len(outs) != 1 or finish <= begin or (finish-begin).total_seconds() > 86400:
            issue = "Review punches"
        groups[(person, day)].append((begin, finish, shift, issue))

    results = []
    for (person, day), pairs in sorted(groups.items()):
        pairs.sort(key=lambda x: x[0])
        begin, _, shift, _ = pairs[0]
        finish = pairs[-1][1]
        rule = Rules.model_validate((shift or {}).get("rules") or fallback)
        row = dict(employee_id=person, date=day, shift=(shift or {}).get("code"),
                   first=begin.isoformat(), last=finish.isoformat() if finish else None,
                   sessions=len(pairs), worked=None, scheduled=None, late=0, early=0, overtime=0,
                   policy=(shift or {}).get("rules") or None, status="Full day")
        results.append(row)
        issues = [p[3] for p in pairs if p[3]]
        if issues:
            row["status"] = issues[0]
            continue
        if any(a[1] > b[0] for a,b in zip(pairs,pairs[1:])) or any(p[2] != shift for p in pairs):
            row["status"] = "Review punches"
            continue
        elapsed = sum((p[1]-p[0]).total_seconds() for p in pairs)
        row["worked"] = int(elapsed // 60)
        if not shift:
            row["status"] = "No shift"
            continue
        if shift.get("weekly_off"):
            row["status"] = "Weekly off worked"
            continue
        planned_start, planned_end = utc(shift["start"]), utc(shift["end"])
        planned = int((planned_end-planned_start).total_seconds() // 60) - shift["break_minutes"]
        if planned <= 0:
            row["status"] = "Review schedule"
            continue
        row["scheduled"] = planned
        if rule.deduct_break:
            gaps = (finish-begin).total_seconds() - elapsed
            elapsed = max(0, elapsed - max(0, shift["break_minutes"] * 60 - gaps))
            row["worked"] = int(elapsed // 60)
        delay = int((begin-planned_start).total_seconds() // 60)
        early = int((planned_end-finish).total_seconds() // 60)
        row["late"] = delay if delay > shift["grace_minutes"] else 0
        row["early"] = early if early > rule.early_tolerance_minutes else 0
        if row["worked"] * 100 < rule.half_day_below_percent * planned:
            row["status"] = "Half day"
        excess = row["worked"] - planned
        # Never infer a paid break as overtime. Require time beyond shift end.
        extra = min(excess, int((finish-planned_end).total_seconds() // 60))
        if extra >= rule.overtime_min_minutes:
            row["overtime"] = extra
    return results
