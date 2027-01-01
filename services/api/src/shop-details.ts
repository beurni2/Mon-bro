// A shop's own details on a product (the contract's createShopRecording, getShopRecordingUpload, getShopRecording and
// reportShopDetails; M07, B09, B11; ADR-092; T6 to T9, T14, T15, T24, T52, T54; docs/plans/stage-6-shop-details.md): the
// recording on its way, heard when it's pressed, and what a shop says reported to Studio. The product's page saves them
// (./branch-product-page.ts), and the lists show them, with a recording's length alone (./product-details.ts).
//
// A recording is an upload like a shop's photo (./uploads.ts): put by its uploader at one signed address, checked by the
// worker (./upload-check.ts), which keeps its sound and nothing else, then removed after a day unless a product took it
// (./upload-retention.ts; FQ40). It's never a public file: each press asks here, the authorization module says whether
// this reader still reads these details (./authz/shop-details.ts), and the address works for ten minutes at most.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { authenticate } from "./auth/sessions.ts";
import { GUEST } from "./authz/actor.ts";
import { atOneTime } from "./authz/prices.ts";
import { detailsFacts, mayHearDetails, mayReportDetails, priceSaidSince } from "./authz/shop-details.ts";
import { mayAt } from "./branch-products.ts";
import {
  idempotencyKey,
  outbox,
  requestHash,
  runCommand,
  runPrepared,
  type Outcome,
  type Prepared,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { secondsOf } from "./product-details.ts";
import { allowed, type Refused } from "./pro.ts";
import { send } from "./respond.ts";
import { PRIVATE_BUCKET } from "./storage/buckets.ts";
import { accountTurn } from "./threads.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import {
  checkedPath,
  issue,
  issuedAgain,
  lockUploader,
  roomForUpload,
  sendTicket,
  uploadAt,
  type Ticket,
} from "./uploads.ts";

type Tx = postgres.TransactionSql;

const NOT_FOUND: Refused = { refusal: "NOT_FOUND" };

function callerId(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "person" ? actor.userId : "";
}

// ---- A recording on its way.

/**
 * Where to put a recording for a product the branch sells (createShopRecording), for whoever may list one there: a
 * prepared command, as `createUpload`, within the account's same room: the receipt keeps the recording's id, never the
 * address, and a replay signs a new one until the file arrives.
 */
export async function createShopRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as { content_type: "audio/mp4"; byte_size: number };
  const may = (tx: Tx) => mayAt(deps, tx, request, branchId, "catalog.register");
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the branch learns nothing from the header (T7).
    const who = await deps.sql.begin(may);
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "createShopRecording",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: Tx) => {
      const who = await may(tx);
      return "refusal" in who ? who : undefined;
    },
  };
  const result = await runPrepared<Ticket>(
    deps,
    receipt,
    async (tx): Promise<Prepared<Ticket>> => {
      await lockUploader(tx, receipt.callerId);
      const who = await may(tx);
      if ("refusal" in who) return who;
      const full = await roomForUpload(tx, who.person.userId, who.now);
      if (full) return full;
      return issue(tx, who.person.userId, who.merchantId, { ...body, purpose: "product_voice" }, who.now, branchId);
    },
    (tx, kept) => issuedAgain(deps, tx, kept, receipt.callerId),
  );
  if ("refusal" in result) return problem(reply, result.refusal, result.facts);
  return sendTicket(deps, reply, result.value, "self", "ShopRecordingTicket");
}

/** Why a recording is refused, as the contract says it: a file that can't be read isn't what was asked for. */
const rejectionOf = (kind: string) => (kind === "size" || kind === "length" ? kind : "type");

/**
 * A recording's state, for whoever sent it, while they may still list a product at that branch (getShopRecordingUpload):
 * whether it's ready, and its length, never an address (T14). Anyone else's, another branch's, any other upload and one
 * removed since, NOT_FOUND (T7).
 */
