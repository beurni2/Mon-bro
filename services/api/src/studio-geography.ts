// Studio's geography (the contract's listStudioLocalities, previewGeographyChange,
// applyGeographyChange and listGeographyChanges; spec §2, §19; ux §27; S01; T6, T17, T54, T59): the
// localities and zones as Studio runs them, and the changes, each previewed first and applied with
// the operator's reason as a versioned and audited change.
//
// A preview counts who a change would affect, against the geography's version, for the operator
// who made it, for PREVIEW_MINUTES. Applying it is a command (./command.ts): its receipt; the
// geography's lock taken whole; the clock; the policy; then the preview checked again: another operator's,
// or none, is NOT_FOUND; expired, made against an older version, or counting branches or buyers
// differently now (open requests are shown, not compared), PREVIEW_STALE. The change sets the
// target's switch, raises the version, and writes the history row, the audit event and an outbox
// event together. Nothing is deleted: an archived zone stays for history and for the buyers who chose
// it (`Me.archived_zones`), and a change is undone by another.

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide, type Refusal } from "./authz/decide.ts";
import { audit, idempotencyKey, lockGeography, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { geographyVersion } from "./geography.ts";
import { newId } from "./ids.ts";
import { openPlansReaching, openRequestsReaching } from "./open-requests.ts";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

/** How long a preview can be applied (no source names a time; docs/plans/stage-1-geography.md). */
export const PREVIEW_MINUTES = 10;

type Action = "activate_locality" | "deactivate_locality" | "activate_zone" | "archive_zone";

const rolesOf = (id: string) => OPERATIONS.find((op) => op.id === id)?.studioRoles ?? [];

interface Impact {
  readonly branches: number;
  readonly buyers: number;
  readonly open_requests: number;
  /** Shown with the preview and not kept with it: like the requests, they don't make it stale. */
  readonly open_buying_plans: number;
}

/** The target's kind for the action, and the state the action leaves it in. */
function shapeOf(action: Action): { kind: "locality" | "zone"; active: boolean } {
  return {
    kind: action.endsWith("_locality") ? "locality" : "zone",
    active: action.startsWith("activate_"),
  };
}

/** The target's switch now, or null when no target of the action's kind has that id. */
async function switchOf(tx: postgres.TransactionSql, action: Action, targetId: string): Promise<boolean | null> {
  const rows =
    shapeOf(action).kind === "locality"
      ? await tx<{ active: boolean }[]>`SELECT active FROM app.locality WHERE id = ${targetId}`
      : await tx<{ active: boolean }[]>`SELECT active FROM app.zone WHERE id = ${targetId}`;
  return rows[0]?.active ?? null;
}

/** How many affected branches a preview names, by name (the contract: "the first affected branches"). */
export const AFFECTED_SHOWN = 10;

/**
 * Who the change touches, counted at `now`: the branches in the zone, or in a zone of the locality; the
 * buyers whose Mes zones hold it; and the open requests that reach it, and the open Plans d'achat with it among
 * theirs (./open-requests.ts). Each is made under the geography's lock, shared, so none is made while a change holds it
 * whole.
 */
async function impactOf(
  tx: postgres.TransactionSql,
  action: Action,
  targetId: string,
  now: ServerNow,
): Promise<Impact> {
  const [row] =
    shapeOf(action).kind === "locality"
      ? await tx<Impact[]>`
          SELECT (SELECT count(*)::int FROM app.branch WHERE locality_id = ${targetId}) AS branches,
                 (SELECT count(DISTINCT user_id)::int FROM app.buyer_zone WHERE locality_id = ${targetId}) AS buyers,
                 (${openRequestsReaching(tx, tx`SELECT id FROM app.zone WHERE locality_id = ${targetId}`, now)})
                   AS open_requests,
                 (${openPlansReaching(tx, tx`SELECT id FROM app.zone WHERE locality_id = ${targetId}`, now)})
                   AS open_buying_plans`
      : await tx<Impact[]>`
          SELECT (SELECT count(*)::int FROM app.branch WHERE zone_id = ${targetId}) AS branches,
                 (SELECT count(DISTINCT user_id)::int FROM app.buyer_zone WHERE zone_id = ${targetId}) AS buyers,
                 (${openRequestsReaching(tx, tx`SELECT id FROM app.zone WHERE id = ${targetId}`, now)}) AS open_requests,
                 (${openPlansReaching(tx, tx`SELECT id FROM app.zone WHERE id = ${targetId}`, now)})
                   AS open_buying_plans`;
  return {
    branches: row?.branches ?? 0,
    buyers: row?.buyers ?? 0,
    open_requests: row?.open_requests ?? 0,
    open_buying_plans: row?.open_buying_plans ?? 0,
  };
}

/** The first affected branches, by name (Studio's BranchRef: a branch's id, merchant, name and zone). */
async function affectedOf(
  tx: postgres.TransactionSql,
  action: Action,
  targetId: string,
): Promise<Record<string, unknown>[]> {
  const byLocality = shapeOf(action).kind === "locality";
  const rows = await tx<{ id: string; merchant_id: string; name: string; zone_id: string; zone_name: string }[]>`
    SELECT b.id, b.merchant_id, b.name, z.id AS zone_id, z.name AS zone_name
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
    WHERE (${byLocality} AND b.locality_id = ${targetId}) OR (NOT ${byLocality} AND b.zone_id = ${targetId})
    ORDER BY b.name COLLATE app.fr, b.id
    LIMIT ${AFFECTED_SHOWN}
  `;
  return rows.map((row) => ({
    id: row.id,
    merchant_id: row.merchant_id,
    name: row.name,
    zone: { id: row.zone_id, name: row.zone_name },
  }));
}

/** The Studio actor, after the authorization module's decision for the operation, at `now`. */
function studioActor(
  request: FastifyRequest,
  operationId: string,
  now: ServerNow,
): { readonly refusal: Refusal } | { readonly userId: string } {
  const actor = request.authenticated?.actor ?? GUEST;
  const decision = decide(actor, { action: "studio.call", roles: rolesOf(operationId) }, now);
  if (!decision.allowed) return { refusal: decision.refusal };
  return { userId: actor.kind === "studio" ? actor.userId : "" };
}

export async function listStudioLocalities(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioLocalities", now);
    if ("refusal" in actor) return actor;
    // One statement, so the version and the localities come from one snapshot.
    const rows = await tx<
      {
        version: number;
        locality_id: string | null;
        locality_name: string | null;
        locality_active: boolean | null;
        zone_id: string | null;
        zone_name: string | null;
        zone_active: boolean | null;
        branch_count: number | null;
      }[]
    >`
      SELECT (SELECT COALESCE(max(geography_version), 1)::int FROM app.geography_change) AS version,
             l.id AS locality_id, l.name AS locality_name, l.active AS locality_active,
             z.id AS zone_id, z.name AS zone_name, z.active AS zone_active,
             (SELECT count(*)::int FROM app.branch b WHERE b.zone_id = z.id) AS branch_count
      FROM (SELECT 1) AS one
      LEFT JOIN app.locality l ON true
      LEFT JOIN app.zone z ON z.locality_id = l.id
      ORDER BY l.active DESC, l.name COLLATE app.fr, l.id, z.name COLLATE app.fr, z.id
    `;
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const items: { id: string; name: string | null; active: boolean | null; zones: Record<string, unknown>[] }[] = [];
  for (const row of answer.rows) {
    if (row.locality_id === null) continue;
    let locality = items.at(-1);
    if (locality === undefined || locality.id !== row.locality_id) {
      locality = { id: row.locality_id, name: row.locality_name, active: row.locality_active, zones: [] };
      items.push(locality);
    }
    if (row.zone_id !== null) {
      locality.zones.push({
        id: row.zone_id,
        name: row.zone_name,
        active: row.zone_active,
        branch_count: row.branch_count ?? 0,
      });
    }
  }
  return send(reply, 200, "studio", "StudioLocalityList", {
    geography_version: answer.rows[0]?.version ?? 1,
    items,
  });
}

export async function previewGeographyChange(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { action: Action; target_id: string };
  return runCommand(deps, reply, undefined, async (tx) => {
    // Shared: the version and the counts come from one geography, and no change commits between.
    await lockGeography(tx, "shared");
    const version = await geographyVersion(tx);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "previewGeographyChange", now);
    if ("refusal" in actor) return actor;
    const current = await switchOf(tx, body.action, body.target_id);
    if (current === null) return { refusal: "NOT_FOUND", facts: { param: "target_id" } };
    // Opening what's open, or closing what's closed, changes nothing: the contract has no other code.
    if (current === shapeOf(body.action).active) return { refusal: "INVALID_REQUEST", facts: { param: "action" } };
    const impact = await impactOf(tx, body.action, body.target_id, now);
    const id = newId("gpv");
    const expires = later(now, PREVIEW_MINUTES * 60_000);
    await tx`
      INSERT INTO app.geography_preview (id, operator_id, action, target_id, impact_branches, impact_buyers,
                                         impact_open_requests, geography_version, created_at, expires_at)
      VALUES (${id}, ${actor.userId}, ${body.action}, ${body.target_id}, ${impact.branches}, ${impact.buyers},
              ${impact.open_requests}, ${version}, ${pgInstant(now.epochMicroseconds)}, ${pgInstant(expires)})
    `;
    return {
      ok: {
        status: 200,
        audience: "studio",
        schema: "GeographyPreview",
        value: {
          preview_id: id,
          action: body.action,
          target_id: body.target_id,
          impact,
          affected_branches: await affectedOf(tx, body.action, body.target_id),
          geography_version: version,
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
  action: Action;
  target_id: string;
  reason: string;
  operator_id: string;
  operator_name: string | null;
  geography_version: number;
  effective_us: string;
}

function changeOf(row: ChangeRow): Record<string, unknown> {
  return {
    id: row.id,
    action: row.action,
    target_id: row.target_id,
    reason: row.reason,
    by: { user_id: row.operator_id, ...(row.operator_name === null ? {} : { display_name: row.operator_name }) },
    geography_version: row.geography_version,
    effective_at: contractInstant(fromMicros(row.effective_us) ?? 0n),
  };
}

export async function applyGeographyChange(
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
    operationId: "applyGeographyChange",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, "applyGeographyChange", now);
      return "refusal" in operator ? operator : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    await lockGeography(tx, "whole");
    const version = await geographyVersion(tx);
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "applyGeographyChange", now);
    if ("refusal" in operator) return operator;
    const [preview] = await tx<
      {
        action: Action;
        target_id: string;
        impact_branches: number;
        impact_buyers: number;
        impact_open_requests: number;
        geography_version: number;
        expires_us: string;
      }[]
    >`
      SELECT action, target_id, impact_branches, impact_buyers, impact_open_requests, geography_version,
             (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
      FROM app.geography_preview
      WHERE id = ${body.preview_id} AND operator_id = ${operator.userId}
    `;
    if (!preview) return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
    const expired = now.epochMicroseconds >= (fromMicros(preview.expires_us) ?? 0n);
    if (expired || preview.geography_version !== version) return { refusal: "PREVIEW_STALE" };
    const impact = await impactOf(tx, preview.action, preview.target_id, now);
    // Open requests are shown, not compared: they expire and close without this lock, so a count of
    // them would make an apply stale with nothing in the geography changed (the contract's rule).
    const counted = impact.branches === preview.impact_branches && impact.buyers === preview.impact_buyers;
    if (!counted) return { refusal: "PREVIEW_STALE" };

    const { kind, active } = shapeOf(preview.action);
    const at = pgInstant(now.epochMicroseconds);
    if (kind === "locality") {
      await tx`UPDATE app.locality SET active = ${active}, updated_at = ${at} WHERE id = ${preview.target_id}`;
    } else {
      await tx`UPDATE app.zone SET active = ${active}, updated_at = ${at} WHERE id = ${preview.target_id}`;
    }
    const after = version + 1;
    const id = newId("gch");
    await tx`
      INSERT INTO app.geography_change (id, preview_id, action, target_id, reason, operator_id, impact_branches,
                                        impact_buyers, impact_open_requests, geography_version, effective_at)
      VALUES (${id}, ${body.preview_id}, ${preview.action}, ${preview.target_id}, ${body.reason}, ${operator.userId},
              ${impact.branches}, ${impact.buyers}, ${impact.open_requests}, ${after}, ${at})
    `;
    await audit(tx, {
      actorId: operator.userId,
      action: `geography.${preview.action}`,
      targetType: kind,
      targetId: preview.target_id,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "geography.changed",
      aggregateType: kind,
      aggregateId: preview.target_id,
      aggregateVersion: after,
      requestId: request.id,
      now,
      payload: { change_id: id, action: preview.action, target_id: preview.target_id, geography_version: after },
    });
    const [name] = await tx<{ display_name: string | null }[]>`
      SELECT display_name FROM app.app_user WHERE id = ${operator.userId}
    `;
    return {
      ok: {
        status: 201,
        audience: "studio",
        schema: "GeographyChange",
        value: changeOf({
          id,
          action: preview.action,
          target_id: preview.target_id,
          reason: body.reason,
          operator_id: operator.userId,
          operator_name: name?.display_name ?? null,
          geography_version: after,
          effective_us: String(now.epochMicroseconds),
        }),
        now,
      },
    };
  });
}

/** Newest first, by version; the cursor is the last change's own id, which says nothing else. */
export async function listGeographyChanges(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listGeographyChanges", now);
    if ("refusal" in actor) return actor;
    let below: number | null = null;
    if (query.cursor !== undefined) {
      const [from] = await tx<{ geography_version: number }[]>`
        SELECT geography_version FROM app.geography_change WHERE id = ${query.cursor}
      `;
      if (!from) return { invalid: "cursor" };
      below = from.geography_version;
    }
    const rows = await tx<ChangeRow[]>`
      SELECT c.id, c.action, c.target_id, c.reason, c.operator_id, u.display_name AS operator_name,
             c.geography_version, (EXTRACT(EPOCH FROM c.effective_at) * 1000000)::int8::text AS effective_us
      FROM app.geography_change c LEFT JOIN app.app_user u ON u.id = c.operator_id
      WHERE ${below === null} OR c.geography_version < ${below ?? 0}
      ORDER BY c.geography_version DESC
      LIMIT ${limit + 1}
    `;
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.rows.slice(0, limit).map(changeOf);
  const last = answer.rows.length > limit ? answer.rows[limit - 1] : undefined;
  return send(reply, 200, "studio", "GeographyChangePage", {
    items,
    ...(last === undefined ? {} : { next_cursor: last.id }),
  });
}
