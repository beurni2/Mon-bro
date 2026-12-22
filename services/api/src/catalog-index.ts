// The catalog's indexing by meaning, in the worker (ai §6.3, §14.1, §17; cat §3.2, §11.2, §13.2; ADR-048,
// ADR-061, ADR-062; T1, T13, T24, T55, T57, T68, T69; db/migrations/0040; docs/plans/stage-2a-retrieval.md
// section 4). Two kinds of job:
// - `catalog.embed`, one indexing job's call (its subject, `app.catalog_index_job`'s id), in three steps: a
//   short transaction that locks the job and decides whether a call is needed, the call with no transaction
//   open (T24), and a short transaction that locks the job again and writes what the call answered. A job
//   suspended while inference is stopped, stale once its version or its model is no longer the one indexed,
//   done with no call when a vector of the same text and model is there; three tries, then failed with its
//   reason in Studio's words (T13, T57). Every call is charged, last (ADR-061), with no mode.
// - `catalog.reindex`, the catalog's upkeep, one open job like `ai.purge`, every minute: a reindex started
//   when the active embedding model (./ai/models.ts) isn't the serving one, any current version left without
//   a job queued (a race with a reindex's start, a lost job), suspended jobs resumed once inference may run
//   again, and the reindex done, its model serving, once every current version has its vector.
// No log line or job names an entry, a text or a vector (T13).

