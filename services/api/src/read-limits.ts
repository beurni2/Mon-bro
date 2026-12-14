// The per-account limit on the counted reads (docs/plans/stage-2-read-limits.md; slice 2c's part 2
// privacy review, finding 1; spec §32; T1, T73). countCatalogRegistrations counts a zone's
// registrations; an account may read them only so often, so it can't poll a zone's counts. Each scope
// keeps its own window per account in `app.read_limit` (db/migrations/0022), which holds the window's
// start and its count, never what was asked.
//
// A read takes its turn in its own transaction, after the caller's session names the account: the
// account's row is locked (made if it isn't there), then the clock is read (T1), so two reads at once
// are judged one after the other. A window that has passed counts nothing and the read starts a new one;
// past the limit the read is refused with the whole seconds left, and nothing is written.
//
// On a command (none yet): a limit answers before the command's transaction, or as a refusal inside it,
// which `runCommand` rolls back with its receipt (./command.ts), never after the command commits, and a
// committed key's replay is never limited. The app reuses an Idempotency-Key after a RATE_LIMITED or an
// UNAUTHENTICATED (its app/st2-command-keys rule, promised 2026-12-14): tell the app lane before changing
// this.

import type postgres from "postgres";
import type { Deps } from "./deps.ts";
import type { ServerNow } from "./time/clock.ts";
import { fromMicros, later, pgInstant } from "./time/instants.ts";

const MINUTE = 60_000;

/** Each scope's limit: at most `reads` in a window of `window` milliseconds, from its first read. */
export const READ_LIMITS = {
  /** countCatalogRegistrations (B05, B07): a page of counts per search; the contract says so. */
  catalog_counts: { reads: 60, window: 10 * MINUTE },
} as const;

export type ReadScope = keyof typeof READ_LIMITS;

export type ReadTurn =
  | { readonly now: ServerNow }
  | { readonly refusal: "RATE_LIMITED"; readonly facts: { readonly retry_after_seconds: number } };

/** Whole seconds from `now` until `until`, at least 1 (the contract's retry_after_seconds). */
function secondsLeft(until: bigint, now: bigint): number {
  return Math.max(1, Number((until - now + 999_999n) / 1_000_000n));
}

/**
 * The account's turn at a counted read of `scope`, in the read's transaction: its row locked, the
 * clock after the lock, the read counted, or RATE_LIMITED with the seconds left and nothing written.
 * Returns the clock it read, for the read's answer.
 */
export async function takeRead(
  deps: Deps,
  tx: postgres.TransactionSql,
  userId: string,
  scope: ReadScope,
): Promise<ReadTurn> {
  const limit = READ_LIMITS[scope];
  await tx`
    INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
    VALUES (${userId}, ${scope}, '-infinity', 0)
    ON CONFLICT (user_id, scope) DO NOTHING
  `;
  const [row] = await tx<{ start_us: string | null; reads: number }[]>`
    SELECT CASE WHEN window_started_at = '-infinity' THEN NULL
                ELSE (EXTRACT(EPOCH FROM window_started_at) * 1000000)::int8::text END AS start_us,
           reads
    FROM app.read_limit WHERE user_id = ${userId} AND scope = ${scope} FOR UPDATE
  `;
  const now = await deps.clock.sample(tx);
  const start = fromMicros(row?.start_us);
  if (row === undefined || start === null || now.epochMicroseconds >= later(start, limit.window)) {
    await tx`
      UPDATE app.read_limit SET window_started_at = ${pgInstant(now.epochMicroseconds)}, reads = 1
      WHERE user_id = ${userId} AND scope = ${scope}
    `;
    return { now };
  }
  if (row.reads >= limit.reads) {
    const until = later(start, limit.window);
    return { refusal: "RATE_LIMITED", facts: { retry_after_seconds: secondsLeft(until, now.epochMicroseconds) } };
  }
  await tx`UPDATE app.read_limit SET reads = reads + 1 WHERE user_id = ${userId} AND scope = ${scope}`;
  return { now };
}
