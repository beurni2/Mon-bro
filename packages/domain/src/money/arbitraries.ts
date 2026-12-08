// fast-check's generators for the money tests and the independent check: valid schedules within
// spec §10.2's rules, and sequences of refund requests. Test code only.
import fc from "fast-check";
import type { PaymentModel, Principal, RefundState, Schedule } from "./index.ts";

const STATES: readonly RefundState[] = ["due", "submitted", "pending", "confirmed", "exception", "resolved_unpaid"];

/**
 * A valid schedule (T31) and a payment model for it. Capacities up to 60, mostly with several
 * tiers (the thresholds are drawn within the capacity); prices up to about 2 000 000 F.
 */
export function arbitrarySchedule(): fc.Arbitrary<{ schedule: Schedule; model: PaymentModel }> {
  return fc
    .oneof(
      { weight: 1, arbitrary: fc.integer({ min: 1, max: 3 }) },
      { weight: 6, arbitrary: fc.integer({ min: 4, max: 60 }) },
    )
    .chain((capacity) =>
      fc.record({
        capacity: fc.constant(capacity),
        extraStock: fc.integer({ min: 0, max: 5 }),
        thresholds:
          capacity === 1 ? fc.constant([]) : fc.uniqueArray(fc.integer({ min: 2, max: capacity }), { maxLength: 6 }),
        priceSteps: fc.array(fc.integer({ min: 1, max: 300_000 }), { minLength: 7, maxLength: 7 }),
        lowest: fc.integer({ min: 1, max: 200_000 }),
        minimumSeed: fc.nat(),
        depositSeed: fc.nat(),
        prepaid: fc.boolean(),
      }),
    )
    .map((r) => {
      const thresholds = [1, ...[...r.thresholds].sort((a, b) => a - b)];
      // Prices fall strictly: the lowest last, each tier before it higher by a positive step.
      const prices: number[] = [];
      let price = r.lowest;
      for (let i = thresholds.length - 1; i >= 0; i -= 1) {
        prices[i] = price;
        price += r.priceSteps[i] ?? 1;
      }
      const tiers = thresholds.map((threshold, i) => ({ threshold, price: prices[i] ?? 1 }));
      const schedule: Schedule = {
        tiers,
        capacity: r.capacity,
        minimum: 1 + (r.minimumSeed % r.capacity),
        allocated: r.capacity + r.extraStock,
      };
      const lowest = tiers[tiers.length - 1]?.price ?? 1;
      const model: PaymentModel = r.prepaid
        ? { kind: "prepaid" }
        : { kind: "deposit", deposit: 1 + (r.depositSeed % lowest) };
      return { schedule, model };
    });
}

/**
 * A principal and refund requests against it, some too large, then a reversal verified after them.
 * Half the principals are tiny, so a request of exactly what's left, and of a franc more, comes up
 * often.
 */
export function arbitraryRefunds(): fc.Arbitrary<{
  principal: Principal;
  requests: { amount: number; state: RefundState }[];
  late: number;
}> {
  return fc.oneof(fc.integer({ min: 1, max: 12 }), fc.integer({ min: 13, max: 2_000_000 })).chain((captured) =>
    fc.record({
      principal: fc.record({
        captured: fc.constant(captured),
        reversed: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: captured })),
      }),
      requests: fc.array(
        fc.record({
          amount: fc.integer({ min: 0, max: captured + 2 }),
          state: fc.constantFrom(...STATES),
        }),
        { maxLength: 8 },
      ),
      // A reversal verified after the requests (spec §17), up to the whole capture.
      late: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: captured })),
    }),
  );
}
