// What a payment's, a refund's and a payout's answers share (./payment-reads.ts, ./refund-reads.ts, ./payout-reads.ts,
// ../studio-payments.ts, ../studio-refunds.ts, ../studio-payouts.ts): their instants, the partner's last word and their history, each beside what we hold (ux §19).

import type postgres from "postgres";
import { operatorOf } from "../operators.ts";
import { contractInstant, fromMicros } from "../time/instants.ts";
import { shopAppeals, sideHolds } from "../side-state.ts";
import type { InstructionTable } from "./instructions.ts";
import type { PartnerStatus } from "./payments.ts";

type Tx = postgres.TransactionSql;
export type Sql = postgres.PendingQuery<postgres.Row[]>;

export const us = (tx: Tx, column: Sql) => tx`(extract(epoch FROM ${column}) * 1000000)::int8::text`;
export const instantOf = (micros: string) => contractInstant(fromMicros(micros) ?? 0n);

/**
 * The buyer's case about a payment (a column): one that goes on, the one about its shop first (FQ130), else the last;
 * null for none. `resolved` says of a case `c` whether it's over, for whom it's told, and `first` which side `b` of
 * those that go on comes before the others.
 */
export const caseAbout = (tx: Tx, payment: Sql, resolved: Sql, first = tx`true`) => tx`(
  SELECT json_build_object('id', c.id, 'reference', c.reference, 'resolved', ${resolved}, 'problem', c.problem)
  FROM app.support_case c LEFT JOIN app.branch_case b ON b.case_id = c.id
  WHERE c.payment_id = ${payment} AND c.kind = 'payment_problem'
  ORDER BY ${resolved}, NOT ${resolved} AND b.id IS NOT NULL DESC, NOT ${resolved} AND b.id IS NOT NULL AND ${first} DESC,
           c.opened_at DESC, c.id LIMIT 1)`;
/**
 * For Studio, one goes on too while its shop's appeal waits, and the one that holds the sale's money comes first: never
 * said to its buyer, neither of them (T9).
 */
export const caseAboutForStudio = (tx: Tx, payment: Sql) =>
  caseAbout(tx, payment, tx`(c.state = 'resolved' AND NOT ${shopAppeals(tx)})`, sideHolds(tx));
/**
 * The case the server opened about money of `payment` to get back (../money-recovery.ts): the last that goes on, else the
 * last. One goes on too while its shop contests what it was told it bears.
 */
export const recoveryAbout = (tx: Tx, payment: Sql) => {
  const resolved = tx`(c.state = 'resolved' AND NOT ${shopAppeals(tx)})`;
  return tx`(
  SELECT json_build_object('id', c.id, 'reference', c.reference, 'resolved', ${resolved})
  FROM app.support_case c WHERE c.payment_id = ${payment} AND c.kind = 'money_recovery'
  ORDER BY ${resolved}, c.opened_at DESC, c.id LIMIT 1)`;
};
/** The shop's case about the payout `payout` (a column): the last, since none opens before the one before is over; null for none. */
export const caseAboutPayout = (tx: Tx, payout: Sql) => tx`(
  SELECT json_build_object('id', c.id, 'reference', c.reference, 'resolved', c.state = 'resolved')
  FROM app.branch_case b JOIN app.support_case c ON c.id = b.case_id WHERE b.payout_id = ${payout}
  ORDER BY c.opened_at DESC, c.id LIMIT 1)`;
/**
 * The difference with the partner that `which` chooses (a condition on `f`), about a payment and its refunds, a refund or a
 * payout: one not settled, that of its `own` movement first, else the last; null for none.
 */
export const differenceAbout = (tx: Tx, which: Sql, own?: Sql) => tx`(
  SELECT json_build_object('id', f.id, 'reference', f.reference, 'resolved', f.settled_at IS NOT NULL)
  FROM app.difference f WHERE ${which}
  ORDER BY f.settled_at IS NOT NULL, ${own === undefined ? tx`` : tx`(${own}) DESC,`} f.opened_at DESC, f.id COLLATE "C" LIMIT 1)`;
export interface CaseShown {
  readonly id: string;
  readonly reference: string;
  readonly resolved: boolean;
}
export interface CaseAbout extends CaseShown {
  readonly problem: string;
}
/** It, for Studio's page of the payment, of one of its refunds or of a payout. */
export const caseShown = (about: CaseShown | null) =>
  about === null ? {} : { case: { id: about.id, reference: about.reference, resolved: about.resolved } };

