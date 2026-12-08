// `supabase-probe`: proves that `dev`'s Supabase project is closed (T15; docs/plans/stage-0-ops.md
// section 2; docs/TECH-DESIGN.md sections 1 and 11). Three layers, each a list of named checks; a
// run passes only if every check does. Adapted from Tadayo's tools/ops/src/supabase-probe.ts and
// supabase.ts (beurni2/tadayo at 9e4fda0, ADR-018), less what needs the service key.
// - `dataApiChecks`: the project's own settings, through the Management API, with a token scoped to
//   "Data API config: Read only": the Data API exposes no schema.
// - `databaseChecks`: the project's Postgres as `monbro_app` reads it: nothing in `app` is open to
//   `anon`, `authenticated`, `service_role` or PUBLIC (the migrations' own `closedProblems`); none of
//   Supabase's API roles belongs to `monbro_app`; Storage's tables have row-level security on and no
//   policy; and the role the Data API connects as has no setting of its own that names a schema
//   (it would win over the project's list, which `dataApiChecks` reads).
// - `doorChecks`: Supabase's three public doors, REST, GraphQL and Storage, asked with the
//   publishable key. REST refuses (a 4xx) the root and every table of `app`, since any answer at all
//   means the schema is served; GraphQL refuses or answers with no data; Storage refuses or lists
//   nothing. A server error (5xx) proves nothing either way, so it fails the check, with one
//   exception: PostgREST's own 503 with code PGRST002, its answer while it holds no schema cache,
//   counts as closed at REST and GraphQL when every check before the doors passed, so no list
//   exposes a schema (`noSchemaCache`). First, a control: Auth's public settings must answer the key, so a refusal below isn't merely a
//   key the gateway doesn't know.
//
// Stage 0's probe runs on the runner, since nothing on `dev` holds the service key yet; the checks
// that need it (a probe user, a test object, the controls that show a refusal would have seen
// something) arrive with Storage, and so does the key on Fly. So does the check that no bucket is
// public (a public bucket's objects are served past row-level security): the publishable key sees
// no bucket under row-level security either way, and `dev` has none until uploads. No check's name
// or note holds a key, a token or a word of an answer's body: statuses, codes and counts only (T57).

import { closedProblems } from "@monbro/api";
import type postgres from "postgres";
import { projectRef } from "./environment.ts";

export interface Check {
  readonly name: string;
  readonly ok: boolean;
  /** What the project answered, in words that carry no key, token or body. */
  readonly note?: string;
}

/** One line of the report for a check: what it was, and what was seen (why it failed, or how it passed). */
export function reportLine(check: Check): string {
  if (check.ok) return `ok    ${check.name}${check.note === undefined ? "" : ` (${check.note})`}`;
  return `FAIL  ${check.name}${check.note === undefined ? "" : `: ${check.note}`}`;
}

const pass = (name: string, note?: string): Check =>
  note === undefined ? { name, ok: true } : { name, ok: true, note };
const fail = (name: string, note: string): Check => ({ name, ok: false, note });

interface Reply {
  readonly status: number;
  readonly json: unknown;
}

const TIMEOUT_MS = 20_000;
const NO_ANSWER = "no answer";

/** One call, its body read whole and kept from every message; undefined when nothing answered in time. */
async function ask(fetcher: typeof fetch, url: string, init: RequestInit): Promise<Reply | undefined> {
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: response.status, json };
  } catch {
    return undefined;
  }
}

const field = (json: unknown, key: string): unknown =>
  typeof json === "object" && json !== null && !Array.isArray(json)
    ? (json as Record<string, unknown>)[key]
    : undefined;

/** The schemas a PostgREST list names: `pg_pgrst_no_exposed_schemas` is the platform's stand-in for none. */
function schemasOf(list: string): string[] {
  return list
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "" && name !== "pg_pgrst_no_exposed_schemas");
}

const plainName = (name: string) => (/^[A-Za-z_][A-Za-z0-9_$]{0,62}$/u.test(name) ? name : "a schema with an odd name");

