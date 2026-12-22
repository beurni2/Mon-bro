// W03's model (spec §21; ux §21, W03; FQ42, FQ44; T9, T16): the fields the public storefront shows,
// picked one by one from the API's answers and checked, so that a field the contract adds later never
// reaches the page unread, and an answer that breaks the contract shows "Service indisponible" (or
// "Avis indisponibles") rather than half a page that says something false. Nothing here is an id:
// not the branch's, a review's or a category's.
import type { PublicReviewPage, PublicStorefront, PublicStorefrontView, RatingSummary } from "@monbro/contracts";
import type { Static } from "typebox";

import { t, type StringKey } from "./strings.ts";

type ViewBody = Static<typeof PublicStorefrontView>;
type StorefrontBody = Static<typeof PublicStorefront>;
type ReviewPageBody = Static<typeof PublicReviewPage>;
type ReviewBody = ReviewPageBody["items"][number];
type SummaryBody = Static<typeof RatingSummary>;

/** The contract's id pattern (packages/contracts/src/common.ts ID_PATTERN; src/storefront.test.ts
 * checks they agree). A `public_id` outside it is never sent to the API. */
const PUBLIC_ID = /^[A-Za-z0-9_-]{1,64}$/u;

export const isPublicId = (value: string): boolean => PUBLIC_ID.test(value);

export const STANDINGS = ["verified", "restricted", "closed"] as const;
export type Standing = (typeof STANDINGS)[number];

export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type Day = (typeof DAYS)[number];

export interface Period {
  readonly day: Day;
  readonly opens: string;
  readonly closes: string;
}

