// Studio's second factor (the contract's enrollSecondFactor and verifySecondFactor; spec §32:
// staff MFA; ADR-008; T21). Both take the token a right `studio` code gave: an unknown, expired or
// spent token, or one from another installation than the one that verified the code, answers
// UNAUTHENTICATED; only then is the Studio role checked again (revoked since the code: FORBIDDEN,
// even if granted again since: the token counts only roles it was issued under).
// Each locks the account's second factor, then the token, then reads the clock (T1). The code
// itself is checked against real time, without dev's offset, as the authenticator app counts its
// steps (ADR-039); the token's expiry and every time written stay the server's (T1).

import type postgres from "postgres";
import { GUEST } from "../authz/actor.ts";
import { decide } from "../authz/decide.ts";
import type { Deps } from "../deps.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import { LIMITS } from "./limits.ts";
import { activeStudioRoles } from "./roles.ts";
import { seal, unseal } from "./seal.ts";
import { openSession, type IssuedSession } from "./sessions.ts";
import { isToken, tokenHash } from "./tokens.ts";
import { acceptedStep, newSecret, otpauthUri } from "./totp.ts";

interface Factor {
  readonly secretSealed: Uint8Array | null;
  readonly pendingSealed: Uint8Array | null;
  readonly pendingTokenHash: Uint8Array | null;
  readonly pendingExpiresAt: bigint | null;
  readonly enrollmentOpenUntil: bigint | null;
  readonly lastUsedStep: bigint | null;
  readonly failures: number;
  readonly locked: boolean;
}

interface Step {
  readonly userId: string;
  readonly hash: Buffer;
  readonly expiresAt: bigint;
  readonly factor: Factor | null;
  readonly now: bigint;
  /** The same instant, as the clock sampled it. */
  readonly sampled: ServerNow;
}

type Gate =
  { readonly kind: "unauthenticated" } | { readonly kind: "forbidden" } | { readonly kind: "ok"; readonly step: Step };

/**
 * The token's step, its locks taken and the clock read, or why it goes no further: the token is
 * checked before the role, so a token from another installation learns nothing about the role.
 */
async function open(tx: postgres.TransactionSql, deps: Deps, token: string, installationId: string): Promise<Gate> {
  if (!isToken(token, "mbf")) return { kind: "unauthenticated" };
  const hash = tokenHash(deps.auth.sessionKey, token);
  const [found] = await tx<
    { user_id: string }[]
  >`SELECT user_id FROM app.second_factor_token WHERE token_hash = ${hash}`;
  if (!found) return { kind: "unauthenticated" };
  const [factor] = await tx<
    {
      secret_sealed: Uint8Array | null;
      pending_secret_sealed: Uint8Array | null;
      pending_token_hash: Uint8Array | null;
      pending_us: string | null;
      open_us: string | null;
      last_used_step: string | null;
      failures: number;
      locked: boolean;
    }[]
  >`
    SELECT secret_sealed, pending_secret_sealed, pending_token_hash,
           (EXTRACT(EPOCH FROM pending_expires_at) * 1000000)::int8::text AS pending_us,
           (EXTRACT(EPOCH FROM enrollment_open_until) * 1000000)::int8::text AS open_us,
           last_used_step::text AS last_used_step, failures, locked_at IS NOT NULL AS locked
    FROM app.studio_second_factor WHERE user_id = ${found.user_id} FOR UPDATE
  `;
  const [row] = await tx<{ installation_id: string; issued_us: string; expires_us: string; spent: boolean }[]>`
    SELECT installation_id::text AS installation_id,
           (EXTRACT(EPOCH FROM issued_at) * 1000000)::int8::text AS issued_us,
           (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us,
           spent_at IS NOT NULL AS spent
    FROM app.second_factor_token WHERE token_hash = ${hash} FOR UPDATE
  `;
  const sampled = await deps.clock.sample(tx);
  const now = sampled.epochMicroseconds;
  if (!row || row.spent || now >= BigInt(row.expires_us) || row.installation_id !== installationId) {
    return { kind: "unauthenticated" };
  }
  // Only a role the token was issued under: one revoked since, even if granted again, is FORBIDDEN.
  const roles = await activeStudioRoles(tx, found.user_id, pgInstant(BigInt(row.issued_us)));
  if (!decide(GUEST, { action: "studio.sign_in", roles }, sampled).allowed) return { kind: "forbidden" };
  return {
    kind: "ok",
    step: {
      userId: found.user_id,
      hash,
      expiresAt: BigInt(row.expires_us),
      now,
      sampled,
      factor: factor
        ? {
            secretSealed: factor.secret_sealed,
            pendingSealed: factor.pending_secret_sealed,
            pendingTokenHash: factor.pending_token_hash,
            pendingExpiresAt: fromMicros(factor.pending_us),
            enrollmentOpenUntil: fromMicros(factor.open_us),
            lastUsedStep: factor.last_used_step === null ? null : BigInt(factor.last_used_step),
            failures: factor.failures,
            locked: factor.locked,
          }
        : null,
    },
  };
}

