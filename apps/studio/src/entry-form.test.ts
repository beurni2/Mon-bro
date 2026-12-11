// S02's editors: a form's fields, what the published version fixes, and the bodies a family's or a
// variant's creation and a version's save send (cat §2.1, §2.2, §8.2; FQ53; T64; CAT-07).
import { describe, expect, it } from "vitest";

import type { CatalogEntryBody } from "./api.ts";
import type { EntryVersion } from "./entries.ts";
import {
  aliasesOf,
  changeBody,
  EMPTY,
  familyCreateBody,
  fixedOf,
  formValuesOf,
  numberOf,
  packOf,
  changedFields,
  rebase,
  sameValues,
  stillInvalid,
  valuesOf,
  variantCreateBody,
  type FormValues,
  type SchemaAttribute,
} from "./entry-form.ts";

const founder = { user_id: "usr_founder" };
const SCHEMA: readonly SchemaAttribute[] = [
  {
    type: "number",
    key: "ecran_pouces",
    label: "Écran",
    required: true,
    on_card: true,
    comparison: "at_least",
    unit: "pouces",
  },
  { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" },
  {
    type: "choice",
    key: "resolution",
    label: "Résolution",
    required: false,
    on_card: false,
    comparison: "equal",
    choices: [
      { value: "hd", label: "HD" },
      { value: "full_hd", label: "Full HD" },
    ],
  },
];
const screen = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  value: 43,
  display: "43 pouces",
  on_card: true,
} as const;
const wifi = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true } as const;

const version = (fields: Partial<EntryVersion> = {}): EntryVersion => ({
  number: 1,
  title: "Télésahel 43TS · 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  pack: { count: 1 },
  generic: false,
  attributes: [screen],
  conditions: ["new"],
  aliases: ["télé 43"],
  schema_version: 1,
  ready_for_review: false,
  saved_at: "2026-12-01T10:20:00Z",
  saved_by: founder,
  ...fields,
});

