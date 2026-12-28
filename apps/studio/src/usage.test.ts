// S13's pages: the units in French and exactly, the contract's examples picked field by
// field (T9), an answer the contract doesn't allow, or one for another period than asked, refused
// rather than guessed, and nothing summed or divided by Studio (T67).
import { describe, expect, it } from "vitest";

import { contractExample } from "./contract-examples.ts";
import {
  cursorOf,
  dayWords,
  DEFAULT_PERIOD,
  durationWords,
  editorHref,
  latencyWords,
  periodOf,
  PERIODS,
  pickMeasures,
  pickUnmetPage,
  pickUsage,
  unmetHref,
  unmetPath,
  measureWords,
  MEASURES,
  usageModeWords,
  periodDays,
  shareWords,
  usedAny,
  whole,
} from "./usage.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";

const usage = () => contractExample("getStudioAiUsage", "this_month");
const unmet = (name: string) => contractExample("listStudioUnmetSearches", name);
const measures = () => contractExample("getStudioCatalogMeasures", "this_month");

/** The picked view, or the test fails there. */
function picked<T>(view: T | null): T {
  if (view === null) throw new Error("the answer was refused");
  return view;
}

/** The example with one of its lists' first item changed, or a field of it dropped. */
const withItem = (
  list: "by_mode" | "by_model",
  change: Record<string, unknown>,
  drop: readonly string[] = [],
): Record<string, unknown> => {
  const answer = usage();
  const [first, ...rest] = answer[list] as Record<string, unknown>[];
  const item = Object.fromEntries(Object.entries({ ...first, ...change }).filter(([key]) => !drop.includes(key)));
  return { ...answer, [list]: [item, ...rest] };
};

/** The item, or the test fails there. */
function present<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error("missing");
  return value;
}

describe("the units, exactly and in French", () => {
  it("groups thousands with a narrow no-break space", () => {
    expect(whole(0)).toBe("0");
    expect(whole(999)).toBe("999");
    expect(whole(248_000)).toBe(`248${NNBSP}000`);
    expect(whole(1_234_567)).toBe(`1${NNBSP}234${NNBSP}567`);
    expect(() => whole(-1)).toThrow(RangeError);
    expect(() => whole(1.5)).toThrow(RangeError);
  });

  it("writes speech in minutes and seconds, never rounded", () => {
    expect(durationWords(0)).toBe(`0${NBSP}s`);
    expect(durationWords(45)).toBe(`45${NBSP}s`);
    expect(durationWords(2460)).toBe(`41${NBSP}min`);
    // One figure, never broken between its parts.
    expect(durationWords(75)).toBe(`1${NBSP}min${NBSP}15${NBSP}s`);
    expect(durationWords(60_059)).toBe(`1${NNBSP}000${NBSP}min${NBSP}59${NBSP}s`);
    expect(() => durationWords(-1)).toThrow(RangeError);
  });

  it("writes a latency in milliseconds under a second, in seconds from one, never rounded", () => {
    expect(latencyWords(0)).toBe(`0${NBSP}ms`);
    expect(latencyWords(120)).toBe(`120${NBSP}ms`);
    expect(latencyWords(999)).toBe(`999${NBSP}ms`);
    expect(latencyWords(1000)).toBe(`1${NBSP}s`);
    expect(latencyWords(2400)).toBe(`2,4${NBSP}s`);
    expect(latencyWords(1234)).toBe(`1,234${NBSP}s`);
    expect(latencyWords(1005)).toBe(`1,005${NBSP}s`);
    expect(latencyWords(120_000)).toBe(`120${NBSP}s`);
    expect(latencyWords(1_200_050)).toBe(`1${NNBSP}200,05${NBSP}s`);
    expect(() => latencyWords(0.5)).toThrow(RangeError);
  });

  it("writes the API's day with its month and year, the first as « 1er »", () => {
    expect(dayWords("2026-12-16")).toBe(`16${NBSP}décembre${NBSP}2026`);
    expect(dayWords("2026-12-01")).toBe(`1er${NBSP}décembre${NBSP}2026`);
    expect(dayWords("2027-02-28")).toBe(`28${NBSP}février${NBSP}2027`);
    expect(() => dayWords("2026-11-31")).toThrow(RangeError);
    expect(() => dayWords("2026-12-16T00:00:00Z")).toThrow(RangeError);
  });
});

