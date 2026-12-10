// The worker's jobs (docs/TECH-DESIGN.md section 6, "The outbox and jobs"; spec §31; T1, T24, T55;
// db/migrations/0007). A job is claimed under a lease in a short transaction, with
// `FOR UPDATE SKIP LOCKED` so two workers never take the same one, and the clock read after the lock
// (T1). It's handled with no transaction open, since its calls go outside the database (T24), and
// finished in another short transaction. A claim counts an attempt, and the count fences the job: a
// worker whose lease ran out, and whose job another worker then took, finds its finish refused.

import type postgres from "postgres";
import type { Deps } from "./deps.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

export type JobKind = "upload.check";

export interface ClaimedJob {
  readonly id: string;
  readonly kind: JobKind;
  readonly subjectId: string;
  /** This claim's attempt, counted from 1: the fence of its finish. */
  readonly attempt: number;
}

/** How long a claim holds a job before another worker may take it. */
export const LEASE_MS = 120_000;
/** Attempts that end in a failure before a job is dead. */
export const MAX_ATTEMPTS = 10;
/** The first wait after a failure, doubled each time, to at most MAX_BACKOFF_MS, with jitter. */
export const FIRST_BACKOFF_MS = 5_000;
export const MAX_BACKOFF_MS = 600_000;

const US_PER_MS = 1000n;
const at = (now: ServerNow, ms = 0) => pgInstant(now.epochMicroseconds + BigInt(ms) * US_PER_MS);

/** The wait before attempt `attempt + 1` after a failure: doubling from 5 seconds, then a jitter of up to a fifth. */
export function backoffMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(MAX_BACKOFF_MS, FIRST_BACKOFF_MS * 2 ** Math.max(0, attempt - 1));
  return Math.round(base * (1 - 0.2 * random()));
}

/** Claims the next due job, or nothing when none is due. */
export async function claimJob(deps: Pick<Deps, "sql" | "clock">): Promise<ClaimedJob | undefined> {
  return deps.sql.begin(async (tx) => {
    // Due now: queued and its time come, or running with its lease run out (a worker that stopped).
    const before = await deps.clock.sample(tx);
    const [row] = await tx<{ id: string; kind: JobKind; subject_id: string }[]>`
      SELECT id, kind, subject_id FROM app.job
      WHERE state IN ('queued', 'running') AND run_at <= ${at(before)}
        AND (lease_until IS NULL OR lease_until <= ${at(before)})
      ORDER BY run_at, id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    if (!row) return undefined;
    const now = await deps.clock.sample(tx);
    const [claimed] = await tx<{ attempts: number }[]>`
      UPDATE app.job
      SET state = 'running', attempts = attempts + 1, lease_until = ${at(now, LEASE_MS)}, updated_at = ${at(now)}
      WHERE id = ${row.id}
      RETURNING attempts
    `;
    if (!claimed) throw new Error("jobs: a locked job vanished");
    return { id: row.id, kind: row.kind, subjectId: row.subject_id, attempt: claimed.attempts };
  });
}

/** Finishes the job: nothing left to do. False when the claim no longer holds it. */
export async function finishJob(tx: postgres.TransactionSql, job: ClaimedJob, now: ServerNow): Promise<boolean> {
  const rows = await tx`
    UPDATE app.job SET state = 'done', lease_until = NULL, last_error = NULL, updated_at = ${at(now)}
    WHERE id = ${job.id} AND state = 'running' AND attempts = ${job.attempt}
    RETURNING 1
  `;
  return rows.length > 0;
}

/**
 * Due again in `afterMs`, with nothing having failed (a file not arrived yet): its attempts start
 * over, since they count failures in a row. False when the claim no longer holds it.
 */
export async function waitJob(
  tx: postgres.TransactionSql,
  job: ClaimedJob,
  now: ServerNow,
  afterMs: number,
): Promise<boolean> {
  const rows = await tx`
    UPDATE app.job
    SET state = 'queued', attempts = 0, lease_until = NULL, last_error = NULL, run_at = ${at(now, afterMs)},
        updated_at = ${at(now)}
    WHERE id = ${job.id} AND state = 'running' AND attempts = ${job.attempt}
    RETURNING 1
  `;
  return rows.length > 0;
}

/**
 * After a failure (`error`, a kind such as `storage_unavailable`): due again after its backoff, or dead
 * once it has failed MAX_ATTEMPTS times. Answers the state it's left in, or undefined when the claim
 * no longer holds it.
 */
export async function failJob(
  deps: Pick<Deps, "sql" | "clock">,
  job: ClaimedJob,
  error: string,
  random: () => number = Math.random,
): Promise<"queued" | "dead" | undefined> {
  return deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const dead = job.attempt >= MAX_ATTEMPTS;
    const rows = await tx`
      UPDATE app.job
      SET state = ${dead ? "dead" : "queued"}, lease_until = NULL, last_error = ${error},
          run_at = ${at(now, dead ? 0 : backoffMs(job.attempt, random))}, updated_at = ${at(now)}
      WHERE id = ${job.id} AND state = 'running' AND attempts = ${job.attempt}
      RETURNING 1
    `;
    if (rows.length === 0) return undefined;
    return dead ? "dead" : "queued";
  });
}