const entry = (fields: Partial<CatalogEntryBody> = {}): CatalogEntryBody => ({
  id: "var_telesahel_43ts",
  kind: "variant",
  state: "published",
  category_id: "cat_televiseurs",
  family: { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" },
  published: version(),
  registrations: 1,
  version: 3,
  created_at: "2026-12-01T10:20:00Z",
  updated_at: "2026-12-01T10:20:00Z",
  ...fields,
});

/** An entry never published (exactOptionalPropertyTypes forbids setting `published` undefined). */
const unpublishedEntry = (fields: Partial<CatalogEntryBody>): CatalogEntryBody =>
  Object.fromEntries(Object.entries(entry(fields)).filter(([key]) => key !== "published")) as CatalogEntryBody;

const values = (fields: Partial<FormValues> = {}): FormValues => ({ ...valuesOf(version()), ...fields });

describe("a form's fields", () => {
  it("reads numbers with a comma or a point, and aliases by any separator, each once", () => {
    expect(numberOf("1,5")).toBe(1.5);
    expect(numberOf(" 43 ")).toBe(43);
    expect(numberOf("43 pouces")).toBeNull();
    expect(numberOf("-1")).toBeNull();
    expect(aliasesOf("télé 43 · télévision  43, télé 43\nTV")).toEqual(["télé 43", "télévision 43", "TV"]);
  });

  it("starts from the version as saved", () => {
    expect(
      valuesOf(version({ attributes: [screen, wifi], pack: { count: 6, size: { value: 1.5, unit: "l" } } })),
    ).toMatchObject({
      attributes: { ecran_pouces: "43", wifi: "true" },
      packCount: "6",
      packSize: "1,5",
      packUnit: "l",
      aliases: "télé 43",
    });
  });

  it("reads a pack, its size only with a unit", () => {
    expect(packOf({ ...EMPTY, packCount: "2", packSize: "25", packUnit: "kg", packContainer: " sac " })).toEqual({
      pack: { count: 2, container: "sac", size: { value: 25, unit: "kg" } },
    });
    expect(packOf({ ...EMPTY, packCount: "0" })).toEqual({ invalid: { pack_count: "format" } });
    expect(packOf({ ...EMPTY, packSize: "25" })).toEqual({ invalid: { pack_size: "missing" } });
  });

  it("takes from a form only the fields it names, by shape", () => {
    const form = new FormData();
    form.set("title", "Télésahel 43TS");
    form.set("attribute_ecran_pouces", "43");
    form.set("attribute_../x", "1");
    form.append("conditions", "new");
    form.append("conditions", "used");
    form.set("ready", "true");
    const read = formValuesOf(form);
    expect(read).toMatchObject({ title: "Télésahel 43TS", conditions: ["new", "used"], ready: true });
    expect(read.attributes).toEqual({ ecran_pouces: "43" });
  });
});

describe("a new family", () => {
  it("states its category, title, values, required attributes and aliases, from the schema", () => {
    const typed = {
      ...EMPTY,
      title: " Smart TV 43 pouces ",
      attributes: { ecran_pouces: "43", hdr: "true" },
      required: ["wifi", "ecran_pouces", "invented"],
      aliases: "télé 43",
    };
    expect(familyCreateBody("cat_televiseurs", SCHEMA, typed)).toEqual({
      body: {
        category_id: "cat_televiseurs",
        title: "Smart TV 43 pouces",
        attributes: [{ type: "number", key: "ecran_pouces", value: 43 }],
        required_attribute_keys: ["ecran_pouces", "wifi"],
        aliases: ["télé 43"],
      },
    });
  });

  it("says what it lacks", () => {
    expect(familyCreateBody("cat_televiseurs", SCHEMA, { ...EMPTY, attributes: { ecran_pouces: "grand" } })).toEqual({
      invalid: { title: "missing", attribute_ecran_pouces: "format" },
    });
  });
});

describe("a new variant", () => {
  const family = version({ title: "Smart TV 43 pouces", attributes: [screen] });

  it("states the family's values, which it can't change, with its own (the check `family`)", () => {
    const typed = {
      ...EMPTY,
      title: "Écranor 43EX1 · 43 pouces",
      brand: "Écranor",
      model: "43EX1",
      attributes: { ecran_pouces: "32", wifi: "false", resolution: "full_hd" },
      conditions: ["used", "new"],
    };
    expect(variantCreateBody("prd_smart_tv_43", SCHEMA, family, typed)).toEqual({
      body: {
        family_id: "prd_smart_tv_43",
        title: "Écranor 43EX1 · 43 pouces",
        brand: "Écranor",
        model: "43EX1",
        generic: false,
        pack: { count: 1 },
        attributes: [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "boolean", key: "wifi", value: false },
          { type: "choice", key: "resolution", value: "full_hd" },
        ],
        conditions: ["new", "used"],
      },
    });
  });

  it("asks an exact variant its brand and model, and a generic one neither (FQ53)", () => {
    expect(variantCreateBody("prd_smart_tv_43", SCHEMA, family, { ...EMPTY, title: "TV", conditions: [] })).toEqual({
      invalid: { brand: "missing", model: "missing", conditions: "missing" },
    });
    const generic = variantCreateBody("prd_smart_tv_43", SCHEMA, family, {
      ...EMPTY,
      title: "Smart TV 43 pouces générique",
      generic: true,
      brand: "Ignorée",
      gtin: "12",
    });
    expect(generic).toEqual({ invalid: { gtin: "format" } });
  });
});

