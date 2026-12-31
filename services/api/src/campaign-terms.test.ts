// A Plan d'offre's terms, judged (spec §10.1, §10.2; T31; FQ131 to FQ133, FQ141): each rule at its boundaries, the
// fan of the specification's own example, and the bound said with each problem that has one.
import { describe, expect, it } from "vitest";
import type { OpeningPeriod, Weekday } from "@monbro/domain/time";
import { depositRange, judged, LIMITS, unreadable, type Draft, type Facts, type Problem } from "./campaign-terms.ts";

const us = (iso: string): bigint => BigInt(Date.parse(iso)) * 1000n;
const DAYS: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** Monday to Saturday, 08:00 to 18:00, closed for lunch, each day's two halves in either order; closed on Sunday. */
const HOURS: OpeningPeriod[] = DAYS.flatMap((day, at) => {
  const halves = [
    { day, opens: "14:00", closes: "18:00" },
    { day, opens: "08:00", closes: "12:00" },
  ];
  return at % 2 === 0 ? halves.reverse() : halves;
});
/** Tuesday 1 December 2026, 09:03. */
const NOW = us("2026-12-01T09:03:00Z");
const FACTS: Facts = { now: NOW, hours: HOURS, free: 38, product: "ready", mostAtOnceXof: null };
/** With a minimum, as the app of before ADR-095 asks it. Ten pieces at least: 13 000, 12 000 from 20, 10 000 at 30; 3 000 paid online (spec §10.1; ADR-085). */
const FAN = {
  places: 30,
  minimum: 10,
  warranty_months: 12,
  tiers: [
    { from: 1, unit_xof: 13_000 },
    { from: 20, unit_xof: 12_000 },
    { from: 30, unit_xof: 10_000 },
  ],
  upfront: "deposit",
  deposit_xof: 3_000,
  closes_at: "2026-12-04T18:00:00Z",
  pickup_from: "2026-12-05",
  pickup_until: "2026-12-11",
} satisfies Draft;

const problemsOf = (change: Draft, facts: Partial<Facts> = {}): readonly Problem[] =>
  judged({ ...FAN, ...change }, { ...FACTS, ...facts }).problems;
const without = (...fields: (keyof Draft)[]): Draft =>
  Object.fromEntries(Object.entries(FAN).filter(([field]) => !fields.includes(field as keyof Draft)));

describe("the fan's terms", () => {
  it("have no problem, and are whole: the first opening and the last closing of its days", () => {
    const { problems, terms, deposit, yields } = judged(FAN, FACTS);
    expect(problems).toEqual([]);
    expect(terms).toEqual({
      places: 30,
      maxEach: 1,
      minimum: 10,
      warrantyMonths: 12,
      tiers: [
        { threshold: 1, price: 13_000 },
        { threshold: 20, price: 12_000 },
        { threshold: 30, price: 10_000 },
      ],
      startingXof: null,
      model: { kind: "deposit", deposit: 3_000 },
      upfrontXof: 3_000,
      opens: null,
      closes: us("2026-12-04T18:00:00Z"),
      cancelBefore: us("2026-12-04T18:00:00Z"),
      pickupFrom: us("2026-12-05T08:00:00Z"),
      pickupUntil: us("2026-12-11T18:00:00Z"),
    });
    expect(deposit).toEqual({ least_xof: 2_000, most_xof: 3_000, step_xof: 500 });
    // From its ten pieces: it brings nothing with fewer (ADR-085).
    expect(yields).toEqual([
      { from: 10, unit_xof: 13_000, online_xof: 3_000, counter_xof: 10_000 },
      { from: 20, unit_xof: 12_000, online_xof: 3_000, counter_xof: 9_000 },
      { from: 30, unit_xof: 10_000, online_xof: 3_000, counter_xof: 7_000 },
    ]);
  });

  it("paid in full bring the highest price online: what's above the final one goes back to the buyer", () => {
    const { problems, terms, yields } = judged({ ...without("deposit_xof"), upfront: "full" }, FACTS);
    expect(problems).toEqual([]);
    expect(terms).toMatchObject({ model: { kind: "prepaid" }, upfrontXof: 13_000 });
    expect(yields.map(({ online_xof, counter_xof }) => [online_xof, counter_xof])).toEqual([
      [13_000, 0],
      [12_000, 0],
      [10_000, 0],
    ]);
  });

  it("say nothing of what a price brings until the minimum is right: it decides which one is the highest", () => {
    for (const minimum of [0, 31]) {
      const { problems, yields } = judged({ ...FAN, minimum }, FACTS);
      expect(problems.map(({ field }) => field)).toEqual(["minimum"]);
      expect(yields).toEqual([]);
    }
  });
});

