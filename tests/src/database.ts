// The tests' database (ADR-020; docs/plans/stage-0-schema.md, "Tests first"). Every test connects
// as `monbro_app` through DATABASE_URL, as the API does. DATABASE_ADMIN_URL, the superuser that
// tools/ci/ci_steps.py also gives, is only for setting up the test database and planting what only
// an admin can: running db/bootstrap.sql again as `postgres`, as `ops` does on `dev`
// (bootstrap.test.ts), and granting monbro_app to an API role in a transaction rolled back, for the
// runner's check to find (closed.test.ts). Both take on `postgres`, which isn't a superuser, so no
// test proves a rule with a superuser's power.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres, { type Sql, type TransactionSql } from "postgres";

export const ROOT = join(import.meta.dirname, "..", "..");
export const MIGRATIONS = join(ROOT, "db", "migrations");
export const DEV_CLOCK_SQL = join(ROOT, "db", "dev", "dev_clock.sql");
export const SIMULATED_PARTNER_SQL = join(ROOT, "db", "dev", "simulated_partner.sql");
export const SIMULATED_PAGES_SQL = join(ROOT, "db", "dev", "simulated_pages.sql");
export const BOOTSTRAP_SQL = join(ROOT, "db", "bootstrap.sql");

/** tools/ci/toolchain.py's pins, read from the file, so the tests and ci's image never disagree. */
export function toolchain(): { readonly postgresMajor: number; readonly vectorVersion: string } {
  const file = readFileSync(join(ROOT, "tools", "ci", "toolchain.py"), "utf8");
  const major = /^POSTGRES_MAJOR = (\d+)$/mu.exec(file)?.[1];
  const vector = /^VECTOR_VERSION = "(\d+\.\d+\.\d+)"$/mu.exec(file)?.[1];
  if (major === undefined || vector === undefined) throw new Error("tests: tools/ci/toolchain.py's pins aren't read");
  return { postgresMajor: Number(major), vectorVersion: vector };
}

/**
 * What a Supabase database holds before db/bootstrap.sql runs, as tools/ci/ci_steps.py's `VECTOR_SQL`
 * makes it as the admin for the test database: the schema `extensions`, `postgres`'s, and `vector` in
 * it. For a database a test makes of its own (upgrade.test.ts).
 */
export function supabaseExtensionsSql(): string {
  return [
    "CREATE SCHEMA extensions AUTHORIZATION postgres;",
    "GRANT USAGE ON SCHEMA extensions TO postgres, anon, authenticated, service_role;",
    `CREATE EXTENSION vector WITH SCHEMA extensions VERSION '${toolchain().vectorVersion}';`,
  ].join("\n");
}

export function databaseUrl(): string {
  const url = process.env["DATABASE_URL"];
  if (!url) throw new Error("tests: DATABASE_URL is missing (tools/ci/ci_steps.py database_env)");
  return url;
}

export function adminUrl(): string {
  const url = process.env["DATABASE_ADMIN_URL"];
  if (!url) throw new Error("tests: DATABASE_ADMIN_URL is missing (tools/ci/ci_steps.py database_env)");
  return url;
}

/**
 * A pool as `monbro_app`, READ COMMITTED and compiling nothing, as the API's (services/api/src/db/connection.ts), with
 * a test's own `settings`.
 */
export function appSql(max = 4, settings: Readonly<Record<string, string>> = {}): Sql {
  return postgres(databaseUrl(), {
    max,
    onnotice: () => undefined,
    connection: { default_transaction_isolation: "read committed", jit: "off", ...settings },
  });
}

class Rollback extends Error {}

/** Runs `body` in a transaction that is always rolled back, and returns what it returned. */
export async function rolledBack<T>(sql: Sql, body: (tx: TransactionSql) => Promise<T>): Promise<T> {
  let result: T | undefined;
  try {
    await sql.begin(async (tx) => {
      result = await body(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
  return result as T;
}

/**
 * `tx` as a pool, for code that opens transactions of its own: each is a savepoint of `tx`, so everything it
 * commits is rolled back with `tx`. A read-only one is rolled back at its end: it has nothing to keep, and
 * postgres.js never releases a savepoint, so what came after would still be inside it, read-only.
 */
export function asPool(tx: TransactionSql): Sql {
  const begin = async (...given: unknown[]) => {
    const body = given.at(-1) as (sp: TransactionSql) => Promise<unknown>;
    if (given[0] !== "read only") return tx.savepoint(body);
    let result: unknown;
    try {
      await tx.savepoint(async (sp) => {
        await sp`SET TRANSACTION READ ONLY`;
        result = await body(sp);
        throw new Rollback();
      });
    } catch (error) {
      if (!(error instanceof Rollback)) throw error;
    }
    return result;
  };
  return new Proxy(tx, {
    get: (target, name): unknown => (name === "begin" ? begin : Reflect.get(target, name)),
  }) as unknown as Sql;
}

/** The SQLSTATE of what `run` throws, or "none" if it doesn't, inside a savepoint so the transaction goes on. */
export async function sqlState(tx: TransactionSql, run: (sp: TransactionSql) => Promise<unknown>): Promise<string> {
  try {
    await tx.savepoint(async (sp) => {
      await run(sp);
    });
    return "none";
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : `not a database error: ${String(error)}`;
  }
}

/**
 * Runs `first`, then `second` on another connection, and commits `first` once `second` waits for it; what `second`
 * then came to: its error, or "done". It fails if `second` never waits, so a lock that's gone is seen.
 */
export async function onceWaiting(
  sql: Sql,
  first: (tx: TransactionSql) => Promise<unknown>,
  second: (tx: TransactionSql) => Promise<unknown>,
): Promise<unknown> {
  let waited: Promise<unknown> = Promise.resolve("not started");
  await sql.begin(async (tx) => {
    await first(tx);
    const [own] = await tx<[{ pid: number }]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    waited = sql.begin(second).then(
      () => "done",
      (error: unknown) => error,
    );
    for (let look = 0; ; look += 1) {
      const [row] = await sql<[{ n: number }]>`
        SELECT count(*)::int AS n FROM pg_catalog.pg_stat_activity
        WHERE ${own.pid} = ANY (pg_catalog.pg_blocking_pids(pid))`;
      if (row.n > 0) return;
      if (look === 250) throw new Error("the second never waited for the first");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });
  return waited;
}
