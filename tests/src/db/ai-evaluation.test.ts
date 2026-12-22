// What migrations 0045 and 0046 keep of the AI evaluation's runs holds its shapes, whatever the API sends
// (docs/plans/stage-2a-evaluation.md section 8; ai §18.1; FQ93; T59, T68): a run by its fingerprint, one
// running at a time, ended with a time and its reason if it stopped; a case of a run once, by its id and its
// scores, kept as scored. Each test writes its own rows in a transaction that is rolled back.
import { randomBytes } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-22T08:40:00Z";
const LATER = "2026-12-22T09:05:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";

interface Run {
  readonly id?: string;
  readonly fingerprint?: Buffer;
  readonly state?: string;
  readonly stoppedFor?: string | null;
  readonly endedAt?: string | null;
}
const run =
  (made: Run = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.ai_evaluation (id, fingerprint, state, stopped_for, asked_at, ended_at)
       VALUES (${made.id ?? randomId("aev")}, ${made.fingerprint ?? randomBytes(32)}, ${made.state ?? "running"},
               ${made.stoppedFor ?? null}, ${AT}, ${made.endedAt ?? null})`;
const scored =
  (evaluation: string, caseId: string, score: unknown = { outcome: "read" }) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.ai_evaluation_case (evaluation_id, case_id, score, scored_at)
       VALUES (${evaluation}, ${caseId}, ${sp.json(score as never)}, ${AT})`;

describe("app.ai_evaluation", () => {
  it("keeps one run at a time, ended with a time and, if it stopped, its reason", async () => {
    await rolledBack(sql, async (tx) => {
      const id = randomId("aev");
      await run({ id })(tx);
      expect(await sqlState(tx, run())).toBe(UNIQUE);
      const end = (state: string, stoppedFor: string | null, endedAt: string | null) => (sp: TransactionSql) =>
        sp`UPDATE app.ai_evaluation SET state = ${state}, stopped_for = ${stoppedFor}, ended_at = ${endedAt}
           WHERE id = ${id}`;
      expect(await sqlState(tx, end("done", null, null))).toBe(CHECK);
      expect(await sqlState(tx, end("done", "ai_off", LATER))).toBe(CHECK);
      expect(await sqlState(tx, end("stopped", null, LATER))).toBe(CHECK);
      expect(await sqlState(tx, end("stopped", "tired", LATER))).toBe(CHECK);
      expect(await sqlState(tx, end("done", null, "2026-12-22T08:39:59Z"))).toBe(CHECK);
      const by = (commit: string) => (sp: TransactionSql) =>
        sp`UPDATE app.ai_evaluation SET commit_sha = ${commit} WHERE id = ${id}`;
      for (const commit of ["", "main", "0123abc", "A".repeat(40)]) expect(await sqlState(tx, by(commit))).toBe(CHECK);
      await by("0123456789abcdef0123456789abcdef01234567")(tx);
      await end("done", null, LATER)(tx);
      // Ended, it leaves room for the next.
      await run()(tx);
      await run({ state: "stopped", stoppedFor: "no_answer", endedAt: LATER })(tx);
      await run({ state: "stopped", stoppedFor: "failed", endedAt: LATER })(tx);
      await run({ state: "stopped", stoppedFor: "no_key", endedAt: LATER })(tx);
      expect(await sqlState(tx, run({ state: "done", endedAt: LATER, fingerprint: Buffer.from("a") }))).toBe(CHECK);
    });
  });
});

describe("app.ai_evaluation_case", () => {
  it("keeps a case of a run once, by its id in the code and a score of a bounded size, as it was scored", async () => {
    await rolledBack(sql, async (tx) => {
      const id = randomId("aev");
      await run({ id })(tx);
      await scored(id, "ordinary_search-001")(tx);
      expect(await sqlState(tx, scored(id, "ordinary_search-001"))).toBe(UNIQUE);
      expect(await sqlState(tx, scored(randomId("aev"), "ordinary_search-002"))).toBe(FOREIGN);
      for (const caseId of ["", "Une télé 43 pouces", "ordinary_search-1", "ordinary_search-0001"]) {
        expect(await sqlState(tx, scored(id, caseId)), caseId).toBe(CHECK);
      }
      expect(await sqlState(tx, scored(id, "numerical-001", ["read"]))).toBe(CHECK);
      expect(await sqlState(tx, scored(id, "numerical-001", { note: "a".repeat(8_000) }))).toBe(CHECK);
      const kept = (change: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, change);
      expect(await kept((sp) => sp`UPDATE app.ai_evaluation_case SET score = '{}'::jsonb`)).toBe(REFUSED);
      expect(await kept((sp) => sp`DELETE FROM app.ai_evaluation_case`)).toBe(REFUSED);
      expect(await kept((sp) => sp`TRUNCATE app.ai_evaluation_case`)).toBe(REFUSED);
    });
  });

  it("holds a run's id, a case's id, its score and when, and nothing else", async () => {
    await rolledBack(sql, async (tx) => {
      const columns = await tx<{ name: string }[]>`
        SELECT column_name AS name FROM information_schema.columns
        WHERE table_schema = 'app' AND table_name = 'ai_evaluation_case' ORDER BY ordinal_position`;
      expect(columns.map((row) => row.name)).toEqual(["evaluation_id", "case_id", "score", "scored_at"]);
    });
  });
});
