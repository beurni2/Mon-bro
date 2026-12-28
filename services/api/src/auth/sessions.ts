// Sessions (ADR-008; T13, T21): opening one, refreshing it, signing out, and reading the actor
// behind an access token. Tokens are opaque and stored only as keyed hashes (./tokens.ts); every
// request looks its access token up, so a revoked session stops at once. A session is bound to the
// installation that signed in: its refresh token works only from there. Each command takes its
// locks (the session's row, then its tokens) before it reads the clock (T1).

import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import type { Deps } from "../deps.ts";
import { newId } from "../ids.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, later, pgInstant } from "../time/instants.ts";
import { LIMITS } from "./limits.ts";
import { grantsOf } from "../grants.ts";
import { activeStudioRoles } from "./roles.ts";
import { isToken, newSeed, newToken, successorTokens, tokenHash } from "./tokens.ts";

export type Client = "app" | "studio";

/** A session's tokens as the contract's Session gives them, with their instants in microseconds. */
export interface IssuedSession {
  readonly accessToken: string;
  readonly accessExpiresAt: bigint;
  readonly refreshToken: string;
  readonly refreshExpiresAt: bigint;
  readonly now: bigint;
}

/** Inserts a pair of tokens for `sessionId`; the access token never outlives the session's end. */
async function insertPair(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "auth">,
  sessionId: string,
  tokens: { access: string; refresh: string },
  now: bigint,
  endsAt: bigint | null,
): Promise<IssuedSession> {
  const refreshExpiresAt = endsAt ?? later(now, LIMITS.appRefreshLife);
  const accessLimit = later(now, LIMITS.accessLife);
  const accessExpiresAt = accessLimit < refreshExpiresAt ? accessLimit : refreshExpiresAt;
  await tx`
    INSERT INTO app.session_token (token_hash, session_id, kind, issued_at, expires_at, spent_at) VALUES
      (${tokenHash(deps.auth.sessionKey, tokens.access)}, ${sessionId}, 'access', ${pgInstant(now)}, ${pgInstant(accessExpiresAt)}, NULL),
      (${tokenHash(deps.auth.sessionKey, tokens.refresh)}, ${sessionId}, 'refresh', ${pgInstant(now)}, ${pgInstant(refreshExpiresAt)}, NULL)
  `;
  return {
    accessToken: tokens.access,
    accessExpiresAt,
    refreshToken: tokens.refresh,
    refreshExpiresAt,
    now,
  };
}

/**
 * Opens a session for `userId` in the caller's transaction, at the time it sampled. A Studio
 * session is opened only by its verified second factor, at that instant (`second_factor_at`).
 */
export async function openSession(
  tx: postgres.TransactionSql,
  deps: Pick<Deps, "auth">,
  userId: string,
  client: Client,
  installationId: string,
  now: ServerNow,
): Promise<IssuedSession> {
  const at = now.epochMicroseconds;
  const endsAt = client === "studio" ? later(at, LIMITS.studioSessionLife) : null;
  const sessionId = newId("ses");
  await tx`
    INSERT INTO app.session (id, user_id, client, installation_id, created_at, second_factor_at, ends_at,
                             revoked_at, revoked_because)
    VALUES (${sessionId}, ${userId}, ${client}, ${installationId}, ${pgInstant(at)},
            ${client === "studio" ? pgInstant(at) : null}, ${endsAt === null ? null : pgInstant(endsAt)}, NULL, NULL)
  `;
  return insertPair(tx, deps, sessionId, { access: newToken("mba"), refresh: newToken("mbr") }, at, endsAt);
}

export type RefreshOutcome =
  { readonly kind: "refreshed"; readonly session: IssuedSession } | { readonly kind: "refused" };

const REFUSED: RefreshOutcome = Object.freeze({ kind: "refused" });

/**
 * Swaps a refresh token for the next pair (the contract's refreshSession). A retry with the same
 * token from the same installation within 30 seconds, while the next pair is unused, answers that
 * pair again; any other reuse, or a use from another installation, revokes the whole session.
 */
