// The partner's statements and the differences as Studio reads them (the contract's StudioStatement and StudioDifference;
// S12; spec §16, §19; F13; T1, T9, T13, T38, T40, T42; docs/plans/stage-4-reconciliation.md sections 3 to 6). Every sum is
// given, and none is left to work out. A statement's bytes, its lines and the shops' references in them never are (T56).

import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import { operatorOf } from "../operators.ts";
import { branchOf } from "../reservations.ts";
import type { ServerNow } from "../time/clock.ts";
import { contractInstant } from "../time/instants.ts";
import { correctionsOf, optionsOf, type Correcting } from "./correction-records.ts";
import { correcting } from "./corrections.ts";
import type { DifferenceKind, DifferenceMovement, SettledBy } from "./differences.ts";
import { givesBackXof } from "./give-back.ts";
import { changesOf } from "./partner-account.ts";
import { instantOf, us, type Sql } from "./reads.ts";
import { salesMoney } from "./shares.ts";

type Tx = postgres.TransactionSql;

// ---- Statements.

interface StatementRow {
  readonly id: string;
  readonly provider: string;
  readonly environment: string;
  readonly simulated: boolean;
  readonly day: string;
  readonly received_us: string;
  readonly compared: boolean;
  readonly lines: number;
  readonly same: number;
  readonly differences: number;
  readonly open_differences: number;
}

/** The statements that `rest` chooses (a fragment after `WHERE`, on `s`, with its order). */
export const statementRows = (tx: Tx, rest: Sql) => tx<StatementRow[]>`
  SELECT s.id, s.provider, s.environment, s.simulated, s.day::text AS day, ${us(tx, tx`s.received_at`)} AS received_us,
         s.compared_at IS NOT NULL AS compared, s.lines, coalesce(s.same_lines, 0) AS same, shown.differences,
         shown.open_differences
  FROM app.partner_statement s
  CROSS JOIN LATERAL (
    SELECT count(*)::int4 AS differences, count(*) FILTER (WHERE f.settled_at IS NULL)::int4 AS open_differences
    FROM app.statement_difference d JOIN app.difference f ON f.id = d.difference_id WHERE d.statement_id = s.id) shown
  WHERE ${rest}
`;

/** One in S12's list (the contract's StudioStatementSummary). */
export const statementSummary = (row: StatementRow) => ({
  id: row.id,
  simulated: row.simulated,
  day: row.day,
  received_at: instantOf(row.received_us),
  state: !row.compared
    ? "checking"
    : row.differences === 0
      ? "agrees"
      : row.open_differences > 0
        ? "differs"
        : "settled",
  lines: row.lines,
  same: row.same,
  differences: row.differences,
  open_differences: row.open_differences,
});

type SideRow = Readonly<Record<"opening_xof" | "in_xof" | "out_xof" | "corrections_xof" | "closing_xof", number>>;
/**
 * Our side of the day of `s`, whose account isn't closed yet, as it would close now (./statements.ts): each entry no
 * closed day has counts on its own day, or on the first still open when that one is closed. A day before the first that
 * closed has nothing of ours: what we learned of it later counts later.
 */
const notClosed = (tx: Tx) => tx`
  SELECT jsonb_build_object('opening_xof', last.closing + moved.before, 'in_xof', moved.came, 'out_xof', moved.went,
                            'corrections_xof', moved.corrected,
                            'closing_xof', last.closing + moved.before + moved.came - moved.went + moved.corrected)
  FROM (SELECT max(d.day) AS day,
               coalesce((array_agg(d.closing_xof ORDER BY d.day DESC) FILTER (WHERE d.day < s.day))[1], 0) AS closing
        FROM app.account_day d WHERE d.provider = s.provider AND d.environment = s.environment) last
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(m.change_xof) FILTER (WHERE its.day < s.day), 0) AS before,
           coalesce(sum(m.change_xof) FILTER (WHERE its.day = s.day AND m.side = 'in'), 0) AS came,
           coalesce(-sum(m.change_xof) FILTER (WHERE its.day = s.day AND m.side = 'out'), 0) AS went,
           coalesce(sum(m.change_xof) FILTER (WHERE its.day = s.day AND m.side = 'corrected'), 0) AS corrected
    FROM app.account_move m
    CROSS JOIN LATERAL (SELECT greatest(m.day, last.day + 1) AS day) its
    WHERE m.provider = s.provider AND m.environment = s.environment AND its.day <= s.day
      AND NOT EXISTS (SELECT 1 FROM app.account_day_entry e WHERE e.entry_id = m.entry_id)) moved`;

