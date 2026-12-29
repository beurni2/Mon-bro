// "Ajouter un produit" (ADR-083): what the page asks for a category and a general product, the name made from what's
// typed, what a new general product says of all its products, what the form still lacks, and what its server is sent
// (cat §2.1, §2.2, §3.2; FQ53; T64, T71).
import { describe, expect, it } from "vitest";

import { displayOf, EMPTY, type FormValues, type SchemaAttribute } from "./entry-form.ts";
import {
  askedOf,
  byPiece,
  commonOf,
  generalOf,
  lacking,
  nameOf,
  newProductOf,
  PIECE,
  statedLine,
  type FamilyAsked,
  type OfferedFamily,
} from "./new-product.ts";

const NBSP = "\u00A0";
const SCREEN = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "at_least",
  unit: "pouces",
} as const satisfies SchemaAttribute;
const WIFI = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
} as const satisfies SchemaAttribute;
const RESOLUTION = {
  type: "choice",
  key: "resolution",
  label: "Résolution",
  required: false,
  on_card: false,
  comparison: "equal",
  choices: [{ value: "fhd", label: "Full HD" }],
} as const satisfies SchemaAttribute;
const SCHEMA: readonly SchemaAttribute[] = [SCREEN, WIFI, RESOLUTION];

const TV: OfferedFamily = {
  id: "prd_smart_tv_43",
  title: "Smart TV 43 pouces",
  attributes: [
    { type: "number", key: "ecran_pouces", label: "Écran", value: 43, display: "43 pouces", on_card: true },
    { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true },
  ],
  required: ["resolution"],
  aliases: ["Télé 43"],
  draft: null,
  pictured: true,
};
const typed = (fields: Partial<FormValues> = {}): FormValues => ({
  ...EMPTY,
  brand: "Télésahel",
  model: "43TS",
  title: "Télésahel 43TS",
  ...fields,
});
const NOTHING = { title: "", stated: {}, required: [] };

describe("what the page asks", () => {
  it("asks first what the category requires, then the rest, for a new general product", () => {
    expect(askedOf(SCHEMA, NOTHING)).toEqual({ first: [SCREEN], more: [WIFI, RESOLUTION] });
  });

  it("never asks again what the general product says of all its products, and asks first what it requires", () => {
    const general = generalOf(TV);
    expect(general.stated).toEqual({ ecran_pouces: "43", wifi: "true" });
    expect(askedOf(SCHEMA, general)).toEqual({ first: [RESOLUTION], more: [] });
  });

  it("says of all the products of a new general product what the category requires, once it's typed", () => {
    expect(commonOf(SCHEMA, typed())).toEqual({});
    expect(commonOf(SCHEMA, typed({ attributes: { ecran_pouces: "  " } }))).toEqual({});
    expect(commonOf(SCHEMA, typed({ attributes: { ecran_pouces: " 43 ", wifi: "true" } }))).toEqual({
      ecran_pouces: "43",
    });
  });

  it("writes a value as it reads: its unit, its choice's name, yes or no", () => {
    expect(displayOf(SCREEN, "43")).toBe(`43${NBSP}pouces`);
    expect(displayOf(RESOLUTION, "fhd")).toBe("Full HD");
    expect(displayOf(WIFI, "false")).toBe("Non");
    expect(statedLine(SCHEMA, { wifi: "true", ecran_pouces: "43" })).toBe(
      `Écran${NBSP}43${NBSP}pouces, Wi-Fi${NBSP}Oui`,
    );
  });
});

