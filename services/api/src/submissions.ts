// Shops' missing products, slice 2d's first part (the contract's getCatalogProposal,
// answerCatalogProposal, withdrawCatalogProposal, listStudioCatalogSubmissions and
// decideCatalogSubmission; M07, S02; cat §6.1, §6.2; FQ54, FQ79; ADR-053; T6, T7, T9, T24, T54, T55,
// T64, T65; docs/plans/stage-2-submissions.md).
//
// A proposal waits for Studio (submitted) or for the shop's answer (needs_information). Studio asks for
// information, rejects it saying why, approves it as the published variant it made through the editor,
// or matches it to an existing one, stating whether it is the product the shop described (FQ79). With
// the shop's consent, given with the proposal, an approval or a match registers the variant at the
// shop's branch in the proposal's condition, in the decision's command, only if Studio says it is the
// product described, the variant allows the condition and the consent's giver can still register
// there (`decide`'s `catalog.register`); else it says which term failed and registers nothing
// (`consentRegistration`). The shop answers a request, with a corrected description and more photos
// when asked, or withdraws a proposal still waiting. Each move is one version up, checked against
// `If-Match`; db/migrations/0020 keeps every rule again.
//
// Locks (T24, ADR-053): the proposal FOR UPDATE first; a decision's variant shared next (so no merge,
// archive or publication moves under it); the consent giver's grants shared last (identity's order:
// grants come last), before the clock is sampled, so a revocation under way is waited for and then seen
// (T1); then, after the clock, the registration by its insert, under its partial unique key. An answer's
// uploads come after the proposal, before the caller's grants, as a proposal's do; the shop's commands
// ask the policy once before any lock, holding nothing, so a caller who can't move a proposal locks
// nothing of it (T7).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { namedEntries, type Named } from "./branch-products.ts";
import {
  attributesJson,
  factsOf,
  finishPhotos,
  photosRefused,
  proposalExchanges,
  proposalFault,
  proposalOf,
  proposalPhotos,
  proposalRows,
  statedAttributes,
  type Proposed,
} from "./catalog.ts";
import { consentRegistration, lockProposal } from "./consent.ts";
import { equivalenceKey } from "./catalog-text.ts";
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
import { holdGrants } from "./grants.ts";
import { newId } from "./ids.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { lockVariants, type Condition } from "./stock-ledger.ts";
import { currentProposals, currentSuggestions } from "./suggestions.ts";
import { studioProposal } from "./studio-catalog.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { lockUploads } from "./uploads.ts";

const PROPOSAL_PHOTOS = 4;

/**
 * The caller as the policy judges `action` at the proposal's branch, at the clock sampled now; NOT_FOUND
 * for none (T7). A command names its branch (T20): a proposal from another branch than the one named is
 * none there, NOT_FOUND as a guessed id, so a command queued for the branch the caller left moves nothing.
 */
async function mayAtProposal(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  proposalId: string,
  action: "branch.read" | "catalog.propose",
  scope: { readonly branchId?: string; readonly hold?: boolean } = {},
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  const [row] = await tx<{ merchant_id: string; branch_id: string }[]>`
    SELECT merchant_id, branch_id FROM app.catalog_proposal WHERE id = ${proposalId}
  `;
  if (row === undefined) return { refusal: "NOT_FOUND" };
  if (scope.branchId !== undefined && scope.branchId !== row.branch_id) return { refusal: "NOT_FOUND" };
  const branch = { id: row.branch_id, merchantId: row.merchant_id };
  return allowed(deps, tx, request, { action, branch }, scope.hold ?? true);
}

/** The proposal as its shop reads it, its photos' URLs not signed yet. */
async function shopProposal(tx: postgres.TransactionSql, proposalId: string): Promise<Record<string, unknown>> {
  const [row] = await proposalRows(tx, tx`p.id = ${proposalId}`);
  if (row === undefined) throw new Error("submissions: a proposal went missing in its own transaction");
  const photos = (await proposalPhotos(tx, [proposalId])).get(proposalId) ?? [];
  const exchanges = (await proposalExchanges(tx, [proposalId])).get(proposalId) ?? [];
  return proposalOf(row, photos, exchanges);
}

const photoLists = (answer: Record<string, unknown>) => [answer["photos"]];

// ---- The shop.

/**
 * One proposal (getCatalogProposal; M07 / Ma proposition), for the staff of the branch it came from
 * (`decide`'s `branch.read`: the owner, every branch's); another's, or a missing one, NOT_FOUND (T7).
 */
