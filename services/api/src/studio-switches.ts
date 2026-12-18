// Studio's feature switches (the contract's listFeatureSwitches, previewFeatureSwitch,
// applyFeatureSwitch and listFeatureSwitchChanges; spec §2, §19, §40; ux §19, §27; S14; T6, T44,
// T54, T59), and the pickers S14 reads beside them: the merchants with their branches
// (listStudioMerchants) and Studio's operators (listStudioStaff). Studio's admin alone.
//
// A feature is available at a branch only when its locality's switch is on and no switch on its
// zone, merchant or branch is off (the contract's FeatureScope; db/migrations/0013
// `app.feature_available`): a locality with no switch is closed, and a narrower scope with none
// closes nothing. A preview counts who a switch would affect, against the switch's version (0 while
// there's none), for the operator who made it, for PREVIEW_MINUTES. Applying it is a command
// (./command.ts): its receipt; the switches' lock whole; the clock; the policy; then the preview
// checked again: another operator's, or none, NOT_FOUND; paid joins turned on outside `dev`,
// PAID_JOINS_LOCKED (T44); expired, the switch's version moved, or its branches or buyers counted
// differently now (open requests are shown, not compared), PREVIEW_STALE. The change makes or flips
// the switch and writes its history row, the audit event and an outbox event together; at a merchant
// or a branch, it also queues the worker's jobs for the photos there, which a suspension takes off the
// public page and its lifting shows again (FQ89; ./branch-photo-jobs.ts `photosMoved`). Nothing is
// deleted: a switch is undone by another change.
//
// Since Stage 2A (ai §17; T69; migration 0036), the four AI workflows switch at the platform's own
// scope, Mon Bro as a whole (its id `platform`), and nowhere else; no commerce feature switches there,
// so either answers INVALID_REQUEST naming `scope`. With no switch a workflow is off, as a locality's
// features are. A platform switch counts nobody: no AI workflow closes a branch, a buyer's zones or a
// request. Turning one on outside `dev` answers AI_LOCKED, at the preview, the apply and a replay, as
// paid joins do (FQ59: Workers AI on `dev` with synthetic data alone, `prod` only on the founder's own
// yes); turning one off never is.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { fold } from "./catalog-text.ts";
import { photosMoved } from "./branch-photo-jobs.ts";
import { audit, idempotencyKey, lockSwitches, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { openRequestsReaching } from "./open-requests.ts";
import { send } from "./respond.ts";
import { PREVIEW_MINUTES } from "./studio-geography.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

/** The AI workflows' switches (the contract's FeatureKey, from `ai_request_guidance`). */
export const AI_FEATURE_KEYS = ["ai_request_guidance", "ai_merchant_guidance", "ai_voice", "ai_embeddings"] as const;
/** The contract's features, in its order (FeatureKey), which the list follows. */
export const FEATURE_KEYS = [
  "requests",
  "daily_prices",
  "buying_plans",
  "offer_plans",
  "paid_joins",
  ...AI_FEATURE_KEYS,
] as const;
/** The contract's scopes, widest first (FeatureScope). */
export const FEATURE_SCOPES = ["platform", "locality", "zone", "merchant", "branch"] as const;
/** The platform's scope: its one id, and the name Studio shows for it. */
export const PLATFORM = { id: "platform", name: "Mon Bro" } as const;

type Key = (typeof FEATURE_KEYS)[number];
type Scope = (typeof FEATURE_SCOPES)[number];

const isAi = (key: Key): boolean => (AI_FEATURE_KEYS as readonly string[]).includes(key);

interface Impact {
  readonly branches: number;
  readonly buyers: number;
  readonly open_requests: number;
}

/** A scope as Studio shows it: its own name now, and a branch's zone. */
interface ScopeFacts {
  readonly name: string;
  readonly zone: { readonly id: string; readonly name: string } | null;
}

/**
 * What having no switch at a scope means: a locality with none is closed, and so is an AI workflow
 * at the platform; a narrower one closes nothing.
 */
const unsetMeans = (scope: Scope): boolean => scope !== "locality" && scope !== "platform";

/**
 * Paid joins stay off outside `dev` until a contracted partner's evidence is recorded (T44). No
 * evidence can be recorded before the partner's stage (spec §15, §40), so outside `dev` turning them
 * on is always refused; turning them off never is.
 */
const paidJoinsLocked = (deps: Deps, key: Key, enabled: boolean): boolean =>
  key === "paid_joins" && enabled && deps.environment !== "dev";

/**
 * An AI workflow stays off outside `dev` (FQ59: Workers AI on `dev`, with synthetic data alone, until
 * the founder's own yes for `prod`), so turning one on there is always refused; turning one off never is.
 */
const aiLocked = (deps: Deps, key: Key, enabled: boolean): boolean =>
  isAi(key) && enabled && deps.environment !== "dev";

/** The scope's facts, or null when no scope of that kind has that id. */
async function scopeOf(tx: postgres.TransactionSql, scope: Scope, scopeId: string): Promise<ScopeFacts | null> {
  if (scope === "platform") return scopeId === PLATFORM.id ? { name: PLATFORM.name, zone: null } : null;
  if (scope === "branch") {
    const [row] = await tx<{ name: string; zone_id: string; zone_name: string }[]>`
      SELECT b.name, z.id AS zone_id, z.name AS zone_name
      FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${scopeId}
    `;
    return row ? { name: row.name, zone: { id: row.zone_id, name: row.zone_name } } : null;
  }
  const rows =
    scope === "locality"
      ? await tx<{ name: string }[]>`SELECT name FROM app.locality WHERE id = ${scopeId}`
      : scope === "zone"
        ? await tx<{ name: string }[]>`SELECT name FROM app.zone WHERE id = ${scopeId}`
        : await tx<{ name: string }[]>`SELECT business_name AS name FROM app.merchant WHERE id = ${scopeId}`;
  const [row] = rows;
  return row ? { name: row.name, zone: null } : null;
}

/** The switch set for a feature at a scope, or null when there's none there. */
async function switchAt(
  tx: postgres.TransactionSql,
  key: Key,
  scope: Scope,
  scopeId: string,
): Promise<{ id: string; enabled: boolean; version: number } | null> {
  const [row] = await tx<{ id: string; enabled: boolean; version: number }[]>`
    SELECT id, enabled, version FROM app.feature_switch WHERE key = ${key} AND scope = ${scope} AND scope_id = ${scopeId}
  `;
  return row ?? null;
}

/**
 * Who a switch reaches, counted at `now`: the branches in the locality or the zone, of the merchant, or
 * the branch itself; the buyers whose Mes zones are in that locality or hold that zone, or, for a
 * merchant or a branch, hold a zone one of its branches is in; and, for the requests' switch alone, the
 * open requests that reach one of those zones (./open-requests.ts): no other feature touches a request.
 * A request is made under the switches' lock, shared, so none is made while a change holds it whole.
 */
async function impactOf(
  tx: postgres.TransactionSql,
  key: Key,
  scope: Scope,
  scopeId: string,
  now: ServerNow,
): Promise<Impact> {
  if (scope === "platform") return { branches: 0, buyers: 0, open_requests: 0 };
  const zones = tx`
    SELECT id FROM app.zone
    WHERE (${scope} = 'locality' AND locality_id = ${scopeId}) OR (${scope} = 'zone' AND id = ${scopeId})
    UNION SELECT zone_id FROM app.branch
    WHERE (${scope} = 'merchant' AND merchant_id = ${scopeId}) OR (${scope} = 'branch' AND id = ${scopeId})
  `;
  const [row] = await tx<Impact[]>`
    WITH reached AS (
      SELECT id, zone_id FROM app.branch
      WHERE (${scope} = 'locality' AND locality_id = ${scopeId}) OR (${scope} = 'zone' AND zone_id = ${scopeId})
         OR (${scope} = 'merchant' AND merchant_id = ${scopeId}) OR (${scope} = 'branch' AND id = ${scopeId})
    )
    SELECT (SELECT count(*)::int FROM reached) AS branches,
           (SELECT count(DISTINCT user_id)::int FROM app.buyer_zone
            WHERE (${scope} = 'locality' AND locality_id = ${scopeId})
               OR (${scope} = 'zone' AND zone_id = ${scopeId})
               OR (${scope} IN ('merchant', 'branch') AND zone_id IN (SELECT zone_id FROM reached))) AS buyers,
           ${key === "requests" ? tx`(${openRequestsReaching(tx, zones, now)})` : tx`0`} AS open_requests
  `;
  return { branches: row?.branches ?? 0, buyers: row?.buyers ?? 0, open_requests: row?.open_requests ?? 0 };
}

/** A scope's name and a branch's zone, as the contract's switches carry them. */
function scoped(facts: ScopeFacts): Record<string, unknown> {
  return { scope_name: facts.name, ...(facts.zone === null ? {} : { scope_zone: facts.zone }) };
}

export async function listFeatureSwitches(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listFeatureSwitches", now);
    if ("refusal" in actor) return actor;
    const rows = await tx<
      {
        key: Key;
        scope: Scope;
        scope_id: string;
        scope_name: string;
        zone_id: string | null;
        zone_name: string | null;
        enabled: boolean;
        version: number;
        changed_us: string;
      }[]
    >`
      SELECT s.key, s.scope, s.scope_id,
             COALESCE(l.name, z.name, m.business_name, b.name,
                      CASE WHEN s.scope = 'platform' THEN ${PLATFORM.name}::text END) AS scope_name,
             bz.id AS zone_id, bz.name AS zone_name, s.enabled, s.version,
             (EXTRACT(EPOCH FROM s.changed_at) * 1000000)::int8::text AS changed_us
      FROM app.feature_switch s
      LEFT JOIN app.locality l ON l.id = s.locality_id
      LEFT JOIN app.zone z ON z.id = s.zone_id
      LEFT JOIN app.merchant m ON m.id = s.merchant_id
      LEFT JOIN app.branch b ON b.id = s.branch_id
      LEFT JOIN app.zone bz ON bz.id = b.zone_id
      ORDER BY pg_catalog.array_position(${FEATURE_KEYS}::text[], s.key),
               pg_catalog.array_position(${FEATURE_SCOPES}::text[], s.scope),
               COALESCE(l.name, z.name, m.business_name, b.name,
                        CASE WHEN s.scope = 'platform' THEN ${PLATFORM.name}::text END) COLLATE app.fr,
               s.scope_id
    `;
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "FeatureSwitchList", {
    items: answer.rows.map((row) => ({
      key: row.key,
      scope: row.scope,
      scope_id: row.scope_id,
      ...scoped({
        name: row.scope_name,
        zone: row.zone_id === null || row.zone_name === null ? null : { id: row.zone_id, name: row.zone_name },
      }),
      enabled: row.enabled,
      version: row.version,
      changed_at: contractInstant(fromMicros(row.changed_us) ?? 0n),
    })),
  });
}

