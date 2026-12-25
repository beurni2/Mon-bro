// What the partner's word does to a refund, and what a payment taken back does to its refunds (spec §13, §15, §17; T34,
// T39, T41, T56; F10, F12, F16; docs/plans/stage-4-refunds.md sections 4 and 6).
//
// - The money going back is recorded at once, whoever says so: a signed message, or the partner's record.
// - The rest is its record's to say. Another refund for the same sum can only follow its own « failed for good », so a
//   message that says one failed has the record asked, and changes nothing by itself.
// - Nothing is posted by guess: another sum, or a second one, waits for a person, and for the partner's statement.

import type postgres from "postgres";
import { newId } from "../ids.ts";
import { jobDue } from "../jobs.ts";
import { recovered } from "../money-recovery.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { later, pgInstant } from "../time/instants.ts";
import { heldOf, post, type Source } from "./journal.ts";
import { lockOrder, type PaidOrder } from "./paid-orders.ts";
import { RECORD_LAG_MS, type Answer, type Word } from "./partner-talk.ts";
import type { Movement } from "./partner.ts";
import {
  changePayment,
  lockPayments,
  type Columns,
  type Partner,
  type PartnerStatus,
  type Payment,
} from "./payments.ts";
import {
  addRefundStep,
  changeRefund,
  isOwed,
  lockRefunds,
  mayBePaid,
  type HeldRefund,
  type StoredRefundTrouble,
} from "./refunds.ts";

type Tx = postgres.TransactionSql;

/** What decides about a refund, locked: its order, the payment it gives back from, and that debit's refunds. */
export interface RefundCase {
  readonly partner: Partner;
  readonly order: PaidOrder;
  /** The payment whose debit it is: its own when the partner debited twice. */
  readonly payment: Payment;
  /** Whether that debit is in doubt, or its record is still to be asked: it then may never have been taken. */
  readonly paymentDoubted: boolean;
  readonly refund: HeldRefund;
  readonly refunds: readonly HeldRefund[];
  /** The debit's reference at the partner, and the shop's. */
  readonly collection: string;
  readonly merchant: string;
  readonly now: ServerNow;
}

/**
 * Locks the order, then the debit, its payment and its refunds (ADR-077), and reads the clock (T1). Only a refund of
 * this partner's, in this environment (T34). A debit nobody asked for has no order, nor a shop we know: it's given back
 * by slice 9.
 */
export async function lockRefund(tx: Tx, clock: Clock, partner: Partner, refundId: string): Promise<RefundCase> {
  const [of] = await tx<
    { debit_id: string; order_id: string; asked_for: string; collection: string; merchant: string }[]
  >`
    SELECT r.debit_id, d.order_id, coalesce(p.repeats, p.id) AS asked_for, d.provider_reference AS collection,
           b.merchant_id AS merchant
    FROM app.refund r JOIN app.debit d ON d.id = r.debit_id JOIN app.payment p ON p.debit_id = d.id
    JOIN app.paid_order o ON o.id = d.order_id JOIN app.branch b ON b.id = o.branch_id
    WHERE r.id = ${refundId} AND r.provider = ${partner.provider} AND r.environment = ${partner.environment}
  `;
  if (of === undefined) throw new Error("refund-word: no such refund of an order at this partner");
  const { debit_id: debitId, collection, merchant } = of;
  const order = await lockOrder(tx, of.order_id);
  await tx`SELECT 1 FROM app.debit WHERE id = ${debitId} FOR NO KEY UPDATE`;
  const payments = await lockPayments(tx, of.asked_for);
  const payment = payments.find((each) => each.debitId === debitId);
  if (payment === undefined) throw new Error("refund-word: a debit without its payment");
  const paymentDoubted = payment.state !== "confirmed" || payments[0].askSince !== null;
  const own = named(await lockRefunds(tx, debitId), refundId);
  return { partner, order, payment, paymentDoubted, ...own, collection, merchant, now: await clock.sample(tx) };
}
const named = (refunds: readonly HeldRefund[], refundId: string) => {
  const refund = refunds.find(({ id }) => id === refundId);
  if (refund === undefined) throw new Error("refund-word: the refund went missing");
  return { refund, refunds };
};
/** The case after what was just done: every lock is held, so nobody else changed it. */
const again = async (tx: Tx, held: RefundCase): Promise<RefundCase> => ({
  ...held,
  ...named(await lockRefunds(tx, held.refund.debitId), held.refund.id),
});

/** Whether a movement is the one we asked for. */
const asAsked = ({ refund, merchant }: RefundCase, movement: Movement): boolean =>
  movement.kind === "refund" &&
  movement.currency === "XOF" &&
  movement.merchant === merchant &&
  movement.reference === refund.reference &&
  movement.amount === refund.amountXof;
/** Whether it's the movement that paid it. */
const paid = (held: RefundCase, movement: Movement): boolean =>
  held.refund.state === "confirmed" &&
  held.refund.providerReference === movement.providerReference &&
  movement.status === "confirmed" &&
  asAsked(held, movement);

