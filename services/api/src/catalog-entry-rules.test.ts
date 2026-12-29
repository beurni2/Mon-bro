// What a catalog entry's version may hold and what a later version may change (cat §2.2, §8.2,
// §11.2; T64; CAT-07; FQ53, FQ158; docs/plans/stage-2-catalog.md part 2).
import { describe, expect, it } from "vitest";
import type { Attribute } from "./category-schema.ts";
import {
  attributesFit,
  frenchNumber,
  identified,
  kindProblem,
  materialChange,
  requiredKeysFit,
  requiredStated,
  valueDisplay,
  type Content,
} from "./catalog-entry-rules.ts";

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
const resolution: Attribute = {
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
};
const schema = [screen, wifi, resolution];

/** `value` without `keys` (exactOptionalPropertyTypes: an absent field, never an undefined one). */
function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key as K))) as Omit<T, K>;
}

const size43 = { type: "number", key: "ecran_pouces", value: 43 } as const;
const fullHd = { type: "choice", key: "resolution", value: "full_hd" } as const;

const tv: Content = {
  title: "Écranor 43EX1 · 43 pouces",
  brand: "Écranor",
  model: "43EX1",
  generic: false,
  pack: { count: 1 },
  attributes: [size43, fullHd],
  conditions: ["new"],
  aliases: ["télé 43"],
  placeholder: false,
  ready_for_review: false,
};

describe("the attributes an entry states", () => {
  it("fit when each names a key of the schema version once, with its type and, for a choice, one of its values", () => {
    expect(attributesFit([], schema)).toBe(true);
    expect(attributesFit(tv.attributes, schema)).toBe(true);
    expect(attributesFit([{ type: "boolean", key: "wifi", value: false }], schema)).toBe(true);
  });

  it("don't fit with a key the version doesn't hold, a key twice, another type or a value outside the choices", () => {
    expect(attributesFit([{ type: "boolean", key: "bluetooth", value: true }], schema)).toBe(false);
    expect(
      attributesFit(
        [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "number", key: "ecran_pouces", value: 32 },
        ],
        schema,
      ),
    ).toBe(false);
    expect(attributesFit([{ type: "choice", key: "wifi", value: "oui" }], schema)).toBe(false);
    expect(attributesFit([{ type: "choice", key: "resolution", value: "uhd" }], schema)).toBe(false);
    expect(attributesFit([{ type: "number", key: "ecran_pouces", value: Number.NaN }], schema)).toBe(false);
  });

  it("state every attribute the schema requires, or leave one out", () => {
    expect(requiredStated(tv.attributes, schema)).toBe(true);
    expect(requiredStated([{ type: "boolean", key: "wifi", value: true }], schema)).toBe(false);
    expect(requiredStated([], [wifi, resolution])).toBe(true);
  });

  it("name, for a family, only keys of the schema version as required", () => {
    expect(requiredKeysFit(["ecran_pouces", "wifi"], schema)).toBe(true);
    expect(requiredKeysFit([], schema)).toBe(true);
    expect(requiredKeysFit(["bluetooth"], schema)).toBe(false);
  });
});

describe("a variant before its first publication (FQ53, FQ158)", () => {
  it("is exact, with a brand and a model or none, or generic, with neither", () => {
    expect(kindProblem(tv)).toBeNull();
    expect(kindProblem(without(tv, "model"))).toBeNull();
    expect(kindProblem({ ...without(tv, "brand", "model"), generic: true })).toBeNull();
  });

  it("names the field that's missing, or that a generic entry holds", () => {
    expect(kindProblem(without(tv, "brand"))).toBe("brand");
    expect(kindProblem(without(tv, "brand", "model"))).toBe("brand");
    expect(kindProblem({ ...without(tv, "model"), brand: "—" })).toBe("brand");
    expect(kindProblem({ ...tv, model: "—" })).toBe("model");
    expect(kindProblem({ ...tv, generic: true })).toBe("brand");
    expect(kindProblem({ ...without(tv, "brand"), generic: true })).toBe("model");
  });

  it("says which goods it is by its model, or by every attribute the schema requires", () => {
    const less: Content = { ...tv, attributes: [fullHd] };
    expect(identified(less, schema)).toBe(true);
    expect(identified(without(less, "model"), schema)).toBe(false);
    expect(identified(without(tv, "model"), schema)).toBe(true);
    expect(identified({ ...without(less, "brand", "model"), generic: true }, schema)).toBe(false);
    expect(identified({ ...without(tv, "brand", "model"), generic: true }, schema)).toBe(true);
  });
});

