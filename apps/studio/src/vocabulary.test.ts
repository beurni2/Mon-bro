// S02 / Mots des acheteurs's pickers and words (ai §16.2, §17; ADR-041; T9, T68): the contract's examples
// picked field by field, an answer the contract doesn't allow refused rather than guessed, the
// operator kept by name only, the filters and cursor as the address carries them, and a retirement's
// body made from what was typed.
import { describe, expect, it } from "vitest";

import { contractExample } from "./contract-examples.ts";
import {
  catalogWords,
  cursorOf,
  filtersOf,
  kindWords,
  pickTerm,
  pickTermDetail,
  pickVocabularyPage,
  retireBody,
  retireTypedOf,
  statusWords,
  termHref,
  termIdOf,
  vocabularyHref,
  vocabularyPath,
  vocabularyPlaceOf,
  type PickedTerm,
} from "./vocabulary.ts";

/** As call() keeps an answer: each operator by name only (src/operators.ts). */
const named = (value: unknown): unknown => JSON.parse(JSON.stringify(value).replace(/"user_id":"[^"]*",?/gu, ""));
const listed = () => named(contractExample("listStudioVocabulary", "all")) as { items: Record<string, unknown>[] };
const detail = () =>
  named(contractExample("getStudioVocabularyTerm", "portable")) as {
    term: Record<string, unknown>;
    changes: Record<string, unknown>[];
  };
const present = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error("absent");
  return value;
};
const firstTerm = (): Record<string, unknown> => present(listed().items[0]);

