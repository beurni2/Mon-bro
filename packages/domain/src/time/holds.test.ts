// An ordinary reservation's deadline (FQ47's default; FQ25; T3): at its boundaries and as properties.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOLD_LIFETIME, holdDeadline, type OpeningPeriod, type Weekday } from "./index.ts";

/** Epoch microseconds of a UTC instant (branch time is UTC+0). */
function us(iso: string): bigint {
  return BigInt(Date.parse(iso)) * 1000n;
}

const DAYS: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** Monday to Saturday, 08:00 to 19:00; closed on Sunday. */
const SHOP: OpeningPeriod[] = DAYS.map((day) => ({ day, opens: "08:00", closes: "19:00" }));

describe("a reservation's deadline (FQ47)", () => {
  it("is 24 hours after reserving while the branch is open then", () => {
    // Monday 2026-12-14 10:00 → Tuesday 10:00, open.
    expect(holdDeadline(us("2026-12-14T10:00:00Z"), SHOP)).toBe(us("2026-12-15T10:00:00Z"));
    expect(holdDeadline(us("2026-12-14T10:00:00Z"), SHOP) - us("2026-12-14T10:00:00Z")).toBe(HOLD_LIFETIME);
    // At its opening instant, open (T3).
    expect(holdDeadline(us("2026-12-14T08:00:00Z"), SHOP)).toBe(us("2026-12-15T08:00:00Z"));
  });

  it("moves to the end of the next opening period when 24 hours fall while it's closed", () => {
    // Monday 20:00 → Tuesday 20:00, closed → Wednesday 19:00.
    expect(holdDeadline(us("2026-12-14T20:00:00Z"), SHOP)).toBe(us("2026-12-16T19:00:00Z"));
    // At its closing instant, closed (T3): Monday 19:00 → Tuesday 19:00 → Wednesday 19:00.
    expect(holdDeadline(us("2026-12-14T19:00:00Z"), SHOP)).toBe(us("2026-12-16T19:00:00Z"));
    // Before it opens: Monday 06:00 → Tuesday 06:00 → Tuesday 19:00.
    expect(holdDeadline(us("2026-12-14T06:00:00Z"), SHOP)).toBe(us("2026-12-15T19:00:00Z"));
    // Over a closed Sunday: Saturday 12:00 → Sunday 12:00 → Monday 19:00.
    expect(holdDeadline(us("2026-12-19T12:00:00Z"), SHOP)).toBe(us("2026-12-21T19:00:00Z"));
  });

  it("reads two periods a day, and periods that touch or overlap as one opening", () => {
    const lunch: OpeningPeriod[] = [
      { day: "tuesday", opens: "08:00", closes: "12:00" },
      { day: "tuesday", opens: "15:00", closes: "19:00" },
    ];
    // Monday 13:00 → Tuesday 13:00, at lunch → Tuesday 19:00.
    expect(holdDeadline(us("2026-12-14T13:00:00Z"), lunch)).toBe(us("2026-12-15T19:00:00Z"));
    // Monday 07:00 → Tuesday 07:00 → Tuesday 12:00.
    expect(holdDeadline(us("2026-12-14T07:00:00Z"), lunch)).toBe(us("2026-12-15T12:00:00Z"));
    const touching: OpeningPeriod[] = [
      { day: "tuesday", opens: "08:00", closes: "12:00" },
      { day: "tuesday", opens: "12:00", closes: "19:00" },
      { day: "tuesday", opens: "09:00", closes: "10:00" },
    ];
    expect(holdDeadline(us("2026-12-14T07:00:00Z"), touching)).toBe(us("2026-12-15T19:00:00Z"));
  });

  it("keeps 24 hours for a branch with no hours, and refuses hours it can't read", () => {
    expect(holdDeadline(us("2026-12-14T23:00:00Z"), [])).toBe(us("2026-12-15T23:00:00Z"));
    expect(() =>
      holdDeadline(us("2026-12-14T10:00:00Z"), [{ day: "monday", opens: "19:00", closes: "08:00" }]),
    ).toThrow(TypeError);
    expect(() => holdDeadline(us("2026-12-14T10:00:00Z"), [{ day: "monday", opens: "8:00", closes: "19:00" }])).toThrow(
      TypeError,
    );
    expect(() => holdDeadline(1_000 as unknown as bigint, SHOP)).toThrow(TypeError);
  });

  const period = fc
    .record({
      day: fc.constantFrom<Weekday>("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"),
      opens: fc.integer({ min: 0, max: 23 * 60 + 58 }),
      length: fc.integer({ min: 1, max: 24 * 60 - 1 }),
    })
    .map(({ day, opens, length }) => {
      const closes = Math.min(opens + length, 23 * 60 + 59);
      const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      return { day, opens: hhmm(opens), closes: hhmm(closes) };
    });
  const instant = fc.bigInt({ min: us("2026-01-01T00:00:00Z"), max: us("2030-01-01T00:00:00Z") });

  /** Whether the branch is open at `at` by its hours (half-open periods, UTC+0). */
  function openAt(at: bigint, hours: readonly OpeningPeriod[]): boolean {
    const date = new Date(Number(at / 1000n));
    const day = (["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const)[
      date.getUTCDay()
    ];
    const minute = date.getUTCHours() * 60 + date.getUTCMinutes() + (Number(at % 60_000_000n) > 0 ? 0.5 : 0);
    return hours.some((p) => {
      const [oh, om] = p.opens.split(":").map(Number);
      const [ch, cm] = p.closes.split(":").map(Number);
      return p.day === day && (oh ?? 0) * 60 + (om ?? 0) <= minute && minute < (ch ?? 0) * 60 + (cm ?? 0);
    });
  }

  it("is never shorter than 24 hours, within a week of them, and 24 hours exactly when the branch is open then", () => {
    fc.assert(
      fc.property(instant, fc.array(period, { maxLength: 9 }), (reservedAt, hours) => {
        const deadline = holdDeadline(reservedAt, hours);
        const at = reservedAt + HOLD_LIFETIME;
        expect(deadline >= at).toBe(true);
        expect(deadline - at <= 8n * 24n * 3_600_000_000n).toBe(true);
        if (hours.length === 0 || openAt(at, hours)) expect(deadline).toBe(at);
        else {
          // The end of an opening: open just before it, closed at it.
          expect(openAt(deadline - 1n, hours)).toBe(true);
          expect(openAt(deadline, hours)).toBe(false);
        }
      }),
      { numRuns: 2_000 },
    );
  });
});
