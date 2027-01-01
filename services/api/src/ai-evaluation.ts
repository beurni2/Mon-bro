// The AI evaluation's runs (ai §18.1; ADR-047, ADR-061; FQ62, FQ93; T1, T24, T55, T68, T69;
// db/migrations/0045; docs/plans/stage-2a-evaluation.md section 8). `ops ai-eval` asks for a run
// (`askEvaluation`) and reads it back (`evaluationAt`), one for each language model it compares (`runsOf`;
// docs/plans/stage-2a-models.md); the worker's `ai.evaluate` job reads the synthetic
// cases (./ai/eval/cases.ts) through the guidance's own steps, a few seconds' worth a claim, so the worker's
// other jobs are never kept waiting, and a restart goes on from the last case kept; then, while cloud voice is
// on, the cases said aloud (./ai/eval/spoken.ts; FQ97), through the transcription a recording has. No case's
// words, answer, product or transcript is written or logged: only its id and its scores, and the numbers heard in
// a recording where one was missed.

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { recordUsage, type Usage } from "./ai/budget.ts";
import { EmbeddingFailure, type EmbeddingAdapter } from "./ai/embedding.ts";
import type { EvalCase } from "./ai/eval/case.ts";
import { CASES, SAMPLE } from "./ai/eval/cases.ts";
import { evaluated } from "./ai/eval/run.ts";
import { scoreOf, type CaseScore } from "./ai/eval/score.ts";
import { recordingOf, SPOKEN, spokenScoreOf, type Spoken, type SpokenScore } from "./ai/eval/spoken.ts";
import { ACTIVE_PROMPTS, EVALUATED_MODELS, type ActiveModel, type EvaluatedModels } from "./ai/models.ts";
import { transcribed, type SpeechAdapter } from "./ai/speech.ts";
import { embedText, keepVector } from "./catalog-index.ts";
import type { Pool } from "./db/connection.ts";
import type { Deps } from "./deps.ts";
import { available, toJson } from "./guidance-messages.ts";
import { newId } from "./ids.ts";
import { SEARCH_WORDS } from "./intent-guidance.ts";
import { finishJob, waitJob, type ClaimedJob, type WorkerDeps } from "./jobs.ts";
import { mp4LengthMs } from "./media/mp4.ts";
import { DAILY_WORDS } from "./price-guidance.ts";
import { SELECTION_WORDS } from "./product-guidance.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

/**
 * How long one claim reads cases before it leaves the worker to its other jobs: the case in hand is finished,
 * and its longest (an embedding and three calls to the end of their time, 17 s) still ends within Fly's 30-second
 * `kill_timeout` (infra/api/fly.toml); so do a published text's embedding and a recording's transcription.
 */
export const EVALUATION_SLICE_MS = 5_000;
const TEXT_TIMEOUT_MS = 10_000;
/** A run stops when this many cases, or recordings, in a row got no answer: it would only wait out each timeout. */
export const NO_ANSWER_STOPS = 10;
/** Claims in a row that ended in a failure, or a crash, before the run stops with what it read kept. */
export const FAILURES_STOP = 4;

/**
 * The two workflows whose switches a run needs (T69). Le Prix du Jour's cases need its own beside them, and are left
 * out while it's off, as the recordings are without `ai_voice`.
 */
const SWITCHES = [SEARCH_WORDS.switchKey, SELECTION_WORDS.switchKey] as const;

/**
 * The commit of an image `ops deploy` pushed, from the tag it gives it (tools/ops/src/fly.ts `imageTag`), which
 * Fly tells the Machine that runs it; undefined for any other.
 */
export const commitOfImage = (image: string | undefined): string | undefined =>
  /:sha-([0-9a-f]{40})-run-/u.exec(image ?? "")?.[1];

/** What one run reads: one language model with the two others, its cases, and the recordings it hears. */
export interface EvaluationRun {
  readonly language: ActiveModel;
  readonly embedding: ActiveModel;
  readonly speech: ActiveModel;
  readonly cases: readonly EvalCase[];
  readonly spoken: readonly Spoken[];
}

