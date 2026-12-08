// The time windows at their boundaries (T2, T3; spec §4, §6, §12) and as properties (fast-check).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  QUOTE_LIFETIME,
  REQUEST_LIFETIME,
  campaignTimeProblems,
  inCutoffRoster,
  isWithin,
  mayCancel,
  quoteExpiresAt,
  quoteIsCurrent,
  requestExpiresAt,
  requestIsActive,
  type ServerTime,
} from "./index.ts";

/** Epoch microseconds of a UTC instant. */
function us(iso: string): bigint {
  return BigInt(Date.parse(iso)) * 1000n;
}

/** The server's time at an instant, as the time module would sample it. */
function at(epochMicroseconds: bigint): ServerTime {
  return { epochMicroseconds };
}

/** Wednesday 2 December 2026, 08:40 in Ouagadougou: the specs' fixture day. */
const CONFIRMED = us("2026-12-02T08:40:00Z");

describe("the 24-hour quote (T2, spec §6)", () => {
  it("is current from its confirmation to the microsecond before 24 hours, and excluded at exactly 24 hours", () => {
    expect(quoteIsCurrent(CONFIRMED, at(CONFIRMED))).toBe(true);
    expect(quoteIsCurrent(CONFIRMED, at(us("2026-12-03T08:39:59.999Z") + 999n))).toBe(true);
    expect(quoteIsCurrent(CONFIRMED, at(us("2026-12-03T08:40:00Z")))).toBe(false);
    expect(quoteIsCurrent(CONFIRMED, at(CONFIRMED - 1n))).toBe(false);
    expect(quoteExpiresAt(CONFIRMED)).toBe(us("2026-12-03T08:40:00Z"));
    expect(QUOTE_LIFETIME).toBe(86_400_000_000n);
  });
});

describe("the request's seven days (spec §4)", () => {
  it("is active until the microsecond before its stored expiry, seven days on, and expired at it", () => {
    const published = us("2026-12-02T08:40:00Z");
    const expiresAt = requestExpiresAt(published);
    expect(expiresAt).toBe(us("2026-12-09T08:40:00Z"));
    expect(requestIsActive(expiresAt, at(expiresAt - 1n))).toBe(true);
    expect(requestIsActive(expiresAt, at(expiresAt))).toBe(false);
    expect(REQUEST_LIFETIME).toBe(7n * QUOTE_LIFETIME);
  });

  it("renews the window from an extension's time", () => {
    const extendedAt = us("2026-12-08T10:00:00Z");
    const renewed = requestExpiresAt(extendedAt);
    expect(renewed).toBe(us("2026-12-15T10:00:00Z"));
    expect(requestIsActive(renewed, at(us("2026-12-12T00:00:00Z")))).toBe(true);
  });
});

describe("the campaign's [open, close) and its cutoffs (T3, spec §12)", () => {
  const open = us("2026-12-02T08:00:00Z");
  const close = us("2026-12-04T18:00:00Z");

  it("admits from the opening instant and refuses at the close", () => {
    expect(isWithin({ open, close }, at(open))).toBe(true);
    expect(isWithin({ open, close }, at(close - 1n))).toBe(true);
    expect(isWithin({ open, close }, at(close))).toBe(false);
    expect(isWithin({ open, close }, at(open - 1n))).toBe(false);
  });

  it("lets a buyer cancel before the cutoff, never at it", () => {
    expect(mayCancel(close, at(close - 1n))).toBe(true);
    expect(mayCancel(close, at(close))).toBe(false);
  });

  it("keeps in the cutoff roster only a hold that expires strictly after the close", () => {
    const fiveMinutes = 300_000_000n; // the hold's test default (spec §11)
    expect(inCutoffRoster(close - fiveMinutes + 1n + fiveMinutes, close)).toBe(true);
    expect(inCutoffRoster(close + 1n, close)).toBe(true);
    expect(inCutoffRoster(close, close)).toBe(false);
    expect(inCutoffRoster(close - 1n, close)).toBe(false);
  });

  it("checks a campaign's instants as T31 sets them, the pickup after the verification window", () => {
    const tenMinutes = 600_000_000n; // the verification window of the test fixture (spec §12)
    const good = {
      open,
      close,
      cancellationCutoff: close,
      pickupStart: close + tenMinutes,
      pickupEnd: us("2026-12-06T18:00:00Z"),
    };
    const problems = (changes: Partial<typeof good>) =>
      campaignTimeProblems({ ...good, ...changes }, tenMinutes).map((p) => p.code);
    expect(problems({})).toEqual([]);
    expect(problems({ cancellationCutoff: open })).toEqual([]);
    expect(problems({ open: close })).toEqual(["close"]);
    expect(problems({ cancellationCutoff: close + 1n })).toEqual(["cutoff"]);
    expect(problems({ cancellationCutoff: open - 1n })).toEqual(["cutoff"]);
    expect(problems({ pickupStart: close + tenMinutes - 1n })).toEqual(["pickup.start"]);
    expect(problems({ pickupStart: close })).toEqual(["pickup.start"]);
    expect(problems({ pickupEnd: good.pickupStart })).toEqual(["pickup.end"]);
    expect(() => campaignTimeProblems(good, 0n)).toThrow(/positive length/u);
  });

  it("refuses an instant that isn't a bigint, and a now that isn't the server's time", () => {
    expect(() => quoteIsCurrent(1 as never, at(CONFIRMED))).toThrow(/bigint/u);
    expect(() => isWithin({ open, close }, Date.now() as never)).toThrow(/server's time/u);
    expect(() => mayCancel(close, close as never)).toThrow(/server's time/u);
    expect(() => requestIsActive(close, { epochMicroseconds: Date.now() } as never)).toThrow(/bigint/u);
  });
});

describe("properties", () => {
  const instant = fc.bigInt({ min: 0n, max: 4_102_444_800_000_000n }); // 1970 to 2100
  const offset = fc.bigInt({ min: -10n * QUOTE_LIFETIME, max: 10n * QUOTE_LIFETIME });

  it("every window holds exactly the instants in [open, close)", () => {
    fc.assert(
      fc.property(instant, instant, instant, (a, b, now) => {
        const [open, close] = a <= b ? [a, b] : [b, a];
        expect(isWithin({ open, close }, at(now))).toBe(now >= open && now < close);
        expect(isWithin({ open, close }, at(open))).toBe(open < close);
        expect(isWithin({ open, close }, at(close))).toBe(false);
      }),
    );
  });

  it("a quote is current for exactly 24 hours and a request for exactly seven days", () => {
    fc.assert(
      fc.property(instant, offset, (start, d) => {
        const now = start + d;
        expect(quoteIsCurrent(start, at(now))).toBe(d >= 0n && d < QUOTE_LIFETIME);
        expect(requestIsActive(requestExpiresAt(start), at(now))).toBe(d < REQUEST_LIFETIME);
        expect(quoteIsCurrent(start, at(quoteExpiresAt(start)))).toBe(false);
        expect(quoteIsCurrent(start, at(quoteExpiresAt(start) - 1n))).toBe(true);
      }),
    );
  });
});
