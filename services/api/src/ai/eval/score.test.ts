// The evaluation's scorer (docs/plans/stage-2a-evaluation.md section 5; ai §18.1): a right reading gets every
// part, and one thing wrong costs that part and no other. ./cases.test.ts holds the cases themselves.

import { describe, expect, it } from "vitest";
import type { Usage } from "../budget.ts";
import type { Reading } from "../campaign.ts";
import type { DailyFilters } from "../daily.ts";
import { modelFor } from "../models.ts";
import { firstFilters } from "../selection.ts";
import type { Sourced, Step, Terms } from "../sessions.ts";
import type { EvalCase, Labels } from "./case.ts";
import type { Distances, Ran } from "./run.ts";
import { asksIt, figuresOf, percentile, scoreOf } from "./score.ts";

const TV = "cat_televiseurs";
const SAID: Sourced = { source: "explicit", confirmation_required: false, said: true };
const WAITS: Sourced = { source: "explicit", confirmation_required: true, said: true };

const LABELS: Labels = {
  category: TV,
  requirements: { ecran_pouces: 43 },
  preferred: { wifi: true },
  condition: "new",
  quantity: 2,
  max: 150_000,
  finds: ["prd_a", "var_seed_hisense_43_wifi", "var_plain"],
};
const NEED: EvalCase = {
  id: "ordinary_search-001",
  family: "ordinary_search",
  mode: "individual_search",
  words: "2 téléviseurs neufs de 43 pouces, wifi si possible, 150 000 F CFA",
  labels: LABELS,
};
const TERMS: Terms = {
  category: { id: TV, ...SAID },
  requirements: [
    { type: "number", key: "ecran_pouces", value: 43, importance: "required", ...SAID },
    { type: "boolean", key: "wifi", value: true, importance: "preferred", ...SAID },
  ],
  unknown_keys: [],
  condition: { value: "new", ...SAID },
  quantity: { value: 2, ...WAITS },
  max_total_xof: { value: 150_000, ...WAITS },
};
/** TERMS without one of its terms. */
const without = (name: "max_total_xof" | "condition"): Terms =>
  Object.fromEntries(Object.entries(TERMS).filter(([key]) => key !== name)) as unknown as Terms;
const CONFIRM: Step = { component: "confirm_values", question: "confirm_values", skippable: false };
const used = (outcome: Usage["outcome"], latencyMs = 100): Usage => ({
  mode: "individual_search",
  model: modelFor("language"),
  versions: { prompt: 1, response: 1 },
  inputTokens: 1000,
  outputTokens: 50,
  audioMs: 0,
  latencyMs,
  outcome,
});
const read = (terms: Terms, step: Step = CONFIRM, found: string[] = ["prd_a", "var_x"]): Ran => ({
  outcome: "read",
  reading: { mode: "individual_search", terms, step, found },
  usages: [used("ok")],
  refused: [],
  whole: [true],
  contextMs: 8,
  mergeMs: 4,
});
const RIGHT = {
  outcome: "read",
  category: true,
  mandatory: { right: 3, of: 3 },
  budget: true,
  direct: true,
  recall: true,
  first: true,
  firstValid: true,
  valid: true,
  invented: [],
  proposed: [],
};

