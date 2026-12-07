// The migration runner (services/api/src/db/migrate.ts; T15, T59): files in order, each once, never
// changed once applied, and none that would leave the schema app open, or end its own transaction.
import { copyFile, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, pendingMigrations, readMigrations } from "@monbro/api";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, MIGRATIONS } from "../database.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

/** A directory holding the repository's migrations and `extra`, file name to text. */
async function withExtra(extra: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "monbro-migrations-"));
  for (const name of await readdir(MIGRATIONS)) await copyFile(join(MIGRATIONS, name), join(dir, name));
  for (const [name, text] of Object.entries(extra)) await writeFile(join(dir, name), text);
  return dir;
}

async function applied(): Promise<number> {
  const [row] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.schema_migrations`;
  return row?.n ?? -1;
}

describe("the migrations", () => {
  it("are numbered from 0001 with no gap, and all applied", async () => {
    const files = await readMigrations(MIGRATIONS);
    expect(files.map((f) => f.version)).toEqual(files.map((_, i) => i + 1));
    expect(files.map((f) => f.name).slice(0, 3)).toEqual(["close_data_api", "shared_rules", "identity_geography"]);
    expect(await migrate(sql, MIGRATIONS)).toEqual([]);
    expect(await applied()).toBe(files.length);
  });

  it("refuse an applied file that changed, or that's gone (T59)", async () => {
    const files = await readMigrations(MIGRATIONS);
    const rows = files.map(({ version, name, sha256 }) => ({ version, name, sha256 }));
    expect(() => pendingMigrations(files, rows)).not.toThrow();
    const changed = rows.map((row, i) => (i === 1 ? { ...row, sha256: "0".repeat(64) } : row));
    expect(() => pendingMigrations(files, changed)).toThrow(/has changed since it was applied/u);
    expect(() => pendingMigrations(files.slice(0, 1), rows)).toThrow(/no such file/u);
  });

  it("refuse a directory with a gap, a repeat or another file", async () => {
    await expect(readMigrations(await withExtra({ "0005_late.sql": "SELECT 1;" }))).rejects.toThrow(
      /expected migration 0004/u,
    );
    await expect(readMigrations(await withExtra({ "notes.txt": "x" }))).rejects.toThrow(/isn't a migration/u);
  });

  it("keep nothing of a file that would open the schema app (T15)", async () => {
    const before = await applied();
    const cases: Record<string, RegExp> = {
      "GRANT SELECT ON app.locality TO anon;": /grants SELECT to anon/u,
      "CREATE TABLE app.open_table (id int);": /has no row-level security/u,
      "CREATE TABLE app.p (id int); ALTER TABLE app.p ENABLE ROW LEVEL SECURITY; CREATE POLICY everyone ON app.p USING (true);":
        /has the policy everyone/u,
      "GRANT USAGE ON SCHEMA app TO authenticated;": /the schema app grants USAGE to authenticated/u,
      "ALTER DEFAULT PRIVILEGES FOR ROLE monbro_app IN SCHEMA app GRANT SELECT ON TABLES TO service_role;":
        /default privileges/u,
    };
    for (const [text, problem] of Object.entries(cases)) {
      const dir = await withExtra({ [`${String(before + 1).padStart(4, "0")}_opens.sql`]: text });
      await expect(migrate(sql, dir), text).rejects.toThrow(problem);
      expect(await applied()).toBe(before);
    }
    const [grant] = await sql<
      { any: boolean }[]
    >`SELECT pg_catalog.has_table_privilege('anon', 'app.locality', 'SELECT') AS any`;
    expect(grant?.any).toBe(false);
    const [table] = await sql<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM pg_catalog.pg_class WHERE relname IN ('open_table', 'p')`;
    expect(table?.n).toBe(0);
  });

  it("refuse a file that ends or splits its own transaction, and keep nothing of it", async () => {
    const before = await applied();
    for (const text of ["CREATE TABLE app.half (id int); COMMIT;", "SAVEPOINT s;", "ROLLBACK;"]) {
      const dir = await withExtra({ [`${String(before + 1).padStart(4, "0")}_splits.sql`]: text });
      await expect(migrate(sql, dir), text).rejects.toThrow(/begins, ends or splits its transaction/u);
      expect(await applied()).toBe(before);
    }
  });

  it("run only as monbro_app, the schema's owner", async () => {
    const [who] = await sql<{ me: string }[]>`SELECT current_user AS me`;
    expect(who?.me).toBe("monbro_app");
  });
});
