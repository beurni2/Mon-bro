// Mes produits' search session's filters and next step (ai §4.2, §5.1, §5.2, §19; cat §5.2; T67, T70;
// docs/plans/stage-2a-merchant.md section 3): what a tap changes, with its source, what it refuses, when the
// candidates are found again, the step the app draws, and what the shop's words merge.
import { describe, expect, it } from "vitest";
import type { Attribute } from "../category-schema.ts";
import {
  appliedSelection,
  CHOOSE_AT_ONCE,
  firstFilters,
  interpretedSelection,
  nextSelectionStep,
  selectionStatusOf,
  stepAfterSelectionWords,
  type Filters,
} from "./selection.ts";
import type { CandidateFacts, Found, Refused } from "./sessions.ts";
import type { SelectionInterpretation } from "./validate.ts";

const screen: Attribute = {
  type: "choice",
  key: "screen_size",
  label: "Taille d'écran",
  required: true,
  on_card: true,
  comparison: "equal",
  choices: [
    { value: "43", label: "43 pouces" },
    { value: "50", label: "50 pouces" },
    { value: "55", label: "55 pouces" },
  ],
};
const wifi: Attribute = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
};
const SCHEMA = [screen, wifi];
const PHONES: Attribute[] = [
  { type: "number", key: "storage_gb", label: "Stockage", required: false, on_card: true, comparison: "at_least" },
];

const EXPLICIT = { source: "explicit", confirmation_required: false } as const;
const INFERRED = { source: "inferred", confirmation_required: true, said: true } as const;

function ok(result: Filters | Refused): Filters {
  if ("refusal" in result) throw new Error(`refused: ${result.facts.param}`);
  return result;
}

const tv = (): Filters => firstFilters("cat_tv");
const variants = (
  n: number,
  attributes = (place: number) => [
    { type: "choice" as const, key: "screen_size", value: ["43", "50", "55"][place % 3] ?? "43" },
  ],
): CandidateFacts[] =>
  Array.from({ length: n }, (_, place) => ({ entryId: `ent_${String(place)}`, attributes: attributes(place) }));
const found = (matches: CandidateFacts[]): Found => ({
  ids: matches.slice(0, 20).map((match) => match.entryId),
  matches,
});

