// A branch's public storefront, read from the server's own public projection (`PublicStorefront`, the
// contract's; T9). The app keeps no list of public fields of its own that could drift from W03's: each
// screen shows what `publicFront` takes of the answer, and the cache keeps it in memory only
// (src/api/keys.ts). Its photos are read for B31 (`shopOf`), and the first for the shop's own page about itself.
// - M20 / Aperçu public (`GET /v1/branches/{id}/storefront-preview`, `StorefrontPreview`): what guests
//   will see of a branch, for whoever holds `manage_branches` there
//   (docs/plans/stage-1-app-pro-storefront.md).
// - B31 · La boutique (`GET /v1/storefronts/{public_id}`, `PublicStorefrontView`): what a buyer reads of
//   a branch, with the merchant's other published branches; and its reviews
//   (`GET /v1/storefronts/{public_id}/reviews`), each from a completed purchase, never naming its
//   buyer (FQ44; docs/plans/stage-2-app-storefront.md).
import type { Failure } from "./failures.ts";
import { keys } from "./keys.ts";
import { card, type PlanCard } from "./plans.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Ratings } from "./receipt.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import { shopDetails, type ShopDetails } from "./shopDetails.ts";
import { nowPrice, type NowPrice } from "./shops.ts";
import {
  isCampaignCard,
  isPublicPhoto,
  isPublicStorefront,
  isShopDetails,
  isStorefrontPreview,
  isStorefrontReviews,
  type PreviewBody,
  type StorefrontBody,
  type StorefrontReviewsBody,
} from "./shapes.ts";

export type Standing = "verified" | "restricted" | "closed";

/** The projection's own fields, nothing added. */
export type PublicFront = {
  public_id: string;
  business_name: string;
  name: string;
  locality: { id: string; name: string };
  zone: { id: string; name: string };
  address: string;
  landmark?: string;
  hours: { day: PreviewBody["storefront"]["hours"][number]["day"]; opens: string; closes: string }[];
  category_ids: string[];
  standing: Standing;
  /** What the shop tells of itself, in its own words. */
  details?: ShopDetails;
};

/** The preview as the screen shows it. `photo`: the shop's first, signed for an hour, so in memory alone (T14). */
export type OwnPreview = { storefront: PublicFront; published: boolean; photo: string | null };

/** The projection, field by field (a whitelist: a field the server adds later never reaches a screen). */
const publicFront = (front: PreviewBody["storefront"]): PublicFront => ({
  public_id: front.public_id,
  business_name: front.business_name,
  name: front.name,
  locality: { id: front.locality.id, name: front.locality.name },
  zone: { id: front.zone.id, name: front.zone.name },
  address: front.address,
  ...(front.landmark === undefined ? {} : { landmark: front.landmark }),
  hours: front.hours.map((period) => ({ day: period.day, opens: period.opens, closes: period.closes })),
  category_ids: [...front.category_ids],
  standing: front.standing,
  // One this version can't read is left out, and the page stays.
  ...shopDetails(isShopDetails(front.presentation) ? front.presentation : undefined),
});

export const ownPreview = (answer: Fetched<PreviewBody>): Fetched<OwnPreview> => ({
  data: {
    storefront: publicFront(answer.data.storefront),
    published: answer.data.published,
    photo: answer.data.storefront.photos.find(isPublicPhoto)?.url ?? null,
  },
  at: answer.at,
});

export const previewKey = (branchId: string) => keys.branch(branchId, "preview");

export const previewQuery = (send: Send, branchId: string) => async (): Promise<Fetched<OwnPreview>> =>
  ownPreview(
    await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/storefront-preview",
        params: { branch_id: branchId },
      },
      isStorefrontPreview,
    ),
  );

/** One of the merchant's other published branches, as « Changer de succursale » lists it. */
export type OtherBranch = { publicId: string; name: string; zone: string; standing: Standing };

/** One of the shop's products (ADR-100), an exact pack with its price of the day, public, confirmed and in stock (T2); null
 * when it has none now. */
export type FrontProduct = { entry: BuyerEntry; price: NowPrice | null };

/** A shop's public photo: the copy its page draws, a small one once the server has made it (T52), and the one that opens. */
export type FrontPhoto = { small: string; large: string };

