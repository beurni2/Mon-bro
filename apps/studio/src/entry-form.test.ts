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
  proposalValues,
  changedFields,
  startOf,
  statedOtherwise,
  stillInvalid,
  unasked,
  valuesOf,
  variantCreateBody,
  type FormValues,
  type SchemaAttribute,
} from "./entry-form.ts";
import { rebase, sameValues } from "./entry-rebase.ts";

// An operator as call() keeps it (src/operators.ts): its name alone, here none.
const founder = {};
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
    form.append("required_listed", "ecran_pouces");
    const read = formValuesOf(form);
    expect(read).toMatchObject({
      title: "Télésahel 43TS",
      conditions: ["new", "used"],
      requiredListed: ["ecran_pouces"],
    });
    expect(read.attributes).toEqual({ ecran_pouces: "43" });
    expect(formValuesOf(new FormData()).requiredListed).toEqual([]);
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

  it("asks an exact variant its brand, and a generic one neither brand nor reference (FQ53, FQ158)", () => {
    expect(variantCreateBody("prd_smart_tv_43", SCHEMA, family, { ...EMPTY, title: "TV", conditions: [] })).toEqual({
      invalid: { brand: "missing", conditions: "missing" },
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

  it("takes a brand without a reference, and leaves the reference out of what it sends (FQ158)", () => {
    const soap = { ...EMPTY, title: "Savon · Savonor · 200 g", brand: "Savonor", packSize: "200", packUnit: "g" };
    const built = variantCreateBody("prd_savon", [], undefined, { ...soap, model: " " });
    expect(built).toEqual({
      body: {
        family_id: "prd_savon",
        title: "Savon · Savonor · 200 g",
        brand: "Savonor",
        generic: false,
        pack: { count: 1, size: { value: 200, unit: "g" } },
        attributes: [],
        conditions: ["new"],
      },
    });
    // A dash typed for the form's sake names nothing.
    expect(variantCreateBody("prd_savon", [], undefined, { ...soap, brand: "—", model: "- " })).toEqual({
      invalid: { brand: "format", model: "format" },
    });
  });
});

describe("a version's save", () => {
  it("sends only what changed from the draft, else the published version (cat §8.2)", () => {
    const typed = values({
      title: "Télésahel 43TS · 43 pouces (corrigé)",
      aliases: "télé 43 · télévision 43",
    });
    expect(changeBody(entry(), SCHEMA, typed)).toEqual({
      body: {
        title: "Télésahel 43TS · 43 pouces (corrigé)",
        aliases: ["télé 43", "télévision 43"],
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
    // Nor the reference: the draft is given up and made again without one (FQ158).
    expect(changeBody(unpublished, SCHEMA, { ...valuesOf(draft), model: "" })).toEqual({ invalid: { model: "kept" } });
  });

  it("asks a draft without a reference what its category requires, and one with a reference nothing yet (FQ158)", () => {
    const unnamed = { ...version({ attributes: [] }) };
    delete unnamed.model;
    const required = SCHEMA.map((one) => (one.key === "ecran_pouces" ? { ...one, required: true } : one));
    const saved = (draft: EntryVersion) =>
      changeBody(unpublishedEntry({ state: "draft", draft, version: 1 }), required, {
        ...valuesOf(draft),
        title: "Un autre nom",
      });
    expect(saved(unnamed)).toEqual({ invalid: { attribute_ecran_pouces: "missing" } });
    expect(saved(version({ attributes: [] }))).toEqual({ body: { title: "Un autre nom" } });
    // Published, what it states is its own already.
    expect(
      changeBody(entry({ published: unnamed }), required, { ...valuesOf(unnamed), title: "Un autre nom" }),
    ).toEqual({
      body: { title: "Un autre nom" },
    });
    // What its general product states isn't asked again.
    expect(
      changeBody(
        unpublishedEntry({ state: "draft", draft: unnamed, version: 1 }),
        required,
        { ...valuesOf(unnamed), title: "Un autre nom" },
        [{ type: "number", key: "ecran_pouces", value: 43 }],
      ),
    ).toHaveProperty("body.title", "Un autre nom");
    // A reference emptied stays the draft's: that alone is refused.
    expect(saved({ ...version({ attributes: [] }), title: "Un nom" })).toHaveProperty("body");
    const named = version({ attributes: [] });
    expect(
      changeBody(unpublishedEntry({ state: "draft", draft: named, version: 1 }), required, {
        ...valuesOf(named),
        model: "",
      }),
    ).toEqual({ invalid: { model: "kept" } });
  });

  it("refuses a brand or a reference that names nothing, except the ones already published, which no longer change", () => {
    const dashed = version({ model: "-" });
    const renamed = { ...valuesOf(dashed), title: "Un autre nom" };
    expect(changeBody(unpublishedEntry({ state: "draft", draft: dashed, version: 1 }), SCHEMA, renamed)).toEqual({
      invalid: { model: "format" },
    });
    expect(changeBody(entry({ published: dashed }), SCHEMA, renamed)).toEqual({ body: { title: "Un autre nom" } });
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

  it("keeps what the form didn't show: an attribute without its control, a requirement without its tick", () => {
    // The page read no schema (or an older one), so it drew no control for them.
    const draft = version({ attributes: [screen, wifi] });
    const unpublished = unpublishedEntry({ state: "draft", draft, version: 1 });
    expect(changeBody(unpublished, SCHEMA, { ...valuesOf(draft), attributes: {}, title: "TV" })).toEqual({
      body: { title: "TV" },
    });
    // A control shown and emptied still unstates it.
    expect(
      changeBody(unpublished, SCHEMA, { ...valuesOf(draft), attributes: { ecran_pouces: "43", wifi: "" } }),
    ).toEqual({ body: { attributes: [{ type: "number", key: "ecran_pouces", value: 43 }] } });
    const family = version({ title: "Smart TV 43 pouces", required_attribute_keys: ["ecran_pouces", "wifi"] });
    const draftFamily = unpublishedEntry({ id: "prd_smart_tv_43", kind: "family", state: "draft", draft: family });
    const unticked = { ...valuesOf(family), required: [], title: "Smart TV" };
    expect(changeBody(draftFamily, SCHEMA, { ...unticked, requiredListed: [] })).toEqual({
      body: { title: "Smart TV" },
    });
    expect(changeBody(draftFamily, SCHEMA, { ...unticked, requiredListed: ["wifi"] })).toEqual({
      body: { title: "Smart TV", required_attribute_keys: ["ecran_pouces"] },
    });
  });

  it("takes a value the schema no longer offers as the entry states it, and keeps a requirement it no longer lists", () => {
    const uhd = {
      type: "choice",
      key: "resolution",
      label: "Résolution",
      value: "uhd_4k",
      display: "4K",
      on_card: false,
    } as const;
    const withUhd = entry({ published: version({ attributes: [screen, uhd] }) });
    expect(changeBody(withUhd, SCHEMA, { ...valuesOf(version({ attributes: [screen, uhd] })), title: "TV" })).toEqual({
      body: { title: "TV" },
    });
    // Another value it doesn't offer is still refused.
    expect(
      changeBody(unpublishedEntry({ state: "draft", draft: version() }), SCHEMA, {
        ...values(),
        attributes: { ecran_pouces: "43", resolution: "uhd_8k" },
      }),
    ).toEqual({ invalid: { attribute_resolution: "format" } });
    const family = version({ title: "Smart TV 43 pouces", required_attribute_keys: ["ecran_pouces", "hdr"] });
    const published = entry({ id: "prd_smart_tv_43", kind: "family", published: family });
    expect(changeBody(published, SCHEMA, { ...valuesOf(family), title: "Smart TV" })).toEqual({
      body: { title: "Smart TV" },
    });
  });

  it("states a variant's family values, except one its published version fixes (the check `family`)", () => {
    const family = [
      { type: "number", key: "ecran_pouces", value: 43 },
      { type: "boolean", key: "wifi", value: true },
    ] as const;
    const draft = version({ attributes: [screen] });
    const unpublished = unpublishedEntry({ state: "draft", draft, version: 1 });
    expect(
      changeBody(
        unpublished,
        SCHEMA,
        { ...valuesOf(draft), attributes: { ecran_pouces: "43", wifi: "false" } },
        family,
      ),
    ).toEqual({
      body: {
        attributes: [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "boolean", key: "wifi", value: true },
        ],
      },
    });
    // Published: the value it states stays, even where the family now says another.
    const moved = [{ type: "number", key: "ecran_pouces", value: 50 }] as const;
    expect(changeBody(entry(), SCHEMA, { ...values(), title: "TV" }, moved)).toEqual({ body: { title: "TV" } });
  });

  it("saves without the mark of a draft ready for review, which Studio no longer has (ADR-073)", () => {
    const ready = entry({ published: version({ ready_for_review: true }) });
    const start = startOf(ready);
    if (start === null) throw new Error("no version");
    expect(changeBody(ready, SCHEMA, start)).toEqual({ unchanged: true });
    expect(changeBody(ready, SCHEMA, { ...start, title: "TV" })).toEqual({
      body: { title: "TV", ready_for_review: false },
    });
    // One marked before: saved again, the list's "Brouillon" finds it.
    const marked = entry({ published: version(), draft: version({ number: 2, ready_for_review: true }) });
    const again = startOf(marked);
    if (again === null) throw new Error("no version");
    expect(changeBody(marked, SCHEMA, again)).toEqual({ unchanged: true });
    expect(changeBody(marked, SCHEMA, { ...again, title: "TV" })).toEqual({
      body: { title: "TV", ready_for_review: false },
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
    expect(rebased.values.title).toBe("Télésahel 43TS");
    expect(rebased.values.grade).toBe("Premium");
    expect(rebased.values.aliases).toBe("télé 43 · tv 43");
    expect(rebased.values.attributes).toEqual({ ...base.attributes, hdr: "true", wifi: "true" });
    expect(rebased).toMatchObject({ dropped: [], collided: [] });
    // Nothing changed by the operator: the version now, as it is.
    expect(rebase(base, base, next)).toEqual({ values: next, dropped: [], collided: [] });
    // A field the operator emptied stays empty.
    const emptied = rebase(base, values({ attributes: {} }), next);
    expect(emptied.values.attributes["ecran_pouces"]).toBe("");
  });

  it("says which fields someone else changed too, and takes the pack as one", () => {
    const base = values({ packSize: "5", packUnit: "l" });
    const edited = values({ title: "Mon titre", packSize: "5", packUnit: "kg" });
    const next = values({ title: "Leur titre", packSize: "1,5", packUnit: "l", aliases: "tv" });
    const rebased = rebase(base, edited, next);
    // The operator's title and pack kept, each said changed meanwhile: the pack as the operator typed
    // it (5 kg), never one nobody typed (1,5 kg).
    expect(rebased.values).toMatchObject({ title: "Mon titre", packSize: "5", packUnit: "kg" });
    expect(rebased.values.aliases).toBe("tv");
    expect([...rebased.collided].sort()).toEqual(["pack", "title"]);
    // The same value typed by both is no collision.
    expect(rebase(base, { ...base, title: "Leur titre" }, next).collided).toEqual([]);
  });

  it("drops a change the published version now fixes, and keeps an allowed condition ticked (T64)", () => {
    const base = values({ conditions: ["new", "used"] });
    const edited = values({
      brand: "Écranor",
      packCount: "2",
      conditions: ["used"],
      attributes: { ecran_pouces: "50" },
    });
    const next = values({ conditions: ["new", "used"] });
    const published = entry({ published: version({ conditions: ["new", "used"] }) });
    const rebased = rebase(base, edited, next, fixedOf(published));
    expect(rebased.values).toMatchObject({ brand: "Télésahel", packCount: "1", attributes: { ecran_pouces: "43" } });
    expect([...rebased.values.conditions].sort()).toEqual(["new", "used"]);
    expect([...rebased.dropped].sort()).toEqual(["attribute_ecran_pouces", "brand", "conditions", "pack"]);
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
    // A pack that isn't said is any of its controls; a container refused is its own.
    const counted = values({ packCount: "2" });
    expect(stillInvalid({ pack_container: "missing" }, values(), counted)).toEqual({});
    expect(stillInvalid({ pack_container: "tooLong" }, values(), counted)).toEqual({ pack_container: "tooLong" });
    // An attribute the page doesn't ask is one its category requires since.
    expect(unasked({ attribute_ecran_pouces: "missing", title: "missing" }, SCHEMA)).toBe(false);
    expect(unasked({ attribute_puissance: "missing" }, SCHEMA)).toBe(true);
    // What one weighs is no longer asked once a reference is typed, or before a brand is (FQ158).
    const unsized = { pack_size: "unsized" } as const;
    const soap = values({ brand: "Savonor", model: "" });
    expect(stillInvalid(unsized, soap, { ...soap, title: "Savon" })).toEqual(unsized);
    expect(stillInvalid(unsized, soap, { ...soap, model: "C200" })).toEqual({});
    expect(stillInvalid(unsized, soap, { ...soap, brand: " " })).toEqual({});
    expect(stillInvalid(unsized, soap, { ...soap, brand: "", generic: true })).toEqual(unsized);
    expect(changedFields(values(), values({ attributes: { ecran_pouces: "32" } }))).toEqual(
      new Set(["attribute_ecran_pouces"]),
    );
  });
});

describe("a new variant's start from a shop's proposal (slice 4c; cat §6.1; T71)", () => {
  const described = {
    category_id: "cat_televiseurs",
    product_name: "Smart TV 43 pouces",
    brand: "Télésahel",
    model: "43TS",
    gtin: "6181234567890",
    pack: { count: 1 },
    specs: [],
    attributes: [screen, wifi],
  };

  it("takes the shop's words, its pack, its attributes by the schema's keys and its condition, with no alias and no image", () => {
    const start = proposalValues(described, "used", SCHEMA);
    expect(start.values).toEqual({
      ...EMPTY,
      title: "Smart TV 43 pouces",
      brand: "Télésahel",
      model: "43TS",
      generic: false,
      attributes: { ecran_pouces: "43", wifi: "true" },
      conditions: ["used"],
    });
    expect(start.left).toEqual([]);
  });

  it("leaves the shop's barcode out of the form, to be checked before it's typed (cat §3.3)", () => {
    const start = proposalValues(described, "used", SCHEMA);
    expect(start.values.gtin).toBe("");
    expect(start.barcode).toBe("6181234567890");
    const { gtin, ...withoutBarcode } = described;
    expect(gtin).toBeDefined();
    expect(proposalValues(withoutBarcode, "used", SCHEMA).barcode).toBeUndefined();
  });

  it("starts new when the proposal says no condition, and a pack's size and container as the form writes them", () => {
    const start = proposalValues(
      {
        ...described,
        brand: undefined,
        model: undefined,
        grade: "Premier choix",
        gtin: undefined,
        product_name: "Riz parfumé",
        pack: { count: 2, container: "sac", size: { value: 2.5, unit: "kg" } },
        attributes: [],
      } as never,
      undefined,
      SCHEMA,
    );
    expect(start.values).toMatchObject({
      title: "Riz parfumé",
      brand: "",
      model: "",
      grade: "Premier choix",
      generic: true,
      packCount: "2",
      packSize: "2,5",
      packUnit: "kg",
      packContainer: "sac",
      conditions: ["new"],
    });
  });

  it("is exact as soon as it names a brand or a model, so the form asks for the other", () => {
    const noBrand = { ...described, brand: undefined } as never;
    expect(proposalValues(noBrand, "new", SCHEMA).values.generic).toBe(false);
    const noModel = { ...described, model: undefined } as never;
    expect(proposalValues(noModel, "new", SCHEMA).values).toMatchObject({ generic: false, model: "" });
  });

  it("keeps what the proposal says of what its general product may say too, and says what it states otherwise", () => {
    const other = { ...described, attributes: [{ ...screen, value: 50, display: "50 pouces" }, wifi] };
    expect(proposalValues(other, "new", SCHEMA).values.attributes).toEqual({ ecran_pouces: "50", wifi: "true" });
    expect(statedOtherwise(other, [screen])).toEqual([{ label: "Écran", value: "50 pouces" }]);
    // The same value is no difference.
    expect(statedOtherwise(described, [screen])).toEqual([]);
  });

  it("says what the form can't take: an attribute the schema lacks or states another way, an unknown choice, a free spec", () => {
    const start = proposalValues(
      {
        ...described,
        attributes: [
          screen,
          { type: "choice", key: "couleur", label: "Couleur", value: "noir", display: "Noir", on_card: false },
          { type: "choice", key: "resolution", label: "Résolution", value: "uhd", display: "4K", on_card: false },
          { type: "number", key: "wifi", label: "Wi-Fi", value: 1, display: "1", on_card: true },
        ],
        specs: [{ key: "taille", label: "Taille", value: "M" }],
      },
      "new",
      SCHEMA,
    );
    expect(start.values.attributes).toEqual({ ecran_pouces: "43" });
    expect(start.left).toEqual([
      { label: "Couleur", value: "Noir" },
      { label: "Résolution", value: "4K" },
      { label: "Wi-Fi", value: "1" },
      { label: "Taille", value: "M" },
    ]);
  });

  it("starts a body the API takes once the family is chosen, with no barcode until one is typed", () => {
    const start = proposalValues(described, "new", SCHEMA);
    expect(variantCreateBody("prd_smart_tv_43", SCHEMA, version({ attributes: [screen] }), start.values)).toEqual({
      body: {
        family_id: "prd_smart_tv_43",
        title: "Smart TV 43 pouces",
        brand: "Télésahel",
        model: "43TS",
        generic: false,
        pack: { count: 1 },
        attributes: [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "boolean", key: "wifi", value: true },
        ],
        conditions: ["new"],
      },
    });
  });
});