export async function refreshSession(
  deps: Deps,
  refreshToken: string,
  installationId: string,
): Promise<RefreshOutcome> {
  if (!isToken(refreshToken, "mbr")) return REFUSED;
  const hash = tokenHash(deps.auth.sessionKey, refreshToken);
  return deps.sql.begin(async (tx) => {
    const [found] = await tx<{ session_id: string }[]>`
      SELECT session_id FROM app.session_token WHERE token_hash = ${hash} AND kind = 'refresh'
    `;
    if (!found) return REFUSED;
    const [session] = await tx<{ installation_id: string; ends_us: string | null; revoked: boolean }[]>`
      SELECT installation_id::text AS installation_id,
             (EXTRACT(EPOCH FROM ends_at) * 1000000)::int8::text AS ends_us,
             revoked_at IS NOT NULL AS revoked
      FROM app.session WHERE id = ${found.session_id} FOR UPDATE
    `;
    const [token] = await tx<{ expires_us: string; spent_us: string | null; seed: Uint8Array | null }[]>`
      SELECT (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us,
             (EXTRACT(EPOCH FROM spent_at) * 1000000)::int8::text AS spent_us,
             successor_seed AS seed
      FROM app.session_token WHERE token_hash = ${hash} FOR UPDATE
    `;
    const now = (await deps.clock.sample(tx)).epochMicroseconds;
    if (!session || !token || session.revoked) return REFUSED;
    const endsAt = fromMicros(session.ends_us);
    if (endsAt !== null && now >= endsAt) return REFUSED;
    const revoke = async () => {
      await tx`
        UPDATE app.session SET revoked_at = ${pgInstant(now)}, revoked_because = 'refresh_reuse'
        WHERE id = ${found.session_id}
      `;
      return REFUSED;
    };
    if (session.installation_id !== installationId) return revoke();
    if (now >= (fromMicros(token.expires_us) ?? 0n)) return REFUSED;
    const spentAt = fromMicros(token.spent_us);
    if (spentAt !== null) {
      if (token.seed === null) return revoke();
      const next = successorTokens(deps.auth.sessionKey, refreshToken, token.seed);
      // The retry the contract allows: the same pair again, if it's still unused.
      const [successor] = await tx<{ refresh_expires_us: string; access_expires_us: string }[]>`
        SELECT (EXTRACT(EPOCH FROM r.expires_at) * 1000000)::int8::text AS refresh_expires_us,
               (EXTRACT(EPOCH FROM a.expires_at) * 1000000)::int8::text AS access_expires_us
        FROM app.session_token r, app.session_token a
        WHERE r.token_hash = ${tokenHash(deps.auth.sessionKey, next.refresh)} AND r.spent_at IS NULL
          AND a.token_hash = ${tokenHash(deps.auth.sessionKey, next.access)}
      `;
      if (!successor || now - spentAt > BigInt(LIMITS.refreshRetry) * 1000n) return revoke();
      return {
        kind: "refreshed",
        session: {
          accessToken: next.access,
          accessExpiresAt: BigInt(successor.access_expires_us),
          refreshToken: next.refresh,
          refreshExpiresAt: BigInt(successor.refresh_expires_us),
          now,
        },
      };
    }
    const seed = newSeed();
    await tx`
      UPDATE app.session_token SET spent_at = ${pgInstant(now)}, successor_seed = ${seed} WHERE token_hash = ${hash}
    `;
    const next = successorTokens(deps.auth.sessionKey, refreshToken, seed);
    return { kind: "refreshed", session: await insertPair(tx, deps, found.session_id, next, now, endsAt) };
  });
}

/** Revokes the session (the contract's signOut): its access and refresh tokens stop together. */
export async function signOut(deps: Deps, sessionId: string): Promise<void> {
  await deps.sql.begin(async (tx) => {
    await tx`SELECT id FROM app.session WHERE id = ${sessionId} FOR UPDATE`;
    const now = await deps.clock.sample(tx);
    await tx`
      UPDATE app.session SET revoked_at = ${pgInstant(now.epochMicroseconds)}, revoked_because = 'sign_out'
      WHERE id = ${sessionId} AND revoked_at IS NULL
    `;
  });
}

/** Who a request's access token belongs to, with its session and the time it was checked at. */
export interface Authenticated {
  readonly actor: Exclude<Actor, { kind: "guest" }>;
  readonly sessionId: string;
  readonly now: ServerNow;
}

const BEARER = /^Bearer ([A-Za-z0-9_-]{1,200})$/u;

/**
 * The actor behind `Authorization: Bearer <access token>`, from the session and the database alone
 * (T6): null for no header, a malformed one, a token that isn't an access token, an unknown,
 * expired or revoked one, or a session past its end, all alike. Whoever it is, their staff grants (../grants.ts)
 * and, for a Studio session, their roles there are read at each request, so a revoked one stops at once; a Studio
 * session's second factor is the session's own record of it.
 */
export async function authenticate(deps: Deps, header: string | undefined): Promise<Authenticated | null> {
  const token = header === undefined ? undefined : BEARER.exec(header)?.[1];
  if (token === undefined || !isToken(token, "mba")) return null;
  const hash = tokenHash(deps.auth.sessionKey, token);
  return deps.sql.begin(async (tx) => {
    const sampled = await deps.clock.sample(tx);
    const at = pgInstant(sampled.epochMicroseconds);
    const [row] = await tx<{ session_id: string; user_id: string; client: Client; second_factor: boolean }[]>`
      SELECT s.id AS session_id, s.user_id, s.client, s.second_factor_at IS NOT NULL AS second_factor
      FROM app.session_token t JOIN app.session s ON s.id = t.session_id
      WHERE t.token_hash = ${hash} AND t.kind = 'access' AND t.expires_at > ${at}
        AND s.revoked_at IS NULL AND (s.ends_at IS NULL OR s.ends_at > ${at})
    `;
    if (!row) return null;
    const grants = await grantsOf(tx, row.user_id, sampled);
    if (row.client === "app") {
      return { actor: { kind: "person", userId: row.user_id, grants }, sessionId: row.session_id, now: sampled };
    }
    return {
      actor: {
        kind: "studio",
        userId: row.user_id,
        roles: await activeStudioRoles(tx, row.user_id),
        secondFactorVerified: row.second_factor,
        atShops: grants,
      },
      sessionId: row.session_id,
      now: sampled,
    };
  });
}