describe("a draft", () => {
  it("not begun lacks each thing, on its own field, in the page's order; an empty list of prices is none", () => {
    const missing = ["places", "warranty_months", "tiers", "upfront", "closes_at", "pickup_from"];
    const all = [...missing, "pickup_until"].map((field) => ({ field, problem: "missing" }));
    expect(judged({}, FACTS)).toEqual({ problems: all, yields: [] });
    expect(judged({ tiers: [] }, FACTS)).toEqual({ problems: all, yields: [] });
    expect(judged(without("deposit_xof"), FACTS).problems).toEqual([{ field: "deposit_xof", problem: "missing" }]);
  });

  it("says what's wrong with its product first: not sold there now, or without an approved photo (T65, FQ67)", () => {
    for (const product of ["not_sold", "no_photo"] as const) {
      const { problems, terms, yields } = judged(FAN, { ...FACTS, product });
      expect(problems).toEqual([{ field: "product", problem: product }]);
      expect(terms).toBeUndefined();
      expect(yields).toHaveLength(3);
    }
  });

  it("can't be read with an instant or a day that doesn't exist, nor with a deposit beside the full price (T32)", () => {
    expect(unreadable(FAN)).toBeNull();
    expect(unreadable({})).toBeNull();
    expect(unreadable({ ...FAN, closes_at: "2026-02-30T18:00:00Z" })).toBe("closes_at");
    expect(unreadable({ ...FAN, opens_at: "2026-12-01T24:00:00Z" })).toBe("opens_at");
    expect(unreadable({ ...FAN, cancel_before: "2027-02-29T18:00:00Z" })).toBe("cancel_before");
    expect(unreadable({ ...FAN, pickup_from: "2026-11-31" })).toBe("pickup_from");
    expect(unreadable({ ...FAN, pickup_until: "2027-02-29" })).toBe("pickup_until");
    expect(unreadable({ ...FAN, upfront: "full" })).toBe("deposit_xof");
  });
});

describe("a plan without a minimum, for several pieces each (ADR-095; FQ160)", () => {
  it("succeeds from its first piece, at its first price, when no minimum is set", () => {
    const { problems, terms, yields } = judged(without("minimum"), FACTS);
    expect(problems).toEqual([]);
    expect(terms).toMatchObject({ minimum: 1, maxEach: 1 });
    expect(yields.map(({ from }) => from)).toEqual([1, 20, 30]);
    // Paid in full, the first price is what's paid online.
    const full = judged({ ...without("minimum", "deposit_xof"), upfront: "full" }, FACTS);
    expect([full.problems, full.terms?.upfrontXof]).toEqual([[], 13_000]);
  });

  it("lets one buyer take from one piece to fifty, and never more than it has", () => {
    const each = (max_each: number, change: Draft = {}, facts: Partial<Facts> = {}) =>
      problemsOf({ max_each, ...change }, facts);
    const tooHigh = (most: number) => [{ field: "max_each", problem: "too_high", most }];
    expect(judged({ ...FAN, max_each: 3 }, FACTS).terms).toMatchObject({ maxEach: 3, minimum: 10 });
    expect(each(1)).toEqual([]);
    expect(each(0)).toEqual([{ field: "max_each", problem: "too_low", least: 1 }]);
    expect(each(30)).toEqual([]);
    expect(each(31)).toEqual(tooHigh(30));
    const many = { places: 1_000 };
    expect(each(50, many, { free: 5_000 })).toEqual([]);
    expect(each(51, many, { free: 5_000 })).toEqual(tooHigh(50));
    // Said with the units there are, when they're fewer than the places asked for.
    expect(each(31, {}, { free: 20 })).toEqual([
      { field: "places", problem: "not_enough_stock", most: 20 },
      ...tooHigh(20),
    ]);
    // Before its places are typed, the most any plan may.
    expect(judged({ max_each: 51 }, FACTS).problems).toContainEqual(tooHigh(50)[0]);
    expect(judged({ max_each: 50 }, FACTS).problems).not.toContainEqual(expect.objectContaining({ field: "max_each" }));
  });

  it("never lets one buyer owe more than an amount may be, at the first price", () => {
    const dear = (max_each: number) =>
      judged(
        {
          ...without("minimum", "deposit_xof"),
          upfront: "full",
          max_each,
          tiers: [
            { from: 1, unit_xof: 300_000_000 },
            { from: 2, unit_xof: 299_000_000 },
          ],
        },
        FACTS,
      ).problems;
    expect(dear(3)).toEqual([]);
    expect(dear(4)).toEqual([{ field: "max_each", problem: "too_high", most: 3 }]);
  });

  it("never lets several pieces come to more than the partner pays a shop at once (T38, FQ124)", () => {
    const most = { mostAtOnceXof: 40_000 };
    const full: Draft = { ...without("deposit_xof"), upfront: "full" };
    const tooHigh = [{ field: "max_each", problem: "too_high", most: 3 }];
    // Paid in full, three at the first price, 13 000, come to 39 000 online.
    expect(judged({ ...full, max_each: 3 }, { ...FACTS, ...most }).problems).toEqual([]);
    expect(judged({ ...full, max_each: 4 }, { ...FACTS, ...most }).problems).toEqual(tooHigh);
    // With a deposit of 3 000, only that goes through the partner.
    expect(problemsOf({ max_each: 13 }, most)).toEqual([]);
    expect(problemsOf({ max_each: 14 }, most)).toEqual([{ ...tooHigh[0], most: 13 }]);
    // One piece is always sold, as before; and a partner that names no ceiling sets none.
    expect(judged({ ...full, max_each: 1 }, { ...FACTS, mostAtOnceXof: 5_000 }).problems).toEqual([]);
    expect(judged({ ...full, max_each: 30 }, FACTS).problems).toEqual([]);
  });
});

