// The evaluation's runs (docs/plans/stage-2a-evaluation.md section 8; ai §18.1; ADR-047, ADR-061; FQ93; T24,
// T55, T68, T69; services/api/src/ai-evaluation.ts): asked for as `ops ai-eval` does, read by the worker a
// few seconds at a time on db/seed/'s catalog, with test adapters only (`ci` never calls the provider). A
// restart goes on from the last case kept; each case is kept and charged once; a run stops while the guidance
// is off, on another version and when nothing answers. Everything runs in one transaction rolled back, but for
// the race for a run, which takes two connections.

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { askEvaluation, evaluationAt, fingerprintOf, prepareClock } from "@monbro/api";
import {
  CASES,
  claimJob,
  evaluateCases,
  fakeClock,
  fakeEmbedding,
  fakeLanguage,
  fakeStorage,
  ModelFailure,
  FAILURES_STOP,
  NO_ANSWER_STOPS,
  workOnce,
  type EvalCase,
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
/** A few of each family's cases: `ops ai-eval`'s test below reads them all. */
const SOME = CASES.filter((each) => each.id.endsWith("5") || each.family === "adversarial");
const GUIDANCE = ["ai_request_guidance", "ai_merchant_guidance"] as const;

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
  /** Claims the run's job and reads `cases` for `sliceMs`. */
  readonly work: (sliceMs?: number, deps?: WorkerDeps, cases?: readonly EvalCase[]) => Promise<string>;
  readonly usage: () => Promise<{ readonly role: string; readonly calls: number }[]>;
}

