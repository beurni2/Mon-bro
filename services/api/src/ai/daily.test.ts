// Le Prix du Jour's search session (docs/plans/stage-3-price-guidance.md section 3; ai §4.2, §5.2, §8.1; T66, T67,
// T70): what a tap changes, what the buyer's words merge, the one question asked next; and what the model's facts
// become once the server has read them against the packs followed.
import { describe, expect, it } from "vitest";
import type { Attribute } from "../category-schema.ts";
import {
  appliedDaily,
  FIRST_DAILY_FILTERS,
  idle,
  interpretedDaily,
  nextDailyStep,
  sameSize,
  stepAfterDailyWords,
  type DailyAnswer,
  type DailyFacts,
  type DailyFilters,
  type DailyFound,
} from "./daily.ts";
import { dailyContextOf } from "./prompts.ts";
import type { PackSize, Refused } from "./sessions.ts";
import { validatedDaily, type DailyInterpretation } from "./validate.ts";

const EXPLICIT = { source: "explicit", confirmation_required: false } as const;
/** Read from their words, sure: never one they tapped. */
const SAID = { ...EXPLICIT, said: true } as const;
const CONFIRMED = { source: "confirmed", confirmation_required: false } as const;
const WAITING = { source: "explicit", confirmation_required: true, said: true } as const;
const INFERRED = { source: "inferred", confirmation_required: true, said: true } as const;

const KG25: PackSize = { value: 25, unit: "kg" };
const KG5: PackSize = { value: 5, unit: "kg" };
const RICE: readonly Attribute[] = [
  {
    type: "boolean",
    key: "etuve",
    label: "Étuvé",
    required: false,
    on_card: true,
    comparison: "equal",
  },
];
const SCHEMAS = new Map([["cat_riz", RICE]]);

const filters = (over: Partial<DailyFilters> = {}): DailyFilters => ({ ...FIRST_DAILY_FILTERS, ...over });
const rice = (over: Partial<DailyFilters> = {}) => filters({ name: { value: "riz", ...EXPLICIT }, ...over });
const pack = (place: number, over: Partial<DailyFacts> = {}): DailyFacts => ({
  entryId: `ent_${String(place)}`,
  attributes: [],
  brand: null,
  grade: null,
  size: null,
  ...over,
});
const found = (matches: readonly DailyFacts[]): DailyFound => ({ ids: matches.map((each) => each.entryId), matches });
const packs = (n: number, over: (place: number) => Partial<DailyFacts> = () => ({})) =>
  found(Array.from({ length: n }, (_, place) => pack(place, over(place))));
function tap(from: DailyFilters, answer: DailyAnswer): DailyFilters {
  const next = appliedDaily(from, answer, RICE);
  if ("refusal" in next) throw new Error(`refused: ${next.facts.param}`);
  return next;
}
const said = (over: Partial<DailyInterpretation> = {}): DailyInterpretation => ({
  attributes: [],
  unknown_keys: [],
  ...over,
});
const merge = (from: DailyFilters, words: Partial<DailyInterpretation>, spoken = false, another = false) =>
  interpretedDaily(from, said(words), SCHEMAS, spoken, another);

describe("a tap", () => {
  it("chooses a name, a brand, a grade, a size and a category, each confirmed", () => {
    let next = tap(filters(), { kind: "name", name: "riz" });
    next = tap(next, { kind: "brand", brand: "Saveur" });
    next = tap(next, { kind: "grade", grade: "Parfumé" });
    next = tap(next, { kind: "size", size: KG25 });
    expect(next).toMatchObject({ name: { value: "riz" }, brand: { value: "Saveur" }, size: { value: KG25 } });
    expect(next.grade).toMatchObject({ value: "Parfumé", confirmation_required: false });
    const byCategory = tap(next, { kind: "category", category_id: "cat_riz" });
    expect(byCategory.category).toMatchObject({ id: "cat_riz", confirmation_required: false });
    expect(byCategory.size).toEqual(next.size);
  });

  it("confirms everything that waits at once, and changes nothing else", () => {
    const from = rice({
      name: { value: "riz", ...WAITING },
      brand: { value: "Saveur", ...EXPLICIT },
      size: { value: KG25, ...INFERRED },
      attributes: [{ type: "boolean", key: "etuve", value: true, ...INFERRED }],
    });
    const next = tap(from, { kind: "confirm" });
    expect(next).toEqual({
      ...from,
      name: { value: "riz", ...CONFIRMED },
      size: { value: KG25, ...CONFIRMED },
      attributes: [{ type: "boolean", key: "etuve", value: true, ...CONFIRMED }],
    });
    expect(tap(next, { kind: "confirm" })).toEqual(next);
  });

  it("skips a question by clearing its field, and asks it again once it's answered", () => {
    const many = packs(8, (place) => ({ brand: place % 2 === 0 ? "Saveur" : "Dorée", size: place < 4 ? KG5 : KG25 }));
    expect(nextDailyStep(rice(), null, many)).toMatchObject({ question: "choose_brand" });
    const skipped = tap(rice(), { kind: "clear", field: "brand" });
    expect(skipped.skipped).toEqual(["brand"]);
    expect(nextDailyStep(skipped, null, many)).toMatchObject({ question: "choose_size" });
    expect(tap(skipped, { kind: "brand", brand: "Saveur" }).skipped).toEqual([]);
    expect(tap(tap(skipped, { kind: "clear", field: "brand" }), { kind: "clear", field: "size" }).skipped).toEqual([
      "brand",
      "size",
    ]);
  });

  it("clears the name without skipping anything, and refuses a key beside a field that has none", () => {
    const next = tap(rice({ size: { value: KG25, ...EXPLICIT } }), { kind: "clear", field: "name" });
    expect(next).toEqual(filters({ size: { value: KG25, ...EXPLICIT } }));
    for (const field of ["name", "brand", "grade", "size"] as const) {
      const refused = appliedDaily(rice(), { kind: "clear", field, key: "etuve" }, RICE) as Refused;
      expect(refused.refusal).toBe("INVALID_REQUEST");
    }
  });
});