export type EnrollOutcome =
  | { readonly kind: "unauthenticated" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "state_conflict" }
  | { readonly kind: "enrolling"; readonly uri: string; readonly expiresAt: bigint; readonly now: bigint };

/**
 * Starts an enrolment: only inside the window the staff-grant script opened, for an account with no
 * second factor yet. Each call answers a new secret, bound to this sign-in's token and ending with
 * it, and voids an earlier one not yet verified.
 */
export async function enroll(deps: Deps, token: string, installationId: string): Promise<EnrollOutcome> {
  return deps.sql.begin(async (tx): Promise<EnrollOutcome> => {
    const gate = await open(tx, deps, token, installationId);
    if (gate.kind !== "ok") return gate;
    const { factor, now, userId } = gate.step;
    if (
      !factor ||
      factor.secretSealed !== null ||
      factor.enrollmentOpenUntil === null ||
      now >= factor.enrollmentOpenUntil
    ) {
      return { kind: "state_conflict" };
    }
    const secret = newSecret();
    const [phone] = await tx<{ suffix: string }[]>`
      SELECT pg_catalog.right(phone_e164, 2) AS suffix FROM app.user_phone WHERE user_id = ${userId}
    `;
    await tx`
      UPDATE app.studio_second_factor
      SET pending_secret_sealed = ${seal(deps.auth.totpKey, userId, secret)}, pending_token_hash = ${gate.step.hash},
          pending_expires_at = ${pgInstant(gate.step.expiresAt)}, updated_at = ${pgInstant(now)}
      WHERE user_id = ${userId}
    `;
    return {
      kind: "enrolling",
      uri: otpauthUri(secret, `••${phone?.suffix ?? "--"}`),
      expiresAt: gate.step.expiresAt,
      now,
    };
  });
}

export type SecondFactorOutcome =
  | { readonly kind: "unauthenticated" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "locked" }
  | { readonly kind: "invalid"; readonly attemptsLeft: number }
  | { readonly kind: "signed_in"; readonly session: IssuedSession };

/**
 * Verifies the authenticator's code, which also finishes an enrolment: a Studio session for 12
 * hours. A wrong code, or one of a step already used, counts against the account across sign-ins;
 * past the limit the account is locked until the staff-grant script unlocks it.
 */
export async function verifySecondFactor(
  deps: Deps,
  token: string,
  totpCode: string,
  installationId: string,
): Promise<SecondFactorOutcome> {
  return deps.sql.begin(async (tx): Promise<SecondFactorOutcome> => {
    const gate = await open(tx, deps, token, installationId);
    if (gate.kind !== "ok") return gate;
    const { factor, now, userId, hash } = gate.step;
    if (!factor) return { kind: "invalid", attemptsLeft: LIMITS.totpFailures };
    if (factor.locked) return { kind: "locked" };
    const pendingHere =
      factor.pendingSealed !== null &&
      factor.pendingTokenHash !== null &&
      Buffer.from(factor.pendingTokenHash).equals(hash) &&
      factor.pendingExpiresAt !== null &&
      now < factor.pendingExpiresAt;
    const sealed = factor.secretSealed ?? (pendingHere ? factor.pendingSealed : null);
    // Real time, not the server's: on dev, whose clock an offset moves, the server's time would
    // refuse every right code (ADR-039).
    const wall = await deps.clock.wall(tx);
    const step =
      sealed === null
        ? null
        : acceptedStep(
            unseal(deps.auth.totpKey, userId, sealed),
            totpCode,
            wall.epochMicroseconds,
            factor.lastUsedStep,
          );
    const at = pgInstant(now);
    if (step === null) {
      const failures = factor.failures + 1;
      const locked = failures >= LIMITS.totpFailures;
      await tx`
        UPDATE app.studio_second_factor
        SET failures = ${failures}, locked_at = ${locked ? at : null}, updated_at = ${at}
        WHERE user_id = ${userId}
      `;
      return { kind: "invalid", attemptsLeft: Math.max(0, LIMITS.totpFailures - failures) };
    }
    if (factor.secretSealed === null) {
      // The first code of an enrolment: the pending secret becomes the account's.
      await tx`
        UPDATE app.studio_second_factor
        SET secret_sealed = pending_secret_sealed, enrolled_at = ${at}, pending_secret_sealed = NULL,
            pending_token_hash = NULL, pending_expires_at = NULL, enrollment_open_until = NULL
        WHERE user_id = ${userId}
      `;
    }
    await tx`
      UPDATE app.studio_second_factor
      SET failures = 0, last_used_step = ${step.toString()}, updated_at = ${at}
      WHERE user_id = ${userId}
    `;
    await tx`UPDATE app.second_factor_token SET spent_at = ${at} WHERE token_hash = ${hash}`;
    return {
      kind: "signed_in",
      session: await openSession(tx, deps, userId, "studio", installationId, gate.step.sampled),
    };
  });
}
