// The worker's `upload.retention` job (FQ40; spec §32, "Data handling and account lifecycle"; T1, T14,
// T24, T55; db/migrations/0009; docs/plans/stage-1-upload-retention.md). A ready upload that no command
// attached within UNATTACHED_KEEP_MS has no purpose left: the job discards it, so nothing can attach it
// after, then removes its objects from Storage. One open job of this kind exists (subject
// `unattached`), made by the worker (`ensureRetention`), and it's due again after every run:
// 1. one short transaction: the candidates, oldest first, locked with SKIP LOCKED (an upload a command
//    is attaching right now is left for the next run); the clock after the locks (T1); then, in a
//    statement of its own, so it sees an attachment committed before the locks were granted, the same
//    test again; those still free become `discarded`;
// 2. with no transaction open (T24), Storage removes their objects, with any discarded earlier whose
//    removal failed. A failure here leaves them discarded and not removed, for the next run;
// 3. another short transaction: `removed_at`, under the rows' locks, then the job's next run.
// Attached uploads are never candidates, and `app.keep_upload` refuses to discard one (the backstop).

import type postgres from "postgres";
import { waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { newId } from "./ids.ts";
import { PRIVATE_BUCKET } from "./storage/buckets.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";
import { checkedPath, pendingPath, smallPath } from "./uploads.ts";

/** How long a ready upload waits for a command to attach it: a day after it became ready (FQ40's default). */
export const UNATTACHED_KEEP_MS = 86_400_000;
/** The most uploads one run discards, and the most earlier ones whose removal it retries. */
export const RETENTION_BATCH = 100;
/** The wait between runs when there was less than a batch to do. */
export const RETENTION_EVERY_MS = 3_600_000;
/** The one open job's subject. */
export const RETENTION_SUBJECT = "unattached";

/** What the run did, for its log line: a word, never an upload's id or a count (T13). */
export type RetentionOutcome = "swept" | "more" | "superseded";

const US_PER_MS = 1000n;
const at = (now: ServerNow, ms = 0) => pgInstant(now.epochMicroseconds + BigInt(ms) * US_PER_MS);

/** Discards, under their locks, the ready uploads nothing attached within the window; answers their ids. */
async function discard(deps: WorkerDeps, batch: number): Promise<{ ids: string[]; full: boolean }> {
  return deps.sql.begin(async (tx) => {
    const before = await deps.clock.sample(tx);
    // Candidates as this statement's snapshot sees them; the test that decides comes after the locks.
    const candidates = await tx<{ id: string }[]>`
      SELECT id FROM app.upload
      WHERE status = 'ready' AND ready_at <= ${at(before, -UNATTACHED_KEEP_MS)} AND NOT app.upload_in_use(id)
      ORDER BY ready_at, id
      LIMIT ${batch}
      FOR UPDATE SKIP LOCKED
    `;
    if (candidates.length === 0) return { ids: [], full: false };
    const now = await deps.clock.sample(tx);
    const free = await tx<{ id: string }[]>`
      SELECT id FROM app.upload
      WHERE id = ANY(${candidates.map((row) => row.id)}) AND status = 'ready'
        AND ready_at <= ${at(now, -UNATTACHED_KEEP_MS)} AND NOT app.upload_in_use(id)
      ORDER BY id
    `;
    const ids = free.map((row) => row.id);
    if (ids.length > 0) {
      await tx`
        UPDATE app.upload SET status = 'discarded', discarded_at = ${at(now)}, updated_at = ${at(now)}
        WHERE id = ANY(${ids})
      `;
    }
    return { ids, full: candidates.length === batch };
  });
}

/** Discarded uploads whose objects a run before failed to remove, oldest first. */
async function leftOver(deps: WorkerDeps, exclude: readonly string[], batch: number) {
  const rows = await deps.sql.begin(
    (tx) => tx<{ id: string }[]>`
      SELECT id FROM app.upload
      WHERE status = 'discarded' AND removed_at IS NULL AND NOT (id = ANY(${[...exclude]}))
      ORDER BY discarded_at, id
      LIMIT ${batch}
    `,
  );
  return { ids: rows.map((row) => row.id), full: rows.length === batch };
}

/** Records the removal of `ids`' objects, under their locks, then sets the job's next run. */
async function recorded(
  tx: postgres.TransactionSql,
  deps: WorkerDeps,
  job: ClaimedJob,
  ids: readonly string[],
  more: boolean,
): Promise<RetentionOutcome> {
  if (ids.length > 0) {
    await tx`SELECT id FROM app.upload WHERE id = ANY(${[...ids]}) ORDER BY id FOR UPDATE`;
  }
  const now = await deps.clock.sample(tx);
  if (ids.length > 0) {
    await tx`
      UPDATE app.upload SET removed_at = ${at(now)}, updated_at = ${at(now)}
      WHERE id = ANY(${[...ids]}) AND status = 'discarded' AND removed_at IS NULL
    `;
  }
  if (!(await waitJob(tx, job, now, more ? 0 : RETENTION_EVERY_MS))) return "superseded";
  return more ? "more" : "swept";
}

export async function retainUploads(
  deps: WorkerDeps,
  job: ClaimedJob,
  batch: number = RETENTION_BATCH,
): Promise<RetentionOutcome> {
  const discarded = await discard(deps, batch);
  const earlier = await leftOver(deps, discarded.ids, batch);
  const ids = [...discarded.ids, ...earlier.ids];
  // After the commit, with no transaction open (T24): every object an upload can have.
  if (ids.length > 0) {
    await deps.storage.remove(
      PRIVATE_BUCKET.id,
      ids.flatMap((id) => [checkedPath(id), smallPath(id), pendingPath(id)]),
    );
  }
  return deps.sql.begin((tx) => recorded(tx, deps, job, ids, discarded.full || earlier.full));
}

/**
 * Makes the one open retention job, due now, unless it's there: the worker asks at its start and
 * every hour after, so one that died, or that a restore lost, comes back.
 */
export async function ensureRetention(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'upload.retention', ${RETENTION_SUBJECT}, 'queued', 0, 0, 0,
              ${at(now)}, ${at(now)}, ${at(now)})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING
    `;
  });
}