export async function getCatalogProposal(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { proposal_id: proposalId } = request.params as { proposal_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAtProposal(deps, tx, request, proposalId, "branch.read");
    if ("refusal" in who) return who;
    return { proposal: await shopProposal(tx, proposalId) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "branch", "CatalogProposal", await finishPhotos(deps, photoLists)(answer.proposal));
}

interface AnswerBody {
  readonly branch_id: string;
  readonly message: string;
  readonly proposed?: Proposed;
  readonly photo_upload_ids?: readonly string[];
}

/** A shop's command on its proposal: the receipt, the policy again on a replay (T7), the refusal without a key. */
function shopReceipt(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  key: string,
  proposalId: string,
  branchId: string,
) {
  const actor = request.authenticated?.actor;
  return {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body ?? null),
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const who = await mayAtProposal(deps, tx, request, proposalId, "catalog.propose", { branchId });
      return "refusal" in who ? who : undefined;
    },
  };
}

async function withoutKey(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  proposalId: string,
  branchId: string,
): Promise<FastifyReply> {
  // The policy first, so a caller who can't see the proposal learns nothing from the header (T7).
  const who = await deps.sql.begin((tx) =>
    mayAtProposal(deps, tx, request, proposalId, "catalog.propose", { branchId }),
  );
  if ("refusal" in who) return problem(reply, who.refusal, who.facts);
  return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
}

/**
 * The shop's answer to Studio's request (answerCatalogProposal; M07 / Informations demandées; cat
 * §6.1), as one command (T54): the proposal locked, then the uploads, then the policy (`catalog.propose`
 * at its branch, FQ41) and the clock; NOT_FOUND; `If-Match` (missing INVALID_REQUEST, stale
 * VERSION_CONFLICT); a proposal not waiting for an answer STATE_CONFLICT; then the corrected description
 * as a proposal's text is checked, its category offered, its attributes its schema's, and the photos the
 * caller's own ready ones, within the proposal's four. The proposal waits for Studio again, one version
 * up, with the answer kept beside it; the original stays as submitted.
 */