describe("a version after the first publication (T64; CAT-07; cat §8.2)", () => {
  it("may change the title, aliases, the barcode, a newly stated attribute, a newly allowed condition and review", () => {
    expect(
      materialChange("variant", tv, {
        ...tv,
        title: "Écranor 43EX1 · 43 pouces · Full HD",
        aliases: ["télé 43", "tv 43"],
        gtin: "06123456789012",
        attributes: [...tv.attributes, { type: "boolean", key: "wifi", value: true }],
        conditions: ["new", "used"],
        placeholder: true,
        ready_for_review: true,
      }),
    ).toBeNull();
  });

  it("may not change a stated attribute's value, nor leave it out", () => {
    expect(
      materialChange("variant", tv, {
        ...tv,
        attributes: [{ ...size43, value: 50 }, fullHd],
      }),
    ).toBe("attributes");
    expect(materialChange("variant", tv, { ...tv, attributes: [size43] })).toBe("attributes");
  });

  it("may not change the brand, the model, the grade, whether it's generic or the pack", () => {
    expect(materialChange("variant", tv, { ...tv, brand: "Autre" })).toBe("brand");
    expect(materialChange("variant", tv, { ...tv, model: "43EX2" })).toBe("model");
    expect(materialChange("variant", tv, { ...tv, grade: "extra" })).toBe("grade");
    expect(materialChange("variant", tv, { ...tv, generic: true })).toBe("generic");
    expect(materialChange("variant", tv, { ...tv, pack: { count: 2 } })).toBe("pack");
  });

  it("reads a pack by its count and its size in base units, whatever the unit or the container's name", () => {
    const oil: Content = { ...tv, pack: { count: 1, container: "bidon", size: { value: 0.75, unit: "l" } } };
    expect(materialChange("variant", oil, { ...oil, pack: { count: 1, size: { value: 750, unit: "ml" } } })).toBeNull();
    expect(
      materialChange("variant", oil, {
        ...oil,
        pack: { count: 1, container: "bouteille", size: { value: 0.75, unit: "l" } },
      }),
    ).toBeNull();
    const rice: Content = { ...tv, pack: { count: 1, size: { value: 25, unit: "kg" } } };
    expect(
      materialChange("variant", rice, { ...rice, pack: { count: 1, size: { value: 25000, unit: "g" } } }),
    ).toBeNull();
    expect(materialChange("variant", oil, { ...oil, pack: { count: 1, size: { value: 1, unit: "l" } } })).toBe("pack");
    expect(materialChange("variant", oil, { ...oil, pack: { count: 2, size: { value: 0.75, unit: "l" } } })).toBe(
      "pack",
    );
    expect(materialChange("variant", oil, { ...oil, pack: { count: 1, size: { value: 750, unit: "g" } } })).toBe(
      "pack",
    );
    expect(materialChange("variant", oil, { ...oil, pack: { count: 1 } })).toBe("pack");
  });

  it("may not take back an allowed condition", () => {
    const both: Content = { ...tv, conditions: ["new", "used"] };
    expect(materialChange("variant", both, { ...both, conditions: ["new"] })).toBe("conditions");
    expect(materialChange("variant", both, { ...both, conditions: ["used", "new"] })).toBeNull();
  });

  it("may not change a family's required attributes, though their order doesn't matter", () => {
    const family: Content = {
      title: "Smart TV 43 pouces",
      attributes: [size43],
      required_attribute_keys: ["ecran_pouces", "wifi"],
      aliases: [],
      placeholder: false,
      ready_for_review: false,
    };
    expect(
      materialChange("family", family, { ...family, required_attribute_keys: ["wifi", "ecran_pouces"] }),
    ).toBeNull();
    expect(materialChange("family", family, { ...family, required_attribute_keys: ["ecran_pouces"] })).toBe(
      "required_attribute_keys",
    );
    expect(
      materialChange("family", family, { ...family, required_attribute_keys: ["ecran_pouces", "wifi", "resolution"] }),
    ).toBe("required_attribute_keys");
  });

  it("may not state a new attribute for a family, which would narrow what its published variants mean", () => {
    const family: Content = {
      title: "Smart TV",
      attributes: [],
      required_attribute_keys: [],
      aliases: [],
      placeholder: false,
      ready_for_review: false,
    };
    expect(materialChange("family", family, { ...family, attributes: [size43] })).toBe("attributes");
    expect(
      materialChange("variant", tv, {
        ...tv,
        attributes: [...tv.attributes, { type: "boolean", key: "wifi", value: true }],
      }),
    ).toBeNull();
    expect(materialChange("family", family, { ...family, title: "Téléviseur connecté" })).toBeNull();
  });
});

describe("a value as a card shows it", () => {
  it("reads a number in French with its unit, a choice by its label and a yes-or-no as Oui or Non", () => {
    expect(valueDisplay(screen, { type: "number", key: "ecran_pouces", value: 43 })).toBe("43 pouces");
    expect(valueDisplay(resolution, { type: "choice", key: "resolution", value: "full_hd" })).toBe("Full HD");
    expect(valueDisplay(wifi, { type: "boolean", key: "wifi", value: true })).toBe("Oui");
    expect(valueDisplay(wifi, { type: "boolean", key: "wifi", value: false })).toBe("Non");
    expect(valueDisplay(without(screen, "unit"), { ...size43, value: 2.5 })).toBe("2,5");
  });

  it("groups thousands with a narrow no-break space and writes decimals with a comma", () => {
    expect(frenchNumber(1000)).toBe("1 000");
    expect(frenchNumber(1234567.25)).toBe("1 234 567,25");
    expect(frenchNumber(0.75)).toBe("0,75");
    expect(frenchNumber(-1500)).toBe("-1 500");
  });

  it("throws on a value its attribute can't hold, which the checks keep out", () => {
    expect(() => valueDisplay(resolution, { type: "choice", key: "resolution", value: "uhd" })).toThrow();
    expect(() => valueDisplay(wifi, { type: "number", key: "wifi", value: 1 })).toThrow();
  });
});
