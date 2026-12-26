// The partner's statements, one for each day of its account (spec §15, §16, §25; S12; F13; T1, T24, T34, T40, T42, T55, T56;
// docs/plans/stage-4-reconciliation.md sections 2 to 5). The worker looks every hour for each day that's over and has
// none (`statements.fetch`), keeps it whole, then compares it with what we have (`statement.compare`):
//
// 1. a line about a movement we don't have is the partner's word, heard like any message of its (./partner-messages.ts);
// 2. once each was, our own side of that day is closed: what every entry of the journal did to what the partner holds;
// 3. each movement on either side is then looked at with its equal (./differences.ts), one transaction each. What differs
//    has the partner's record asked, and holds that sale's money alone.
//
// Each step finds what was done before, so one stopped anywhere goes on where it was, and doing it twice changes nothing.

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { newId } from "../ids.ts";
import { finishJob, jobDue, waitJob, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import type { Clock, ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import { aboutSubject, lockSubject, subjectOf, type MovementNamed } from "./difference-subjects.ts";
import { addDifferenceStep, changeDifference, ofNothing } from "./differences.ts";
import { keepLine } from "./partner-messages.ts";
import { PartnerUnreachable, PartnerUnreadable, type Statement, type StatementLine } from "./partner.ts";
import type { Partner } from "./payments.ts";
import { us } from "./reads.ts";

type Tx = postgres.TransactionSql;

// ---- Fetched.

/** The one open look's subject. */
export const FETCH_SUBJECT = "statements";
/** How often the partner is asked for the days that miss theirs. */
export const LOOKS_EVERY_MS = 3_600_000;
/** The days one look keeps at most, so it ends well within its lease; one that kept as many looks again at once. */
const MOST_KEPT = 31;
/** The days that miss their statement, at most: the contract's list. */
export const MOST_MISSING = 366;

/** The day the partner was first asked for a payment, or first took one: its account is followed from that day on. */
const firstDay = (tx: Tx, { provider, environment }: Partner) => tx`
  (least((SELECT min(started_at) FROM app.payment WHERE provider = ${provider} AND environment = ${environment}),
         (SELECT min(taken_at) FROM app.debit WHERE provider = ${provider} AND environment = ${environment}))
   AT TIME ZONE 'UTC')::date`;

/** The days over, since the first, whose statement isn't here, the last first (the contract's `missing_days`). */
export async function missingDays(tx: Tx, partner: Partner, now: ServerNow): Promise<string[]> {
  const { provider, environment } = partner;
  const rows = await tx<{ day: string }[]>`
    SELECT d.day::date::text AS day
    FROM generate_series(
      ${firstDay(tx, partner)},
      (${pgInstant(now.epochMicroseconds)}::timestamptz AT TIME ZONE 'UTC')::date - 1,
      interval '1 day') d (day)
    WHERE NOT EXISTS (
      SELECT 1 FROM app.partner_statement s
      WHERE s.provider = ${provider} AND s.environment = ${environment} AND s.day = d.day::date)
    ORDER BY d.day DESC LIMIT ${MOST_MISSING}
  `;
  return rows.map(({ day }) => day);
}

/** The questions of one look that may stay without an answer: past them, the partner can't be reached for now. */
const MOST_SILENT = 3;
/**
 * The days one look asks for among those `missing` (the last first), the oldest first: the last 31, and 31 of the others,
 * which change every hour, as the one it starts from does. So a partner that no longer has its old days, or never answers
 * about some, keeps no other waiting, nor the worker busy.
 */
export function daysToAsk(missing: readonly string[], { epochMicroseconds: at }: ServerNow): string[] {
  const older = missing.slice(MOST_KEPT);
  const hour = Number(at / (BigInt(LOOKS_EVERY_MS) * 1000n));
  const from = older.length === 0 ? 0 : (hour % Math.ceil(older.length / MOST_KEPT)) * MOST_KEPT;
  const days = [...missing.slice(0, MOST_KEPT), ...older.slice(from, from + MOST_KEPT)].reverse();
  const start = days.length === 0 ? 0 : hour % days.length;
  return [...days.slice(start), ...days.slice(0, start)];
}

/** The worker's `statements.fetch`: every hour, asks for the days that miss their statement. */
export async function fetchStatements(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  const { sql, clock, partner } = deps;
  let kept = 0;
  let silent = 0;
  let failure: Error | undefined;
  if (partner !== undefined) {
    const asked = await sql.begin(async (tx) => {
      const now = await clock.sample(tx);
      return daysToAsk(await missingDays(tx, partner, now), now);
    });
    for (const day of asked) {
      if (kept === MOST_KEPT || silent === MOST_SILENT) break;
      try {
        const statement = await partner.statement(day);
        if (statement !== null && (await sql.begin((tx) => keepStatement(tx, clock, partner, statement)))) kept += 1;
      } catch (error) {
        // One without an answer is asked for again; one that can't be read leaves its day missing, for a person.
        if (error instanceof PartnerUnreachable) silent += 1;
        else if (!(error instanceof PartnerUnreadable))
          failure ??= error instanceof Error ? error : new Error("statements: a day's statement wasn't kept");
      }
    }
  }
  // A day that fails keeps no other waiting: the job is then tried again, and the others are there.
  if (failure !== undefined) throw failure;
  return sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    const waited = await waitJob(tx, job, now, kept === MOST_KEPT ? 0 : LOOKS_EVERY_MS);
    return !waited ? "superseded" : kept > 0 ? "kept" : "nothing";
  });
}