/** One day's statement, its two sides next to each other (the contract's StudioStatement). */
export async function studioStatement(tx: Tx, statementId: string, now: ServerNow): Promise<Record<string, unknown>> {
  const [row] = await statementRows(tx, tx`s.id = ${statementId}`);
  if (row === undefined) throw new Error("difference-reads: a statement went missing");
  const [sums] = await tx<Record<"theirs" | "ours", SideRow>[]>`
    SELECT json_build_object('opening_xof', s.opening_xof, 'in_xof', moved.came, 'out_xof', moved.went,
                             'corrections_xof', 0, 'closing_xof', s.closing_xof) AS theirs,
           coalesce(
             (SELECT to_jsonb(d) - ARRAY['provider', 'environment', 'day', 'closed_at'] FROM app.account_day d
              WHERE d.provider = s.provider AND d.environment = s.environment AND d.day = s.day),
             (${notClosed(tx)})) AS ours
    FROM app.partner_statement s CROSS JOIN LATERAL (
      SELECT coalesce(sum(l.amount_xof) FILTER (WHERE l.direction = 'in'), 0) AS came,
             coalesce(sum(l.amount_xof) FILTER (WHERE l.direction = 'out'), 0) AS went
      FROM app.statement_line l WHERE l.statement_id = s.id) moved
    WHERE s.id = ${statementId}
  `;
  const [borne] = await tx<{ to_cover_xof: number }[]>`
    SELECT coalesce(sum(app.journal_change(l.account, l.side, l.amount_xof)), 0)::float8 AS to_cover_xof
    FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
    WHERE j.provider = ${row.provider} AND j.environment = ${row.environment}
      AND l.account IN ('partner_fees', 'losses_allocated')
      AND j.posted_at < (${row.day}::date + 1)::timestamp AT TIME ZONE 'UTC'
  `;
  if (sums === undefined || borne === undefined) throw new Error("difference-reads: a statement went missing");
  const { theirs, ours } = sums;
  const off = (await changesOf(tx, row)).find((change) => change.statementId === statementId);
  return {
    ...statementSummary(row),
    currency: "XOF",
    partner: theirs,
    ours,
    opening_gap_xof: theirs.opening_xof - ours.opening_xof,
    ...(off === undefined || off.xof === 0 ? {} : { off_statement_xof: off.xof }),
    gap_xof: theirs.closing_xof - ours.closing_xof,
    to_cover_xof: borne.to_cover_xof,
    server_time: contractInstant(now.epochMicroseconds),
  };
}

// ---- Differences.

interface DifferenceRow {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly movement: DifferenceMovement;
  readonly provider_reference: string;
  readonly direction: "in" | "out";
  readonly kind: DifferenceKind;
  readonly statement_id: string | null;
  readonly day: string;
  /** Whether that's the account's first day, of money that moved with no line. */
  readonly first_day: boolean;
  readonly ours_reference: string | null;
  readonly ours_xof: number | null;
  readonly ours_us: string | null;
  readonly ours_recorded: boolean | null;
  readonly partner_xof: number | null;
  readonly partner_times: number | null;
  readonly partner_us: string | null;
  readonly assignee_id: string | null;
  readonly assignee_name: string | null;
  readonly next_check_us: string | null;
  readonly opened_us: string;
  readonly updated_us: string;
  readonly settled_us: string | null;
  readonly settled_by: SettledBy | null;
  readonly version: number;
  readonly payment: Named | null;
  readonly refund: Named | null;
  readonly payout: Named | null;
  /** Whether it's about an instruction of ours that the partner had: only that is asked about. */
  readonly asked_for: boolean;
  /** What may go back now to whoever paid it. */
  readonly give_back_xof: number | null;
}
interface Named {
  readonly id: string;
  readonly reference: string;
}
interface Blocked extends Named {
  readonly difference_id: string;
  readonly share_xof: number;
  readonly branch_id: string;
  readonly merchant_id: string;
  readonly branch_name: string;
  readonly zone_id: string;
  readonly zone_name: string;
}
/** A difference as it's read, with the sales it holds. */
export type DifferenceRead = DifferenceRow & { readonly blocks: readonly Blocked[] };

