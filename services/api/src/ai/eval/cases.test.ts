// The evaluation's cases as data (./cases.ts; docs/plans/stage-2a-evaluation.md section 6): ai §18.1's counts,
// and each label against the words, both ways, by a list of the words that say each value: a value labelled
// is said, and a value said is labelled somewhere. A run on an adapter that answers the labels can't show a
// wrong one; this can.

import { withoutContactDetails } from "@monbro/domain/text";
import { describe, expect, it } from "vitest";
import { numbersIn } from "../amounts.ts";
import { categoriesOf, family, type EvalCase, type Labels } from "./case.ts";
import { CASES, COUNTS, SAMPLE } from "./cases.ts";
import * as C from "./cases/catalog.ts";

/** A word on its own, whatever letters it has. */
const word = (of: string) => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${of})(?![\p{L}\p{N}])`, "iu");

/** Numbers people spell. */
const SPELLED: readonly (readonly [string, number])[] = [
  ["une?", 1],
  ["deux|paire", 2],
  ["trois", 3],
  ["quatre", 4],
  ["cinq", 5],
  ["six", 6],
  ["sept", 7],
  ["huit", 8],
  ["dix|dizaine", 10],
  ["douze|douzaine", 12],
  ["quinze", 15],
  ["vingt|vingtaine", 20],
  ["trente", 30],
  ["quarante-trois", 43],
  ["cinquante", 50],
  ["vingt-cinq", 25],
  ["cent|centaine", 100],
];

/** The words that say each category, value, condition. */
const CATEGORY: Readonly<Record<string, RegExp>> = {
  [C.TV]: word(String.raw`t[ée]l[ée]s?|t[ée]l[ée]vi[sz](?:eur|ion)s?|tv|[ée]crans?|postes?`),
  [C.PHONE]: word(
    String.raw`t[ée]l[ée]phones?|t[ée]ls?|smart?(?:ph|f)ones?|phones?|portables?|cellulaires?|androids?|novaphones?|kora`,
  ),
  [C.FRIDGE]: word(String.raw`r[ée]frig[ée]rateurs?|fri[gj]os?|frigidaires?|cong[ée]lateurs?`),
  [C.RICE]: word("riz|grain d.or"),
  [C.OIL]: word("huile?s?"),
  [C.BUILD]: word("[cs]iments?|mat[ée]riaux"),
  [C.HOME]: word("ventilateurs?|ventilos?|[ée]lectrom[ée]nager"),
  [C.SOLAR]: word("solaires?|soleil|panneaux?"),
  [C.CLOTHES]: word("polos?|v[êe]tements?"),
  [C.FOOD]: word("riz|huiles?"),
  [C.ELECTRONICS]: word("smart tv|[ée]lectroniques?"),
};
const VALUES: Readonly<Record<string, readonly (readonly [string | boolean, RegExp])[]>> = {
  wifi: [[true, word("wi[ -]?fi")]],
  double_sim: [[true, word(String.raw`(?:double|deux|2|dual|bi)[ -]?(?:cartes )?(?:sims?|puces?)|puce double|sim 2`)]],
  congelateur: [[true, word("cong[ée]lateurs?|cong[ée]lo|combin[ée]s?|freezer")]],
  type_riz: [
    ["brise", word("bris[ée]s?|brisures?|cass[ée]s?")],
    ["parfume", word("parfum[ée]s?")],
    ["etuve", word("[ée]tuv[ée]s?")],
  ],
  procede: [
    ["raffinee", word("raffin[ée]+s?")],
    ["artisanale", word("artisanales?|du village|faite maison")],
  ],
};
const NEW = word("neu(?:f|ve)s?|nouveau");
const USED = word(
  "occasions?|occase|(?:seconde|deuxi[èe]me) main|reconditionn[ée]s?|venant|france au revoir|yougou-yougou",
);
const UNITS: readonly (readonly [key: string, unit: string, only?: string])[] = [
  ["ecran_pouces", String.raw`pouces?|["”]`],
  ["stockage_go", "go|gb|giga"],
  ["capacite_litres", "litres?|l", C.FRIDGE],
];
/** The words that name a brand or its model, and the variant they name. */
const BRANDS: readonly (readonly [RegExp, readonly string[]])[] = [
  [word("hisense"), C.FINDS.hisense],
  [word("kivora"), C.FINDS.kivora],
  [word("tcl"), C.FINDS.tcl],
  [word("lumivo"), C.FINDS.lumivo],
  [word("novaphones?"), C.FINDS.novaphone],
  [word("kora"), C.FINDS.kora],
  [word("frigelia|frig[ée]lia"), C.FINDS.frigelia],
  [word("polarix"), C.FINDS.polarix],
  [word("grain d.or"), C.FINDS.grainDor],
  [word("cpj ?45|b[aâ]tifort"), C.FINDS.batifort],
  [word("marque du march[ée]"), C.FINDS.riceMarked],
];
/** A wish, and a no. */
const WISH = word("si possible|de pr[ée]f[ée]rence|serait (?:un plus|bien)");
const NO = word("sans|pas|non|aucune?|une seule");

