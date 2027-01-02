// Joining a Plan d'offre (the contract's createCampaignQuote and joinCampaign; B17; spec §11, §13; F01, F02, A11; T1, T3,
// T7, T18, T24, T32 to T35, T37, T44, T54, T55; FQ25, FQ143, FQ160; ADR-095, ADR-112; docs/plans/stage-6-join.md,
// stage-6-plan-pieces.md, stage-7-api.md section 4). A quote says what joining commits to, for one buyer and as many pieces as they ask for, up to
// what the plan lets one buyer take, and holds nothing. « Payer » names it, with what the buyer accepted as they read it.
// Under the plan's lock it takes one place for five minutes, with all of its pieces or none, beside the paid order and the
// payment the partner is then asked for (./money/payment-jobs.ts), all in one transaction. No partner is called here, and
// nothing here confirms anything: the partner's word alone gives the place for good (T34).
//
// Whoever has a place, or a payment not settled for one they had, is told so before anything else: they may have paid,
// and must never read that nothing was taken (T35). Nobody joins a plan of the shop they work at, and an account that
// takes places without paying waits before the next (`placeLimit`; FQ174).
//
// Someone who comes from a Plan d'achat (B34) said there where they can collect, for that plan alone: their quote relies on
// it instead of their own zones, and « Payer » reads it again (T18, UX13). Nothing else of the two plans meets here.

import { CAMPAIGN_QUOTE_LIFETIME, PLACE_LIFETIME } from "@monbro/domain/time";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { campaignSeenBy } from "./authz/campaigns.ts";
import { worksAt } from "./authz/decide.ts";
import { pickupThere } from "./buying-plan-answers.ts";
import { lockCampaign } from "./campaign-end.ts";
import {
  balanceOf,
  asAgreed,
  campaignRows,
  maximumOf,
  pickupTermsOf,
  piecesLeft,
  provisionalOf,
  shopOf,
  type CampaignRow,
} from "./campaign-view.ts";
import {
  idempotencyKey,
  lockGeography,
  lockSwitches,
  outbox,
  receiptKept,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { lockOrder, openOrder } from "./money/paid-orders.ts";
import type { PartnerAdapter } from "./money/partner.ts";
import { startPayment } from "./money/payments.ts";
import { lastPlace, participationOf } from "./participations.ts";
import { allowed, type Refused } from "./pro.ts";
import { secondsLeft, takeRead } from "./read-limits.ts";
import { callerId, us } from "./reservations.ts";
import type { Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The buyer's fees of a plan's payment: none (docs/plans/stage-6-api.md section 5; T38). */
const FEES_XOF = 0;

const CONFLICT: Refused = { refusal: "STATE_CONFLICT" };
const STALE: Refused = { refusal: "QUOTE_STALE" };
const FULL: Refused = { refusal: "CAMPAIGN_FULL" };
const OWN_SHOP: Refused = { refusal: "FORBIDDEN" };
const invalid = (param: string): Refused => ({ refusal: "INVALID_REQUEST", facts: { param } });

/** Someone signed in who asks about a plan: who they are, and whether they work at its shop. */
interface Joiner {
  readonly userId: string;
  readonly ofItsShop: boolean;
  readonly now: ServerNow;
}

/** Who asks about the plan the path names: anyone signed in who may read it (T6). To anyone else it isn't there (T7). */
async function joiner(deps: Deps, tx: Tx, request: FastifyRequest): Promise<Joiner | Refused> {
  const { campaign_id: id } = request.params as { campaign_id: string };
  const who = await allowed(deps, tx, request, { action: "app.call" }, false);
  if ("refusal" in who) return who;
  const { userId, grants } = who.person;
  const [plan] = await tx<{ merchant_id: string }[]>`
    SELECT c.merchant_id FROM app.campaign c
    WHERE c.id = ${id} AND ${campaignSeenBy(tx, { id: tx`c.id`, branch: tx`c.branch_id` }, userId)}`;
  if (plan === undefined) return { refusal: "NOT_FOUND" };
  return { userId, ofItsShop: worksAt(grants, plan.merchant_id, who.now), now: who.now };
}

/**
 * The account's turn at asking to join (`campaign_places`), in a transaction of its own, before anything is looked up. A
 * key whose answer is kept takes none (./read-limits.ts).
 */
const joiningTurn = (deps: Deps, request: FastifyRequest, receipt: Receipt): Promise<Refusing> =>
  deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (await receiptKept(tx, receipt)) return undefined;
    const turn = await takeRead(deps, tx, who.person.userId, "campaign_places");
    return "refusal" in turn ? turn : undefined;
  });

