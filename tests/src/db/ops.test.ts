// The `ops` scripts' database halves against Postgres, as `ci` makes it (tools/ops; docs/plans/
// stage-0-ops.md section 3; ADR-011, ADR-012; T3, T13, T15): the bootstrap with a SCRAM verifier, the
// dev clock, the seeds, the probe's database layer, and `migrate` through the scripts' own entry.
// Everything that changes the database runs in a transaction rolled back, but the bootstrap, which
// sets monbro_app's password again to ci's own.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareClock } from "@monbro/api";
import { readFileSync } from "node:fs";
import {
  applySeed,
  databaseChecks,
  devClock,
  LONGEST_OFFSET_DAYS,
  readSeeds,
  runBootstrap,
  runScript,
  seed,
  spawnProcess,
  VECTOR_VERSION,
  type DatabaseReport,
} from "@monbro/ops";
import postgres, { type TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import {
  adminUrl,
  appSql,
  BOOTSTRAP_SQL,
  databaseUrl,
  DEV_CLOCK_SQL,
  rolledBack,
  ROOT,
  toolchain,
} from "../database.ts";

const sql = appSql(2);
const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
afterAll(async () => {
  await sql.end({ timeout: 5 });
  await admin.end({ timeout: 5 });
});

const MAKE_SQL = readFileSync(DEV_CLOCK_SQL, "utf8");
const HOUR_US = 3_600_000_000n;
const DAY_US = 24n * HOUR_US;

/** psql's environment for ci's admin URL, acting as `postgres`, which isn't a superuser (ADR-020). */
function localPgEnv(): Record<string, string> {
  const url = new URL(adminUrl());
  return {
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.slice(1),
    PGSSLMODE: "disable",
    PGOPTIONS: "-c role=postgres",
  };
}

const appPassword = () => decodeURIComponent(new URL(databaseUrl()).password);

describe("the bootstrap, as ops runs it", () => {
  it("sets monbro_app's password as a SCRAM verifier, and monbro_app signs in with the password", async () => {
    await runBootstrap({ pgEnv: localPgEnv(), password: appPassword(), file: BOOTSTRAP_SQL, spawn: spawnProcess });
    const [stored] = await admin<{ secret: string }[]>`
      SELECT rolpassword AS secret FROM pg_catalog.pg_authid WHERE rolname = 'monbro_app'`;
    expect(stored?.secret).toMatch(/^SCRAM-SHA-256\$4096:/u);
    const fresh = appSql(1);
    try {
      const [me] = await fresh<{ me: string }[]>`SELECT current_user AS me`;
      expect(me?.me).toBe("monbro_app");
    } finally {
      await fresh.end({ timeout: 5 });
    }
  });

  it("fails when an API role belongs to monbro_app, leaving monbro_app's password as it was", async () => {
    const storedPassword = async () =>
      (
        await admin<{ secret: string }[]>`
          SELECT rolpassword AS secret FROM pg_catalog.pg_authid WHERE rolname = 'monbro_app'`
      )[0]?.secret;
    const before = await storedPassword();
    expect(before).toMatch(/^SCRAM-SHA-256\$4096:/u);
    // Another password than the one stored, so a run that set it before failing would show.
    const another = "another-password-for-this-test-only";
    await admin`GRANT monbro_app TO anon`;
    try {
      let message = "";
      try {
        await runBootstrap({ pgEnv: localPgEnv(), password: another, file: BOOTSTRAP_SQL, spawn: spawnProcess });
      } catch (error) {
        message = error instanceof Error ? error.message : "";
      }
      expect(message).toMatch(/^bootstrap: psql failed \(exit 3\)/u);
      expect(message).toMatch(/may not belong to monbro_app \(T15\)/u);
      expect(message).not.toContain(another);
      expect(await storedPassword()).toBe(before);
    } finally {
      await admin`REVOKE monbro_app FROM anon`;
    }
  });
});

/**
 * Empties every table of app but the ledger, inside `tx`, as a fresh `dev` is before anything runs.
 * Studio's history and audit trail refuse a truncate (db/migrations/0005), so their triggers are
 * set aside for it, in this transaction alone, which the test rolls back with everything else.
 */
async function emptied(tx: TransactionSql): Promise<void> {
  const tables = await tx<{ name: string }[]>`
    SELECT c.relname AS name FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND c.relname <> 'schema_migrations'`;
  const kept = await tx<{ name: string; trigger: string }[]>`
    SELECT c.relname AS name, t.tgname AS trigger FROM pg_catalog.pg_trigger t
      JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND NOT t.tgisinternal AND t.tgname LIKE '%\\_no\\_truncate'`;
  for (const { name, trigger } of kept) await tx.unsafe(`ALTER TABLE app."${name}" DISABLE TRIGGER "${trigger}"`);
  await tx.unsafe(`TRUNCATE ${tables.map((t) => `app."${t.name}"`).join(", ")} CASCADE`);
}

async function postgresNow(tx: TransactionSql): Promise<bigint> {
  const [row] = await tx<{ us: string }[]>`
    SELECT (extract(epoch FROM pg_catalog.clock_timestamp()) * 1000000)::int8::text AS us`;
  return BigInt(row?.us ?? "");
}

describe("the dev clock, as ops makes and moves it", () => {
  it("makes app.dev_clock at no offset on an empty database, and the API's dev clock then starts", async () => {
    await rolledBack(sql, async (tx) => {
      await emptied(tx);
      const report = await devClock(tx, { makeSql: MAKE_SQL });
      expect(report.made).toBe(true);
      expect(report.offset).toBe(0n);
      await expect(prepareClock("dev", tx)).resolves.toBeDefined();
      expect((await devClock(tx, { makeSql: MAKE_SQL })).made).toBe(false);
    });
  });

  it("moves it forward to an instant, to the microsecond, and never back (T3)", async () => {
    await rolledBack(sql, async (tx) => {
      await emptied(tx);
      await devClock(tx, { makeSql: MAKE_SQL });
      const target = (await postgresNow(tx)) + HOUR_US;
      const moved = await devClock(tx, { makeSql: MAKE_SQL, to: target });
      expect(moved.made).toBe(false);
      // The offset is the target less Postgres's clock as the move read it, a moment after `target` was set.
      expect(moved.offset).toBeLessThanOrEqual(HOUR_US);
      expect(moved.offset).toBeGreaterThan(HOUR_US - 5_000_000n);
      await expect(devClock(tx, { makeSql: MAKE_SQL, to: target - HOUR_US })).rejects.toThrow(
        /only moves forward \(T3\)/u,
      );
      await expect(
        devClock(tx, { makeSql: MAKE_SQL, to: (await postgresNow(tx)) + BigInt(LONGEST_OFFSET_DAYS + 1) * DAY_US }),
      ).rejects.toThrow(/is the year right\?/u);
    });
  });

  it("isn't made again on a database that holds rows: a new one would be the clock moved back (T3)", async () => {
    await rolledBack(sql, async (tx) => {
      await emptied(tx);
      await tx`
        INSERT INTO app.sign_in_limit (limit_key, window_started_at, codes, wrong_tries, last_code_at)
        VALUES ('phone:+22670009999', '-infinity', 0, 0, NULL)`;
      await expect(devClock(tx, { makeSql: MAKE_SQL })).rejects.toThrow(
        /app\.dev_clock is missing and sign_in_limit hold rows, so it isn't made again/u,
      );
    });
  });
});

describe("the seeds", () => {
  const sign = (key: string) =>
    `INSERT INTO app.sign_in_limit (limit_key, window_started_at, codes, wrong_tries, last_code_at) VALUES ('phone:${key}', '-infinity', 0, 0, NULL);`;

  it("runs a seed in its transaction, with every name written with its schema", async () => {
    await rolledBack(sql, async (tx) => {
      await applySeed(tx, { name: "limits.sql", text: sign("+22670009998") });
      const [row] = await tx<
        { n: number }[]
      >`SELECT count(*)::int AS n FROM app.sign_in_limit WHERE limit_key = 'phone:+22670009998'`;
      expect(row?.n).toBe(1);
    });
  });

  it.each([
    ["ends its transaction", "COMMIT;", /begins, ends or splits its transaction/u],
    ["opens the schema", "GRANT SELECT ON app.sign_in_limit TO anon;", /would leave the schema app open \(T15\)/u],
    ["names a table without its schema", "INSERT INTO sign_in_limit VALUES ('x');", /failed: SQLSTATE 42P01/u],
  ])("refuses a seed that %s, and keeps nothing of it", async (_, text, why) => {
    await rolledBack(sql, async (tx) => {
      await expect(tx.savepoint((sp) => applySeed(sp, { name: "bad.sql", text }))).rejects.toThrow(why);
    });
  });

  it("names a failed seed by the database's code, never a row's values (T13)", async () => {
    await rolledBack(sql, async (tx) => {
      let message = "";
      try {
        await tx.savepoint((sp) =>
          applySeed(sp, { name: "twice.sql", text: sign("+22670009997") + sign("+22670009997") }),
        );
      } catch (error) {
        message = error instanceof Error ? error.message : "";
      }
      expect(message).toBe(
        "seed: twice.sql failed: SQLSTATE 23505, constraint sign_in_limit_pkey, schema app, table sign_in_limit",
      );
    });
  });

  it("reads the folder by name, and says when it holds none", async () => {
    const dir = await mkdtemp(join(tmpdir(), "monbro-seed-"));
    try {
      expect(await readSeeds(join(dir, "missing"))).toEqual([]);
      const said: string[] = [];
      expect(await seed(sql, dir, (line) => said.push(line))).toEqual([]);
      expect(said).toEqual(["seed: db/seed holds no seed yet"]);
      await writeFile(join(dir, "Bad Name.sql"), "SELECT 1;");
      await expect(readSeeds(dir)).rejects.toThrow(/Bad Name\.sql isn't a seed/u);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("the probe's database layer, as monbro_app reads Supabase's catalog", () => {
  /** Runs `body` as monbro_app in an admin transaction rolled back, with Storage's tables as Supabase makes them. */
  async function onSupabase(plant: (tx: TransactionSql) => Promise<void>, storage = true): Promise<DatabaseReport> {
    return rolledBack(admin, async (tx) => {
      if (storage) {
        await tx.unsafe(`
          CREATE SCHEMA storage;
          CREATE TABLE storage.buckets (id text PRIMARY KEY);
          CREATE TABLE storage.objects (id uuid PRIMARY KEY);
          ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
          ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;`);
      }
      await plant(tx);
      await tx`SET LOCAL ROLE monbro_app`;
      return databaseChecks(tx);
    });
  }

  const failures = (report: DatabaseReport) =>
    report.checks.filter((check) => !check.ok).map((check) => [check.name.replace(/^database: /u, ""), check.note]);

  it("passes on the closed schema, and lists app's tables for REST", async () => {
    const report = await onSupabase(() => Promise.resolve());
    expect(failures(report)).toEqual([]);
    expect(report.checks).toHaveLength(7);
    expect(report.tables).toEqual(expect.arrayContaining(["app_user", "session", "sign_in_limit", "user_phone"]));
  });

  it.each([
    [
      "a grant to anon",
      (tx: TransactionSql) => tx`GRANT SELECT ON app.app_user TO anon`.then(() => undefined),
      "nothing in app is open to anon, authenticated, service_role or PUBLIC",
      /anon/u,
    ],
    [
      "monbro_app given to an API role",
      (tx: TransactionSql) => tx`GRANT monbro_app TO authenticated`.then(() => undefined),
      "none of anon, authenticated, service_role and authenticator belongs to monbro_app",
      /^authenticated can act as it$/u,
    ],
    [
      "a schema list of authenticator's own",
      (tx: TransactionSql) =>
        tx
          .unsafe("CREATE ROLE authenticator NOLOGIN; ALTER ROLE authenticator SET pgrst.db_schemas = 'public, app'")
          .then(() => undefined),
      "the role the Data API connects as has no setting of its own that exposes a schema",
      /^authenticator's own setting exposes 2 schemas$/u,
    ],
    [
      "a policy on Storage's objects",
      (tx: TransactionSql) => tx`CREATE POLICY open ON storage.objects FOR SELECT USING (true)`.then(() => undefined),
      "Storage's buckets and objects have row-level security and no policy",
      /^storage\.objects has 1 policy$/u,
    ],
    [
      "Storage's buckets left open",
      (tx: TransactionSql) => tx`ALTER TABLE storage.buckets DISABLE ROW LEVEL SECURITY`.then(() => undefined),
      "Storage's buckets and objects have row-level security and no policy",
      /^storage\.buckets has no row-level security$/u,
    ],
    [
      "vector's schema open to monbro_app",
      (tx: TransactionSql) => tx`GRANT CREATE ON SCHEMA extensions TO monbro_app`.then(() => undefined),
      `vector ${VECTOR_VERSION} is installed in extensions, a superuser's, monbro_app using it alone`,
      /^monbro_app may create in its schema$/u,
    ],
    [
      "something of monbro_app's in vector's schema",
      (tx: TransactionSql) =>
        tx
          .unsafe(
            `GRANT CREATE ON SCHEMA extensions TO monbro_app; SET LOCAL ROLE monbro_app;
             CREATE FUNCTION extensions.left_here() RETURNS int LANGUAGE sql AS 'SELECT 1';
             RESET ROLE; REVOKE CREATE ON SCHEMA extensions FROM monbro_app`,
          )
          .then(() => undefined),
      `vector ${VECTOR_VERSION} is installed in extensions, a superuser's, monbro_app using it alone`,
      /^monbro_app owns 1 object in its schema$/u,
    ],
  ])("fails on %s, and says which", async (label, plant, check, note) => {
    const report = await onSupabase(plant);
    const failed = failures(report);
    const named = failed.find(([name]) => name === check);
    expect(named?.[1]).toMatch(note);
    // monbro_app given to a role hands it every privilege on app, and a routine of monbro_app's outside app is
    // held by app's owner there: the closed check sees both too.
    const alsoClosed = check.startsWith("none of") || label === "something of monbro_app's in vector's schema";
    expect(failed.length).toBe(alsoClosed ? 2 : 1);
  });

  it("reads the Postgres and vector versions as a reading, in the probe's own transaction, installing nothing (ADR-048)", async () => {
    const extensions = (tx: TransactionSql) =>
      tx<{ name: string }[]>`SELECT extname AS name FROM pg_catalog.pg_extension ORDER BY extname`;
    const { report, before, after } = await rolledBack(admin, async (tx) => {
      const held = await extensions(tx);
      await tx`SET LOCAL ROLE monbro_app`;
      const read = await databaseChecks(tx);
      await tx`RESET ROLE`;
      return { report: read, before: held, after: await extensions(tx) };
    });
    expect(after).toEqual(before);
    const reading = report.checks.find((check) => check.reading === true);
    expect(reading?.name).toBe(
      "reading: the Postgres and vector versions the project offers, for ci's image (ADR-048)",
    );
    expect(reading?.ok).toBe(true);
    // ci's Postgres offers vector since slice 3a, at tools/ci/toolchain.py's version, which db-bootstrap
    // installs in `extensions` as the admin, a superuser, as supautils makes it on Supabase.
    const { postgresMajor, vectorVersion } = toolchain();
    // The version the probe's check asks of a project is the one ci's image holds.
    expect(VECTOR_VERSION).toBe(vectorVersion);
    expect(reading?.note).toBe(
      `Postgres ${String(postgresMajor)}; vector ${vectorVersion} offered, ${vectorVersion} installed in extensions, owned by supabase_admin, a superuser`,
    );
  });

  it("fails where Storage isn't there, which no Supabase project is without", async () => {
    const report = await onSupabase(() => Promise.resolve(), false);
    expect(failures(report)).toEqual([
      [
        "Storage's buckets and objects have row-level security and no policy",
        "storage.buckets isn't there; storage.objects isn't there",
      ],
    ]);
  });
});

describe("migrate, through the scripts' entry", () => {
  it("connects with the app's URL it built from the admin URL, and finds nothing to apply", async () => {
    const ref = "abcdefghijklmnopqrst";
    const host = "aws-1-eu-west-3.pooler.supabase.com";
    const asked: string[] = [];
    const said: string[] = [];
    await runScript("migrate", {
      env: {
        DATABASE_ADMIN_URL: `postgresql://postgres.${ref}:not-used@${host}:5432/postgres`,
        DATABASE_APP_PASSWORD: "abcdef-ghijkl-mnopqr",
        SUPABASE_PROJECT_REF: ref,
      },
      args: [],
      repo: ROOT,
      spawn: spawnProcess,
      fetch,
      // The pooler isn't here: the link it was asked for is checked, and ci's Postgres stands in.
      connect: (url) => {
        asked.push(url);
        return appSql(1);
      },
      random: () => Buffer.alloc(0),
      say: (line) => said.push(line),
      hold: () => undefined,
    });
    expect(asked).toEqual([`postgresql://monbro_app.${ref}:abcdef-ghijkl-mnopqr@${host}:5432/postgres`]);
    expect(said).toEqual(["migrate: nothing to apply"]);
  });
});
