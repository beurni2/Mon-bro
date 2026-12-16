// Studio's verification queue, S03 (the contract's listStudioVerifications, getStudioVerification,
// createDocumentReadUrl and decideVerification; spec §18, §19, §32; ux §19, §27; ADR-010; FQ37; T6,
// T9, T13, T14, T24, T54, T55; docs/plans/stage-1-verification.md section 1).
//
// Admin and support read the queue and a dossier: the merchant (its number's last two digits, T13),
// its branches with their photos, the documents' facts, the history. Only admin reads a document's
// contents, through a signed read URL minutes long, served as an attachment, after the reason is
// audited; only admin decides, and only a submitted verification, as one command (T54) whose write
// carries the history, the audit and the outbox events together (T55).

import { OPERATIONS } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide, type Refusal } from "./authz/decide.ts";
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
import { jobDue } from "./jobs.ts";
import { dispatchNewlyAdmitted } from "./leads.ts";
import { photoList, photosOf, signPhotos } from "./photos.ts";
import { branchOf, branchRow, categoriesOf, NOT_STARTED } from "./pro.ts";
import { send } from "./respond.ts";
import { PRIVATE_BUCKET } from "./storage/buckets.ts";
import { asAttachment } from "./storage/supabase.ts";
import { publishedOf } from "./storefront-facts.ts";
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

/** The file's name Storage saves it as: the document's own id, which says nothing else. */
function attachmentName(documentId: string, contentType: string): string {
  const extension = contentType === "application/pdf" ? "pdf" : contentType === "image/png" ? "png" : "jpg";
  return `${documentId}.${extension}`;
}

// ---- The queue.

interface SummaryRow {
  id: string;
  merchant_id: string;
  business_name: string;
  status: string;
  branch_count: number;
  document_count: number;
  submitted_us: string | null;
  waiting: number;
  submission_id: string | null;
}

/** A queue position: waiting or not, the last submission's instant (or none), and the id. */
interface Position {
  readonly waiting: number;
  readonly sortAt: string;
  readonly id: string;
}

const CURSOR = /^([01n])\.([a-z][a-z0-9]{0,15}_[A-Za-z0-9_-]{22})$/;

/** The cursor after `row`: where it stood, by its last submission's id, or its own id if never submitted. */
function cursorAfter(row: SummaryRow): string {
  return row.submission_id === null ? `n.${row.id}` : `${String(row.waiting)}.${row.submission_id}`;
}

/**
 * Where a cursor stands in the queue, or null when it names nothing. It names the last item's place
 * as the page saw it, through things that never change (a submission event, append-only, or the
 * verification's id), so a decision or a resubmission since moves the item, never the place: the
 * next page starts where the last one ended. It carries no time.
 */
async function positionOf(tx: postgres.TransactionSql, cursor: string): Promise<Position | null> {
  const match = CURSOR.exec(cursor);
  if (match === null) return null;
  const [, mark = "", id = ""] = match;
  if (mark === "n") {
    const [found] = await tx<{ id: string }[]>`SELECT id FROM app.verification WHERE id = ${id}`;
    return found === undefined ? null : { waiting: 1, sortAt: "infinity", id: found.id };
  }
  const [event] = await tx<{ verification_id: string; sort_at: string }[]>`
    SELECT verification_id, occurred_at::text AS sort_at
    FROM app.verification_event WHERE id = ${id} AND by_party = 'merchant'
  `;
  return event === undefined ? null : { waiting: Number(mark), sortAt: event.sort_at, id: event.verification_id };
}

/**
 * The queue (listStudioVerifications): waiting for Studio first, oldest submission first; then the
 * rest by their last submission; never submitted last; each tie by id. The cursor names the last
 * item's place (`positionOf`).
 */
