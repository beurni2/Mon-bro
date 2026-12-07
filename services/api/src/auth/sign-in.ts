// The sign-in code (the contract's requestSignInCode and verifySignInCode; spec §32; ADR-008; T13,
// T21). A code is asked for without anything about the number being looked up, so the answer is
// the same for every number; the verify checks the code first, against the installation that asked
// for it, and looks the account and its Studio role up only after a right code. Every limit is the
// same for every number. Each command locks the number's counters, then the installation's, then
// the code, and only then reads the clock (T1).

import type postgres from "postgres";
import { GUEST } from "../authz/actor.ts";
import { decide } from "../authz/decide.ts";
import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, later, pgInstant } from "../time/instants.ts";
import { LIMITS } from "./limits.ts";
import { activeStudioRoles } from "./roles.ts";
import { openSession, type Client, type IssuedSession } from "./sessions.ts";
import { codeHash, newToken, sameHash, tokenHash } from "./tokens.ts";

interface Counters {
  readonly key: string;
  readonly windowStart: bigint | null;
  readonly codes: number;
  readonly wrongTries: number;
  readonly lastCodeAt: bigint | null;
}

/** Locks the counters at `key`, making them if they don't exist yet; read before the clock. */
async function lockCounters(tx: postgres.TransactionSql, key: string): Promise<void> {
  await tx`
    INSERT INTO app.sign_in_limit (limit_key, window_started_at, codes, wrong_tries, last_code_at)
    VALUES (${key}, '-infinity', 0, 0, NULL)
    ON CONFLICT (limit_key) DO NOTHING
  `;
  await tx`SELECT limit_key FROM app.sign_in_limit WHERE limit_key = ${key} FOR UPDATE`;
}

