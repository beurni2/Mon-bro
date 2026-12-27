// An address's own check in Studio, S03 (the contract's listStudioBranchChecks, getStudioBranchCheck and
// decideBranchCheck; spec §18, §19; FQ88, FQ146; T1, T6, T7, T9, T13, T14, T24, T46, T54, T55, T65;
// docs/plans/stage-4-branch-check.md). An address added after its shop's file was first sent (./branch-checks.ts)
// waits here, apart from the shops' files (./studio-verification.ts).
//
// Admin and support read them; only admin answers, and only one that was sent, under `If-Match`, as one command
// whose write carries the history, the audit and the outbox event together. Once approved, the address meets
// buyers, if its shop's file lets it: it's told of the open requests it can answer now, and its photos get their
// public copies. Whether it may is the database's rule alone (`app.branch_published`, 0077).
//
// Locks: the shop's file, shared, so a decision on it and one on its address each see the other; the check; then
// the clock.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { CheckState } from "./branch-check-facts.ts";
import { photosMoved } from "./branch-photo-jobs.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { dispatchNewlyAdmitted } from "./leads.ts";
import { photoList, photosOf, signPhotos } from "./photos.ts";
import { branchOf, branchRow } from "./pro.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { inItemOrder } from "./verification.ts";

const micros = (tx: postgres.TransactionSql, at: string) => tx`(EXTRACT(EPOCH FROM ${tx(at)}) * 1000000)::int8::text`;

/**
 * The addresses in one state, `submitted` by default, the longest sent first, then by id (listStudioBranchChecks).
 * The cursor is the last one's sending, by its step's id, which is kept: an answer or another sending since moves
 * the address, never the place.
 */