export async function answerCatalogProposal(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { proposal_id: proposalId } = request.params as { proposal_id: string };
  const body = request.body as AnswerBody;
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return withoutKey(deps, request, reply, proposalId, body.branch_id);
  const ids = body.photo_upload_ids ?? [];
  return runCommand(
    deps,
    reply,
    shopReceipt(deps, request, "answerCatalogProposal", key, proposalId, body.branch_id),
    async (tx): Promise<Outcome> => {
      // The policy first, holding nothing, so a caller who can't move the proposal locks nothing of it;
      // then again after the locks, holding the caller's grants (identity's order: grants come last).
      const first = await mayAtProposal(deps, tx, request, proposalId, "catalog.propose", {
        branchId: body.branch_id,
        hold: false,
      });
      if ("refusal" in first) return first;
      const locked = await lockProposal(tx, proposalId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      await lockUploads(tx, locked.merchant_id, ids);
      const branch = { id: locked.branch_id, merchantId: locked.merchant_id };
      const who = await allowed(deps, tx, request, { action: "catalog.propose", branch });
      if ("refusal" in who) return who;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      if (locked.status !== "needs_information") return { refusal: "STATE_CONFLICT" };
      const corrected = body.proposed;
      let schemaVersion: number | null = null;
      if (corrected !== undefined) {
        const fault = proposalFault(corrected);
        if (fault !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: fault } };
        // The category stays the proposal's: its attributes follow that category's schema, and Studio
        // groups duplicates within it.
        if (corrected.category_id !== locked.category_id) {
          return { refusal: "INVALID_REQUEST", facts: { param: "proposed.category_id" } };
        }
        const stated = await statedAttributes(tx, corrected);
        if ("refusal" in stated) return stated;
        schemaVersion = stated.schemaVersion;
      }
      const [held] = await tx<{ photos: number }[]>`
        SELECT count(*)::int AS photos FROM app.catalog_proposal_photo WHERE proposal_id = ${proposalId}
      `;
      const taken = held?.photos ?? 0;
      if (taken + ids.length > PROPOSAL_PHOTOS) {
        return { refusal: "INVALID_REQUEST", facts: { param: "photo_upload_ids" } };
      }
      const refused = await photosRefused(tx, {
        ids,
        merchantId: locked.merchant_id,
        person: who.person,
        now: who.now,
      });
      if (refused !== undefined) return refused;
      const version = locked.version + 1;
      const at = pgInstant(who.now.epochMicroseconds);
      await tx`UPDATE app.catalog_proposal SET status = 'submitted', version = ${version} WHERE id = ${proposalId}`;
      const size = corrected?.pack.size;
      await tx`
        INSERT INTO app.catalog_proposal_exchange (id, proposal_id, merchant_id, proposal_version, kind, message,
                                                   author_id, product_name, brand, grade, model, gtin, pack_count,
                                                   pack_container, size_value, size_unit, specs, attributes,
                                                   schema_version, equivalence_key, request_id, at)
        VALUES (${newId("cpx")}, ${proposalId}, ${locked.merchant_id}, ${version}, 'answer', ${body.message},
                ${who.person.userId}, ${corrected?.product_name ?? null}, ${corrected?.brand ?? null},
                ${corrected?.grade ?? null}, ${corrected?.model ?? null}, ${corrected?.gtin ?? null},
                ${corrected?.pack.count ?? null}, ${corrected?.pack.container ?? null},
                ${size === undefined ? null : String(size.value)}::numeric, ${size?.unit ?? null},
                ${corrected === undefined ? null : tx.json(corrected.specs.map((spec) => ({ key: spec.key, label: spec.label, value: spec.value })))},
                ${corrected?.attributes === undefined ? null : tx.json(attributesJson(corrected.attributes))},
                ${schemaVersion}, ${corrected === undefined ? null : equivalenceKey(factsOf(corrected))},
                ${request.id}, ${at})
      `;
      for (const [offset, uploadId] of ids.entries()) {
        await tx`
          INSERT INTO app.catalog_proposal_photo (upload_id, merchant_id, proposal_id, position)
          VALUES (${uploadId}, ${locked.merchant_id}, ${proposalId}, ${taken + offset})
        `;
      }
      await audit(tx, {
        actorId: who.person.userId,
        action: "catalog_proposal.answer",
        targetType: "catalog_proposal",
        targetId: proposalId,
        reason: null,
        requestId: request.id,
        now: who.now,
      });
      await outbox(tx, {
        type: "catalog_proposal.answered",
        aggregateType: "catalog_proposal",
        aggregateId: proposalId,
        aggregateVersion: version,
        requestId: request.id,
        now: who.now,
        payload: { proposal_id: proposalId, merchant_id: locked.merchant_id, branch_id: locked.branch_id },
      });
      const value = await shopProposal(tx, proposalId);
      return { ok: { status: 201, audience: "branch", schema: "CatalogProposal", value, now: who.now } };
    },
    finishPhotos(deps, photoLists),
  );
}

/**
 * The shop takes back a proposal still waiting, for Studio or for its own answer (withdrawCatalogProposal;
 * cat §6.1), as one command (T54): the proposal locked; the policy (`catalog.propose` at its branch) and
 * the clock; NOT_FOUND; `If-Match`; a decided or withdrawn proposal STATE_CONFLICT. Final.
 */
export async function withdrawCatalogProposal(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { proposal_id: proposalId } = request.params as { proposal_id: string };
  const { branch_id: branchId } = request.body as { branch_id: string };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return withoutKey(deps, request, reply, proposalId, branchId);
  return runCommand(
    deps,
    reply,
    shopReceipt(deps, request, "withdrawCatalogProposal", key, proposalId, branchId),
    async (tx): Promise<Outcome> => {
      // As an answer: the policy first holding nothing, then again after the lock.
      const first = await mayAtProposal(deps, tx, request, proposalId, "catalog.propose", { branchId, hold: false });
      if ("refusal" in first) return first;
      const locked = await lockProposal(tx, proposalId);
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      const branch = { id: locked.branch_id, merchantId: locked.merchant_id };
      const who = await allowed(deps, tx, request, { action: "catalog.propose", branch });
      if ("refusal" in who) return who;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      if (locked.status !== "submitted" && locked.status !== "needs_information") return { refusal: "STATE_CONFLICT" };
      const version = locked.version + 1;
      await tx`
        UPDATE app.catalog_proposal
        SET status = 'withdrawn', version = ${version}, withdrawn_at = ${pgInstant(who.now.epochMicroseconds)},
            withdrawn_by = ${who.person.userId}
        WHERE id = ${proposalId}
      `;
      await audit(tx, {
        actorId: who.person.userId,
        action: "catalog_proposal.withdraw",
        targetType: "catalog_proposal",
        targetId: proposalId,
        reason: null,
        requestId: request.id,
        now: who.now,
      });
      await outbox(tx, {
        type: "catalog_proposal.withdrawn",
        aggregateType: "catalog_proposal",
        aggregateId: proposalId,
        aggregateVersion: version,
        requestId: request.id,
        now: who.now,
        payload: { proposal_id: proposalId, merchant_id: locked.merchant_id, branch_id: locked.branch_id },
      });
      const value = await shopProposal(tx, proposalId);
      return { ok: { status: 201, audience: "branch", schema: "CatalogProposal", value, now: who.now } };
    },
    finishPhotos(deps, photoLists),
  );
}