/**
 * Previews a switch (previewFeatureSwitch; S14, ux §27): an AI workflow anywhere but the platform, or
 * a commerce feature there, INVALID_REQUEST naming `scope`; the scope NOT_FOUND naming `scope_id`
 * when none of its kind has that id; paid joins turned on outside `dev` PAID_JOINS_LOCKED, before any
 * reason is typed (T44), and an AI workflow AI_LOCKED (FQ59); a switch that already reads as asked
 * INVALID_REQUEST naming `enabled` (the contract has no other code: Studio says the change is
 * already in place).
 */
export async function previewFeatureSwitch(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { key: Key; scope: Scope; scope_id: string; enabled: boolean };
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    // The policy before the lock, so a role it refuses holds nothing; again after it (T54).
    const first = studioActor(request, "previewFeatureSwitch", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    // Shared: the version and the counts come from one state of the switches.
    await lockSwitches(tx, "shared");
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "previewFeatureSwitch", now);
    if ("refusal" in operator) return operator;
    if (isAi(body.key) !== (body.scope === "platform"))
      return { refusal: "INVALID_REQUEST", facts: { param: "scope" } };
    const facts = await scopeOf(tx, body.scope, body.scope_id);
    if (facts === null) return { refusal: "NOT_FOUND", facts: { param: "scope_id" } };
    if (paidJoinsLocked(deps, body.key, body.enabled)) return { refusal: "PAID_JOINS_LOCKED" };
    if (aiLocked(deps, body.key, body.enabled)) return { refusal: "AI_LOCKED" };
    const current = await switchAt(tx, body.key, body.scope, body.scope_id);
    if ((current?.enabled ?? unsetMeans(body.scope)) === body.enabled) {
      return { refusal: "INVALID_REQUEST", facts: { param: "enabled" } };
    }
    const impact = await impactOf(tx, body.key, body.scope, body.scope_id, now);
    const id = newId("fsp");
    const expires = later(now, PREVIEW_MINUTES * 60_000);
    await tx`
      INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                              impact_branches, impact_buyers, impact_open_requests, created_at,
                                              expires_at)
      VALUES (${id}, ${operator.userId}, ${body.key}, ${body.scope}, ${body.scope_id}, ${body.enabled},
              ${current?.version ?? 0}, ${impact.branches}, ${impact.buyers}, ${impact.open_requests},
              ${pgInstant(now.epochMicroseconds)}, ${pgInstant(expires)})
    `;
    return {
      ok: {
        status: 200,
        audience: "studio",
        schema: "FeatureSwitchPreview",
        value: {
          preview_id: id,
          key: body.key,
          scope: body.scope,
          scope_id: body.scope_id,
          ...scoped(facts),
          enabled: body.enabled,
          impact,
          expires_at: contractInstant(expires),
          server_time: contractInstant(now.epochMicroseconds),
        },
        now,
      },
    };
  });
}

