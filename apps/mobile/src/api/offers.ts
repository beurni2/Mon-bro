// Espace Pro's offers (M06; spec §5, §18; cat §4.1, §7; T7, T8, T20, T26, T27, T54, T71, T72;
// docs/plans/stage-2-app-offers.md, part 6a), on the api lane's offers (PR #156):
// - three commands, each under one key held for every retry of the same action (T54), each naming the
//   branch (T20): the offer sent from one of the lead's matching registrations (`createOffer`), a new
//   version that restates every term against the request's current revision (`reviseOffer`, which
//   also reconfirms an offer marked to reconfirm), and the withdrawal (`withdrawOffer`), the last two
//   with the version read in a quoted `If-Match`;
// - the branch's offers (Produits), every page.
// An offer is the shop's private answer: its price stays in memory, never on the phone (src/api/keys.ts),
// as slice 5 keeps the offer M05 shows. The server answers an offer above the buyer's budget exactly
// as any other (T8), and so does every screen here: nothing on the phone could tell them apart. An
// answer naming another branch, or another offer than the one sent for, is taken as no answer.
import { commandHeaders } from "./commands.ts";
import { ownOffer, type BranchOfferState, type OwnOffer } from "./leads.ts";
import { ownCard, type OwnCard } from "./products.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isBranchOffer,
  isBranchOfferPage,
  type BranchOfferBody,
  type BranchOfferPageBody,
  type OfferCreateBody,
  type OfferReviseBody,
} from "./shapes.ts";

/** Every term an offer states, as `createOffer` and `reviseOffer` send them. */
export type OfferTerms = OfferReviseBody;
/** A new offer: the branch and the lead's registration it comes from, then its terms. */
export type OfferCreate = OfferCreateBody;

/** Checks an answer about one offer of the branch's: another branch's, or another offer, is no answer. */
function ownAnswer(answer: Fetched<BranchOfferBody>, branchId: string, offerId?: string): Fetched<OwnOffer> {
  if (answer.data.branch.id !== branchId || (offerId !== undefined && answer.data.id !== offerId))
    throw new FailureError({ kind: "unavailable" });
  return { data: ownOffer(answer.data), at: answer.at };
}

/** `POST /v1/intents/{id}/offers`, idempotent: the offer, answered alike whatever the buyer's
 * budget (T8). */
export async function createOffer(send: Send, key: string, intentId: string, body: OfferCreate) {
  const answer: Fetched<BranchOfferBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/intents/{intent_id}/offers",
      params: { intent_id: intentId },
      body,
      headers: commandHeaders(key),
    },
    isBranchOffer,
  );
  if (answer.data.intent_id !== intentId) throw new FailureError({ kind: "unavailable" });
  return ownAnswer(answer, body.branch_id);
}

/** `POST /v1/branches/{b}/offers/{o}/revisions`, idempotent and versioned: a new version (T27). */
export async function reviseOffer(
  send: Send,
  key: string,
  branchId: string,
  offerId: string,
  version: number,
  body: OfferTerms,
) {
  const answer: Fetched<BranchOfferBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/offers/{offer_id}/revisions",
      params: { branch_id: branchId, offer_id: offerId },
      body,
      headers: commandHeaders(key, version),
    },
    isBranchOffer,
  );
  return ownAnswer(answer, branchId, offerId);
}

/** `POST /v1/branches/{b}/offers/{o}/withdrawal`, idempotent and versioned: final. */
export async function withdrawOffer(send: Send, key: string, branchId: string, offerId: string, version: number) {
  const answer: Fetched<BranchOfferBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/offers/{offer_id}/withdrawal",
      params: { branch_id: branchId, offer_id: offerId },
      headers: commandHeaders(key, version),
    },
    isBranchOffer,
  );
  return ownAnswer(answer, branchId, offerId);
}

/** One of the branch's offers as Produits lists it: memory only. */
export type OfferSummary = {
  id: string;
  version: number;
  intentId: string;
  state: BranchOfferState;
  variant: OwnCard;
  condition: "new" | "used";
  alternative: boolean;
  quantity: number;
  total: number;
  validUntil: string;
  sentAt: string;
};

/** The branch's offers, with the server's time of the answer. */
export type BranchOffers = { items: OfferSummary[]; serverTime: string };

const offerSummary = (offer: BranchOfferPageBody["items"][number]): OfferSummary => ({
  id: offer.id,
  version: offer.version,
  intentId: offer.intent_id,
  state: offer.state,
  variant: ownCard(offer.product.variant),
  condition: offer.product.condition,
  alternative: offer.product.alternative,
  quantity: offer.quantity,
  total: offer.total_xof,
  validUntil: offer.valid_until,
  sentAt: offer.sent_at,
});

/** The most pages read in one go: a pilot branch sends far fewer offers. */
const MOST_PAGES = 10;

/** `GET /v1/branches/{id}/offers`: every page of the branch's offers, newest sent first, each kept once
 * where it first came. */
export const branchOffersQuery = (send: Send, branchId: string) => async (): Promise<Fetched<BranchOffers>> => {
  const items: OfferSummary[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let at: string | null = null;
  let serverTime = "";
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<BranchOfferPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/offers",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isBranchOfferPage,
    );
    // Another branch's offer in this branch's list is taken as no answer (T20).
    if (answer.data.items.some((one) => one.branch.id !== branchId)) throw new FailureError({ kind: "unavailable" });
    at ??= answer.at;
    serverTime ||= answer.data.server_time;
    for (const offer of answer.data.items) {
      if (seen.has(offer.id)) continue;
      seen.add(offer.id);
      items.push(offerSummary(offer));
    }
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  return { data: { items, serverTime }, at };
};
