// A merchant's verification, from Espace Pro (the contract's submitVerification; spec §18, §19; M02;
// F23 to F25; T6, T7, T14, T54; docs/plans/stage-1-verification.md section 1). Studio's side is
// ./studio-verification.ts.
//
// Submitting is one command, for the merchant's owner, with its receipt. Its locks come in this
// slice's one order, so nothing it judges can change before it commits: the geography (shared: no
// zone closes), the merchant (no category changes, and no branch is added: `createBranch` takes it
// shared), the verification, the branches by id (shared: no photo is taken off), then the documents'
// uploads by id. Then the clock (T1), the policy (T6), the state, the documents, what's missing, and
// the write with its history event.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import { idempotencyKey, lockGeography, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { allowed, categoriesOf, type Refused } from "./pro.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { lockUploads } from "./uploads.ts";

/** The contract's VerificationItem, in its order: `missing` and `requested_items` follow it. */
export const VERIFICATION_ITEMS = [
  "business_name",
  "business_phone",
  "categories",
  "branch_address",
  "branch_zone",
  "branch_hours",
  "branch_photo",
  "identity_document",
  "branch_document",
] as const;
export type VerificationItem = (typeof VERIFICATION_ITEMS)[number];

/** The items in the contract's order, each once. */
export function inItemOrder(items: Iterable<string>): VerificationItem[] {
  const given = new Set(items);
  return VERIFICATION_ITEMS.filter((item) => given.has(item));
}

type DocumentKind = "identity_document" | "branch_document";

interface SubmittedDocument {
  readonly upload_id: string;
  readonly kind: DocumentKind;
  readonly branch_id?: string;
}

interface Submission {
  readonly documents: readonly SubmittedDocument[];
  readonly note?: string;
}

/** The facts a submission's completeness is judged on, read under the submission's locks. */
export interface Readiness {
  /** The merchant's categories offered now. */
  readonly categories: number;
  readonly branches: readonly {
    readonly zoneOpen: boolean;
    readonly periods: number;
    readonly photos: number;
  }[];
  /** With a resubmission: the documents Studio asked for (`identity_document`, `branch_document`). */
  readonly askedDocuments: readonly DocumentKind[];
  /** The kinds among this submission's documents. */
  readonly sentDocuments: readonly DocumentKind[];
}

/**
 * What the verification still needs, in the contract's order (VERIFICATION_INCOMPLETE's `missing`):
 * categories offered now; for each branch, an open zone, an opening period and a photo (F23); and,
 * when Studio asked for documents, one of each kind asked in this submission. A first submission
 * needs no document (FQ39's default: "only as required", spec §18). The business's name and number
 * and a branch's address are required fields, so never missing.
 */
export function missingFor(readiness: Readiness): VerificationItem[] {
  const missing = new Set<VerificationItem>();
  if (readiness.categories === 0) missing.add("categories");
  for (const branch of readiness.branches) {
    if (!branch.zoneOpen) missing.add("branch_zone");
    if (branch.periods === 0) missing.add("branch_hours");
    if (branch.photos === 0) missing.add("branch_photo");
  }
  for (const kind of readiness.askedDocuments) {
    if (!readiness.sentDocuments.includes(kind)) missing.add(kind);
  }
  return inItemOrder(missing);
}

/** What's wrong with the documents' own shape, before anything is looked up: `documents`, or nothing. */
export function documentsFault(documents: readonly SubmittedDocument[]): boolean {
  const ids = new Set(documents.map((document) => document.upload_id));
  if (ids.size !== documents.length) return true;
  return documents.some((document) => (document.kind === "branch_document") !== (document.branch_id !== undefined));
}

const DOCUMENTS: Refused = { refusal: "NOT_FOUND", facts: { param: "documents" } };

interface VerificationRow {
  id: string;
  status: string;
  permitted_activities: string[];
  requested_items: string[];
  reason: string | null;
  submitted_us: string | null;
  decided_us: string | null;
  version: number;
}

/** The verification as its owner sees it (the contract's Verification), from its row. */
export function ownerVerification(row: VerificationRow): Record<string, unknown> {
  const submitted = fromMicros(row.submitted_us);
  const decided = fromMicros(row.decided_us);
  return {
    id: row.id,
    status: row.status,
    permitted_activities: row.permitted_activities,
    requested_items: row.requested_items,
    ...(row.reason === null ? {} : { reason: row.reason }),
    ...(submitted === null ? {} : { submitted_at: contractInstant(submitted) }),
    ...(decided === null ? {} : { decided_at: contractInstant(decided) }),
    version: row.version,
  };
}