/** Runs one of the two commands under its key (T54); without one, the policy's refusal comes before the header's (T7). */
async function command(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: string,
  body: (tx: Tx) => Promise<Outcome>,
): Promise<FastifyReply> {
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const who = await joiner(deps, tx, request);
    return "refusal" in who ? who : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = (await deps.sql.begin(mayReplay)) ?? invalid("Idempotency-Key");
    return problem(reply, refused.refusal, refused.facts);
  }
  const receipt: Receipt = {
    callerId: callerId(request),
    operationId,
    key,
    // No body and an empty one are the same request: a quote took none before (ADR-095).
    hash: requestHash(
      request.method,
      request.url,
      Object.keys(request.body as object).length > 0 ? request.body : null,
    ),
    mayReplay,
  };
  const turn = await joiningTurn(deps, request, receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, body);
}

/** Whether a payment of theirs for this plan isn't settled, whatever became of its place: they may have paid (T35). */
async function unsettled(tx: Tx, campaignId: string, userId: string): Promise<boolean> {
  const [payment] = await tx`
    SELECT 1 FROM app.participation r JOIN app.payment p ON p.order_id = r.order_id
    WHERE r.campaign_id = ${campaignId} AND r.user_id = ${userId} AND p.state IN ('pending', 'to_verify') LIMIT 1`;
  return payment !== undefined;
}

/**
 * How often an account may take a place without paying (the founder's rule of 1 January 2027; FQ174): three times in one
 * plan, then not for an hour; and two places at once that aren't paid, over all plans.
 */
const TRIES = 3;
const WAIT_MS = 60 * 60_000;
const AT_ONCE = 2;

/**
 * Whether the account may take one more place in the plan at `now`, having none there. A try is a place that ended unpaid:
 * the payment refused or never made in its five minutes, or given back before it was paid. Once it has made three with less
 * than an hour between one's end and the next, the plan's pieces are for others until an hour after the last, which
 * `retry_after_seconds` says. Without it, two places of other plans wait for its money now: neither those the partner told
 * us were paid, nor those of a plan that has ended since.
 */
async function placeLimit(tx: Tx, campaignId: string, userId: string, now: ServerNow): Promise<Refused | null> {
  const tries = await tx<{ taken_us: string; ended_us: string }[]>`
    SELECT ${us(tx, tx`r.taken_at`)} AS taken_us, ${us(tx, tx`r.ended_at`)} AS ended_us
    FROM app.participation r JOIN app.payment p ON p.order_id = r.order_id AND p.repeats IS NULL
    WHERE r.campaign_id = ${campaignId} AND r.user_id = ${userId} AND r.confirmed_at IS NULL
      AND r.ended_because IN ('payment_failed', 'buyer_cancelled') AND NOT p.for_another_shop
    ORDER BY r.ended_at DESC, r.taken_at DESC LIMIT ${TRIES}`;
  const wait = BigInt(WAIT_MS) * 1000n;
  const [last] = tries;
  const inARow = tries.every(
    (each, at) => at === 0 || BigInt(tries[at - 1]?.taken_us ?? 0) < BigInt(each.ended_us) + wait,
  );
  if (last !== undefined && tries.length === TRIES && inARow) {
    const until = BigInt(last.ended_us) + wait;
    if (now.epochMicroseconds < until)
      return {
        refusal: "PLACE_LIMIT",
        facts: { retry_after_seconds: secondsLeft(until, now.epochMicroseconds, WAIT_MS) },
      };
  }
  const [held] = await tx<{ places: number }[]>`
    SELECT count(*)::int4 AS places FROM app.participation r JOIN app.campaign c ON c.id = r.campaign_id
    WHERE r.user_id = ${userId} AND r.confirmed_at IS NULL AND r.ended_at IS NULL
      AND LEAST(r.held_until, c.closes_at) > ${pgInstant(now.epochMicroseconds)}
      AND NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = c.id)
      AND app.proof_waiting(r.order_id) IS NULL`;
  return (held?.places ?? 0) >= AT_ONCE ? { refusal: "PLACE_LIMIT" } : null;
}

