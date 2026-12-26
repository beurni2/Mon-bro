// What a shop owes for a sale the partner had already paid it (the contract's BranchDebt and StudioCaseMoney.debt; spec
// §16, §17; M18, M19, S07; T24, T34, T38, T39, T40, T43; F14; FQ128; ADR-077; docs/plans/stage-4-paid-decisions.md
// sections 2 and 4): a decision gave that sale's money back to its buyer, whose refund waits until the shop's is back at
// the partner. It gives it back under the debt's reference, whole or in parts, and only the partner's word counts it.
//
// A debt belongs to its order: whoever makes one, or counts what came back of it, holds the order's lock (ADR-077), so it
// has none of its own. ./paid-orders.ts makes it, with the entry that owes it; ./repayments.ts hears that it came back.

import type postgres from "postgres";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import type { ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { instantOf, us, type Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/**
 * What the partner paid a shop out of one debit, its fees included, less what the shop gave back of it since: what it
 * `kept`, in the domain's words (packages/domain/src/money/posting.ts).
 */
export async function keptOf(tx: Tx, debitId: string): Promise<number> {
  const [row] = await tx<{ kept: number }[]>`
    SELECT (coalesce(sum(l.amount_xof) FILTER (WHERE j.kind = 'payout_confirmed' AND l.account = 'merchant_eligible'), 0)
            - coalesce(sum(l.amount_xof) FILTER (WHERE j.kind = 'debt_returned' AND l.account = 'merchant_receivable'),
                       0))::float8 AS kept
    FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id WHERE j.debit_id = ${debitId}
  `;
  return row?.kept ?? 0;
}

/** What a shop is to give back: `owedXof`, which its caller posts, by the decision of a case. */
export interface NewDebt {
  readonly debitId: string;
  readonly owedXof: number;
  readonly caseId: string;
}

/** Makes a debt, under a reference of its own; its id. */
export async function makeDebt(tx: Tx, { debitId, owedXof, caseId }: NewDebt, now: ServerNow): Promise<string> {
  const id = newId("sdt");
  for (let draw = 0; draw < REFERENCE_DRAWS; draw += 1) {
    const made = await tx`
      INSERT INTO app.shop_debt (id, reference, provider, environment, simulated, debit_id, owed_xof, currency,
                                 decided_case_id, owed_since)
      SELECT ${id}, ${drawReference()}, d.provider, d.environment, d.simulated, d.id, ${owedXof}, 'XOF', ${caseId},
             ${pgInstant(now.epochMicroseconds)}
      FROM app.debit d WHERE d.id = ${debitId}
      ON CONFLICT (reference) DO NOTHING
      RETURNING 1
    `;
    if (made.length > 0) return id;
  }
  throw new Error("shop-debts: no such debit, or no free reference after every draw");
}

/** What's read of a debt, `s`, wherever it's shown: to its shop, and to Studio. */
export interface DebtRow {
  readonly reference: string;
  readonly owed_xof: number;
  /** What's still to come back of it, on the partner's word now (0068 `app.debt_left`). */
  readonly left_xof: number;
  readonly returned_us: string | null;
}
export const debtColumns = (tx: Tx): Sql =>
  tx`s.reference, s.owed_xof::float8 AS owed_xof, app.debt_left(s.id)::float8 AS left_xof,
     ${us(tx, tx`s.returned_at`)} AS returned_us`;
/** The same, with the sale it's for, as its shop knows it. */
export interface OwedRow extends DebtRow {
  readonly sale_reference: string;
}
/** As both read it: the reference to give, the sum, what came back of it, and when all of it was. */
export const debtShown = ({ reference, owed_xof: owed, left_xof: left, returned_us }: DebtRow) => ({
  reference,
  owed_xof: owed,
  ...(left === owed ? {} : { returned_xof: owed - left }),
  ...(left > 0 || returned_us === null ? {} : { returned_at: instantOf(returned_us) }),
});
/** For its shop (the contract's BranchDebt): never the customer, nor that a refund waits for it (T9). */
export const branchDebt = (row: OwedRow) => ({ ...debtShown(row), sale_reference: row.sale_reference });
