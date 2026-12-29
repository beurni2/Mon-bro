// S02's catalog entries in words, and the body that publishes a draft (cat §2, §3; T64; FQ53).
import { CatalogPublication } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import type { CatalogEntryBody, PublishPreviewBody } from "./api.ts";
import {
  attributeText,
  blockingChecks,
  catalogHref,
  catalogQuery,
  conditionsText,
  duplicatesStop,
  entryHref,
  entryIdOf,
  entryPlaceOf,
  filtersOf,
  FROM_LIST,
  kindWords,
  listLine,
  NAMED_MAX,
  NO_FILTERS,
  probableDuplicates,
  publishBody,
  stateWords,
  titleOf,
  versionLine,
  wordsOf,
  type EntryVersion,
  cardImage,
} from "./entries.ts";
import { changesOf, identityKept, photoAlone } from "./entry-changes.ts";

// An operator as call() keeps it (src/operators.ts): its name alone, here none.
const founder = {};

/** A copy without some optional fields (exactOptionalPropertyTypes forbids setting them undefined). */
function without<T extends object, K extends keyof T>(value: T, ...keys: readonly K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key as K))) as Omit<T, K>;
}
const screen = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  value: 43,
  display: "43 pouces",
  on_card: true,
} as const;
const wifi = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true } as const;

/** The photos a version shows, the first its main one. */
const pictured = (...ids: readonly [string, ...string[]]) => ({
  image: { id: ids[0], kind: "exact" as const },
  images: ids.map((id) => ({ id, kind: "exact" as const })),
});
const version = (fields: Partial<EntryVersion> = {}): EntryVersion => ({
  number: 2,
  title: "Télésahel 43TS · 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  pack: { count: 1 },
  generic: false,
  attributes: [screen, wifi],
  conditions: ["new", "used"],
  aliases: [],
  schema_version: 1,
  ready_for_review: true,
  saved_at: "2026-12-02T08:35:00Z",
  saved_by: founder,
  ...fields,
});

