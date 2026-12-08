// The money arithmetic against the spec's own figures (F07, F09, F12; spec §10.3, §12, §13) and
// its properties over random valid schedules (fast-check; docs/TECH-DESIGN.md section 9).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  afterFailure,
  afterSuccess,
  closeOutcome,
  maximumPrice,
  nextTier,
  provisionalPrice,
  refundable,
  reserveRefund,
  scheduleProblems,
  upfront,
  type PaymentModel,
  type RefundInstruction,
  type Schedule,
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
const DEPOSIT: PaymentModel = { kind: "deposit", deposit: 3_000 };
const PREPAID: PaymentModel = { kind: "prepaid" };

describe("the spec's figures", () => {
  it("F07: at N = 7 the campaign fails; at 10, 17, 19, 20, 24 and 30 the final prices are the spec's", () => {
    expect(closeOutcome(FAN, 7)).toEqual({ outcome: "failed", confirmed: 7 });
    const prices = [10, 17, 19, 20, 24, 30].map((n) => {
      const close = closeOutcome(FAN, n);
      return close.outcome === "successful" ? close.finalPrice : null;
    });
    expect(prices).toEqual([13_500, 13_500, 13_500, 12_000, 12_000, 10_000]);
  });

  it("F09: at 30, a 3 000 F deposit leaves 7 000 F; prepaid returns 5 000 F and leaves 0; one final price", () => {
    const close = closeOutcome(FAN, 30);
    expect(close).toEqual({ outcome: "successful", confirmed: 30, finalPrice: 10_000 });
    expect(afterSuccess(FAN, DEPOSIT, 10_000)).toEqual({ dueAtPickup: 7_000, returned: 0 });
    expect(afterSuccess(FAN, PREPAID, 10_000)).toEqual({ dueAtPickup: 0, returned: 5_000 });
    expect(upfront(FAN, DEPOSIT)).toBe(3_000);
    expect(upfront(FAN, PREPAID)).toBe(15_000);
  });

  it("F12: with 5 000 F of 15 000 F in flight and no supply, 10 000 F more is due and nothing above it", () => {
    const first: RefundInstruction = { amount: 5_000, state: "submitted" };
    expect(refundable(15_000, [first])).toBe(10_000);
    const second = reserveRefund(15_000, [first], 10_000);
    expect(second).toEqual({ amount: 10_000, state: "due" });
    expect(refundable(15_000, [first, second])).toBe(0);
    expect(() => reserveRefund(15_000, [first, second], 1)).toThrow(/still refundable/u);
    expect(() => reserveRefund(15_000, [first], 10_001)).toThrow(/still refundable/u);
    // Through every state, both stay reserved until each is confirmed paid or verified never paid.
    for (const state of ["due", "pending", "confirmed", "exception"] as const) {
      expect(refundable(15_000, [{ ...first, state }, second])).toBe(0);
    }
    expect(refundable(15_000, [{ ...first, state: "voided" }, second])).toBe(5_000);
  });

  it("spec §13: at 24, 9 000 F at pickup or 3 000 F back; at 7 of 10, 3 000 F or 15 000 F back", () => {
    expect(closeOutcome(FAN, 24)).toEqual({ outcome: "successful", confirmed: 24, finalPrice: 12_000 });
    expect(afterSuccess(FAN, DEPOSIT, 12_000)).toEqual({ dueAtPickup: 9_000, returned: 0 });
    expect(afterSuccess(FAN, PREPAID, 12_000)).toEqual({ dueAtPickup: 0, returned: 3_000 });
    expect(afterFailure(FAN, DEPOSIT)).toBe(3_000);
    expect(afterFailure(FAN, PREPAID)).toBe(15_000);
  });

  it("spec §10.3: with 17 of 30 the fan is 13 500 F, and three more unlock 12 000 F", () => {
    expect(provisionalPrice(FAN, 17)).toBe(13_500);
    expect(nextTier(FAN, 17)).toEqual({ tier: { threshold: 20, price: 12_000 }, more: 3 });
    expect(provisionalPrice(FAN, 0)).toBe(15_000);
    expect(nextTier(FAN, 0)).toEqual({ tier: { threshold: 10, price: 13_500 }, more: 10 });
    expect(nextTier(FAN, 30)).toBeNull();
  });

  it("spec §12: 19 confirmed and one unresolved hold close at 13 500 F, or at 12 000 F once it's proved", () => {
    expect(closeOutcome(FAN, 19)).toMatchObject({ finalPrice: 13_500 });
    expect(closeOutcome(FAN, 20)).toMatchObject({ finalPrice: 12_000 });
  });

  it("F08: one cancellation at 30 with no replacement closes at 29, at 12 000 F", () => {
    expect(closeOutcome(FAN, 29)).toMatchObject({ outcome: "successful", finalPrice: 12_000 });
  });

  it("the maximum is the first tier's price", () => {
    expect(maximumPrice(FAN)).toBe(15_000);
  });
});

