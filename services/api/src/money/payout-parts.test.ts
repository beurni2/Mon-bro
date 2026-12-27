// How a day's sales are shared out between payouts (./payout-parts.ts; spec §16; T38, T42; FQ21, FQ124;
// docs/plans/stage-4-payout-ceilings.md): every short list of sales, under every small ceiling, wherever each waits already.
import { describe, expect, it } from "vitest";
import { MOST_SALES, sharedOut, type Payable } from "./payout-parts.ts";

const FIRST = "pyo_1";
const SECOND = "pyo_2";
/** Sales in the order they were collected: each one's sum, then the payout it waits in. */
const sales = (...of: readonly (readonly [number, string?])[]): Payable[] =>
  of.map(([amount, payout], at) => ({ order_id: `ord_${String(at)}`, amount_xof: amount, payout_id: payout ?? null }));
/** The payouts of `its`, each with the sales it pays. */
const shared = (its: readonly Payable[], waiting: readonly string[], most: number | null) =>
  sharedOut(its, waiting, most).map((part) => ({
    ...part,
    sales: its.filter(({ order_id: id }) => part.stay.includes(id) || part.join.includes(id)),
  }));
/** What each pays, by its sales' sums. */
const sums = (...of: Parameters<typeof shared>) =>
  shared(...of).map(({ payout_id: id, sales: its }) => [id, ...its.map(({ amount_xof: amount }) => amount)]);
const xof = (its: readonly Payable[]) => its.reduce((sum, { amount_xof: amount }) => sum + amount, 0);

