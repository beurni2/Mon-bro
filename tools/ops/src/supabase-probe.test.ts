// The probe's settings and public-door layers, against a recording fake of Supabase
// (supabase-probe.ts; T15). Its database layer runs against Postgres in tests/src/db/ops.test.ts.
import { describe, expect, it } from "vitest";
import { recordingFetch, type FetchCall } from "./fakes.ts";
import { dataApiChecks, doorChecks, reportLine } from "./supabase-probe.ts";

const REF = "abcdefghijklmnopqrst";
const TOKEN = "a-made-up-access-token";
const KEY = "sb_publishable_AbCdEf0123456789";

describe("the Data API's settings", () => {
  it.each([
    ["no schema", "", true],
    ["the platform's stand-in for none", "pg_pgrst_no_exposed_schemas", true],
    ["spaces and commas only", " , ", true],
  ])("pass when they expose %s", async (_, schemas, passes) => {
    const { fetch, calls } = recordingFetch(() => ({ status: 200, json: { db_schema: schemas, jwt_secret: "kept" } }));
    const held: string[] = [];
    const [check] = await dataApiChecks(fetch, REF, TOKEN, (value) => held.push(value));
    expect(check?.ok).toBe(passes);
    expect(held).toEqual(["kept"]);
    expect(calls).toEqual([
      {
        url: `https://api.supabase.com/v1/projects/${REF}/postgrest`,
        method: "GET",
        headers: { authorization: `Bearer ${TOKEN}` },
        body: undefined,
      },
    ]);
  });

  it.each([
    [
      "a schema exposed",
      { status: 200, json: { db_schema: "public, app", jwt_secret: "kept" } },
      "it exposes public, app",
    ],
    ["an odd name", { status: 200, json: { db_schema: "app; drop" } }, "it exposes a schema with an odd name"],
    ["a refusal", { status: 401, json: { message: "Unauthorized" } }, "the Management API answered HTTP 401"],
    ["no db_schema", { status: 200, json: { other: true } }, "the Management API's answer names no db_schema"],
    ["no answer", undefined, "the Management API: no answer"],
  ])("fail on %s, without a word of the body", async (_, answer, note) => {
    const { fetch } = recordingFetch(() => answer);
    const held: string[] = [];
    const checks = await dataApiChecks(fetch, REF, TOKEN, (value) => held.push(value));
    expect(checks).toEqual([{ name: "settings: the Data API exposes no schema", ok: false, note }]);
    // The JWT secret is held back from every line whenever the answer carries one.
    const secret = (answer?.json as { jwt_secret?: unknown } | undefined)?.jwt_secret;
    expect(held).toEqual(typeof secret === "string" ? [secret] : []);
    expect(reportLine(checks[0] ?? { name: "", ok: true })).not.toMatch(/kept|Unauthorized/u);
  });
});

/** Supabase with every door shut, but for what `open` answers instead. */
function project(open: (call: FetchCall) => { status: number; json?: unknown } | undefined = () => undefined) {
  return recordingFetch((call) => {
    const opened = open(call);
    if (opened !== undefined) return opened;
    const path = new URL(call.url).pathname;
    if (path === "/auth/v1/settings") return { status: 200, json: { external: {} } };
    if (path.startsWith("/rest/v1/")) return { status: 404, json: { message: "no Data API" } };
    if (path === "/graphql/v1") return { status: 404, json: { message: "no Data API" } };
    if (path === "/storage/v1/bucket") return { status: 200, json: [] };
    return { status: 500 };
  });
}