/** Keeps a day's statement whole, with its bytes and its lines, and has it compared; false when it was there already. */
export async function keepStatement(
  tx: Tx,
  clock: Clock,
  { provider, environment, simulated }: Partner,
  { day, opening, closing, lines, raw: text }: Statement,
): Promise<boolean> {
  const id = newId("stm");
  const now = await clock.sample(tx);
  const raw = Buffer.from(text, "utf8");
  const made = await tx`
    INSERT INTO app.partner_statement ${tx({
      id,
      provider,
      environment,
      simulated,
      day,
      opening_xof: opening,
      closing_xof: closing,
      lines: lines.length,
      raw,
      digest: createHash("sha256").update(raw).digest("hex"),
      received_at: pgInstant(now.epochMicroseconds),
    })}
    ON CONFLICT (provider, environment, day) DO NOTHING RETURNING 1
  `;
  if (made.length === 0) return false;
  const rows = lines.map((line, index) => ({
    position: index + 1,
    kind: line.kind,
    provider_reference: line.providerReference,
    reference: line.reference,
    merchant: line.merchant,
    direction: line.direction,
    amount_xof: line.amount,
    currency: line.currency,
    effective_at: pgInstant(line.effectiveAt),
  }));
  if (rows.length > 0)
    await tx`
      INSERT INTO app.statement_line
      SELECT ${id}, l.* FROM jsonb_to_recordset(${tx.json(rows)}) AS l (
        position integer, kind text, provider_reference text, reference text, merchant text, direction text,
        amount_xof bigint, currency text, effective_at timestamptz)
    `;
  await jobDue(tx, "statement.compare", id, newId("job"), now);
  return true;
}

/**
 * Makes the one open look, due now, unless it's there, and the comparison of each statement that lost its own: the worker
 * asks at its start and every hour after, so one that died comes back.
 */
