// What an `ops` script may print (output.ts; T13, T57).
import { describe, expect, it } from "vitest";
import { OpsError } from "./ops-error.ts";
import { apiMessage, failureText, REDACTED, redactor } from "./output.ts";

const REF = "abcdefghijklmnopqrst";
const ADMIN_PASSWORD = "Adm1nPa%23ssword";
const ENV = {
  DATABASE_ADMIN_URL: `postgresql://postgres.${REF}:${ADMIN_PASSWORD}@aws-1-eu-west-3.pooler.supabase.com:5432/postgres`,
  DATABASE_APP_PASSWORD: "abcdef-ghijkl-mnopqr",
  SUPABASE_ACCESS_TOKEN: "an-access-token-of-sorts",
  SUPABASE_PUBLISHABLE_KEY: "a-publishable-key-of-sorts",
  DEV_TEST_CODES: "+22670000001:123456, +22670000002:654321",
  FLY_API_TOKEN_ORG: "org-token-value",
  FLY_API_TOKEN_API: "api-token-value",
  FLY_API_TOKEN_SITE: "site-token-value",
  FLY_API_TOKEN_STUDIO: "studio-token-value",
  HOME: "/home/runner",
};

describe("the redactor", () => {
  const redact = redactor(ENV);

  it("holds back every secret variable's value, a URL's password as written and decoded, and each test pair", () => {
    for (const [name, value] of Object.entries(ENV)) {
      if (name === "HOME") continue;
      expect(redact.line(`before ${value} after`), name).toBe(`before ${REDACTED} after`);
    }
    expect(redact.line(`password ${ADMIN_PASSWORD}`)).toBe(`password ${REDACTED}`);
    expect(redact.line("password Adm1nPa#ssword")).toBe(`password ${REDACTED}`);
    expect(redact.line("pair +22670000002:654321 refused")).toBe(`pair ${REDACTED} refused`);
    expect(redact.line("home is /home/runner")).toBe("home is /home/runner");
  });

  it("holds back what a script makes once it is told of it, but nothing too short to be a secret", () => {
    const own = redactor({});
    own.hold("generated-secret-value");
    own.hold("short");
    expect(own.line("x generated-secret-value y short")).toBe(`x ${REDACTED} y short`);
  });

  it.each([
    ["a Supabase access token", `sbp_${"0a".repeat(20)}`],
    ["a Supabase secret key", "sb_secret_abcDEF123_xyz"],
    ["a Cloudflare user token", `cfut_${"aB3-".repeat(11)}`],
    ["a Cloudflare account token", `cfat_${"aB3-".repeat(11)}`],
    ["a Cloudflare global key", `cfk_${"aB3-".repeat(11)}`],
    ["a Supabase publishable key", "sb_publishable_abcDEF123_xyz"],
    ["a JWT", "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJlLXZhbHVl"],
    ["a Fly token", "FlyV1 fm2_lJPECAAAAAAAAMw0xBA=,fm2_lJPETQ=="],
    ["a Fly macaroon", "fm2_lJPECAAAAAAAAMw0xBAabcdefgh"],
    ["a SCRAM verifier", "SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$WG5d8oPm3Otc=:wfPLwcE6nTWh="],
    ["a 32-byte key", "x".repeat(10) + "AbCdEfGhIjKlMnOpQrStUvWxYz0123456"],
  ])("holds back %s by its shape", (_, secret) => {
    expect(redactor({}).line(`it was ${secret} there`)).toBe(`it was ${REDACTED} there`);
  });

  it("holds back a connection string's user and password, and keeps its host", () => {
    expect(redactor({}).line("postgresql://someone:pw@db.example.com:5432/postgres")).toBe(
      `postgresql://${REDACTED}@db.example.com:5432/postgres`,
    );
  });

  it("names a +226 number by its last two digits only, and leaves other numbers be", () => {
    expect(redactor({}).line("sent to +22671234567 and +22670000099.")).toBe(
      "sent to [a number ending 67] and [a number ending 99].",
    );
    expect(redactor({}).line("6 applied in 1234567 microseconds")).toBe("6 applied in 1234567 microseconds");
  });
});

describe("a failure's text", () => {
  it("is an OpsError's message, or the API's own, which name no value", () => {
    expect(failureText(new OpsError("migrate: couldn't connect"))).toBe("migrate: couldn't connect");
    expect(failureText(new Error("migrate: 0005_x.sql failed: SQLSTATE 42P01"))).toBe(
      "migrate: 0005_x.sql failed: SQLSTATE 42P01",
    );
    expect(failureText(new Error("time: dev's clock reads app.dev_clock"))).toBe(
      "time: dev's clock reads app.dev_clock",
    );
  });

  it("is a database error's code and names, never its message, which can quote a row", () => {
    const error = Object.assign(new Error("duplicate key: Key (phone_e164)=(+22670000001) already exists"), {
      code: "23505",
      constraint_name: "user_phone_pkey",
    });
    expect(failureText(error)).toBe("ops: the script failed (SQLSTATE 23505, constraint user_phone_pkey)");
  });

  it("is a database error's code even when its message begins as the API's do", () => {
    const raised = Object.assign(new Error("auth: no staff for +22670000001 with code 123456"), { code: "P0001" });
    expect(failureText(raised)).toBe("ops: the script failed (SQLSTATE P0001)");
    expect(apiMessage(raised)).toBeUndefined();
    expect(apiMessage(new Error("auth: TOTP_KEY is one byte repeated, not random"))).toBe(
      "auth: TOTP_KEY is one byte repeated, not random",
    );
  });

  it("is any other error's class and code only", () => {
    const error = Object.assign(new Error("connect ECONNREFUSED with a password inside"), { code: "ECONNREFUSED" });
    expect(failureText(error)).toBe("ops: the script failed (Error:ECONNREFUSED)");
    expect(failureText("a string")).toBe("ops: the script failed (string)");
  });
});