export interface Photo {
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

export interface Storefront {
  readonly name: string;
  /** The merchant's business name, only where it isn't the branch's own name. */
  readonly businessName: string | null;
  readonly zone: string;
  readonly locality: string;
  readonly address: string | null;
  readonly landmark: string | null;
  readonly hours: readonly Period[];
  readonly photos: readonly Photo[];
  readonly standing: Standing;
  readonly serverTime: string;
}

/** The five ratings, kept apart (spec §20), in W03's order (F12). */
export const RATINGS = ["price_compliance", "accuracy", "availability", "service", "collection"] as const;
export type RatingKey = (typeof RATINGS)[number];
type Ratings = Readonly<Record<RatingKey, number>>;

export interface Review {
  readonly ratings: Ratings;
  readonly text: string | null;
  /** "2026-11": the purchase's month, never its day (FQ44). */
  readonly month: string;
  readonly response: string | null;
}

export interface Reviews {
  /** Visible reviews, all pages. */
  readonly count: number;
  /** Each rating's average, to one decimal; null with no review. */
  readonly averages: Ratings | null;
  /** The first page, newest first. */
  readonly items: readonly Review[];
  /** Whether older reviews remain beyond this page. */
  readonly more: boolean;
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;

type Fields = Readonly<Record<string, unknown>>;

const record = (value: unknown): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;

/** A field of the answer, by the name its contract type gives it (each call names the type with
 * `satisfies` or a typed key, so a field renamed there fails typecheck here). */
function field(from: Fields, key: string): unknown {
  return Object.hasOwn(from, key) ? from[key] : undefined;
}

const words = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

const refName = (value: unknown): string | null => {
  const ref = record(value);
  return ref === null ? null : words(field(ref, "name"));
};

const isDay = (value: unknown): value is Day =>
  typeof value === "string" && (DAYS as readonly string[]).includes(value);

function periodOf(value: unknown): Period | null {
  const one = record(value);
  if (one === null) return null;
  const { day, opens, closes } = one;
  if (!isDay(day) || typeof opens !== "string" || typeof closes !== "string") return null;
  if (!TIME.test(opens) || !TIME.test(closes) || closes <= opens) return null;
  return { day, opens, closes };
}

const isSize = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;

/** A photo at the storage prefix the site's CSP allows (src/headers.ts), and nowhere else. The
 * address is checked and kept as the browser will ask for it, its "." and ".." segments resolved,
 * since that is what the CSP checks; the prefix starts "https://" (src/config.ts storagePrefix). */
function photoOf(value: unknown, storage: string | null): Photo | null {
  const one = record(value);
  if (one === null || storage === null) return null;
  const { url, width, height } = one;
  if (typeof url !== "string" || !isSize(width) || !isSize(height)) return null;
  let href: string;
  try {
    href = new URL(url).href;
  } catch {
    return null;
  }
  return href.startsWith(storage) ? { url: href, width, height } : null;
}

const isStanding = (value: unknown): value is Standing =>
  typeof value === "string" && (STANDINGS as readonly string[]).includes(value);

/** The storefront's model from `getPublicStorefront`'s answer, or null when the answer breaks the
 * contract where the page needs it. A photo that breaks it is left out, the others shown; a period
 * that breaks it leaves the whole week unsaid ("Horaires non renseignés."), so no open day ever
 * reads as closed. */
export function pickedStorefront(answer: unknown, storage: string | null): Storefront | null {
  const view = record(answer);
  if (view === null) return null;
  const storefront = record(field(view, "storefront" satisfies keyof ViewBody));
  const serverTime = field(view, "server_time" satisfies keyof ViewBody);
  if (storefront === null || typeof serverTime !== "string" || !INSTANT.test(serverTime)) return null;
  const read = (key: Extract<keyof StorefrontBody, string>) => field(storefront, key);
  const name = words(read("name"));
  const zone = refName(read("zone"));
  const locality = refName(read("locality"));
  const standing = read("standing");
  const hours = read("hours");
  const photos = read("photos");
  if (name === null || zone === null || locality === null || !isStanding(standing)) return null;
  if (!Array.isArray(hours) || !Array.isArray(photos)) return null;
  const business = words(read("business_name"));
  const periods = hours.map(periodOf);
  return {
    name,
    businessName: business === null || business === name ? null : business,
    zone,
    locality,
    address: words(read("address")),
    landmark: words(read("landmark")),
    hours: periods.every((one): one is Period => one !== null) ? periods : [],
    photos: photos.map((one) => photoOf(one, storage)).filter((one): one is Photo => one !== null),
    standing,
    serverTime,
  };
}

const isRating = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;

function ratingsOf(from: Fields, check: (value: unknown) => value is number): Ratings | null {
  const ratings: Partial<Record<RatingKey, number>> = {};
  for (const key of RATINGS) {
    const value = field(from, key);
    if (!check(value)) return null;
    ratings[key] = value;
  }
  return ratings as Ratings;
}

function reviewOf(value: unknown): Review | null {
  const one = record(value);
  if (one === null) return null;
  const read = (key: Extract<keyof ReviewBody, string>) => field(one, key);
  const ratings = ratingsOf(one, isRating);
  const month = read("purchase_month");
  if (ratings === null || typeof month !== "string" || !MONTH.test(month)) return null;
  const response = record(read("response"));
  return {
    ratings,
    text: words(read("text")),
    month,
    response: response === null ? null : words(field(response, "text")),
  };
}

const isAverage = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 5;

/** The reviews' model from `listStorefrontReviews`' first page, or null when the answer breaks the
 * contract, even in one review. No field of a review beyond FQ44's is read. */
export function pickedReviews(answer: unknown): Reviews | null {
  const page = record(answer);
  if (page === null) return null;
  const summary = record(field(page, "summary" satisfies keyof ReviewPageBody));
  const items = field(page, "items" satisfies keyof ReviewPageBody);
  if (summary === null || !Array.isArray(items)) return null;
  const count = field(summary, "reviews" satisfies keyof SummaryBody);
  if (!Number.isInteger(count) || (count as number) < 0) return null;
  const next = field(page, "next_cursor" satisfies keyof ReviewPageBody);
  const reviews = items.map(reviewOf);
  // A review left out would make the count, or "Aucun avis pour le moment", say something false,
  // and an unfavourable review never disappears (spec §20): one that breaks the contract, or a page
  // that disagrees with its own count, makes the reviews unavailable instead.
  if (!reviews.every((one): one is Review => one !== null)) return null;
  if (reviews.length > (count as number) || (reviews.length === 0 && count !== 0)) return null;
  return {
    count: count as number,
    averages: count === 0 ? null : ratingsOf(summary, isAverage),
    items: reviews,
    more: typeof next === "string" && next !== "",
  };
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "8 h" on the hour, "08:30" otherwise (FQ29), from the contract's "HH:MM". */
export function timeWords(time: string): string {
  const [hours = "", minutes = ""] = time.split(":");
  return minutes === "00" ? t("storefront.hour", { hour: Number(hours) }) : `${hours}:${minutes}`;
}

const dayWords = (day: Day) => t(`storefront.days.${day}` as StringKey);

export interface HoursLine {
  readonly text: string;
  readonly closed: boolean;
}

const dayPeriods = (hours: readonly Period[], day: Day) =>
  hours
    .filter((one) => one.day === day)
    .sort((a, b) => a.opens.localeCompare(b.opens))
    .map((one) => t("storefront.period", { opens: timeWords(one.opens), closes: timeWords(one.closes) }))
    .join(", ");

/** The week as F12 writes it: consecutive days with the same periods in one line, "Lundi–samedi ·
 * 8 h–18 h", "Dimanche · fermé" (the app's `hoursLines`, apps/mobile/src/pro/hours.ts, with its
 * words). No hours at all: no line. */
export function hoursLines(hours: readonly Period[]): HoursLine[] {
  if (hours.length === 0) return [];
  const runs: { days: Day[]; periods: string }[] = [];
  for (const day of DAYS) {
    const periods = dayPeriods(hours, day);
    const last = runs.at(-1);
    if (last && last.periods === periods) last.days.push(day);
    else runs.push({ days: [day], periods });
  }
  return runs.map(({ days, periods }) => {
    const first = days[0] ?? "monday";
    const last = days.at(-1) ?? first;
    const span = capitalized(
      first === last ? dayWords(first) : t("storefront.daysRange", { from: dayWords(first), to: dayWords(last) }),
    );
    if (periods === "") return { text: t("storefront.hoursClosedRun", { days: span }), closed: true };
    return { text: t("storefront.hoursRun", { days: span, periods }), closed: false };
  });
}

/** "Novembre 2026", from the contract's "2026-11" (FQ44). */
export function monthWords(month: string): string {
  const [year = "", number = ""] = month.split("-");
  return t("storefront.month", { month: t(`storefront.months.m${number}` as StringKey), year });
}

/** "4 / 5", a rating as given. */
export const ratingWords = (rating: number): string => t("storefront.rating", { value: String(rating) });

/** "4,6 / 5", an average to one decimal, with the French decimal comma; "4 / 5"
 * where the decimal the API rounded to is a zero (F44). */
export const averageWords = (average: number): string =>
  t("storefront.rating", { value: average.toFixed(1).replace(/\.0$/u, "").replace(".", ",") });
