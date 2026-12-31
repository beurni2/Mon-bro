// W03's model (spec §21; ux §21, W03; FQ42, FQ44; T9, T16): the fields the public storefront shows,
// picked one by one from the API's answers and checked, so that a field the contract adds later never
// reaches the page unread, and an answer that breaks the contract shows "Service indisponible" (or
// "Avis indisponibles") rather than half a page that says something false. The one id here is each
// plan's public one, for the way to its page: not the branch's, a review's, a product's or a category's.
import type {
  CatalogVariantSummary,
  PublicReviewPage,
  PublicStorefront,
  PublicStorefrontView,
  RatingSummary,
  ShopDetails,
  ShopPrice,
  StorefrontProduct,
} from "@monbro/contracts";
import { quoteIsCurrent } from "@monbro/domain/time";
import type { Static } from "typebox";

import {
  field,
  isInstant,
  isPublicId,
  isSize,
  microseconds,
  record,
  refName,
  storedUrl,
  words,
  type Fields,
} from "./answer.ts";
import { pickedShopPlan, type ShopPlan } from "./plan.ts";
import { packWords, productPhotoOf, states, type ProductPhoto } from "./product.ts";
import { t, type StringKey } from "./strings.ts";

type ViewBody = Static<typeof PublicStorefrontView>;
type StorefrontBody = Static<typeof PublicStorefront>;
type ReviewPageBody = Static<typeof PublicReviewPage>;
type ReviewBody = ReviewPageBody["items"][number];
type SummaryBody = Static<typeof RatingSummary>;
type ProductBody = Static<typeof StorefrontProduct>;
type PriceBody = Static<typeof ShopPrice>;
type DetailsBody = Static<typeof ShopDetails>;
type VariantBody = Static<typeof CatalogVariantSummary>;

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
  /** The same photo whole, at most 640 pixels a side, once the worker has made it (T52). Null for a photo more
   * upright than 3:4: its small copy, under 480 pixels wide, would be blurred across a phone. */
  readonly smallUrl: string | null;
  readonly width: number;
  readonly height: number;
}

/** A product the shop has now (ADR-099): its exact pack, and its price while it counts (T2). */
export interface Product {
  /** "Riz parfumé Marque du Marché · sac de 25 kg": the catalog's title. */
  readonly title: string;
  /** "sac de 25 kg", where the title doesn't state it: a price always says its exact pack (T4). */
  readonly pack: string | null;
  readonly photo: ProductPhoto | null;
  /** The amount for one pack, and when the shop confirmed it; null when it hasn't in the last 24 hours. */
  readonly price: { readonly amountXof: number; readonly confirmedAt: string } | null;
}

export interface Products {
  /** In the API's order: those it sent with a price, then the others. */
  readonly items: readonly Product[];
  /** Whether the shop has more than the hundred the API sends. */
  readonly more: boolean;
}

/** What the shop says of itself (ADR-101): its own words, a recording, or both. */
export interface Presentation {
  readonly note: string | null;
  /** The recording's length, and the id its sound is asked for by (`getShopRecording`): the page never shows it. */
  readonly voice: { readonly id: string; readonly seconds: number } | null;
}