/** The counters at `key` as they stand at `now`: a window that has passed counts nothing. */
async function readCounters(tx: postgres.TransactionSql, key: string, now: bigint): Promise<Counters> {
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

async function writeCounters(tx: postgres.TransactionSql, counters: Counters, now: bigint): Promise<void> {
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

export type CodeOutcome =
  | {
      readonly kind: "sent";
      readonly challengeId: string;
      readonly expiresAt: bigint;
      readonly resendAt: bigint;
      readonly now: bigint;
    }
  | { readonly kind: "limited"; readonly retryAfterSeconds: number };

/**
 * Sends a code to `phone`, bound to `installationId` (lower-case), within the limits: per number,
 * the resend timer, the codes in the window and its wrong tries; per installation, its codes in the
 * window. Past one, nothing is written and the answer says how long to wait. Otherwise the number's
 * earlier codes are deleted and the new one is stored as its keyed hash; the answer's resend time is
 * the latest of the resend timer and the end of any window this code filled. The SMS goes after the
 * commit, and only the SMS adapter ever sees the code.
 */
export async function requestCode(deps: Deps, phone: string, installationId: string): Promise<CodeOutcome> {
  const code = deps.sms.codeFor(phone);
  const outcome = await deps.sql.begin(async (tx): Promise<CodeOutcome> => {
    await lockCounters(tx, `phone:${phone}`);
    await lockCounters(tx, `installation:${installationId}`);
    const now = (await deps.clock.sample(tx)).epochMicroseconds;
    const number = await readCounters(tx, `phone:${phone}`, now);
    const installation = await readCounters(tx, `installation:${installationId}`, now);
    const waits: bigint[] = [];
    if (number.windowStart !== null) {
      const windowEnd = later(number.windowStart, LIMITS.window);
      if (number.codes >= LIMITS.codesPerNumber || number.wrongTries >= LIMITS.wrongTriesPerNumber)
        waits.push(windowEnd);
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
    const challengeId = newId("chl");
    const expiresAt = later(now, LIMITS.codeLife);
    await tx`DELETE FROM app.sign_in_code WHERE phone_e164 = ${phone}`;
    await tx`
      INSERT INTO app.sign_in_code (id, phone_e164, installation_id, code_hash, created_at, expires_at, ended_at, ended_because)
      VALUES (${challengeId}, ${phone}, ${installationId}, ${codeHash(deps.auth.sessionKey, challengeId, code)},
              ${pgInstant(now)}, ${pgInstant(expiresAt)}, NULL, NULL)
    `;
    const codes = number.codes + 1;
    const installationCodes = installation.codes + 1;
    await writeCounters(tx, { ...number, codes, lastCodeAt: now }, now);
    await writeCounters(tx, { ...installation, codes: installationCodes }, now);
    const resendAts = [later(now, LIMITS.resendAfter)];
    if (codes >= LIMITS.codesPerNumber) resendAts.push(later(number.windowStart ?? now, LIMITS.window));
    if (installationCodes >= LIMITS.codesPerInstallation) {
      resendAts.push(later(installation.windowStart ?? now, LIMITS.window));
    }
    const resendAt = resendAts.reduce((a, b) => (a > b ? a : b));
    return { kind: "sent", challengeId, expiresAt, resendAt, now };
  });
  if (outcome.kind === "sent") await deps.sms.send(phone, code);
  return outcome;
}

export type VerifyOutcome =
  | { readonly kind: "expired" }
  | { readonly kind: "invalid"; readonly attemptsLeft: number }
  | { readonly kind: "forbidden" }
  | { readonly kind: "signed_in"; readonly session: IssuedSession }
  | {
      readonly kind: "second_factor";
      readonly token: string;
      readonly enrollmentRequired: boolean;
      readonly expiresAt: bigint;
      readonly now: bigint;
    };

const EXPIRED: VerifyOutcome = Object.freeze({ kind: "expired" });

/** The account that holds `phone`, made if it has none (an app sign-in's first time). */
async function accountFor(tx: postgres.TransactionSql, phone: string, now: ServerNow): Promise<string> {
  const [existing] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.user_phone WHERE phone_e164 = ${phone}`;
  if (existing) return existing.user_id;
  const userId = newId("usr");
  const at = pgInstant(now.epochMicroseconds);
  await tx`
    INSERT INTO app.app_user (id, display_name, locality_id, version, created_at, updated_at)
    VALUES (${userId}, NULL, NULL, 1, ${at}, ${at})
  `;
  await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${userId}, ${phone}, ${at})`;
  return userId;
}

/**
 * Checks `code` against the challenge, from `installationId` (the contract's verifySignInCode).
 * The number's tries count across its codes; a right code resets them, ends the code, and then, for
 * the app, opens a session (making the account the first time); for Studio, gives staff the second
 * factor's token and anyone else FORBIDDEN, writing no account and no session.
 */
export async function verifyCode(
  deps: Deps,
  challengeId: string,
  code: string,
  installationId: string,
  client: Client,
): Promise<VerifyOutcome> {
  return deps.sql.begin(async (tx): Promise<VerifyOutcome> => {
    const [challenge] = await tx<
      { phone_e164: string }[]
    >`SELECT phone_e164 FROM app.sign_in_code WHERE id = ${challengeId}`;
    if (!challenge) return EXPIRED;
    const phone = challenge.phone_e164;
    await lockCounters(tx, `phone:${phone}`);
    const [row] = await tx<
      { installation_id: string | null; code_hash: Uint8Array; expires_us: string; ended: boolean }[]
    >`
      SELECT installation_id::text AS installation_id, code_hash,
             (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us,
             ended_at IS NOT NULL AS ended
      FROM app.sign_in_code WHERE id = ${challengeId} FOR UPDATE
    `;
    const sampled = await deps.clock.sample(tx);
    const now = sampled.epochMicroseconds;
    if (!row || row.ended || now >= BigInt(row.expires_us)) return EXPIRED;
    const number = await readCounters(tx, `phone:${phone}`, now);
    // A used or spent code forgets its installation at once (T13); an expired one keeps it until
    // the next code for the number deletes it, or the worker's sweep does (before `prod`).
    const endCode = (because: "used" | "tries") => tx`
      UPDATE app.sign_in_code SET ended_at = ${pgInstant(now)}, ended_because = ${because}, installation_id = NULL
      WHERE id = ${challengeId}
    `;
    if (number.wrongTries >= LIMITS.wrongTriesPerNumber) {
      await endCode("tries");
      return EXPIRED;
    }
    const right =
      row.installation_id !== null &&
      row.installation_id === installationId &&
      sameHash(row.code_hash, codeHash(deps.auth.sessionKey, challengeId, code));
    if (!right) {
      const wrongTries = number.wrongTries + 1;
      await writeCounters(tx, { ...number, wrongTries }, now);
      const attemptsLeft = Math.max(0, LIMITS.wrongTriesPerNumber - wrongTries);
      if (attemptsLeft === 0) await endCode("tries");
      return { kind: "invalid", attemptsLeft };
    }
    await endCode("used");
    if (number.windowStart !== null) await writeCounters(tx, { ...number, wrongTries: 0 }, now);

    if (client === "app") {
      const userId = await accountFor(tx, phone, sampled);
      return { kind: "signed_in", session: await openSession(tx, deps, userId, "app", installationId, sampled) };
    }
    // Studio: staff only, and never a session before the second factor (T21; spec §32).
    const [staff] = await tx<{ user_id: string; enrolled: boolean }[]>`
      SELECT p.user_id, EXISTS (
               SELECT FROM app.studio_second_factor f WHERE f.user_id = p.user_id AND f.enrolled_at IS NOT NULL
             ) AS enrolled
      FROM app.user_phone p WHERE p.phone_e164 = ${phone}
    `;
    const roles = staff ? await activeStudioRoles(tx, staff.user_id) : [];
    if (!staff || !decide(GUEST, { action: "studio.sign_in", roles }, sampled).allowed) return { kind: "forbidden" };
    const token = newToken("mbf");
    const expiresAt = later(now, LIMITS.secondFactorTokenLife);
    await tx`
      INSERT INTO app.second_factor_token (token_hash, user_id, installation_id, issued_at, expires_at, spent_at)
      VALUES (${tokenHash(deps.auth.sessionKey, token)}, ${staff.user_id}, ${installationId},
              ${pgInstant(now)}, ${pgInstant(expiresAt)}, NULL)
    `;
    return { kind: "second_factor", token, enrollmentRequired: !staff.enrolled, expiresAt, now };
  });
}
