"""SP3's independent check (docs/plans/stage-0-sp3.md): the time windows and the campaign money,
computed again in Python, apart from the TypeScript in ./time and ./money.

independent.test.ts sends cases as JSON on standard input and compares every answer printed here.
It takes the same readings of the spec as the TypeScript, so it would share a misreading; what it
checks is the arithmetic, done separately: tiers walked from the top, Python's own integers, the
time arithmetic in datetime and timedelta, exact to the microsecond.

  spec §4    a request lasts seven days
  spec §6    a quote is current while confirmed_at <= now < confirmed_at + 24 h
  spec §10.2 the terms' rules
  spec §12   [open, close); the final price is the tier of the greatest threshold <= N
  ADR-085    the maximum M is the highest price a success can end at, shown until the minimum is reached
  spec §13   deposit: P - D at pickup; prepaid: M - P back; failure: the upfront principal back
  spec §17   outstanding = captured - verified reversals - confirmed and reserved refunds;
             below zero, the excess is over-recovered and nothing is refundable
  T41, F12   refunds hold their amount until resolved unpaid, or cancelled before they were sent;
             never more than the principal captured
"""

import json
import sys
from datetime import datetime, timedelta, timezone

EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
HOLDING = {"due", "submitted", "pending", "confirmed", "exception"}  # all but resolved_unpaid and cancelled


def moment(microseconds):
    return EPOCH + timedelta(microseconds=int(microseconds))


def whole(value, least):
    return isinstance(value, int) and not isinstance(value, bool) and value >= least and value <= 2**53 - 1


def valid(case):
    """spec §10.2, read rule by rule. A count is a whole number like a price."""
    tiers, capacity, minimum = case["tiers"], case["capacity"], case["minimum"]
    if not whole(capacity, 1) or not whole(minimum, 1) or minimum > capacity:
        return False
    if not whole(case["allocated"], 0) or case["allocated"] < capacity:
        return False
    if not tiers or tiers[0]["threshold"] != 1:
        return False
    for tier in tiers:
        if not whole(tier["threshold"], 1) or tier["threshold"] > capacity or not whole(tier["price"], 1):
            return False
    for lower, higher in zip(tiers, tiers[1:]):
        if not (higher["threshold"] > lower["threshold"] and higher["price"] < lower["price"]):
            return False
    model = case["model"]
    if model["kind"] == "deposit":
        lowest = min(t["price"] for t in tiers)
        return whole(model["deposit"], 1) and model["deposit"] <= lowest
    return model["kind"] == "prepaid"


def price_at(tiers, n):
    """The price of the greatest threshold at or below n, walking down from the top tier."""
    for tier in reversed(tiers):
        if tier["threshold"] <= n:
            return tier["price"]
    raise ValueError("no tier at or below %d" % n)


def campaign(case):
    tiers, model = case["tiers"], case["model"]
    # Every count a success can close at, asked one by one (ADR-085).
    ends = {n: price_at(tiers, n) for n in range(case["minimum"], case["capacity"] + 1)}
    maximum = max(ends.values())
    upfront = model["deposit"] if model["kind"] == "deposit" else maximum
    rows = []
    for n in range(case["capacity"] + 1):
        provisional = ends.get(n, maximum)
        # The first count to come whose price is lower than the one shown.
        lower = next((at for at in sorted(ends) if at > n and ends[at] < provisional), None)
        nxt = None if lower is None else {"threshold": lower, "price": ends[lower], "more": lower - n}
        if n < case["minimum"]:
            close = {"outcome": "failed", "returned": upfront}  # all of it: nothing was returned before
        else:
            final = price_at(tiers, n)
            if model["kind"] == "deposit":
                close = {"outcome": "successful", "finalPrice": final, "dueAtPickup": final - upfront, "returned": 0}
            else:
                close = {"outcome": "successful", "finalPrice": final, "dueAtPickup": 0, "returned": maximum - final}
        rows.append({"provisional": provisional, "next": nxt, "close": close})
    return {"upfront": upfront, "maximum": maximum, "rows": rows}


def window(case):
    start, now = moment(case["start"]), moment(case["now"])
    open_, close = moment(case["open"]), moment(case["close"])
    return {
        "quoteCurrent": start <= now < start + timedelta(hours=24),
        "requestActive": now < start + timedelta(days=7),
        "within": open_ <= now < close,
        "mayCancel": now < close,
        "inRoster": now > close,
    }


def refunds(case):
    captured, reversed_ = case["principal"]["captured"], case["principal"]["reversed"]
    held, steps = [], []

    def outstanding():
        return captured - reversed_ - sum(r["amount"] for r in held if r["state"] in HOLDING)

    for request in case["requests"]:
        accepted = 0 < request["amount"] <= outstanding()
        if accepted:
            held.append(request)
        steps.append({"accepted": accepted, "free": outstanding()})
    # A reversal verified afterwards: outstanding can go below zero, which is over-recovery.
    balance = outstanding() - case["late"]
    return {"steps": steps, "late": {"refundable": max(balance, 0), "overRecovered": max(-balance, 0)}}


def main():
    cases = json.load(sys.stdin)
    json.dump({
        "validity": [valid(c) for c in cases["validity"]],
        "campaigns": [campaign(c) for c in cases["campaigns"]],
        "windows": [window(c) for c in cases["windows"]],
        "refunds": [refunds(c) for c in cases["refunds"]],
    }, sys.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())