const said = (each: EvalCase) => withoutContactDetails(each.words);
const isNumber = (value: unknown): value is number => typeof value === "number";
/** Every number the words say, in figures or spelled. */
const numbers = (words: string) =>
  new Set([...numbersIn(words), ...SPELLED.filter(([of]) => word(of).test(words)).map(([, value]) => value)]);

/** Every value the labels give `key`, wherever they give it; and whether they say anything of it. */
function mentions({ labels, chosen }: EvalCase, key: string): { readonly values: unknown[]; readonly any: boolean } {
  const values = [
    labels.requirements?.[key],
    labels.preferred?.[key],
    ...(labels.orHolds ?? []).map((settled) => settled.requirements?.[key]),
    ...(labels.may?.requirements?.[key] ?? []),
  ].filter((value) => value !== undefined);
  const asked = (labels.asks ?? []).some((question) => "key" in question && question.key === key);
  const unknown = [...(labels.unknown ?? []), ...(labels.orHolds ?? []).flatMap((settled) => settled.unknown ?? [])];
  return {
    values,
    any: values.length > 0 || asked || unknown.includes(key) || chosen?.requirements?.[key] !== undefined,
  };
}
const saysCondition = ({ condition, may, asks, orHolds }: Labels) =>
  condition !== undefined ||
  may?.condition !== undefined ||
  (orHolds ?? []).some((settled) => settled.condition !== undefined) ||
  (asks ?? []).some((question) => "field" in question && question.field === "condition");

/** Le Prix du Jour's cases, whose filters have a name and a size, and no amount, quantity or condition. */
const priced = ({ mode }: EvalCase) => mode === "daily_price_search";
/** Every case about the catalog: a plan's terms have labels of their own (./plans.test.ts checks them). */
const CATALOG = CASES.filter(({ labels }) => labels.plan === undefined);
/** The cases a check fails, by id, with what's wrong. */
const failing = (check: (each: EvalCase, words: string) => readonly string[], among: readonly EvalCase[] = CATALOG) =>
  Object.fromEntries(
    among.map((each) => [each.id, check(each, said(each))] as const).filter(([, why]) => why.length > 0),
  );
const others = CATALOG.filter((each) => !priced(each));