describe("Mes produits' taps (ai §4.2)", () => {
  it("starts with the category M07 opened it in, tapped, or with nothing", () => {
    expect(firstFilters(null)).toEqual({ attributes: [], unknown_keys: [] });
    expect(tv()).toEqual({ category: { id: "cat_tv", ...EXPLICIT }, attributes: [], unknown_keys: [] });
  });

  it("confirms a value that waited with the same tap, and takes another as explicit", () => {
    const heard: Filters = {
      category: { id: "cat_tv", ...INFERRED },
      brand: { value: "Écranor", ...INFERRED },
      attributes: [{ type: "choice", key: "screen_size", value: "43", ...INFERRED }],
      unknown_keys: [],
      condition: { value: "new", ...INFERRED },
    };
    const confirmed = { source: "confirmed", confirmation_required: false };
    expect(ok(appliedSelection(heard, { kind: "category", category_id: "cat_tv" }, SCHEMA)).category).toEqual({
      id: "cat_tv",
      ...confirmed,
    });
    expect(ok(appliedSelection(heard, { kind: "brand", brand: "Écranor" }, SCHEMA)).brand).toEqual({
      value: "Écranor",
      ...confirmed,
    });
    expect(ok(appliedSelection(heard, { kind: "brand", brand: "Télésahel" }, SCHEMA)).brand).toEqual({
      value: "Télésahel",
      ...EXPLICIT,
    });
    const value = { type: "choice", key: "screen_size", value: "43" } as const;
    expect(ok(appliedSelection(heard, { kind: "attribute", value }, SCHEMA)).attributes).toEqual([
      { ...value, ...confirmed },
    ]);
    expect(ok(appliedSelection(heard, { kind: "condition", condition: "used" }, SCHEMA)).condition).toEqual({
      value: "used",
      ...EXPLICIT,
    });
  });

  it("forgets the values of another category, never its brand", () => {
    const filters = ok(
      appliedSelection(
        { ...tv(), brand: { value: "Écranor", ...EXPLICIT } },
        { kind: "attribute", value: { type: "boolean", key: "wifi", value: true } },
        SCHEMA,
      ),
    );
    const moved = ok(appliedSelection(filters, { kind: "category", category_id: "cat_phone" }, PHONES));
    expect(moved).toEqual({
      category: { id: "cat_phone", ...EXPLICIT },
      brand: { value: "Écranor", ...EXPLICIT },
      attributes: [],
      unknown_keys: [],
    });
  });

  it("refuses a value outside the category's schema, or with no category, naming it", () => {
    const outside = { kind: "attribute", value: { type: "choice", key: "screen_size", value: "65" } } as const;
    expect(appliedSelection(tv(), outside, SCHEMA)).toEqual({ refusal: "INVALID_REQUEST", facts: { param: "value" } });
    const value = { kind: "attribute", value: { type: "boolean", key: "wifi", value: true } } as const;
    expect(appliedSelection(firstFilters(null), value, null)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "value" },
    });
    expect(appliedSelection(tv(), { kind: "unknown", key: "hdmi" }, SCHEMA)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "key" },
    });
    expect(appliedSelection(tv(), { kind: "clear", field: "attribute" }, SCHEMA)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "key" },
    });
    expect(appliedSelection(tv(), { kind: "clear", field: "brand", key: "wifi" }, SCHEMA)).toEqual({
      refusal: "INVALID_REQUEST",
      facts: { param: "key" },
    });
  });

  it('takes "Je ne sais pas" on a key as no filter, and the condition cleared as its own, never asked again', () => {
    const withWifi = ok(
      appliedSelection(tv(), { kind: "attribute", value: { type: "boolean", key: "wifi", value: true } }, SCHEMA),
    );
    const unknown = ok(appliedSelection(withWifi, { kind: "unknown", key: "wifi" }, SCHEMA));
    expect(unknown.attributes).toEqual([]);
    expect(unknown.unknown_keys).toEqual(["wifi"]);
    const cleared = ok(appliedSelection(tv(), { kind: "clear", field: "condition" }, SCHEMA));
    expect(cleared.condition_unknown).toBe(true);
    expect(nextSelectionStep(cleared, SCHEMA, found(variants(3))).question).toBe("choose_product");
    // A condition tapped later is the filter again.
    const chosen = ok(appliedSelection(cleared, { kind: "condition", condition: "new" }, SCHEMA));
    expect(chosen.condition_unknown).toBeUndefined();
    expect(chosen.condition).toEqual({ value: "new", ...EXPLICIT });
  });

  it("clears the category with its values, and the brand alone", () => {
    const filters: Filters = { ...tv(), brand: { value: "Écranor", ...EXPLICIT }, unknown_keys: ["wifi"] };
    expect(ok(appliedSelection(filters, { kind: "clear", field: "category" }, null))).toEqual({
      brand: { value: "Écranor", ...EXPLICIT },
      attributes: [],
      unknown_keys: [],
    });
    expect(ok(appliedSelection(filters, { kind: "clear", field: "brand" }, SCHEMA))).toEqual({
      ...tv(),
      unknown_keys: ["wifi"],
    });
  });
});

