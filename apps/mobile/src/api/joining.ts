// Joining a Plan d'offre (Stage 6, slices 3 and 4; B17; spec §11; T18, T28, T32 to T34, T38, T39, T44, T54;
// docs/plans/stage-6-app-pay.md):
// - `reviewPlace`: what a place commits to, as the server quotes it for this buyer, now, for the pieces they want, and the
//   plan read right after. It holds nothing.
// - `joinPlan`, « Payer »: what was read is what's accepted, once. The answer names a payment and confirms nothing
//   (T34): the partner's page and the payment's own (src/payments/PaymentsFlow.tsx) follow.
// Both answers stay in memory while the page is open (T14), and nothing of them is worked out here: each amount is the
// server's. A field the server adds later stays out of the app (T9).
import { commandHeaders } from "./commands.ts";
import { planQuery, type TheirPlan } from "./plans.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isCampaignJoined,
  isCampaignQuote,
  piecesOf,
  type CampaignJoinedBody,
  type CampaignQuoteBody,
} from "./shapes.ts";

export type PlaceQuote = {
  id: string;
  /** Of the plan's published terms: sent back with « Payer », so what was read is what's accepted (T33). */
  terms: string;
  simulated: boolean;
  shop: { name: string; zone: string };
  /** How many pieces it's for: every amount under it is for all of them. */
  quantity: number;
  kind: "deposit" | "full";
  /** Now for the product, its fees, and both together: what the partner asks for (T38). */
  due: number;
  fees: number;
  total: number;
  maximum: number;
  /** At the counter, at the price now and at the maximum (T39). */
  balance: { now: number; most: number };
  networks: { id: string; name: string }[];
  /** Where whoever joins collects. */
  address: string;
  landmark: string | null;
  /** The shop has said another address since the plan was published (FQ176). */
  moved: boolean;
  pickup: { from: string; until: string };
  /** The shop is in none of the buyer's zones: its address is accepted for this plan alone (T18). */
  outside: boolean;
  cancelBefore: string;
  expiresAt: string;
  serverTime: string;
};

const quote = (body: CampaignQuoteBody): PlaceQuote => ({
  id: body.id,
  terms: body.terms_hash,
  simulated: body.simulated,
  shop: { name: body.shop.name, zone: body.shop.zone.name },
  quantity: body.quantity,
  kind: body.kind,
  due: body.due_now_xof,
  fees: body.fees_now_xof,
  total: body.total_now_xof,
  maximum: body.maximum_xof,
  balance: { now: body.balance.now_xof, most: body.balance.most_xof },
  networks: body.networks.map((one) => ({ id: one.id, name: one.name })),
  address: body.pickup.place.address,
  landmark: body.pickup.place.landmark ?? null,
  moved: body.address_changed ?? false,
  pickup: { from: body.pickup.from, until: body.pickup.until },
  outside: body.outside_my_zones,
  cancelBefore: body.cancel_before,
  expiresAt: body.expires_at,
  serverTime: body.server_time,
});

/** What the buyer reads before « Payer »: the quote says every amount and names the terms, the plan says the rest. */
export type Review = { quote: PlaceQuote; plan: TheirPlan };

/** The plan is read once the quote has come: terms that moved between the two are refused by the server, where a plan
 * read before them would have shown others than the ones accepted (T33). */
export async function reviewPlace(
  send: Send,
  planId: string,
  quantity: number,
  key: string,
  wantedId: string | null = null,
): Promise<Fetched<Review>> {
  const { data, at } = await quotePlace(send, planId, quantity, key, wantedId);
  const { data: plan } = await planQuery(send, planId, true)();
  if (plan === null) throw new FailureError({ kind: "missing", param: null });
  return { data: { quote: data, plan }, at };
}

/** `POST /v1/campaigns/{campaign_id}/quotes`, under `key`. `wantedId`: the Plan d'achat they came from, whose zones of theirs
 * then count in place of Mes zones (T18). */
export async function quotePlace(
  send: Send,
  planId: string,
  quantity: number,
  key: string,
  wantedId: string | null = null,
): Promise<Fetched<PlaceQuote>> {
  const answer: Fetched<CampaignQuoteBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/campaigns/{campaign_id}/quotes",
      params: { campaign_id: planId },
      headers: commandHeaders(key),
      body: { quantity, ...(wantedId === null ? {} : { buying_plan_id: wantedId }) },
    },
    isCampaignQuote,
  );
  // Another plan's terms are never accepted as this one's, nor another number's amounts.
  if (answer.data.campaign_id !== planId || answer.data.quantity !== quantity)
    throw new FailureError({ kind: "unavailable" });
  return { data: quote(answer.data), at: answer.at };
}

/** What « Payer » accepts: the quote as it was read, and how it's paid. */
export type Joining = { quote: PlaceQuote; network: string };

/** The payment a place is paid with. `toPay`: this press started it, and nothing was done on the partner's page yet, as
 * far as the server knows. One started from another phone may have been paid there (T35). `other`: how many pieces that
 * one is for, when it isn't the number this press accepted, and whether the partner's word has reserved them (T34). */
export type Joined = { paymentId: string; toPay: boolean; other: { pieces: number; reserved: boolean } | null };

/** `POST /v1/campaigns/{campaign_id}/participations`, under `key`: the payment it started, or the one this buyer's
 * place already had, from any phone (F01). */
export async function joinPlan(send: Send, planId: string, { quote, network }: Joining, key: string): Promise<Joined> {
  const answer: Fetched<CampaignJoinedBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/campaigns/{campaign_id}/participations",
      params: { campaign_id: planId },
      headers: commandHeaders(key),
      body: {
        quote_id: quote.id,
        terms_hash: quote.terms,
        network_id: network,
        accepts_maximum_xof: quote.maximum,
        accepts_terms: true,
        ...(quote.outside ? { accepts_pickup_outside_my_zones: true as const } : {}),
      },
    },
    isCampaignJoined,
  );
  const { participation: place, resumed } = answer.data;
  const quantity = piecesOf(place);
  const same = quantity === quote.quantity;
  // Another plan's place isn't this one's, and a new one is for what was accepted.
  if (place.campaign_id !== planId || (!resumed && !same)) throw new FailureError({ kind: "unavailable" });
  return {
    paymentId: place.payment_id,
    toPay: !resumed && place.state === "paying" && place.payment_state === "pending",
    other: same ? null : { pieces: quantity, reserved: place.state === "confirmed" || place.state === "counted" },
  };
}
