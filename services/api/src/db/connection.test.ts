// The API's database URL (./connection.ts): a plain loopback URL or Supabase's session pooler in
// Paris as monbro_app, read here, handed to postgres.js as options it can't override from the URL or
// the environment.
import { afterEach, describe, expect, it } from "vitest";
import { connect, databaseTarget } from "./connection.ts";
import { supabaseRootCa } from "./tls.ts";

const GOOD = "postgresql://monbro_app:s%40cret@localhost:5432/postgres";
const REF = "abcdefghijklmnopqrst";
const POOLER = `postgresql://monbro_app.${REF}:s3cret-pass@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`;

describe("the database URL", () => {
  it("is read into its parts, localhost as 127.0.0.1, never looked up", () => {
    expect(databaseTarget(GOOD)).toEqual({
      host: "127.0.0.1",
      port: 5432,
      database: "postgres",
      username: "monbro_app",
      password: "s@cret",
      tls: false,
    });
    expect(databaseTarget("postgres://u:p@127.0.0.1/db").port).toBe(5432);
    expect(databaseTarget("postgresql://u:p@[::1]:6543/db").host).toBe("::1");
  });

  it("reads Supabase's session pooler in Paris, as monbro_app, with TLS checked, and the host kept as the certificate's name", () => {
    expect(databaseTarget(POOLER)).toEqual({
      host: "aws-1-eu-west-3.pooler.supabase.com",
      port: 5432,
      database: "postgres",
      username: `monbro_app.${REF}`,
      password: "s3cret-pass",
      tls: true,
    });
    expect(databaseTarget(POOLER.replace("aws-1-", "aws-0-")).tls).toBe(true);
  });

  it("refuses the pooler in another region or mode, another database, another role or no password", () => {
    for (const [url, why] of [
      [POOLER.replace("eu-west-3", "eu-west-1"), /loopback one or Supabase's session pooler/u],
      [
        POOLER.replace("aws-1-eu-west-3.pooler", "aws-1-eu-west-3.pooler.evil"),
        /loopback one or Supabase's session pooler/u,
      ],
      [POOLER.replace("aws-1-", "db-1-"), /loopback one or Supabase's session pooler/u],
      [POOLER.replace(":5432", ":6543"), /port is 5432/u],
      [POOLER.replace("/postgres", "/other"), /database is postgres/u],
      [POOLER.replace("monbro_app.", "postgres."), /monbro_app.<project ref> and no other role/u],
      [POOLER.replace(`monbro_app.${REF}`, "monbro_app"), /monbro_app.<project ref> and no other role/u],
      [POOLER.replace(REF, "abc"), /monbro_app.<project ref> and no other role/u],
      [POOLER.replace(REF, "ABCDEFGHIJKLMNOPQRST"), /monbro_app.<project ref> and no other role/u],
      [POOLER.replace(":s3cret-pass", ""), /no password/u],
    ] as const) {
      expect(() => databaseTarget(url), url).toThrow(why);
    }
  });

  it("refuses a host that isn't a loopback one or the pooler, however it's written", () => {
    for (const url of [
      "postgresql://u:p@db.example.com:5432/postgres",
      "postgresql://u:p@localhost.example.com/postgres",
      "postgresql://u:p@localhost,db.example.com/postgres",
      "postgresql://u:p@127.0.0.2/postgres",
      "postgresql://u:p@/postgres",
      `postgresql://monbro_app.${REF}:p@aws-1-eu-west-3.pooler.supabase.com,db.example.com:5432/postgres`,
      `postgresql://monbro_app.${REF}:p@db.example.com:5432/postgres`,
    ]) {
      expect(() => databaseTarget(url), url).toThrow(/loopback|names no|isn't a/u);
    }
    // Port 0 would leave postgres.js to take PGPORT.
    expect(() => databaseTarget("postgresql://u:p@localhost:0/db")).toThrow(/port 0/u);
  });

  it("refuses a query string or a fragment, which postgres.js would take over the URL's own host, TLS or settings", () => {
    for (const url of [
      `${GOOD}?host=db.example.com`,
      `${GOOD}?sslmode=disable`,
      `${GOOD}?debug=true`,
      `${GOOD}?options=-c%20search_path%3Devil`,
      `${GOOD}?default_transaction_isolation=serializable`,
      `${GOOD}#x`,
    ]) {
      expect(() => databaseTarget(url), url).toThrow(/no query string or fragment/u);
    }
  });

  it("refuses what isn't a postgresql:// URL, and never quotes the URL, which holds the password", () => {
    for (const url of ["not a url s3cret", "http://u:s3cret@localhost/db", "postgresql://u:s3cret@localhost/"]) {
      let message = "";
      try {
        databaseTarget(url);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message, url).not.toBe("");
      expect(message, url).not.toContain("s3cret");
    }
  });
});

describe("connect", () => {
  const saved = { PGHOST: process.env["PGHOST"], PGDEBUG: process.env["PGDEBUG"], PGSSLMODE: process.env["PGSSLMODE"] };
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else process.env[key] = value;
    }
  });

  it("pins the host, TLS, debugging and SCRAM, whatever the PG* environment says", async () => {
    process.env["PGHOST"] = "db.example.com";
    process.env["PGDEBUG"] = "true";
    process.env["PGSSLMODE"] = "require";
    const sql = connect(GOOD);
    try {
      expect(sql.options.host).toEqual(["127.0.0.1"]);
      expect(sql.options.port).toEqual([5432]);
      expect(sql.options.ssl).toBe(false);
      expect(sql.options.debug).toBe(false);
      expect(sql.options.require_auth).toBe("scram-sha-256");
      expect(sql.options.max).toBe(6);
    } finally {
      await sql.end({ timeout: 1 });
    }
  });

  it("gives the pooler TLS pinned to Supabase's root alone, which PGSSLMODE can't loosen", async () => {
    process.env["PGSSLMODE"] = "disable";
    const sql = connect(POOLER);
    try {
      expect(sql.options.host).toEqual(["aws-1-eu-west-3.pooler.supabase.com"]);
      expect(sql.options.ssl).toEqual({ ca: [supabaseRootCa()], rejectUnauthorized: true });
      expect(sql.options.require_auth).toBe("scram-sha-256");
    } finally {
      await sql.end({ timeout: 1 });
    }
  });
});
