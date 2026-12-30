import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock
from app.services.shift_service import ShiftInput, snapshot, attendance_shift

NIGHT = dict(name="Night", start="22:00", end="06:00", break_minutes=30,
             grace_minutes=10, days=["monday"])
ROW = dict(**NIGHT, public_code="SHF_001", status="active")
MON = datetime.fromisoformat("2026-12-28T22:05:00+05:30")


class ScheduleTests(unittest.TestCase):
    def test_invalid_fields(self):
        for patch in ({"start": "24:00"}, {"end": "22:00"}, {"days": []},
                      {"days": ["monday", "monday"]}, {"days": ["today"]},
                      {"break_minutes": 480}, {"grace_minutes": -1}, {"name": " "},
                      {"organization_id": "injected"}, {"grace_minutes": 480}):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                ShiftInput(**{**NIGHT, **patch})

    def test_overnight(self):
        ShiftInput(**NIGHT)
        for instant in (MON, datetime.fromisoformat("2026-12-28T20:30:00+00:00")):
            event = snapshot(ROW, "employee", "Asia/Kolkata", instant)
            self.assertEqual(event["work_date"], "2026-12-28")
            self.assertEqual(event["end"], "2026-12-29T06:00:00+05:30")
            self.assertEqual(event["grace_minutes"], 10)

    def test_day(self):
        row = dict(ROW, start="09:00", end="18:00")
        stamp = datetime.fromisoformat("2026-12-28T04:00:00+00:00")
        event = snapshot(row, "department", "Asia/Kolkata", stamp)
        self.assertEqual(event["start"], "2026-12-28T09:00:00+05:30")
        self.assertEqual(event["end"][:10], event["work_date"])
        row["start"] = "12:00"
        self.assertIn("09:00", event["start"])

    def test_off_day_and_disabled(self):
        for row in (None, dict(ROW, status="inactive"), dict(ROW, days=["sunday"])):
            self.assertIsNone(snapshot(row, "employee", "Asia/Kolkata", MON))

    def test_end_is_exclusive(self):
        self.assertIsNone(snapshot(ROW, "employee", "Asia/Kolkata",
                                   datetime.fromisoformat("2026-12-29T06:00:00+05:30")))

    def test_bad_timezone(self):
        self.assertIsNone(snapshot(ROW, "employee", "Bad/Timezone", MON))


class LookupTests(unittest.IsolatedAsyncioTestCase):
    def database(self, override=None):
        def coll(row):
            return SimpleNamespace(find_one=AsyncMock(return_value=row))
        return SimpleNamespace(
            organizations=coll({"timezone": "Asia/Kolkata"}),
            employees=coll({"assigned_shift_code": override, "department_id": "d"}),
            departments=coll({"assigned_shift_code": "SHF_001"}), shifts=coll(ROW))

    async def test_override_skips_department(self):
        db = self.database("SHF_002")
        db.shifts.find_one.return_value = dict(ROW, public_code="SHF_002")
        result = await attendance_shift(db, "org", "emp", MON, "session")
        self.assertEqual(result["source"], "employee")
        db.departments.find_one.assert_not_awaited()
        db.shifts.find_one.assert_awaited_once_with(
            {"organization_id": "org", "public_code": "SHF_002", "status": "active"},
            session="session")

    async def test_department_and_scope(self):
        db = self.database()
        result = await attendance_shift(db, "org", "emp", MON, "s")
        self.assertEqual(result["source"], "department")
        for coll in (db.departments, db.employees, db.shifts):
            self.assertEqual(coll.find_one.await_args.args[0]["organization_id"], "org")
            self.assertEqual(coll.find_one.await_args.kwargs["session"], "s")

    async def test_no_assignment(self):
        db = self.database()
        db.departments.find_one.return_value = None
        self.assertIsNone(await attendance_shift(db, "org", "emp", MON, "s"))
        db.shifts.find_one.assert_not_awaited()

    async def test_disabled_override(self):
        db = self.database("SHF_003")
        db.shifts.find_one.return_value = None
        self.assertIsNone(await attendance_shift(db, "org", "emp", MON, "s"))
        db.departments.find_one.assert_not_awaited()
