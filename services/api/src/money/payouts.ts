// A payout to a shop (the contract's StudioPayout; spec §16; S11; T24, T33, T41, T43; FQ124; ADR-077;
// docs/plans/stage-4-settlements.md section 3): some of one branch's sales, whole shares, paid on its merchant's one
// account by one instruction to the partner, under one reference of ours. This is its row, its sales and its history,
// which it shares with a refund (./instructions.ts). The worker prepares it and sends it (./payout-jobs.ts); in between
// an operator decides that it leaves (../studio-payouts.ts); ./payout-word.ts says what the partner's word does to it.

import type postgres from "postgres";
import { outbox } from "../command.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import type { ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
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
import type { Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** How many sales one payout pays at most (the contract's StudioPayout). */
export const MOST_SALES = 200;

/** `dropped`: its last sale was held before it was sent, and nobody reads it any more. */
export type StoredPayoutState = "preparing" | "submitted" | "confirmed" | "exception" | "refused" | "dropped";
/** The contract's PayoutTrouble, but `no_answer`: the clock says that one, at each read (T55; FQ126). */
export type StoredPayoutTrouble = "unknown_status" | "mismatch";

/** The contract's PayoutState. */
export type PayoutState = "preparing" | "sent" | "paid" | "to_verify" | "refused";

/** How long after it was sent a payout that isn't settled has had no answer (FQ126, as a refund's). */
const SETTLED_WITHIN = "24 hours";
/**
 * The state `p` reads as at `at` (T1). One paid or refused that the partner has contradicted since is to be verified too:
 * how it ended is no longer sure, and someone has to look.
 */
export const payoutStateAt = (tx: Tx, at: Sql | string) => tx`(
  CASE WHEN p.state = 'preparing' THEN 'preparing'
       WHEN p.trouble IS NOT NULL
            OR CASE WHEN p.state = 'submitted' THEN p.approved_at ELSE p.ask_since END + ${SETTLED_WITHIN}::interval <= ${at}
         THEN 'to_verify'
       WHEN p.state = 'confirmed' THEN 'paid'
       WHEN p.state = 'refused' THEN 'refused'
       ELSE 'sent' END)`;

/** A payout as its lock found it. */
export interface HeldPayout extends HeldInstruction {
  readonly state: StoredPayoutState;
  readonly trouble: StoredPayoutTrouble | null;
  /** What it pays: 0 until it's sent, since its sales may still change. */
  readonly amountXof: number;
}

/** Locks payouts, in their ids' order (ADR-077). What decides about their sales is locked before: each one's order. */
export async function lockPayouts(tx: Tx, payoutIds: readonly string[]): Promise<readonly HeldPayout[]> {
  const rows = await tx<(InstructionRow<StoredPayoutState, StoredPayoutTrouble> & { amount_xof: string | null })[]>`
    SELECT ${tx.unsafe(INSTRUCTION_COLUMNS)}, amount_xof FROM app.payout WHERE id = ANY (${[...payoutIds]})
    ORDER BY id COLLATE "C" FOR UPDATE
  `;
  return rows.map((row) => ({ ...heldOfRow(row), amountXof: Number(row.amount_xof ?? 0) }));
}

/** Whether the partner may still say how it ends: it was sent, and it's neither paid nor refused. */
export const isOnItsWay = ({ state }: Pick<HeldPayout, "state">): boolean =>
  state === "submitted" || state === "exception";

/**
 * Whether a person may ask the partner about it: its instruction left, and something is still to be settled, whether or
 * not it ended. ./payout-reads.ts says the same in SQL.
 */
export const canAsk = (payout: Pick<HeldPayout, "state" | "trouble" | "askSince" | "sentAt">): boolean =>
  payout.sentAt !== null && (isOnItsWay(payout) || payout.trouble !== null || payout.askSince !== null);

/**
 * The payouts `p` that the partner refused and may have paid after all, of the order `order` (a column), after `FROM`:
 * it said so since, or its record is still to be asked. That money may no longer be there: no second instruction takes
 * it, for the shop or for the buyer (T41, T42), until slice 9 settles it.
 */
export const paidAfterAll = (tx: Tx, order: Sql) => tx`
  app.payout_line l JOIN app.payout p ON p.id = l.payout_id
  WHERE l.order_id = ${order} AND NOT l.pays AND (p.trouble IS NOT NULL OR p.ask_since IS NOT NULL)`;
/** Whether an order's money is one of them, read under its lock. */
export async function mayBePaidOut(tx: Tx, orderId: string): Promise<boolean> {
  const [row] = await tx<{ may: boolean }[]>`SELECT EXISTS (SELECT 1 FROM ${paidAfterAll(tx, tx`${orderId}`)}) AS may`;
  return row?.may === true;
}

/**
 * The payout that leaves in doubt where an order's money is, read under the order's lock: one with it is on its way, or
 * the partner says otherwise than we hold of one it paid or refused, or has something to say of it still, in a message that
 * waits for its turn, under our reference or its own, or in its record; or a difference about it isn't settled (F13), which
 * holds as much: its statement may not have what its message said. None when it's certain.
 */
export async function unsurePayout(
  tx: Tx,
  orderId: string,
): Promise<{ readonly id: string; readonly reference: string } | null> {
  const [row] = await tx<{ id: string; reference: string }[]>`
    SELECT p.id, p.reference FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
    WHERE l.order_id = ${orderId}
      AND (p.trouble IS NOT NULL OR p.ask_since IS NOT NULL OR (l.pays AND p.state = 'submitted')
           OR EXISTS (SELECT 1 FROM app.difference f WHERE f.payout_id = p.id AND f.settled_at IS NULL)
           OR EXISTS (SELECT 1 FROM app.partner_message m
                      WHERE m.handled_at IS NULL
                        AND m.provider = p.provider AND m.environment = p.environment
                        AND (m.about_reference = p.reference
                             OR m.said ->> 'providerReference' IN (
                               SELECT e.provider_reference FROM app.payout_event e WHERE e.payout_id = p.id))))
    ORDER BY p.created_at, p.id COLLATE "C" LIMIT 1
  `;
  return row ?? null;
}

/** The payout `p` that left with the order `order` (a column), after `FROM`: from then on nothing holds its money (F14). */
export const leftWith = (tx: Tx, order: Sql) => tx`
  app.payout_line l JOIN app.payout p ON p.id = l.payout_id
  WHERE l.order_id = ${order} AND l.pays AND p.state IN ('submitted', 'exception', 'confirmed')`;

/** Its events: what a shop or Studio may be told of. */
const EVENTS: Partial<Record<StoredPayoutState, "sent" | "paid" | "to_verify" | "refused">> = {
  submitted: "sent",
  confirmed: "paid",
  exception: "to_verify",
  refused: "refused",
};

/** Writes what changes on a payout as its lock found it, with when it ended, and its event. */
export async function changePayout(tx: Tx, payout: HeldPayout, now: ServerNow, columns: Columns): Promise<void> {
  const state = (columns["state"] as StoredPayoutState | undefined) ?? payout.state;
  const ended = state !== payout.state && (state === "confirmed" || state === "refused");
  const settled = ended ? { settled_at: pgInstant(now.epochMicroseconds) } : {};
  await writeInstruction(tx, "payout", payout, now, { ...columns, ...settled });
  const event = EVENTS[state];
  // One that was in doubt and goes on has its event already.
  if (state === payout.state || event === undefined || (event === "sent" && payout.state !== "preparing")) return;
  await outbox(tx, {
    type: `payout.${event}`,
    aggregateType: "payout",
    aggregateId: payout.id,
    aggregateVersion: payout.version + 1,
    requestId: newId("req"),
    now,
    payload: { payout_id: payout.id },
  });
}

/** One step of its history (the contract's MoneyEvent). */
export const addPayoutStep = (tx: Tx, payoutId: string, step: InstructionStep, now: ServerNow): Promise<void> =>
  addInstructionStep(tx, "payout", payoutId, step, now);

/** Whose payouts are prepared together: a branch's sales whose money one partner holds, in one of its environments. */
export interface PayoutOf {
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly provider: string;
  readonly environment: string;
}

/** Makes a payout, preparing, under a reference of its own, with the sales put aside for it; its id. */
export async function makePayout(tx: Tx, of: PayoutOf, orderIds: readonly string[], now: ServerNow): Promise<string> {
  const id = newId("pyo");
  const at = pgInstant(now.epochMicroseconds);
  for (let draw = 0; draw < REFERENCE_DRAWS; draw += 1) {
    const made = await tx`
      INSERT INTO app.payout ${tx({
        id,
        reference: drawReference(),
        provider: of.provider,
        environment: of.environment,
        // Only money of an environment called `live` is real (T44).
        simulated: of.environment !== "live",
        branch_id: of.branch_id,
        merchant_id: of.merchant_id,
        currency: "XOF",
        created_at: at,
        state: "preparing",
        to_send: false,
        version: 1,
        updated_at: at,
      })}
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    `;
    if (made.length === 0) continue;
    await putAside(tx, id, orderIds);
    await addPayoutStep(tx, id, { kind: "created" }, now);
    return id;
  }
  throw new Error("payouts: no free reference after every draw");
}

/** Puts sales aside for a payout that's being prepared: nothing is decided, and each may still leave it. */
export async function putAside(tx: Tx, payoutId: string, orderIds: readonly string[]): Promise<void> {
  if (orderIds.length === 0) return;
  const lines = orderIds.map((order) => ({ id: newId("pyl"), payout_id: payoutId, order_id: order, pays: true }));
  await tx`INSERT INTO app.payout_line ${tx(lines)}`;
}
