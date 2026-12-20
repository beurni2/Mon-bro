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
//   (it would win over the project's list, which `dataApiChecks` reads); and `vector` is installed in
//   `extensions` at ci's version, its owner a superuser, `monbro_app` using it alone (`vectorProblems`).
//   Beside them, one reading (`vectorReading`): the Postgres major and the `vector` extension's versions
//   the project offers and holds, printed for ci's image (ADR-048) and never counted as a check.
// - `doorChecks`: Supabase's three public doors, REST, GraphQL and Storage, asked with the
//   publishable key. REST refuses (a 4xx) the root and every table of `app`, since any answer at all
//   means the schema is served; GraphQL refuses or answers with no data; Storage refuses or lists
//   nothing. A server error (5xx) proves nothing either way, so it fails the check, with one
//   exception: PostgREST's own 503 with code PGRST002, its answer while it holds no schema cache,
//   counts as closed at REST and GraphQL when every check before the doors passed, so no list
//   exposes a schema (`noSchemaCache`). First, a control: Auth's public settings must answer the key, so a refusal below isn't merely a
//   key the gateway doesn't know.
//
//   Among the doors, `signUpCheck`: Auth's public settings say sign-ups and anonymous sign-ins are
//   off, which stands in for the probe user `docs/plans/stage-0-ops.md` once named.
// - With Supabase's secret key, which ADR-038 gives the probe's jobs in GitHub's environment `dev`
//   (slice 5u wired these in; `docs/plans/stage-1-uploads.md`): `authUsersCheck`, Auth holds no user;
//   and `storageChecks`, the buckets `ops storage` makes, a test object with the controls that show a
//   refusal would have seen something, a signed read URL's download served as an attachment, and
//   ADR-010's expiry of a signed read URL.
//
// The probe runs on the runner. No check's name or note holds a key, a token, a signed URL, an
// object's path or a word of an answer's body: statuses, codes and counts only (T57).

import { closedProblems, PRIVATE_BUCKET, PRIVATE_CACHE_CONTROL, PUBLIC_BUCKET } from "@monbro/api";
import type postgres from "postgres";
import { projectRef } from "./environment.ts";
import { askStorage, bucketProblems, bucketsOf, keyHeaders, storageBase, type StorageReply } from "./storage.ts";

export interface Check {
  readonly name: string;
  readonly ok: boolean;
  /** What the project answered, in words that carry no key, token or body. */
  readonly note?: string;
  /** A reading: what the project holds, printed, asserting nothing, never counted as a check. */
  readonly reading?: true;
}

/** One line of the report for a check: what it was, and what was seen (why it failed, or how it passed). */
export function reportLine(check: Check): string {
  if (check.reading === true) return `read  ${check.name}: ${check.note ?? "nothing"}`;
  if (check.ok) return `ok    ${check.name}${check.note === undefined ? "" : ` (${check.note})`}`;
  return `FAIL  ${check.name}${check.note === undefined ? "" : `: ${check.note}`}`;
}

const pass = (name: string, note?: string): Check =>
  note === undefined ? { name, ok: true } : { name, ok: true, note };
const fail = (name: string, note: string): Check => ({ name, ok: false, note });
const read = (name: string, note: string): Check => ({ name, ok: true, note, reading: true });