describe("the public doors", () => {
  it("pass when REST and GraphQL refuse and Storage lists nothing, asked with the publishable key alone", async () => {
    const { fetch, calls } = project();
    const checks = await doorChecks(fetch, REF, KEY, ["session", "user_account"]);
    expect(checks.map(reportLine)).toEqual([
      "ok    doors: Auth's public settings answer the publishable key, so the refusals below are the doors'",
      "ok    doors: REST refuses app.session",
      "ok    doors: REST refuses app.user_account",
      "ok    doors: REST's root refuses the publishable key",
      "ok    doors: GraphQL answers with no data",
      "ok    doors: Storage lists no bucket to the publishable key",
    ]);
    for (const call of calls) {
      expect(call.url.startsWith(`https://${REF}.supabase.co/`)).toBe(true);
      expect(call.headers["apikey"]).toBe(KEY);
      expect(call.headers["authorization"]).toBe(`Bearer ${KEY}`);
    }
    expect(calls[1]?.url).toBe(`https://${REF}.supabase.co/rest/v1/session?select=*&limit=1`);
    expect(calls[1]?.headers["accept-profile"]).toBe("app");
    expect(calls[4]?.body).toBe(JSON.stringify({ query: "{ __typename }" }));
  });

  it("pass, saying so, when REST and GraphQL answer PostgREST's 503 PGRST002, as with the Data API off", async () => {
    // What PostgREST 16.7 answered to every path, the root included, run locally on a schema list naming
    // only `pg_pgrst_no_exposed_schemas`, and what `dev`'s REST tables and GraphQL answered (2026-12-08).
    const noCache = { status: 503, json: { code: "PGRST002", details: null, hint: null, message: "Retrying." } };
    const { fetch } = project((call) => {
      const path = new URL(call.url).pathname;
      return path.startsWith("/rest/v1/") || path === "/graphql/v1" ? noCache : undefined;
    });
    const why = "HTTP 503, PGRST002: PostgREST has no schema cache, so it serves nothing";
    expect((await doorChecks(fetch, REF, KEY, ["session"])).map(reportLine)).toEqual([
      "ok    doors: Auth's public settings answer the publishable key, so the refusals below are the doors'",
      `ok    doors: REST refuses app.session (${why})`,
      `ok    doors: REST's root refuses the publishable key (${why})`,
      `ok    doors: GraphQL answers with no data (${why})`,
      "ok    doors: Storage lists no bucket to the publishable key",
    ]);
  });

  it("asks no door when the key isn't answered, since every refusal would prove nothing", async () => {
    const { fetch, calls } = project((call) => (call.url.endsWith("/auth/v1/settings") ? { status: 401 } : undefined));
    expect(await doorChecks(fetch, REF, KEY, ["session"])).toEqual([
      {
        name: "doors: Auth's public settings answer the publishable key, so the refusals below are the doors'",
        ok: false,
        note: "it answered HTTP 401; no door was asked",
      },
    ]);
    expect(calls).toHaveLength(1);
  });

  it.each([
    [
      "REST gives a table's rows",
      "/rest/v1/session",
      { status: 200, json: [{ id: "x" }] },
      "doors: REST refuses app.session",
      "it returned rows",
    ],
    [
      "REST answers a table with an empty list, which is the schema served",
      "/rest/v1/session",
      { status: 200, json: [] },
      "doors: REST refuses app.session",
      "it answered with a list, so app is served",
    ],
    [
      "REST fails with a server error, which proves nothing",
      "/rest/v1/session",
      { status: 503, json: { code: "PGRST001" } },
      "doors: REST refuses app.session",
      "it answered HTTP 503, a server error, which proves nothing: run the probe again",
    ],
    [
      "REST answers 503 with no body",
      "/rest/v1/session",
      { status: 503 },
      "doors: REST refuses app.session",
      "it answered HTTP 503, a server error, which proves nothing: run the probe again",
    ],
    [
      "REST names PGRST002 with another status than PostgREST's 503",
      "/rest/v1/session",
      { status: 500, json: { code: "PGRST002" } },
      "doors: REST refuses app.session",
      "it answered HTTP 500, a server error, which proves nothing: run the probe again",
    ],
    [
      "Storage answers PostgREST's 503 PGRST002, which isn't Storage's refusal",
      "/storage/v1/bucket",
      { status: 503, json: { code: "PGRST002" } },
      "doors: Storage lists no bucket to the publishable key",
      "it answered HTTP 503",
    ],
    [
      "REST's root fails with a server error",
      "/rest/v1/",
      { status: 502 },
      "doors: REST's root refuses the publishable key",
      "it answered HTTP 502, a server error, which proves nothing: run the probe again",
    ],
    [
      "GraphQL fails with a server error",
      "/graphql/v1",
      { status: 504 },
      "doors: GraphQL answers with no data",
      "it answered HTTP 504, a server error, which proves nothing: run the probe again",
    ],
    [
      "REST answers a table oddly",
      "/rest/v1/session",
      { status: 200, json: { id: "x" } },
      "doors: REST refuses app.session",
      "it answered HTTP 200",
    ],
    [
      "REST's root describes the API",
      "/rest/v1/",
      { status: 200, json: { paths: {} } },
      "doors: REST's root refuses the publishable key",
      "it answered HTTP 200",
    ],
    [
      "GraphQL answers with data",
      "/graphql/v1",
      { status: 200, json: { data: { __typename: "Query" } } },
      "doors: GraphQL answers with no data",
      "it answered with data",
    ],
    [
      "Storage lists a bucket",
      "/storage/v1/bucket",
      { status: 200, json: [{ name: "x" }] },
      "doors: Storage lists no bucket to the publishable key",
      "it listed 1 bucket",
    ],
    [
      "Storage answers oddly",
      "/storage/v1/bucket",
      { status: 400, json: { statusCode: "400" } },
      "doors: Storage lists no bucket to the publishable key",
      "it answered HTTP 400",
    ],
  ])("fail when %s", async (_, path, answer, name, note) => {
    const { fetch } = project((call) => (new URL(call.url).pathname === path ? answer : undefined));
    const checks = await doorChecks(fetch, REF, KEY, ["session"]);
    expect(checks.filter((check) => !check.ok)).toEqual([{ name, ok: false, note }]);
  });

  it("takes Storage's own refusal as closed, and no answer as a failure", async () => {
    const refused = project((call) =>
      call.url.endsWith("/storage/v1/bucket")
        ? { status: 400, json: { statusCode: "403", error: "Unauthorized" } }
        : undefined,
    );
    expect((await doorChecks(refused.fetch, REF, KEY, [])).every((check) => check.ok)).toBe(true);
    const silent = recordingFetch((call) =>
      call.url.endsWith("/auth/v1/settings") ? { status: 200, json: {} } : undefined,
    );
    const checks = await doorChecks(silent.fetch, REF, KEY, ["session"]);
    expect(checks.filter((check) => !check.ok).map((check) => check.note)).toEqual([
      "no answer",
      "no answer",
      "no answer",
      "no answer",
    ]);
  });
});
