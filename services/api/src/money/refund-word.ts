// What the partner's word does to a refund, and what a payment taken back does to its refunds (spec §13, §15, §17; T34,
// T39, T41, T56; F10, F12, F16; docs/plans/stage-4-refunds.md sections 4 and 6).
//
// The first is said once for a refund and a payout (./instruction-word.ts): here's what's a refund's own.

import type postgres from "postgres";
import { recovered } from "../money-recovery.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { mayLack } from "./differences.ts";
import { applyInstructionWord, askItsRecord, type InstructionCase, type InstructionKind } from "./instruction-word.ts";
import { heldOf, post, type Source } from "./journal.ts";
import { lockOrder, type PaidOrder } from "./paid-orders.ts";
import type { Word } from "./partner-talk.ts";
import { changePayment, deniedUnasked, lockPayments, type Partner, type Payment } from "./payments.ts";
import { mayBePaidOut } from "./payouts.ts";
import {
  addRefundStep,
  changeRefund,
  isOwed,
  lockRefunds,
  mayBePaid,
  mayHaveLeft,
  type HeldRefund,
} from "./refunds.ts";

type Tx = postgres.TransactionSql;

/**
 * What decides about a refund, locked: its order, the payment it gives back from, and that debit's refunds. A debit nobody
 * asked for has no order, nor a shop we named: it decides itself.
 */
export interface RefundCase extends InstructionCase {
  readonly partner: Partner;
  readonly order: PaidOrder | null;
  /** The payment whose debit it is: its own when the partner debited twice. */
  readonly payment: Payment;
  /** Whether that debit is in doubt, or its record is still to be asked: it then may never have been taken. */
  readonly paymentDoubted: boolean;
  /** Whether the shop may have been paid with it after all (./payouts.ts). */
  readonly paidOut: boolean;
  readonly its: HeldRefund;
  readonly refunds: readonly HeldRefund[];
  /** Whether a difference says that the partner may hold less of its payment than we count (F13). */
  readonly lacking: boolean;
  /** The debit's reference at the partner. */
  readonly collection: string;
}

/**
 * Locks the order, then the debit, its payment and its refunds (ADR-077), and reads the clock (T1). Only a refund of
 * this partner's, in this environment (T34).
 */
export async function lockRefund(tx: Tx, clock: Clock, partner: Partner, refundId: string): Promise<RefundCase> {
  const [of] = await tx<
    { debit_id: string; order_id: string | null; asked_for: string; collection: string; merchant: string | null }[]
  >`
    SELECT r.debit_id, d.order_id, coalesce(p.repeats, p.id) AS asked_for, d.provider_reference AS collection,
           b.merchant_id AS merchant
    FROM app.refund r JOIN app.debit d ON d.id = r.debit_id JOIN app.payment p ON p.debit_id = d.id
    LEFT JOIN app.paid_order o ON o.id = d.order_id LEFT JOIN app.branch b ON b.id = o.branch_id
    WHERE r.id = ${refundId} AND r.provider = ${partner.provider} AND r.environment = ${partner.environment}
  `;
  if (of === undefined) throw new Error("refund-word: no such refund at this partner");
  const { debit_id: debitId, collection, merchant } = of;
  const order = of.order_id === null ? null : await lockOrder(tx, of.order_id);
  await tx`SELECT 1 FROM app.debit WHERE id = ${debitId} FOR ${order === null ? tx`UPDATE` : tx`NO KEY UPDATE`}`;
  const payments = await lockPayments(tx, of.asked_for);
  const payment = payments.find((each) => each.debitId === debitId);
  if (payment === undefined) throw new Error("refund-word: a debit without its payment");
  const [last] = await tx<[{ denied: boolean }]>`
    SELECT ${deniedUnasked(tx)} AS denied FROM app.debit d JOIN app.payment p ON p.debit_id = d.id WHERE d.id = ${debitId}`;
  const paymentDoubted = payment.state !== "confirmed" || payments[0].askSince !== null || last.denied;
  // A payout pays the shop with the debit that paid the order: another debit's money has nothing to do with it.
  const paidOut = order?.paidBy === debitId && (await mayBePaidOut(tx, order.id));
  const own = named(await lockRefunds(tx, debitId), refundId);
  const lacking = await mayLack(tx, debitId);
  const now = await clock.sample(tx);
  return { partner, order, payment, paymentDoubted, paidOut, lacking, ...own, collection, merchant, now };
}
const named = (refunds: readonly HeldRefund[], refundId: string) => {
  const its = refunds.find(({ id }) => id === refundId);
  if (its === undefined) throw new Error("refund-word: the refund went missing");
  return { its, refunds };
};

