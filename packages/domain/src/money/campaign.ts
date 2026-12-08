// A Plan d'offre's money: its price tiers, its close and what each buyer pays or gets back
// (T31, T32, T36, T38, T39; spec §10.1, §10.2, §12, §13; F07, F09). Product principal only: fees
// are separate, disclosed components (spec §13) and never enter these sums.
//
// Amounts are whole francs (XOF), each checked to be a safe integer, and only added, subtracted
// and compared, so no floating-point arithmetic touches money (T38).

/** One price band: from `threshold` confirmed buyers, the unit price is `price` francs. */
export interface Tier {
  readonly threshold: number;
  readonly price: number;
}

/** The price schedule a campaign's terms fix (spec §10.1). */
export interface Schedule {
  /** Ordered by threshold; the first at one buyer, whose price is the maximum M. */
  readonly tiers: readonly Tier[];
  /** The most places: the greatest number of confirmed buyers. */
  readonly capacity: number;
  /** The fewest confirmed buyers for the campaign to succeed. */
  readonly minimum: number;
  /** The units the branch sets aside. */
  readonly allocated: number;
}

/** One payment model for every participant (T32): a deposit D, or the maximum price M upfront. */
export type PaymentModel = { readonly kind: "deposit"; readonly deposit: number } | { readonly kind: "prepaid" };

/** A close's result (T36): below the minimum it fails; otherwise one final price for everyone. */
export type CloseOutcome =
  | { readonly outcome: "failed"; readonly confirmed: number }
  | { readonly outcome: "successful"; readonly confirmed: number; readonly finalPrice: number };

/** What a confirmed buyer pays at pickup and gets back, in principal, once the campaign succeeds. */
export interface AfterSuccess {
  readonly dueAtPickup: number;
  readonly returned: number;
}