import { withoutContactDetails } from "@monbro/domain/text";
import type postgres from "postgres";
import { recordUsage, type Usage, type UsageOutcome } from "./ai/budget.ts";
import {
  embedWithin,
  EmbeddingFailure,
  vectorText,
  type EmbeddingAdapter,
  type EmbeddingFailureKind,
} from "./ai/embedding.ts";
import { newId } from "./ids.ts";
import { backoffMs, finishJob, waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/** Calls a job makes before it fails, from its queueing or its last retry. */
export const MAX_TRIES = 3;
/** The upkeep's wait between runs. */
export const UPKEEP_EVERY_MS = 60_000;
/** The upkeep's one open job's subject. */
export const UPKEEP_SUBJECT = "catalog";
/** The most jobs one upkeep run resumes or requeues of each kind; more, and it runs again at once. */
export const UPKEEP_BATCH = 500;

/** What a `catalog.embed` run did, for its log line: a word, never an entry or a text (T13). */
export type EmbedOutcome =
  "embedded" | "reused" | "suspended" | "stale" | "gone" | "retrying" | "failed" | "superseded";

interface JobRow {
  readonly id: string;
  readonly entry_id: string;
  readonly number: number;
  readonly text_sha256: Buffer;
  readonly model: string;
  readonly state: string;
  readonly tries: number;
}

const at = (now: ServerNow) => pgInstant(now.epochMicroseconds);

async function lockedJob(tx: postgres.TransactionSql, id: string): Promise<JobRow | undefined> {
  const [row] = await tx<JobRow[]>`
    SELECT id, entry_id, number, text_sha256, model, state, tries FROM app.catalog_index_job WHERE id = ${id}
    FOR UPDATE`;
  return row;
}

/** Whether `job` is still for its entry's current published version and text (its `catalog_search` row). */
async function isCurrent(tx: postgres.TransactionSql, job: JobRow): Promise<boolean> {
  const [row] = await tx<{ number: number; text_sha256: Buffer }[]>`
    SELECT number, text_sha256 FROM app.catalog_search WHERE entry_id = ${job.entry_id}`;
  return row !== undefined && row.number === job.number && row.text_sha256.equals(job.text_sha256);
}

/** Moves `job` to `state`, one version up, with what else changes. */
async function moveJob(
  tx: postgres.TransactionSql,
  job: JobRow,
  state: "pending" | "running" | "suspended" | "failed" | "stale" | "done",
  now: ServerNow,
  terms: { readonly failure?: EmbeddingFailureKind; readonly call?: boolean } = {},
): Promise<void> {
  const ended = state === "failed" || state === "stale" || state === "done";
  const call = terms.call === true ? 1 : 0;
  await tx`
    UPDATE app.catalog_index_job
    SET state = ${state}, failure = ${terms.failure ?? null}, attempts = attempts + ${call}, tries = tries + ${call},
        finished_at = ${ended ? at(now) : null}, version = version + 1
    WHERE id = ${job.id}`;
}

type Prepared = { readonly outcome: EmbedOutcome } | { readonly call: { readonly job: JobRow; readonly text: string } };

/** Step 1: whether a call is needed, the job `running` if so, with its text. */
async function prepare(deps: WorkerDeps, claimed: ClaimedJob): Promise<Prepared> {
  return deps.sql.begin(async (tx): Promise<Prepared> => {
    const job = await lockedJob(tx, claimed.subjectId);
    const now = await deps.clock.sample(tx);
    const end = async (outcome: EmbedOutcome): Promise<Prepared> => ({
      outcome: (await finishJob(tx, claimed, now)) ? outcome : "superseded",
    });
    if (job === undefined || !["pending", "running"].includes(job.state)) return end("gone");
    // A model no longer the one indexing (a reindex began) or a version no longer current: never made.
    if (job.model !== deps.embedding.model.model || !(await isCurrent(tx, job))) {
      await moveJob(tx, job, "stale", now);
      return end("stale");
    }
    // Still running: the claim before this one stopped mid-call (a crash), which counted its try.
    if (job.state === "running" && job.tries >= MAX_TRIES) {
      await moveJob(tx, job, "failed", now, { failure: "timed_out" });
      return end("failed");
    }
    const [reused] = await tx`
      SELECT 1 FROM app.catalog_embedding
      WHERE entry_id = ${job.entry_id} AND model = ${job.model} AND text_sha256 = ${job.text_sha256}`;
    if (reused !== undefined) {
      await moveJob(tx, job, "done", now);
      return end("reused");
    }
    const [available] = await tx<{ on: boolean }[]>`SELECT app.ai_available('ai_embeddings', ${at(now)}) AS on`;
    if (available?.on !== true) {
      // The upkeep resumes it once inference may run again (`keepCatalogIndex`): no call, no try.
      await moveJob(tx, job, "suspended", now);
      return end("suspended");
    }
    const [version] = await tx<{ text: string }[]>`
      SELECT app.catalog_text(title, aliases, brand, model, grade) AS text FROM app.catalog_version
      WHERE entry_id = ${job.entry_id} AND number = ${job.number}`;
    if (version === undefined) throw new Error("catalog-index: a job's version went missing");
    await moveJob(tx, job, "running", now, { call: true });
    return { call: { job, text: version.text } };
  });
}

const OUTCOMES: Record<EmbeddingFailureKind, UsageOutcome> = {
  provider_unavailable: "error",
  provider_refused: "error",
  invalid_output: "error",
  timed_out: "timeout",
};

/** One published text's call, whatever came of it: its vector, or why it has none, and its usage, of no mode. */
export type Embedded = { readonly usage: Usage } & (
  { readonly vector: readonly number[] } | { readonly failure: EmbeddingFailureKind }
);

/**
 * `text`'s vector by `embedding`, waited for `ms` at most, with no transaction open (T24). What looks like a
 * contact detail is taken out first: Studio may have published one a shop or a buyer wrote (T68).
 */
export async function embedText(embedding: EmbeddingAdapter, text: string, ms?: number): Promise<Embedded> {
  const started = performance.now();
  const usage = (outcome: UsageOutcome, inputTokens = 0): Usage => ({
    mode: null,
    model: embedding.model,
    versions: null,
    inputTokens,
    outputTokens: 0,
    audioMs: 0,
    latencyMs: Math.round(performance.now() - started),
    outcome,
  });
  try {
    const { vector, inputTokens } = await embedWithin(embedding, withoutContactDetails(text), "document", ms);
    return { vector, usage: usage("ok", inputTokens) };
  } catch (error) {
    // Anything else the adapter throws is the provider out of reach: never its message (T13).
    const failure = error instanceof EmbeddingFailure ? error.kind : "provider_unavailable";
    return { failure, usage: usage(OUTCOMES[failure]) };
  }
}

/** Keeps `vector` as `model`'s of an entry's text, and none of its older texts', never read again. */
export async function keepVector(
  tx: postgres.TransactionSql,
  of: { readonly entry_id: string; readonly model: string; readonly text_sha256: Buffer },
  vector: readonly number[],
  now: ServerNow,
): Promise<void> {
  await tx`
    INSERT INTO app.catalog_embedding (entry_id, model, text_sha256, embedding, created_at)
    VALUES (${of.entry_id}, ${of.model}, ${of.text_sha256}, ${vectorText(vector)}::extensions.vector, ${at(now)})
    ON CONFLICT DO NOTHING`;
  await tx`
    DELETE FROM app.catalog_embedding
    WHERE entry_id = ${of.entry_id} AND model = ${of.model} AND text_sha256 <> ${of.text_sha256}`;
}

/**
 * `catalog.embed`: one indexing job (`claimed.subjectId`), its call made with no transaction open (T24), then
 * its vector written, or its try counted, in one transaction that locks the job again, so a publication or an
 * archive that made it stale meanwhile wins (0040's `app.queue_catalog_index`, under the entry's locks) and
 * the vector is never written. The call's cost is charged last, whatever came of it (ADR-061).
 */
export async function embedCatalogVersion(deps: WorkerDeps, claimed: ClaimedJob): Promise<EmbedOutcome> {
  const prepared = await prepare(deps, claimed);
  if ("outcome" in prepared) return prepared.outcome;
  const { job, text } = prepared.call;
  const made = await embedText(deps.embedding, text);
  try {
    return await written(deps, claimed, job.id, made);
  } catch (error) {
    // The write didn't commit, so neither did its charge: the call was made all the same, so its cost is
    // charged on its own (ADR-061; T69), and the job is as the write found it, for the next claim.
    await deps.sql.begin((tx) => recordUsage(tx, deps.clock, made.usage)).catch(() => undefined);
    throw error;
  }
}

/** The call's outcome written under the job's lock, its usage charged last (`embedCatalogVersion`). */
async function written(deps: WorkerDeps, claimed: ClaimedJob, jobId: string, made: Embedded): Promise<EmbedOutcome> {
  return deps.sql.begin(async (tx): Promise<EmbedOutcome> => {
    const locked = await lockedJob(tx, jobId);
    const now = await deps.clock.sample(tx);
    let outcome: EmbedOutcome;
    if (locked?.state !== "running" || !(await isCurrent(tx, locked))) {
      // Stale meanwhile (a publication, an archive, a reindex): what the call made is dropped.
      if (locked?.state === "running") await moveJob(tx, locked, "stale", now);
      outcome = "stale";
    } else if ("failure" in made) {
      if (locked.tries >= MAX_TRIES) {
        await moveJob(tx, locked, "failed", now, { failure: made.failure });
        outcome = "failed";
      } else {
        await moveJob(tx, locked, "pending", now);
        outcome = "retrying";
      }
    } else {
      await keepVector(tx, locked, made.vector, now);
      await moveJob(tx, locked, "done", now);
      outcome = "embedded";
    }
    const kept =
      outcome === "retrying"
        ? await waitJob(tx, claimed, now, backoffMs(locked?.tries ?? 1))
        : await finishJob(tx, claimed, now);
    // The month's spending, last of every lock (ADR-061): the call was made, whatever came of it.
    await recordUsage(tx, deps.clock, made.usage);
    return kept ? outcome : "superseded";
  });
}

/** What an upkeep run did, for its log line. */
export type UpkeepOutcome = "kept" | "more" | "superseded";

interface ReindexRow {
  readonly serving_model: string;
  readonly reindex_model: string | null;
  readonly finished_at: Date | null;
}

/**
 * `catalog.reindex`: the catalog's upkeep, in one transaction, the serving model's row locked first, then
 * search rows and jobs SKIP LOCKED, so it never waits for a command (ADR-062), the clock after the first lock
 * (T1: its instants are the pass's; no decision depends on them):
 * 1. the active embedding model not the serving one: a reindex for it, unless it runs; the active model back
 *    to the serving one mid-reindex: the reindex dropped. Either way the jobs of a model no longer indexing go
 *    stale;
 * 2. every current version without a job for the model that indexes gets one (`app.queue_catalog_index`), at
 *    most `batch` a pass, a version a publication holds left for the next;
 * 3. while inference may run, suspended jobs pending again, and pending jobs without their `catalog.embed`
 *    given one; a job running with no claim left (its `catalog.embed` dead) failed, `timed_out`;
 * 4. a reindex whose model has every current version's vector: done, its model serving from now on.
 */
export async function keepCatalogIndex(
  deps: WorkerDeps,
  claimed: ClaimedJob,
  batch: number = UPKEEP_BATCH,
): Promise<UpkeepOutcome> {
  return deps.sql.begin(async (tx): Promise<UpkeepOutcome> => {
    const [row] = await tx<ReindexRow[]>`
      SELECT serving_model, reindex_model, finished_at FROM app.catalog_reindex WHERE id = 'catalog' FOR UPDATE`;
    if (row === undefined) throw new Error("catalog-index: the serving model's row is missing");
    const now = await deps.clock.sample(tx);
    const stamp = at(now);
    const active = deps.embedding.model.model;
    const running = row.reindex_model !== null && row.finished_at === null;
    if (active !== row.serving_model && !(running && row.reindex_model === active)) {
      await tx`
        UPDATE app.catalog_reindex SET reindex_model = ${active}, started_at = ${stamp}, finished_at = NULL
        WHERE id = 'catalog'`;
    } else if (active === row.serving_model && running) {
      await tx`UPDATE app.catalog_reindex SET reindex_model = NULL, started_at = NULL WHERE id = 'catalog'`;
    }
    // The upkeep never waits for a command (T24; ADR-062): every row its own steps lock after the reindex's is
    // taken SKIP LOCKED, and whatever a publication, a worker's call or Studio's retry holds is left for the next
    // pass (`app.queue_catalog_index` may wait for an older version's job a worker or a retry holds, which wait
    // for nothing held here). Another model's open jobs go stale (a worker's call makes its own stale when it ends).
    await tx`
      UPDATE app.catalog_index_job SET state = 'stale', failure = NULL, finished_at = ${stamp}, version = version + 1
      WHERE id IN (SELECT id FROM app.catalog_index_job
                   WHERE model <> ${active} AND state IN ('pending', 'running', 'suspended', 'failed')
                   ORDER BY id COLLATE "C" FOR UPDATE SKIP LOCKED)`;
    // Current versions without a job for the active model: their search rows first, as a publication deletes
    // its entry's before it takes its jobs, so a publication waits for this pass and never this pass for it.
    const missing = await tx`
      SELECT app.queue_catalog_index(s.entry_id, 'reindex', ${stamp}::timestamptz)
      FROM (SELECT c.entry_id FROM app.catalog_search c
            WHERE NOT EXISTS (SELECT 1 FROM app.catalog_index_job j
                              WHERE j.entry_id = c.entry_id AND j.number = c.number AND j.model = ${active}
                                AND j.state <> 'stale')
            ORDER BY c.entry_id COLLATE "C" LIMIT ${batch} FOR SHARE SKIP LOCKED) s`;
    let more = missing.count === batch;
    const [available] = await tx<{ on: boolean }[]>`SELECT app.ai_available('ai_embeddings', ${stamp}) AS on`;
    if (available?.on === true) {
      const resumed = await tx`
        UPDATE app.catalog_index_job SET state = 'pending', version = version + 1
        WHERE id IN (SELECT id FROM app.catalog_index_job WHERE state = 'suspended'
                     ORDER BY queued_at, id COLLATE "C" LIMIT ${batch} FOR UPDATE SKIP LOCKED)`;
      const queued = await tx`
        INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
        SELECT app.random_id('job'), 'catalog.embed', j.id, 'queued', 0, 0, 0, ${stamp}, ${stamp}, ${stamp}
        FROM app.catalog_index_job j
        WHERE j.state = 'pending'
          AND NOT EXISTS (SELECT 1 FROM app.job q
                          WHERE q.kind = 'catalog.embed' AND q.subject_id = j.id AND q.state IN ('queued', 'running'))
        ORDER BY j.queued_at, j.id COLLATE "C" LIMIT ${batch}
        ON CONFLICT DO NOTHING`;
      more ||= resumed.count === batch || queued.count === batch;
    }
    await tx`
      UPDATE app.catalog_index_job
      SET state = 'failed', failure = 'timed_out', finished_at = ${stamp}, version = version + 1
      WHERE id IN (SELECT j.id FROM app.catalog_index_job j
                   WHERE j.state = 'running'
                     AND NOT EXISTS (SELECT 1 FROM app.job q
                                     WHERE q.kind = 'catalog.embed' AND q.subject_id = j.id
                                       AND q.state IN ('queued', 'running'))
                   ORDER BY j.id COLLATE "C" FOR UPDATE SKIP LOCKED)`;
    await tx`
      UPDATE app.catalog_reindex SET serving_model = reindex_model, finished_at = ${stamp}
      WHERE id = 'catalog' AND reindex_model = ${active} AND finished_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM app.catalog_search s
                        WHERE NOT EXISTS (SELECT 1 FROM app.catalog_embedding x
                                          WHERE x.entry_id = s.entry_id AND x.model = ${active}
                                            AND x.text_sha256 = s.text_sha256))`;
    if (!(await waitJob(tx, claimed, now, more ? 0 : UPKEEP_EVERY_MS))) return "superseded";
    return more ? "more" : "kept";
  });
}

/**
 * Makes the one open upkeep job, due now, unless it's there: the worker asks at its start and every hour
 * after, so one that died, or that a restore lost, comes back.
 */
export async function ensureCatalogUpkeep(deps: Pick<WorkerDeps, "sql" | "clock">): Promise<void> {
  await deps.sql.begin(async (tx) => {
    const now = at(await deps.clock.sample(tx));
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'catalog.reindex', ${UPKEEP_SUBJECT}, 'queued', 0, 0, 0, ${now}, ${now}, ${now})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING`;
  });
}
