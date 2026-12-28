// A payment (the contract's Payment; spec §11, §15; T33, T34, T35; ADR-076, ADR-077; docs/plans/stage-4-payments.md):
// one instruction to the partner under one reference of ours, or a debit the partner made without one. This is its row
// and its history; ./payment-word.ts says what the partner's word does to it, and ./payment-jobs.ts asks the partner.

import type postgres from "postgres";
import { outbox } from "../command.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import { jobDue } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import type { PaidOrder } from "./paid-orders.ts";
import type { MovementStatus, PartnerAdapter } from "./partner.ts";
import type { Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** Which partner, and which of its environments: evidence from one says nothing of another's payments (T34). */
export type Partner = Pick<PartnerAdapter, "provider" | "environment" | "simulated">;

export type PaymentState = "pending" | "to_verify" | "confirmed" | "failed" | "reversed";
/** The contract's PaymentTrouble, but `no_answer`: the clock says that one, at each read (T55; FQ25). */
export type StoredTrouble =
  "answers_disagree" | "wrong_amount" | "not_asked" | "unknown_status" | "mismatch" | "taken_back";
/** What the partner last said: `not_received`, that it holds nothing under our reference. */
export type PartnerStatus = MovementStatus | "not_received";

/** A payment as its lock found it. */
export interface Payment {
  readonly id: string;
  readonly reference: string;
  readonly orderId: string | null;
  readonly state: PaymentState;
  readonly trouble: StoredTrouble | null;
  readonly debitId: string | null;
  /** What the partner took for it, once we recorded it. */
  readonly takenXof: number | null;
  /** Whether its debit was taken for another shop than its order's, or for one the partner doesn't name (F13). */
  readonly forAnotherShop: boolean;
  /** The partner's own reference: its debit's once there is one, else the last it named. */
  readonly providerReference: string | null;
  readonly partnerStatus: PartnerStatus | null;
  readonly sentAt: bigint | null;
  readonly askedAt: bigint | null;
  readonly settledAt: bigint | null;
  /** Since when its record has to be asked: something was heard that only it can settle, and its last answer is older. */
  readonly askSince: bigint | null;
  readonly version: number;
}

const COLUMNS = `p.id, p.reference, p.order_id, p.state, p.trouble, p.debit_id, d.taken_xof, p.for_another_shop,
  p.provider_reference, p.partner_status, p.version, ${["sent_at", "asked_at", "settled_at", "ask_since"]
    .map((column) => `(extract(epoch FROM p.${column}) * 1000000)::int8::text AS ${column}`)
    .join(", ")}`;

interface Row {
  id: string;
  reference: string;
  order_id: string | null;
  state: PaymentState;
  trouble: StoredTrouble | null;
  debit_id: string | null;
  taken_xof: string | null;
  for_another_shop: boolean;
  provider_reference: string | null;
  partner_status: PartnerStatus | null;
  version: number;
  sent_at: string | null;
  asked_at: string | null;
  settled_at: string | null;
  ask_since: string | null;
}
const paymentOf = (row: Row): Payment => ({
  id: row.id,
  reference: row.reference,
  orderId: row.order_id,
  state: row.state,
  trouble: row.trouble,
  debitId: row.debit_id,
  takenXof: row.taken_xof === null ? null : Number(row.taken_xof),
  forAnotherShop: row.for_another_shop,
  providerReference: row.provider_reference,
  partnerStatus: row.partner_status,
  sentAt: fromMicros(row.sent_at),
  askedAt: fromMicros(row.asked_at),
  settledAt: fromMicros(row.settled_at),
  askSince: fromMicros(row.ask_since),
  version: row.version,
});

/**
 * Locks a payment and those that repeat it, the first one first. Its order is locked before, when it has one (ADR-077),
 * so none is added meanwhile.
 */
export const lockPayments = (tx: Tx, paymentId: string) => paymentsFrom(tx, paymentId, tx`FOR UPDATE OF p`);
/** The same as they are, unlocked. */
export const readPayments = (tx: Tx, paymentId: string) => paymentsFrom(tx, paymentId, tx``);
async function paymentsFrom(tx: Tx, paymentId: string, locked: Sql): Promise<readonly [Payment, ...Payment[]]> {
  const [first, ...repeats] = await tx<Row[]>`
    SELECT ${tx.unsafe(COLUMNS)} FROM app.payment p LEFT JOIN app.debit d ON d.id = p.debit_id
    WHERE p.id = ${paymentId} OR p.repeats = ${paymentId}
    ORDER BY p.repeats IS NOT NULL, p.started_at, p.id
    ${locked}
  `;
  if (first === undefined) throw new Error("payments: no such payment");
  return [paymentOf(first), ...repeats.map(paymentOf)];
}

/** Whether only the partner can say how it ends, or whether it still says otherwise than we hold: the server asks. */
export const waitsForPartner = ({ state, debitId, trouble, askSince }: Payment): boolean =>
  state === "pending" ||
  (state === "to_verify" && (debitId === null || trouble === "answers_disagree")) ||
  askSince !== null;
/** The same of `w`, a payment as it's stored. */
export const partnerIsAskedOf = (tx: Tx) => tx`(
  w.state = 'pending' OR (w.state = 'to_verify' AND (w.debit_id IS NULL OR w.trouble = 'answers_disagree'))
  OR w.ask_since IS NOT NULL)`;

/**
 * The shop that a refund of `debit` names to the partner, and that its lines may name: its order's. None for a debit nobody
 * asked for, nor for one taken for another shop than its order's (F13).
 */
export const shopNamed = (tx: Tx, debit: Sql) => tx`(
  SELECT b.merchant_id FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id JOIN app.branch b ON b.id = o.branch_id
  WHERE p.debit_id = ${debit} AND NOT p.for_another_shop)`;

/**
 * Whether the partner's last word of a debit nobody asked for, `d` in the payment `p`, isn't what it took: it failed, or
 * another sum went back. Its record can't be asked, having no reference of ours, so nothing leaves it meanwhile. One in
 * progress, or in a code nobody mapped, says nothing of what moved.
 */
export const deniedUnasked = (tx: Tx) => tx`(
  p.order_id IS NULL AND NOT coalesce((
    SELECT e.said = 'confirmed' AND e.amount_xof = d.taken_xof FROM app.payment_event e
    WHERE e.payment_id = p.id AND e.provider_reference = p.provider_reference AND e.said NOT IN ('pending', 'unknown')
    ORDER BY e.seq DESC LIMIT 1), false))`;

/** What a payment's row is given. */
export type Columns = Readonly<Record<string, string | number | boolean | null>>;

/** Writes what changes on a payment as its lock found it, with its event when its state does. */
export async function changePayment(tx: Tx, payment: Payment, now: ServerNow, columns: Columns): Promise<void> {
  const state = (columns["state"] as PaymentState | undefined) ?? payment.state;
  const at = pgInstant(now.epochMicroseconds);
  const moved = await tx`
    UPDATE app.payment SET ${tx({ ...columns, version: payment.version + 1, updated_at: at })}
    WHERE id = ${payment.id} AND version = ${payment.version}
  `;
  if (moved.count !== 1) throw new Error("payments: the payment moved since it was read");
  if (state !== payment.state && state !== "pending") await said(tx, payment.id, state, payment.version + 1, now);
}

const said = (
  tx: Tx,
  paymentId: string,
  event: "started" | Exclude<PaymentState, "pending">,
  version: number,
  now: ServerNow,
) =>
  outbox(tx, {
    type: `payment.${event}`,
    aggregateType: "payment",
    aggregateId: paymentId,
    aggregateVersion: version,
    requestId: newId("req"),
    now,
    payload: { payment_id: paymentId },
  });

/** One step of its history (the contract's MoneyEvent). */
export interface Step {
  readonly kind:
    "created" | "sent" | "heard" | "asked" | "answered" | "no_answer" | "confirmed" | "failed" | "reversed";
  readonly said?: PartnerStatus;
  readonly effectiveAt?: bigint | null;
  readonly amountXof?: number;
  readonly byOperator?: string | null;
  readonly messageId?: string;
  readonly answerId?: string;
  /** The movement it's about, by the partner's own reference. */
  readonly providerReference?: string;
}

/** A step's columns, in a payment's history and in a refund's (./refunds.ts). */
export const stepOf = (step: Omit<Step, "kind"> & { readonly kind: string }, now: ServerNow) => ({
  kind: step.kind,
  at: pgInstant(now.epochMicroseconds),
  said: step.said ?? null,
  effective_at: step.effectiveAt == null ? null : pgInstant(step.effectiveAt),
  amount_xof: step.amountXof ?? null,
  by_operator: step.byOperator ?? null,
  message_id: step.messageId ?? null,
  answer_id: step.answerId ?? null,
  provider_reference: step.providerReference ?? null,
});

export async function addStep(tx: Tx, paymentId: string, step: Step, now: ServerNow): Promise<void> {
  await tx`INSERT INTO app.payment_event ${tx({ payment_id: paymentId, ...stepOf(step, now) })}`;
}

/** Writes a payment under a reference of its own; its id. */
async function insertPayment(tx: Tx, partner: Partner, now: ServerNow, columns: Columns): Promise<string> {
  const id = newId("pay");
  const at = pgInstant(now.epochMicroseconds);
  for (let draw = 0; draw < REFERENCE_DRAWS; draw += 1) {
    const made = await tx`
      INSERT INTO app.payment ${tx({
        id,
        reference: drawReference(),
        provider: partner.provider,
        environment: partner.environment,
        simulated: partner.simulated,
        started_at: at,
        version: 1,
        updated_at: at,
        ...columns,
      })}
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    `;
    if (made.length > 0) return id;
  }
  throw new Error("payments: no free reference after every draw");
}

/** What came of « Payer »: a new payment, or the one that isn't settled yet, whatever pressed it (T33; F01). */
export type Started =
  | { readonly outcome: "started" | "found"; readonly paymentId: string }
  /** The order waits for no payment: it ended, or it's paid. */
  | { readonly outcome: "not_open" | "paid" };

/**
 * Starts a payment for an order its caller has locked, reading the clock after (T1): its row, its reference and the job
 * that asks the partner for it, together. The partner is called once this is committed, with no transaction open (T24).
 */
export async function startPayment(tx: Tx, order: PaidOrder, partner: Partner, now: ServerNow): Promise<Started> {
  if (order.state !== "open") return { outcome: "not_open" };
  if (order.paidBy !== null) return { outcome: "paid" };
  // One that came into doubt after it had failed counts too: its buyer may well have paid.
  const [open] = await tx<{ id: string }[]>`
    SELECT id FROM app.payment
    WHERE order_id = ${order.id} AND state IN ('pending', 'to_verify') ORDER BY started_at, id LIMIT 1
  `;
  if (open !== undefined) return { outcome: "found", paymentId: open.id };
  const paymentId = await insertPayment(tx, partner, now, { order_id: order.id, state: "pending" });
  await addStep(tx, paymentId, { kind: "created" }, now);
  await said(tx, paymentId, "started", 1, now);
  await jobDue(tx, "payment.follow", paymentId, newId("job"), now);
  return { outcome: "started", paymentId };
}

/**
 * Writes the payment of a debit already recorded that no payment of ours asked for: the second one the partner made for
 * the same instruction, which `repeats` it, or one nobody asked for. Its id.
 */
export async function paymentOfDebit(tx: Tx, partner: Partner, now: ServerNow, columns: Columns): Promise<string> {
  const paymentId = await insertPayment(tx, partner, now, columns);
  await addStep(tx, paymentId, { kind: "created" }, now);
  await said(tx, paymentId, columns["state"] as Exclude<PaymentState, "pending">, 1, now);
  return paymentId;
}