const entry = (fields: Partial<CatalogEntryBody> = {}): CatalogEntryBody => ({
  id: "var_telesahel_43ts",
  kind: "variant",
  state: "published",
  category_id: "cat_televiseurs",
  family: { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" },
  published: version({ number: 1, attributes: [screen], ready_for_review: false }),
  draft: version(),
  registrations: 1,
  version: 3,
  created_at: "2026-12-01T10:20:00Z",
  updated_at: "2026-12-02T08:35:00Z",
  ...fields,
});

const preview = (fields: Partial<PublishPreviewBody> = {}): PublishPreviewBody => ({
  entry_id: "var_telesahel_43ts",
  draft_number: 2,
  checks: [
    { check: "schema", passed: true },
    { check: "required_attributes", passed: true },
    { check: "image", passed: true },
    { check: "duplicates", passed: true },
    { check: "conditions", passed: true },
    { check: "family", passed: true },
  ],
  publishable: true,
  duplicates: [],
  card: {
    kind: "variant",
    id: "var_telesahel_43ts",
    title: "Télésahel 43TS · 43 pouces",
    brand: "Télésahel",
    model: "43TS",
    generic: false,
    pack: { count: 1 },
    attributes: [screen, wifi],
    status: "published",
    version: 2,
    category_id: "cat_televiseurs",
    schema_version: 1,
    family: { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" },
    conditions: ["new", "used"],
  },
  server_time: "2026-12-02T08:40:00Z",
  ...fields,
});

describe("the catalog list's filters", () => {
  it("reads only the filters a link may name, each checked", () => {
    expect(filtersOf({ q: "  télé   43 ", type: "family", statut: "draft", categorie: "cat_televiseurs" })).toEqual({
      q: "télé 43",
      state: "draft",
      category: "cat_televiseurs",
      followed: null,
    });
    expect(filtersOf({ prix: "suivis" }).followed).toBe(true);
    expect(filtersOf({ prix: "non-suivis" }).followed).toBe(false);
    expect(filtersOf({ prix: "true" })).toEqual(NO_FILTERS);
    expect(filtersOf({ q: "   ", type: "famille", statut: "merged", categorie: "../x" })).toEqual(NO_FILTERS);
    // An address kept from before ADR-073 names a state Studio no longer filters by.
    expect(filtersOf({ statut: "review" })).toEqual(NO_FILTERS);
    expect(filtersOf({ q: ["a", "b"] })).toEqual(NO_FILTERS);
  });

  it("keeps the words to the contract's 100 characters", () => {
    expect(wordsOf("x".repeat(140))).toHaveLength(100);
    expect(wordsOf(undefined)).toBeNull();
  });

  it("writes Studio's address and the API's query from the same filters", () => {
    const filters = { q: "télé 43", state: "draft", category: "cat_televiseurs", followed: null } as const;
    expect(catalogHref(filters, "c2")).toBe(
      "/catalogue/produits?q=t%C3%A9l%C3%A9+43&statut=draft&categorie=cat_televiseurs&curseur=c2",
    );
    expect(catalogQuery(filters, "c2")).toBe("?q=t%C3%A9l%C3%A9+43&state=draft&category_id=cat_televiseurs&cursor=c2");
    expect(catalogHref({ ...NO_FILTERS, followed: true })).toBe("/catalogue/produits?prix=suivis");
    expect(catalogQuery({ ...NO_FILTERS, followed: true })).toBe("?followed=true");
    expect(catalogHref({ ...NO_FILTERS, followed: false })).toBe("/catalogue/produits?prix=non-suivis");
    expect(catalogQuery({ ...NO_FILTERS, followed: false })).toBe("?followed=false");
    expect(catalogHref(NO_FILTERS)).toBe("/catalogue/produits");
    expect(catalogQuery(NO_FILTERS)).toBe("");
  });

  it("keeps the list as it was, and the shop's proposal, in the addresses of a product's pages", () => {
    const place = entryPlaceOf({
      q: " télé ",
      statut: "draft",
      categorie: "cat_televiseurs",
      curseur: "c2",
      proposition: "cpr_1",
      cree: "1",
    });
    const kept = "q=t%C3%A9l%C3%A9&statut=draft&categorie=cat_televiseurs&curseur=c2&proposition=cpr_1";
    expect(entryHref("var_1", place)).toBe(`/catalogue/produits/var_1?${kept}`);
    expect(entryHref("var_1", place, "modifier")).toBe(`/catalogue/produits/var_1/modifier?${kept}`);
    expect(entryHref("var_1", place, null, "enregistre")).toBe(`/catalogue/produits/var_1?${kept}&enregistre=1`);
    expect(entryHref("var_1")).toBe("/catalogue/produits/var_1");
    expect(entryPlaceOf({ statut: "merged", categorie: "../x", proposition: "../x", curseur: "" })).toEqual(FROM_LIST);
  });

  it("takes only ids the contract writes", () => {
    expect(entryIdOf("var_telesahel_43ts")).toBe("var_telesahel_43ts");
    expect(entryIdOf("var/../x")).toBeNull();
    expect(entryIdOf("")).toBeNull();
  });
});

describe("a version in words", () => {
  it("names an attribute with its label and its value, a no-break space before the colon", () => {
    expect(attributeText(screen)).toBe("Écran : 43 pouces");
  });

  it("says which conditions a variant allows", () => {
    expect(conditionsText(["new"])).toBe("Neuf");
    expect(conditionsText(["used"])).toBe("Occasion");
    expect(conditionsText(["used", "new"])).toBe("Neuf ou occasion");
    expect(conditionsText(undefined)).toBeNull();
  });

  it("sets a variant apart by brand, model and pack, a generic one as such, a family by its values", () => {
    expect(versionLine("variant", version())).toBe("Télésahel · 43TS · À l’unité");
    expect(versionLine("variant", { ...without(version(), "brand", "model"), generic: true })).toBe(
      "Sans marque · À l’unité",
    );
    expect(versionLine("family", version({ attributes: [screen] }))).toBe("Écran : 43 pouces");
    expect(versionLine("variant", undefined)).toBe("");
  });

  it("names a variant exact or generic, and a family as such (FQ53)", () => {
    expect(kindWords("variant", version())).toBe("Produit exact");
    expect(kindWords("variant", version({ generic: true }))).toBe("Produit exact, sans marque");
    expect(kindWords("family", version())).toBe("Produit général");
  });

  it("never hides a published entry's pending draft behind its state", () => {
    // Its draft was marked ready for review, before Studio dropped the mark (ADR-073).
    expect(entry().draft?.ready_for_review).toBe(true);
    expect(stateWords(entry())).toEqual(["Publié", "Nouvelle version pas encore visible"]);
    expect(stateWords(without(entry({ state: "review" }), "published"))).toEqual(["Brouillon · pas encore visible"]);
    expect(stateWords(entry({ draft: version({ ready_for_review: false }) }))).toEqual([
      "Publié",
      "Nouvelle version pas encore visible",
    ]);
    expect(stateWords(without(entry(), "draft"))).toEqual(["Publié"]);
    expect(stateWords(without(entry({ state: "draft" }), "published"))).toEqual(["Brouillon · pas encore visible"]);
    expect(stateWords(entry({ state: "archived" }))).toEqual(["Archivé"]);
    expect(stateWords(without(entry({ state: "archived" }), "published"))).toEqual(["Archivé"]);
  });

  it("tells an exact variant by its brand and model, a family or a generic variant by its values", () => {
    expect(listLine(entry())).toBe("Télésahel · 43TS");
    // Without a reference, by its pack (FQ158).
    const soap = without(version({ brand: "Savonor" }), "model");
    expect(listLine(entry({ draft: { ...soap, pack: { count: 1, size: { value: 200, unit: "g" } } } }))).toBe(
      "Savonor · 200\u00A0g",
    );
    expect(listLine(entry({ draft: { ...soap, pack: { count: 1 } } }))).toBe("Savonor · À l’unité");
    expect(listLine(entry({ draft: version({ generic: true, attributes: [screen, wifi] }) }))).toBe(
      "Écran\u00A0: 43 pouces · Wi-Fi\u00A0: Oui",
    );
    expect(listLine(entry({ kind: "family", draft: version({ attributes: [screen] }) }))).toBe(
      "Écran\u00A0: 43 pouces",
    );
    expect(listLine(without(entry(), "draft", "published"))).toBe("");
  });

  it("states what a new version changes, and nothing when only its flags moved (T64)", () => {
    const before = version({ number: 1, attributes: [screen], conditions: ["new"], aliases: ["télé 43"] });
    const after = version({
      title: "Télésahel 43TS · 43 pouces (corrigé)",
      attributes: [screen, wifi],
      conditions: ["new", "used"],
      aliases: ["télé 43", "télévision 43"],
      ...pictured("img_a"),
      gtin: "61234567",
    });
    expect(changesOf(before, after)).toEqual([
      "Titre corrigé · Télésahel 43TS · 43 pouces (corrigé)",
      "Autres noms ajoutés · télévision 43",
      "Photos changées",
      "Code-barres vérifié · 61234567",
      "Caractéristiques ajoutées · Wi-Fi\u00A0: Oui",
      "États ajoutés · Occasion",
    ]);
    // Photos withdrawn since the draft named them are said so (cat §4.3); and `dev`'s placeholder is no photo (FQ56).
    expect(changesOf(before, without(after, "images"))).toContain("Photos changées, retirées depuis");
    expect(changesOf(after, without({ ...after, placeholder: true }, "image", "images"))).toEqual([
      "Photo provisoire, sur ce site d’essai",
    ]);
    expect(changesOf(after, { ...after, aliases: ["télé 43"] })).toEqual(["Autres noms retirés · télévision 43"]);
    expect(changesOf(before, { ...before, number: 2, ready_for_review: true })).toEqual([]);
  });

  it("tells a draft whose photos are all that changes, published as they're put on the product (ADR-082, ADR-084)", () => {
    const published = version({ number: 1, placeholder: true });
    const withPhoto = version({ number: 2, ...pictured("img_a"), ready_for_review: false });
    expect(photoAlone(published, withPhoto)).toBe(true);
    expect(photoAlone(version(pictured("img_old")), withPhoto)).toBe(true);
    // Another beside it, or another first.
    const two = version(pictured("img_a", "img_b"));
    expect(photoAlone(withPhoto, two)).toBe(true);
    expect(changesOf(two, version(pictured("img_b", "img_a")))).toEqual(["Photos changées"]);
    expect(changesOf(two, version(pictured("img_a", "img_b")))).toEqual([]);
    // Anything else in the draft is the operator's to publish.
    expect(photoAlone(published, { ...withPhoto, title: "Télésahel 43TS" })).toBe(false);
    expect(photoAlone(published, { ...withPhoto, aliases: ["télé 43"] })).toBe(false);
    expect(photoAlone(published, { ...withPhoto, conditions: ["new"] })).toBe(false);
  });

  it("compares every field of the content, so nothing it calls unchanged is assumed (T64)", () => {
    const before = version({
      number: 1,
      attributes: [screen, wifi],
      conditions: ["new", "used"],
      gtin: "61234567",
      grade: "Standard",
    });
    const after = version({
      brand: "Telesahel",
      attributes: [{ ...screen, display: "43 pouces (109 cm)" }],
      conditions: ["new"],
      pack: { count: 2 },
    });
    expect(changesOf(before, without(without(after, "gtin"), "grade"))).toEqual([
      "Champ modifié · Marque\u00A0: Telesahel",
      "Champ retiré · Qualité",
      "Champ modifié · Conditionnement\u00A0: 2 unités",
      "Champ retiré · Code-barres vérifié",
      "Caractéristiques modifiées · Écran\u00A0: 43 pouces (109 cm)",
      "Caractéristiques retirées · Wi-Fi",
      "États retirés · Occasion",
    ]);
    expect(changesOf(version({ number: 1 }), version({ generic: true }))).toEqual([
      "Champ modifié · Type\u00A0: Produit exact, sans marque",
    ]);
    const family = version({ number: 1, attributes: [screen], required_attribute_keys: ["ecran_pouces"] });
    expect(
      changesOf(family, { ...family, required_attribute_keys: ["ecran_pouces", "wifi"], attributes: [screen, wifi] }),
    ).toEqual(["Caractéristiques ajoutées · Wi-Fi\u00A0: Oui", "Caractéristiques exigées ajoutées · Wi-Fi"]);
  });

  it("says a version keeps the entry's identity only when it does", () => {
    const before = version({ number: 1, attributes: [screen] });
    expect(identityKept("variant", before, version({ attributes: [screen, wifi], aliases: ["télé"] }))).toBe(true);
    expect(identityKept("variant", before, version({ attributes: [screen], brand: "Autre" }))).toBe(false);
    expect(identityKept("variant", before, version({ attributes: [{ ...screen, display: "32 pouces" }] }))).toBe(false);
    expect(identityKept("variant", before, version({ attributes: [screen], generic: true }))).toBe(false);
    const family = version({ number: 1, attributes: [screen], required_attribute_keys: ["ecran_pouces"] });
    expect(identityKept("family", family, { ...family, title: "Smart TV 43 pouces (corrigé)" })).toBe(true);
    expect(identityKept("family", family, { ...family, attributes: [screen, wifi] })).toBe(false);
    expect(identityKept("family", family, { ...family, required_attribute_keys: [] })).toBe(false);
  });

  it("titles an entry by its draft when it has one", () => {
    expect(titleOf(entry({ draft: version({ title: "Télésahel 43TS · 43 pouces (corrigé)" }) }))).toBe(
      "Télésahel 43TS · 43 pouces (corrigé)",
    );
    expect(titleOf(without(entry(), "draft"))).toBe("Télésahel 43TS · 43 pouces");
  });
});

describe("a public card's photograph", () => {
  const sizes = (...widths: readonly (160 | 320 | 640 | 1200)[]) =>
    widths.map((width) => ({ width, url: `https://storage.monbro.test/${String(width)}.jpg` }));
  const image = { id: "img_1", kind: "representative" as const, alt_text: "Un sac de riz" };

  it("is its 320-pixel derivative, or the largest below it, with its words; none without an image", () => {
    expect(cardImage({ ...image, sizes: sizes(160, 320, 640) })).toEqual({
      url: "https://storage.monbro.test/320.jpg",
      side: 320,
      alt: "Un sac de riz",
      kind: "representative",
    });
    expect(cardImage({ ...image, sizes: sizes(160) })?.side).toBe(160);
    expect(cardImage({ ...image, sizes: [] })).toBeNull();
    expect(cardImage(undefined)).toBeNull();
  });
});

describe("publishing a previewed draft", () => {
  it("sends the draft's number, and the note only when one was typed", () => {
    expect(publishBody(preview(), [], "  ")).toEqual({ body: { draft_number: 2 } });
    expect(publishBody(preview(), [], " Wi-Fi vérifié. ")).toEqual({
      body: { draft_number: 2, reason: "Wi-Fi vérifié." },
    });
  });

  it("is unavailable while a check other than the duplicates fails", () => {
    const failing = preview({
      checks: [
        { check: "image", passed: false },
        { check: "duplicates", passed: false },
        { check: "schema", passed: true },
      ],
      publishable: false,
      duplicates: [{ id: "var_x", kind: "variant", title: "X" }],
    });
    expect(blockingChecks(failing)).toEqual(["image"]);
    expect(publishBody(failing, ["var_x"], "")).toEqual({ missing: { kind: "checks", checks: ["image"] } });
  });

  it("names every probable duplicate as a different product before publishing", () => {
    const duplicated = preview({
      checks: [{ check: "duplicates", passed: false }],
      publishable: false,
      duplicates: [
        { id: "var_x", kind: "variant", title: "X" },
        { id: "var_y", kind: "variant", title: "Y" },
      ],
    });
    expect(publishBody(duplicated, ["var_x"], "")).toEqual({ missing: { kind: "duplicates", ids: ["var_y"] } });
    expect(publishBody(duplicated, ["var_y", "var_x", "var_z"], "")).toEqual({
      body: { draft_number: 2, not_duplicate_ids: ["var_x", "var_y"] },
    });
  });

  it("refuses a note longer than the contract keeps, rather than cutting it", () => {
    expect(publishBody(preview(), [], "x".repeat(501))).toEqual({ missing: { kind: "note" } });
  });

  it("names only the probable duplicates the operator may name, never one the catalog already holds (FQ78)", () => {
    const mixed = preview({
      checks: [{ check: "duplicates", passed: false }],
      publishable: false,
      duplicates: [
        { id: "var_x", kind: "variant", title: "X", nameable: true },
        { id: "var_held", kind: "variant", title: "Held", nameable: false },
      ],
    });
    expect(probableDuplicates(mixed).map((d) => d.id)).toEqual(["var_x"]);
    // An entry the catalog holds stops the publication whatever is named: no body to send.
    expect(duplicatesStop(mixed)).toBe("held");
    expect(blockingChecks(mixed)).toEqual(["duplicates"]);
    expect(publishBody(mixed, ["var_x", "var_held"], "")).toEqual({
      missing: { kind: "checks", checks: ["duplicates"] },
    });
    // A probable one alone, nameable: naming it is what resolves the check.
    const probable = preview({
      checks: [{ check: "duplicates", passed: false }],
      publishable: false,
      duplicates: [{ id: "var_x", kind: "variant", title: "X", nameable: true }],
    });
    expect(duplicatesStop(probable)).toBeNull();
    expect(blockingChecks(probable)).toEqual([]);
    expect(publishBody(probable, ["var_x"], "")).toEqual({ body: { draft_number: 2, not_duplicate_ids: ["var_x"] } });
  });

  it("reads a duplicate the API sent without `nameable` as a probable one, as the contract did before it", () => {
    const older = preview({
      checks: [{ check: "duplicates", passed: false }],
      publishable: false,
      duplicates: [{ id: "var_x", kind: "variant", title: "X" }],
    });
    expect(probableDuplicates(older).map((d) => d.id)).toEqual(["var_x"]);
    expect(duplicatesStop(older)).toBeNull();
  });

  it("stops the publication when the duplicates check fails with none listed, or the API refused it with each named", () => {
    const unlisted = preview({ checks: [{ check: "duplicates", passed: false }], publishable: false, duplicates: [] });
    expect(duplicatesStop(unlisted)).toBe("unlisted");
    expect(blockingChecks(unlisted)).toEqual(["duplicates"]);
    expect(publishBody(unlisted, [], "")).toEqual({ missing: { kind: "checks", checks: ["duplicates"] } });
    const probable = preview({
      checks: [{ check: "duplicates", passed: false }],
      publishable: false,
      duplicates: [{ id: "var_x", kind: "variant", title: "X", nameable: true }],
    });
    expect(duplicatesStop(probable, true)).toBe("unlisted");
    expect(blockingChecks(probable, true)).toEqual(["duplicates"]);
    // A check that passed stops nothing, whatever was refused before.
    expect(duplicatesStop(preview(), true)).toBeNull();
    expect(blockingChecks(preview(), true)).toEqual([]);
  });

  it("stops the publication when more probable duplicates are listed than one publication names", () => {
    expect(NAMED_MAX).toBe((CatalogPublication.properties.not_duplicate_ids as { maxItems?: number }).maxItems);
    const many = (count: number) =>
      preview({
        checks: [{ check: "duplicates", passed: false }],
        publishable: false,
        duplicates: Array.from({ length: count }, (_, i) => ({
          id: `var_x${String(i)}`,
          kind: "variant" as const,
          title: `X ${String(i)}`,
          nameable: true,
        })),
      });
    expect(duplicatesStop(many(NAMED_MAX))).toBeNull();
    expect(duplicatesStop(many(NAMED_MAX + 1))).toBe("tooMany");
    const ids = many(NAMED_MAX + 1).duplicates.map((d) => d.id);
    expect(publishBody(many(NAMED_MAX + 1), ids, "")).toEqual({ missing: { kind: "checks", checks: ["duplicates"] } });
  });

  it("lists the blocking checks in the preview's order, the duplicates among them", () => {
    const both = preview({
      checks: [
        { check: "schema", passed: true },
        { check: "image", passed: false },
        { check: "duplicates", passed: false },
        { check: "family", passed: false },
      ],
      publishable: false,
      duplicates: [{ id: "var_held", kind: "variant", title: "Held", nameable: false }],
    });
    expect(blockingChecks(both)).toEqual(["image", "duplicates", "family"]);
  });
});