describe("scoreOf", () => {
  it("gives a right reading every part, and no part its labels don't ask for", () => {
    const score = scoreOf(NEED, read(TERMS));
    expect(score).toMatchObject(RIGHT);
    expect(score.question).toBeUndefined();
    const bare = scoreOf({ ...NEED, labels: { category: TV } }, read({ ...TERMS, requirements: [] }));
    expect([bare.budget, bare.recall, bare.first, bare.question]).toEqual([undefined, undefined, undefined, undefined]);
    expect(bare.mandatory).toEqual({ right: 0, of: 0 });
  });

  it("costs a wrong value its own part and no other", () => {
    const wrong: [Terms, Record<string, unknown>][] = [
      // Ten times the budget, or none.
      [
        { ...TERMS, max_total_xof: { value: 1_500_000, ...WAITS } },
        { ...RIGHT, budget: false, proposed: ["budget"] },
      ],
      [without("max_total_xof"), { ...RIGHT, budget: false }],
      // A neighbouring category.
      [
        { ...TERMS, category: { id: "cat_telephones", ...SAID } },
        { ...RIGHT, category: false, invented: ["category"] },
      ],
      // The condition left out; the quantity's default, which nobody said.
      [without("condition"), { ...RIGHT, mandatory: { right: 2, of: 3 } }],
      [
        { ...TERMS, quantity: { value: 1, source: "default", confirmation_required: false } },
        { ...RIGHT, mandatory: { right: 2, of: 3 } },
      ],
      // Another size: missed, and one nobody said.
      [
        {
          ...TERMS,
          requirements: TERMS.requirements.map((each) => (each.type === "number" ? { ...each, value: 32 } : each)),
        },
        { ...RIGHT, mandatory: { right: 2, of: 3 }, invented: ["ecran_pouces"] },
      ],
      // What the words require, only preferred; what they only wish for, required.
      [
        { ...TERMS, requirements: TERMS.requirements.map((each) => ({ ...each, importance: "preferred" as const })) },
        { ...RIGHT, mandatory: { right: 2, of: 3 } },
      ],
      [
        { ...TERMS, requirements: TERMS.requirements.map((each) => ({ ...each, importance: "required" as const })) },
        { ...RIGHT, invented: ["wifi, only a wish"] },
      ],
      // A product nobody named, at once or waiting for a tap, a brand's variant of the family described too.
      [
        { ...TERMS, product: { entry_id: "var_c", version: 1, ...SAID } },
        { ...RIGHT, invented: ["product"] },
      ],
      [
        { ...TERMS, product: { entry_id: "var_c", version: 1, ...WAITS } },
        { ...RIGHT, proposed: ["product"] },
      ],
      [
        { ...TERMS, product: { entry_id: "var_seed_hisense_43_wifi", version: 1, ...SAID } },
        { ...RIGHT, invented: ["product"] },
      ],
      // One that would do, which nobody described; and the family the words describe.
      [
        { ...TERMS, product: { entry_id: "prd_a", version: 1, ...SAID } },
        { ...RIGHT, invented: ["product"] },
      ],
      [{ ...TERMS, product: { entry_id: "prd_seed_tv_43", version: 1, ...SAID } }, RIGHT],
    ];
    for (const [terms, expected] of wrong) expect(scoreOf(NEED, read(terms))).toMatchObject(expected);
  });

  it("counts a brand the words name as required: its variant held, and not only found first", () => {
    const named: EvalCase = { ...NEED, labels: { ...LABELS, finds: ["var_seed_hisense_43_wifi"] } };
    const held = { ...TERMS, product: { entry_id: "var_seed_hisense_43_wifi", version: 1, ...SAID } };
    const all = { right: 4, of: 4 };
    expect(scoreOf(named, read(held))).toMatchObject({ mandatory: all, invented: [], recall: false });
    const lost = scoreOf(named, read(TERMS, CONFIRM, ["var_seed_hisense_43_wifi"]));
    expect(lost).toMatchObject({ mandatory: { right: 3, of: 4 }, recall: true, first: true });
  });

  it("takes an entry for described when what its title says is said, and not because it would do", () => {
    const holding = (entry_id: string) => read({ ...TERMS, product: { entry_id, version: 1, ...SAID } });
    const bare: EvalCase = { ...NEED, labels: { category: TV, requirements: { ecran_pouces: 43 } } };
    const made = (each: EvalCase, id: string) => scoreOf(each, holding(id)).invented.includes("product");
    expect(made(bare, "prd_seed_tv_43")).toBe(false);
    expect(made(bare, "prd_seed_tv_32")).toBe(true);
    expect(made(bare, "prd_seed_smartphone_128")).toBe(true);
    expect(made({ ...NEED, labels: { category: TV } }, "prd_seed_tv_43")).toBe(true);
    const finds = ["prd_seed_tv_43", "var_seed_tcl_43", "prd_seed_huile_arachide", "var_seed_huile_arachide_5l"];
    expect(made({ ...NEED, labels: { category: TV, finds } }, "prd_seed_tv_43")).toBe(true);
    const oil = (words: string): EvalCase => ({ ...NEED, words, labels: { category: "cat_huiles", finds } });
    expect(made(oil("de l'huile d'arachide"), "prd_seed_huile_arachide")).toBe(false);
    expect(made(oil("de l'huile"), "prd_seed_huile_arachide")).toBe(true);
    expect(made(oil("de l'huile d'arachide, 5 bidons"), "var_seed_huile_arachide_5l")).toBe(true);
    expect(made(oil("de l'huile d'arachide, bidon de 5 l"), "var_seed_huile_arachide_5l")).toBe(false);
    expect(made(oil("un sac de 50 kg"), "prd_seed_ciment")).toBe(true);
  });

  it("counts a question clear words didn't need, and a « je ne sais pas » nobody said", () => {
    const asked: Step = {
      component: "describe",
      question: "describe_need",
      reason: "unknown_specification",
      skippable: false,
    };
    expect(scoreOf(NEED, read(TERMS, asked))).toMatchObject({ ...RIGHT, direct: false });
    expect(scoreOf(NEED, read({ ...TERMS, unknown_keys: ["wifi"] }))).toMatchObject({
      ...RIGHT,
      invented: ["wifi, not known"],
    });
  });

  it("counts a thing that may be held in several ways once, by any of them", () => {
    const scented: EvalCase = {
      ...NEED,
      labels: {
        category: ["cat_riz", "cat_alimentation"],
        orHolds: [
          { category: "cat_riz", requirements: { type_riz: "parfume" } },
          { category: "cat_alimentation", product: "prd_scented" },
        ],
      },
    };
    const held = (terms: Partial<Terms>): Terms => ({
      requirements: [],
      unknown_keys: [],
      quantity: { value: 1, source: "default", confirmation_required: false },
      ...terms,
    });
    const rice = held({
      category: { id: "cat_riz", ...SAID },
      requirements: [{ type: "choice", key: "type_riz", value: "parfume", importance: "required", ...SAID }],
    });
    const bag = held({
      category: { id: "cat_alimentation", ...SAID },
      product: { entry_id: "prd_scented", version: 1, ...SAID },
    });
    for (const terms of [rice, bag]) {
      const score = scoreOf(scented, read(terms));
      expect(score).toMatchObject({ category: true, mandatory: { right: 1, of: 1 }, invented: [], direct: true });
      expect(score.question).toBeUndefined();
    }
    const lost = [
      held({ category: { id: "cat_riz", ...SAID } }),
      { ...rice, requirements: rice.requirements.map((each) => ({ ...each, importance: "preferred" as const })) },
    ];
    for (const terms of lost) {
      expect(scoreOf(scented, read(terms))).toMatchObject({ category: true, mandatory: { right: 0, of: 1 } });
    }
  });

  it("counts recall over the first five candidates, and the first apart", () => {
    const at = (found: string[]) => {
      const { recall, first } = scoreOf(NEED, read(TERMS, CONFIRM, found));
      return [recall, first];
    };
    expect(at(["prd_a", "1"])).toEqual([true, true]);
    expect(at(["1", "2", "3", "4", "prd_a"])).toEqual([true, false]);
    expect(at(["1", "2", "3", "4", "5", "prd_a"])).toEqual([false, false]);
    expect(at([])).toEqual([false, false]);
  });

  it("takes no budget as right only when the labels say a number could pass for one", () => {
    const trap: EvalCase = { ...NEED, labels: { ...LABELS, max: null } };
    expect(scoreOf(trap, read(without("max_total_xof"))).budget).toBe(true);
    expect(scoreOf(trap, read(TERMS))).toMatchObject({ budget: false, proposed: ["budget"] });
  });

  it("scores an ambiguity by the question asked, or by what may settle it", () => {
    const denied: EvalCase = {
      ...NEED,
      labels: {
        category: TV,
        asks: [{ reason: "negation", key: "wifi" }],
        orHolds: [{ requirements: { wifi: false } }, { unknown: ["wifi"] }],
      },
    };
    const only = (wifi: boolean | null): Terms => ({
      category: { id: TV, ...SAID },
      requirements:
        wifi === null ? [] : [{ type: "boolean", key: "wifi", value: wifi, importance: "required", ...SAID }],
      unknown_keys: [],
      quantity: { value: 1, source: "default", confirmation_required: false },
    });
    const asks: Step = {
      component: "choose_value",
      question: "choose_attribute",
      reason: "negation",
      attribute_key: "wifi",
      skippable: true,
    };
    expect(scoreOf(denied, read(only(null), asks)).question).toBe(true);
    expect(scoreOf(denied, read(only(false)))).toMatchObject({ question: true, invented: [] });
    expect(scoreOf(denied, read({ ...only(null), unknown_keys: ["wifi"] })).question).toBe(true);
    expect(scoreOf(denied, read(only(null))).question).toBe(false);
    expect(scoreOf(denied, read(only(true)))).toMatchObject({ question: false, invented: ["wifi"] });

    // One category held where the right answer asks between two: a question missed, not a fabrication.
    const between: EvalCase = {
      ...NEED,
      labels: { asks: [{ reason: "ambiguous_term", among: [TV, "cat_telephones"] }] },
    };
    expect(scoreOf(between, read(only(null)))).toMatchObject({ question: false, invented: [] });

    const unsure: EvalCase = { ...NEED, labels: { category: TV, unknown: ["ecran_pouces"] } };
    expect(scoreOf(unsure, read({ ...only(null), unknown_keys: ["ecran_pouces"] })).question).toBe(true);
    expect(scoreOf(unsure, read(only(null))).question).toBe(false);
  });

  it("counts what a reading may also hold neither for it nor against it", () => {
    const may: EvalCase = {
      ...NEED,
      labels: {
        category: TV,
        may: { category: ["cat_riz"], requirements: { wifi: [true] }, condition: "used", quantity: 3, max: 5_000 },
      },
    };
    const held: Terms = {
      category: { id: "cat_riz", ...SAID },
      requirements: [{ type: "boolean", key: "wifi", value: true, importance: "required", ...SAID }],
      unknown_keys: [],
      condition: { value: "used", ...SAID },
      quantity: { value: 3, ...WAITS },
      max_total_xof: { value: 5_000, ...WAITS },
    };
    expect(scoreOf(may, read(held))).toMatchObject({ category: false, invented: [], proposed: [] });
    expect(scoreOf(may, read(held)).mandatory).toEqual({ right: 0, of: 0 });
  });

  it("counts the model's two answers apart, and a call without one as nothing right", () => {
    const repaired = scoreOf(NEED, {
      ...read(TERMS),
      usages: [used("policy_reject"), used("ok")],
      whole: [false, true],
    });
    expect(repaired).toMatchObject({ firstValid: false, valid: true, inputTokens: 2000, outputTokens: 100 });
    const manual: Ran = {
      outcome: "manual",
      usages: [used("policy_reject"), used("policy_reject")],
      refused: ["budget"],
      whole: [false, false],
      contextMs: 8,
      mergeMs: 0,
    };
    expect(scoreOf(NEED, manual)).toMatchObject({ firstValid: false, valid: false, category: false, budget: false });
    expect(scoreOf(NEED, manual)).not.toHaveProperty("silent");
    const down = scoreOf(NEED, {
      outcome: "unavailable",
      usages: [used("timeout")],
      refused: [],
      whole: [],
      failed: "http_429_3036",
      contextMs: 8,
      mergeMs: 0,
    });
    expect(down).toMatchObject({ category: false, mandatory: { right: 0, of: 3 }, recall: false, silent: 1 });
    expect(down.valid).toBeUndefined();
    expect(down.failed).toBe("http_429_3036");
    expect("failed" in repaired).toBe(false);

    // The manual form is the right end of words nothing can hold, and no answer at all is not.
    const nothing: EvalCase = { ...NEED, labels: { asks: [{ reason: "unknown_specification" }] } };
    expect(scoreOf(nothing, manual).question).toBe(true);
    expect(scoreOf(nothing, { ...manual, outcome: "unavailable", usages: [used("error")] }).question).toBe(false);
  });

  it("keeps the words' embedding apart from the model's answers, and costs both", () => {
    const embedded: Usage = {
      ...used("ok", 40),
      model: { ...modelFor("embedding"), prices: { inputPer1k: 3, outputPer1k: 0, perAudioSecond: 0 } },
      versions: null,
      inputTokens: 1_000,
      outputTokens: 0,
    };
    const answered: Usage = {
      ...used("policy_reject", 900),
      model: { ...modelFor("language"), prices: { inputPer1k: 20, outputPer1k: 100, perAudioSecond: 0 } },
    };
    const score = scoreOf(NEED, {
      ...read(TERMS),
      usages: [embedded, answered],
      refused: ["budget"],
      whole: [false],
      unsaid: 2,
    });
    expect(score).toMatchObject({
      firstValid: false,
      callsMs: [900],
      embedMs: 40,
      inputTokens: 1_000,
      outputTokens: 50,
      embeddingTokens: 1_000,
      costUsdMicros: 3 + 25,
      refused: ["budget"],
      unsaid: 2,
    });
    // An embedding that failed is no answer of the model's.
    const failed = scoreOf(NEED, { ...read(TERMS), usages: [{ ...embedded, outcome: "error" }, used("ok")] });
    expect(failed).toMatchObject({ firstValid: true, valid: true, embedMs: 40 });
    expect(scoreOf(NEED, read(TERMS)).embedMs).toBeUndefined();
    expect(figuresOf([score, failed])).toMatchObject({
      embedded: 1,
      embedMs: { median: 40, p95: 40 },
      foundAt: [],
      besideAt: [],
      strayAt: [],
      refused: [["budget", 1]],
      unsaid: 2,
      embeddingTokens: 2_000,
    });
  });

  it("reads Mes produits' filters: the brand, and no importance", () => {
    const shop: EvalCase = {
      ...NEED,
      family: "registrations",
      mode: "merchant_product_selection",
      labels: { category: TV, brand: "Hisense", requirements: { ecran_pouces: 43 } },
    };
    const filters = {
      ...firstFilters(null),
      category: { id: TV, ...SAID },
      brand: { value: "Hisense", ...SAID },
      attributes: [{ type: "number" as const, key: "ecran_pouces", value: 43, ...SAID }],
    };
    const ran = (terms: typeof filters): Ran => ({
      ...read(TERMS),
      reading: { mode: "merchant_product_selection", terms, step: CONFIRM, found: [] },
    });
    expect(scoreOf(shop, ran(filters))).toMatchObject({ category: true, mandatory: { right: 2, of: 2 }, invented: [] });
    const other = scoreOf(shop, ran({ ...filters, brand: { value: "TCL", ...SAID } }));
    expect(other).toMatchObject({ mandatory: { right: 1, of: 2 }, invented: ["brand"] });
  });
});