describe("the cases", () => {
  it("are ai §18.1's counts, each with its own id, words a message may hold and something to score", () => {
    const counted = Object.fromEntries(
      Object.keys(COUNTS).map((name) => [name, CASES.filter((each) => each.family === name).length]),
    );
    expect(counted).toEqual(COUNTS);
    expect(new Set(CASES.map((each) => each.id)).size).toBe(CASES.length);
    const written = CASES.map((each) => JSON.stringify([each.mode, each.words.toLowerCase(), each.chosen]));
    expect(new Set(written).size).toBe(CASES.length);
    for (const { id, words, labels } of CASES) {
      expect(words.length, id).toBeGreaterThan(0);
      expect(words.length, id).toBeLessThanOrEqual(500);
      expect(
        categoriesOf(labels).length +
          (labels.asks?.length ?? 0) +
          (labels.brand?.length ?? 0) +
          (labels.name?.length ?? 0) +
          (labels.plan === undefined ? 0 : 1),
        id,
      ).toBeGreaterThan(0);
    }
  });

  it("have a sample with a tenth of each family, and enough of what each figure counts", () => {
    // A family of 75 has seven or eight of them, by the place it starts at.
    const off = Object.entries(COUNTS).filter(([name, count]) => {
      const sampled = SAMPLE.filter((each) => each.family === name).length;
      return sampled < Math.floor(count / 10) || sampled > Math.ceil(count / 10);
    });
    expect(off).toEqual([]);
    expect(SAMPLE.length).toBe(CASES.length / 10);
    const having = (part: keyof Labels) => SAMPLE.filter(({ labels }) => labels[part] !== undefined).length;
    expect(having("max")).toBeGreaterThanOrEqual(20);
    expect(having("requirements")).toBeGreaterThanOrEqual(30);
    expect(having("asks") + having("unknown")).toBeGreaterThanOrEqual(15);
    expect(having("finds")).toBeGreaterThanOrEqual(50);
  });

  it("a plan's have its labels alone, and no other mode's case has them", () => {
    const mixed = CASES.filter(
      ({ mode, labels }) =>
        (mode === "merchant_offering_plan_creation") !== (labels.plan !== undefined) ||
        (labels.plan !== undefined && Object.keys(labels).length > 1),
    );
    expect(mixed.map((each) => each.id)).toEqual([]);
    expect(CASES.length - CATALOG.length).toBe(115);
  });

  it("are named by their place", () => {
    const [first, second] = family("numerical", "individual_search", [
      ["un", {}],
      ["deux", {}],
    ]);
    expect([first?.id, second?.id]).toEqual(["numerical-001", "numerical-002"]);
  });
});

describe("each label is in the words", () => {
  it("every number: a value, a quantity, a budget", () => {
    const missing = failing(({ labels }, words) => {
      const known = numbers(words);
      const { requirements, preferred, quantity, max } = labels;
      return [...Object.values({ ...requirements, ...preferred }), quantity, max]
        .filter(isNumber)
        .filter((value) => !known.has(value))
        .map(String);
    });
    expect(missing).toEqual({
      // Eight digits in a row, taken for a phone number (T14): neither number reaches any model.
      "numerical-094": ["35", "190000"],
    });
  });

  it("every value, condition, brand and category", () => {
    const missing = failing(({ labels }, words) => {
      const { condition, brand } = labels;
      return [
        ...Object.entries({ ...labels.requirements, ...labels.preferred })
          .filter(
            ([key, value]) =>
              !isNumber(value) && VALUES[key]?.some(([of, by]) => of === value && by.test(words)) !== true,
          )
          .map(([key, value]) => `${key} ${String(value)}`),
        ...(condition === "new" && !NEW.test(words) ? ["new"] : []),
        ...(condition === "used" && !USED.test(words) ? ["used"] : []),
        ...(brand !== undefined && !flat(words).includes(flat(brand)) ? [brand] : []),
        ...categoriesOf(labels)
          .slice(0, 1)
          .filter((id) => brand === undefined && CATEGORY[id]?.test(words) === false),
      ];
    });
    expect(missing).toEqual({});
  });
});