export async function listStudioVerifications(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { status?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const status = query.status ?? null;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioVerifications", now);
    if ("refusal" in actor) return actor;
    let after: Position | null = null;
    if (query.cursor !== undefined) {
      after = await positionOf(tx, query.cursor);
      if (after === null) return { invalid: "cursor" };
    }
    const rows = await tx<SummaryRow[]>`
      SELECT q.id, q.merchant_id, q.business_name, q.status, q.branch_count, q.document_count,
             (EXTRACT(EPOCH FROM q.submitted_at) * 1000000)::int8::text AS submitted_us,
             q.waiting, q.submission_id
      FROM (
        SELECT v.id, v.merchant_id, m.business_name, v.status,
               (SELECT count(*)::int FROM app.branch b WHERE b.merchant_id = v.merchant_id) AS branch_count,
               (SELECT count(*)::int FROM app.verification_document d WHERE d.verification_id = v.id) AS document_count,
               s.occurred_at AS submitted_at, s.id AS submission_id,
               (CASE WHEN v.status = 'submitted' THEN 0 ELSE 1 END) AS waiting,
               COALESCE(s.occurred_at, 'infinity'::timestamptz) AS sort_at
        FROM app.verification v
        JOIN app.merchant m ON m.id = v.merchant_id
        LEFT JOIN LATERAL (
          SELECT e.id, e.occurred_at FROM app.verification_event e
          WHERE e.verification_id = v.id AND e.by_party = 'merchant'
          ORDER BY e.version DESC LIMIT 1
        ) s ON true
        WHERE ${status}::text IS NULL OR v.status = ${status}
      ) q
      WHERE ${after === null} OR (q.waiting, q.sort_at, q.id)
              > (${after?.waiting ?? 0}::int, ${after?.sortAt ?? "infinity"}::timestamptz, ${after?.id ?? ""}::text)
      ORDER BY q.waiting, q.sort_at, q.id
      LIMIT ${limit + 1}
    `;
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.rows.slice(0, limit).map((row) => {
    const submitted = fromMicros(row.submitted_us);
    return {
      id: row.id,
      merchant: { id: row.merchant_id, business_name: row.business_name },
      status: row.status,
      branch_count: row.branch_count,
      document_count: row.document_count,
      ...(submitted === null ? {} : { submitted_at: contractInstant(submitted) }),
    };
  });
  const last = answer.rows.length > limit ? answer.rows[limit - 1] : undefined;
  return send(reply, 200, "studio", "StudioVerificationPage", {
    items,
    ...(last === undefined ? {} : { next_cursor: cursorAfter(last) }),
  });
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

/**
 * The verification as Studio examines it (the contract's StudioVerification), its branches' photos
 * without their URLs (signed after the transaction), or null when there's none.
 */
async function dossierOf(tx: postgres.TransactionSql, verificationId: string): Promise<Record<string, unknown> | null> {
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
      at_us: string;
    }[]
  >`
    SELECT status, by_party, reason, note, requested_items,
           (EXTRACT(EPOCH FROM occurred_at) * 1000000)::int8::text AS at_us
    FROM app.verification_event WHERE verification_id = ${row.id}
    ORDER BY version
  `;
  const lastSubmission = events.findLast((event) => event.by_party === "merchant");
  const lastDecision = events.findLast((event) => event.by_party === "studio");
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
    campaign_eligibility: NOT_STARTED,
    history: events.map((event) => ({
      status: event.status,
      at: contractInstant(fromMicros(event.at_us) ?? 0n),
      by: event.by_party,
      ...(event.reason === null ? {} : { reason: event.reason }),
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
    const dossier = await dossierOf(tx, verificationId);
    return dossier === null ? { refusal: "NOT_FOUND" as const } : { dossier };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  await signDossier(deps, answer.dossier);
  return send(reply, 200, "studio", "StudioVerification", answer.dossier);
}

// ---- A document's contents.

/**
 * A signed read URL for one submitted document (createDocumentReadUrl), for admin: the reason is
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
      SELECT u.content_type FROM app.verification_document d JOIN app.upload u ON u.id = d.upload_id
      WHERE d.upload_id = ${documentId}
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
  | { readonly decision: "approve"; readonly permitted_activities: string[]; readonly reason?: string }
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
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy, then the verification, so a guessed id learns nothing from the header (T7).
    const refused = await deps.sql.begin(async (tx): Promise<Refusing> => {
      const actor = studioActor(request, "decideVerification", await deps.clock.sample(tx));
      if ("refusal" in actor) return actor;
      const [found] = await tx`SELECT 1 FROM app.verification WHERE id = ${verificationId}`;
      return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
    });
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId: "decideVerification",
    key,
    hash: requestHash(request.method, request.url, body),
    // The key reused on a verification that doesn't exist answers as that verification does (T7).
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const operator = studioActor(request, "decideVerification", await deps.clock.sample(tx));
      if ("refusal" in operator) return operator;
      const [found] = await tx`SELECT 1 FROM app.verification WHERE id = ${verificationId}`;
      return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
    },
  };
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const [locked] = await tx<{ merchant_id: string; status: string; version: number }[]>`
        SELECT merchant_id, status, version FROM app.verification WHERE id = ${verificationId} FOR UPDATE
      `;
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, "decideVerification", now);
      if ("refusal" in operator) return operator;
      if (!locked) return { refusal: "NOT_FOUND" };
      if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
      if (locked.version !== expected) {
        return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
      }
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
      if (activities.includes("answer_requests")) {
        // A merchant newly permitted to answer requests: each of its branches is told of the open
        // requests the predicate now admits it to (T46, T65; slice 3 part 2), in code-point order.
        const branches = await tx<{ id: string }[]>`
          SELECT id FROM app.branch WHERE merchant_id = ${locked.merchant_id} ORDER BY id COLLATE "C"
        `;
        await dispatchNewlyAdmitted(tx, { branchIds: branches.map((one) => one.id), requestId: request.id, now });
      }
      if (status === "approved" || status === "restricted") {
        // Its storefronts published now (FQ88: the branches there at this decision): each attached
        // photo's public copy queued for the worker (ADR-056; ./branch-photo-jobs.ts), in code-point order.
        const photos = await tx<{ id: string; branch_id: string }[]>`
          SELECT upload_id AS id, branch_id FROM app.branch_photo
          WHERE merchant_id = ${locked.merchant_id} AND detached_at IS NULL ORDER BY upload_id COLLATE "C"
        `;
        const published = await publishedOf(tx, [...new Set(photos.map((photo) => photo.branch_id))]);
        for (const photo of photos) {
          if (published.has(photo.branch_id)) await jobDue(tx, "branch_photo.derive", photo.id, newId("job"), now);
        }
      }
      const dossier = await dossierOf(tx, verificationId);
      if (dossier === null) throw new Error("studio-verification: the verification went missing under its lock");
      return { ok: { status: 201, audience: "studio", schema: "StudioVerification", value: dossier, now } };
    },
    async (stored) => {
      const out = structuredClone(stored) as Record<string, unknown>;
      await signDossier(deps, out);
      return out;
    },
  );
}