describe("Mes produits' next step (ai §5.2)", () => {
  const withCondition: Filters = { ...tv(), condition: { value: "new", ...EXPLICIT } };

  it("holds the step on a value waiting for a tap, then asks for words with no category and no brand", () => {
    const waiting: Filters = { ...tv(), brand: { value: "Écranor", ...INFERRED } };
    expect(nextSelectionStep(waiting, SCHEMA, found(variants(2)))).toEqual({
      component: "confirm_values",
      question: "confirm_values",
      skippable: false,
    });
    expect(nextSelectionStep(firstFilters(null), null, found([]))).toEqual({
      component: "describe",
      question: "describe_product",
      skippable: false,
    });
    // A brand alone is enough to search by.
    const branded: Filters = { attributes: [], unknown_keys: [], brand: { value: "Écranor", ...EXPLICIT } };
    expect(nextSelectionStep(branded, null, found([])).component).toBe("no_match");
  });

  it("reviews the one match, asks the condition, then a value telling many apart, then the models to choose among", () => {
    expect(nextSelectionStep(tv(), SCHEMA, found(variants(1)))).toEqual({
      component: "review",
      question: "review_selection",
      skippable: false,
    });
    expect(nextSelectionStep(tv(), SCHEMA, found(variants(2)))).toEqual({
      component: "choose_value",
      question: "choose_condition",
      skippable: true,
    });
    // At most CHOOSE_AT_ONCE: the models themselves, whatever they differ on.
    expect(nextSelectionStep(withCondition, SCHEMA, found(variants(CHOOSE_AT_ONCE)))).toEqual({
      component: "choose_product",
      question: "choose_product",
      entry_ids: variants(CHOOSE_AT_ONCE).map((each) => each.entryId),
      skippable: false,
    });
    // More: what tells them apart, skippable, with the values they take.
    expect(nextSelectionStep(withCondition, SCHEMA, found(variants(CHOOSE_AT_ONCE + 1)))).toEqual({
      component: "choose_value",
      question: "choose_attribute",
      attribute_key: "screen_size",
      option_values: ["43", "50", "55"],
      skippable: true,
    });
    // Answered "Je ne sais pas", or all alike: the models.
    const unknown: Filters = { ...withCondition, unknown_keys: ["screen_size"] };
    expect(nextSelectionStep(unknown, SCHEMA, found(variants(CHOOSE_AT_ONCE + 1))).question).toBe("choose_product");
    const alike = variants(30, () => [{ type: "choice" as const, key: "screen_size", value: "43" }]);
    const step = nextSelectionStep(withCondition, SCHEMA, found(alike));
    expect(step.question).toBe("choose_product");
    expect(step.entry_ids).toHaveLength(20);
  });

  it("reads the products to tick as ready for review, the questions as waiting, `created` before any answer", () => {
    expect(selectionStatusOf({ component: "choose_product", question: "choose_product", skippable: false }, true)).toBe(
      "ready_for_review",
    );
    expect(selectionStatusOf({ component: "review", question: "review_selection", skippable: false }, false)).toBe(
      "ready_for_review",
    );
    expect(selectionStatusOf({ component: "describe", question: "describe_product", skippable: false }, true)).toBe(
      "created",
    );
    expect(selectionStatusOf({ component: "choose_value", question: "choose_condition", skippable: true }, false)).toBe(
      "awaiting_clarification",
    );
  });
});