// ---- The project's own settings.

const DATA_API = "settings: the Data API exposes no schema";

/**
 * Asks the Management API which schemas the project's Data API exposes: off is an empty list or the
 * platform's stand-in for none. The answer carries the project's JWT secret, so the token that reads
 * it is as strong as that secret (docs/plans/stage-0-ops.md section 4): the secret goes to `hold`
 * before anything else is read, so no line can print it, and the answer is read for `db_schema`
 * and for nothing else.
 */
export async function dataApiChecks(
  fetcher: typeof fetch,
  ref: string,
  accessToken: string,
  hold: (value: string) => void,
): Promise<Check[]> {
  projectRef(ref);
  const reply = await ask(fetcher, `https://api.supabase.com/v1/projects/${ref}/postgrest`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (reply === undefined) return [fail(DATA_API, `the Management API: ${NO_ANSWER}`)];
  const secret = field(reply.json, "jwt_secret");
  if (typeof secret === "string" && secret !== "") hold(secret);
  if (reply.status !== 200) return [fail(DATA_API, `the Management API answered HTTP ${String(reply.status)}`)];
  const schemas = field(reply.json, "db_schema");
  if (typeof schemas !== "string") return [fail(DATA_API, "the Management API's answer names no db_schema")];
  const exposed = schemasOf(schemas);
  if (exposed.length > 0) return [fail(DATA_API, `it exposes ${exposed.map(plainName).join(", ")}`)];
  const standIn = schemas.split(",").some((name) => name.trim() === "pg_pgrst_no_exposed_schemas");
  return [pass(DATA_API, standIn ? "db_schema is the platform's stand-in for none" : "db_schema names no schema")];
}

// ---- The database, as `monbro_app`.

export interface DatabaseReport {
  readonly checks: Check[];
  /** The tables of `app`, which REST is asked for. */
  readonly tables: string[];
}

const SOME = 3;
const someOf = (items: readonly string[]) =>
  items.slice(0, SOME).join("; ") + (items.length > SOME ? `; and ${String(items.length - SOME)} more` : "");

export async function databaseChecks(sql: postgres.Sql | postgres.TransactionSql): Promise<DatabaseReport> {
  const checks: Check[] = [];

  const closed = "database: nothing in app is open to anon, authenticated, service_role or PUBLIC";
  const problems = await closedProblems(sql);
  checks.push(problems.length === 0 ? pass(closed) : fail(closed, someOf(problems)));

  const members = "database: none of anon, authenticated, service_role and authenticator belongs to monbro_app";
  const joined = await sql<{ name: string }[]>`
    SELECT r.rolname AS name FROM pg_catalog.pg_roles r
     WHERE r.rolname IN ('anon', 'authenticated', 'service_role', 'authenticator')
       AND pg_catalog.pg_has_role(r.oid, 'monbro_app'::pg_catalog.regrole, 'MEMBER')
     ORDER BY r.rolname`;
  checks.push(
    joined.length === 0 ? pass(members) : fail(members, `${joined.map((row) => row.name).join(", ")} can act as it`),
  );

  const tableRows = await sql<{ name: string }[]>`
    SELECT c.relname AS name FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
     ORDER BY c.relname`;
  const tables = tableRows.map((row) => row.name);
  const some = "database: app has tables for REST to be asked for";
  checks.push(tables.length > 0 ? pass(some) : fail(some, "it has none: has ops migrate run?"));

  const storage = await sql<{ name: string; rls: boolean; policies: string }[]>`
    SELECT c.relname AS name, c.relrowsecurity AS rls,
           (SELECT pg_catalog.count(*) FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid)::pg_catalog.text AS policies
      FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'storage' AND c.relname IN ('buckets', 'objects') AND c.relkind IN ('r', 'p')
     ORDER BY c.relname`;
  const found: string[] = [];
  for (const wanted of ["buckets", "objects"]) {
    const row = storage.find((candidate) => candidate.name === wanted);
    if (row === undefined) found.push(`storage.${wanted} isn't there`);
    else {
      if (!row.rls) found.push(`storage.${wanted} has no row-level security`);
      if (row.policies !== "0")
        found.push(`storage.${wanted} has ${row.policies} ${row.policies === "1" ? "policy" : "policies"}`);
    }
  }
  const sealed = "database: Storage's buckets and objects have row-level security and no policy";
  checks.push(found.length === 0 ? pass(sealed) : fail(sealed, found.join("; ")));

  // The Data API reads its schemas from `authenticator`'s own settings when it has one, and they win
  // over the project's list. `pg_roles` shows only the cluster-wide row, and a setting for this
  // database alone wins over that, so the catalog is read. Counts only: no setting's value is printed.
  const override = await sql<{ setting: string }[]>`
    SELECT s.setting
      FROM pg_catalog.pg_db_role_setting r
     CROSS JOIN LATERAL pg_catalog.unnest(r.setconfig) AS s(setting)
     WHERE r.setrole = pg_catalog.to_regrole('authenticator')
       AND r.setdatabase IN (0, (SELECT d.oid FROM pg_catalog.pg_database d WHERE d.datname = pg_catalog.current_database()))
       AND pg_catalog.starts_with(s.setting, 'pgrst.db_schemas=')`;
  const exposed = override.flatMap((row) => schemasOf(row.setting.slice("pgrst.db_schemas=".length)));
  const role = "database: the role the Data API connects as has no setting of its own that exposes a schema";
  checks.push(
    exposed.length === 0
      ? pass(role)
      : fail(
          role,
          `authenticator's own setting exposes ${String(exposed.length)} ${exposed.length === 1 ? "schema" : "schemas"}`,
        ),
  );

  return { checks, tables };
}

// ---- The public doors, with the publishable key.

/** Storage answers its errors with its own status in the body's `statusCode`: 403 or 404 is its refusal. */
function refusedByStorage(reply: Reply): boolean {
  const code = field(reply.json, "statusCode");
  return code === "403" || code === "404" || code === 403 || code === 404;
}

const answered = (reply: Reply) => `it answered HTTP ${String(reply.status)}`;

/** A refusal is a 4xx. A 5xx is a server that failed, which shows nothing about the door. */
const refused = (reply: Reply) => reply.status >= 400 && reply.status < 500;

/** PostgREST's own error code, when the body has one: a code, never a word of the message (T57). */
function postgrestCode(reply: Reply): string | undefined {
  const code = field(reply.json, "code");
  return typeof code === "string" && /^PGRST\d{3}$/u.test(code) ? code : undefined;
}

const serverError = (reply: Reply) => {
  if (reply.status < 500) return undefined;
  const code = postgrestCode(reply);
  return `${answered(reply)}${code === undefined ? "" : `, code ${code}`}, a server error, which proves nothing: run the probe again`;
};

/**
 * PostgREST's answer to every request, the root included, while it holds no schema cache: HTTP 503,
 * code PGRST002. With the Data API off, Supabase keeps PostgREST running on a stand-in schema list,
 * `pg_pgrst_no_exposed_schemas`, that names no schema in the database, so it never loads a cache
 * (docs/LIMITATIONS.md, 2026-12-08). But any PostgREST without a cache answers the same, an open one
 * restarting or cut from its database too, so the answer alone proves nothing: it counts as closed
 * only when `settingsClosed`, every check before the doors having passed (the project's list and
 * `authenticator`'s own exposing no schema, nothing in `app` open). Then a PostgREST that loads a
 * cache loads one with no schema of ours in it. Any other 5xx still proves nothing.
 */
const noSchemaCache = (reply: Reply) => reply.status === 503 && postgrestCode(reply) === "PGRST002";
const NO_SCHEMA_CACHE = "HTTP 503, PGRST002: PostgREST holds no schema cache, and no list exposes a schema";

export async function doorChecks(
  fetcher: typeof fetch,
  ref: string,
  publishableKey: string,
  tables: readonly string[],
  /** Every check before the doors passed: the settings and the database expose no schema. */
  settingsClosed: boolean,
): Promise<Check[]> {
  const base = `https://${projectRef(ref)}.supabase.co`;
  // A publishable key is no JWT: the gateway takes it in `apikey`, and in `Authorization` only as the
  // same key again, as supabase-js sends it.
  const headers = { apikey: publishableKey, authorization: `Bearer ${publishableKey}` };
  const checks: Check[] = [];

  const control = "doors: Auth's public settings answer the publishable key, so the refusals below are the doors'";
  const settings = await ask(fetcher, `${base}/auth/v1/settings`, { headers });
  if (settings?.status !== 200) {
    checks.push(fail(control, settings === undefined ? NO_ANSWER : `${answered(settings)}; no door was asked`));
    return checks;
  }
  checks.push(pass(control));

  /** One door: `open` says why its answer is open, or nothing when it is closed. REST and GraphQL are PostgREST. */
  async function door(
    name: string,
    path: string,
    init: RequestInit,
    open: (reply: Reply) => string | undefined,
    postgrest: boolean,
  ) {
    const reply = await ask(fetcher, `${base}${path}`, init);
    if (postgrest && settingsClosed && reply !== undefined && noSchemaCache(reply)) {
      checks.push(pass(name, NO_SCHEMA_CACHE));
      return;
    }
    const why = reply === undefined ? NO_ANSWER : open(reply);
    checks.push(why === undefined ? pass(name) : fail(name, why));
  }

  // REST: only a refusal is closed. An answer, even an empty list, is the schema served.
  for (const table of tables) {
    await door(
      `doors: REST refuses app.${table}`,
      `/rest/v1/${encodeURIComponent(table)}?select=*&limit=1`,
      { headers: { ...headers, "accept-profile": "app" } },
      (reply) => {
        if (refused(reply)) return undefined;
        if (reply.status === 200 && Array.isArray(reply.json))
          return reply.json.length === 0 ? "it answered with a list, so app is served" : "it returned rows";
        return serverError(reply) ?? answered(reply);
      },
      true,
    );
  }
  await door(
    "doors: REST's root refuses the publishable key",
    "/rest/v1/",
    { headers },
    (reply) => (refused(reply) ? undefined : (serverError(reply) ?? answered(reply))),
    true,
  );
  await door(
    "doors: GraphQL answers with no data",
    "/graphql/v1",
    {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ query: "{ __typename }" }),
    },
    (reply) => {
      if (refused(reply)) return undefined;
      const failed = serverError(reply);
      if (failed !== undefined) return failed;
      const data = field(reply.json, "data");
      return typeof data === "object" && data !== null ? "it answered with data" : undefined;
    },
    true,
  );
  await door(
    "doors: Storage lists no bucket to the publishable key",
    "/storage/v1/bucket",
    { headers },
    (reply) => {
      if (refusedByStorage(reply)) return undefined;
      if (reply.status === 200 && Array.isArray(reply.json)) {
        const count = reply.json.length;
        return count === 0 ? undefined : `it listed ${String(count)} ${count === 1 ? "bucket" : "buckets"}`;
      }
      return answered(reply);
    },
    false,
  );
  return checks;
}

/**
 * The whole probe, in order: the settings, the database (as `readDatabase` reads it), then the doors,
 * told whether every check before them passed, which PostgREST's no-cache answer needs (`noSchemaCache`).
 */
export async function probeChecks(
  fetcher: typeof fetch,
  ref: string,
  secrets: { readonly accessToken: string; readonly publishableKey: string },
  hold: (value: string) => void,
  readDatabase: () => Promise<DatabaseReport>,
): Promise<Check[]> {
  const checks = await dataApiChecks(fetcher, ref, secrets.accessToken, hold);
  const report = await readDatabase();
  checks.push(...report.checks);
  const settingsClosed = checks.every((check) => check.ok);
  checks.push(...(await doorChecks(fetcher, ref, secrets.publishableKey, report.tables, settingsClosed)));
  return checks;
}