describe("the places and the pieces (FQ141; A09)", () => {
  it("are 2 to 1 000 places, and never more than the branch has free", () => {
    const small = { minimum: 1, tiers: [FAN.tiers[0], { from: 2, unit_xof: 12_000 }] } as Draft;
    expect(problemsOf({ ...small, places: 1 }).at(0)).toEqual({ field: "places", problem: "too_low", least: 2 });
    expect(problemsOf({ ...small, places: 2, deposit_xof: 3_000 })).toEqual([]);
    const many = { free: 5_000 };
    expect(problemsOf({ places: 1_000 }, many)).toEqual([]);
    expect(problemsOf({ places: 1_001 }, many)).toEqual([{ field: "places", problem: "too_high", most: 1_000 }]);
    expect(problemsOf({ places: 38 })).toEqual([]);
    expect(problemsOf({ places: 39 })).toEqual([{ field: "places", problem: "not_enough_stock", most: 38 }]);
    expect(problemsOf({}, { free: 0 })).toEqual([{ field: "places", problem: "not_enough_stock", most: 0 }]);
  });

  it("ask for no more pieces than places, and the minimum for fewer, so that a second price is left (ADR-085)", () => {
    const last = [FAN.tiers[0], FAN.tiers[2]] as unknown as NonNullable<Draft["tiers"]>;
    expect(problemsOf({ minimum: 29, tiers: last })).toEqual([]);
    for (const minimum of [30, 31])
      expect(problemsOf({ minimum, tiers: last })).toEqual([{ field: "minimum", problem: "too_high", most: 29 }]);
    expect(problemsOf({ places: 29 })).toEqual([{ field: "tiers", row: 3, problem: "too_high", most: 29 }]);
    // One place is too few, and two leave room for a second price.
    const two = [FAN.tiers[0], { from: 2, unit_xof: 12_000 }] as unknown as NonNullable<Draft["tiers"]>;
    expect(problemsOf({ places: 1, minimum: 2, tiers: two })).toEqual([
      { field: "places", problem: "too_low", least: 2 },
      { field: "minimum", problem: "too_high", most: 1 },
    ]);
    expect(problemsOf({ minimum: 1 })).toEqual([]);
    expect(problemsOf({ minimum: 0 })).toEqual([{ field: "minimum", problem: "too_low", least: 1 }]);
    expect(problemsOf({ places: 0 })[0]).toEqual({ field: "places", problem: "too_low", least: 2 });
    // Judged from the places asked for, but said with the units there are: that's what the places will become.
    expect(problemsOf({ places: 39, minimum: 39 }, { free: 30 })).toEqual([
      { field: "places", problem: "not_enough_stock", most: 30 },
      { field: "minimum", problem: "too_high", most: 29 },
    ]);
    // What a price must ask for after the minimum isn't said while that would pass the units: the minimum changes first.
    expect(problemsOf({ places: 39, minimum: 30 }, { free: 30 })).toEqual([
      { field: "places", problem: "not_enough_stock", most: 30 },
    ]);
    expect(problemsOf({ places: 29, minimum: 50 }, { free: 28 })).toEqual([
      { field: "places", problem: "not_enough_stock", most: 28 },
      { field: "minimum", problem: "too_high", most: 27 },
      { field: "tiers", row: 3, problem: "too_high", most: 28 },
    ]);
    // Before the places are given, the most any plan may have.
    const { problems } = judged({ ...without("places"), minimum: 1_001 }, FACTS);
    expect(problems).toEqual([
      { field: "places", problem: "missing" },
      { field: "minimum", problem: "too_high", most: 999 },
    ]);
  });
});

describe("the warranty", () => {
  it("is none to sixty months, as an offer's", () => {
    for (const warranty_months of [0, 60]) expect(problemsOf({ warranty_months })).toEqual([]);
    expect(problemsOf({ warranty_months: 61 })).toEqual([{ field: "warranty_months", problem: "too_high", most: 60 }]);
  });
});