interface ChangeRow {
  id: string;
  key: Key;
  scope: Scope;
  scope_id: string;
  scope_name: string;
  scope_zone_id: string | null;
  scope_zone_name: string | null;
  enabled: boolean;
  reason: string;
  operator_id: string;
  operator_name: string | null;
  version: number;
  effective_us: string;
}

function changeOf(row: ChangeRow): Record<string, unknown> {
  return {
    id: row.id,
    key: row.key,
    scope: row.scope,
    scope_id: row.scope_id,
    scope_name: row.scope_name,
    ...(row.scope_zone_id === null || row.scope_zone_name === null
      ? {}
      : { scope_zone: { id: row.scope_zone_id, name: row.scope_zone_name } }),
    enabled: row.enabled,
    reason: row.reason,
    by: { user_id: row.operator_id, ...(row.operator_name === null ? {} : { display_name: row.operator_name }) },
    version: row.version,
    effective_at: contractInstant(fromMicros(row.effective_us) ?? 0n),
  };
}

export async function applyFeatureSwitch(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { preview_id: string; reason: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  // The route's onRequest (./app.ts) lets only a live Studio session through, so the caller is a
  // Studio account; the role is the policy's to judge, after the locks and the clock.
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId: "applyFeatureSwitch",
    key,
    hash: requestHash(request.method, request.url, body),
    // A replay asks the policy again, then T44 and FQ59 again: a stored change that turned paid joins
    // or an AI workflow on answers PAID_JOINS_LOCKED or AI_LOCKED wherever they're locked, as a fresh
    // apply would.
    mayReplay: async (tx: postgres.TransactionSql, answer: string) => {
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, "applyFeatureSwitch", now);
      if ("refusal" in operator) return operator;
      const stored = JSON.parse(answer) as { key?: unknown; enabled?: unknown };
      const key = FEATURE_KEYS.find((known) => known === stored.key);
      if (key === undefined) return undefined;
      if (paidJoinsLocked(deps, key, stored.enabled === true)) return { refusal: "PAID_JOINS_LOCKED" as const };
      if (aiLocked(deps, key, stored.enabled === true)) return { refusal: "AI_LOCKED" as const };
      return undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before the lock, so a role it refuses holds nothing; again after it (T54).
    const first = studioActor(request, "applyFeatureSwitch", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    await lockSwitches(tx, "whole");
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "applyFeatureSwitch", now);
    if ("refusal" in operator) return operator;
    const [preview] = await tx<
      {
        key: Key;
        scope: Scope;
        scope_id: string;
        enabled: boolean;
        switch_version: number;
        impact_branches: number;
        impact_buyers: number;
        impact_open_requests: number;
        created_us: string;
        expires_us: string;
      }[]
    >`
      SELECT key, scope, scope_id, enabled, switch_version, impact_branches, impact_buyers, impact_open_requests,
             (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us,
             (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
      FROM app.feature_switch_preview
      WHERE id = ${body.preview_id} AND operator_id = ${operator.userId}
    `;
    if (!preview) return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
    if (paidJoinsLocked(deps, preview.key, preview.enabled)) return { refusal: "PAID_JOINS_LOCKED" };
    if (aiLocked(deps, preview.key, preview.enabled)) return { refusal: "AI_LOCKED" };
    // Only while it holds: from its making (a clock set back on `dev` reads as stale) to its expiry.
    const made = fromMicros(preview.created_us) ?? 0n;
    const expires = fromMicros(preview.expires_us) ?? 0n;
    if (now.epochMicroseconds < made || now.epochMicroseconds >= expires) return { refusal: "PREVIEW_STALE" };
    const current = await switchAt(tx, preview.key, preview.scope, preview.scope_id);
    if ((current?.version ?? 0) !== preview.switch_version) return { refusal: "PREVIEW_STALE" };
    const impact = await impactOf(tx, preview.key, preview.scope, preview.scope_id, now);
    // Open requests are shown, not compared: they expire and close without the switches' lock, so a
    // count of them would make an apply stale with nothing in the switch changed (the contract's rule).
    const counted = impact.branches === preview.impact_branches && impact.buyers === preview.impact_buyers;
    const facts = await scopeOf(tx, preview.scope, preview.scope_id);
    if (!counted || facts === null) return { refusal: "PREVIEW_STALE" };

    // The preview refused a switch already as asked, and its version hasn't moved since, so this
    // flips it, or makes it in the state having none didn't mean.
    const at = pgInstant(now.epochMicroseconds);
    const version = (current?.version ?? 0) + 1;
    const switchId = current?.id ?? newId("fsw");
    const changeId = newId("fsc");
    await tx`
      INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name,
                                             scope_zone_id, scope_zone_name, enabled, reason, operator_id,
                                             impact_branches, impact_buyers, impact_open_requests, version,
                                             effective_at)
      VALUES (${changeId}, ${body.preview_id}, ${switchId}, ${preview.key}, ${preview.scope}, ${preview.scope_id},
              ${facts.name}, ${facts.zone?.id ?? null}, ${facts.zone?.name ?? null}, ${preview.enabled},
              ${body.reason}, ${operator.userId}, ${impact.branches}, ${impact.buyers}, ${impact.open_requests},
              ${version}, ${at})
    `;
    if (current === null) {
      const column = (scope: Scope) => (preview.scope === scope ? preview.scope_id : null);
      await tx`
        INSERT INTO app.feature_switch (id, key, scope, scope_id, locality_id, zone_id, merchant_id, branch_id,
                                        enabled, version, created_at, changed_at)
        VALUES (${switchId}, ${preview.key}, ${preview.scope}, ${preview.scope_id}, ${column("locality")},
                ${column("zone")}, ${column("merchant")}, ${column("branch")}, ${preview.enabled}, 1, ${at}, ${at})
      `;
    } else {
      // The version again, though the lock already holds it: a second look costs nothing.
      const flipped = await tx`
        UPDATE app.feature_switch SET enabled = ${preview.enabled}, version = ${version}, changed_at = ${at}
        WHERE id = ${switchId} AND version = ${current.version}
      `;
      if (flipped.count !== 1) return { refusal: "PREVIEW_STALE" };
    }
    await audit(tx, {
      actorId: operator.userId,
      action: preview.enabled ? "feature_switch.on" : "feature_switch.off",
      targetType: "feature_switch",
      targetId: switchId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "feature_switch.changed",
      aggregateType: "feature_switch",
      aggregateId: switchId,
      aggregateVersion: version,
      requestId: request.id,
      now,
      payload: {
        change_id: changeId,
        key: preview.key,
        scope: preview.scope,
        scope_id: preview.scope_id,
        state: preview.enabled ? "on" : "off",
        version,
      },
    });
    // A switch at a merchant or a branch may suspend it or lift its suspension (every feature off there),
    // which hides or shows its photos on the public page (FQ89): each photo there gets its public copy
    // queued, or its removal, the job rows locked last.
    if (preview.scope === "merchant") await photosMoved(tx, { merchantId: preview.scope_id }, now);
    if (preview.scope === "branch") await photosMoved(tx, { branchId: preview.scope_id }, now);
    const [name] = await tx<{ display_name: string | null }[]>`
      SELECT display_name FROM app.app_user WHERE id = ${operator.userId}
    `;
    return {
      ok: {
        status: 201,
        audience: "studio",
        schema: "FeatureSwitchChange",
        value: changeOf({
          id: changeId,
          key: preview.key,
          scope: preview.scope,
          scope_id: preview.scope_id,
          scope_name: facts.name,
          scope_zone_id: facts.zone?.id ?? null,
          scope_zone_name: facts.zone?.name ?? null,
          enabled: preview.enabled,
          reason: body.reason,
          operator_id: operator.userId,
          operator_name: name?.display_name ?? null,
          version,
          effective_us: String(now.epochMicroseconds),
        }),
        now,
      },
    };
  });
}