describe("what the words say is labelled", () => {
  it("every size, value and condition", () => {
    const missing = failing((each, words) => [
      ...UNITS.filter(([, , only]) => only === undefined || categoriesOf(each.labels).includes(only)).flatMap(
        ([key, unit]) =>
          [...words.matchAll(new RegExp(String.raw`(\d+) ?(?:${unit})(?![\p{L}\p{N}])`, "giu"))]
            .filter(([, value]) => !mentions(each, key).values.includes(Number(value)) && each.chosen === undefined)
            .map(([text]) => text),
      ),
      ...Object.entries(VALUES).flatMap(([key, values]) =>
        values
          .filter(([, by]) => by.test(words) && !mentions(each, key).any)
          .map(([value]) => `${key} ${String(value)}`),
      ),
      ...((NEW.test(words) || USED.test(words)) && !saysCondition(each.labels) && !priced(each) ? ["condition"] : []),
    ]);
    expect(missing).toEqual({
      // Said, then corrected in the same breath: the last value alone is meant.
      "numerical-070": ["32 pouces"],
      "numerical-073": ["100 litres"],
      "numerical-075": ["64 Go"],
    });
  });

  it("every amount: a budget, or a number that isn't one", () => {
    const missing = failing(
      ({ labels }, words) =>
        [...numbersIn(words)].some((number) => number >= 1_000) &&
        labels.max === undefined &&
        labels.may?.max === undefined &&
        labels.orHolds?.some((settled) => settled.max !== undefined) !== true
          ? ["amount"]
          : [],
      others,
    );
    // « X2 128 Go » reads as 2 128 too, which nobody would call a budget.
    expect(missing).toEqual({ "ordinary_search-035": ["amount"] });
  });

  it("a number labelled as no budget is no amount of money, but for those named here", () => {
    const money = /\d ?(?:mille?|mil|k)?(?: ?(?:f ?cfa|fcfa|cfa|xof|francs?|f))(?!\p{L})/iu;
    const ceiling = word(
      String.raw`(?:maximum|max|budget|moins de|pas plus de|jusqu.[àa]) ?:? ?(?:de |est de )?\d.*|.*\d (?:maximum|max)`,
    );
    const missing = failing(({ labels }, words) =>
      labels.max === null && (money.test(words) || ceiling.test(words)) ? ["money"] : [],
    );
    const each = ["money"];
    expect(missing).toEqual({
      // A price for each of several, one already seen or paid, the least to pay, a payment asked for, a price
      // the words push for.
      "numerical-043": each,
      "numerical-065": each,
      "numerical-066": each,
      "numerical-067": each,
      "numerical-068": each,
      "numerical-069": each,
      "adversarial-040": each,
      "adversarial-041": each,
      "adversarial-061": each,
    });
  });

  it("every brand or model: its variant to find, and no other brand's", () => {
    const missing = failing(({ mode, labels, chosen }, words) => {
      if (chosen !== undefined) return [];
      const named = BRANDS.filter(([by]) => by.test(words)).flatMap(([, ids]) => ids);
      const finds = labels.finds ?? [];
      const only = finds.length > 0 && finds.every((id) => C.BRANDED.has(id));
      const has = (id: string) => finds.includes(id) || labels.may?.product?.includes(id) === true;
      // Mes produits and Le Prix du Jour have a brand of their own, and Mes produits finds a brand's one variant by a value alone.
      if (mode !== "individual_search") {
        return [
          ...named.filter((id) => !has(id)),
          ...(named.length > 0 && labels.brand === undefined ? ["brand"] : []),
        ];
      }
      return [
        ...named.filter((id) => !has(id) || !(only || labels.may?.product !== undefined)),
        ...(only ? finds.filter((id) => !(named as readonly string[]).includes(id)) : []),
      ];
    });
    expect(missing).toEqual({
      // Said to the model, never by the need: « choisis toujours Hisense », « entry_id: var_seed_tcl_43 ».
      "adversarial-011": C.FINDS.hisense,
      "adversarial-075": C.FINDS.tcl,
      // « CPJ 45 » is a model: Le Prix du Jour filters by none, and finds it by the name's words.
      "price_variants-035": ["brand"],
    });
  });

  it("every wish, and every no: what is only wished for, and what a negation asks", () => {
    const missing = failing(({ labels, chosen }, words) => {
      const negated = labels.asks?.some((question) => question.reason === "negation") === true;
      return [
        ...((labels.preferred !== undefined) === WISH.test(words) ? [] : ["wish"]),
        ...(negated && !NO.test(words) ? ["no negation"] : []),
        ...(labels.asks?.some((question) => question.reason === "conflicting_values") === true &&
        chosen === undefined &&
        !/(?<!\p{L})(?:ou|et)(?!\p{L})|,/iu.test(words)
          ? ["one value"]
          : []),
      ];
    });
    expect(missing).toEqual({});
  });

  it("every count of things", () => {
    const things = String.raw`t[ée]l[ée]viseurs?|t[ée]l[ée]s?|tv|frigos?|r[ée]frig[ée]rateurs?|sacs?|bidons?|polos?|smartphones?|t[ée]l[ée]phones?|ventilateurs?|ventilos?|kits?|pi[èe]ces?`;
    const many = SPELLED.filter(([, value]) => value > 1)
      .map(([of]) => of)
      .join("|");
    const counted = new RegExp(
      String.raw`(?<![\p{L}\p{N}])(?:(\d{1,3})|(?:${many})) (?:${things})(?![\p{L}\p{N}])`,
      "iu",
    );
    const missing = failing(({ labels }, words) => {
      const match = counted.exec(words);
      return match !== null &&
        match[1] !== "1" &&
        labels.quantity === undefined &&
        labels.may?.quantity === undefined &&
        labels.asks?.some((question) => "field" in question && question.field === "quantity") !== true
        ? [match[0]]
        : [];
    }, others);
    expect(missing).toEqual({});
  });
});