// ---- Studio.

type SubmissionDecision =
  | {
      readonly outcome: "approve" | "match";
      readonly entry_id: string;
      readonly as_described: boolean;
      readonly reason?: string;
    }
  | { readonly outcome: "request_information"; readonly message: string; readonly reason?: string }
  | { readonly outcome: "reject"; readonly reason: string };

const STATUS_AFTER = { approve: "accepted", match: "matched", reject: "rejected" } as const;

/** Whether an approval or a match may name this entry: a published variant, its Stage 1 row active, not archived. */
function decidable(named: Named | undefined): boolean {
  return (
    named !== undefined &&
    named.published &&
    named.kind === "variant" &&
    named.conditions !== null &&
    named.stage_one === "active" &&
    !named.archived
  );
}
const AUDITED = { approve: "catalog.approve", match: "catalog.match", reject: "catalog.reject" } as const;

/** The policy, then the proposal, for a refusal before any lock and a replay (T7). */
function studioRefusal(deps: Deps, request: FastifyRequest, operationId: string, proposalId: string) {
  return async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.catalog_proposal WHERE id = ${proposalId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
}

/**
 * Studio's decision on a shop's proposal (decideCatalogSubmission; S02 / Proposition; cat §6.1, §6.2;
 * FQ54, FQ79), for admin, as one command (T54): the receipt; the proposal locked, an approval's or a
 * match's variant shared, the consent giver's grants held; the clock; the policy; NOT_FOUND; `If-Match`
 * (missing INVALID_REQUEST, stale VERSION_CONFLICT: the shop answered or withdrew since Studio read it);
 * a proposal not waiting for Studio STATE_CONFLICT. An approval or a match names a published variant,
 * active, not archived, else INVALID_REQUEST naming `entry_id`; then the consent's registration
 * (`consentRegistration`), and the decision with what it did. A request for information moves it to the
 * shop with the message it reads and Studio's own note beside; a rejection carries the reason the shop
 * reads. Each one version up, with its audit and outbox events (T55).
 */
export async function decideCatalogSubmission(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { proposal_id: proposalId } = request.params as { proposal_id: string };
  const body = request.body as SubmissionDecision;
  const expected = ifMatch(request.headers["if-match"]);
  const refusal = studioRefusal(deps, request, "decideCatalogSubmission", proposalId);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId: "decideCatalogSubmission",
    key,
    hash: requestHash(request.method, request.url, body),
    // The key reused on a proposal that doesn't exist answers as that proposal does (T7).
    mayReplay: refusal,
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const first = studioActor(request, "decideCatalogSubmission", await deps.clock.sample(tx));
      if ("refusal" in first) return first;
      const locked = await lockProposal(tx, proposalId);
      // No proposal, no other lock (T7).
      if (locked === undefined) return { refusal: "NOT_FOUND" };
      const variantId = body.outcome === "approve" || body.outcome === "match" ? body.entry_id : null;
      // The variant shared: one this lock didn't find (none yet, or a family's id) is never decidable,
      // even if its first publication commits meanwhile, since nothing would hold it against an archive.
      const held: ReadonlyMap<string, unknown> =
        variantId === null ? new Map<string, unknown>() : await lockVariants(tx, [variantId], "share");
      if (variantId !== null) await holdGrants(tx, locked.proposer_id);
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, "decideCatalogSubmission", now);
      if ("refusal" in operator) return operator;
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected)
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      if (locked.status !== "submitted") return { refusal: "STATE_CONFLICT" };
      const version = locked.version + 1;
      const at = pgInstant(now.epochMicroseconds);
      const event = (status: string, extra: Record<string, unknown> = {}) =>
        outbox(tx, {
          type: status === "needs_information" ? "catalog_proposal.information_requested" : "catalog_proposal.decided",
          aggregateType: "catalog_proposal",
          aggregateId: proposalId,
          aggregateVersion: version,
          requestId: request.id,
          now,
          payload: { merchant_id: locked.merchant_id, branch_id: locked.branch_id, status, ...extra },
        });
      if (body.outcome === "request_information") {
        await tx`UPDATE app.catalog_proposal SET status = 'needs_information', version = ${version} WHERE id = ${proposalId}`;
        await tx`
          INSERT INTO app.catalog_proposal_exchange (id, proposal_id, merchant_id, proposal_version, kind, message,
                                                     reason, author_id, request_id, at)
          VALUES (${newId("cpx")}, ${proposalId}, ${locked.merchant_id}, ${version}, 'request', ${body.message},
                  ${body.reason ?? null}, ${operator.userId}, ${request.id}, ${at})
        `;
        // The audit trail keeps what the shop reads; Studio's own note stays on the exchange.
        await audit(tx, {
          actorId: operator.userId,
          action: "catalog.request_information",
          targetType: "catalog_proposal",
          targetId: proposalId,
          reason: body.message,
          requestId: request.id,
          now,
        });
        await event("needs_information");
      } else if (body.outcome === "reject") {
        await tx`
          UPDATE app.catalog_proposal
          SET status = 'rejected', reason = ${body.reason}, decided_by = ${operator.userId}, decided_at = ${at},
              version = ${version}
          WHERE id = ${proposalId}
        `;
        await audit(tx, {
          actorId: operator.userId,
          action: AUDITED.reject,
          targetType: "catalog_proposal",
          targetId: proposalId,
          reason: body.reason,
          requestId: request.id,
          now,
        });
        await event("rejected");
      } else {
        if (!held.has(body.entry_id) || !decidable((await namedEntries(tx, [body.entry_id])).get(body.entry_id))) {
          return { refusal: "INVALID_REQUEST", facts: { param: "entry_id" } };
        }
        const made = await consentRegistration(tx, locked, {
          variantId: body.entry_id,
          asDescribed: body.as_described,
          operatorId: operator.userId,
          requestId: request.id,
          now,
        });
        const status = STATUS_AFTER[body.outcome];
        await tx`
          UPDATE app.catalog_proposal
          SET status = ${status}, variant_id = ${body.entry_id}, reason = ${body.reason ?? null},
              decided_by = ${operator.userId}, decided_at = ${at}, version = ${version},
              as_described = ${body.as_described}, registration = ${made.outcome},
              branch_product_id = ${made.branchProductId}
          WHERE id = ${proposalId}
        `;
        await audit(tx, {
          actorId: operator.userId,
          action: AUDITED[body.outcome],
          targetType: "catalog_proposal",
          targetId: proposalId,
          reason: body.reason ?? null,
          requestId: request.id,
          now,
        });
        await event(status, {
          variant_id: body.entry_id,
          registration: made.outcome,
          ...(made.branchProductId === null ? {} : { registration_id: made.branchProductId }),
        });
      }
      const value = await studioProposal(tx, proposalId);
      if (value === null) throw new Error("submissions: the proposal went missing under its lock");
      return { ok: { status: 201, audience: "studio", schema: "StudioCatalogProposal", value, now } };
    },
    finishPhotos(deps, photoLists),
  );
}

