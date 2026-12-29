// "Ajouter un produit" (ADR-083): what the page asks for a category and a general product, the name made from what's
// typed, what a new general product says of all its products, what the form still lacks, and what its server is sent
// (cat §2.1, §2.2, §3.2; FQ53; T64, T71).
import { describe, expect, it } from "vitest";

import { displayOf, EMPTY, type FormValues, type SchemaAttribute } from "./entry-form.ts";
import {
  askedOf,
  asPiece,
  byPiece,
  commonOf,
  generalOf,
  inPack,
  lacking,
  nameOf,
  newProductOf,
  sizeAsked,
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
  it("says what the product is, then its brand and reference, then what the category requires (ADR-093)", () => {
    const tv = typed({ attributes: { ecran_pouces: "43", wifi: "true" } });
    expect(nameOf(tv, SCHEMA, { title: "Téléviseur", stated: {} })).toBe(
      `Téléviseur · Télésahel 43TS · 43${NBSP}pouces`,
    );
    // Before the general product has its name, or the product its brand, what there is.
    expect(nameOf(tv, SCHEMA, NOTHING)).toBe(`Télésahel 43TS · 43${NBSP}pouces`);
    expect(nameOf(typed({ brand: "", model: "" }), [], { title: "Savon", stated: {} })).toBe("Savon");
  });

  it("says each thing once", () => {
    // What the general product's name says already, and what it states of all its products without naming it.
    expect(nameOf(typed(), SCHEMA, generalOf(TV))).toBe("Smart TV 43 pouces · Télésahel 43TS");
    expect(nameOf(typed(), SCHEMA, { title: "Téléviseur", stated: { ecran_pouces: "43" } })).toBe(
      `Téléviseur · Télésahel 43TS · 43${NBSP}pouces`,
    );
    const name = (title: string, brand: string, model: string) =>
      nameOf(typed({ brand, model }), [], { title, stated: {} });
    expect(name("savon", "SN Citec", "citec")).toBe("Savon · SN Citec");
    expect(name("sucre", "sossuco", "sossuco")).toBe("Sucre · Sossuco");
    expect(name("Smartphone", "Samsung", "samsung galaxy A15")).toBe("Smartphone · Samsung galaxy A15");
    expect(name("iPhone 13", "Apple", "iPhone 13")).toBe("Apple iPhone 13");
    expect(name("Savon de Marseille Citec", "citec", " ")).toBe("Savon de Marseille Citec");
    expect(name("Sucre", "Sossuco", "sucre roux")).toBe("Sossuco sucre roux");
    // Whole words only: « TV » isn't in « TV43 ».
    expect(name("TV", "Écranor", "TV43")).toBe("TV · Écranor TV43");
  });

  it("never leaves out what the category requires for a word that looks like it", () => {
    const sized = (title: string, size: string, brand = "", model = "") =>
      nameOf(
        typed({ brand, model, generic: brand === "", attributes: { taille: "one" } }),
        [{ ...RESOLUTION, key: "taille", required: true, choices: [{ value: "one", label: size }] }],
        { title, stated: {} },
      );
    expect(sized("Jean", "S", "Levi's", "501")).toBe("Jean · Levi's 501 · S");
    expect(sized("T-shirt", "M", "H&M", "Basic")).toBe("T-shirt · H&M Basic · M");
    expect(sized("Téléphone", "8", "Tecno", "Pop 8")).toBe("Téléphone · Tecno Pop 8 · 8");
    expect(sized("Bouteille isotherme 0,5 L", "5 L")).toBe("Bouteille isotherme 0,5 L · 5 L");
    expect(sized("Bouteille isotherme 0,5 l", `0,5${NBSP}L`)).toBe("Bouteille isotherme 0,5 l");
  });

  it("starts each part with a capital, and leaves a name its own letters", () => {
    const name = (title: string, brand: string) => nameOf(typed({ brand, model: "13" }), [], { title, stated: {} });
    expect(name("écouteurs", "iPhone")).toBe("Écouteurs · iPhone 13");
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

  it("says a brand without a reference, and what one weighs or holds (FQ158)", () => {
    const soap = typed({ brand: "Savonor", model: "", packSize: "200", packUnit: "g" });
    expect(nameOf(soap, [], { title: "savon", stated: {} })).toBe(`Savon · Savonor · 200${NBSP}g`);
    expect(nameOf({ ...soap, packSize: "", packUnit: "" }, [], { title: "savon", stated: {} })).toBe("Savon · Savonor");
  });
});

describe("what the form lacks before anything is sent", () => {
  const complete = typed({ attributes: { ecran_pouces: "43" } });
  const lacks = (
    values: FormValues,
    {
      family = { title: "Smart TV 32 pouces", attributes: {} },
      packed = false,
      unsized = false,
      written = false,
      publish = true,
    }: { family?: FamilyAsked; packed?: boolean; unsized?: boolean; written?: boolean; publish?: boolean } = {},
  ) =>
    lacking({
      category: "cat_televiseurs",
      schema: SCHEMA,
      offered: [TV],
      family,
      general: "id" in family ? generalOf(TV) : { title: family.title, stated: {}, required: [] },
      values,
      packed,
      unsized,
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
    // Nor without a reference (FQ158).
    expect(lacks(typed({ model: " " }), { publish: false })).toEqual({ attribute_ecran_pouces: "missing" });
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
    expect(byPiece({ ...complete, packContainer: "sac", packSize: "25", packUnit: "kg" })).toBe(false);
    expect(byPiece(complete)).toBe(true);
  });

  it("asks to publish what one weighs or holds without a reference, unless it's said to have neither (FQ158, T64)", () => {
    const soap = typed({ brand: "Savonor", model: "", attributes: { ecran_pouces: "43" } });
    expect(sizeAsked(soap)).toBe(true);
    expect(lacks(soap)).toEqual({ pack_size: "unsized" });
    expect(lacks(soap, { unsized: true })).toEqual({});
    expect(lacks({ ...soap, packSize: "200", packUnit: "g" })).toEqual({});
    // Half said, that's what is refused.
    expect(lacks({ ...soap, packSize: "200" })).toEqual({ pack_size: "missing" });
    // Kept for later, it can wait.
    expect(lacks(soap, { publish: false })).toEqual({});
    // Sold in a pack too, and without a brand.
    expect(lacks({ ...soap, packCount: "12", packContainer: "carton" }, { packed: true })).toEqual({
      pack_size: "unsized",
    });
    expect(lacks({ ...soap, brand: "", generic: true })).toEqual({ pack_size: "unsized" });
    // With a reference, or before it's known who makes it, it isn't asked.
    expect(sizeAsked({ ...soap, model: "C200" })).toBe(false);
    expect(lacks({ ...soap, model: "C200" })).toEqual({});
    expect(sizeAsked({ ...soap, brand: " " })).toBe(false);
    expect(lacks({ ...soap, brand: " " })).toEqual({ brand: "missing" });
  });

  it("takes the pack back from one sold by the piece, and what one weighs only where nothing asks it (FQ158)", () => {
    const carton = { ...complete, packCount: "12", packContainer: "carton", packSize: "200", packUnit: "g" };
    expect(inPack(carton)).toBe(true);
    // A shop's proposal that says what one weighs, and no pack, is sold by the piece.
    expect(inPack({ ...carton, packCount: "1", packContainer: " " })).toBe(false);
    // With a reference, one piece says nothing more; without, what one weighs stays.
    expect(asPiece(carton)).toEqual(complete);
    expect(asPiece({ ...carton, model: "" })).toEqual({ ...complete, model: "", packSize: "200", packUnit: "g" });
  });

  it("asks a brand unless it has none, and a name", () => {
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
    expect(lacks({ ...complete, brand: "", model: "", generic: true }, { unsized: true })).toEqual({});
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
