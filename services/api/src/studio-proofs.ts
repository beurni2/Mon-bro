// Studio's proofs (the contract's createStudioProofUpload and getStudioProofUpload, and StudioProof; S07; spec §17, §32;
// ADR-010; T6, T7, T14, T24, T54; FQ37, FQ40; docs/plans/stage-4-disputes.md): a photo or a PDF an operator attaches to a
// case about money, such as the partner's written answer (./studio-cases.ts `addStudioCaseProofs`), or to a difference
// with the partner (./studio-differences.ts `addStudioDifferenceProofs`). An upload as any other (./uploads.ts), its
// operator's alone until it's attached; then on that page for good, its file for finance and administration alone, since
// it may name the partner's references or the payer.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import type { PendingQuery, Row } from "postgres";
import { problem } from "./answers.ts";
import { GUEST } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import { idempotencyKey, requestHash, runPrepared, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { operatorOf } from "./operators.ts";
import { PHOTO_URL_SECONDS } from "./photos.ts";
import type { Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { PRIVATE_BUCKET } from "./storage/buckets.ts";
import { asAttachment } from "./storage/supabase.ts";
import { attachmentName, studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { checkedPath, issue, issuedAgain, sendTicket, stateOf, uploadAt, type Ticket } from "./uploads.ts";

type Tx = postgres.TransactionSql;

/** Taken off `url_expires_at`, for the clocks between the database and Storage. */
const URL_MARGIN_SECONDS = 60;

/**
 * Issues a signed upload URL for one proof (createStudioProofUpload), as createUpload: the receipt keeps the upload's
 * id, never the URL, and a replay signs a fresh one until the file arrives.
 */
export async function createStudioProofUpload(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { readonly content_type: string; readonly byte_size: number };
  const operationId = "createStudioProofUpload";
  const mayReplay = async (tx: Tx): Promise<Refusing> => {
    const operator = studioActor(request, operationId, await deps.clock.sample(tx));
    return "refusal" in operator ? operator : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const callerId = actor?.kind === "studio" ? actor.userId : "";
  const result = await runPrepared<Ticket>(
    deps,
    { callerId, operationId, key, hash: requestHash(request.method, request.url, body), mayReplay },
    async (tx) => {
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, operationId, now);
      if ("refusal" in operator) return operator;
      return issue(tx, operator.userId, null, { ...body, purpose: "studio_proof" }, now);
    },
    (tx, kept) => issuedAgain(deps, tx, kept, callerId),
  );
  if ("refusal" in result) return problem(reply, result.refusal, result.facts);
  return sendTicket(deps, reply, result.value, "studio");
}

/** Whether it can be attached yet, for the operator who uploaded it (getStudioProofUpload); a discarded one is gone (FQ40). */
export async function getStudioProofUpload(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { upload_id: uploadId } = request.params as { upload_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "getStudioProofUpload", now);
    if ("refusal" in operator) return operator;
    const row = await uploadAt(tx, uploadId);
    const own = decide(
      request.authenticated?.actor ?? GUEST,
      { action: "proof.own", uploaderId: row?.uploader_id ?? "", purpose: row?.purpose ?? "" },
      now,
    );
    if (!own.allowed) return { refusal: own.refusal };
    if (row === undefined || row.status === "discarded") return { refusal: "NOT_FOUND" as const };
    return { state: stateOf(uploadId, row) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioProofUpload", answer.state);
}

const NAMED = { param: "proof_upload_ids" };

/**
 * Whether `ids` may be attached to a case or a difference: each the operator's own proof, on none yet and not discarded
 * (FQ40), else NOT_FOUND (T7); and each ready, else MEDIA_NOT_READY. Read after the uploads' lock.
 */
export async function proofsRefused(
  tx: Tx,
  request: FastifyRequest,
  ids: readonly string[],
  now: ServerNow,
): Promise<Refused | undefined> {
  const rows = await tx<{ uploader_id: string; purpose: string; status: string; attached: boolean }[]>`
    SELECT u.uploader_id, u.purpose, u.status,
           EXISTS (SELECT 1 FROM app.support_case_proof s WHERE s.upload_id = u.id)
             OR EXISTS (SELECT 1 FROM app.difference_proof f WHERE f.upload_id = u.id) AS attached
    FROM app.upload u WHERE u.id = ANY (${[...ids]})
  `;
  const attachable = rows.filter(
    ({ uploader_id: uploaderId, purpose, status, attached }) =>
      decide(request.authenticated?.actor ?? GUEST, { action: "proof.own", uploaderId, purpose }, now).allowed &&
      status !== "discarded" &&
      !attached,
  );
  if (attachable.length !== ids.length) return { refusal: "NOT_FOUND", facts: NAMED };
  return attachable.every(({ status }) => status === "ready")
    ? undefined
    : { refusal: "MEDIA_NOT_READY", facts: NAMED };
}

/** Attaches `ids` to the case, after its proofs, with the note at `eventPosition` that says what they show. */
export async function attachProofs(
  tx: Tx,
  caseId: string,
  ids: readonly string[],
  { eventPosition, operatorId }: { readonly eventPosition: number; readonly operatorId: string },
  now: ServerNow,
): Promise<void> {
  const [last] = await tx<{ position: number }[]>`
    SELECT COALESCE(MAX(position), 0)::int4 AS position FROM app.support_case_proof WHERE case_id = ${caseId}
  `;
  const first = (last?.position ?? 0) + 1;
  for (const [index, id] of ids.entries()) {
    await tx`
      INSERT INTO app.support_case_proof (upload_id, case_id, position, event_position, operator_id, attached_at)
      VALUES (${id}, ${caseId}, ${first + index}, ${eventPosition}, ${operatorId}, ${pgInstant(now.epochMicroseconds)})
    `;
  }
}

/** The same for a difference, with the step `eventSeq` of its history that holds the note. */
export async function attachDifferenceProofs(
  tx: Tx,
  differenceId: string,
  ids: readonly string[],
  { eventSeq, operatorId }: { readonly eventSeq: string; readonly operatorId: string },
  now: ServerNow,
): Promise<void> {
  const [last] = await tx<{ position: number }[]>`
    SELECT COALESCE(MAX(position), 0)::int4 AS position FROM app.difference_proof WHERE difference_id = ${differenceId}
  `;
  const first = (last?.position ?? 0) + 1;
  for (const [index, id] of ids.entries()) {
    await tx`
      INSERT INTO app.difference_proof (upload_id, difference_id, position, event_seq, operator_id, attached_at)
      VALUES (${id}, ${differenceId}, ${first + index}, ${eventSeq}, ${operatorId}, ${pgInstant(now.epochMicroseconds)})
    `;
  }
}

/** The case's proofs, the oldest first (the contract's StudioProof): their URLs are signed after the commit (`signProofs`). */
export const proofsOf = (tx: Tx, caseId: string) =>
  proofsKept(tx, tx`app.support_case_proof p WHERE p.case_id = ${caseId}`);
/** A difference's, the same way. */
export const differenceProofsOf = (tx: Tx, differenceId: string) =>
  proofsKept(tx, tx`app.difference_proof p WHERE p.difference_id = ${differenceId}`);
async function proofsKept(tx: Tx, which: PendingQuery<Row[]>): Promise<Record<string, unknown>[]> {
  const rows = await tx<{ id: string; content_type: string; at_us: string; by: string; name: string | null }[]>`
    SELECT p.upload_id AS id, u.content_type, (EXTRACT(EPOCH FROM p.attached_at) * 1000000)::int8::text AS at_us,
           p.operator_id AS by, o.display_name AS name
    FROM (SELECT p.* FROM ${which}) p
    JOIN app.upload u ON u.id = p.upload_id
    JOIN app.app_user o ON o.id = p.operator_id
    ORDER BY p.position
  `;
  return rows.map((row) => ({
    id: row.id,
    content_type: row.content_type,
    added_at: contractInstant(fromMicros(row.at_us) ?? 0n),
    by: operatorOf(row.by, row.name),
  }));
}

/** Whether the caller opens a proof's file (`proof.read`): support reads only that it's there. */
export const opensProofs = (request: FastifyRequest, now: ServerNow): boolean =>
  decide(request.authenticated?.actor ?? GUEST, { action: "proof.read" }, now).allowed;

/**
 * Signs each proof's read URL, an hour long, with no lock held (T14, T24): a photo to be looked at, a PDF saved and never
 * shown in a page, since it's kept byte for byte (FQ37). `now` was read before.
 */
export async function signProofs(
  deps: Pick<Deps, "storage">,
  proofs: readonly Record<string, unknown>[],
  now: ServerNow,
): Promise<void> {
  const files = proofs.map((proof) => ({ proof, id: String(proof["id"]), type: String(proof["content_type"]) }));
  const signed = await deps.storage.signReads(
    PRIVATE_BUCKET.id,
    files.map(({ id }) => checkedPath(id)),
    PHOTO_URL_SECONDS,
  );
  const expires = contractInstant(now.epochMicroseconds + BigInt(PHOTO_URL_SECONDS - URL_MARGIN_SECONDS) * 1_000_000n);
  for (const { proof, id, type } of files) {
    const url = signed.get(checkedPath(id));
    if (url === undefined) throw new Error("studio-proofs: a proof's read URL wasn't signed");
    proof["url"] = type === "application/pdf" ? asAttachment(url, attachmentName(id, type)) : url;
    proof["url_expires_at"] = expires;
  }
}
