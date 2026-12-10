// Uploads (the contract's createUpload and getUpload; ADR-010; T6, T7, T14, T15, T24, T54;
// docs/plans/stage-1-uploads.md). An upload is one pending object in the private bucket, put by its
// uploader at a signed URL the API issued, then checked and stripped by the worker (./worker.ts),
// whose copy is the only one anyone else will ever read.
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
import { allowed } from "./pro.ts";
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

/** Where the uploader puts the file. */
export const pendingPath = (uploadId: string) => `pending/${uploadId}`;
/** Where the worker puts its checked, stripped copy: the only one read after it (T14). */
export const checkedPath = (uploadId: string) => `checked/${uploadId}`;

/**
 * Locks `ids`' uploads of the merchant, by id, for a command that attaches them (a branch's photos,
 * a submission's documents): the last of the slice's locks, taken before the clock (T1). A statement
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
    SELECT id FROM app.upload WHERE id = ANY(${[...ids]}) AND merchant_id = ${merchantId} ORDER BY id FOR UPDATE
  `;
}

interface UploadBody {
  readonly purpose: UploadPurpose;
  readonly content_type: "image/jpeg" | "image/png" | "application/pdf";
  readonly byte_size: number;
  readonly merchant_id: string;
}

interface Ticket {
  readonly uploadId: string;
  readonly contentType: string;
  readonly expiresUs: bigint;
  readonly now: ServerNow;
}

/**
 * Issues a signed upload URL for one new pending object (createUpload): for the caller and the
 * merchant named, as `decide`'s `upload.create` allows; a PDF only as a verification document.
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
      const who = await allowed(deps, tx, request, asked);
      if ("refusal" in who) return who;
      if (body.content_type === "application/pdf" && body.purpose !== "verification_document") {
        return { refusal: "INVALID_REQUEST", facts: { param: "content_type" } };
      }
      const uploadId = newId("upl");
      const at = pgInstant(who.now.epochMicroseconds);
      const expiresUs = who.now.epochMicroseconds + URL_LIFE_US;
      await tx`
        INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                                url_expires_at, created_at, updated_at)
        VALUES (${uploadId}, ${body.merchant_id}, ${who.person.userId}, ${body.purpose}, ${body.content_type},
                ${body.byte_size}, 'pending', ${pgInstant(expiresUs)}, ${at}, ${at})
      `;
      await jobDue(tx, "upload.check", uploadId, newId("job"), who.now);
      return {
        prepared: {
          kept: { upload_id: uploadId },
          now: who.now,
          value: { uploadId, contentType: body.content_type, expiresUs, now: who.now },
        },
      };
    },
    async (tx, kept): Promise<Prepared<Ticket>> => {
      const uploadId = typeof kept["upload_id"] === "string" ? kept["upload_id"] : "";
      const [row] = await tx<{ status: string; content_type: string; uploader_id: string }[]>`
        SELECT status, content_type, uploader_id FROM app.upload WHERE id = ${uploadId} FOR UPDATE
      `;
      // The receipt is the caller's own, and kept this upload's id when it was made.
      if (row?.uploader_id !== callerId) throw new Error("uploads: a receipt kept an upload that isn't its caller's");
      // Its file arrived: a new URL could only make a second object that nothing checks.
      if (row.status !== "pending") return { refusal: "STATE_CONFLICT" };
      const now = await deps.clock.sample(tx);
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
    },
  );
  if ("refusal" in result) return problem(reply, result.refusal, result.facts);
  const ticket = result.value;
  // After the commit, with no lock held (T24).
  let url: string;
  try {
    url = await deps.storage.signUpload(PRIVATE_BUCKET.id, pendingPath(ticket.uploadId));
  } catch (error) {
    // The file is already there, put before the worker looked: its arrival, as the contract says. The
    // job committed above is due now, so the worker takes it at once.
    if (error instanceof StorageFault && error.kind === "exists") return problem(reply, "STATE_CONFLICT");
    throw error;
  }
  return send(reply, 201, "self", "UploadTicket", {
    upload_id: ticket.uploadId,
    upload_url: url,
    headers: [
      { name: "Content-Type", value: ticket.contentType },
      { name: "Cache-Control", value: PRIVATE_CACHE_CONTROL },
    ],
    expires_at: contractInstant(ticket.expiresUs),
    server_time: contractInstant(ticket.now.epochMicroseconds),
  });
}

interface UploadRow {
  merchant_id: string;
  uploader_id: string;
  purpose: UploadPurpose;
  content_type: string;
  status: string;
  rejection: string | null;
  created_us: string;
  ready_us: string | null;
}

/**
 * An upload's state, for its uploader alone, while they may still make it (getUpload). Never a URL
 * (T14). A discarded one answers NOT_FOUND, as one that never was: the contract's statuses are four.
 */
export async function getUpload(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { upload_id: uploadId } = request.params as { upload_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const [row] = await tx<UploadRow[]>`
      SELECT merchant_id, uploader_id, purpose, content_type, status, rejection,
             (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us,
             (EXTRACT(EPOCH FROM ready_at) * 1000000)::int8::text AS ready_us
      FROM app.upload WHERE id = ${uploadId}
    `;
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
    const ready = fromMicros(row.ready_us);
    return {
      upload: {
        id: uploadId,
        purpose: row.purpose,
        content_type: row.content_type,
        status: row.status,
        ...(row.rejection === null ? {} : { rejection: row.rejection }),
        created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
        ...(ready === null ? {} : { ready_at: contractInstant(ready) }),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "Upload", answer.upload);
}