/** Applies the partner's word to a refund we asked for. */
export async function applyRefundWord(tx: Tx, first: RefundCase, word: Word): Promise<void> {
  let held = first;
  let ask = false;
  for (const movement of word.from === "message" ? [word.movement] : (word.movements ?? [])) {
    const before = await lastSaid(tx, held.refund, movement);
    const words = await says(tx, held, word, movement.status, movement);
    if (isOwed(held.refund) && movement.status === "confirmed" && asAsked(held, movement)) {
      await confirm(tx, held, movement, words);
      // It had said something else: its record says what's true.
      if (held.refund.trouble !== null) ask = true;
    } else {
      await write(tx, held, words);
      if (!settles(held, movement, before)) ask = true;
    }
    held = await again(tx, held);
  }
  if (word.from === "record") {
    if (word.movements === null || word.movements.length === 0) {
      const status = word.movements === null ? "unknown" : word.declined ? "failed" : "not_received";
      const words = await says(tx, held, word, status, null);
      if (word.latest) await write(tx, held, words);
      held = await again(tx, held);
    }
    if (word.latest) {
      await conclude(tx, held, word);
      await closeTakenBack(tx, await again(tx, held));
      return;
    }
  }
  if (ask) await askRefundRecord(tx, held.refund, held.now);
}

/**
 * Has the partner's record asked about a refund, as soon as it may be (as `askRecord` of ./payment-word.ts). One it
 * said it never had waits for that answer too, before it goes again.
 */
export async function askRefundRecord(tx: Tx, refund: HeldRefund, now: ServerNow): Promise<void> {
  await changeRefund(tx, refund, now, { ask_since: pgInstant(now.epochMicroseconds), to_send: false });
  await jobDue(tx, "refund.follow", refund.id, newId("job"), now);
}

/** The money went back, on the partner's word (T34): posted once, whole, at its own moment. */
async function confirm(tx: Tx, { refund, now }: RefundCase, movement: Movement, words: Columns): Promise<void> {
  const { effectiveAt, amount, providerReference } = movement;
  if (effectiveAt === null) throw new Error("refund-word: money that moved did so at some moment");
  const source = { id: refund.id, happenedAt: effectiveAt };
  await post(tx, refund.debitId, { kind: "refund_confirmed", amount }, source, now);
  await changeRefund(tx, refund, now, {
    ...words,
    state: "confirmed",
    // Another movement that wasn't what we asked is still there: its record says when it no longer is.
    trouble: refund.trouble === "mismatch" ? "mismatch" : null,
    to_send: false,
    provider_reference: providerReference,
    confirmed_at: pgInstant(effectiveAt),
  });
  await addRefundStep(tx, refund.id, { kind: "confirmed", effectiveAt, amountXof: amount }, now);
}

/** Whether a message leaves nothing for its record to settle: it says what we hold, or an older word (F04). */
function settles(held: RefundCase, movement: Movement, before: string | undefined): boolean {
  const { refund } = held;
  if (paid(held, movement)) return true;
  if (movement.status === "failed")
    return refund.trouble === "refused" || (!isOwed(refund) && refund.state !== "confirmed" && refund.trouble === null);
  if (movement.status !== "pending") return false;
  if (refund.state === "confirmed") return refund.providerReference === movement.providerReference;
  // In progress, said of one that had failed: an older word if it's that same movement's.
  return (isOwed(refund) && refund.trouble !== "refused") || before === "failed";
}

/** How a refund stands by what the partner's record says of it as a whole, once the money it moved is recorded. */
async function conclude(tx: Tx, held: RefundCase, answer: Answer): Promise<void> {
  const { refund, now } = held;
  const { movements, declined, askedAt } = answer;
  if (movements === null) {
    // A person looks. It says no more than no answer would, so it's still asked about.
    if (refund.state === "submitted") await write(tx, held, doubtful(refund, "unknown_status"));
    return;
  }
  // What it lacks, or says against what we hold, proves nothing before its record had the time to catch up.
  const caughtUp = [refund.sentAt, refund.askSince].every(
    (since) => since === null || askedAt >= later(since, RECORD_LAG_MS),
  );
  const columns: Columns = refund.askSince !== null && caughtUp ? { ask_since: null } : {};
  if (!isOwed(refund)) {
    const own = movements.filter((movement) => paid(held, movement)).length;
    const agreed =
      own === (refund.state === "confirmed" ? 1 : 0) &&
      movements.every((movement) => movement.status === "failed" || paid(held, movement));
    // What it lacks may still come. Money that moved besides the one that paid, or may, it says already.
    const besides = movements.some(
      ({ status, providerReference }) =>
        refund.state === "confirmed" && status !== "failed" && providerReference !== refund.providerReference,
    );
    // How it ended stays, and a person looks.
    const trouble = agreed ? null : caughtUp || besides ? "mismatch" : refund.trouble;
    return write(tx, held, { ...columns, ...(trouble === refund.trouble ? {} : { trouble }) });
  }

  const stands = await standing(tx, held, movements, declined, caughtUp);
  await write(tx, held, { ...columns, ...stands });
  if (stands["trouble"] === "refused") await addRefundStep(tx, refund.id, { kind: "failed" }, now);
  // Sent again now, the same instruction under the same reference (T41).
  if (stands["to_send"] === true) await jobDue(tx, "refund.follow", refund.id, newId("job"), now);
}