export async function listStudioBranchChecks(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { state?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioBranchChecks", now);
    if ("refusal" in actor) return actor;
    const [after] =
      query.cursor === undefined
        ? []
        : await tx<{ at: string; branch_id: string }[]>`
            SELECT occurred_at::text AS at, branch_id FROM app.branch_check_step
            WHERE id = ${query.cursor} AND by_party = 'merchant'
          `;
    if (query.cursor !== undefined && after === undefined) return { invalid: "cursor" };
    const rows = await tx<
      {
        step_id: string;
        branch_id: string;
        merchant_id: string;
        branch_name: string;
        zone_id: string;
        zone_name: string;
        business_name: string;
        state: CheckState;
        submitted_us: string;
      }[]
    >`
      SELECT s.id AS step_id, c.branch_id, c.merchant_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name,
             m.business_name, c.state, ${micros(tx, "c.submitted_at")} AS submitted_us
      FROM app.branch_check c
      JOIN app.branch b ON b.id = c.branch_id JOIN app.zone z ON z.id = b.zone_id
      JOIN app.merchant m ON m.id = c.merchant_id
      CROSS JOIN LATERAL (SELECT k.id FROM app.branch_check_step k
                          WHERE k.branch_id = c.branch_id AND k.by_party = 'merchant'
                          ORDER BY k.version DESC LIMIT 1) s
      WHERE c.state = ${query.state ?? "submitted"}
        AND (${after === undefined} OR (c.submitted_at, c.branch_id)
                                       > (${after?.at ?? "infinity"}::timestamptz, ${after?.branch_id ?? ""}::text))
      ORDER BY c.submitted_at, c.branch_id
      LIMIT ${limit + 1}
    `;
    return { now, rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const shown = answer.rows.slice(0, limit);
  const last = shown.at(-1);
  return send(reply, 200, "studio", "StudioBranchCheckPage", {
    items: shown.map((row) => ({
      branch: {
        id: row.branch_id,
        merchant_id: row.merchant_id,
        name: row.branch_name,
        zone: { id: row.zone_id, name: row.zone_name },
      },
      merchant: { id: row.merchant_id, business_name: row.business_name },
      state: row.state,
      submitted_at: contractInstant(fromMicros(row.submitted_us) ?? 0n),
    })),
    ...(answer.rows.length > limit && last !== undefined ? { next_cursor: last.step_id } : {}),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}

/**
 * The address as Studio examines it (the contract's StudioBranchCheck), its photos without their URLs (signed after
 * the transaction), or null when it has no check, or none sent yet.
 */
async function examined(
  tx: postgres.TransactionSql,
  branchId: string,
  now: ServerNow,
): Promise<({ readonly branch: Record<string, unknown> } & Record<string, unknown>) | null> {
  const [check] = await tx<
    {
      state: CheckState;
      requested_items: string[];
      version: number;
      merchant_id: string;
      business_name: string;
      suffix: string;
      verification_id: string;
      verification_status: string;
    }[]
  >`
    SELECT c.state, c.requested_items, c.version, c.merchant_id, m.business_name,
           pg_catalog.right(m.business_phone_e164, 2) AS suffix, v.id AS verification_id, v.status AS verification_status
    FROM app.branch_check c JOIN app.merchant m ON m.id = c.merchant_id
    JOIN app.verification v ON v.merchant_id = c.merchant_id
    WHERE c.branch_id = ${branchId}
  `;
  const row = check === undefined ? null : await branchRow(tx, branchId);
  if (check === undefined || row === null) return null;
  const branch = branchOf(branchId, row, (await photosOf(tx, [branchId])).get(branchId) ?? []);
  const documents = await tx<{ id: string; content_type: string; byte_size: number; ready_us: string }[]>`
    SELECT d.upload_id AS id, u.content_type, u.ready_byte_size AS byte_size, ${micros(tx, "u.ready_at")} AS ready_us
    FROM app.branch_check_document d JOIN app.branch_check_step s ON s.id = d.step_id
    JOIN app.upload u ON u.id = d.upload_id
    WHERE d.branch_id = ${branchId}
    ORDER BY s.version, d.upload_id
  `;
  const steps = await tx<
    {
      state: string;
      by_party: string;
      reason: string | null;
      note: string | null;
      requested_items: string[];
      at_us: string;
    }[]
  >`
    SELECT state, by_party, reason, note, requested_items, ${micros(tx, "occurred_at")} AS at_us
    FROM app.branch_check_step WHERE branch_id = ${branchId} ORDER BY version
  `;
  const note = steps.findLast((step) => step.by_party === "merchant")?.note ?? null;
  const asked = steps.findLast((step) => step.by_party === "studio");
  // What Studio asked for, while it's waiting for it, then beside what was sent again to answer it.
  const requested = check.state === "needs_information" || check.state === "submitted" ? asked?.requested_items : [];
  return {
    branch,
    merchant: {
      id: check.merchant_id,
      business_name: check.business_name,
      business_phone_suffix: check.suffix,
      verification_id: check.verification_id,
      verification_status: check.verification_status,
    },
    state: check.state,
    documents: documents.map((document) => ({
      id: document.id,
      kind: "branch_document",
      branch: { id: branchId, merchant_id: row.merchant_id, name: row.name, zone: branch["zone"] },
      content_type: document.content_type,
      byte_size: document.byte_size,
      uploaded_at: contractInstant(fromMicros(document.ready_us) ?? 0n),
    })),
    ...(note === null ? {} : { note }),
    requested_items: inItemOrder(requested ?? []),
    history: steps.map((step) => ({
      status: step.state,
      at: contractInstant(fromMicros(step.at_us) ?? 0n),
      by: step.by_party,
      ...(step.reason === null ? {} : { reason: step.reason }),
    })),
    version: check.version,
    server_time: contractInstant(now.epochMicroseconds),
  };
}

/** Signs the address's photos' read URLs, after the transaction (T24). */
const signed = (deps: Pick<Deps, "storage">, address: Record<string, unknown>): Promise<unknown> =>
  signPhotos(deps, photoList((address["branch"] as Record<string, unknown>)["photos"]));

export async function getStudioBranchCheck(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "getStudioBranchCheck", now);
    if ("refusal" in actor) return actor;
    const address = await examined(tx, branchId, now);
    return address === null ? { refusal: "NOT_FOUND" as const } : { address };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  await signed(deps, answer.address);
  return send(reply, 200, "studio", "StudioBranchCheck", answer.address);
}

type DecisionBody =
  | { readonly decision: "approve"; readonly reason?: string }
  | { readonly decision: "request_information"; readonly requested_items: string[]; readonly reason: string }
  | { readonly decision: "reject"; readonly reason: string };

/** Where an answer leaves the check. */
const STATE_AFTER = {
  approve: "approved",
  request_information: "needs_information",
  reject: "rejected",
} as const;

export async function decideBranchCheck(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as DecisionBody;
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  // The policy, then the check, so a guessed id learns nothing from the header or from a key reused (T7).
  const mayReplay = async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, "decideBranchCheck", await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.branch_check WHERE branch_id = ${branchId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    return refused ? problem(reply, refused.refusal) : problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId: "decideBranchCheck",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay,
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const [file] = await tx<{ status: string }[]>`
        SELECT status FROM app.verification
        WHERE merchant_id = (SELECT merchant_id FROM app.branch WHERE id = ${branchId}) FOR SHARE
      `;
      // The address before its check, as its own edit and its sending take them (T24): telling it of the open requests
      // names it, which would wait for an edit that waits for the check.
      await tx`SELECT 1 FROM app.branch WHERE id = ${branchId} FOR SHARE`;
      const [check] = await tx<{ merchant_id: string; state: CheckState; version: number }[]>`
        SELECT merchant_id, state, version FROM app.branch_check WHERE branch_id = ${branchId} FOR UPDATE
      `;
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, "decideBranchCheck", now);
      if ("refusal" in operator) return operator;
      if (!check) return { refusal: "NOT_FOUND" };
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (check.version !== expected) {
        return { refusal: "VERSION_CONFLICT", facts: { current_version: check.version } };
      }
      if (check.state !== "submitted") return { refusal: "STATE_CONFLICT" };
      // A shop whose own file was refused can send nothing more for an address (`submitBranchCheck`).
      if (body.decision === "request_information" && file?.status === "rejected") return { refusal: "STATE_CONFLICT" };
      const requested = body.decision === "request_information" ? inItemOrder(body.requested_items) : [];
      const state = STATE_AFTER[body.decision];
      const reason = body.reason ?? null;
      const at = pgInstant(now.epochMicroseconds);
      const version = check.version + 1;
      // The shop reads the reason with what it must do again, or with a refusal; an approval's stays in the history.
      await tx`
        UPDATE app.branch_check
        SET state = ${state}, requested_items = ${tx.json(requested)}, decided_at = ${at},
            reason = ${state === "approved" ? null : reason}, version = ${version}, updated_at = ${at}
        WHERE branch_id = ${branchId}
      `;
      await tx`
        INSERT INTO app.branch_check_step (id, branch_id, state, by_party, actor_id, reason, requested_items, request_id,
                                           occurred_at, version)
        VALUES (${newId("bck")}, ${branchId}, ${state}, 'studio', ${operator.userId}, ${reason}, ${tx.json(requested)},
                ${request.id}, ${at}, ${version})
      `;
      await audit(tx, {
        actorId: operator.userId,
        action: `branch_check.${body.decision}`,
        targetType: "branch_check",
        targetId: branchId,
        reason,
        requestId: request.id,
        now,
      });
      await outbox(tx, {
        type: "branch_check.decided",
        aggregateType: "branch_check",
        aggregateId: branchId,
        aggregateVersion: version,
        requestId: request.id,
        now,
        payload: { merchant_id: check.merchant_id, state },
      });
      if (state === "approved") {
        // It may meet buyers now: the open requests it can answer (T46, T65), then its photos' public copies (ADR-056).
        await dispatchNewlyAdmitted(tx, { branchIds: [branchId], requestId: request.id, now });
        await photosMoved(tx, { branchId }, now);
      }
      const address = await examined(tx, branchId, now);
      if (address === null) throw new Error("studio-branch-checks: the check went missing under its lock");
      return { ok: { status: 201, audience: "studio", schema: "StudioBranchCheck", value: address, now } };
    },
    async (stored) => {
      const out = structuredClone(stored) as Record<string, unknown>;
      await signed(deps, out);
      return out;
    },
  );
}
