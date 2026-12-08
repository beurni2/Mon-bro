// What the `ops` scripts take from the environment, and the guards on what they act on
// (docs/plans/stage-0-ops.md section 2; ADR-004, ADR-012, ADR-035; T15, T57). Adapted from
// Tadayo's tools/ops/src/environment.ts (beurni2/tadayo at 9e4fda0, ADR-018).
//
// No script takes an environment's name from its caller:
// - the database is the project SUPABASE_PROJECT_REF names, through Supabase's session pooler in
//   Paris, which routes by the reference after the role's name (`postgres.<ref>`): the admin URL
//   must say exactly that. That the project is `dev`'s comes from where the variables come from,
//   GitHub's environment `dev`, which the `ops` workflow names as a constant, and which only jobs
//   on `main` read. The app's URL is built from the admin URL's host, that reference and
//   DATABASE_APP_PASSWORD, never typed, and the API's own `databaseTarget` checks it again;
// - the Fly apps are the constants DEV_APPS (fly.ts makes no call that names another).
// Every message names variables, never a value.

import { SESSION_POOLER_HOST, SESSION_POOLER_PORT, SUPABASE_ROOT_CA_PATH, supabaseRootCa } from "@monbro/api";
import { OpsError } from "./ops-error.ts";

/** The three Fly apps of `dev` (docs/TECH-DESIGN.md section 11), and the variable holding each one's deploy token. */
export const DEV_APPS = {
  api: { name: "monbro-api-dev", token: "FLY_API_TOKEN_API" },
  site: { name: "monbro-site-dev", token: "FLY_API_TOKEN_SITE" },
  studio: { name: "monbro-studio-dev", token: "FLY_API_TOKEN_STUDIO" },
} as const;
export type DevApp = keyof typeof DEV_APPS;
export type DevAppName = (typeof DEV_APPS)[DevApp]["name"];
export const DEV_APP_NAMES: readonly DevAppName[] = Object.values(DEV_APPS).map((app) => app.name);

/** The organization's token, which only `fly-apps` reads, and only until the apps exist (plan section 4). */
export const ORG_TOKEN = "FLY_API_TOKEN_ORG";

const PROJECT_REF = /^[a-z]{20}$/u;
/** What the iPhone's password generator gives (letters, digits and hyphens), with room for a longer one. */
const APP_PASSWORD = /^[A-Za-z0-9-]{20,128}$/u;

/**
 * The variables a script reads: each must be set, not empty, and without a space or a line break at
 * either end (a pasted secret often has one). The message names variables only, never a value.
 */
export function readVariables<Name extends string>(
  env: Readonly<Record<string, string | undefined>>,
  names: readonly Name[],
): Record<Name, string> {
  const missing: string[] = [];
  const padded: string[] = [];
  const values = {} as Record<Name, string>;
  for (const name of names) {
    const value = env[name];
    if (value === undefined || value.trim() === "") missing.push(name);
    else if (value !== value.trim()) padded.push(name);
    else values[name] = value;
  }
  if (missing.length > 0) throw new OpsError(`set ${missing.join(", ")}`);
  if (padded.length > 0) {
    throw new OpsError(`${padded.join(", ")} has a space or a line break at an end: set it again without`);
  }
  return values;
}

/** `value`, which must be a Supabase project reference: twenty lowercase letters. */
export function projectRef(value: string): string {
  if (!PROJECT_REF.test(value)) {
    throw new OpsError("SUPABASE_PROJECT_REF isn't a Supabase project reference: twenty lowercase letters");
  }
  return value;
}

/** `value`, which must be the app's password as the founder's steps make it (plan section 4, step 2). */
export function appPassword(value: string): string {
  if (!APP_PASSWORD.test(value)) {
    throw new OpsError("DATABASE_APP_PASSWORD must be 20 to 128 letters, digits and hyphens");
  }
  return value;
}

/** A database's connection, as its parts: `psql` and the driver are given these, never a string to read their own way. */
export interface DatabaseParts {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly database: string;
}

/**
 * The admin connection's parts, if `url` is `postgres.<ref>` on the project `ref` names, through
 * Supabase's session pooler in Paris, port 5432, database `postgres`, with a password; else it throws. Nothing
 * else may be in it: a query parameter can name another host, user or database, and a second host
 * (libpq's `host1,host2`) would let the first be the pooler and the second not.
 */
export function adminDatabase(url: string, ref: string): DatabaseParts {
  projectRef(ref);
  const refused = (why: string) =>
    new OpsError(
      `DATABASE_ADMIN_URL isn't the session pooler's connection as postgres to SUPABASE_PROJECT_REF: ${why}`,
    );
  // Only the part after the last `@` is the host: a comma in a password is the password's.
  const authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/iu.exec(url)?.[1] ?? "";
  if (authority.slice(authority.lastIndexOf("@") + 1).includes(",")) throw refused("it names more than one host");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // A # / or ? in a password ends the user part, and the rest then reads as a bad host or port.
    throw refused("it isn't a connection string (a # / or ? in the password must be written %23, %2F or %3F)");
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") throw refused("it isn't a postgresql: URL");
  if (parsed.search !== "" || parsed.hash !== "") throw refused("it has a query or a fragment");
  const host = parsed.hostname.toLowerCase();
  if (!SESSION_POOLER_HOST.test(host)) throw refused("its host isn't Supabase's session pooler in Paris (eu-west-3)");
  if (parsed.port !== String(SESSION_POOLER_PORT)) throw refused("its port isn't the session pooler's, 5432");
  if (parsed.pathname !== "/postgres") throw refused("its database isn't postgres");
  let user: string;
  let password: string;
  try {
    user = decodeURIComponent(parsed.username);
    password = decodeURIComponent(parsed.password);
  } catch {
    throw refused("its user or password isn't valid percent-encoding (a % must be written %25)");
  }
  if (user !== `postgres.${ref}`) throw refused("its user isn't postgres and SUPABASE_PROJECT_REF's project");
  // Nothing may ask for one: psql would prompt on a terminal.
  if (password === "") throw refused("it has no password");
  return { host, port: SESSION_POOLER_PORT, user, password, database: "postgres" };
}

/**
 * The API's URL on `dev`: `monbro_app.<ref>` with the app's password, on the admin URL's pooler. The
 * password needs no escaping (letters, digits and hyphens), and the API's `databaseTarget` checks the
 * result as it checks its own (services/api/src/db/connection.ts).
 */
export function appDatabaseUrl(admin: DatabaseParts, ref: string, password: string): string {
  return `postgresql://monbro_app.${projectRef(ref)}:${appPassword(password)}@${admin.host}:${String(SESSION_POOLER_PORT)}/postgres`;
}

/**
 * A connection as the environment variables `psql` reads, so no password is ever on a command line,
 * where the process list shows it. TLS checks the pooler's chain against Supabase's root, given as
 * the file the API pins (checked before its path is given), and its name against the host
 * (`verify-full`); SCRAM is the only way to sign in where libpq knows the setting (16 and later).
 */
export function pgEnv(parts: DatabaseParts): Record<string, string> {
  supabaseRootCa();
  return {
    PGHOST: parts.host,
    PGPORT: String(parts.port),
    PGUSER: parts.user,
    PGPASSWORD: parts.password,
    PGDATABASE: parts.database,
    PGSSLMODE: "verify-full",
    PGSSLROOTCERT: SUPABASE_ROOT_CA_PATH,
    PGREQUIREAUTH: "scram-sha-256",
    PGCONNECT_TIMEOUT: "20",
  };
}
