// An account's counted reads hold the shapes db/migrations/0022_read_limits.sql gives them, whatever the
// API sends (docs/plans/stage-2-read-limits.md section 2; T1, T59, T73): one row per account and scope,
// a scope the table knows, a count never below zero, a window that starts at `-infinity` until the first
// read, and nothing about what was asked. Row-level security is on, as on every `app` table
// (closed.test.ts). Each test writes its own rows, with random ids, in a transaction that is rolled back.
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const CHECK = "23514";
const FOREIGN = "23503";
const UNIQUE = "23505";

describe("app.read_limit", () => {
  it("keeps one row per account and scope, its window and its count", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = randomId("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
               VALUES (${usr}, 'catalog_counts', '-infinity', 0)`;
      await tx`UPDATE app.read_limit SET window_started_at = ${AT}, reads = 60 WHERE user_id = ${usr}`;
      const [row] = await tx<{ reads: number }[]>`SELECT reads FROM app.read_limit WHERE user_id = ${usr}`;
      expect(row?.reads).toBe(60);
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
                     VALUES (${usr}, 'catalog_counts', ${AT}, 1)`,
        ),
      ).toBe(UNIQUE);
    });
  });

  it("refuses a scope it doesn't know, a count below zero and an account that isn't there", async () => {
    await rolledBack(sql, async (tx) => {
      const usr = randomId("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
      const insert = (user: string, scope: string, reads: number) => (sp: typeof tx) =>
        sp`INSERT INTO app.read_limit (user_id, scope, window_started_at, reads) VALUES (${user}, ${scope}, ${AT}, ${reads})`;
      expect(await sqlState(tx, insert(usr, "catalog_search", 1))).toBe(CHECK);
      expect(await sqlState(tx, insert(usr, "catalog_counts", -1))).toBe(CHECK);
      expect(await sqlState(tx, insert(randomId("usr"), "catalog_counts", 1))).toBe(FOREIGN);
    });
  });

  it("holds no column naming what was asked: entries, zones or counts", async () => {
    const columns = await sql<{ name: string }[]>`
      SELECT column_name AS name FROM information_schema.columns
      WHERE table_schema = 'app' AND table_name = 'read_limit' ORDER BY ordinal_position`;
    expect(columns.map((column) => column.name)).toEqual(["user_id", "scope", "window_started_at", "reads"]);
  });
});
