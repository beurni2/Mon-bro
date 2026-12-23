// S02 / Vocabulaire / Nouveau terme and Modifier's form on Studio's server (src/term-form.ts; ai §17;
// ADR-041; T9, T54, T68): the categories the form offers, picked with their published schema's
// attributes; what was typed checked and made into the contract's StudioVocabularyTermInput, one body
// for one form; a term compared with a body; a change made meanwhile laid under the fields the
// operator left alone; a phrase folded to find the term that holds it; F21's words.
import { describe, expect, it } from "vitest";

import type { StudioCategoryListBody } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import {
  baseOf,
  checkedTerm,
  foldPhrase,
  formCategories,
  holderIn,
  numberOf,
  rebasedTerm,
  refusedWords,
  sameAsBody,
  startOf,
  takenWords,
  typedOf,
  type TermBase,
  type TermTyped,
} from "./term-form.ts";
import { pickTerm, pickVocabularyPage, type PickedTerm } from "./vocabulary.ts";

const named = (value: unknown): unknown => JSON.parse(JSON.stringify(value).replace(/"user_id":"[^"]*",?/gu, ""));
const terms = (): Record<string, unknown>[] =>
  (named(contractExample("listStudioVocabulary", "all")) as { items: Record<string, unknown>[] }).items;
const term = (id: string): PickedTerm => {
  const found = pickTerm(terms().find((one) => one["id"] === id));
  if (found === null) throw new Error(`no ${id}`);
  return found;
};

const BLANK: TermTyped = {
  kind: "category",
  phrase: "",
  category: "",
  attribute: "",
  value: "",
  categories: [],
  reason: "",
};
const typed = (fields: Partial<TermTyped>): TermTyped => ({ ...BLANK, ...fields });

describe("the categories the form offers", () => {
  it("lists each category by its path, with its published schema's attributes and nothing else (T9)", () => {
    const listed = contractExample("listStudioCategories", "all") as StudioCategoryListBody;
    const categories = formCategories(listed.items);
    expect(categories.map((category) => [category.id, category.path])).toEqual([
      ["cat_electronique", "Électronique"],
      ["cat_televiseurs", "Électronique · Téléviseurs"],
    ]);
    // Électronique has no published schema; Téléviseurs its published version 1, never the draft's HDR.
    expect(categories[0]?.attributes).toEqual([]);
    expect(categories[1]?.attributes).toEqual([
      { type: "number", key: "ecran_pouces", label: "Écran", unit: "pouces" },
      { type: "boolean", key: "wifi", label: "Wi-Fi" },
      {
        type: "choice",
        key: "resolution",
        label: "Résolution",
        choices: [
          { value: "hd", label: "HD" },
          { value: "full_hd", label: "Full HD" },
          { value: "uhd_4k", label: "4K" },
        ],
      },
    ]);
    expect(JSON.stringify(categories)).not.toMatch(/saved_by|published_by|entries|draft/u);
  });
});

describe("what was typed", () => {
  it("makes a synonym's body, the phrase and reason trimmed", () => {
    expect(
      checkedTerm(typed({ phrase: "  ventilo ", category: "cat_ventilateurs", reason: " Mot du marché. " })),
    ).toEqual({
      body: { kind: "category", phrase: "ventilo", category_id: "cat_ventilateurs", reason: "Mot du marché." },
    });
  });

  it("makes a value's synonym's body for each type of attribute", () => {
    const value = (attribute: string, typedValue: string) =>
      checkedTerm(
        typed({
          kind: "attribute_value",
          phrase: "full hd",
          category: "cat_televiseurs",
          attribute,
          value: typedValue,
          reason: "Mot courant.",
        }),
      );
    expect(value("choice:resolution", "full_hd")).toEqual({
      body: {
        kind: "attribute_value",
        phrase: "full hd",
        category_id: "cat_televiseurs",
        value: { type: "choice", key: "resolution", value: "full_hd" },
        reason: "Mot courant.",
      },
    });
    expect(value("boolean:wifi", "oui")).toMatchObject({
      body: { value: { type: "boolean", key: "wifi", value: true } },
    });
    expect(value("boolean:wifi", "non")).toMatchObject({
      body: { value: { type: "boolean", key: "wifi", value: false } },
    });
    expect(value("number:ecran_pouces", " 2,5 ")).toMatchObject({
      body: { value: { type: "number", key: "ecran_pouces", value: 2.5 } },
    });
    expect(value("number:ecran_pouces", "43")).toMatchObject({ body: { value: { type: "number", value: 43 } } });
    expect(value("number:ecran_pouces", "quarante")).toEqual({ invalid: { value: "format" } });
    expect(value("boolean:wifi", "peut-être")).toEqual({ invalid: { value: "missing" } });
    expect(value("choice:resolution", "Full HD")).toEqual({ invalid: { value: "missing" } });
    expect(value("choice:resolution", "")).toEqual({ invalid: { value: "missing" } });
    expect(value("text:resolution", "full_hd")).toEqual({ invalid: { attribute: "missing" } });
    expect(value("", "")).toEqual({ invalid: { attribute: "missing" } });
  });

  it("makes a phrase to clarify's body between two to five distinct categories", () => {
    const clarify = (categories: readonly string[]) =>
      checkedTerm(typed({ kind: "clarify", phrase: "portable", categories, reason: "Ambigu." }));
    expect(clarify(["cat_telephones", "cat_ordinateurs", "cat_telephones"])).toEqual({
      body: {
        kind: "clarify",
        phrase: "portable",
        category_ids: ["cat_telephones", "cat_ordinateurs"],
        reason: "Ambigu.",
      },
    });
    expect(clarify(["cat_telephones"])).toEqual({ invalid: { categories: "count" } });
    expect(clarify(["a", "b", "c", "d", "e", "f"])).toEqual({ invalid: { categories: "count" } });
    expect(clarify(["cat_telephones", "cat ordinateurs"])).toEqual({ invalid: { categories: "count" } });
  });

  it("says every field it lacks, and makes no body", () => {
    expect(checkedTerm(BLANK)).toEqual({ invalid: { phrase: "missing", reason: "missing", category: "missing" } });
    expect(checkedTerm(typed({ kind: "alias", phrase: "x", reason: "y" }))).toEqual({ invalid: { kind: "missing" } });
    const long = { category: "cat_x", reason: "Motif." };
    expect(checkedTerm(typed({ ...long, phrase: "x".repeat(61) }))).toEqual({ invalid: { phrase: "tooLong" } });
    expect(checkedTerm(typed({ ...long, phrase: "x".repeat(60) }))).toHaveProperty("body");
    // Counted in characters, as the contract's maxLength is, not in UTF-16 units.
    expect(checkedTerm(typed({ ...long, phrase: "é".normalize("NFC") + "\u{1F4F1}".repeat(59) }))).toHaveProperty(
      "body",
    );
    expect(checkedTerm(typed({ ...long, phrase: "\u{1F4F1}".repeat(61) }))).toEqual({ invalid: { phrase: "tooLong" } });
    expect(checkedTerm(typed({ ...long, phrase: "ven\u202Etilo" }))).toEqual({ invalid: { phrase: "format" } });
    expect(checkedTerm(typed({ ...long, phrase: "frigo", reason: "x".repeat(501) }))).toEqual({
      invalid: { reason: "missing" },
    });
  });

  it("makes the same body from the same form, so a retry sends the same key (T54)", () => {
    const form = typed({ phrase: "frigo", category: "cat_refrigerateurs", reason: "Courant." });
    expect(JSON.stringify(checkedTerm(form))).toBe(JSON.stringify(checkedTerm({ ...form, phrase: " frigo" })));
  });

  it("reads a number with a comma or a point", () => {
    expect([numberOf("2,5"), numberOf("2.5"), numberOf("-3"), numberOf("1e3"), numberOf("")]).toEqual([
      2.5,
      2.5,
      -3,
      null,
      null,
    ]);
  });
});

describe("a term and a body", () => {
  it("starts the change form from the term as read, and says when the form changes nothing", () => {
    const frigo = term("voc_frigo");
    expect(typedOf(frigo)).toEqual(typed({ phrase: "frigo", category: "cat_refrigerateurs" }));
    const same = checkedTerm({ ...typedOf(frigo), reason: "Rien." });
    if (!("body" in same) || same.body.kind !== "category") throw new Error("invalid");
    expect(sameAsBody(frigo, same.body)).toBe(true);
    expect(sameAsBody(frigo, { ...same.body, phrase: "frigos" })).toBe(false);
    expect(sameAsBody(frigo, { ...same.body, category_id: "cat_ventilateurs" })).toBe(false);

    const fullHd = term("voc_full_hd");
    expect(typedOf(fullHd)).toEqual(
      typed({
        kind: "attribute_value",
        phrase: "full hd",
        category: "cat_televiseurs",
        attribute: "choice:resolution",
        value: "full_hd",
      }),
    );
    const value = checkedTerm({ ...typedOf(fullHd), reason: "Rien." });
    if (!("body" in value)) throw new Error("invalid");
    expect(sameAsBody(fullHd, value.body)).toBe(true);
    if (value.body.kind !== "attribute_value") throw new Error("kind");
    expect(sameAsBody(fullHd, { ...value.body, value: { type: "choice", key: "resolution", value: "hd" } })).toBe(
      false,
    );

    const portable = term("voc_portable");
    const clarify = checkedTerm({
      ...typedOf(portable),
      categories: [...typedOf(portable).categories].reverse(),
      reason: "R.",
    });
    if (!("body" in clarify)) throw new Error("invalid");
    expect(sameAsBody(portable, clarify.body)).toBe(true);
    expect(sameAsBody(portable, { ...clarify.body, kind: "category", category_id: "cat_telephones" })).toBe(false);
  });

  it("starts a change from the term as read, with only what the form shows (T9)", () => {
    const fullHd = term("voc_full_hd");
    expect(startOf(fullHd)).toEqual({
      version: fullHd.version,
      phrase: "full hd",
      typed: typedOf(fullHd),
      categories: fullHd.categories.map(({ id, name }) => ({ id, name })),
      value: { label: fullHd.value?.label, display: fullHd.value?.display },
    });
    expect(startOf(term("voc_frigo")).value).toBeNull();
  });

  it("lays a change made meanwhile under the fields the operator left alone, and keeps the ones they changed", () => {
    const frigo = term("voc_frigo");
    const base: TermBase = typedOf(frigo);
    const now: PickedTerm = { ...frigo, version: frigo.version + 1, phrase: "frigidaire" };
    const left = { ...typedOf(frigo), reason: "Motif." };
    // Nothing touched: the term now, the reason kept.
    expect(rebasedTerm(left, base, now)).toEqual({ ...typedOf(now), reason: "Motif." });
    // The category changed, the phrase left: the phrase now comes in.
    const category = { ...left, category: "cat_ventilateurs" };
    expect(rebasedTerm(category, base, now)).toEqual({ ...category, phrase: "frigidaire" });
    // The phrase changed: kept, spaces apart.
    const phrase = { ...left, phrase: " frigos " };
    expect(
      rebasedTerm(phrase, base, { ...now, categories: [{ id: "cat_ventilateurs", name: "Ventilateurs" }] }),
    ).toEqual({
      ...phrase,
      category: "cat_ventilateurs",
    });
    // A value's category, attribute and value go together: one of them changed keeps all three.
    const fullHd = term("voc_full_hd");
    const valueBase = typedOf(fullHd);
    const changedValue = { ...valueBase, value: "uhd_4k", reason: "R." };
    const valueNow: PickedTerm = {
      ...fullHd,
      version: fullHd.version + 1,
      categories: [{ id: "cat_moniteurs", name: "Moniteurs" }],
    };
    expect(rebasedTerm(changedValue, valueBase, valueNow)).toEqual(changedValue);
    // Clarified categories compare as a set.
    const portable = term("voc_portable");
    const reordered = { ...typedOf(portable), categories: [...typedOf(portable).categories].reverse(), reason: "R." };
    const portableNow: PickedTerm = {
      ...portable,
      version: portable.version + 1,
      categories: portable.categories.slice(0, 2),
    };
    expect(rebasedTerm(reordered, typedOf(portable), portableNow).categories).toEqual(typedOf(portableNow).categories);
    // No base: every field as typed.
    expect(rebasedTerm(category, null, now)).toBe(category);
    expect(baseOf({ ...base, phrase: " " })).toBeNull();
    expect(baseOf(base)).toBe(base);
  });
});

describe("a phrase another term holds", () => {
  it("folds accents, case and punctuation, as the contract compares phrases, keeping words apart", () => {
    expect(foldPhrase(" Ventilo ! ")).toBe("ventilo");
    expect(foldPhrase("Glacière")).toBe(foldPhrase("glaciere"));
    expect(foldPhrase("Cœur")).toBe(foldPhrase("coeur"));
    expect(foldPhrase("porte-monnaie")).toBe(foldPhrase("porte monnaie"));
    expect(foldPhrase("tv 43")).not.toBe(foldPhrase("tv43"));
    expect(foldPhrase("…")).toBe("");
  });

  it("finds the active term that holds it, never the term being changed", () => {
    const page = pickVocabularyPage(named(contractExample("listStudioVocabulary", "all")));
    if (page === null) throw new Error("page");
    expect(holderIn(page, "Ventilo", null)).toEqual({
      id: "voc_ventilo",
      phrase: "ventilo",
      kind: "category",
      catalog: "Ventilateurs",
    });
    expect(holderIn(page, "ventilo", "voc_ventilo")).toBeNull();
    expect(holderIn(page, "ventilateur", null)).toBeNull();
    expect(holderIn(page, "?", null)).toBeNull();
    const retired = { ...page, items: page.items.map((one) => ({ ...one, status: "retired" as const })) };
    expect(holderIn(retired, "ventilo", null)).toBeNull();
  });

  it("names the holder in F21's words, by its kind", () => {
    const holder = { id: "voc_ventilo", phrase: "ventilo", catalog: "Ventilateurs" };
    expect(takenWords({ ...holder, kind: "category" })).toBe("Ce terme existe déjà comme synonyme de Ventilateurs.");
    expect(takenWords({ ...holder, kind: "attribute_value", catalog: "Téléviseurs · Résolution\u00a0: Full HD" })).toBe(
      "Ce terme existe déjà comme synonyme de Téléviseurs · Résolution\u00a0: Full HD.",
    );
    expect(takenWords({ ...holder, kind: "clarify", catalog: "Téléphones · Ordinateurs" })).toBe(
      "Ce terme existe déjà comme phrase à clarifier\u00a0: Téléphones · Ordinateurs.",
    );
    expect(takenWords(null)).toBe("Ce terme existe déjà dans le vocabulaire.");
  });
});

describe("F21's words", () => {
  it("counts the fields refused in words", () => {
    expect(refusedWords(1)).toBe("La validation a refusé un champ.");
    expect(refusedWords(2)).toBe("La validation a refusé deux champs.");
    expect(refusedWords(7)).toBe("La validation a refusé sept champs.");
  });
});
