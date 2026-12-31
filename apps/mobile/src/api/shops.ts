// The shops of some zones, and what changed at those a buyer follows (ADR-100; docs/plans/stage-6-app-mes-boutiques.md):
// what the server's public projections say, field by field (T9). A shop's card never says how many follow it (T73), and
// nothing says who does (T14).
import { card, type PlanCard } from "./plans.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isShopAudience,
  isShopCard,
  isShopNews,
  isShopNewsPage,
  isStorefrontPage,
  type ShopAudienceBody,
  type ShopNewsPageBody,
  type ShopPriceBody,
  type StorefrontPageBody,
} from "./shapes.ts";

export type ShopCard = {
  /** Its public page's id. */
  id: string;
  name: string;
  zone: string;
  /** It welcomes no buyer for now. */
  closed: boolean;
  /** The first photo its page shows, in its smallest copy. */
  photo: string | null;
  categories: { id: string; name: string }[];
};

/** One of a shop's prices of the day, as its news and its products say it. */
export type NowPrice = { id: string; amount: number; confirmedAt: string; expiresAt: string };

/** Something that changed at a shop followed, with what it is now. */
export type ShopNews = {
  id: string;
  at: string;
  shop: { id: string; name: string; zone: { id: string; name: string } };
  /** How many others of that kind the shop had that day, not listed one by one: on the last listed. */
  more: number;
} & (
  | { kind: "price_drop"; entry: BuyerEntry; before: number; price: NowPrice }
  | { kind: "new_product" | "back_in_stock"; entry: BuyerEntry; available: boolean; price: NowPrice | null }
  | { kind: "new_plan"; plan: PlanCard }
);

/** The shops of the zones asked, a shop with something to sell now first, as the server orders them. */
export type Shops = { items: ShopCard[]; serverTime: string };

/** A photo's address, or none: an image is only ever loaded over HTTPS. */
export const photoUrl = (photo: { small_url?: unknown; url?: unknown } | undefined): string | null =>
  [photo?.small_url, photo?.url].find((url): url is string => typeof url === "string" && url.startsWith("https://")) ??
  null;

export const shopCard = (body: StorefrontPageBody["items"][number]): ShopCard => ({
  id: body.public_id,
  name: body.name,
  zone: body.zone.name,
  closed: body.standing === "closed",
  photo: photoUrl(body.photo),
  categories: body.categories.map(({ id, name }) => ({ id, name })),
});

/** The most pages read in one go: a thousand shops, far more than a city's zones hold in the pilot. */
const MOST_PAGES = 10;

/** `GET /v1/storefronts`: every shop of those zones, so that a search and a kind of shop shorten the list on the phone at
 * once, with no connection too, as Le Prix du Jour's packs do. */
export const shopsQuery = (send: Send, zones: string) => async (): Promise<Fetched<Shops>> => {
  const items = new Map<string, ShopCard>();
  let last: Fetched<StorefrontPageBody> | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    last = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/storefronts",
        query: { zone_id: zones.split(","), limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isStorefrontPage,
    );
    for (const one of last.data.items.filter(isShopCard))
      if (!items.has(one.public_id)) items.set(one.public_id, shopCard(one));
    cursor = last.data.next_cursor;
    if (!cursor) break;
  }
  if (last === null) throw new FailureError({ kind: "unavailable" });
  return { data: { items: [...items.values()], serverTime: last.data.server_time }, at: last.at };
};

export const nowPrice = (body: ShopPriceBody): NowPrice => ({
  id: body.id,
  amount: body.amount_xof,
  confirmedAt: body.confirmed_at,
  expiresAt: body.expires_at,
});

function newsOf(body: ShopNewsPageBody["items"][number]): ShopNews {
  const { shop } = body;
  const about = {
    id: body.id,
    at: body.at,
    shop: { id: shop.public_id, name: shop.name, zone: { id: shop.zone.id, name: shop.zone.name } },
    more: body.more ?? 0,
  };
  if (body.type === "new_plan") return { ...about, kind: body.type, plan: card(body.campaign) };
  const entry = buyerVariant(body.variant);
  if (body.type === "price_drop")
    return { ...about, kind: body.type, entry, before: body.before_xof, price: nowPrice(body.price) };
  return {
    ...about,
    kind: body.type,
    entry,
    available: body.available,
    price: body.price ? nowPrice(body.price) : null,
  };
}

/** What changed lately at the shops followed, the latest first, a page at a time. */
export type ShopNewsPage = { items: ShopNews[]; next: string | null; serverTime: string };

const NEWS_PAGE = 20;

/** `GET /v1/me/shop-news`: the signed-in buyer's alone. */
export const shopNewsQuery = (send: Send, cursor: string | null) => async (): Promise<Fetched<ShopNewsPage>> => {
  const { data, at } = await fetched(
    send,
    { method: "GET", path: "/v1/me/shop-news", query: { limit: NEWS_PAGE, ...(cursor ? { cursor } : {}) } },
    isShopNewsPage,
  );
  const items = data.items.filter(isShopNews).map(newsOf);
  return { data: { items, next: data.next_cursor ?? null, serverTime: data.server_time }, at };
};

/** What a shop reads of its own audience: counts, never who (T9). */
export type ShopAudience = { followers: number; newFollowers: number; visits: number; productViews: number };

/** `GET /v1/branches/{branch_id}/audience`: how many follow the branch, and this month's new followers, visits and products
 * looked at; null from a server that doesn't count them yet, or when the branch isn't one's own any more, which the page's
 * other read says. */
export const audienceQuery = (send: Send, branchId: string) => async (): Promise<Fetched<ShopAudience | null>> => {
  let read: Fetched<ShopAudienceBody>;
  try {
    read = await fetched(
      send,
      { method: "GET", path: "/v1/branches/{branch_id}/audience", params: { branch_id: branchId } },
      isShopAudience,
    );
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
  const { data, at } = read;
  return {
    data: {
      followers: data.followers,
      newFollowers: data.new_followers,
      visits: data.visits,
      productViews: data.product_views,
    },
    at,
  };
};

/** `POST /v1/storefronts/{public_id}/visits`: a shop's page opened, or one of its products there or from its news. It only
 * counts, for the shop's « Mon audience »: never which product, and the server keeps nothing of who; the page never waits
 * for it nor says that it failed. */
export function recordVisit(send: Send, publicId: string, opened: "page" | "product") {
  send({
    method: "POST",
    path: "/v1/storefronts/{public_id}/visits",
    params: { public_id: publicId },
    body: { opened },
  }).catch(() => undefined);
}
