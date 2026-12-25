// Money the partner took back (the contract's money_recovery and payment_taken_back; spec §12, §17; S07, M19; T9, T24, T40,
// T42; F10's half; ADR-057, ADR-077; docs/plans/stage-4-disputes.md): the server opens a case for it by itself, so its
// shop learns why a sale's money left, and Studio follows what nobody bears yet. Its buyer reads nothing of it.
//
// It ends by itself too, once nothing is left to bear: at once, when what the sale still held covered all of it; or
// later, when a refund on its way gave nothing back after all, or a decision took the shop's share. That's settled under
// the order's lock, which comes after a case's (ADR-077), so a job of its own ends the case.

import type postgres from "postgres";
import { newId } from "./ids.ts";
import { finishJob, jobDue, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { heldOf } from "./money/journal.ts";
import type { PaidOrder } from "./money/paid-orders.ts";
import { decideSide, openSide, sideOf } from "./shop-side.ts";
import words from "./strings/pro.cases.json" with { type: "json" };
import { addEvent, bumpCase, insertCase, lockCaseAndOrder } from "./support-cases.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** A payment taken back, once what it still held covered what it could. */
interface TakenBack {
  readonly paymentId: string;
  /** The order it paid for, as its lock found it; null for a second debit, or one nobody asked for. */
  readonly order: PaidOrder | null;
  /** What nobody bears yet. */
  readonly left: number;
}

/**
 * Opens the case of a payment just taken back, and ends it at once when nothing is left to bear. None for a debit that
 * paid for no sale, when nothing is: no shop had anything of it, and nobody has anything to do. The order is locked.
 */
export async function openRecovery(tx: Tx, { paymentId, order, left }: TakenBack, now: ServerNow): Promise<void> {
  if (order === null && left === 0) return;
  const caseId = newId("cas");
  const at = pgInstant(now.epochMicroseconds);
  await insertCase(tx, {
    id: caseId,
    kind: "money_recovery",
    openedBy: "studio",
    payment: { payment_id: paymentId },
    at,
  });
  await addEvent(tx, caseId, { kind: "opened", text: null, photos: 0, operatorId: null }, now);
  if (order !== null) {
    const [branch] = await tx<{ id: string; merchantId: string }[]>`
      SELECT b.id, b.merchant_id AS "merchantId"
      FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${order.id}
    `;
    if (branch === undefined) throw new Error("money-recovery: an order without its branch");
    await openSide(tx, { caseId, branch, kind: "payment_taken_back", orderId: order.id }, newId("req"), now);
  }
  if (left === 0) await end(tx, caseId, order?.handedOver ?? false, now);
}

/** The case of a payment taken back of which nothing is left to bear, if it has one that goes on, ends soon. */
export async function recovered(tx: Tx, paymentId: string, now: ServerNow): Promise<void> {
  const [its] = await tx<{ id: string }[]>`
    SELECT id FROM app.support_case
    WHERE payment_id = ${paymentId} AND kind = 'money_recovery' AND state <> 'resolved'
  `;
  if (its !== undefined) await jobDue(tx, "money_recovery.end", its.id, newId("job"), now);
}

/** Ends it, and says so to its shop in our own words: nobody decided anything. Its lock is held, or it's just made. */
async function end(tx: Tx, caseId: string, handedOver: boolean, now: ServerNow): Promise<void> {
  await addEvent(tx, caseId, { kind: "resolved", text: null, photos: 0, operatorId: null }, now);
  const side = await sideOf(tx, caseId);
  if (side !== undefined) {
    const message = handedOver ? words.taken_back_after_handover : words.taken_back_before_handover;
    await decideSide(tx, side, { outcome: "closed" }, { message, requestId: newId("req") }, now);
  }
  await bumpCase(tx, caseId, now, tx`state = 'resolved', resolved_at = ${pgInstant(now.epochMicroseconds)}`);
}

/** The worker's `money_recovery.end`: ends the case, unless it's over or something is left to bear after all. */
export async function endRecovery(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  return deps.sql.begin(async (tx) => {
    const outcome = await endOnceBorne(tx, deps, job.subjectId);
    return (await finishJob(tx, job, await deps.clock.sample(tx))) ? outcome : "superseded";
  });
}

async function endOnceBorne(tx: Tx, deps: WorkerDeps, caseId: string): Promise<"over" | "left" | "ended"> {
  const held = await lockCaseAndOrder(tx, caseId);
  if (held === undefined || held.state === "resolved") return "over";
  const [about] = await tx<{ debit_id: string; handed_over: boolean }[]>`
    SELECT p.debit_id, o.handed_over_at IS NOT NULL AS handed_over
    FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id LEFT JOIN app.paid_order o ON o.id = p.order_id
    WHERE c.id = ${caseId}
  `;
  if (about === undefined) throw new Error("money-recovery: a case without its payment");
  if (((await heldOf(tx, about.debit_id)).reversals_to_allocate ?? 0) > 0) return "left";
  await end(tx, caseId, about.handed_over, await deps.clock.sample(tx));
  return "ended";
}
