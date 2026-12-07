// The API's connection to Postgres (docs/TECH-DESIGN.md sections 1 and 6; ADR-005, ADR-012): as
// `monbro_app`, through the URL the configuration gives. Every transaction runs under READ
// COMMITTED, the commands' isolation (T24), which the time module checks (../time/clock.ts).
//
// Until slice 8b connects `dev` through Supabase's session pooler, with TLS that checks Supabase's
// own root certificate (as Tadayo's packages/domain/src/db/ssl.ts does, beurni2/tadayo at 9e4fda0,
// ADR-018), this refuses any host but a plainly written loopback one: a connection that isn't
// local would otherwise go out without TLS that checks its server.
//
// The URL is read here and only its parts are handed to postgres.js, as options, which beat its
// query string and the PG* environment variables. A URL with a query string or a fragment is
// refused: postgres.js would take `?host=` over the URL's host, `?sslmode=` and `?debug=` over its
// defaults, and any other parameter as a server setting (`?options=`, a transaction isolation). The
// options pin TLS off on the loopback, debugging off (it would attach a query's values to its
// errors), and SCRAM as the only way to sign in, so the password never crosses as cleartext. A
// notice Postgres sends is dropped: the driver would print it whole, and a notice can quote a
// row's values (T13). No error here quotes the URL, which holds the password.

import postgres, { type Sql } from "postgres";

/** The most connections the API opens; postgres.js queues the rest. Slice 8b sizes it for Supabase's pooler. */
export const API_POOL = 6;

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
}

/**
 * The URL's parts, or throws if it isn't a plain `postgresql://user:password@host:port/database` on a
 * loopback host (until slice 8b's pinned TLS), with no query string or fragment.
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
  const host = LOOPBACK.get(parsed.hostname);
  if (host === undefined) {
    throw new Error("connection: only a loopback database for now; slice 8b adds the pooler's pinned TLS (T57)");
  }
  const database = decodeURIComponent(parsed.pathname.slice(1));
  const username = decodeURIComponent(parsed.username);
  if (database === "" || database.includes("/") || username === "") {
    throw new Error("connection: the database URL names no database or no user");
  }
  // Port 0 would leave postgres.js to take PGPORT.
  const port = parsed.port === "" ? 5432 : Number(parsed.port);
  if (port === 0) throw new Error("connection: the database URL names port 0");
  return {
    host,
    port,
    database,
    username,
    password: decodeURIComponent(parsed.password),
  };
}

export function connect(url: string): Sql {
  const target = databaseTarget(url);
  return postgres({
    host: target.host,
    port: target.port,
    database: target.database,
    username: target.username,
    password: target.password,
    ssl: false,
    debug: false,
    require_auth: "scram-sha-256",
    max: API_POOL,
    connect_timeout: 5,
    onnotice: () => undefined,
    connection: { default_transaction_isolation: "read committed" },
  });
}
