// Plans d'offre for buyers and guests (spec §10 to §12, §30; ux §11; B15 to B21, B31, W01; T7, T9, T16, T18, T19, T28,
// T30 to T37, T66). Declared in Stage 6's contract, part 1 (`docs/plans/stage-6-api.md`), built in `api/st6-plans-read`,
// `api/st6-join` and `api/st6-leave`.
import Type from "typebox";

import { id, MOST_ZONES, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import * as c from "../schemas/campaigns.ts";

export const CAMPAIGN_OPERATIONS: readonly Operation[] = [
  {
    id: "listCampaigns",
    method: "get",
    path: "/v1/campaigns",
    summary: "List the Plans d'offre",
    description:
      "« Bons plans » (B15; Accueil's, B04): the plans open or about to open whose shop is in one of the zones asked, the soonest to close first (FQ134). Plans d'offre alone: no price of the day and no private offer (T28, T66; FQ51). A plan the caller takes part in is in `listMyParticipations`, whatever their zones. Public (T19).",
    public: true,
    query: Type.Object({
      zone_id: Type.Array(id(), {
        minItems: 1,
        maxItems: MOST_ZONES,
        uniqueItems: true,
        description:
          "The zones to look in, once each: `zone_id=…&zone_id=…`. Nothing is saved (T17). One that isn't open, or doesn't exist, has no plan.",
      }),
      ...pageQuery,
    }),
    ok: { status: 200, json: c.CampaignPage },
  },
  {
    id: "getCampaign",
    method: "get",
    path: "/v1/campaigns/{campaign_id}",
    summary: "Read a Plan d'offre",
    description:
      "A plan's page as anyone reads it (B16 for a guest, W01). One that has ended still explains how, and offers no payment (T16). A draft and an id that names nothing answer NOT_FOUND alike (T7). Opening it holds nothing and counts nothing. Read it again every 30 seconds while the page is open. Public.",
    public: true,
    ok: { status: 200, json: c.Campaign },
  },
  {
    id: "getMyCampaign",
    method: "get",
    path: "/v1/me/campaigns/{campaign_id}",
    summary: "Read a Plan d'offre and my place in it",
    description:
      "The same plan for a signed-in buyer, with their own place and whether its shop is outside their zones (B16, B20, B21). Never another buyer's place (T9).",
    ok: { status: 200, json: c.MyCampaign },
  },
  {
    id: "listMyParticipations",
    method: "get",
    path: "/v1/me/participations",
    summary: "List the running plans I take part in",
    description:
      "The plans a signed-in buyer has a place in and that aren't decided yet (Accueil, « Bons plans »), whatever their zones are now.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: c.MyParticipationPage },
  },
  {
    id: "createCampaignQuote",
    method: "post",
    path: "/v1/campaigns/{campaign_id}/quotes",
    summary: "Quote a place in a Plan d'offre",
    description:
      "What joining commits to now, for one piece or as many as the plan lets one buyer take (B17; T33; ADR-095). It holds nothing. Another quantity is another quote. More pieces than `max_each`, INVALID_REQUEST. With a place that hasn't ended, with a payment for this plan still `pending` or `to_verify`, even one whose place is gone (T35), or with a plan that takes nobody new, STATE_CONFLICT; for someone who works at the plan's shop, FORBIDDEN (FQ174). With three places taken in this plan and not paid, each within an hour of the last, or two places of other plans held now and not paid, PLACE_LIMIT, with `retry_after_seconds` for the first (FQ174); with no piece free now, CAMPAIGN_FULL; with fewer than asked, STOCK_CONFLICT with how many this buyer could take (`available`). From a Plan d'achat (`buying_plan_id`), a shop in one of its open zones that they didn't accept for it, ZONE_NOT_ACCEPTED; a zone taken out before « Payer » makes the quote stale (QUOTE_STALE). The buyer's own place and payment are looked at first: CAMPAIGN_FULL says nothing was taken, and is never the answer to someone whose payment isn't settled. Each quote and each « Payer » takes one of the account's 60 turns in 10 minutes, all plans together (RATE_LIMITED, nothing kept); a retry under a key already answered takes none.",
    idempotent: true,
    body: c.CampaignQuoteCreate,
    optionalBody: true,
    ok: { status: 201, json: c.CampaignQuote },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "PLACE_LIMIT", "ZONE_NOT_ACCEPTED", "CAMPAIGN_FULL", "STOCK_CONFLICT"],
  },
  {
    id: "joinCampaign",
    method: "post",
    path: "/v1/campaigns/{campaign_id}/participations",
    summary: "Join a Plan d'offre and start its payment",
    description:
      "« Payer » (B17; spec §11; T32 to T34): one place for five minutes with all of the quote's pieces, or none, what the buyer accepted, and one payment, which the partner is then asked for. 202: nothing is confirmed. A buyer who has a place that hasn't ended gets it back with its payment, from any phone and with any key, `resumed` (F01): a second payment never starts while the first is `pending` or `to_verify`, even once its place is gone: STATE_CONFLICT (T35). A quote that expired, or terms that aren't the plan's, QUOTE_STALE: ask for another. No piece free, CAMPAIGN_FULL (F02); fewer than the quote's, STOCK_CONFLICT with how many this buyer could take, which asks for another quote. A plan closed, suspended or cancelled, STATE_CONFLICT. Someone of the shop's, FORBIDDEN, and too many places not paid, PLACE_LIMIT, as for a quote (FQ174). The buyer's own place, then their unsettled payment, are looked at before the rest, since QUOTE_STALE, PLACE_LIMIT and CAMPAIGN_FULL say that nothing was taken. It takes one of the account's turns, as a quote does.",
    idempotent: true,
    body: c.CampaignJoin,
    ok: { status: 202, json: c.CampaignJoined },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "QUOTE_STALE", "PLACE_LIMIT", "CAMPAIGN_FULL", "STOCK_CONFLICT"],
  },
  {
    id: "cancelParticipation",
    method: "post",
    path: "/v1/participations/{participation_id}/cancellation",
    summary: "Leave a Plan d'offre",
    description:
      "« Annuler ma participation » (B20; spec §11, §13; F06), for its buyer, before the plan's `cancel_before`: the place is free at once and all that was paid for the product is owed back. A payment not settled yet is returned whole if the partner takes it, and its page is no longer offered (`Payment.pay_url`). After that instant, or for a place that ended, STATE_CONFLICT. Another's answers NOT_FOUND (T7).",
    idempotent: true,
    ok: { status: 201, json: c.ParticipationCancelled },
    errors: ["STATE_CONFLICT"],
  },
];