/** How one still owed then stands; nothing when it stands so already. */
async function standing(
  tx: Tx,
  held: RefundCase,
  movements: readonly Movement[],
  declined: boolean,
  caughtUp: boolean,
): Promise<Columns> {
  const { refund } = held;
  const some = (status: Movement["status"]) => movements.some((movement) => movement.status === status);
  // Money that moved, or is to, and isn't what we asked: what was asked and moved is confirmed already.
  if (
    some("confirmed") ||
    some("reversed") ||
    movements.some((movement) => movement.status !== "failed" && !asAsked(held, movement))
  )
    return doubtful(refund, "mismatch");
  if (some("unknown")) return doubtful(refund, "unknown_status");
  if (some("pending")) return refund.state === "submitted" ? {} : { state: "submitted", trouble: null };
  // Nothing it holds gave the money back. But what it told us of, and has no trace of, may have; and so may one it had
  // said was done.
  const told = await tx<{ named: string | null; moved: boolean }[]>`
    SELECT provider_reference AS named, bool_or(said IN ('confirmed', 'reversed')) AS moved FROM app.refund_event
    WHERE refund_id = ${refund.id} AND said IS NOT NULL GROUP BY provider_reference
  `;
  const held_ = new Set(movements.map(({ providerReference }) => providerReference));
  if (told.some(({ named: each, moved }) => moved || (each !== null && !held_.has(each))))
    return caughtUp ? doubtful(refund, "mismatch") : {};
  if (declined || movements.length > 0) return doubtful(refund, "refused");
  // It never had it, unless it's the one it turned down as it was asked, of which it holds nothing either.
  return refund.trouble === "refused" || !caughtUp ? {} : { state: "submitted", trouble: null, to_send: true };
}

const write = async (tx: Tx, { refund, now }: RefundCase, columns: Columns): Promise<void> => {
  if (Object.keys(columns).length > 0) await changeRefund(tx, refund, now, columns);
};
const doubtful = (refund: HeldRefund, trouble: StoredRefundTrouble): Columns =>
  refund.trouble === trouble ? {} : { state: "exception", trouble, to_send: false };

/**
 * Keeps what it says of a refund: a step of its history, unless it's an answer that says the same again. Gives the
 * columns that say it was the last word.
 */
async function says(
  tx: Tx,
  { refund, now }: RefundCase,
  word: Word,
  status: PartnerStatus,
  movement: Movement | null,
): Promise<Columns> {
  const step = {
    said: status,
    effectiveAt: movement?.effectiveAt ?? null,
    ...(movement === null ? {} : { amountXof: movement.amount, providerReference: movement.providerReference }),
  };
  if (word.from === "message")
    await addRefundStep(tx, refund.id, { kind: "heard", messageId: word.messageId, ...step }, now);
  else if (word.byPerson || (await lastSaid(tx, refund, movement)) !== status)
    await addRefundStep(tx, refund.id, { kind: "answered", answerId: word.answerId, ...step }, now);
  // In progress, said by a message after how it ended, is an older word that arrives late (F04).
  if (word.from === "message" && status === "pending" && (!isOwed(refund) || refund.trouble === "refused")) return {};
  return {
    partner_status: status,
    partner_heard_at: pgInstant(now.epochMicroseconds),
    partner_effective_at: movement?.effectiveAt == null ? null : pgInstant(movement.effectiveAt),
    // What it names, it has: nothing is sent again.
    ...(movement === null || refund.state === "confirmed"
      ? {}
      : { provider_reference: movement.providerReference, to_send: false }),
  };
}

/** What the partner last said of a movement, in the refund's history; of the refund itself, for an answer without one. */
async function lastSaid(tx: Tx, refund: HeldRefund, movement: Movement | null): Promise<string | undefined> {
  const its = movement?.providerReference ?? null;
  const [last] = await tx<{ said: string }[]>`
    SELECT said FROM app.refund_event
    WHERE refund_id = ${refund.id} AND said IS NOT NULL
      AND (${its}::text IS NULL OR provider_reference IS NULL OR provider_reference = ${its}::text)
    ORDER BY seq DESC LIMIT 1
  `;
  return last?.said;
}

// ---- A payment taken back (spec §17; F10): its buyer has all their money again.

/**
 * Takes what the partner took back out of what the debit still holds. A refund that nobody can still be given is
 * cancelled first: never sent, refused, or never received. One on its way keeps its sum until it ends. Gives what's
 * left for someone to bear.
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
async function closeTakenBack(tx: Tx, { refund, payment, order, now }: RefundCase): Promise<void> {
  if (payment.state !== "reversed" || !isOwed(refund) || mayBePaid(refund)) return;
  const source = { id: refund.id, happenedAt: now.epochMicroseconds };
  const left = await coverTakenBack(tx, refund.debitId, order.handedOver, source, now);
  if (left > 0 || payment.trouble !== "taken_back") return;
  await changePayment(tx, payment, now, { trouble: null, trouble_since: null });
  await recovered(tx, payment.id, now);
}
