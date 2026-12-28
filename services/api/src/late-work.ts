// What the worker should have done and hasn't (spec §33; T1, T9, T13, T55; db/migrations/0100;
// docs/plans/stage-6-service-page.md): the jobs due for half an hour that nobody has taken, because the worker
// stopped or has too much to do, and those that have failed for as long. Studio's page says it by what a buyer or a
// shop misses (./studio-service.ts), and anyone may ask whether there's any (./health.ts).
//
// A job that gave up after its ten tries (./jobs.ts MAX_ATTEMPTS) has one more round each day (`ensureSecondTries`),
// so that once its cause is repaired nobody has to start it again.

import type postgres from "postgres";
import type { JobKind, WorkerDeps } from "./jobs.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, pgInstant } from "./time/instants.ts";

/** What waits, as the contract names it (`LateWork.work`). */
export type Work =
  | "photos"
  | "search"
  | "alerts"
  | "price_checks"
  | "reservations"
  | "payments"
  | "refunds"
  | "payouts"
  | "statements"
  | "plans"
  | "cleanup";

/** Nobody waits for an evaluation of the models but whoever asked for it, who asks again; it costs money each time (ADR-062). */
type Waited = Exclude<JobKind, "ai.evaluate">;

/** Which work each kind of job is part of: one the worker gains fails typecheck until it's here. */
const WORK_OF: Readonly<Record<Waited, Work>> = {
  "upload.check": "photos",
  "catalog_image.derive": "photos",
  "catalog_image.withdraw": "photos",
  "branch_photo.derive": "photos",
  "branch_photo.withdraw": "photos",
  "catalog.embed": "search",
  "catalog.reindex": "search",
  "price_alert.match": "alerts",
  "branch_prices.match": "alerts",
  "stock_move.match": "alerts",
  "price_checks.draw": "price_checks",
  "reservation.lapse": "reservations",
  "payment.follow": "payments",
  "partner.message": "payments",
  "refund.follow": "refunds",
  "money_recovery.end": "refunds",
  "case_decision.apply": "refunds",
  "payout_account.check": "payouts",
  "payouts.prepare": "payouts",
  "payout.follow": "payouts",
  "statements.fetch": "statements",
  "statement.compare": "statements",
  "campaign.close": "plans",
  "campaign.units": "plans",
  "campaign.place": "plans",
  "campaign.purchase": "plans",
  "purchase.uncollected": "plans",
  "purchase_case.end": "plans",
  "upload.retention": "cleanup",
  "ai.purge": "cleanup",
  "voice.sweep": "cleanup",
  "records.sweep": "cleanup",
};

/** How long a job may wait, or fail, before it's late. */
export const LATE_MS = 1_800_000;
/** How long after its last failure a job that gave up tries again. */
export const SECOND_TRY_MS = 86_400_000;

const US_PER_MS = 1000n;
const KINDS = Object.keys(WORK_OF);
const before = (now: ServerNow, ms: number) => pgInstant(now.epochMicroseconds - BigInt(ms) * US_PER_MS);

/**
 * The late jobs at `now`, each since when: due, and in nobody's hands; or failing, unless one made since for the same
 * subject has been done, or has waited its turn again with nothing failed (a recurring job is made anew each hour).
 *
 * A worker from before the column (db/migrations/0100), running for the minutes of a deploy, leaves `failing_since` as it
 * was: only a job whose last word is a failure counts.
 */
function lateJobs(tx: postgres.TransactionSql, now: ServerNow) {
  const limit = before(now, LATE_MS);
  return tx`
    SELECT kind, subject_id, run_at AS since FROM app.job
    WHERE state IN ('queued', 'running') AND run_at <= ${limit} AND kind = ANY (${KINDS})
      AND (lease_until IS NULL OR lease_until <= ${pgInstant(now.epochMicroseconds)})
    UNION ALL
    SELECT j.kind, j.subject_id, j.failing_since FROM app.job j
    WHERE j.failing_since <= ${limit} AND j.kind = ANY (${KINDS})
      AND (j.last_error IS NOT NULL OR j.crashes > 0)
      AND NOT EXISTS (SELECT 1 FROM app.job n
                      WHERE n.kind = j.kind AND n.subject_id = j.subject_id AND n.created_at > j.created_at
                        AND n.failing_since IS NULL AND (n.state = 'done' OR n.claims > n.attempts))`;
}

/** Since when something has been late, or undefined when nothing is. */
export async function lateSince(tx: postgres.TransactionSql, now: ServerNow): Promise<bigint | undefined> {
  const [row] = await tx<{ since_us: string | null }[]>`
    SELECT (EXTRACT(EPOCH FROM min(since)) * 1000000)::int8::text AS since_us FROM (${lateJobs(tx, now)}) late`;
  return fromMicros(row?.since_us ?? null) ?? undefined;
}

export interface LateWork {
  readonly work: Work;
  readonly waiting: number;
  readonly since: bigint;
}

/** What's late at `now`: each work once, with how many subjects of it wait and since when, the oldest first. */
export async function lateWork(tx: postgres.TransactionSql, now: ServerNow): Promise<LateWork[]> {
  const rows = await tx<{ work: Work; waiting: number; since_us: string }[]>`
    SELECT its.work, count(DISTINCT late.subject_id)::int4 AS waiting,
           (EXTRACT(EPOCH FROM min(late.since)) * 1000000)::int8::text AS since_us
    FROM (${lateJobs(tx, now)}) late
    JOIN unnest(${KINDS}::text[], ${Object.values(WORK_OF)}::text[]) AS its (kind, work) USING (kind)
    GROUP BY its.work ORDER BY min(late.since), its.work`;
  return rows.map(({ work, waiting, since_us }) => ({ work, waiting, since: fromMicros(since_us) ?? 0n }));
}

/**
 * Gives each job that gave up a day ago another round of tries (T55), unless one made since is there for the same
 * subject. Every handler is safe to run again: it reads what it's about as it is now.
 */
export async function ensureSecondTries(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      UPDATE app.job j
      SET state = 'queued', attempts = 0, run_at = ${at}, updated_at = ${at},
          failing_since = COALESCE(j.failing_since, j.updated_at)
      WHERE j.state = 'dead' AND j.updated_at <= ${before(now, SECOND_TRY_MS)} AND j.kind = ANY (${KINDS})
        AND NOT EXISTS (SELECT 1 FROM app.job n
                        WHERE n.kind = j.kind AND n.subject_id = j.subject_id AND n.id <> j.id
                          AND (n.state IN ('queued', 'running') OR (n.created_at, n.id) > (j.created_at, j.id)))`;
  });
}