interface QueueRow {
  source: "shop" | "buyer";
  id: string;
  category_id: string | null;
  product_name: string;
  status: string;
  duplicates: number;
  created_us: string;
  // A shop's alone.
  merchant_id: string | null;
  business_name: string | null;
  branch_id: string | null;
  branch_name: string | null;
  zone_id: string | null;
  zone_name: string | null;
  condition: Condition | null;
  consented: boolean | null;
}

const QUEUE_CURSOR = /^[A-Za-z0-9_-]{1,64}$/u;
const SHOP_STATUSES = new Set(["submitted", "needs_information", "accepted", "matched", "rejected", "withdrawn"]);
const BUYER_STATUSES = new Set(["submitted", "needs_information", "resolved", "rejected"]);

/**
 * Studio's queue of missing products (listStudioCatalogSubmissions; S02 / Variantes manquantes; cat §6),
 * for admin: shops' proposals and buyers' suggestions together, oldest first, then by id, filtered by
 * status and source; the cursor is the last item's id, of either source. Each with its product as the
 * submitter named it, corrected if they answered with a correction, and, while it waits, how many other
 * waiting submissions share its duplicate group (cat §6.2: grouped for Studio alone; `submissionGroup` in
 * ./suggestions.ts says which): a proposal's, the proposals of its category with its current equivalence
 * key and the suggestions of its category whose current name folds to its key's first element; a
 * suggestion's, the suggestions of its current category (none with none) with its folded name and the
 * proposals of that category whose key starts with it. A buyer is never named (T13).
 */