/** How a run ended: the checks counted and failed, and the readings beside them, which count for nothing. */
export function probeOutcome(checks: readonly Check[]): { checks: number; failed: number; readings: number } {
  const counted = checks.filter((check) => check.reading !== true);
  return {
    checks: counted.length,
    failed: counted.filter((check) => !check.ok).length,
    readings: checks.length - counted.length,
  };
}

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

  // Migration 0040's vectors need `vector`, which `ops bootstrap` installs as the admin (ADR-048): at the
  // version ci's image holds (tools/ci/toolchain.py's VECTOR_VERSION), in `extensions`, its owner a
  // superuser, so `monbro_app` uses its type and functions and can neither create nor own anything there
  // (T15; docs/plans/stage-2a-retrieval.md section 4).
  const [held] = await sql<VectorFacts[]>`
    SELECT e.extversion AS installed, n.nspname::text AS schema, r.rolsuper AS superuser,
           pg_catalog.has_schema_privilege(n.oid, 'USAGE') AS usage,
           pg_catalog.has_schema_privilege(n.oid, 'CREATE') AS creates,
           ((SELECT pg_catalog.count(*) FROM pg_catalog.pg_class c
              WHERE c.relnamespace = n.oid AND c.relowner = (SELECT u.oid FROM pg_catalog.pg_roles u WHERE u.rolname = CURRENT_USER))
            + (SELECT pg_catalog.count(*) FROM pg_catalog.pg_proc p
                WHERE p.pronamespace = n.oid AND p.proowner = (SELECT u.oid FROM pg_catalog.pg_roles u WHERE u.rolname = CURRENT_USER))
            + (SELECT pg_catalog.count(*) FROM pg_catalog.pg_type t
                WHERE t.typnamespace = n.oid AND t.typowner = (SELECT u.oid FROM pg_catalog.pg_roles u WHERE u.rolname = CURRENT_USER)))::int AS owned
      FROM pg_catalog.pg_extension e
      JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
      JOIN pg_catalog.pg_roles r ON r.oid = e.extowner
     WHERE e.extname = 'vector'`;
  const vectorFound = vectorProblems(held);
  checks.push(vectorFound.length === 0 ? pass(VECTOR_CHECK) : fail(VECTOR_CHECK, vectorFound.join("; ")));

  // A reading, not a check: the Postgres major and the `vector` versions the project offers and holds,
  // so that `ci`'s and the sessions' image matches them (ADR-048; docs/plans/stage-2a-api.md section 5,
  // slice 3a), and once installed, where and whose it is. Nothing here installs anything.
  checks.push(read(VECTOR, await vectorReading(sql)));

  return { checks, tables };
}

export const VECTOR = "reading: the Postgres and vector versions the project offers, for ci's image (ADR-048)";

/** The `vector` version ci's image holds and the probe asks of a project: tools/ci/toolchain.py's VECTOR_VERSION. */
export const VECTOR_VERSION = "0.8.2";

export const VECTOR_CHECK = `database: vector ${VECTOR_VERSION} is installed in extensions, a superuser's, monbro_app using it alone`;

/** What the vector check reads of the extension, as the probe's role; none when it isn't installed. */
export interface VectorFacts {
  readonly installed: string;
  readonly schema: string;
  readonly superuser: boolean;
  /** The probe's role's privileges on the extension's schema, and the objects it owns there. */
  readonly usage: boolean;
  readonly creates: boolean;
  readonly owned: number;
}

/** Why `vector` isn't as migration 0040 needs it: nothing when it is. Versions and names as read alone (T57). */
export function vectorProblems(facts: VectorFacts | undefined): string[] {
  if (facts === undefined) return ["vector isn't installed: has ops bootstrap run?"];
  const found: string[] = [];
  if (facts.installed !== VECTOR_VERSION) {
    const held = VERSION.test(facts.installed) ? `at ${facts.installed}` : "at a version not read as one";
    found.push(`vector is ${held}, not ${VECTOR_VERSION}`);
  }
  if (facts.schema !== "extensions") found.push(`vector is in ${nameOf(facts.schema)}, not extensions`);
  if (!facts.superuser) found.push("vector's owner isn't a superuser");
  if (!facts.usage) found.push("monbro_app has no USAGE on its schema");
  if (facts.creates) found.push("monbro_app may create in its schema");
  if (facts.owned > 0)
    found.push(`monbro_app owns ${String(facts.owned)} ${facts.owned === 1 ? "object" : "objects"} in its schema`);
  return found;
}

/**
 * What `vectorNote` reads: the server's major, and `vector`'s default and installed versions, if any;
 * once installed, its schema, its owner and whether that owner is a superuser.
 */
export interface VectorVersions {
  readonly major: string | null;
  readonly offered: string | null;
  readonly installed: string | null;
  readonly schema?: string | null;
  readonly owner?: string | null;
  readonly superuser?: boolean | null;
}

