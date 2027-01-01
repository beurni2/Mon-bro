// Uploads (the contract's createUpload, getUpload, createMyUpload and getMyUpload; ADR-010; T6, T7, T14,
// T15, T24, T54; docs/plans/stage-1-uploads.md; docs/plans/stage-2-requests.md section 4). An upload is
// one pending object in the private bucket, put by its uploader at a signed URL the API issued, then
// checked and stripped by the worker (./worker.ts), whose copy is the only one anyone else will ever
// read. A shop's upload names its merchant; a buyer's own (a request's photo, a case's evidence) names
// none, and is its uploader's alone (`decide`'s `upload.own`).
//
// `createUpload` is a prepared command (./command.ts `runPrepared`): the receipt, the policy, the row
// and its job commit first; only then does Storage sign the URL, so no call to Storage holds a lock
// (T24). The receipt keeps the upload's id, never the URL: a replay asks the policy again and, for an
// upload still waiting for its file, signs a fresh URL for the same object.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { UploadPurpose } from "./authz/decide.ts";
import { idempotencyKey, requestHash, runPrepared, type Prepared } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { allowed, type Refused } from "./pro.ts";
import { secondsLeft } from "./read-limits.ts";
import { send } from "./respond.ts";
import { PRIVATE_BUCKET, PRIVATE_CACHE_CONTROL } from "./storage/buckets.ts";
import { StorageFault } from "./storage/supabase.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

/**
 * How long Storage's signed upload URL works: two hours, fixed by Storage (its route takes no
 * lifetime: supabase/storage `getSignedUploadURL.ts`; its docs: "valid for 2 hours").
 */
export const UPLOAD_URL_SECONDS = 7200;
/** Taken off the answer's `expires_at`, for the clocks between the database and Storage. */
export const UPLOAD_URL_MARGIN_SECONDS = 120;
/** How long after its signing the answer says a URL works: the clocks' margin taken off. */
export const URL_LIFE_US = BigInt(UPLOAD_URL_SECONDS - UPLOAD_URL_MARGIN_SECONDS) * 1_000_000n;

/** How many files an account may send in ten minutes, whatever they're for (`roomForUpload`). */
export const UPLOADS_IN_TEN_MINUTES = 60;
const TEN_MINUTES_US = 600_000_000n;
/**
 * The most of an account's uploads that may wait for their file when it asks for another. The worker looks for each one
 * until its address has ended (./upload-check.ts), so those nobody sends would take its time for two hours. A phone that
 * tries a file again asks for the same upload (`issuedAgain`), so they're as many different files.
 */
export const UPLOADS_WAITING = 20;
/** How long after its first address an upload whose file hasn't come gets a fresh one (`issuedAgain`): a day. */
const REISSUED_FOR_US = 24n * 3_600_000_000n;
/** Studio's own uploads, by a person who may also be a buyer or a shop: never counted with theirs. */
const STUDIO_PURPOSES = ["catalog_image", "studio_proof"];

/** Where the uploader puts the file. */
export const pendingPath = (uploadId: string) => `pending/${uploadId}`;
/** Where the worker puts its checked, stripped copy: the one read after it, never the pending file (T14). */
export const checkedPath = (uploadId: string) => `checked/${uploadId}`;
/** Where the worker puts a private photo's small copy, made from the checked one (T52), for the same readers. */
export const smallPath = (uploadId: string) => `small/${uploadId}`;

/**
 * Locks `ids`' uploads that `userId` made as a buyer (no merchant), by id in code-point order
 * (ADR-042), for a command that attaches them (a request's photos): the last of its locks, before the
 * clock (T1), as `lockUploads`. Another person's id, or none, locks nothing: the command refuses it
 * later as missing (T7).
 */