export interface Storefront {
  readonly name: string;
  /** What its merchant sells, by the catalog's names, in their order: "Alimentation". */
  readonly kinds: readonly string[];
  readonly zone: string;
  readonly locality: string;
  readonly address: string | null;
  readonly landmark: string | null;
  readonly hours: readonly Period[];
  readonly photos: readonly Photo[];
  readonly standing: Standing;
  /** Null when the shop says nothing of itself, and for a closed one. */
  readonly presentation: Presentation | null;
  /** Null when they can't be read, which the page says, never that there are none. */
  readonly products: Products | null;
  /** Its Plans d'offre open or about to open; null when they can't be read; "unsaid" while the API leaves
   * them out of its answer. */
  readonly plans: readonly ShopPlan[] | null | "unsaid";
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

const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;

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

function photoOf(value: unknown, storage: string | null): Photo | null {
  const one = record(value);
  if (one === null) return null;
  const { width, height } = one;
  const url = storedUrl(one["url"], storage);
  if (url === null || !isSize(width) || !isSize(height)) return null;
  const smallUrl = width * 4 >= height * 3 ? storedUrl(one["small_url"], storage) : null;
  return { url, smallUrl, width, height };
}

/** The contract's recording: 1 to 30 seconds. */
const VOICE_MAX = 30;

/** What the shop says, or null when it says nothing the page can show: it promises nothing a buyer would miss, so
 * unlike a price it's left out without a word. */
function presentationOf(value: unknown): Presentation | null {
  const one = record(value);
  if (one === null) return null;
  const read = (key: Extract<keyof DetailsBody, string>) => field(one, key);
  const id = read("id");
  const seconds = field(record(read("voice")) ?? {}, "seconds");
  const timed = Number.isInteger(seconds) && (seconds as number) >= 1 && (seconds as number) <= VOICE_MAX;
  const voice = typeof id === "string" && isPublicId(id) && timed ? { id, seconds: seconds as number } : null;
  const note = words(read("note"));
  return note === null && voice === null ? null : { note, voice };
}

function priceOf(value: unknown): Product["price"] {
  const one = record(value);
  if (one === null) return null;
  const read = (key: Extract<keyof PriceBody, string>) => field(one, key);
  const amountXof = read("amount_xof");
  const confirmedAt = read("confirmed_at");
  if (!Number.isSafeInteger(amountXof) || (amountXof as number) < 1 || !isInstant(confirmedAt)) return null;
  return { amountXof: amountXof as number, confirmedAt };
}

/** Null for one that breaks the contract, its price included. */
function productOf(value: unknown, storage: string | null): Product | null {
  const one = record(value);
  if (one === null) return null;
  const read = (key: Extract<keyof ProductBody, string>) => field(one, key);
  const variant = record(read("variant"));
  if (variant === null) return null;
  const title = words(field(variant, "title" satisfies keyof VariantBody));
  const pack = packWords(field(variant, "pack" satisfies keyof VariantBody));
  const price = priceOf(read("price"));
  if (title === null || pack === null || (price === null && read("price") !== undefined)) return null;
  const photo = productPhotoOf(field(variant, "image" satisfies keyof VariantBody), storage, TILE);
  return { title, pack: states(title, pack) ? null : pack, photo, price };
}

/** How wide a product's photo is asked for, in pixels: two to a row on a phone; and on a sharper screen, or alone. */
const TILE = { least: 320, sharper: 640 };

/** The most the API sends (the contract's `maxItems`; src/storefront.test.ts checks they agree). */
export const MOST_PRODUCTS = 100;

/** What the shop has, or null when the answer breaks the contract, even in one product: left out for that, the shop
 * would be without it and nobody told. The API sends only prices that count; the page checks again at the server's time of the read (T1,
 * T2), and shows a product whose price's 24 hours have passed without any. A price confirmed after that time is a
 * broken answer, and so is one without the products: the API always sends them, none included. */
function pickedProducts(view: Fields, serverTime: string, storage: string | null): Products | null {
  const sent = field(view, "products" satisfies keyof ViewBody);
  const count = field(view, "product_count" satisfies keyof ViewBody);
  if (!Array.isArray(sent) || !Number.isInteger(count)) return null;
  // As many as there are, or the first hundred of them.
  if (sent.length !== Math.min(count as number, MOST_PRODUCTS)) return null;
  const products = sent.map((product) => productOf(product, storage));
  if (!products.every((product): product is Product => product !== null)) return null;
  const now = { epochMicroseconds: microseconds(serverTime) };
  const confirmed = ({ price }: Product) => (price === null ? null : microseconds(price.confirmedAt));
  if (products.some((product) => (confirmed(product) ?? 0n) > now.epochMicroseconds)) return null;
  const items = products.map((product) => {
    const at = confirmed(product);
    return at === null || quoteIsCurrent(at, now) ? product : { ...product, price: null };
  });
  return { items, more: (count as number) > products.length };
}

/** The shop's plans in the API's order, or null when the answer breaks the contract, even in one plan. One
 * whose end has come by the server's time of the read is left out (T1). */
function pickedPlans(view: Fields, serverTime: string, storage: string | null): Storefront["plans"] {
  const sent = field(view, "campaigns" satisfies keyof ViewBody);
  if (sent === undefined) return "unsaid";
  if (!Array.isArray(sent)) return null;
  const plans = sent.map((plan) => pickedShopPlan(plan, storage));
  if (!plans.every((one): one is ShopPlan => one !== null)) return null;
  return plans.filter((one) => microseconds(one.closesAt) > microseconds(serverTime));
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
  if (storefront === null || !isInstant(serverTime)) return null;
  const read = (key: Extract<keyof StorefrontBody, string>) => field(storefront, key);
  const name = words(read("name"));
  const kinds = read("categories");
  const zone = refName(read("zone"));
  const locality = refName(read("locality"));
  const standing = read("standing");
  const hours = read("hours");
  const photos = read("photos");
  if (name === null || zone === null || locality === null || !isStanding(standing)) return null;
  if (!Array.isArray(hours) || !Array.isArray(photos)) return null;
  const periods = hours.map(periodOf);
  return {
    name,
    kinds: Array.isArray(kinds) ? kinds.map(refName).filter((kind) => kind !== null) : [],
    zone,
    locality,
    address: words(read("address")),
    landmark: words(read("landmark")),
    hours: periods.every((one): one is Period => one !== null) ? periods : [],
    photos: photos.map((one) => photoOf(one, storage)).filter((one): one is Photo => one !== null),
    standing,
    presentation: standing === "closed" ? null : presentationOf(read("presentation")),
    products: pickedProducts(view, serverTime, storage),
    plans: pickedPlans(view, serverTime, storage),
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

/** The name's first letter, for its circle where the shop has no photo, as in the app. */
export const initialOf = (name: string): string => (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? "").toLocaleUpperCase("fr");

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "8 h" on the hour, "08:30" otherwise (FQ29), from the contract's "HH:MM". */
export function timeWords(time: string): string {
  const [hours = "", minutes = ""] = time.split(":");
  return minutes === "00" ? t("storefront.hour", { hour: Number(hours) }) : `${hours}:${minutes}`;
}

const dayWords = (day: Day) => t(`storefront.days.${day}` as StringKey);

/** The day's last minute, which is how a shop open until midnight is written: a period ends on the day it starts (the
 * contract's OpeningHours; the app's `MIDNIGHT`, apps/mobile/src/pro/words.ts). */
const MIDNIGHT = "23:59";

const closingWords = (closes: string) => (closes === MIDNIGHT ? t("storefront.midnight") : timeWords(closes));

const dayPeriods = (hours: readonly Period[], day: Day) =>
  hours
    .filter((one) => one.day === day)
    .sort((a, b) => a.opens.localeCompare(b.opens))
    .map(({ opens, closes }) =>
      opens === "00:00" && closes === MIDNIGHT
        ? t("storefront.allDay")
        : t("storefront.period", { opens: timeWords(opens), closes: closingWords(closes) }),
    )
    .join(", ");

/** The week as F12 writes it: consecutive days with the same periods in one line, "Lundi–samedi ·
 * 8 h–18 h", "Dimanche · fermé" (the app's `hoursLines`, apps/mobile/src/pro/hours.ts, with its
 * words). No hours at all: no line. */
export function hoursLines(hours: readonly Period[]): string[] {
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
    return periods === ""
      ? t("storefront.hoursClosedRun", { days: span })
      : t("storefront.hoursRun", { days: span, periods });
  });
}

const DAY = 24 * 60;
const WEEK = 7 * DAY;

/** A time of the contract's as the day's minute, and back. */
const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const timeAt = (minute: number) => {
  const two = (value: number) => String(value).padStart(2, "0");
  return timeWords(`${two(Math.floor((minute % DAY) / 60))}:${two(minute % 60)}`);
};

/** The week's hours as minutes from Monday's start, the periods that touch joined: 18 h to midnight, then midnight to
 * 2 h, is one evening. Sunday's last goes on into Monday's first, past the week's end, and a week without a gap has
 * no end. */
function stretchesOf(hours: readonly Period[]): { opens: number; closes: number }[] {
  const joined: { opens: number; closes: number }[] = [];
  const periods = hours.map(({ day, opens, closes }) => {
    const start = DAYS.indexOf(day) * DAY;
    return { opens: start + minuteOf(opens), closes: start + (closes === MIDNIGHT ? DAY : minuteOf(closes)) };
  });
  for (const period of periods.sort((a, b) => a.opens - b.opens)) {
    const last = joined.at(-1);
    if (last !== undefined && period.opens <= last.closes) last.closes = Math.max(last.closes, period.closes);
    else joined.push(period);
  }
  const [first] = joined;
  const last = joined.at(-1);
  if (first?.opens === 0 && last?.closes === WEEK) {
    if (first === last) last.closes = Infinity;
    else {
      last.closes += first.closes;
      joined.shift();
    }
  }
  return joined;
}

/** « Ouverte jusqu’à 18 h », or « Fermée · ouvre lundi à 8 h », at the server's time (T1), which is Ouagadougou's: the
 * hours a shop gave, whatever keeps it from opening that day. Another day's opening names its day, never « demain »
 * (T48). Null without hours. */
export function openWords(hours: readonly Period[], serverTime: string): string | null {
  const today = (new Date(serverTime).getUTCDay() + 6) % 7; // DAYS starts on Monday
  const now = today * DAY + minuteOf(serverTime.slice(11, 16));
  const week = stretchesOf(hours);
  // This week's, then the next one's, which is also where Sunday's night goes on.
  for (const at of [now, now + WEEK]) {
    const open = week.find(({ opens, closes }) => opens <= at && at < closes);
    if (open === undefined) continue;
    if (open.closes - at > DAY) return t("storefront.openAllDay");
    const time = open.closes % DAY === 0 ? t("storefront.midnight") : timeAt(open.closes);
    return t("storefront.openUntil", { time });
  }
  const next = week.find(({ opens }) => opens > now)?.opens ?? (week[0] === undefined ? null : week[0].opens + WEEK);
  if (next === null) return null;
  const days = Math.floor(next / DAY) - today;
  const time = timeAt(next);
  if (days === 0) return t("storefront.opensAt", { time });
  const day = dayWords(DAYS[(today + days) % 7] ?? "monday");
  return days === 7 ? t("storefront.opensNext", { day, time }) : t("storefront.opensOn", { day, time });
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