/** The plan as it stands at `now`, which its reader was allowed to see. */
async function planAt(tx: Tx, id: string, now: ServerNow): Promise<CampaignRow> {
  const [row] = await campaignRows(tx, tx`c.id = ${id}`, now);
  if (row === undefined) throw new Error("campaign-join: a plan went missing in its own transaction");
  return row;
}

/**
 * The partner that takes payments for this plan now; undefined when it takes nobody: it isn't open yet or any more, it's
 * stopped (./authz/campaigns.ts `campaignStops`), or no partner of its own kind is there: made-up money never pays for a
 * real plan, nor real money for a made-up one (T44).
 */
const partnerFor = (deps: Pick<Deps, "partner">, plan: CampaignRow): PartnerAdapter | undefined =>
  plan.state === "open" && plan.stops.length === 0 && deps.partner?.simulated === plan.simulated
    ? deps.partner
    : undefined;

/**
 * Why `quantity` pieces of the plan can't be taken now; null when they can. None free, CAMPAIGN_FULL; fewer than asked,
 * STOCK_CONFLICT with how many are, which this buyer may then ask for.
 */
function lacks(plan: CampaignRow, quantity: number): Refused | null {
  const left = piecesLeft(plan);
  if (left === 0) return FULL;
  return left < quantity ? { refusal: "STOCK_CONFLICT", facts: { available: left } } : null;
}

/** Whether the shop is outside the zones they shop in (T18). */
async function outsideZones(tx: Tx, userId: string, zoneId: string): Promise<boolean> {
  const [mine] = await tx`SELECT 1 FROM app.buyer_zone WHERE user_id = ${userId} AND zone_id = ${zoneId}`;
  return mine === undefined;
}

/**
 * What joining commits to now, for the pieces asked, one without a number (createCampaignQuote; B17; T33; ADR-095), kept
 * ten minutes, or until the plan's close if that's sooner. It holds no place, so it takes none of the locks « Payer »
 * takes, and never waits for one. In turn: a place or a payment not settled, STATE_CONFLICT; someone of the shop's,
 * FORBIDDEN; a plan that takes nobody, STATE_CONFLICT; too many places not paid (`placeLimit`), PLACE_LIMIT; more pieces
 * than it lets one buyer take, INVALID_REQUEST; fewer free now than asked, or none (`lacks`); and, for someone in the Plan
 * d'achat they say they came from, a zone of it they didn't accept there, ZONE_NOT_ACCEPTED naming it (`pickupThere`). A
 * plan that says nothing of this offer to them leaves the quote as it is without one, and nothing tells it (T7).
 */
