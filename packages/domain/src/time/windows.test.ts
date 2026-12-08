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
} from "./index.ts";

/** Epoch microseconds of a UTC instant. */
function us(iso: string): bigint {
  return BigInt(Date.parse(iso)) * 1000n;
}

/** Wednesday 2 December 2026, 08:40 in Ouagadougou: the specs' fixture day. */
const CONFIRMED = us("2026-12-02T08:40:00Z");

describe("the 24-hour quote (T2, spec §6)", () => {
  it("is current from its confirmation to the microsecond before 24 hours, and excluded at exactly 24 hours", () => {
    expect(quoteIsCurrent(CONFIRMED, CONFIRMED)).toBe(true);
    expect(quoteIsCurrent(CONFIRMED, us("2026-12-03T08:39:59.999Z") + 999n)).toBe(true);
    expect(quoteIsCurrent(CONFIRMED, us("2026-12-03T08:40:00Z"))).toBe(false);
    expect(quoteIsCurrent(CONFIRMED, CONFIRMED - 1n)).toBe(false);
    expect(quoteExpiresAt(CONFIRMED)).toBe(us("2026-12-03T08:40:00Z"));
    expect(QUOTE_LIFETIME).toBe(86_400_000_000n);
  });
});

describe("the request's seven days (spec §4)", () => {
  it("is active until the microsecond before seven days, and expired at seven days exactly", () => {
    const published = us("2026-12-02T08:40:00Z");
    expect(requestExpiresAt(published)).toBe(us("2026-12-09T08:40:00Z"));
    expect(requestIsActive(published, us("2026-12-09T08:40:00Z") - 1n)).toBe(true);
    expect(requestIsActive(published, us("2026-12-09T08:40:00Z"))).toBe(false);
    expect(requestIsActive(published, published - 1n)).toBe(false);
    expect(REQUEST_LIFETIME).toBe(7n * QUOTE_LIFETIME);
  });
});

describe("the campaign's [open, close) and its cutoffs (T3, spec §12)", () => {
  const open = us("2026-12-02T08:00:00Z");
  const close = us("2026-12-04T18:00:00Z");

  it("admits from the opening instant and refuses at the close", () => {
    expect(isWithin({ open, close }, open)).toBe(true);
    expect(isWithin({ open, close }, close - 1n)).toBe(true);
    expect(isWithin({ open, close }, close)).toBe(false);
    expect(isWithin({ open, close }, open - 1n)).toBe(false);
  });

  it("lets a buyer cancel before the cutoff, never at it", () => {
    expect(mayCancel(close, close - 1n)).toBe(true);
    expect(mayCancel(close, close)).toBe(false);
  });

  it("keeps in the cutoff roster only a hold that expires strictly after the close", () => {
    const fiveMinutes = 300_000_000n; // the hold's test default (spec §11)
    expect(inCutoffRoster(close - fiveMinutes + 1n + fiveMinutes, close)).toBe(true);
    expect(inCutoffRoster(close + 1n, close)).toBe(true);
    expect(inCutoffRoster(close, close)).toBe(false);
    expect(inCutoffRoster(close - 1n, close)).toBe(false);
  });

  it("checks a campaign's instants as T31 sets them", () => {
    const pickup = us("2026-12-05T08:00:00Z");
    expect(campaignTimeProblems({ open, close, cancellationCutoff: close, pickupStart: pickup })).toEqual([]);
    expect(campaignTimeProblems({ open, close, cancellationCutoff: open, pickupStart: pickup })).toEqual([]);
    expect(campaignTimeProblems({ open: close, close, cancellationCutoff: close, pickupStart: pickup })).toEqual([
      "the campaign must open before it closes",
    ]);
    expect(campaignTimeProblems({ open, close, cancellationCutoff: close + 1n, pickupStart: pickup })).toEqual([
      "the cancellation cutoff must lie between the opening and the close",
    ]);
    expect(campaignTimeProblems({ open, close, cancellationCutoff: open - 1n, pickupStart: pickup })).toEqual([
      "the cancellation cutoff must lie between the opening and the close",
    ]);
    expect(campaignTimeProblems({ open, close, cancellationCutoff: close, pickupStart: close })).toEqual([
      "the pickup must start after the close",
    ]);
  });

  it("refuses an instant that isn't whole microseconds", () => {
    expect(() => quoteIsCurrent(1 as never, CONFIRMED)).toThrow(/bigint/u);
    expect(() => isWithin({ open, close }, Date.now() as never)).toThrow(/bigint/u);
  });
});

describe("properties", () => {
  const instant = fc.bigInt({ min: 0n, max: 4_102_444_800_000_000n }); // 1970 to 2100
  const offset = fc.bigInt({ min: -10n * QUOTE_LIFETIME, max: 10n * QUOTE_LIFETIME });

  it("every window holds exactly the instants in [open, close)", () => {
    fc.assert(
      fc.property(instant, instant, instant, (a, b, now) => {
        const [open, close] = a <= b ? [a, b] : [b, a];
        expect(isWithin({ open, close }, now)).toBe(now >= open && now < close);
        expect(isWithin({ open, close }, open)).toBe(open < close);
        expect(isWithin({ open, close }, close)).toBe(false);
      }),
    );
  });

  it("a quote is current for exactly 24 hours and a request for exactly seven days", () => {
    fc.assert(
      fc.property(instant, offset, (start, d) => {
        const now = start + d;
        expect(quoteIsCurrent(start, now)).toBe(d >= 0n && d < QUOTE_LIFETIME);
        expect(requestIsActive(start, now)).toBe(d >= 0n && d < REQUEST_LIFETIME);
        expect(quoteIsCurrent(start, quoteExpiresAt(start))).toBe(false);
        expect(quoteIsCurrent(start, quoteExpiresAt(start) - 1n)).toBe(true);
      }),
    );
  });
});
