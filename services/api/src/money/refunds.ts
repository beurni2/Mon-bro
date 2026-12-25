// A refund (the contract's Refund; spec §13, §17; T24, T33, T39, T41, T43; ADR-077; docs/plans/stage-4-refunds.md):
// money the journal says a buyer is owed, given back by one instruction to the partner under one reference of ours. This
// is its row and its history. Only ./journal.ts makes one, beside the entry that owes it, and finance makes one again;
// ./refund-word.ts says what the partner's word does to it, and ./refund-jobs.ts sends it.

import { reserveRefund, type RefundInstruction } from "@monbro/domain/money";
import type postgres from "postgres";
import { outbox } from "../command.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import { jobDue } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import { stepOf, type Columns, type Step } from "./payments.ts";

type Tx = postgres.TransactionSql;

/** The contract's RefundReason. */
export type RefundReason =
  | "price_difference"
  | "minimum_not_met"
  | "seller_cancelled"
  | "buyer_cancelled"
  | "not_supplied"
  | "no_place"
  | "amount_mismatch"
  | "not_asked"
  | "dispute";

/** The domain's states, less `pending`: whether the partner said it has it is its last word, beside. */
export type StoredRefundState = Exclude<RefundInstruction["state"], "pending">;
/** The contract's RefundTrouble, but `late`: the clock says that one, at each read (T55; FQ126). */
export type StoredRefundTrouble = "refused" | "unknown_status" | "mismatch";

/** A refund as its lock found it. */
export interface HeldRefund {
  readonly id: string;
  readonly reference: string;
  readonly debitId: string;
  readonly amountXof: number;
  readonly reason: RefundReason;
  readonly owedSince: bigint;
  readonly replaces: string | null;
  readonly state: StoredRefundState;
  readonly trouble: StoredRefundTrouble | null;
  /** Whether the worker sends its instruction next, for the first time or again. */
  readonly toSend: boolean;
  readonly sentAt: bigint | null;
  readonly askedAt: bigint | null;
  /** Since when its record has to be asked: something was heard that only it can settle. */
  readonly askSince: bigint | null;
  /** The partner's own reference: the movement's that paid it once there is one, else the last it named. */
  readonly providerReference: string | null;
  readonly version: number;
}

interface Row {
  id: string;
  reference: string;
  debit_id: string;
  amount_xof: string;
  reason: RefundReason;
  owed_since: string;
  replaces: string | null;
  state: StoredRefundState;
  trouble: StoredRefundTrouble | null;
  to_send: boolean;
  sent_at: string | null;
  asked_at: string | null;
  ask_since: string | null;
  provider_reference: string | null;
  version: number;
}
const COLUMNS = `id, reference, debit_id, amount_xof, reason, replaces, state, trouble, to_send, provider_reference,
  version, ${["owed_since", "sent_at", "asked_at", "ask_since"]
    .map((column) => `(extract(epoch FROM ${column}) * 1000000)::int8::text AS ${column}`)
    .join(", ")}`;

/**
 * Locks a debit's refunds, the first owed first. What decides about the debit is locked before: its order, or itself
 * when it has none, then its payment (ADR-077), so none is added meanwhile.
 */
export async function lockRefunds(tx: Tx, debitId: string): Promise<readonly HeldRefund[]> {
  const rows = await tx<Row[]>`
    SELECT ${tx.unsafe(COLUMNS)} FROM app.refund WHERE debit_id = ${debitId} ORDER BY created_at, id FOR UPDATE
  `;
  return rows.map((row) => ({
    id: row.id,
    reference: row.reference,
    debitId: row.debit_id,
    amountXof: Number(row.amount_xof),
    reason: row.reason,
    owedSince: fromMicros(row.owed_since) ?? 0n,
    replaces: row.replaces,
    state: row.state,
    trouble: row.trouble,
    toSend: row.to_send,
    sentAt: fromMicros(row.sent_at),
    askedAt: fromMicros(row.asked_at),
    askSince: fromMicros(row.ask_since),
    providerReference: row.provider_reference,
    version: row.version,
  }));
}

/** Whether it's still owed: neither confirmed nor closed. */
export const isOwed = ({ state }: HeldRefund): boolean =>
  state === "due" || state === "submitted" || state === "exception";
/**
 * Whether the partner may still give it back: sent, and neither refused nor said never to have reached it, or
 * something heard since is still to be asked about.
 */
export const mayBePaid = (refund: HeldRefund): boolean =>
  isOwed(refund) && (refund.askSince !== null || (!refund.toSend && refund.trouble !== "refused"));
/**
 * Whether more may have left for it than we count: the partner's record says otherwise than what we hold, or has
 * something to say of it still. No other refund of its debit leaves meanwhile (T39, T41).
 */
export const mayHaveLeft = ({ trouble, askSince }: Pick<HeldRefund, "trouble" | "askSince">): boolean =>
  trouble === "mismatch" || askSince !== null;