describe("the name made from what's typed", () => {
  it("is the brand and the reference, then what the category requires, whoever says it", () => {
    expect(nameOf(typed({ attributes: { ecran_pouces: "43", wifi: "true" } }), SCHEMA, NOTHING)).toBe(
      `Télésahel 43TS · 43${NBSP}pouces`,
    );
    expect(nameOf(typed(), SCHEMA, generalOf(TV))).toBe(`Télésahel 43TS · 43${NBSP}pouces`);
    expect(nameOf(typed({ model: " " }), SCHEMA, NOTHING)).toBe("Télésahel");
  });

  it("is the general product's without a brand, then what that one doesn't say", () => {
    const generic = typed({ generic: true, attributes: { ecran_pouces: "50" } });
    expect(nameOf(generic, SCHEMA, { title: "Téléviseur", stated: {} })).toBe(`Téléviseur · 50${NBSP}pouces`);
    expect(nameOf(generic, SCHEMA, generalOf(TV))).toBe("Smart TV 43 pouces");
  });

  it("says the pack when it isn't one piece, and nothing before there's a word to start from", () => {
    const rice = typed({ generic: true, brand: "", model: "", packSize: "25", packUnit: "kg", packContainer: "sac" });
    expect(nameOf(rice, [], { title: "Riz parfumé", stated: {} })).toMatch(/^Riz parfumé · .*25\s*kg/u);
    expect(nameOf({ ...rice, packSize: "", packUnit: "" }, [], { title: "Riz parfumé", stated: {} })).toBe(
      "Riz parfumé · sac",
    );
    expect(nameOf(typed({ brand: "", model: "", attributes: { ecran_pouces: "43" } }), SCHEMA, NOTHING)).toBe("");
  });
});

describe("what the form lacks before anything is sent", () => {
  const complete = typed({ attributes: { ecran_pouces: "43" } });
  const lacks = (
    values: FormValues,
    {
      family = { title: "Smart TV 32 pouces", attributes: {} },
      packed = false,
      written = false,
      publish = true,
    }: { family?: FamilyAsked; packed?: boolean; written?: boolean; publish?: boolean } = {},
  ) =>
    lacking({
      category: "cat_televiseurs",
      schema: SCHEMA,
      offered: [TV],
      family,
      general: "id" in family ? generalOf(TV) : { title: family.title, stated: {}, required: [] },
      values,
      packed,
      written,
      publish,
    });

  it("lacks nothing once the product says who it is, its name and what's required of it", () => {
    expect(lacks(complete)).toEqual({});
  });

  it("asks the new general product's name, and refuses one that's in the list already, whatever its accents or case", () => {
    expect(lacks(complete, { family: { title: " ", attributes: {} } })).toEqual({ family_name: "missing" });
    // As the catalog compares them, its other names too.
    for (const title of ["smart  tv 43 Pouces ", "Smart-TV 43 pouces", "tele 43"]) {
      expect(lacks(complete, { family: { title, attributes: {} } }), title).toEqual({ family_name: "known" });
    }
  });

  it("asks what's required only to publish: a draft can wait for it", () => {
    expect(lacks(typed())).toEqual({ attribute_ecran_pouces: "missing" });
    expect(lacks(typed(), { publish: false })).toEqual({});
    // Without a brand, the service makes no draft that doesn't say it.
    const generic = typed({ generic: true, brand: "", model: "", title: "Téléviseur" });
    expect(lacks(generic, { publish: false })).toEqual({ attribute_ecran_pouces: "missing" });
    expect(lacks(generic, { publish: false, family: { id: TV.id } })).toEqual({});
    // What its general product requires too, and nothing it already says.
    expect(lacks(typed(), { family: { id: TV.id } })).toEqual({ attribute_resolution: "missing" });
  });

  it("asks which pack once it's said to be sold in one, and any pack that isn't one piece answers", () => {
    expect(lacks(complete, { packed: true })).toEqual({ pack_container: "missing" });
    expect(lacks({ ...complete, packContainer: "sac" }, { packed: true })).toEqual({});
    expect(lacks({ ...complete, packCount: "6" }, { packed: true })).toEqual({});
    expect(lacks({ ...complete, packSize: "25", packUnit: "kg" }, { packed: true })).toEqual({});
    // One the form refuses says so alone.
    expect(lacks({ ...complete, packCount: "0" }, { packed: true })).toEqual({ pack_count: "format" });
    const bag = { ...complete, packContainer: "sac", packSize: "25", packUnit: "kg" };
    expect(byPiece(bag)).toBe(false);
    expect(byPiece({ ...bag, ...PIECE })).toBe(true);
  });

  it("asks a brand and a reference unless it has none, and a name", () => {
    const nameless = lacks(typed({ brand: "", model: "", title: "", attributes: { ecran_pouces: "43" } }));
    expect(Object.keys(nameless)).toEqual(expect.arrayContaining(["title", "brand"]));
    // A name written from the brand isn't asked: its brand is.
    const unwritten = lacks(typed({ brand: "", model: "", title: "", attributes: { ecran_pouces: "43" } }), {
      written: true,
    });
    expect(unwritten).toHaveProperty("brand", "missing");
    expect(unwritten).not.toHaveProperty("title");
    expect(lacks({ ...complete, title: "a".repeat(200) }, { written: true })).toHaveProperty("title", "tooLong");
    expect(lacks({ ...complete, brand: "" })).not.toEqual({});
    expect(lacks({ ...complete, brand: "", model: "", generic: true })).toEqual({});
  });
});

