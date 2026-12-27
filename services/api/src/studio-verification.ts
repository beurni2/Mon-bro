// A shop's verification in Studio, S03 (the contract's getStudioVerification, createDocumentReadUrl,
// decideVerification and recordVerifiedOwnerName; spec §18, §19, §32; ux §19, §27; ADR-010; FQ37; T6, T9, T13, T14, T24, T54, T55;
// docs/plans/stage-1-verification.md section 1). Those waiting are listed by ./studio-shops.ts.
//
// Admin and support read a dossier: the merchant (its number's last two digits, T13),
// its branches with their photos, the documents' facts, the history. Only admin reads a document's
// contents, through a signed read URL minutes long, served as an attachment, after the reason is
// audited; only admin decides, and only a submitted verification, as one command (T54) whose write
// carries the history, the audit and the outbox events together (T55).
//
// A shop decided on keeps the names Mon Bro verified, which its payout account must be in (FQ129;
// docs/plans/stage-4-payout-account.md section 2): the business's, taken as it is then, and its owner's, which an
// administrator writes down. The owner's is for administration alone (T9).

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { campaignEligibility } from "./authz/campaigns.ts";
import { decide, type Refusal } from "./authz/decide.ts";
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
import { verifiedNames, type Holder } from "./money/payout-accounts.ts";
import { dispatchNewlyAdmitted } from "./leads.ts";
import { photoList, photosOf, signPhotos } from "./photos.ts";
import { branchOf, branchRow, categoriesOf } from "./pro.ts";
import { send } from "./respond.ts";
import { PRIVATE_BUCKET } from "./storage/buckets.ts";
import { asAttachment } from "./storage/supabase.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { checkedPath } from "./uploads.ts";
import { inItemOrder } from "./verification.ts";

const rolesOf = (id: string) => OPERATIONS.find((op) => op.id === id)?.studioRoles ?? [];

/** The Studio actor, after the authorization module's decision for the operation, at `now`. */
export function studioActor(
  request: FastifyRequest,
  operationId: string,
  now: ServerNow,
): { readonly userId: string } | { readonly refusal: Refusal } {
  const actor = request.authenticated?.actor ?? GUEST;
  const decision = decide(actor, { action: "studio.call", roles: rolesOf(operationId) }, now);
  if (!decision.allowed) return { refusal: decision.refusal };
  return { userId: actor.kind === "studio" ? actor.userId : "" };
}

/** How long a document's read URL works (the contract's DocumentReadUrl: "minutes, not hours"). */
export const DOCUMENT_URL_SECONDS = 300;
/** Taken off the answer's `expires_at`, for the clocks between the database and Storage. */
export const DOCUMENT_URL_MARGIN_SECONDS = 30;

const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"] as const;

/** The file's name Storage saves it as: the upload's own id, which says nothing else. */
export function attachmentName(documentId: string, contentType: string): string {
  const extension = contentType === "application/pdf" ? "pdf" : contentType === "image/png" ? "png" : "jpg";
  return `${documentId}.${extension}`;
}

// ---- A dossier.

interface DossierRow {
  id: string;
  merchant_id: string;
  status: string;
  permitted_activities: string[];
  requested_items: string[];
  version: number;
  business_name: string;
  suffix: string;
  created_us: string;
}

/** Whether this operator reads the owner's verified name, and why it was corrected: administration alone (T9). */
const readsOwner = (request: FastifyRequest, now: ServerNow): boolean =>
  decide(request.authenticated?.actor ?? GUEST, { action: "studio.call", roles: ["admin"] }, now).allowed;

/**
 * The verification as Studio examines it (the contract's StudioVerification), its branches' photos
 * without their URLs (signed after the transaction), or null when there's none.
 */
