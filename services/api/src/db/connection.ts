// The API's connection to Postgres (docs/TECH-DESIGN.md sections 1 and 6; ADR-005, ADR-012): as
// `monbro_app`, through the URL the configuration gives. Every transaction runs under READ
// COMMITTED, the commands' isolation (T24), which the time module checks (../time/clock.ts).
//
// Two kinds of database, and only these (docs/plans/stage-0-ops.md section 1):
// - a plainly written loopback host (`ci`, the tests, a developer's own Postgres), with TLS off;
// - Supabase's session pooler in Paris, as `monbro_app` (ADR-012), with TLS that checks the server's
//   chain against Supabase's root and its name against the host (./tls.ts; T57). The API connects as
//   no other role: an admin's URL pasted by mistake is refused, not used.
// Any other host would send `monbro_app`'s password to a server nothing vouches for, so it's refused.
//
// The URL is read here and only its parts are handed to postgres.js, as options, which beat its
// query string and the PG* environment variables. A URL with a query string or a fragment is
// refused: postgres.js would take `?host=` over the URL's host, `?sslmode=` and `?debug=` over its
// defaults, and any other parameter as a server setting (`?options=`, a transaction isolation). The
// options pin TLS (off on the loopback, pinned to Supabase's root on the pooler), debugging off (it would attach a query's values to its
// errors), and SCRAM as the only way to sign in, so the password never crosses as cleartext. A
// notice Postgres sends is dropped: the driver would print it whole, and a notice can quote a
// row's values (T13). No error here quotes the URL, which holds the password.

import postgres, { type Sql } from "postgres";
import { poolerTls } from "./tls.ts";

/**
 * The most connections the API opens; postgres.js queues the rest. In the session pooler's mode each
 * client holds one server connection, and the project's pool (15 by default on small computes) must
 * hold the API's, a script's and, later, the worker's.
 */
export const API_POOL = 6;

/** Supabase's session pooler in Paris (`eu-west-3`): `aws-<cluster>-eu-west-3.pooler.supabase.com`. */
export const SESSION_POOLER_HOST = /^aws-[0-9]{1,3}-eu-west-3\.pooler\.supabase\.com$/u;

/** The session pooler's port: 6543 is its transaction mode, which `monbro_app`'s sessions can't use. */
export const SESSION_POOLER_PORT = 5432;

/** The pooler's user for `monbro_app` on a project: the role, a dot, the 20-letter project reference. */
export const POOLER_APP_USER = /^monbro_app\.[a-z]{20}$/u;

/** The loopback hosts, as the URL writes them, and the address each connects to: `localhost` is never
 * looked up, so no resolver or DNS answer can move it. */
const LOOPBACK: ReadonlyMap<string, string> = new Map([
  ["localhost", "127.0.0.1"],
  ["127.0.0.1", "127.0.0.1"],
  ["[::1]", "::1"],
]);

/** Where the API connects, read from its database URL. */
export interface DatabaseTarget {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly username: string;
  readonly password: string;
  /** True on Supabase's pooler, whose certificate is checked against Supabase's root; false on the loopback. */
  readonly tls: boolean;
}

/**
 * The URL's parts, or throws if it isn't a plain `postgresql://user:password@host:port/database`, with
 * no query string or fragment, on a loopback host or on Supabase's session pooler in Paris as
 * `monbro_app.<project ref>`, port 5432, database `postgres`.
 */
export function databaseTarget(url: string): DatabaseTarget {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("connection: the database URL isn't a URL");
  }
  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error("connection: the database URL isn't a postgresql:// URL");
  }
  if (parsed.search !== "" || parsed.hash !== "") {
    throw new Error(
      "connection: the database URL takes no query string or fragment: they could change its host, TLS or settings",
    );
  }
  const database = decodeURIComponent(parsed.pathname.slice(1));
  const username = decodeURIComponent(parsed.username);
  if (database === "" || database.includes("/") || username === "") {
    throw new Error("connection: the database URL names no database or no user");
  }
  // Port 0 would leave postgres.js to take PGPORT.
  const port = parsed.port === "" ? 5432 : Number(parsed.port);
  if (port === 0) throw new Error("connection: the database URL names port 0");
  const password = decodeURIComponent(parsed.password);
  const loopback = LOOPBACK.get(parsed.hostname);
  if (loopback !== undefined) return { host: loopback, port, database, username, password, tls: false };
  if (!SESSION_POOLER_HOST.test(parsed.hostname)) {
    throw new Error(
      "connection: the database must be a loopback one or Supabase's session pooler in Paris (aws-<n>-eu-west-3.pooler.supabase.com)",
    );
  }
  if (port !== SESSION_POOLER_PORT) throw new Error("connection: the session pooler's port is 5432");
  if (database !== "postgres") throw new Error("connection: on the session pooler, the database is postgres");
  if (!POOLER_APP_USER.test(username)) {
    throw new Error(
      "connection: on the session pooler, the API connects as monbro_app.<project ref> and no other role",
    );
  }
  if (password === "") throw new Error("connection: the database URL has no password");
  // The host as written: postgres.js gives it to TLS as the name the certificate must carry.
  return { host: parsed.hostname, port, database, username, password, tls: true };
}

/**
 * The API's pool on `url`. A server notice goes nowhere unless `onnotice` takes it: `ops migrate`
 * prints a migration's notices (tools/ops/src/run.ts).
 */
export function connect(url: string, onnotice?: (message: string) => void): Sql {
  const target = databaseTarget(url);
  return postgres({
    host: target.host,
    port: target.port,
    database: target.database,
    username: target.username,
    password: target.password,
    ssl: target.tls ? poolerTls() : false,
    debug: false,
    require_auth: "scram-sha-256",
    max: API_POOL,
    connect_timeout: 5,
    onnotice: (notice) => {
      onnotice?.(String(notice.message));
    },
    connection: { default_transaction_isolation: "read committed" },
  });
}
