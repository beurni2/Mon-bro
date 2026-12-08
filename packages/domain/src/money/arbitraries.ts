// fast-check's generators for the money tests and the independent check: valid schedules within
// spec §10.2's rules, and sequences of refund requests. Test code only.
import fc from "fast-check";
import type { PaymentModel, RefundState, Schedule } from "./index.ts";

const STATES: readonly RefundState[] = ["due", "submitted", "pending", "confirmed", "exception", "voided"];

/** A valid schedule (T31) and a payment model for it. Capacities up to 60; prices up to 2 000 000 F. */
export function arbitrarySchedule(): fc.Arbitrary<{ schedule: Schedule; model: PaymentModel }> {
  return fc
    .record({
      capacity: fc.integer({ min: 1, max: 60 }),
      extraStock: fc.integer({ min: 0, max: 5 }),
      thresholdSeeds: fc.uniqueArray(fc.integer({ min: 2, max: 60 }), { maxLength: 6 }),
      priceSteps: fc.array(fc.integer({ min: 1, max: 300_000 }), { minLength: 7, maxLength: 7 }),
      lowest: fc.integer({ min: 1, max: 200_000 }),
      minimumSeed: fc.nat(),
      depositSeed: fc.nat(),
      prepaid: fc.boolean(),
    })
    .map((r) => {
      const thresholds = [1, ...r.thresholdSeeds.filter((t) => t <= r.capacity).sort((a, b) => a - b)];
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

/** A captured principal and refund requests against it, some of them too large. */
export function arbitraryRefunds(): fc.Arbitrary<{
  captured: number;
  requests: { amount: number; state: RefundState }[];
}> {
  return fc.integer({ min: 1, max: 2_000_000 }).chain((captured) =>
    fc.record({
      captured: fc.constant(captured),
      requests: fc.array(
        fc.record({
          amount: fc.integer({ min: 0, max: captured + 1_000 }),
          state: fc.constantFrom(...STATES),
        }),
        { maxLength: 8 },
      ),
    }),
  );
}