describe("a page of terms", () => {
  it("keeps the contract's example in the API's order, each term as the page shows it", () => {
    const page = present(pickVocabularyPage(listed()));
    expect(page.next).toBeNull();
    expect(
      page.items.map((term) => [term.phrase, kindWords(term.kind), catalogWords(term), statusWords(term.status)]),
    ).toEqual([
      ["frigo", "Une catégorie", "Réfrigérateurs", "Utilisé"],
      ["full hd", "Une valeur", "Téléviseurs · Résolution\u00a0: Full HD", "Utilisé"],
      ["portable", "Plusieurs catégories, au choix", "Téléphones ou Ordinateurs", "Utilisé"],
      ["ventilo", "Une catégorie", "Ventilateurs", "Utilisé"],
    ]);
    expect(page.items[0]).toEqual({
      id: "voc_frigo",
      version: 1,
      kind: "category",
      phrase: "frigo",
      status: "active",
      savedAt: "2026-12-01T11:00:00Z",
      // The contract's examples name the founder by account only: no name to show.
      savedBy: null,
      categories: [{ id: "cat_refrigerateurs", name: "Réfrigérateurs" }],
      value: null,
    } satisfies PickedTerm);
    expect(pickVocabularyPage(named(contractExample("listStudioVocabulary", "empty")))).toEqual({
      items: [],
      next: null,
    });
  });

  it("keeps no field it doesn't read, and never an operator's id (T9)", () => {
    const answer = listed();
    const planted = {
      ...answer,
      items: answer.items.map((term) => ({
        ...term,
        saved_by: { user_id: "usr_PLANTED", display_name: "Ben" },
        raw: "PLANTED",
      })),
      next_cursor: "page-2",
      server_note: "PLANTED",
    };
    const page = present(pickVocabularyPage(planted));
    expect(JSON.stringify(page)).not.toContain("PLANTED");
    expect(page.next).toBe("page-2");
  });

  it("refuses a page the contract doesn't allow", () => {
    const answer = listed();
    const term = firstTerm();
    const refused = [
      null,
      { items: "none" },
      { ...answer, next_cursor: "" },
      { ...answer, next_cursor: "x".repeat(513) },
      { items: [term, term] },
      { items: Array.from({ length: 101 }, (_, index) => ({ ...term, id: `voc_${String(index)}` })) },
      { items: [{ ...term, kind: "alias" }] },
      { items: [{ ...term, status: "draft" }] },
      { items: [{ ...term, id: "voc frigo" }] },
      { items: [{ ...term, version: 0 }] },
      { items: [{ ...term, version: 1.5 }] },
      { items: [{ ...term, phrase: " " }] },
      { items: [{ ...term, phrase: "fri\u202Ego" }] },
      { items: [{ ...term, saved_at: "2026-12-01T25:00:00Z" }] },
      { items: [{ ...term, saved_by: "Ben" }] },
      { items: [{ ...term, saved_by: { display_name: 7 } }] },
      { items: [{ ...term, category: { id: "cat_x" } }] },
    ];
    for (const value of refused) expect(pickVocabularyPage(value), JSON.stringify(value)).toBeNull();
  });

  it("refuses a clarification with fewer than two categories, more than five, or one twice", () => {
    const portable = present(listed().items.find((term) => term["id"] === "voc_portable"));
    const categories = portable["categories"] as unknown[];
    const one = present(categories[0]);
    expect(pickTerm({ ...portable, categories: [one] })).toBeNull();
    expect(pickTerm({ ...portable, categories: [one, one] })).toBeNull();
    expect(
      pickTerm({
        ...portable,
        categories: Array.from({ length: 6 }, (_, index) => ({
          id: `cat_${String(index)}`,
          name: `C${String(index)}`,
        })),
      }),
    ).toBeNull();
  });

  it("keeps a value's attribute and value, for the term's form, and refuses one of another type", () => {
    const fullHd = present(listed().items.find((term) => term["id"] === "voc_full_hd"));
    expect(pickTerm(fullHd)?.value).toEqual({
      type: "choice",
      key: "resolution",
      value: "full_hd",
      label: "Résolution",
      display: "Full HD",
    });
    const value = fullHd["value"] as object;
    expect(pickTerm({ ...fullHd, value: { ...value, type: "number", value: 43 } })?.value).toMatchObject({
      type: "number",
      value: 43,
    });
    expect(pickTerm({ ...fullHd, value: { ...value, type: "boolean", value: false } })?.value).toMatchObject({
      type: "boolean",
      value: false,
    });
    expect(pickTerm({ ...fullHd, value: undefined })).toBeNull();
    expect(pickTerm({ ...fullHd, value: { ...value, type: "text" } })).toBeNull();
    expect(pickTerm({ ...fullHd, value: { ...value, display: "" } })).toBeNull();
    expect(pickTerm({ ...fullHd, value: { ...value, key: "Résolution" } })).toBeNull();
    expect(pickTerm({ ...fullHd, value: { ...value, value: 43 } })).toBeNull();
    expect(pickTerm({ ...fullHd, value: { ...value, type: "number" } })).toBeNull();
    expect(pickTerm({ ...fullHd, value: { ...value, type: "boolean", value: "oui" } })).toBeNull();
  });

  it("names an operator with no name as having none", () => {
    expect(pickTerm({ ...firstTerm(), saved_by: {} })?.savedBy).toBeNull();
    expect(pickTerm({ ...firstTerm(), saved_by: { display_name: "" } })?.savedBy).toBeNull();
  });
});

describe("a term and its history", () => {
  it("keeps the contract's example: the term, then each change with who, when and why", () => {
    const picked = present(pickTermDetail(detail()));
    expect(picked.term.phrase).toBe("portable");
    expect(picked.changes).toEqual([
      {
        version: 1,
        action: "created",
        reason: "Ambigu en ville : téléphone ou ordinateur",
        by: null,
        at: "2026-12-01T11:00:00Z",
      },
    ]);
  });

  it("keeps a reason over several lines, and refuses a history Studio wouldn't show", () => {
    const answer = detail();
    const change = present(answer.changes[0]);
    expect(
      pickTermDetail({ ...answer, changes: [{ ...change, reason: "Première ligne\nseconde ligne" }] })?.changes[0]
        ?.reason,
    ).toBe("Première ligne\nseconde ligne");
    const refused = [
      { ...answer, changes: [{ ...change, version: 2 }] },
      { ...answer, changes: [change, change] },
      { ...answer, changes: [{ ...change, action: "archived" }] },
      { ...answer, changes: [{ ...change, reason: "" }] },
      { ...answer, changes: [{ ...change, reason: "x".repeat(501) }] },
      { ...answer, changes: [{ ...change, reason: "a\u202Eb" }] },
      { ...answer, changes: [{ ...change, at: "hier" }] },
      { ...answer, changes: "none" },
      { ...answer, term: { ...answer.term, kind: "alias" } },
    ];
    for (const value of refused) expect(pickTermDetail(value), JSON.stringify(value)).toBeNull();
  });
});

