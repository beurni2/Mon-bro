// S14's AI pages and S01's line: costs in US dollars as FQ95 says, shares and months in French,
// the answers checked and picked field by field (T9), an answer the contract doesn't allow refused
// rather than guessed, and S01's line only once a threshold is crossed (FQ98).
import { describe, expect, it } from "vitest";

import { modeWords, monthWords, pickModels, pickSpending, share, spendingLine, thresholdWords, usd } from "./ai.ts";
import type { AiModelsBody, AiSpendingBody } from "./api.ts";
import { contractExample } from "./contract-examples.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";
/** Le Prix du Jour's mode and a Plan d'offre's conditions, whether the contract's examples have them yet or not. */
const DAILY = "daily_price_search";
const PLAN = "merchant_offering_plan_creation";

const models = (name: string) => contractExample("getStudioAiModels", name) as unknown as AiModelsBody;
const spending = (name: string) => contractExample("getStudioAiBudget", name) as unknown as AiSpendingBody;

/** The picked view, or the test fails there. */
function picked<T>(view: T | null): T {
  if (view === null) throw new Error("the answer was refused");
  return view;
}

describe("US dollars from micro-dollars (FQ95)", () => {
  it("writes the cent below, in French", () => {
    expect(usd(25_000_000)).toBe(`25,00${NBSP}$${NBSP}US`);
    expect(usd(30_812)).toBe(`0,03${NBSP}$${NBSP}US`);
    expect(usd(25_001_200)).toBe(`25,00${NBSP}$${NBSP}US`);
    expect(usd(14_995_000)).toBe(`14,99${NBSP}$${NBSP}US`);
    expect(usd(14_999_999)).toBe(`14,99${NBSP}$${NBSP}US`);
    expect(usd(1_234_567_890)).toBe(`1${NNBSP}234,56${NBSP}$${NBSP}US`);
  });

  it("never shows a running month at its limit before it is", () => {
    expect(usd(24_999_999)).toBe(`24,99${NBSP}$${NBSP}US`);
  });

  it("counts exactly up to the largest whole number", () => {
    expect(usd(Number.MAX_SAFE_INTEGER)).toBe(`9${NNBSP}007${NNBSP}199${NNBSP}254,74${NBSP}$${NBSP}US`);
    expect(() => usd(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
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
    expect(() => share(1.5)).toThrow(RangeError);
  });

  it("groups thousands by a narrow no-break space", () => {
    expect(share(100_000)).toBe(`1${NNBSP}000${NNBSP}%`);
    expect(share(123_456)).toBe(`1${NNBSP}234,56${NNBSP}%`);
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
    const view = picked(pickModels({ ...body, models: [...body.models].reverse() }));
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
    };
    const view = picked(pickModels(planted));
    const modes = view.prompts.map((row) => row.mode);
    expect(modes.filter((mode) => mode !== DAILY && mode !== PLAN)).toEqual([
      "individual_search",
      "merchant_product_selection",
      "merchant_private_offer",
    ]);
    expect(modes).toHaveLength(body.prompts.length);
    expect(Object.keys(view.prompts[0] ?? {}).sort()).toEqual(["mode", "promptVersion", "responseVersion", "since"]);
    expect(Object.keys(view.models[0] ?? {}).sort()).toEqual(["model", "provider", "role", "since"]);
    expect(JSON.stringify(view)).not.toMatch(/PLANTED|planted/u);
  });

  it("names Le Prix du Jour's consignes, after Trouve-moi ça's, once the API lists them (ai §3, §8.1)", () => {
    const body = models("live");
    const others = body.prompts.filter((row) => (row.mode as string) !== DAILY && (row.mode as string) !== PLAN);
    const view = picked(pickModels({ ...body, prompts: [...others, { ...others[0], mode: DAILY }] }));
    expect(view.prompts.map((row) => modeWords(row.mode))).toEqual([
      "Trouve-moi ça",
      "Le Prix du Jour",
      "Recherche dans Mes produits",
      "Offre privée",
    ]);
  });

  it("names the conditions of a Plan d'offre, last, once the API lists them (ai §3, §10.1)", () => {
    const body = models("live");
    const others = body.prompts.filter((row) => (row.mode as string) !== PLAN);
    const view = picked(pickModels({ ...body, prompts: [{ ...others[0], mode: PLAN }, ...others] }));
    const names = view.prompts.map((row) => modeWords(row.mode));
    expect(names.slice(-2)).toEqual(["Offre privée", "Conditions d’un Plan d’offre"]);
    expect(names).toHaveLength(others.length + 1);
  });

  it("says when the test adapter answers", () => {
    expect(picked(pickModels(models("fake"))).testAdapter).toBe(true);
  });

  it("takes no models and no prompts as none", () => {
    const view = picked(pickModels({ ...models("live"), models: [], prompts: [] }));
    expect(view.models).toEqual([]);
    expect(view.prompts).toEqual([]);
  });

  it("refuses an answer the contract doesn't allow, rather than guess", () => {
    const body = models("live");
    const [first, ...rest] = body.models;
    const [prompt, ...others] = body.prompts;
    const withModel = (change: Record<string, unknown>) => ({ ...body, models: [{ ...first, ...change }, ...rest] });
    const withPrompt = (change: Record<string, unknown>) => ({
      ...body,
      prompts: [{ ...prompt, ...change }, ...others],
    });
    for (const answer of [
      null,
      [],
      "models",
      { ...body, models: "none" },
      { ...body, prompts: undefined },
      { ...body, server_time: "yesterday" },
      withModel({ role: "vision" }),
      withModel({ provider: "openai" }),
      withModel({ model: "" }),
      withModel({ model: "granite micro" }),
      withModel({ model: 7 }),
      withModel({ since: undefined }),
      withPrompt({ mode: "plan_search" }),
      withPrompt({ prompt_version: 0 }),
      withPrompt({ response_version: 1.5 }),
      withPrompt({ since: "2026-12-01" }),
      // One active model per role, one prompt per mode.
      { ...body, models: [...body.models, first] },
      { ...body, prompts: [...body.prompts, prompt] },
    ]) {
      expect(pickModels(answer), JSON.stringify(answer)).toBeNull();
    }
  });
});

describe("the month's spending", () => {
  it("keeps the figures as the API counts them, thresholds from the lowest", () => {
    const body = spending("past_80");
    const view = picked(pickSpending({ ...body, thresholds: [...body.thresholds].reverse() }));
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

  it("keeps the stop and its time, and a stop time only once stopped", () => {
    const view = picked(pickSpending(spending("stopped")));
    expect(view.stopped).toBe(true);
    expect(view.stoppedAt).toBe("2026-12-02T08:30:00Z");
    expect(picked(pickSpending({ ...spending("past_80"), stopped_at: "2026-12-02T08:30:00Z" })).stoppedAt).toBeNull();
  });

  it("keeps nothing the answer adds, at its top or in its thresholds", () => {
    const body = spending("past_80");
    const planted = {
      ...body,
      provider_account: "PLANTED-ACCOUNT",
      thresholds: body.thresholds.map((row) => ({
        ...row,
        notified: "PLANTED-PHONE",
        endpoint: "https://planted.example",
      })),
    };
    const view = picked(pickSpending(planted));
    expect(Object.keys(view.thresholds[0] ?? {}).sort()).toEqual(["crossedAt", "threshold"]);
    expect(JSON.stringify(view)).not.toMatch(/PLANTED|planted/u);
  });

  it("refuses an answer the contract doesn't allow, rather than guess", () => {
    const body = spending("past_80");
    const [low, middle, high] = body.thresholds;
    for (const answer of [
      null,
      [],
      { ...body, month: "2026-13" },
      { ...body, month: undefined },
      { ...body, limit_usd_micros: 25.5 },
      { ...body, spent_usd_micros: -1 },
      { ...body, spent_usd_micros: Number.MAX_SAFE_INTEGER + 1 },
      { ...body, spent_usd_micros: "21000000" },
      { ...body, used_basis_points: 84.5 },
      { ...body, stopped: "no" },
      { ...body, stopped_at: "soon" },
      { ...body, resumes_at: undefined },
      { ...body, server_time: 1 },
      { ...body, thresholds: [low, middle] },
      { ...body, thresholds: [low, middle, high, high] },
      { ...body, thresholds: [low, middle, { ...high, threshold: 90 }] },
      { ...body, thresholds: [low, middle, middle] },
      { ...body, thresholds: [low, middle, { ...high, crossed_at: "2026-12-02" }] },
      { ...body, thresholds: [low, middle, "100"] },
    ]) {
      expect(pickSpending(answer), JSON.stringify(answer)).toBeNull();
    }
  });
});

describe("S01's line (FQ98)", () => {
  it("shows nothing until a threshold is crossed", () => {
    expect(spendingLine(undefined)).toBeNull();
  });

  it("names the month and the threshold crossed", () => {
    expect(spendingLine({ month: "2026-12", threshold: 80, stopped: false })).toEqual({
      title: `Dépenses d’IA de décembre 2026${NBSP}: seuil de 80${NNBSP}% franchi`,
      stopped: false,
    });
  });

  it("names 100 % crossed before the stop as any other threshold", () => {
    expect(spendingLine({ month: "2026-12", threshold: 100, stopped: false })).toEqual({
      title: `Dépenses d’IA de décembre 2026${NBSP}: seuil de 100${NNBSP}% franchi`,
      stopped: false,
    });
  });

  it("says inference stopped at 100 %", () => {
    expect(spendingLine({ month: "2026-12", threshold: 100, stopped: true })).toEqual({
      title: `Budget IA de décembre 2026 atteint${NBSP}: l’IA est arrêtée`,
      stopped: true,
    });
  });

  it("leaves out a line the contract doesn't allow, so the overview shows without it", () => {
    for (const line of [
      null,
      "80",
      { month: "2026-13", threshold: 80, stopped: false },
      { month: "2026-12", threshold: 90, stopped: false },
      { month: "2026-12", threshold: "80", stopped: false },
      { month: "2026-12", threshold: 80, stopped: "no" },
      { month: "2026-12", threshold: 80 },
    ]) {
      expect(spendingLine(line), JSON.stringify(line)).toBeNull();
    }
  });
});
