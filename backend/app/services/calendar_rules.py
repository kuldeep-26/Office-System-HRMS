from decimal import Decimal, ROUND_HALF_UP


def value(number):
    return number.to_decimal() if hasattr(number, "to_decimal") else Decimal(str(number))


def applies(holiday, person):
    if holiday.get("status", "active") != "active":
        return False
    if holiday.get("kind") != "regional":
        return True
    return str(person.get("branch_id") or "") in holiday.get("branch_ids", [])


def mark_holiday(row, holiday, person):
    if holiday and applies(holiday, person):
        row["holiday"] = holiday["name"]
        if row["status"] in ("Full day", "Half day", "Weekly off worked", "No shift"):
            row.update(status="Holiday worked", late=0, early=0, overtime=0, scheduled=0)


def credit(balance, policy, target):
    if policy["accrual_frequency"] != "monthly":
        raise ValueError("Select a monthly policy")
    due = value(target) - value(balance["accrued"])
    room = value(policy["max_balance"]) - value(balance["available_balance"]) - value(balance["pending"])
    return max(Decimal(0), min(due, room))


def rollover(balance, policy, previous):
    if not policy.get("carry_forward_enabled"):
        raise ValueError("Carry-forward is disabled")
    if not previous or value(previous["pending"]) or value(balance["carry_forward"]):
        raise ValueError("Check prior balance, pending requests or existing carry-forward")
    room = value(policy["max_balance"]) - value(balance["available_balance"]) - value(balance["pending"])
    return max(Decimal(0), min(value(previous["available_balance"]), room, value(policy["carry_forward_limit"])))


def payout(days, rate, available):
    if not 0 < days <= value(available) or rate <= 0:
        raise ValueError("Check days, available balance and daily rate")
    return (days * rate).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
