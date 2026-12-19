// S13's pages under Marchés: the units in French and exactly, the contract's examples picked field by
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
  usageMeasures,
  usageTitle,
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

const firstRow = () => (usage()["rows"] as Record<string, unknown>[])[0] as Record<string, unknown>;
const withRow = (change: Record<string, unknown>, drop: readonly string[] = []) => {
  const row = Object.fromEntries(Object.entries({ ...firstRow(), ...change }).filter(([key]) => !drop.includes(key)));
  return { ...usage(), rows: [row] };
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
    expect(durationWords(75)).toBe(`1${NBSP}min 15${NBSP}s`);
    expect(durationWords(60_059)).toBe(`1${NNBSP}000${NBSP}min 59${NBSP}s`);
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
  it("keeps the contract's example row by row, the test adapter's last, and sums nothing", () => {
    const view = picked(pickUsage(usage(), "this_month"));
    expect(view.period).toBe("this_month");
    expect(view.from).toBe("2026-12-01T00:00:00Z");
    expect(view.testOnly).toBe(false);
    expect(view.rows.map((row) => [usageTitle(row), row.provider])).toEqual([
      ["Trouve-moi ça · Compréhension", "cloudflare_workers_ai"],
      ["Trouve-moi ça · Transcription vocale", "cloudflare_workers_ai"],
      ["Indexation du catalogue · Recherche sémantique", "cloudflare_workers_ai"],
      ["Recherche dans Mes produits · Compréhension", "fake"],
    ]);
    // The view holds the API's rows and nothing Studio worked out: no total, no share.
    expect(Object.keys(view).sort()).toEqual(["from", "period", "rows", "serverTime", "testOnly", "to"]);
  });

  it("lists a row's measures in the card's order, each in its unit", () => {
    const view = picked(pickUsage(usage(), "this_month"));
    const speech = present(view.rows[1]);
    expect(usageMeasures(speech).map(({ label, value }) => [label, value])).toEqual([
      ["usage.ai.requests", "82"],
      ["usage.ai.inputTokens", "0"],
      ["usage.ai.outputTokens", "0"],
      ["usage.ai.audio", `41${NBSP}min`],
      ["usage.ai.cacheHits", "0"],
      ["usage.ai.latencyMedian", `1,8${NBSP}s`],
      ["usage.ai.latencyP95", `4,1${NBSP}s`],
      ["usage.ai.errors", "0"],
      ["usage.ai.policyRejects", "0"],
      ["usage.ai.cost", `0,02${NBSP}$${NBSP}US`],
    ]);
    const fake = present(view.rows[3]);
    expect(fake.latencyMedianMs).toBeNull();
    expect(usageMeasures(fake).find(({ label }) => label === "usage.ai.latencyMedian")?.value).toBe("Non mesurée");
  });

  it("says when every row is the test adapter's", () => {
    const answer = usage();
    const rows = (answer["rows"] as Record<string, unknown>[]).filter((row) => row["provider"] === "fake");
    expect(picked(pickUsage({ ...answer, rows }, "this_month")).testOnly).toBe(true);
    expect(picked(pickUsage({ ...answer, rows: [] }, "this_month")).testOnly).toBe(false);
  });

  it("refuses an answer for another period than the page asked", () => {
    expect(pickUsage(usage(), "last_month")).toBeNull();
    expect(pickUsage(usage(), "today")).toBeNull();
  });

  it("refuses the test adapter at a cost, and a row counted twice", () => {
    expect(pickUsage(withRow({ provider: "fake", model: "fake", cost_usd_micros: 1 }), "this_month")).toBeNull();
    expect(pickUsage(withRow({ provider: "fake", model: "fake", cost_usd_micros: 0 }), "this_month")).not.toBeNull();
    const answer = usage();
    const rows = answer["rows"] as unknown[];
    expect(pickUsage({ ...answer, rows: [...rows, rows[0]] }, "this_month")).toBeNull();
  });

  it("refuses a field the contract doesn't allow", () => {
    for (const change of [
      { mode: "group_buy" },
      { mode: null },
      { role: "vision" },
      { provider: "openai" },
      { model: "two words" },
      { model: "" },
      { requests: -1 },
      { input_tokens: 1.5 },
      { output_tokens: "10" },
      { audio_seconds: null },
      { cache_hits: Number.MAX_SAFE_INTEGER + 1 },
      { errors: -2 },
      { policy_rejects: 0.1 },
      { latency_median_ms: -1 },
      { latency_p95_ms: "2400" },
      { cost_usd_micros: 9.5 },
    ]) {
      expect(pickUsage(withRow(change), "this_month"), JSON.stringify(change)).toBeNull();
    }
    expect(pickUsage(withRow({}, ["requests"]), "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), from: "1 December" }, "this_month")).toBeNull();
    // An impossible time would make the page's dates throw: refused, never shown.
    expect(pickUsage({ ...usage(), from: "2026-02-30T00:00:00Z" }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), to: "2026-12-02T24:00:00Z" }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), server_time: "2026-12-02T08:40:00.1234Z" }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), server_time: undefined }, "this_month")).toBeNull();
    expect(pickUsage({ ...usage(), rows: "none" }, "this_month")).toBeNull();
    expect(pickUsage(null, "this_month")).toBeNull();
  });

  it("keeps no field it doesn't read (T9)", () => {
    const view = picked(pickUsage(withRow({ query: "PLANTED frigo", buyer: "PLANTED" }), "this_month"));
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
      ["Électronique", "chargeur rapide", 4, "2026-11-30"],
    ]);
    expect(page.next).toBeNull();
    expect(picked(pickUnmetPage(unmet("empty"))).items).toEqual([]);
  });

  it("opens the editor on a new family in the search's category, or on the choice of one", () => {
    const first = present(picked(pickUnmetPage(unmet("month"))).items[0]);
    expect(editorHref(first)).toBe(`/catalogue/produits/nouvelle-famille?categorie=${present(first.category).id}`);
    expect(editorHref({ ...first, category: null })).toBe("/catalogue/produits/nouvelle-famille");
  });

  it("follows the API's cursor, opaque to Studio", () => {
    const page = picked(pickUnmetPage({ ...unmet("month"), next_cursor: "c2/+=" }));
    expect(page.next).toBe("c2/+=");
    expect(unmetHref(page.next)).toBe("/marches/recherches-sans-resultat?curseur=c2%2F%2B%3D");
    expect(unmetHref()).toBe("/marches/recherches-sans-resultat");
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
