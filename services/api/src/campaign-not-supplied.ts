// « Je ne peux pas fournir » (the contract's reportPurchaseNotSupplied; M16; spec §12, §13; F12; T1, T6, T7, T20, T22, T24,
// T34, T36, T39, T54; FQ140; docs/plans/stage-6-not-supplied.md). A plan succeeded, a buyer waits for their piece, and the
// shop hasn't got it. Whoever may publish plans there says so once, with a reason Mon Bro alone reads: the buyer's place
// ends, its order with it, all that's left of what they paid for the product is owed back (./campaign-places.ts), and a
// case opens for Mon Bro (./purchase-cases.ts), in one transaction. The purchase reads ended from that instant; a job
// gives its unit back to the shop's stock (./campaign-end.ts `endPurchase`). Nobody else's price moves (T36).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { keyless, receiptOf } from "./branch-campaigns.ts";
import { publisher } from "./campaign-drafts.ts";
import { lockCampaign } from "./campaign-end.ts";
import { endPlace } from "./campaign-places.ts";
import { runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { lockOrder } from "./money/paid-orders.ts";
import { openUnsupplied } from "./purchase-cases.ts";
import { atBranch, purchaseAtCounter } from "./purchases.ts";
import { pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The place in a plan this purchase was made from; none for any other purchase. It names its plan and order for good. */
async function placeOf(
  tx: Tx,
  purchaseId: string,
): Promise<{ readonly campaign_id: string; readonly order_id: string } | undefined> {
  const [place] = await tx<{ campaign_id: string; order_id: string }[]>`
    SELECT its.campaign_id, its.order_id
    FROM app.purchase p
    JOIN app.reservation r ON r.id = p.reservation_id
    JOIN app.participation its ON its.id = r.participation_id
    WHERE p.id = ${purchaseId}`;
  return place;
}

/**
 * Says that this buyer's piece can't be supplied, under its key (T54): the policy; the plan's lock, then the order's, which
 * the handover, a case and the partner's word wait for too; the policy again at the clock after them (T1). A purchase that
 * no plan made, or that was handed over or ended, STATE_CONFLICT; another branch's, NOT_FOUND, with a key or without (T7).
 * A shop that may publish no more may still say it, and so may one whose customer has a case open: their money goes back now.
 */
export async function reportPurchaseNotSupplied(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { purchase_id: purchaseId } = request.params as { purchase_id: string };
  const { reason } = request.body as { readonly reason: string };
  const unseen = async (tx: Tx, branchId: string): Promise<Refusing> =>
    (await atBranch(tx, purchaseId, branchId)) ? undefined : { refusal: "NOT_FOUND" };
  const receipt = receiptOf(deps, request, "reportPurchaseNotSupplied", unseen);
  if (receipt.key === undefined) return keyless(deps, reply, receipt.mayReplay);
  return runCommand(deps, reply, { ...receipt, key: receipt.key }, async (tx): Promise<Outcome> => {
    const first = await publisher(deps, tx, request, false);
    if ("refusal" in first) return first;
    const missing = await unseen(tx, first.branchId);
    if (missing) return missing;
    const place = await placeOf(tx, purchaseId);
    if (place === undefined) return { refusal: "STATE_CONFLICT" };
    await lockCampaign(tx, place.campaign_id);
    const order = await lockOrder(tx, place.order_id);
    const who = await publisher(deps, tx, request);
    if ("refusal" in who) return who;
    const { now } = who;
    // Its buyer's place ends with its order, whatever ended them, so the order says it for both (migration 0088).
    if (order.state !== "successful" || order.handedOver) return { refusal: "STATE_CONFLICT" };
    const placeId = await endPlace(tx, place.order_id, "not_supplied", request.id, now);
    await tx`
      INSERT INTO app.not_supplied ${tx({
        participation_id: placeId,
        purchase_id: purchaseId,
        reason,
        said_by: receipt.callerId,
        request_id: request.id,
        said_at: pgInstant(now.epochMicroseconds),
      })}`;
    await openUnsupplied(tx, place.order_id, now);
    const value = await purchaseAtCounter(tx, deps, purchaseId, now);
    return { ok: { status: 201, audience: "branch", schema: "BranchPurchase", value, now } };
  });
}