describe("the prices (T31; FQ131)", () => {
  const tier = (from: number, unit_xof: number) => ({ from, unit_xof });
  /** One piece is enough, so each row is judged beside the others alone. */
  const pricesOf = (draft: Draft) => problemsOf({ minimum: 1, ...draft });

  it("are two to four", () => {
    expect(pricesOf({ tiers: [tier(1, 15_000)] })).toEqual([{ field: "tiers", problem: "too_low", least: 2 }]);
    expect(pricesOf({ tiers: [tier(1, 15_000), tier(2, 10_000)] })).toEqual([]);
    const five = [tier(1, 15_000), tier(5, 14_000), tier(10, 13_000), tier(20, 12_000), tier(30, 10_000)];
    expect(pricesOf({ tiers: five })).toEqual([{ field: "tiers", problem: "too_high", most: 4 }]);
  });

  it("start at the first piece, rise in pieces and fall in francs, each said on its own row", () => {
    expect(pricesOf({ tiers: [tier(2, 15_000), tier(10, 10_000)] })).toEqual([
      { field: "tiers", row: 1, problem: "too_high", most: 1 },
    ]);
    expect(pricesOf({ tiers: [tier(1, 15_000), tier(10, 13_000), tier(10, 12_000), tier(30, 12_000)] })).toEqual([
      { field: "tiers", row: 3, problem: "not_rising" },
      { field: "tiers", row: 4, problem: "not_falling" },
    ]);
    expect(pricesOf({ tiers: [tier(1, 15_000), tier(1, 15_000)] })).toEqual([
      { field: "tiers", row: 2, problem: "not_rising" },
      { field: "tiers", row: 2, problem: "not_falling" },
    ]);
  });

  it("ask, from the second, for more pieces than the minimum: with fewer the plan fails, so nobody pays one (ADR-085)", () => {
    // The founder's own plan of 29 December 2026.
    const tiers = [tier(1, 15_000), tier(3, 14_000), tier(7, 13_000), tier(10, 12_500)];
    const draft = { places: 10, tiers };
    const tooLow = (row: number, least: number) => ({ field: "tiers", row, problem: "too_low", least });
    expect(pricesOf({ ...draft, minimum: 2 })).toEqual([]);
    expect(pricesOf({ ...draft, minimum: 3 })).toEqual([tooLow(2, 4)]);
    expect(pricesOf({ ...draft, minimum: 6 })).toEqual([tooLow(2, 7)]);
    // Ten places leave two prices to a minimum of nine: its own, and the tenth piece's.
    const two = { field: "tiers", problem: "too_high", most: 2 };
    expect(pricesOf({ ...draft, minimum: 9 })).toEqual([two, tooLow(2, 10), tooLow(3, 10)]);
    expect(pricesOf({ ...draft, minimum: 9, tiers: [tier(1, 14_000), tier(10, 12_500)] })).toEqual([]);
    expect(
      pricesOf({ ...draft, minimum: 7, tiers: [tier(1, 14_000), tier(8, 13_000), tier(9, 12_500), tier(10, 12_000)] }),
    ).toEqual([]);
    // As the founder kept it: 14 000 is its first price, for three to six.
    expect(pricesOf({ ...draft, minimum: 3, tiers: [tier(1, 14_000), ...tiers.slice(2)] })).toEqual([]);
    // A minimum that's wrong itself says nothing of the prices; without one, the first price is from one piece (ADR-095).
    expect(pricesOf({ ...draft, minimum: 10 })).toEqual([{ field: "minimum", problem: "too_high", most: 9 }]);
    expect(pricesOf({ ...draft, minimum: 0 })).toEqual([{ field: "minimum", problem: "too_low", least: 1 }]);
    expect(judged({ ...without("minimum"), ...draft }, FACTS).problems).toEqual([]);
  });

  it("may have a starting price beside them: above the first, and at most twice it (ADR-087; FQ154)", () => {
    const tooLow = (least: number) => [{ field: "starting_xof", problem: "too_low", least }];
    const tooHigh = [{ field: "starting_xof", problem: "too_high", most: 26_000 }];
    for (const [starting_xof, problems] of [
      ...([0, 10_000, 13_000] as const).map((said) => [said, tooLow(13_001)] as const),
      ...([13_001, 15_000, 26_000] as const).map((said) => [said, []] as const),
      ...([26_001, 150_000] as const).map((said) => [said, tooHigh] as const),
    ])
      expect(problemsOf({ starting_xof }), String(starting_xof)).toEqual(problems);
    // Nobody pays it: it changes nothing of what a piece brings, of the deposit, or of what's paid in full.
    for (const change of [{}, { upfront: "full", deposit_xof: undefined }] as Draft[]) {
      const none = judged({ ...FAN, ...change }, FACTS);
      const given = judged({ ...FAN, ...change, starting_xof: 15_000 }, FACTS);
      expect(given).toEqual({ ...none, terms: { ...none.terms, startingXof: 15_000 } });
    }
    // It's judged beside the first price as soon as that one is typed, and says nothing while it isn't.
    expect(pricesOf({ tiers: [tier(1, 14_000), tier(20, 14_000)], starting_xof: 14_000 })).toEqual([
      { field: "tiers", row: 2, problem: "not_falling" },
      ...tooLow(14_001),
    ]);
    expect(pricesOf({ tiers: [{ from: 1 }, tier(20, 12_000)], starting_xof: 1 })).toEqual([
      { field: "tiers", row: 1, problem: "missing" },
    ]);
    expect(judged({ ...without("tiers"), starting_xof: 1 }, FACTS).problems).toEqual([
      { field: "tiers", problem: "missing" },
    ]);
  });

  it("half typed, or 0, are each said on their row, and the rows whole are judged beside each other", () => {
    const missing = (row: number) => ({ field: "tiers", row, problem: "missing" });
    for (const half of [
      {},
      { from: 10 },
      { unit_xof: 13_000 },
      { from: 10, unit_xof: 0 },
      { from: 0, unit_xof: 13_000 },
    ])
      expect(pricesOf({ tiers: [tier(1, 15_000), half, tier(20, 12_000)] }), JSON.stringify(half)).toEqual([
        missing(2),
      ]);
    // A row with only its pieces still counts for the next one's, and so does one with only its price.
    expect(pricesOf({ tiers: [tier(1, 15_000), { from: 20 }, tier(20, 12_000)] })).toEqual([
      missing(2),
      { field: "tiers", row: 3, problem: "not_rising" },
    ]);
    expect(pricesOf({ tiers: [tier(1, 15_000), { unit_xof: 12_000 }, tier(20, 12_000)] })).toEqual([
      missing(2),
      { field: "tiers", row: 3, problem: "not_falling" },
    ]);
    expect(pricesOf({ tiers: [{ unit_xof: 15_000 }, { from: 31 }] })).toEqual([
      missing(1),
      missing(2),
      { field: "tiers", row: 2, problem: "too_high", most: 30 },
    ]);
    expect(pricesOf({ tiers: [tier(1, 15_000), { unit_xof: 13_000 }, tier(1, 12_000)] })).toEqual([
      missing(2),
      { field: "tiers", row: 3, problem: "not_rising" },
    ]);
    // The first is from one buyer, whatever it says.
    expect(pricesOf({ tiers: [tier(5, 15_000), tier(3, 13_000)] })).toEqual([
      { field: "tiers", row: 1, problem: "too_high", most: 1 },
    ]);
    expect(pricesOf({ tiers: [{ unit_xof: 15_000 }, tier(1, 13_000)] })).toEqual([
      missing(1),
      { field: "tiers", row: 2, problem: "not_rising" },
    ]);
    expect(pricesOf({ tiers: [{}] })).toEqual([{ field: "tiers", problem: "too_low", least: 2 }, missing(1)]);
    const { yields, deposit, terms } = judged({ ...FAN, minimum: 1, tiers: [tier(1, 15_000), { from: 10 }] }, FACTS);
    expect([yields, deposit, terms]).toEqual([[], undefined, undefined]);
  });

  it("with a problem give no lowest price, so no deposit is judged and nothing is said to be earned", () => {
    const { problems, deposit, yields } = judged(
      { ...FAN, minimum: 1, tiers: [tier(1, 15_000)], deposit_xof: 1 },
      FACTS,
    );
    expect(problems).toHaveLength(1);
    expect([deposit, yields]).toEqual([undefined, []]);
  });
});