export async function lockMyUploads(
  tx: postgres.TransactionSql,
  userId: string,
  ids: readonly string[] | undefined,
): Promise<void> {
  if (ids === undefined || ids.length === 0) return;
  await tx`
    SELECT id FROM app.upload
    WHERE id = ANY(${[...ids]}) AND uploader_id = ${userId} AND merchant_id IS NULL
    ORDER BY id COLLATE "C" FOR UPDATE
  `;
}

/**
 * Locks `ids`' uploads of the merchant, by id in code-point order (ADR-042), for a command that
 * attaches them (a branch's photos, a submission's documents): the last of the slice's locks, taken
 * before the clock (T1). A statement
 * after it sees every attachment committed before the lock was granted, so two commands attaching
 * one upload can't both find it free. An id of another merchant, or none, locks nothing: the command
 * refuses it later as missing (T7).
 */
export async function lockUploads(
  tx: postgres.TransactionSql,
  merchantId: string,
  ids: readonly string[] | undefined,
): Promise<void> {
  if (ids === undefined || ids.length === 0) return;
  await tx`
    SELECT id FROM app.upload WHERE id = ANY(${[...ids]}) AND merchant_id = ${merchantId}
    ORDER BY id COLLATE "C" FOR UPDATE
  `;
}

interface UploadBody {
  readonly purpose: UploadPurpose;
  readonly content_type: "image/jpeg" | "image/png" | "application/pdf";
  readonly byte_size: number;
  readonly merchant_id: string;
}

/** An upload just issued, before Storage signs its URL. */
export interface Ticket {
  readonly uploadId: string;
  readonly contentType: string;
  readonly expiresUs: bigint;
  readonly now: ServerNow;
}

/**
 * Locks the account before any other row (T24, ADR-042), so its uploads asked for at once are counted one after the
 * other (`roomForUpload`).
 */
export async function lockUploader(tx: postgres.TransactionSql, callerId: string): Promise<void> {
  await tx`SELECT 1 FROM app.app_user WHERE id = ${callerId} FOR NO KEY UPDATE`;
}

/**
 * Whether the account, locked, has room for one more upload at `now`: `UPLOADS_IN_TEN_MINUTES` in ten minutes, a buyer's
 * and a shop's together and whatever became of them, and `UPLOADS_WAITING` whose file hasn't come and whose address still works.
 * Past either, RATE_LIMITED with the seconds until there's room, and no upload made, so the same key may be sent again;
 * a key already answered never comes here.
 */
export async function roomForUpload(
  tx: postgres.TransactionSql,
  uploaderId: string,
  now: ServerNow,
): Promise<Refused | undefined> {
  const at = now.epochMicroseconds;
  const [row] = await tx<{ made_us: string | null; ends_us: string | null }[]>`
    SELECT (SELECT (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text FROM app.upload
            WHERE uploader_id = ${uploaderId} AND created_at > ${pgInstant(at - TEN_MINUTES_US)}
              AND purpose <> ALL (${STUDIO_PURPOSES})
            ORDER BY created_at DESC OFFSET ${UPLOADS_IN_TEN_MINUTES - 1} LIMIT 1) AS made_us,
           (SELECT (EXTRACT(EPOCH FROM url_expires_at) * 1000000)::int8::text FROM app.upload
            WHERE uploader_id = ${uploaderId} AND status = 'pending' AND url_expires_at > ${pgInstant(at)}
              AND purpose <> ALL (${STUDIO_PURPOSES})
            ORDER BY url_expires_at DESC OFFSET ${UPLOADS_WAITING - 1} LIMIT 1) AS ends_us`;
  const made = fromMicros(row?.made_us);
  const ends = fromMicros(row?.ends_us);
  if (made === null && ends === null) return undefined;
  const again = made === null ? 0n : made + TEN_MINUTES_US;
  const until = ends !== null && ends > again ? ends : again;
  const wait = secondsLeft(until, at, UPLOAD_URL_SECONDS * 1000);
  return { refusal: "RATE_LIMITED", facts: { retry_after_seconds: wait } };
}