/**
 * Whether money may leave the payment for this refund. Not while it's in doubt, since what the partner may never have
 * taken isn't given back; nor while more may have left it than we count, for the buyer or for the shop, since what's left
 * may then not be there; nor while a difference says so, whatever the partner's record answers (F13); nor before the money
 * its shop had been paid is all back (FQ128): another buyer's would pay it.
 */
export const mayLeave = ({
  its,
  paymentDoubted,
  paidOut,
  lacking,
  refunds,
}: Pick<RefundCase, "its" | "paymentDoubted" | "paidOut" | "lacking" | "refunds">): boolean =>
  !its.awaitsRecovery && !paymentDoubted && !paidOut && !lacking && !refunds.some(mayHaveLeft);

/** What's a refund's own when the partner's word is applied to it (./instruction-word.ts). */
export const REFUND: InstructionKind<RefundCase> = {
  table: "refund",
  isOpen: isOwed,
  change: changeRefund,
  again: async (tx, held) => ({ ...held, ...named(await lockRefunds(tx, held.its.debitId), held.its.id) }),
  post: (tx, { its, now }, movedAt) =>
    post(
      tx,
      its.debitId,
      { kind: "refund_confirmed", amount: its.amountXof },
      { id: its.id, happenedAt: movedAt },
      now,
    ),
  // It stays owed: finance has another made, or the partner's word changes.
  refuse: (tx, { its, now }, columns) =>
    changeRefund(tx, its, now, { ...columns, state: "exception", trouble: "refused", to_send: false }),
  // As before it first left. What was heard of this one itself is settled by the answer that says it never had it. A buyer
  // who has all their money again, since the partner took the payment back, waits for none of its shop's.
  mayGoAgain: (_tx, held) => {
    const others = held.refunds.filter(({ id }) => id !== held.its.id);
    const may = mayLeave({ ...held, refunds: others }) ? "goes" : "held";
    return Promise.resolve(held.its.awaitsRecovery && held.payment.state !== "reversed" ? "waits" : may);
  },
  concluded: closeTakenBack,
};

/** Applies the partner's word to a refund we asked for. */
export const applyRefundWord = (tx: Tx, held: RefundCase, word: Word): Promise<void> =>
  applyInstructionWord(tx, REFUND, held, word);
/** Has the partner's record asked about a refund, as soon as it may be, or in `afterMs`. */
export const askRefundRecord = (tx: Tx, refund: HeldRefund, now: ServerNow, afterMs?: number): Promise<void> =>
  askItsRecord(tx, REFUND, refund, now, afterMs);

// ---- A payment taken back (spec §17; F10): its buyer has all their money again.

/**
 * Takes what the partner took back out of what the debit still holds. A refund that nobody can still be given is
 * cancelled first: never sent, refused, or closed as one the partner never had. One on its way keeps its sum until it
 * ends. Gives what's left for someone to bear.
 */
export async function coverTakenBack(
  tx: Tx,
  debitId: string,
  handedOver: boolean,
  source: Source,
  now: ServerNow,
): Promise<number> {
  let refundsSent = 0;
  for (const refund of await lockRefunds(tx, debitId)) {
    if (!isOwed(refund)) continue;
    if (mayBePaid(refund)) {
      refundsSent += refund.amountXof;
      continue;
    }
    await changeRefund(tx, refund, now, { state: "cancelled", trouble: null, to_send: false });
    await addRefundStep(tx, refund.id, { kind: "cancelled" }, now);
  }
  const held = await heldOf(tx, debitId);
  const covers =
    (held.unexplained_funds ?? 0) +
    (held.customer_funds_pending ?? 0) +
    (held.buyer_refund_payable ?? 0) -
    refundsSent +
    (handedOver ? 0 : (held.conditional_merchant_payable ?? 0) + (held.merchant_eligible ?? 0));
  if (covers > 0 && (held.reversals_to_allocate ?? 0) > 0)
    await post(tx, debitId, { kind: "taken_back_covered", refundsSent, handedOver }, source, now);
  return (await heldOf(tx, debitId)).reversals_to_allocate ?? 0;
}

/** Ends a refund that gave nothing back, once its payment was taken back; with nothing left to bear, that's settled. */
async function closeTakenBack(tx: Tx, { its: refund, payment, order, now }: RefundCase): Promise<void> {
  if (payment.state !== "reversed" || !isOwed(refund) || mayBePaid(refund)) return;
  const source = { id: refund.id, happenedAt: now.epochMicroseconds };
  const left = await coverTakenBack(tx, refund.debitId, order?.handedOver ?? false, source, now);
  if (left > 0 || payment.trouble !== "taken_back") return;
  await changePayment(tx, payment, now, { trouble: null, trouble_since: null });
  await recovered(tx, payment.id, now);
}