describe("the deposit (FQ132)", () => {
  it("is a multiple of 500 F CFA between 20 and 30 % of the lowest price, or the first one above 20 %", () => {
    const of = (lowest: number) => {
      const range = depositRange(lowest);
      return range === null ? null : [range.least_xof, range.most_xof];
    };
    expect(of(1_499)).toBeNull();
    // 20 to 30 % is 300 to 450: no multiple between, so the first above.
    expect(of(1_500)).toEqual([500, 500]);
    expect(of(2_500)).toEqual([500, 500]);
    expect(of(2_501)).toEqual([1_000, 1_000]);
    expect(of(3_000)).toEqual([1_000, 1_000]);
    expect(of(3_334)).toEqual([1_000, 1_000]);
    expect(of(5_000)).toEqual([1_000, 1_500]);
    expect(of(10_000)).toEqual([2_000, 3_000]);
    expect(of(140_000)).toEqual([28_000, 42_000]);
    for (let lowest = 1_500; lowest <= 60_000; lowest += 1) {
      const { least_xof: least, most_xof: most } = depositRange(lowest) ?? { least_xof: 0, most_xof: 0 };
      const near = least * 100 >= lowest * 20 && (least - 500) * 100 < lowest * 20;
      const inside = most === least ? least * 100 <= lowest * 40 : most * 100 <= lowest * 30;
      expect([least % 500, most % 500, near, inside, most <= lowest], String(lowest)).toEqual([0, 0, true, true, true]);
    }
  });

  it("is refused under, over and between its steps, and altogether when the lowest price is under 1 500", () => {
    expect(problemsOf({ deposit_xof: 2_000 })).toEqual([]);
    expect(problemsOf({ deposit_xof: 1_999 })).toEqual([{ field: "deposit_xof", problem: "too_low", least: 2_000 }]);
    expect(problemsOf({ deposit_xof: 3_001 })).toEqual([{ field: "deposit_xof", problem: "too_high", most: 3_000 }]);
    const between = judged({ ...FAN, deposit_xof: 2_200 }, FACTS);
    expect(between.problems).toEqual([{ field: "deposit_xof", problem: "wrong_step" }]);
    expect([between.deposit?.step_xof, between.yields]).toEqual([500, []]);
    const cheap = {
      tiers: [
        { from: 1, unit_xof: 2_000 },
        { from: 11, unit_xof: 1_499 },
      ],
    };
    const { problems, deposit, yields } = judged({ ...FAN, ...cheap }, FACTS);
    expect(problems).toEqual([{ field: "upfront", problem: "full_only" }]);
    expect([deposit, yields]).toEqual([undefined, []]);
    expect(judged({ ...without("deposit_xof"), ...cheap, upfront: "full" }, FACTS).problems).toEqual([]);
  });
});