async function dossierOf(
  deps: Pick<Deps, "partner">,
  tx: postgres.TransactionSql,
  verificationId: string,
  withOwner: boolean,
): Promise<Record<string, unknown> | null> {
  const [row] = await tx<DossierRow[]>`
    SELECT v.id, v.merchant_id, v.status, v.permitted_activities, v.requested_items, v.version,
           m.business_name, pg_catalog.right(m.business_phone_e164, 2) AS suffix,
           (EXTRACT(EPOCH FROM m.created_at) * 1000000)::int8::text AS created_us
    FROM app.verification v JOIN app.merchant m ON m.id = v.merchant_id
    WHERE v.id = ${verificationId}
  `;
  if (!row) return null;
  const branchIds = (
    await tx<{ id: string }[]>`
      SELECT id FROM app.branch WHERE merchant_id = ${row.merchant_id} ORDER BY name COLLATE app.fr, id
    `
  ).map((branch) => branch.id);
  const photos = await photosOf(tx, branchIds);
  const branches: Record<string, unknown>[] = [];
  for (const branchId of branchIds) {
    const branch = await branchRow(tx, branchId);
    if (branch !== null) branches.push(branchOf(branchId, branch, photos.get(branchId) ?? []));
  }
  const documents = await tx<
    {
      id: string;
      kind: string;
      branch_id: string | null;
      branch_name: string | null;
      zone_id: string | null;
      zone_name: string | null;
      content_type: string;
      byte_size: number;
      ready_us: string;
    }[]
  >`
    SELECT d.upload_id AS id, d.kind, d.branch_id, b.name AS branch_name, z.id AS zone_id, z.name AS zone_name,
           u.content_type, u.ready_byte_size AS byte_size,
           (EXTRACT(EPOCH FROM u.ready_at) * 1000000)::int8::text AS ready_us
    FROM app.verification_document d
    JOIN app.verification_event e ON e.id = d.submission_id
    JOIN app.upload u ON u.id = d.upload_id
    LEFT JOIN app.branch b ON b.id = d.branch_id
    LEFT JOIN app.zone z ON z.id = b.zone_id
    WHERE d.verification_id = ${row.id}
    ORDER BY e.version, d.upload_id
  `;
  const events = await tx<
    {
      status: string;
      by_party: string;
      reason: string | null;
      note: string | null;
      requested_items: string[];
      recorded: string | null;
      at_us: string;
    }[]
  >`
    SELECT status, by_party, reason, note, requested_items, recorded,
           (EXTRACT(EPOCH FROM occurred_at) * 1000000)::int8::text AS at_us
    FROM app.verification_event WHERE verification_id = ${row.id}
    ORDER BY version
  `;
  const lastSubmission = events.findLast((event) => event.by_party === "merchant");
  const lastDecision = events.findLast((event) => event.by_party === "studio");
  const names = await verifiedNames(tx, row.merchant_id);
  const [shop, owner] = [names.get("shop"), withOwner ? names.get("owner") : undefined];
  // While it needs information, what Studio asked for; once resubmitted, the request it answers, so
  // the reviewer sees what was asked; otherwise nothing.
  const requested =
    row.status === "needs_information"
      ? row.requested_items
      : row.status === "submitted" && lastDecision?.status === "needs_information"
        ? lastDecision.requested_items
        : [];
  return {
    id: row.id,
    status: row.status,
    merchant: {
      id: row.merchant_id,
      business_name: row.business_name,
      business_phone_suffix: row.suffix,
      category_ids: await categoriesOf(tx, row.merchant_id),
      created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    },
    branches,
    documents: documents.map((document) => ({
      id: document.id,
      kind: document.kind,
      ...(document.branch_id === null
        ? {}
        : {
            branch: {
              id: document.branch_id,
              merchant_id: row.merchant_id,
              name: document.branch_name,
              zone: { id: document.zone_id, name: document.zone_name },
            },
          }),
      content_type: document.content_type,
      byte_size: document.byte_size,
      uploaded_at: contractInstant(fromMicros(document.ready_us) ?? 0n),
    })),
    ...(lastSubmission?.note === null || lastSubmission === undefined ? {} : { note: lastSubmission.note }),
    permitted_activities: row.permitted_activities,
    requested_items: inItemOrder(requested),
    campaign_eligibility: await campaignEligibility(tx, row.merchant_id, deps.partner),
    ...(shop === undefined
      ? {}
      : { verified_names: { shop: shop.name, ...(owner === undefined ? {} : { owner: owner.name }) } }),
    history: events.map((event) => ({
      status: event.status,
      at: contractInstant(fromMicros(event.at_us) ?? 0n),
      by: event.by_party,
      // Why a name was corrected may well say it.
      ...(event.reason === null || (event.recorded !== null && !withOwner) ? {} : { reason: event.reason }),
      ...(event.recorded === null ? {} : { recorded: event.recorded }),
    })),
    version: row.version,
  };
}