/** The differences `rest` chooses (a fragment after `WHERE`, on `f`, with its order), as they read at `now`. */
export async function differenceRows(tx: Tx, rest: Sql, now: ServerNow): Promise<DifferenceRead[]> {
  const named = (row: Sql) => tx`json_build_object('id', ${row}.id, 'reference', ${row}.reference)`;
  const rows = await tx<DifferenceRow[]>`
    SELECT f.id, f.reference, f.simulated, f.movement, f.provider_reference, f.direction, f.kind, f.statement_id,
           f.day::text AS day, f.ours_reference, f.ours_xof::float8 AS ours_xof, ${us(tx, tx`f.ours_at`)} AS ours_us,
           -- It was only found because that day should have begun with nothing (./partner-account.ts).
           f.movement = 'off_statement' AND NOT EXISTS (
             SELECT 1 FROM app.partner_statement b
             WHERE b.provider = f.provider AND b.environment = f.environment AND b.day = f.day - 1) AS first_day,
           f.ours_recorded, f.partner_xof::float8 AS partner_xof, f.partner_times,
           ${us(tx, tx`f.partner_at`)} AS partner_us, f.assignee_id, u.display_name AS assignee_name,
           ${us(tx, tx`f.next_check_at`)} AS next_check_us, ${us(tx, tx`f.opened_at`)} AS opened_us,
           ${us(tx, tx`f.updated_at`)} AS updated_us, ${us(tx, tx`f.settled_at`)} AS settled_us, f.settled_by, f.version,
           CASE WHEN p.id IS NOT NULL THEN ${named(tx`p`)} END AS payment,
           CASE WHEN r.id IS NOT NULL THEN ${named(tx`r`)}
                -- The first of its debit's: nothing went back of it before.
                WHEN f.settled_by = 'given_back'
                  THEN (SELECT ${named(tx`x`)} FROM app.refund x WHERE x.debit_id = p.debit_id ORDER BY x.created_at, x.id LIMIT 1)
           END AS refund,
           CASE WHEN o.id IS NOT NULL THEN ${named(tx`o`)} END AS payout,
           CASE WHEN f.movement IN ('payment', 'taken_back') THEN first.order_id IS NOT NULL AND first.sent_at IS NOT NULL
                ELSE f.refund_id IS NOT NULL OR f.payout_id IS NOT NULL END AS asked_for,
           ${givesBackXof(tx)} AS give_back_xof
    FROM app.difference f
    LEFT JOIN app.payment p ON p.id = f.payment_id
    LEFT JOIN app.payment first ON first.id = coalesce(p.repeats, p.id)
    LEFT JOIN app.refund r ON r.id = f.refund_id
    LEFT JOIN app.payout o ON o.id = f.payout_id
    LEFT JOIN app.app_user u ON u.id = f.assignee_id
    WHERE ${rest}
  `;
  const open = rows.flatMap(({ id, settled_us: settled }) => (settled === null ? id : []));
  if (open.length === 0) return rows.map((row) => ({ ...row, blocks: [] }));
  // Each sale one of them is about, whose share no payout has left with (./shares.ts).
  const about = tx`
    SELECT f.id AS difference_id, p.order_id FROM app.difference f JOIN app.payment p ON p.id = f.payment_id
    WHERE f.id = ANY (${open}) AND p.order_id IS NOT NULL
    UNION
    SELECT f.id, l.order_id FROM app.difference f JOIN app.payout_line l ON l.payout_id = f.payout_id
    WHERE f.id = ANY (${open})`;
  const blocked = await tx<Blocked[]>`
    SELECT its.difference_id, s.order_id AS id, s.reference, s.amount_xof AS share_xof, o.branch_id, s.merchant_id,
           o.branch_name, o.zone_id, o.zone_name
    FROM (${about}) its
    JOIN (${salesMoney(tx, tx`o.id = ANY (ARRAY(SELECT x.order_id FROM (${about}) x))`, now)}) s ON s.order_id = its.order_id
    JOIN app.paid_order o ON o.id = s.order_id
    WHERE s.payout_id IS NULL AND s.amount_xof > 0
    ORDER BY s.reference COLLATE "C"
  `;
  return rows.map((row) => ({ ...row, blocks: blocked.filter(({ difference_id: id }) => id === row.id) }));
}

const signed = (row: DifferenceRow) => {
  const theirs = (row.partner_xof ?? 0) * (row.partner_times ?? 0);
  return (theirs - (row.ours_xof ?? 0)) * (row.direction === "in" ? 1 : -1);
};

/** Those not settled about which a correction someone proposed still does what was shown, and waits for another person. */
export async function correctionWaits(tx: Tx, now: ServerNow): Promise<readonly string[]> {
  const asked = tx`f.settled_at IS NULL AND f.id IN (SELECT c.difference_id FROM app.correction c WHERE c.state = 'proposed')`;
  const waiting: string[] = [];
  for (const row of await differenceRows(tx, asked, now))
    if ((await correcting(tx, row, now)).proposed !== null) waiting.push(row.id);
  return waiting;
}

