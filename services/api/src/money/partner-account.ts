// The account at the partner, day after day (spec §15, §16; S12; F13; T24, T40, T42; docs/plans/stage-4-off-statement.md
// and stage-4-reconciliation.md sections 2 and 5): the day it's followed from, its lock, and what it changed by between
// two of its statements, which no line of either says. A day begins with what the day before ended with, and the first
// with nothing.

import type postgres from "postgres";
import type { Partner } from "./payments.ts";

type Tx = postgres.TransactionSql;

/** The day the partner was first asked for a payment, or first took one: its account is followed from that day on. */
export const firstDay = (tx: Tx, { provider, environment }: Partner) => tx`
  (least((SELECT min(started_at) FROM app.payment WHERE provider = ${provider} AND environment = ${environment}),
         (SELECT min(taken_at) FROM app.debit WHERE provider = ${provider} AND environment = ${environment}))
   AT TIME ZONE 'UTC')::date`;

/** Its lock: whoever closes a day of it, or says what it changed by with no line, takes it first (T24). */
export const accountLock = (tx: Tx, { provider, environment }: Partner) =>
  tx`SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(${`account ${provider} ${environment}`}, 0))`;

/** What a day began with more than the day before had ended with, above 0, or less, below. */
export interface Change {
  readonly day: string;
  /** That day's own statement. */
  readonly statementId: string;
  readonly xof: number;
}

/**
 * What each day began with more or less than it should have, 0 for as much, in their order. A day whose statement or the
 * day before's isn't here says nothing yet; the first one followed should begin with nothing.
 */
export async function changesOf(tx: Tx, partner: Partner): Promise<Change[]> {
  const { provider, environment } = partner;
  const rows = await tx<{ day: string; statement_id: string; xof: number }[]>`
    SELECT s.day::text AS day, s.id AS statement_id, (s.opening_xof - coalesce(b.closing_xof, 0))::float8 AS xof
    FROM app.partner_statement s
    LEFT JOIN app.partner_statement b ON b.provider = s.provider AND b.environment = s.environment AND b.day = s.day - 1
    WHERE s.provider = ${provider} AND s.environment = ${environment} AND (b.id IS NOT NULL OR s.day <= ${firstDay(tx, partner)})
    ORDER BY s.day
  `;
  return rows.map(({ day, statement_id: statementId, xof }) => ({ day, statementId, xof }));
}

/** Those of `changes`, in their order, that still stand: each ends the earliest left of the same sum the other way. */
export function standing(changes: readonly Change[]): readonly Change[] {
  const left: Change[] = [];
  for (const change of changes) {
    const undone = left.findIndex(({ xof }) => xof === -change.xof);
    if (undone === -1) left.push(change);
    else left.splice(undone, 1);
  }
  return left;
}
