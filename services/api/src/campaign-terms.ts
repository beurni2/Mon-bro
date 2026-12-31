// The terms of a Plan d'offre as its shop drafts them, judged (spec §10.1, §10.2; T31; FQ131 to FQ133, FQ141;
// docs/plans/stage-6-api.md section 4). Pure: the clock, the branch's hours and its free units are given. Each problem
// is said on its own field, in the order of the page's fields (the contract's CampaignTermsProblem), and a bound goes
// with each kind that has one. The arithmetic of prices and the order of instants are the domain's
// (@monbro/domain/money `scheduleProblems`, @monbro/domain/time `campaignTimeProblems`), asked last of terms with no
// problem here, so nothing they refuse is ever published. Places, prices and the minimum count pieces, however many of
// them one buyer takes (ADR-095). A shop sets no minimum any more: without one it's a single piece. Its first price is
// written from one piece and holds up to the second, which asks for more pieces than the minimum (ADR-085): so every
// price is one the plan can end at.
//
// Branch time is Africa/Ouagadougou, UTC+0 with no daylight saving time, so a branch's day is a UTC day of 24 hours.

import { attainable, scheduleProblems, type PaymentModel, type Tier } from "@monbro/domain/money";
import { campaignTimeProblems, type OpeningPeriod, type Weekday } from "@monbro/domain/time";
import { dayOf, requestedInstant } from "./time/instants.ts";

const DAY_US = 24n * 3_600_000_000n;

/** What a plan may be now, as the contract's CampaignLimits says it: the server's values, which no app writes down. */
export const LIMITS = {
  /** FQ141. */
  places_min: 2,
  places_max: 1_000,
  /** FQ160. */
  max_each: 50,
  /** FQ131. */
  tiers_min: 2,
  tiers_max: 4,
  /** FQ133. */
  opens_within_days: 14,
  runs_days_min: 1,
  runs_days_max: 14,
  pickup_within_days: 7,
  pickup_days_min: 3,
  pickup_days_max: 14,
  pickup_days_usual: 7,
} as const;

/** The deposit's steps, its smallest and largest share of the lowest price, and the lowest price that has one (FQ132). */
const DEPOSIT = { stepXof: 500, leastPercent: 20, mostPercent: 30, fromXof: 1_500 } as const;

/** How many times a plan's highest price its starting price may be (the founder's rule; FQ154). */
export const STARTING_TIMES = 2;

/** The most one buyer may owe for all their pieces: the largest amount there is (the contract's `amountXof`). */
const MOST_OWED_XOF = 1_000_000_000;

/** The longest warranty, in months: an offer's. */
const WARRANTY_MONTHS = 60;

/** How long the last payments may take to be checked after the close (spec §12 step 3; FQ25, FQ142). */
export const VERIFICATION_US = 600_000_000n;

/** A draft as the phone holds it (the contract's CampaignTerms): anything may still be missing, or 0 as it's typed. */
export interface Draft {
  readonly places?: number;
  /** Absent: one piece for each buyer. */
  readonly max_each?: number;
  /** Absent: one piece, so the plan succeeds from the first. */
  readonly minimum?: number;
  readonly warranty_months?: number;
  readonly tiers?: readonly { readonly from?: number; readonly unit_xof?: number }[];
  readonly starting_xof?: number;
  readonly upfront?: "deposit" | "full";
  readonly deposit_xof?: number;
  readonly opens_at?: string;
  readonly closes_at?: string;
  readonly cancel_before?: string;
  readonly pickup_from?: string;
  readonly pickup_until?: string;
}

/** What the server knows beside the draft: the instant, after the locks (T1), and the branch's side of it. */
export interface Facts {
  readonly now: bigint;
  readonly hours: readonly OpeningPeriod[];
  /** The branch's free units of the product. */
  readonly free: number;
  /** Whether the branch sells the product now, and Studio approved a photo of it (T65, T71; FQ67). */
  readonly product: "ready" | "no_photo" | "not_sold";
  /** The most the partner pays a shop at once, in francs; null while it names none (FQ21). */
  readonly mostAtOnceXof: number | null;
}