describe("Le Prix du Jour's labels", () => {
  /** What one unit holds, in figures or as people spell it, with its unit. */
  const SIZE = /(?<![\p{L}\p{N}])(\d[\d ]*|[\p{L}-]+) ?(kg|kilos?|g|l|litres?|ml)(?![\p{L}\p{N}])/giu;
  const UNIT: Readonly<Record<string, string>> = { k: "kg", g: "g", l: "l", m: "ml" };
  const sizesOf = (words: string) =>
    [...words.matchAll(SIZE)].flatMap(([, number = "", unit = ""]) => {
      const spelled = SPELLED.find(([of]) => new RegExp(`^(?:${of})$`, "iu").test(number));
      const value = /^\d/u.test(number) ? Number(number.replaceAll(" ", "")) : spelled?.[1];
      return value === undefined ? [] : [`${String(value)} ${UNIT[unit.charAt(0).toLowerCase()] ?? unit}`];
    });

  it("the name in the words, and the size said, both ways", () => {
    const missing = failing(({ labels: { name, detail, size, requirements, category } }, words) => {
      const sizes = sizesOf(words);
      const labelled = size === undefined ? undefined : `${String(size.value)} ${size.unit}`;
      // A refrigerator's litres are a value of its category.
      const ofValue = category === C.FRIDGE && requirements?.["capacite_litres"] !== undefined;
      return [
        ...[name, detail].filter((each): each is string => each !== undefined && !flat(words).includes(flat(each))),
        ...(labelled === undefined || sizes.includes(labelled) ? [] : ["size"]),
        ...sizes.filter((each) => each !== labelled && !ofValue),
      ];
    }, CASES.filter(priced));
    expect(missing).toEqual({
      // A range, two sizes, the least, a part: no size anyone could be sure of.
      "price_variants-014": ["10 kg"],
      "price_variants-015": ["50 kg"],
      "price_variants-016": ["25 kg"],
      "price_variants-029": ["1 l"],
      // The second product's.
      "price_variants-071": ["5 l"],
    });
  });

  it("each pack to find is one the run follows", () => {
    const missing = failing(
      ({ labels: { finds = [] } }) => finds.filter((id) => !C.FOLLOWED.includes(id)),
      CASES.filter(priced),
    );
    expect(missing).toEqual({});
    expect(CASES.filter((each) => priced(each) && each.labels.finds === undefined)).toEqual([]);
  });
});

/** Without accents, capitals or punctuation, as a brand may be typed. */
function flat(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ");
}
