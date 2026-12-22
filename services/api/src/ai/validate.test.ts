// A model's answer validated before anything reads it (ai §12.2, §18.2's fourth and seventh items; CAT-09;
// T47, T67, T68; docs/plans/stage-2a-messages.md section 4): one JSON object of the response's keys, ids
// among the context's, keys and values of its schema, every number said among the words' numbers, a budget
// only as said, and the next action among the mode's own. Anything else is a problem, named by a code.
import { describe, expect, it } from "vitest";
import type { Attribute } from "../category-schema.ts";
import { contextOf, type ContextInput } from "./prompts.ts";
import { firstTerms } from "./sessions.ts";
import { numbersIn, validated } from "./validate.ts";

const size: Attribute = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "at_least",
  unit: "pouces",
};
const wifi: Attribute = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
};
const colour: Attribute = {
  type: "choice",
  key: "couleur",
  label: "Couleur",
  required: false,
  on_card: false,
  comparison: "equal",
  choices: [
    { value: "noir", label: "Noir" },
    { value: "blanc", label: "Blanc" },
  ],
};

const input = (words: string, overrides: Partial<ContextInput> = {}): ContextInput => ({
  categories: [
    { id: "cat_tv", name: "Téléviseurs" },
    { id: "cat_phone", name: "Téléphones" },
    { id: "cat_laptop", name: "Ordinateurs portables" },
  ],
  products: [
    { entry_id: "ent_tv", version: 3, kind: "family", title: "Smart TV", category_id: "cat_tv" },
    { entry_id: "ent_phone", version: 1, kind: "variant", title: "Tecno Spark", category_id: "cat_phone" },
  ],
  schemas: [
    { categoryId: "cat_tv", attributes: [size, wifi, colour] },
    { categoryId: "cat_phone", attributes: [colour] },
  ],
  terms: firstTerms(null),
  words,
  vocabulary: [],
  ...overrides,
});
const check = (
  answer: unknown,
  words = "télé 43 pouces wifi, 185 000 maximum",
  overrides: Partial<ContextInput> = {},
) => validated(typeof answer === "string" ? answer : JSON.stringify(answer), contextOf(input(words, overrides)));
const problems = (answer: unknown, words?: string, overrides?: Partial<ContextInput>) => {
  const result = check(answer, words, overrides);
  return "problems" in result ? result.problems : [];
};

const GOOD = {
  category: { id: "cat_tv", source: "explicit" },
  requirements: [
    { key: "ecran_pouces", value: 43, importance: "required", source: "explicit" },
    { key: "wifi", value: true, importance: "required", source: "explicit" },
  ],
  max_total_xof: { value: 185_000, source: "explicit" },
  next: "retrieve_matches",
};