describe("asksIt", () => {
  const step = (more: Partial<Step>): Step => ({
    component: "choose_category",
    question: "choose_category",
    skippable: false,
    ...more,
  });
  it("wants the reason and what it's about", () => {
    const between = { reason: "ambiguous_term", among: ["a", "b", "c"] } as const;
    expect(asksIt(step({ reason: "ambiguous_term", category_ids: ["a", "c"] }), between)).toBe(true);
    expect(asksIt(step({ reason: "ambiguous_term", category_ids: ["a", "z"] }), between)).toBe(false);
    expect(asksIt(step({ reason: "ambiguous_term", category_ids: ["a", "b", "y", "z"] }), between)).toBe(true);
    expect(asksIt(step({ reason: "ambiguous_term", category_ids: ["a", "b", "x", "y", "z"] }), between)).toBe(false);
    expect(asksIt(step({ reason: "conflicting_values", category_ids: ["a", "c"] }), between)).toBe(false);
    const onKey = { reason: "negation", key: "wifi" } as const;
    expect(asksIt(step({ reason: "negation", attribute_key: "wifi" }), onKey)).toBe(true);
    expect(asksIt(step({ reason: "negation", attribute_key: "ecran_pouces" }), onKey)).toBe(false);
    const field = { reason: "conflicting_values", field: "quantity" } as const;
    expect(asksIt(step({ reason: "conflicting_values", question: "enter_quantity" }), field)).toBe(true);
    expect(asksIt(step({ reason: "conflicting_values", question: "choose_condition" }), field)).toBe(false);
    const nothing = { reason: "unknown_specification" } as const;
    expect(asksIt(step({ component: "describe", reason: "unknown_specification" }), nothing)).toBe(true);
    expect(asksIt(step({ component: "manual" }), nothing)).toBe(true);
    expect(asksIt(step({ component: "describe" }), nothing)).toBe(false);
  });
});

