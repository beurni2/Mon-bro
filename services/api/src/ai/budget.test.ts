// The AI spending's arithmetic (ai §15.3, §17; FQ63, FQ95, FQ98): costs in whole micro-dollars rounded up,
// months in UTC, the share in basis points rounded down, and the models in use all the free test adapter.
import { describe, expect, it } from "vitest";
import {
  basisPoints,
  highestCrossed,
  monthOf,
  MONTHLY_LIMIT_USD_MICROS,
  nextMonthStart,
  THRESHOLDS,
} from "./budget.ts";
import { ACTIVE_MODELS, ACTIVE_PROMPTS, costOf, modelFor, type ActiveModel } from "./models.ts";

const us = (iso: string) => BigInt(Date.parse(iso)) * 1000n;
const priced: ActiveModel = {
  role: "language",
  provider: "cloudflare_workers_ai",
  model: "@cf/test/priced",
  since: "2026-12-19T00:00:00Z",
  prices: { inputPer1k: 7, outputPer1k: 11, perAudioSecond: 0 },
};

describe("the AI spending's arithmetic", () => {
  it("costs a call in whole micro-dollars, never less than its prices make it", () => {
    expect(costOf(priced, { inputTokens: 0, outputTokens: 0, audioMs: 0 })).toBe(0);
    // 1 token at 7 per thousand is 0.007 micro-dollars: one, rounded up.
    expect(costOf(priced, { inputTokens: 1, outputTokens: 0, audioMs: 0 })).toBe(1);
    expect(costOf(priced, { inputTokens: 1000, outputTokens: 1000, audioMs: 0 })).toBe(18);
    expect(costOf(priced, { inputTokens: 1001, outputTokens: 0, audioMs: 0 })).toBe(8);
    const speech: ActiveModel = {
      ...priced,
      role: "speech",
      prices: { inputPer1k: 0, outputPer1k: 0, perAudioSecond: 30 },
    };
    // 2.5 seconds at 30 a second.
    expect(costOf(speech, { inputTokens: 0, outputTokens: 0, audioMs: 2500 })).toBe(75);
    // Counts and prices are whole and never negative.
    expect(() => costOf(priced, { inputTokens: 1.5, outputTokens: 0, audioMs: 0 })).toThrow(/whole numbers/u);
    expect(() => costOf(priced, { inputTokens: -1, outputTokens: 0, audioMs: 0 })).toThrow(/whole numbers/u);
    expect(() =>
      costOf(
        { ...priced, prices: { ...priced.prices, inputPer1k: 0.5 } },
        { inputTokens: 1, outputTokens: 0, audioMs: 0 },
      ),
    ).toThrow(/prices are whole numbers/u);
    // Counts as a usage row holds them, exact at the largest.
    expect(costOf(priced, { inputTokens: 2 ** 31 - 1, outputTokens: 0, audioMs: 0 })).toBe(
      Math.ceil(((2 ** 31 - 1) * 7) / 1000),
    );
    expect(() => costOf(priced, { inputTokens: 2 ** 31, outputTokens: 0, audioMs: 0 })).toThrow(/a usage row holds/u);
  });

  it("counts months in UTC, Africa/Ouagadougou's time, and resumes at the next one's first instant", () => {
    expect(monthOf(us("2026-12-31T23:59:59.999Z"))).toBe("2026-12");
    expect(monthOf(us("2027-01-01T00:00:00Z"))).toBe("2027-01");
    expect(nextMonthStart(us("2026-12-31T23:59:59.999Z"))).toBe(us("2027-01-01T00:00:00Z"));
    expect(nextMonthStart(us("2027-01-01T00:00:00Z"))).toBe(us("2027-02-01T00:00:00Z"));
    expect(nextMonthStart(us("2028-02-29T12:00:00Z"))).toBe(us("2028-03-01T00:00:00Z"));
  });

  it("shows the share used in basis points rounded down, and the highest threshold crossed", () => {
    expect(MONTHLY_LIMIT_USD_MICROS).toBe(25_000_000);
    expect(basisPoints(0, MONTHLY_LIMIT_USD_MICROS)).toBe(0);
    expect(basisPoints(11_749_999, MONTHLY_LIMIT_USD_MICROS)).toBe(4699);
    expect(basisPoints(25_000_000, MONTHLY_LIMIT_USD_MICROS)).toBe(10_000);
    expect(basisPoints(26_000_000, MONTHLY_LIMIT_USD_MICROS)).toBe(10_400);
    const month = (crossed: Partial<Record<(typeof THRESHOLDS)[number], bigint>>) => ({
      month: "2026-12",
      limitUsdMicros: MONTHLY_LIMIT_USD_MICROS,
      spentUsdMicros: 0,
      crossed: { 50: crossed[50] ?? null, 80: crossed[80] ?? null, 100: crossed[100] ?? null },
      resumesAt: 0n,
    });
    expect(highestCrossed(month({}))).toBeNull();
    expect(highestCrossed(month({ 50: 1n }))).toBe(50);
    expect(highestCrossed(month({ 50: 1n, 80: 2n }))).toBe(80);
    expect(highestCrossed(month({ 50: 1n, 80: 2n, 100: 3n }))).toBe(100);
  });

  it("uses the free test adapter for every role (FQ93), the searches' prompts at version 5 and their answers at 4 (ADR-069), the offer's and Le Prix du Jour's at 1, a plan's terms at 2", () => {
    expect(ACTIVE_MODELS.map((m) => m.role).sort()).toEqual(["embedding", "language", "speech"]);
    for (const model of ACTIVE_MODELS) {
      expect(model.provider).toBe("fake");
      expect(costOf(model, { inputTokens: 10_000, outputTokens: 10_000, audioMs: 60_000 })).toBe(0);
    }
    expect(modelFor("speech").model).toBe("fake");
    expect(ACTIVE_PROMPTS.map((p) => [p.mode, p.promptVersion, p.responseVersion])).toEqual([
      ["individual_search", 5, 4],
      ["merchant_product_selection", 5, 4],
      ["merchant_private_offer", 1, 1],
      ["daily_price_search", 1, 4],
      ["merchant_offering_plan_creation", 2, 4],
    ]);
  });
});
