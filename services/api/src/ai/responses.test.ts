// Each mode's response as a live model's JSON Mode is given it (docs/plans/stage-2a-live.md section 3; ai
// §12.2; T67): it takes what the server's validation takes, with every key, and none of what no context could
// make right. The validation stays the judge of ids, values and numbers.
import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";
import type { Attribute } from "../category-schema.ts";
import type { AiMode } from "./models.ts";
import { firstDraft } from "./offer.ts";
import { contextOf, offerContextOf, selectionContextOf } from "./prompts.ts";
import { RESPONSES } from "./responses.ts";
import { firstFilters } from "./selection.ts";
import { firstTerms } from "./sessions.ts";
import { validated, validatedOffer, validatedSelection } from "./validate.ts";

const about = { required: false, on_card: true, comparison: "equal" } as const;
const TV: readonly Attribute[] = [
  { ...about, type: "number", key: "ecran_pouces", label: "Écran", unit: "pouces" },
  { ...about, type: "boolean", key: "wifi", label: "Wi-Fi" },
  { ...about, type: "choice", key: "couleur", label: "Couleur", choices: [{ value: "noir", label: "Noir" }] },
  { ...about, type: "number", key: "hdmi", label: "Ports HDMI", unit: "ports" },
];
const CATALOG = {
  categories: [
    { id: "cat_tv", name: "Téléviseurs" },
    { id: "cat_radio", name: "Radios" },
  ],
  products: [{ entry_id: "ent_tv", version: 3, kind: "family", title: "Smart TV", category_id: "cat_tv" }],
  schemas: [{ categoryId: "cat_tv", attributes: TV }],
  vocabulary: [],
} as const;
const said = (value: unknown) => ({ value, source: "explicit" });

/** Each mode's context, its validation, and answers it takes that use every key and every shape between them. */
const MODES: Readonly<
  Record<
    AiMode,
    {
      readonly check: (answer: string) => object;
      readonly good: readonly Record<string, unknown>[];
      /** What this mode's validation refuses and another's takes, or would. */
      readonly bad: readonly Record<string, unknown>[];
    }
  >
> = {
  individual_search: {
    check: (answer) =>
      validated(
        answer,
        contextOf({ ...CATALOG, terms: firstTerms(null), words: "2 télés 43 pouces wifi noires, 185 000 maximum" }),
      ),
    good: [
      {
        category: { id: "cat_tv", source: "explicit" },
        product: { entry_id: "ent_tv", version: 3, source: "inferred" },
        requirements: [
          { key: "ecran_pouces", value: 43, importance: "required", source: "explicit" },
          { key: "wifi", value: true, importance: "preferred", source: "explicit" },
          { key: "couleur", value: "noir", importance: "required", source: "inferred" },
        ],
        unknown_keys: ["hdmi"],
        condition: said("either"),
        quantity: said(2),
        max_total_xof: said(185_000),
        next: "review_requirements",
      },
      {
        next: "clarify",
        clarification: { reason: "ambiguous_term", category_ids: ["cat_tv", "cat_radio"] },
      },
      ...["condition", "quantity", "max_total_xof"].map((field) => ({
        next: "clarify",
        clarification: { reason: "conflicting_values", field },
      })),
      {
        category: { id: "cat_tv", source: "explicit" },
        next: "clarify",
        clarification: { reason: "negation", key: "wifi" },
      },
      { next: "clarify", clarification: { reason: "unknown_specification" } },
      { next: "manual_input_required" },
    ],
    // A budget is only ever said (T8).
    bad: [{ max_total_xof: { value: 185_000, source: "inferred" }, next: "review_requirements" }],
  },
  merchant_product_selection: {
    check: (answer) =>
      validatedSelection(
        answer,
        selectionContextOf({
          ...CATALOG,
          brands: ["Écranor"],
          filters: firstFilters(null),
          words: "les Écranor 43 pouces wifi neuves",
        }),
      ),
    good: [
      {
        category: { id: "cat_tv", source: "explicit" },
        brand: said("Écranor"),
        attributes: [
          { key: "ecran_pouces", value: 43, source: "explicit" },
          { key: "wifi", value: true, source: "inferred" },
        ],
        unknown_keys: ["hdmi"],
        condition: said("new"),
        next: "retrieve_matches",
      },
      { next: "clarify", clarification: { reason: "conflicting_values", field: "condition" } },
    ],
    bad: [
      { condition: said("either"), next: "retrieve_matches" },
      { next: "clarify", clarification: { reason: "conflicting_values", field: "quantity" } },
    ],
  },
  merchant_private_offer: {
    check: (answer) =>
      validatedOffer(
        answer,
        offerContextOf({
          lead: {
            title: "Smart TV",
            requirements: [{ key: "wifi", label: "Wi-Fi", display: "Oui", importance: "required" }],
            condition: "new",
            warranty: "required",
            quantity: 1,
            revision: 1,
            expiresAt: "2026-12-24T10:00:00.000Z",
          },
          registrations: [{ id: "reg_neuf", title: "Smart TV", condition: "new", alternative: false }],
          draft: firstDraft(),
          words: "145 000, garantie 6 mois, valable 3 jours ou 48 heures, c'est quoi le wifi ?",
        }),
      ),
    good: [
      {
        registration_id: said("reg_neuf"),
        unit_price_xof: said(145_000),
        warranty_months: said(6),
        valid_for: { days: 3, source: "explicit" },
        explain: "wifi",
        next: "review_requirements",
      },
      { valid_for: { hours: 48, source: "inferred" }, next: "review_requirements" },
    ],
    bad: [{ unit_price_xof: said("145 000"), next: "review_requirements" }],
  },
};

describe.each(Object.entries(MODES))("%s's response", (mode, { check, good, bad }) => {
  const schema = Schema.Compile(RESPONSES[mode as AiMode]);

  it("takes what the validation takes, every key of it used", () => {
    for (const answer of good) {
      expect(check(JSON.stringify(answer))).toHaveProperty("ok");
      expect(schema.Check(answer), JSON.stringify(answer)).toBe(true);
    }
    const used = new Set(good.flatMap((answer) => Object.keys(answer)));
    expect([...used].sort()).toEqual(Object.keys(RESPONSES[mode as AiMode].properties).sort());
  });

  it("refuses what the validation refuses whatever the context: a missing or unknown key, a source or a next of its own", () => {
    const [first = {}] = good;
    const without = Object.fromEntries(Object.entries(first).filter(([key]) => key !== "next"));
    const wrong: unknown[] = [...bad, without, [first], "text", { ...first, price: 1 }, { ...first, next: "buy" }];
    // Each value with a key more, and with a source nobody gives.
    for (const [key, value] of Object.entries(first)) {
      if (typeof value !== "object" || value === null || Array.isArray(value)) continue;
      wrong.push({ ...first, [key]: { ...value, note: "x" } }, { ...first, [key]: { ...value, source: "guessed" } });
    }
    for (const answer of wrong) {
      expect(check(JSON.stringify(answer)), JSON.stringify(answer)).toHaveProperty("problems");
      expect(schema.Check(answer), JSON.stringify(answer)).toBe(false);
    }
  });

  it("is plain JSON Schema on the wire, without a word of the catalog", () => {
    const text = JSON.stringify(RESPONSES[mode as AiMode]);
    expect(JSON.parse(text)).toMatchObject({ type: "object", required: ["next"], additionalProperties: false });
    expect(text).not.toMatch(/~|cat_|\$ref/u);
  });
});
