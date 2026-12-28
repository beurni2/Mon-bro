// What a decision about a shop's money does (spec §16, §17, §19; S07; T1, T9, T24, T32, T34, T38, T39, T41, T43, T54, T55;
// F14; FQ128; ADR-057, ADR-077; docs/plans/stage-4-disputes.md section 7, docs/plans/stage-4-paid-decisions.md
// section 8): it ends its case, for both sides at once, and moves the money. ./studio-decisions.ts previews and takes it.
//
// Given back while only the partner can say where the shop's money is, it's recorded instead, and nothing moves: the
// dispute goes on, so whatever comes back of that payout is held again. The partner's word commits first
// (./money/payout-word.ts); the worker's `case_decision.apply` then locks the case, its order after it (ADR-077), reads
// where the money is, and does what would have been done then, in its operator's words and name.

import type postgres from "postgres";
import { settlePlace } from "./campaign-places.ts";
import { outbox } from "./command.ts";
import { newId } from "./ids.ts";
import { finishJob, jobAt, jobDue, waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { openDebtCase } from "./money-recovery.ts";
import { giveBack, lockOrder, wouldGiveBack, type GivesBack, type PaidOrder } from "./money/paid-orders.ts";
import { bornByShare } from "./money/payment-word.ts";
import { unsurePayout } from "./money/payouts.ts";
import type { HoldReason } from "./money/shares.ts";
import { decideSide, sideOf, type CaseDecision, type HeldSide } from "./shop-side.ts";
import { addEvent, bumpCase, lockCaseAndOrder, type LockedCase } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { later, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** How long a preview may be applied. */
const PREVIEW_MS = 10 * 60_000;

/** What giving back would move. It `waits` while only the partner can say where the shop's money is: then, if it was paid. */
export interface Back extends GivesBack {
  readonly waits: boolean;
}

/**
 * That, under the order's lock. While only the partner can say where that money is, the shop is counted as paid: it's
 * what the decision does if it is.
 */
export async function backNow(tx: Tx, order: PaidOrder): Promise<Back> {
  const waits = (await unsurePayout(tx, order.id)) !== null;
  return { ...(await wouldGiveBack(tx, order, waits)), waits };
}

/** What an operator is shown before a decision: an end that isn't open has nothing here. */
interface Previewed {
  readonly caseId: string;
  readonly operatorId: string;
  readonly back: Back | null;
  readonly stillHeldBy: readonly HoldReason[] | null;
}
/** Keeps it, for ten minutes; its id. */
export async function keepPreview(tx: Tx, { caseId, operatorId, back, stillHeldBy }: Previewed, now: ServerNow) {
  const id = newId("dpv");
  const expiresAt = later(now.epochMicroseconds, PREVIEW_MS);
  await tx`
    INSERT INTO app.case_decision_preview ${tx({
      id,
      case_id: caseId,
      operator_id: operatorId,
      refund_xof: back?.refundXof ?? null,
      shop_loses_xof: back?.shopLosesXof ?? null,
      shop_owes_xof: back?.shopOwesXof ?? 0,
      waits_for_payout: back?.waits ?? false,
      still_held_by: stillHeldBy === null ? null : [...stillHeldBy],
      created_at: pgInstant(now.epochMicroseconds),
      expires_at: pgInstant(expiresAt),
    })}
  `;
  return { id, expiresAt };
}

/** A decision, as its operator made it. */
export interface Decided {
  readonly decision: CaseDecision;
  readonly previewId: string;
  readonly operatorId: string;
  readonly product: "returned" | "never_received" | null;
  /** What the buyer reads, none in a case they don't, what the shop does, and the internal reason. */
  readonly message: string | null;
  readonly shopMessage: string;
  readonly reason: string;
}
/** The case it's about, its lock held, then its order's. */
export interface AboutSale {
  readonly caseId: string;
  readonly held: LockedCase;
  readonly side: HeldSide;
  readonly order: PaidOrder;
}

/**
 * Ends the case as decided: the money, the shop's side, the case and its step; the case's version. Given back, `back` is
 * what the journal says of it now. On the buyer's appeal, it answers it, and its resolution takes the first one's place.
 */
export async function endCase(
  tx: Tx,
  { caseId, held, side, order }: AboutSale,
  { decision, previewId, operatorId, product, message, shopMessage, reason }: Decided,
  back: GivesBack | null,
  requestId: string,
  now: ServerNow,
): Promise<number> {
  if (back !== null) {
    const debtId = await giveBack(tx, order, caseId, now);
    await settlePlace(tx, order.id, now);
    if (order.paidBy !== null) await bornByShare(tx, order.paidBy, now);
    if (debtId !== null) await openDebtCase(tx, debtId, now);
  }
  const words = { message: shopMessage, operatorId, requestId };
  await decideSide(tx, side, { outcome: decision, notPaidXof: back?.shopLosesXof ?? 0 }, words, now);
  const contested = held.state === "appealed";
  const step = contested ? "appeal_answered" : "resolved";
  await addEvent(tx, caseId, { kind: step, text: message, photos: 0, operatorId }, now);
  const at = pgInstant(now.epochMicroseconds);
  const answers = tx`, appeal_answer = ${message}, appeal_reason = ${reason}, answered_by = ${operatorId},
                     answered_at = ${at}`;
  const version = await bumpCase(
    tx,
    caseId,
    now,
    tx`state = 'resolved', outcome = 'closed', decision = ${decision}, decision_preview_id = ${previewId},
       given_back_xof = ${back?.refundXof ?? 0}, product = ${product}, resolution_message = ${message},
       resolution_reason = ${reason}, resolved_by = ${operatorId}, resolved_at = ${at}, next_news_at = NULL
       ${contested ? answers : tx``}`,
  );
  // Whose buyer doesn't read it tells them nothing: their purchase does (T46).
  if (held.opened_by !== "buyer") return version;
  await outbox(tx, {
    type: "support_case.resolved",
    aggregateType: "support_case",
    aggregateId: caseId,
    aggregateVersion: version,
    requestId,
    now,
    payload: { case_id: caseId },
  });
  return version;
}

/** How often a decision that waits looks again by itself: the partner's word on that payout makes it look at once. */
const LOOKS_AGAIN_MS = 3_600_000;

/**
 * Records a decision to give back that waits for the partner's word: the case stays as it is, and only Studio reads of it
 * (T9). The case's version.
 */
export async function recordDecision(
  tx: Tx,
  caseId: string,
  { previewId, operatorId, product, message, shopMessage, reason }: Decided,
  now: ServerNow,
): Promise<number> {
  if (message === null)
    throw new Error("case-decisions: only a shop already paid makes a decision wait, so its buyer reads it");
  await tx`
    INSERT INTO app.waiting_decision ${tx({
      case_id: caseId,
      preview_id: previewId,
      product,
      message,
      shop_message: shopMessage,
      reason,
      decided_at: pgInstant(now.epochMicroseconds),
    })}
  `;
  await addEvent(tx, caseId, { kind: "decision_recorded", text: message, photos: 0, operatorId }, now);
  const looksAgain = later(now.epochMicroseconds, LOOKS_AGAIN_MS);
  await jobAt(tx, "case_decision.apply", caseId, newId("job"), looksAgain, now);
  return bumpCase(tx, caseId, now);
}

/** The worker's `case_decision.apply`: applies the decision that waits on a case, once the partner has said. */
export async function applyWaiting(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  return deps.sql.begin(async (tx) => {
    const outcome = await applyOnceKnown(tx, deps, job.subjectId);
    const now = await deps.clock.sample(tx);
    const kept = outcome === "waits" ? waitJob(tx, job, now, LOOKS_AGAIN_MS) : finishJob(tx, job, now);
    return (await kept) ? outcome : "superseded";
  });
}

/** The case of a sale whose decision to give back waits, the first made of them (FQ145). */
export async function firstWaiting(tx: Tx, orderId: string): Promise<string | undefined> {
  const [first] = await tx<{ case_id: string }[]>`
    SELECT w.case_id FROM app.waiting_decision w JOIN app.branch_case b ON b.case_id = w.case_id
    WHERE b.order_id = ${orderId} AND w.applied_at IS NULL ORDER BY w.decided_at, w.case_id COLLATE "C" LIMIT 1
  `;
  return first?.case_id;
}

async function applyOnceKnown(tx: Tx, deps: WorkerDeps, caseId: string): Promise<"over" | "waits" | "applied"> {
  const held = await lockCaseAndOrder(tx, caseId);
  const [waiting] = await tx<
    { operator_id: string; product: Decided["product"]; message: string; shop_message: string; reason: string }[]
  >`
    SELECT p.operator_id, w.product, w.message, w.shop_message, w.reason
    FROM app.waiting_decision w JOIN app.case_decision_preview p ON p.id = w.preview_id
    WHERE w.case_id = ${caseId} AND w.applied_at IS NULL
  `;
  if (held === undefined || waiting === undefined) return "over";
  const side = await sideOf(tx, caseId);
  if (side?.orderId == null) throw new Error("case-decisions: a decision that waits on a case without its sale");
  const order = await lockOrder(tx, side.orderId);
  const back = await backNow(tx, order);
  // In the order they were made: the first gives the money back, as each was previewed.
  if (back.waits || (await firstWaiting(tx, order.id)) !== caseId) return "waits";
  const now = await deps.clock.sample(tx);
  const { operator_id: operatorId, product, message, shop_message: shopMessage, reason } = waiting;
  // The decision is what gives all of it back, wherever it is; its sums are those of now.
  const { id: previewId } = await keepPreview(tx, { caseId, operatorId, back, stillHeldBy: null }, now);
  const decided: Decided = { decision: "given_back", previewId, operatorId, product, message, shopMessage, reason };
  await endCase(tx, { caseId, held, side, order }, decided, back, newId("req"), now);
  await tx`
    UPDATE app.waiting_decision SET applied_at = ${pgInstant(now.epochMicroseconds)} WHERE case_id = ${caseId}
  `;
  const next = await firstWaiting(tx, order.id);
  if (next !== undefined) await jobDue(tx, "case_decision.apply", next, newId("job"), now);
  return "applied";
}