/** A difference, for the same pages. */
export const differenceShown = (its: CaseShown | null) =>
  its === null ? {} : { difference: { id: its.id, reference: its.reference, resolved: its.resolved } };

/** The last the partner said (the contract's PartnerWord), under the field that holds it. */
export const wordOf = (row: {
  readonly partner_status: PartnerStatus | null;
  readonly partner_heard_us: string | null;
  readonly partner_effective_us: string | null;
}) =>
  row.partner_status === null || row.partner_heard_us === null
    ? {}
    : {
        partner: {
          status: row.partner_status,
          heard_at: instantOf(row.partner_heard_us),
          ...(row.partner_effective_us === null ? {} : { effective_at: instantOf(row.partner_effective_us) }),
        },
      };

/** Whether what the partner says in the step `e` of a refund or a payout tells of it: a code nobody mapped tells nothing. */
export const tellsOf = (tx: Tx, e: Sql) => tx`(${e}.said NOT IN ('not_received', 'unknown'))`;
/**
 * Whether the refund or the payout of `row` (a table's alias), over with nothing paid, ended because the partner has no
 * trace of it, and not because it refused it (T41): the last it had told of it before, if anything, wasn't that it failed;
 * and it hasn't said so since.
 */
export function endedWithoutTrace(tx: Tx, table: InstructionTable, row: Sql) {
  const [steps, of] = [tx`app.${tx(`${table}_event`)}`, tx(`${table}_id`)];
  return tx`coalesce((
    SELECT (SELECT x.said FROM ${steps} x WHERE x.${of} = ${row}.id AND x.seq < e.seq AND ${tellsOf(tx, tx`x`)}
            ORDER BY x.seq DESC LIMIT 1) IS DISTINCT FROM 'failed'
           AND NOT EXISTS (SELECT 1 FROM ${steps} x WHERE x.${of} = ${row}.id AND x.seq > e.seq AND x.said = 'failed')
    FROM ${steps} e WHERE e.${of} = ${row}.id AND e.kind = 'failed' ORDER BY e.seq DESC LIMIT 1), false)`;
}

/** The steps of a payment, a refund or a payout, the oldest first (the contract's MoneyEvent): what the partner said, never its message (T56). */
export async function historyOf(
  tx: Tx,
  of: "payment" | "refund" | "payout",
  id: string,
): Promise<Record<string, unknown>[]> {
  const rows = await tx<
    {
      kind: string;
      at_us: string;
      said: string | null;
      effective_us: string | null;
      amount_xof: number | null;
      by_operator: string | null;
      operator_name: string | null;
      note: string | null;
    }[]
  >`
    SELECT e.kind, ${us(tx, tx`e.at`)} AS at_us, e.said, ${us(tx, tx`e.effective_at`)} AS effective_us,
           e.amount_xof::float8 AS amount_xof, e.by_operator, u.display_name AS operator_name,
           ${of === "payment" ? tx`NULL` : tx`e.note`} AS note
    FROM app.${tx(`${of}_event`)} e LEFT JOIN app.app_user u ON u.id = e.by_operator
    WHERE e.${tx(`${of}_id`)} = ${id}
      ${
        of === "payment"
          ? tx``
          : // A movement that the record no longer has: its difference says so of another than ours; of ours too, the
            // step before that said so of all.
            tx`AND (e.said IS DISTINCT FROM 'not_received' OR e.provider_reference IS NULL
                    OR (e.provider_reference = (SELECT i.provider_reference FROM app.${tx(of)} i WHERE i.id = ${id})
                        AND (SELECT x.said = 'not_received' AND x.provider_reference IS NULL
                             FROM app.${tx(`${of}_event`)} x
                             WHERE x.${tx(`${of}_id`)} = ${id} AND x.said IS NOT NULL AND x.seq < e.seq
                               AND (x.provider_reference IS NULL OR x.provider_reference = e.provider_reference)
                             ORDER BY x.seq DESC LIMIT 1) IS NOT TRUE))`
      }
    ORDER BY e.seq
  `;
  return rows.map((row) => ({
    kind: row.kind,
    at: instantOf(row.at_us),
    ...(row.said === null ? {} : { said: row.said }),
    ...(row.effective_us === null ? {} : { effective_at: instantOf(row.effective_us) }),
    ...(row.amount_xof === null ? {} : { amount_xof: row.amount_xof }),
    ...(row.by_operator === null ? {} : { by: operatorOf(row.by_operator, row.operator_name) }),
    ...(row.note === null ? {} : { note: row.note }),
  }));
}