describe("the payouts of a branch's sales", () => {
  it("are one, whatever it comes to, while the partner names no ceiling", () => {
    expect(sums(sales([9_000_000], [15_000], [4_000]), [], null)).toEqual([[null, 9_000_000, 15_000, 4_000]]);
    expect(sharedOut([], [], null)).toEqual([]);
  });

  it("are as many as the ceiling asks, the first collected first, each sale in the first with room for it", () => {
    const four = sales([9_000], [8_000], [4_000], [3_000]);
    expect(sums(four, [], 13_000)).toEqual([
      [null, 9_000, 4_000],
      [null, 8_000, 3_000],
    ]);
    // To the last franc.
    expect(sums(four, [], 24_000)).toEqual([[null, 9_000, 8_000, 4_000, 3_000]]);
    expect(sums(four, [], 23_999)).toEqual([
      [null, 9_000, 8_000, 4_000],
      [null, 3_000],
    ]);
  });

  it("pay a sale above the ceiling alone, so that it keeps no other from being paid", () => {
    expect(sums(sales([2_000], [30_000], [3_000], [30_000]), [], 10_000)).toEqual([
      [null, 2_000, 3_000],
      [null, 30_000],
      [null, 30_000],
    ]);
  });

  it("leave each sale where it waits while it fits, and add the new ones where there's room", () => {
    const waiting = sales([5_000, FIRST], [4_000, SECOND], [3_000], [6_000], [2_000]);
    expect(sums(waiting, [FIRST, SECOND], 10_000)).toEqual([
      [FIRST, 5_000, 3_000, 2_000],
      [SECOND, 4_000, 6_000],
    ]);
    // Whichever is named first, the one with the first sale collected is.
    for (const named of [
      [FIRST, SECOND],
      [SECOND, FIRST],
    ])
      expect(sharedOut(waiting, named, 10_000)).toEqual([
        { payout_id: FIRST, stay: ["ord_0"], join: ["ord_2", "ord_4"] },
        { payout_id: SECOND, stay: ["ord_1"], join: ["ord_3"] },
      ]);
  });

  it("cut one that waits above the ceiling, and put last one that nothing is left of, to be dropped", () => {
    expect(sharedOut(sales([6_000, FIRST], [6_000, FIRST], [3_000, FIRST]), [FIRST], 10_000)).toEqual([
      { payout_id: FIRST, stay: ["ord_0", "ord_2"], join: [] },
      { payout_id: null, stay: [], join: ["ord_1"] },
    ]);
    // It's filled only when the others have no room.
    expect(sums(sales([1_000, SECOND], [9_000]), [FIRST, SECOND], 10_000)).toEqual([[SECOND, 1_000, 9_000], [FIRST]]);
    expect(sums(sales([1_000, SECOND], [9_001]), [FIRST, SECOND], 10_000)).toEqual([
      [SECOND, 1_000],
      [FIRST, 9_001],
    ]);
  });

  it("pay two hundred sales at most, whatever the ceiling", () => {
    const many = Array.from({ length: 2 * MOST_SALES + 1 }, () => [1] as const);
    for (const most of [null, 1_000_000])
      expect(sharedOut(sales(...many), [], most).map(({ join }) => join.length)).toEqual([200, 200, 1]);
    const full = sales(...Array.from({ length: MOST_SALES }, () => [1, FIRST] as const), [1]);
    expect(sharedOut(full, [FIRST], null).map(({ stay, join }) => [stay.length, join.length])).toEqual([
      [200, 0],
      [0, 1],
    ]);
  });

  it(
    "have each sale once, none above the ceiling but a sale alone, and a new one only when no other had room: every short list",
    () => {
      const one = [1, 2, 3, 5, 9].flatMap((amount) =>
        [undefined, FIRST, SECOND].map((payout) => [amount, payout] as readonly [number, string?]),
      );
      let lists: (readonly (readonly [number, string?])[])[] = [[]];
      const wrong: unknown[] = [];
      let seen = 0;
      for (let length = 0; length <= 4; length += 1) {
        for (const list of lists)
          for (const most of [null, 1, 2, 4, 6, 9, 14]) {
            const asked = sales(...list);
            const parts = shared(asked, [FIRST, SECOND], most);
            const [waiting, made] = [parts.slice(0, 2), parts.slice(2)];
            const fits = (sum: number) => most === null || sum <= most;
            /** Where the first sale each of the two still has stands; after them all when it has none. */
            const [first = 0, second = 0] = waiting.map(({ stay }) =>
              stay[0] === undefined ? length : asked.findIndex(({ order_id: id }) => id === stay[0]),
            );
            const right =
              // Each sale once: it stays where it waited, or joins another.
              parts
                .flatMap(({ stay, join }) => [...stay, ...join])
                .sort()
                .join() === asked.map(({ order_id: id }) => id).join() &&
              parts.every(({ payout_id: id, stay, sales: its }) =>
                its.every((sale) => stay.includes(sale.order_id) === (id !== null && sale.payout_id === id)),
              ) &&
              // Those that wait, the one with the first sale first, whichever is named first; then the new ones, none empty.
              waiting
                .map((part) => part.payout_id)
                .sort()
                .join() === `${FIRST},${SECOND}` &&
              first <= second &&
              (first === length || JSON.stringify(shared(asked, [SECOND, FIRST], most)) === JSON.stringify(parts)) &&
              made.every((part) => part.payout_id === null && part.join.length > 0) &&
              // Under the ceiling, or a sale alone.
              parts.every((part) => part.sales.length === 1 || fits(xof(part.sales))) &&
              // One that fits as it waits keeps all its sales; one that doesn't, some.
              waiting.every(({ payout_id: id, stay }) => {
                const its = asked.filter((sale) => sale.payout_id === id);
                return fits(xof(its)) ? stay.length === its.length : stay.length > 0;
              }) &&
              // One that had none, a new one above all, is for a sale that none before had room for.
              parts.every(
                (part, at) =>
                  part.stay.length > 0 ||
                  part.sales.length === 0 ||
                  parts
                    .slice(0, at)
                    .every(
                      (before) =>
                        before.sales.length > 0 && !fits(xof(before.sales) + (part.sales[0]?.amount_xof ?? 0)),
                    ),
              ) &&
              // Shared out again the next morning, nothing moves.
              sharedOut(
                asked.map((sale) => ({
                  ...sale,
                  payout_id: String(parts.findIndex((part) => part.sales.includes(sale))),
                })),
                parts.map((_, at) => String(at)),
                most,
              ).every(
                ({ payout_id: at, stay, join }) => join.length === 0 && stay.length === parts[Number(at)]?.sales.length,
              );
            seen += 1;
            if (!right) wrong.push([list, most, parts]);
          }
        lists = lists.flatMap((list) => one.map((each) => [...list, each]));
      }
      expect(wrong.slice(0, 3)).toEqual([]);
      expect(seen).toBe(7 * (1 + 15 + 15 ** 2 + 15 ** 3 + 15 ** 4));
    },
    // Some 380 000 of them: two seconds alone, more beside others.
    30_000,
  );
});