export type Field =
  | "product"
  | "places"
  | "max_each"
  | "minimum"
  | "warranty_months"
  | "tiers"
  | "starting_xof"
  | "upfront"
  | "deposit_xof"
  | "opens_at"
  | "closes_at"
  | "cancel_before"
  | "pickup_from"
  | "pickup_until";

/** One reason the terms can't be published, its instants in epoch microseconds. */
export type Problem = { readonly field: Field; readonly row?: number } & (
  | {
      readonly problem:
        "missing" | "not_rising" | "not_falling" | "wrong_step" | "full_only" | "shop_closed" | "no_photo" | "not_sold";
    }
  | { readonly problem: "too_low"; readonly least: number }
  | { readonly problem: "too_high" | "not_enough_stock"; readonly most: number }
  | { readonly problem: "too_early"; readonly earliest: bigint }
  | { readonly problem: "too_late"; readonly latest: bigint }
);

export interface DepositRange {
  readonly least_xof: number;
  readonly most_xof: number;
  readonly step_xof: number;
}

/** What one piece brings at one price: online, before any fee of the partner's, and at the counter (spec §10.2). */
export interface Yield {
  readonly from: number;
  readonly unit_xof: number;
  readonly online_xof: number;
  readonly counter_xof: number;
}

/** Terms with no problem, whole: what a publication writes. */
export interface Terms {
  readonly places: number;
  /** The most pieces one buyer may take. */
  readonly maxEach: number;
  readonly minimum: number;
  readonly warrantyMonths: number;
  readonly tiers: readonly Tier[];
  /** The shop's price for one piece without the plan, which nobody pays here; null when it gave none (ADR-087). */
  readonly startingXof: number | null;
  readonly model: PaymentModel;
  /** What's paid online for each piece, before fees: the deposit, or the highest price. */
  readonly upfrontXof: number;
  /** Null: as soon as it's published. */
  readonly opens: bigint | null;
  readonly closes: bigint;
  readonly cancelBefore: bigint;
  /** When the shop opens on the first day of collection, and closes on the last (FQ133). */
  readonly pickupFrom: bigint;
  readonly pickupUntil: bigint;
}

export interface Judged {
  readonly problems: readonly Problem[];
  /** Absent while there's no lowest price, or when it's too low for a deposit. */
  readonly deposit?: DepositRange;
  /** For each price the plan can end at (ADR-085). Empty while the prices, the minimum or the payment have a problem. */
  readonly yields: readonly Yield[];
  /** Absent while there's a problem. */
  readonly terms?: Terms;
}

/** `value` over `by`, rounded down, both whole: exact, whatever the size of a whole amount (T38). */
const whole = (value: number, by: number): number => (value - (value % by)) / by;

/**
 * The deposits a lowest price allows (FQ132): the multiples of 500 F CFA between 20 and 30 % of it; when none falls
 * between, the first one above 20 %; none at all under 1 500 F CFA.
 */