/** The reading, or "not read" when the catalog can't be read: it never stops the probe. */
async function vectorReading(sql: postgres.Sql | postgres.TransactionSql): Promise<string> {
  try {
    const [row] = await sql<
      {
        major: string | null;
        offered: string | null;
        installed: string | null;
        schema: string | null;
        owner: string | null;
        superuser: boolean | null;
      }[]
    >`
      SELECT (pg_catalog.current_setting('server_version_num')::int / 10000)::text AS major,
             (SELECT e.default_version FROM pg_catalog.pg_available_extensions e WHERE e.name = 'vector') AS offered,
             (SELECT e.installed_version FROM pg_catalog.pg_available_extensions e WHERE e.name = 'vector') AS installed,
             (SELECT n.nspname::text FROM pg_catalog.pg_extension e
                JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'vector') AS schema,
             (SELECT r.rolname::text FROM pg_catalog.pg_extension e
                JOIN pg_catalog.pg_roles r ON r.oid = e.extowner WHERE e.extname = 'vector') AS owner,
             (SELECT r.rolsuper FROM pg_catalog.pg_extension e
                JOIN pg_catalog.pg_roles r ON r.oid = e.extowner WHERE e.extname = 'vector') AS superuser`;
    return vectorNote(row ?? { major: null, offered: null, installed: null });
  } catch {
    // No word of the error: it could quote the catalog (T57).
    return "not read";
  }
}

const VERSION = /^\d{1,3}(?:\.\d{1,3}){0,3}$/u;
const versionOf = (value: string) => (VERSION.test(value) ? value : "at a version not read as one");
const NAME = /^[a-z_][a-z0-9_]{0,62}$/u;
const nameOf = (value: string) => (NAME.test(value) ? value : "a name not read as one");

/** Where an installed `vector` is and whose it is, as far as it was read. */
function placeOf(versions: VectorVersions): string {
  const schema = versions.schema == null ? "" : ` in ${nameOf(versions.schema)}`;
  if (versions.owner == null) return schema;
  const kind = versions.superuser === true ? ", a superuser" : versions.superuser === false ? ", not a superuser" : "";
  return `${schema}, owned by ${nameOf(versions.owner)}${kind}`;
}

/** The reading's note: versions as digits and dots alone, never anything else the catalog holds (T57). */
export function vectorNote(versions: VectorVersions): string {
  const server = versions.major === null ? "Postgres unread" : `Postgres ${versionOf(versions.major)}`;
  if (versions.offered === null) return `${server}; vector not offered`;
  const held =
    versions.installed === null ? "not installed" : `${versionOf(versions.installed)} installed${placeOf(versions)}`;
  return `${server}; vector ${versionOf(versions.offered)} offered, ${held}`;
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
  checks.push(signUpCheck(settings.json));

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

// ---- Supabase Auth's sign-ups, with the publishable key's answer.

const SIGN_UPS = "doors: Supabase Auth takes no sign-up, so nobody outside becomes `authenticated`";

/**
 * Mon Bro signs nobody in through Supabase Auth, so its public settings (`/auth/v1/settings`, the
 * doors' control) must say sign-ups are off, and anonymous sign-ins with them: otherwise anyone with
 * the publishable key could make an `authenticated` user. The database layer shows that role holds
 * no grant and Storage no policy; this keeps outsiders from holding it at all, and `authUsersCheck`
 * shows nobody holds it now.
 */
export function signUpCheck(settings: unknown): Check {
  const off = field(settings, "disable_signup");
  const anonymous = field(field(settings, "external"), "anonymous_users");
  if (anonymous === true) {
    return fail(
      SIGN_UPS,
      'its settings say anonymous sign-ins are on: turn off "Allow anonymous sign-ins" in Supabase Auth\'s settings',
    );
  }
  if (off === true) return pass(SIGN_UPS);
  if (off === false) {
    return fail(
      SIGN_UPS,
      'its settings say sign-ups are on: turn off "Allow new users to sign up" in Supabase Auth\'s settings',
    );
  }
  return fail(SIGN_UPS, "its settings don't say whether sign-ups are on");
}

const NO_USERS = "doors: Supabase Auth holds no user, so nobody is `authenticated`";

/**
 * Auth's admin list of users, asked with the secret key (ADR-038), holds nobody: with sign-ups off
 * (`signUpCheck`), no one outside is or becomes `authenticated`. One user is enough to fail, and the
 * line names none.
 */
export async function authUsersCheck(fetcher: typeof fetch, ref: string, secretKey: string): Promise<Check> {
  const reply = await askStorage(
    fetcher,
    `https://${projectRef(ref)}.supabase.co/auth/v1/admin/users?page=1&per_page=1`,
    {
      headers: keyHeaders(secretKey),
    },
  );
  if (reply === undefined) return fail(NO_USERS, NO_ANSWER);
  if (reply.status !== 200) return fail(NO_USERS, serverError(reply) ?? answered(reply));
  const users = field(reply.json, "users");
  if (!Array.isArray(users)) return fail(NO_USERS, "its answer isn't a list of users");
  return users.length === 0
    ? pass(NO_USERS)
    : fail(NO_USERS, "it holds at least one user, though Mon Bro signs nobody in through Supabase Auth");
}

// ---- Storage, with the secret key (ADR-038).

/** A 1-by-1 transparent PNG: the test object, of a type the private bucket takes. */
const TEST_OBJECT = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);
/** How long the signed read URL lives, and how long after that it is asked again. */
export const SIGNED_SECONDS = 10;
export const PAST_EXPIRY_MS = (SIGNED_SECONDS + 10) * 1000;
/** How long the read URL signed in a batch lives: long enough to read it once with its download name. */
export const BATCH_SECONDS = 60;