describe("the page's address", () => {
  it("reads the filters as the page writes them, and nothing else", () => {
    expect(filtersOf({})).toEqual({ kind: null, q: null });
    expect(filtersOf({ type: "clarifier", recherche: "  port " })).toEqual({ kind: "clarify", q: "port" });
    expect(filtersOf({ type: "clarify", recherche: "" })).toEqual({ kind: null, q: null });
    expect(filtersOf({ type: ["valeur"], recherche: "x".repeat(61) })).toEqual({ kind: null, q: null });
    expect(filtersOf({ recherche: "fri\u0000go" })).toEqual({ kind: null, q: null });
  });

  it("writes the page's and the API's addresses with the same filters and cursor", () => {
    const filters = { kind: "attribute_value", q: "full hd" } as const;
    expect(vocabularyHref({ kind: null, q: null })).toBe("/catalogue/vocabulaire");
    expect(vocabularyHref(filters, "page-2/x")).toBe(
      "/catalogue/vocabulaire?recherche=full+hd&type=valeur&curseur=page-2%2Fx",
    );
    expect(vocabularyPath({ kind: null, q: null })).toBe("/v1/studio/ai/vocabulary");
    expect(vocabularyPath(filters, "page-2/x")).toBe(
      "/v1/studio/ai/vocabulary?kind=attribute_value&q=full+hd&cursor=page-2%2Fx",
    );
    expect(cursorOf("page-2")).toBe("page-2");
    expect(cursorOf("")).toBeNull();
    expect(cursorOf(["page-2"])).toBeNull();
  });

  it("takes a term's id only as the contract writes one", () => {
    expect(termIdOf("voc_frigo")).toBe("voc_frigo");
    expect(termIdOf("voc/frigo")).toBeNull();
    expect(termIdOf("")).toBeNull();
    expect(termHref("voc_frigo")).toBe("/catalogue/vocabulaire/voc_frigo");
  });

  it("carries where a term was opened from in its address, read back as the list reads its own", () => {
    const place = { filters: { kind: "clarify", q: "port" }, cursor: "page-2/x" } as const;
    expect(termHref("voc_portable", place)).toBe(
      "/catalogue/vocabulaire/voc_portable?recherche=port&type=clarifier&curseur=page-2%2Fx",
    );
    expect(termHref("voc_portable", place, { below: "modifier" })).toBe(
      "/catalogue/vocabulaire/voc_portable/modifier?recherche=port&type=clarifier&curseur=page-2%2Fx",
    );
    expect(termHref("voc_portable", null, { done: "cree" })).toBe("/catalogue/vocabulaire/voc_portable?cree=1");
    expect(vocabularyPlaceOf({ recherche: "port", type: "clarifier", curseur: "page-2/x" })).toEqual(place);
    expect(vocabularyPlaceOf({ recherche: "", type: "", curseur: "" })).toEqual({
      filters: { kind: null, q: null },
      cursor: null,
    });
  });
});

describe("a retirement's body", () => {
  it("is the reason trimmed, or nothing without one", () => {
    expect(retireBody(retireTypedOf({ reason: "  À vérifier.\n" }))).toEqual({ reason: "À vérifier." });
    expect(retireBody(retireTypedOf({ reason: " " }))).toBeNull();
    expect(retireBody(retireTypedOf({ reason: 7 }))).toBeNull();
    expect(retireBody(retireTypedOf({}))).toBeNull();
  });
});