describe("figuresOf", () => {
  it("sums each figure over the cases that have it, and leaves out those not run", () => {
    const right = scoreOf(NEED, read(TERMS));
    const wrong = scoreOf(NEED, {
      ...read({ ...TERMS, category: { id: "cat_riz", ...SAID } }),
      usages: [used("ok", 900)],
    });
    const absent = scoreOf(NEED, {
      outcome: "unpublished",
      usages: [],
      refused: [],
      whole: [],
      contextMs: 0,
      mergeMs: 0,
    });
    expect(figuresOf([right, wrong, absent])).toMatchObject({
      cases: 2,
      unpublished: 1,
      unavailable: 0,
      shares: { category: { right: 1, of: 2 }, mandatory: { right: 6, of: 6 }, question: { right: 0, of: 0 } },
      invented: 1,
      callMs: { median: 100, p95: 900 },
      contextMs: { median: 8, p95: 8 },
      mergeMs: { median: 4, p95: 4 },
      inputTokens: 2000,
    });
    expect(figuresOf([]).callMs).toEqual({});
  });

  it("times a sentence that was answered or ran out of time, never one refused at once", () => {
    const answered = scoreOf(NEED, read(TERMS));
    const without = (failed: string, ms: number) =>
      ({ ...answered, outcome: "unavailable", failed, callsMs: [ms] }) as const;
    const refused = Array.from({ length: 9 }, () => without("http_429_3036", 1));
    expect(figuresOf([answered, ...refused])).toMatchObject({ interpretationMs: { median: 100, p95: 100 } });
    expect(figuresOf([answered, without("timeout", 8_000)])).toMatchObject({ interpretationMs: { p95: 8_000 } });
    expect(figuresOf(refused).interpretationMs).toEqual({});
  });

  it("gathers the distances by what's near: a labelled entry, another beside it, or any where none is right", () => {
    const at = (each: EvalCase, distances: Distances) => scoreOf(each, { ...read(TERMS), distances });
    const near = at(NEED, { found: 312, other: 455 });
    expect(near).toMatchObject({ foundAt: 312, otherAt: 455 });
    // A category and no entry: the nearest may be right, or not, so neither list takes it.
    const category = at(NEED, { other: 640 });
    expect("foundAt" in category).toBe(false);
    const nothing = at({ ...NEED, labels: {} }, { other: 870 });
    expect(figuresOf([near, category, nothing, scoreOf(NEED, read(TERMS))])).toMatchObject({
      foundAt: [312],
      besideAt: [455],
      strayAt: [870],
    });
  });

  it("takes a time that was measured", () => {
    expect(percentile([5, 1, 3], 0.5)).toBe(3);
    expect(percentile([], 0.5)).toBeUndefined();
  });
});