describe("what its server takes from the browser", () => {
  const words = { kind: "exact", rights: "owned", source: "", alt: "Téléviseur Télésahel 43TS, vu de face" };
  const sent = {
    category: "cat_televiseurs",
    family: { title: "Smart TV 32 pouces", attributes: { ecran_pouces: "32" } },
    values: complete(),
    photos: [{ id: "img_new", words }],
    copy: "img_copy",
    publish: true,
  };
  function complete() {
    return typed({ attributes: { ecran_pouces: "32" } });
  }

  it("takes what the page sends as it is", () => {
    expect(newProductOf(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
    for (const family of [{ id: TV.id }, { id: TV.id, draft: 3 }]) {
      const bare = { ...sent, family, photos: [], copy: null };
      expect(newProductOf(bare)).toEqual(bare);
    }
  });

  it("takes a second file for a new general product only beside this very product's photo", () => {
    expect(newProductOf({ ...sent, copy: null })).toBeNull();
    expect(newProductOf({ ...sent, copy: "img_new" })).toBeNull();
    const like = { ...sent, photos: [{ id: "img_new", words: { ...words, kind: "representative" } }], copy: null };
    expect(newProductOf(like)).toEqual(like);
  });

  it("refuses an id Studio wouldn't open, and what isn't a product", () => {
    expect(newProductOf(null)).toBeNull();
    expect(newProductOf({ ...sent, category: "../x" })).toBeNull();
    expect(newProductOf({ ...sent, family: { id: "../x" } })).toBeNull();
    expect(newProductOf({ ...sent, family: { id: TV.id, draft: "3" } })).toBeNull();
    expect(newProductOf({ ...sent, family: null })).toBeNull();
    for (const photos of [
      [{ id: "../x", words }],
      ["img_new"],
      null,
      [...sent.photos, ...sent.photos],
      ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, words })),
    ]) {
      expect(newProductOf({ ...sent, photos })).toBeNull();
    }
  });

  it("keeps no field, nor key, the form hasn't, and cuts what's longer than it takes", () => {
    const odd = newProductOf({
      ...sent,
      extra: 1,
      publish: "true",
      values: {
        ...sent.values,
        extra: "x",
        title: "a".repeat(9000),
        attributes: { ecran_pouces: "32", "../x": "1", wifi: 3 },
      },
    });
    expect(odd?.publish).toBe(false);
    expect(odd).not.toHaveProperty("extra");
    expect(odd?.values).not.toHaveProperty("extra");
    expect(odd?.values.title).toHaveLength(500);
    expect(odd?.values.attributes).toEqual({ ecran_pouces: "32" });
  });
});
