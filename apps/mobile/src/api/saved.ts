// What a buyer keeps and what they saved (Stage 3, slice 9; B26, B27; spec §20; T45;
// docs/plans/stage-3-favourites-savings.md), for the signed-in buyer alone and in memory only
// (src/api/keys.ts): a favourite holds nothing and asks no shop anything (A12), and a saving is proved by the
// server against a dated price, never by the app and never against a budget. A field the server adds later
// stays out of the app (T9): what's kept is listed here.
import { commandHeaders } from "./commands.ts";
import { dayPack, type DayPack } from "./daily.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import { photoUrl } from "./shops.ts";
import {
  isFavouritePage,
  isFavouriteResult,
  isSavings,
  type FavouritePageBody,
  type FavouriteResultBody,
  type SavingsBody,
} from "./shapes.ts";

/** What a page can keep: a pack of Le Prix du Jour, or a shop by its public page's id. */
export type Keepable = { type: "pack" | "shop"; id: string };
/** One name for it, whichever it is. */
export const nameOf = ({ type, id }: Keepable) => `${type}-${id}`;

export type Favourite = Keepable & {
  /** The favourite's own id, to remove it; null once removed here, until the list is read again. */
  keptAs: string | null;
} & (
    | { type: "pack"; pack: DayPack; followed: boolean }
    /** A shop followed (ADR-100): `photo`, the first its page shows, in its smallest copy. */
    | {
        type: "shop";
        name: string;
        zone: string;
        closed: boolean;
        photo: string | null;
        categories: { id: string; name: string }[];
      }
  );
/** One as the server has just said it's kept. */
export type Kept = Favourite & { keptAs: string };
export type Favourites = { items: Favourite[]; serverTime: string };

const favourite = (body: FavouritePageBody["items"][number]): Kept =>
  body.type === "pack"
    ? {
        type: "pack",
        id: body.variant.id,
        keptAs: body.id,
        pack: dayPack(body),
        followed: body.followed,
      }
    : {
        type: "shop",
        id: body.shop.public_id,
        keptAs: body.id,
        name: body.shop.name,
        zone: body.shop.zone.name,
        closed: body.standing === "closed",
        photo: photoUrl(body.photo),
        categories: (body.categories ?? []).map(({ id, name }) => ({ id, name })),
      };

const page = (send: Send, query: Record<string, string | number>): Promise<Fetched<FavouritePageBody>> =>
  fetched(send, { method: "GET", path: "/v1/me/favourites", query }, isFavouritePage);

/** The most pages read in one go: a few dozen packs are followed, and a buyer keeps a few shops. */
const MOST_PAGES = 5;

/** `GET /v1/me/favourites`: all of them, the last kept first. */
export const favouritesQuery = (send: Send) => async (): Promise<Fetched<Favourites>> => {
  const items = new Map<string, Favourite>();
  let last: Fetched<FavouritePageBody> | null = null;
  let cursor: string | undefined;
  for (let read = 0; read < MOST_PAGES; read += 1) {
    last = await page(send, { limit: 100, ...(cursor ? { cursor } : {}) });
    for (const one of last.data.items) if (!items.has(one.id)) items.set(one.id, favourite(one));
    cursor = last.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  return { data: { items: [...items.values()], serverTime: last.data.server_time }, at: last.at };
};

/** Whether the buyer keeps a product (Moi's « Favoris »): the shops they follow are in « Mes boutiques ». */
export const anyFavouriteQuery = (send: Send) => async (): Promise<Fetched<boolean>> => {
  const { data, at } = await page(send, { type: "pack", limit: 1 });
  return { data: data.items.some(({ type }) => type === "pack"), at };
};

/** The favourite a pack or a shop is kept as; null when it isn't (B11, B31). */
export const keptQuery =
  (send: Send, { type, id }: Keepable) =>
  async (): Promise<Fetched<Kept | null>> => {
    const { data, at } = await page(send, { [type === "pack" ? "variant_id" : "public_id"]: id, limit: 1 });
    const one = data.items.map(favourite).find((item) => item.type === type && item.id === id);
    return { data: one ?? null, at };
  };

/** `POST /v1/me/favourites`: once, under one key for every retry (T54); as it's kept. */
export async function saveFavourite(send: Send, key: string, { type, id }: Keepable): Promise<Kept> {
  const { data }: Fetched<FavouriteResultBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/me/favourites",
      headers: commandHeaders(key),
      body: type === "pack" ? { type, variant_id: id } : { type, public_id: id },
    },
    isFavouriteResult,
  );
  const kept = favourite(data.favourite);
  if (kept.type !== type || kept.id !== id) throw new FailureError({ kind: "unavailable" });
  return kept;
}