describe("refusals", () => {
  it("passes the fan, and names each T31 money rule broken alone", () => {
    expect(scheduleProblems(FAN, DEPOSIT)).toEqual([]);
    expect(scheduleProblems(FAN, PREPAID)).toEqual([]);
    const broken: [Schedule, PaymentModel, RegExp][] = [
      [{ ...FAN, tiers: FAN.tiers.slice(1) }, PREPAID, /first tier must start at one buyer/u],
      [
        { ...FAN, tiers: [...FAN.tiers.slice(0, 2), { threshold: 10, price: 12_000 }] },
        PREPAID,
        /greater than the one before/u,
      ],
      [
        { ...FAN, tiers: [...FAN.tiers.slice(0, 3), { threshold: 31, price: 10_000 }] },
        PREPAID,
        /within the capacity/u,
      ],
      [
        { ...FAN, tiers: [...FAN.tiers.slice(0, 3), { threshold: 30, price: 12_000 }] },
        PREPAID,
        /lower than the one before/u,
      ],
      [{ ...FAN, tiers: [{ threshold: 1, price: 15_000.5 }] }, PREPAID, /positive whole number of francs/u],
      [{ ...FAN, tiers: [{ threshold: 1, price: 0 }] }, PREPAID, /positive whole number of francs/u],
      [{ ...FAN, tiers: [] }, PREPAID, /at least one tier/u],
      [{ ...FAN, minimum: 0 }, PREPAID, /minimum must lie between 1 and the capacity/u],
      [{ ...FAN, minimum: 31 }, PREPAID, /minimum must lie between 1 and the capacity/u],
      [{ ...FAN, allocated: 29 }, PREPAID, /allocated stock must cover the capacity/u],
      [{ ...FAN, capacity: 0, minimum: 0, allocated: 0, tiers: [] }, PREPAID, /capacity must be/u],
      [FAN, { kind: "deposit", deposit: 10_001 }, /no more than the lowest tier's price/u],
      [FAN, { kind: "deposit", deposit: 0 }, /deposit must be a positive whole number/u],
      [FAN, { kind: "deposit", deposit: 2_999.5 }, /deposit must be a positive whole number/u],
    ];
    for (const [schedule, model, words] of broken) {
      const problems = scheduleProblems(schedule, model);
      expect(problems.join("; ")).toMatch(words);
      expect(() => upfront(schedule, model)).toThrow(/invalid/u);
    }
    expect(scheduleProblems(FAN, { kind: "deposit", deposit: 10_000 })).toEqual([]);
  });

  it("refuses a count outside 0 to the capacity, and a price that isn't one of the schedule's", () => {
    for (const n of [-1, 31, 1.5, Number.NaN, 2 ** 53]) {
      expect(() => closeOutcome(FAN, n)).toThrow(RangeError);
      expect(() => provisionalPrice(FAN, n)).toThrow(RangeError);
    }
    expect(() => afterSuccess(FAN, DEPOSIT, 11_000)).toThrow(/isn't one of the schedule's prices/u);
  });

  it("refuses a refund that isn't a positive whole amount, an unknown state, and holdings above the capture", () => {
    expect(() => reserveRefund(15_000, [], 0)).toThrow(/positive amount/u);
    expect(() => reserveRefund(15_000, [], 0.5)).toThrow(/whole/u);
    expect(() => reserveRefund(15_000, [], -1)).toThrow(/whole/u);
    expect(() => refundable(15_000, [{ amount: 1, state: "sent" as never }])).toThrow(/isn't a refund's state/u);
    expect(() => refundable(10_000, [{ amount: 10_001, state: "confirmed" }])).toThrow(/T39/u);
    expect(() => refundable(1.5, [])).toThrow(/whole/u);
  });
});

describe("properties over random valid schedules", () => {
  const scheduleAndModel = arbitrarySchedule();

  it("every generated schedule is valid", () => {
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

  it("each tier's own threshold gets that tier's price, and the count before it the price before", () => {
    fc.assert(
      fc.property(scheduleAndModel, ({ schedule }) => {
        schedule.tiers.forEach((tier, i) => {
          expect(provisionalPrice(schedule, tier.threshold)).toBe(tier.price);
          const before = schedule.tiers[i - 1];
          if (before !== undefined) expect(provisionalPrice(schedule, tier.threshold - 1)).toBe(before.price);
        });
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
          const { dueAtPickup, returned } = afterSuccess(schedule, each, close.finalPrice);
          expect(upfront(schedule, each) + dueAtPickup - returned).toBe(close.finalPrice);
          expect(dueAtPickup).toBeGreaterThanOrEqual(0);
          expect(returned).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it("whatever the refunds asked, what they hold never exceeds the principal captured", () => {
    fc.assert(
      fc.property(arbitraryRefunds(), ({ captured, requests }) => {
        const held: RefundInstruction[] = [];
        for (const { amount, state } of requests) {
          const free = refundable(captured, held);
          if (amount > 0 && amount <= free) {
            held.push({ ...reserveRefund(captured, held, amount), state });
          } else if (amount > 0) {
            expect(() => reserveRefund(captured, held, amount)).toThrow(/still refundable/u);
          }
          const holding = held.filter((r) => r.state !== "voided").reduce((sum, r) => sum + r.amount, 0);
          expect(holding).toBeLessThanOrEqual(captured);
          expect(refundable(captured, held)).toBe(captured - holding);
        }
      }),
    );
  });
});