const sameBytes = (reply: StorageReply | undefined) =>
  reply !== undefined &&
  reply.status === 200 &&
  reply.bytes.length === TEST_OBJECT.length &&
  reply.bytes.every((byte, index) => byte === TEST_OBJECT[index]);

/** Storage's own words for an answer: its status and error code from the body, never its message (T57); a 5xx proves nothing. */
function storageAnswered(reply: StorageReply): string {
  const status = field(reply.json, "statusCode");
  const code = field(reply.json, "code") ?? field(reply.json, "error");
  const parts = [
    typeof status === "string" && /^[0-9]{3}$/u.test(status)
      ? status
      : typeof status === "number"
        ? String(status)
        : "",
    typeof code === "string" && /^[A-Za-z_]{1,40}$/u.test(code) ? code : "",
  ].filter((part) => part !== "");
  const said = `${answered(reply)}${parts.length === 0 ? "" : ` (Storage: ${parts.join(" ")})`}`;
  return reply.status >= 500 ? `${said}, a server error, which proves nothing: run the probe again` : said;
}

/** Storage's refusal of an expired signed URL: its JWT check, by the body's code. */
function expiredByStorage(reply: StorageReply): boolean {
  const code = field(reply.json, "code") ?? field(reply.json, "error");
  return typeof code === "string" && /^invalid_?jwt$/iu.test(code);
}

/**
 * Undefined when the reply is Storage's own refusal (`accepts`: by default its 403 or 404 in the
 * body), else why not. A 401 is the key refused at the gateway and a 429 a limit: neither says
 * anything about the door. A 5xx proves nothing, and anything else is an answer.
 */
function storageWhy(
  reply: StorageReply | undefined,
  accepts: (reply: StorageReply) => boolean = refusedByStorage,
): string | undefined {
  if (reply === undefined) return NO_ANSWER;
  if (reply.status === 401) return `${storageAnswered(reply)}: the key itself was refused, which proves nothing`;
  if (reply.status === 429) return `${storageAnswered(reply)}: Storage limited the probe: run it again`;
  if (reply.status >= 400 && reply.status < 500 && accepts(reply)) return undefined;
  return storageAnswered(reply);
}

/** A check that wasn't asked because its control failed: a refusal then would prove nothing. */
const notAsked = (name: string) => fail(name, "not asked: its control failed, so a refusal would prove nothing");