describe("the next step", () => {
  const cases: readonly (readonly [string, DailyFilters, DailyFound, object])[] = [
    ["nothing looked for", filters(), packs(9), { component: "describe" }],
    [
      "a skipped question alone looks for nothing",
      filters({ skipped: ["brand"] }),
      packs(9),
      { component: "describe" },
    ],
    [
      "a value that waits, whatever is found",
      rice({ size: { value: KG25, ...INFERRED } }),
      packs(0),
      { component: "confirm_values", question: "confirm_values" },
    ],
    ["none", rice(), packs(0), { component: "no_match" }],
    ["one: the buyer opens it", rice(), packs(1), { component: "choose_product", entry_ids: ["ent_0"] }],
    [
      "five are read at a glance",
      rice(),
      packs(5, (place) => ({ brand: String(place) })),
      { component: "choose_product" },
    ],
    [
      "the brand first",
      rice(),
      packs(6, (place) => ({ brand: place % 2 === 0 ? "Saveur" : "Dorée", grade: String(place % 3) })),
      { component: "choose_value", question: "choose_brand", names: ["Dorée", "Saveur"], skippable: true },
    ],
    [
      "then the grade, when one brand is left",
      rice(),
      packs(6, (place) => ({ brand: "Saveur", grade: ["Étuvé", "Brisé", "Parfumé"][place % 3] ?? null })),
      { question: "choose_grade", names: ["Brisé", "Étuvé", "Parfumé"] },
    ],
    [
      "then the size, the smallest first, one size once however it's written",
      rice(),
      packs(6, (place) => ({
        size: [KG25, KG5, { value: 5_000, unit: "g" as const }][place % 3] ?? null,
      })),
      { question: "choose_size", sizes: [{ value: 5_000, unit: "g" }, KG25] },
    ],
    [
      "then a value of the category",
      rice({ category: { id: "cat_riz", ...EXPLICIT } }),
      packs(6, (place) => ({ attributes: [{ type: "boolean", key: "etuve", value: place % 2 === 0 }] })),
      { component: "choose_value", question: "choose_attribute" },
    ],
    [
      "a brand spelt two ways is one, so it isn't asked",
      rice(),
      packs(6, (place) => ({ brand: ["Dorée", "DOREE"][place % 2] ?? null, grade: String(place % 2) })),
      { question: "choose_grade" },
    ],
    [
      "two brands, each by its first spelling",
      rice(),
      packs(6, (place) => ({ brand: ["Dorée", "Saveur", "doree"][place % 3] ?? null })),
      { question: "choose_brand", names: ["Dorée", "Saveur"] },
    ],
    ["the packs, when nothing tells them apart", rice(), packs(30), { component: "choose_product" }],
    [
      "never a list longer than a question holds",
      rice(),
      packs(40, (place) => ({ brand: String(place) })),
      { component: "choose_product" },
    ],
  ];
  it.each(cases)("%s", (_, from, matches, step) => {
    expect(nextDailyStep(from, RICE, matches)).toMatchObject(step);
  });
});

describe("the buyer's words", () => {
  it("fill what isn't known, each explicit value sure and each reading waiting", () => {
    const { filters: next } = merge(filters(), {
      name: { value: "riz", source: "explicit" },
      size: { value: KG25, source: "explicit" },
      brand: { value: "Saveur", source: "inferred" },
    });
    expect(next).toEqual(
      filters({
        name: { value: "riz", ...SAID },
        size: { value: KG25, ...SAID },
        brand: { value: "Saveur", ...INFERRED },
      }),
    );
  });

  it("wait for one tap when spoken, the category aside (T70)", () => {
    const { filters: next } = merge(
      filters(),
      {
        name: { value: "riz", source: "explicit" },
        category: { id: "cat_riz", source: "explicit" },
        size: { value: KG25, source: "explicit" },
      },
      true,
    );
    expect(next.name?.confirmation_required).toBe(true);
    expect(next.size?.confirmation_required).toBe(true);
    expect(next.category?.confirmation_required).toBe(false);
    expect(nextDailyStep(tap(next, { kind: "confirm" }), RICE, packs(2)).component).toBe("choose_product");
  });

  it("make a name longer, keep it when they say less, and start again with another", () => {
    const from = rice({ name: { value: "riz", ...SAID }, size: { value: KG25, ...SAID }, skipped: ["brand"] });
    expect(merge(from, { name: { value: "Riz parfumé", source: "explicit" } }).filters).toMatchObject({
      name: { value: "Riz parfumé" },
      size: { value: KG25 },
      skipped: ["brand"],
    });
    const longer = rice({ name: { value: "Riz parfumé", ...CONFIRMED } });
    expect(merge(longer, { name: { value: "riz", source: "explicit" } }).filters).toEqual(longer);
    // Another product: what was held of the first is forgotten, and a name they had tapped isn't replaced unseen.
    expect(merge(from, { name: { value: "huile", source: "explicit" } }).filters).toEqual(
      filters({ name: { value: "huile", ...SAID } }),
    );
    expect(merge(longer, { name: { value: "huile", source: "explicit" } }).filters.name).toEqual({
      value: "huile",
      source: "explicit",
      confirmation_required: true,
      said: true,
    });
  });

  it("take a plural for the same product, whatever they tapped of it", () => {
    const from = rice({ name: { value: "sardine", ...SAID }, size: { value: KG25, ...CONFIRMED } });
    expect(merge(from, { name: { value: "sardines", source: "explicit" } }).filters).toEqual(from);
    const many = rice({ name: { value: "Sardines à l'huile", ...SAID }, size: { value: KG25, ...CONFIRMED } });
    expect(merge(many, { name: { value: "sardine", source: "explicit" } }).filters).toEqual(many);
  });

  it("wait for a tap when another product would drop anything they had tapped, whichever it is", () => {
    for (const held of [
      { name: { value: "riz", ...CONFIRMED } },
      { size: { value: KG25, ...CONFIRMED } },
      { brand: { value: "Saveur", ...CONFIRMED } },
      { grade: { value: "Entier", ...CONFIRMED } },
      { category: { id: "cat_riz", ...CONFIRMED } },
      { attributes: [{ type: "boolean", key: "etuve", value: true, ...CONFIRMED }] as const },
    ]) {
      const merged = merge(rice({ name: { value: "riz", ...SAID }, ...held }), {
        name: { value: "huile", source: "explicit" },
        size: { value: KG5, source: "explicit" },
      });
      expect(merged.filters, JSON.stringify(held)).toEqual(
        filters({ name: { value: "huile", ...WAITING }, size: { value: KG5, ...WAITING } }),
      );
    }
  });

  it("keep what they chose for another of the same kind, whose name waits only when they tapped the first", () => {
    const size = { value: KG25, ...CONFIRMED };
    for (const [first, second] of [
      ["riz parfumé", "riz brisé"],
      ["riz parfumé", "parfumé long"],
      ["huiles de palme", "huile d'arachide"],
    ] as const) {
      const words = { name: { value: second, source: "explicit" } } as const;
      expect(merge(filters({ name: { value: first, ...SAID }, size }), words).filters).toEqual(
        filters({ name: { value: second, ...SAID }, size }),
      );
      expect(merge(filters({ name: { value: first, ...CONFIRMED }, size }), words).filters).toEqual(
        filters({ name: { value: second, ...WAITING }, size }),
      );
    }
    // One that says more is the same, told better.
    const more = merge(filters({ name: { value: "riz", ...CONFIRMED }, size }), {
      name: { value: "riz parfumé", source: "explicit" },
    });
    expect(more.filters).toEqual(filters({ name: { value: "riz parfumé", ...SAID }, size }));
    // « En poudre » isn't what it is.
    const milk = filters({ name: { value: "lait en poudre", ...SAID }, size });
    expect(merge(milk, { name: { value: "savon en poudre", source: "explicit" } }).filters).toEqual(
      filters({ name: { value: "savon en poudre", ...WAITING } }),
    );
  });

  it("start again with a category of other packs, and with a name whose packs are outside the one held", () => {
    const from = rice({ name: { value: "huile", ...SAID }, size: { value: KG5, ...SAID } });
    const toRice = { category: { id: "cat_riz", source: "explicit" } } as const;
    expect(merge(from, toRice, false, true).filters).toEqual(filters({ category: { id: "cat_riz", ...SAID } }));
    expect(merge({ ...from, size: { value: KG5, ...CONFIRMED } }, toRice, false, true).filters).toEqual(
      filters({ category: { id: "cat_riz", ...WAITING } }),
    );
    const inRice = filters({ category: { id: "cat_riz", ...SAID }, skipped: ["brand"] });
    expect(merge(inRice, { name: { value: "huile", source: "explicit" } }, false, true).filters).toEqual(
      filters({ name: { value: "huile", ...SAID } }),
    );
    // Even one that says less of the name held.
    const oil = filters({ name: { value: "huile de riz", ...SAID } });
    expect(merge(oil, { name: { value: "riz", source: "explicit" }, ...toRice }, false, true).filters).toEqual(
      filters({ name: { value: "riz", ...SAID }, category: { id: "cat_riz", ...SAID } }),
    );
  });

  it("take nothing else while they're asked between the category they chose and another", () => {
    const from = filters({ category: { id: "cat_riz", ...CONFIRMED } });
    const merged = merge(from, {
      category: { id: "cat_huile", source: "explicit" },
      size: { value: KG5, source: "explicit" },
    });
    expect(merged).toEqual({ filters: from, conflict: { field: "category", category_ids: ["cat_riz", "cat_huile"] } });
  });

  it("ask what an unclear word means only when their name doesn't show it", () => {
    const merged = merge(filters(), { name: { value: "portable", source: "explicit" } });
    const step = (n: number) =>
      stepAfterDailyWords(merged, said(), true, null, packs(n), ["cat_riz", "cat_huile"]).component;
    expect([0, 1, 5, 6].map(step)).toEqual(["choose_category", "choose_product", "choose_product", "choose_category"]);
  });

  it.each([
    [
      "brand",
      { value: "Saveur", ...CONFIRMED },
      { value: "Dorée", source: "explicit" },
      { names: ["Dorée", "Saveur"] },
    ],
    ["grade", { value: "Brisé", ...CONFIRMED }, { value: "Étuvé", source: "explicit" }, { names: ["Brisé", "Étuvé"] }],
    ["size", { value: KG25, ...CONFIRMED }, { value: KG5, source: "explicit" }, { sizes: [KG5, KG25] }],
  ] as const)("ask between a chosen %s and another said, which replaces nothing", (field, held, told, step) => {
    const from = rice({ [field]: held });
    const merged = merge(from, { [field]: told });
    expect(merged.filters).toEqual(from);
    expect(stepAfterDailyWords(merged, said({ [field]: told }), true, null, packs(9))).toMatchObject({
      component: "choose_value",
      question: `choose_${field}`,
      reason: "conflicting_values",
      ...step,
    });
  });

  it("ask nothing between two spellings of one brand", () => {
    const from = rice({ brand: { value: "Dorée", ...CONFIRMED } });
    const merged = merge(from, { brand: { value: "DOREE", source: "explicit" } });
    expect(merged.between).toBeUndefined();
    expect(merged.filters).toEqual(from);
  });

  it("replace a value they had only said, and take a size said in another unit as the same", () => {
    const typed = rice({ size: { value: KG25, ...SAID } });
    expect(merge(typed, { size: { value: KG5, source: "explicit" } }).filters.size?.value).toEqual(KG5);
    const tapped = rice({ size: { value: KG5, ...CONFIRMED } });
    const merged = merge(tapped, { size: { value: { value: 5_000, unit: "g" }, source: "explicit" } });
    expect(merged.between).toBeUndefined();
    expect(merged.filters).toEqual(tapped);
  });

  it("answer a question skipped before", () => {
    const from = rice({ skipped: ["brand", "size"] });
    expect(merge(from, { brand: { value: "Saveur", source: "explicit" } }).filters.skipped).toEqual(["size"]);
  });

  it("that say nothing of a product leave the box, with no pack looked for", () => {
    const merged = merge(filters(), {});
    expect(idle(merged.filters)).toBe(true);
    expect(stepAfterDailyWords(merged, said(), true, null, packs(0))).toMatchObject({ component: "describe" });
  });
});

