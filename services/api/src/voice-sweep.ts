// The worker's `voice.sweep` job (ADR-060; T1, T14, T24, T55, T70; FQ60; db/migrations/0041;
// docs/plans/stage-2a-voice.md section 6). Every 15 minutes, in short transactions, each with the clock
// read after its locks (T1):
// 1. the recordings still open (pending, or transcribing with no live lease) that can't be transcribed any
//    more become `failed`: first issued 23 hours ago or more (`expired`), of a session ended, past its
//    expiry or with no message left (`ended`), of an account whose consent isn't current (`withdrawn`), or with the voice workflow
//    off or the month stopped (`unavailable`), locked with SKIP LOCKED, so one a command holds is left for
//    the next run;
// 2. with no transaction open (T24), Storage removes their objects, with every ended recording whose
//    removal isn't confirmed, and every ended one whose last removal came before its last URL could end: a
//    `PUT` that landed after it, by a URL still working, is removed once no URL works;
// 3. another short transaction: `removed_at` under the rows' locks (waiting for a command that holds one:
//    commands hold them briefly), as the server's time read before the removal, never later than it; the
//    transcripts of sessions that ended cleared (FQ60: for the session's life and no longer), SKIP LOCKED;
//    and the job's next run.
// So no recording's object outlives 24 hours after its first URL (T70). One open job (subject
// `recordings`), made by the worker at its start and every hour (`ensureVoiceSweep`); a failure retries it
// with the longest backoff at most, and it never dies (./worker-loop.ts NEVER_DEAD).

import type postgres from "postgres";
import { ENDED } from "./ai/sessions.ts";
import { newId } from "./ids.ts";
import { waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { PRIVATE_BUCKET } from "./storage/buckets.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";
import { UPLOAD_URL_MARGIN_SECONDS } from "./uploads.ts";
import { DISCLOSURE_VERSION, keepRemoved, recordingPath } from "./voice.ts";

/** The most rows one run changes of each kind; more, and it runs again at once. */
export const SWEEP_BATCH = 100;
/** The wait between runs when there was less than a batch to do (ADR-060). */
export const SWEEP_EVERY_MS = 900_000;
/** The one open job's subject. */
export const SWEEP_SUBJECT = "recordings";
/** How long after its first URL a recording never transcribed is ended (ADR-060): a run within the hour after. */
export const EXPIRE_US = 23n * 3_600_000_000n;
/**
 * How long after `url_expires_at` no URL works for sure: Storage's two hours end UPLOAD_URL_MARGIN_SECONDS
 * after it, and as much again for the clocks between the database and Storage (./uploads.ts).
 */
export const URL_END_US = BigInt(2 * UPLOAD_URL_MARGIN_SECONDS) * 1_000_000n;

/** What a run did, for its log line: a word, never a recording's id or a count (T13). */
export type SweepOutcome = "swept" | "more" | "superseded";

const at = (now: ServerNow, us = 0n) => pgInstant(now.epochMicroseconds + us);

/** Whether a recording `r` can't be transcribed any more at `when`, as step 1 says. */
const shut = (tx: postgres.TransactionSql, when: string) => tx`
  NOT EXISTS (SELECT 1 FROM app.ai_call c WHERE c.recording_id = r.id AND c.lease_until > ${when}::timestamptz)
  AND (r.created_at <= ${when}::timestamptz - make_interval(secs => ${Number(EXPIRE_US / 1_000_000n)})
       OR EXISTS (SELECT 1 FROM app.ai_session s WHERE s.id = r.session_id
                  AND (s.status = ANY (${[...ENDED]}::text[]) OR s.expires_at <= ${when}::timestamptz
                       OR s.messages_left = 0))
       OR NOT EXISTS (SELECT 1 FROM app.voice_consent v WHERE v.user_id = r.user_id AND v.withdrawn_at IS NULL
                      AND v.given_version = ${DISCLOSURE_VERSION})
       OR NOT app.ai_available('ai_voice', ${when}::timestamptz))`;

/** Step 1: the open recordings that can't be transcribed any more, `failed` with why; their ids. */
async function endOpen(deps: WorkerDeps, batch: number): Promise<{ ids: string[]; full: boolean }> {
  return deps.sql.begin(async (tx) => {
    const before = at(await deps.clock.sample(tx));
    const candidates = await tx<{ id: string }[]>`
      SELECT r.id FROM app.voice_recording r
      WHERE r.state IN ('pending', 'transcribing') AND ${shut(tx, before)}
      ORDER BY r.created_at, r.id
      LIMIT ${batch}
      FOR UPDATE OF r SKIP LOCKED`;
    if (candidates.length === 0) return { ids: [], full: false };
    const now = at(await deps.clock.sample(tx));
    const ended = await tx<{ id: string }[]>`
      UPDATE app.voice_recording r
      SET state = 'failed', ended_at = ${now}, updated_at = ${now},
          failure = CASE
            WHEN r.created_at <= ${now}::timestamptz - make_interval(secs => ${Number(EXPIRE_US / 1_000_000n)})
              THEN 'expired'
            WHEN EXISTS (SELECT 1 FROM app.ai_session s WHERE s.id = r.session_id
                         AND (s.status = ANY (${[...ENDED]}::text[]) OR s.expires_at <= ${now}::timestamptz
                              OR s.messages_left = 0))
              THEN 'ended'
            WHEN NOT EXISTS (SELECT 1 FROM app.voice_consent v WHERE v.user_id = r.user_id AND v.withdrawn_at IS NULL
                             AND v.given_version = ${DISCLOSURE_VERSION})
              THEN 'withdrawn'
            ELSE 'unavailable'
          END
      WHERE r.id = ANY (${candidates.map((row) => row.id)}::text[]) AND r.state IN ('pending', 'transcribing')
        AND ${shut(tx, now)}
      RETURNING r.id`;
    return { ids: ended.map((row) => row.id), full: candidates.length === batch };
  });
}

/**
 * Step 2's others: ended recordings whose removal isn't confirmed, or came before their last URL could end
 * and that end has passed; oldest first.
 */
async function leftOver(deps: WorkerDeps, exclude: readonly string[], batch: number) {
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const rows = await tx<{ id: string }[]>`
      SELECT id FROM app.voice_recording
      WHERE state IN ('transcribed', 'failed') AND NOT (id = ANY (${[...exclude]}::text[]))
        AND (removed_at IS NULL
             OR (removed_at < url_expires_at + make_interval(secs => ${Number(URL_END_US / 1_000_000n)})
                 AND url_expires_at + make_interval(secs => ${Number(URL_END_US / 1_000_000n)}) <= ${at(now)}::timestamptz))
      ORDER BY ended_at, id
      LIMIT ${batch}`;
    return { ids: rows.map((row) => row.id), full: rows.length === batch };
  });
}

