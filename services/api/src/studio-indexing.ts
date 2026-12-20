// S02 / Indexation (the contract's listStudioIndexingJobs, getStudioIndexingJob, retryStudioIndexingJob and
// getStudioReindex; ai §17, §17.1; cat §11.2, §13.2; ADR-048, ADR-062; T1, T6, T7, T9, T13, T54, T57, T68;
// db/migrations/0040; docs/plans/stage-2a-retrieval.md section 4), for the admin alone: the catalog's indexing
// jobs with the index's health, one job, its retry with a reason, and the reindex. No answer names a text, a
// vector, a buyer's query or an account (T57, T68): a job is an entry's version, a model and its state, and a
// failure is a kind in Studio's words, never the provider's (T13).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
/** The window of the P95 (the contract's `latency_p95_ms`): the last 7 days. */
const LATENCY_WINDOW_US = 7n * 24n * 3_600_000_000n;

interface JobRow {
  readonly id: string;
  readonly version: number;
  readonly entry_id: string;
  readonly kind: "family" | "variant";
  readonly title: string;
  readonly number: number;
  readonly model: string;
  readonly state: string;
  readonly failure: string | null;
  readonly attempts: number;
  readonly queued_us: string;
  readonly finished_us: string | null;
}

const instant = (us: string): string => contractInstant(fromMicros(us) ?? 0n);

/** The jobs `rest` selects (a fragment after `WHERE`, on the job `j`, with its order and limit). */
function jobRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<JobRow[]>`
    SELECT j.id, j.version, j.entry_id, e.kind, v.title, j.number, j.model, j.state, j.failure, j.attempts,
           (EXTRACT(EPOCH FROM j.queued_at) * 1000000)::int8::text AS queued_us,
           (EXTRACT(EPOCH FROM j.finished_at) * 1000000)::int8::text AS finished_us
    FROM app.catalog_index_job j
    JOIN app.catalog_entry e ON e.id = j.entry_id
    JOIN app.catalog_version v ON v.entry_id = j.entry_id AND v.number = j.number
    WHERE ${rest}`;
}

/** The contract's StudioIndexingJob. */
function jobOf(row: JobRow): Record<string, unknown> {
  return {
    id: row.id,
    version: row.version,
    entry: { id: row.entry_id, kind: row.kind, title: row.title },
    catalog_version: row.number,
    model: row.model,
    state: row.state,
    ...(row.failure === null ? {} : { failure: row.failure }),
    attempts: row.attempts,
    queued_at: instant(row.queued_us),
    ...(row.finished_us === null ? {} : { finished_at: instant(row.finished_us) }),
  };
}

const NEWEST = (tx: postgres.TransactionSql) => tx`j.queued_at DESC, j.id COLLATE "C" DESC`;

interface Health {
  readonly pending: number;
  readonly running: number;
  readonly suspended: number;
  readonly failed: number;
  readonly stale: number;
  readonly oldest_us: string | null;
  readonly p95_ms: number | null;
}

/**
 * The index's health at `now`: each state's count apart, the oldest pending job's queueing, and the P95 from
 * queued to done over the jobs publications queued and finished in the last 7 days (ai §17.1's 60 s target),
 * a reindex's and the first indexing's left out. A job done before its queueing's instant (a moved clock)
 * counts as 0.
 */
async function healthAt(tx: postgres.TransactionSql, now: ServerNow): Promise<Health> {
  const end = pgInstant(now.epochMicroseconds);
  const start = pgInstant(now.epochMicroseconds - LATENCY_WINDOW_US);
  const [row] = await tx<Health[]>`
    SELECT count(*) FILTER (WHERE state = 'pending')::int AS pending,
           count(*) FILTER (WHERE state = 'running')::int AS running,
           count(*) FILTER (WHERE state = 'suspended')::int AS suspended,
           count(*) FILTER (WHERE state = 'failed')::int AS failed,
           count(*) FILTER (WHERE state = 'stale')::int AS stale,
           (EXTRACT(EPOCH FROM min(queued_at) FILTER (WHERE state = 'pending')) * 1000000)::int8::text AS oldest_us,
           (SELECT round(percentile_cont(0.95) WITHIN GROUP (
                     ORDER BY GREATEST(0, EXTRACT(EPOCH FROM (d.finished_at - d.queued_at)) * 1000)))::float8
            FROM app.catalog_index_job d
            WHERE d.state = 'done' AND d.queued_by = 'publication'
              AND d.finished_at > ${start} AND d.finished_at <= ${end}) AS p95_ms
    FROM app.catalog_index_job`;
  if (row === undefined) throw new Error("studio-indexing: the counts answered no row");
  return row;
}

/**
 * S02 / Indexation (listStudioIndexingJobs), for the admin: jobs newest first (by queueing, then id), one
 * state's when asked, with the index's health beside them. The cursor is the last job served.
 */