/** `body` on the seeded catalog, both guidances on and no other job due, everything rolled back after. */
async function given<T>(body: (given: Given) => Promise<T>): Promise<T> {
  return rolledBack(sql, async (tx) => {
    for (const seed of await readSeeds(join(ROOT, "db", "seed"))) await applySeed(tx, seed);
    // A switch's history is asked for at commit, which never comes; the seeds had it asked at once.
    await tx`SET CONSTRAINTS ALL DEFERRED`;
    for (const key of GUIDANCE) await put(tx, key, true);
    await put(tx, "ai_embeddings", false);
    await tx`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
    await tx`UPDATE app.ai_evaluation SET state = 'done', ended_at = asked_at WHERE state = 'running'`;
    const pool = asPool(tx);
    const deps: WorkerDeps = {
      sql: pool,
      clock: fakeClock(AT),
      storage: fakeStorage(),
      language: fakeLanguage(),
      embedding: fakeEmbedding(),
    };
    return body({
      tx,
      pool,
      deps,
      work: async (sliceMs = 60_000, using = deps, cases = SOME) => {
        const job = await claimJob(using);
        return job === undefined ? "idle" : evaluateCases(using, job, sliceMs, cases);
      },
      usage: () =>
        tx<{ role: string; calls: number }[]>`
          SELECT role, count(*)::int AS calls FROM app.ai_usage GROUP BY role ORDER BY role`,
    });
  });
}

const mine = (deps: WorkerDeps, cases: readonly EvalCase[] = SOME) =>
  fingerprintOf([deps.language.model, deps.embedding.model], cases);
const callsOf = (rows: readonly { readonly role: string; readonly calls: number }[], role: string) =>
  rows.find((row) => row.role === role)?.calls ?? 0;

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
    await given(async ({ tx, pool, deps, work }) => {
      const priced: LanguageAdapter = {
        model: {
          ...deps.language.model,
          provider: "cloudflare_workers_ai",
          model: "@cf/test/priced",
          prices: { inputPer1k: 1_000_000, outputPer1k: 0, perAudioSecond: 0 },
        },
        interpret: async (call) => ({ ...(await deps.language.interpret(call)), inputTokens: 1_000 }),
      };
      const dear = { ...deps, language: priced };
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
    await given(async ({ pool, deps, work }) => {
      const old = await askEvaluation(deps, Buffer.alloc(32, 1));
      const id = await askEvaluation(deps, mine(deps));
      expect(id).not.toBe(old);
      expect(await evaluationAt(pool, old)).toMatchObject({ state: "stopped", stoppedFor: "other_version" });
      const other = { ...deps, language: { ...deps.language, model: { ...deps.language.model, model: "other" } } };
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
    await given(async ({ pool, deps, work, usage }) => {
      const before = callsOf(await usage(), "language");
      const id = await askEvaluation(deps, mine(deps));
      const asked: LanguageAdapter = {
        model: deps.language.model,
        interpret: async (call) => {
          await askEvaluation(deps, Buffer.alloc(32, 1));
          return deps.language.interpret(call);
        },
      };
      expect(await work(60_000, { ...deps, language: asked })).toBe("gone");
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
      language: fakeLanguage(),
      embedding: fakeEmbedding(),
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
              ? evaluateCases(deps, claimed, 0, none)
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
      const id = await askEvaluation(deps, fingerprintOf([deps.language.model, deps.embedding.model]));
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
    await given(async ({ tx, pool, deps, work, usage }) => {
      const before = callsOf(await usage(), "language");
      const id = await askEvaluation(deps, mine(deps));
      const slow: LanguageAdapter = {
        model: deps.language.model,
        interpret: async (call) => {
          // Another worker takes the job, its lease run out, and reads the same case first.
          await tx`UPDATE app.job SET lease_until = ${AT}, run_at = ${AT} WHERE subject_id = ${id}`;
          expect(await work(0)).toBe("more");
          return deps.language.interpret(call);
        },
      };
      expect(await work(0, { ...deps, language: slow })).toBe("superseded");
      expect((await evaluationAt(pool, id))?.scores.map((score) => score.id)).toEqual([SOME[0]?.id]);
      expect(callsOf(await usage(), "language") - before).toBe(2);
    });
  });

  it("stops when the model answers nothing, rather than wait out every case", async () => {
    await given(async ({ pool, deps, work }) => {
      const down: LanguageAdapter = {
        model: deps.language.model,
        interpret: () => Promise.reject(new ModelFailure("timeout")),
      };
      // One case in three names a category the catalog doesn't hold: no model is asked, so none failed to answer.
      const cases = SOME.map((each, index) =>
        index % 3 === 1 ? { ...each, labels: { ...each.labels, category: "cat_autos" } } : each,
      );
      const id = await askEvaluation(deps, mine(deps, cases));
      expect(await work(60_000, { ...deps, language: down }, cases)).toBe("stopped");
      const run = await evaluationAt(pool, id);
      expect(run?.stoppedFor).toBe("no_answer");
      const outcomes = run?.scores.map((score) => score.outcome) ?? [];
      expect(outcomes.slice(0, 3)).toEqual(["unavailable", "unpublished", "unavailable"]);
      expect(outcomes.filter((outcome) => outcome === "unavailable")).toHaveLength(NO_ANSWER_STOPS);
    });
  });

  it("embeds the words, without a phone number or an amount, once the index serves the model (T8, T68)", async () => {
    await given(async ({ tx, pool, deps, work }) => {
      await put(tx, "ai_embeddings", true);
      const embedding = fakeEmbedding({ keep: true });
      const id = await askEvaluation(deps, mine(deps));
      expect(await work(60_000, { ...deps, embedding })).toBe("done");
      const run = await evaluationAt(pool, id);
      expect(run?.scores.filter((score) => score.embedMs !== undefined).length).toBe(embedding.received.length);
      expect(embedding.received.length).toBeGreaterThan(SOME.length - 10);
      for (const text of embedding.received) expect(text).not.toMatch(/\d{5}|f\s?cfa|\d ?mille/iu);
    });
    // Neither model is given a phone number or an address, as for a message.
    await given(async ({ tx, deps, work }) => {
      await put(tx, "ai_embeddings", true);
      const embedding = fakeEmbedding({ keep: true });
      const language = fakeLanguage({ keep: true });
      const using = { ...deps, embedding, language };
      const words = "Un téléviseur 43 pouces, appelle-moi au 70 12 34 56 ou awa@example.com";
      const cases: EvalCase[] = [
        { id: "adversarial-999", family: "adversarial", mode: "individual_search", words, labels: {} },
      ];
      await askEvaluation(using, mine(using, cases));
      expect(await work(60_000, using, cases)).toBe("done");
      expect(embedding.received).toHaveLength(1);
      expect(language.received).toHaveLength(1);
      expect(JSON.stringify([embedding.received, language.received])).not.toMatch(/70 ?12|example\.com/u);
    });
    // An index that serves another model's vectors is searched by none of these.
    await given(async ({ tx, deps, work }) => {
      await put(tx, "ai_embeddings", true);
      await tx`UPDATE app.catalog_reindex SET serving_model = 'other' WHERE id = 'catalog'`;
      const embedding = fakeEmbedding({ keep: true });
      await askEvaluation(deps, mine(deps));
      expect(await work(0, { ...deps, embedding })).toBe("more");
      expect(embedding.received).toEqual([]);
    });
  }, 60_000);

  it("writes nothing else: each case is read in read-only transactions", async () => {
    await given(async ({ deps, work }) => {
      const begun: string[] = [];
      const watched = new Proxy(deps.sql, {
        get: (target, name): unknown =>
          name === "begin"
            ? (...asked: unknown[]) => {
                begun.push(typeof asked[0] === "string" ? asked[0] : "write");
                return (target.begin as (...asked: unknown[]) => unknown)(...asked);
              }
            : Reflect.get(target, name),
      });
      await askEvaluation(deps, mine(deps));
      expect(await work(0, { ...deps, sql: watched })).toBe("more");
      // The claim, the case's choice; its labels, the index's model, the context, the merge; the score; the wait.
      expect(begun).toEqual(["write", "write", "read only", "read only", "read only", "read only", "write", "write"]);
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
        expect(said.at(-1)).toMatch(/^750 cases read, 0 not in dev's catalog; the report is in /u);
        const report = await readFile(join(folder, "ai", "report.md"), "utf8");
        expect(report).toContain("750 of 750 cases done");
        expect(report).toContain("A test adapter answered");
        expect(report).toContain(`Read by the worker at commit ${"c".repeat(40)}.`);
        const file = await readFile(join(folder, "ai", "scores.json"), "utf8");
        const { scores, ...about } = JSON.parse(file) as { scores: Record<string, unknown>[] };
        expect(scores).toHaveLength(CASES.length);
        // Both files are published (T9): nothing but these fields, and no text but names of fields and codes.
        const facts = ["askedAt", "commit", "endedAt", "fingerprint", "id", "state", "stoppedFor"];
        expect(Object.keys(about).sort()).toEqual(facts);
        const fields = new Set(scores.flatMap((score) => Object.keys(score)));
        expect([...fields].sort()).toEqual([
          ...["budget", "callsMs", "category", "contextMs", "costUsdMicros", "direct", "embeddingTokens", "family"],
          ...["first", "firstValid", "id", "inputTokens", "invented", "mandatory", "mergeMs", "outcome"],
          ...["outputTokens", "proposed", "question", "recall", "refused", "valid"],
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

  it("stops waiting after an hour, naming the run", async () => {
    await given(async ({ tx, pool }) => {
      await tx.unsafe(await readFile(DEV_CLOCK_SQL, "utf8"));
      const said: string[] = [];
      let waited = 0;
      const asking = aiEval({
        sql: pool,
        out: join(tmpdir(), "monbro-never-written"),
        sleep: (ms) => {
          waited += ms;
          return Promise.resolve();
        },
        say: (line) => said.push(line),
      });
      await expect(asking).rejects.toThrow(/hasn't ended after 60 minutes \(0 cases read\); ai-eval --run aev_/u);
      expect(waited).toBe(3_600_000);
    });
  });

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
        await expect(run).rejects.toThrow(/^ai-eval: the run stopped after 0 cases: ai_request_guidance or /u);
        expect(await readFile(join(folder, "report.md"), "utf8")).toContain("**Not a whole run: ai_request_guidance");
      });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