export async function createCampaignQuote(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { campaign_id: campaignId } = request.params as { campaign_id: string };
  const { quantity = 1, buying_plan_id: from } = request.body as { quantity?: number; buying_plan_id?: string };
  return command(deps, request, reply, "createCampaignQuote", async (tx) => {
    const who = await joiner(deps, tx, request);
    if ("refusal" in who) return who;
    const { userId, now } = who;
    const last = await lastPlace(tx, campaignId, userId, now);
    if (last !== null && last.ended_because === null) return CONFLICT;
    if (await unsettled(tx, campaignId, userId)) return CONFLICT;
    if (who.ofItsShop) return OWN_SHOP;
    const plan = await planAt(tx, campaignId, now);
    const partner = partnerFor(deps, plan);
    if (partner === undefined) return CONFLICT;
    const limit = await placeLimit(tx, campaignId, userId, now);
    if (limit !== null) return limit;
    if (quantity > plan.max_each) return invalid("quantity");
    const short = lacks(plan, quantity);
    if (short !== null) return short;
    const there = from === undefined ? undefined : await pickupThere(tx, { id: from, campaignId, userId });
    if (there?.accepted === false) return { refusal: "ZONE_NOT_ACCEPTED", facts: { zone: there.zone } };

    const id = newId("cqt");
    // Each amount is for all the pieces: the plan's own page says the price of one.
    const dueNowXof = plan.upfront_xof * quantity;
    const [provisionalXof, maximumXof] = [provisionalOf(plan) * quantity, maximumOf(plan) * quantity];
    const { now_xof: left, most_xof: most } = balanceOf(plan);
    const closes = BigInt(plan.closes_us);
    const lasts = now.epochMicroseconds + CAMPAIGN_QUOTE_LIFETIME;
    const expires = lasts < closes ? lasts : closes;
    const outside = there === undefined && (await outsideZones(tx, userId, plan.zone_id));
    const at = pgInstant(now.epochMicroseconds);
    // Those of theirs that no place was taken with say nothing any more once they're over; a minute after, so none goes
    // from under a « Payer » that read it in its last moment.
    await tx`
      DELETE FROM app.campaign_quote q
      WHERE q.campaign_id = ${campaignId} AND q.user_id = ${userId} AND q.expires_at <= ${at}::timestamptz - interval '1 minute'
        AND NOT EXISTS (SELECT 1 FROM app.participation r WHERE r.quote_id = q.id)`;
    await tx`
      INSERT INTO app.campaign_quote ${tx({
        id,
        campaign_id: campaignId,
        user_id: userId,
        terms_hash: plan.terms_hash,
        quantity,
        maximum_xof: maximumXof,
        due_now_xof: dueNowXof,
        buyer_fees_xof: FEES_XOF,
        provisional_xof: provisionalXof,
        networks: partner.collectionNetworks.map((network) => network.id),
        outside_zones: outside,
        buying_plan_id: there === undefined ? null : from,
        made_at: at,
        expires_at: pgInstant(expires),
      })}`;
    const agreed = await asAgreed(tx, plan);
    const value = {
      id,
      campaign_id: campaignId,
      shop: shopOf(plan),
      terms_hash: plan.terms_hash,
      quantity,
      simulated: plan.simulated,
      currency: "XOF",
      kind: plan.upfront,
      due_now_xof: dueNowXof,
      fees_now_xof: FEES_XOF,
      total_now_xof: dueNowXof + FEES_XOF,
      provisional_xof: provisionalXof,
      maximum_xof: maximumXof,
      balance: { now_xof: left * quantity, most_xof: most * quantity },
      networks: partner.collectionNetworks.map(({ id: network, name }) => ({ id: network, name })),
      pickup: pickupTermsOf(agreed),
      ...(agreed.moves === 0 ? {} : { address_changed: true }),
      outside_my_zones: outside,
      cancel_before: contractInstant(BigInt(plan.cancel_before_us)),
      expires_at: contractInstant(expires),
      server_time: contractInstant(now.epochMicroseconds),
    };
    return { ok: { status: 201, audience: "self", schema: "CampaignQuote", value, now } };
  });
}

/** « Payer », as the phone sends it (the contract's CampaignJoin). */
interface Join {
  readonly quote_id: string;
  readonly terms_hash: string;
  readonly network_id: string;
  readonly accepts_maximum_xof: number;
  readonly accepts_pickup_outside_my_zones?: true;
}