describe("the period an address asks for", () => {
  it("takes the API's four periods and opens on the month so far", () => {
    for (const period of PERIODS) expect(periodOf(period)).toBe(period);
    expect(DEFAULT_PERIOD).toBe("this_month");
    expect(periodOf(undefined)).toBe("this_month");
    expect(periodOf("yesterday")).toBe("this_month");
    expect(periodOf(["today", "last_month"])).toBe("this_month");
  });
});

describe("Usage IA (getStudioAiUsage)", () => {
  it("keeps the API's total, its modes and its models in the API's order, the test adapter apart", () => {
    const view = picked(pickUsage(usage(), "this_month"));
    expect(view.period).toBe("this_month");
    expect(view.from).toBe("2026-12-01T00:00:00Z");
    expect(view.byMode.map((item) => usageModeWords(item.mode))).toEqual(["Trouve-moi ça", "Indexation du catalogue"]);
    expect(view.byModel.map((item) => [item.role, item.model])).toEqual([
      ["language", "@cf/ibm-granite/granite-4.0-h-micro"],
      ["embedding", "@cf/google/embeddinggemma-2"],
      ["speech", "@cf/openai/whisper-large-v3-turbo"],
    ]);
    expect(view.total.requests).toBe(1355);
    expect(view.testAdapter?.requests).toBe(40);
    // The rows, which the tables already count, stay on Studio's server (T9).
    expect(Object.keys(view).sort()).toEqual([
      "byMode",
      "byModel",
      "from",
      "period",
      "serverTime",
      "testAdapter",
      "to",
      "total",
    ]);
    expect(usedAny(view)).toBe(true);
  });

  it("says each measure in its unit, what was used and its cost first", () => {
    const view = picked(pickUsage(usage(), "this_month"));
    const words = (figures: Parameters<typeof measureWords>[1]) =>
      MEASURES.map((measure) => measureWords(measure, figures));
    expect(words(view.total)).toEqual([
      `1${NNBSP}355`,
      `0,03${NBSP}$${NBSP}US`,
      "6",
      "2",
      `900${NBSP}ms`,
      `2,5${NBSP}s`,
      `23,64${NNBSP}%`,
      `252${NNBSP}100`,
      `49${NNBSP}600`,
      `41${NBSP}min`,
    ]);
    expect(words(present(view.byModel[2]))).toEqual([
      "82",
      `0,02${NBSP}$${NBSP}US`,
      "0",
      "0",
      `1,8${NBSP}s`,
      `4,1${NBSP}s`,
      "Sans objet",
      "0",
      "0",
      `41${NBSP}min`,
    ]);
    // The test adapter's figures carry no share: its answers from the cache are counted instead.
    const test = present(view.testAdapter);
    expect(measureWords("cache", { ...test, cacheHits: 1240 })).toBe(`1${NNBSP}240`);
    expect(measureWords("cost", test)).toBe(`0,00${NBSP}$${NBSP}US`);
    expect(measureWords("latencyMedian", { ...test, latencyMedianMs: null })).toBe("Non mesuré");
  });

  it("writes a share exactly, in hundredths of a percent", () => {
    expect(shareWords(2364)).toBe(`23,64${NNBSP}%`);
    expect(shareWords(4800)).toBe(`48${NNBSP}%`);
    expect(shareWords(2350)).toBe(`23,5${NNBSP}%`);
    expect(shareWords(0)).toBe(`0${NNBSP}%`);
    expect(shareWords(10_000)).toBe(`100${NNBSP}%`);
    expect(shareWords(null)).toBe("Sans objet");
    expect(() => shareWords(10_001)).toThrow(RangeError);
  });

  it("names the period's days, its end excluded", () => {
    expect(periodDays("2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z")).toBe(`Du 1er au 30${NBSP}novembre${NBSP}2026`);
    expect(periodDays("2026-12-01T00:00:00Z", "2026-12-02T08:40:00Z")).toBe(`Du 1er au 2${NBSP}décembre${NBSP}2026`);
    expect(periodDays("2026-11-26T00:00:00Z", "2026-12-02T08:40:00Z")).toBe(
      `Du 26${NBSP}novembre au 2${NBSP}décembre${NBSP}2026`,
    );
    expect(periodDays("2026-12-27T00:00:00Z", "2027-01-02T10:00:00Z")).toBe(
      `Du 27${NBSP}décembre${NBSP}2026 au 2${NBSP}janvier${NBSP}2027`,
    );
    expect(periodDays("2026-12-02T00:00:00Z", "2026-12-02T08:40:00Z")).toBe(`2${NBSP}décembre${NBSP}2026`);
    // Today at its first instant: the one day, never the day before.
    expect(periodDays("2026-12-02T00:00:00Z", "2026-12-02T00:00:00Z")).toBe(`2${NBSP}décembre${NBSP}2026`);
  });

  it("tells a period with nothing from one with the test adapter alone", () => {
    expect(usedAny(picked(pickUsage(contractExample("getStudioAiUsage", "empty"), "today")))).toBe(false);
    const november = picked(pickUsage(contractExample("getStudioAiUsage", "last_month"), "last_month"));
    expect(usedAny(november)).toBe(true);
    expect(november.total.requests).toBe(0);
    expect(november.testAdapter?.requests).toBe(12);
  });

  it("refuses an answer for another period than the page asked", () => {
    expect(pickUsage(usage(), "last_month")).toBeNull();
    expect(pickUsage(usage(), "today")).toBeNull();
  });

  it("compares the period's ends as instants, milliseconds included", () => {
    const start = "2026-12-01T00:00:00Z";
    expect(pickUsage({ ...usage(), from: start, to: "2026-12-01T00:00:00.250Z" }, "this_month")).not.toBeNull();
    expect(pickUsage({ ...usage(), from: "2026-12-01T00:00:00.250Z", to: start }, "this_month")).toBeNull();
  });

  it("orders modes and models as the contract does, whatever order they came in", () => {
    const answer = usage();
    const modes = [...(answer["by_mode"] as unknown[])].reverse();
    const models = [...(answer["by_model"] as unknown[])].reverse();
    const view = picked(pickUsage({ ...answer, by_mode: modes, by_model: models }, "this_month"));
    expect(view.byMode.map((item) => item.mode)).toEqual(["individual_search", null]);
    expect(view.byModel.map((item) => item.role)).toEqual(["language", "embedding", "speech"]);
  });

  it("keeps a model with no call to measure, its latencies absent", () => {
    const view = picked(pickUsage(withItem("by_model", {}, ["latency_median_ms", "latency_p95_ms"]), "this_month"));
    expect(present(view.byModel[0]).latencyMedianMs).toBeNull();
    expect(measureWords("latencyP95", present(view.byModel[0]))).toBe("Non mesuré");
    // The contract's longest model name, and one longer.
    expect(pickUsage(withItem("by_model", { model: "m".repeat(120) }), "this_month")).not.toBeNull();
    expect(pickUsage(withItem("by_model", { model: "m".repeat(121) }), "this_month")).toBeNull();
  });

  it("refuses the test adapter at a cost or among the models, and a mode or a model counted twice", () => {
    const answer = usage();
    const test = answer["test_adapter"] as Record<string, unknown>;
    expect(pickUsage({ ...answer, test_adapter: { ...test, cost_usd_micros: 1 } }, "this_month")).toBeNull();
    expect(pickUsage(withItem("by_model", { provider: "fake", model: "fake" }), "this_month")).toBeNull();
    const modes = answer["by_mode"] as unknown[];
    const models = answer["by_model"] as unknown[];
    expect(pickUsage({ ...answer, by_mode: [...modes, modes[0]] }, "this_month")).toBeNull();
    expect(pickUsage({ ...answer, by_model: [...models, models[0]] }, "this_month")).toBeNull();
    // The test adapter is absent when unused, never null.
    expect(pickUsage({ ...answer, test_adapter: null }, "this_month")).toBeNull();
    // Calls counted with no mode or model to show them by.
    expect(pickUsage({ ...answer, by_mode: [] }, "this_month")).toBeNull();
    expect(pickUsage({ ...answer, by_model: [] }, "this_month")).toBeNull();
  });

  it("names Le Prix du Jour's guidance, after Trouve-moi ça's, once the API counts it (ai §3, §8.1)", () => {
    const answer = usage();
    // Whether the contract's example counts it, or a Plan d'offre's conditions, yet or not.
    const modes = (answer["by_mode"] as readonly Record<string, unknown>[]).filter(
      (row) => row["mode"] !== "daily_price_search" && row["mode"] !== "merchant_offering_plan_creation",
    );
    const daily = { ...modes[0], mode: "daily_price_search" };
    const view = picked(pickUsage({ ...answer, by_mode: [daily, ...modes] }, "this_month"));
    expect(view.byMode.map((item) => usageModeWords(item.mode))).toEqual([
      "Trouve-moi ça",
      "Le Prix du Jour",
      "Indexation du catalogue",
    ]);
  });

  it("names the conditions of a Plan d'offre, before the indexing, once the API counts them (ai §3, §10.1)", () => {
    const answer = usage();
    const mode = "merchant_offering_plan_creation";
    const modes = (answer["by_mode"] as readonly Record<string, unknown>[]).filter((row) => row["mode"] !== mode);
    const view = picked(pickUsage({ ...answer, by_mode: [{ ...modes[0], mode }, ...modes] }, "this_month"));
    expect(view.byMode.map((item) => usageModeWords(item.mode)).slice(-2)).toEqual([
      "Conditions d’un Plan d’offre",
      "Indexation du catalogue",
    ]);
  });

  it("refuses a field the contract doesn't allow", () => {
    const changes: readonly (readonly ["by_mode" | "by_model", Record<string, unknown>])[] = [
      ["by_mode", { mode: "group_buy" }],
      ["by_mode", { mode: null }],
      ["by_model", { role: "vision" }],
      ["by_model", { provider: "openai" }],
      ["by_model", { model: "" }],
      ["by_mode", { requests: -1 }],
      ["by_mode", { input_tokens: 1.5 }],
      ["by_model", { output_tokens: "10" }],
      ["by_model", { audio_seconds: null }],
      ["by_mode", { cache_hits: Number.MAX_SAFE_INTEGER + 1 }],
      ["by_mode", { errors: -2 }],
      ["by_model", { policy_rejects: 0.1 }],
      ["by_mode", { latency_median_ms: -1 }],
      ["by_model", { latency_p95_ms: "2400" }],
      ["by_mode", { cost_usd_micros: 9.5 }],
      ["by_mode", { cache_share_basis_points: 10_001 }],
      ["by_model", { cache_share_basis_points: -1 }],
    ];
    for (const [list, change] of changes) {
      expect(pickUsage(withItem(list, change), "this_month"), JSON.stringify(change)).toBeNull();
    }
    expect(pickUsage(withItem("by_mode", {}, ["requests"]), "this_month")).toBeNull();
    // Studio reads a model's name as the API's examples write one, printable with no space (the api
    // lane is asked to say so in the contract's `modelName`).
    expect(pickUsage(withItem("by_model", { model: "two words" }), "this_month")).toBeNull();
    const total = usage()["total"] as Record<string, unknown>;
    expect(pickUsage({ ...usage(), total: undefined }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), total: { ...total, cache_share_basis_points: 1.5 } }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), by_model: "none" }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), from: "1 December" }, "this_month")).toBeNull();
    // An impossible time would make the page's dates throw: refused, never shown.
    expect(pickUsage({ ...usage(), from: "2026-02-30T00:00:00Z" }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), to: "2026-12-02T24:00:00Z" }, "this_month")).toBeNull();
    // A period ending before it starts.
    expect(pickUsage({ ...usage(), to: "2026-11-30T00:00:00Z" }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), server_time: "2026-12-02T08:40:00.1234Z" }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), server_time: undefined }, "this_month")).toBeNull();
    expect(pickUsage(null, "this_month")).toBeNull();
  });

  it("keeps no field it doesn't read (T9)", () => {
    const planted = { query: "PLANTED frigo", buyer: "PLANTED" };
    const answer = withItem("by_mode", planted);
    const view = picked(
      pickUsage(
        {
          ...answer,
          ...planted,
          total: { ...(answer["total"] as object), ...planted },
          test_adapter: { ...(answer["test_adapter"] as object), ...planted },
          rows: [{ ...planted }],
        },
        "this_month",
      ),
    );
    expect(JSON.stringify(view)).not.toContain("PLANTED");
  });
});