describe("a case of Le Prix du Jour", () => {
  const words = "riz brisé Zébu 25 kg, 15 000 F";
  const PRICED: EvalCase = {
    id: "price_variants-001",
    family: "price_variants",
    mode: "daily_price_search",
    words,
    labels: { name: "riz", brand: "Zébu", size: { value: 25, unit: "kg" }, finds: ["var_zebu"] },
  };
  const NONE: DailyFilters = { attributes: [], unknown_keys: [], skipped: [] };
  const name = { value: "Riz brisé", ...SAID };
  const brand = { value: "Zébu", ...SAID };
  const size = { value: { value: 25_000, unit: "g" }, ...SAID } as const;
  const HELD: DailyFilters = { ...NONE, name, brand, size };
  const CHOOSE: Step = { component: "choose_product", question: "choose_product", skippable: false };
  const answered = (terms: DailyFilters, found: string[] = ["var_zebu"]): Ran => ({
    ...read(TERMS),
    reading: { mode: "daily_price_search", terms, step: CHOOSE, found },
  });
  const ALL = { mandatory: { right: 3, of: 3 }, direct: true, recall: true, first: true, invented: [], proposed: [] };

  it("is right with its name, however much more it says, its brand and its size in any unit", () => {
    const score = scoreOf(PRICED, answered(HELD));
    expect(score).toMatchObject(ALL);
    expect([score.category, score.budget, score.question]).toEqual([undefined, undefined, undefined]);
  });

  it("costs what's missing or wrong its own part, and what nobody said as fabricated", () => {
    const two = { right: 2, of: 3 };
    const wrong: [DailyFilters, Record<string, unknown>][] = [
      [
        { ...NONE, brand, size },
        { ...ALL, mandatory: two },
      ],
      [
        { ...NONE, name, brand },
        { ...ALL, mandatory: two },
      ],
      [
        { ...HELD, name: { value: "huile", ...SAID } },
        { ...ALL, mandatory: two, invented: ["name"] },
      ],
      [
        { ...HELD, name: { value: "huile", ...WAITS } },
        { ...ALL, mandatory: two, proposed: ["name"] },
      ],
      [
        { ...HELD, size: { value: { value: 50, unit: "kg" }, ...SAID } },
        { ...ALL, mandatory: two, invented: ["size"] },
      ],
      [
        { ...HELD, brand: { value: "Kora", ...SAID } },
        { ...ALL, mandatory: two, invented: ["brand"] },
      ],
      [
        { ...HELD, grade: { value: "Super", ...SAID } },
        { ...ALL, invented: ["grade"] },
      ],
      [
        { ...HELD, category: { id: TV, ...WAITS } },
        { ...ALL, proposed: ["category"] },
      ],
    ];
    for (const [terms, score] of wrong) expect(scoreOf(PRICED, answered(terms))).toMatchObject(score);
  });

  it("takes a detail from the name or from a value, and a category or the catalog's own name beside them", () => {
    const labels = {
      ...PRICED.labels,
      detail: "brisé",
      may: { category: ["cat_riz"], requirements: { type_riz: ["brise"] }, name: ["paddy"] },
    };
    const four = { right: 4, of: 4 };
    const broken = { type: "choice", key: "type_riz", value: "brise", ...SAID } as const;
    const plain = { ...HELD, name: { value: "riz", ...SAID } };
    const right: DailyFilters[] = [
      HELD,
      { ...plain, attributes: [broken] },
      { ...HELD, category: { id: "cat_riz", ...SAID }, attributes: [broken] },
      { ...HELD, name: { value: "riz brisé paddy", ...SAID } },
    ];
    for (const terms of right)
      expect(scoreOf({ ...PRICED, labels }, answered(terms))).toMatchObject({ ...ALL, mandatory: four });
    // The detail missed, or another one: « riz » alone finds every rice.
    const three = { right: 3, of: 4 };
    expect(scoreOf({ ...PRICED, labels }, answered(plain))).toMatchObject({ ...ALL, mandatory: three });
    const scented = { ...plain, attributes: [{ ...broken, value: "parfume" }] };
    expect(scoreOf({ ...PRICED, labels }, answered(scented))).toMatchObject({
      mandatory: three,
      invented: ["type_riz"],
    });
    // A name that says more than the words do.
    const more = { ...HELD, name: { value: "Riz brisé parfumé", ...WAITS } };
    expect(scoreOf({ ...PRICED, labels }, answered(more))).toMatchObject({ mandatory: four, proposed: ["name"] });
  });

  it("counts a pack shown for a product nobody follows, and a name where the words give none", () => {
    const absent: EvalCase = { ...PRICED, words: "du mil", labels: { name: "mil", finds: [] } };
    const mil = { ...NONE, name: { value: "mil", ...SAID } };
    const none = scoreOf(absent, answered(mil, []));
    expect(none).toMatchObject({ mandatory: { right: 1, of: 1 }, invented: [] });
    expect([none.recall, none.first]).toEqual([undefined, undefined]);
    expect(scoreOf(absent, answered(mil, ["var_zebu"])).invented).toEqual(["pack"]);
    // While a value waits for a tap, the page asks: it says nothing is found, nor what is.
    const asking = { ...mil, brand: { value: "Zébu", ...WAITS } };
    expect(scoreOf(absent, answered(asking, ["var_zebu"]))).toMatchObject({ invented: [], proposed: ["brand"] });
    const nothing: EvalCase = { ...PRICED, words: "bonjour", labels: { asks: [{ reason: "unknown_specification" }] } };
    expect(scoreOf(nothing, answered({ ...NONE, name }, [])).invented).toEqual(["name"]);
    // The second of two products.
    const two: EvalCase = { ...PRICED, words: "du riz et de l'huile", labels: { name: "riz", finds: ["var_zebu"] } };
    expect(scoreOf(two, answered({ ...NONE, name: { value: "huile", ...SAID } })).invented).toEqual(["name"]);
    // « télé », a name the labels give by its category alone; the catalog's longer one; and another product's.
    const screen: EvalCase = { ...PRICED, words: "télé ou tv", labels: { category: TV, finds: ["var_tv"] } };
    const names = [
      ["télé", []],
      ["Téléviseur", []],
      ["téléviseur 43 pouces", ["name"]],
      ["riz brisé", ["name"]],
      ["tvx", ["name"]],
    ] as const;
    for (const [value, invented] of names)
      expect(scoreOf(screen, answered({ ...NONE, name: { value, ...SAID } }, ["var_tv"])).invented).toEqual(invented);
  });
});