/**
 * Whether what's accepted is what this buyer was quoted for this plan, and still holds: a quote that isn't theirs, that
 * was used, that's over, or that names other terms is QUOTE_STALE, and so is one that a change of their zones, in the Plan
 * d'achat it relies on or else their own, of the partner's networks or of where the shop says to collect (FQ176) made
 * untrue. Then the highest price, the network and the pickup outside their zones, each as the
 * quote said it, or INVALID_REQUEST naming it (T18, T33; A11). With how many pieces they accepted, and what they pay for
 * them now and at most, which are their order's.
 */
async function consentOf(
  tx: Tx,
  body: Join,
  its: { readonly userId: string; readonly plan: CampaignRow; readonly partner: PartnerAdapter },
  now: ServerNow,
): Promise<Refused | { readonly quantity: number; readonly maximumXof: number; readonly dueNowXof: number }> {
  const { userId, plan, partner } = its;
  const [quote] = await tx<
    {
      quantity: number;
      maximum_xof: number;
      due_now_xof: number;
      networks: string[];
      outside_zones: boolean;
      buying_plan_id: string | null;
      expires_us: string;
    }[]
  >`
    SELECT q.quantity, q.maximum_xof::int4 AS maximum_xof, q.due_now_xof::int4 AS due_now_xof, q.networks, q.outside_zones,
           q.buying_plan_id, (extract(epoch FROM q.expires_at) * 1000000)::int8::text AS expires_us
    FROM app.campaign_quote q
    WHERE q.id = ${body.quote_id} AND q.campaign_id = ${plan.id} AND q.user_id = ${userId}
      AND q.terms_hash = ${body.terms_hash} AND q.terms_hash = ${plan.terms_hash}
      AND NOT EXISTS (SELECT 1 FROM app.participation r WHERE r.quote_id = q.id)
      AND NOT EXISTS (SELECT 1 FROM app.campaign_address a WHERE a.campaign_id = q.campaign_id AND a.confirmed_at >= q.made_at)`;
  if (quote === undefined || now.epochMicroseconds >= (fromMicros(quote.expires_us) ?? 0n)) return STALE;
  if (quote.buying_plan_id !== null) {
    const there = await pickupThere(tx, { id: quote.buying_plan_id, campaignId: plan.id, userId });
    if (there?.accepted !== true) return STALE;
  } else if (!quote.outside_zones && (await outsideZones(tx, userId, plan.zone_id))) return STALE;
  const { quantity, maximum_xof: maximumXof, due_now_xof: dueNowXof } = quote;
  if (body.accepts_maximum_xof !== maximumXof) return invalid("accepts_maximum_xof");
  if (!quote.networks.includes(body.network_id)) return invalid("network_id");
  if (!partner.collectionNetworks.some(({ id }) => id === body.network_id)) return STALE;
  if (quote.outside_zones && body.accepts_pickup_outside_my_zones !== true)
    return invalid("accepts_pickup_outside_my_zones");
  return { quantity, maximumXof, dueNowXof };
}

/**
 * « Payer » (joinCampaign; B17; T32 to T34). The policy; the locks in T24's order: the zones and the switches, shared,
 * the account, what they said in the Plan d'achat the quote relies on, the plan, its shop's line, the shop's file and its address, shared; the policy again at the clock after
 * them (T1). Then, in turn: the place they already have, with its payment, as it is (F01); a payment not settled,
 * STATE_CONFLICT; someone of the shop's, a plan that takes nobody, and too many places not paid, as for a quote; what
 * they accepted (`consentOf`); fewer pieces free than it's for, or none (F02; `lacks`). The place is held from that
 * clock with all of them, its order at the plan's terms and its payment (T33).
 */
