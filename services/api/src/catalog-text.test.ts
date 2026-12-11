import { describe, expect, it } from "vitest";
import {
  baseSize,
  decimalText,
  equivalenceKey,
  fold,
  packText,
  searchText,
  searchWords,
  sizeText,
  variantLabel,
  type VariantFacts,
} from "./catalog-text.ts";

const rice: VariantFacts = {
  productName: "Riz parfumé",
  brand: "Marque du Marché",
  pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
  specs: [],
};

describe("folding", () => {
  it("drops accents and case, reads ligatures as letters, and makes every other run one space", () => {
    expect(fold("Riz parfumé")).toBe("riz parfume");
    expect(fold("  Patte d’Oie ")).toBe("patte d oie");
    expect(fold("ŒUFS frais — Cœur")).toBe("oeufs frais coeur");
    expect(fold("Électroménager")).toBe("electromenager");
    expect(fold("0,75 L")).toBe("0 75 l");
    expect(fold("!!!")).toBe("");
  });

  it("reads compatibility forms as the letters they stand for", () => {
    expect(fold("ﬁlet")).toBe("filet");
    expect(fold("Ｒｉｚ ２５")).toBe("riz 25");
  });

  it("splits a search into its folded words, each once, a number and its unit one word", () => {
    expect(searchWords("Riz  RIZ 25 kg")).toEqual(["riz", "25kg"]);
    expect(searchWords("riz 25")).toEqual(["riz", "25"]);
    expect(searchWords("huile 0,5 L")).toEqual(["huile", "0d5l"]);
    expect(searchWords("huile 0.5l")).toEqual(["huile", "0d5l"]);
    expect(searchWords("sucre 1 000 g")).toEqual(["sucre", "1000g"]);
    expect(searchWords("kg 25")).toEqual(["kg", "25"]);
    expect(searchWords("— ")).toEqual([]);
  });
});

describe("sizes", () => {
  it("writes a number plainly, without an exponent", () => {
    expect(decimalText(25)).toBe("25");
    expect(decimalText(0.75)).toBe("0.75");
    expect(decimalText(1e-7)).toBe("0.0000001");
    expect(decimalText(1.5e-7)).toBe("0.00000015");
    expect(decimalText(1e21)).toBe("1000000000000000000000");
    expect(decimalText(1.25e22)).toBe("12500000000000000000000");
  });

  it("compares sizes in grams and millilitres, so 0.75 l and 750 ml are one", () => {
    expect(baseSize({ value: 0.75, unit: "l" })).toBe("ml:750");
    expect(baseSize({ value: 750, unit: "ml" })).toBe("ml:750");
    expect(baseSize({ value: 1, unit: "kg" })).toBe("g:1000");
    expect(baseSize({ value: 1000, unit: "g" })).toBe("g:1000");
    expect(baseSize({ value: 0.0005, unit: "kg" })).toBe("g:0.5");
    expect(baseSize({ value: 2.5, unit: "g" })).toBe("g:2.5");
  });

  it("writes a size in French: a decimal comma, a narrow no-break space between thousands, L for litres", () => {
    expect(sizeText({ value: 25, unit: "kg" })).toBe("25 kg");
    expect(sizeText({ value: 0.75, unit: "l" })).toBe("0,75 L");
    expect(sizeText({ value: 1000, unit: "g" })).toBe("1 000 g");
    expect(sizeText({ value: 1234567.5, unit: "ml" })).toBe("1 234 567,5 ml");
  });
});