/** Newest first, in the order the changes committed; the cursor is the last change's own id. */
export async function listFeatureSwitchChanges(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listFeatureSwitchChanges", now);
    if ("refusal" in actor) return actor;
    let below: string | null = null;
    if (query.cursor !== undefined) {
      const [from] = await tx<{ seq: string }[]>`
        SELECT seq::text AS seq FROM app.feature_switch_change WHERE id = ${query.cursor}
      `;
      if (!from) return { invalid: "cursor" };
      below = from.seq;
    }
    const rows = await tx<ChangeRow[]>`
      SELECT c.id, c.key, c.scope, c.scope_id, c.scope_name, c.scope_zone_id, c.scope_zone_name, c.enabled,
             c.reason, c.operator_id, u.display_name AS operator_name, c.version,
             (EXTRACT(EPOCH FROM c.effective_at) * 1000000)::int8::text AS effective_us
      FROM app.feature_switch_change c LEFT JOIN app.app_user u ON u.id = c.operator_id
      WHERE ${below === null} OR c.seq < ${below ?? "0"}::int8
      ORDER BY c.seq DESC
      LIMIT ${limit + 1}
    `;
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.rows.slice(0, limit).map(changeOf);
  const last = answer.rows.length > limit ? answer.rows[limit - 1] : undefined;
  return send(reply, 200, "studio", "FeatureSwitchChangePage", {
    items,
    ...(last === undefined ? {} : { next_cursor: last.id }),
  });
}