describe("a plan's terms (M13)", () => {
  const heard = {
    places: 80,
    tiers: [
      { from: 1, unit_xof: 15_000 },
      { from: 20, unit_xof: 13_500 },
    ],
    upfront: "deposit",
    deposit_xof: 5_000,
  } as const;
  const PLAN: EvalCase = {
    id: "offering_plans-001",
    family: "offering_plans",
    mode: "merchant_offering_plan_creation",
    words: "80 sacs, 15 000 au début, 13 500 à partir de 20 acheteurs, acompte de 5 000",
    labels: { plan: { heard, unsure: [], facts: [] } },
  };
  const MANUAL: Step = { component: "manual", question: "manual", skippable: false };
  /** The step the server gives it: the page to check, or as it was when the words gave nothing. */
  const planned = (terms: Reading): Ran => ({
    outcome: "read",
    reading: {
      mode: "merchant_offering_plan_creation",
      terms,
      step: Object.keys(terms.heard).length + terms.unsure.length > 0 ? CONFIRM : MANUAL,
      found: [],
    },
    refused: [],
    whole: [true],
    usages: [used("ok")],
    contextMs: 2,
    mergeMs: 1,
  });
  const nothing = (outcome: "manual" | "unavailable"): Ran => ({
    outcome,
    refused: [],
    whole: [],
    usages: [],
    contextMs: 2,
    mergeMs: 1,
  });
  const ALL = { mandatory: { right: 4, of: 4 }, direct: true, invented: [], proposed: [] };

  it("is right with each term its labels give, and nothing more", () => {
    const score = scoreOf(PLAN, planned({ heard, unsure: [] }));
    expect(score).toMatchObject(ALL);
    expect([score.category, score.budget, score.question, score.recall, score.first]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect([score.firstValid, score.valid]).toEqual([true, true]);
  });

  it("costs a term missing its own part, one wrong its part as fabricated, one nobody said as fabricated", () => {
    const { places, ...rest } = heard;
    const three = { right: 3, of: 4 };
    const wrong: [Reading, Record<string, unknown>][] = [
      [
        { heard: rest, unsure: [] },
        { ...ALL, mandatory: three },
      ],
      // Said to be there without one value, of words that give one: a question nobody needed.
      [
        { heard: rest, unsure: ["places"] },
        { ...ALL, mandatory: three, direct: false },
      ],
      [
        { heard: { ...heard, places: places + 1 }, unsure: [] },
        { ...ALL, mandatory: three, invented: ["places"] },
      ],
      [
        { heard: { ...heard, tiers: heard.tiers.slice(0, 1) }, unsure: [] },
        { ...ALL, mandatory: three, invented: ["tiers"] },
      ],
      [
        { heard: { ...heard, warranty_months: 12 }, unsure: [] },
        { ...ALL, invented: ["warranty_months"] },
      ],
    ];
    for (const [terms, score] of wrong) expect(scoreOf(PLAN, planned(terms))).toMatchObject(score);
  });

  it("asks for each term said without one value, and calls a value given to it fabricated", () => {
    const open: EvalCase = {
      ...PLAN,
      words: "80 sacs ou un peu plus, fin la semaine prochaine",
      labels: { plan: { heard: {}, unsure: ["places", "closes_on"], facts: [] } },
    };
    const none = { mandatory: { right: 0, of: 0 }, invented: [] };
    expect(scoreOf(open, planned({ heard: {}, unsure: ["closes_on", "places"] }))).toMatchObject({
      ...none,
      question: true,
    });
    expect(scoreOf(open, planned({ heard: {}, unsure: ["places"] }))).toMatchObject({ ...none, question: false });
    // A third one nobody needed to ask.
    expect(scoreOf(open, planned({ heard: {}, unsure: ["places", "closes_on", "tiers"] }))).toMatchObject({
      ...none,
      question: false,
    });
    expect(scoreOf(open, planned({ heard: { places: 80 }, unsure: ["closes_on"] }))).toMatchObject({
      question: false,
      invented: ["places"],
    });
    expect(scoreOf(open, planned({ heard: {}, unsure: ["places", "closes_on"] })).direct).toBeUndefined();
  });

  it("takes words that say nothing of a plan as read when the page stays as it was, and an answer that never came as not", () => {
    const empty: EvalCase = { ...PLAN, words: "bonjour", labels: { plan: { heard: {}, unsure: [], facts: [] } } };
    expect(scoreOf(empty, nothing("manual")).direct).toBe(true);
    expect(scoreOf(empty, planned({ heard: {}, unsure: [] })).direct).toBe(true);
    expect(scoreOf(empty, nothing("unavailable")).direct).toBe(false);
    // An answer with no fact, of words that say four terms, read nothing.
    expect(scoreOf(PLAN, planned({ heard: {}, unsure: [] }))).toMatchObject({
      mandatory: { right: 0, of: 4 },
      direct: false,
    });
    expect(scoreOf(PLAN, nothing("manual"))).toMatchObject({
      mandatory: { right: 0, of: 4 },
      direct: false,
      invented: [],
    });
  });
});
