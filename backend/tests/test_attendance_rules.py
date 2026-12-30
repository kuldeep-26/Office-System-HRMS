import unittest
from datetime import datetime, timezone
from app.services.attendance_rules import Rules, amount, summarize
from app.services.shift_service import snapshot

DAY = "2026-12-28"
SHIFT = {"code":"SHF_001", "work_date":DAY, "start":DAY+"T09:00:00+05:30",
         "end":DAY+"T18:00:00+05:30", "break_minutes":60, "grace_minutes":10}


def punches(start="09:00", end="18:00", shift=SHIFT, sid="one", person="e"):
    rows = []
    for kind, t in [("check_in", start), ("check_out", end)]:
        if t:
            when = datetime.fromisoformat((t if "T" in t else DAY+"T"+t)+"+05:30")
            rows.append(dict(_id=kind+sid, event_time=when.astimezone(timezone.utc).replace(tzinfo=None),
                             session_id=sid, event_type=kind, employee_id=person, shift=shift))
    return rows


def report(rows, **config):
    return summarize(rows,"Asia/Kolkata",DAY,DAY,Rules(**config).model_dump())[0]


class RulesTests(unittest.TestCase):
    def test_grace(self):
        self.assertEqual(report(punches("09:10"))["late"],0)
        self.assertEqual(report(punches("09:11"))["late"],11)

    def test_early(self):
        self.assertEqual(report(punches(end="17:55"),early_tolerance_minutes=5)["early"],0)
        self.assertEqual(report(punches(end="17:54"),early_tolerance_minutes=5)["early"],6)

    def test_break(self):
        self.assertEqual(report(punches(),deduct_break=True)["worked"],480)
        self.assertEqual(report(punches())["worked"],540)
        self.assertEqual(report(punches())["overtime"],0)

    def test_split(self):
        for back in ("13:30","14:00"):
            result = report(punches(end="13:00")+punches(start=back,sid="two"),deduct_break=True)
            self.assertEqual(result["worked"],480)
            self.assertEqual(result["sessions"],2)
            self.assertEqual(result["early"],0)

    def test_overtime(self):
        self.assertEqual(report(punches(end="18:29"))["overtime"],0)
        self.assertEqual(report(punches(end="18:30"))["overtime"],30)
        self.assertEqual(report(punches("10:00","18:30"),deduct_break=True)["overtime"],0)
        self.assertEqual(report(punches("07:00","18:00"))["overtime"],0)

    def test_half_day(self):
        self.assertEqual(report(punches(end="14:59"))["status"],"Half day")
        self.assertEqual(report(punches(end="15:00"))["status"],"Full day")

    def test_open(self):
        self.assertEqual(report(punches(end=None))["status"],"Open session")
        self.assertIsNone(report(punches(end=None))["worked"])

    def test_bad_punches(self):
        for rows in (punches(start=None), punches("10:00","09:30"),
                     punches()+punches(sid="two"), punches()+punches()):
            self.assertEqual(report(rows)["status"],"Review punches")
            self.assertEqual(report(rows)["overtime"],0)

    def test_person_scope(self):
        self.assertEqual(len(summarize(punches()+punches(person="f"),"UTC",DAY,DAY,{})),2)

    def test_night(self):
        s=dict(SHIFT,start=DAY+"T22:00:00+05:30",end="2026-12-29T06:00:00+05:30")
        rows=punches("22:00","2026-12-29T06:45",s)
        r=report(rows,deduct_break=True)
        self.assertEqual((r["date"],r["worked"],r["overtime"]),(DAY,465,45))
        self.assertEqual(summarize(rows,"UTC","2026-12-29","2026-12-29",{}),[])

    def test_unscheduled(self):
        self.assertEqual(report(punches(shift=None))["status"],"No shift")

    def test_weekly_off(self):
        cfg=dict(status="active",public_code="SHF_003",name="test",days=["sunday"],
                 start="09:00",end="18:00",break_minutes=30,grace_minutes=5)
        off=snapshot(cfg,"employee","Asia/Kolkata",datetime.fromisoformat(DAY+"T09:00+05:30"),capture_off=True)
        r=report(punches(end="20:00",shift=off))
        self.assertEqual((r["status"],r["overtime"]),("Weekly off worked",0))

    def test_frozen_rules(self):
        shift=dict(SHIFT,rules=Rules(overtime_min_minutes=60).model_dump())
        self.assertEqual(report(punches(end="18:40",shift=shift),overtime_min_minutes=10)["overtime"],0)

    def test_money(self):
        self.assertEqual(str(amount(30,"99.99")),"50.00")
        self.assertEqual(str(amount(90,"100")),"150.00")

    def test_invalid_rule(self):
        for patch in ({"half_day_below_percent":101},{"early_tolerance_minutes":-2},
                      {"overtime_min_minutes":0},{"deduct_break":"false"},{"organization_id":"other"}):
            with self.assertRaises(ValueError):
                Rules(**patch)
