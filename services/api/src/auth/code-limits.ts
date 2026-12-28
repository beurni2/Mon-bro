// A code sent by SMS, whatever it's for (spec §32; ADR-008; T13, T21): the limits on how many are asked for and tried,
// and its check. A sign-in's (./sign-in.ts) and a payout account's (../payout-account.ts) follow the same limits, each
// with counters and a table of its own, so neither uses up the other's.
//
// Each command locks the number's counters, then the installation's, then the code, and only then reads the clock (T1).
//
// A code that expired, and counters whose window has passed, go with the worker's sweep (../records-sweep.ts). Whoever
// asked for the code reads the same answer, for an expired code is answered as one that isn't there, and such counters
// count nothing. Somebody else who tries a payout account's reads that it's expired, instead of wrong.

import type postgres from "postgres";
import type { Deps } from "../deps.ts";
import { fromMicros, later, pgInstant } from "../time/instants.ts";
import { LIMITS } from "./limits.ts";
import type { CodePurpose } from "./sms.ts";
import { codeHash, sameHash } from "./tokens.ts";

type Tx = postgres.TransactionSql;

/** Where a code's counts are kept: the number it goes to, and the installation that asks. */
export interface CodeCounters {
  readonly number: string;
  readonly installation: string;
}
export const countersOf = (purpose: CodePurpose, phone: string, installationId: string): CodeCounters => {
  const apart = purpose === "sign_in" ? "" : "payout_";
  return { number: `${apart}phone:${phone}`, installation: `${apart}installation:${installationId}` };
};

interface Counters {
  readonly key: string;
  readonly windowStart: bigint | null;
  readonly codes: number;
  readonly wrongTries: number;
  readonly lastCodeAt: bigint | null;
}

/**
 * Locks the counters at `key`, making them if they don't exist yet; read before the clock. One statement does both, so
 * the sweep can't delete them in between and leave nothing to count in.
 */
export async function lockCounters(tx: Tx, key: string): Promise<void> {
  await tx`
    INSERT INTO app.sign_in_limit (limit_key, window_started_at, codes, wrong_tries, last_code_at)
    VALUES (${key}, '-infinity', 0, 0, NULL)
    ON CONFLICT (limit_key) DO UPDATE SET limit_key = EXCLUDED.limit_key
  `;
}

/** The counters at `key` as they stand at `now`: a window that has passed counts nothing. */
async function readCounters(tx: Tx, key: string, now: bigint): Promise<Counters> {
  const [row] = await tx<{ start_us: string | null; codes: number; wrong_tries: number; last_us: string | null }[]>`
    SELECT CASE WHEN window_started_at = '-infinity' THEN NULL
                ELSE (EXTRACT(EPOCH FROM window_started_at) * 1000000)::int8::text END AS start_us,
           codes, wrong_tries,
           (EXTRACT(EPOCH FROM last_code_at) * 1000000)::int8::text AS last_us
    FROM app.sign_in_limit WHERE limit_key = ${key}
  `;
  const start = fromMicros(row?.start_us);
  if (!row || start === null || now >= later(start, LIMITS.window)) {
    return { key, windowStart: null, codes: 0, wrongTries: 0, lastCodeAt: fromMicros(row?.last_us) };
  }
  return {
    key,
    windowStart: start,
    codes: row.codes,
    wrongTries: row.wrong_tries,
    lastCodeAt: fromMicros(row.last_us),
  };
}

async function writeCounters(tx: Tx, counters: Counters, now: bigint): Promise<void> {
  const start = counters.windowStart ?? now;
  await tx`
    UPDATE app.sign_in_limit
    SET window_started_at = ${pgInstant(start)}, codes = ${counters.codes}, wrong_tries = ${counters.wrongTries},
        last_code_at = ${counters.lastCodeAt === null ? null : pgInstant(counters.lastCodeAt)}
    WHERE limit_key = ${counters.key}
  `;
}

/** Whole seconds until `until`, at least 1, at most a day (the contract's retry_after_seconds). */
function secondsUntil(until: bigint, now: bigint): number {
  const seconds = Number((until - now + 999_999n) / 1_000_000n);
  return Math.min(86_400, Math.max(1, seconds));
}

/** Locks what counts a code asked for. The clock is read after it. */
export async function lockAsking(tx: Tx, { number, installation }: CodeCounters): Promise<void> {
  await lockCounters(tx, number);
  await lockCounters(tx, installation);
}

/** What the limits say of one more code: when another may be asked for, or how long to wait for this one. */
export type Counted =
  | { readonly kind: "counted"; readonly resendAt: bigint }
  | { readonly kind: "limited"; readonly retryAfterSeconds: number };

/**
 * Counts one more code at `now`, within the limits: per number, the resend timer, the codes in the window and its wrong
 * tries; per installation, its codes in the window. Past one, nothing is written and the answer says how long to wait.
 * The resend time is the latest of the resend timer and the end of any window this code filled.
 */
