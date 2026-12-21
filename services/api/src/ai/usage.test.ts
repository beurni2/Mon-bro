// A period's bounds and a group's figures (docs/plans/stage-2a-studio-ai.md section 2; T1).
import { describe, expect, it } from "vitest";
import { cacheShareOf, figuresOf, periodBounds, type UsagePeriod, type UsageSums } from "./usage.ts";

const us = (iso: string): bigint => BigInt(Date.parse(iso)) * 1000n;
const bounds = (period: UsagePeriod, now: bigint) => {
  const b = periodBounds(period, now);
  return { from: new Date(Number(b.fromUs / 1000n)).toISOString(), toUs: b.toUs };
};

describe("periodBounds", () => {
  it("runs an open period from its start up to now, microseconds kept", () => {
    const now = us("2026-12-21T17:45:12.345Z") + 678n;
    expect(bounds("today", now)).toEqual({ from: "2026-12-21T00:00:00.000Z", toUs: now });
    expect(bounds("last_7_days", now)).toEqual({ from: "2026-12-15T00:00:00.000Z", toUs: now });
    expect(bounds("this_month", now)).toEqual({ from: "2026-12-01T00:00:00.000Z", toUs: now });
  });

  it("takes last month whole, up to this month's first instant", () => {
    const b = periodBounds("last_month", us("2026-12-21T17:45:00Z"));
    expect(b).toEqual({ fromUs: us("2026-11-01T00:00:00Z"), toUs: us("2026-12-01T00:00:00Z") });
  });

  it("starts at the instant a day or a month starts, and leaves it empty then", () => {
    const now = us("2026-12-01T00:00:00Z");
    expect(periodBounds("today", now)).toEqual({ fromUs: now, toUs: now });
    expect(periodBounds("this_month", now)).toEqual({ fromUs: now, toUs: now });
    expect(bounds("last_7_days", now).from).toBe("2026-11-25T00:00:00.000Z");
    expect(periodBounds("last_month", now)).toEqual({ fromUs: us("2026-11-01T00:00:00Z"), toUs: now });
  });

  it("keeps a month's last microsecond in that month", () => {
    const now = us("2026-12-01T00:00:00Z") - 1n;
    expect(bounds("today", now).from).toBe("2026-11-30T00:00:00.000Z");
    expect(bounds("this_month", now).from).toBe("2026-11-01T00:00:00.000Z");
    expect(periodBounds("last_month", now)).toEqual({
      fromUs: us("2026-10-01T00:00:00Z"),
      toUs: us("2026-11-01T00:00:00Z"),
    });
  });

  it("crosses a year and a leap day", () => {
    const january = us("2027-01-03T08:00:00Z");
    expect(bounds("last_7_days", january).from).toBe("2026-12-28T00:00:00.000Z");
    expect(periodBounds("last_month", january)).toEqual({
      fromUs: us("2026-12-01T00:00:00Z"),
      toUs: us("2027-01-01T00:00:00Z"),
    });
    const march = us("2028-03-02T08:00:00Z");
    expect(bounds("last_7_days", march).from).toBe("2028-02-25T00:00:00.000Z");
    expect(periodBounds("last_month", march)).toEqual({
      fromUs: us("2028-02-01T00:00:00Z"),
      toUs: us("2028-03-01T00:00:00Z"),
    });
    expect(bounds("today", us("2028-02-29T23:59:59.999Z")).from).toBe("2028-02-29T00:00:00.000Z");
  });
});

const sums = (over: Partial<UsageSums> = {}): UsageSums => ({
  requests: "0",
  input_tokens: "0",
  output_tokens: "0",
  audio_ms: "0",
  cache_hits: "0",
  errors: "0",
  policy_rejects: "0",
  latency_median_ms: null,
  latency_p95_ms: null,
  cost_usd_micros: "0",
  language_calls: "0",
  language_hits: "0",
  ...over,
});

describe("figuresOf and cacheShareOf", () => {
  it("reads sums past 2³¹ as whole numbers, the speech rounded down to the second", () => {
    expect(
      figuresOf(
        sums({
          requests: "3",
          input_tokens: "3000000000",
          output_tokens: "12",
          audio_ms: "61999",
          cache_hits: "1",
          errors: "1",
          policy_rejects: "1",
          latency_median_ms: "140",
          latency_p95_ms: "2900",
          cost_usd_micros: "4294967296",
        }),
      ),
    ).toEqual({
      requests: 3,
      input_tokens: 3_000_000_000,
      output_tokens: 12,
      audio_seconds: 61,
      cache_hits: 1,
      errors: 1,
      policy_rejects: 1,
      latency_median_ms: 140,
      latency_p95_ms: 2900,
      cost_usd_micros: 4_294_967_296,
    });
  });

  it("leaves the latencies out where the group counts no call", () => {
    const figures = figuresOf(sums({ cache_hits: "4" }));
    expect(figures).not.toHaveProperty("latency_median_ms");
    expect(figures).not.toHaveProperty("latency_p95_ms");
  });

  it("refuses a figure that isn't a whole number rather than showing it", () => {
    expect(() => figuresOf(sums({ requests: "-1" }))).toThrow();
    expect(() => figuresOf(sums({ input_tokens: "1.5" }))).toThrow();
    expect(() => figuresOf(sums({ cost_usd_micros: "9007199254740993" }))).toThrow();
  });

  it("gives the cache's share of a language model's answers rounded down, and none where there are none", () => {
    expect(cacheShareOf(sums({ language_calls: "2", language_hits: "1" }))).toBe(3333);
    expect(cacheShareOf(sums({ language_calls: "0", language_hits: "5" }))).toBe(10_000);
    expect(cacheShareOf(sums({ language_calls: "7", language_hits: "0" }))).toBe(0);
    expect(cacheShareOf(sums({ requests: "9" }))).toBeUndefined();
  });
});
