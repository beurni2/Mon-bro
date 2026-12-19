// The AI spending's tables (db/migrations/0037; ai §15.3, §17; FQ63, FQ95, FQ98; T1, T68, T69;
// docs/plans/stage-2a-budget.md): a usage row's counts fit its role, its cost its provider and outcome,
// and none ever changes; a month only spends more, each threshold crossed exactly while the spend is at or
// past it, set once at the change that crossed it, never moved, and the month never deleted. Every write
// here is rolled back, in months no other test uses.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const REFUSED = "23000";
const T0 = "9990-01-02T08:00:00Z";
const T1 = "9990-01-02T09:00:00Z";
const T2 = "9990-01-02T10:00:00Z";
const T3 = "9990-01-02T11:00:00Z";

interface UsageRow {
  mode?: string | null;
  role?: string;
  provider?: string;
  model?: string;
  prompt?: number | null;
  response?: number | null;
  input?: number;
  output?: number;
  audio?: number;
  outcome?: string;
  cost?: number;
}

/** A usage row, a priced language call's unless `row` says otherwise. */
const usage = (tx: TransactionSql, row: UsageRow = {}) => {
  const language = (row.role ?? "language") === "language";
  return tx`
    INSERT INTO app.ai_usage (id, mode, role, provider, model, prompt_version, response_version, input_tokens,
                              output_tokens, audio_ms, latency_ms, outcome, cost_usd_micros, at)
    VALUES (${randomId("aiu")}, ${row.mode === undefined ? "individual_search" : row.mode}, ${row.role ?? "language"},
            ${row.provider ?? "cloudflare_workers_ai"}, ${row.model ?? "@cf/test/priced"},
            ${row.prompt === undefined ? (language ? 1 : null) : row.prompt},
            ${row.response === undefined ? (language ? 1 : null) : row.response}, ${row.input ?? 0}, ${row.output ?? 0},
            ${row.audio ?? 0}, 120, ${row.outcome ?? "ok"}, ${row.cost ?? 0}, ${T0})`;
};

/** The name of the check a write breaks, inside a savepoint so the transaction goes on. */
const refusedBy = async (tx: TransactionSql, write: (sp: TransactionSql) => Promise<unknown>) => {
  try {
    await tx.savepoint(async (sp) => {
      await write(sp);
    });
    return "none";
  } catch (error) {
    const { code, constraint_name: name } = error as { code?: unknown; constraint_name?: unknown };
    return code === CHECK && typeof name === "string" ? name : `not a named check: ${String(code)}`;
  }
};