describe("Mes produits' words (ai §4.2, §5.1; T67, T70)", () => {
  const schemas = new Map([
    ["cat_tv", SCHEMA],
    ["cat_phone", PHONES],
  ]);
  const said = (over: Partial<SelectionInterpretation>): SelectionInterpretation => ({
    attributes: [],
    unknown_keys: [],
    ...over,
  });

  it("merges the category, the brand, the values and the condition said, the inferred ones waiting", () => {
    const merged = interpretedSelection(
      firstFilters(null),
      said({
        category: { id: "cat_tv", source: "inferred" },
        brand: { value: "Écranor", source: "explicit" },
        attributes: [{ type: "choice", key: "screen_size", value: "43", source: "explicit" }],
        condition: { value: "new", source: "explicit" },
      }),
      schemas,
    );
    const heardExplicit = { source: "explicit", confirmation_required: false, said: true };
    expect(merged).toEqual({
      filters: {
        category: { id: "cat_tv", ...INFERRED },
        brand: { value: "Écranor", ...heardExplicit },
        attributes: [{ type: "choice", key: "screen_size", value: "43", ...heardExplicit }],
        unknown_keys: [],
        condition: { value: "new", ...heardExplicit },
      },
    });
  });

  it("makes every value from a transcript wait for a tap but the category (T70)", () => {
    const merged = interpretedSelection(
      firstFilters(null),
      said({
        category: { id: "cat_tv", source: "explicit" },
        brand: { value: "Écranor", source: "explicit" },
        attributes: [{ type: "boolean", key: "wifi", value: true, source: "explicit" }],
        condition: { value: "used", source: "explicit" },
      }),
      schemas,
      true,
    );
    expect(merged.filters.category?.confirmation_required).toBe(false);
    expect(merged.filters.brand?.confirmation_required).toBe(true);
    expect(merged.filters.attributes[0]?.confirmation_required).toBe(true);
    expect(merged.filters.condition?.confirmation_required).toBe(true);
    expect(nextSelectionStep(merged.filters, SCHEMA, found(variants(2))).component).toBe("confirm_values");
  });

  it("never replaces what the shop chose: another category, value or condition is the question, another brand nothing", () => {
    const chosen: Filters = {
      ...tv(),
      brand: { value: "Écranor", ...EXPLICIT },
      attributes: [{ type: "boolean", key: "wifi", value: true, ...EXPLICIT }],
      condition: { value: "new", ...EXPLICIT },
    };
    expect(interpretedSelection(chosen, said({ category: { id: "cat_phone", source: "explicit" } }), schemas)).toEqual({
      filters: chosen,
      conflict: { field: "category", category_ids: ["cat_tv", "cat_phone"] },
    });
    const other = interpretedSelection(
      chosen,
      said({
        brand: { value: "Télésahel", source: "explicit" },
        attributes: [{ type: "boolean", key: "wifi", value: false, source: "explicit" }],
        condition: { value: "used", source: "explicit" },
      }),
      schemas,
    );
    expect(other.filters).toEqual(chosen);
    expect(other.conflict).toEqual({ field: "attribute", key: "wifi" });
    const step = stepAfterSelectionWords(other, said({}), true, SCHEMA, found(variants(2)));
    expect(step).toEqual({
      component: "choose_value",
      question: "choose_attribute",
      reason: "conflicting_values",
      attribute_key: "wifi",
      skippable: true,
    });
    const condition = interpretedSelection(chosen, said({ condition: { value: "used", source: "explicit" } }), schemas);
    expect(stepAfterSelectionWords(condition, said({}), true, SCHEMA, found(variants(2)))).toEqual({
      component: "choose_value",
      question: "choose_condition",
      reason: "conflicting_values",
      skippable: true,
    });
  });

  it("asks Studio's clarify term between its categories before the model's question, never once the shop chose a category", () => {
    const clarify = ["cat_tv", "cat_phone"];
    const guessed = {
      filters: {
        ...firstFilters(null),
        category: { id: "cat_tv", source: "inferred" as const, confirmation_required: true },
      },
    };
    const asking = said({ clarification: { reason: "unknown_specification" } });
    expect(stepAfterSelectionWords(guessed, asking, true, SCHEMA, found(variants(2)), clarify)).toEqual({
      component: "choose_category",
      question: "choose_category",
      reason: "ambiguous_term",
      category_ids: clarify,
      skippable: false,
    });
    expect(stepAfterSelectionWords({ filters: tv() }, asking, true, SCHEMA, found(variants(2)), clarify)).toMatchObject(
      {
        reason: "unknown_specification",
      },
    );
  });

  it("asks the model's question while the filters have what it names, else the words box or the manual form", () => {
    const merged = { filters: tv() };
    expect(
      stepAfterSelectionWords(
        merged,
        said({ clarification: { reason: "ambiguous_term", category_ids: ["cat_tv", "cat_phone"] } }),
        false,
        SCHEMA,
        found(variants(2)),
      ),
    ).toEqual({
      component: "choose_category",
      question: "choose_category",
      reason: "ambiguous_term",
      category_ids: ["cat_tv", "cat_phone"],
      skippable: false,
    });
    expect(
      stepAfterSelectionWords(
        merged,
        said({ clarification: { reason: "unknown_specification" } }),
        false,
        SCHEMA,
        found(variants(2)),
      ),
    ).toEqual({
      component: "describe",
      question: "describe_product",
      reason: "unknown_specification",
      skippable: false,
    });
    expect(stepAfterSelectionWords({ filters: firstFilters(null) }, said({}), false, null, found([]))).toEqual({
      component: "manual",
      question: "manual_form",
      skippable: false,
    });
    // With a category known, words that say nothing more change nothing.
    const after = (understood: boolean) =>
      stepAfterSelectionWords(merged, said({}), understood, SCHEMA, found(variants(2)));
    expect(after(false)).toEqual(after(true));
    expect(after(false).component).not.toBe("manual");
  });
});
