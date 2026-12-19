// The contract's instants and days, strictly: a value accepted here never makes the domain's
// formatDateTime throw, so a page shows its unavailable state for an impossible time, never an error.
import { formatDateTime } from "@monbro/domain/format";
import { describe, expect, it } from "vitest";

import { isDay, isInstant } from "./instant.ts";

describe("the contract's instants", () => {
  it("takes UTC to the second, with up to three digits of milliseconds", () => {
    for (const value of ["2026-12-02T08:40:00Z", "2026-12-02T08:40:00.250Z", "2028-02-29T23:59:59.9Z"]) {
      expect(isInstant(value), value).toBe(true);
      expect(() => formatDateTime(value, { now: value })).not.toThrow();
    }
  });

  it("refuses an impossible time, a fourth digit of milliseconds, an offset or another type", () => {
    for (const value of [
      "2026-02-30T00:00:00Z",
      "2027-02-29T10:00:00Z",
      "2026-12-02T24:00:00Z",
      "2026-12-02T08:60:00Z",
      "2026-12-02T08:40:60Z",
      "2026-12-02T08:40:00.1234Z",
      "2026-12-02T08:40:00+00:00",
      "2026-12-02 08:40:00Z",
      "2026-13-01T00:00:00Z",
      "2026-12-00T00:00:00Z",
      1_765_000_000_000,
      null,
    ]) {
      expect(isInstant(value), String(value)).toBe(false);
    }
  });
});

describe("the contract's days", () => {
  it("takes a real calendar day and refuses anything else", () => {
    expect(isDay("2026-12-16")).toBe(true);
    expect(isDay("2028-02-29")).toBe(true);
    for (const value of ["2026-11-31", "2027-02-29", "2026-00-10", "2026-12-16T00:00:00Z", "16/12/2026", 20261216]) {
      expect(isDay(value), String(value)).toBe(false);
    }
  });
});