/**
 * A new pending upload of `uploaderId`'s, the merchant's or nobody's but theirs, with its check due. A shop's recording
 * (./shop-details.ts) is for one of its branches, `branchId`; no other upload names one.
 */
export async function issue(
  tx: postgres.TransactionSql,
  uploaderId: string,
  merchantId: string | null,
  file: { readonly purpose: string; readonly content_type: string; readonly byte_size: number },
  now: ServerNow,
  branchId: string | null = null,
): Promise<Prepared<Ticket>> {
  const uploadId = newId("upl");
  const at = pgInstant(now.epochMicroseconds);
  const expiresUs = now.epochMicroseconds + URL_LIFE_US;
  await tx`
    INSERT INTO app.upload (id, merchant_id, branch_id, uploader_id, purpose, content_type, byte_size, status,
                            url_expires_at, created_at, updated_at)
    VALUES (${uploadId}, ${merchantId}, ${branchId}, ${uploaderId}, ${file.purpose}, ${file.content_type}, ${file.byte_size},
            'pending', ${pgInstant(expiresUs)}, ${at}, ${at})
  `;
  await jobDue(tx, "upload.check", uploadId, newId("job"), now);
  const value = { uploadId, contentType: file.content_type, expiresUs, now };
  return { prepared: { kept: { upload_id: uploadId }, now, value } };
}

/**
 * Issues a signed upload URL for one new pending object (createUpload): for the caller and the
 * merchant named, as `decide`'s `upload.create` allows; a PDF only as a verification document; while the account has
 * room for one more (`roomForUpload`).
 */
export async function createUpload(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as UploadBody;
  const asked = { action: "upload.create", merchantId: body.merchant_id, purpose: body.purpose } as const;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the merchant learns nothing from the header (T7).
    const who = await deps.sql.begin((tx) => allowed(deps, tx, request, asked));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const callerId = actor?.kind === "person" ? actor.userId : "";
  const receipt = {
    callerId,
    operationId: "createUpload",
    key,
    hash: requestHash(request.method, request.url, body),
    // The request's own merchant and purpose, as the first time: with the same body, the kept
    // upload's; with another, a merchant the caller can't see answers as it does (T7).
    mayReplay: async (tx: postgres.TransactionSql) => {
      const who = await allowed(deps, tx, request, asked);
      return "refusal" in who ? who : undefined;
    },
  };
  const result = await runPrepared<Ticket>(
    deps,
    receipt,
    async (tx): Promise<Prepared<Ticket>> => {
      await lockUploader(tx, callerId);
      const who = await allowed(deps, tx, request, asked);
      if ("refusal" in who) return who;
      if (body.content_type === "application/pdf" && body.purpose !== "verification_document") {
        return { refusal: "INVALID_REQUEST", facts: { param: "content_type" } };
      }
      const full = await roomForUpload(tx, who.person.userId, who.now);
      if (full) return full;
      return issue(tx, who.person.userId, body.merchant_id, body, who.now);
    },
    (tx, kept) => issuedAgain(deps, tx, kept, callerId),
  );
  if ("refusal" in result) return problem(reply, result.refusal, result.facts);
  return sendTicket(deps, reply, result.value);
}

/**
 * A replay's ticket (createUpload, createMyUpload, createStudioProofUpload): the upload the receipt kept, the caller's own, with
 * a fresh URL for the same object while its file hasn't arrived, its check due again; once the file
 * arrived, STATE_CONFLICT, since a new URL could only make a second object that nothing checks; and a day after its
 * first address too, so nobody keeps the worker looking for files that never come.
 */
