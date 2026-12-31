// A shop's Plan d'offre as its three pages hold it, and as the server reads it (Stage 6, slice 7; M13; ux §16; spec §10;
// T1, T31, T32, T48; docs/plans/stage-6-app-editor.md):
// - `PlanFields`, what's typed, page by page, and `termsOf`, the same as the contract takes it: what's empty is left
//   out, so the server says what is missing.
// - The days offered for the end and the collection, from the server's time and its limits. Nothing else is limited
//   here: what a plan may be is the server's to say (FQ131 to FQ133).
// - `errorsOf`, each of its refusals in words, on its own field, and only while that field still holds what was checked.
import { formatAmount, formatDateTime, formatDay } from "@monbro/domain/format";

import type { PlanCheck, PlanLimits, PlanProblem, PlanTerms } from "../api/branchPlans.ts";
import type { Period } from "../api/pro.ts";
import { tp } from "../copy/index.ts";
import { grouped } from "./catalogWords.ts";
import { francsOf } from "./offerWords.ts";
import { parseTime, WEEK } from "./words.ts";

export type PlanRow = { from: string; price: string };
export type PlanFields = {
  /** Months, "0" for none, or nothing chosen. */
  warranty: string;
  places: string;
  /** « Maximum par acheteur »: the most pieces one buyer may take (ADR-098). */
  each: string;
  /** Not a field any more: a plan goes ahead from its first piece (ADR-098). Only one sent before that, whose answer isn't
   * known, still says the fewest buyers it was sent with, since the same command goes again as it was (T54). */
  minimum: string;
  /** From the highest price down. The first is from one piece, and its row's `from` stays empty. */
  rows: PlanRow[];
  /** « Prix de départ (facultatif) »: the shop's price for one piece without the plan, which nobody pays (ADR-087). */
  starting: string;
  upfront: "" | "deposit" | "full";
  deposit: string;
  /** "2026-12-04", in branch time. */
  endDay: string;
  endTime: string;
  /** The days chosen, or empty: the ones `pickupOf` gives. */
  pickupFrom: string;
  pickupUntil: string;
};

export const NEW_PLAN: PlanFields = {
  warranty: "",
  places: "",
  each: "1",
  minimum: "",
  rows: [
    { from: "", price: "" },
    { from: "", price: "" },
  ],
  starting: "",
  upfront: "",
  deposit: "",
  endDay: "",
  endTime: "",
  pickupFrom: "",
  pickupUntil: "",
};

/** The pages, in order. */
export type PlanPage = "pieces" | "prices" | "publish";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
// Burkina Faso keeps UTC all year (packages/domain/src/format/date.ts): a branch day starts at midnight UTC.
const startOf = (day: string) => `${day}T00:00:00Z`;
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

export const addDays = (day: string, days: number): string => dayOf(Date.parse(startOf(day)) + days * DAY_MS);