/**
 * An evaluation's runs, one for each language candidate. One alone reads every case, then hears the recordings;
 * beside others, each reads the same `SAMPLE`, and no recording, which no language model reads.
 */
export const runsOf = ({ languages, embedding, speech }: EvaluatedModels = EVALUATED_MODELS): EvaluationRun[] =>
  languages.map((language) => ({
    language,
    embedding,
    speech,
    ...(languages.length === 1 ? { cases: CASES, spoken: SPOKEN } : { cases: SAMPLE, spoken: [] }),
  }));

/** What a run reads, as one hash: its models, its cases' modes' prompts, each case and which are said aloud. */
export function fingerprintOf({ language, embedding, speech, cases, spoken }: EvaluationRun): Buffer {
  const modes = new Set<string>(cases.map(({ mode }) => mode));
  const read = {
    models: [language, embedding, speech].map(({ role, provider, model, prices }) => ({
      role,
      provider,
      model,
      prices,
    })),
    prompts: ACTIVE_PROMPTS.filter(({ mode }) => modes.has(mode)),
    cases,
    spoken: spoken.map(({ id, said }) => [id, said.id]),
  };
  return createHash("sha256").update(JSON.stringify(read)).digest();
}

export type StoppedFor = "other_version" | "ai_off" | "no_answer" | "failed" | "no_key";

export interface Evaluation {
  readonly id: string;
  /** `fingerprintOf` what it reads, in hexadecimal. */
  readonly fingerprint: string;
  /** The commit of the worker that read it, once one has begun and knows its own. */
  readonly commit: string | null;
  readonly state: "running" | "done" | "stopped";
  readonly stoppedFor: StoppedFor | null;
  readonly askedAt: string;
  readonly endedAt: string | null;
  /** The cases read so far, in the cases' order; and the recordings heard, in theirs. */
  readonly scores: readonly CaseScore[];
  readonly spoken: readonly SpokenScore[];
}

async function end(tx: postgres.TransactionSql, id: string, stoppedFor: StoppedFor | null, now: ServerNow) {
  await tx`
    UPDATE app.ai_evaluation
    SET state = ${stoppedFor === null ? "done" : "stopped"}, stopped_for = ${stoppedFor},
        ended_at = ${pgInstant(now.epochMicroseconds)}
    WHERE id = ${id}`;
}

/**
 * Asks for a run of `fingerprint`'s cases, or joins the one running: its id. One of another version is ended
 * first. The run's job is made again if it died or was lost. Of two asked at the same instant with none
 * running, the second fails (`ai_evaluation_one_running`).
 */