export async function getShopRecordingUpload(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, recording_id: recordingId } = request.params as {
    branch_id: string;
    recording_id: string;
  };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAt(deps, tx, request, branchId, "catalog.register", false);
    // The branch's staff who list no product send no recording, so none is theirs to read.
    if ("refusal" in who) return who.refusal === "FORBIDDEN" ? NOT_FOUND : who;
    const row = await uploadAt(tx, recordingId);
    if (row?.branch_id !== branchId || row.uploader_id !== who.person.userId || row.status === "discarded") {
      return NOT_FOUND;
    }
    const ready = fromMicros(row.ready_us);
    return {
      recording: {
        id: recordingId,
        status: row.status,
        ...(row.rejection === null ? {} : { rejection: rejectionOf(row.rejection) }),
        ...(row.sound_ms === null ? {} : { seconds: secondsOf(row.sound_ms) }),
        created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
        ...(ready === null ? {} : { ready_at: contractInstant(ready) }),
        server_time: contractInstant(who.now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "ShopRecordingUpload", answer.recording);
}

// ---- Hearing one.

/** How long a recording's address works: ten minutes, for a sound of 30 seconds heard again (ADR-092; T14). */
export const RECORDING_URL_SECONDS = 600;
/** Taken off the answer's `url_expires_at`, for the clocks between the database and Storage. */
export const RECORDING_URL_MARGIN_SECONDS = 30;

/** Signs a recording's address for one reader, with no lock held (T24), and answers it (the contract's ShopRecordingLink). */
export async function sendRecording(
  deps: Pick<Deps, "storage">,
  reply: FastifyReply,
  audience: "everyone" | "studio",
  sound: { readonly uploadId: string; readonly ms: number },
  now: ServerNow,
): Promise<FastifyReply> {
  const path = checkedPath(sound.uploadId);
  const url = (await deps.storage.signReads(PRIVATE_BUCKET.id, [path], RECORDING_URL_SECONDS)).get(path);
  if (url === undefined) throw new Error("shop-details: a recording's read URL wasn't signed");
  const life = BigInt(RECORDING_URL_SECONDS - RECORDING_URL_MARGIN_SECONDS) * 1_000_000n;
  return send(reply, 200, audience, "ShopRecordingLink", {
    url,
    url_expires_at: contractInstant(now.epochMicroseconds + life),
    seconds: secondsOf(sound.ms),
    server_time: contractInstant(now.epochMicroseconds),
  });
}

/**
 * The address of the recording in a shop's details, for whoever an answer gives those details now (getShopRecording;
 * ./authz/shop-details.ts `mayHearDetails`). Without a token the reader is a guest; one that isn't live any more answers
 * UNAUTHENTICATED, for a guest reads less than they did. To anyone else, and for details without a recording,
 * NOT_FOUND, exactly as for details nobody made (T7).
 */
export async function getShopRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { details_id: detailsId } = request.params as { details_id: string };
  const token = request.headers.authorization;
  const session = token === undefined ? null : await authenticate(deps, token);
  if (token !== undefined && session === null) return problem(reply, "UNAUTHENTICATED");
  const { answer, now } = await deps.sql.begin(async (tx) =>
    // A price the shop confirms again as this is read never stopped counting.
    atOneTime(deps.clock, tx, await deps.clock.sample(tx), async (at) => {
      const details = await detailsFacts(tx, detailsId);
      if (details?.sound == null) return { sound: null, ahead: false };
      if (await mayHearDetails(tx, session?.actor ?? GUEST, details, at)) return { sound: details.sound, ahead: false };
      return { sound: null, ahead: await priceSaidSince(tx, details, at) };
    }),
  );
  if (answer.sound === null) return problem(reply, "NOT_FOUND");
  return sendRecording(deps, reply, "everyone", answer.sound, now);
}

// ---- Reporting one.

/** The version of what's reported, in its events: details are never rewritten. */
const DETAILS_VERSION = 1;

/**
 * Reports a shop's details to Studio, the note and the recording together (reportShopDetails; spec §19; S04), for a
 * signed-in account: the account's turn at the limit first, then one command (T54). Which ones may be reported, and by
 * whom, is the authorization module's (`mayReportDetails`): staff of the shop FORBIDDEN, any set the caller has no
 * business with NOT_FOUND (T7). The details are held, so an account's second report, or Studio's decision, waits; the
 * account's report Studio hasn't decided yet answers again, else a new one, with `product_details.reported`, ids alone
 * (T46). A retry with the key answers the report it made, whatever Studio did since. The shop isn't told who reported.
 */
export async function reportShopDetails(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { details_id: detailsId } = request.params as { details_id: string };
  const body = request.body as { reason: string; note?: string };
  const may = async (tx: Tx, hold: boolean) => {
    if (hold) await tx`SELECT 1 FROM app.product_details WHERE id = ${detailsId} FOR NO KEY UPDATE`;
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    const details = await detailsFacts(tx, detailsId);
    const reports = details === undefined ? "no" : await mayReportDetails(tx, who.person, details, who.now);
    if (reports === "no") return NOT_FOUND;
    return reports === "own" ? ({ refusal: "FORBIDDEN" } satisfies Refused) : who;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const found = await deps.sql.begin((tx) => may(tx, false));
    if ("refusal" in found) return problem(reply, found.refusal, "facts" in found ? found.facts : undefined);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerId(request),
    operationId: "reportShopDetails",
    key,
    hash: requestHash(request.method, request.url, body),
    // The report is the caller's own, and its answer says nothing of the details: whoever reported these reads it again,
    // whatever became of them. For any others the policy answers first, so a key sent again elsewhere tells nothing (T7).
    mayReplay: async (tx: Tx) => {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in who) return who;
      const [reported] = await tx`
        SELECT 1 FROM app.product_details_report
        WHERE details_id = ${detailsId} AND user_id = ${who.person.userId}
        LIMIT 1
      `;
      if (reported !== undefined) return undefined;
      const found = await may(tx, false);
      return "refusal" in found ? found : undefined;
    },
  };
  const turn = await accountTurn(deps, request, receipt, "details_reports");
  if (turn) return problem(reply, turn.refusal, turn.facts);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const who = await may(tx, true);
    if ("refusal" in who) return who;
    const [open] = await tx<{ id: string; received_us: string }[]>`
      SELECT id, (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS received_us
      FROM app.product_details_report
      WHERE details_id = ${detailsId} AND user_id = ${who.person.userId} AND decided_at IS NULL
    `;
    let report = open === undefined ? undefined : { id: open.id, receivedUs: BigInt(open.received_us) };
    if (report === undefined) {
      const id = newId("drp");
      await tx`
        INSERT INTO app.product_details_report (id, details_id, user_id, reason, note, created_at)
        VALUES (${id}, ${detailsId}, ${who.person.userId}, ${body.reason}, ${body.note ?? null},
                ${pgInstant(who.now.epochMicroseconds)})
      `;
      await outbox(tx, {
        type: "product_details.reported",
        aggregateType: "product_details",
        aggregateId: detailsId,
        aggregateVersion: DETAILS_VERSION,
        requestId: request.id,
        now: who.now,
        payload: { report_id: id, details_id: detailsId },
      });
      report = { id, receivedUs: who.now.epochMicroseconds };
    }
    return {
      ok: {
        status: 201,
        audience: "self",
        schema: "ReportReceipt",
        value: { id: report.id, received_at: contractInstant(report.receivedUs) },
        now: who.now,
      },
    };
  });
}