export async function joinCampaign(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { campaign_id: campaignId } = request.params as { campaign_id: string };
  const body = request.body as Join;
  return command(deps, request, reply, "joinCampaign", async (tx) => {
    const first = await joiner(deps, tx, request);
    if ("refusal" in first) return first;
    await lockGeography(tx, "shared");
    await lockSwitches(tx, "shared");
    // The account before the plan (T24): two « Payer » of its own are counted one after the other, whatever their plans.
    await tx`SELECT 1 FROM app.app_user WHERE id = ${first.userId} FOR NO KEY UPDATE`;
    // Before the plan too: a zone taken out there waits for this, or this for it (T18, ADR-112). A quote never changes.
    await tx`
      SELECT 1 FROM app.buying_plan_member m
      WHERE m.user_id = ${first.userId} AND m.buying_plan_id = (
        SELECT q.buying_plan_id FROM app.campaign_quote q WHERE q.id = ${body.quote_id} AND q.user_id = ${first.userId})
      FOR SHARE`;
    await lockCampaign(tx, campaignId);
    await lockSide(tx, campaignId);
    const who = await joiner(deps, tx, request);
    if ("refusal" in who) return who;
    const { userId, now } = who;

    const joined = async (resumed: boolean): Promise<Outcome> => {
      const place = await lastPlace(tx, campaignId, userId, now);
      if (place === null) throw new Error("campaign-join: a place went missing in its own transaction");
      const value = {
        participation: participationOf(place),
        resumed,
        server_time: contractInstant(now.epochMicroseconds),
      };
      return { ok: { status: 202, audience: "self", schema: "CampaignJoined", value, now } };
    };
    const last = await lastPlace(tx, campaignId, userId, now);
    if (last !== null && last.ended_because === null) return joined(true);
    if (await unsettled(tx, campaignId, userId)) return CONFLICT;
    if (who.ofItsShop) return OWN_SHOP;
    const plan = await planAt(tx, campaignId, now);
    const partner = partnerFor(deps, plan);
    if (partner === undefined) return CONFLICT;
    const limit = await placeLimit(tx, campaignId, userId, now);
    if (limit !== null) return limit;
    const consent = await consentOf(tx, body, { userId, plan, partner }, now);
    if ("refusal" in consent) return consent;
    const { quantity, maximumXof, dueNowXof } = consent;
    const short = lacks(plan, quantity);
    if (short !== null) return short;

    const orderId = await openOrder(
      tx,
      {
        source: "campaign",
        buyerId: userId,
        branchId: plan.branch_id,
        variantId: plan.variant_id,
        catalogVersion: plan.catalog_version,
        condition: plan.condition,
        paymentModel: plan.upfront,
        maximumXof,
        dueNowXof,
        buyerFeesXof: FEES_XOF,
      },
      now,
    );
    const placeId = newId("par");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.participation ${tx({
        id: placeId,
        campaign_id: campaignId,
        user_id: userId,
        quote_id: body.quote_id,
        quantity,
        network: body.network_id,
        order_id: orderId,
        taken_at: at,
        held_until: pgInstant(now.epochMicroseconds + PLACE_LIFETIME),
        version: 1,
        updated_at: at,
      })}`;
    const payment = await startPayment(tx, await lockOrder(tx, orderId), partner, now);
    if (payment.outcome !== "started") throw new Error("campaign-join: a new order already had a payment");
    await outbox(tx, {
      type: "participation.held",
      aggregateType: "participation",
      aggregateId: placeId,
      aggregateVersion: 1,
      requestId: request.id,
      now,
      payload: { campaign_id: campaignId },
    });
    return joined(false);
  });
}

/**
 * What else says whether the plan takes anyone, held still after its own lock: its shop's line (a unit missing), the
 * shop's file and its address, none of which this changes.
 */
async function lockSide(tx: Tx, campaignId: string): Promise<void> {
  const [plan] = await tx<{ branch_id: string; merchant_id: string; variant_id: string; condition: Condition }[]>`
    SELECT branch_id, merchant_id, variant_id, condition FROM app.campaign WHERE id = ${campaignId}`;
  if (plan === undefined) throw new Error("campaign-join: a plan went missing in its own transaction");
  await tx`
    SELECT 1 FROM app.branch_stock
    WHERE branch_id = ${plan.branch_id} AND variant_id = ${plan.variant_id} AND condition = ${plan.condition}
    FOR SHARE`;
  await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${plan.merchant_id} FOR SHARE`;
  await tx`SELECT 1 FROM app.branch WHERE id = ${plan.branch_id} FOR SHARE`;
}
