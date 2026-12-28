// The evaluation's runs (docs/plans/stage-2a-evaluation.md section 8; ai §18.1; ADR-047, ADR-061; FQ93; T24,
// T55, T68, T69; services/api/src/ai-evaluation.ts): asked for as `ops ai-eval` does, read by the worker a
// few seconds at a time on db/seed/'s catalog, with test adapters only (`ci` never calls the provider). A
// restart goes on from the last case kept; each case is kept and charged once; a run stops while the guidance
// is off, on another version and when nothing answers. Everything runs in one transaction rolled back, but for
// the race for a run, which takes two connections.

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  askEvaluation,
  EVALUATED_MODELS,
  LANGUAGE_CANDIDATES,
  evaluationAt,
  fingerprintOf,
  prepareClock,
  runsOf,
  type EvaluationRun,
  type Pool,
} from "@monbro/api";
import {
  CASES,
  claimJob,
  evaluateCases,
  fakeClock,
  fakeEmbedding,
  fakeLanguage,
  fakeSpeech,
  fakeStorage,
  ModelFailure,
  FAILURES_STOP,
  meaningDistance,
  meantProducts,
  mp4LengthMs,
  NO_ANSWER_STOPS,
  SAMPLE,
  SPOKEN,
  workOnce,
  type EmbeddingAdapter,
  type EvalCase,
  type EvaluatedAdapters,
  type LanguageAdapter,
  type WorkerDeps,
} from "@monbro/api/testing";
import { aiEval, applySeed, readSeeds } from "@monbro/ops";
import type { Sql, TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, asPool, DEV_CLOCK_SQL, rolledBack, ROOT } from "../database.ts";

const sql = appSql(4);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-22T08:40:00.000Z";
const RECORDINGS = join(ROOT, "services", "api", "src", "ai", "eval", "recordings");
/** A few of each family's cases: `ops ai-eval`'s test below reads them all. */
const SOME = CASES.filter((each) => each.id.endsWith("5") || each.family === "adversarial");
const GUIDANCE = ["ai_request_guidance", "ai_merchant_guidance"] as const;
const [GRANITE, GEMMA, MISTRAL] = LANGUAGE_CANDIDATES;
/** The founder's choice, alone: its run reads every case and hears the recordings. */
const [CHOSEN] = EVALUATED_MODELS.languages;
/** The comparison of every candidate, each on the same sample. */
const COMPARED = { ...EVALUATED_MODELS, languages: LANGUAGE_CANDIDATES };

/** One run's adapters: a language model with the two others. */
interface Adapters extends Pick<EvaluatedAdapters, "embedding" | "speech"> {
  readonly language: LanguageAdapter;
}

/** Turns `key` on or off for the platform in `tx`, one version up when it's there. */
async function put(tx: TransactionSql, key: string, enabled: boolean): Promise<void> {
  const moved = await tx`
    UPDATE app.feature_switch SET enabled = ${enabled}, version = version + 1, changed_at = GREATEST(changed_at, ${AT})
    WHERE key = ${key} AND scope = 'platform' AND enabled <> ${enabled}`;
  if (moved.count === 0) {
    await tx`
      INSERT INTO app.feature_switch (id, key, scope, scope_id, enabled, version, created_at, changed_at)
      VALUES (${`fsw_eval_${key}`}, ${key}, 'platform', 'platform', ${enabled}, 1, ${AT}, ${AT})
      ON CONFLICT DO NOTHING`;
  }
}

interface Given {
  readonly tx: TransactionSql;
  readonly pool: Sql;
  readonly deps: WorkerDeps;
  /** The test adapters `deps` reads the cases with, and `deps` reading them with others. */
  readonly models: Adapters;
  readonly reading: (models: Partial<Adapters>) => WorkerDeps;
  /** Claims the run's job and reads `cases` for `sliceMs`. */
  readonly work: (sliceMs?: number, deps?: WorkerDeps, cases?: readonly EvalCase[]) => Promise<string>;
  readonly usage: () => Promise<{ readonly role: string; readonly calls: number }[]>;
}

