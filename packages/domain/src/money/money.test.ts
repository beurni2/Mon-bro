// The money arithmetic against the spec's own figures (F07, F09, F12; spec §10.3, §12, §13, §17)
// and its properties over random valid schedules (fast-check; docs/TECH-DESIGN.md section 9).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  afterSuccess,
  attainable,
  closeOutcome,
  maximumPrice,
  nextTier,
  overRecovered,
  provisionalPrice,
  refundable,
  reserveRefund,
  scheduleProblems,
  upfront,
  type PaymentModel,
  type RefundInstruction,
  type Schedule,
  type SuccessfulClose,
} from "./index.ts";
import { arbitraryRefunds, arbitrarySchedule } from "./arbitraries.ts";

/** The fan of spec §10.1: 15 000 F from one buyer, 13 500 from 10, 12 000 from 20, 10 000 at 30. */
const FAN: Schedule = {
  tiers: [
    { threshold: 1, price: 15_000 },
    { threshold: 10, price: 13_500 },
    { threshold: 20, price: 12_000 },
    { threshold: 30, price: 10_000 },
  ],
  capacity: 30,
  minimum: 10,
  allocated: 30,
};
/** The same with a minimum of nine: a success can end at 15 000 F, so that's what it costs at most (ADR-085). */
const FAN_OF_NINE: Schedule = { ...FAN, minimum: 9 };
const DEPOSIT: PaymentModel = { kind: "deposit", deposit: 3_000 };
const PREPAID: PaymentModel = { kind: "prepaid" };

/** The close at `n`, which must succeed. */
function succeeded(schedule: Schedule, n: number): SuccessfulClose {
  const close = closeOutcome(schedule, n);
  if (close.outcome !== "successful") throw new Error(`expected success at ${String(n)}`);
  return close;
}

/** The codes of a schedule's problems. */
function codes(schedule: Schedule, model: PaymentModel): string[] {
  return scheduleProblems(schedule, model).map((p) => p.code);
}

