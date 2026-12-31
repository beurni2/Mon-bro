// A Plan d'offre's money: its price tiers, its close and what each buyer pays or gets back
// (T31, T32, T36, T38, T39; spec §10.1, §10.2, §12, §13; F07, F09). A plan counts the pieces its buyers
// take, and every price here is one piece's: a buyer of several pays and gets back as many times these
// amounts (ADR-095). Product principal only: fees
// are separate, disclosed components (spec §13) and never enter these sums. What a failure, a
// cancellation or an inability to supply returns is all the remaining principal: `refundable`
// (./refunds.ts), never a figure worked out here.
//
// Amounts are whole francs (XOF), each checked to be a safe integer, and only added, subtracted
// and compared, so no floating-point arithmetic touches money (T38).

/** One price band: from `threshold` confirmed pieces, the unit price is `price` francs. */
export interface Tier {
  readonly threshold: number;
  readonly price: number;
}

/** The price schedule a campaign's terms fix (spec §10.1). */
export interface Schedule {
  /** Ordered by threshold; the first at one piece. A plan can end only at those its minimum reaches (`attainable`). */
  readonly tiers: readonly Tier[];
  /** The plan's places: the greatest number of confirmed pieces. */
  readonly capacity: number;
  /** The fewest confirmed pieces for the campaign to succeed. */
  readonly minimum: number;
  /** The units the branch sets aside. */
  readonly allocated: number;
}

/** One payment model for every participant (T32): a deposit D, or the maximum price M (`maximumPrice`) upfront, for each piece. */
export type PaymentModel = { readonly kind: "deposit"; readonly deposit: number } | { readonly kind: "prepaid" };

/** A close's result (T36): below the minimum it fails; otherwise one final price for everyone. */
export type CloseOutcome =
  | { readonly outcome: "failed"; readonly confirmed: number }
  | { readonly outcome: "successful"; readonly confirmed: number; readonly finalPrice: number };

/** A successful close: the only kind after which a buyer pays the final price. */
export type SuccessfulClose = Extract<CloseOutcome, { readonly outcome: "successful" }>;

/** What a confirmed buyer pays at pickup and gets back for each piece, in principal, once the campaign succeeds. */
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
    throw new RangeError(`money: ${name} must be a whole, non-negative number`);
  }
  return value;
}

/**
 * One way a schedule breaks T31's rules: a stable `code` for the contract's errors and the string
 * files (T47), and a `detail` in plain English for logs and tests.
 */
export interface TermsProblem {
  readonly code: string;
  readonly detail: string;
}

/**
 * What's wrong with a schedule and its payment model; empty when nothing is (T31, spec §10.2).
 * The arithmetic below refuses a schedule with any problem.
 */
export function scheduleProblems(schedule: Schedule, model: PaymentModel): TermsProblem[] {
  const problems: TermsProblem[] = [];
  const add = (code: string, detail: string) => problems.push({ code, detail });
  const { tiers, capacity, minimum, allocated } = schedule;
  if (!isFrancs(capacity) || capacity < 1) add("capacity", "the capacity must be a whole number of at least 1");
  if (!isFrancs(minimum) || minimum < 1 || !(minimum <= capacity)) {
    add("minimum", "the minimum must be a whole number between 1 and the capacity");
  }
  if (!isFrancs(allocated) || !(allocated >= capacity)) {
    add("allocated", "the allocated stock must be a whole number that covers the capacity");
  }
  if (tiers.length === 0) {
    add("tiers.none", "there must be at least one tier");
    return problems;
  }
  tiers.forEach((tier, i) => {
    const n = String(i + 1);
    if (!isFrancs(tier.threshold) || tier.threshold < 1) {
      add("tier.threshold", `tier ${n}'s threshold must be a whole number of at least 1`);
    } else if (!(tier.threshold <= capacity)) {
      add("tier.threshold.capacity", `tier ${n}'s threshold must be reachable within the capacity`);
    }
    if (!isFrancs(tier.price) || tier.price < 1) {
      add("tier.price", `tier ${n}'s price must be a positive whole number of francs`);
    }
    const before = tiers[i - 1];
    if (before !== undefined) {
      if (!(tier.threshold > before.threshold)) {
        add("tier.threshold.order", `tier ${n}'s threshold must be greater than the one before`);
      }
      if (!(tier.price < before.price)) add("tier.price.order", `tier ${n}'s price must be lower than the one before`);
    }
  });
  if (tiers[0]?.threshold !== 1) add("tiers.first", "the first tier must start at one buyer");
  const lowest = tiers[tiers.length - 1]?.price;
  // The model's kind as a string: one the type doesn't list is refused. The shapes themselves
  // (an object, an array of tiers) are the contract's to check before anything reaches here.
  const kind: string = (model as { readonly kind: string }).kind;
  if (model.kind === "deposit") {
    if (!isFrancs(model.deposit) || model.deposit < 1) {
      add("deposit", "the deposit must be a positive whole number of francs");
    } else if (isFrancs(lowest) && !(model.deposit <= lowest)) {
      add("deposit.lowest", "the deposit must be no more than the lowest tier's price");
    }
  } else if (kind !== "prepaid") {
    add("model", "the payment model must be a deposit or full prepayment");
  }
  return problems;
}

