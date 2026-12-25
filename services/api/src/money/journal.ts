// The journal, as the server writes it (spec §16; T24, T38, T40; ADR-077; docs/plans/stage-4-journal.md). What an entry
// moves is the domain's to say (packages/domain/src/money/posting.ts), from what the debit's own lines hold; this reads
// them under the lock that decides, and writes the entry. The database refuses one that doesn't balance, takes more
// than the debit holds, or is the second for the same thing (0058). An entry that owes a buyer something makes the refund
// that gives it back, so nothing is owed that nobody will send (T39, T41; ./refunds.ts).

import { balances, posting, type Balances, type Line, type MoneyEvent } from "@monbro/domain/money";
import type postgres from "postgres";
import { newId } from "../ids.ts";
import type { ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { makeRefund, type RefundReason } from "./refunds.ts";

type Tx = postgres.TransactionSql;

/** The events of one debit's money. The partner's own fee and money out that nothing explains come with slice 9. */
export type DebitEvent = Exclude<MoneyEvent, { readonly kind: "partner_fee" | "money_out_unexplained" }>;

/** What says that a thing happened, and when: the partner's moment for money it moved, ours for a decision. */
export interface Source {
  /** The record's id: the debit, the order, a refund, a payout's line, a decision. One entry of each kind for each. */
  readonly id: string;
  readonly happenedAt: bigint;
  /** Why its buyer is owed what it gives back. Always said when it owes them something. */
  readonly because?: RefundReason;
}

/** What a debit's lines leave on each account. */
export async function heldOf(tx: Tx, debitId: string): Promise<Balances> {
  const lines = await tx<{ account: Line["account"]; side: Line["side"]; amount_xof: string }[]>`
    SELECT l.account, l.side, l.amount_xof
    FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
    WHERE j.debit_id = ${debitId}
  `;
  return balances(lines.map(({ account, side, amount_xof }) => ({ account, side, amount: Number(amount_xof) })));
}

/**
 * Posts what `event` does to the debit's money, once for each source: a second time is refused by the database, so the
 * caller, who knows what already happened, never asks for it. A rule that can't be met throws, and nothing of the
 * command is kept.
 *
 * The caller has locked what decides about this money, the debit's order or the debit itself when it has none, and read
 * the clock after (T1, ADR-077). It's locked again here, so that what the debit holds is never read before another
 * command about it ends.
 */
export async function post(tx: Tx, debitId: string, event: DebitEvent, source: Source, now: ServerNow): Promise<void> {
  const [debit] = await tx<{ provider: string; environment: string; order_id: string | null }[]>`
    SELECT provider, environment, order_id FROM app.debit WHERE id = ${debitId}
  `;
  if (debit === undefined) throw new Error("journal: no such debit");
  if (debit.order_id === null) await tx`SELECT 1 FROM app.debit WHERE id = ${debitId} FOR UPDATE`;
  else await tx`SELECT 1 FROM app.paid_order WHERE id = ${debit.order_id} FOR UPDATE`;

  const lines = posting(await heldOf(tx, debitId), event);
  const entryId = newId("jre");
  await tx`
    INSERT INTO app.journal_entry ${tx({
      id: entryId,
      kind: event.kind,
      source_id: source.id,
      debit_id: debitId,
      provider: debit.provider,
      environment: debit.environment,
      amount_xof: lines.reduce((sum, { side, amount }) => (side === "debit" ? sum + amount : sum), 0),
      currency: "XOF",
      happened_at: pgInstant(source.happenedAt),
      posted_at: pgInstant(now.epochMicroseconds),
    })}
  `;
  await tx`
    INSERT INTO app.journal_line ${tx(
      lines.map(({ account, side, amount }) => ({ entry_id: entryId, account, side, amount_xof: amount })),
    )}
  `;
  const owed = lines.find(({ account, side }) => account === "buyer_refund_payable" && side === "credit");
  if (owed === undefined) return;
  if (source.because === undefined)
    throw new Error(`journal: ${event.kind} owes its buyer something, and nothing says why`);
  await makeRefund(tx, { debitId, amountXof: owed.amount, reason: source.because }, now);
}
