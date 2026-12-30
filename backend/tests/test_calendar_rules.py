import unittest
from decimal import Decimal as D
from app.services.calendar_rules import applies, mark_holiday, credit, rollover, payout


class CalendarTests(unittest.TestCase):
    def setUp(self):
        self.policy = dict(accrual_frequency="monthly", max_balance=20,
                           carry_forward_enabled=True, carry_forward_limit=5)
        self.bal = dict(accrued=3, pending=2, available_balance=8, carry_forward=0)
        self.prior = dict(available_balance=7, pending=0)
        self.region = dict(kind="regional", branch_ids=["b"], name="Local festival")

    def test_old_holidays_global(self):
        self.assertTrue(applies({}, {}))
        self.assertTrue(applies(dict(kind="national"), {}))

    def test_branch(self):
        self.assertTrue(applies(self.region, dict(branch_id="b")))
        self.assertFalse(applies(self.region, dict(branch_id="c")))
        self.assertFalse(applies(self.region, {}))

    def test_disabled(self):
        self.assertFalse(applies(dict(status="inactive"), {}))

    def test_holiday_shift(self):
        r = dict(status="Half day", worked=120, late=60, early=180, overtime=1)
        mark_holiday(r, self.region, dict(branch_id="b"))
        self.assertEqual((r["status"], r["worked"], r["late"], r["early"], r["overtime"]),
                         ("Holiday worked", 120, 0, 0, 0))

    def test_incomplete(self):
        r = dict(status="Review punches")
        mark_holiday(r, self.region, dict(branch_id="b"))
        self.assertEqual(r["status"], "Review punches")

    def test_monthly(self):
        self.assertEqual(credit(self.bal, self.policy, "4.25"), D("1.25"))

    def test_already_accrued(self):
        self.assertEqual(credit(self.bal, self.policy, 3), 0)

    def test_reserved_capacity(self):
        self.bal["available_balance"] = 17
        self.assertEqual(credit(self.bal, self.policy, 6), 1)
        self.assertEqual(rollover(self.bal, self.policy, self.prior), 1)

    def test_yearly(self):
        self.policy["accrual_frequency"] = "yearly"
        with self.assertRaises(ValueError):
            credit(self.bal, self.policy, 10)

    def test_carry_limit(self):
        self.assertEqual(rollover(self.bal, self.policy, self.prior), 5)

    def test_pending_or_duplicate(self):
        for b,p in [(self.bal, dict(pending=1)), (dict(carry_forward=1), self.prior)]:
            with self.assertRaises(ValueError):
                rollover(b, self.policy, p)

    def test_disabled_carry(self):
        self.policy["carry_forward_enabled"] = False
        with self.assertRaises(ValueError):
            rollover(self.bal, self.policy, self.prior)

    def test_amount(self):
        self.assertEqual(payout(D("1.5"), D("100.01"), 2), D("150.02"))

    def test_invalid_amount(self):
        for d,r in [(0,1),(3,1),(1,0)]:
            with self.assertRaises(ValueError):
                payout(D(d), D(r), 2)