/** The merchant's verification row, locked when `lock` says so. */
export async function verificationRow(
  tx: postgres.TransactionSql,
  merchantId: string,
  lock = false,
): Promise<VerificationRow | undefined> {
  const rows = lock
    ? await tx<VerificationRow[]>`
        SELECT id, status, permitted_activities, requested_items, reason, version,
               (EXTRACT(EPOCH FROM submitted_at) * 1000000)::int8::text AS submitted_us,
               (EXTRACT(EPOCH FROM decided_at) * 1000000)::int8::text AS decided_us
        FROM app.verification WHERE merchant_id = ${merchantId} FOR UPDATE`
    : await tx<VerificationRow[]>`
        SELECT id, status, permitted_activities, requested_items, reason, version,
               (EXTRACT(EPOCH FROM submitted_at) * 1000000)::int8::text AS submitted_us,
               (EXTRACT(EPOCH FROM decided_at) * 1000000)::int8::text AS decided_us
        FROM app.verification WHERE merchant_id = ${merchantId}`;
  return rows[0];
}

/** Locks the merchant's branches shared, by id: no photo is attached or taken off until the commit. */
async function lockBranches(tx: postgres.TransactionSql, merchantId: string): Promise<void> {
  await tx`SELECT id FROM app.branch WHERE merchant_id = ${merchantId} ORDER BY id FOR SHARE`;
}

/**
 * The facts a submission is judged on, read under the branches' locks: those of the addresses the merchant's
 * file judges (one that has a check of its own never holds the file back: `app.branch_check_state`, FQ146), or of
 * one branch, for that check (./branch-checks.ts). Read after the caller's grants, as every route of the caller's
 * reads its photos (the tests' clean-up relies on that order: tests/src/accounts.ts `removeMerchants`).
 */
export async function branchesOf(
  tx: postgres.TransactionSql,
  of: { readonly merchantId: string } | { readonly branchId: string },
): Promise<Readiness["branches"]> {
  const judged =
    "branchId" in of
      ? tx`b.id = ${of.branchId}`
      : tx`b.merchant_id = ${of.merchantId} AND app.branch_check_state(b.id) IS NULL`;
  const rows = await tx<{ id: string; zone_open: boolean; periods: number }[]>`
    SELECT b.id, (z.active AND l.active) AS zone_open, pg_catalog.jsonb_array_length(b.hours) AS periods
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id JOIN app.locality l ON l.id = b.locality_id
    WHERE ${judged}
    ORDER BY b.id
  `;
  const photos = await tx<{ branch_id: string; n: number }[]>`
    SELECT branch_id, count(*)::int AS n FROM app.branch_photo
    WHERE branch_id = ANY(${rows.map((row) => row.id)}) AND detached_at IS NULL GROUP BY branch_id
  `;
  const counted = new Map(photos.map((row) => [row.branch_id, row.n]));
  return rows.map((row) => ({ zoneOpen: row.zone_open, periods: row.periods, photos: counted.get(row.id) ?? 0 }));
}

/**
 * The documents Studio asked for in the request this resubmission answers: those among the row's
 * requested items, while it needs information; none for a first submission.
 */
function askedDocuments(row: VerificationRow): DocumentKind[] {
  if (row.status !== "needs_information") return [];
  return row.requested_items.filter(
    (item): item is DocumentKind => item === "identity_document" || item === "branch_document",
  );
}

/** The documents one sending names, by the caller, and the body's field a refusal names. */
interface SentDocuments {
  readonly ids: readonly string[];
  readonly merchantId: string;
  readonly person: Person;
  readonly now: ServerNow;
  readonly param: string;
}

/**
 * Checks each document's upload, locked by id after the branches (`lockUploads`): the caller's own
 * `verification_document` upload of this merchant, never submitted before, with a file or with an address, and
 * not discarded (./upload-retention.ts), which `decide`'s `upload.create` still lets the caller make; anything
 * else NOT_FOUND (T7), then one not ready MEDIA_NOT_READY.
 */
export async function documentUploadsRefused(
  tx: postgres.TransactionSql,
  sent: SentDocuments,
): Promise<Refused | undefined> {
  const { merchantId, person, now, param } = sent;
  if (sent.ids.length === 0) return undefined;
  const missing: Refused = { refusal: "NOT_FOUND", facts: { param } };
  if (!decide(person, { action: "upload.create", merchantId, purpose: "verification_document" }, now).allowed) {
    return missing;
  }
  const ids = [...sent.ids].sort();
  const rows = await tx<
    { id: string; merchant_id: string; uploader_id: string; purpose: string; status: string; submitted: boolean }[]
  >`
    SELECT u.id, u.merchant_id, u.uploader_id, u.purpose, u.status,
           (EXISTS (SELECT 1 FROM app.verification_document d WHERE d.upload_id = u.id)
            OR EXISTS (SELECT 1 FROM app.branch_check_document k WHERE k.upload_id = u.id)) AS submitted
    FROM app.upload u WHERE u.id = ANY(${ids}) ORDER BY u.id
  `;
  const usable = rows.filter(
    (row) =>
      row.merchant_id === merchantId &&
      row.uploader_id === person.userId &&
      row.purpose === "verification_document" &&
      row.status !== "discarded" &&
      !row.submitted,
  );
  if (usable.length !== ids.length) return missing;
  if (usable.some((row) => row.status !== "ready")) return { refusal: "MEDIA_NOT_READY", facts: { param } };
  return undefined;
}

