// W03's model (spec §21; ux §21, W03; FQ42, FQ44; T9, T16): the fields the public storefront shows,
// picked one by one from the API's answers and checked, so that a field the contract adds later never
// reaches the page unread, and an answer that breaks the contract shows "Service indisponible" (or
// "Avis indisponibles") rather than half a page that says something false. Nothing here is an id:
// not the branch's, a review's or a category's.
import type {
  CatalogImage,
  CatalogImageSize,
  CatalogVariantSummary,
  Pack,
  PublicReviewPage,
  PublicStorefront,
  PublicStorefrontView,
  RatingSummary,
  StorefrontPrice,
} from "@monbro/contracts";
import { quoteIsCurrent } from "@monbro/domain/time";
import type { Static } from "typebox";

import { t, type StringKey } from "./strings.ts";

type ViewBody = Static<typeof PublicStorefrontView>;
type StorefrontBody = Static<typeof PublicStorefront>;
type ReviewPageBody = Static<typeof PublicReviewPage>;
type ReviewBody = ReviewPageBody["items"][number];
type SummaryBody = Static<typeof RatingSummary>;
type PriceBody = Static<typeof StorefrontPrice>;
type VariantBody = Static<typeof CatalogVariantSummary>;
type PackBody = Static<typeof Pack>;
type PackUnit = NonNullable<PackBody["size"]>["unit"];
type ImageBody = Static<typeof CatalogImage>;
type ImageSizeBody = Static<typeof CatalogImageSize>;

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

/** A price's catalog photograph, approved in Studio (T71): the product, never the shop's own item. */
export interface ProductPhoto {
  readonly url: string;
  /** A square's side, in pixels. */
  readonly side: number;
  readonly alt: string;
  readonly kind: ProductPhotoKind;
}

export const PRODUCT_PHOTO_KINDS = ["exact", "representative"] as const;
export type ProductPhotoKind = (typeof PRODUCT_PHOTO_KINDS)[number];

/** A retail price of this shop's, current at the read (T2): the exact product and pack, the amount
 * for one pack, and when the shop confirmed it. */
export interface Price {
  /** "Riz parfumé Marque du Marché · sac de 25 kg": the catalog's title. */
  readonly title: string;
  /** "sac de 25 kg", where the title doesn't state it: a price always says its exact pack (T4). */
  readonly pack: string | null;
  readonly amountXof: number;
  readonly confirmedAt: string;
  readonly photo: ProductPhoto | null;
}

export interface Prices {
  /** In the API's order, the latest confirmed first. */
  readonly items: readonly Price[];
  /** Whether the shop has more current prices than the hundred the API sends. */
  readonly more: boolean;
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
  /** Null when they can't be read, which is never said as "Aucun prix récent". */
  readonly prices: Prices | null;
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

const INSTANT = /^((?!00)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/u;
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

/** An instant as the contract writes one, that the calendar has: `Date.parse` alone reads 31 November
 * as 1 December, and 24:00 as the next day. The years before 100, which JavaScript's dates can't tell
 * from the 1900s, aren't one. */
function isInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const [, seconds, fraction = ""] = INSTANT.exec(value) ?? [];
  const at = Date.parse(value);
  return (
    seconds !== undefined &&
    !Number.isNaN(at) &&
    new Date(at).toISOString() === `${seconds}.${fraction.padEnd(3, "0")}Z`
  );
}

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

/** An image's address at the storage prefix the site's CSP allows (src/headers.ts), and nowhere
 * else. It's checked and kept as the browser will ask for it, its "." and ".." segments resolved,
 * since that is what the CSP checks; the prefix starts "https://" (src/config.ts storagePrefix). */
function storedUrl(value: unknown, storage: string | null): string | null {
  if (typeof value !== "string" || storage === null) return null;
  let href: string;
  try {
    href = new URL(value).href;
  } catch {
    return null;
  }
  return href.startsWith(storage) ? href : null;
}

function photoOf(value: unknown, storage: string | null): Photo | null {
  const one = record(value);
  if (one === null) return null;
  const { width, height } = one;
  const url = storedUrl(one["url"], storage);
  return url === null || !isSize(width) || !isSize(height) ? null : { url, width, height };
}

const isPhotoKind = (value: unknown): value is ProductPhotoKind =>
  typeof value === "string" && (PRODUCT_PHOTO_KINDS as readonly string[]).includes(value);

/** A variant's approved photograph in its smallest size, all that a price's place needs, from the
 * public copies alone (cat §4.2); null, so « Pas de photo », for none and for one whose kind or address
 * the page can't trust (T71). */
function productPhotoOf(value: unknown, storage: string | null): ProductPhoto | null {
  const image = record(value);
  if (image === null) return null;
  const read = (key: Extract<keyof ImageBody, string>) => field(image, key);
  const kind = read("kind");
  const sizes = read("sizes");
  if (!isPhotoKind(kind) || !Array.isArray(sizes)) return null;
  const smallest = record(sizes[0]);
  if (smallest === null) return null;
  const publicCopies = storage === null ? null : `${storage}public/`;
  const url = storedUrl(field(smallest, "url" satisfies keyof ImageSizeBody), publicCopies);
  const side = field(smallest, "width" satisfies keyof ImageSizeBody);
  return url === null || !isSize(side) ? null : { url, side, alt: words(read("alt_text")) ?? "", kind };
}

/** The units as the catalog's titles write them ("Huile végétale · 5 L"). */
const UNITS: Readonly<Record<PackUnit, string>> = { g: "g", kg: "kg", ml: "mL", l: "L" };
const isUnit = (value: unknown): value is PackUnit => typeof value === "string" && Object.hasOwn(UNITS, value);

const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });

/** A pack as Studio writes it (apps/studio/src/catalog.ts `packText`): "sac de 25 kg", "carton de
 * 12 × 1,5 L", "12 unités"; "" for a single item with nothing more to say, null for a pack that breaks
 * the contract. */
function packWords(value: unknown): string | null {
  const pack = record(value);
  if (pack === null) return null;
  const read = (key: Extract<keyof PackBody, string>) => field(pack, key);
  const count = read("count");
  if (!isSize(count)) return null;
  let inner = count > 1 ? t("storefront.pack.units", { count }) : "";
  if (read("size") !== undefined) {
    const { value: amount, unit } = record(read("size")) ?? {};
    if (typeof amount !== "number" || !(amount > 0) || !isUnit(unit)) return null;
    const size = `${NUMBER.format(amount)}\u00A0${UNITS[unit]}`;
    inner = count > 1 ? `${String(count)}\u00A0×\u00A0${size}` : size;
  }
  const container = words(read("container"));
  if (container === null) return inner;
  return inner === "" ? container : t("storefront.pack.inContainer", { container, inner });
}

/** Whether a title states a pack: one of its parts, between its « · », is the pack's own words,
 * whatever their spaces and capitals. Anything less exact ("25 L" holds "5 L") doesn't count. */
function states(title: string, pack: string): boolean {
  const plain = (text: string) => text.replace(/\s+/gu, " ").trim().toLowerCase();
  return pack === "" || title.split("·").some((part) => plain(part) === plain(pack));
}

function priceOf(value: unknown, storage: string | null): Price | null {
  const one = record(value);
  if (one === null) return null;
  const read = (key: Extract<keyof PriceBody, string>) => field(one, key);
  const variant = record(read("variant"));
  if (variant === null) return null;
  const title = words(field(variant, "title" satisfies keyof VariantBody));
  const pack = packWords(field(variant, "pack" satisfies keyof VariantBody));
  const amountXof = read("amount_xof");
  const confirmedAt = read("confirmed_at");
  if (title === null || pack === null) return null;
  if (!Number.isSafeInteger(amountXof) || (amountXof as number) < 1) return null;
  if (!isInstant(confirmedAt)) return null;
  const photo = productPhotoOf(field(variant, "image" satisfies keyof VariantBody), storage);
  return { title, pack: states(title, pack) ? null : pack, amountXof: amountXof as number, confirmedAt, photo };
}

/** A contract instant in the domain's whole epoch microseconds. */
const microseconds = (instant: string): bigint => BigInt(Date.parse(instant)) * 1000n;

/** The most the API sends (the contract's `maxItems`; src/storefront.test.ts checks they agree). */
export const MOST_PRICES = 100;

/** The shop's prices that count at the server's time of the read (T1, T2), or null when the answer
 * breaks the contract, even in one price: a price left out for that would leave the shop without it,
 * or say "Aucun prix récent" of a shop that has one. The API sends only current ones; the page checks
 * again and leaves out one whose 24 hours have passed. One confirmed after the server's time of the
 * read is a broken answer. An API that doesn't serve prices yet has none to show: once it does, both
 * fields absent is a broken answer too (docs/plans/stage-3-web-public-prices.md section 6). */
function pickedPrices(view: Fields, serverTime: string, storage: string | null): Prices | null {
  const sent = field(view, "prices" satisfies keyof ViewBody);
  const count = field(view, "price_count" satisfies keyof ViewBody);
  if (sent === undefined && count === undefined) return { items: [], more: false };
  if (!Array.isArray(sent) || !Number.isInteger(count)) return null;
  // As many as there are, or the first hundred of them.
  if (sent.length !== Math.min(count as number, MOST_PRICES)) return null;
  const prices = sent.map((one) => priceOf(one, storage));
  if (!prices.every((one): one is Price => one !== null)) return null;
  const now = { epochMicroseconds: microseconds(serverTime) };
  if (prices.some((one) => microseconds(one.confirmedAt) > now.epochMicroseconds)) return null;
  const items = prices.filter((one) => quoteIsCurrent(microseconds(one.confirmedAt), now));
  return { items, more: (count as number) > prices.length };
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
    prices: pickedPrices(view, serverTime, storage),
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

/** A product's title as the page writes it: a number and its unit never part at a line's end ("sac de
 * 25 kg", ux §22), whatever space the catalog's title has. */
export const titleWords = (title: string): string => title.replace(/(\d) (?=\p{L}{1,3}(?!\p{L}))/gu, "$1\u00A0");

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
