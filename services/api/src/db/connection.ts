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

import postgres, { type Sql, type TransactionSql } from "postgres";
import { poolerTls } from "./tls.ts";

/**
 * What a process asks of its database (docs/plans/stage-4-database-limits.md): how many connections, and how
 * long it may be kept waiting, in milliseconds. A limit left out isn't set. Without them one slow statement,
 * or one that waits behind a lock, keeps its connection as long as it likes, and soon every other waits
 * behind it.
 */
export interface DatabaseLink {
  /** The most connections it opens; postgres.js queues the rest. */
  readonly connections: number;
  /** One statement, its waits included (`statement_timeout`). */
  readonly statement?: number;
  /** One wait for a lock (`lock_timeout`). */
  readonly lock?: number;
  /** A transaction left open with nothing asked in it: the server ends its session, and so its locks. */
  readonly silence: number;
  /** A wait for one of its own connections, all busy: past it, what waited is never sent. */
  readonly queue?: number;
}

/** A pool as the server's code asks it. */
export type Pool = Pick<Sql, "begin">;

// In the session pooler's mode each client holds one server connection, and the project's pool (15 by default
// on small computes) must hold them all: eleven here, and a script's one or two.

/**
 * The API's requests. Studio and the public pages wait 10 seconds for an answer and the app 20: no question
 * waits as long for a connection, nor for its answer; a wait for a lock is milliseconds in ordinary use. A
 * request that waits at each of several questions may still outlast them: its key is safe to send again (T54).
 */
export const API_LINK: DatabaseLink = {
  connections: 6,
  statement: 8_000,
  lock: 3_000,
  silence: 10_000,
  queue: 4_000,
};

/** The API's health check, on a connection no request can take (../health.ts): Fly waits 3 seconds for it. */
export const HEALTH_LINK: DatabaseLink = {
  connections: 1,
  statement: 2_000,
  lock: 1_000,
  silence: 2_000,
  queue: 2_000,
};

/**
 * The worker: one job at a time, and beside it a few that ask the partner, one that opens a file and one that asks a
 * model, which keep no connection while they wait (../worker-loop.ts); and the simulated partner's sender, one message at a time (../worker.ts). What finds the four busy waits its turn.
 */
export const WORKER_LINK: DatabaseLink = { connections: 4, statement: 60_000, lock: 10_000, silence: 60_000 };

/** A script (`ops`, a migration): a statement may take minutes, a transaction isn't left open. */
export const SCRIPT_LINK: DatabaseLink = { connections: 6, silence: 60_000 };

/**
 * How much longer than the server's limit on a statement the driver waits before it gives up itself. It's for
 * what the server's limit can't end: a question asked outside a transaction (`limited`), and a network gone
 * silent, which TCP takes minutes to notice.
 */
const DRIVER_WAITS_ON = 1_000;
/** The server's time to answer that the driver gave up, before it drops the connection: silent, it never does. */
const CANCEL_HEARD = 1_000;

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
 * PostgreSQL 17 first compiles a question that it expects to be long, and expects so from the rows it last counted. One
 * that reads a shop's shares, answered in a millisecond, so took four seconds each time it was asked. The versions
 * after 18 compile nothing either, unless they're told to (docs/LIMITATIONS.md).
 */
const UNCOMPILED = "SET LOCAL jit = off";

/**
 * `sql`, each of whose transactions first tells the server `link`'s limits, and to compile nothing, for that
 * transaction alone (`SET LOCAL`). They aren't sent with the connection, because Supabase's pooler drops every
 * setting a client gives as it connects but the search path, and says nothing (docs/LIMITATIONS.md); told here,
 * they hold on every database alike. Awaited before the transaction's own work, so nothing of it runs without them.
 */
function limited(sql: Sql, link: DatabaseLink): Sql {
  const settings = [
    ["statement_timeout", link.statement],
    ["lock_timeout", link.lock],
    ["idle_in_transaction_session_timeout", link.silence],
  ] as const;
  const limits = [
    ...settings.filter(([, ms]) => ms !== undefined).map(([name, ms]) => `SET LOCAL ${name} = ${String(ms)}`),
    UNCOMPILED,
  ].join("; ");
  const begin = sql.begin.bind(sql) as (mode: string, body: (tx: TransactionSql) => unknown) => Promise<unknown>;
  const within = (...given: readonly unknown[]): Promise<unknown> => {
    const body = given.at(-1) as (tx: TransactionSql) => unknown;
    return begin(given.length > 1 ? String(given[0]) : "", async (tx) => {
      await tx.unsafe(limits);
      const made = body(tx);
      // As the driver itself takes a list of questions: it runs them all.
      return Array.isArray(made) ? Promise.all(made) : made;
    });
  };
  return Object.assign(sql, { begin: within as Sql["begin"] });
}

/**
 * A pool on `url`, within `link`'s limits. A server notice goes nowhere unless `onnotice` takes it:
 * `ops migrate` prints a migration's notices (tools/ops/src/run.ts).
 */
export function connect(url: string, link: DatabaseLink, onnotice?: (message: string) => void): Sql {
  const target = databaseTarget(url);
  const sql = postgres({
    host: target.host,
    port: target.port,
    database: target.database,
    username: target.username,
    password: target.password,
    ssl: target.tls ? poolerTls() : false,
    debug: false,
    require_auth: "scram-sha-256",
    max: link.connections,
    connect_timeout: 5,
    ...(link.queue === undefined ? {} : { queue_timeout: link.queue / 1000 }),
    ...(link.statement === undefined ? {} : { query_timeout: (link.statement + DRIVER_WAITS_ON) / 1000 }),
    cancel_timeout: CANCEL_HEARD / 1000,
    onnotice: (notice) => {
      onnotice?.(String(notice.message));
    },
    connection: { default_transaction_isolation: "read committed" },
  });
  return limited(sql, link);
}