describe("Recherches sans résultat (listStudioUnmetSearches)", () => {
  it("keeps the contract's page in the API's order", () => {
    const page = picked(pickUnmetPage(unmet("month")));
    expect(
      page.items.map((item) => [item.category?.name ?? null, item.term, item.searches, item.lastSearchedOn]),
    ).toEqual([
      ["Électroménager", "ventilateur sur pied", 7, "2026-12-01"],
      ["Électronique", "chargeur rapide", 4, "2026-12-01"],
    ]);
    expect(page.next).toBeNull();
    expect(picked(pickUnmetPage(unmet("empty"))).items).toEqual([]);
  });

  it("opens the editor on a new family in the search's category, or on the choice of one", () => {
    const first = present(picked(pickUnmetPage(unmet("month"))).items[0]);
    expect(editorHref(first)).toBe(`/catalogue/produits/nouveau?categorie=${present(first.category).id}`);
    expect(editorHref({ ...first, category: null })).toBe("/catalogue/produits/nouveau");
  });

  it("follows the API's cursor, opaque to Studio", () => {
    const page = picked(pickUnmetPage({ ...unmet("month"), next_cursor: "c2/+=" }));
    expect(page.next).toBe("c2/+=");
    expect(unmetHref(page.next)).toBe("/catalogue/recherches-sans-resultat?curseur=c2%2F%2B%3D");
    expect(unmetHref()).toBe("/catalogue/recherches-sans-resultat");
    expect(unmetPath("c2/+=")).toBe("/v1/studio/ai/unmet-searches?cursor=c2%2F%2B%3D");
    expect(unmetPath(null)).toBe("/v1/studio/ai/unmet-searches");
    expect(cursorOf("c2")).toBe("c2");
    expect(cursorOf("")).toBeNull();
    expect(cursorOf("x".repeat(513))).toBeNull();
    expect(cursorOf(["a", "b"])).toBeNull();
  });

  it("refuses a field the contract doesn't allow, and keeps none it doesn't read (T9)", () => {
    const item = (unmet("month")["items"] as Record<string, unknown>[])[0] as Record<string, unknown>;
    const page = (change: Record<string, unknown>) => ({ ...unmet("month"), items: [{ ...item, ...change }] });
    for (const change of [
      { term: "" },
      { term: "   " },
      { term: "x".repeat(81) },
      { term: 7 },
      { searches: -1 },
      { searches: 2.5 },
      { last_searched_on: "2026-12-01T10:00:00Z" },
      { last_searched_on: "2026-02-30" },
      { category: { id: "bad id", name: "Électroménager" } },
      { category: { id: "cat_x", name: "" } },
      { category: null },
      // FQ94: no digit or anything like a contact detail in a term, checked again in Studio (T13, T68).
      { term: "frigo 70 12 34 56" },
      { term: "frigo ٧٠" },
      { term: "ventilo chez ami@exemple.bf" },
      { term: "pagne https:exemple" },
      { term: "pagne www.exemple" },
      { term: "frigo\u202Eeugav" },
      { term: "frigo\u0007" },
      { term: "fri\u200Bgo" },
    ]) {
      expect(pickUnmetPage(page(change)), JSON.stringify(change)).toBeNull();
    }
    // The same term twice in one category: refused; in two categories, two rows.
    expect(pickUnmetPage({ ...unmet("month"), items: [item, item] })).toBeNull();
    const elsewhere = { ...item, category: { id: "cat_ventilateurs", name: "Ventilateurs" } };
    expect(picked(pickUnmetPage({ ...unmet("month"), items: [item, elsewhere] })).items).toHaveLength(2);
    // French words, apostrophes and accents pass.
    expect(pickUnmetPage(page({ term: "pagne wax d’Abidjan, façon « hollandais »" }))).not.toBeNull();
    expect(pickUnmetPage({ ...unmet("month"), next_cursor: "" })).toBeNull();
    expect(pickUnmetPage({ ...unmet("month"), server_time: "now" })).toBeNull();
    const kept = picked(pickUnmetPage(page({ accounts: ["PLANTED"], text: "PLANTED 70 12 34 56", zone: "PLANTED" })));
    expect(JSON.stringify(kept)).not.toContain("PLANTED");
  });
});