/** Whether there's something to hear of it: how it ends, or what its record says of something heard since. */
export const waitsForPartner = (refund: HeldRefund): boolean =>
  refund.state === "due" ||
  refund.state === "submitted" ||
  refund.trouble === "unknown_status" ||
  refund.askSince !== null;

/** Writes what changes on a refund as its lock found it, with its event when it's one its buyer or Studio may be told of. */
export async function changeRefund(tx: Tx, refund: HeldRefund, now: ServerNow, columns: Columns): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const moved = await tx`
    UPDATE app.refund SET ${tx({ ...columns, version: refund.version + 1, updated_at: at })}
    WHERE id = ${refund.id} AND version = ${refund.version}
  `;
  if (moved.count !== 1) throw new Error("refunds: the refund moved since it was read");
  const state = columns["state"] as StoredRefundState | undefined;
  if (state === undefined || state === refund.state) return;
  if (state === "confirmed" || state === "cancelled") await said(tx, refund.id, state, refund.version + 1, now);
  if (state === "exception") await said(tx, refund.id, "to_verify", refund.version + 1, now);
}

const said = (
  tx: Tx,
  refundId: string,
  event: "owed" | "confirmed" | "to_verify" | "cancelled",
  version: number,
  now: ServerNow,
) =>
  outbox(tx, {
    type: `refund.${event}`,
    aggregateType: "refund",
    aggregateId: refundId,
    aggregateVersion: version,
    requestId: newId("req"),
    now,
    payload: { refund_id: refundId },
  });

/** One step of its history (the contract's MoneyEvent). */
export type RefundStep = Omit<Step, "kind"> & {
  readonly kind: Exclude<Step["kind"], "reversed"> | "cancelled" | "followed" | "relaunched";
  /** The operator's reason or note. */
  readonly note?: string;
};
export async function addRefundStep(tx: Tx, refundId: string, step: RefundStep, now: ServerNow): Promise<void> {
  await tx`INSERT INTO app.refund_event ${tx({ refund_id: refundId, ...stepOf(step, now), note: step.note ?? null })}`;
}

/** What a refund gives back, and why. */
export interface Owed {
  readonly debitId: string;
  readonly amountXof: number;
  readonly reason: RefundReason;
  /** The one it takes the place of, already closed, whose hour it keeps. */
  readonly again?: HeldRefund;
}

/**
 * Makes a refund, due, under a reference of its own, with the job that sends it (T24, T41); its id. The debit's refunds
 * together never pass what it captured, less what the partner gave back by itself (T39; F12): its caller holds the lock
 * that decides about this money, so two can't both take what's left.
 */
export async function makeRefund(tx: Tx, owed: Owed, now: ServerNow): Promise<string> {
  const { debitId, amountXof, reason, again } = owed;
  const [debit] = await tx<
    { provider: string; environment: string; simulated: boolean; captured: string; reversed: string }[]
  >`
    SELECT d.provider, d.environment, d.simulated,
           (d.taken_xof - coalesce(sum(app.journal_change(l.account, l.side, l.amount_xof))
                                   FILTER (WHERE l.account = 'buyer_fees'), 0))::text AS captured,
           coalesce(sum(l.amount_xof) FILTER (WHERE j.kind = 'payment_taken_back' AND l.account = 'partner_clearing'),
                    0)::text AS reversed
    FROM app.debit d JOIN app.journal_entry j ON j.debit_id = d.id JOIN app.journal_line l ON l.entry_id = j.id
    WHERE d.id = ${debitId} GROUP BY d.id
  `;
  if (debit === undefined) throw new Error("refunds: no such debit");
  const principal = { captured: Number(debit.captured), reversed: Number(debit.reversed) };
  const others = await tx<{ amount: number; state: StoredRefundState }[]>`
    SELECT amount_xof::float8 AS amount, state FROM app.refund WHERE debit_id = ${debitId}
  `;
  reserveRefund(principal, others, amountXof);

  const id = newId("rfd");
  const at = pgInstant(now.epochMicroseconds);
  let made = false;
  for (let draw = 0; !made && draw < REFERENCE_DRAWS; draw += 1) {
    const rows = await tx`
      INSERT INTO app.refund ${tx({
        id,
        reference: drawReference(),
        provider: debit.provider,
        environment: debit.environment,
        simulated: debit.simulated,
        debit_id: debitId,
        amount_xof: amountXof,
        currency: "XOF",
        reason,
        owed_since: again === undefined ? at : pgInstant(again.owedSince),
        created_at: at,
        replaces: again?.id ?? null,
        state: "due",
        to_send: true,
        version: 1,
        updated_at: at,
      })}
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    `;
    made = rows.length > 0;
  }
  if (!made) throw new Error("refunds: no free reference after every draw");
  await addRefundStep(tx, id, { kind: "created" }, now);
  await said(tx, id, "owed", 1, now);
  await jobDue(tx, "refund.follow", id, newId("job"), now);
  return id;
}