export async function listStudioCatalogSubmissions(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { status?: string; source?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const status = query.status ?? null;
  const shops = query.source !== "buyer" && (status === null || SHOP_STATUSES.has(status));
  const buyers = query.source !== "shop" && (status === null || BUYER_STATUSES.has(status));
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioCatalogSubmissions", now);
    if ("refusal" in actor) return actor;
    let after: { createdUs: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!QUEUE_CURSOR.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ created_us: string }[]>`
        SELECT (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us
        FROM app.catalog_proposal WHERE id = ${query.cursor}
        UNION ALL
        SELECT (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text
        FROM app.catalog_suggestion WHERE id = ${query.cursor}
      `;
      if (!from) return { invalid: "cursor" };
      after = { createdUs: from.created_us, id: query.cursor };
    }
    if (!shops && !buyers) return { page: { items: [] } };
    const rows = await tx<QueueRow[]>`
      WITH shop_current AS (${currentProposals(tx)}),
      buyer_current AS (${currentSuggestions(tx)}),
      shop_waiting AS (SELECT * FROM shop_current WHERE status IN ('submitted', 'needs_information')),
      buyer_waiting AS (SELECT * FROM buyer_current WHERE status IN ('submitted', 'needs_information')),
      items AS (
        SELECT 'shop' AS source, p.id, p.category_id::text AS category_id, p.product_name, p.status, p.created_at,
               CASE WHEN p.status IN ('submitted', 'needs_information') THEN (
                 (SELECT count(*)::int FROM shop_waiting o
                  WHERE o.id <> p.id AND o.category_id = p.category_id AND o.current_key = p.current_key)
                 + (SELECT count(*)::int FROM buyer_waiting o
                    WHERE o.category_id = p.category_id AND o.name_key = p.name_key))
               ELSE 0 END AS duplicates,
               o.merchant_id::text AS merchant_id, m.business_name, o.branch_id::text AS branch_id,
               b.name AS branch_name, z.id::text AS zone_id, z.name AS zone_name, o.condition,
               o.consented_at IS NOT NULL AS consented
        FROM shop_current p
        JOIN app.catalog_proposal o ON o.id = p.id
        JOIN app.merchant m ON m.id = o.merchant_id
        JOIN app.branch b ON b.id = o.branch_id
        JOIN app.zone z ON z.id = b.zone_id
        WHERE ${shops} AND (${status}::text IS NULL OR p.status = ${status})
        UNION ALL
        SELECT 'buyer', s.id, s.category_id::text, s.product_name, s.status, s.created_at,
               CASE WHEN s.status IN ('submitted', 'needs_information') THEN (
                 (SELECT count(*)::int FROM buyer_waiting o
                  WHERE o.id <> s.id AND o.category_id IS NOT DISTINCT FROM s.category_id AND o.name_key = s.name_key)
                 + (SELECT count(*)::int FROM shop_waiting o
                    WHERE o.category_id = s.category_id AND o.name_key = s.name_key))
               ELSE 0 END,
               NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
        FROM buyer_current s
        WHERE ${buyers} AND (${status}::text IS NULL OR s.status = ${status})
      )
      SELECT source, id, category_id, product_name, status, duplicates,
             (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us, merchant_id, business_name,
             branch_id, branch_name, zone_id, zone_name, condition, consented
      FROM items
      WHERE ${after === null}
            OR ((EXTRACT(EPOCH FROM created_at) * 1000000)::int8, id)
               > (${after?.createdUs ?? "0"}::int8, ${after?.id ?? ""}::text)
      ORDER BY created_at, id
      LIMIT ${limit + 1}
    `;
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return {
      page: {
        items: shown.map((row) => {
          const base = {
            source: row.source,
            id: row.id,
            product_name: row.product_name,
            ...(row.category_id === null ? {} : { category_id: row.category_id }),
            duplicates: row.duplicates,
            created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
            status: row.status,
          };
          if (row.source === "buyer") return base;
          return {
            ...base,
            merchant: { id: row.merchant_id, business_name: row.business_name },
            branch: {
              id: row.branch_id,
              merchant_id: row.merchant_id,
              name: row.branch_name,
              zone: { id: row.zone_id, name: row.zone_name },
            },
            condition: row.condition,
            consent: row.consented,
          };
        }),
        ...(last === undefined ? {} : { next_cursor: last.id }),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioCatalogSubmissionPage", answer.page);
}
