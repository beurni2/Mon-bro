// Leaving a Plan d'offre (the contract's cancelParticipation; « Annuler ma participation », B20; spec §11, §13; F06; T1, T3,
// T7, T24, T34, T35, T39, T54; docs/plans/stage-6-leave.md). Until the plan's `cancel_before`, whoever has a place gives it
// back: it's free at once, and its order ends with it in the same transaction, which owes back all that was paid for the
// product. A payment not settled yet leaves the place too: whatever the partner takes for it later goes back whole
// (./campaign-places.ts). No partner is called here: what's owed leaves by a job, as any refund does.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { lockCampaign } from "./campaign-end.ts";
import { endPlace } from "./campaign-places.ts";
import { idempotencyKey, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { lockOrder } from "./money/paid-orders.ts";
import { mayLeave, participationOf, placesAt, type Place } from "./participations.ts";
import { allowed, type Refused } from "./pro.ts";
import { callerId } from "./reservations.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The place the path names, as it reads now, to its own buyer alone (T6); another's isn't there (T7). */
async function owned(
  deps: Deps,
  tx: Tx,
  request: FastifyRequest,
): Promise<{ readonly place: Place; readonly now: ServerNow } | Refused> {
  const { participation_id: id } = request.params as { participation_id: string };
  const who = await allowed(deps, tx, request, { action: "app.call" }, false);
  if ("refusal" in who) return who;
  const [place] = await placesAt(tx, tx`r.id = ${id} AND r.user_id = ${who.person.userId}`, who.now);
  return place === undefined ? { refusal: "NOT_FOUND" } : { place, now: who.now };
}

/**
 * Leaves the plan (cancelParticipation), under its key (T54): the policy; the plan's lock, which a close and a payment's
 * word wait for too, then its order's; the policy again, with the place as it reads at the clock after them (T1). From
 * the plan's `cancel_before` on (T3), or once the place or the plan has ended, STATE_CONFLICT.
 */
export async function cancelParticipation(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const its = await owned(deps, tx, request);
    return "refusal" in its ? its : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "cancelParticipation",
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await owned(deps, tx, request);
    if ("refusal" in first) return first;
    const { id, campaign_id: campaignId, order_id: orderId } = first.place;
    await lockCampaign(tx, campaignId);
    await lockOrder(tx, orderId);
    const its = await owned(deps, tx, request);
    if ("refusal" in its) return its;
    const { place, now } = its;
    if (!mayLeave(place)) return { refusal: "STATE_CONFLICT" };
    await endPlace(tx, orderId, "buyer_cancelled", request.id, now);
    const [left] = await placesAt(tx, tx`r.id = ${id}`, now);
    if (left === undefined) throw new Error("campaign-leave: a place went missing in its own transaction");
    const value = { participation: participationOf(left), server_time: contractInstant(now.epochMicroseconds) };
    return { ok: { status: 201, audience: "self", schema: "ParticipationCancelled", value, now } };
  });
}