describe("a version's save", () => {
  it("sends only what changed from the draft, else the published version (cat §8.2)", () => {
    const typed = values({
      title: "Télésahel 43TS · 43 pouces (corrigé)",
      aliases: "télé 43 · télévision 43",
      ready: true,
    });
    expect(changeBody(entry(), SCHEMA, typed)).toEqual({
      body: {
        title: "Télésahel 43TS · 43 pouces (corrigé)",
        aliases: ["télé 43", "télévision 43"],
        ready_for_review: true,
      },
    });
    const draft = version({ number: 2, aliases: ["télé 43", "télévision 43"] });
    expect(changeBody(entry({ draft }), SCHEMA, valuesOf(draft))).toEqual({ unchanged: true });
  });

  it("states a new attribute and allows a new condition after publication, all stated sent again", () => {
    const typed = values({ attributes: { ecran_pouces: "43", wifi: "true" }, conditions: ["new", "used"] });
    expect(changeBody(entry(), SCHEMA, typed)).toEqual({
      body: {
        conditions: ["new", "used"],
        attributes: [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "boolean", key: "wifi", value: true },
        ],
      },
    });
  });

  it("refuses what the published version fixes: a stated value, the brand, the pack, an allowed condition (T64)", () => {
    expect(
      changeBody(
        entry(),
        SCHEMA,
        values({ brand: "Autre", packCount: "2", attributes: { ecran_pouces: "32" }, conditions: ["used"] }),
      ),
    ).toEqual({
      invalid: { brand: "fixed", pack_count: "fixed", conditions: "fixed", attribute_ecran_pouces: "fixed" },
    });
    expect(changeBody(entry(), SCHEMA, values({ gtin: "61234567" }))).toEqual({ body: { gtin: "61234567" } });
  });

  it("lets every field change before the first publication, but never empties one the contract keeps", () => {
    const draft = version({ grade: "Standard" });
    const unpublished = unpublishedEntry({ state: "draft", draft, version: 1 });
    expect(fixedOf(unpublished).identity).toBe(false);
    expect(changeBody(unpublished, SCHEMA, { ...valuesOf(draft), brand: "Écranor", packCount: "2" })).toEqual({
      body: { brand: "Écranor", pack: { count: 2 } },
    });
    expect(changeBody(unpublished, SCHEMA, { ...valuesOf(draft), grade: " " })).toEqual({ invalid: { grade: "kept" } });
  });

  it("changes a family's required attributes only before its first publication", () => {
    const family = version({ title: "Smart TV 43 pouces", required_attribute_keys: ["ecran_pouces"] });
    const draftFamily = unpublishedEntry({
      id: "prd_smart_tv_43",
      kind: "family",
      state: "draft",
      draft: family,
      version: 1,
    });
    expect(changeBody(draftFamily, SCHEMA, { ...valuesOf(family), required: ["ecran_pouces", "wifi"] })).toEqual({
      body: { required_attribute_keys: ["ecran_pouces", "wifi"] },
    });
    const published = entry({ id: "prd_smart_tv_43", kind: "family", published: family });
    expect(changeBody(published, SCHEMA, { ...valuesOf(family), required: [] })).toEqual({
      invalid: { required: "fixed" },
    });
  });

  it("keeps a value whose attribute the schema no longer lists", () => {
    const old = { type: "boolean", key: "hdr", label: "HDR", value: true, display: "Oui", on_card: false } as const;
    const withOld = entry({ published: version({ attributes: [screen, old] }) });
    expect(changeBody(withOld, SCHEMA, { ...valuesOf(version({ attributes: [screen, old] })), title: "TV" })).toEqual({
      body: { title: "TV" },
    });
  });
});

describe("a form read again", () => {
  it("says the same thing however it was typed", () => {
    expect(sameValues(values(), values({ title: "  Télésahel   43TS · 43 pouces " }))).toBe(true);
    expect(
      sameValues(values({ packSize: "1,5", aliases: "a, b" }), values({ packSize: "1.5", aliases: "b · a" })),
    ).toBe(true);
    expect(sameValues(values(), values({ attributes: { ecran_pouces: "" } }))).toBe(false);
    expect(sameValues(values({ attributes: {} }), values({ attributes: { wifi: " " } }))).toBe(true);
  });

  it("keeps only what the operator changed over the version now, never an old value of another field", () => {
    const base = values();
    const edited = values({ aliases: "télé 43 · tv 43", attributes: { ...base.attributes, wifi: "true" } });
    const next = values({ title: "Télésahel 43TS", grade: "Premium", attributes: { ...base.attributes, hdr: "true" } });
    const rebased = rebase(base, edited, next);
    expect(rebased.title).toBe("Télésahel 43TS");
    expect(rebased.grade).toBe("Premium");
    expect(rebased.aliases).toBe("télé 43 · tv 43");
    expect(rebased.attributes).toEqual({ ...base.attributes, hdr: "true", wifi: "true" });
    // Nothing changed by the operator: the version now, as it is.
    expect(rebase(base, base, next)).toEqual(next);
    // A field the operator emptied stays empty.
    const emptied = rebase(base, values({ attributes: {} }), next);
    expect(emptied.attributes["ecran_pouces"]).toBe("");
  });
});

describe("a refusal once the operator changed the field", () => {
  it("is no longer said beside that field, and still said beside the others", () => {
    const refused = values({ gtin: "12AB", title: "" });
    const now = values({ gtin: "12345678", title: "", packUnit: "kg" });
    expect([...changedFields(refused, now)].sort()).toEqual(["gtin", "pack_size"]);
    expect(stillInvalid({ gtin: "format", title: "missing", form: "format" }, refused, now)).toEqual({
      title: "missing",
      form: "format",
    });
    expect(stillInvalid(undefined, refused, now)).toBeUndefined();
    expect(changedFields(values(), values({ attributes: { ecran_pouces: "32" } }))).toEqual(
      new Set(["attribute_ecran_pouces"]),
    );
  });
});