describe("the AI spending's tables (0037)", () => {
  it("keep a usage row's counts to its role and its cost to its provider, and never change one", async () => {
    await rolledBack(sql, async (tx) => {
      // A language call with its versions; the catalog's own embedding, with no mode; a transcription.
      expect(await sqlState(tx, (sp) => usage(sp, { input: 900, output: 80, cost: 7 }))).toBe("none");
      expect(await sqlState(tx, (sp) => usage(sp, { mode: null, role: "embedding", input: 300, cost: 1 }))).toBe(
        "none",
      );
      expect(await sqlState(tx, (sp) => usage(sp, { role: "speech", audio: 4200, cost: 3 }))).toBe("none");
      expect(await sqlState(tx, (sp) => usage(sp, { provider: "fake", model: "fake", input: 900, output: 80 }))).toBe(
        "none",
      );
      expect(await sqlState(tx, (sp) => usage(sp, { outcome: "cache_hit" }))).toBe("none");
      for (const outcome of ["error", "timeout", "policy_reject"]) {
        expect(await sqlState(tx, (sp) => usage(sp, { outcome, input: 10, cost: 1 })), outcome).toBe("none");
      }
      const refused: Record<string, UsageRow> = {
        "a call of a guidance role without its mode": { mode: null },
        "a mode that isn't one": { mode: "chat" },
        "a language call without its versions": { prompt: null, response: null },
        "a prompt's version without its response's": { response: null },
        "an embedding with a prompt's version": { role: "embedding", prompt: 1, response: 1 },
        "an embedding's output tokens": { role: "embedding", output: 5 },
        "audio outside a transcription": { audio: 1000 },
        "tokens in a transcription": { role: "speech", input: 5 },
        "a cost for the test adapter": { provider: "fake", model: "fake", cost: 1 },
        "a cost for the cache's answer": { outcome: "cache_hit", cost: 1 },
        "an outcome that isn't one": { outcome: "partial" },
        "a provider that isn't one": { provider: "openai" },
        "a model with no name": { model: "" },
        "a negative count": { input: -1 },
        "a negative cost": { cost: -1 },
      };
      for (const [name, row] of Object.entries(refused)) {
        expect(await sqlState(tx, (sp) => usage(sp, row)), name).toBe(CHECK);
      }
      // Append-only: never changed, deleted or truncated.
      expect(await sqlState(tx, (sp) => sp`UPDATE app.ai_usage SET cost_usd_micros = 0 WHERE at = ${T0}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.ai_usage WHERE at = ${T0}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.ai_usage`)).toBe(REFUSED);
      // Nothing of what was said, whose it was or which session: the columns are counts and versions.
      const columns = await tx<{ name: string }[]>`
        SELECT attname AS name FROM pg_catalog.pg_attribute
        WHERE attrelid = 'app.ai_usage'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`;
      expect(columns.map((c) => c.name)).toEqual([
        "id",
        "mode",
        "role",
        "provider",
        "model",
        "prompt_version",
        "response_version",
        "input_tokens",
        "output_tokens",
        "audio_ms",
        "latency_ms",
        "outcome",
        "cost_usd_micros",
        "at",
      ]);
    });
  });

  it("keep a month spending only more, each crossing set once at the change that crossed it, never deleted", async () => {
    await rolledBack(sql, async (tx) => {
      const open = (sp: TransactionSql, month: string, spent = 0) =>
        sp`INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, created_at, changed_at)
           VALUES (${month}, 1000, ${spent}, ${T0}, ${T0})`;
      expect(await sqlState(tx, (sp) => open(sp, "9990-01"))).toBe("none");
      // A month in UTC's "YYYY-MM", a limit above nothing.
      for (const month of ["9990-13", "9990-1", "999-01", "9990-00"]) {
        expect(await sqlState(tx, (sp) => open(sp, month)), month).toBe(CHECK);
      }
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, created_at, changed_at)
                     VALUES ('9990-02', 0, 0, ${T0}, ${T0})`,
        ),
      ).toBe(CHECK);
      // A spend at or past a threshold is that threshold crossed, and only then.
      expect(await refusedBy(tx, (sp) => open(sp, "9990-03", 500))).toBe("ai_budget_month_crossed_50");
      const spend = (
        sp: TransactionSql,
        terms: { spent: number; at: string; c50?: string; c80?: string; c100?: string },
      ) =>
        sp`UPDATE app.ai_budget_month
           SET spent_usd_micros = ${terms.spent}, changed_at = ${terms.at},
               crossed_50_at = ${terms.c50 ?? null}, crossed_80_at = ${terms.c80 ?? null},
               crossed_100_at = ${terms.c100 ?? null}
           WHERE month = '9990-01'`;
      expect(await refusedBy(tx, (sp) => spend(sp, { spent: 499, at: T1, c50: T1 }))).toBe(
        "ai_budget_month_crossed_50",
      );
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 499, at: T1 }))).toBe("none");
      // A crossing's time is the change that crossed it.
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 500, at: T2, c50: T1 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 500, at: T2, c50: T2 }))).toBe("none");
      // The spend never falls, its time never runs back, and a crossing never moves or goes.
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 499, at: T3 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 600, at: T1, c50: T2 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 600, at: T3, c50: T3 }))).toBe(REFUSED);
      expect(await refusedBy(tx, (sp) => spend(sp, { spent: 800, at: T3, c50: T2 }))).toBe(
        "ai_budget_month_crossed_80",
      );
      expect(await refusedBy(tx, (sp) => spend(sp, { spent: 999, at: T3, c50: T2, c80: T3, c100: T3 }))).toBe(
        "ai_budget_month_crossed_100",
      );
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 1000, at: T3, c50: T2, c80: T3, c100: T3 }))).toBe("none");
      expect(await sqlState(tx, (sp) => spend(sp, { spent: 1200, at: T3, c50: T2, c80: T3, c100: T3 }))).toBe("none");
      // Its month, its limit and its opening stay.
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.ai_budget_month SET limit_usd_micros = 2000 WHERE month = '9990-01'`,
        (sp: TransactionSql) => sp`UPDATE app.ai_budget_month SET month = '9990-04' WHERE month = '9990-01'`,
        (sp: TransactionSql) => sp`UPDATE app.ai_budget_month SET created_at = ${T1} WHERE month = '9990-01'`,
      ]) {
        expect(await sqlState(tx, change)).toBe(REFUSED);
      }
      // The crossings in their order, none before the month opened.
      const planted = (sp: TransactionSql, c50: string, c80: string, c100: string) =>
        sp`INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, crossed_50_at, crossed_80_at,
                                            crossed_100_at, created_at, changed_at)
           VALUES ('9990-05', 1000, 1000, ${c50}, ${c80}, ${c100}, ${T0}, ${T3})`;
      expect(await refusedBy(tx, (sp) => planted(sp, T2, T1, T3))).toBe("ai_budget_month_in_order");
      expect(await refusedBy(tx, (sp) => planted(sp, T1, T3, T2))).toBe("ai_budget_month_in_order");
      expect(await sqlState(tx, (sp) => planted(sp, "9990-01-01T00:00:00Z", T1, T2))).toBe(CHECK);
      // None after the month's last change.
      expect(await refusedBy(tx, (sp) => planted(sp, T1, T2, "9990-01-02T12:00:00Z"))).toBe(
        "ai_budget_month_crossed_by_change",
      );
      expect(await sqlState(tx, (sp) => planted(sp, T1, T2, T3))).toBe("none");
      // Never deleted or truncated.
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.ai_budget_month WHERE month = '9990-01'`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.ai_budget_month`)).toBe(REFUSED);
    });
  });
});