describe("the spec's figures", () => {
  it("F07: at N = 7 the campaign fails; at 10, 17, 19, 20, 24 and 30 the final prices are the spec's", () => {
    expect(closeOutcome(FAN, 7)).toEqual({ outcome: "failed", confirmed: 7 });
    const prices = [10, 17, 19, 20, 24, 30].map((n) => {
      const close = closeOutcome(FAN, n);
      return close.outcome === "successful" ? close.finalPrice : null;
    });
    expect(prices).toEqual([13_500, 13_500, 13_500, 12_000, 12_000, 10_000]);
  });

  it("F09: at 30, a 3 000 F deposit leaves 7 000 F; prepaid returns 5 000 F of 15 000 and leaves 0; one final price", () => {
    const close = closeOutcome(FAN, 30);
    expect(close).toEqual({ outcome: "successful", confirmed: 30, finalPrice: 10_000 });
    expect(afterSuccess(FAN, DEPOSIT, succeeded(FAN, 30))).toEqual({ dueAtPickup: 7_000, returned: 0 });
    expect(afterSuccess(FAN_OF_NINE, PREPAID, succeeded(FAN_OF_NINE, 30))).toEqual({ dueAtPickup: 0, returned: 5_000 });
    expect(upfront(FAN, DEPOSIT)).toBe(3_000);
    expect(upfront(FAN_OF_NINE, PREPAID)).toBe(15_000);
    // With ten buyers at least, nobody pays 15 000 F: 13 500 F is collected, and 3 500 F of it returned (ADR-085).
    expect(upfront(FAN, PREPAID)).toBe(13_500);
    expect(afterSuccess(FAN, PREPAID, succeeded(FAN, 30))).toEqual({ dueAtPickup: 0, returned: 3_500 });
  });

  it("F12: with 5 000 F of 15 000 F in flight and no supply, 10 000 F more is due and nothing above it", () => {
    const principal = { captured: 15_000, reversed: 0 };
    const first: RefundInstruction = { amount: 5_000, state: "submitted" };
    expect(refundable(principal, [first])).toBe(10_000);
    const second = reserveRefund(principal, [first], 10_000);
    expect(second).toEqual({ amount: 10_000, state: "due" });
    expect(refundable(principal, [first, second])).toBe(0);
    expect(() => reserveRefund(principal, [first, second], 1)).toThrow(/still refundable/u);
    expect(() => reserveRefund(principal, [first], 10_001)).toThrow(/still refundable/u);
    // Through every state, both stay reserved until each is confirmed paid or verified never paid.
    for (const state of ["due", "pending", "confirmed", "exception"] as const) {
      expect(refundable(principal, [{ ...first, state }, second])).toBe(0);
    }
    expect(refundable(principal, [{ ...first, state: "resolved_unpaid" }, second])).toBe(5_000);
  });

  it("spec §17: a verified reversal that returned principal to the payer leaves only the rest to refund", () => {
    expect(refundable({ captured: 15_000, reversed: 15_000 }, [])).toBe(0);
    expect(() => reserveRefund({ captured: 15_000, reversed: 15_000 }, [], 1)).toThrow(/still refundable/u);
    expect(refundable({ captured: 15_000, reversed: 5_000 }, [{ amount: 5_000, state: "pending" }])).toBe(5_000);
  });

  it("spec §17: a reversal verified after a refund leaves nothing refundable, and says how much was over-recovered", () => {
    const confirmed: RefundInstruction = { amount: 15_000, state: "confirmed" };
    expect(refundable({ captured: 15_000, reversed: 5_000 }, [confirmed])).toBe(0);
    expect(overRecovered({ captured: 15_000, reversed: 5_000 }, [confirmed])).toBe(5_000);
    expect(() => reserveRefund({ captured: 15_000, reversed: 5_000 }, [confirmed], 1)).toThrow(/still refundable/u);
    const due: RefundInstruction = { amount: 5_000, state: "due" };
    expect(refundable({ captured: 15_000, reversed: 10_001 }, [due])).toBe(0);
    expect(overRecovered({ captured: 15_000, reversed: 10_001 }, [due])).toBe(1);
    expect(overRecovered({ captured: 15_000, reversed: 10_000 }, [due])).toBe(0);
    expect(overRecovered({ captured: 15_000, reversed: 10_000 }, [{ ...due, state: "resolved_unpaid" }])).toBe(0);
  });

  it("spec §13: at 24, 9 000 F at pickup or 3 000 F back of 15 000; at 7 of 10, all the upfront principal back", () => {
    expect(closeOutcome(FAN, 24)).toEqual({ outcome: "successful", confirmed: 24, finalPrice: 12_000 });
    expect(afterSuccess(FAN, DEPOSIT, succeeded(FAN, 24))).toEqual({ dueAtPickup: 9_000, returned: 0 });
    expect(afterSuccess(FAN_OF_NINE, PREPAID, succeeded(FAN_OF_NINE, 24))).toEqual({ dueAtPickup: 0, returned: 3_000 });
    expect(afterSuccess(FAN, PREPAID, succeeded(FAN, 24))).toEqual({ dueAtPickup: 0, returned: 1_500 });
    // The failure at 7 returns all remaining principal: 3 000 F on a deposit, 13 500 F prepaid.
    expect(refundable({ captured: upfront(FAN, DEPOSIT), reversed: 0 }, [])).toBe(3_000);
    expect(refundable({ captured: upfront(FAN, PREPAID), reversed: 0 }, [])).toBe(13_500);
  });

  it("spec §10.3: with 17 of 30 the fan is 13 500 F, and three more unlock 12 000 F", () => {
    expect(provisionalPrice(FAN, 17)).toBe(13_500);
    expect(nextTier(FAN, 17)).toEqual({ tier: { threshold: 20, price: 12_000 }, more: 3 });
    expect(nextTier(FAN, 30)).toBeNull();
  });

  it("spec §12: 19 confirmed and one unresolved hold close at 13 500 F, or at 12 000 F once it's proved", () => {
    expect(closeOutcome(FAN, 19)).toMatchObject({ finalPrice: 13_500 });
    expect(closeOutcome(FAN, 20)).toMatchObject({ finalPrice: 12_000 });
  });

  it("F08: one cancellation at 30 with no replacement closes at 29, at 12 000 F", () => {
    expect(closeOutcome(FAN, 29)).toMatchObject({ outcome: "successful", finalPrice: 12_000 });
  });

  it("ADR-085: a plan of three buyers at least never costs the price of one or two", () => {
    // The founder's own plan, of 29 December 2026.
    const tiers = [
      { threshold: 1, price: 15_000 },
      { threshold: 3, price: 14_000 },
      { threshold: 7, price: 13_000 },
      { threshold: 10, price: 12_500 },
    ];
    const plan: Schedule = { tiers, capacity: 10, minimum: 3, allocated: 10 };
    expect(maximumPrice(plan)).toBe(14_000);
    expect(attainable(plan)).toEqual(tiers.slice(1));
    expect([0, 1, 2, 3, 6, 7, 9, 10].map((n) => provisionalPrice(plan, n))).toEqual([
      14_000, 14_000, 14_000, 14_000, 14_000, 13_000, 13_000, 12_500,
    ]);
    // With nobody in, the next price is 13 000 F, seven buyers away: 14 000 F is what it already costs at most.
    expect(nextTier(plan, 0)).toEqual({ tier: { threshold: 7, price: 13_000 }, more: 7 });
    expect(nextTier(plan, 3)).toEqual({ tier: { threshold: 7, price: 13_000 }, more: 4 });
    // A minimum inside a band starts it; one in the last band leaves a single price.
    expect(attainable({ ...plan, minimum: 5 })).toEqual([{ threshold: 5, price: 14_000 }, ...tiers.slice(2)]);
    expect(attainable({ ...plan, minimum: 10 })).toEqual([{ threshold: 10, price: 12_500 }]);
    expect(nextTier({ ...plan, minimum: 10 }, 0)).toBeNull();
    expect(attainable({ ...plan, minimum: 1 })).toEqual(tiers);
  });

  it("the maximum is the price at the minimum of buyers", () => {
    expect(maximumPrice(FAN)).toBe(13_500);
    expect(maximumPrice(FAN_OF_NINE)).toBe(15_000);
    expect(provisionalPrice(FAN, 0)).toBe(13_500);
    expect(nextTier(FAN, 0)).toEqual({ tier: { threshold: 20, price: 12_000 }, more: 20 });
  });
});

