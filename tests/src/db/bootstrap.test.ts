// db/bootstrap.sql (ADR-012, ADR-020; T15): the role and the schema it makes, and that it runs again.
import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { adminUrl, appSql, BOOTSTRAP_SQL } from "../database.ts";

const sql = appSql(1);
afterAll(() => sql.end({ timeout: 5 }));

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

  it("runs again as postgres, as ops runs it on dev, and leaves everything as it was", async () => {
    // The admin URL only takes on `postgres`, which isn't a superuser (ADR-020): the file runs with
    // exactly the privileges it has on Supabase.
    const out = execFileSync(
      "psql",
      [
        adminUrl(),
        "-X",
        "-q",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        "app_password=monbro-app-ci-only",
        "-c",
        "SET ROLE postgres",
        "-f",
        BOOTSTRAP_SQL,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    expect(out).not.toMatch(/ERROR/u);
    // The password is set again to ci's own, so monbro_app still signs in: on a new connection, since
    // the pool's would stay open whatever the password became.
    const fresh = appSql(1);
    try {
      const [again] = await fresh<{ me: string }[]>`SELECT current_user AS me`;
      expect(again?.me).toBe("monbro_app");
    } finally {
      await fresh.end({ timeout: 5 });
    }
  });
});