/** Whether `value` is a whole number of francs a computation may use exactly. */
function isFrancs(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function count(value: number, name: string): number {
  if (!isFrancs(value) || value < 0) {
    throw new RangeError(`money: ${name} is a whole, non-negative number, not ${String(value)}`);
  }
  return value;
}

/**
 * What's wrong with a schedule and its payment model, in plain words; empty when nothing is
 * (T31, spec §10.2). The arithmetic below refuses a schedule with any problem.
 */
export function scheduleProblems(schedule: Schedule, model: PaymentModel): string[] {
  const problems: string[] = [];
  const { tiers, capacity, minimum, allocated } = schedule;
  if (!isFrancs(capacity) || capacity < 1) problems.push("the capacity must be a whole number of at least 1");
  if (!isFrancs(minimum) || minimum < 1 || !(minimum <= capacity)) {
    problems.push("the minimum must lie between 1 and the capacity");
  }
  if (!isFrancs(allocated) || !(allocated >= capacity)) problems.push("the allocated stock must cover the capacity");
  if (tiers.length === 0) {
    problems.push("there must be at least one tier");
    return problems;
  }
  tiers.forEach((tier, i) => {
    if (!isFrancs(tier.threshold) || tier.threshold < 1) {
      problems.push(`tier ${String(i + 1)}'s threshold must be a whole number of at least 1`);
    } else if (!(tier.threshold <= capacity)) {
      problems.push(`tier ${String(i + 1)}'s threshold must be reachable within the capacity`);
    }
    if (!isFrancs(tier.price) || tier.price < 1) {
      problems.push(`tier ${String(i + 1)}'s price must be a positive whole number of francs`);
    }
    const before = tiers[i - 1];
    if (before !== undefined) {
      if (!(tier.threshold > before.threshold)) {
        problems.push(`tier ${String(i + 1)}'s threshold must be greater than the one before`);
      }
      if (!(tier.price < before.price))
        problems.push(`tier ${String(i + 1)}'s price must be lower than the one before`);
    }
  });
  if (tiers[0]?.threshold !== 1) problems.push("the first tier must start at one buyer");
  const lowest = tiers[tiers.length - 1]?.price;
  if (model.kind === "deposit") {
    if (!isFrancs(model.deposit) || model.deposit < 1) {
      problems.push("the deposit must be a positive whole number of francs");
    } else if (isFrancs(lowest) && !(model.deposit <= lowest)) {
      problems.push("the deposit must be no more than the lowest tier's price");
    }
  }
  return problems;
}

function valid(schedule: Schedule, model: PaymentModel = { kind: "prepaid" }): Schedule {
  const problems = scheduleProblems(schedule, model);
  if (problems.length > 0) throw new RangeError(`money: the schedule is invalid: ${problems.join("; ")}`);
  return schedule;
}

function confirmedCount(schedule: Schedule, confirmed: number): number {
  count(confirmed, "the confirmed count");
  if (confirmed > schedule.capacity) {
    throw new RangeError(
      `money: ${String(confirmed)} confirmed is more than the capacity, ${String(schedule.capacity)}`,
    );
  }
  return confirmed;
}

/** The tier in force at `n` confirmed buyers, n ≥ 1: the one with the greatest threshold ≤ n. */
function tierAt(schedule: Schedule, n: number): Tier {
  let found: Tier | undefined;
  for (const tier of schedule.tiers) {
    if (tier.threshold <= n) found = tier;
  }
  if (found === undefined) throw new RangeError("money: no tier starts at one buyer");
  return found;
}

/** The maximum price M: the first tier's, what full prepayment collects (spec §10.2). */
export function maximumPrice(schedule: Schedule): number {
  return tierAt(valid(schedule), 1).price;
}

/**
 * The price shown while the campaign is open, at `confirmed` buyers: the tier in force, and at
 * zero the opening maximum (spec §10.3, §11). It can rise when a buyer leaves.
 */
export function provisionalPrice(schedule: Schedule, confirmed: number): number {
  valid(schedule);
  return tierAt(schedule, Math.max(confirmedCount(schedule, confirmed), 1)).price;
}

/**
 * The next tier above `confirmed` buyers, and how many more buyers unlock it ("Three more unlock
 * 12 000 F", spec §10.3); null at the lowest price.
 */
export function nextTier(schedule: Schedule, confirmed: number): { readonly tier: Tier; readonly more: number } | null {
  valid(schedule);
  const n = confirmedCount(schedule, confirmed);
  // At zero, the opening maximum shows, which the first buyer keeps: the next price is the second tier's.
  const tier = schedule.tiers.find((t) => t.threshold > Math.max(n, 1));
  return tier === undefined ? null : { tier, more: tier.threshold - n };
}

/**
 * The close at `n` eligible buyers (T36, spec §12 step 4): below the minimum the campaign fails;
 * otherwise everyone pays the price of the greatest threshold at or below `n`.
 */
export function closeOutcome(schedule: Schedule, n: number): CloseOutcome {
  valid(schedule);
  const confirmed = confirmedCount(schedule, n);
  if (confirmed < schedule.minimum) return { outcome: "failed", confirmed };
  return { outcome: "successful", confirmed, finalPrice: tierAt(schedule, confirmed).price };
}

/** The principal each buyer pays to hold a place: the deposit D, or the maximum M (spec §10.2). */
export function upfront(schedule: Schedule, model: PaymentModel): number {
  valid(schedule, model);
  return model.kind === "deposit" ? model.deposit : maximumPrice(schedule);
}

/**
 * What a confirmed buyer pays at pickup and gets back once the campaign succeeds at `finalPrice`
 * (T39, spec §13): a deposit leaves P − D at pickup; full prepayment returns M − P and leaves
 * nothing at pickup.
 */
export function afterSuccess(schedule: Schedule, model: PaymentModel, finalPrice: number): AfterSuccess {
  valid(schedule, model);
  if (!schedule.tiers.some((tier) => tier.price === finalPrice)) {
    throw new RangeError(`money: ${String(finalPrice)} isn't one of the schedule's prices`);
  }
  if (model.kind === "deposit") return { dueAtPickup: finalPrice - model.deposit, returned: 0 };
  return { dueAtPickup: 0, returned: maximumPrice(schedule) - finalPrice };
}

/**
 * What a confirmed buyer gets back when the campaign fails below its minimum, the merchant cancels
 * or can't supply, and nothing was returned before: the whole upfront principal (T39, spec §13).
 * After an earlier partial return, `refundable` (./refunds.ts) gives what's left.
 */
export function afterFailure(schedule: Schedule, model: PaymentModel): number {
  return upfront(schedule, model);
}
