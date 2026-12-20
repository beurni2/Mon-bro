// db/bootstrap.sql (ADR-012, ADR-020; T15): the role and the schema it makes, and that it runs again.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { adminUrl, appSql, BOOTSTRAP_SQL, databaseUrl, toolchain } from "../database.ts";

const sql = appSql(1);
afterAll(() => sql.end({ timeout: 5 }));

/**
 * Runs db/bootstrap.sql again as `postgres`, as ops runs it on dev. The admin URL only takes on
 * `postgres`, which isn't a superuser (ADR-020): the file runs with exactly the privileges it has
 * on Supabase.
 */
function bootstrapAsPostgres(password = decodeURIComponent(new URL(databaseUrl()).password)): string {
  return execFileSync(
    "psql",
    [
      adminUrl(),
      "-X",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      `app_password=${password}`,
      "-c",
      "SET ROLE postgres",
      "-f",
      BOOTSTRAP_SQL,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
}

/** The bootstrap's failure, run with another password: its message, or "" if it didn't fail. */
function failedBootstrap(): string {
  try {
    bootstrapAsPostgres("another-password-the-rollback-keeps-out");
    return "";
  } catch (error) {
    return String((error as { stderr?: unknown }).stderr);
  }
}

/** Whether monbro_app still signs in with ci's password, on a connection of its own. */
async function signsIn(): Promise<boolean> {
  const fresh = appSql(1);
  try {
    const [me] = await fresh<{ me: string }[]>`SELECT current_user AS me`;
    return me?.me === "monbro_app";
  } finally {
    await fresh.end({ timeout: 5 });
  }
}

describe("the bootstrap", () => {
  it("makes monbro_app a role that logs in and holds nothing else, a member of no role", async () => {
    const [role] = await sql<
      {
        rolsuper: boolean;
        rolbypassrls: boolean;
        rolcreaterole: boolean;
        rolcreatedb: boolean;
        rolreplication: boolean;
        rolcanlogin: boolean;
        memberships: number;
      }[]
    >`
      SELECT r.rolsuper, r.rolbypassrls, r.rolcreaterole, r.rolcreatedb, r.rolreplication, r.rolcanlogin,
             (SELECT count(*)::int FROM pg_catalog.pg_auth_members m WHERE m.member = r.oid) AS memberships
        FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`;
    expect(role).toEqual({
      rolsuper: false,
      rolbypassrls: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolreplication: false,
      rolcanlogin: true,
      memberships: 0,
    });
    const [me] = await sql<{ me: string }[]>`SELECT current_user AS me`;
    expect(me?.me).toBe("monbro_app");
  });

  it("gives monbro_app the schema app", async () => {
    const [owner] = await sql<{ owner: string }[]>`
      SELECT nspowner::regrole::text AS owner FROM pg_catalog.pg_namespace WHERE nspname = 'app'`;
    expect(owner?.owner).toBe("monbro_app");
  });

  it("gives monbro_app pgvector in the schema extensions, to use and not to create in (ADR-048)", async () => {
    // ci's version, which dev's project offers (tools/ci/toolchain.py; the probe reads dev's), is the
    // one the file installs and checks. Until ci's db-bootstrap drops `APP_VECTOR_SQL`, which grants
    // the USAGE again after the file, the file's own check is what proves its grant on ci.
    const pinned = toolchain().vectorVersion;
    const file = readFileSync(BOOTSTRAP_SQL, "utf8");
    expect(file).toContain(`CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions VERSION '${pinned}';`);
    expect(file).toContain(`e.extversion = '${pinned}'`);
    const [extension] = await sql<{ schema: string; version: string; usage: boolean; create: boolean }[]>`
      SELECT n.nspname AS schema, e.extversion AS version,
             pg_catalog.has_schema_privilege('extensions', 'USAGE') AS usage,
             pg_catalog.has_schema_privilege('extensions', 'CREATE') AS create
        FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
       WHERE e.extname = 'vector'`;
    expect(extension).toEqual({ schema: "extensions", version: pinned, usage: true, create: false });
    // As the migrations will: the type and its cosine distance by their full names, with no search path.
    const distance = await sql.begin(async (tx) => {
      await tx`SET LOCAL search_path = ''`;
      return tx<{ distance: number }[]>`
        SELECT '[1,0]'::extensions.vector OPERATOR(extensions.<=>) '[0,1]'::extensions.vector AS distance`;
    });
    expect(distance[0]?.distance).toBe(1);
  });

  it("runs again as postgres, as ops runs it on dev, and leaves everything as it was", async () => {
    const out = bootstrapAsPostgres();
    expect(out).not.toMatch(/ERROR/u);
    // The password is set again to ci's own, so monbro_app still signs in: on a new connection, since
    // the pool's would stay open whatever the password became.
    expect(await signsIn()).toBe(true);
  });

  it("fails, and changes nothing, while monbro_app may create in the schema extensions (ADR-048, T15)", async () => {
    const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
    try {
      await admin`GRANT CREATE ON SCHEMA extensions TO monbro_app`;
      expect(failedBootstrap()).toContain("bootstrap: monbro_app must use the schema extensions and not create in it");
    } finally {
      await admin`REVOKE CREATE ON SCHEMA extensions FROM monbro_app`;
      await admin.end({ timeout: 5 });
    }
    // Rolled back whole: the other password it was given never took, so ci's still signs in.
    expect(await signsIn()).toBe(true);
  });

  it("fails, and changes nothing, while vector is anywhere but the schema extensions (ADR-048)", async () => {
    const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
    try {
      await admin`ALTER EXTENSION vector SET SCHEMA public`;
      expect(failedBootstrap()).toContain(
        `bootstrap: the extension vector must be at ${toolchain().vectorVersion} in the schema extensions`,
      );
    } finally {
      await admin`ALTER EXTENSION vector SET SCHEMA extensions`;
      await admin.end({ timeout: 5 });
    }
    expect(await signsIn()).toBe(true);
    const [where] = await sql<{ schema: string }[]>`
      SELECT n.nspname AS schema
        FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
       WHERE e.extname = 'vector'`;
    expect(where?.schema).toBe("extensions");
  });
});