export async function askEvaluation(deps: Pick<Deps, "sql" | "clock">, fingerprint: Buffer): Promise<string> {
  return deps.sql.begin(async (tx) => {
    const [running] = await tx<{ id: string; fingerprint: Buffer }[]>`
      SELECT id, fingerprint FROM app.ai_evaluation WHERE state = 'running' FOR UPDATE`;
    const now = await deps.clock.sample(tx);
    const at = pgInstant(now.epochMicroseconds);
    const same = running?.fingerprint.equals(fingerprint) === true;
    if (running !== undefined && !same) await end(tx, running.id, "other_version", now);
    const id = running !== undefined && same ? running.id : newId("aev");
    if (!same) {
      await tx`
        INSERT INTO app.ai_evaluation (id, fingerprint, state, asked_at)
        VALUES (${id}, ${fingerprint}, 'running', ${at})`;
    }
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${newId("job")}, 'ai.evaluate', ${id}, 'queued', 0, 0, 0, ${at}, ${at}, ${at})
      ON CONFLICT (kind, subject_id) WHERE state IN ('queued', 'running') DO NOTHING`;
    return id;
  });
}

/** The run `id`, or undefined when there's none. */
export async function evaluationAt(sql: postgres.Sql, id: string): Promise<Evaluation | undefined> {
  const [row] = await sql<
    {
      fingerprint: Buffer;
      commit_sha: string | null;
      state: Evaluation["state"];
      stopped_for: StoppedFor | null;
      asked_us: string;
      ended_us: string | null;
    }[]
  >`SELECT fingerprint, commit_sha, state, stopped_for, (EXTRACT(EPOCH FROM asked_at) * 1000000)::int8::text AS asked_us,
           (EXTRACT(EPOCH FROM ended_at) * 1000000)::int8::text AS ended_us
    FROM app.ai_evaluation WHERE id = ${id}`;
  if (row === undefined) return undefined;
  const rows = await sql<{ case_id: string; score: CaseScore | SpokenScore }[]>`
    SELECT case_id, score FROM app.ai_evaluation_case WHERE evaluation_id = ${id}`;
  const kept = new Map(rows.map((each) => [each.case_id, each.score]));
  // A case's id says which of the two scores its row holds.
  const scored = <T>(all: readonly { readonly id: string }[]) => all.flatMap((each) => (kept.get(each.id) ?? []) as T);
  return {
    id,
    fingerprint: row.fingerprint.toString("hex"),
    commit: row.commit_sha,
    state: row.state,
    stoppedFor: row.stopped_for,
    askedAt: contractInstant(BigInt(row.asked_us)),
    endedAt: row.ended_us === null ? null : contractInstant(BigInt(row.ended_us)),
    scores: scored<CaseScore>(CASES),
    spoken: scored<SpokenScore>(SPOKEN),
  };
}

/** The last run of `fingerprint` asked since the run `id`: another part of the comparison that `id` began. */
export async function askedSince(sql: postgres.Sql, id: string, fingerprint: Buffer): Promise<string | undefined> {
  const [row] = await sql<{ id: string }[]>`
    SELECT later.id FROM app.ai_evaluation first
    JOIN app.ai_evaluation later ON later.asked_at >= first.asked_at AND later.fingerprint = ${fingerprint}
    WHERE first.id = ${id} ORDER BY later.asked_at DESC, later.id COLLATE "C" DESC LIMIT 1`;
  return row?.id;
}

/** What a claim did, for its log line: a word, never a case (T13). */
export type EvaluateOutcome = "more" | "done" | "stopped" | "gone" | "superseded";

/** A published entry's current text (0040), which a run's embedding model hasn't read. */
interface Unread {
  readonly entry_id: string;
  readonly text_sha256: Buffer;
  readonly text: string;
}

/**
 * The next entry the search by meaning could find but for `model`'s vector of its text; undefined when none is
 * left. The vectors are kept beside the index's own, whose serving model stays the one the app reads
 * (`app.catalog_reindex`): nothing but the evaluation reads these (FQ93).
 */
async function unread(tx: postgres.TransactionSql, model: string): Promise<Unread | undefined> {
  const [entry] = await tx<Unread[]>`
    SELECT s.entry_id, s.text_sha256, app.catalog_text(v.title, v.aliases, v.brand, v.model, v.grade) AS text
    FROM app.catalog_search s
    JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
    WHERE app.category_offered(s.category_id)
      AND NOT EXISTS (SELECT 1 FROM app.catalog_embedding x
                      WHERE x.entry_id = s.entry_id AND x.model = ${model} AND x.text_sha256 = s.text_sha256)
    ORDER BY s.entry_id COLLATE "C" LIMIT 1`;
  return entry;
}

/** The next text to embed, case to read or recording to hear, by the run of `runs` that reads it, or how the claim ended. */
async function next(
  deps: WorkerDeps,
  claimed: ClaimedJob,
  runs: ReadonlyMap<string, EvaluationRun>,
): Promise<[EvaluationRun, EvalCase | Unread | Spoken] | EvaluateOutcome> {
  return deps.sql.begin(async (tx): Promise<[EvaluationRun, EvalCase | Unread | Spoken] | EvaluateOutcome> => {
    const [run] = await tx<{ fingerprint: Buffer; commit_sha: string | null; state: Evaluation["state"] }[]>`
      SELECT fingerprint, commit_sha, state FROM app.ai_evaluation WHERE id = ${claimed.subjectId} FOR UPDATE`;
    const now = await deps.clock.sample(tx);
    const finish = async (outcome: EvaluateOutcome) =>
      (await finishJob(tx, claimed, now)) ? outcome : ("superseded" as const);
    if (run?.state !== "running") return finish("gone");
    const stop = async (reason: StoppedFor) => {
      await end(tx, claimed.subjectId, reason, now);
      return finish("stopped");
    };
    if (deps.evaluated === undefined) return stop("no_key");
    const mine = runs.get(run.fingerprint.toString("hex"));
    if (mine === undefined) return stop("other_version");
    const { cases, spoken } = mine;
    if (deps.commit !== undefined && run.commit_sha !== deps.commit) {
      if (run.commit_sha !== null) return stop("other_version");
      await tx`UPDATE app.ai_evaluation SET commit_sha = ${deps.commit} WHERE id = ${claimed.subjectId}`;
    }
    const rows = await tx<{ case_id: string; outcome: string }[]>`
      SELECT case_id, score->>'outcome' AS outcome FROM app.ai_evaluation_case
      WHERE evaluation_id = ${claimed.subjectId}`;
    const read = new Map(rows.map((row) => [row.case_id, row.outcome]));
    const unheard = <T extends { readonly id: string }>(all: readonly T[]) => all.find((each) => !read.has(each.id));
    const priced = await available(tx, DAILY_WORDS.switchKey, now);
    const left =
      unheard(priced ? cases : cases.filter(({ mode }) => mode !== DAILY_WORDS.mode)) ??
      ((await available(tx, "ai_voice", now)) ? unheard(spoken) : undefined);
    if (left === undefined) {
      await end(tx, claimed.subjectId, null, now);
      return finish("done");
    }
    if (claimed.attempt > FAILURES_STOP) return stop("failed");
    // The guidance's switches are the cases': a recording needs its own, `ai_voice`, alone.
    const needed = "said" in left ? [] : SWITCHES;
    for (const key of needed) if (!(await available(tx, key, now))) return stop("ai_off");
    // The last cases a model was asked, whatever the catalog didn't hold between them.
    const last = [...cases, ...spoken]
      .flatMap((each) => read.get(each.id) ?? [])
      .filter((outcome) => outcome !== "unpublished")
      .slice(-NO_ANSWER_STOPS);
    if (last.length === NO_ANSWER_STOPS && last.every((outcome) => outcome === "unavailable")) {
      return stop("no_answer");
    }
    if ("said" in left) return [mine, left];
    const text = (await available(tx, "ai_embeddings", now)) ? await unread(tx, mine.embedding.model) : undefined;
    return [mine, text ?? left];
  });
}

/**
 * Embeds one entry's text and keeps its vector, its call counted last, whatever came of it (ADR-061): on its
 * own when the vector's write fails, like a case's.
 */
async function embedOne(deps: WorkerDeps, embedding: EmbeddingAdapter, entry: Unread): Promise<void> {
  const made = await embedText(embedding, entry.text, TEXT_TIMEOUT_MS);
  const charge = (tx: postgres.TransactionSql) => recordUsage(tx, deps.clock, made.usage);
  try {
    await deps.sql.begin(async (tx) => {
      if ("vector" in made) {
        await keepVector(tx, { ...entry, model: embedding.model.model }, made.vector, await deps.clock.sample(tx));
      }
      await charge(tx);
    });
  } catch (error) {
    await deps.sql.begin(charge).catch(() => undefined);
    throw error;
  }
  // The job tries again after its wait; the run stops once FAILURES_STOP claims in a row have failed.
  if ("failure" in made) throw new EmbeddingFailure(made.failure);
}

/** What a transaction answered, thrown to roll it back. */
class Undone<T> extends Error {
  readonly answer: T;
  constructor(answer: T) {
    super();
    this.answer = answer;
  }
}

/** What `body` answers in a transaction then rolled back, whatever it wrote. */
async function undoing<T>(sql: Pool, body: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  const ended: unknown = await sql
    .begin(async (tx) => {
      throw new Undone(await body(tx));
    })
    .catch((error: unknown) => error);
  if (ended instanceof Undone) return ended.answer as T;
  throw ended;
}

/** One recording, by the step the app's own take (./voice.ts); its call is added to `usages`. */
async function heardOne(speech: SpeechAdapter, spoken: Spoken, usages: Usage[]): Promise<SpokenScore> {
  const audio = await recordingOf(spoken.id);
  const audioMs = mp4LengthMs(audio);
  if (audioMs === null) throw new Error(`ai: ${spoken.id} isn't a recording`);
  const came = await transcribed(speech, spoken.said.mode, { audio, audioMs });
  usages.push(came.usage);
  return spokenScoreOf(spoken, came);
}

/**
 * `ai.evaluate`: one run's next steps, one at a time, for EVALUATION_SLICE_MS, then due again at once behind
 * the other due job that asks a model (./jobs.ts MODELS). First, while `ai_embeddings` is on, each published text its embedding model
 * hasn't read (`unread`), so the search by meaning has them all; then its cases; then, while `ai_voice` is on,
 * the recordings. Each is read with no transaction open around its calls (T24), in transactions of its own that keep
 * nothing: read-only, or for Le Prix du Jour's cases undone at their end, since they follow their packs in them
 * (./ai/eval/run.ts). Then it's kept once with its calls charged to the month, last (ADR-061), like a user's.
 * A case that fails has its calls charged when the database still answers, and is read again at the job's next
 * attempt.
 */
export async function evaluateCases(
  deps: WorkerDeps,
  claimed: ClaimedJob,
  sliceMs: number = EVALUATION_SLICE_MS,
  runs: readonly EvaluationRun[] = runsOf(),
): Promise<EvaluateOutcome> {
  const started = performance.now();
  const { clock, evaluated: models } = deps;
  const known = new Map(runs.map((run) => [fingerprintOf(run).toString("hex"), run]));
  // `begin` answers its body's own type, whatever it is.
  const within = <T>(body: (tx: postgres.TransactionSql) => Promise<T>) =>
    deps.sql.begin("read only", body) as Promise<T>;
  const undone = <T>(body: (tx: postgres.TransactionSql) => Promise<T>) => undoing(deps.sql, body);
  do {
    const found = await next(deps, claimed, known);
    if (typeof found === "string") return found;
    const [run, each] = found;
    const language = models?.languages.find(({ model }) => model.model === run.language.model);
    // Without its models `next` stopped the run.
    if (models === undefined || language === undefined) throw new Error("ai: a case to read and no model");
    if ("entry_id" in each) {
      await embedOne(deps, models.embedding, each);
      continue;
    }
    const usages: Usage[] = [];
    const charge = async (tx: postgres.TransactionSql) => {
      for (const usage of usages) await recordUsage(tx, clock, usage);
    };
    try {
      const score =
        "said" in each
          ? await heardOne(models.speech, each, usages)
          : scoreOf(
              each,
              await evaluated({ clock, language, embedding: models.embedding, within, undone }, each, usages),
            );
      await deps.sql.begin(async (tx) => {
        const at = pgInstant((await clock.sample(tx)).epochMicroseconds);
        // Another claim that read it too (this one's lease run out) keeps the first; both calls were made.
        await tx`
          INSERT INTO app.ai_evaluation_case (evaluation_id, case_id, score, scored_at)
          VALUES (${claimed.subjectId}, ${each.id}, ${tx.json(toJson(score))}, ${at})
          ON CONFLICT DO NOTHING`;
        await charge(tx);
      });
    } catch (error) {
      // Nothing was kept, so nothing was charged: the calls were made all the same (ADR-061; T69).
      if (usages.length > 0) await deps.sql.begin(charge).catch(() => undefined);
      throw error;
    }
  } while (performance.now() - started < sliceMs);
  return deps.sql.begin(async (tx) =>
    (await waitJob(tx, claimed, await clock.sample(tx), 0)) ? "more" : "superseded",
  );
}
