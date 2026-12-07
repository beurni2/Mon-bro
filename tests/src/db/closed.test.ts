// The schema app is closed to everyone but its owner (T15; ADR-012): Supabase's data API serves only
// what anon, authenticated and service_role may read, and they may read nothing here. Proved as
// monbro_app through the catalog's own privilege functions, so no test needs Supabase's roles' power.
import { closedProblems } from "@monbro/api";
import { afterAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { adminUrl, appSql, rolledBack } from "../database.ts";

const sql = appSql(1);
afterAll(() => sql.end({ timeout: 5 }));

const OUTSIDERS = ["anon", "authenticated", "service_role", "public"];

describe("the schema app", () => {
  it("has nothing the migration runner's check would call open", async () => {
    expect(await closedProblems(sql)).toEqual([]);
  });

  it("can't be used by Supabase's API roles or PUBLIC", async () => {
    for (const role of OUTSIDERS) {
      const [row] = await sql<{ usage: boolean }[]>`
        SELECT pg_catalog.has_schema_privilege(${role === "public" ? "public" : role}, 'app', 'USAGE, CREATE') AS usage`;
      expect(row?.usage, role).toBe(false);
    }
  });

  it("gives them no privilege on any table, and every table has row-level security with no policy", async () => {
    const tables = await sql<{ name: string; rls: boolean; forced: boolean; policies: number }[]>`
      SELECT c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
             (SELECT count(*)::int FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid) AS policies
        FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') ORDER BY 1`;
    expect(tables.map((t) => t.name)).toEqual(
      expect.arrayContaining(["app_user", "buyer_zone", "locality", "schema_migrations", "user_phone", "zone"]),
    );
    for (const table of tables) {
      expect({ name: table.name, rls: table.rls, forced: table.forced, policies: table.policies }).toEqual({
        name: table.name,
        rls: true,
        forced: false,
        policies: 0,
      });
      for (const role of ["anon", "authenticated", "service_role"]) {
        const [row] = await sql<{ any: boolean }[]>`
          SELECT pg_catalog.has_table_privilege(${role}, ${"app." + table.name},
                 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') AS any`;
        expect(row?.any, `${role} on app.${table.name}`).toBe(false);
      }
    }
  });

  it("lets none of them run a function it holds", async () => {
    const functions = await sql<{ signature: string }[]>`
      SELECT p.oid::regprocedure::text AS signature
        FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'app'`;
    expect(functions.length).toBeGreaterThan(0);
    for (const fn of functions) {
      for (const role of ["anon", "authenticated", "service_role"]) {
        const [row] = await sql<
          { run: boolean }[]
        >`SELECT pg_catalog.has_function_privilege(${role}, ${fn.signature}, 'EXECUTE') AS run`;
        expect(row?.run, `${role} runs ${fn.signature}`).toBe(false);
      }
    }
  });

  it("is open to an API role that becomes a member of monbro_app, and the runner's check says so", async () => {
    // Only the admin can grant monbro_app, so the admin plants the fault, in a transaction rolled
    // back; the check itself runs as `postgres`, with Supabase's privileges (ADR-020).
    const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
    try {
      await rolledBack(admin, async (tx) => {
        await tx`SET LOCAL ROLE postgres`;
        await tx`GRANT monbro_app TO anon`;
        const [row] = await tx<{ any: boolean }[]>`
          SELECT pg_catalog.has_table_privilege('anon', 'app.user_phone', 'SELECT') AS any`;
        expect(row?.any).toBe(true);
        expect(await closedProblems(tx)).toContain(
          "the role anon is a member of the owner of app, and so holds its rights",
        );
      });
    } finally {
      await admin.end({ timeout: 5 });
    }
    expect(await closedProblems(sql)).toEqual([]);
  });
});