describe("refusals", () => {
  it("passes the fan, and names each T31 money rule broken alone", () => {
    expect(scheduleProblems(FAN, DEPOSIT)).toEqual([]);
    expect(scheduleProblems(FAN, PREPAID)).toEqual([]);
    const tiers = FAN.tiers;
    const broken: [Schedule, PaymentModel, string][] = [
      [{ ...FAN, tiers: tiers.slice(1) }, PREPAID, "tiers.first"],
      [{ ...FAN, tiers: [...tiers.slice(0, 2), { threshold: 10, price: 12_000 }] }, PREPAID, "tier.threshold.order"],
      [{ ...FAN, tiers: [...tiers.slice(0, 3), { threshold: 31, price: 10_000 }] }, PREPAID, "tier.threshold.capacity"],
      [{ ...FAN, tiers: [...tiers.slice(0, 3), { threshold: 29.5, price: 10_000 }] }, PREPAID, "tier.threshold"],
      [{ ...FAN, tiers: [...tiers.slice(0, 3), { threshold: 30, price: 12_000 }] }, PREPAID, "tier.price.order"],
      [{ ...FAN, tiers: [{ threshold: 1, price: 15_000.5 }] }, PREPAID, "tier.price"],
      [{ ...FAN, tiers: [{ threshold: 1, price: 2 ** 53 }] }, PREPAID, "tier.price"],
      [{ ...FAN, tiers: [{ threshold: 1, price: 0 }] }, PREPAID, "tier.price"],
      [{ ...FAN, tiers: [] }, PREPAID, "tiers.none"],
      [{ ...FAN, minimum: 0 }, PREPAID, "minimum"],
      [{ ...FAN, minimum: 31 }, PREPAID, "minimum"],
      [{ ...FAN, minimum: 9.5 }, PREPAID, "minimum"],
      [{ ...FAN, allocated: 29 }, PREPAID, "allocated"],
      [{ ...FAN, allocated: 30.5 }, PREPAID, "allocated"],
      [{ ...FAN, capacity: 30.5, allocated: 31 }, PREPAID, "capacity"],
      [{ ...FAN, capacity: 0, minimum: 0, allocated: 0, tiers: [] }, PREPAID, "capacity"],
      [FAN, { kind: "deposit", deposit: 10_001 }, "deposit.lowest"],
      [FAN, { kind: "deposit", deposit: 0 }, "deposit"],
      [FAN, { kind: "deposit", deposit: 2_999.5 }, "deposit"],
      [FAN, { kind: "instalments" } as unknown as PaymentModel, "model"],
    ];
    const anyClose: SuccessfulClose = { outcome: "successful", confirmed: 1, finalPrice: 1 };
    for (const [schedule, model, code] of broken) {
      expect(codes(schedule, model)).toContain(code);
      expect(() => upfront(schedule, model)).toThrow(/invalid/u);
      expect(() => afterSuccess(schedule, model, anyClose)).toThrow(/invalid/u);
      if (model === PREPAID) {
        // Every price the schedule gives refuses it too: tiers out of order would price N wrongly.
        expect(() => closeOutcome(schedule, 1)).toThrow(/invalid/u);
        expect(() => provisionalPrice(schedule, 1)).toThrow(/invalid/u);
        expect(() => nextTier(schedule, 1)).toThrow(/invalid/u);
        expect(() => maximumPrice(schedule)).toThrow(/invalid/u);
        expect(() => attainable(schedule)).toThrow(/invalid/u);
      }
    }
    expect(scheduleProblems(FAN, { kind: "deposit", deposit: 10_000 })).toEqual([]);
  });

  it("refuses a count outside 0 to the capacity, a close that isn't the schedule's, and a deposit above P", () => {
    for (const n of [-1, 31, 1.5, Number.NaN, 2 ** 53]) {
      expect(() => closeOutcome(FAN, n)).toThrow(RangeError);
      expect(() => provisionalPrice(FAN, n)).toThrow(RangeError);
      expect(() => nextTier(FAN, n)).toThrow(RangeError);
    }
    const notThisClose = /isn't this schedule's successful close/u;
    expect(() => afterSuccess(FAN, DEPOSIT, { outcome: "successful", confirmed: 24, finalPrice: 13_500 })).toThrow(
      notThisClose,
    );
    // A provisional price below the minimum, and a failed close, are never a final price (T28).
    expect(() => afterSuccess(FAN, DEPOSIT, { outcome: "successful", confirmed: 5, finalPrice: 15_000 })).toThrow(
      notThisClose,
    );
    expect(() => afterSuccess(FAN, DEPOSIT, closeOutcome(FAN, 7) as never)).toThrow(notThisClose);
    // A deposit above the final price would leave a negative balance: the terms refuse it first.
    expect(() => afterSuccess(FAN, { kind: "deposit", deposit: 10_001 }, succeeded(FAN, 30))).toThrow(/invalid/u);
  });

  it("refuses a refund that isn't a positive whole amount, an unknown state, and an instruction's amount that isn't whole", () => {
    const principal = { captured: 15_000, reversed: 0 };
    expect(() => reserveRefund(principal, [], 0)).toThrow(/positive amount/u);
    expect(() => reserveRefund(principal, [], 0.5)).toThrow(/whole/u);
    expect(() => reserveRefund(principal, [], -1)).toThrow(/whole/u);
    expect(() => refundable(principal, [{ amount: 1, state: "sent" as never }])).toThrow(/isn't a refund's state/u);
    for (const amount of [-5_000, -1, 0.5]) {
      // An instruction already held, whose amount is wrong, never adds to what's refundable.
      expect(() => refundable(principal, [{ amount, state: "due" }])).toThrow(/whole/u);
      expect(() => overRecovered(principal, [{ amount, state: "due" }])).toThrow(/whole/u);
      expect(() => reserveRefund(principal, [{ amount, state: "due" }], 1)).toThrow(/whole/u);
    }
    expect(() => refundable({ captured: 1.5, reversed: 0 }, [])).toThrow(/whole/u);
    expect(() => refundable({ captured: 10_000, reversed: -1 }, [])).toThrow(/whole/u);
  });
});