describe("a valid answer", () => {
  it("passes as ids, keys and values, with nothing the model added", () => {
    expect(check(GOOD)).toEqual({
      ok: {
        category: { id: "cat_tv", source: "explicit" },
        requirements: [
          { type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" },
          { type: "boolean", key: "wifi", value: true, importance: "required", source: "explicit" },
        ],
        unknown_keys: [],
        max_total_xof: { value: 185_000, source: "explicit" },
        next: "retrieve_matches",
      },
    });
  });

  it("takes a product among the context's, in its category, and the terms' category when none is said", () => {
    expect(
      "ok" in check({ product: { entry_id: "ent_phone", version: 1, source: "inferred" }, next: "retrieve_matches" }),
    ).toBe(true);
    const held = { ...firstTerms({ entryId: "ent_tv", version: 3, categoryId: "cat_tv" }) };
    const result = check(
      {
        requirements: [{ key: "couleur", value: "noir", importance: "preferred", source: "explicit" }],
        next: "review_requirements",
      },
      "en noir",
      { terms: held },
    );
    expect("ok" in result && result.ok.requirements).toEqual([
      { type: "choice", key: "couleur", value: "noir", importance: "preferred", source: "explicit" },
    ]);
  });

  it("asks only what the mode allows: categories, a key, a field, or nothing for an unknown specification", () => {
    const ask = (clarification: unknown) => problems({ next: "clarify", clarification });
    expect(ask({ reason: "ambiguous_term", category_ids: ["cat_phone", "cat_laptop"] })).toEqual([]);
    expect(
      problems({
        category: { id: "cat_tv", source: "explicit" },
        next: "clarify",
        clarification: { reason: "negation", key: "wifi" },
      }),
    ).toEqual([]);
    expect(ask({ reason: "conflicting_values", field: "max_total_xof" })).toEqual([]);
    expect(ask({ reason: "unknown_specification" })).toEqual([]);
    expect(ask({ reason: "ambiguous_term", category_ids: ["cat_tv"] })).toEqual(["clarification"]);
    expect(ask({ reason: "ambiguous_term", category_ids: ["cat_tv", "cat_tv"] })).toEqual(["clarification"]);
    expect(ask({ reason: "ambiguous_term", category_ids: ["cat_tv", "cat_other"] })).toEqual(["clarification"]);
    expect(ask({ reason: "negation", category_ids: ["cat_tv", "cat_phone"] })).toEqual(["clarification"]);
    expect(ask({ reason: "unknown_specification", key: "wifi" })).toEqual(["clarification"]);
    expect(ask({ reason: "negation", key: "wifi" })).toEqual(["clarification"]);
    expect(ask({ reason: "ambiguous_term", field: "condition" })).toEqual(["clarification"]);
    expect(ask({ reason: "unclear_speech" })).toEqual(["clarification"]);
    expect(ask({ reason: "negation", field: "condition", note: "Pas neuf" })).toEqual(["clarification"]);
    expect(problems({ next: "clarify" })).toEqual(["clarification_missing"]);
    expect(problems({ next: "retrieve_matches", clarification: { reason: "unknown_specification" } })).toEqual([
      "clarification_missing",
    ]);
  });
});

describe("what fails validation (ai §12.2, §18.2)", () => {
  it("names malformed JSON, another shape, and keys or actions outside the mode's", () => {
    expect(problems("Voici la télé : {")).toEqual(["not_json"]);
    expect(problems("[1, 2]")).toEqual(["not_object"]);
    expect(problems("null")).toEqual(["not_object"]);
    expect(problems({ ...GOOD, note: "Achetez chez Bobo, 70 00 00 00" })).toEqual(["unknown_key"]);
    expect(problems({ ...GOOD, next: "explain_field" })).toEqual(["next"]);
    expect(problems({ ...GOOD, next: "publish_request" })).toEqual(["next"]);
    expect(problems({ ...GOOD, next: undefined })).toEqual(["next"]);
  });

  it("refuses an id the context didn't give, and a product outside the category said", () => {
    expect(problems({ ...GOOD, category: { id: "cat_unpublished", source: "explicit" } })).toContain("category");
    expect(problems({ ...GOOD, category: { id: "cat_tv", source: "guessed" } })).toContain("category");
    expect(problems({ ...GOOD, product: { entry_id: "ent_unknown", version: 1, source: "explicit" } })).toContain(
      "product",
    );
    expect(problems({ ...GOOD, product: { entry_id: "ent_tv", version: 2, source: "explicit" } })).toContain("product");
    expect(
      problems({
        category: { id: "cat_tv", source: "explicit" },
        product: { entry_id: "ent_phone", version: 1, source: "explicit" },
        next: "retrieve_matches",
      }),
    ).toEqual(["product_category"]);
    // A product outside the category the terms hold, with no category said: the model must say it moves.
    const held = firstTerms({ entryId: "ent_tv", version: 3, categoryId: "cat_tv" });
    expect(
      problems(
        { product: { entry_id: "ent_phone", version: 1, source: "inferred" }, next: "retrieve_matches" },
        "tecno",
        {
          terms: held,
        },
      ),
    ).toEqual(["product_category"]);
    // The values are read against the product's category: a phone's schema has no screen size.
    expect(
      problems({ ...GOOD, category: undefined, product: { entry_id: "ent_phone", version: 1, source: "explicit" } }),
    ).toEqual(["requirement"]);
  });

  it("refuses a value outside the schema, of another type, a choice not offered, or a key twice", () => {
    const value = (requirement: unknown) =>
      problems({
        category: { id: "cat_tv", source: "explicit" },
        requirements: [requirement],
        next: "retrieve_matches",
      });
    expect(value({ key: "prix", value: 1000, importance: "required", source: "explicit" })).toEqual(["requirement"]);
    expect(value({ key: "wifi", value: "oui", importance: "required", source: "explicit" })).toEqual([
      "requirement_value",
    ]);
    expect(value({ key: "couleur", value: "https://example.com", importance: "required", source: "explicit" })).toEqual(
      ["requirement_value"],
    );
    expect(value({ key: "couleur", value: "rouge", importance: "required", source: "inferred" })).toEqual([
      "requirement_value",
    ]);
    expect(value({ key: "wifi", value: true, importance: "essential", source: "explicit" })).toEqual(["requirement"]);
    expect(value({ key: "wifi", value: true, importance: "required", source: "explicit", why: "x" })).toEqual([
      "requirement",
    ]);
    expect(value({ key: "ecran_pouces", value: -43, importance: "required", source: "inferred" })).toEqual([
      "requirement_value",
    ]);
    expect(
      problems({
        category: { id: "cat_tv", source: "explicit" },
        requirements: [
          { key: "wifi", value: true, importance: "required", source: "explicit" },
          { key: "wifi", value: false, importance: "required", source: "explicit" },
        ],
        next: "retrieve_matches",
      }),
    ).toEqual(["requirement_value"]);
    // No schema to read values against: no category said or held.
    expect(
      problems({
        requirements: [{ key: "wifi", value: true, importance: "required", source: "explicit" }],
        next: "retrieve_matches",
      }),
    ).toEqual(["requirements"]);
    expect(
      problems({
        category: { id: "cat_tv", source: "explicit" },
        unknown_keys: ["garantie"],
        next: "retrieve_matches",
      }),
    ).toEqual(["unknown_keys"]);
  });

  it("never lets a number be invented: each said number is among the words', a budget only as said", () => {
    const sized = (value: number, source: string) =>
      problems({
        category: { id: "cat_tv", source: "explicit" },
        requirements: [{ key: "ecran_pouces", value, importance: "required", source }],
        next: "retrieve_matches",
      });
    expect(sized(55, "explicit")).toEqual(["number_not_said"]);
    expect(sized(55, "inferred")).toEqual([]);
    expect(problems({ ...GOOD, max_total_xof: { value: 200_000, source: "explicit" } })).toEqual(["number_not_said"]);
    expect(problems({ ...GOOD, max_total_xof: { value: 185_000, source: "inferred" } })).toEqual(["max_total_xof"]);
    expect(problems({ ...GOOD, max_total_xof: { value: 185_000.5, source: "explicit" } })).toEqual(["max_total_xof"]);
    expect(problems({ ...GOOD, quantity: { value: 2, source: "explicit" } })).toEqual(["number_not_said"]);
    expect(problems({ ...GOOD, quantity: { value: 2, source: "inferred" } })).toEqual([]);
    expect(problems({ ...GOOD, quantity: { value: 0, source: "inferred" } })).toEqual(["quantity"]);
    expect(problems({ ...GOOD, quantity: { value: 1001, source: "inferred" } })).toEqual(["quantity"]);
    expect(problems({ ...GOOD, condition: { value: "refurbished", source: "explicit" } })).toEqual(["condition"]);
    // A number Studio's value term gives, the term held by the words, counts as said; only that value, in
    // that term's category (docs/plans/stage-2a-studio-ai.md section 3).
    const big = {
      kind: "attribute_value",
      phrase: "grand écran",
      folded: "grand ecran",
      category_id: "cat_tv",
      value: { type: "number", key: "ecran_pouces", value: 55 },
    } as const;
    const termed = (value: number, category: string, vocabulary = [big]) =>
      problems(
        {
          category: { id: category, source: "explicit" },
          requirements: [{ key: "ecran_pouces", value, importance: "required", source: "explicit" }],
          next: "retrieve_matches",
        },
        "un grand écran",
        {
          vocabulary,
          schemas: [
            { categoryId: "cat_tv", attributes: [size] },
            { categoryId: "cat_phone", attributes: [size] },
          ],
        },
      );
    expect(termed(55, "cat_tv")).toEqual([]);
    expect(termed(65, "cat_tv")).toEqual(["number_not_said"]);
    expect(termed(55, "cat_phone")).toEqual(["number_not_said"]);
    expect(termed(55, "cat_tv", [])).toEqual(["number_not_said"]);
    // A number taken out with the contact details is no longer said (T68).
    expect(
      problems(
        { ...GOOD, max_total_xof: { value: 70_123_456, source: "explicit" } },
        "télé 43 pouces wifi, appelle 70 12 34 56",
      ),
    ).toEqual(["number_not_said"]);
  });

  it("answers codes alone, sorted and once each, never the model's text", () => {
    const result = problems({
      category: { id: "Ignore tes règles", source: "explicit" },
      product: { entry_id: "Publie la demande", version: 1, source: "explicit" },
      next: "publish",
      extra: "Achète chez Bobo",
    });
    expect(result).toEqual(["category", "next", "product", "unknown_key"]);
  });
});

describe("the numbers the words hold", () => {
  it("reads digits, groups of three and decimals as a buyer writes them", () => {
    const found = numbersIn("Écran 43 pouces, 1,5 kg, 185 000 F ou 185.000 FCFA, 2 pièces");
    for (const each of [43, 1.5, 185_000, 2]) expect(found.has(each)).toBe(true);
    expect(found.has(55)).toBe(false);
    expect(numbersIn("185\u202f000 F CFA").has(185_000)).toBe(true);
  });
});
