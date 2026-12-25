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
import { later, pgInstant } from "../time/instants.ts";
import { checkCode, countCode, countersOf, lockAsking, lockTry, spendCode, type Tried } from "./code-limits.ts";
import { LIMITS } from "./limits.ts";
import { activeStudioRoles } from "./roles.ts";
import { openSession, type Client, type IssuedSession } from "./sessions.ts";
import { codeHash, newToken, tokenHash } from "./tokens.ts";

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
  const counters = countersOf("sign_in", phone, installationId);
  const outcome = await deps.sql.begin(async (tx): Promise<CodeOutcome> => {
    await lockAsking(tx, counters);
    const now = (await deps.clock.sample(tx)).epochMicroseconds;
    const counted = await countCode(tx, counters, now);
    if (counted.kind === "limited") return counted;
    const challengeId = newId("chl");
    const expiresAt = later(now, LIMITS.codeLife);
    await tx`DELETE FROM app.sign_in_code WHERE phone_e164 = ${phone}`;
    await tx`
      INSERT INTO app.sign_in_code (id, phone_e164, installation_id, code_hash, created_at, expires_at, ended_at, ended_because)
      VALUES (${challengeId}, ${phone}, ${installationId}, ${codeHash(deps.auth.sessionKey, challengeId, code)},
              ${pgInstant(now)}, ${pgInstant(expiresAt)}, NULL, NULL)
    `;
    return { kind: "sent", challengeId, expiresAt, resendAt: counted.resendAt, now };
  });
  if (outcome.kind === "sent") await deps.sms.send(phone, code, "sign_in");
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
    const tried: Tried = {
      table: "sign_in_code",
      number: countersOf("sign_in", phone, installationId).number,
      challengeId,
    };
    await lockTry(tx, tried);
    const sampled = await deps.clock.sample(tx);
    const now = sampled.epochMicroseconds;
    const checked = await checkCode(tx, deps, tried, { code, installationId, theirs: true }, now);
    if (checked.kind !== "right") return checked;
    await spendCode(tx, tried, now);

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