/** B31's page: the branch's projection, what it sells (its categories, and its products, those with a price of the day
 * first, `productCount` in all), its Plans d'offre that run (the soonest to close first; none before the server gives them), the
 * other branches, and the server's time (T1). */
export type Shop = {
  front: PublicFront;
  /** The branch's public photos, their addresses alone (T14), in the shop's order. */
  photos: FrontPhoto[];
  categories: { id: string; name: string }[];
  products: FrontProduct[];
  productCount: number;
  plans: PlanCard[];
  others: OtherBranch[];
  serverTime: string;
};

export const shopOf = (body: StorefrontBody): Shop => ({
  front: publicFront(body.storefront),
  // One this version can't draw is left out, and the page stays.
  photos: body.storefront.photos.filter(isPublicPhoto).map(({ url, small_url: small }) => ({
    small: typeof small === "string" && small.startsWith("https://") ? small : url,
    large: url,
  })),
  categories: (body.storefront.categories ?? []).map(({ id, name }) => ({ id, name })),
  products: (body.products ?? []).map(({ variant, price }) => ({
    entry: buyerVariant(variant),
    price: price ? nowPrice(price) : null,
  })),
  productCount: body.product_count ?? 0,
  // Its own alone; and one this version can't read doesn't take the shop's page away.
  plans: (body.campaigns ?? [])
    .filter((one) => isCampaignCard(one) && one.shop.public_id === body.storefront.public_id)
    .map(card),
  others: body.other_branches.map((one) => ({
    publicId: one.public_id,
    name: one.name,
    zone: one.zone.name,
    standing: one.standing,
  })),
  serverTime: body.server_time,
});

/** One review as anyone reads it: never its buyer, its purchase, its price or a day (FQ44). */
export type PublicReview = {
  id: string;
  ratings: Ratings;
  text: string | null;
  /** The purchase's month, « 2026-11 ». */
  month: string;
  /** The branch's one response. */
  response: string | null;
};

/** The newest reviews, and whether there are more than these. */
export type ShopReviews = { items: PublicReview[]; more: boolean };

export const reviewsOf = (body: StorefrontReviewsBody): ShopReviews => ({
  items: body.items.map((one) => ({
    id: one.id,
    ratings: {
      priceCompliance: one.price_compliance,
      accuracy: one.accuracy,
      availability: one.availability,
      service: one.service,
      collection: one.collection,
    },
    text: one.text ?? null,
    month: one.purchase_month,
    response: one.response?.text ?? null,
  })),
  more: body.next_cursor !== undefined,
});

/** No such page: an unknown id, a branch not published and an id outside the contract's pattern (a link
 * copied with its full stop: INVALID_REQUEST naming `public_id`), alike as W03 reads them (T7, T16). */
const isGone = (failure: Failure) =>
  failure.kind === "missing" || (failure.kind === "invalid" && failure.param === "public_id");

/** Reads one storefront's `path`: null when there is none. */
async function read<T, Body>(
  send: Send,
  publicId: string,
  path: "/v1/storefronts/{public_id}" | "/v1/storefronts/{public_id}/reviews",
  guard: (value: unknown) => value is Body,
  take: (body: Body) => T,
): Promise<Fetched<T | null>> {
  try {
    const answer = await fetched(send, { method: "GET", path, params: { public_id: publicId } }, guard);
    return { data: take(answer.data), at: answer.at };
  } catch (error) {
    if (error instanceof FailureError && isGone(error.failure)) return { data: null, at: null };
    throw error;
  }
}

/** `GET /v1/storefronts/{public_id}`: another branch's page is no answer to this one. */
export const shopQuery = (send: Send, publicId: string) => (): Promise<Fetched<Shop | null>> =>
  read(send, publicId, "/v1/storefronts/{public_id}", isPublicStorefront, (body) => {
    if (body.storefront.public_id !== publicId) throw new FailureError({ kind: "unavailable" });
    return shopOf(body);
  });

/** `GET /v1/storefronts/{public_id}/reviews`: its first page, the newest first. */
export const shopReviewsQuery = (send: Send, publicId: string) => (): Promise<Fetched<ShopReviews | null>> =>
  read(send, publicId, "/v1/storefronts/{public_id}/reviews", isStorefrontReviews, reviewsOf);