export function depositRange(lowest: number): DepositRange | null {
  const { stepXof: step, leastPercent, mostPercent, fromXof } = DEPOSIT;
  if (lowest < fromXof) return null;
  const hundred = 100 * step;
  const least = whole(lowest * leastPercent + hundred - 1, hundred) * step;
  const most = whole(lowest * mostPercent, hundred) * step;
  return { least_xof: least, most_xof: most < least ? least : most, step_xof: step };
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** The branch's first opening and last closing on the day that starts at `day`; null when it doesn't open that day. */
function openingOn(day: bigint, hours: readonly OpeningPeriod[]): { opens: bigint; closes: bigint } | null {
  const weekday: Weekday | undefined = WEEKDAYS[new Date(Number(day / 1000n)).getUTCDay()];
  const periods = hours.filter((period) => period.day === weekday);
  if (periods.length === 0) return null;
  const at = (time: string): bigint => day + BigInt(Date.parse(`1970-01-01T${time}:00Z`)) * 1000n;
  // "HH:MM" sorts as time does.
  const opens = periods.map((period) => period.opens).reduce((one, other) => (one < other ? one : other));
  const closes = periods.map((period) => period.closes).reduce((one, other) => (one > other ? one : other));
  return { opens: at(opens), closes: at(closes) };
}

const MINUTE_US = 60_000_000n;
/**
 * A bound as the page can take it: a whole minute, never one the rule refuses. The rule itself holds to the instant.
 */
const minuteFrom = (at: bigint): bigint => ((at + MINUTE_US - 1n) / MINUTE_US) * MINUTE_US;
const minuteUpTo = (at: bigint): bigint => (at / MINUTE_US) * MINUTE_US;

/**
 * `value`, or the nearest it may be when it's refused itself: what depends on it is judged from there, so no bound is
 * said that another problem's answer would break.
 */
const within = <T extends number | bigint>(value: T, least: T, most: T): T =>
  value < least ? least : value > most ? most : value;

/** From the earliest to the latest a date of the draft may be: one instant once it's given, both while it's missing. */
interface Span {
  readonly earliest: bigint;
  readonly latest: bigint;
}
const only = (at: bigint): Span => ({ earliest: at, latest: at });

/** When the day that holds `at` starts. */
const startOfDay = (at: bigint): bigint => at - (((at % DAY_US) + DAY_US) % DAY_US);

const days = (count: number): bigint => BigInt(count) * DAY_US;

/** When a day of a draft starts, "2026-12-05", or null when it names no real day. */
export const dayStart = (day: string): bigint | null => requestedInstant(`${day}T00:00:00Z`);

/**
 * The field of `draft` that can't be read at all, for the request to be refused: an instant or a day that doesn't
 * exist, or a deposit beside the full price (T32: one payment model). Null when each can be.
 */
export function unreadable(draft: Draft): Field | null {
  for (const field of ["opens_at", "closes_at", "cancel_before"] as const) {
    const text = draft[field];
    if (text !== undefined && requestedInstant(text) === null) return field;
  }
  for (const field of ["pickup_from", "pickup_until"] as const) {
    const text = draft[field];
    if (text !== undefined && dayStart(text) === null) return field;
  }
  return draft.upfront === "full" && draft.deposit_xof !== undefined ? "deposit_xof" : null;
}

/** `draft` judged against `facts`; `unreadable` has passed. */
export function judged(draft: Draft, facts: Facts): Judged {
  const problems: Problem[] = [];
  const add = (problem: Problem): void => void problems.push(problem);
  const given = <T>(field: Field, value: T | undefined): T | undefined => {
    if (value === undefined) add({ field, problem: "missing" });
    return value;
  };
  const read = (text: string | undefined, as: (text: string) => bigint | null): bigint | undefined => {
    if (text === undefined) return undefined;
    const at = as(text);
    if (at === null) throw new Error("campaign-terms: a date that doesn't exist reached the judgement");
    return at;
  };

  if (facts.product !== "ready") add({ field: "product", problem: facts.product });

  const places = given("places", draft.places);
  if (places !== undefined) {
    if (places < LIMITS.places_min) add({ field: "places", problem: "too_low", least: LIMITS.places_min });
    else if (places > LIMITS.places_max) add({ field: "places", problem: "too_high", most: LIMITS.places_max });
    else if (places > facts.free) add({ field: "places", problem: "not_enough_stock", most: facts.free });
  }
  // What a number of pieces can't pass: the places asked for, as far as a plan may have them. Said with the units there
  // are, when they're fewer: that's what the places will become.
  const pieces = within(places ?? LIMITS.places_max, LIMITS.places_min, LIMITS.places_max);
  const mostPieces = places === undefined ? pieces : within(facts.free, LIMITS.places_min, pieces);

  // How many one buyer may take (FQ160): never so many that they'd owe more than an amount may be, at the first price;
  // nor pay online more than the partner then pays a shop at once, since a sale's share is
  // never cut in two (docs/plans/stage-4-payout-ceilings.md). One piece is always sold, as before several could be.
  const maxEach = draft.max_each ?? 1;
  const firstPrice = draft.tiers?.[0]?.unit_xof ?? 0;
  const online = draft.upfront === "full" ? firstPrice : (draft.deposit_xof ?? 0);
  /** How many pieces at `each` francs `most` francs pay for: always one, and any number while no price is typed. */
  const paidFor = (most: number, each: number) => (each > 0 ? Math.max(1, whole(most, each)) : LIMITS.max_each);
  const affordable = Math.min(
    paidFor(MOST_OWED_XOF, firstPrice),
    paidFor(facts.mostAtOnceXof ?? MOST_OWED_XOF, online),
  );
  if (maxEach < 1) add({ field: "max_each", problem: "too_low", least: 1 });
  else if (maxEach > Math.min(LIMITS.max_each, pieces, affordable))
    add({ field: "max_each", problem: "too_high", most: Math.min(LIMITS.max_each, mostPieces, affordable) });

  // A second price asks for more pieces than the minimum (ADR-085), so the minimum leaves room for one.
  const minimum = draft.minimum ?? 1;
  const minimumFits = minimum >= 1 && minimum < pieces;
  if (!minimumFits)
    add(
      minimum < 1
        ? { field: "minimum", problem: "too_low", least: 1 }
        : { field: "minimum", problem: "too_high", most: mostPieces - 1 },
    );
  // The least a price after the first may ask for: said once the minimum is one that stays right with the units there are.
  const leastAfter = minimumFits && minimum < mostPieces ? minimum + 1 : 1;
  /** How many prices `count` places leave room for: the first, then one for each number of pieces above the minimum. */
  const mostPrices = (count: number): number =>
    leastAfter === 1 ? LIMITS.tiers_max : Math.min(LIMITS.tiers_max, count - leastAfter + 2);
  const warrantyMonths = given("warranty_months", draft.warranty_months);
  if (warrantyMonths !== undefined && warrantyMonths > WARRANTY_MONTHS)
    add({ field: "warranty_months", problem: "too_high", most: WARRANTY_MONTHS });

  const tiers = given("tiers", draft.tiers?.length === 0 ? undefined : draft.tiers);
  const before = problems.length;
  /** The rows whole: read only when nothing is wrong with them, so none holds a 0 that stands for nothing. */
  const typed: { readonly from: number; readonly unit_xof: number }[] = [];
  if (tiers !== undefined) {
    if (tiers.length < LIMITS.tiers_min) add({ field: "tiers", problem: "too_low", least: LIMITS.tiers_min });
    if (tiers.length > mostPrices(pieces)) add({ field: "tiers", problem: "too_high", most: mostPrices(mostPieces) });
    // Each row beside the last one that says as much: a row half typed says nothing of those after it. The first is
    // from one piece, whatever it says.
    let last: { readonly from: number; readonly price: number } = { from: 0, price: Infinity };
    tiers.forEach((tier, at) => {
      const row = at + 1;
      const [from, price] = [tier.from ?? 0, tier.unit_xof ?? 0];
      if (from === 0 || price === 0) add({ field: "tiers", row, problem: "missing" });
      if (from > 0) {
        if (row === 1 && from > 1) add({ field: "tiers", row, problem: "too_high", most: 1 });
        else if (from <= last.from) add({ field: "tiers", row, problem: "not_rising" });
        else if (from > pieces) add({ field: "tiers", row, problem: "too_high", most: mostPieces });
        else if (row > 1 && from < leastAfter) add({ field: "tiers", row, problem: "too_low", least: leastAfter });
      }
      if (price > 0 && price >= last.price) add({ field: "tiers", row, problem: "not_falling" });
      last = { from: row === 1 ? 1 : from > 0 ? from : last.from, price: price > 0 ? price : last.price };
      typed.push({ from, unit_xof: price });
    });
  }
  const schedule = tiers !== undefined && problems.length === before ? typed : undefined;
  // What a plan with these prices can end at, from its minimum, once that's right too.
  const ends =
    schedule === undefined || !minimumFits
      ? undefined
      : attainable({
          tiers: schedule.map(({ from, unit_xof }) => ({ threshold: from, price: unit_xof })),
          capacity: pieces,
          minimum,
          allocated: pieces,
        });
  const lowest = schedule?.at(-1)?.unit_xof;

  // « Prix de départ »: above the plan's highest price, or it says nothing (ADR-087), and not so far that nobody would
  // believe it (FQ154). Beside the first price as soon as that one is typed, whatever the others are.
  const starting = draft.starting_xof;
  const highest = typed[0]?.unit_xof ?? 0;
  if (starting !== undefined && highest > 0) {
    if (starting <= highest) add({ field: "starting_xof", problem: "too_low", least: highest + 1 });
    else if (starting > STARTING_TIMES * highest)
      add({ field: "starting_xof", problem: "too_high", most: STARTING_TIMES * highest });
  }

  const upfront = given("upfront", draft.upfront);
  const range = lowest === undefined ? null : depositRange(lowest);
  let paid: number | undefined = upfront === "full" ? ends?.[0].price : undefined;
  if (upfront === "deposit") {
    if (lowest !== undefined && range === null) add({ field: "upfront", problem: "full_only" });
    else {
      const deposit = given("deposit_xof", draft.deposit_xof);
      if (deposit !== undefined && range !== null) {
        if (deposit < range.least_xof) add({ field: "deposit_xof", problem: "too_low", least: range.least_xof });
        else if (deposit > range.most_xof) add({ field: "deposit_xof", problem: "too_high", most: range.most_xof });
        else if (deposit % range.step_xof !== 0) add({ field: "deposit_xof", problem: "wrong_step" });
        else paid = deposit;
      }
    }
  }

  const { now, hours } = facts;
  /** `at`, a problem said when it's outside `span`; and where what depends on it is judged from. */
  const inside = (field: Field, at: bigint, span: Span): bigint => {
    const [earliest, latest] = [minuteFrom(span.earliest), minuteUpTo(span.latest)];
    if (at < span.earliest) add({ field, problem: "too_early", earliest });
    else if (at > span.latest) add({ field, problem: "too_late", latest });
    else return at;
    return within(at, earliest, latest);
  };
  const opens = read(draft.opens_at, requestedInstant);
  const from =
    opens === undefined
      ? now
      : inside("opens_at", opens, { earliest: now, latest: now + days(LIMITS.opens_within_days) });
  const closes = given("closes_at", read(draft.closes_at, requestedInstant));
  const runs: Span = { earliest: from + days(LIMITS.runs_days_min), latest: from + days(LIMITS.runs_days_max) };
  const until: Span =
    closes === undefined
      ? { earliest: minuteFrom(runs.earliest), latest: minuteUpTo(runs.latest) }
      : only(inside("closes_at", closes, runs));
  // Without an instant of its own, a buyer may leave until the close: nothing to judge.
  const leaves = read(draft.cancel_before, requestedInstant);
  if (leaves !== undefined) inside("cancel_before", leaves, { earliest: from, latest: until.latest });

  // The days of collection: from the day after the close, within the week, three to fourteen of them, the first and the
  // last days the shop opens (FQ133). A day's bound is said by its start, and is a day it opens.
  /** `day` among the days of `span` that `takes` accepts, and those a day that depends on it may be measured from. */
  const among = (field: Field, day: bigint | undefined, span: Span, takes: (day: bigint) => boolean): Span | null => {
    const found: bigint[] = [];
    for (let each = span.earliest; each <= span.latest; each += days(1)) if (takes(each)) found.push(each);
    const [earliest, latest] = [found.at(0), found.at(-1)];
    if (earliest === undefined || latest === undefined) {
      if (day !== undefined) add({ field, problem: "shop_closed" });
      return null;
    }
    if (day === undefined) return { earliest, latest };
    if (found.includes(day)) return only(day);
    if (day >= span.earliest && day <= span.latest && openingOn(day, hours) === null)
      add({ field, problem: "shop_closed" });
    else if (day < earliest) add({ field, problem: "too_early", earliest });
    else add({ field, problem: "too_late", latest });
    return only(found.find((each) => each > day) ?? latest);
  };
  const first = given("pickup_from", read(draft.pickup_from, dayStart));
  const afterClose = startOfDay(until.earliest) + days(1);
  const collects = among(
    "pickup_from",
    first,
    { earliest: afterClose, latest: startOfDay(until.latest) + days(LIMITS.pickup_within_days) },
    (day) => {
      // A close just before midnight, and a shop that opens at once: the payments aren't checked yet (spec §12).
      const opening = openingOn(day, hours);
      return opening !== null && opening.opens >= until.earliest + VERIFICATION_US;
    },
  );
  const last = given("pickup_until", read(draft.pickup_until, dayStart));
  const start = collects ?? { earliest: afterClose, latest: afterClose };
  among(
    "pickup_until",
    last,
    {
      earliest: start.earliest + days(LIMITS.pickup_days_min - 1),
      latest: start.latest + days(LIMITS.pickup_days_max - 1),
    },
    (day) => openingOn(day, hours) !== null,
  );
  const opening = first === undefined ? null : openingOn(first, hours);
  const closing = last === undefined ? null : openingOn(last, hours);

  const yields =
    ends === undefined || paid === undefined
      ? []
      : ends.map(({ threshold: from, price: unit_xof }) => {
          const online = Math.min(paid, unit_xof);
          return { from, unit_xof, online_xof: online, counter_xof: unit_xof - online };
        });
  const rest = { problems, yields, ...(range === null ? {} : { deposit: range }) };
  if (problems.length > 0) return rest;
  if (
    places === undefined ||
    warrantyMonths === undefined ||
    schedule === undefined ||
    paid === undefined ||
    closes === undefined ||
    opening === null ||
    closing === null
  ) {
    throw new Error("campaign-terms: a term is missing and nothing says so");
  }
  const terms: Terms = {
    places,
    maxEach,
    minimum,
    warrantyMonths,
    tiers: schedule.map(({ from: threshold, unit_xof: price }) => ({ threshold, price })),
    startingXof: starting ?? null,
    model: upfront === "deposit" ? { kind: "deposit", deposit: paid } : { kind: "prepaid" },
    upfrontXof: paid,
    opens: opens ?? null,
    closes,
    cancelBefore: leaves ?? closes,
    pickupFrom: opening.opens,
    pickupUntil: closing.closes,
  };
  assertSound(terms, now);
  return { ...rest, terms };
}

/** T31's own rules, asked of the domain: terms that pass here and fail there are a bug, never published. */
function assertSound(terms: Terms, now: bigint): void {
  const { tiers, places: capacity, minimum, model } = terms;
  const found = [
    ...scheduleProblems({ tiers, capacity, minimum, allocated: capacity }, model),
    ...campaignTimeProblems(
      {
        open: terms.opens ?? now,
        close: terms.closes,
        cancellationCutoff: terms.cancelBefore,
        pickupStart: terms.pickupFrom,
        pickupEnd: terms.pickupUntil,
      },
      VERIFICATION_US,
    ),
  ];
  if (found.length > 0)
    throw new Error(`campaign-terms: ${found.map(({ detail }) => detail).join("; ")} (${dayOf(now)})`);
}
