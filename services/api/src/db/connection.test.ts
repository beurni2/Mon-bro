// The API's database URL (./connection.ts): a plain loopback URL, read here, handed to postgres.js
// as options it can't override from the URL or the environment.
import { afterEach, describe, expect, it } from "vitest";
import { connect, databaseTarget } from "./connection.ts";

const GOOD = "postgresql://monbro_app:s%40cret@localhost:5432/postgres";

describe("the database URL", () => {
  it("is read into its parts, localhost as 127.0.0.1, never looked up", () => {
    expect(databaseTarget(GOOD)).toEqual({
      host: "127.0.0.1",
      port: 5432,
      database: "postgres",
      username: "monbro_app",
      password: "s@cret",
    });
    expect(databaseTarget("postgres://u:p@127.0.0.1/db").port).toBe(5432);
    expect(databaseTarget("postgresql://u:p@[::1]:6543/db").host).toBe("::1");
  });

  it("refuses a host that isn't a loopback one, however it's written", () => {
    for (const url of [
      "postgresql://u:p@db.example.com:5432/postgres",
      "postgresql://u:p@localhost.example.com/postgres",
      "postgresql://u:p@localhost,db.example.com/postgres",
      "postgresql://u:p@127.0.0.2/postgres",
      "postgresql://u:p@/postgres",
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
});