export async function issuedAgain(
  deps: Deps,
  tx: postgres.TransactionSql,
  kept: Readonly<Record<string, unknown>>,
  callerId: string,
): Promise<Prepared<Ticket>> {
  const uploadId = typeof kept["upload_id"] === "string" ? kept["upload_id"] : "";
  const [row] = await tx<{ status: string; content_type: string; uploader_id: string; created_us: string }[]>`
    SELECT status, content_type, uploader_id, (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us
    FROM app.upload WHERE id = ${uploadId} FOR UPDATE
  `;
  // The receipt is the caller's own, and kept this upload's id when it was made.
  if (row?.uploader_id !== callerId) throw new Error("uploads: a receipt kept an upload that isn't its caller's");
  if (row.status !== "pending") return { refusal: "STATE_CONFLICT" };
  const now = await deps.clock.sample(tx);
  if (BigInt(row.created_us) + REISSUED_FOR_US <= now.epochMicroseconds) return { refusal: "STATE_CONFLICT" };
  const at = pgInstant(now.epochMicroseconds);
  const expiresUs = now.epochMicroseconds + URL_LIFE_US;
  await tx`UPDATE app.upload SET url_expires_at = ${pgInstant(expiresUs)}, updated_at = ${at} WHERE id = ${uploadId}`;
  await jobDue(tx, "upload.check", uploadId, newId("job"), now);
  return {
    prepared: {
      kept: { upload_id: uploadId },
      now,
      value: { uploadId, contentType: row.content_type, expiresUs, now },
    },
  };
}

/** The contract's tickets: an upload's, and a shop's recording's, which names it otherwise. */
const TICKETS = { UploadTicket: "upload_id", ShopRecordingTicket: "recording_id" } as const;

/** Signs the ticket's upload URL, after the commit with no lock held (T24), and answers it. */
export async function sendTicket(
  deps: Deps,
  reply: FastifyReply,
  ticket: Ticket,
  audience: "self" | "studio" = "self",
  schema: keyof typeof TICKETS = "UploadTicket",
): Promise<FastifyReply> {
  let url: string;
  try {
    url = await deps.storage.signUpload(PRIVATE_BUCKET.id, pendingPath(ticket.uploadId));
  } catch (error) {
    // The file is already there, put before the worker looked: its arrival, as the contract says. The
    // job committed above is due now, so the worker takes it at once.
    if (error instanceof StorageFault && error.kind === "exists") return problem(reply, "STATE_CONFLICT");
    throw error;
  }
  return send(reply, 201, audience, schema, {
    [TICKETS[schema]]: ticket.uploadId,
    upload_url: url,
    headers: [
      { name: "Content-Type", value: ticket.contentType },
      { name: "Cache-Control", value: PRIVATE_CACHE_CONTROL },
    ],
    expires_at: contractInstant(ticket.expiresUs),
    server_time: contractInstant(ticket.now.epochMicroseconds),
  });
}

/** An upload as the database has it. */
interface UploadRow {
  merchant_id: string | null;
  /** A shop's recording's branch (./shop-details.ts); null for every other upload. */
  branch_id: string | null;
  uploader_id: string;
  purpose: UploadPurpose;
  content_type: string;
  status: string;
  rejection: string | null;
  sound_ms: number | null;
  created_us: string;
  ready_us: string | null;
}

export async function uploadAt(tx: postgres.TransactionSql, uploadId: string): Promise<UploadRow | undefined> {
  const [row] = await tx<UploadRow[]>`
    SELECT merchant_id, branch_id, uploader_id, purpose, content_type, status, rejection, sound_ms,
           (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM ready_at) * 1000000)::int8::text AS ready_us
    FROM app.upload WHERE id = ${uploadId}
  `;
  return row;
}

/**
 * An upload's state, for its uploader alone, while they may still make it (getUpload). Never a URL
 * (T14). A discarded one answers NOT_FOUND, as one that never was: the contract's statuses are four. So does a shop's
 * recording, which has a read of its own (./shop-details.ts `getShopRecordingUpload`).
 */