/** `body` on the seeded catalog, the three guidances on and no other job due, everything rolled back after. */
async function given<T>(body: (given: Given) => Promise<T>): Promise<T> {
  return rolledBack(sql, async (tx) => {
    for (const seed of await readSeeds(join(ROOT, "db", "seed"))) await applySeed(tx, seed);
    // A switch's history is asked for at commit, which never comes; the seeds had it asked at once.
    await tx`SET CONSTRAINTS ALL DEFERRED`;
    for (const key of [...GUIDANCE, "ai_price_guidance"]) await put(tx, key, true);
    for (const key of ["ai_embeddings", "ai_voice"]) await put(tx, key, false);
    await tx`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
    await tx`UPDATE app.ai_evaluation SET state = 'done', ended_at = asked_at WHERE state = 'running'`;
    const pool = asPool(tx);
    // The report's models, answered by the test adapter: `ops ai-eval` asks for a run of the live one's.
    const models = {
      language: fakeLanguage({ model: CHOSEN }),
      embedding: fakeEmbedding({ model: EVALUATED_MODELS.embedding }),
      speech: fakeSpeech({ model: EVALUATED_MODELS.speech }),
    };
    const evaluatedBy = ({ language, embedding, speech }: Adapters): EvaluatedAdapters => ({
      languages: [language],
      embedding,
      speech,
    });
    const deps: WorkerDeps = {
      sql: pool,
      clock: fakeClock(AT),
      storage: fakeStorage(),
      embedding: fakeEmbedding(),
      evaluated: evaluatedBy(models),
    };
    return body({
      tx,
      pool,
      deps,
      models,
      reading: (others) => ({ ...deps, evaluated: evaluatedBy({ ...models, ...others }) }),
      work: async (sliceMs = 60_000, using = deps, cases = SOME) => {
        const job = await claimJob(using);
        return job === undefined ? "idle" : evaluateCases(using, job, sliceMs, [runOf(using, cases)]);
      },
      usage: () =>
        tx<{ role: string; calls: number }[]>`
          SELECT role, count(*)::int AS calls FROM app.ai_usage GROUP BY role ORDER BY role`,
    });
  });
}

/** The run that `deps`' first language model makes of `cases`, then the recordings. */
const runOf = ({ evaluated }: WorkerDeps, cases: readonly EvalCase[]): EvaluationRun => ({
  language: evaluated?.languages[0]?.model ?? CHOSEN,
  embedding: evaluated?.embedding.model ?? EVALUATED_MODELS.embedding,
  speech: evaluated?.speech.model ?? EVALUATED_MODELS.speech,
  cases,
  spoken: SPOKEN,
});
const mine = (deps: WorkerDeps, cases: readonly EvalCase[] = SOME) => fingerprintOf(runOf(deps, cases));
/** The first of the runs a worker knows by itself, as its loop reads one. */
const its = () => {
  const [first] = runsOf();
  if (first === undefined) throw new Error("evaluation: no language candidate");
  return fingerprintOf(first);
};
const callsOf = (rows: readonly { readonly role: string; readonly calls: number }[], role: string) =>
  rows.find((row) => row.role === role)?.calls ?? 0;

/** Each published entry on offer with its current text, as the index reads it, in the evaluation's order. */
const textsOf = (tx: TransactionSql) => tx<{ entry_id: string; category_id: string; title: string; text: string }[]>`
  SELECT s.entry_id, s.category_id, v.title, app.catalog_text(v.title, v.aliases, v.brand, v.model, v.grade) AS text
  FROM app.catalog_search s JOIN app.catalog_version v ON v.entry_id = s.entry_id AND v.number = s.number
  WHERE app.category_offered(s.category_id) ORDER BY s.entry_id COLLATE "C"`;

/** The next version of `entryId`, a draft, titled `title` and with `aliases`. */
const drafted = (tx: TransactionSql, entryId: string, title: string, aliases: readonly string[]) => tx`
  INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version, title,
                                   brand, model, grade, gtin, generic, pack_count, pack_container, size_value,
                                   size_unit, attributes, required_attribute_keys, conditions, aliases, image_id,
                                   image_kind, placeholder, saved_at, saved_by)
  SELECT entry_id, kind, category_id, number + 1, 'draft', ready_for_review, schema_version, ${title}, brand, model,
         grade, gtin, generic, pack_count, pack_container, size_value, size_unit, attributes, required_attribute_keys,
         conditions, ${[...aliases]}::text[], image_id, image_kind, placeholder, ${AT}, saved_by
  FROM app.catalog_version WHERE entry_id = ${entryId} ORDER BY number DESC LIMIT 1`;

/** `adapter`, and what it's asked to embed, as which use, in order. */
function noted(adapter: EmbeddingAdapter) {
  const asked: [use: string, text: string][] = [];
  const embedding: EmbeddingAdapter = {
    ...adapter,
    embed: (text, use, signal) => {
      asked.push([use, text]);
      return adapter.embed(text, use, signal);
    },
  };
  return { embedding, asked };
}

describe("a run of the evaluation", () => {
  it("reads each case once, a slice at a time, each call counted, and goes on from the last case kept", async () => {
    await given(async ({ pool, deps, work, usage }) => {
      const before = callsOf(await usage(), "language");
      const id = await askEvaluation(deps, mine(deps));
      // A slice of no time reads one case; the next claim, as after a restart, reads the next.
      expect(await work(0)).toBe("more");
      expect((await evaluationAt(pool, id))?.scores.map((score) => score.id)).toEqual([SOME[0]?.id]);
      expect(await work(0)).toBe("more");
      // Asked again while it runs, it's the same run, with one job.
      expect(await askEvaluation(deps, mine(deps))).toBe(id);
      expect(await work()).toBe("done");
      expect(await work()).toBe("idle");
      const run = await evaluationAt(pool, id);
      expect(run).toMatchObject({ state: "done", stoppedFor: null, askedAt: AT, endedAt: AT });
      expect(run?.scores.map((score) => score.id)).toEqual(SOME.map((each) => each.id));
      const calls = run?.scores.reduce((sum, score) => sum + score.callsMs.length, 0) ?? 0;
      expect(calls).toBeGreaterThanOrEqual(SOME.length - 5);
      expect(callsOf(await usage(), "language") - before).toBe(calls);
      // The words stay in the code: no score holds a case's.
      const kept = JSON.stringify(run?.scores);
      for (const each of CASES) expect(kept.includes(each.words), each.id).toBe(false);
      expect(await askEvaluation(deps, mine(deps))).not.toBe(id);
    });
  }, 60_000);

  it("charges each call to the month, and stops at once when the budget or a switch does", async () => {
    await given(async ({ tx, pool, models, reading, work }) => {
      const priced: LanguageAdapter = {
        model: {
          ...models.language.model,
          model: "@cf/test/priced",
          prices: { inputPer1k: 1_000_000, outputPer1k: 0, perAudioSecond: 0 },
        },
        interpret: async (call) => ({ ...(await models.language.interpret(call)), inputTokens: 1_000 }),
      };
      const dear = reading({ language: priced });
      const spent = async () =>
        Number(
          (
            await tx<{ spent: string }[]>`
          SELECT COALESCE(sum(spent_usd_micros), 0)::text AS spent FROM app.ai_budget_month
          WHERE month = '2026-12'`
          )[0]?.spent,
        );
      const before = await spent();
      const id = await askEvaluation(dear, mine(dear));
      expect(await work(0, dear)).toBe("more");
      const one = await evaluationAt(pool, id);
      expect(one?.scores[0]?.costUsdMicros).toBe(1_000_000 * (one?.scores[0]?.callsMs.length ?? 0));
      expect((await spent()) - before).toBe(one?.scores[0]?.costUsdMicros);
      // US$1 a call: the month's US$25 is spent before the run's end, which stops it (T69).
      expect(await work(60_000, dear)).toBe("stopped");
      const run = await evaluationAt(pool, id);
      expect(run).toMatchObject({ state: "stopped", stoppedFor: "ai_off" });
      expect(run?.scores.length).toBeLessThanOrEqual(25);
      expect(await spent()).toBeGreaterThanOrEqual(25_000_000);
    });
  });

  it("calls no model while either guidance is off", async () => {
    for (const key of GUIDANCE) {
      await given(async ({ tx, pool, deps, work, usage }) => {
        const before = await usage();
        const id = await askEvaluation(deps, mine(deps));
        await put(tx, key, false);
        expect(await work()).toBe("stopped");
        expect(await evaluationAt(pool, id)).toMatchObject({ stoppedFor: "ai_off", scores: [] });
        expect(await usage()).toEqual(before);
      });
    }
  });

  it("never mixes two versions: another one asked ends the run, and a worker holding another stops it", async () => {
    await given(async ({ pool, deps, models, reading, work }) => {
      const old = await askEvaluation(deps, Buffer.alloc(32, 1));
      const id = await askEvaluation(deps, mine(deps));
      expect(id).not.toBe(old);
      expect(await evaluationAt(pool, old)).toMatchObject({ state: "stopped", stoppedFor: "other_version" });
      const { language } = models;
      const other = reading({ language: { ...language, model: { ...language.model, model: "other" } } });
      // The two runs' jobs, in either order.
      expect([await work(60_000, other), await work(60_000, other)].sort()).toEqual(["gone", "stopped"]);
      expect(await evaluationAt(pool, id)).toMatchObject({ stoppedFor: "other_version", scores: [] });
    });
  });

  it("goes on when its job died or was lost, and stops a run read by two commits' workers", async () => {
    await given(async ({ tx, pool, deps, work }) => {
      const built = (commit: string) => ({ ...deps, commit: commit.repeat(40) });
      const id = await askEvaluation(deps, mine(deps));
      expect(await work(0, built("a"))).toBe("more");
      await tx`UPDATE app.job SET state = 'dead', last_error = 'unexpected' WHERE subject_id = ${id}`;
      expect(await work(0, built("a"))).toBe("idle");
      expect(await askEvaluation(deps, mine(deps))).toBe(id);
      expect(await work(0, built("a"))).toBe("more");
      await tx`DELETE FROM app.job WHERE subject_id = ${id}`;
      expect(await askEvaluation(deps, mine(deps))).toBe(id);
      expect(await work(0, built("a"))).toBe("more");
      expect(await evaluationAt(pool, id)).toMatchObject({ state: "running", commit: "a".repeat(40) });
      expect(await work(0, built("b"))).toBe("stopped");
      const run = await evaluationAt(pool, id);
      expect(run).toMatchObject({ stoppedFor: "other_version", commit: "a".repeat(40) });
      expect(run?.scores).toHaveLength(3);
    });
  });

  it("keeps and charges the case in hand when another version asked ends the run meanwhile", async () => {
    await given(async ({ pool, deps, models, reading, work, usage }) => {
      const before = callsOf(await usage(), "language");
      const id = await askEvaluation(deps, mine(deps));
      const asked: LanguageAdapter = {
        model: models.language.model,
        interpret: async (call) => {
          await askEvaluation(deps, Buffer.alloc(32, 1));
          return models.language.interpret(call);
        },
      };
      expect(await work(60_000, reading({ language: asked }))).toBe("gone");
      const run = await evaluationAt(pool, id);
      expect(run).toMatchObject({ state: "stopped", stoppedFor: "other_version" });
      expect(run?.scores.map((score) => score.id)).toEqual([SOME[0]?.id]);
      expect(callsOf(await usage(), "language") - before).toBe(1);
    });
  });

  it("changes no run ended while it waited for it, the worker's claim or a new ask, on two connections (T24)", async () => {
    // Nothing to read, so the worker would end the run at once, `done`.
    const none: readonly EvalCase[] = [];
    const deps: WorkerDeps = {
      sql,
      clock: fakeClock(AT),
      storage: fakeStorage(),
      embedding: fakeEmbedding(),
      evaluated: { languages: [fakeLanguage()], embedding: fakeEmbedding(), speech: fakeSpeech() },
    };
    const elsewhere = await sql<{ id: string }[]>`
      UPDATE app.job SET state = 'done', lease_until = NULL WHERE kind = 'ai.evaluate' AND state <> 'done' RETURNING id`;
    expect(elsewhere).toHaveLength(0);
    const asked: string[] = [];
    try {
      for (const late of ["worker", "ops"] as const) {
        const id = await askEvaluation(deps, mine(deps, none));
        asked.push(id);
        const [job] = await sql<{ id: string }[]>`
          UPDATE app.job SET state = 'running', claims = 1, attempts = 1, lease_until = now() + interval '1 hour'
          WHERE kind = 'ai.evaluate' AND subject_id = ${id} RETURNING id`;
        const claimed = {
          id: job?.id ?? "",
          kind: "ai.evaluate" as const,
          subjectId: id,
          claim: 1,
          attempt: 1,
          crashes: 0,
        };
        const waited: Promise<string>[] = [];
        await sql.begin(async (tx) => {
          const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
          await tx`SELECT 1 FROM app.ai_evaluation WHERE id = ${id} FOR UPDATE`;
          waited.push(
            late === "worker"
              ? evaluateCases(deps, claimed, 0, [runOf(deps, none)])
              : askEvaluation(deps, Buffer.alloc(32, 1)).then((next) => (asked.push(next), "asked")),
          );
          for (let look = 0; ; look += 1) {
            const [row] = await sql<{ waiting: number }[]>`
              SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
              WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
            if ((row?.waiting ?? 0) > 0) break;
            if (look === 250) throw new Error("nothing waited for the run");
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
          await tx`
            UPDATE app.ai_evaluation SET state = 'stopped', stopped_for = 'ai_off', ended_at = asked_at
            WHERE id = ${id}`;
        });
        expect(await Promise.all(waited)).toEqual([late === "worker" ? "gone" : "asked"]);
        expect(await evaluationAt(sql, id)).toMatchObject({ state: "stopped", stoppedFor: "ai_off" });
      }
    } finally {
      // Nothing of these runs is left to do for the tests after this one.
      await sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE subject_id = ANY(${asked})`;
      await sql`
        UPDATE app.ai_evaluation SET state = 'done', ended_at = asked_at
        WHERE id = ANY(${asked}) AND state = 'running'`;
    }
  });

  it("charges a failed case's calls, reads it again, and stops when it fails each time", async () => {
    await given(async ({ tx, pool, deps, usage }) => {
      // A server that fails once the model has answered: the merge's transaction, the case's fourth.
      const failing = (): WorkerDeps => {
        let reads = 0;
        const begin = (...asked: unknown[]) => {
          if (asked[0] === "read only" && ++reads === 4) return Promise.reject(new Error("a merge that throws"));
          return (deps.sql.begin as (...asked: unknown[]) => unknown)(...asked);
        };
        return {
          ...deps,
          sql: new Proxy(deps.sql, {
            get: (target, name): unknown => (name === "begin" ? begin : Reflect.get(target, name)),
          }),
        };
      };
      const lines: string[] = [];
      const log = { write: (line: string) => lines.push(line) };
      const before = callsOf(await usage(), "language");
      const id = await askEvaluation(deps, its());
      for (let failure = 1; failure <= FAILURES_STOP; failure += 1) {
        await tx`UPDATE app.job SET run_at = ${AT} WHERE subject_id = ${id}`;
        expect(await workOnce(failing(), { log })).toBe("worked");
        expect(callsOf(await usage(), "language") - before).toBe(failure);
        expect(await evaluationAt(pool, id)).toMatchObject({ state: "running", scores: [] });
      }
      await tx`UPDATE app.job SET run_at = ${AT} WHERE subject_id = ${id}`;
      expect(await workOnce(failing(), { log })).toBe("worked");
      expect(await evaluationAt(pool, id)).toMatchObject({ state: "stopped", stoppedFor: "failed", scores: [] });
      expect(callsOf(await usage(), "language") - before).toBe(FAILURES_STOP);
      expect(lines.join("")).not.toMatch(/a merge that throws|ordinary_search/u);
    });
  });

  it("keeps a case once when two claims read it, both calls charged, and the late claim ends superseded", async () => {
    await given(async ({ tx, pool, deps, models, reading, work, usage }) => {
      const before = callsOf(await usage(), "language");
      const id = await askEvaluation(deps, mine(deps));
      const slow: LanguageAdapter = {
        model: models.language.model,
        interpret: async (call) => {
          // Another worker takes the job, its lease run out, and reads the same case first.
          await tx`UPDATE app.job SET lease_until = ${AT}, run_at = ${AT} WHERE subject_id = ${id}`;
          expect(await work(0)).toBe("more");
          return models.language.interpret(call);
        },
      };
      expect(await work(0, reading({ language: slow }))).toBe("superseded");
      expect((await evaluationAt(pool, id))?.scores.map((score) => score.id)).toEqual([SOME[0]?.id]);
      expect(callsOf(await usage(), "language") - before).toBe(2);
    });
  });

  it("stops when the model answers nothing, rather than wait out every case", async () => {
    await given(async ({ pool, deps, models, reading, work }) => {
      const down: LanguageAdapter = {
        model: models.language.model,
        interpret: () => Promise.reject(new ModelFailure("error", "http_429_3036")),
      };
      // One case in three names a category the catalog doesn't hold: no model is asked, so none failed to answer.
      const cases = SOME.map((each, index) =>
        index % 3 === 1 ? { ...each, labels: { ...each.labels, category: "cat_autos" } } : each,
      );
      const id = await askEvaluation(deps, mine(deps, cases));
      expect(await work(60_000, reading({ language: down }), cases)).toBe("stopped");
      const run = await evaluationAt(pool, id);
      expect(run?.stoppedFor).toBe("no_answer");
      const outcomes = run?.scores.map((score) => score.outcome) ?? [];
      expect(outcomes.slice(0, 3)).toEqual(["unavailable", "unpublished", "unavailable"]);
      expect(outcomes.filter((outcome) => outcome === "unavailable")).toHaveLength(NO_ANSWER_STOPS);
      // Why, by the adapter's code: what the report says.
      const failed = run?.scores.flatMap((score) => score.failed ?? []);
      expect(failed).toEqual(Array.from({ length: NO_ANSWER_STOPS }, () => "http_429_3036"));
    });
  });

  it("keeps an adapter's unforeseen error as a code, never its text (T13, T57)", async () => {
    await given(async ({ pool, deps, models, reading, work }) => {
      const broken: LanguageAdapter = {
        model: models.language.model,
        interpret: (call) => Promise.reject(new Error(call.context)),
      };
      const id = await askEvaluation(deps, mine(deps));
      expect(await work(0, reading({ language: broken }))).toBe("more");
      const [score] = (await evaluationAt(pool, id))?.scores ?? [];
      expect(score).toMatchObject({ outcome: "unavailable", failed: "error" });
    });
  });

  it("embeds the published texts first, once, beside the app's index and never in it (FQ93, T24)", async () => {
    await given(async ({ tx, pool, models, reading, work, usage }) => {
      await put(tx, "ai_embeddings", true);
      const { model } = EVALUATED_MODELS.embedding;
      const index = async () =>
        tx`SELECT r.*, (SELECT count(*)::int FROM app.catalog_index_job) AS jobs FROM app.catalog_reindex r`;
      const texts = await textsOf(tx);
      expect(texts.length).toBeGreaterThan(20);
      const before = await index();
      const calls = async () => callsOf(await usage(), "embedding");
      const earlier = await calls();
      const { embedding, asked } = noted(models.embedding);
      const using = reading({ embedding });
      const id = await askEvaluation(using, mine(using));
      // A slice of no time embeds one text, and no case is read before the last.
      expect(await work(0, using)).toBe("more");
      expect(asked).toEqual([["document", texts[0]?.text]]);
      expect((await evaluationAt(pool, id))?.scores).toEqual([]);
      expect(await work(60_000, using)).toBe("done");
      expect(asked.slice(0, texts.length)).toEqual(texts.map(({ text }) => ["document", text]));
      const queries = asked.slice(texts.length);
      expect(new Set(queries.map(([use]) => use))).toEqual(new Set(["query"]));
      expect((await calls()) - earlier).toBe(asked.length);
      const run = await evaluationAt(pool, id);
      expect(run?.scores.filter((score) => score.embedded === true)).toHaveLength(queries.length);
      expect(run?.scores.filter((score) => score.otherAt !== undefined)).toHaveLength(queries.length);
      // The model the app reads still serves, with none of the index's own work made or changed.
      expect(await index()).toEqual(before);
      // Kept for the next run, but for a text published since, whose older vector goes.
      const [first] = texts;
      await tx`DELETE FROM app.catalog_embedding WHERE entry_id = ${first?.entry_id ?? ""} AND model = ${model}`;
      await tx`
        INSERT INTO app.catalog_embedding (entry_id, model, text_sha256, embedding, created_at)
        SELECT entry_id, model, ${Buffer.alloc(32, 9)}, embedding, created_at FROM app.catalog_embedding
        WHERE entry_id = ${texts[1]?.entry_id ?? ""} AND model = ${model}`;
      await tx`
        INSERT INTO app.catalog_embedding (entry_id, model, text_sha256, embedding, created_at)
        SELECT ${first?.entry_id ?? ""}, model, ${Buffer.alloc(32, 9)}, embedding, created_at FROM app.catalog_embedding
        WHERE entry_id = ${texts[2]?.entry_id ?? ""} AND model = ${model}`;
      await tx`
        INSERT INTO app.catalog_embedding (entry_id, model, text_sha256, embedding, created_at)
        SELECT entry_id, 'fake', text_sha256, embedding, created_at FROM app.catalog_embedding
        WHERE entry_id = ${first?.entry_id ?? ""} AND model = ${model}`;
      asked.length = 0;
      await askEvaluation(using, mine(using));
      expect(await work(0, using)).toBe("more");
      expect(asked).toEqual([["document", first?.text]]);
      const others = await tx`
        SELECT 1 FROM app.catalog_embedding WHERE entry_id = ${first?.entry_id ?? ""} AND model = 'fake'`;
      expect(others).toHaveLength(1);
      const kept = await tx<{ text_sha256: Buffer }[]>`
        SELECT x.text_sha256 FROM app.catalog_embedding x
        WHERE x.entry_id = ${first?.entry_id ?? ""} AND x.model = ${model}`;
      const [current] = await tx<{ text_sha256: Buffer }[]>`
        SELECT text_sha256 FROM app.catalog_search WHERE entry_id = ${first?.entry_id ?? ""}`;
      expect(kept).toEqual([current]);
      expect(await work(0, using)).toBe("more");
      expect(asked.slice(1).map(([use]) => use)).toEqual(["query"]);
    });
  }, 60_000);

  it("sends the published texts on offer alone, without what looks like a contact detail (T68, FQ103)", async () => {
    await given(async ({ tx, models, reading, work }) => {
      await put(tx, "ai_embeddings", true);
      const before = await textsOf(tx);
      // Published again with a shop's phone number and address in its other names, then drafted once more.
      const [told, archived, hidden] = ["prd_seed_tv_43", "prd_seed_ciment", "prd_seed_riz_brise"] as const;
      await drafted(tx, told, "Smart TV 43 pouces", ["télé chez Awa 70 12 34 56", "awa@example.com"]);
      await tx`
        UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = saved_by
        WHERE entry_id = ${told} AND state = 'draft'`;
      await drafted(tx, told, "Brouillon jamais publié", ["brouillon"]);
      await tx`UPDATE app.catalog_entry SET archived_at = ${AT}, updated_at = ${AT}, version = version + 1 WHERE id = ${archived}`;
      const closed = before.find((entry) => entry.entry_id === hidden)?.category_id ?? "";
      await tx`UPDATE app.category SET active = false WHERE id = ${closed}`;
      // The app's own index queued the text published above, due at the same instant as the run.
      await tx`UPDATE app.job SET state = 'done' WHERE kind = 'catalog.embed' AND state = 'queued'`;
      const { embedding, asked } = noted(models.embedding);
      const using = reading({ embedding });
      const [one] = CASES;
      if (one === undefined) throw new Error("evaluation: no case");
      await askEvaluation(using, mine(using, [one]));
      expect(await work(60_000, using, [one])).toBe("done");
      const sent = asked.flatMap(([use, text]) => (use === "document" ? [text] : []));
      const kept = before.filter(
        ({ entry_id, category_id }) => entry_id !== told && entry_id !== archived && category_id !== closed,
      );
      expect(kept.length).toBeLessThan(before.length - 2);
      const [now, ...more] = sent.filter((text) => !kept.some((entry) => entry.text === text));
      expect(more).toEqual([]);
      expect(sent).toHaveLength(kept.length + 1);
      expect(now).toContain("télé chez Awa");
      expect(JSON.stringify(asked)).not.toMatch(/70 12|example\.com|brouillon/iu);
    });
  });

  it("finds within the model's own limit, and by vectors of a model not serving for the evaluation alone", async () => {
    await given(async ({ tx }) => {
      const { model } = EVALUATED_MODELS.embedding;
      const [inside, outside] = await textsOf(tx);
      const axis = (cosine: number) => {
        const vector = new Array<number>(768).fill(0);
        [vector[0], vector[1]] = [cosine, Math.sqrt(1 - cosine * cosine)];
        return vector;
      };
      const limit = meaningDistance(model);
      const planted = [
        [inside, 1 - limit + 0.001],
        [outside, 1 - limit - 0.001],
      ] as const;
      for (const [entry, cosine] of planted) {
        await tx`
          INSERT INTO app.catalog_embedding (entry_id, model, text_sha256, embedding, created_at)
          SELECT entry_id, ${model}, text_sha256, ${`[${axis(cosine).join(",")}]`}::extensions.vector, ${AT}
          FROM app.catalog_search WHERE entry_id = ${entry?.entry_id ?? ""}`;
      }
      const query = { vector: axis(1), model };
      const found = await meantProducts(tx, { ...query, evaluated: true }, [], 10, "any");
      expect(found.map((product) => product.entry_id)).toEqual([inside?.entry_id]);
      expect(await meantProducts(tx, query, [], 10, "any")).toEqual([]);
    });
  });

  it("measures the distances its own search reads: a shop's are its variants', and none of a closed category", async () => {
    await given(async ({ tx, pool, models, reading, work }) => {
      await put(tx, "ai_embeddings", true);
      const family = (await textsOf(tx)).find((entry) => entry.entry_id === "prd_seed_ciment");
      if (family === undefined) throw new Error("evaluation: the cement's family isn't published");
      const embedding: EmbeddingAdapter = {
        ...models.embedding,
        embed: (text, use) => models.embedding.embed(use === "query" ? family.text : text, use),
      };
      const using = reading({ embedding });
      const cases = (["individual_search", "merchant_product_selection"] as const).map((mode, place): EvalCase => ({
        id: CASES[place]?.id ?? "",
        family: "ordinary_search",
        mode,
        words: "Quelque chose de zzzz",
        labels: {},
      }));
      const others = async () => {
        const id = await askEvaluation(using, mine(using, cases));
        expect(await work(60_000, using, cases)).toBe("done");
        return (await evaluationAt(pool, id))?.scores.map((score) => score.otherAt);
      };
      const [buyer, shop] = (await others()) ?? [];
      expect(buyer).toBe(0);
      expect(shop).toBeGreaterThan(0);
      await tx`UPDATE app.category SET active = false WHERE id = ${family.category_id}`;
      expect((await others())?.[0]).toBeGreaterThan(0);
    });
  }, 60_000);

  it("gives the language model what the words mean, by the evaluation's vectors alone", async () => {
    await given(async ({ tx, pool, models, reading, work }) => {
      await put(tx, "ai_embeddings", true);
      const [entry] = await textsOf(tx);
      if (entry === undefined) throw new Error("evaluation: nothing is published");
      // Words that name nothing, which the model places on that entry's own text.
      const embedding: EmbeddingAdapter = {
        ...models.embedding,
        embed: (text, use) => models.embedding.embed(use === "query" ? entry.text : text, use),
      };
      const language = fakeLanguage({ keep: true, model: CHOSEN });
      const using = reading({ embedding, language });
      const one = (place: number, finds: readonly string[]): EvalCase => ({
        // A run's scores are read back by the harness's own ids.
        id: CASES[place]?.id ?? "",
        family: "ordinary_search",
        mode: "individual_search",
        words: "Quelque chose de zzzz",
        labels: { finds },
      });
      const cases = [one(0, [entry.entry_id]), one(1, ["cve_none"])];
      const id = await askEvaluation(using, mine(using, cases));
      expect(await work(60_000, using, cases)).toBe("done");
      const [found, other] = (await evaluationAt(pool, id))?.scores ?? [];
      expect(found).toMatchObject({ embedded: true, foundAt: 0 });
      expect(found?.otherAt).toBeGreaterThan(0);
      expect(other).toMatchObject({ outcome: "unpublished" });
      expect(JSON.stringify(language.received)).toContain(entry.title);
      // The switch off, nothing is embedded and nothing is found by meaning.
      await put(tx, "ai_embeddings", false);
      language.received.length = 0;
      const without = await askEvaluation(using, mine(using, cases));
      expect(await work(60_000, using, cases)).toBe("done");
      const [alone] = (await evaluationAt(pool, without))?.scores ?? [];
      expect(alone).toMatchObject({ embeddingTokens: 0 });
      expect(Object.keys(alone ?? {}).filter((key) => /^(?:embedded|embedMs|foundAt|otherAt)$/u.test(key))).toEqual([]);
      expect(language.received).toHaveLength(1);
      expect(JSON.stringify(language.received)).not.toContain(entry.title);
    });
  }, 60_000);

  it("charges a text's failed call, waits, and stops when each try fails, its log naming the failure", async () => {
    await given(async ({ tx, pool, reading, usage }) => {
      await put(tx, "ai_embeddings", true);
      const embedding = fakeEmbedding({ model: EVALUATED_MODELS.embedding, keep: true });
      embedding.script(...Array.from({ length: 9 }, () => ({ fail: "provider_refused" }) as const));
      // The first call ends in an error of the adapter's own, its message the text.
      let first = true;
      const using = reading({
        embedding: {
          ...embedding,
          embed: async (text, use) => {
            const answer = await embedding.embed(text, use).catch((error: unknown) => error as Error);
            if (first) {
              first = false;
              throw new TypeError(text);
            }
            if (answer instanceof Error) throw answer;
            return answer;
          },
        },
      });
      const lines: string[] = [];
      const log = { write: (line: string) => lines.push(line) };
      const before = callsOf(await usage(), "embedding");
      const id = await askEvaluation(using, its());
      for (let claim = 1; claim <= FAILURES_STOP + 1; claim += 1) {
        await tx`UPDATE app.job SET run_at = ${AT} WHERE subject_id = ${id}`;
        expect(await workOnce(using, { log })).toBe("worked");
      }
      expect(await evaluationAt(pool, id)).toMatchObject({ state: "stopped", stoppedFor: "failed", scores: [] });
      expect(embedding.received).toHaveLength(FAILURES_STOP);
      expect(callsOf(await usage(), "embedding") - before).toBe(FAILURES_STOP);
      expect(lines.join("").match(/embedding_provider_\w+/gu)).toEqual([
        "embedding_provider_unavailable",
        ...Array.from({ length: FAILURES_STOP - 1 }, () => "embedding_provider_refused"),
      ]);
      expect(lines.join("")).not.toContain(embedding.received[0]);
    });
  });

  it("counts a text's call after its vector, and on its own when the vector can't be written (ADR-061)", async () => {
    await given(async ({ tx, deps, work, usage }) => {
      await put(tx, "ai_embeddings", true);
      const calls = async () => callsOf(await usage(), "embedding");
      const before = await calls();
      await tx`CREATE TEMP TABLE counted (calls int) ON COMMIT DROP`;
      await tx`
        CREATE FUNCTION pg_temp.counts() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_temp.counted) THEN RAISE 'no more vectors'; END IF;
          INSERT INTO pg_temp.counted SELECT count(*) FROM app.ai_usage WHERE role = 'embedding';
          RETURN NEW;
        END $$`;
      await tx`
        CREATE TRIGGER counted_first BEFORE INSERT ON app.catalog_embedding FOR EACH ROW EXECUTE FUNCTION pg_temp.counts()`;
      await askEvaluation(deps, mine(deps));
      expect(await work(0)).toBe("more");
      expect(await tx`SELECT calls FROM pg_temp.counted`).toEqual([{ calls: before }]);
      expect(await calls()).toBe(before + 1);
      await expect(work(0)).rejects.toThrow("no more vectors");
      expect(await calls()).toBe(before + 2);
    });
  });

  it("embeds the words without a phone number or an amount (T8, T68)", async () => {
    await given(async ({ tx, models, reading, work }) => {
      await put(tx, "ai_embeddings", true);
      const { embedding, asked } = noted(models.embedding);
      const using = reading({ embedding });
      await askEvaluation(using, mine(using));
      expect(await work(60_000, using)).toBe("done");
      const queries = asked.flatMap(([use, text]) => (use === "query" ? [text] : []));
      // A plan's terms ask nothing of the catalog, so none of its cases is embedded.
      const searched = SOME.filter(({ mode }) => mode !== "merchant_offering_plan_creation");
      expect(queries.length).toBeGreaterThan(searched.length - 10);
      expect(queries.length).toBeLessThanOrEqual(searched.length);
      for (const text of queries) expect(text).not.toMatch(/\d{5}|f\s?cfa|\d ?mille/iu);
    });
    // Neither model is given a phone number or an address, as for a message.
    await given(async ({ tx, models, reading, work }) => {
      await put(tx, "ai_embeddings", true);
      const { embedding, asked } = noted(models.embedding);
      const language = fakeLanguage({ keep: true });
      const using = reading({ embedding, language });
      const words = "Un téléviseur 43 pouces, appelle-moi au 70 12 34 56 ou awa@example.com";
      const cases: EvalCase[] = [
        { id: "adversarial-999", family: "adversarial", mode: "individual_search", words, labels: {} },
      ];
      await askEvaluation(using, mine(using, cases));
      expect(await work(60_000, using, cases)).toBe("done");
      expect(asked.filter(([use]) => use === "query")).toHaveLength(1);
      expect(language.received).toHaveLength(1);
      expect(JSON.stringify([asked, language.received])).not.toMatch(/70 ?12|example\.com/u);
    });
  }, 60_000);

  it("hears the recordings after the cases, while cloud voice is on, each kept and charged once (FQ97)", async () => {
    await given(async ({ tx, pool, reading, work, usage }) => {
      await put(tx, "ai_voice", true);
      const speech = fakeSpeech({ model: EVALUATED_MODELS.speech });
      speech.script(...SPOKEN.slice(0, 3).map(({ said }) => ({ text: said.words })), { text: "" }, { fail: "timeout" });
      const using = reading({ speech });
      const cases = SOME.slice(0, 1);
      const [spent] = await tx<{ spent: string }[]>`
        SELECT COALESCE(sum(spent_usd_micros), 0)::text AS spent FROM app.ai_budget_month WHERE month = '2026-12'`;
      const before = callsOf(await usage(), "speech");
      const id = await askEvaluation(using, mine(using, cases));
      expect(await work(0, using, cases)).toBe("more");
      expect(speech.received).toHaveLength(0);
      // The cases are read: a recording at a time, going on from the last one kept.
      expect(await work(0, using, cases)).toBe("more");
      expect((await evaluationAt(pool, id))?.spoken.map((score) => score.id)).toEqual(["spoken-001"]);
      expect(await work(60_000, using, cases)).toBe("done");
      const run = await evaluationAt(pool, id);
      expect(run?.scores).toHaveLength(1);
      expect(run?.spoken.map((score) => score.id)).toEqual(SPOKEN.map((each) => each.id));
      expect(run?.spoken.slice(0, 5).map(({ outcome, failed }) => failed ?? outcome)).toEqual([
        "heard",
        "heard",
        "heard",
        "unclear",
        "timeout",
      ]);
      expect(run?.spoken.slice(0, 5).map(({ numbers: { right, of } }) => [right, of])).toEqual([
        [2, 2],
        [2, 2],
        [2, 2],
        [0, 2],
        [0, 2],
      ]);
      // Each is given to the model once, whole, and counted once at its length's price (T68, ADR-061).
      const files = await Promise.all(SPOKEN.map(({ id: spoken }) => readFile(join(RECORDINGS, `${spoken}.m4a`))));
      expect(speech.received).toEqual(files.map((file) => ({ bytes: file.length, audioMs: mp4LengthMs(file) })));
      const modes = await tx`SELECT DISTINCT mode, audio_ms > 0 AS timed FROM app.ai_usage WHERE role = 'speech'`;
      expect(modes).toEqual([{ mode: "individual_search", timed: true }]);
      expect(callsOf(await usage(), "speech") - before).toBe(SPOKEN.length);
      const cost = run?.spoken.reduce((sum, score) => sum + score.costUsdMicros, 0) ?? 0;
      expect(cost).toBeGreaterThan(SPOKEN.length * 9);
      const [after] = await tx<{ spent: string }[]>`
        SELECT spent_usd_micros::text AS spent FROM app.ai_budget_month WHERE month = '2026-12'`;
      expect(Number(after?.spent) - Number(spent?.spent)).toBe(cost + (run?.scores[0]?.costUsdMicros ?? 0));
      // Neither the words said nor what was heard is kept.
      expect(JSON.stringify(run?.spoken)).not.toMatch(/téléviseur|francs|cfa/iu);
    });
  });

  it("ends without a recording while cloud voice is off, and stops when the speech model answers none (T69)", async () => {
    await given(async ({ tx, pool, reading, work }) => {
      const speech = fakeSpeech({ model: EVALUATED_MODELS.speech });
      const using = reading({ speech });
      const cases = SOME.slice(0, 1);
      const quiet = await askEvaluation(using, mine(using, cases));
      expect(await work(60_000, using, cases)).toBe("done");
      expect(await evaluationAt(pool, quiet)).toMatchObject({ state: "done", spoken: [] });
      expect(speech.received).toHaveLength(0);
      await put(tx, "ai_voice", true);
      speech.script(...Array.from({ length: 20 }, () => ({ fail: "error" as const })));
      const id = await askEvaluation(using, mine(using, cases));
      expect(await work(60_000, using, cases)).toBe("stopped");
      const run = await evaluationAt(pool, id);
      expect(run).toMatchObject({ stoppedFor: "no_answer" });
      expect(run?.spoken).toHaveLength(NO_ANSWER_STOPS);
    });
  });

  it("ends with the recordings heard so far when cloud voice is turned off, or the month is spent, among them", async () => {
    await given(async ({ tx, pool, deps, work }) => {
      await put(tx, "ai_voice", true);
      const cases = SOME.slice(0, 1);
      const id = await askEvaluation(deps, mine(deps, cases));
      expect(await work(0, deps, cases)).toBe("more");
      // The guidance's switches are the cases': a recording needs its own alone.
      for (const key of GUIDANCE) await put(tx, key, false);
      expect(await work(0, deps, cases)).toBe("more");
      await put(tx, "ai_voice", false);
      expect(await work(60_000, deps, cases)).toBe("done");
      const run = await evaluationAt(pool, id);
      expect(run).toMatchObject({ state: "done", stoppedFor: null });
      expect(run?.spoken).toHaveLength(1);
    });
    await given(async ({ tx, pool, models, reading, work }) => {
      await put(tx, "ai_voice", true);
      const cases = SOME.slice(0, 1);
      const { model } = models.speech;
      const dear = fakeSpeech({ model: { ...model, prices: { ...model.prices, perAudioSecond: 1_000_000 } } });
      const using = reading({ speech: dear });
      const id = await askEvaluation(using, mine(using, cases));
      // US$1 a second of sound: the month's US$25 is spent after a few recordings (T69).
      expect(await work(60_000, using, cases)).toBe("done");
      const run = await evaluationAt(pool, id);
      expect(run?.spoken.length).toBeGreaterThan(1);
      expect(run?.spoken.length).toBeLessThan(10);
      expect(dear.received).toHaveLength(run?.spoken.length ?? 0);
    });
  });

  it("stops with its reason, calling nothing, in a worker without the provider's keys (T69)", async () => {
    await given(async ({ pool, deps, work, usage }) => {
      const before = await usage();
      const id = await askEvaluation(deps, mine(deps));
      expect(await work(60_000, { ...deps, evaluated: undefined })).toBe("stopped");
      expect(await evaluationAt(pool, id)).toMatchObject({ state: "stopped", stoppedFor: "no_key", scores: [] });
      expect(await usage()).toEqual(before);
    });
  });

  /** `sql`, and how each transaction asked of it began. */
  function watching(sql: Pool) {
    const begun: string[] = [];
    const watched = new Proxy(sql, {
      get: (target, name): unknown =>
        name === "begin"
          ? (...asked: unknown[]) => {
              begun.push(typeof asked[0] === "string" ? asked[0] : "write");
              return (target.begin as (...asked: unknown[]) => unknown)(...asked);
            }
          : Reflect.get(target, name),
    });
    return { begun, watched };
  }

  it("writes nothing else: each case is read in read-only transactions", async () => {
    await given(async ({ deps, work }) => {
      const { begun, watched } = watching(deps.sql);
      await askEvaluation(deps, mine(deps));
      expect(await work(0, { ...deps, sql: watched })).toBe("more");
      // The claim, the case's choice; its labels, the switch, the context, the merge; the score; the wait.
      expect(begun).toEqual(["write", "write", "read only", "read only", "read only", "read only", "write", "write"]);
    });
  });

  const PRICED = CASES.filter((each) => each.mode === "daily_price_search");

  it("follows Le Prix du Jour's packs while it reads a case, and keeps none of it: the founder's stay as they were", async () => {
    await given(async ({ tx, pool, deps, work }) => {
      // One of the cases' packs, which the founder follows already.
      await tx`
        WITH started AS (
          INSERT INTO app.daily_pack_change (id, variant_id, number, change, reason, operator_id, changed_at)
          VALUES ('dpc_eval_test', 'var_seed_riz_brise_25kg', 1, 'followed', 'Suivi au marché', 'usr_founder', ${AT})
          RETURNING id, variant_id, changed_at)
        INSERT INTO app.daily_pack (variant_id, change_id, followed_since) SELECT variant_id, id, changed_at FROM started`;
      const followed = () => tx`SELECT * FROM app.daily_pack ORDER BY variant_id COLLATE "C"`;
      const changes = () => tx`SELECT * FROM app.daily_pack_change ORDER BY id COLLATE "C"`;
      const before = [[...(await followed())], [...(await changes())]];
      const [first] = PRICED;
      if (first === undefined) throw new Error("no case");
      const id = await askEvaluation(deps, mine(deps, [first]));
      const { begun, watched } = watching(deps.sql);
      expect(await work(0, { ...deps, sql: watched }, [first])).toBe("more");
      // The claim, the case's choice; its labels alone in a read-only one; the context and the merge, undone; the
      // score; the wait.
      expect(begun).toEqual(["write", "write", "read only", "write", "write", "write", "write"]);
      expect([[...(await followed())], [...(await changes())]]).toEqual(before);
      expect((await evaluationAt(pool, id))?.scores).toMatchObject([
        { id: first.id, family: "price_variants", outcome: "read", recall: true },
      ]);
    });
  });

  it("counts no other pack the founder follows, for a case or against it", async () => {
    await given(async ({ tx, pool, deps, work }) => {
      // Another rice, of the size the case asks for, beside the seeds'.
      const copied = {
        entry_id: "var_eval_other_rice",
        title: "Riz brisé · 25 kg",
        state: "draft",
        published_at: null,
      };
      await tx`
        INSERT INTO app.catalog_entry
        SELECT (jsonb_populate_record(e, '{"id":"var_eval_other_rice"}')).*
        FROM app.catalog_entry e WHERE e.id = 'var_seed_riz_brise_25kg'`;
      await tx`
        INSERT INTO app.variant
        SELECT (jsonb_populate_record(v, '{"id":"var_eval_other_rice","label":"Riz brisé · 25 kg","equivalence_key":"another rice"}')).*
        FROM app.variant v WHERE v.id = 'var_seed_riz_brise_25kg'`;
      await tx`
        INSERT INTO app.catalog_version
        SELECT (jsonb_populate_record(v, ${tx.json({ ...copied, published_by: null })})).*
        FROM app.catalog_version v WHERE v.entry_id = 'var_seed_riz_brise_25kg' ORDER BY v.number DESC LIMIT 1`;
      await tx`
        UPDATE app.catalog_version SET state = 'published', published_at = saved_at, published_by = 'usr_founder'
        WHERE entry_id = 'var_eval_other_rice'`;
      await tx`
        WITH started AS (
          INSERT INTO app.daily_pack_change (id, variant_id, number, change, reason, operator_id, changed_at)
          VALUES ('dpc_eval_other', 'var_eval_other_rice', 1, 'followed', 'Suivi au marché', 'usr_founder', ${AT})
          RETURNING id, variant_id, changed_at)
        INSERT INTO app.daily_pack (variant_id, change_id, followed_since) SELECT variant_id, id, changed_at FROM started`;
      // Its publication's own jobs, which another test reads.
      await tx`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state = 'queued'`;
      const [first] = PRICED;
      if (first === undefined) throw new Error("no case");
      // Found first by its title, so it would take the first place if it counted.
      const id = await askEvaluation(deps, mine(deps, [first]));
      expect(await work(60_000, deps, [first])).toBe("done");
      expect((await evaluationAt(pool, id))?.scores).toMatchObject([{ id: first.id, recall: true, first: true }]);
    });
  });

  it("leaves Le Prix du Jour's cases out while its switch is off, and reads the others (T69)", async () => {
    await given(async ({ tx, pool, deps, work }) => {
      await put(tx, "ai_price_guidance", false);
      const [other] = SOME;
      const [first] = PRICED;
      if (other === undefined || first === undefined) throw new Error("no case");
      const id = await askEvaluation(deps, mine(deps, [first, other]));
      expect(await work(60_000, deps, [first, other])).toBe("done");
      const run = await evaluationAt(pool, id);
      expect(run).toMatchObject({ state: "done", stoppedFor: null });
      expect(run?.scores.map((score) => score.id)).toEqual([other.id]);
    });
  });

  it("goes on without Le Prix du Jour's cases once its switch is turned off among them (T69)", async () => {
    await given(async ({ tx, pool, deps, work }) => {
      const cases = [...PRICED.slice(0, 2), ...SOME.slice(0, 1)];
      const id = await askEvaluation(deps, mine(deps, cases));
      expect(await work(0, deps, cases)).toBe("more");
      await put(tx, "ai_price_guidance", false);
      expect(await work(60_000, deps, cases)).toBe("done");
      const [first, , other] = cases;
      const read = (await evaluationAt(pool, id))?.scores.map((score) => score.id);
      expect(new Set(read)).toEqual(new Set([first?.id, other?.id]));
    });
  });
});

const never = () => Promise.reject(new Error("a run already ended is waited for"));

describe("ops ai-eval", () => {
  it("asks for a run, waits for the worker, and writes the report and the scores", async () => {
    const folder = await mkdtemp(join(tmpdir(), "monbro-eval-"));
    try {
      await given(async ({ tx, pool, deps, work }) => {
        await tx.unsafe(await readFile(DEV_CLOCK_SQL, "utf8"));
        await put(tx, "ai_voice", true);
        const clock = await prepareClock("dev", pool);
        const said: string[] = [];
        await aiEval({
          sql: pool,
          out: join(folder, "ai"),
          sleep: async () => {
            await work(60_000, { ...deps, clock, commit: "c".repeat(40) }, CASES);
          },
          say: (line) => said.push(line),
        });
        expect(said.at(-1)).toMatch(
          /^@cf\/mistralai\/mistral-small-3\.1-24b-instruct: 920 cases read, 0 not in dev's catalog; 60 recordings done; the report is in /u,
        );
        const report = await readFile(join(folder, "ai", "report.md"), "utf8");
        expect(report).toContain("920 of 920 cases done");
        expect(report).toContain("- language: `@cf/mistralai/mistral-small-3.1-24b-instruct` (cloudflare_workers_ai).");
        expect(report).toContain("- embedding: `@cf/google/embeddinggemma-2` (cloudflare_workers_ai).");
        expect(report).toContain("- speech: `@cf/openai/whisper-large-v3-turbo` (cloudflare_workers_ai).");
        expect(report).toContain("the entries were found by name and value alone");
        expect(report).toContain("60 of 60 recordings, of written cases said by `espeak-ng`");
        expect(report).toContain(`Read by the worker at commit ${"c".repeat(40)}.`);
        const file = await readFile(join(folder, "ai", "scores.json"), "utf8");
        const { scores, spoken, ...about } = JSON.parse(file) as Record<"scores" | "spoken", Record<string, unknown>[]>;
        expect(scores).toHaveLength(CASES.length);
        expect(spoken).toHaveLength(SPOKEN.length);
        // Both files are published (T9): nothing but these fields, and no text but names of fields and codes.
        const facts = ["askedAt", "commit", "endedAt", "fingerprint", "id", "language", "state", "stoppedFor"];
        expect(Object.keys(about).sort()).toEqual(facts);
        const fields = new Set(scores.flatMap((score) => Object.keys(score)));
        expect([...fields].sort()).toEqual([
          ...["budget", "callsMs", "category", "contextMs", "costUsdMicros", "direct", "embeddingTokens", "family"],
          ...["first", "firstValid", "id", "inputTokens", "invented", "mandatory", "mergeMs", "outcome"],
          ...["outputTokens", "proposed", "question", "recall", "refused", "valid"],
        ]);
        const heard = new Set(spoken.flatMap((score) => Object.keys(score)));
        expect([...heard].sort()).toEqual([
          ...["audioMs", "costUsdMicros", "held", "id", "latencyMs", "numbers", "outcome"],
        ]);
        const texts = scores.flatMap(({ id, invented, proposed, refused }) => [id, invented, proposed, refused].flat());
        for (const text of texts) expect(text).toMatch(/^[a-z][a-z0-9_]{0,39}(-\d{3}|, not known|, only a wish)?$/u);
        // Its report can be written again, without another run.
        const id = /^run (aev_\S+),/u.exec(said[0] ?? "")?.[1] ?? "";
        await rm(join(folder, "ai"), { recursive: true });
        const again = { sql: pool, out: join(folder, "ai"), sleep: never, say: () => undefined };
        await aiEval({ ...again, run: id });
        expect(await readFile(join(folder, "ai", "report.md"), "utf8")).toBe(report);
        await expect(aiEval({ ...again, run: "aev_none" })).rejects.toThrow("ai-eval: there's no run aev_none");
        await tx`UPDATE app.ai_evaluation SET fingerprint = ${Buffer.alloc(32, 7)} WHERE id = ${id}`;
        await expect(aiEval({ ...again, run: id })).rejects.toThrow(/is of other cases, prompts or models/u);
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }, 120_000);

  it("compares the language candidates: the same cases for each, one run after another, side by side", async () => {
    const folder = await mkdtemp(join(tmpdir(), "monbro-eval-"));
    try {
      await given(async ({ tx, pool, deps, usage }) => {
        await tx.unsafe(await readFile(DEV_CLOCK_SQL, "utf8"));
        await put(tx, "ai_voice", true);
        const clock = await prepareClock("dev", pool);
        // Other tests' runs, kept in this database.
        const kept = await tx`SELECT 1 FROM app.ai_evaluation`;
        // The second never answers, which ends its run and not the third's.
        let silent = true;
        const asked = new Map<string, string[]>();
        const heard = fakeSpeech({ model: EVALUATED_MODELS.speech });
        const languages = LANGUAGE_CANDIDATES.map((model): LanguageAdapter => {
          const fake = fakeLanguage({ model });
          return {
            model,
            interpret: (call) => {
              asked.set(model.model, [...(asked.get(model.model) ?? []), call.context]);
              return model === GEMMA && silent
                ? Promise.reject(new ModelFailure("error", "http_400_5006"))
                : fake.interpret(call);
            },
          };
        });
        const evaluated: EvaluatedAdapters = {
          languages,
          embedding: fakeEmbedding({ model: EVALUATED_MODELS.embedding }),
          speech: heard,
        };
        const before = callsOf(await usage(), "language");
        const said: string[] = [];
        const read = async () => {
          // Whatever run is due, by the worker's own list of them.
          const job = await claimJob({ ...deps, clock });
          if (job !== undefined) await evaluateCases({ ...deps, clock, evaluated }, job, 60_000, runsOf(COMPARED));
        };
        const running = aiEval({
          sql: pool,
          models: COMPARED,
          out: folder,
          sleep: read,
          say: (line) => said.push(line),
        });
        await expect(running).rejects.toThrow(
          /^ai-eval: @cf\/google\/gemma-4-26b-a4b-it stopped after 10 cases and 0 recordings: a model didn't answer ten calls in a row/u,
        );
        expect(
          said.filter((line) => line.startsWith("run aev_")).map((line) => line.replace(/^run aev_[^,]+, /u, "")),
        ).toEqual([GRANITE, GEMMA, MISTRAL].map(({ model }) => `${model}: 92 cases`));
        // The same words, in the same order, to each; and no recording to the speech model.
        const [granite, gemma, mistral] = [GRANITE, GEMMA, MISTRAL].map(({ model }) => asked.get(model) ?? []);
        expect(new Set(granite).size).toBeGreaterThan(70);
        expect(mistral).toEqual(granite);
        expect(gemma).toHaveLength(NO_ANSWER_STOPS);
        expect(heard.received).toHaveLength(0);
        expect(callsOf(await usage(), "language") - before).toBe(
          [granite, gemma, mistral].reduce((sum, calls = []) => sum + calls.length, 0),
        );
        const report = await readFile(join(folder, "report.md"), "utf8");
        expect(report).toMatch(
          /^# AI evaluation\n\nThe same 92 sentences for each language model, one after another\./u,
        );
        expect(report).toContain(
          "**`@cf/google/gemma-4-26b-a4b-it` read 10 of the 92 sentences before its run stopped",
        );
        expect(report).toContain("| Sentences answered in time | all | 92 of 92 | 0 of 10 | 92 of 92 |");
        expect(report).toContain("\n## `@cf/mistralai/mistral-small-3.1-24b-instruct`\n");
        // The publishing job reads the first run's id, time and scores; the others are beside them.
        const file = JSON.parse(await readFile(join(folder, "scores.json"), "utf8")) as {
          id: string;
          language: string;
          scores: { id: string }[];
          beside: { id: string; language: string; scores: { id: string; failed?: string }[] }[];
        };
        expect(file.scores.map((score) => score.id)).toEqual(SAMPLE.map((each) => each.id));
        expect([file, ...file.beside].map(({ language }) => language)).toEqual([
          GRANITE.model,
          GEMMA.model,
          MISTRAL.model,
        ]);
        expect(file.beside[1]?.scores.map((score) => score.id)).toEqual(SAMPLE.map((each) => each.id));
        expect(new Set(file.beside[0]?.scores.map((score) => score.failed))).toEqual(new Set(["http_400_5006"]));
        await expect(running).rejects.toThrow(
          `ai-eval --run ${file.id} keeps the runs read whole and asks the others again`,
        );
        // By its first run's id, only the one that stopped is asked again.
        silent = false;
        const again = { sql: pool, models: COMPARED, out: folder, say: () => undefined };
        await aiEval({ ...again, run: file.id, sleep: read });
        const whole = await readFile(join(folder, "report.md"), "utf8");
        expect(whole).toContain("| Sentences answered in time | all | 92 of 92 | 92 of 92 | 92 of 92 |");
        expect(whole).not.toContain("before its run stopped");
        expect([GRANITE, GEMMA, MISTRAL].map(({ model }) => asked.get(model)?.length)).toEqual([
          granite?.length,
          NO_ANSWER_STOPS + (granite?.length ?? 0),
          mistral?.length,
        ]);
        // Then the comparison can be written again without another run; and the last run alone, by its own id.
        await aiEval({ ...again, run: file.id, sleep: never });
        expect(await readFile(join(folder, "report.md"), "utf8")).toBe(whole);
        await aiEval({ ...again, run: file.beside[1]?.id, sleep: never });
        const last = await readFile(join(folder, "report.md"), "utf8");
        expect(last).toContain("- language: `@cf/mistralai/");
        expect(last).not.toContain("@cf/google/gemma");
        expect(await tx`SELECT 1 FROM app.ai_evaluation`).toHaveLength(kept.length + 4);
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }, 120_000);

  it("asks no other candidate's run once one stops for what would stop them all", async () => {
    const folder = await mkdtemp(join(tmpdir(), "monbro-eval-"));
    try {
      await given(async ({ tx, pool, deps }) => {
        await tx.unsafe(await readFile(DEV_CLOCK_SQL, "utf8"));
        const clock = await prepareClock("dev", pool);
        const said: string[] = [];
        const running = aiEval({
          sql: pool,
          models: COMPARED,
          out: folder,
          sleep: async () => {
            const job = await claimJob({ ...deps, clock });
            // A worker without the keys: the next run would stop the same way.
            if (job !== undefined)
              await evaluateCases({ ...deps, clock, evaluated: undefined }, job, 60_000, runsOf(COMPARED));
          },
          say: (line) => said.push(line),
        });
        // Its first run is of no use, so nothing goes on from it.
        await expect(running).rejects.toThrow(
          /granite-4\.0-h-micro stopped after 0 cases .*no Cloudflare account id[^;]*$/u,
        );
        expect(said.filter((line) => line.startsWith("run aev_"))).toHaveLength(1);
        expect(await tx`SELECT 1 FROM app.ai_evaluation WHERE state = 'running'`).toHaveLength(0);
        const report = await readFile(join(folder, "report.md"), "utf8");
        for (const { model } of [GEMMA, MISTRAL]) expect(report).toContain(`**\`${model}\` wasn't asked.**`);
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("stops waiting after an hour for them all, and goes on from there by the first run's id", async () => {
    const folder = await mkdtemp(join(tmpdir(), "monbro-eval-"));
    try {
      await given(async ({ tx, pool, deps }) => {
        await tx.unsafe(await readFile(DEV_CLOCK_SQL, "utf8"));
        const clock = await prepareClock("dev", pool);
        const evaluated: EvaluatedAdapters = {
          languages: LANGUAGE_CANDIDATES.map((model) => fakeLanguage({ model })),
          embedding: fakeEmbedding({ model: EVALUATED_MODELS.embedding }),
          speech: fakeSpeech({ model: EVALUATED_MODELS.speech }),
        };
        const read = async () => {
          const job = await claimJob({ ...deps, clock });
          if (job !== undefined) await evaluateCases({ ...deps, clock, evaluated }, job, 60_000, runsOf(COMPARED));
        };
        // Other tests' runs, kept in this database.
        const kept = await tx`SELECT 1 FROM app.ai_evaluation`;
        // The last candidate's run in an earlier comparison, which is no part of this one.
        const [, , last] = runsOf(COMPARED);
        if (last === undefined) throw new Error("evaluation: no third candidate");
        await tx`
          INSERT INTO app.ai_evaluation (id, fingerprint, state, asked_at, ended_at)
          VALUES ('aev_before', ${fingerprintOf(last)}, 'done', '2026-01-01T00:00:00Z', '2026-01-01T00:30:00Z')`;
        const said: string[] = [];
        let waited = 0;
        const asking = aiEval({
          sql: pool,
          models: COMPARED,
          out: folder,
          sleep: async (ms) => {
            // The first run is read half an hour in, and then the worker is gone.
            waited += ms;
            if (waited === 1_800_000) await read();
          },
          say: (line) => said.push(line),
        });
        await expect(asking).rejects.toThrow(
          /60 minutes are over and @cf\/google\/gemma-4-26b-a4b-it's run hasn't ended \(0 of its 92 cases read\); /u,
        );
        expect(waited).toBe(3_600_000);
        const ids = said.flatMap((line) => /^run (aev_[^,]+),/u.exec(line)?.slice(1) ?? []);
        expect(ids).toHaveLength(2);
        await expect(asking).rejects.toThrow(`ai-eval --run ${ids[0] ?? ""} goes on from there`);
        // Its job is gone too, as when the worker died too often: it's made again.
        const lost = await tx`DELETE FROM app.job WHERE kind = 'ai.evaluate' AND subject_id = ${ids[1] ?? ""}`;
        expect(lost.count).toBe(1);
        await aiEval({
          sql: pool,
          models: COMPARED,
          out: folder,
          run: ids[0],
          sleep: read,
          say: (line) => said.push(line),
        });
        const file = JSON.parse(await readFile(join(folder, "scores.json"), "utf8")) as {
          id: string;
          beside: { id: string; language: string }[];
        };
        expect([file.id, file.beside[0]?.id]).toEqual(ids);
        expect(file.beside.map(({ language }) => language)).toEqual([GEMMA.model, MISTRAL.model]);
        // Each of the three asked once, beside the earlier one.
        expect(file.beside[1]?.id).not.toBe("aev_before");
        expect(await tx`SELECT 1 FROM app.ai_evaluation`).toHaveLength(kept.length + 4);
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }, 120_000);

  it("fails with the reason when the run stops, and still writes what was read", async () => {
    const folder = await mkdtemp(join(tmpdir(), "monbro-eval-"));
    try {
      await given(async ({ tx, pool, deps, work }) => {
        await tx.unsafe(await readFile(DEV_CLOCK_SQL, "utf8"));
        const clock = await prepareClock("dev", pool);
        const run = aiEval({
          sql: pool,
          out: folder,
          sleep: async () => {
            await put(tx, "ai_request_guidance", false);
            await work(60_000, { ...deps, clock }, CASES);
          },
          say: () => undefined,
        });
        await expect(run).rejects.toThrow(
          /^ai-eval: @cf\/mistralai\/mistral-small-3\.1-24b-instruct stopped after 0 cases and 0 recordings: ai_request_guidance or /u,
        );
        expect(await readFile(join(folder, "report.md"), "utf8")).toContain("**Not a whole run: ai_request_guidance");
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
