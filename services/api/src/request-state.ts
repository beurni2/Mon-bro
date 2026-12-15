// A request's state as of a read (spec §4; T1; db/migrations/0027 `app.intent_state`): what's stored is what
// a person did (active, reserved, closed, fulfilled, removed); expired is read at its expiry, and reserved
// only while the reservation's hold lasts. Past it, the request reads as it would unreserved, whatever the
// release has done (./reservation-holds.ts), so no release has to touch it.

import type postgres from "postgres";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros } from "./time/instants.ts";

/** A request's stored state. */
export type Stored = "active" | "reserved" | "closed" | "fulfilled" | "removed";
/** The contract's IntentState: `expired` is read, never stored. */
export type IntentState = Stored | "expired";

/** What a request's state is read from: its stored state, its expiry and its hold (microsecond strings). */
export interface StateFacts {
  readonly state: Stored;
  readonly expires_us: string;
  /** The current reservation's deadline while stored reserved (`HOLD_FOREVER` while a case holds it). */
  readonly reserved_until_us: string | null;
}

/**
 * A request's state at `now` (T1), as `app.intent_state` reads it (db/migrations/0027): reserved only while
 * its hold lasts; past it, or with none, an active one at or past its expiry reads expired, else active;
 * the others as stored.
 */
export function stateAt(facts: StateFacts, now: ServerNow): IntentState {
  const at = now.epochMicroseconds;
  const until = fromMicros(facts.reserved_until_us);
  if (facts.state === "reserved" && until !== null && at < until) return "reserved";
  if (facts.state === "active" || facts.state === "reserved") {
    return at >= (fromMicros(facts.expires_us) ?? 0n) ? "expired" : "active";
  }
  return facts.state;
}

/** A hold that lasts until a case releases it (`'infinity'`), in microseconds: past any clock. */
export const HOLD_FOREVER = "9223372036854775807";

/** `i.reserved_until` (the request `i`) in microseconds as text, `HOLD_FOREVER` for 'infinity', or null. */
export const reservedUntilUs = (tx: postgres.TransactionSql) => tx`
  CASE WHEN i.reserved_until IS NULL THEN NULL
       WHEN i.reserved_until = 'infinity' THEN ${HOLD_FOREVER}
       ELSE (EXTRACT(EPOCH FROM i.reserved_until) * 1000000)::int8::text END`;
