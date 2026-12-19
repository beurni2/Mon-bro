// S14's AI pages and S01's line: costs in US dollars as FQ95 says, shares and months in French,
// the answers picked field by field (T9), and S01's line only once a threshold is crossed (FQ98).
import { describe, expect, it } from "vitest";

import { lastCrossed, monthWords, pickModels, pickSpending, share, spendingLine, thresholdWords, usd } from "./ai.ts";
import type { AiModelsBody, AiSpendingBody } from "./api.ts";
import { contractExample } from "./contract-examples.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";

const models = (name: string) => contractExample("getStudioAiModels", name) as unknown as AiModelsBody;
const spending = (name: string) => contractExample("getStudioAiBudget", name) as unknown as AiSpendingBody;

describe("US dollars from micro-dollars (FQ95)", () => {
  it("rounds to the cent, half a cent up, in French", () => {
    expect(usd(25_000_000)).toBe(`25,00${NBSP}$${NBSP}US`);
    expect(usd(30_812)).toBe(`0,03${NBSP}$${NBSP}US`);
    expect(usd(25_001_200)).toBe(`25,00${NBSP}$${NBSP}US`);
    expect(usd(14_995_000)).toBe(`15,00${NBSP}$${NBSP}US`);
    expect(usd(14_994_999)).toBe(`14,99${NBSP}$${NBSP}US`);
    expect(usd(1_234_567_890)).toBe(`1${NNBSP}234,57${NBSP}$${NBSP}US`);
  });

  it("says zero as zero, and under a cent as less than one", () => {
    expect(usd(0)).toBe(`0,00${NBSP}$${NBSP}US`);
    expect(usd(1)).toBe(`moins de 0,01${NBSP}$${NBSP}US`);
    expect(usd(9_999)).toBe(`moins de 0,01${NBSP}$${NBSP}US`);
    expect(usd(10_000)).toBe(`0,01${NBSP}$${NBSP}US`);
  });

  it("refuses anything but a whole, non-negative number", () => {
    expect(() => usd(-1)).toThrow(RangeError);
    expect(() => usd(0.5)).toThrow(RangeError);
    expect(() => usd(Number.NaN)).toThrow(RangeError);
  });

  it("never writes francs", () => {
    for (const micros of [0, 1, 30_812, 25_000_000]) expect(usd(micros)).not.toMatch(/F\s?CFA|\bfrancs?\b/iu);
  });
});

describe("shares, thresholds and months", () => {
  it("writes the API's basis points as a French percentage", () => {
    expect(share(4_700)).toBe(`47${NNBSP}%`);
    expect(share(12)).toBe(`0,12${NNBSP}%`);
    expect(share(8_400)).toBe(`84${NNBSP}%`);
    expect(share(10_000)).toBe(`100${NNBSP}%`);
    expect(() => share(-1)).toThrow(RangeError);
  });

  it("writes a threshold and a month", () => {
    expect(thresholdWords(80)).toBe(`80${NNBSP}%`);
    expect(monthWords("2026-12")).toBe("décembre 2026");
    expect(monthWords("2027-01")).toBe("janvier 2027");
    expect(() => monthWords("2026-13")).toThrow(RangeError);
  });
});

describe("the models and prompt versions", () => {
  it("keeps each model's role, provider, name and date, in ai §2.2's order", () => {
    const body = models("live");
    const view = pickModels({ ...body, models: [...body.models].reverse() });
    expect(view.models.map((row) => row.role)).toEqual(["language", "embedding", "speech"]);
    expect(view.models[0]).toEqual({
      role: "language",
      provider: "cloudflare_workers_ai",
      model: body.models.find((row) => row.role === "language")?.model,
      since: "2026-12-01T10:00:00Z",
    });
    expect(view.testAdapter).toBe(false);
    expect(view.serverTime).toBe(body.server_time);
  });

  it("keeps each mode's versions, in ai §3's order, and nothing the answer adds", () => {
    const body = models("live");
    const planted = {
      ...body,
      account_id: "PLANTED-ACCOUNT",
      models: body.models.map((row) => ({ ...row, endpoint: "https://planted.example", token: "PLANTED-TOKEN" })),
      prompts: [...body.prompts].reverse().map((row) => ({ ...row, text: "PLANTED-PROMPT" })),
    } as AiModelsBody;
    const view = pickModels(planted);
    expect(view.prompts.map((row) => row.mode)).toEqual([
      "individual_search",
      "merchant_product_selection",
      "merchant_private_offer",
    ]);
    expect(Object.keys(view.prompts[0] ?? {}).sort()).toEqual(["mode", "promptVersion", "responseVersion", "since"]);
    expect(JSON.stringify(view)).not.toMatch(/PLANTED/u);
  });

  it("says when the test adapter answers", () => {
    expect(pickModels(models("fake")).testAdapter).toBe(true);
  });
});

describe("the month's spending", () => {
  it("keeps the figures as the API counts them, thresholds from the lowest", () => {
    const body = spending("past_80");
    const view = pickSpending({ ...body, thresholds: [...body.thresholds].reverse() });
    expect(view).toMatchObject({
      month: "2026-12",
      limitMicros: 25_000_000,
      spentMicros: 21_000_000,
      usedBasisPoints: 8_400,
      stopped: false,
      stoppedAt: null,
      resumesAt: "2027-01-01T00:00:00Z",
    });
    expect(view.thresholds).toEqual([
      { threshold: 50, crossedAt: "2026-12-01T14:00:00Z" },
      { threshold: 80, crossedAt: "2026-12-02T07:30:00Z" },
      { threshold: 100, crossedAt: null },
    ]);
  });

  it("keeps the stop and its time", () => {
    const view = pickSpending(spending("stopped"));
    expect(view.stopped).toBe(true);
    expect(view.stoppedAt).toBe("2026-12-02T08:30:00Z");
  });

  it("names the highest threshold crossed while inference runs, none before or once stopped", () => {
    expect(lastCrossed(pickSpending(spending("past_80")))).toEqual({
      threshold: 80,
      crossedAt: "2026-12-02T07:30:00Z",
    });
    expect(lastCrossed(pickSpending(spending("under")))).toBeNull();
    expect(lastCrossed(pickSpending(spending("stopped")))).toBeNull();
  });

  it("keeps nothing the answer adds", () => {
    const body = { ...spending("under"), provider_account: "PLANTED" };
    expect(JSON.stringify(pickSpending(body as AiSpendingBody))).not.toMatch(/PLANTED/u);
  });
});

describe("S01's line (FQ98)", () => {
  it("shows nothing until a threshold is crossed", () => {
    expect(spendingLine(undefined)).toBeNull();
  });

  it("names the month and the threshold crossed", () => {
    expect(spendingLine({ month: "2026-12", threshold: 80, stopped: false })).toEqual({
      title: `Dépenses d’IA de décembre 2026${NBSP}: seuil de 80${NNBSP}% franchi`,
      body: "ai.line.crossedBody",
      icon: "warning",
    });
  });

  it("says inference stopped at 100 %", () => {
    expect(spendingLine({ month: "2026-12", threshold: 100, stopped: true })).toEqual({
      title: `Budget IA de décembre 2026 atteint${NBSP}: l’IA est arrêtée`,
      body: "ai.line.stoppedBody",
      icon: "lock",
    });
  });
});
