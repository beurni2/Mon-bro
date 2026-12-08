// The caller's own profile (the contract's getMe and updateMe; spec §2; B03, B29; T13, T54): the
// name, the city and Mes zones, the number only as its last two digits. Only the account's own
// session reaches it, through the authorization module (`account.own`; T6). A chosen zone whose
// zone or locality is no longer active is answered apart, in `archived_zones`, so the app can offer
// a replacement (spec §2, A14); it no longer counts for a complete profile.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { decide } from "./authz/decide.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";

/** The profile as the contract's Me, read in `tx`. */
async function readMe(tx: postgres.TransactionSql, userId: string): Promise<Record<string, unknown> | null> {
  const [user] = await tx<
    {
      id: string;
      display_name: string | null;
      version: number;
      created_us: string;
      suffix: string;
      locality_id: string | null;
      locality_name: string | null;
    }[]
  >`
    SELECT u.id, u.display_name, u.version,
           (EXTRACT(EPOCH FROM u.created_at) * 1000000)::int8::text AS created_us,
           pg_catalog.right(p.phone_e164, 2) AS suffix,
           l.id AS locality_id, l.name AS locality_name
    FROM app.app_user u
    JOIN app.user_phone p ON p.user_id = u.id
    LEFT JOIN app.locality l ON l.id = u.locality_id
    WHERE u.id = ${userId}
  `;
  if (!user) return null;
  const chosen = await tx<{ id: string; name: string; open: boolean }[]>`
    SELECT z.id, z.name, z.active AND l.active AS open
    FROM app.buyer_zone b
    JOIN app.zone z ON z.id = b.zone_id
    JOIN app.locality l ON l.id = z.locality_id
    WHERE b.user_id = ${userId} ORDER BY z.name, z.id
  `;
  const zones = chosen.filter((zone) => zone.open);
  const archived = chosen.filter((zone) => !zone.open);
  return {
    id: user.id,
    phone_suffix: user.suffix,
    ...(user.display_name !== null ? { display_name: user.display_name } : {}),
    ...(user.locality_id !== null ? { locality: { id: user.locality_id, name: user.locality_name } } : {}),
    zones: zones.map((zone) => ({ id: zone.id, name: zone.name })),
    archived_zones: archived.map((zone) => ({ id: zone.id, name: zone.name })),
    // Interests are categories, which arrive with Stage 1's catalog.
    interest_category_ids: [],
    profile_complete: user.display_name !== null && user.locality_id !== null && zones.length > 0,
    version: user.version,
    created_at: contractInstant(BigInt(user.created_us)),
  };
}

/** The account the request's session belongs to, if the authorization module lets it act on it. */
async function ownAccount(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
): Promise<{ userId: string; now: ServerNow } | { refusal: "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" }> {
  const actor = request.authenticated?.actor;
  const now = await deps.clock.sample(tx);
  if (!actor) return { refusal: "UNAUTHENTICATED" };
  const ownerId = actor.kind === "person" ? actor.userId : "";
  const decision = decide(actor, { action: "account.own", ownerId }, now);
  return decision.allowed ? { userId: ownerId, now } : { refusal: decision.refusal };
}

export async function getMe(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const own = await ownAccount(deps, tx, request);
    if ("refusal" in own) return own;
    return { me: await readMe(tx, own.userId) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if (answer.me === null) return problem(reply, "UNAUTHENTICATED");
  return send(reply, 200, "self", "Me", answer.me);
}

const IF_MATCH = /^"([1-9][0-9]{0,9})"$/u;

/**
 * Changes the name or the interests (the contract's updateMe), under `If-Match`: the authorization
 * module first, so a session that isn't the account's learns nothing from what it sent (T7); then
 * the header; the account's row locked, then the clock (T1), then the version checked; an older
 * version changes nothing and answers the current one (T54). No category exists before Stage 1's
 * catalog, so an interest names nothing (NOT_FOUND), and an empty list clears them.
 */
export async function updateMe(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const header = request.headers["if-match"];
  const match = typeof header === "string" ? IF_MATCH.exec(header) : null;
  const expected = match?.[1] === undefined ? undefined : Number(match[1]);
  const body = request.body as { display_name?: string; interest_category_ids?: string[] };
  const answer = await deps.sql.begin(async (tx) => {
    const actor = request.authenticated?.actor;
    if (actor?.kind === "person" && expected !== undefined) {
      await tx`SELECT id FROM app.app_user WHERE id = ${actor.userId} FOR UPDATE`;
    }
    const own = await ownAccount(deps, tx, request);
    if ("refusal" in own) return own;
    if (expected === undefined) return { invalid: "If-Match" };
    const [row] = await tx<{ version: number }[]>`SELECT version FROM app.app_user WHERE id = ${own.userId}`;
    if (!row) return { refusal: "UNAUTHENTICATED" as const };
    if (row.version !== expected) return { conflict: row.version };
    if ((body.interest_category_ids ?? []).length > 0) return { missing: "interest_category_ids" };
    const at = pgInstant(own.now.epochMicroseconds);
    if (body.display_name !== undefined) {
      await tx`
        UPDATE app.app_user SET display_name = ${body.display_name}, version = version + 1, updated_at = ${at}
        WHERE id = ${own.userId}
      `;
    } else {
      await tx`UPDATE app.app_user SET version = version + 1, updated_at = ${at} WHERE id = ${own.userId}`;
    }
    return { me: await readMe(tx, own.userId) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  if ("conflict" in answer) return problem(reply, "VERSION_CONFLICT", { current_version: answer.conflict });
  if ("missing" in answer) return problem(reply, "NOT_FOUND", { param: answer.missing });
  if (answer.me === null) return problem(reply, "UNAUTHENTICATED");
  return send(reply, 200, "self", "Me", answer.me);
}
