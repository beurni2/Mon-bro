// The API's connection to Postgres (docs/TECH-DESIGN.md sections 1 and 6; ADR-005, ADR-012): as
// `monbro_app`, through the URL the configuration gives. Every transaction runs under READ
// COMMITTED, the commands' isolation (T24), which the time module checks (../time/clock.ts).
//
// Until slice 8b connects `dev` through Supabase's session pooler, with TLS that checks Supabase's
// own root certificate (as Tadayo's packages/domain/src/db/ssl.ts does, beurni2/tadayo at 9e4fda0,
// ADR-018), this refuses any host but a plainly written loopback one: a connection that isn't
// local would otherwise go out without TLS that checks its server. A notice Postgres sends is
// dropped: the driver would print it whole, and a notice can quote a row's values (T13).

import postgres, { type Sql } from "postgres";

/** The most connections the API opens; postgres.js queues the rest. Slice 8b sizes it for Supabase's pooler. */
export const API_POOL = 6;

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** The URL's host, or throws if it isn't a loopback one (until slice 8b's pinned TLS). */
export function requireLoopback(url: string): void {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("connection: the database URL isn't a URL");
  }
  if (!LOOPBACK.has(host)) {
    throw new Error("connection: only a loopback database for now; slice 8b adds the pooler's pinned TLS (T57)");
  }
}

export function connect(url: string): Sql {
  requireLoopback(url);
  return postgres(url, {
    max: API_POOL,
    connect_timeout: 5,
    onnotice: () => undefined,
    connection: { default_transaction_isolation: "read committed" },
  });
}
