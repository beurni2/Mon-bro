// A refund (the contract's Refund; spec §13, §17; T24, T33, T39, T41, T43; ADR-077; docs/plans/stage-4-refunds.md):
// money the journal says a buyer is owed, given back by one instruction to the partner under one reference of ours. This
// is its row and its history, which it shares with a payout (./instructions.ts). Only ./journal.ts makes one, beside the
// entry that owes it, and finance makes one again; ./refund-word.ts says what the partner's word does to it, and
// ./refund-jobs.ts sends it.

import { reserveRefund, type RefundInstruction } from "@monbro/domain/money";
import type postgres from "postgres";
import { outbox } from "../command.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import { jobDue } from "../jobs.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import {
  addInstructionStep,
  heldOfRow,
  INSTRUCTION_COLUMNS,
  writeInstruction,
  type HeldInstruction,
  type InstructionRow,
  type InstructionStep,
} from "./instructions.ts";
import type { Columns } from "./payments.ts";

type Tx = postgres.TransactionSql;

/** The contract's RefundReason. */
export type RefundReason =
  | "price_difference"
  | "minimum_not_met"
  | "seller_cancelled"
  | "plan_cancelled"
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
export interface HeldRefund extends HeldInstruction {
  readonly debitId: string;
  readonly amountXof: number;
  readonly reason: RefundReason;
  readonly owedSince: bigint;
  readonly replaces: string | null;
  /** The shop's debt it waits for, or waited for (FQ128). */
  readonly waitsFor: string | null;
  /** Whether that money isn't all back: it can't leave. */
  readonly awaitsRecovery: boolean;
  readonly state: StoredRefundState;
  readonly trouble: StoredRefundTrouble | null;
}

interface Row extends InstructionRow<StoredRefundState, StoredRefundTrouble> {
  debit_id: string;
  amount_xof: string;
  reason: RefundReason;
  owed_since: string;
  replaces: string | null;
  waits_for: string | null;
  awaits_recovery: boolean;
}
const COLUMNS = `${INSTRUCTION_COLUMNS}, debit_id, amount_xof, reason, replaces, waits_for,
  coalesce(app.debt_left(waits_for) > 0, false) AS awaits_recovery,
  (extract(epoch FROM owed_since) * 1000000)::int8::text AS owed_since`;

/**
 * Locks a debit's refunds, the first owed first. What decides about the debit is locked before: its order, or itself
 * when it has none, then its payment (ADR-077), so none is added meanwhile.
 */
export async function lockRefunds(tx: Tx, debitId: string): Promise<readonly HeldRefund[]> {
  const rows = await tx<Row[]>`
    SELECT ${tx.unsafe(COLUMNS)} FROM app.refund WHERE debit_id = ${debitId} ORDER BY created_at, id FOR UPDATE
  `;
  return rows.map((row) => ({
    ...heldOfRow(row),
    debitId: row.debit_id,
    amountXof: Number(row.amount_xof),
    reason: row.reason,
    owedSince: fromMicros(row.owed_since) ?? 0n,
    replaces: row.replaces,
    waitsFor: row.waits_for,
    awaitsRecovery: row.awaits_recovery,
  }));
}

/** Whether it's still owed: neither confirmed nor closed. */
export const isOwed = ({ state }: HeldRefund): boolean =>
  state === "due" || state === "submitted" || state === "exception";
/**
 * Whether the partner may still give it back: it was sent and isn't closed as refused, even one its record says it never
 * had and that goes again (T41), or something heard since is still to be asked about.
 */
export const mayBePaid = (refund: HeldRefund): boolean =>
  isOwed(refund) && (refund.askSince !== null || (refund.sentAt !== null && refund.trouble !== "refused"));
/**
 * Whether more may have left for it than we count: the partner's record says otherwise than what we hold, or has
 * something to say of it still. No other refund of its debit leaves meanwhile (T39, T41).
 */
export const mayHaveLeft = ({ trouble, askSince }: Pick<HeldRefund, "trouble" | "askSince">): boolean =>
  trouble === "mismatch" || askSince !== null;

/** Writes what changes on a refund as its lock found it, with its event when it's one its buyer or Studio may be told of. */
export async function changeRefund(tx: Tx, refund: HeldRefund, now: ServerNow, columns: Columns): Promise<void> {
  await writeInstruction(tx, "refund", refund, now, columns);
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
export const addRefundStep = (tx: Tx, refundId: string, step: InstructionStep, now: ServerNow): Promise<void> =>
  addInstructionStep(tx, "refund", refundId, step, now);

/** What a refund gives back, and why. */
export interface Owed {
  readonly debitId: string;
  readonly amountXof: number;
  readonly reason: RefundReason;
  /** The shop's debt it waits for (FQ128): the partner's word that all of it is back sends it (./repayments.ts). */
  readonly waitsFor?: string | undefined;
  /** The one it takes the place of, already closed, whose hour it keeps, and whose debt, if it had one, is back. */
  readonly again?: HeldRefund;
}

/**
 * Makes a refund, due, under a reference of its own, with the job that sends it, unless it waits (T24, T41); its id. The debit's refunds
 * together never pass what it captured, less what the partner gave back by itself (T39; F12): its caller holds the lock
 * that decides about this money, so two can't both take what's left.
 */
export async function makeRefund(tx: Tx, owed: Owed, now: ServerNow): Promise<string> {
  const { debitId, amountXof, reason, waitsFor, again } = owed;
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
        waits_for: waitsFor ?? again?.waitsFor ?? null,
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
  if (waitsFor === undefined) await jobDue(tx, "refund.follow", id, newId("job"), now);
  return id;
}
