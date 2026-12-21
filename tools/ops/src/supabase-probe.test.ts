// The probe's settings, public-door and Storage layers, against a recording fake of Supabase
// (supabase-probe.ts; T15, ADR-038). Its database layer runs against Postgres in tests/src/db/ops.test.ts.
import { describe, expect, it } from "vitest";
import { recordingFetch, type FetchCall } from "./fakes.ts";
import {
  authUsersCheck,
  BATCH_SECONDS,
  dataApiChecks,
  doorChecks,
  PAST_EXPIRY_MS,
  probeChecks,
  probeOutcome,
  reportLine,
  SIGNED_SECONDS,
  signUpCheck,
  storageChecks,
  VECTOR_CHECK,
  vectorNote,
  vectorProblems,
  type Check,
  type DatabaseReport,
} from "./supabase-probe.ts";

const REF = "abcdefghijklmnopqrst";
const TOKEN = "a-made-up-access-token";
const KEY = "sb_publishable_AbCdEf0123456789";

describe("the Data API's settings", () => {
  it.each([
    ["no schema", "", "db_schema names no schema"],
    [
      "the platform's stand-in for none",
      "pg_pgrst_no_exposed_schemas",
      "db_schema is the platform's stand-in for none",
    ],
    ["spaces and commas only", " , ", "db_schema names no schema"],
  ])("pass when they expose %s, saying which", async (_, schemas, note) => {
    const { fetch, calls } = recordingFetch(() => ({ status: 200, json: { db_schema: schemas, jwt_secret: "kept" } }));
    const held: string[] = [];
    const [check] = await dataApiChecks(fetch, REF, TOKEN, (value) => held.push(value));
    expect(check).toEqual({ name: "settings: the Data API exposes no schema", ok: true, note });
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
    if (path === "/auth/v1/settings") return { status: 200, json: { disable_signup: true, external: {} } };
    if (path.startsWith("/rest/v1/")) return { status: 404, json: { message: "no Data API" } };
    if (path === "/graphql/v1") return { status: 404, json: { message: "no Data API" } };
    if (path === "/storage/v1/bucket") return { status: 200, json: [] };
    return { status: 500 };
  });
}

// What PostgREST 16.7 answered to every path, the root included, run locally on a schema list naming
// only `pg_pgrst_no_exposed_schemas` (2026-12-08). `dev`'s REST tables and GraphQL answered 503 then;
// the probe didn't print the code yet.
const noCache = { status: 503, json: { code: "PGRST002", details: null, hint: null, message: "Retrying." } };
const postgrestWithoutCache = (call: FetchCall) => {
  const path = new URL(call.url).pathname;
  return path.startsWith("/rest/v1/") || path === "/graphql/v1" ? noCache : undefined;
};
const withoutCache = "HTTP 503, PGRST002: PostgREST holds no schema cache, and no list exposes a schema";

describe("vector as migration 0040 needs it (ADR-048; T15)", () => {
  const asBootstrapMakesIt = {
    installed: "0.8.2",
    schema: "extensions",
    superuser: true,
    usage: true,
    creates: false,
    owned: 0,
  };

  it("passes on what ops bootstrap makes: ci's version, in extensions, a superuser's, monbro_app using it alone", () => {
    expect(VECTOR_CHECK).toBe(
      "database: vector 0.8.2 is installed in extensions, a superuser's, monbro_app using it alone",
    );
    expect(vectorProblems(asBootstrapMakesIt)).toEqual([]);
  });

  it("says each way it isn't, with versions and names as read alone", () => {
    expect(vectorProblems(undefined)).toEqual(["vector isn't installed: has ops bootstrap run?"]);
    expect(vectorProblems({ ...asBootstrapMakesIt, installed: "0.8.0" })).toEqual(["vector is at 0.8.0, not 0.8.2"]);
    expect(vectorProblems({ ...asBootstrapMakesIt, installed: "0.8'; a note" })).toEqual([
      "vector is at a version not read as one, not 0.8.2",
    ]);
    expect(
      vectorProblems({
        installed: "0.8.2",
        schema: "public",
        superuser: false,
        usage: false,
        creates: true,
        owned: 2,
      }),
    ).toEqual([
      "vector is in public, not extensions",
      "vector's owner isn't a superuser",
      "monbro_app has no USAGE on its schema",
      "monbro_app may create in its schema",
      "monbro_app owns 2 objects in its schema",
    ]);
    expect(vectorProblems({ ...asBootstrapMakesIt, schema: "Ext'; a note", owned: 1 })).toEqual([
      "vector is in a name not read as one, not extensions",
      "monbro_app owns 1 object in its schema",
    ]);
  });
});

describe("the Postgres and vector versions, a reading for ci's image (ADR-048)", () => {
  it("says the versions' digits and dots, what is offered and what is installed, and nothing else the catalog holds", () => {
    expect(vectorNote({ major: "17", offered: "0.8.0", installed: null })).toBe(
      "Postgres 17; vector 0.8.0 offered, not installed",
    );
    expect(vectorNote({ major: "17", offered: "0.8.2", installed: "0.8.0" })).toBe(
      "Postgres 17; vector 0.8.2 offered, 0.8.0 installed",
    );
    // Once installed, where and whose (slice 3b's part 1: what `ops bootstrap` made on `dev`).
    expect(
      vectorNote({
        major: "17",
        offered: "0.8.2",
        installed: "0.8.2",
        schema: "extensions",
        owner: "supabase_admin",
        superuser: true,
      }),
    ).toBe("Postgres 17; vector 0.8.2 offered, 0.8.2 installed in extensions, owned by supabase_admin, a superuser");
    expect(
      vectorNote({
        major: "17",
        offered: "0.8.2",
        installed: "0.8.2",
        schema: "public",
        owner: "postgres",
        superuser: false,
      }),
    ).toBe("Postgres 17; vector 0.8.2 offered, 0.8.2 installed in public, owned by postgres, not a superuser");
    expect(
      vectorNote({
        major: "17",
        offered: "0.8.2",
        installed: "0.8.2",
        schema: "Ext'; a note",
        owner: null,
        superuser: null,
      }),
    ).toBe("Postgres 17; vector 0.8.2 offered, 0.8.2 installed in a name not read as one");
    expect(vectorNote({ major: "17", offered: "1", installed: null })).toBe(
      "Postgres 17; vector 1 offered, not installed",
    );
    expect(vectorNote({ major: "16", offered: null, installed: null })).toBe("Postgres 16; vector not offered");
    expect(vectorNote({ major: null, offered: null, installed: null })).toBe("Postgres unread; vector not offered");
    expect(vectorNote({ major: "17", offered: "0.8.0'; a note", installed: "" })).toBe(
      "Postgres 17; vector at a version not read as one offered, at a version not read as one installed",
    );
  });

  it("prints a reading as one, and counts it neither as a check passed nor failed", () => {
    const reading: Check = {
      name: "reading: a version",
      ok: true,
      note: "Postgres 17; vector not offered",
      reading: true,
    };
    expect(reportLine(reading)).toBe("read  reading: a version: Postgres 17; vector not offered");
    expect(
      probeOutcome([reading, { name: "a check", ok: true }, { name: "another", ok: false, note: "it failed" }]),
    ).toEqual({ checks: 2, failed: 1, readings: 1 });
    expect(probeOutcome([{ name: "a check", ok: true }])).toEqual({ checks: 1, failed: 0, readings: 0 });
  });
});

describe("the public doors", () => {
  it("pass when REST and GraphQL refuse and Storage lists nothing, asked with the publishable key alone", async () => {
    const { fetch, calls } = project();
    const checks = await doorChecks(fetch, REF, KEY, ["session", "user_account"], true);
    expect(checks.map(reportLine)).toEqual([
      "ok    doors: Auth's public settings answer the publishable key, so the refusals below are the doors'",
      "ok    doors: Supabase Auth takes no sign-up, so nobody outside becomes `authenticated`",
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

  it("pass, saying so, when REST and GraphQL answer PostgREST's 503 PGRST002 and every check before passed", async () => {
    const { fetch } = project(postgrestWithoutCache);
    const why = withoutCache;
    expect((await doorChecks(fetch, REF, KEY, ["session"], true)).map(reportLine)).toEqual([
      "ok    doors: Auth's public settings answer the publishable key, so the refusals below are the doors'",
      "ok    doors: Supabase Auth takes no sign-up, so nobody outside becomes `authenticated`",
      `ok    doors: REST refuses app.session (${why})`,
      `ok    doors: REST's root refuses the publishable key (${why})`,
      `ok    doors: GraphQL answers with no data (${why})`,
      "ok    doors: Storage lists no bucket to the publishable key",
    ]);
  });

  it("fail on PostgREST's 503 PGRST002 when a check before failed, since an open PostgREST answers it too while it has no cache", async () => {
    const { fetch } = project(postgrestWithoutCache);
    const nothing = "it answered HTTP 503, code PGRST002, a server error, which proves nothing: run the probe again";
    expect((await doorChecks(fetch, REF, KEY, ["session"], false)).filter((check) => !check.ok)).toEqual([
      { name: "doors: REST refuses app.session", ok: false, note: nothing },
      { name: "doors: REST's root refuses the publishable key", ok: false, note: nothing },
      { name: "doors: GraphQL answers with no data", ok: false, note: nothing },
    ]);
  });

  it("asks no door when the key isn't answered, since every refusal would prove nothing", async () => {
    const { fetch, calls } = project((call) => (call.url.endsWith("/auth/v1/settings") ? { status: 401 } : undefined));
    expect(await doorChecks(fetch, REF, KEY, ["session"], true)).toEqual([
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
      "it answered HTTP 503, code PGRST001, a server error, which proves nothing: run the probe again",
    ],
    [
      "GraphQL answers PostgREST's other 503",
      "/graphql/v1",
      { status: 503, json: { code: "PGRST001" } },
      "doors: GraphQL answers with no data",
      "it answered HTTP 503, code PGRST001, a server error, which proves nothing: run the probe again",
    ],
    [
      "REST's root names PGRST002 with a 500",
      "/rest/v1/",
      { status: 500, json: { code: "PGRST002" } },
      "doors: REST's root refuses the publishable key",
      "it answered HTTP 500, code PGRST002, a server error, which proves nothing: run the probe again",
    ],
    [
      "REST answers a 503 whose code isn't PostgREST's, printing no word of it",
      "/rest/v1/session",
      { status: 503, json: { code: "a secret word" } },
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
      "it answered HTTP 500, code PGRST002, a server error, which proves nothing: run the probe again",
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
    const checks = await doorChecks(fetch, REF, KEY, ["session"], true);
    expect(checks.filter((check) => !check.ok)).toEqual([{ name, ok: false, note }]);
  });

  it("takes Storage's own refusal as closed, and no answer as a failure", async () => {
    const refused = project((call) =>
      call.url.endsWith("/storage/v1/bucket")
        ? { status: 400, json: { statusCode: "403", error: "Unauthorized" } }
        : undefined,
    );
    expect((await doorChecks(refused.fetch, REF, KEY, [], true)).every((check) => check.ok)).toBe(true);
    const silent = recordingFetch((call) =>
      call.url.endsWith("/auth/v1/settings") ? { status: 200, json: { disable_signup: true } } : undefined,
    );
    const checks = await doorChecks(silent.fetch, REF, KEY, ["session"], true);
    expect(checks.filter((check) => !check.ok).map((check) => check.note)).toEqual([
      "no answer",
      "no answer",
      "no answer",
      "no answer",
    ]);
  });
});

describe("the whole probe", () => {
  const closedDatabase: DatabaseReport = {
    checks: [{ name: "database: nothing in app is open to anon, authenticated, service_role or PUBLIC", ok: true }],
    tables: ["session"],
  };
  /**
   * Supabase with the Data API's settings answering `schemas`, PostgREST without a cache, Auth holding
   * no user, and Storage as it should be (`storageProject`), which the secret key's calls reach.
   */
  const supabase = (schemas: string) => {
    const storage = storageProject();
    const rest = project((call) =>
      call.url.startsWith("https://api.supabase.com/")
        ? { status: 200, json: { db_schema: schemas } }
        : postgrestWithoutCache(call),
    );
    const users = recordingFetch(() => ({ status: 200, json: { users: [] } }));
    const fetch: typeof globalThis.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.startsWith(`https://${REF}.supabase.co/auth/v1/admin/users`)) return users.fetch(input, init);
      const publishableList = url === `${BASE}/bucket` && new Headers(init?.headers).get("apikey") === KEY;
      return (url.startsWith(BASE) && !publishableList ? storage.fetch : rest.fetch)(input, init);
    };
    return { fetch, calls: rest.calls, storage, users };
  };
  const secrets = { accessToken: TOKEN, publishableKey: KEY, secretKey: SECRET };

  it("asks the settings, the database, the doors, then Auth's users and Storage with the secret key, in order", async () => {
    const { fetch, calls, storage, users } = supabase("pg_pgrst_no_exposed_schemas");
    const order: string[] = [];
    const checks = await probeChecks(fetch, REF, secrets, storage.tools, () => {
      order.push(`database after ${String(calls.length)} calls`);
      return Promise.resolve(closedDatabase);
    });
    expect(order).toEqual(["database after 1 calls"]);
    expect(checks.slice(0, 10).map(reportLine)).toEqual([
      "ok    settings: the Data API exposes no schema (db_schema is the platform's stand-in for none)",
      "ok    database: nothing in app is open to anon, authenticated, service_role or PUBLIC",
      "ok    doors: Auth's public settings answer the publishable key, so the refusals below are the doors'",
      "ok    doors: Supabase Auth takes no sign-up, so nobody outside becomes `authenticated`",
      `ok    doors: REST refuses app.session (${withoutCache})`,
      `ok    doors: REST's root refuses the publishable key (${withoutCache})`,
      `ok    doors: GraphQL answers with no data (${withoutCache})`,
      "ok    doors: Storage lists no bucket to the publishable key",
      "ok    doors: Supabase Auth holds no user, so nobody is `authenticated`",
      "ok    storage: the secret key lists the buckets, so the refusals below are Storage's",
    ]);
    // Storage's checks, all of them, as they run alone on a Storage as it should be.
    const alone = storageProject();
    expect(checks.slice(9)).toEqual(
      await storageChecks(alone.fetch, REF, { secretKey: SECRET, publishableKey: KEY }, alone.tools),
    );
    expect(checks.every((check) => check.ok)).toBe(true);
    expect(users.calls.map((call) => call.headers["apikey"])).toEqual([SECRET]);
    expect(storage.stored()).toBeUndefined();
    // The secret key goes only to Storage and Auth's admin list; the publishable key to the doors.
    expect(calls.some((call) => call.headers["apikey"] === SECRET)).toBe(false);
  });

  it("fails on sign-ups on or a user in Auth, naming neither key", async () => {
    const { storage } = supabase("pg_pgrst_no_exposed_schemas");
    const open = project((call) => {
      if (call.url.startsWith("https://api.supabase.com/"))
        return { status: 200, json: { db_schema: "pg_pgrst_no_exposed_schemas" } };
      if (call.url.endsWith("/auth/v1/settings")) return { status: 200, json: { disable_signup: false } };
      if (call.url.includes("/auth/v1/admin/users")) return { status: 200, json: { users: [{ id: "u" }] } };
      return postgrestWithoutCache(call);
    });
    const fetch: typeof globalThis.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : input.toString();
      const publishableList = url === `${BASE}/bucket` && new Headers(init?.headers).get("apikey") === KEY;
      return (url.startsWith(BASE) && !publishableList ? storage.fetch : open.fetch)(input, init);
    };
    const checks = await probeChecks(fetch, REF, secrets, storage.tools, () => Promise.resolve(closedDatabase));
    expect(checks.filter((check) => !check.ok).map((check) => check.name)).toEqual([
      "doors: Supabase Auth takes no sign-up, so nobody outside becomes `authenticated`",
      "doors: Supabase Auth holds no user, so nobody is `authenticated`",
    ]);
    for (const line of checks.map(reportLine)) {
      expect(line).not.toContain(SECRET);
      expect(line).not.toContain(KEY);
    }
  });

  it.each([
    ["the settings expose a schema", "app", closedDatabase],
    [
      "a database check failed",
      "",
      {
        checks: [{ name: "database: x", ok: false, note: "authenticator's own setting exposes 1 schema" }],
        tables: ["session"],
      },
    ],
  ])("fails PGRST002 at every PostgREST door when %s", async (_, schemas, database) => {
    const { fetch, storage } = supabase(schemas);
    const checks = await probeChecks(fetch, REF, secrets, storage.tools, () => Promise.resolve(database));
    const doors = checks.filter((check) => check.name.startsWith("doors: ") && !check.ok).map((check) => check.name);
    expect(doors).toEqual([
      "doors: REST refuses app.session",
      "doors: REST's root refuses the publishable key",
      "doors: GraphQL answers with no data",
    ]);
  });
});

describe("Supabase Auth's sign-ups", () => {
  it("pass only when its settings say they are off", () => {
    expect(signUpCheck({ disable_signup: true, external: { email: true } })).toEqual({
      name: "doors: Supabase Auth takes no sign-up, so nobody outside becomes `authenticated`",
      ok: true,
    });
    const on = signUpCheck({ disable_signup: false });
    expect(on.ok).toBe(false);
    expect(on.note).toMatch(/sign-ups are on/u);
    for (const silent of [{}, undefined, null, [], { disable_signup: "true" }]) {
      expect(signUpCheck(silent)).toMatchObject({ ok: false, note: "its settings don't say whether sign-ups are on" });
    }
  });
  it("fail when anonymous sign-ins are on, even with sign-ups off", () => {
    const anonymous = signUpCheck({ disable_signup: true, external: { anonymous_users: true } });
    expect(anonymous.ok).toBe(false);
    expect(anonymous.note).toMatch(/anonymous sign-ins are on/u);
    expect(signUpCheck({ disable_signup: true, external: { anonymous_users: false } }).ok).toBe(true);
  });
});

// ---- Storage, with the secret key: a fake of Storage as it should be, with faults on demand.

const SECRET = "sb_secret_AbCdEf0123456789_xyz";
const BASE = `https://${REF}.supabase.co/storage/v1`;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const FILE = `${"ab".repeat(12)}.png`;
const SIGNED_TOKEN = "eyJhbGciOiJIUzI1NiJ9.signed.token";
const BATCH_TOKEN = "eyJhbGciOiJIUzI1NiJ9.batch.token";
const asWanted = () => [
  {
    id: "monbro-private",
    public: false,
    file_size_limit: 10_000_000,
    allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "application/pdf", "audio/mp4"],
  },
  { id: "monbro-public", public: true, file_size_limit: 2_000_000, allowed_mime_types: ["image/jpeg"] },
];
/** Storage's refusals as it sends them: HTTP 400, its own status and code in the body. */
const notFound = { status: 400, json: { statusCode: "404", error: "not_found", message: "Object not found" } };
const forbidden = { status: 400, json: { statusCode: "403", error: "Unauthorized", message: "new row violates" } };
const expired = { status: 400, json: { statusCode: "400", error: "InvalidJWT", message: '"exp" claim timestamp' } };

type Fault =
  | "second public bucket"
  | "wrong size"
  | "no private bucket"
  | "put refused"
  | "put unanswered"
  | "put server error"
  | "read back fails"
  | "publishable reads"
  | "publishable key refused"
  | "publishable limited"
  | "public address proxy refusal"
  | "public address serves"
  | "own list misses"
  | "publishable lists"
  | "signed URL outlives its expiry"
  | "expired refusal not Storage's"
  | "signed URL doesn't read"
  | "download shown"
  | "download unnamed"
  | "download sniffed"
  | "batch refused"
  | "batch unsigned"
  | "removal refused"
  | "list refused";

/** A Storage as it should be, but for `fault`; `slept` says whether the probe waited past the expiry. */
function storageProject(fault?: Fault) {
  let stored: Uint8Array | undefined;
  let slept = false;
  const SIGNED = "/object/sign/monbro-private/";
  const recording = recordingFetch((call) => {
    const asSecret = call.headers["apikey"] === SECRET;
    const asPublishable = call.headers["apikey"] === KEY;
    expect(call.redirect).toBe("error");
    const url = call.url;
    if (url === `${BASE}/bucket` && call.method === "GET") {
      if (fault === "list refused") return { status: 401, json: { message: "Invalid API key" } };
      let buckets: object[] = asWanted();
      if (fault === "second public bucket")
        buckets = [...buckets, { id: "photos", public: true, file_size_limit: null, allowed_mime_types: null }];
      if (fault === "wrong size")
        buckets = buckets.map((b, i) => (i === 0 ? { ...b, file_size_limit: 50_000_000 } : b));
      if (fault === "no private bucket") buckets = buckets.slice(1);
      return asSecret ? { status: 200, json: buckets } : forbidden;
    }
    if (url === `${BASE}/object/monbro-private/probe/${FILE}` && call.method === "POST") {
      if (fault === "put refused" || !asSecret) return forbidden;
      expect(call.headers["content-type"]).toBe("image/png");
      expect(call.headers["cache-control"]).toBe("no-store");
      stored = call.bytes;
      if (fault === "put unanswered") return undefined;
      if (fault === "put server error") return { status: 503, json: {} };
      return { status: 200, json: { Key: "x" } };
    }
    if (url === `${BASE}/object/authenticated/monbro-private/probe/${FILE}`) {
      if (stored === undefined) return notFound;
      if (asSecret) return fault === "read back fails" ? { status: 500, json: {} } : { status: 200, bytes: stored };
      if (asPublishable && fault === "publishable reads") return { status: 200, bytes: stored };
      if (asPublishable && fault === "publishable key refused") return { status: 401, json: { message: "no" } };
      if (asPublishable && fault === "publishable limited") return { status: 429, json: {} };
      return notFound;
    }
    if (url === `${BASE}/object/public/monbro-private/probe/${FILE}`) {
      if (fault === "public address proxy refusal") return { status: 403, json: undefined };
      return fault === "public address serves" && stored !== undefined ? { status: 200, bytes: stored } : notFound;
    }
    if (url === `${BASE}/object/list/monbro-private` && call.method === "POST") {
      expect(JSON.parse(call.body ?? "{}")).toEqual({ prefix: "probe/", limit: 100, offset: 0 });
      if (asSecret) {
        return { status: 200, json: stored !== undefined && fault !== "own list misses" ? [{ name: FILE }] : [] };
      }
      expect(asPublishable).toBe(true);
      return { status: 200, json: fault === "publishable lists" && stored !== undefined ? [{ name: FILE }] : [] };
    }
    if (url === `${BASE}/object/sign/monbro-private/probe/${FILE}` && call.method === "POST") {
      expect(JSON.parse(call.body ?? "{}")).toEqual({ expiresIn: SIGNED_SECONDS });
      const path = url.slice(BASE.length);
      return asSecret ? { status: 200, json: { signedURL: `${path}?token=${SIGNED_TOKEN}` } } : forbidden;
    }
    // The API's batch signature (signReads): each path with its URL, or with an error and none.
    if (url === `${BASE}/object/sign/monbro-private` && call.method === "POST") {
      expect(JSON.parse(call.body ?? "{}")).toEqual({ expiresIn: BATCH_SECONDS, paths: [`probe/${FILE}`] });
      if (!asSecret || fault === "batch refused")
        return { status: 400, json: { statusCode: "403", error: "Unauthorized" } };
      const signedURL = `/object/sign/monbro-private/probe/${FILE}?token=${BATCH_TOKEN}`;
      return {
        status: 200,
        json: [
          fault === "batch unsigned"
            ? {
                path: `probe/${FILE}`,
                signedURL: null,
                error: "Either the object does not exist or you do not have access to it",
              }
            : { path: `probe/${FILE}`, signedURL, error: null },
        ],
      };
    }
    if (url.startsWith(`${BASE}${SIGNED}`) && call.method === "GET") {
      const download = new URL(url).searchParams.get("download");
      expect(new URL(url).searchParams.get("token")).toBe(download === null ? SIGNED_TOKEN : BATCH_TOKEN);
      if (stored === undefined) return notFound;
      if (fault === "signed URL doesn't read") return forbidden;
      if (download !== null && !slept) {
        expect(download).toBe(FILE);
        const headers: Record<string, string> =
          fault === "download unnamed"
            ? {}
            : {
                "content-disposition": `${fault === "download shown" ? "inline" : "attachment"}; filename=${download}`,
              };
        if (fault === "download sniffed") headers["x-content-type-options"] = "nosniff";
        return { status: 200, bytes: stored, headers };
      }
      if (!slept || fault === "signed URL outlives its expiry") return { status: 200, bytes: stored };
      return fault === "expired refusal not Storage's" ? { status: 404, json: undefined } : expired;
    }
    if (url === `${BASE}/object/monbro-private` && call.method === "DELETE") {
      expect(JSON.parse(call.body ?? "{}")).toEqual({ prefixes: [`probe/${FILE}`] });
      if (fault === "removal refused") return { status: 500, json: {} };
      stored = undefined;
      return { status: 200, json: [{ name: "x" }] };
    }
    return { status: 404, json: { statusCode: "404" } };
  });
  const held: string[] = [];
  const tools = {
    random: (bytes: number) => Buffer.alloc(bytes, 0xab),
    sleep: (ms: number) => {
      expect(ms).toBe(PAST_EXPIRY_MS);
      slept = true;
      return Promise.resolve();
    },
    hold: (value: string) => held.push(value),
  };
  return { ...recording, tools, held, stored: () => stored, slept: () => slept };
}

describe("Storage, with the secret key", () => {
  const supabase = storageProject;

  const run = (fake: ReturnType<typeof supabase>) =>
    storageChecks(fake.fetch, REF, { secretKey: SECRET, publishableKey: KEY }, fake.tools);

  const NAMES = {
    control: "storage: the secret key lists the buckets, so the refusals below are Storage's",
    onePublic: "storage: no bucket is public but monbro-public",
    asMade: "storage: monbro-private and monbro-public are as ops storage makes them, and no other bucket is there",
    put: "storage: the secret key puts a test object in monbro-private (the control)",
    back: "storage: the secret key reads the test object back (the control)",
    peek: "storage: the publishable key can't read the test object",
    bare: "storage: nobody reads the test object at the public address",
    listControl: "storage: the secret key lists the test object (the control)",
    list: "storage: the publishable key lists nothing in monbro-private",
    sign: "storage: the secret key signs a read URL that reads the test object",
    download:
      "storage: a read URL signed in a batch, as the API signs them, serves the test object as an attachment with a download name (Studio's document reads)",
    after: "storage: the signed URL stops reading it after its expiry, despite Supabase's CDN (ADR-010)",
    gone: "storage: the test object is removed, and gone",
  } as const;
  const NOT_ASKED = "not asked: its control failed, so a refusal would prove nothing";

  it("pass on a project as it should be, in order, and leave nothing behind", async () => {
    const fake = supabase();
    const checks = await run(fake);
    expect(checks.map((check) => [check.ok, check.name])).toEqual(Object.values(NAMES).map((name) => [true, name]));
    expect(checks.find((check) => check.name === NAMES.download)?.note).toBe("without nosniff");
    expect(fake.stored()).toBeUndefined();
    const put = fake.calls.find((call) => call.method === "POST" && call.url.includes("/object/monbro-private/"));
    expect([...(put?.bytes ?? []).slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect(fake.held).toHaveLength(4);
    expect(fake.held[0]).toContain(`token=${SIGNED_TOKEN}`);
    expect(fake.held[1]).toBe(SIGNED_TOKEN);
    expect(fake.held[2]).toContain(`token=${BATCH_TOKEN}`);
    expect(fake.held[3]).toBe(BATCH_TOKEN);
    const lines = checks.map(reportLine).join("\n");
    for (const secret of [SECRET, KEY, "token=", SIGNED_TOKEN, BATCH_TOKEN, "probe/", "abababab"])
      expect(lines).not.toContain(secret);
  });

  it("fail on a second public bucket, in the two checks of the buckets, and go on", async () => {
    const fake = supabase("second public bucket");
    const checks = await run(fake);
    expect(checks.filter((check) => !check.ok)).toEqual([
      { name: NAMES.onePublic, ok: false, note: "1 other bucket is public" },
      { name: NAMES.asMade, ok: false, note: "1 other bucket is there, which ops storage doesn't make (1 public)" },
    ]);
    expect(checks).toHaveLength(13);
    expect(reportLine(checks[2] ?? { name: "", ok: true })).not.toContain("photos");
  });

  it.each([
    ["wrong size", NAMES.asMade, "monbro-private differs: its size limit"],
    ["publishable reads", NAMES.peek, "it answered HTTP 200"],
    ["publishable key refused", NAMES.peek, "it answered HTTP 401: the key itself was refused, which proves nothing"],
    ["publishable limited", NAMES.peek, "it answered HTTP 429: Storage limited the probe: run it again"],
    ["public address serves", NAMES.bare, "it answered HTTP 200"],
    ["public address proxy refusal", NAMES.bare, "it answered HTTP 403"],
    ["publishable lists", NAMES.list, "it listed 1 object"],
    [
      "signed URL outlives its expiry",
      NAMES.after,
      "it answered HTTP 200, 10 seconds after its expiry: ADR-010 then serves private files through the API",
    ],
    [
      "expired refusal not Storage's",
      NAMES.after,
      "it answered HTTP 404, 10 seconds after its expiry: ADR-010 then serves private files through the API",
    ],
    ["removal refused", NAMES.gone, "it answered HTTP 500, a server error, which proves nothing: run the probe again"],
    ["download shown", NAMES.download, "it came not as an attachment"],
    ["download unnamed", NAMES.download, "it came with no Content-Disposition"],
    ["batch refused", NAMES.download, "it answered HTTP 400 (Storage: 403 Unauthorized)"],
    ["batch unsigned", NAMES.download, "its batch answer has no signed URL of the test object"],
  ] as const)("fail on %s, in that check alone, and still remove the object", async (fault, name, note) => {
    const fake = supabase(fault);
    const checks = await run(fake);
    expect(checks.filter((check) => !check.ok)).toEqual([{ name, ok: false, note }]);
    expect(checks).toHaveLength(13);
    expect(fake.calls.some((call) => call.method === "DELETE")).toBe(true);
  });

  it.each([
    [
      "read back fails",
      NAMES.back,
      "it answered HTTP 500, a server error, which proves nothing: run the probe again",
      [NAMES.peek, NAMES.bare],
    ],
    ["own list misses", NAMES.listControl, "its list hasn't the test object", [NAMES.list]],
    [
      "signed URL doesn't read",
      NAMES.sign,
      "it answered HTTP 400 (Storage: 403 Unauthorized)",
      [NAMES.download, NAMES.after],
    ],
  ] as const)(
    "fail on %s, in its control, and leave what depends on it not asked",
    async (fault, control, note, dependents) => {
      const fake = supabase(fault);
      const checks = await run(fake);
      expect(checks.filter((check) => !check.ok)).toEqual([
        { name: control, ok: false, note },
        ...dependents.map((name) => ({ name, ok: false, note: NOT_ASKED })),
      ]);
      expect(checks).toHaveLength(13);
      expect(fake.calls.some((call) => call.method === "DELETE")).toBe(true);
      if (fault === "signed URL doesn't read") expect(fake.slept()).toBe(false);
    },
  );

  it("note a nosniff header with the attachment, which isn't asked", async () => {
    const checks = await run(supabase("download sniffed"));
    expect(checks.every((check) => check.ok)).toBe(true);
    expect(checks.find((check) => check.name === NAMES.download)?.note).toBe("with nosniff");
  });

  it("stop at the control when the key lists nothing, asking nothing more", async () => {
    const fake = supabase("list refused");
    const checks = await run(fake);
    expect(checks).toEqual([{ name: NAMES.control, ok: false, note: "it answered HTTP 401" }]);
    expect(fake.calls).toHaveLength(1);
  });

  it("put no object without the private bucket, nor when Storage refuses it, and remove nothing then", async () => {
    const missing = supabase("no private bucket");
    const noBucket = await run(missing);
    expect(noBucket.at(-1)).toEqual({
      name: "storage: the test object",
      ok: false,
      note: "monbro-private isn't there to hold it: run ops storage",
    });
    expect(missing.calls.filter((call) => call.method !== "GET")).toHaveLength(0);

    const refused = supabase("put refused");
    const checks = await run(refused);
    expect(checks.at(-1)).toEqual({
      name: NAMES.put,
      ok: false,
      note: "it answered HTTP 400 (Storage: 403 Unauthorized)",
    });
    expect(refused.calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it.each([
    ["put unanswered", "no answer"],
    ["put server error", "it answered HTTP 503, a server error, which proves nothing: run the probe again"],
  ] as const)("on %s, ask nothing more of the object but still remove it, which may be there", async (fault, note) => {
    const fake = supabase(fault);
    const checks = await run(fake);
    expect(checks.slice(3)).toEqual([
      { name: NAMES.put, ok: false, note },
      { name: NAMES.gone, ok: true },
    ]);
    expect(fake.stored()).toBeUndefined();
  });
});

describe("Supabase Auth's users, with the secret key", () => {
  const SECRET = "sb_secret_AbCdEf0123456789_xyz";
  const URL_USERS = `https://${REF}.supabase.co/auth/v1/admin/users?page=1&per_page=1`;
  const NAME = "doors: Supabase Auth holds no user, so nobody is `authenticated`";
  const ask = (reply: { status: number; json?: unknown } | undefined) => {
    const fake = recordingFetch((call) => {
      expect(call.url).toBe(URL_USERS);
      expect(call.headers["apikey"]).toBe(SECRET);
      expect(call.redirect).toBe("error");
      return reply;
    });
    return authUsersCheck(fake.fetch, REF, SECRET);
  };

  it("pass on an empty list, and fail on a user, naming none", async () => {
    expect(await ask({ status: 200, json: { users: [], aud: "authenticated" } })).toEqual({ name: NAME, ok: true });
    const one = await ask({ status: 200, json: { users: [{ id: "u1", phone: "22670000001", email: "a@b.c" }] } });
    expect(one).toEqual({
      name: NAME,
      ok: false,
      note: "it holds at least one user, though Mon Bro signs nobody in through Supabase Auth",
    });
    for (const leak of ["u1", "22670000001", "a@b.c"]) expect(reportLine(one)).not.toContain(leak);
  });

  it("fail on a refusal, a server error, no answer, or an answer that isn't a list", async () => {
    expect(await ask({ status: 401, json: {} })).toMatchObject({ ok: false, note: "it answered HTTP 401" });
    expect((await ask({ status: 500, json: {} })).note).toMatch(/a server error/u);
    expect(await ask(undefined)).toMatchObject({ ok: false, note: "no answer" });
    expect(await ask({ status: 200, json: { users: "none" } })).toMatchObject({
      ok: false,
      note: "its answer isn't a list of users",
    });
  });
});