/**
 * Step 3: the removals recorded under their locks, as the server's time before Storage removed them
 * (`removedAt`, never later than the removal: step 2's late-upload rule reads it); the ended sessions'
 * transcripts cleared; the next run.
 */
async function recorded(
  tx: postgres.TransactionSql,
  deps: WorkerDeps,
  job: ClaimedJob,
  removed: { readonly ids: readonly string[]; readonly at: string },
  batch: number,
  more: boolean,
): Promise<SweepOutcome> {
  const { ids } = removed;
  if (ids.length > 0) {
    await tx`SELECT id FROM app.voice_recording WHERE id = ANY (${[...ids]}::text[]) ORDER BY id COLLATE "C" FOR UPDATE`;
    await keepRemoved(tx, ids, removed.at);
  }
  const now = await deps.clock.sample(tx);
  const cleared = await tx`
    UPDATE app.voice_recording SET transcript = NULL, updated_at = GREATEST(updated_at, ${at(now)}::timestamptz)
    WHERE id IN (
      SELECT r.id FROM app.voice_recording r JOIN app.ai_session s ON s.id = r.session_id
      WHERE r.transcript IS NOT NULL
        AND (s.status = ANY (${[...ENDED]}::text[]) OR s.expires_at <= ${at(now)}::timestamptz)
      ORDER BY r.id LIMIT ${batch}
      FOR UPDATE OF r SKIP LOCKED)`;
  const again = more || cleared.count === batch;
  if (!(await waitJob(tx, job, now, again ? 0 : SWEEP_EVERY_MS))) return "superseded";
  return again ? "more" : "swept";
}

/** One run of the sweep, then its next. */
export async function sweepRecordings(
  deps: WorkerDeps,
  job: ClaimedJob,
  batch: number = SWEEP_BATCH,
): Promise<SweepOutcome> {
  const ended = await endOpen(deps, batch);
  const earlier = await leftOver(deps, ended.ids, batch);
  const ids = [...ended.ids, ...earlier.ids];
  const before = at(await deps.sql.begin((tx) => deps.clock.sample(tx)));
  // After the commit, with no transaction open (T24); a failure fails the run, retried (NEVER_DEAD).
  if (ids.length > 0) await deps.storage.remove(PRIVATE_BUCKET.id, ids.map(recordingPath));
  return deps.sql.begin((tx) => recorded(tx, deps, job, { ids, at: before }, batch, ended.full || earlier.full));
}

/**
 * Makes the one open sweep job, due now, unless it's there: the worker asks at its start and every hour
 * after, so one that a restore lost comes back.
 */
export async function ensureVoiceSweep(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = at(await deps.clock.sample(tx));
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'voice.sweep', ${SWEEP_SUBJECT}, 'queued', 0, 0, 0, ${now}, ${now}, ${now})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING`;
  });
}
