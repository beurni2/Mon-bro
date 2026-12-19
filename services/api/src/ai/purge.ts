// The worker's `ai.purge` job (ai §4.1, §15.1, §16.1; FQ98; T1, T24, T55, T68; db/migrations/0038, 0039;
// docs/plans/stage-2a-messages.md section 6). Hourly, in short transactions, each with the clock read
// after its locks (T1):
// 1. open guidance sessions past their expiry become `expired`, one version up, their `updated_at` kept
//    (0038's trigger allows only that change once a session has expired), oldest first, locked with
//    SKIP LOCKED, so a session a command holds is left for the next run;
// 2. the validated answers past their 24 hours, or of a session that ended, are deleted (T68: an answer
//    is kept no longer than its session can read it);
// 3. the model calls' leases past their end are deleted (a request that died).
// A session is read as expired at its expiry whatever this job's lag (T1, T55: access never waits for a
// job); the job only writes what every read already answers. One open job (subject `sessions`), made by
// the worker at its start and every hour (`ensureAiPurge`), due again after each run.

import type postgres from "postgres";
import { newId } from "../ids.ts";
import { waitJob, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import { pgInstant } from "../time/instants.ts";

/** The most rows one run changes of each kind; more, and it runs again at once. */
export const PURGE_BATCH = 200;
/** The wait between runs when there was less than a batch to do. */
export const PURGE_EVERY_MS = 3_600_000;
/** The one open job's subject. */
export const PURGE_SUBJECT = "sessions";

/** What a run did, for its log line: a word, never a session's id or a count (T13). */
export type PurgeOutcome = "purged" | "more" | "superseded";

const ENDED = ["completed", "discarded", "expired", "failed"];

/** Step 1: the open sessions past their expiry, `expired`; whether a batch was full. */
async function expire(tx: postgres.TransactionSql, deps: WorkerDeps, batch: number): Promise<boolean> {
  const before = await deps.clock.sample(tx);
  const candidates = await tx<{ id: string }[]>`
    SELECT id FROM app.ai_session
    WHERE status <> ALL (${ENDED}::text[]) AND expires_at <= ${pgInstant(before.epochMicroseconds)}
    ORDER BY expires_at, id
    LIMIT ${batch}
    FOR UPDATE SKIP LOCKED`;
  if (candidates.length === 0) return false;
  const now = await deps.clock.sample(tx);
  await tx`
    UPDATE app.ai_session SET status = 'expired', version = version + 1
    WHERE id = ANY (${candidates.map((row) => row.id)}::text[])
      AND status <> ALL (${ENDED}::text[]) AND expires_at <= ${pgInstant(now.epochMicroseconds)}`;
  return candidates.length === batch;
}

/** Steps 2 and 3: the answers and the leases nothing reads any more; whether a batch was full. */
async function forget(tx: postgres.TransactionSql, deps: WorkerDeps, batch: number): Promise<boolean> {
  const now = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
  const answers = await tx`
    DELETE FROM app.ai_cache WHERE key IN (
      SELECT c.key FROM app.ai_cache c JOIN app.ai_session s ON s.id = c.session_id
      WHERE c.expires_at <= ${now} OR s.status = ANY (${ENDED}::text[]) OR s.expires_at <= ${now}
      ORDER BY c.key LIMIT ${batch})`;
  const leases = await tx`
    DELETE FROM app.ai_call WHERE user_id IN (
      SELECT user_id FROM app.ai_call WHERE lease_until <= ${now} ORDER BY user_id LIMIT ${batch}
      FOR UPDATE SKIP LOCKED)`;
  return answers.count === batch || leases.count === batch;
}

/** One run of the purge, then its next. */
export async function purgeAi(deps: WorkerDeps, job: ClaimedJob, batch: number = PURGE_BATCH): Promise<PurgeOutcome> {
  const expiredMore = await deps.sql.begin((tx) => expire(tx, deps, batch));
  const forgotMore = await deps.sql.begin((tx) => forget(tx, deps, batch));
  const more = expiredMore || forgotMore;
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    if (!(await waitJob(tx, job, now, more ? 0 : PURGE_EVERY_MS))) return "superseded";
    return more ? "more" : "purged";
  });
}

/**
 * Makes the one open purge job, due now, unless it's there: the worker asks at its start and every hour
 * after, so one that died, or that a restore lost, comes back.
 */
export async function ensureAiPurge(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'ai.purge', ${PURGE_SUBJECT}, 'queued', 0, 0, 0, ${now}, ${now}, ${now})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING`;
  });
}