export async function countCode(tx: Tx, counters: CodeCounters, now: bigint): Promise<Counted> {
  const number = await readCounters(tx, counters.number, now);
  const installation = await readCounters(tx, counters.installation, now);
  const waits: bigint[] = [];
  if (number.windowStart !== null) {
    const windowEnd = later(number.windowStart, LIMITS.window);
    if (number.codes >= LIMITS.codesPerNumber || number.wrongTries >= LIMITS.wrongTriesPerNumber) waits.push(windowEnd);
  }
  if (number.lastCodeAt !== null && now < later(number.lastCodeAt, LIMITS.resendAfter)) {
    waits.push(later(number.lastCodeAt, LIMITS.resendAfter));
  }
  if (installation.windowStart !== null && installation.codes >= LIMITS.codesPerInstallation) {
    waits.push(later(installation.windowStart, LIMITS.window));
  }
  if (waits.length > 0) {
    const until = waits.reduce((a, b) => (a > b ? a : b));
    return { kind: "limited", retryAfterSeconds: secondsUntil(until, now) };
  }
  const codes = number.codes + 1;
  const installationCodes = installation.codes + 1;
  await writeCounters(tx, { ...number, codes, lastCodeAt: now }, now);
  await writeCounters(tx, { ...installation, codes: installationCodes }, now);
  const resendAts = [later(now, LIMITS.resendAfter)];
  if (codes >= LIMITS.codesPerNumber) resendAts.push(later(number.windowStart ?? now, LIMITS.window));
  if (installationCodes >= LIMITS.codesPerInstallation) {
    resendAts.push(later(installation.windowStart ?? now, LIMITS.window));
  }
  return { kind: "counted", resendAt: resendAts.reduce((a, b) => (a > b ? a : b)) };
}

/** A code as it's tried: its table, the counters of the number it went to, its challenge. */
export interface Tried {
  readonly table: "sign_in_code" | "payout_account_code";
  readonly number: string;
  readonly challengeId: string;
}

/** Locks what a try reads: the number's counters, then the code. The clock is read after both. */
export async function lockTry(tx: Tx, { table, number, challengeId }: Tried): Promise<void> {
  await lockCounters(tx, number);
  await tx`SELECT 1 FROM app.${tx(table)} WHERE id = ${challengeId} FOR UPDATE`;
}

export type Checked =
  | { readonly kind: "right" }
  | { readonly kind: "expired" }
  | { readonly kind: "invalid"; readonly attemptsLeft: number };

const EXPIRED: Checked = Object.freeze({ kind: "expired" });

/** Ends a code. A used or spent one forgets its installation at once (T13). */
const endCode = (tx: Tx, { table, challengeId }: Tried, because: "used" | "tries", now: bigint) => tx`
  UPDATE app.${tx(table)} SET ended_at = ${pgInstant(now)}, ended_because = ${because}, installation_id = NULL
  WHERE id = ${challengeId}
`;

/**
 * Checks `code` against its challenge at `now`, `lockTry`'s locks held, and counts a wrong one: the number's tries count
 * across its codes, and the last one ends the code. One that isn't `theirs` is wrong whatever it says, and is never
 * ended by whoever tried it. A right one is still to be used (`spendCode`).
 */
export async function checkCode(
  tx: Tx,
  { auth }: Pick<Deps, "auth">,
  tried: Tried,
  given: { readonly code: string; readonly installationId: string; readonly theirs: boolean },
  now: bigint,
): Promise<Checked> {
  const [row] = await tx<
    { installation_id: string | null; code_hash: Uint8Array; expires_us: string; ended: boolean }[]
  >`
    SELECT installation_id::text AS installation_id, code_hash,
           (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us,
           ended_at IS NOT NULL AS ended
    FROM app.${tx(tried.table)} WHERE id = ${tried.challengeId}
  `;
  if (!row || (given.theirs && (row.ended || now >= BigInt(row.expires_us)))) return EXPIRED;
  const number = await readCounters(tx, tried.number, now);
  if (number.wrongTries >= LIMITS.wrongTriesPerNumber) {
    if (given.theirs) await endCode(tx, tried, "tries", now);
    return EXPIRED;
  }
  const right =
    given.theirs &&
    row.installation_id !== null &&
    row.installation_id === given.installationId &&
    sameHash(row.code_hash, codeHash(auth.sessionKey, tried.challengeId, given.code));
  if (right) return { kind: "right" };
  const wrongTries = number.wrongTries + 1;
  await writeCounters(tx, { ...number, wrongTries }, now);
  const attemptsLeft = Math.max(0, LIMITS.wrongTriesPerNumber - wrongTries);
  if (attemptsLeft === 0 && given.theirs) await endCode(tx, tried, "tries", now);
  return { kind: "invalid", attemptsLeft };
}

/** Uses a right code up, and forgets the number's wrong tries. */
export async function spendCode(tx: Tx, tried: Tried, now: bigint): Promise<void> {
  await endCode(tx, tried, "used", now);
  const number = await readCounters(tx, tried.number, now);
  if (number.windowStart !== null) await writeCounters(tx, { ...number, wrongTries: 0 }, now);
}