/**
 * Merchants for S14's picker (listStudioMerchants): each word of `q`, folded as the catalog folds
 * text, starts a word of the folded business name ("awa" finds "Maison Awa", "electro" "Wend
 * Électronique"), and a number matches a whole number, as the catalog's search does
 * (`app.starts_a_word`: "20" doesn't find "Boutique 2000"); a `q` of nothing but punctuation has no
 * word to find, so nothing matches it. By business name in French order, then id; each with its
 * branches by name and their zones. Nothing of its verification, owner or staff. The cursor is the
 * last merchant's id.
 */
export async function listStudioMerchants(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { q?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const words = [...new Set(fold(query.q ?? "").split(" "))].filter((word) => word !== "");
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioMerchants", now);
    if ("refusal" in actor) return actor;
    if (query.q !== undefined && words.length === 0) return { merchants: [], shown: [], branches: [] };
    let after: { name: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      const [from] = await tx<{ name: string }[]>`
        SELECT business_name AS name FROM app.merchant WHERE id = ${query.cursor}
      `;
      if (!from) return { invalid: "cursor" };
      after = { name: from.name, id: query.cursor };
    }
    const merchants = await tx<{ id: string; business_name: string }[]>`
      SELECT m.id, m.business_name FROM app.merchant m
      WHERE NOT EXISTS (
              SELECT 1 FROM pg_catalog.unnest(${words}::text[]) AS w (word)
              WHERE NOT app.starts_a_word(app.fold(m.business_name), w.word))
        AND (${after === null} OR (m.business_name COLLATE app.fr, m.id)
                                  > (${after?.name ?? ""}::text COLLATE app.fr, ${after?.id ?? ""}::text))
      ORDER BY m.business_name COLLATE app.fr, m.id
      LIMIT ${limit + 1}
    `;
    const shown = merchants.slice(0, limit);
    const branches = await tx<{ id: string; merchant_id: string; name: string; zone_id: string; zone_name: string }[]>`
      SELECT b.id, b.merchant_id, b.name, z.id AS zone_id, z.name AS zone_name
      FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
      WHERE b.merchant_id = ANY(${shown.map((row) => row.id)}::text[])
      ORDER BY b.name COLLATE app.fr, b.id
    `;
    return { merchants, shown, branches };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.shown.map((merchant) => ({
    id: merchant.id,
    business_name: merchant.business_name,
    branches: answer.branches
      .filter((branch) => branch.merchant_id === merchant.id)
      .map((branch) => ({
        id: branch.id,
        merchant_id: branch.merchant_id,
        name: branch.name,
        zone: { id: branch.zone_id, name: branch.zone_name },
      })),
  }));
  const last = answer.merchants.length > limit ? answer.shown.at(-1) : undefined;
  return send(reply, 200, "studio", "StudioMerchantPage", {
    items,
    ...(last === undefined ? {} : { next_cursor: last.id }),
  });
}

/**
 * Studio's operators (listStudioStaff; S14): every account holding an active Studio role, with its
 * roles (admin, support, finance), its name if it has one, its number's last two digits and never
 * more (T13), whether its second factor is enrolled, and its last Studio sign-in (its newest Studio
 * session's start). By name, then id.
 */
export async function listStudioStaff(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioStaff", now);
    if ("refusal" in actor) return actor;
    const rows = await tx<
      {
        user_id: string;
        display_name: string | null;
        phone_suffix: string;
        roles: string[];
        enrolled: boolean;
        last_us: string | null;
      }[]
    >`
      SELECT u.id AS user_id, u.display_name, pg_catalog.right(p.phone_e164, 2) AS phone_suffix,
             pg_catalog.array_agg(r.role ORDER BY pg_catalog.array_position(ARRAY['admin', 'support', 'finance'], r.role))
               AS roles,
             COALESCE(f.enrolled_at IS NOT NULL, false) AS enrolled,
             (SELECT (EXTRACT(EPOCH FROM max(s.created_at)) * 1000000)::int8::text
              FROM app.session s WHERE s.user_id = u.id AND s.client = 'studio') AS last_us
      FROM app.studio_role r
      JOIN app.app_user u ON u.id = r.user_id
      JOIN app.user_phone p ON p.user_id = u.id
      LEFT JOIN app.studio_second_factor f ON f.user_id = u.id
      WHERE r.revoked_at IS NULL
      GROUP BY u.id, u.display_name, p.phone_e164, f.enrolled_at
      ORDER BY u.display_name COLLATE app.fr NULLS LAST, u.id
    `;
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioStaffList", {
    items: answer.rows.map((row) => ({
      user_id: row.user_id,
      ...(row.display_name === null ? {} : { display_name: row.display_name }),
      phone_suffix: row.phone_suffix,
      roles: row.roles,
      second_factor_enrolled: row.enrolled,
      ...(row.last_us === null ? {} : { last_signed_in_at: contractInstant(fromMicros(row.last_us) ?? 0n) }),
    })),
  });
}