describe("properties over random valid schedules", () => {
  const scheduleAndModel = arbitrarySchedule();

  it("every generated schedule is valid, and most have several tiers", () => {
    const several = fc.sample(scheduleAndModel, { numRuns: 1000, seed: 7 }).filter((s) => s.schedule.tiers.length > 2);
    expect(several.length).toBeGreaterThan(600);
    fc.assert(fc.property(scheduleAndModel, ({ schedule, model }) => scheduleProblems(schedule, model).length === 0));
  });

  it("the final price is a tier's price, never above M, never rising with N; success iff N ≥ minimum", () => {
    fc.assert(
      fc.property(scheduleAndModel, ({ schedule }) => {
        const prices = schedule.tiers.map((t) => t.price);
        let before = Number.POSITIVE_INFINITY;
        for (let n = 0; n <= schedule.capacity; n += 1) {
          const close = closeOutcome(schedule, n);
          expect(close.outcome === "successful").toBe(n >= schedule.minimum);
          const provisional = provisionalPrice(schedule, n);
          expect(prices).toContain(provisional);
          expect(provisional).toBeLessThanOrEqual(before);
          expect(provisional).toBeLessThanOrEqual(maximumPrice(schedule));
          before = provisional;
          if (close.outcome === "successful") expect(close.finalPrice).toBe(provisional);
        }
      }),
    );
  });

  it("each price a success can reach starts at its own threshold, and the count before it has the price before", () => {
    fc.assert(
      fc.property(scheduleAndModel, ({ schedule }) => {
        const tiers = attainable(schedule);
        expect(tiers[0].threshold).toBe(schedule.minimum);
        expect(tiers[0].price).toBe(maximumPrice(schedule));
        tiers.forEach((tier, i) => {
          expect(provisionalPrice(schedule, tier.threshold)).toBe(tier.price);
          const before = tiers[i - 1];
          if (before !== undefined) expect(provisionalPrice(schedule, tier.threshold - 1)).toBe(before.price);
        });
      }),
    );
  });

  it("ADR-085: the maximum is the highest price a success ends at, whatever its count, and is one it does end at", () => {
    fc.assert(
      fc.property(scheduleAndModel, ({ schedule }) => {
        const finals = [];
        for (let n = 0; n <= schedule.capacity; n += 1) {
          const close = closeOutcome(schedule, n);
          if (close.outcome === "successful") finals.push(close.finalPrice);
        }
        expect(Math.max(...finals)).toBe(maximumPrice(schedule));
        expect([...new Set(finals)]).toEqual(attainable(schedule).map((tier) => tier.price));
      }),
    );
  });

  it("the next tier is the first above N, and that many more buyers reach its price", () => {
    fc.assert(
      fc.property(scheduleAndModel, fc.nat(), ({ schedule }, seed) => {
        const n = seed % (schedule.capacity + 1);
        const next = nextTier(schedule, n);
        if (next === null) {
          expect(provisionalPrice(schedule, n)).toBe(schedule.tiers[schedule.tiers.length - 1]?.price);
        } else {
          expect(provisionalPrice(schedule, n + next.more)).toBe(next.tier.price);
          if (next.more > 1) expect(provisionalPrice(schedule, n + next.more - 1)).not.toBe(next.tier.price);
        }
      }),
    );
  });

  it("deposit and prepaid buyers each pay exactly P in principal, at the same P", () => {
    fc.assert(
      fc.property(scheduleAndModel, fc.nat(), ({ schedule, model }, seed) => {
        const n = schedule.minimum + (seed % (schedule.capacity - schedule.minimum + 1));
        const close = closeOutcome(schedule, n);
        if (close.outcome !== "successful") throw new Error("expected success at or above the minimum");
        for (const each of [model, PREPAID]) {
          const { dueAtPickup, returned } = afterSuccess(schedule, each, close);
          expect(upfront(schedule, each) + dueAtPickup - returned).toBe(close.finalPrice);
          expect(dueAtPickup).toBeGreaterThanOrEqual(0);
          expect(returned).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it("whatever the refunds asked, they and the reversals never hold more than the principal captured", () => {
    fc.assert(
      fc.property(arbitraryRefunds(), ({ principal, requests, late }) => {
        const held: RefundInstruction[] = [];
        for (const { amount, state } of requests) {
          const free = refundable(principal, held);
          if (amount > 0 && amount <= free) {
            held.push({ ...reserveRefund(principal, held, amount), state });
          } else if (amount > 0) {
            expect(() => reserveRefund(principal, held, amount)).toThrow(/still refundable/u);
          }
          const holding = held
            .filter((r) => r.state !== "resolved_unpaid" && r.state !== "cancelled")
            .reduce((sum, r) => sum + r.amount, 0);
          expect(principal.reversed + holding).toBeLessThanOrEqual(principal.captured);
          expect(refundable(principal, held)).toBe(principal.captured - principal.reversed - holding);
          expect(overRecovered(principal, held)).toBe(0);
        }
        // A reversal verified afterwards: what's left and what's over always differ by the balance.
        const after = { captured: principal.captured, reversed: principal.reversed + late };
        expect(refundable(after, held) - overRecovered(after, held)).toBe(refundable(principal, held) - late);
        expect(Math.min(refundable(after, held), overRecovered(after, held))).toBe(0);
      }),
    );
  });
});