/** Signs the dossier's photos' read URLs, after the transaction (T24). */
async function signDossier(deps: Pick<Deps, "storage">, dossier: Record<string, unknown>): Promise<void> {
  const branches = Array.isArray(dossier["branches"]) ? (dossier["branches"] as Record<string, unknown>[]) : [];
  await signPhotos(
    deps,
    branches.flatMap((branch) => photoList(branch["photos"])),
  );
}

export async function getStudioVerification(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { verification_id: verificationId } = request.params as { verification_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "getStudioVerification", now);
    if ("refusal" in actor) return actor;
    const dossier = await dossierOf(deps, tx, verificationId, readsOwner(request, now));
    return dossier === null ? { refusal: "NOT_FOUND" as const } : { dossier };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  await signDossier(deps, answer.dossier);
  return send(reply, 200, "studio", "StudioVerification", answer.dossier);
}

// ---- A document's contents.

/**
 * A signed read URL for one document submitted with a shop's file or an address's own check
 * (createDocumentReadUrl), for admin: the reason is
 * audited and committed first, so no URL goes out unaudited; then Storage signs a URL for the checked
 * copy, minutes long, served as an attachment (FQ37). Nothing is kept: each call signs anew.
 */
export async function createDocumentReadUrl(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { document_id: documentId } = request.params as { document_id: string };
  const body = request.body as { reason: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "createDocumentReadUrl", now);
    if ("refusal" in actor) return actor;
    const [document] = await tx<{ content_type: string }[]>`
      SELECT u.content_type FROM app.upload u
      WHERE u.id = ${documentId}
        AND (EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = u.id)
             OR EXISTS (SELECT 1 FROM app.branch_check_document k WHERE k.upload_id = u.id))
    `;
    if (!document) return { refusal: "NOT_FOUND" as const };
    await audit(tx, {
      actorId: actor.userId,
      action: "document.read",
      targetType: "document",
      targetId: documentId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    return { contentType: document.content_type, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const path = checkedPath(documentId);
  const signed = await deps.storage.signReads(PRIVATE_BUCKET.id, [path], DOCUMENT_URL_SECONDS);
  const url = signed.get(path);
  if (url === undefined) throw new Error("studio-verification: the document's read URL wasn't signed");
  const expires =
    answer.now.epochMicroseconds + BigInt(DOCUMENT_URL_SECONDS - DOCUMENT_URL_MARGIN_SECONDS) * 1_000_000n;
  return send(reply, 200, "studio", "DocumentReadUrl", {
    url: asAttachment(url, attachmentName(documentId, answer.contentType)),
    expires_at: contractInstant(expires),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}

// ---- A decision.

type DecisionBody =
  | {
      readonly decision: "approve";
      readonly permitted_activities: string[];
      readonly reason?: string;
      readonly owner_name?: string;
    }
  | { readonly decision: "request_information"; readonly requested_items: string[]; readonly reason: string }
  | { readonly decision: "restrict"; readonly permitted_activities: string[]; readonly reason: string }
  | { readonly decision: "reject"; readonly reason: string };

/** The state a decision leaves the verification in. */
const STATUS_AFTER = {
  approve: "approved",
  request_information: "needs_information",
  restrict: "restricted",
  reject: "rejected",
} as const;

/** A verification under a command's lock, by an operator who may run it, at the version they read. */
interface LockedVerification {
  readonly merchant_id: string;
  readonly status: string;
  readonly version: number;
  readonly operator: { readonly userId: string };
  readonly now: ServerNow;
}

/**
 * What the two commands on a verification share (T54): the header, refused after the policy and the verification; the
 * receipt; and the locks, then the clock, the policy and the version. Null once it has answered itself.
 */
async function onVerification(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  operationId: "decideVerification" | "recordVerifiedOwnerName",
) {
  const { verification_id: verificationId } = request.params as { verification_id: string };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  // The policy, then the verification, so a guessed id learns nothing from the header or from a key reused (T7).
  const mayReplay = async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in operator) return operator;
    const [found] = await tx`SELECT 1 FROM app.verification WHERE id = ${verificationId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) problem(reply, refused.refusal);
    else problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
    return null;
  }
  const actor = request.authenticated?.actor;
  return {
    receipt: {
      callerId: actor?.kind === "studio" ? actor.userId : "",
      operationId,
      key,
      hash: requestHash(request.method, request.url, request.body),
      mayReplay,
    },
    async lock(tx: postgres.TransactionSql): Promise<LockedVerification | NonNullable<Refusing>> {
      // The shop's row before its verification, as the shop's own commands take them (ADR-077): the names written below
      // refer to it, and a rename that holds it waits for the verification.
      await tx`
        SELECT 1 FROM app.merchant
        WHERE id = (SELECT merchant_id FROM app.verification WHERE id = ${verificationId}) FOR KEY SHARE
      `;
      const [locked] = await tx<{ merchant_id: string; status: string; version: number }[]>`
        SELECT merchant_id, status, version FROM app.verification WHERE id = ${verificationId} FOR UPDATE
      `;
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, operationId, now);
      if ("refusal" in operator) return operator;
      if (!locked) return { refusal: "NOT_FOUND" };
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected) {
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      }
      return { ...locked, operator, now };
    },
  };
}

/**
 * Decides a submitted verification (decideVerification; S03; spec §19), for admin, under `If-Match`:
 * the verification locked, the clock, the policy, the version, the state. Approve names at least one
 * activity (the contract); restrict names those still permitted, never all three, since a
 * restriction restricts something; request information names the items; reject says why. An approval
 * or a restriction publishes the merchant's storefronts, so it queues their photos' public copies (ADR-056).
 */
export async function decideVerification(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { verification_id: verificationId } = request.params as { verification_id: string };
  const body = request.body as DecisionBody;
  const command = await onVerification(deps, request, reply, "decideVerification");
  if (command === null) return reply;
  return runCommand(
    deps,
    reply,
    command.receipt,
    async (tx): Promise<Outcome> => {
      const locked = await command.lock(tx);
      if ("refusal" in locked) return locked;
      const { operator, now } = locked;
      if (locked.status !== "submitted") return { refusal: "STATE_CONFLICT" };
      const activities =
        body.decision === "approve" || body.decision === "restrict"
          ? ACTIVITIES.filter((activity) => body.permitted_activities.includes(activity))
          : [];
      if (body.decision === "restrict" && activities.length === ACTIVITIES.length) {
        return { refusal: "INVALID_REQUEST", facts: { param: "permitted_activities" } };
      }
      const requested = body.decision === "request_information" ? inItemOrder(body.requested_items) : [];
      const status = STATUS_AFTER[body.decision];
      const reason = body.reason ?? null;
      // The merchant reads Studio's reason only with needs_information, restricted or rejected (the
      // contract's Verification): an approval's stays in the history and the audit.
      const shown = body.decision === "approve" ? null : reason;
      const at = pgInstant(now.epochMicroseconds);
      await tx`
        UPDATE app.verification
        SET status = ${status}, permitted_activities = ${activities},
            requested_items = ${tx.json(requested)}, reason = ${shown}, decided_at = ${at},
            version = version + 1, updated_at = ${at}
        WHERE id = ${verificationId}
      `;
      await tx`
        INSERT INTO app.verification_event (id, verification_id, status, by_party, actor_id, note, reason,
                                            requested_items, permitted_activities, request_id, occurred_at,
                                            version)
        VALUES (${newId("vev")}, ${verificationId}, ${status}, 'studio', ${operator.userId}, NULL, ${reason},
                ${tx.json(requested)}, ${activities}, ${request.id}, ${at}, ${locked.version + 1})
      `;
      await audit(tx, {
        actorId: operator.userId,
        action: `verification.${body.decision}`,
        targetType: "verification",
        targetId: verificationId,
        reason,
        requestId: request.id,
        now,
      });
      await outbox(tx, {
        type: "verification.decided",
        aggregateType: "verification",
        aggregateId: verificationId,
        aggregateVersion: locked.version + 1,
        requestId: request.id,
        now,
        payload: { merchant_id: locked.merchant_id, status },
      });
      if (status === "approved" || status === "restricted") {
        const [{ business_name: shop } = { business_name: "" }] = await tx<{ business_name: string }[]>`
          SELECT business_name FROM app.merchant WHERE id = ${locked.merchant_id}
        `;
        const owner = body.decision === "approve" ? body.owner_name : undefined;
        await keepNames(
          tx,
          locked.merchant_id,
          { shop, ...(owner === undefined ? {} : { owner }) },
          operator.userId,
          now,
        );
      }
      if (activities.includes("answer_requests")) {
        // A merchant newly permitted to answer requests: each of its branches is told of the open
        // requests the predicate now admits it to (T46, T65; slice 3 part 2), in code-point order.
        const branches = await tx<{ id: string }[]>`
          SELECT id FROM app.branch WHERE merchant_id = ${locked.merchant_id} ORDER BY id COLLATE "C"
        `;
        await dispatchNewlyAdmitted(tx, { branchIds: branches.map((one) => one.id), requestId: request.id, now });
      }
      if (status === "approved" || status === "restricted") {
        // Its storefronts published now (the addresses this file judges, and those their own check approved: FQ88,
        // FQ146): each photo they show gets its public copy queued for the worker (ADR-056; ./branch-photo-jobs.ts).
        await photosMoved(tx, { merchantId: locked.merchant_id }, now);
      }
      return dossierAnswer(deps, tx, verificationId, now);
    },
    (stored) => signedAnswer(deps, stored),
  );
}

/** What a command on a verification answers an administrator, once written. */
async function dossierAnswer(
  deps: Pick<Deps, "partner">,
  tx: postgres.TransactionSql,
  verificationId: string,
  now: ServerNow,
): Promise<Outcome> {
  const dossier = await dossierOf(deps, tx, verificationId, true);
  if (dossier === null) throw new Error("studio-verification: the verification went missing under its lock");
  return { ok: { status: 201, audience: "studio", schema: "StudioVerification", value: dossier, now } };
}
async function signedAnswer(
  deps: Pick<Deps, "storage">,
  stored: Readonly<Record<string, unknown>>,
): Promise<Record<string, unknown>> {
  const out = structuredClone(stored) as Record<string, unknown>;
  await signDossier(deps, out);
  return out;
}

/** Keeps the names verified for a shop; the last of each holder's stands (0065). */
async function keepNames(
  tx: postgres.TransactionSql,
  merchantId: string,
  names: Readonly<Partial<Record<Holder, string>>>,
  operatorId: string,
  now: ServerNow,
): Promise<void> {
  for (const [holder, name] of Object.entries(names))
    await tx`
      INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_by, recorded_at)
      VALUES (${newId("vnm")}, ${merchantId}, ${holder}, ${name}, ${operatorId}, ${pgInstant(now.epochMicroseconds)})
    `;
}

/**
 * Writes down the owner's verified name, or corrects it with a reason (recordVerifiedOwnerName; S03; FQ129), for admin,
 * under `If-Match`, for a shop approved or restricted. It decides nothing: the history has a step with the status the
 * shop already had, and no name.
 */
export async function recordVerifiedOwnerName(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { verification_id: verificationId } = request.params as { verification_id: string };
  const body = request.body as { owner_name: string; reason?: string };
  const command = await onVerification(deps, request, reply, "recordVerifiedOwnerName");
  if (command === null) return reply;
  return runCommand(
    deps,
    reply,
    command.receipt,
    async (tx): Promise<Outcome> => {
      const locked = await command.lock(tx);
      if ("refusal" in locked) return locked;
      const { operator, now } = locked;
      if (locked.status !== "approved" && locked.status !== "restricted") return { refusal: "STATE_CONFLICT" };
      const names = await verifiedNames(tx, locked.merchant_id);
      const reason = body.reason ?? null;
      if (names.has("owner") && reason === null) return { refusal: "INVALID_REQUEST", facts: { param: "reason" } };
      const at = pgInstant(now.epochMicroseconds);
      await keepNames(tx, locked.merchant_id, { owner: body.owner_name }, operator.userId, now);
      await tx`UPDATE app.verification SET version = version + 1, updated_at = ${at} WHERE id = ${verificationId}`;
      await tx`
        INSERT INTO app.verification_event (id, verification_id, status, by_party, actor_id, note, reason,
                                            requested_items, permitted_activities, request_id, occurred_at,
                                            version, recorded)
        SELECT ${newId("vev")}, id, status, 'studio', ${operator.userId}, NULL, ${reason}, '[]'::jsonb,
               permitted_activities, ${request.id}, ${at}, version, 'owner_name'
        FROM app.verification WHERE id = ${verificationId}
      `;
      await audit(tx, {
        actorId: operator.userId,
        action: "verification.record_owner_name",
        targetType: "verification",
        targetId: verificationId,
        reason,
        requestId: request.id,
        now,
      });
      return dossierAnswer(deps, tx, verificationId, now);
    },
    (stored) => signedAnswer(deps, stored),
  );
}
