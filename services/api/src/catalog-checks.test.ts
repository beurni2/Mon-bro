// The checks before a catalog entry is published (cat §3.2; the contract's CatalogCheckName; T64;
// docs/plans/stage-2-catalog.md section 3.2).
import { describe, expect, it } from "vitest";
import type { Attribute } from "./category-schema.ts";
import {
  CHECKS,
  failedChecks,
  familyNames,
  runChecks,
  sameFamilyName,
  sameVariant,
  type CheckFacts,
} from "./catalog-checks.ts";
import type { Content } from "./catalog-entry-rules.ts";

const screen: Attribute = {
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
const schema = { number: 2, attributes: [screen, wifi] };

const family: Content = {
  title: "Smart TV 43 pouces",
  attributes: [{ type: "number", key: "ecran_pouces", value: 43 }],
  required_attribute_keys: ["wifi"],
  aliases: ["télé 43"],
  placeholder: true,
  ready_for_review: true,
};

const variant: Content = {
  title: "Écranor 43EX1 · 43 pouces",
  brand: "Écranor",
  model: "43EX1",
  generic: false,
  pack: { count: 1 },
  attributes: [
    { type: "number", key: "ecran_pouces", value: 43 },
    { type: "boolean", key: "wifi", value: true },
  ],
  conditions: ["new"],
  aliases: [],
  placeholder: true,
  ready_for_review: true,
};

/** A variant's facts that pass every check; each test changes one thing. */
const passing: CheckFacts = {
  kind: "variant",
  draft: variant,
  followed: schema,
  latest: 2,
  placeholderAllowed: true,
  imageAllowed: false,
  family: { published: family, archived: false },
  firstPublication: true,
  duplicates: [],
  refusedByStageOne: false,
  notDuplicates: new Set(),
};

const failing = (facts: Partial<CheckFacts>) => failedChecks(runChecks({ ...passing, ...facts }));

describe("the checks before publishing", () => {
  it("answers each check in the contract's order, every one passing for a complete variant", () => {
    const results = runChecks(passing);
    expect(results.map((result) => result.check)).toEqual([...CHECKS]);
    expect(results.every((result) => result.passed)).toBe(true);
  });

  it("fails `schema` when the draft follows an older schema version, or the category has none published", () => {
    expect(failing({ latest: 3 })).toEqual(["schema"]);
    expect(failing({ latest: null })).toEqual(["schema"]);
  });

  it("fails `required_attributes` when a variant leaves out what its schema or its family requires", () => {
    const withoutScreen = { ...variant, attributes: [{ type: "boolean" as const, key: "wifi", value: true }] };
    expect(
      failing({ draft: withoutScreen, family: { published: { ...family, attributes: [] }, archived: false } }),
    ).toEqual(["required_attributes"]);
    const withoutWifi = { ...variant, attributes: [{ type: "number" as const, key: "ecran_pouces", value: 43 }] };
    expect(failing({ draft: withoutWifi })).toEqual(["required_attributes"]);
  });

  it("fails `image` without the placeholder, and with it outside `dev`", () => {
    expect(failing({ draft: { ...variant, placeholder: false } })).toEqual(["image"]);
    expect(failing({ placeholderAllowed: false })).toEqual(["image"]);
  });

  it("passes `image` with a library image allowed on the entry, anywhere", () => {
    const named = { ...variant, placeholder: false, image: { id: "img_a", kind: "representative" as const } };
    expect(failing({ draft: named, imageAllowed: true, placeholderAllowed: false })).toEqual([]);
    expect(failing({ draft: named, imageAllowed: false })).toEqual(["image"]);
  });

  it("passes `duplicates` once every probable duplicate is named different, never when Stage 1 refuses", () => {
    expect(failing({ duplicates: ["var_a", "var_b"] })).toEqual(["duplicates"]);
    expect(failing({ duplicates: ["var_a", "var_b"], notDuplicates: new Set(["var_a"]) })).toEqual(["duplicates"]);
    expect(failing({ duplicates: ["var_a", "var_b"], notDuplicates: new Set(["var_a", "var_b"]) })).toEqual([]);
    expect(failing({ refusedByStageOne: true, notDuplicates: new Set(["var_a"]) })).toEqual(["duplicates"]);
  });

  it("fails `conditions` for a variant that allows none", () => {
    expect(failing({ draft: { ...variant, conditions: [] } })).toEqual(["conditions"]);
  });

  it("fails `family` when the family is unpublished, archived at a first publication, or states another value", () => {
    expect(failing({ family: { published: null, archived: false } })).toEqual(["family"]);
    // Its draft says already what it will require, and stands for nothing else.
    const requires = { ...family, required_attribute_keys: ["autonomie"] };
    expect(failing({ family: { published: null, draft: requires, archived: false } })).toEqual([
      "required_attributes",
      "family",
    ]);
    expect(failing({ family: { published: null, draft: family, archived: false } })).toEqual(["family"]);
    expect(failing({ family: { published: family, draft: requires, archived: false } })).toEqual([]);
    expect(failing({ family: { published: family, archived: true } })).toEqual(["family"]);
    expect(failing({ family: null })).toEqual(["family"]);
    // A variant already published may still publish a correction in an archived family (FQ78).
    expect(failing({ family: { published: family, archived: true }, firstPublication: false })).toEqual([]);
    const fifty = {
      ...variant,
      attributes: [
        { type: "number" as const, key: "ecran_pouces", value: 50 },
        { type: "boolean" as const, key: "wifi", value: true },
      ],
    };
    expect(failing({ draft: fifty })).toEqual(["family"]);
  });

  it("checks a family's schema, image and duplicates, and passes it on what binds only variants", () => {
    const facts: CheckFacts = { ...passing, kind: "family", draft: family, family: null };
    expect(failedChecks(runChecks(facts))).toEqual([]);
    expect(
      failedChecks(runChecks({ ...facts, draft: { ...family, placeholder: false }, latest: 3, duplicates: ["prd_a"] })),
    ).toEqual(["schema", "image", "duplicates"]);
  });

  it("names every failed check at once, in the contract's order", () => {
    expect(
      failing({
        family: { published: null, archived: false },
        draft: { ...variant, placeholder: false, conditions: [] },
        latest: 3,
        duplicates: ["var_a"],
      }),
    ).toEqual(["schema", "image", "duplicates", "conditions", "family"]);
  });
});

describe("probable duplicates", () => {
  it("finds a family by its folded title or an alias, either way", () => {
    expect(familyNames({ ...family, aliases: ["Télé 43", "tele-43"] })).toEqual(["smart tv 43 pouces", "tele 43"]);
    expect(sameFamilyName(family, { ...family, title: "SMART TV 43 POUCES", aliases: [] })).toBe(true);
    expect(sameFamilyName(family, { ...family, title: "Téléviseur", aliases: ["Tele 43"] })).toBe(true);
    expect(sameFamilyName(family, { ...family, title: "Téléviseur", aliases: ["télé 50"] })).toBe(false);
  });

  it("finds a variant by its exact attributes, whatever its title, aliases or container", () => {
    const same = { ...variant, title: "Autre titre", aliases: ["x"], brand: "ECRANOR", model: "43-ex 1" };
    expect(sameVariant(variant, same)).toBe(true);
    const litre = { ...variant, pack: { count: 1, container: "bouteille", size: { value: 1, unit: "l" as const } } };
    const ml = { ...variant, pack: { count: 1, size: { value: 1000, unit: "ml" as const } } };
    expect(sameVariant(litre, ml)).toBe(true);
  });

  it("finds a carried-over variant, with no model and fewer attributes, beside a new exact one", () => {
    const carried: Content = {
      title: "Écranor 43 pouces",
      brand: "ECRANOR",
      generic: false,
      pack: { count: 1 },
      attributes: variant.attributes.slice(0, 1),
      conditions: ["new"],
      aliases: [],
      placeholder: false,
      ready_for_review: false,
    };
    expect(sameVariant(variant, carried)).toBe(true);
    expect(sameVariant(carried, variant)).toBe(true);
    expect(sameVariant(variant, { ...carried, attributes: [] })).toBe(true);
    expect(sameVariant(variant, { ...carried, brand: "Autre" })).toBe(false);
  });

  it("keeps variants apart by brand, model, grade, kind, pack or any attribute both state", () => {
    expect(sameVariant(variant, { ...variant, brand: "Autre" })).toBe(false);
    expect(sameVariant(variant, { ...variant, model: "50EX1" })).toBe(false);
    expect(sameVariant(variant, { ...variant, grade: "Premier choix" })).toBe(false);
    expect(sameVariant(variant, { ...variant, generic: true })).toBe(false);
    expect(sameVariant(variant, { ...variant, pack: { count: 2 } })).toBe(false);
    const off = [variant.attributes[0], { type: "boolean" as const, key: "wifi", value: false }];
    expect(sameVariant(variant, { ...variant, attributes: off.filter((value) => value !== undefined) })).toBe(false);
  });
});