export interface StorageTools {
  /** `bytes` random bytes: the test object's name. */
  readonly random: (bytes: number) => Buffer;
  /** Waits `ms` milliseconds: past the signed URL's expiry. */
  readonly sleep: (ms: number) => Promise<void>;
  /** Tells the redactor of a value made here (the signed URL), so no line can print it. */
  readonly hold: (value: string) => void;
}

/**
 * Storage's checks, in order: the secret key lists the buckets (the control); none is public but
 * the derivatives'; both are as `ops storage` makes them; then a test object in the private bucket,
 * read back and listed with the key (the controls), refused to the publishable key and at the public
 * address, not listed to the publishable key, read through a signed URL before its expiry, served as
 * an attachment with a download name, and refused after it (ADR-010); and last, whatever failed before, the object removed and gone. A refusal counts
 * only as Storage's own, by its body's code; a check whose control failed is failed, not asked.
 */
export async function storageChecks(
  fetcher: typeof fetch,
  ref: string,
  keys: { readonly secretKey: string; readonly publishableKey: string },
  tools: StorageTools,
): Promise<Check[]> {
  const base = storageBase(ref);
  const secret = keyHeaders(keys.secretKey);
  const publishable = keyHeaders(keys.publishableKey);
  const checks: Check[] = [];

  const control = "storage: the secret key lists the buckets, so the refusals below are Storage's";
  const listed = await askStorage(fetcher, `${base}/bucket`, { headers: secret });
  const buckets = listed?.status === 200 ? bucketsOf(listed.json) : undefined;
  if (buckets === undefined) {
    checks.push(
      fail(
        control,
        listed === undefined
          ? NO_ANSWER
          : listed.status === 200
            ? "its answer isn't a list of buckets"
            : storageAnswered(listed),
      ),
    );
    return checks;
  }
  checks.push(pass(control));

  const open = buckets.filter((bucket) => bucket.public && bucket.id !== PUBLIC_BUCKET.id).length;
  const onePublic = `storage: no bucket is public but ${PUBLIC_BUCKET.id}`;
  checks.push(
    open === 0
      ? pass(onePublic)
      : fail(onePublic, `${String(open)} other ${open === 1 ? "bucket is" : "buckets are"} public`),
  );
  const problems = bucketProblems(buckets);
  const asMade = `storage: ${PRIVATE_BUCKET.id} and ${PUBLIC_BUCKET.id} are as ops storage makes them, and no other bucket is there`;
  checks.push(problems.length === 0 ? pass(asMade) : fail(asMade, problems.join("; ")));
  if (!buckets.some((bucket) => bucket.id === PRIVATE_BUCKET.id)) {
    checks.push(fail("storage: the test object", `${PRIVATE_BUCKET.id} isn't there to hold it: run ops storage`));
    return checks;
  }

  const file = `${tools.random(12).toString("hex")}.png`;
  const path = `probe/${file}`;
  const object = `${PRIVATE_BUCKET.id}/${path}`;
  const putName = `storage: the secret key puts a test object in ${PRIVATE_BUCKET.id} (the control)`;
  const put = await askStorage(fetcher, `${base}/object/${object}`, {
    method: "POST",
    headers: { ...secret, "content-type": "image/png", "cache-control": PRIVATE_CACHE_CONTROL, "x-upsert": "false" },
    body: TEST_OBJECT,
  });
  const putDone = put?.status === 200;
  checks.push(putDone ? pass(putName) : fail(putName, put === undefined ? NO_ANSWER : storageAnswered(put)));
  // Nothing was stored only when Storage answered a refusal; after no answer or a server error the
  // object may be there, so it is removed all the same.
  if (!putDone && put !== undefined && put.status < 500) return checks;

  try {
    if (!putDone) return checks;
    const back = await askStorage(fetcher, `${base}/object/authenticated/${object}`, { headers: secret });
    const backName = "storage: the secret key reads the test object back (the control)";
    const backDone = sameBytes(back);
    checks.push(
      backDone
        ? pass(backName)
        : fail(
            backName,
            back === undefined ? NO_ANSWER : back.status === 200 ? "other bytes came back" : storageAnswered(back),
          ),
    );

    const peekName = "storage: the publishable key can't read the test object";
    const bareName = "storage: nobody reads the test object at the public address";
    if (backDone) {
      const peek = storageWhy(
        await askStorage(fetcher, `${base}/object/authenticated/${object}`, { headers: publishable }),
      );
      checks.push(peek === undefined ? pass(peekName) : fail(peekName, peek));
      const bare = storageWhy(await askStorage(fetcher, `${base}/object/public/${object}`, {}));
      checks.push(bare === undefined ? pass(bareName) : fail(bareName, bare));
    } else {
      checks.push(notAsked(peekName), notAsked(bareName));
    }

    const listing = (headers: Record<string, string>) =>
      askStorage(fetcher, `${base}/object/list/${PRIVATE_BUCKET.id}`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ prefix: "probe/", limit: 100, offset: 0 }),
      });
    const listControlName = "storage: the secret key lists the test object (the control)";
    const own = await listing(secret);
    const ownDone =
      own?.status === 200 && Array.isArray(own.json) && own.json.some((item: unknown) => field(item, "name") === file);
    checks.push(
      ownDone
        ? pass(listControlName)
        : fail(
            listControlName,
            own === undefined
              ? NO_ANSWER
              : own.status === 200
                ? "its list hasn't the test object"
                : storageAnswered(own),
          ),
    );
    const listName = `storage: the publishable key lists nothing in ${PRIVATE_BUCKET.id}`;
    if (!ownDone) {
      checks.push(notAsked(listName));
    } else {
      const list = await listing(publishable);
      if (list !== undefined && list.status === 200 && Array.isArray(list.json)) {
        const count = list.json.length;
        checks.push(
          count === 0
            ? pass(listName, "an empty list")
            : fail(listName, `it listed ${String(count)} ${count === 1 ? "object" : "objects"}`),
        );
      } else {
        const listWhy = storageWhy(list);
        checks.push(listWhy === undefined ? pass(listName) : fail(listName, listWhy));
      }
    }

    const signName = "storage: the secret key signs a read URL that reads the test object";
    const downloadName =
      "storage: a read URL signed in a batch, as the API signs them, serves the test object as an attachment with a download name (Studio's document reads)";
    const afterName = "storage: the signed URL stops reading it after its expiry, despite Supabase's CDN (ADR-010)";
    const signed = await askStorage(fetcher, `${base}/object/sign/${object}`, {
      method: "POST",
      headers: { ...secret, "content-type": "application/json" },
      body: JSON.stringify({ expiresIn: SIGNED_SECONDS }),
    });
    const signedPath = signed?.status === 200 ? field(signed.json, "signedURL") : undefined;
    if (typeof signedPath !== "string" || !signedPath.startsWith(`/object/sign/${object}?`)) {
      checks.push(
        fail(
          signName,
          signed === undefined
            ? NO_ANSWER
            : signed.status === 200
              ? "its answer has no signed URL"
              : storageAnswered(signed),
        ),
        notAsked(downloadName),
        notAsked(afterName),
      );
    } else {
      const url = `${base}${signedPath}`;
      tools.hold(url);
      const token = new URL(url).searchParams.get("token");
      if (token !== null && token !== "") tools.hold(token);
      const before = await askStorage(fetcher, url, {});
      const beforeDone = sameBytes(before);
      checks.push(
        beforeDone ? pass(signName) : fail(signName, before === undefined ? NO_ANSWER : storageAnswered(before)),
      );
      if (!beforeDone) {
        checks.push(notAsked(downloadName), notAsked(afterName));
      } else {
        // As the API signs every read (services/api/src/storage/supabase.ts, signReads: one batch call)
        // and Studio reads a document (asAttachment): Storage's renderer sends Content-Disposition
        // attachment for `download`, so a browser saves the file and never shows it as a page. Whether a
        // nosniff header came too is noted, not asked: Storage's own code sends none, and an attachment
        // isn't shown whatever its type.
        const batch = await askStorage(fetcher, `${base}/object/sign/${PRIVATE_BUCKET.id}`, {
          method: "POST",
          headers: { ...secret, "content-type": "application/json" },
          body: JSON.stringify({ expiresIn: BATCH_SECONDS, paths: [path] }),
        });
        const item =
          batch?.status === 200 && Array.isArray(batch.json)
            ? (batch.json as unknown[]).find((each) => field(each, "path") === path)
            : undefined;
        const batchPath = field(item, "signedURL");
        if (
          typeof batchPath !== "string" ||
          !batchPath.startsWith(`/object/sign/${object}?`) ||
          !/[?&]token=[^&]+/u.test(batchPath)
        ) {
          checks.push(
            fail(
              downloadName,
              batch === undefined
                ? NO_ANSWER
                : batch.status === 200
                  ? "its batch answer has no signed URL of the test object"
                  : storageAnswered(batch),
            ),
          );
        } else {
          const batchUrl = `${base}${batchPath}`;
          tools.hold(batchUrl);
          const batchToken = new URL(batchUrl).searchParams.get("token");
          if (batchToken !== null && batchToken !== "") tools.hold(batchToken);
          const download = await askStorage(fetcher, `${batchUrl}&download=${file}`, {});
          const disposition = download?.headers.get("content-disposition") ?? "";
          const nosniff = download?.headers.get("x-content-type-options")?.trim().toLowerCase() === "nosniff";
          if (sameBytes(download) && /^attachment\b/iu.test(disposition)) {
            checks.push(pass(downloadName, nosniff ? "with nosniff" : "without nosniff"));
          } else {
            checks.push(
              fail(
                downloadName,
                download === undefined
                  ? NO_ANSWER
                  : sameBytes(download)
                    ? `it came ${disposition === "" ? "with no Content-Disposition" : "not as an attachment"}`
                    : storageAnswered(download),
              ),
            );
          }
        }
        await tools.sleep(PAST_EXPIRY_MS);
        const after = storageWhy(await askStorage(fetcher, url, {}), expiredByStorage);
        const waited = String(PAST_EXPIRY_MS / 1000 - SIGNED_SECONDS);
        checks.push(
          after === undefined
            ? pass(afterName, `asked ${waited} seconds after`)
            : fail(
                afterName,
                `${after}, ${waited} seconds after its expiry: ADR-010 then serves private files through the API`,
              ),
        );
      }
    }
  } finally {
    const removed = await askStorage(fetcher, `${base}/object/${PRIVATE_BUCKET.id}`, {
      method: "DELETE",
      headers: { ...secret, "content-type": "application/json" },
      body: JSON.stringify({ prefixes: [path] }),
    });
    const gone = storageWhy(await askStorage(fetcher, `${base}/object/authenticated/${object}`, { headers: secret }));
    const goneName = "storage: the test object is removed, and gone";
    if (removed?.status !== 200) {
      checks.push(fail(goneName, removed === undefined ? NO_ANSWER : storageAnswered(removed)));
    } else {
      checks.push(gone === undefined ? pass(goneName) : fail(goneName, `the secret key still reads it: ${gone}`));
    }
  }
  return checks;
}

/**
 * The whole probe, in order: the settings, the database (as `readDatabase` reads it), then the doors,
 * told whether every check before them passed, which PostgREST's no-cache answer needs (`noSchemaCache`),
 * with Auth's sign-ups among them; then, with the secret key, Auth's users and Storage's checks.
 */
export async function probeChecks(
  fetcher: typeof fetch,
  ref: string,
  secrets: { readonly accessToken: string; readonly publishableKey: string; readonly secretKey: string },
  tools: StorageTools,
  readDatabase: () => Promise<DatabaseReport>,
): Promise<Check[]> {
  const checks = await dataApiChecks(fetcher, ref, secrets.accessToken, tools.hold);
  const report = await readDatabase();
  checks.push(...report.checks);
  const settingsClosed = checks.every((check) => check.ok);
  checks.push(...(await doorChecks(fetcher, ref, secrets.publishableKey, report.tables, settingsClosed)));
  checks.push(await authUsersCheck(fetcher, ref, secrets.secretKey));
  checks.push(
    ...(await storageChecks(
      fetcher,
      ref,
      { secretKey: secrets.secretKey, publishableKey: secrets.publishableKey },
      tools,
    )),
  );
  return checks;
}