describe("the dates (FQ133; T1, T31)", () => {
  it("close 1 to 14 days after the opening, to the instant", () => {
    const later = { pickup_from: "2026-12-16", pickup_until: "2026-12-18" };
    expect(problemsOf({ closes_at: "2026-12-02T09:02:59.999Z" })).toEqual([
      { field: "closes_at", problem: "too_early", earliest: us("2026-12-02T09:03:00Z") },
    ]);
    expect(problemsOf({ closes_at: "2026-12-02T09:03:00Z" })).toEqual([]);
    expect(problemsOf({ ...later, closes_at: "2026-12-15T09:03:00Z" })).toEqual([]);
    expect(problemsOf({ ...later, closes_at: "2026-12-15T09:03:00.001Z" })).toEqual([
      { field: "closes_at", problem: "too_late", latest: us("2026-12-15T09:03:00Z") },
    ]);
  });

  it("open now or within 14 days, and the plan runs from there", () => {
    expect(problemsOf({ opens_at: "2026-12-01T09:03:00Z" })).toEqual([]);
    expect(problemsOf({ opens_at: "2026-12-01T09:02:59Z" })).toEqual([
      { field: "opens_at", problem: "too_early", earliest: NOW },
    ]);
    const far = { closes_at: "2026-12-16T18:00:00Z", pickup_from: "2026-12-17", pickup_until: "2026-12-19" };
    expect(problemsOf({ ...far, opens_at: "2026-12-15T09:03:00Z" })).toEqual([]);
    expect(problemsOf({ ...far, opens_at: "2026-12-15T09:03:01Z" })).toEqual([
      { field: "opens_at", problem: "too_late", latest: us("2026-12-15T09:03:00Z") },
    ]);
    const monday = { pickup_from: "2026-12-07", pickup_until: "2026-12-14" };
    expect(problemsOf({ ...monday, opens_at: "2026-12-04T08:00:00Z" })).toEqual([
      { field: "closes_at", problem: "too_early", earliest: us("2026-12-05T08:00:00Z") },
    ]);
    expect(judged({ ...FAN, opens_at: "2026-12-02T08:00:00Z" }, FACTS).terms?.opens).toBe(us("2026-12-02T08:00:00Z"));
  });

  it("let a buyer leave until the close, or until an earlier instant after the opening", () => {
    expect(problemsOf({ cancel_before: "2026-12-04T18:00:00Z" })).toEqual([]);
    expect(problemsOf({ cancel_before: "2026-12-04T18:00:00.001Z" })).toEqual([
      { field: "cancel_before", problem: "too_late", latest: us("2026-12-04T18:00:00Z") },
    ]);
    expect(problemsOf({ cancel_before: "2026-12-01T09:02:00Z" })).toEqual([
      { field: "cancel_before", problem: "too_early", earliest: NOW },
    ]);
    expect(problemsOf({ opens_at: "2026-12-02T08:00:00Z", cancel_before: "2026-12-02T07:59:00Z" })).toEqual([
      { field: "cancel_before", problem: "too_early", earliest: us("2026-12-02T08:00:00Z") },
    ]);
    const { terms } = judged({ ...FAN, cancel_before: "2026-12-03T18:00:00Z" }, FACTS);
    expect(terms?.cancelBefore).toBe(us("2026-12-03T18:00:00Z"));
    // Not given, it has no problem of its own: a draft kept until its close has passed.
    const [monday, passed] = [{ pickup_from: "2026-12-07" }, { closes_at: "2026-12-01T09:00:00Z" }];
    expect(problemsOf({ ...monday, ...passed }).map(({ field }) => field)).toEqual(["closes_at"]);
  });

  it("say each bound as a whole minute that will be taken, and one that every other answer leaves standing", () => {
    // The clock reads 09:03:20: 09:03 has gone.
    const now = us("2026-12-01T09:03:20.500Z");
    const at = (change: Draft) => problemsOf(change, { now });
    expect(at({ opens_at: "2026-12-01T09:03:00Z" })).toEqual([
      { field: "opens_at", problem: "too_early", earliest: us("2026-12-01T09:04:00Z") },
    ]);
    expect(at({ closes_at: "2026-12-02T09:03:00Z" })).toEqual([
      { field: "closes_at", problem: "too_early", earliest: us("2026-12-02T09:04:00Z") },
    ]);
    expect(at({ closes_at: "2026-12-02T09:04:00Z" })).toEqual([]);
    const far = { pickup_from: "2026-12-16", pickup_until: "2026-12-18" };
    expect(at({ ...far, closes_at: "2026-12-15T09:04:00Z" })).toEqual([
      { field: "closes_at", problem: "too_late", latest: us("2026-12-15T09:03:00Z") },
    ]);
    // It can't close before the 2nd at 09:04, so nobody collects before the 3rd, whatever close was asked for.
    expect(at({ closes_at: "2026-12-01T18:00:00Z", pickup_from: "2026-12-02" })).toEqual([
      { field: "closes_at", problem: "too_early", earliest: us("2026-12-02T09:04:00Z") },
      { field: "pickup_from", problem: "too_early", earliest: us("2026-12-03T00:00:00Z") },
    ]);
    // It opens on the 15th at 09:03 at the latest: the close is measured from there.
    expect(at({ ...far, opens_at: "2027-01-20T08:00:00Z", closes_at: "2026-12-15T18:00:00Z" })).toEqual([
      { field: "opens_at", problem: "too_late", latest: us("2026-12-15T09:03:00Z") },
      { field: "closes_at", problem: "too_early", earliest: us("2026-12-16T09:03:00Z") },
      { field: "pickup_from", problem: "too_early", earliest: us("2026-12-17T00:00:00Z") },
      { field: "pickup_until", problem: "too_early", earliest: us("2026-12-19T00:00:00Z") },
    ]);
    // In the last minute of a day the earliest close is the next one's midnight: nobody collects that day.
    const midnight = us("2026-12-01T23:59:30Z");
    for (const closes_at of ["2026-12-02T12:00:00Z", undefined]) {
      const { problems } = judged(
        { ...without("closes_at"), ...(closes_at === undefined ? {} : { closes_at }), pickup_from: "2026-12-03" },
        { ...FACTS, now: midnight },
      );
      expect(problems.at(-1)).toEqual({
        ...{ field: "pickup_from", problem: "too_early", earliest: us("2026-12-04T00:00:00Z") },
      });
    }
  });

  it("are each judged from the nearest one allowed, so a draft kept too long says all its dates at once", () => {
    // Read again on Sunday 20 December: it closes on the 21st at the earliest, then collects from the 22nd.
    expect(problemsOf({}, { now: us("2026-12-20T09:03:00Z") })).toEqual([
      { field: "closes_at", problem: "too_early", earliest: us("2026-12-21T09:03:00Z") },
      { field: "pickup_from", problem: "too_early", earliest: us("2026-12-22T00:00:00Z") },
      { field: "pickup_until", problem: "too_early", earliest: us("2026-12-24T00:00:00Z") },
    ]);
    expect(problemsOf({ pickup_from: "2026-12-02", pickup_until: "2026-12-03" })).toEqual([
      { field: "pickup_from", problem: "too_early", earliest: us("2026-12-05T00:00:00Z") },
      { field: "pickup_until", problem: "too_early", earliest: us("2026-12-07T00:00:00Z") },
    ]);
    expect(problemsOf({ pickup_from: "2026-12-21", pickup_until: "2027-01-02" })).toEqual([
      { field: "pickup_from", problem: "too_late", latest: us("2026-12-11T00:00:00Z") },
      { field: "pickup_until", problem: "too_late", latest: us("2026-12-24T00:00:00Z") },
    ]);
    // A Sunday: the first day becomes the Monday.
    expect(problemsOf({ pickup_from: "2026-12-06", pickup_until: "2026-12-08" })).toEqual([
      { field: "pickup_from", problem: "shop_closed" },
      { field: "pickup_until", problem: "too_early", earliest: us("2026-12-09T00:00:00Z") },
    ]);
    expect(problemsOf({ pickup_from: "9999-12-31", pickup_until: "9999-12-31" })).toEqual([
      { field: "pickup_from", problem: "too_late", latest: us("2026-12-11T00:00:00Z") },
      { field: "pickup_until", problem: "too_late", latest: us("2026-12-24T00:00:00Z") },
    ]);
  });

  it("are judged from the earliest and the latest a missing one may be", () => {
    const missing = (field: string) => ({ field, problem: "missing" });
    const kept = { cancel_before: "2025-12-04T18:00:00Z", pickup_from: "2025-12-05", pickup_until: "2025-12-11" };
    expect(judged({ ...without("closes_at"), ...kept }, FACTS).problems).toEqual([
      missing("closes_at"),
      { field: "cancel_before", problem: "too_early", earliest: NOW },
      { field: "pickup_from", problem: "too_early", earliest: us("2026-12-03T00:00:00Z") },
      { field: "pickup_until", problem: "too_early", earliest: us("2026-12-05T00:00:00Z") },
    ]);
    // It closes on the 15th at the latest, and collects from the 22nd.
    const far = { cancel_before: "2027-12-04T18:00:00Z", pickup_from: "2027-12-05", pickup_until: "2027-12-11" };
    expect(judged({ ...without("closes_at"), ...far }, FACTS).problems).toEqual([
      missing("closes_at"),
      { field: "cancel_before", problem: "too_late", latest: us("2026-12-15T09:03:00Z") },
      { field: "pickup_from", problem: "too_late", latest: us("2026-12-22T00:00:00Z") },
      { field: "pickup_until", problem: "too_late", latest: us("2027-01-04T00:00:00Z") },
    ]);
    // Closed on the 4th, it collects from the 5th to the 11th at the latest, a Friday, then thirteen days more.
    const last = (pickup_until: string) => judged({ ...without("pickup_from"), pickup_until }, FACTS).problems;
    expect(last("2026-12-07")).toEqual([missing("pickup_from")]);
    expect(last("2026-12-24")).toEqual([missing("pickup_from")]);
    expect(last("2026-12-25")).toEqual([
      missing("pickup_from"),
      { field: "pickup_until", problem: "too_late", latest: us("2026-12-24T00:00:00Z") },
    ]);
  });

  it("start the collection the day after the close, within a week of it, on a day the shop opens", () => {
    const until = { pickup_until: "2026-12-14" };
    // Closed on Saturday the 5th: Monday the 7th is the first day it opens after. On Sunday the 6th, the 12th the last.
    const saturday = { ...until, closes_at: "2026-12-05T18:00:00Z" };
    for (const pickup_from of ["2026-12-04", "2026-12-05"])
      expect(problemsOf({ ...saturday, pickup_from })).toEqual([
        { field: "pickup_from", problem: "too_early", earliest: us("2026-12-07T00:00:00Z") },
      ]);
    expect(problemsOf({ ...until, closes_at: "2026-12-06T18:00:00Z", pickup_from: "2026-12-14" })[0]).toEqual({
      ...{ field: "pickup_from", problem: "too_late", latest: us("2026-12-12T00:00:00Z") },
    });
    expect(problemsOf({ pickup_from: "2026-12-04" })).toEqual([
      { field: "pickup_from", problem: "too_early", earliest: us("2026-12-05T00:00:00Z") },
    ]);
    expect(problemsOf({ ...until, pickup_from: "2026-12-06" })).toEqual([
      { field: "pickup_from", problem: "shop_closed" },
    ]);
    expect(problemsOf({ ...until, pickup_from: "2026-12-11" })).toEqual([]);
    expect(problemsOf({ ...until, pickup_from: "2026-12-12" })).toEqual([
      { field: "pickup_from", problem: "too_late", latest: us("2026-12-11T00:00:00Z") },
    ]);
  });

  it("collect for 3 to 14 days, the last one a day the shop opens", () => {
    expect(problemsOf({ pickup_until: "2026-12-06" })).toEqual([
      { field: "pickup_until", problem: "too_early", earliest: us("2026-12-07T00:00:00Z") },
    ]);
    expect(problemsOf({ pickup_until: "2026-12-07" })).toEqual([]);
    expect(problemsOf({ pickup_until: "2026-12-13" })).toEqual([{ field: "pickup_until", problem: "shop_closed" }]);
    expect(problemsOf({ pickup_until: "2026-12-18" })).toEqual([]);
    expect(problemsOf({ pickup_until: "2026-12-19" })).toEqual([
      { field: "pickup_until", problem: "too_late", latest: us("2026-12-18T00:00:00Z") },
    ]);
    // From Friday the 11th, the third day is a Sunday: the last is the 14th at the earliest. From Monday the 7th, the
    // fourteenth is one too: it's the 19th at the latest.
    expect(problemsOf({ pickup_from: "2026-12-11", pickup_until: "2026-12-12" })).toEqual([
      { field: "pickup_until", problem: "too_early", earliest: us("2026-12-14T00:00:00Z") },
    ]);
    expect(problemsOf({ pickup_from: "2026-12-07", pickup_until: "2026-12-21" })).toEqual([
      { field: "pickup_until", problem: "too_late", latest: us("2026-12-19T00:00:00Z") },
    ]);
    // A branch with no hours opens on no day: its hours come first.
    expect(problemsOf({}, { hours: [] })).toEqual([
      { field: "pickup_from", problem: "shop_closed" },
      { field: "pickup_until", problem: "shop_closed" },
    ]);
  });

  it("leave the ten minutes the last payments take before the first piece is handed over (spec §12)", () => {
    const allDay: OpeningPeriod[] = (["sunday", ...DAYS] as Weekday[]).map((day) => ({
      day,
      opens: "00:00",
      closes: "23:59",
    }));
    const late = (closes_at: string) => problemsOf({ closes_at }, { hours: allDay });
    expect(late("2026-12-04T23:50:00Z")).toEqual([]);
    expect(late("2026-12-04T23:50:01Z")).toEqual([
      { field: "pickup_from", problem: "too_early", earliest: us("2026-12-06T00:00:00Z") },
    ]);
  });
});

describe("the limits", () => {
  it("hold together: the usual collection is allowed, and a plan of the fewest places can have its fewest prices", () => {
    expect(LIMITS.pickup_days_usual).toBeGreaterThanOrEqual(LIMITS.pickup_days_min);
    expect(LIMITS.pickup_days_usual).toBeLessThanOrEqual(LIMITS.pickup_days_max);
    expect(LIMITS.places_min).toBeGreaterThanOrEqual(LIMITS.tiers_min);
  });
});