export async function getUpload(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { upload_id: uploadId } = request.params as { upload_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const found = await uploadAt(tx, uploadId);
    const row = found?.branch_id === null ? found : undefined;
    // A missing upload is asked about as one of nobody's, so it answers as a hidden one does (T7).
    const who = await allowed(deps, tx, request, {
      action: "upload.read",
      merchantId: row?.merchant_id ?? "",
      purpose: row?.purpose ?? "branch_photo",
      uploaderId: row?.uploader_id ?? "",
    });
    if ("refusal" in who) return who;
    // A discarded upload is gone, for its uploader too (./upload-retention.ts; FQ40).
    if (!row || row.status === "discarded") return { refusal: "NOT_FOUND" as const };
    return { upload: { ...stateOf(uploadId, row), purpose: row.purpose } };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "Upload", answer.upload);
}

/** What the contract's Upload, BuyerUpload and StudioProofUpload all say of an upload: never a URL or a path (T14). */
export function stateOf(uploadId: string, row: UploadRow): Record<string, unknown> {
  const ready = fromMicros(row.ready_us);
  return {
    id: uploadId,
    content_type: row.content_type,
    status: row.status,
    ...(row.rejection === null ? {} : { rejection: row.rejection }),
    created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    ...(ready === null ? {} : { ready_at: contractInstant(ready) }),
  };
}

/** A buyer's upload, as the contract's BuyerUploadCreate sends it. */
interface BuyerUploadBody {
  readonly purpose: "request_photo" | "case_evidence";
  readonly content_type: "image/jpeg" | "image/png";
  readonly byte_size: number;
}

/**
 * Issues a signed upload URL for one of the caller's own photos (createMyUpload): a request's photo or a
 * support case's evidence, for any account signed in to the app, with no merchant, so it is its
 * uploader's alone (T14). As `createUpload`: the receipt keeps the upload's id, never the URL, and a
 * replay signs a fresh one until the file arrives; the account has the same room. The same worker job checks and strips
 * it.
 */
export async function createMyUpload(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as BuyerUploadBody;
  const asked = { action: "app.call" } as const;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const who = await deps.sql.begin((tx) => allowed(deps, tx, request, asked, false));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const callerId = actor?.kind === "person" ? actor.userId : "";
  const receipt = {
    callerId,
    operationId: "createMyUpload",
    key,
    hash: requestHash(request.method, request.url, body),
    // The upload is the caller's own: the same caller, signed in to the app, replays it.
    mayReplay: async (tx: postgres.TransactionSql) => {
      const who = await allowed(deps, tx, request, asked, false);
      return "refusal" in who ? who : undefined;
    },
  };
  const result = await runPrepared<Ticket>(
    deps,
    receipt,
    async (tx): Promise<Prepared<Ticket>> => {
      await lockUploader(tx, callerId);
      const who = await allowed(deps, tx, request, asked, false);
      if ("refusal" in who) return who;
      const full = await roomForUpload(tx, who.person.userId, who.now);
      if (full) return full;
      return issue(tx, who.person.userId, null, body, who.now);
    },
    (tx, kept) => issuedAgain(deps, tx, kept, callerId),
  );
  if ("refusal" in result) return problem(reply, result.refusal, result.facts);
  return sendTicket(deps, reply, result.value);
}

/**
 * A buyer's upload's state, for its uploader alone (getMyUpload; `decide`'s `upload.own`): whether it's
 * ready to attach, never a URL (T14). A shop's upload, another person's, a missing one and a discarded
 * one (FQ40) all answer NOT_FOUND (T7).
 */
export async function getMyUpload(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { upload_id: uploadId } = request.params as { upload_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const row = await uploadAt(tx, uploadId);
    const who = await allowed(
      deps,
      tx,
      request,
      {
        action: "upload.own",
        uploaderId: row?.merchant_id === null ? row.uploader_id : "",
        purpose: row?.purpose ?? "",
      },
      false,
    );
    if ("refusal" in who) return who;
    if (!row || row.status === "discarded") return { refusal: "NOT_FOUND" as const };
    return { upload: { ...stateOf(uploadId, row), purpose: row.purpose } };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "BuyerUpload", answer.upload);
}