export async function listStudioIndexingJobs(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "listStudioIndexingJobs", now);
    if ("refusal" in operator) return operator;
    let after = tx`true`;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" } as const;
      const [from] = await tx`SELECT 1 FROM app.catalog_index_job WHERE id = ${query.cursor}`;
      if (from === undefined) return { invalid: "cursor" } as const;
      after = tx`(j.queued_at, j.id COLLATE "C") <
                 (SELECT c.queued_at, c.id COLLATE "C" FROM app.catalog_index_job c WHERE c.id = ${query.cursor})`;
    }
    const state = query.state === undefined ? tx`true` : tx`j.state = ${query.state}`;
    const rows = await jobRows(tx, tx`${state} AND ${after} ORDER BY ${NEWEST(tx)} LIMIT ${limit + 1}`);
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    const health = await healthAt(tx, now);
    return {
      page: {
        items: shown.map(jobOf),
        ...(last === undefined ? {} : { next_cursor: last.id }),
        pending: health.pending,
        running: health.running,
        suspended: health.suspended,
        failed: health.failed,
        stale: health.stale,
        ...(health.oldest_us === null ? {} : { oldest_pending_at: instant(health.oldest_us) }),
        ...(health.p95_ms === null ? {} : { latency_p95_ms: health.p95_ms }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioIndexingJobPage", answer.page);
}

/** S02 / Indexation's job (getStudioIndexingJob), for the admin; a guessed job NOT_FOUND (T7). */
export async function getStudioIndexingJob(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { job_id: jobId } = request.params as { job_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioIndexingJob", now);
    if ("refusal" in operator) return operator;
    const [row] = await jobRows(tx, tx`j.id = ${jobId}`);
    return row === undefined ? ({ refusal: "NOT_FOUND" } as const) : { row };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioIndexingJob", jobOf(answer.row));
}

/** The policy, then the job, as a replay asks them again (T6, T7). */
function retryRefusal(deps: Deps, request: FastifyRequest, jobId: string) {
  return async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, "retryStudioIndexingJob", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.catalog_index_job WHERE id = ${jobId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
}

/**
 * S02 / Indexation's « Relancer » (retryStudioIndexingJob), an admin's, as one command (T54): the receipt; the
 * policy before any lock; the job `FOR UPDATE` (NOT_FOUND if there's none; ADR-062); the clock and the policy
 * after it (T1); `If-Match` its version; a job that isn't failed STATE_CONFLICT (a stale one is never retried).
 * A failed job pending again with three more tries, its `catalog.embed` due now, or suspended while inference
 * is stopped (the upkeep resumes it); the audit row with the reason (F25's « Motif »; spec §19). A retry with
 * the same key answers the retry it made.
 */
export async function retryStudioIndexingJob(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { job_id: jobId } = request.params as { job_id: string };
  const body = request.body as { reason: string };
  const operationId = "retryStudioIndexingJob";
  const refusal = retryRefusal(deps, request, jobId);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt: Receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: refusal,
  };
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [job] = await tx<{ version: number; state: string }[]>`
      SELECT version, state FROM app.catalog_index_job WHERE id = ${jobId} FOR UPDATE`;
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, operationId, now);
    if ("refusal" in operator) return operator;
    if (job === undefined) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (job.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: job.version } };
    if (job.state !== "failed") return { refusal: "STATE_CONFLICT" };
    const at = pgInstant(now.epochMicroseconds);
    const [available] = await tx<{ on: boolean }[]>`SELECT app.ai_available('ai_embeddings', ${at}) AS on`;
    const state = available?.on === true ? "pending" : "suspended";
    await tx`
      UPDATE app.catalog_index_job
      SET state = ${state}, failure = NULL, tries = 0, finished_at = NULL, version = version + 1
      WHERE id = ${jobId}`;
    if (state === "pending") await jobDue(tx, "catalog.embed", jobId, newId("job"), now);
    await audit(tx, {
      actorId: operator.userId,
      action: "indexing_job.retry",
      targetType: "indexing_job",
      targetId: jobId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    const [row] = await jobRows(tx, tx`j.id = ${jobId}`);
    if (row === undefined) throw new Error("studio-indexing: a job went missing under its lock");
    return { ok: { status: 201, audience: "studio", schema: "StudioIndexingJob", value: jobOf(row), now } };
  });
}

/**
 * S02 / Indexation's reindex (getStudioReindex), for the admin (ai §17; F23, F26): `none` before any reindex,
 * the serving model's progress over the first indexing; while one runs, `running`, or `suspended` while
 * inference is stopped, its model's progress; `done` once its model serves. `done` of `total` count the
 * current published versions (the search index's rows) and those with the model's vector of their text.
 */
export async function getStudioReindex(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioReindex", now);
    if ("refusal" in operator) return operator;
    const at = pgInstant(now.epochMicroseconds);
    const [row] = await tx<
      {
        serving_model: string;
        reindex_model: string | null;
        started_us: string | null;
        finished_us: string | null;
        available: boolean;
      }[]
    >`
      SELECT serving_model, reindex_model,
             (EXTRACT(EPOCH FROM started_at) * 1000000)::int8::text AS started_us,
             (EXTRACT(EPOCH FROM finished_at) * 1000000)::int8::text AS finished_us,
             app.ai_available('ai_embeddings', ${at}) AS available
      FROM app.catalog_reindex WHERE id = 'catalog'`;
    if (row === undefined) throw new Error("studio-indexing: the serving model's row is missing");
    const model = row.reindex_model ?? row.serving_model;
    const [counts] = await tx<{ done: number; total: number }[]>`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE EXISTS (SELECT 1 FROM app.catalog_embedding x
                                            WHERE x.entry_id = s.entry_id AND x.model = ${model}
                                              AND x.text_sha256 = s.text_sha256))::int AS done
      FROM app.catalog_search s`;
    if (counts === undefined) throw new Error("studio-indexing: the counts answered no row");
    const state =
      row.reindex_model === null ? "none" : row.finished_us !== null ? "done" : row.available ? "running" : "suspended";
    return {
      reindex: {
        state,
        model,
        done: counts.done,
        total: counts.total,
        ...(row.started_us === null ? {} : { started_at: instant(row.started_us) }),
        ...(row.finished_us === null ? {} : { finished_at: instant(row.finished_us) }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioReindex", answer.reindex);
}