describe("Catalogue et demande (getStudioCatalogMeasures)", () => {
  it("keeps the API's counts as they are", () => {
    const view = picked(pickMeasures(measures(), "this_month"));
    expect(view).toEqual({
      period: "this_month",
      publishedEntries: 33,
      registeredEntries: 21,
      selectionSessions: 40,
      selectionCompleted: 29,
      unmetSearches: 18,
      submissionsOpen: 2,
      oldestSubmissionAt: "2026-11-29T10:00:00Z",
      duplicatesMerged: 1,
      irrelevantReports: 1,
      eligibilityDenials: 3,
      serverTime: measures()["server_time"],
    });
  });

  it("names the oldest submission only while one waits", () => {
    expect(picked(pickMeasures({ ...measures(), submissions_open: 0 }, "this_month")).oldestSubmissionAt).toBeNull();
    const none = Object.fromEntries(
      Object.entries({ ...measures(), submissions_open: 0 }).filter(([key]) => key !== "oldest_submission_at"),
    );
    expect(picked(pickMeasures(none, "this_month")).oldestSubmissionAt).toBeNull();
  });

  it("keeps the submissions waiting without their oldest when the API gives none", () => {
    const answer = Object.fromEntries(Object.entries(measures()).filter(([key]) => key !== "oldest_submission_at"));
    const view = picked(pickMeasures(answer, "this_month"));
    expect(view.submissionsOpen).toBe(2);
    expect(view.oldestSubmissionAt).toBeNull();
  });

  it("refuses another period than asked, and a field the contract doesn't allow", () => {
    expect(pickMeasures(measures(), "last_7_days")).toBeNull();
    // More sessions completed than started can't be counted.
    expect(pickMeasures({ ...measures(), selection_completed: 41 }, "this_month")).toBeNull();
    expect(pickMeasures({ ...measures(), selection_completed: 40 }, "this_month")).not.toBeNull();
    for (const change of [
      { published_entries: -1 },
      { registered_entries: 1.5 },
      { selection_sessions: "40" },
      { selection_completed: null },
      { unmet_searches: undefined },
      { submissions_open: -3 },
      { oldest_submission_at: "hier" },
      { oldest_submission_at: "2026-11-31T10:00:00Z" },
      { duplicates_merged: 0.5 },
      { irrelevant_reports: -1 },
      { eligibility_denials: Number.NaN },
      { server_time: "now" },
    ]) {
      expect(pickMeasures({ ...measures(), ...change }, "this_month"), JSON.stringify(change)).toBeNull();
    }
    const kept = picked(pickMeasures({ ...measures(), requests: ["PLANTED"] }, "this_month"));
    expect(JSON.stringify(kept)).not.toContain("PLANTED");
  });
});
