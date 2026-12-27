// The migration runner (services/api/src/db/migrate.ts; T15, T59): files in order, each once, never
// changed once applied, and none that would leave the schema app open, or end its own transaction.
// Some tests commit a file on purpose and take it away again, so the database tests run one file at
// a time (vitest.db.config.ts).
import { copyFile, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, pendingMigrations, readMigrations } from "@monbro/api";
import postgres, { type TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { adminUrl, appSql, MIGRATIONS } from "../database.ts";

const sql = appSql(2);
/** The others who use the database while the runner works. */
const others = appSql(2);
afterAll(() => Promise.all([sql.end({ timeout: 5 }), others.end({ timeout: 5 })]));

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
    const files = (await readdir(MIGRATIONS)).sort();
    const last = files.at(-1) ?? "";
    const number = (n: number) => String(n).padStart(4, "0");
    await expect(
      readMigrations(await withExtra({ [`${number(files.length + 2)}_late.sql`]: "SELECT 1;" })),
    ).rejects.toThrow(new RegExp(`expected migration ${number(files.length + 1)}`, "u"));
    // Two files of the last number: the one that sorts second is the repeat, whichever name it has
    // (0033_account_access.sql sorts before 0033_again.sql, 0032_support_cases.sql after it).
    const again = `${number(files.length)}_again.sql`;
    const repeat = [last, again].sort()[1] ?? again;
    await expect(readMigrations(await withExtra({ [again]: "SELECT 1;" }))).rejects.toThrow(
      new RegExp(
        `expected migration ${number(files.length + 1)}, found ${repeat.replace(".", "\\.")}: number them from 0001 with no gap or repeat`,
        "u",
      ),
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
      "GRANT EXECUTE ON FUNCTION app.refuse_change() TO PUBLIC;": /app\.refuse_change grants EXECUTE to PUBLIC/u,
      "GRANT SELECT (id) ON app.locality TO anon;": /app\.locality\.id grants SELECT to anon/u,
      "GRANT USAGE ON DOMAIN app.id TO PUBLIC;": /the type app\.id grants USAGE to PUBLIC/u,
      "CREATE SEQUENCE app.s; GRANT USAGE ON SEQUENCE app.s TO authenticated;": /app\.s grants USAGE to authenticated/u,
      "ALTER TABLE app.locality FORCE ROW LEVEL SECURITY;": /app\.locality forces row-level security/u,
      "CREATE FUNCTION app.d() RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = '' AS 'SELECT 1';":
        /app\.d runs with its owner's rights/u,
      "CREATE FUNCTION app.n() RETURNS int LANGUAGE sql AS 'SELECT 1';": /app\.n sets no search_path/u,
      "SELECT pg_catalog.lo_from_bytea(0, '\\x00'::bytea);": /holds the large object/u,
      "CREATE FUNCTION app.t() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN RETURN NEW; END $$; CREATE TRIGGER t BEFORE INSERT ON app.schema_migrations FOR EACH ROW EXECUTE FUNCTION app.t();":
        /the ledger app\.schema_migrations has the trigger t/u,
      "CREATE RULE r AS ON INSERT TO app.schema_migrations DO ALSO NOTIFY monbro;":
        /the ledger app\.schema_migrations has the rule r/u,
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

  it("stop when the schema is open after a file's commit, from code that ran at the commit (T15)", async () => {
    // Adapted from Tadayo's tests/src/db/migrations.test.ts (beurni2/tadayo at 9e4fda0, ADR-018): the
    // first deferred trigger defers again, so the second runs at the commit, after the runner's check.
    const before = await applied();
    const name = `${String(before + 1).padStart(4, "0")}_late.sql`;
    const text = `
      CREATE TABLE app.probe_relay (id int);
      ALTER TABLE app.probe_relay ENABLE ROW LEVEL SECURITY;
      CREATE TABLE app.probe_late (id int);
      ALTER TABLE app.probe_late ENABLE ROW LEVEL SECURITY;
      CREATE FUNCTION app.probe_relay() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
      BEGIN
        SET CONSTRAINTS ALL DEFERRED;
        INSERT INTO app.probe_late VALUES (1);
        RETURN NULL;
      END
      $$;
      CREATE FUNCTION app.probe_late() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
      BEGIN
        GRANT SELECT ON app.probe_late TO anon;
        RETURN NULL;
      END
      $$;
      CREATE CONSTRAINT TRIGGER probe_relay AFTER INSERT ON app.probe_relay
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.probe_relay();
      CREATE CONSTRAINT TRIGGER probe_late AFTER INSERT ON app.probe_late
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.probe_late();
      INSERT INTO app.probe_relay VALUES (1);
    `;
    try {
      await expect(migrate(sql, await withExtra({ [name]: text }))).rejects.toThrow(
        /_late\.sql committed, and the schema app was open after its commit \(T15\): app\.probe_late grants SELECT to anon; nothing more is applied/u,
      );
    } finally {
      // It did commit: take it away, as an operator would with a migration of its own.
      await sql.begin(async (tx) => {
        await tx`DROP TABLE IF EXISTS app.probe_relay, app.probe_late`;
        await tx`DROP FUNCTION IF EXISTS app.probe_relay(), app.probe_late()`;
        await tx`DELETE FROM app.schema_migrations WHERE version = ${before + 1}`;
      });
    }
    expect(await applied()).toBe(before);
  });

  it("name a failed file by the database's error code and names, never a value from its rows, at its commit too (T13)", async () => {
    const before = await applied();
    const values = (id: string) =>
      `('${id}', 'Sentinelle +22600000009', 'BF', 'Africa/Ouagadougou', true, now(), now())`;
    const cases: Record<string, RegExp> = {
      [`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at) VALUES ${values("loc_a")}, ${values("loc_b")};`]:
        /_fails\.sql failed: SQLSTATE 23505, constraint locality_name_key, schema app, table locality$/u,
      "CREATE TABLE unqualified (id int);": /_fails\.sql failed: SQLSTATE 3F000/u,
      "SELECT 1 / 0;": /_fails\.sql failed: SQLSTATE 22012/u,
      // A deferred trigger that defers again runs at the commit, after the runner's check, and fails there.
      [`
        CREATE TABLE app.probe_relay (id int);
        ALTER TABLE app.probe_relay ENABLE ROW LEVEL SECURITY;
        CREATE TABLE app.probe_late (id int);
        ALTER TABLE app.probe_late ENABLE ROW LEVEL SECURITY;
        CREATE FUNCTION app.probe_relay() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
        BEGIN
          SET CONSTRAINTS ALL DEFERRED;
          INSERT INTO app.probe_late VALUES (1);
          RETURN NULL;
        END
        $$;
        CREATE FUNCTION app.probe_late() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
        BEGIN
          RAISE EXCEPTION 'Sentinelle +22600000009';
        END
        $$;
        CREATE CONSTRAINT TRIGGER probe_relay AFTER INSERT ON app.probe_relay
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.probe_relay();
        CREATE CONSTRAINT TRIGGER probe_late AFTER INSERT ON app.probe_late
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.probe_late();
        INSERT INTO app.probe_relay VALUES (1);
      `]: /_fails\.sql failed at its commit: SQLSTATE P0001/u,
    };
    for (const [text, want] of Object.entries(cases)) {
      const dir = await withExtra({ [`${String(before + 1).padStart(4, "0")}_fails.sql`]: text });
      const error = await migrate(sql, dir).then(
        () => new Error("applied"),
        (failure: unknown) => failure as Error,
      );
      expect(error.message, text).toMatch(want);
      expect(error.message, text).not.toMatch(/Sentinelle|22600000009/u);
      expect(error.cause, text).toBeUndefined();
      expect(await applied()).toBe(before);
    }
  });

  describe("that finds what it changes in use", () => {
    /** The next migration: it takes the lock of a change to app.locality, and changes nothing. */
    const next = (before: number) => ({
      name: `${String(before + 1).padStart(4, "0")}_waits.sql`,
      text: "ALTER TABLE app.locality ALTER COLUMN name SET NOT NULL;",
    });
    const reading = (tx: TransactionSql) => tx`SELECT 1 FROM app.locality LIMIT 1`;
    /** An advisory lock nothing else takes, for a file to wait at. */
    const KEY = 4_170_228;
    const passing = (tx: TransactionSql) => tx`SELECT pg_catalog.pg_advisory_xact_lock(${KEY})`;
    /** Once a session waits for a lock on app.locality, or for that key. */
    async function waited(at: "locality" | "key" = "locality"): Promise<void> {
      for (let look = 0; look < 250; look += 1) {
        const [row] = await others<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_catalog.pg_locks
          WHERE NOT granted AND CASE WHEN ${at === "key"} THEN locktype = 'advisory' AND objid = ${KEY}
                                     ELSE relation = 'app.locality'::regclass END`;
        if ((row?.n ?? 0) > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error(`migrations: nothing waited at the ${at}`);
    }

    it("gives way, lets those behind it through, and is applied once the first has gone", async () => {
      const before = await applied();
      const { name, text } = next(before);
      const dir = await withExtra({ [name]: text });
      const lines: string[] = [];
      let applying: Promise<unknown> = Promise.resolve();
      try {
        await others.begin(async (first) => {
          await reading(first);
          applying = migrate(sql, dir, (line) => void lines.push(line), {
            after: 300,
            pauses: Array.from({ length: 50 }, () => 200),
          }).then((done) => done.map((file) => file.name));
          await waited();
          // It comes after the migration, and waits behind it: the first goes on reading all the while.
          await others.begin(reading);
          expect(await applied()).toBe(before);
        });
        expect(await applying).toEqual(["waits"]);
      } finally {
        await applying.catch(() => undefined);
        await sql`DELETE FROM app.schema_migrations WHERE version = ${before + 1}`;
      }
      expect(lines.at(0)).toBe(
        `migrate: ${name} failed: SQLSTATE 55P03: what it changes is in use, so it gave way; it tries again in 0.2 s`,
      );
      expect(lines.at(-1)).toBe(`migrate: applied ${name}`);
      expect(await applied()).toBe(before);
    });

    it("gives way in a deadlock with others too, when it's the one Postgres stops", async () => {
      const before = await applied();
      const name = `${String(before + 1).padStart(4, "0")}_two.sql`;
      // It changes one table, waits until the test lets it, then changes another.
      const dir = await withExtra({
        [name]: `${next(before).text} SELECT pg_catalog.pg_advisory_xact_lock(${String(KEY)});
          ALTER TABLE app.zone ALTER COLUMN name SET NOT NULL;`,
      });
      const lines: string[] = [];
      let applying: Promise<unknown> = Promise.resolve();
      const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
      try {
        await admin.begin(async (first) => {
          // Postgres stops whoever looks for the deadlock first, a second into its wait: never this one, which an
          // admin alone can tell so.
          await first`SET LOCAL deadlock_timeout = '60s'`;
          await first`SELECT 1 FROM app.zone LIMIT 1`;
          let behind: Promise<unknown> = Promise.resolve();
          await others.begin(async (holder) => {
            await passing(holder);
            applying = migrate(sql, dir, (line) => void lines.push(line), { after: 30_000, pauses: [100] }).then(
              (done) => done.map((file) => file.name),
            );
            await waited("key");
            behind = reading(first).execute();
            await waited();
          });
          // Let through, the file waits for a table the first reads, which waits for the one it changed.
          await behind;
        });
        expect(await applying).toEqual(["two"]);
      } finally {
        await applying.catch(() => undefined);
        await admin.end({ timeout: 5 });
        await sql`DELETE FROM app.schema_migrations WHERE version = ${before + 1}`;
      }
      expect(lines).toEqual([
        `migrate: ${name} failed: SQLSTATE 40P01: what it changes is in use, so it gave way; it tries again in 0.1 s`,
        `migrate: applied ${name}`,
      ]);
      expect(await applied()).toBe(before);
    });

    it("stops after its last try, with nothing of it kept", async () => {
      const before = await applied();
      const { name, text } = next(before);
      const dir = await withExtra({ [name]: `CREATE TABLE app.half (id int); ${text}` });
      await others.begin(async (first) => {
        await reading(first);
        await expect(migrate(sql, dir, undefined, { after: 100, pauses: [50] })).rejects.toThrow(
          `migrate: ${name} failed: SQLSTATE 55P03: what it changes is in use, after 2 tries; nothing of it is kept: run it again`,
        );
      });
      expect(await applied()).toBe(before);
      const [half] = await sql<{ made: boolean }[]>`SELECT pg_catalog.to_regclass('app.half') IS NOT NULL AS made`;
      expect(half?.made).toBe(false);
    });
  });

  it("run only as monbro_app, the schema's owner", async () => {
    const [who] = await sql<{ me: string }[]>`SELECT current_user AS me`;
    expect(who?.me).toBe("monbro_app");
  });
});
