// A request's instants (./instants.ts `requestedInstant`): real moments only, at the millisecond.
import { describe, expect, it } from "vitest";
import { requestedInstant } from "./instants.ts";

describe("a requested instant", () => {
  it("reads the contract's UTC instants to the microsecond", () => {
    expect(requestedInstant("2026-12-31T00:00:00Z")).toBe(1798675200000000n);
    expect(requestedInstant("2026-12-31T23:59:59.5Z")).toBe(1798761599500000n);
    expect(requestedInstant("2026-12-31T23:59:59.123Z")).toBe(1798761599123000n);
  });

  it("refuses a moment that doesn't exist, or isn't written as the contract writes one", () => {
    for (const text of [
      "2026-02-30T00:00:00Z",
      "2026-13-01T00:00:00Z",
      "2026-12-31T24:00:00Z",
      "0000-01-01T00:00:00Z",
      "2026-12-31T23:60:00Z",
      "2026-12-31T00:00:00+01:00",
      "2026-12-31T00:00:00.1234Z",
      "2026-12-31",
      "",
    ]) {
      expect(requestedInstant(text), text).toBeNull();
    }
  });
});