/** One in S12's list (the contract's StudioDifferenceSummary); `waits` when a correction does. */
export const differenceSummary = (row: DifferenceRead, waits: boolean) => ({
  id: row.id,
  reference: row.reference,
  simulated: row.simulated,
  kind: row.kind,
  movement: row.movement,
  state: row.settled_us !== null ? "settled" : waits ? "correction_proposed" : "open",
  ...(row.statement_id === null ? {} : { statement_id: row.statement_id }),
  day: row.day,
  ...(row.ours_xof === null || row.ours_us === null || row.ours_recorded === null
    ? {}
    : {
        ours: {
          ...(row.ours_reference === null ? {} : { reference: row.ours_reference }),
          direction: row.direction,
          amount_xof: row.ours_xof,
          times: 1,
          at: instantOf(row.ours_us),
          recorded: row.ours_recorded,
        },
      }),
  ...(row.partner_xof === null || row.partner_us === null || row.partner_times === null
    ? {}
    : {
        partner: {
          // The partner named nothing for money that moved with no line: the day stands there.
          ...(row.movement === "off_statement" ? {} : { reference: row.provider_reference }),
          direction: row.direction,
          amount_xof: row.partner_xof,
          times: row.partner_times,
          at: instantOf(row.partner_us),
        },
      }),
  gap_xof: signed(row),
  blocks: row.blocks.map((sale) => ({
    sale_id: sale.id,
    reference: sale.reference,
    branch: branchOf(sale),
    share_xof: sale.share_xof,
  })),
  ...(row.assignee_id === null ? {} : { assignee: operatorOf(row.assignee_id, row.assignee_name) }),
  ...(row.next_check_us === null ? {} : { next_check_at: instantOf(row.next_check_us) }),
  opened_at: instantOf(row.opened_us),
  updated_at: instantOf(row.updated_us),
});

/** Its steps, the oldest first (the contract's DifferenceEvent). */
async function stepsOf(tx: Tx, id: string): Promise<Record<string, unknown>[]> {
  const rows = await tx<
    {
      kind: string;
      at_us: string;
      amount_xof: number | null;
      times: number | null;
      proofs: number | null;
      by_operator: string | null;
      operator_name: string | null;
      note: string | null;
    }[]
  >`
    SELECT e.kind, ${us(tx, tx`e.at`)} AS at_us, e.amount_xof::float8 AS amount_xof, e.times, e.proofs, e.by_operator,
           u.display_name AS operator_name, e.note
    FROM app.difference_event e LEFT JOIN app.app_user u ON u.id = e.by_operator
    WHERE e.difference_id = ${id} ORDER BY e.seq
  `;
  return rows.map((row) => ({
    kind: row.kind,
    at: instantOf(row.at_us),
    ...(row.amount_xof === null ? {} : { amount_xof: row.amount_xof }),
    ...(row.times === null ? {} : { times: row.times }),
    ...(row.proofs === null ? {} : { proofs: row.proofs }),
    ...(row.by_operator === null ? {} : { by: operatorOf(row.by_operator, row.operator_name) }),
    ...(row.note === null ? {} : { note: row.note }),
  }));
}

/** One difference as it reads at `now`. */
export async function differenceRow(tx: Tx, id: string, now: ServerNow): Promise<DifferenceRead> {
  const [row] = await differenceRows(tx, tx`f.id = ${id}`, now);
  if (row === undefined) throw new Error("difference-reads: a difference went missing");
  return row;
}
/** What may go back now of one to whoever paid it: nothing while a correction waits. */
export const mayGiveBack = (row: DifferenceRead, { proposed }: Correcting): number | null =>
  proposed === null ? row.give_back_xof : null;

/**
 * One difference (the contract's StudioDifference) as the operator `viewer` reads it, with its proofs as they're kept: their
 * files are signed after.
 */
export async function studioDifference(
  tx: Tx,
  id: string,
  proofs: readonly Record<string, unknown>[],
  viewer: Actor,
  now: ServerNow,
): Promise<Record<string, unknown>> {
  const row = await differenceRow(tx, id, now);
  const may = await correcting(tx, row, now);
  const back = mayGiveBack(row, may);
  const { options, waits } = optionsOf(may);
  return {
    ...differenceSummary(row, may.proposed !== null),
    currency: "XOF",
    ...(row.first_day ? { first_day: true } : {}),
    ...(row.payment === null ? {} : { payment: row.payment }),
    ...(row.refund === null ? {} : { refund: row.refund }),
    ...(row.payout === null ? {} : { payout: row.payout }),
    ...(row.settled_us === null || row.settled_by === null
      ? {}
      : { settled_by: row.settled_by, settled_at: instantOf(row.settled_us) }),
    proofs,
    ...(back === null ? {} : { give_back_xof: back }),
    corrections: await correctionsOf(tx, { difference: id }, may, viewer, now),
    options,
    ...waits,
    history: await stepsOf(tx, id),
    can_check: row.settled_us === null && row.asked_for,
    version: row.version,
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** How many aren't settled (S01 / « Finances »). */
export async function differencesOpen(tx: Tx): Promise<number> {
  const [counted] = await tx<{ open: number }[]>`
    SELECT count(*)::int4 AS open FROM app.difference WHERE settled_at IS NULL
  `;
  return counted?.open ?? 0;
}