/** Whether a kept day reads back as one. */
export const isDay = (text: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/u.test(text) &&
  !Number.isNaN(Date.parse(startOf(text))) &&
  dayOf(Date.parse(startOf(text))) === text;

const weekdayOf = (day: string) => WEEK[(new Date(startOf(day)).getUTCDay() + 6) % 7] ?? "monday";

/** « vendredi 4 décembre », the year only when it isn't this one's. */
export const dayLabel = (day: string, now: string): string =>
  tp("plans.day", { weekday: tp(`days.${weekdayOf(day)}`), day: formatDay(startOf(day), { now }) });

/** Whether the shop opens that day; hours not read, or never given, say nothing. */
const opensOn = (day: string, hours: readonly Period[] | null) =>
  !hours?.length || hours.some((one) => one.day === weekdayOf(day));

/** The first and the last day to collect: those chosen, else the day after the end, for as long as the server's usual,
 * until a day the shop opens (FQ133). Empty while the end has no day. */
export function pickupOf(
  { endDay, pickupFrom, pickupUntil }: Pick<PlanFields, "endDay" | "pickupFrom" | "pickupUntil">,
  { pickupDaysUsual, pickupDaysMax }: PlanLimits,
  hours: readonly Period[] | null,
): { from: string; until: string } {
  if (endDay === "") return { from: "", until: "" };
  const from = pickupFrom || addDays(endDay, 1);
  if (pickupUntil !== "") return { from, until: pickupUntil };
  const usual = addDays(from, pickupDaysUsual - 1);
  const last = addDays(from, pickupDaysMax - 1);
  for (let day = usual; day <= last; day = addDays(day, 1)) if (opensOn(day, hours)) return { from, until: day };
  return { from, until: usual };
}

export type DayChoice = { value: string; label: string };
const choices = (first: string, count: number, now: string, chosen: string): DayChoice[] => {
  const days = Array.from({ length: Math.max(0, count) }, (_, index) => addDays(first, index));
  // One chosen before stays in the list, though it's past the bounds now: the server says so on it.
  if (chosen !== "" && !days.includes(chosen)) days.push(chosen);
  return days.sort().map((value) => ({ value, label: dayLabel(value, now) }));
};

/** The days a plan may end, a first and a last one to collect. */
export const endDays = ({ runsDaysMin, runsDaysMax }: PlanLimits, now: string, chosen: string) =>
  choices(addDays(now.slice(0, 10), runsDaysMin), runsDaysMax - runsDaysMin + 1, now, chosen);
export const firstDays = ({ pickupWithinDays }: PlanLimits, endDay: string, now: string, chosen: string) =>
  choices(addDays(endDay, 1), pickupWithinDays, now, chosen);
/** Days the shop is closed aren't offered as the last one. */
export const lastDays = (
  { pickupDaysMin, pickupDaysMax }: PlanLimits,
  from: string,
  now: string,
  chosen: string,
  hours: readonly Period[] | null,
) =>
  choices(addDays(from, pickupDaysMin - 1), pickupDaysMax - pickupDaysMin + 1, now, chosen).filter(
    (one) => one.value === chosen || opensOn(one.value, hours),
  );

const wholeOf = (text: string): number | null => {
  const digits = text.replace(/\D/gu, "");
  return digits === "" ? null : Number(digits);
};
/** `{ [key]: value }`, or nothing when it's empty. */
const given = <K extends string, V>(key: K, value: V | null | ""): Partial<Record<K, V>> =>
  value === null || value === "" ? {} : ({ [key]: value } as Record<K, V>);

/** « Maximum par acheteur » as its buttons change it, up to the pieces of the plan and to the server's most. */
export function eachOf({ each, places }: Pick<PlanFields, "each" | "places">, { maxEach }: PlanLimits) {
  return { value: wholeOf(each) ?? 1, most: Math.max(1, Math.min(maxEach, wholeOf(places) ?? maxEach)) };
}

/** Whether a buyer may take several: what one pays is then said for each piece. */
export const severalEach = ({ each }: Pick<PlanFields, "each">): boolean => (wholeOf(each) ?? 1) > 1;

/** What's typed, as the contract takes it. `pickup`: the days the page shows (`pickupOf`). */
export function termsOf(fields: PlanFields, pickup: { from: string; until: string }): PlanTerms {
  const time = parseTime(fields.endTime);
  return {
    ...given("places", wholeOf(fields.places)),
    ...given("max_each", wholeOf(fields.each)),
    ...given("minimum", wholeOf(fields.minimum)),
    ...given("warranty_months", wholeOf(fields.warranty)),
    tiers: fields.rows.map((row, index) => ({
      ...given("from", index === 0 ? 1 : wholeOf(row.from)),
      ...given("unit_xof", francsOf(row.price)),
    })),
    ...given("starting_xof", francsOf(fields.starting)),
    ...given("upfront", fields.upfront),
    ...(fields.upfront === "deposit" ? given("deposit_xof", francsOf(fields.deposit)) : {}),
    ...given("closes_at", fields.endDay === "" || time === null ? null : `${fields.endDay}T${time}:00Z`),
    ...given("pickup_from", pickup.from),
    ...given("pickup_until", pickup.until),
  };
}

/** Whether both say the same of a plan. */
export const sameTerms = (one: PlanTerms, other: PlanTerms): boolean => JSON.stringify(one) === JSON.stringify(other);

const PAGES: Record<string, PlanPage> = {
  product: "pieces",
  places: "pieces",
  max_each: "pieces",
  warranty_months: "pieces",
  tiers: "prices",
  starting_xof: "prices",
  upfront: "prices",
  deposit_xof: "prices",
};
/** The page a problem is corrected on. One about something no page asks is said on the last. */
export const pageOf = (problem: PlanProblem): PlanPage => PAGES[problem.field] ?? "publish";

/** What a problem was found on: a field changed since is judged afresh. */
const heldBy = (problem: PlanProblem, { tiers, upfront, ...terms }: PlanTerms): unknown =>
  problem.field === "tiers"
    ? tiers
    : problem.field === "starting_xof"
      ? [terms.starting_xof, tiers?.[0]?.unit_xof]
      : problem.field === "upfront" || problem.field === "deposit_xof"
        ? [upfront, terms.deposit_xof, tiers]
        : problem.field === "max_each"
          ? // The plan's pieces may bound it, or else what one buyer would have to pay.
            [
              terms.max_each,
              terms.places,
              ...(problem.most === terms.places ? [] : [tiers, upfront, terms.deposit_xof]),
            ]
          : problem.field === "product"
            ? null
            : (terms as Record<string, unknown>)[problem.field];

/** The problems still true of what's typed now. */
export const standing = (check: PlanCheck, terms: PlanTerms): PlanProblem[] =>
  check.problems.filter((one) => JSON.stringify(heldBy(one, check.terms)) === JSON.stringify(heldBy(one, terms)));

export type RowErrors = { from?: string; price?: string };
export type PlanErrors = Partial<
  Record<
    | "places"
    | "each"
    | "warranty"
    | "table"
    | "starting"
    | "upfront"
    | "deposit"
    | "endDay"
    | "endTime"
    | "pickupFrom"
    | "pickupUntil"
    | "other",
    string
  >
> & { rows: RowErrors[] };

/** The sums a deposit may be, for its field and for its refusals (FQ132). */
export const depositWords = ({ least, most, step }: NonNullable<PlanCheck["deposit"]>): string =>
  least === most
    ? tp("plans.depositOne", { amount: formatAmount(least) })
    : tp("plans.depositRange", { least: formatAmount(least), most: formatAmount(most), step: formatAmount(step) });

type Around = {
  fields: PlanFields;
  /** « Gounghin ». */
  zone: string;
  deposit: PlanCheck["deposit"];
  /** The most any plan lets one buyer take, once it's read. */
  maxEach: number | null;
  now: string;
};

/** For a day, first or last, the server says when it starts. */
const day = (at: string | null, now: string) => (at === null ? "" : formatDay(at, { now }));

function placesWords({ problem, least, most }: PlanProblem, zone: string): string {
  if (problem === "missing") return tp("plans.errors.places");
  if (problem === "not_enough_stock") {
    if (most === null || most === 0) return tp("plans.errors.stockNone", { zone });
    return tp(most === 1 ? "plans.errors.stockOne" : "plans.errors.stock", { count: grouped(most), zone });
  }
  if (problem === "too_low" && least !== null) return tp("plans.errors.placesLeast", { count: grouped(least) });
  if (problem === "too_high" && most !== null) return tp("plans.errors.placesMost", { count: grouped(most) });
  return tp("plans.errors.other");
}

function eachWords({ problem, most }: PlanProblem, { fields, maxEach }: Around, placesHold: boolean): string {
  if (problem !== "too_high" || most === null) return tp("plans.errors.other");
  const count = grouped(most);
  if (most === wholeOf(fields.places)) return tp("plans.errors.piecesMost", { count });
  // Below the most of any plan, it's what one buyer would have to pay at once (FQ160), unless the pieces typed don't
  // hold either: then it's as many as the plan could have.
  const dear = placesHold && maxEach !== null && most < maxEach;
  return tp(dear ? "plans.errors.eachDear" : "plans.errors.most", { count });
}

/** A price's row: on its pieces or on its price. */
function rowErrors({ row, problem, least, most }: PlanProblem, fields: PlanFields): RowErrors {
  const index = (row ?? 1) - 1;
  const typed = fields.rows[index];
  const before = fields.rows[index - 1];
  if (problem === "missing") {
    const noPieces = index > 0 && !wholeOf(typed?.from ?? "");
    return {
      ...(noPieces ? { from: tp("plans.errors.from") } : {}),
      ...(francsOf(typed?.price ?? "") ? {} : { price: tp("plans.errors.price") }),
    };
  }
  if (problem === "not_rising") {
    // The first price has no number typed: it's from one piece.
    const count = wholeOf(before?.from ?? "") ?? 1;
    return { from: tp("plans.errors.notRising", { count: grouped(count) }) };
  }
  if (problem === "not_falling")
    return { price: tp("plans.errors.notFalling", { amount: formatAmount(francsOf(before?.price ?? "") ?? 0) }) };
  // The first price is the first pieces': nobody could pay another for them (ADR-085).
  if (problem === "too_low" && least !== null)
    return { from: tp("plans.errors.notRising", { count: grouped(least - 1) }) };
  if (problem === "too_high" && most !== null) return { from: tp("plans.errors.piecesMost", { count: grouped(most) }) };
  return { from: tp("plans.errors.other") };
}

/** How many prices the plan may have: never more than its pieces. */
function tableWords({ problem, least, most }: PlanProblem): string {
  if (problem === "too_low" && least !== null) return tp("plans.errors.tiersLeast", { count: grouped(least) });
  if (problem === "too_high" && most !== null) return tp("plans.errors.tiersMost", { count: grouped(most) });
  return tp("plans.errors.table");
}

/** Above the first price, which it's compared with, and at most twice it (ADR-087; FQ154). */
function startingWords({ problem, most }: PlanProblem, highest: number | null): string {
  if (problem === "too_low" && highest !== null) return tp("plans.errors.startLow", { amount: formatAmount(highest) });
  if (problem === "too_high" && most !== null) return tp("plans.errors.startHigh", { amount: formatAmount(most) });
  return tp("plans.errors.other");
}

function depositErrors({ problem }: PlanProblem, { deposit }: Around): string {
  if (problem === "missing") return tp("plans.errors.deposit");
  return deposit ? depositWords(deposit) : tp("plans.errors.other");
}

function closesErrors({ problem, earliest, latest }: PlanProblem, { fields, now }: Around): PlanErrors {
  const rows: RowErrors[] = [];
  if (problem === "missing")
    return {
      rows,
      ...(fields.endDay === "" ? { endDay: tp("plans.errors.endDay") } : {}),
      ...(parseTime(fields.endTime) === null ? { endTime: tp("plans.errors.endTime") } : {}),
    };
  if (problem === "too_early" && earliest !== null) {
    // Said to the minute: the first whole one that will do.
    const first = new Date(Math.ceil(Date.parse(earliest) / MINUTE_MS) * MINUTE_MS).toISOString();
    const words = tp("plans.errors.endEarliest", { when: formatDateTime(first, { now }) });
    return fields.endDay < first.slice(0, 10) ? { rows, endDay: words } : { rows, endTime: words };
  }
  if (problem === "too_late" && latest !== null) {
    const words = tp("plans.errors.endLatest", { when: formatDateTime(latest, { now }) });
    return fields.endDay > latest.slice(0, 10) ? { rows, endDay: words } : { rows, endTime: words };
  }
  return { rows, endTime: tp("plans.errors.other") };
}

function pickupErrors({ problem, earliest, latest }: PlanProblem, now: string): string {
  if (problem === "missing") return tp("plans.errors.day");
  if (problem === "shop_closed") return tp("plans.errors.closed");
  if (problem === "too_early" && earliest !== null) return tp("plans.errors.dayEarliest", { day: day(earliest, now) });
  if (problem === "too_late" && latest !== null) return tp("plans.errors.dayLatest", { day: day(latest, now) });
  return tp("plans.errors.other");
}

/** Each problem on its field, in words: the first of a field alone. */
export function errorsOf(problems: readonly PlanProblem[], around: Around): PlanErrors {
  const { fields, zone, now } = around;
  const errors: PlanErrors = { rows: fields.rows.map(() => ({})) };
  const say = (field: Exclude<keyof PlanErrors, "rows">, words: string) => {
    errors[field] ??= words;
  };
  const placesHold = !problems.some((one) => one.field === "places");
  for (const one of problems) {
    if (one.field === "places") say("places", placesWords(one, zone));
    else if (one.field === "max_each") say("each", eachWords(one, around, placesHold));
    else if (one.field === "warranty_months") say("warranty", tp("plans.errors.warranty"));
    else if (one.field === "tiers" && one.row !== null) {
      const index = one.row - 1;
      errors.rows[index] = { ...rowErrors(one, fields), ...errors.rows[index] };
    } else if (one.field === "tiers") say("table", tableWords(one));
    else if (one.field === "starting_xof") say("starting", startingWords(one, francsOf(fields.rows[0]?.price ?? "")));
    else if (one.field === "upfront")
      say("upfront", tp(one.problem === "full_only" ? "plans.errors.fullOnly" : "plans.errors.upfront"));
    else if (one.field === "deposit_xof") say("deposit", depositErrors(one, around));
    else if (one.field === "closes_at") {
      const { endDay, endTime } = closesErrors(one, around);
      if (endDay) say("endDay", endDay);
      if (endTime) say("endTime", endTime);
    } else if (one.field === "pickup_from") say("pickupFrom", pickupErrors(one, now));
    else if (one.field === "pickup_until") say("pickupUntil", pickupErrors(one, now));
    else if (one.field !== "product") say("other", tp("plans.errors.other"));
  }
  return errors;
}

/** Whether a page has something to correct. */
export const hasErrors = ({ rows, ...errors }: PlanErrors): boolean =>
  Object.values(errors).some(Boolean) || rows.some((row) => Boolean(row.from ?? row.price));
