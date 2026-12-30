// The buyer's comparison (B09; spec §5; ux §06, §07; T7, T8, T14, T27, T28, T54, T71, T72, T73;
// FQ61, FQ69; docs/plans/stage-2-app-offers.md, part 6b), on the api lane's offers (PR #156):
// - a request's offers (`listIntentMatches`), every page, in the order asked: receipt (the default,
//   FQ61), the lowest comparable total, or the most recent; the server breaks ties by id (T28);
// - one offer (`getOffer`), with the earlier version a revision replaced (`previous`, T27);
// - the decline (`declineOffer`), under one key for every retry, with the version read in a quoted
//   `If-Match` (T54).
// An offer above the buyer's budget is never listed and reads NOT_FOUND, like an offer that isn't
// theirs (T7, T8): nothing here can tell them apart. Each offer is whitelisted to what B09 shows
// (`theirOffer`); offers, prices and their photos' signed URLs stay in memory, never on the phone
// (src/api/keys.ts; T14). An answer about another request, or another offer, is no answer.
import { commandHeaders } from "./commands.ts";
import { privatePhoto, type PrivatePhoto } from "./photos.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, type BuyerEntry } from "./requests.ts";
import type { Send } from "./session.ts";
import { shopDetails, type ShopDetails } from "./shopDetails.ts";
import { isBuyerOffer, isIntentMatchPage, type BuyerOfferBody, type IntentMatchPageBody } from "./shapes.ts";

export type MatchState = BuyerOfferBody["state"];
/** The comparison's orders (FQ61): receipt, lowest total, most recent. */
export const SORTS = ["received", "total", "recent"] as const;
export type MatchSort = (typeof SORTS)[number];

/** What an offer states, in this version or the one before it. */
export type TheirTerms = {
  /** The product as the offer names it (T72). */
  variant: BuyerEntry;
  condition: "new" | "used";
  /** Another of the branch's products, for a request that welcomes alternatives (spec §5; T28). */
  alternative: boolean;
  unitPrice: number;
  fees: { label: string; amount: number }[];
  total: number;
  validUntil: string;
  warrantyMonths: number;
};

/** A private offer, as B09 shows it to its request's buyer. */
export type TheirOffer = TheirTerms & {
  id: string;
  version: number;
  intentId: string;
  /** The request's revision this version answered: an earlier one waits for its shop (T26). */
  intentRevision: number;
  branch: { id: string; name: string; zone: string };
  quantity: number;
  /** The actual item, through short-lived URLs (T14, T71): memory only. */
  photos: PrivatePhoto[];
  state: MatchState;
  receivedAt: string;
  revisedAt: string | null;
  /** The version a revision replaced, for "Comparer les changements" (T27), with the quantity it was
   * for when the answer says it (null in an answer from before the api lane's PR #161). The server
   * leaves it out while its total is above the request's budget (T8). */
  previous: (TheirTerms & { version: number; quantity: number | null }) | null;
  /** The request's thread with this branch, once open (6c): the same one for each of its offers. */
  threadId: string | null;
  /** The branch's public storefront (B31), « Voir la boutique »; null when it has none. */
  storefrontId: string | null;
  /** What the shop said about the product as it sent this version (ADR-092, T72). */
  details?: ShopDetails;
};

/** A request's offers, or one offer, with the server's time of the answer. */
export type Matches = { items: TheirOffer[]; serverTime: string };
export type OneOffer = { offer: TheirOffer; serverTime: string };

type Terms = Pick<
  BuyerOfferBody,
  "product" | "unit_price_xof" | "fees" | "total_xof" | "valid_until" | "warranty_months"
>;

const termsOf = (body: Terms): TheirTerms => ({
  variant: buyerVariant(body.product.variant),
  condition: body.product.condition,
  alternative: body.product.alternative,
  unitPrice: body.unit_price_xof,
  fees: body.fees.map((fee) => ({ label: fee.label, amount: fee.amount_xof })),
  total: body.total_xof,
  validUntil: body.valid_until,
  warrantyMonths: body.warranty_months,
});

/** The offer's fields B09 shows, and no other: no note (no frame draws it). */
export const theirOffer = (body: BuyerOfferBody): TheirOffer => ({
  ...termsOf(body),
  id: body.id,
  version: body.version,
  intentId: body.intent_id,
  intentRevision: body.intent_revision,
  branch: { id: body.branch.id, name: body.branch.name, zone: body.branch.zone.name },
  quantity: body.quantity,
  photos: body.photos.map((photo) => privatePhoto(photo, body.server_time)),
  state: body.state,
  receivedAt: body.received_at,
  revisedAt: body.revised_at ?? null,
  previous: body.previous
    ? { ...termsOf(body.previous), version: body.previous.version, quantity: body.previous.quantity ?? null }
    : null,
  threadId: body.thread_id ?? null,
  storefrontId: body.storefront_id ?? null,
  ...shopDetails(body.details),
});

/** The most pages read in one go: a request gets far fewer offers. */
const MOST_PAGES = 10;

/** `GET /v1/intents/{id}/matches`: every page of the request's offers in the order asked, each kept
 * once where it first came. */
export const matchesQuery = (send: Send, intentId: string, sort: MatchSort) => async (): Promise<Fetched<Matches>> => {
  const items: TheirOffer[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let at: string | null = null;
  let serverTime = "";
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<IntentMatchPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/intents/{intent_id}/matches",
        params: { intent_id: intentId },
        query: { sort, limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isIntentMatchPage,
    );
    // Another request's offer in this one's comparison is taken as no answer.
    if (answer.data.items.some((one) => one.intent_id !== intentId)) throw new FailureError({ kind: "unavailable" });
    at ??= answer.at;
    serverTime ||= answer.data.server_time;
    for (const offer of answer.data.items) {
      if (seen.has(offer.id)) continue;
      seen.add(offer.id);
      // The comparison's cards draw no photo of the actual item: their signed URLs aren't kept.
      items.push({ ...theirOffer(offer), photos: [] });
    }
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  return { data: { items, serverTime }, at };
};

function ownAnswer(answer: Fetched<BuyerOfferBody>, offerId: string): Fetched<OneOffer> {
  if (answer.data.id !== offerId) throw new FailureError({ kind: "unavailable" });
  return { data: { offer: theirOffer(answer.data), serverTime: answer.data.server_time }, at: answer.at };
}

/** `GET /v1/offers/{id}`: one offer; one above the budget, or not the buyer's, is NOT_FOUND (T7, T8),
 * answered as null: not there. */
export const theirOfferQuery = (send: Send, offerId: string) => async (): Promise<Fetched<OneOffer | null>> => {
  try {
    return ownAnswer(
      await fetched(
        send,
        { method: "GET", path: "/v1/offers/{offer_id}", params: { offer_id: offerId } },
        isBuyerOffer,
      ),
      offerId,
    );
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
};

/** `POST /v1/offers/{id}/decline`, idempotent and versioned: the offer leaves the comparison, readable
 * still, its action disabled; its branch reads it as declined (spec §5; T27). */
export async function declineOffer(send: Send, key: string, offerId: string, version: number) {
  const answer: Fetched<BuyerOfferBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/offers/{offer_id}/decline",
      params: { offer_id: offerId },
      headers: commandHeaders(key, version),
    },
    isBuyerOffer,
  );
  return ownAnswer(answer, offerId);
}
