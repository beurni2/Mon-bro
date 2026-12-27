// An address sent for its own check (the contract's submitBranchCheck; M02, M20; spec §18, §26; FQ146; T1, T6, T7,
// T14, T24, T54; docs/plans/stage-4-branch-check.md). A shop's file judges the addresses that were there when it was
// first sent (./verification.ts); its owner sends each one added later here, once it's ready: an open zone, opening
// hours, a photo, and a document only when Studio asked for one (FQ39). It doesn't wait for Studio's decision on the
// file, and Studio answers it apart (./studio-branch-checks.ts).
//
// Locks, all before the clock: the geography, shared; the shop, shared, then its file, shared, so neither moves
// under it; the branch, whole, so two sendings queue and no photo or detail changes under it; its check; then the
// documents' uploads, by id.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { BranchFacts } from "./authz/decide.ts";
import { lockCheck, ownChecks, type CheckState } from "./branch-check-facts.ts";
import { idempotencyKey, lockGeography, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { pgInstant } from "./time/instants.ts";
import { lockUploads } from "./uploads.ts";
import { branchesOf, documentUploadsRefused, missingFor } from "./verification.ts";

interface Sending {
  readonly document_upload_ids: readonly string[];
  readonly note?: string;
}

/**
 * Whether the caller owns the branch's shop. Someone who works at the address reads FORBIDDEN; to anyone else signed
 * in, the shop's other addresses' staff among them, it's missing, as one that isn't there is (T7).
 */
async function mayManage(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branch: BranchFacts | null,
  hold: boolean,
) {
  const sees = await allowed(
    deps,
    tx,
    request,
    branch ? { action: "branch.read", branch } : { action: "app.call" },
    hold,
  );
  if ("refusal" in sees) return sees;
  if (branch === null) return { refusal: "NOT_FOUND" } satisfies Refused;
  return allowed(deps, tx, request, { action: "merchant.manage", merchantId: branch.merchantId }, hold);
}

export async function submitBranchCheck(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as Sending;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  // The policy first, so a caller who can't see the shop learns nothing from the header or a key reused (T7).
  const mayReplay = async (tx: postgres.TransactionSql) => {
    const who = await mayManage(deps, tx, request, await branchFacts(tx, branchId), false);
    return "refusal" in who ? who : undefined;
  };
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "submitBranchCheck",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // A branch keeps its shop, so its row says which before anything is locked; so does the policy, and again under
    // the locks: nobody waits behind an address they can't see (T7).
    const facts = await branchFacts(tx, branchId);
    const first = await mayManage(deps, tx, request, facts, false);
    if ("refusal" in first) return first;
    await lockGeography(tx, "shared");
    if (facts !== null) {
      const { merchantId } = facts;
      await tx`SELECT 1 FROM app.merchant WHERE id = ${merchantId} FOR SHARE`;
      await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${merchantId} FOR SHARE`;
      await branchFacts(tx, branchId, true);
      await lockCheck(tx, branchId);
      await lockUploads(tx, merchantId, body.document_upload_ids);
    }
    const who = await mayManage(deps, tx, request, facts, true);
    if ("refusal" in who) return who;
    if (facts === null) return { refusal: "NOT_FOUND" };
    const { merchantId } = facts;
    const [now] = await tx<{ state: CheckState | null; file: string; requested_items: string[]; version: number }[]>`
      SELECT app.branch_check_state(${branchId}) AS state, v.status AS file,
             COALESCE(c.requested_items, '[]'::jsonb) AS requested_items, COALESCE(c.version, 0) AS version
      FROM app.verification v LEFT JOIN app.branch_check c ON c.branch_id = ${branchId}
      WHERE v.merchant_id = ${merchantId}
    `;
    if (!now || now.file === "rejected" || (now.state !== "to_send" && now.state !== "needs_information")) {
      return { refusal: "STATE_CONFLICT" };
    }
    const refused = await documentUploadsRefused(tx, {
      ids: body.document_upload_ids,
      merchantId,
      person: who.person,
      now: who.now,
      param: "document_upload_ids",
    });
    if (refused) return refused;
    const missing = missingFor({
      categories: 1,
      branches: await branchesOf(tx, { branchId }),
      askedDocuments: now.requested_items.includes("branch_document") ? ["branch_document"] : [],
      sentDocuments: body.document_upload_ids.map(() => "branch_document" as const),
    });
    if (missing.length > 0) return { refusal: "VERIFICATION_INCOMPLETE", facts: { missing } };
    const at = pgInstant(who.now.epochMicroseconds);
    const version = now.version + 1;
    await tx`
      INSERT INTO app.branch_check (branch_id, merchant_id, state, requested_items, submitted_at, version, created_at,
                                    updated_at)
      VALUES (${branchId}, ${merchantId}, 'submitted', '[]'::jsonb, ${at}, 1, ${at}, ${at})
      ON CONFLICT (branch_id) DO UPDATE
      SET state = 'submitted', requested_items = '[]'::jsonb, reason = NULL, submitted_at = ${at},
          version = ${version}, updated_at = ${at}
    `;
    const stepId = newId("bck");
    await tx`
      INSERT INTO app.branch_check_step (id, branch_id, state, by_party, actor_id, note, requested_items, request_id,
                                         occurred_at, version)
      VALUES (${stepId}, ${branchId}, 'submitted', 'merchant', ${who.person.userId}, ${body.note ?? null}, '[]'::jsonb,
              ${request.id}, ${at}, ${version})
    `;
    for (const id of body.document_upload_ids) {
      await tx`
        INSERT INTO app.branch_check_document (upload_id, merchant_id, branch_id, step_id)
        VALUES (${id}, ${merchantId}, ${branchId}, ${stepId})
      `;
    }
    const [value] = await ownChecks(tx, merchantId, branchId);
    if (value === undefined) throw new Error("branch-checks: the check went missing under its lock");
    return { ok: { status: 201, audience: "owner", schema: "BranchCheck", value, now: who.now } };
  });
}