/** Whether each branch the documents name is one of the merchant's; else NOT_FOUND, as a missing one is (T7). */
async function branchesRefused(
  tx: postgres.TransactionSql,
  submission: Submission,
  merchantId: string,
): Promise<Refused | undefined> {
  const branchIds = [
    ...new Set(
      submission.documents.flatMap((document) => (document.branch_id === undefined ? [] : [document.branch_id])),
    ),
  ];
  if (branchIds.length === 0) return undefined;
  const [found] = await tx<{ n: number }[]>`
    SELECT count(*)::int AS n FROM app.branch
    WHERE id = ANY(${branchIds}) AND merchant_id = ${merchantId} AND app.branch_check_state(id) IS NULL
  `;
  return found?.n === branchIds.length ? undefined : DOCUMENTS;
}

/**
 * Submits the merchant for verification (submitVerification; M02; spec §18), for its owner: the policy, holding
 * nothing (T7), and again under the locks; from draft, or from needs_information, which this resubmits. Anything
 * else is STATE_CONFLICT.
 */
export async function submitVerification(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const body = request.body as Submission;
  const asked = { action: "merchant.manage", merchantId } as const;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the merchant learns nothing from the header (T7).
    const who = await deps.sql.begin((tx) => allowed(deps, tx, request, asked));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "submitVerification",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const who = await allowed(deps, tx, request, asked);
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = await allowed(deps, tx, request, asked, false);
    if ("refusal" in first) return first;
    await lockGeography(tx, "shared");
    await tx`SELECT 1 FROM app.merchant WHERE id = ${merchantId} FOR UPDATE`;
    const row = await verificationRow(tx, merchantId, true);
    await lockBranches(tx, merchantId);
    await lockUploads(
      tx,
      merchantId,
      body.documents.map((document) => document.upload_id),
    );
    const who = await allowed(deps, tx, request, asked);
    if ("refusal" in who) return who;
    if (!row) return { refusal: "NOT_FOUND" };
    if (row.status !== "draft" && row.status !== "needs_information") return { refusal: "STATE_CONFLICT" };
    if (documentsFault(body.documents)) return { refusal: "INVALID_REQUEST", facts: { param: "documents" } };
    const refused =
      (await branchesRefused(tx, body, merchantId)) ??
      (await documentUploadsRefused(tx, {
        ids: body.documents.map((document) => document.upload_id),
        merchantId,
        person: who.person,
        now: who.now,
        param: "documents",
      }));
    if (refused) return refused;
    const missing = missingFor({
      categories: (await categoriesOf(tx, merchantId)).length,
      branches: await branchesOf(tx, { merchantId }),
      askedDocuments: askedDocuments(row),
      sentDocuments: body.documents.map((document) => document.kind),
    });
    if (missing.length > 0) return { refusal: "VERIFICATION_INCOMPLETE", facts: { missing } };
    const at = pgInstant(who.now.epochMicroseconds);
    const eventId = newId("vev");
    await tx`
      INSERT INTO app.verification_event (id, verification_id, status, by_party, actor_id, note, reason,
                                          requested_items, permitted_activities, request_id, occurred_at, version)
      VALUES (${eventId}, ${row.id}, 'submitted', 'merchant', ${who.person.userId}, ${body.note ?? null}, NULL,
              '[]'::jsonb, '{}', ${request.id}, ${at}, ${row.version + 1})
    `;
    for (const document of body.documents) {
      await tx`
        INSERT INTO app.verification_document (upload_id, merchant_id, verification_id, submission_id, kind,
                                               branch_id, submitted_at)
        VALUES (${document.upload_id}, ${merchantId}, ${row.id}, ${eventId}, ${document.kind},
                ${document.branch_id ?? null}, ${at})
      `;
    }
    // Studio's reason and requests go with needs_information (the contract's Verification); the
    // history keeps them (./studio-verification.ts shows the request a resubmission answers).
    await tx`
      UPDATE app.verification
      SET status = 'submitted', requested_items = '[]'::jsonb, reason = NULL, submitted_at = ${at},
          version = version + 1, updated_at = ${at}
      WHERE id = ${row.id}
    `;
    const updated = await verificationRow(tx, merchantId);
    if (!updated) throw new Error("verification: the row went missing under its lock");
    return {
      ok: { status: 201, audience: "owner", schema: "Verification", value: ownerVerification(updated), now: who.now },
    };
  });
}
