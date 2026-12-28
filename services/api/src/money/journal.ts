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

/** The events of one debit's money. */
export type DebitEvent = Exclude<
  MoneyEvent,
  { readonly kind: "partner_fee" | "money_out_unexplained" | "own_money_in" }
>;
/** Those that no debit is about: money that left what the partner holds, or that Mon Bro itself put there. */
export type OutsideEvent = Extract<MoneyEvent, { readonly kind: "partner_fee" | "money_out_lost" | "own_money_in" }>;

/** What says that a thing happened, and when: the partner's moment for money it moved, ours for a decision. */
export interface Source {
  /** The record's id: the debit, the order, a refund, a payout's line, a decision. One entry of each kind for each. */
  readonly id: string;
  readonly happenedAt: bigint;
  /** Why its buyer is owed what it gives back. Always said when it owes them something. */
  readonly because?: RefundReason;
  /** The shop's debt that this refund waits for, when the shop was already paid (FQ128; ./shop-debts.ts). */
  readonly waitsFor?: string;
}

/** What a debit's lines leave on each account. */
export const heldOf = async (tx: Tx, debitId: string): Promise<Balances> =>
  (await heldOfEach(tx, [debitId])).get(debitId) ?? {};
/** The same of several debits, one without a line left out. */
export async function heldOfEach(tx: Tx, debitIds: readonly string[]): Promise<ReadonlyMap<string, Balances>> {
  const rows = await tx<{ debit_id: string; account: Line["account"]; side: Line["side"]; amount_xof: string }[]>`
    SELECT j.debit_id, l.account, l.side, l.amount_xof
    FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
    WHERE j.debit_id = ANY (${[...debitIds]})
  `;
  const lines = Map.groupBy(rows, ({ debit_id }) => debit_id);
  return new Map(
    [...lines].map(([id, its]) => [
      id,
      balances(its.map(({ account, side, amount_xof }) => ({ account, side, amount: Number(amount_xof) }))),
    ]),
  );
}

/** What happened to one debit's money, and what says so. */
export interface Posting {
  readonly debitId: string;
  readonly event: DebitEvent;
  readonly source: Source;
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
export const post = (tx: Tx, debitId: string, event: DebitEvent, source: Source, now: ServerNow): Promise<void> =>
  postEach(tx, [{ debitId, event, source }], now);

/**
 * Posts what no debit of ours is about: money that left the partner, its own fee or what it sent by mistake to someone else
 * than a buyer; or what Mon Bro put there itself. Its caller holds the locks of what says so (./corrections.ts).
 */
export async function postOutside(
  tx: Tx,
  { provider, environment }: { readonly provider: string; readonly environment: string },
  event: OutsideEvent,
  source: Source,
  now: ServerNow,
): Promise<void> {
  const entry = { id: newId("jre"), debitId: null, event, source, lines: posting({}, event), provider, environment };
  await write(tx, [entry], now);
}

/** An entry to write, with its lines. */
interface Entry {
  readonly id: string;
  readonly debitId: string | null;
  readonly event: MoneyEvent;
  readonly source: Source;
  readonly lines: readonly Line[];
  readonly provider: string;
  readonly environment: string;
}
async function write(tx: Tx, entries: readonly Entry[], now: ServerNow): Promise<void> {
  const rows = entries.map(({ id, debitId, event, source, lines, provider, environment }) => ({
    id,
    kind: event.kind,
    source_id: source.id,
    debit_id: debitId,
    provider,
    environment,
    amount_xof: lines.reduce((sum, { side, amount }) => (side === "debit" ? sum + amount : sum), 0),
    currency: "XOF",
    happened_at: pgInstant(source.happenedAt),
    posted_at: pgInstant(now.epochMicroseconds),
  }));
  await tx`INSERT INTO app.journal_entry ${tx(rows)}`;
  const moved = entries.flatMap(({ id, lines }) =>
    lines.map(({ account, side, amount }) => ({ entry_id: id, account, side, amount_xof: amount })),
  );
  await tx`INSERT INTO app.journal_line ${tx(moved)}`;
}

/** The same for several debits at once, each named once: a payout's sales (./payout-word.ts). */
export async function postEach(tx: Tx, postings: readonly Posting[], now: ServerNow): Promise<void> {
  const ids = [...new Set(postings.map(({ debitId }) => debitId))].sort();
  const debits = await tx<{ id: string; provider: string; environment: string; order_id: string | null }[]>`
    SELECT id, provider, environment, order_id FROM app.debit WHERE id = ANY (${ids})
  `;
  if (ids.length !== postings.length || debits.length !== ids.length)
    throw new Error("journal: no such debit, or one named twice");
  // The locks in one order (ADR-077): the orders, then the debits that have none, each in their ids' order.
  await tx`
    SELECT 1 FROM app.paid_order WHERE id = ANY (${debits.flatMap(({ order_id: id }) => id ?? [])})
    ORDER BY id COLLATE "C" FOR UPDATE
  `;
  await tx`
    SELECT 1 FROM app.debit WHERE id = ANY (${ids}) AND order_id IS NULL ORDER BY id COLLATE "C" FOR UPDATE
  `;

  const [held, by] = [await heldOfEach(tx, ids), new Map(debits.map((debit) => [debit.id, debit]))];
  const entries = [...postings]
    .sort((a, b) => ids.indexOf(a.debitId) - ids.indexOf(b.debitId))
    .map(({ debitId, event, source }) => ({
      id: newId("jre"),
      debitId,
      event,
      source,
      lines: posting(held.get(debitId) ?? {}, event),
      provider: by.get(debitId)?.provider ?? "",
      environment: by.get(debitId)?.environment ?? "",
    }));
  await write(tx, entries, now);

  for (const { debitId, event, source, lines } of entries) {
    const owed = lines.find(({ account, side }) => account === "buyer_refund_payable" && side === "credit");
    if (owed === undefined) continue;
    if (source.because === undefined)
      throw new Error(`journal: ${event.kind} owes its buyer something, and nothing says why`);
    const { because: reason, waitsFor } = source;
    await makeRefund(tx, { debitId, amountXof: owed.amount, reason, waitsFor }, now);
  }
}