describe("the equivalence key (spec §6, §26)", () => {
  it("is one for one pack however it's written", () => {
    const litre = {
      productName: "Huile végétale",
      pack: { count: 1, size: { value: 0.75, unit: "l" as const } },
      specs: [],
    };
    const ml = {
      productName: "huile vegetale",
      pack: { count: 1, size: { value: 750, unit: "ml" as const } },
      specs: [],
    };
    expect(equivalenceKey(litre)).toBe(equivalenceKey(ml));
  });

  it("leaves the container's name out, and keeps a 25 kg bag apart from five 5 kg bags", () => {
    const carton = { ...rice, pack: { count: 1, container: "carton", size: { value: 25, unit: "kg" as const } } };
    expect(equivalenceKey(carton)).toBe(equivalenceKey(rice));
    const five = { ...rice, pack: { count: 5, container: "sac", size: { value: 5, unit: "kg" as const } } };
    expect(equivalenceKey(five)).not.toBe(equivalenceKey(rice));
  });

  it("tells brands, grades, sizes and specs apart, and reads specs in any order", () => {
    expect(equivalenceKey({ ...rice, brand: "Autre" })).not.toBe(equivalenceKey(rice));
    expect(equivalenceKey({ ...rice, brand: undefined, grade: "Marque du Marché" })).not.toBe(equivalenceKey(rice));
    const polo = (specs: VariantFacts["specs"]) => ({ productName: "Polo", pack: { count: 1 }, specs });
    const m = { key: "taille", label: "Taille", value: "M" };
    const red = { key: "couleur", label: "Couleur", value: "Rouge" };
    expect(equivalenceKey(polo([m, red]))).toBe(equivalenceKey(polo([red, { ...m, label: "Size", value: "m" }])));
    expect(equivalenceKey(polo([m]))).not.toBe(equivalenceKey(polo([{ ...m, value: "L" }])));
    expect(equivalenceKey(polo([]))).not.toBe(equivalenceKey(polo([m])));
  });

  it("adds a catalog variant's folded model after the rest, and reads a key without one as Stage 1's", () => {
    const tv = { productName: "Téléviseur", brand: "Écranor", pack: { count: 1 }, specs: [] };
    expect(equivalenceKey({ ...tv, model: undefined })).toBe(equivalenceKey(tv));
    expect(equivalenceKey({ ...tv, model: "43EX1" })).not.toBe(equivalenceKey({ ...tv, model: "50EX1" }));
    expect(equivalenceKey({ ...tv, model: "43-ex 1" })).toBe(equivalenceKey({ ...tv, model: "43 EX 1" }));
    const parts = (key: string) => JSON.parse(key) as unknown[];
    expect(parts(equivalenceKey({ ...tv, model: "43EX1" }))).toEqual([...parts(equivalenceKey(tv)), "43ex1"]);
    expect(searchText({ ...tv, model: "43EX1" }, "Écranor 43EX1").split(" ")).toContain("43ex1");
  });
});

describe("the label", () => {
  it("writes the product, its brand, its grade, its pack and its specs", () => {
    expect(variantLabel(rice)).toBe("Riz parfumé · Marque du Marché · sac de 25 kg");
    expect(variantLabel({ productName: "Huile", pack: { count: 6, size: { value: 1, unit: "l" } }, specs: [] })).toBe(
      "Huile · 6 × 1 L",
    );
    expect(
      variantLabel({
        productName: "Polo",
        pack: { count: 1 },
        specs: [{ key: "taille", label: "Taille", value: "M" }],
      }),
    ).toBe("Polo · taille M");
    expect(variantLabel({ productName: "Ventilateur sur pied", pack: { count: 1 }, specs: [] })).toBe(
      "Ventilateur sur pied",
    );
    expect(
      variantLabel({ productName: "Maïs", grade: "Grade A", pack: { count: 1, container: "sac" }, specs: [] }),
    ).toBe("Maïs · Grade A · sac");
    // Two variants that differ by their grade alone never read the same.
    const graded = (grade: string): VariantFacts => ({ ...rice, grade });
    expect(variantLabel(graded("Extra"))).toBe("Riz parfumé · Marque du Marché · Extra · sac de 25 kg");
    expect(variantLabel(graded("Extra"))).not.toBe(variantLabel(graded("Standard")));
  });

  it("writes a pack of several", () => {
    expect(packText({ count: 12 })).toBe("lot de 12");
    expect(packText({ count: 12, container: "carton" })).toBe("carton de 12");
    expect(packText({ count: 12, container: "carton", size: { value: 0.5, unit: "l" } })).toBe("carton de 12 × 0,5 L");
    expect(packText({ count: 1 })).toBeUndefined();
  });
});

describe("the search text", () => {
  it("holds every folded word once, each number whole, the size also in one word and in its other units", () => {
    const text = searchText(rice, variantLabel(rice));
    expect(text).toBe("riz parfume marque du marche sac de 25 kg 25kg 25000g");
    const oil = (value: number, unit: "l" | "ml"): VariantFacts => ({
      productName: "Huile",
      pack: { count: 1, size: { value, unit } },
      specs: [],
    });
    // A decimal is one word: "5", "75" and "5l" aren't in 0,75 L's or 0,5 L's text.
    expect(searchText(oil(0.75, "l"), "Huile · 0,75 L")).toBe("huile 0d75 l 0d75l 750ml");
    expect(searchText(oil(0.5, "l"), "Huile · 0,5 L").split(" ")).not.toContain("5l");
    expect(searchText(oil(5, "l"), "Huile · 5 L")).toBe("huile 5 l 5l 5000ml");
    // Grouped thousands are one number: "1 000 g" holds no "1" or "000" alone, and is found as 1 kg.
    const sugar: VariantFacts = {
      productName: "Sucre",
      pack: { count: 1, size: { value: 1000, unit: "g" } },
      specs: [],
    };
    expect(searchText(sugar, variantLabel(sugar))).toBe("sucre 1000 g 1000g 1kg");
    expect(searchText(oil(750, "ml"), variantLabel(oil(750, "ml")))).toBe("huile 750 ml 750ml 0d75l");
  });
});