describe("one size", () => {
  it("is itself across its units, and never another's", () => {
    // Each gram up to a sack's 50 kg: no thousandth is lost on the way.
    const kept = Array.from({ length: 50_000 }, (_, at) => at + 1).filter(
      (g) =>
        sameSize({ value: g / 1_000, unit: "kg" }, { value: g, unit: "g" }) &&
        sameSize({ value: g / 1_000, unit: "l" }, { value: g, unit: "ml" }) &&
        !sameSize({ value: g, unit: "g" }, { value: g + 1, unit: "g" }) &&
        !sameSize({ value: g, unit: "g" }, { value: g, unit: "ml" }),
    );
    expect(kept).toHaveLength(50_000);
  });
});

describe("the model's facts", () => {
  const fact = (quote: string, what: string, value: unknown = null, how?: string) => ({
    said: quote,
    what,
    ...(how === undefined ? {} : { how }),
    value,
  });
  const schemaOfRice = { categoryId: "cat_riz", attributes: RICE };
  const check = (words: string, facts: readonly object[], from = filters(), schemas = [schemaOfRice]) =>
    validatedDaily(
      JSON.stringify({ facts }),
      dailyContextOf({
        categories: [
          { id: "cat_riz", name: "Riz" },
          { id: "cat_huile", name: "Huiles" },
        ],
        names: ["Riz parfumé long", "Huile végétale raffinée", "Lait en poudre"],
        brands: ["Saveur", "Dorée"],
        grades: ["25 % de brisures", "Entier"],
        schemas,
        filters: from,
        vocabulary: [],
        words,
      }),
    );
  const read = (words: string, facts: readonly object[], from = filters()) => {
    const answer = check(words, facts, from);
    if (!("ok" in answer)) throw new Error(JSON.stringify(answer));
    expect(answer, words).not.toHaveProperty("problems");
    return answer.ok;
  };

  it("give the name the words say, sure, or the catalog's for them, which waits", () => {
    expect(read("c combien le riz parfumé ?", [fact("riz parfumé", "NAME", "riz parfumé")])).toEqual(
      said({ name: { value: "riz parfumé", source: "explicit" } }),
    );
    expect(read("du ris long", [fact("ris", "NAME", "riz")]).name).toEqual({ value: "Riz", source: "inferred" });
    expect(read("la blanche nido", [fact("blanche", "NAME", "lait poudre")]).name).toEqual({
      value: "Lait poudre",
      source: "inferred",
    });
  });

  it("keep the buyer's own spelling or the catalog's, never the model's", () => {
    expect(read("du  RIZ parfumés svp", [fact("riz parfumé", "NAME", "‮Riz\u200b parfumé")]).name).toEqual({
      value: "RIZ parfumés",
      source: "explicit",
    });
    expect(read("huile de palme", [fact("huile de palme", "NAME", "HUILE palme")]).name?.value).toBe("huile de palme");
    // A word between that the model leaves out, a price among them, isn't of the name.
    expect(read("du riz 15000 parfumé", [fact("riz 15000 parfumé", "NAME", "riz parfumé")]).name?.value).toBe(
      "riz parfumé",
    );
    // Longer than a name can be.
    const long = `riz ${"tres ".repeat(20)}bon`;
    expect(check(long, [fact(long, "NAME", long)])).toHaveProperty("problems");
    // A letter or two of the catalog's name name nothing.
    for (const start of ["h", "hui"]) {
      expect(check("un truc", [fact("truc", "NAME", start)]), start).toHaveProperty("problems");
    }
  });

  it.each([
    ["a name of nowhere", "du riz", [fact("riz", "NAME", "Mayonnaise")], "name"],
    ["a name that is no text", "du riz", [fact("riz", "NAME", 25)], "name"],
    ["a brand no pack followed has", "du riz Uncle", [fact("Uncle", "BRAND", "Uncle")], "brand"],
    ["a grade no pack followed has", "riz cassé", [fact("cassé", "GRADE", "Cassé")], "grade"],
    ["a category of nowhere", "du riz", [fact("riz", "CATEGORY", "cat_mil")], "category"],
  ])("are a problem for %s", (_, words, facts, code) => {
    const answer = check(words, facts);
    expect("problems" in answer ? answer.problems : []).toContain(code);
    expect(JSON.stringify("ok" in answer ? answer.ok : {})).not.toMatch(/Mayonnaise|Uncle|Cassé|cat_mil/u);
  });

  const sizes: readonly (readonly [string, string, DailyInterpretation["size"]])[] = [
    ["riz 25 kg", "25 kg", { value: KG25, source: "explicit" }],
    ["riz 25kg", "25kg", { value: KG25, source: "explicit" }],
    ["riz en sac de 25 kilos", "sac de 25 kilos", { value: KG25, source: "explicit" }],
    ["4x25kg de riz", "4x25kg", { value: KG25, source: "explicit" }],
    ["huile 1,5 litre", "1,5 litre", { value: { value: 1.5, unit: "l" }, source: "explicit" }],
    ["coca 33cl", "33cl", { value: { value: 330, unit: "ml" }, source: "explicit" }],
    ["jus 33,3 cl", "33,3 cl", { value: { value: 333, unit: "ml" }, source: "explicit" }],
    ["lait 400 g", "400 g", { value: { value: 400, unit: "g" }, source: "explicit" }],
    ["riz en sac de vingt-cinq kilos", "vingt-cinq kilos", { value: KG25, source: "inferred" }],
    ["riz 25 kg ou autre", "25 kg", undefined],
    ["riz pas de 25 kg", "25 kg", undefined],
    ["riz au plus 25 kg", "au plus 25 kg", undefined],
    ["riz au moins 25 kg", "au moins 25 kg", undefined],
    // However the model quotes it.
    ["riz au moins 25 kg", "25 kg", undefined],
    ["riz plus de 25 kg", "25 kg", undefined],
    ["riz à partir de 25 kg", "25 kg", undefined],
    ["riz 25 kg ou plus", "25 kg", undefined],
    ["riz 25 kg minimum", "25 kg", undefined],
    ["riz environ 25 kg", "25 kg", undefined],
    ["riz entre 5 et 25 kg", "25 kg", undefined],
    ["riz de 5 kg à 25 kg", "25 kg", undefined],
    ["riz il en faut plus, 25 kg", "25 kg", { value: KG25, source: "explicit" }],
    // A part of a size isn't one.
    ["huile 1/2 litre", "1/2 litre", undefined],
    ["huile 1/2 litre", "2 litre", undefined],
    ["huile 1 litre et demi", "1 litre", undefined],
    ["huile un litre et demi", "un litre et demi", undefined],
    ["riz 1 kg 500", "1 kg", undefined],
    // Each way people write them.
    ["riz 25kgs", "25kgs", { value: KG25, source: "explicit" }],
    ["lait 500 grs", "500 grs", { value: { value: 500, unit: "g" }, source: "explicit" }],
    ["huile 75 centilitres", "75 centilitres", { value: { value: 750, unit: "ml" }, source: "explicit" }],
    ["un litre d'huile", "un litre", { value: { value: 1, unit: "l" }, source: "inferred" }],
    ["un kilo de riz", "un kilo", { value: { value: 1, unit: "kg" }, source: "inferred" }],
    ["riz 2 sacs et 25 kg", "25 kg", { value: KG25, source: "explicit" }],
    ["riz 25 kg au moins cher", "25 kg", { value: KG25, source: "explicit" }],
    ["riz 25 kg max 15 000 F", "25 kg", { value: KG25, source: "explicit" }],
    ["riz en grand sac", "grand sac", undefined],
    // One of a range or a list, whichever of its numbers the model quotes.
    ["riz entre 5 et 10 kg", "entre 5 et 10 kg", undefined],
    ["riz entre 5 et 10 kg", "10 kg", undefined],
    ["un sac de riz de 5 à 10 kg", "5 à 10 kg", undefined],
    ["riz de 5 kg à 10 kg", "5 kg", undefined],
    ["riz de cinq à dix kilos", "cinq à dix kilos", undefined],
    ["riz 5-10 kg", "5-10 kg", undefined],
    ["riz 5 – 10 kg", "10 kg", undefined],
    ["riz 5kg/10kg", "5kg/10kg", undefined],
    ["riz 5kg/10kg", "5kg", undefined],
    ["riz 25 kg 50 kg", "25 kg 50 kg", undefined],
    ["riz 5kg 10kg 25kg", "25kg", undefined],
    ["riz 5 kg à 10", "5 kg", undefined],
    ["huile 0,5 à 1 litre", "1 litre", undefined],
    // A part of one, or two parts of one.
    ["sucre 1 kg 500 g", "1 kg 500 g", undefined],
    ["sucre 1 kg 500 g", "1 kg", undefined],
    ["sucre un kilo et 500 grammes", "un kilo et 500 grammes", undefined],
    ["huile 1 litre 500 ml", "500 ml", undefined],
    ["riz 1 kg 500 pas cher", "1 kg", undefined],
    ["huile 1 litre 50", "1 litre", undefined],
    ["huile ½ litre", "½ litre", undefined],
    ["huile un litre et demi", "un litre", undefined],
    // A bound, however it's said.
    ["riz au-dessus de 25 kg", "25 kg", undefined],
    ["riz en dessous de 25 kg", "25 kg", undefined],
    ["riz plus grand que 25 kg", "25 kg", undefined],
    ["riz moins de 25 kg", "25 kg", undefined],
    ["riz jusqu'à 25 kg", "25 kg", undefined],
    ["riz près de 25 kg", "25 kg", undefined],
    ["riz > 25 kg", "25 kg", undefined],
    ["riz ~ 25 kg", "25 kg", undefined],
    ["riz inférieur à 25 kg", "25 kg", undefined],
    ["riz 25 kg et au-delà", "25 kg", undefined],
    ["riz 25 kg+", "25 kg", undefined],
    // 5 g, or 5 000.
    ["sel 5.000 g", "5.000 g", undefined],
    ["riz 25 kg 50 kg", "25 kg", undefined],
    ["riz de 5 kg à 10 maximum", "5 kg", undefined],
    ["sucre 1,125 kg", "1,125 kg", { value: { value: 1.125, unit: "kg" }, source: "explicit" }],
    // A price or a count beside it leaves it whole; a number that may be its own waits for a tap.
    ["riz 25 kg 15 000 F", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 25 kg 12500", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 25 kg à 15 000 F", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 25 kg à 15 mille", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 25 kg 900 F", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 15000 25 kg", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 15 000 F 25 kg", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz le moins cher en 25 kg", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 25 kg, 2 sacs", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["du riz 25 kg, 5 litres", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz 25 kg 2 sacs", "25 kg", { value: { value: 25, unit: "kg" }, source: "inferred" }],
    ["riz 1,5 kg", "1,5 kg", { value: { value: 1.5, unit: "kg" }, source: "explicit" }],
    // A quote of the figures alone says the size they're of, and never another number's of the same figures.
    ["riz 25 kg", "25", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    ["riz vingt-cinq kilos", "vingt-cinq", { value: { value: 25, unit: "kg" }, source: "inferred" }],
    ["riz 25 kg 2 sacs", "25", { value: { value: 25, unit: "kg" }, source: "inferred" }],
    ["riz 2 sacs de 25 kg", "2", undefined],
    ["riz 25 F", "25", undefined],
    ["riz 5 à 10 kg", "10", undefined],
    ["riz 1 kg 500", "1", undefined],
    ["riz 25 g et 25 kg", "25", undefined],
    ["5 sacs de riz et 5 litres d'huile", "5 sacs", undefined],
    ["5 sacs de riz et 5 litres d'huile", "5", undefined],
    ["riz pour 5 personnes, sac de 25 kg, 5 litres d'eau", "5 personnes", undefined],
    ["riz pour 5 personnes, sac de 25 kg, 5 litres d'eau", "5", undefined],
    ["sucre 1,5 kg et riz 5 kg", "1,5", { value: { value: 1.5, unit: "kg" }, source: "explicit" }],
    ["huile 1,5 litre", "1", undefined],
    ["riz numéro 5, l'huile en 5 l", "5", undefined],
    ["riz 25 000 F le sac de 25 kg", "25 000", undefined],
    ["riz 25 kg, huile 25 litres", "25 kg", { value: { value: 25, unit: "kg" }, source: "explicit" }],
    // Two of 500 g, or one of 2 500: the packs say which there are.
    ["lait 2 500 g", "2 500 g", undefined],
  ];
  it.each(sizes)("read the size of « %s » from the words alone", (words, quote, size) => {
    // Whatever value the model gives beside it.
    for (const value of [null, 50, "50 kg"]) expect(read(words, [fact(quote, "PACK", value)]).size).toEqual(size);
  });

  it("read a size the model puts under a key the category doesn't have", () => {
    const answer = check("riz 25 kg", [fact("riz", "CATEGORY", "cat_riz"), fact("25 kg", "poids_kg", 25)]);
    expect("ok" in answer ? answer.ok.size : answer).toEqual({ value: KG25, source: "explicit" });
  });

  it("read of the first product alone, when the words name another", () => {
    const [riz, huile] = [fact("riz", "NAME", "riz"), fact("huile", "NAME", "huile")];
    const [brand, size] = [fact("Dorée", "BRAND", "Dorée"), fact("5 litres", "PACK")];
    const first = { value: "riz", source: "explicit" } as const;
    expect(read("du riz et de l'huile Dorée de 5 litres", [riz, huile, brand, size])).toEqual(said({ name: first }));
    expect(read("du riz Dorée, de l'huile de 5 litres", [riz, huile, brand, size])).toEqual(
      said({ name: first, brand: { value: "Dorée", source: "explicit" } }),
    );
    expect(read("de l'huile Dorée de 5 litres et du riz", [riz, huile, brand, size])).toEqual(said({ name: first }));
    expect(read("du riz et 5 litres d'huile Dorée", [riz, huile, brand, size])).toEqual(said({ name: first }));
    expect(read("huile 5 litres, riz Dorée", [riz, huile, brand, size])).toEqual(
      said({ name: first, brand: { value: "Dorée", source: "explicit" } }),
    );
    const more = [riz, fact("25 kg", "PACK"), huile];
    expect(read("du riz et aussi en 25 kg et de l'huile", more).size).toEqual({ value: KG25, source: "explicit" });
    const [inRice, steamed] = [fact("riz", "CATEGORY", "cat_riz"), fact("étuvée", "etuve", true)];
    expect(read("du riz et de l'huile étuvée", [riz, inRice, huile, steamed]).attributes).toEqual([]);
    // A sign between two of them, or a category said apart, is as good as a word.
    const both = [riz, huile, size];
    for (const words of [
      "du riz + huile 5 litres",
      "riz/huile 5 litres",
      "riz & huile 5 litres",
      "riz,huile 5 litres",
    ]) {
      expect(read(words, both), words).toEqual(said({ name: first }));
    }
    const oils = fact("huile", "CATEGORY", "cat_huile");
    expect(read("du riz et de l'huile Dorée", [riz, oils, brand])).toEqual(said({ name: first }));
    // A clause apart, it may be the name's own; and so may one beside it, or a name said twice.
    const cereals = fact("céréales", "CATEGORY", "cat_riz");
    const sure = {
      category: { id: "cat_riz", source: "explicit" },
      brand: { value: "Dorée", source: "explicit" },
    } as const;
    for (const words of ["des céréales, du riz Dorée", "céréales riz Dorée"]) {
      expect(read(words, [cereals, riz, brand]), words).toEqual(said({ name: first, ...sure }));
    }
    const twice = [fact("riz zebu", "NAME", "riz zebu"), riz, fact("25 kg", "PACK")];
    expect(read("riz zebu 25 kg", twice).size).toEqual({ value: KG25, source: "explicit" });
    expect(read("du riz. De l'huile 5 litres", both)).toEqual(said({ name: first }));
    // With nothing between two names, the packs say whether one is called by both.
    const five = { size: { value: { value: 5, unit: "l" }, source: "explicit" } } as const;
    expect(read("riz huile 5 litres", both)).toEqual(said({ name: first, ...five, whole: "riz huile" }));
    // Two words of one product, side by side, are one search.
    const long = [riz, fact("parfumé long", "NAME", "parfumé long"), fact("25 kg", "PACK")];
    expect(read("riz parfumé long 25 kg", long).size).toEqual({
      value: KG25,
      source: "explicit",
    });
  });

  // What the model kept of the words, and what they call it in all when it left some out.
  const [oil, rice] = [fact("huile", "NAME", "huile"), fact("riz", "NAME", "riz")];
  const [flour, phone] = [fact("farine", "NAME", "farine"), fact("iphone", "NAME", "iphone")];
  const [milk, cement] = [fact("lait", "NAME", "lait"), fact("ciment", "NAME", "ciment")];
  const five = fact("5 litres", "PACK");
  const grade = (quote: string) => fact(quote, "GRADE", quote);
  const golden = fact("Dorée", "BRAND", "Dorée");
  const leftOut: readonly (readonly [string, readonly object[], string])[] = [
    ["huile d'olive 5 litres", [oil, five], "huile d'olive"],
    ["huile d'olive 5 litres", [oil, fact("olive", "OTHER"), five], "huile d'olive"],
    ["un bidon d'huile d'olive de 5 litres", [oil, fact("bidon d'huile d'olive de 5 litres", "PACK")], "huile d'olive"],
    ["huile d'olive Dorée", [oil, fact("huile d'olive Dorée", "BRAND", "Dorée")], "huile d'olive"],
    ["huile Dorée d'olive 5 litres", [oil, golden, five], "huile d'olive"],
    ["huile olive 5 litres", [oil, five], "huile olive"],
    ["huile dolive 5 litres", [oil, five], "huile dolive"],
    ["huile de l'olive 5 litres", [oil, five], "huile de l'olive"],
    ["huile vierge d'olive 5 litres", [oil, five], "huile vierge d'olive"],
    ["je cherche de l'huile, huile d'olive 5 litres", [oil, five], "huile d'olive"],
    ["huille d'olive 5 litres", [fact("huille", "NAME", "huile"), five], "huille d'olive"],
    ["huile d'arachide", [oil, fact("arachide", "NAME", "arachide")], "huile d'arachide"],
    ["huile d'olive et riz 25 kg", [oil, rice], "huile d'olive"],
    ["riz parfumé", [fact("riz parfumé", "NAME", "riz")], "riz parfumé"],
    ["riz parfumé long", [rice, fact("parfumé long", "NAME", "parfumé long")], "riz parfumé long"],
    ["riz Saveur 25 kg parfumé", [rice, fact("Saveur", "BRAND", "Saveur"), fact("25 kg", "PACK")], "riz parfumé"],
    ["huile d'olive", [fact("huile", "CATEGORY", "cat_huile")], "huile d'olive"],
    ["huile d'olive", [fact("huile d'olive", "CATEGORY", "cat_huile")], "huile d'olive"],
    ["riz de Bama", [rice], "riz de Bama"],
    ["le riz, parfumé si possible", [rice], "riz parfumé"],
    ["huile, olive, 5 litres", [oil, five], "huile olive"],
    ["riz (parfumé) 25 kg", [rice, fact("25 kg", "PACK")], "riz parfumé"],
    ["riz de bonne qualité parfumé", [rice], "riz parfumé"],
    ["riz pas cher parfumé", [rice], "riz parfumé"],
    ["huile 5l olive", [oil, fact("5l", "PACK")], "huile olive"],
    // What a small word brings, or stands before the name.
    ["lait pour bébé 400 g", [milk, fact("400 g", "PACK")], "lait bébé"],
    ["lait au chocolat", [milk], "lait chocolat"],
    ["lait en poudre 400 g", [milk, fact("400 g", "PACK")], "lait en poudre"],
    ["huile pour moteur", [oil], "huile moteur"],
    ["yaourt à la fraise", [fact("yaourt", "NAME", "yaourt")], "yaourt la fraise"],
    ["un ventilateur sur pied", [fact("ventilateur", "NAME", "ventilateur")], "ventilateur pied"],
    ["basmati riz 25 kg", [rice, fact("25 kg", "PACK")], "basmati riz"],
    ["concentré de tomate", [fact("tomate", "NAME", "tomate")], "concentré de tomate"],
    // A figure of the name, never a price, a count or a size.
    ["iphone 13 à 250 000 F", [fact("iphone", "NAME", "iphone")], "iphone 13"],
    ["fer de 10", [fact("fer", "NAME", "fer")], "fer de 10"],
    ["ciment CPJ 45 50 kg", [cement, fact("CPJ 45", "OTHER"), fact("50 kg", "PACK")], "ciment CPJ 45"],
    ["2 sacs de riz pour 5 personnes à 15 mille le sac", [rice], ""],
    ["riz 25 kg max 15 000 F", [rice, fact("25 kg", "PACK")], ""],
    // Two of them, or another product's: what they're of isn't said, so all are looked for.
    ["huile d'olive ou de palme", [oil], "huile d'olive de palme"],
    ["huile Dorée 5 litres et huile moteur", [oil, golden, five], "huile moteur"],
    [
      "riz 25 kg et riz parfumé 5 kg",
      [rice, fact("25 kg", "PACK"), fact("riz parfumé", "NAME", "riz parfumé"), fact("5 kg", "PACK")],
      "",
    ],
    // A refusal goes with what it refuses, which nothing is looked for by; « non » answers something else.
    ["de l'huile Dorée 5 litres, pas d'huile de palme", [oil, golden, five], "huile pas de palme"],
    ["riz pas parfumé", [rice], "riz pas parfumé"],
    ["riz non parfumé", [rice], "riz non parfumé"],
    ["écouteurs sans fil", [fact("écouteurs", "NAME", "écouteurs")], "écouteurs sans fil"],
    ["lait sans lactose 1 litre", [milk, fact("1 litre", "PACK")], "lait sans lactose"],
    ["non je veux de l'huile d'olive 5 litres", [oil, five], "huile d'olive"],
    ["non je veux du riz parfumé", [rice], "riz parfumé"],
    // The grain, never « mais ».
    ["farine de maïs 5 kg", [flour, fact("5 kg", "PACK")], "farine de maïs"],
    ["farine de mais 5 kg", [flour, fact("5 kg", "PACK")], "farine de mais"],
    ["huile de maïs 5 litres", [oil, five], "huile de maïs"],
    ["huile Maïs 5 litres", [oil, five], "huile Maïs"],
    ["farine mais 5 kg", [flour, fact("5 kg", "PACK")], "farine mais"],
    ["farine, maïs, 5 kg", [flour, fact("5 kg", "PACK")], "farine maïs"],
    ["farine (maïs) 5 kg", [flour, fact("5 kg", "PACK")], "farine maïs"],
    ["farine de mil 5 kg", [flour, fact("5 kg", "PACK")], "farine de mil"],
    ["du riz mais pas cher", [rice], ""],
    // Two names that nothing joins, or a small word.
    ["lait au chocolat", [milk, fact("chocolat", "NAME", "chocolat")], "lait chocolat"],
    ["huile moteur", [oil, fact("moteur", "NAME", "moteur")], "huile moteur"],
    ["chargeur pour iphone 13", [fact("iphone 13", "NAME", "iphone 13")], "chargeur iphone 13"],
    ["savon au karité", [fact("karité", "NAME", "karité")], "savon karité"],
    ["lampe à pétrole", [fact("pétrole", "NAME", "pétrole")], "lampe pétrole"],
    ["ampoule à LED", [fact("ampoule", "NAME", "ampoule")], "ampoule LED"],
    // Nothing calls it but what's left out.
    ["parfumé 25 kg", [fact("25 kg", "PACK")], "parfumé"],
    ["huile Dorée 5 litres", [golden, five], "huile"],
    ["bonjour, vous avez du Dorée 5 litres ?", [golden, five], ""],
    // A model's own figures and words.
    ["iphone 13 90 000 F", [phone], "iphone 13"],
    ["iphone 13 pro max", [phone], "iphone 13 pro max"],
    ["iphone 14 plus", [phone], "iphone 14 plus"],
    ["nokia 3310", [fact("nokia", "NAME", "nokia")], "nokia 3310"],
    ["spark 20 4 go", [fact("spark", "NAME", "spark")], "spark 20 4 go"],
    ["téléphone 5G", [fact("téléphone", "NAME", "téléphone")], "téléphone 5G"],
    ["iphone le plus grand", [phone], "iphone grand"],
    ["matelas 2 personnes", [fact("matelas", "NAME", "matelas")], "matelas 2 personnes"],
    ["lait premier âge", [milk], "lait premier âge"],
    ["sel fin", [fact("sel", "NAME", "sel")], "sel fin"],
    ["t-shirt taille M", [fact("t-shirt", "NAME", "t-shirt")], "t-shirt M"],
    ["robe taille S", [fact("robe", "NAME", "robe")], "robe S"],
    ["chaussure numéro 42", [fact("chaussure", "NAME", "chaussure")], "chaussure 42"],
    ["climatiseur 12000 BTU", [fact("climatiseur", "NAME", "climatiseur")], "climatiseur 12000 BTU"],
    ["iphone 13 pro max", [fact("iphone 13 pro", "NAME", "iphone 13 pro")], "iphone 13 pro max"],
    // Whose it is hides nothing.
    ["lait pour mon bébé 400 g", [milk, fact("400 g", "PACK")], "lait bébé"],
    ["huile pour ma moto", [oil], "huile moto"],
    ["coque pour un iphone 13", [fact("iphone 13", "NAME", "iphone 13")], "coque un iphone 13"],
    ["chargeur pour mon iphone 13", [fact("iphone 13", "NAME", "iphone 13")], "chargeur iphone 13"],
    ["riz 25 kg à côté de chez moi", [rice, fact("25 kg", "PACK")], ""],
    ["plutôt le riz 25 kg finalement", [rice, fact("25 kg", "PACK")], ""],
    ["je préfère celui de 25 kg", [fact("25 kg", "PACK")], ""],
    ["25 kg suffit", [fact("25 kg", "PACK")], ""],
    // Where they buy it, for whom and how to reach them call nothing.
    ["riz 25 kg pour mon restaurant, livraison à Pissy secteur 15", [rice, fact("25 kg", "PACK")], ""],
    ["riz 25 kg, mon numéro 70 12 34 56", [rice, fact("25 kg", "PACK")], ""],
    ["riz 25 kg, appelle-moi au 70 12 34 56", [rice, fact("25 kg", "PACK")], ""],
    ["du riz, écrivez-moi ou rappelez au 70 12 34 56 svp", [rice], ""],
    ["téléphone avec appel vidéo", [fact("téléphone", "NAME", "téléphone")], "téléphone avec appel vidéo"],
    ["un téléphone juste pour appeler", [fact("téléphone", "NAME", "téléphone")], "téléphone appeler"],
    ["téléphone pour joindre ma mère", [fact("téléphone", "NAME", "téléphone")], "téléphone joindre"],
    ["montre connectée qui peut appeler", [fact("montre", "NAME", "montre")], "montre connectée appeler"],
    ["une montre qui appelle", [fact("montre", "NAME", "montre")], "montre appelle"],
    ["imprimante pour envoyer", [fact("imprimante", "NAME", "imprimante")], "imprimante envoyer"],
    ["le prix de gros du riz en gros", [rice], ""],
    ["du riz à Gounghin", [rice], ""],
    ["Riz à Zone du Bois", [rice], ""],
    ["le riz ça fait combien", [rice], ""],
    ["riz grand sac", [rice], ""],
    ["petit pois", [fact("pois", "NAME", "pois")], "petit pois"],
    ["riz 25 kg livraison", [rice, fact("25 kg", "PACK")], ""],
    // Those the model called a grade that no followed pack has are no problem beside the name.
    ["Le riz parfumé est à combien ce matin ?", [rice, grade("parfumé")], "riz parfumé"],
    ["bonsoir, huile vegetale svp", [oil, grade("vegetale")], "huile vegetale"],
    ["Le ciment CPJ 45 est à combien ?", [cement, grade("CPJ 45")], "ciment CPJ 45"],
    ["ciment CPJ 45", [fact("ciment CPJ 45", "NAME", "ciment CPJ 45"), grade("CPJ 45")], ""],
    ["riz parfumé", [rice, fact("riz parfumé", "GRADE", "parfumé")], "riz parfumé"],
    // Nothing that says when, whose, how good, how much or how many tells a product from another.
    ["le prix du riz d'aujourd'hui", [rice], ""],
    ["le prix du riz d'aujourdhui", [rice], ""],
    ["riz de ce matin", [rice], ""],
    ["du riz de qualité", [rice], ""],
    ["du riz de très bonne qualité", [rice, grade("très bonne qualité")], ""],
    ["du riz de bonne qualité", [rice, grade("bonne qualité")], ""],
    ["riz moins cher", [rice, grade("moins cher")], ""],
    ["le riz de chez vous", [rice], ""],
    ["le riz de la marque Saveur", [rice, fact("Saveur", "BRAND", "Saveur")], ""],
    // A size the model left out.
    ["riz de 25 kg", [rice], "riz de 25 kg"],
    ["riz de deux kilos", [rice], "riz de deux kilos"],
    ["riz d'environ 25 kg", [rice, fact("25 kg", "PACK")], ""],
    ["riz combien svp", [rice], ""],
    ["une moto neuve", [fact("moto", "NAME", "moto")], ""],
    ["riz pas cher", [rice], ""],
    ["riz avec livraison", [rice], ""],
    ["huile de Dorée", [oil, golden], ""],
    ["de l'huile Dorée 5 litres", [oil, golden, five], ""],
    ["riz huile", [rice, oil], "riz huile"],
    // Several sizes of a pack, of which any will do: each pack shown says its own.
    ["riz de 5 à 10 kg", [rice], ""],
    ["riz, sac de 25 ou de 50 kg", [rice], ""],
    ["riz entre 5 et 10 kg", [rice], ""],
    ["riz 25 kg ou 50 kg", [rice], ""],
    ["riz parfumé de 25 et de 50 kg", [rice], "riz parfumé"],
    // Never what isn't one: a price for one, a network, a detail before a size, what a fridge holds.
    ["riz 25 kg ou 50 kg", [rice, fact("25 kg", "PACK")], "riz 50 kg"],
    ["téléphone 8 Go et 128 Go", [fact("téléphone", "NAME", "téléphone")], "téléphone 8 Go et 128 Go"],
    ["iphone 13 ou 14, l'un ou l'autre", [fact("iphone", "NAME", "iphone")], "iphone 13 14"],
    ["fer de 10 à 3500 l'unité", [fact("fer", "NAME", "fer")], "fer de 10 3500 l"],
    ["téléphone 4G ou 5G", [fact("téléphone", "NAME", "téléphone")], "téléphone 4G 5G"],
    ["riz 5% à 25 kg", [rice], "riz 5 25 kg"],
    ["riz de 5% à 25 kg", [rice], "riz de 5 25 kg"],
    ["lait 2 à 400 g", [milk], "lait 2 400 g"],
    ["frigo de 200 à 300 litres", [fact("frigo", "NAME", "frigo")], "frigo de 200 300 litres"],
    // Another product beside it, one that a followed pack is called by.
    ["du riz et de l'huile", [rice], ""],
    ["riz 25 kg, et aussi huile d'arachide 5 litres", [rice, fact("25 kg", "PACK")], ""],
    ["riz parfumé et de l'huile", [rice], "riz parfumé"],
    // Never what may tell of the first one.
    ["du riz et du sucre", [rice], "riz et du sucre"],
    ["riz et huile", [rice], "riz et huile"],
    ["riz et un sac de 50 kg", [rice], "riz de 50 kg"],
    ["riz 25 kg et du parfumé", [rice, fact("25 kg", "PACK")], "riz et du parfumé"],
    ["du riz et du riz parfumé", [rice], "riz parfumé"],
    ["riz et de la marque Zebu", [rice], "riz Zebu"],
    ["un téléphone et un double sim", [fact("téléphone", "NAME", "téléphone")], "téléphone et un double sim"],
    ["du riz et de l'huile, pour le riz je veux du parfumé", [rice], "riz du parfumé"],
    ["du riz et de l'huile pour le riz parfumé", [rice], "riz et de l'huile parfumé"],
  ];
  it.each(leftOut)("say what « %s » calls it in all, when the model left words out", (words, facts, whole) => {
    const { whole: said } = read(words, facts);
    expect(said ?? "").toBe(whole);
  });

  it("keep the name the model read beside what it left out, and every value", () => {
    expect(read("huile Dorée d'olive 5 litres", [oil, golden, five])).toEqual(
      said({
        name: { value: "huile", source: "explicit" },
        brand: { value: "Dorée", source: "explicit" },
        size: { value: { value: 5, unit: "l" }, source: "explicit" },
        whole: "huile d'olive",
      }),
    );
  });

  it("read a grade or a brand however it's spelled, as the catalog spells it", () => {
    for (const [words, quote, known] of [
      ["riz entier", "entier", "Entier"],
      ["riz brisures 25%", "brisures 25%", "25 % de brisures"],
      ["riz 25% de brisures", "25% de brisures", "25 % de brisures"],
    ] as const) {
      expect(read(words, [rice, grade(quote)]), words).toEqual(
        said({ name: { value: "riz", source: "explicit" }, grade: { value: known, source: "explicit" } }),
      );
    }
    expect(read("huile doree", [oil, fact("doree", "BRAND", "doree")]).brand).toEqual({
      value: "Dorée",
      source: "explicit",
    });
  });

  it("refuse a grade that's neither the catalog's nor beside the name", () => {
    for (const [words, quote] of [
      ["riz 15000", "15000"],
      ["parfumé, le riz", "parfumé"],
    ] as const) {
      const answer = check(words, [rice, grade(quote)]);
      expect("problems" in answer ? answer.problems : [], words).toContain("grade");
      expect("ok" in answer ? answer.ok : {}, words).toMatchObject({ name: { value: "riz" } });
    }
  });

  it("read the category of values the words give without it, as a reading", () => {
    const [brand, steamed] = [fact("Saveur", "BRAND", "Saveur"), fact("étuvé", "etuve", true)];
    expect(read("du Saveur étuvé", [brand, steamed])).toEqual(
      said({
        category: { id: "cat_riz", source: "inferred" },
        brand: { value: "Saveur", source: "explicit" },
        attributes: [{ type: "boolean", key: "etuve", value: true, source: "explicit" }],
      }),
    );
    const refused = (words: string, facts: readonly object[], schemas?: (typeof schemaOfRice)[]) => {
      const answer = check(words, facts, filters(), schemas);
      expect("ok" in answer ? answer.ok.category : undefined, words).not.toMatchObject({ id: "cat_riz" });
      return "problems" in answer ? answer.problems : [];
    };
    // Never beside a name, which finds the packs by itself, nor beside a category said or refused.
    expect(refused("eau étuvée", [fact("eau", "NAME", "eau"), fact("étuvée", "etuve", true)])).toEqual(["no_category"]);
    const oils = fact("huile", "CATEGORY", "cat_huile");
    expect(refused("de l'huile étuvée", [oils, fact("étuvée", "etuve", true)])).toEqual(["no_category"]);
    const not = fact("riz", "CATEGORY", "cat_riz", "not");
    expect(refused("du Saveur étuvé mais pas de riz", [brand, steamed, not])).toEqual(["no_category"]);
    // Nor when two categories take them, or for a key none has.
    const both = [schemaOfRice, { categoryId: "cat_huile", attributes: RICE }];
    expect(refused("du Saveur étuvé", [brand, steamed], both)).toEqual(["no_category"]);
    expect(refused("du Saveur collant", [brand, fact("collant", "colle", true)])).toEqual(["made_up_key"]);
  });

  it("read no size of two, nor one the words don't have", () => {
    expect(read("riz 5 kg ou 25 kg", [fact("5 kg", "PACK"), fact("25 kg", "PACK")]).size).toBeUndefined();
    expect(read("riz en 5 kg et en 25 kg", [fact("5 kg", "PACK"), fact("25 kg", "PACK")]).size).toBeUndefined();
    expect(read("riz 5 kg, 25 kg", [fact("5 kg", "PACK"), fact("25 kg", "PACK")]).size).toBeUndefined();
    expect(check("du riz", [fact("25 kg", "PACK", 25)])).toMatchObject({ invented: 1 });
  });

  it("never carry a price, which stays an OTHER", () => {
    expect(read("riz à 12 500 F", [fact("riz", "NAME", "riz"), fact("12 500 F", "OTHER", 12_500)])).toEqual(
      said({ name: { value: "riz", source: "explicit" } }),
    );
  });

  it("drop what the words refuse, and leave two categories to the name", () => {
    expect(read("de l'huile, pas de riz", [fact("huile", "NAME", "huile"), fact("riz", "NAME", "riz")]).name).toEqual({
      value: "huile",
      source: "explicit",
    });
    expect(read("pas de riz", [fact("riz", "NAME", "riz")]).name).toBeUndefined();
    expect(read("riz ou huile", [fact("riz", "NAME", "riz")]).name).toEqual({ value: "riz", source: "inferred" });
    const between = [fact("riz", "CATEGORY", "cat_riz"), fact("huile", "CATEGORY", "cat_huile")];
    expect(read("riz ou huile", between).clarification).toEqual({
      reason: "ambiguous_term",
      category_ids: ["cat_riz", "cat_huile"],
    });
    expect(read("riz ou huile", [...between, fact("riz", "NAME", "riz")]).clarification).toBeUndefined();
  });
});
