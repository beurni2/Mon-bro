// The guard that keeps every script on `dev` (environment.ts; docs/plans/stage-0-ops.md section 2).
import { databaseTarget, SUPABASE_ROOT_CA_PATH } from "@monbro/api";
import { describe, expect, it } from "vitest";
import { adminDatabase, appDatabaseUrl, appPassword, pgEnv, projectRef, readVariables } from "./environment.ts";

const REF = "abcdefghijklmnopqrst";
const HOST = "aws-1-eu-west-3.pooler.supabase.com";
const SECRET = "Sup3rS3cretAdminPass";
const ADMIN = `postgresql://postgres.${REF}:${SECRET}@${HOST}:5432/postgres`;
const APP_PASSWORD = "abcdef-ghijkl-mnopqr";

describe("readVariables", () => {
  it("gives the values, and names what's missing or padded without quoting a value", () => {
    expect(readVariables({ A: "one", B: "two" }, ["A", "B"])).toEqual({ A: "one", B: "two" });
    expect(() => readVariables({ A: "one", B: "" }, ["A", "B", "C"])).toThrow(/^set B, C$/u);
    let message = "";
    try {
      readVariables({ A: `${SECRET}\n` }, ["A"]);
    } catch (error) {
      message = error instanceof Error ? error.message : "";
    }
    expect(message).toMatch(/A has a space or a line break at an end/u);
    expect(message).not.toContain(SECRET);
  });
});

describe("the project and the app's password", () => {
  it("takes twenty lowercase letters as the project", () => {
    expect(projectRef(REF)).toBe(REF);
    for (const bad of ["", "abc", `${REF}a`, "ABCDEFGHIJKLMNOPQRST", "abcdefghijklmnopqrs1"]) {
      expect(() => projectRef(bad), bad).toThrow(/SUPABASE_PROJECT_REF/u);
    }
  });

  it("takes 20 to 128 letters, digits and hyphens as the app's password, and says so without quoting it", () => {
    expect(appPassword(APP_PASSWORD)).toBe(APP_PASSWORD);
    expect(appPassword("a".repeat(128))).toBe("a".repeat(128));
    for (const bad of [
      "short-one",
      "a".repeat(129),
      "has space in it 12345",
      "has/slash/in/it/12345",
      "has%percent%in%it%123",
    ]) {
      expect(() => appPassword(bad), bad).toThrow(
        /^DATABASE_APP_PASSWORD must be 20 to 128 letters, digits and hyphens$/u,
      );
    }
  });
});

describe("the admin URL", () => {
  it("is taken when it is postgres.<ref> on the session pooler in Paris", () => {
    expect(adminDatabase(ADMIN, REF)).toEqual({
      host: HOST,
      port: 5432,
      user: `postgres.${REF}`,
      password: SECRET,
      database: "postgres",
    });
    expect(adminDatabase(ADMIN.replace("postgresql:", "postgres:"), REF).host).toBe(HOST);
    expect(adminDatabase(ADMIN.replace(SECRET, "pa%23ss%2Fword"), REF).password).toBe("pa#ss/word");
  });

  it.each([
    ["another region", ADMIN.replace("eu-west-3", "us-east-1"), /host isn't Supabase's session pooler in Paris/u],
    ["another host", ADMIN.replace(HOST, "db.example.com"), /host isn't/u],
    ["the direct host", ADMIN.replace(HOST, `db.${REF}.supabase.co`), /host isn't/u],
    ["the transaction pooler's port", ADMIN.replace(":5432", ":6543"), /port isn't the session pooler's/u],
    ["no port", ADMIN.replace(":5432", ""), /port isn't the session pooler's/u],
    ["another database", ADMIN.replace(":5432/postgres", ":5432/other"), /database isn't postgres/u],
    ["postgres without the project", ADMIN.replace(`postgres.${REF}`, "postgres"), /user isn't postgres and/u],
    ["another project", ADMIN.replace(`postgres.${REF}`, "postgres.zyxwvutsrqponmlkjihg"), /user isn't postgres/u],
    ["monbro_app", ADMIN.replace(`postgres.${REF}`, `monbro_app.${REF}`), /user isn't postgres/u],
    ["a query", `${ADMIN}?sslmode=disable`, /query or a fragment/u],
    ["a host in a query", `${ADMIN}?host=evil.example.com`, /query or a fragment/u],
    ["a fragment", `${ADMIN}#x`, /query or a fragment/u],
    ["two hosts", ADMIN.replace(`${HOST}:5432`, `${HOST}:5432,evil.example.com:5432`), /more than one host/u],
    ["no password", `postgresql://postgres.${REF}@${HOST}:5432/postgres`, /no password/u],
    ["a bare % in the password", ADMIN.replace(SECRET, "pass%zzword"), /percent-encoding/u],
    ["a raw / in the password", ADMIN.replace(SECRET, "pass/word"), /isn't a connection string|host isn't/u],
    ["not a postgresql URL", ADMIN.replace("postgresql:", "https:"), /isn't a postgresql: URL/u],
    ["not a URL", "postgres.abc", /isn't a connection string/u],
  ])("refuses %s, naming the variable and never its value", (_, url, why) => {
    let message = "";
    try {
      adminDatabase(url, REF);
    } catch (error) {
      message = error instanceof Error ? error.message : "";
    }
    expect(message).toMatch(
      /^DATABASE_ADMIN_URL isn't the session pooler's connection as postgres to SUPABASE_PROJECT_REF: /u,
    );
    expect(message).toMatch(why);
    expect(message).not.toContain(SECRET);
    expect(message).not.toContain(REF);
  });
});

describe("the app's URL", () => {
  it("is monbro_app.<ref> on the admin URL's pooler, and the API's own check takes it with the pinned TLS", () => {
    const url = appDatabaseUrl(adminDatabase(ADMIN, REF), REF, APP_PASSWORD);
    expect(url).toBe(`postgresql://monbro_app.${REF}:${APP_PASSWORD}@${HOST}:5432/postgres`);
    expect(databaseTarget(url)).toEqual({
      host: HOST,
      port: 5432,
      database: "postgres",
      username: `monbro_app.${REF}`,
      password: APP_PASSWORD,
      tls: true,
    });
  });

  it("refuses a password that would need escaping", () => {
    expect(() => appDatabaseUrl(adminDatabase(ADMIN, REF), REF, "pass@word:with-odd/chars")).toThrow(
      /DATABASE_APP_PASSWORD/u,
    );
  });
});

describe("psql's environment", () => {
  it("names each part, checks the pooler against Supabase's pinned root by name, and asks for SCRAM", () => {
    expect(pgEnv(adminDatabase(ADMIN, REF))).toEqual({
      PGHOST: HOST,
      PGPORT: "5432",
      PGUSER: `postgres.${REF}`,
      PGPASSWORD: SECRET,
      PGDATABASE: "postgres",
      PGSSLMODE: "verify-full",
      PGSSLROOTCERT: SUPABASE_ROOT_CA_PATH,
      PGREQUIREAUTH: "scram-sha-256",
      PGCONNECT_TIMEOUT: "20",
    });
  });
});
