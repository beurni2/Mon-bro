// Le Prix du Jour as a buyer or a guest reads it (Stage 3, slices 4a and 4b; spec §6; cat §9; T19;
// docs/plans/stage-3-app-compare.md, stage-3-elsewhere.md): the packs followed with their lowest price in the
// zones asked (B10; Accueil's first three, B04), and one exact pack's prices there (B11). All are public: no
// name, budget or account goes with them, only the zones: what's typed to find a pack shortens the
// list on the phone. A field the server adds later stays out of the app (T9): what's kept is listed here.
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, withPhotos, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import { shopProductDetails, type ShopDetails } from "./shopDetails.ts";
import {
  isDailyPriceComparison,
  isDailyProductPage,
  type DailyPriceComparisonBody,
  type DailyProductPageBody,
} from "./shapes.ts";

type PriceBody = DailyPriceComparisonBody["prices"][number];

/** A shop's price for the pack, confirmed and in stock (T2, T4). */
export type DayPrice = {
  id: string;
  /** What reserving at it names (T27): the shop confirming it again makes a new one, the amount unchanged. */
  version: number;
  /** Its shop as its public page names it (B31), by that page's id. */
  shop: { publicId: string; name: string; zoneId: string; zone: string };
  amount: number;
  confirmedAt: string;
  /** Its last instant: from then on it doesn't count, whatever was read (T2). */
  expiresAt: string;
  /** Whether the server says one can be reserved at it now (spec §14; FQ111). */
  reservable: boolean;
  /** What the shop tells the buyers about it (ADR-092). */
  details?: ShopDetails;
};

export type DayPack = {
  entry: BuyerEntry;
  /** Shops of those zones with a price that counts, as known until `shopsUntil`: the first of these prices to
   * end, which may not be the lowest (T2). None without a price. */
  shops: number;
  shopsUntil?: string;
  lowest: DayPrice | null;
};
/** `serverTime`: the server's time of the answer (T1). */
export type DayPacks = {
  items: DayPack[];
  serverTime: string;
  /** Whether a search in the buyer's own words, or by voice, would be answered now (T69). */
  words: boolean;
  voice: boolean;
};

export type DayComparison = {
  entry: BuyerEntry;
  /** Whether Le Prix du Jour follows the pack now (cat §9.1). */
  followed: boolean;
  /** The entry this one became, in the catalog (T64). */
  mergedInto: string | null;
  /** As known until `shopsUntil`, those past the first hundred included. */
  shops: number;
  shopsUntil?: string;
  /** The highest price of the shops counted; null without any. */
  highest: number | null;
  /** Cheapest first, then the latest confirmed (spec §6): the first hundred. */
  prices: DayPrice[];
  serverTime: string;
};

export const dayPrice = (price: PriceBody): DayPrice => ({
  id: price.id,
  version: price.version,
  shop: {
    publicId: price.shop.public_id,
    name: price.shop.name,
    zoneId: price.shop.zone.id,
    zone: price.shop.zone.name,
  },
  amount: price.amount_xof,
  confirmedAt: price.confirmed_at,
  expiresAt: price.expires_at,
  reservable: price.reservable,
  ...shopProductDetails(price.details),
});

/** A pack with its lowest price in the buyer's zones: a line of B10, or of Favoris (B26). */
export const dayPack = (
  one: Pick<DailyProductPageBody["items"][number], "variant" | "shops" | "counted_until" | "lowest">,
): DayPack => ({
  entry: buyerVariant(one.variant),
  shops: one.shops,
  ...(one.counted_until === undefined ? {} : { shopsUntil: one.counted_until }),
  lowest: one.lowest ? dayPrice(one.lowest) : null,
});

/** The most zones one list names (the contract's `MOST_ZONES`): above any city's, so a buyer takes as many as they want
 * (ADR-113). */
export const MOST_ZONES = 200;

/** Some zones as a key's part: the same zones in another order are the same read. */
export const zonesKey = (zoneIds: readonly string[]) => [...new Set(zoneIds)].sort().join(",");

/** The most pages of packs read in one go: Studio follows them one by one, a few dozen in the pilot. */
const MOST_PAGES = 10;

/** `GET /v1/daily-prices`: every pack followed, those with a price first, then by title, as the server
 * orders them. All of them, so typing shortens the list on the phone, with no connection too. */
export const dayPacksQuery = (send: Send, zones: string) => async (): Promise<Fetched<DayPacks>> => {
  const packs = new Map<string, DayPack>();
  let last: Fetched<DailyProductPageBody> | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<DailyProductPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/daily-prices",
        query: { zone_id: zones.split(","), limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isDailyProductPage,
    );
    last = answer;
    // A pack whose price came or went between two pages may show twice: once here, as first read.
    for (const one of answer.data.items) if (!packs.has(one.variant.id)) packs.set(one.variant.id, dayPack(one));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  // The last page's time: the list came with it, so its age counts from there (T1).
  const { server_time: serverTime, words_served: words, voice_served: voice } = last.data;
  return { data: { items: [...packs.values()], serverTime, words, voice: words && voice }, at: last.at };
};

export type HomePacks = Pick<DayPacks, "items" | "serverTime">;

/** Accueil's packs (B04): the first three, as the server orders them, those with a price first. */
const HOME_PACKS = 3;
export const homePacksQuery = (send: Send, zones: string) => async (): Promise<Fetched<HomePacks>> => {
  const { data, at } = await fetched(
    send,
    { method: "GET", path: "/v1/daily-prices", query: { zone_id: zones.split(","), limit: HOME_PACKS } },
    isDailyProductPage,
  );
  return { data: { items: data.items.slice(0, HOME_PACKS).map(dayPack), serverTime: data.server_time }, at };
};

/** `GET /v1/daily-prices/{variant_id}`: one exact pack's prices in those zones; null for one that isn't
 * in the catalog (T7). */
export const dayPricesQuery =
  (send: Send, variantId: string, zones: string) => async (): Promise<Fetched<DayComparison | null>> => {
    let answer: Fetched<DailyPriceComparisonBody>;
    try {
      answer = await fetched(
        send,
        {
          method: "GET",
          path: "/v1/daily-prices/{variant_id}",
          params: { variant_id: variantId },
          query: { zone_id: zones.split(",") },
        },
        isDailyPriceComparison,
      );
    } catch (error) {
      if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
      throw error;
    }
    const { data } = answer;
    // Another pack's prices are never shown as this one's (T64).
    if (data.variant.id !== variantId) throw new FailureError({ kind: "unavailable" });
    return {
      data: {
        entry: withPhotos(buyerVariant(data.variant), data.images),
        followed: data.followed,
        mergedInto: data.merged_into?.id ?? null,
        shops: data.shops,
        ...(data.counted_until === undefined ? {} : { shopsUntil: data.counted_until }),
        highest: data.range?.highest_xof ?? null,
        prices: data.prices.map(dayPrice),
        serverTime: data.server_time,
      },
      at: answer.at,
    };
  };