/** `DELETE /v1/me/favourites/{favourite_id}`; false when that one is there no more: taken off on another phone,
 * where it may have been kept again since, under another id (T7). */
export async function removeFavourite(send: Send, favouriteId: string): Promise<boolean> {
  try {
    await fetched(
      send,
      { method: "DELETE", path: "/v1/me/favourites/{favourite_id}", params: { favourite_id: favouriteId } },
      (body): body is null => body === null,
    );
    return true;
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return false;
    throw error;
  }
}

/** A purchase collected, and what it proves was saved. */
export type Saving = {
  id: string;
  entry: BuyerEntry;
  quantity: number;
  shop: string;
  zone: string;
  /** When it was collected, fees included: what comes back later never lowers it (T45). */
  paid: number;
  collectedAt: string;
  /** What was given back to them since (A13); null for most. */
  givenBack: number | null;
  /** Bought in a Plan d'offre paid with the simulated partner's money (T44). */
  simulated: boolean;
  /** The lowest price that counted at another shop when they reserved, for the same quantity (FQ109); null
   * without one: the purchase stays out of the total. */
  reference: { shop: string; zone: string; each: number; total: number; confirmedAt: string; saved: number } | null;
};
export type Savings = { total: number; items: Saving[]; serverTime: string };

const saving = (body: SavingsBody["items"][number]): Saving => ({
  id: body.purchase_id,
  entry: buyerVariant(body.product.variant),
  quantity: body.quantity,
  shop: body.branch.name,
  zone: body.branch.zone.name,
  paid: body.paid_xof,
  collectedAt: body.collected_at,
  givenBack: body.refunded_xof ?? null,
  simulated: body.simulated === true,
  reference:
    body.reference && body.saved_xof !== undefined
      ? {
          shop: body.reference.shop.name,
          zone: body.reference.shop.zone.name,
          each: body.reference.amount_xof,
          total: body.reference.total_xof,
          confirmedAt: body.reference.confirmed_at,
          saved: body.saved_xof,
        }
      : null,
});

const savingsPage = (send: Send, query: Record<string, string | number>): Promise<Fetched<SavingsBody>> =>
  fetched(send, { method: "GET", path: "/v1/me/savings", query }, isSavings);

/** `GET /v1/me/savings`: the total over every purchase, then each, the last collected first. */
export const savingsQuery = (send: Send) => async (): Promise<Fetched<Savings>> => {
  const items = new Map<string, Saving>();
  let last: Fetched<SavingsBody> | null = null;
  let cursor: string | undefined;
  for (let read = 0; read < MOST_PAGES; read += 1) {
    last = await savingsPage(send, { limit: 100, ...(cursor ? { cursor } : {}) });
    for (const one of last.data.items) if (!items.has(one.purchase_id)) items.set(one.purchase_id, saving(one));
    cursor = last.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  const { total_xof: total, server_time: serverTime } = last.data;
  return { data: { total, items: [...items.values()], serverTime }, at: last.at };
};

/** The total proved, for Moi's line; null before any purchase. */
export const savedTotalQuery = (send: Send) => async (): Promise<Fetched<number | null>> => {
  const { data, at } = await savingsPage(send, { limit: 1 });
  return { data: data.items.length > 0 ? data.total_xof : null, at };
};
