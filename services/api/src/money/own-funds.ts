// What Mon Bro itself puts at the partner, for the losses and the partner's fees that it bears (spec §15, §16; T38, T40,
// T42; FQ128, FQ149; docs/plans/stage-4-own-money.md). The partner holds one account for everyone: what Mon Bro bears has
// left it, and until as much was put back the account holds less than it owes. Neither a loss nor a fee takes from what
// was put in: it covers them the oldest first, and this says how far.

import type postgres from "postgres";
import type { Partner } from "./payments.ts";
import type { Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;

/** What the lines `which` chooses (a condition on the entry `b`) leave on the accounts of what Mon Bro bears, or on its own. */
const sumOf = (tx: Tx, accounts: readonly string[], partner: Sql, which: Sql) => tx`(
  SELECT coalesce(sum(app.journal_change(x.account, x.side, x.amount_xof)), 0)
  FROM app.journal_line x JOIN app.journal_entry b ON b.id = x.entry_id
  -- Its index has these alone (0089).
  WHERE x.account IN ('partner_fees', 'losses_allocated', 'own_funds') AND x.account = ANY (${[...accounts]})
    AND (b.provider, b.environment) = ${partner} AND ${which})`;
const borne = (tx: Tx, partner: Sql, which: Sql) => sumOf(tx, ["partner_fees", "losses_allocated"], partner, which);
/**
 * What it put in that's still there, before `before` or in all. What its statements since took out again under the same
 * reference has left, as long as two people haven't written it off: until then no entry says so (section 5 of the plan).
 */
const putIn = (tx: Tx, partner: Sql, before?: Sql) => {
  const by = (instant: Sql) => (before === undefined ? tx`true` : tx`${instant} < ${before}`);
  return tx`(
  ${sumOf(tx, ["own_funds"], partner, by(tx`b.posted_at`))}
  - (SELECT coalesce(sum(greatest(own.xof - greatest(still.xof + own.written_off_xof, 0), 0)), 0)
     FROM (SELECT f.provider_reference AS reference, sum(c.amount_xof) FILTER (WHERE c.kind = 'own_money') AS xof,
                  coalesce(sum(c.amount_xof) FILTER (WHERE c.kind IN ('partner_fee', 'loss')), 0) AS written_off_xof
           FROM app.correction c JOIN app.difference f ON f.id = c.difference_id
           WHERE c.kind IN ('own_money', 'partner_fee', 'loss') AND c.state = 'approved' AND f.movement = 'other'
             AND (f.provider, f.environment) = ${partner} AND ${by(tx`c.decided_at`)}
           GROUP BY f.provider_reference HAVING bool_or(c.kind = 'own_money')) own
     CROSS JOIN LATERAL (
       SELECT coalesce(sum(CASE l.direction WHEN 'in' THEN l.amount_xof ELSE -l.amount_xof END), 0) AS xof
       FROM app.statement_line l JOIN app.partner_statement s ON s.id = l.statement_id
       WHERE (s.provider, s.environment) = ${partner} AND l.kind IN ('withdrawal', 'reversal')
         AND l.provider_reference = own.reference
         AND ${by(tx`l.effective_at`)}) still))`;
};

/**
 * Whether what Mon Bro put in doesn't reach the loss that the entry `j` posted yet (a table's alias): it covers what it
 * bears in the order it was posted.
 */
export const notCovered = (tx: Tx, j: Sql) => {
  const its = tx`(${j}.provider, ${j}.environment)`;
  return tx`${borne(tx, its, tx`(b.posted_at, b.id) <= (${j}.posted_at, ${j}.id)`)} > ${putIn(tx, its)}`;
};

/** What Mon Bro still has to put at the partner, for what it bore before `before` (an instant): never less than nothing. */
export async function toCoverXof(tx: Tx, { provider, environment }: Partner, before?: Sql): Promise<number> {
  const its = tx`(${provider}::text, ${environment}::text)`;
  const [row] = await tx<{ to_cover_xof: number }[]>`
    SELECT greatest(${borne(tx, its, before === undefined ? tx`true` : tx`b.posted_at < ${before}`)}
                    - ${putIn(tx, its, before)}, 0)::float8 AS to_cover_xof
  `;
  if (row === undefined) throw new Error("own-funds: a sum without a row");
  return row.to_cover_xof;
}

/** Whether what it put in already covers a loss of `xof` more, after all that it bears. */
export async function coversMore(tx: Tx, { provider, environment }: Partner, xof: number): Promise<boolean> {
  const its = tx`(${provider}::text, ${environment}::text)`;
  const [row] = await tx<{ covers: boolean }[]>`
    SELECT ${putIn(tx, its)} - ${borne(tx, its, tx`true`)} >= ${xof} AS covers
  `;
  return row?.covers === true;
}
