// Each mode's answer as a live model's JSON Mode is given its shape (docs/plans/stage-2a-live.md section 3; ai
// §12.2; T67; ADR-069): it takes what the server's validation takes, with every key, and none of what no words
// could make right. The validation stays the judge of ids, values and numbers.
import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";
import type { Attribute } from "../category-schema.ts";
import { validatedTerms } from "./campaign.ts";
import { FIRST_DAILY_FILTERS } from "./daily.ts";
import type { AiMode } from "./models.ts";
import { firstDraft } from "./offer.ts";
import { contextOf, dailyContextOf, offerContextOf, selectionContextOf, termsContextOf } from "./prompts.ts";
import { shapeOf } from "./responses.ts";
import { firstFilters } from "./selection.ts";
import { firstTerms } from "./sessions.ts";
import { validated, validatedDaily, validatedOffer, validatedSelection } from "./validate.ts";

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

const fact = (said_: string, what: string, value: unknown, how?: string) => ({
  said: said_,
  what,
  ...(how === undefined ? {} : { how }),
  value,
});

interface Mode {
  readonly context: string;
  readonly check: (answer: string, context: string) => object;
  /** Answers the validation takes, that use every key and every shape between them. */
  readonly good: readonly Record<string, unknown>[];
  /** What this mode's validation refuses whatever the words. */
  readonly bad: readonly Record<string, unknown>[];
}
const MODES: Readonly<Record<AiMode, Mode>> = {
  individual_search: {
    check: validated,
    context: contextOf({
      ...CATALOG,
      terms: firstTerms(null),
      words: "2 télés 43 pouces neuves, wifi si possible, pas noires, 185 000 maximum, hdmi je ne sais pas",
    }),
    good: [
      { facts: [] },
      {
        facts: [
          fact("2", "QUANTITY", 2),
          fact("télés", "CATEGORY", "cat_tv"),
          fact("télés", "PRODUCT", "ent_tv"),
          fact("43 pouces", "ecran_pouces", 43),
          fact("neuves", "CONDITION", "new"),
          fact("wifi si possible", "wifi", true, "wish"),
          fact("noires", "couleur", "noir", "not"),
          fact("185 000 maximum", "BUDGET", 185_000),
          fact("hdmi je ne sais pas", "hdmi", null, "unknown"),
          fact("télés", "OTHER", null),
        ],
      },
    ],
    bad: [{ facts: [fact("télés", "BRAND", "Écranor")] }],
  },
  merchant_product_selection: {
    check: validatedSelection,
    context: selectionContextOf({
      ...CATALOG,
      brands: ["Écranor"],
      filters: firstFilters(null),
      words: "les télés Écranor 43 pouces wifi neuves",
    }),
    good: [
      { facts: [] },
      {
        facts: [
          fact("télés", "CATEGORY", "cat_tv"),
          fact("Écranor", "BRAND", "Écranor"),
          fact("43 pouces", "ecran_pouces", 43),
          fact("neuves", "CONDITION", "new"),
          fact("wifi", "OTHER", null),
        ],
      },
    ],
    // No product, quantity or budget in Mes produits.
    bad: ["PRODUCT", "QUANTITY", "BUDGET", "prix"].map((what) => ({ facts: [fact("43 pouces", what, 43)] })),
  },
  daily_price_search: {
    check: validatedDaily,
    context: dailyContextOf({
      ...CATALOG,
      names: ["Smart TV"],
      brands: ["Écranor"],
      grades: ["Série 6"],
      filters: FIRST_DAILY_FILTERS,
      words: "la smart tv Écranor série 6 wifi 43 pouces, 25 kg, hdmi je ne sais pas, 150 000 F",
    }),
    good: [
      { facts: [] },
      {
        facts: [
          fact("smart tv", "NAME", "smart tv"),
          fact("tv", "CATEGORY", "cat_tv"),
          fact("Écranor", "BRAND", "Écranor"),
          fact("série 6", "GRADE", "Série 6"),
          fact("wifi", "wifi", true),
          fact("43 pouces", "ecran_pouces", 43),
          fact("25 kg", "PACK", null),
          fact("hdmi je ne sais pas", "hdmi", null, "unknown"),
          fact("150 000 F", "OTHER", null),
        ],
      },
    ],
    // No product's id, condition, quantity, budget or price in Le Prix du Jour.
    bad: ["PRODUCT", "CONDITION", "QUANTITY", "BUDGET", "prix"].map((what) => ({
      facts: [fact("150 000 F", what, 150_000)],
    })),
  },
  merchant_offering_plan_creation: {
    check: validatedTerms,
    context: termsContextOf(
      "30 pièces, au moins 10 acheteurs, 15 000 au début, acompte 3 000, garantie 6 mois, fin vendredi, retrait lundi",
    ),
    good: [
      { facts: [] },
      {
        facts: [
          fact("30 pièces", "PLACES", 30),
          fact("au moins 10 acheteurs", "MINIMUM", 10),
          fact("15 000 au début", "PRICE", 15_000),
          fact("acompte 3 000", "DEPOSIT", 3_000),
          fact("garantie 6 mois", "WARRANTY", 6),
          fact("fin vendredi", "END", null),
          fact("retrait lundi", "PICKUP", null),
          fact("30 pièces", "FULL", null),
          fact("30 pièces", "OTHER", null),
        ],
      },
    ],
    // Nothing of a product, a category or a budget in a plan's terms.
    bad: ["PRODUCT", "CATEGORY", "BUDGET", "prix"].map((what) => ({ facts: [fact("30 pièces", what, 30)] })),
  },
  merchant_private_offer: {
    check: validatedOffer,
    context: offerContextOf({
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
    bad: [
      { unit_price_xof: said("145 000"), next: "review_requirements" },
      { unit_price_xof: said(145_000) },
      { next: "buy" },
      { warranty_months: { ...said(6), note: "x" }, next: "review_requirements" },
      { warranty_months: { value: 6, source: "guessed" }, next: "review_requirements" },
    ],
  },
};

describe.each(Object.entries(MODES))("%s's answer", (mode, { check, context, good, bad }) => {
  const shape = shapeOf(mode as AiMode, context);
  const schema = Schema.Compile(shape);

  it("takes what the validation takes, every key of it used", () => {
    for (const answer of good) {
      const checked = check(JSON.stringify(answer), context);
      expect(checked, JSON.stringify(checked)).toHaveProperty("ok");
      expect(checked).not.toHaveProperty("problems");
      expect(checked).not.toHaveProperty("invented");
      expect(schema.Check(answer), JSON.stringify(answer)).toBe(true);
    }
    const used = new Set(good.flatMap((answer) => Object.keys(answer)));
    expect([...used].sort()).toEqual(Object.keys(shape.properties).sort());
  });

  it("refuses what the validation refuses whatever the words: another key, another kind of value", () => {
    const [, first = {}] = good;
    const wrong: unknown[] = [...bad, [first], "text", { ...first, price: 1 }];
    const facts = Array.isArray(first["facts"]) ? (first["facts"] as Record<string, unknown>[]) : [];
    for (const [at, each] of facts.entries()) {
      for (const worse of [
        { ...each, note: "x" },
        { ...each, how: "guessed" },
        { ...each, value: [1] },
        { ...each, said: 1 },
        Object.fromEntries(Object.entries(each).filter(([key]) => key !== "said")),
      ]) {
        wrong.push({ facts: facts.map((one, k) => (k === at ? worse : one)) });
      }
    }
    if (facts.length > 0) wrong.push({ facts: Array.from({ length: 13 }, () => facts[0]) });
    for (const answer of wrong) {
      expect(check(JSON.stringify(answer), context), JSON.stringify(answer)).toHaveProperty("problems");
      expect(schema.Check(answer), JSON.stringify(answer)).toBe(false);
    }
  });

  it("is plain JSON Schema on the wire, with no word, id or name of the context's but its keys (T68)", () => {
    const text = JSON.stringify(shape);
    expect(JSON.parse(text)).toMatchObject({ type: "object", additionalProperties: false });
    expect(text).not.toMatch(/~|cat_|ent_|\$ref|Smart|Écran|noir|maximum/u);
  });
});