function valid(schedule: Schedule, model: PaymentModel = { kind: "prepaid" }): Schedule {
  const problems = scheduleProblems(schedule, model);
  if (problems.length > 0) {
    throw new RangeError(`money: the schedule is invalid: ${problems.map((p) => p.detail).join("; ")}`);
  }
  return schedule;
}

function confirmedCount(schedule: Schedule, confirmed: number): number {
  count(confirmed, "the confirmed count");
  if (confirmed > schedule.capacity) {
    throw new RangeError("money: the confirmed count is more than the capacity");
  }
  return confirmed;
}

/** The tier in force at `n` confirmed pieces, n ≥ 1: the one with the greatest threshold ≤ n. */
function tierAt(schedule: Schedule, n: number): Tier {
  let found: Tier | undefined;
  for (const tier of schedule.tiers) {
    if (tier.threshold <= n) found = tier;
  }
  if (found === undefined) throw new RangeError("money: no tier starts at one buyer");
  return found;
}

/**
 * The prices a successful campaign can end at (ADR-085): the tier in force at the minimum, from the
 * minimum, then those above it. A price for fewer pieces than the minimum is nobody's: a close there
 * fails and gives the money back.
 */
export function attainable(schedule: Schedule): readonly [Tier, ...Tier[]] {
  const { tiers, minimum } = valid(schedule);
  return [
    { threshold: minimum, price: tierAt(schedule, minimum).price },
    ...tiers.filter((tier) => tier.threshold > minimum),
  ];
}

/** The maximum price M: the most a piece can cost, at the minimum (ADR-085). Full prepayment collects it. */
export function maximumPrice(schedule: Schedule): number {
  return attainable(schedule)[0].price;
}

/**
 * The price shown while the campaign is open, at `confirmed` pieces: the tier in force, and the
 * maximum while the minimum isn't reached (spec §10.3; ADR-085). It can rise when a buyer leaves.
 */
export function provisionalPrice(schedule: Schedule, confirmed: number): number {
  valid(schedule);
  return tierAt(schedule, Math.max(confirmedCount(schedule, confirmed), schedule.minimum)).price;
}

/**
 * The next price below the one shown at `confirmed` pieces, and how many more pieces unlock it ("Three
 * more unlock 12 000 F", spec §10.3); null at the lowest price.
 */
export function nextTier(schedule: Schedule, confirmed: number): { readonly tier: Tier; readonly more: number } | null {
  valid(schedule);
  const n = confirmedCount(schedule, confirmed);
  // Below the minimum the maximum shows, and the minimum keeps it: the next price is the one above the minimum.
  const tier = schedule.tiers.find((t) => t.threshold > Math.max(n, schedule.minimum));
  return tier === undefined ? null : { tier, more: tier.threshold - n };
}

/**
 * The close at `n` eligible pieces (T36, spec §12 step 4): below the minimum the campaign fails;
 * otherwise everyone pays the price of the greatest threshold at or below `n`.
 */
export function closeOutcome(schedule: Schedule, n: number): CloseOutcome {
  valid(schedule);
  const confirmed = confirmedCount(schedule, n);
  if (confirmed < schedule.minimum) return { outcome: "failed", confirmed };
  return { outcome: "successful", confirmed, finalPrice: tierAt(schedule, confirmed).price };
}

/** The principal paid to hold each piece: the deposit D, or the maximum M (spec §10.2). */
export function upfront(schedule: Schedule, model: PaymentModel): number {
  valid(schedule, model);
  return model.kind === "deposit" ? model.deposit : maximumPrice(schedule);
}

/**
 * What a confirmed buyer pays at pickup and gets back for each piece after `close`, this schedule's successful
 * close (T39, spec §13): a deposit leaves P − D at pickup; full prepayment returns M − P and leaves
 * nothing at pickup. It takes the close, not a bare price, so a provisional price can't stand in
 * for the final one (T28), and checks it is the close this schedule gives at its count.
 */
export function afterSuccess(schedule: Schedule, model: PaymentModel, close: SuccessfulClose): AfterSuccess {
  valid(schedule, model);
  const expected = closeOutcome(schedule, close.confirmed);
  if (expected.outcome !== "successful" || expected.finalPrice !== close.finalPrice) {
    throw new RangeError("money: that isn't this schedule's successful close");
  }
  const finalPrice = expected.finalPrice;
  if (model.kind === "deposit") return { dueAtPickup: finalPrice - model.deposit, returned: 0 };
  return { dueAtPickup: 0, returned: maximumPrice(schedule) - finalPrice };
}
