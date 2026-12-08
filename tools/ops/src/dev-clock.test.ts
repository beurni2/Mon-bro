// The dev clock's arithmetic (dev-clock.ts; T3). Making and moving the table runs against Postgres in
// tests/src/db/ops.test.ts.
import { describe, expect, it } from "vitest";
import { instantMicroseconds, instantText, LONGEST_OFFSET_DAYS, moveOffset } from "./dev-clock.ts";

const DAY = 86_400_000_000n;

describe("--to", () => {
  it("takes an instant with its offset, to the microsecond", () => {
    expect(instantMicroseconds("2026-12-20T17:59:50Z")).toBe(BigInt(Date.UTC(2026, 11, 20, 17, 59, 50)) * 1000n);
    expect(instantMicroseconds("2026-12-20T17:59:50.123456Z")).toBe(
      BigInt(Date.UTC(2026, 11, 20, 17, 59, 50)) * 1000n + 123456n,
    );
    expect(instantMicroseconds("2026-12-20T17:59:50.5Z")).toBe(
      BigInt(Date.UTC(2026, 11, 20, 17, 59, 50)) * 1000n + 500000n,
    );
    expect(instantMicroseconds("2026-12-20T18:59:50+01:00")).toBe(instantMicroseconds("2026-12-20T17:59:50Z"));
    expect(instantMicroseconds("2026-12-20T16:29:50-01:30")).toBe(instantMicroseconds("2026-12-20T17:59:50Z"));
  });

  it.each([
    "2026-12-20T17:59:50",
    "2026-12-20 17:59:50Z",
    "2026-02-30T12:00:00Z",
    "2026-12-20T25:00:00Z",
    "tomorrow",
    "2026-12-20T17:59:50.1234567Z",
    "",
  ])("refuses %j and shows the form it takes", (text) => {
    expect(() => instantMicroseconds(text)).toThrow(
      /--to takes an instant with its offset, such as 2026-12-20T17:59:50Z/u,
    );
  });

  it("writes an instant back to the microsecond", () => {
    expect(instantText(instantMicroseconds("2026-12-20T17:59:50.000001Z"))).toBe("2026-12-20T17:59:50.000001Z");
  });
});

describe("a move", () => {
  const now = instantMicroseconds("2026-12-08T03:00:00Z");

  it("sets the offset that puts the clock at the instant", () => {
    expect(moveOffset(0n, now, now + DAY)).toBe(DAY);
    expect(moveOffset(DAY, now, now + DAY)).toBe(DAY);
  });

  it("never moves the clock back (T3)", () => {
    expect(() => moveOffset(2n * DAY, now, now + DAY)).toThrow(/only moves forward \(T3\), so nothing is changed/u);
    expect(() => moveOffset(0n, now, now - 1n)).toThrow(/only moves forward/u);
  });

  it("refuses an instant further ahead than a year and a day", () => {
    expect(moveOffset(0n, now, now + BigInt(LONGEST_OFFSET_DAYS) * DAY)).toBe(BigInt(LONGEST_OFFSET_DAYS) * DAY);
    expect(() => moveOffset(0n, now, now + BigInt(LONGEST_OFFSET_DAYS) * DAY + 1n)).toThrow(/is the year right\?/u);
  });
});
