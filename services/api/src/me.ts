// The caller's own profile (the contract's getMe, updateMe and replaceMyZones; spec §2; B03, B29;
// T13, T17, T54): the name, the city, Mes zones and the interests, the number only as its last two
// digits. Only the account's own session reaches it, through the authorization module
// (`account.own`; T6). A chosen zone whose zone or locality is no longer active is answered apart,
// in `archived_zones`, so the app can offer a replacement (spec §2, A14); it no longer counts for a
// complete profile. The two changes are commands (./command.ts): the account's row locked, then
// (for Mes zones) the geography's lock shared, then the clock, the policy and the version.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { decide } from "./authz/decide.ts";
import { ifMatch, lockGeography, runCommand, type Outcome } from "./command.ts";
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
    WHERE b.user_id = ${userId} ORDER BY z.name COLLATE app.fr, z.id
  `;
  const zones = chosen.filter((zone) => zone.open);
  const archived = chosen.filter((zone) => !zone.open);
  const interests = await tx<{ id: string }[]>`
    SELECT c.id FROM app.buyer_interest i
    JOIN app.category c ON c.id = i.category_id
    WHERE i.user_id = ${userId} AND app.category_offered(c.id)
    ORDER BY c.name COLLATE app.fr, c.id
  `;
  return {
    id: user.id,
    phone_suffix: user.suffix,
    ...(user.display_name !== null ? { display_name: user.display_name } : {}),
    ...(user.locality_id !== null ? { locality: { id: user.locality_id, name: user.locality_name } } : {}),
    zones: zones.map((zone) => ({ id: zone.id, name: zone.name })),
    archived_zones: archived.map((zone) => ({ id: zone.id, name: zone.name })),
    // The categories still offered (listCategories); one Studio closes stays chosen, unshown.
    interest_category_ids: interests.map((category) => category.id),
    profile_complete: user.display_name !== null && user.locality_id !== null && zones.length > 0,
    version: user.version,
    created_at: contractInstant(BigInt(user.created_us)),
  };
}

/** The account the request's session belongs to, if the authorization module lets it act on it. */
export async function ownAccount(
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

/**
 * The command's shared locks (`alsoLock`), then the account's row, then the clock, the policy and
 * `If-Match`'s version (T54's steps 2 to 5). The advisory locks come before any row lock (ADR-042): a
 * publication, which counts its account's requests under this row (./intents.ts `roomFor`), takes the
 * geography's lock and then the account as a save of Mes zones does, so the two never wait on each other in
 * a cycle. The row is held `FOR NO KEY UPDATE`, which a row that only names the account (its key check takes
 * `FOR KEY SHARE`) doesn't wait for.
 */
async function checkedAccount(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  expected: number | undefined,
  alsoLock: (tx: postgres.TransactionSql) => Promise<void>,
): Promise<{ userId: string; now: ServerNow } | Extract<Outcome, { refusal: unknown }>> {
  const actor = request.authenticated?.actor;
  if (actor?.kind === "person" && expected !== undefined) {
    await alsoLock(tx);
    await tx`SELECT id FROM app.app_user WHERE id = ${actor.userId} FOR NO KEY UPDATE`;
  }
  const own = await ownAccount(deps, tx, request);
  if ("refusal" in own) return { refusal: own.refusal };
  if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
  const [row] = await tx<{ version: number }[]>`SELECT version FROM app.app_user WHERE id = ${own.userId}`;
  if (!row) return { refusal: "UNAUTHENTICATED" };
  if (row.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
  return own;
}

/** The profile after a change, as the command's answer. */
async function answerMe(tx: postgres.TransactionSql, userId: string, now: ServerNow): Promise<Outcome> {
  const me = await readMe(tx, userId);
  if (me === null) return { refusal: "UNAUTHENTICATED" };
  return { ok: { status: 200, audience: "self", schema: "Me", value: me, now } };
}

/**
 * Changes the name or the interests (the contract's updateMe), under `If-Match`: the authorization
 * module first, so a session that isn't the account's learns nothing from what it sent (T7); then
 * the header; the account's row locked, then the clock (T1), then the version checked; an older
 * version changes nothing and answers the current one (T54). Each interest is a category offered
 * now (listCategories), else NOT_FOUND; the list given replaces the interests, and an empty one
 * clears them.
 */
export async function updateMe(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const expected = ifMatch(request.headers["if-match"]);
  const body = request.body as { display_name?: string; interest_category_ids?: string[] };
  return runCommand(deps, reply, undefined, async (tx) => {
    const own = await checkedAccount(deps, tx, request, expected, () => Promise.resolve());
    if ("refusal" in own) return own;
    const interests = body.interest_category_ids;
    if (interests !== undefined && interests.length > 0) {
      const offered = await tx<{ id: string }[]>`
        SELECT c.id FROM app.category c
        WHERE c.id = ANY(${interests}) AND app.category_offered(c.id)
      `;
      if (offered.length !== interests.length)
        return { refusal: "NOT_FOUND", facts: { param: "interest_category_ids" } };
    }
    const at = pgInstant(own.now.epochMicroseconds);
    if (body.display_name !== undefined) {
      await tx`
        UPDATE app.app_user SET display_name = ${body.display_name}, version = version + 1, updated_at = ${at}
        WHERE id = ${own.userId}
      `;
    } else {
      await tx`UPDATE app.app_user SET version = version + 1, updated_at = ${at} WHERE id = ${own.userId}`;
    }
    if (interests !== undefined) {
      await tx`DELETE FROM app.buyer_interest WHERE user_id = ${own.userId}`;
      if (interests.length > 0) {
        const rows = interests.map((id) => ({ user_id: own.userId, category_id: id, created_at: at }));
        await tx`INSERT INTO app.buyer_interest ${tx(rows, "user_id", "category_id", "created_at")}`;
      }
    }
    return answerMe(tx, own.userId, own.now);
  });
}

/**
 * Replaces the city and Mes zones together (the contract's replaceMyZones; spec §2, §28), under
 * `If-Match`. The account's row is locked, then the geography's lock shared, so a Studio change and
 * this save never interleave: a zone it keeps is open when it commits. The locality is active, and
 * every zone active and in it (LOCALITY_NOT_ACTIVE, ZONE_NOT_ACTIVE). It writes the city, Mes zones
 * and the version, and nothing else (T17): the zones Studio archived since leave with the save.
 */
export async function replaceMyZones(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const expected = ifMatch(request.headers["if-match"]);
  const body = request.body as { locality_id: string; zone_ids: string[] };
  return runCommand(deps, reply, undefined, async (tx) => {
    const own = await checkedAccount(deps, tx, request, expected, (locked) => lockGeography(locked, "shared"));
    if ("refusal" in own) return own;
    const [locality] = await tx<{ active: boolean }[]>`SELECT active FROM app.locality WHERE id = ${body.locality_id}`;
    if (!locality?.active) return { refusal: "LOCALITY_NOT_ACTIVE", facts: { param: "locality_id" } };
    const open = await tx<{ id: string }[]>`
      SELECT id FROM app.zone WHERE id = ANY(${body.zone_ids}) AND locality_id = ${body.locality_id} AND active
    `;
    if (open.length !== body.zone_ids.length) return { refusal: "ZONE_NOT_ACTIVE", facts: { param: "zone_ids" } };
    const at = pgInstant(own.now.epochMicroseconds);
    await tx`DELETE FROM app.buyer_zone WHERE user_id = ${own.userId}`;
    await tx`
      UPDATE app.app_user SET locality_id = ${body.locality_id}, version = version + 1, updated_at = ${at}
      WHERE id = ${own.userId}
    `;
    const rows = body.zone_ids.map((zone) => ({
      user_id: own.userId,
      zone_id: zone,
      locality_id: body.locality_id,
      created_at: at,
    }));
    await tx`INSERT INTO app.buyer_zone ${tx(rows, "user_id", "zone_id", "locality_id", "created_at")}`;
    return answerMe(tx, own.userId, own.now);
  });
}