export async function ensureStatements(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    const left = await tx<
      { id: string }[]
    >`SELECT id FROM app.partner_statement WHERE compared_at IS NULL ORDER BY day`;
    const wanted = [
      { kind: "statements.fetch", subject: FETCH_SUBJECT },
      ...left.map(({ id: subject }) => ({ kind: "statement.compare", subject })),
    ];
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      SELECT w.id, w.kind, w.subject, 'queued', 0, 0, 0, ${now}, ${now}, ${now}
      FROM jsonb_to_recordset(${tx.json(wanted.map((each) => ({ id: newId("job"), ...each })))})
        AS w (id text, kind text, subject text)
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING
    `;
  });
}

// ---- Compared.

/** How long it waits for the lines it had heard. */
const WAITS_MS = 5_000;
/** How long it waits for an earlier day's comparison, whose end wakes it. */
const WAITS_ITS_TURN_MS = 600_000;

interface Compared extends Partner {
  readonly id: string;
  readonly day: string;
}

/** The worker's `statement.compare`: compares a day's statement with what we have, once. */
export async function compareStatement(deps: WorkerDeps, job: ClaimedJob): Promise<string> {
  const { sql, clock } = deps;
  const step = await sql.begin(async (tx) => {
    const [statement] = await tx<(Compared & { compared: boolean; waits: boolean })[]>`
      SELECT s.id, s.provider, s.environment, s.simulated, s.day::text AS day, s.compared_at IS NOT NULL AS compared,
             EXISTS (SELECT 1 FROM app.partner_statement b WHERE b.provider = s.provider AND b.environment = s.environment
                       AND b.day < s.day AND b.compared_at IS NULL) AS waits
      FROM app.partner_statement s WHERE s.id = ${job.subjectId}
    `;
    if (statement === undefined) throw new Error("statements: no such statement");
    const now = await clock.sample(tx);
    if (statement.compared) return (await finishJob(tx, job, now)) ? "handled" : "superseded";
    // The days are compared in their order, so what one leaves is there for the next.
    if (statement.waits) return (await waitJob(tx, job, now, WAITS_ITS_TURN_MS)) ? "waits" : "superseded";
    if (await hearLines(tx, statement, now)) return (await waitJob(tx, job, now, WAITS_MS)) ? "waits" : "superseded";
    return statement;
  });
  if (typeof step === "string") return step;

  await sql.begin((tx) => closeDays(tx, clock, step));
  const movements = await sql.begin((tx) => movementsOf(tx, step));
  // One that fails hides none of the others: they're looked at, then the job is tried again, and the day isn't compared.
  let failure: Error | undefined;
  for (const movement of movements)
    try {
      await sql.begin((tx) => lookAt(tx, clock, step, movement));
    } catch (error) {
      failure ??= error instanceof Error ? error : new Error("statements: a movement wasn't looked at");
    }
  if (failure !== undefined) throw failure;
  return sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    if (!(await finishJob(tx, job, now))) return "superseded";
    await tx`
      UPDATE app.partner_statement s SET compared_at = ${pgInstant(now.epochMicroseconds)}, same_lines = (
        SELECT count(*) FROM app.statement_line l WHERE l.statement_id = s.id AND NOT EXISTS (
          SELECT 1 FROM app.statement_difference d JOIN app.difference f ON f.id = d.difference_id
          LEFT JOIN app.refund r ON r.id = f.refund_id LEFT JOIN app.payout o ON o.id = f.payout_id
          WHERE d.statement_id = s.id
            AND f.movement = CASE l.kind WHEN 'collection' THEN 'payment' WHEN 'reversal' THEN 'taken_back'
                                         WHEN 'repayment' THEN 'shop_return' WHEN 'withdrawal' THEN 'other' ELSE l.kind END
            -- One carried out again may have its own reference at the partner.
            AND (f.provider_reference = l.provider_reference
                 OR (f.kind = 'twice' AND l.reference IN (r.reference, o.reference)))))
      WHERE s.id = ${step.id} AND s.compared_at IS NULL
    `;
    const [next] = await tx<{ id: string }[]>`
      SELECT id FROM app.partner_statement
      WHERE provider = ${step.provider} AND environment = ${step.environment} AND day > ${step.day}::date
        AND compared_at IS NULL ORDER BY day LIMIT 1
    `;
    if (next !== undefined) await jobDue(tx, "statement.compare", next.id, newId("job"), now);
    return "compared";
  });
}

/**
 * Has each line about a movement we don't have heard, as the partner's word (T34); whether one of them still waits for its
 * turn. The partner's own fees and withdrawals move nothing of ours: they're only looked at.
 */
async function hearLines(tx: Tx, { id, day, ...partner }: Compared, now: ServerNow): Promise<boolean> {
  const { provider, environment } = partner;
  const lines = await tx<
    {
      position: number;
      kind: StatementLine["kind"];
      provider_reference: string;
      reference: string | null;
      merchant: string | null;
      direction: "in" | "out";
      amount_xof: number;
      currency: string;
      at_us: string;
      taken_us: string | null;
    }[]
  >`
    SELECT DISTINCT ON (l.kind, l.provider_reference) l.position, l.kind, l.provider_reference, l.reference, l.merchant,
           l.direction, l.amount_xof::float8 AS amount_xof, l.currency, ${us(tx, tx`l.effective_at`)} AS at_us,
           -- When the payment it takes back was taken: as we have it, else as a statement does.
           CASE WHEN l.kind = 'reversal' THEN ${us(
             tx,
             tx`coalesce(d.taken_at, (
                  SELECT min(c.effective_at) FROM app.statement_line c JOIN app.partner_statement s ON s.id = c.statement_id
                  WHERE s.provider = ${provider} AND s.environment = ${environment} AND c.kind = 'collection'
                    AND c.provider_reference = l.provider_reference))`,
           )} END AS taken_us
    FROM app.statement_line l
    LEFT JOIN app.debit d ON d.provider = ${provider} AND d.environment = ${environment}
      AND d.provider_reference = l.provider_reference AND l.kind IN ('collection', 'reversal')
    -- Lines of several sums under one reference say no single movement: its record does, or a person.
    WHERE l.statement_id = ${id} AND NOT EXISTS (
      SELECT 1 FROM app.statement_line x
      WHERE x.statement_id = l.statement_id AND x.kind = l.kind AND x.provider_reference = l.provider_reference
        AND (x.amount_xof <> l.amount_xof OR x.direction <> l.direction)
    ) AND CASE l.kind
      WHEN 'collection' THEN d.id IS NULL
      WHEN 'reversal' THEN NOT EXISTS (SELECT 1 FROM app.payment p WHERE p.debit_id = d.id AND p.reversed_at IS NOT NULL)
      WHEN 'refund' THEN NOT EXISTS (
        SELECT 1 FROM app.refund r WHERE r.provider = ${provider} AND r.environment = ${environment}
          AND r.provider_reference = l.provider_reference AND r.state = 'confirmed')
      WHEN 'payout' THEN NOT EXISTS (
        SELECT 1 FROM app.payout p WHERE p.provider = ${provider} AND p.environment = ${environment}
          AND p.provider_reference = l.provider_reference AND p.state = 'confirmed')
      WHEN 'repayment' THEN NOT EXISTS (
        SELECT 1 FROM app.shop_debt_return r WHERE r.provider = ${provider} AND r.environment = ${environment}
          AND r.provider_reference = l.provider_reference)
      ELSE false END
    ORDER BY l.kind, l.provider_reference, l.position
  `;
  const kept = await tx<{ position: number; waits: boolean }[]>`
    SELECT statement_position AS position, handled_at IS NULL AS waits FROM app.partner_message WHERE statement_id = ${id}
  `;
  const heard = new Set(kept.map(({ position }) => position));
  const left = lines.filter(({ position }) => !heard.has(position));
  for (const line of left)
    await keepLine(
      tx,
      partner,
      {
        statementId: id,
        day,
        position: line.position,
        kind: line.kind,
        providerReference: line.provider_reference,
        reference: line.reference,
        merchant: line.merchant,
        direction: line.direction,
        amount: line.amount_xof,
        currency: line.currency,
        effectiveAt: BigInt(line.at_us),
        takenAt: fromMicros(line.taken_us),
      },
      now,
    );
  return left.length > 0 || kept.some(({ waits }) => waits);
}

/**
 * Closes our side of each day up to this one that isn't yet (T40), in order: every entry of the journal about what the
 * partner holds counts once, on its own day, or on the first that wasn't closed when it came. The first day closed is the
 * first whose statement is asked for, whether anything moved on it or not.
 */
async function closeDays(tx: Tx, clock: Clock, partner: Compared): Promise<void> {
  const { provider, environment, day } = partner;
  await tx`SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(${`account ${provider} ${environment}`}, 0))`;
  const now = pgInstant((await clock.sample(tx)).epochMicroseconds);
  const days = await tx<{ day: string }[]>`
    SELECT d.day::date::text AS day
    FROM generate_series(
      coalesce((SELECT max(a.day) + 1 FROM app.account_day a WHERE a.provider = ${provider} AND a.environment = ${environment}),
               least(${day}::date, ${firstDay(tx, partner)})),
      ${day}::date, interval '1 day') d (day)
    ORDER BY d.day
  `;
  for (const { day: each } of days)
    // One statement, so an entry that comes meanwhile is in both or in none.
    await tx`
      WITH moved AS (
        SELECT m.entry_id, m.side, m.change_xof FROM app.account_move m
        WHERE m.provider = ${provider} AND m.environment = ${environment} AND m.day <= ${each}::date
          AND NOT EXISTS (SELECT 1 FROM app.account_day_entry e WHERE e.entry_id = m.entry_id)
      ), before AS (
        SELECT coalesce((SELECT a.closing_xof FROM app.account_day a
                         WHERE a.provider = ${provider} AND a.environment = ${environment} AND a.day = ${each}::date - 1), 0) AS xof
      ), closed AS (
        INSERT INTO app.account_day (provider, environment, day, opening_xof, in_xof, out_xof, corrections_xof, closing_xof,
                                     closed_at)
        SELECT ${provider}, ${environment}, ${each}::date, before.xof, its.came, its.went, its.corrected,
               before.xof + its.came - its.went + its.corrected, ${now}
        FROM before CROSS JOIN (
          SELECT coalesce(sum(change_xof) FILTER (WHERE side = 'in'), 0) AS came,
                 coalesce(-sum(change_xof) FILTER (WHERE side = 'out'), 0) AS went,
                 coalesce(sum(change_xof) FILTER (WHERE side = 'corrected'), 0) AS corrected FROM moved) its
      )
      INSERT INTO app.account_day_entry (entry_id, provider, environment, day)
      SELECT entry_id, ${provider}, ${environment}, ${each}::date FROM moved
    `;
}

/**
 * Every movement to look at for this day: its lines, and ours of that day; with those of an earlier day that we learned of
 * since the last comparison, which may be the ones its statement lacks; and any that an open difference has as nothing of
 * ours, and that something here may be about since.
 */
async function movementsOf(tx: Tx, { id, provider, environment, day }: Compared): Promise<MovementNamed[]> {
  const rows = await tx<{ kind: StatementLine["kind"]; reference: string; ours: string | null }[]>`
    WITH before AS (
      SELECT max(b.day) AS day FROM app.partner_statement b
      WHERE b.provider = ${provider} AND b.environment = ${environment} AND b.day < ${day}::date AND b.compared_at IS NOT NULL
    ), entry AS (
      SELECT j.kind, j.source_id, j.debit_id FROM app.account_move m JOIN app.journal_entry j ON j.id = m.entry_id
      LEFT JOIN app.account_day_entry e ON e.entry_id = m.entry_id
      WHERE m.provider = ${provider} AND m.environment = ${environment}
        AND (m.day = ${day}::date OR (e.day <= ${day}::date AND e.day > (SELECT before.day FROM before) AND m.day < e.day))
    ), ours AS (
      SELECT CASE WHEN n.kind = 'payment_taken_back' THEN 'reversal' ELSE 'collection' END AS kind, d.provider_reference
      FROM entry n JOIN app.debit d ON d.id = n.debit_id
      WHERE n.kind NOT IN ('refund_confirmed', 'payout_confirmed', 'debt_returned')
      UNION SELECT 'refund', r.provider_reference FROM entry n JOIN app.refund r ON r.id = n.source_id
        WHERE n.kind = 'refund_confirmed'
      UNION SELECT 'payout', p.provider_reference
        FROM entry n JOIN app.payout_line l ON l.id = n.source_id JOIN app.payout p ON p.id = l.payout_id
        WHERE n.kind = 'payout_confirmed'
      UNION SELECT 'repayment', r.provider_reference FROM entry n JOIN app.shop_debt_return r ON r.id = n.source_id
        WHERE n.kind = 'debt_returned'
    )
    SELECT m.kind, m.reference, min(m.ours) AS ours FROM (
      SELECT coalesce(l.kind, o.kind) AS kind, coalesce(l.provider_reference, o.provider_reference) AS reference,
             l.reference AS ours
      FROM (SELECT * FROM app.statement_line WHERE statement_id = ${id}) l
      FULL JOIN ours o ON o.kind = l.kind AND o.provider_reference = l.provider_reference
      UNION ALL
      SELECT CASE f.movement WHEN 'payment' THEN 'collection' WHEN 'taken_back' THEN 'reversal'
                             WHEN 'shop_return' THEN 'repayment' ELSE f.movement END, f.provider_reference, NULL
      FROM app.difference f
      WHERE f.provider = ${provider} AND f.environment = ${environment} AND f.settled_at IS NULL
        AND f.movement NOT IN ('fee', 'other') AND ${ofNothing(tx)}
    ) m
    GROUP BY 1, 2 ORDER BY 1, 2
  `;
  return rows.map(({ kind, reference, ours }) => ({ kind, providerReference: reference, reference: ours }));
}

/**
 * Looks at one movement, with its equal on the other side. The first time a statement shows a difference about something
 * we asked for, the partner's record is asked too (spec §16): its answer is written in the difference's history.
 */
async function lookAt(tx: Tx, clock: Clock, statement: Compared, movement: MovementNamed): Promise<void> {
  const subject = await subjectOf(tx, statement, movement);
  const held = await lockSubject(tx, clock, statement, subject);
  await held.examine();
  if (held.record === null) return;
  const shown = await tx<{ id: string; version: number }[]>`
    SELECT f.id, f.version FROM app.difference f
    WHERE f.statement_id = ${statement.id} AND f.settled_at IS NULL AND ${aboutSubject(tx, subject)}
      AND NOT EXISTS (SELECT 1 FROM app.difference_event e WHERE e.difference_id = f.id AND e.kind = 'asked')
    ORDER BY f.id COLLATE "C" FOR UPDATE OF f
  `;
  if (shown.length === 0) return;
  for (const difference of shown) {
    await addDifferenceStep(tx, difference.id, { kind: "asked" }, held.now);
    await changeDifference(tx, difference, held.now, {});
  }
  await held.record.ask();
}
