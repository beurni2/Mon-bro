// Cloud voice for Trouve-moi ça (the contract's getVoiceConsent, recordVoiceConsent, withdrawVoiceConsent,
// createIntentGuidanceRecording and transcribeIntentGuidanceRecording; B05, B29; ai §11.1, §11.2, §15.3,
// §16.1; FQ60, FQ96, FQ98; ADR-049, ADR-060, ADR-061, ADR-064; T1, T6, T7, T13 to T15, T24, T54, T55, T68
// to T70; db/migrations/0041; docs/plans/stage-2a-voice.md). The account's consent is its own (`app.call`);
// a recording is its session's owner's alone, asked about before anything else, so anyone else reads it as
// missing (T7): the buyer's (`guidance.own`, through ./intent-guidance.ts `buyerPolicy`), and since slice 5
// a shop's Mes produits session's maker's (`guidance.branch`, through ./product-guidance.ts; a `VoicePlace`
// names the mode, the operation and the policy). A recording's object lives in
// the private bucket at `voice/<id>` only while it's processed: put by its owner at the URL the API signed
// after its commit (T15, T24), read by the API with no transaction open, sent to the speech adapter alone
// (T68), and removed once its transcription ends, whatever the outcome (ADR-060); the sweep
// (./voice-sweep.ts) removes any other within 24 hours of its first URL. The transcript goes back to its
// owner alone and becomes words only when they send it as a message (T70).

import type { ErrorCodeName } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem, type ErrorFacts } from "./answers.ts";
import { recordUsage, type Usage, type UsageOutcome } from "./ai/budget.ts";
import { heardText, SpeechFailure, transcribeWithin } from "./ai/speech.ts";
import { project } from "./authz/projections.ts";
import {
  idempotencyKey,
  lockSwitches,
  preparedWithin,
  requestHash,
  runCommand,
  runPrepared,
  sendAnswered,
  storedReceipt,
  type Answered,
  type Outcome,
  type Prepared,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { callerId, sessionRows, statusAt, turnAt, type SessionPolicy, type SessionRow } from "./guidance-messages.ts";
import { buyerPolicy } from "./intent-guidance.ts";
import { ENDED } from "./ai/sessions.ts";
import type { AiMode } from "./ai/models.ts";
import { mp4LengthMs } from "./media/mp4.ts";
import { allowed } from "./pro.ts";
import { send } from "./respond.ts";
import { PRIVATE_BUCKET, PRIVATE_CACHE_CONTROL } from "./storage/buckets.ts";
import { StorageFault } from "./storage/supabase.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";
import { URL_LIFE_US } from "./uploads.ts";

/**
 * The disclosure in force (FQ96): the app shows its words by this number, from its own strings. A new
 * disclosure is a PR the founder approves with its words; consents given for an older one stop being
 * current, and the app asks again before a recording.
 */
export const DISCLOSURE_VERSION = 1;
/** The one type a recording is (the contract's VoiceRecordingCreate; ADR-049). */
export const RECORDING_TYPE = "audio/mp4";
/** A recording's longest (FQ60) and largest, as the contract says. */
export const MOST_RECORDING_MS = 30_000;
export const MOST_RECORDING_BYTES = 1_000_000;
/** The longest a recording's row keeps (0041's `integer`): a longer one is kept as this, still too long. */
const MOST_KEPT_MS = 2_147_483_647;
/** How long a transcription leases the account's one model call (FQ98): Storage's read, the call, room to spare. */
const LEASE_US = 60n * 1_000_000n;
/**
 * How long after its first URL a recording still pending gets a fresh one: every URL then ends before
 * the sweep's 23 hours (./voice-sweep.ts EXPIRE_US), so none outlives the day (T70).
 */
export const REISSUE_US = 20n * 3_600_000_000n;

/** A recording's object, in the private bucket: from its id alone. */
export const recordingPath = (recordingId: string) => `voice/${recordingId}`;

// ---- The consent.

interface ConsentRow {
  readonly given_version: number;
  readonly given_us: string;
  readonly withdrawn_us: string | null;
}

/** The account's consent row, if it has one, locked as `lock` says. */
async function consentRow(
  tx: postgres.TransactionSql,
  userId: string,
  lock: "share" | "update" | null,
): Promise<ConsentRow | undefined> {
  const [row] = await tx<ConsentRow[]>`
    SELECT given_version,
           (EXTRACT(EPOCH FROM given_at) * 1000000)::int8::text AS given_us,
           (EXTRACT(EPOCH FROM withdrawn_at) * 1000000)::int8::text AS withdrawn_us
    FROM app.voice_consent WHERE user_id = ${userId}
    ${lock === "update" ? tx`FOR UPDATE` : lock === "share" ? tx`FOR SHARE` : tx``}`;
  return row;
}

/** Whether a consent is given, and for the disclosure in force. */
export const isCurrent = (row: ConsentRow | undefined): boolean =>
  row !== undefined && row.withdrawn_us === null && row.given_version === DISCLOSURE_VERSION;

/** The contract's VoiceConsent. */
function consentOf(row: ConsentRow | undefined, now: ServerNow): Record<string, unknown> {
  const serverTime = contractInstant(now.epochMicroseconds);
  if (row === undefined) {
    return { state: "none", disclosure_version: DISCLOSURE_VERSION, current: false, server_time: serverTime };
  }
  const withdrawn = row.withdrawn_us !== null;
  return {
    state: withdrawn ? "withdrawn" : "given",
    disclosure_version: DISCLOSURE_VERSION,
    given_version: row.given_version,
    current: isCurrent(row),
    given_at: contractInstant(BigInt(row.given_us)),
    ...(row.withdrawn_us === null ? {} : { withdrawn_at: contractInstant(BigInt(row.withdrawn_us)) }),
    server_time: serverTime,
  };
}

const consentAnswer = (row: ConsentRow | undefined, now: ServerNow): Outcome => ({
  ok: { status: 201, audience: "self", schema: "VoiceConsent", value: consentOf(row, now), now },
});

/** The account's consent, for itself (getVoiceConsent; B05 / Consentement, B29 / Transcription vocale). */
export async function getVoiceConsent(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    return { value: consentOf(await consentRow(tx, who.person.userId, null), who.now) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  return send(reply, 200, "self", "VoiceConsent", answer.value);
}

/** A consent command's receipt: the caller's own, signed in to the app, replays it. */
function consentReceipt(deps: Deps, request: FastifyRequest, operationId: string, key: string): Receipt {
  return {
    callerId: callerId(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: async (tx) => {
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      return "refusal" in who ? who : undefined;
    },
  };
}

/** The policy, then a key: a caller who isn't signed in to the app learns nothing from the header (T7). */
async function keyed(
  deps: Deps,
  request: FastifyRequest,
): Promise<{ readonly key: string } | { readonly refusal: ErrorCodeName; readonly facts?: ErrorFacts }> {
  const who = await deps.sql.begin((tx) => allowed(deps, tx, request, { action: "app.call" }, false));
  if ("refusal" in who) return who;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  return key === undefined ? { refusal: "INVALID_REQUEST", facts: { param: "Idempotency-Key" } } : { key };
}

/**
 * The account's consent (recordVoiceConsent; B05 / Consentement), under its key: for the disclosure in
 * force alone (STATE_CONFLICT otherwise); given again for it, the consent as it stands; after a withdrawal
 * or for an older disclosure, given anew. The consent's row is locked, then the clock (T1; ADR-064).
 */
export async function recordVoiceConsent(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { readonly disclosure_version: number };
  const asked = await keyed(deps, request);
  if ("refusal" in asked) return problem(reply, asked.refusal, asked.facts);
  const receipt = consentReceipt(deps, request, "recordVoiceConsent", asked.key);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const row = await consentRow(tx, receipt.callerId, "update");
    const who = await allowed(deps, tx, request, { action: "app.call" }, false);
    if ("refusal" in who) return who;
    if (body.disclosure_version !== DISCLOSURE_VERSION) return { refusal: "STATE_CONFLICT" };
    if (isCurrent(row)) return consentAnswer(row, who.now);
    const at = pgInstant(who.now.epochMicroseconds);
    if (row === undefined) {
      const made = await tx`
        INSERT INTO app.voice_consent (user_id, given_version, given_at, withdrawn_at, updated_at)
        VALUES (${who.person.userId}, ${DISCLOSURE_VERSION}, ${at}, NULL, ${at})
        ON CONFLICT (user_id) DO NOTHING
        RETURNING 1`;
      // Another first consent of the account's committed meanwhile: the app reads the consent again.
      if (made.length === 0) return { refusal: "STATE_CONFLICT" };
    } else {
      await tx`
        UPDATE app.voice_consent
        SET given_version = ${DISCLOSURE_VERSION}, given_at = ${at}, withdrawn_at = NULL, updated_at = ${at}
        WHERE user_id = ${who.person.userId}`;
    }
    return consentAnswer(await consentRow(tx, who.person.userId, null), who.now);
  });
}

/**
 * The account's withdrawal (withdrawVoiceConsent; B29 / Transcription vocale), under its key: with no
 * consent, or one withdrawn, the consent as it is. Otherwise withdrawn, and every recording of the account's
 * not yet transcribed `failed` (`withdrawn`) under its lock, after the consent's (ADR-064); once that
 * commits, their objects removed (ADR-060). Transcripts already made stay: nothing sent is recalled (FQ96).
 */
export async function withdrawVoiceConsent(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const asked = await keyed(deps, request);
  if ("refusal" in asked) return problem(reply, asked.refusal, asked.facts);
  const receipt = consentReceipt(deps, request, "withdrawVoiceConsent", asked.key);
  let ended: string[] = [];
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const row = await consentRow(tx, receipt.callerId, "update");
      const recordings = await tx<{ id: string }[]>`
        SELECT id FROM app.voice_recording
        WHERE user_id = ${receipt.callerId} AND state IN ('pending', 'transcribing')
        ORDER BY id COLLATE "C" FOR UPDATE`;
      const who = await allowed(deps, tx, request, { action: "app.call" }, false);
      if ("refusal" in who) return who;
      if (row === undefined || row.withdrawn_us !== null) return consentAnswer(row, who.now);
      const at = pgInstant(who.now.epochMicroseconds);
      await tx`
        UPDATE app.voice_consent SET withdrawn_at = ${at}, updated_at = ${at} WHERE user_id = ${who.person.userId}`;
      ended = recordings.map((recording) => recording.id);
      if (ended.length > 0) {
        await tx`
          UPDATE app.voice_recording
          SET state = 'failed', failure = 'withdrawn', ended_at = ${at}, updated_at = ${at}
          WHERE id = ANY (${ended}::text[])`;
      }
      return consentAnswer(await consentRow(tx, who.person.userId, null), who.now);
    },
    async (answer) => {
      await removeObjects(deps, ended);
      return answer;
    },
  );
}

// ---- The recordings.

interface RecordingRow {
  readonly id: string;
  readonly user_id: string;
  readonly session_id: string;
  readonly byte_size: number;
  readonly state: "pending" | "transcribing" | "transcribed" | "failed";
  readonly failure: Failure | null;
  readonly transcribe_key: string | null;
  readonly transcript: string | null;
  readonly created_us: string;
}

/** Why a recording failed (0041's closed list). */
export type Failure = "type" | "size" | "too_long" | "unclear" | "unavailable" | "withdrawn" | "ended" | "expired";

/** The answer a failed recording gives, to any key (docs/plans/stage-2a-voice.md section 4). */
const FAILED: Readonly<Record<Failure, ErrorCodeName>> = {
  type: "AUDIO_UNCLEAR",
  size: "AUDIO_UNCLEAR",
  unclear: "AUDIO_UNCLEAR",
  too_long: "AUDIO_TOO_LONG",
  unavailable: "AI_UNAVAILABLE",
  withdrawn: "VOICE_CONSENT_REQUIRED",
  ended: "STATE_CONFLICT",
  expired: "STATE_CONFLICT",
};

/** A recording by its id, locked or not; with `of`, only that session's buyer's in that session, so no other is locked (T7). */
function recordingRows(
  tx: postgres.TransactionSql,
  recordingId: string,
  lock: boolean,
  of?: { readonly sessionId: string; readonly userId: string },
) {
  return tx<RecordingRow[]>`
    SELECT id, user_id, session_id, byte_size, state, failure, transcribe_key, transcript,
           (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us
    FROM app.voice_recording
    WHERE id = ${recordingId} ${of === undefined ? tx`` : tx`AND session_id = ${of.sessionId} AND user_id = ${of.userId}`}
    ${lock ? tx`FOR UPDATE` : tx``}`;
}

/** Whether the voice workflow may run now: `ai_voice` on and the month's inference not stopped (T69). */
export async function voiceOn(tx: postgres.TransactionSql, now: ServerNow): Promise<boolean> {
  const [state] = await tx<{ on: boolean }[]>`
    SELECT app.ai_available('ai_voice', ${pgInstant(now.epochMicroseconds)}) AS on`;
  return state?.on === true;
}

/**
 * SESSION_EXPIRED past its expiry; STATE_CONFLICT once ended, or with no message left to send a transcript
 * as (a recording then could only be charged, never used); else nothing.
 */
function sessionShut(row: SessionRow, now: ServerNow): Refusing {
  const status = statusAt(row, now);
  if (status === "expired") return { refusal: "SESSION_EXPIRED" };
  return (ENDED as readonly string[]).includes(status) || row.messages_left === 0
    ? { refusal: "STATE_CONFLICT" }
    : undefined;
}

/**
 * Removes `ids`' objects, with no transaction open (T24), then records `removed_at` under their locks as
 * the server's time before the removal, so it's never later than the removal (the sweep's late-upload rule
 * reads it: ./voice-sweep.ts), nor earlier than one already recorded. Storage failing leaves them to the
 * sweep, and the answer goes out all the same.
 */
export async function removeObjects(deps: Pick<Deps, "sql" | "clock" | "storage">, ids: readonly string[]) {
  if (ids.length === 0) return;
  const before = await deps.sql.begin((tx) => deps.clock.sample(tx));
  try {
    await deps.storage.remove(PRIVATE_BUCKET.id, ids.map(recordingPath));
  } catch (error) {
    if (error instanceof StorageFault) return;
    throw error;
  }
  await deps.sql.begin(async (tx) => {
    await tx`SELECT id FROM app.voice_recording WHERE id = ANY (${[...ids]}::text[]) ORDER BY id COLLATE "C" FOR UPDATE`;
    await keepRemoved(tx, ids, pgInstant(before.epochMicroseconds));
  });
}

/** `removed_at` for ended recordings: `at`, or the later removal already recorded (0041 never takes it back). */
export async function keepRemoved(tx: postgres.TransactionSql, ids: readonly string[], at: string): Promise<void> {
  await tx`
    UPDATE app.voice_recording
    SET removed_at = GREATEST(removed_at, ${at}::timestamptz), updated_at = GREATEST(updated_at, ${at}::timestamptz)
    WHERE id = ANY (${[...ids]}::text[]) AND ended_at IS NOT NULL`;
}

interface Ticket {
  readonly recordingId: string;
  readonly expiresUs: bigint;
  readonly now: ServerNow;
}

/**
 * Where a recording's command runs: its session's mode (its usage rows'), the operation, the session, and
 * the policy on it for this request, on that mode's route (T7, T66).
 */
export interface VoicePlace {
  readonly mode: AiMode;
  readonly operationId: string;
  readonly sessionId: string;
  readonly policy: SessionPolicy;
}

/** The buyer's place: their own session, on Trouve-moi ça's routes (`guidance.own`). */
function buyerPlace(deps: Deps, request: FastifyRequest, operationId: string): VoicePlace {
  const { guidance_id: sessionId } = request.params as { guidance_id: string };
  return {
    mode: "individual_search",
    operationId,
    sessionId,
    policy: buyerPolicy(deps, request, sessionId),
  };
}

/** The receipt of a session's voice command: its owner, while they may read the session, replays it. */
function sessionReceipt(request: FastifyRequest, place: VoicePlace, key: string): Receipt {
  return {
    callerId: callerId(request),
    operationId: place.operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: (tx) => place.policy.first(tx),
  };
}

/** A recording's signed upload URL, for the buyer's session (createIntentGuidanceRecording; B05 / Enregistrement). */
export async function createIntentGuidanceRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  return createRecording(deps, request, reply, buyerPlace(deps, request, "createIntentGuidanceRecording"));
}

/**
 * A recording's signed upload URL, for its session's owner (B05 / Enregistrement; M07 / Enregistrement):
 * the policy on the session first (T7); the account's turn at `voice_recordings`; then the
 * switches' shared lock, the session, the consent, the clock (T1; ADR-064); SESSION_EXPIRED, STATE_CONFLICT,
 * AI_UNAVAILABLE, VOICE_CONSENT_REQUIRED and AUDIO_TOO_LONG, in that order, with nothing issued; then the
 * recording, `pending`, its id kept by the receipt, never the URL, which Storage signs after the commit (T24).
 */
export async function createRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  place: VoicePlace,
): Promise<FastifyReply> {
  const sessionId = place.sessionId;
  const body = request.body as { readonly byte_size: number; readonly duration_ms: number };
  const policy = await deps.sql.begin((tx) => place.policy.first(tx));
  if (policy) return problem(reply, policy.refusal, policy.facts);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = sessionReceipt(request, place, key);
  const turn = await turnAt(deps, receipt.callerId, ["voice_recordings"], receipt);
  if (turn) return problem(reply, turn.refusal, turn.facts);
  const result = await runPrepared<Ticket>(
    deps,
    receipt,
    async (tx): Promise<Prepared<Ticket>> => {
      const refused = await place.policy.first(tx);
      if (refused) return refused;
      await lockSwitches(tx, "shared");
      const [row] = await sessionRows(tx, sessionId, true);
      if (row === undefined) return { refusal: "NOT_FOUND" };
      const consent = await consentRow(tx, row.user_id, "share");
      const who = await place.policy.locked(tx);
      if ("refusal" in who) return who;
      const now = who.now;
      const shut = sessionShut(row, now);
      if (shut) return shut;
      if (!(await voiceOn(tx, now))) return { refusal: "AI_UNAVAILABLE" };
      if (!isCurrent(consent)) return { refusal: "VOICE_CONSENT_REQUIRED" };
      if (body.duration_ms > MOST_RECORDING_MS) return { refusal: "AUDIO_TOO_LONG" };
      const recordingId = newId("rec");
      const at = pgInstant(now.epochMicroseconds);
      const expiresUs = now.epochMicroseconds + URL_LIFE_US;
      await tx`
        INSERT INTO app.voice_recording (id, user_id, session_id, content_type, byte_size, duration_ms, state,
                                         url_expires_at, created_at, updated_at)
        VALUES (${recordingId}, ${row.user_id}, ${row.id}, ${RECORDING_TYPE}, ${body.byte_size}, ${body.duration_ms},
                'pending', ${pgInstant(expiresUs)}, ${at}, ${at})`;
      return {
        prepared: { kept: { recording_id: recordingId }, now, value: { recordingId, expiresUs, now } },
      };
    },
    (tx, kept) => issuedAgain(tx, place, kept),
  );
  if ("refusal" in result) return problem(reply, result.refusal, result.facts);
  return sendTicket(deps, reply, result.value);
}

/**
 * A replay's ticket: everything asked again, then, for a recording still pending and first issued less than
 * REISSUE_US ago, a fresh URL for the same object; otherwise STATE_CONFLICT.
 */
async function issuedAgain(
  tx: postgres.TransactionSql,
  place: VoicePlace,
  kept: Readonly<Record<string, unknown>>,
): Promise<Prepared<Ticket>> {
  const recordingId = typeof kept["recording_id"] === "string" ? kept["recording_id"] : "";
  const [facts] = await recordingRows(tx, recordingId, false);
  if (facts === undefined) throw new Error("voice: a receipt kept a recording that isn't there");
  await lockSwitches(tx, "shared");
  const [row] = await sessionRows(tx, facts.session_id, true);
  if (row === undefined) throw new Error("voice: a recording's session isn't there");
  const consent = await consentRow(tx, row.user_id, "share");
  const [recording] = await recordingRows(tx, recordingId, true);
  const who = await place.policy.locked(tx);
  if ("refusal" in who) return who;
  const now = who.now;
  const shut = sessionShut(row, now);
  if (shut) return shut;
  if (!(await voiceOn(tx, now))) return { refusal: "AI_UNAVAILABLE" };
  if (!isCurrent(consent)) return { refusal: "VOICE_CONSENT_REQUIRED" };
  if (recording?.state !== "pending" || BigInt(recording.created_us) + REISSUE_US <= now.epochMicroseconds) {
    return { refusal: "STATE_CONFLICT" };
  }
  const expiresUs = now.epochMicroseconds + URL_LIFE_US;
  await tx`
    UPDATE app.voice_recording
    SET url_expires_at = ${pgInstant(expiresUs)}, updated_at = ${pgInstant(now.epochMicroseconds)}
    WHERE id = ${recordingId}`;
  return { prepared: { kept: { recording_id: recordingId }, now, value: { recordingId, expiresUs, now } } };
}

/** Signs the ticket's URL after the commit, with no lock held (T24): a file already there is its arrival. */
async function sendTicket(deps: Deps, reply: FastifyReply, ticket: Ticket): Promise<FastifyReply> {
  let url: string;
  try {
    url = await deps.storage.signUpload(PRIVATE_BUCKET.id, recordingPath(ticket.recordingId));
  } catch (error) {
    if (error instanceof StorageFault && error.kind === "exists") return problem(reply, "STATE_CONFLICT");
    throw error;
  }
  return send(reply, 201, "self", "VoiceRecordingTicket", {
    recording_id: ticket.recordingId,
    upload_url: url,
    headers: [
      { name: "Content-Type", value: RECORDING_TYPE },
      { name: "Cache-Control", value: PRIVATE_CACHE_CONTROL },
    ],
    expires_at: contractInstant(ticket.expiresUs),
    server_time: contractInstant(ticket.now.epochMicroseconds),
  });
}

// ---- The transcription.

/** What the lease's transaction took. */
interface Taken {
  readonly row: SessionRow;
  readonly recording: RecordingRow;
  /** The lease's start, which names it (`app.ai_call.started_at`). */
  readonly startedAt: string;
}

/** What the work found, with no transaction open. */
type Heard =
  | { readonly kind: "absent" }
  /** The recording no longer this request's when its file was read: no call made. */
  | { readonly kind: "overtaken" }
  | { readonly kind: "failed"; readonly failure: Failure; readonly audioMs: number | null }
  | { readonly kind: "transcribed"; readonly text: string; readonly audioMs: number };

/** A refusal, as `storedReceipt` and the outcome answer it. */
const refusing = (refusal: ErrorCodeName, facts: ErrorFacts = {}) => ({ answered: { refusal, facts } }) as const;

/** The transcript, for its owner alone (the contract's VoiceTranscript; T70). */
const transcriptAnswer = (recordingId: string, text: string, now: ServerNow): Answered => ({
  status: 201,
  text: JSON.stringify(
    project("self", "VoiceTranscript", {
      recording_id: recordingId,
      text,
      server_time: contractInstant(now.epochMicroseconds),
    }),
  ),
});

/**
 * A replay under the key that transcribed it: read from the recording, since the receipt keeps its id and
 * never the text (T13); once the session ended, or its transcript was cleared, STATE_CONFLICT.
 */
async function replayed(deps: Deps, tx: postgres.TransactionSql, stored: Answered): Promise<Answered> {
  if ("refusal" in stored) return stored;
  const kept = (JSON.parse(stored.text) as { recording_id?: unknown }).recording_id;
  const [recording] = typeof kept === "string" ? await recordingRows(tx, kept, false) : [];
  if (recording === undefined) throw new Error("voice: a receipt kept a recording that isn't there");
  const [row] = await sessionRows(tx, recording.session_id, false);
  const now = await deps.clock.sample(tx);
  if (row === undefined || sessionShut(row, now) || recording.transcript === null) {
    return { refusal: "STATE_CONFLICT", facts: {} };
  }
  return transcriptAnswer(recording.id, recording.transcript, now);
}

/**
 * Step 1 (one transaction): a committed answer under the key replays; the session, the consent and the
 * recording locked in ADR-064's order, then the clock (T1); the session's state, the recording's, the
 * workflow, the consent; then the account's one model call (FQ98) and the recording `transcribing`.
 */
async function leaseRecording(
  deps: Deps,
  place: VoicePlace,
  receipt: Receipt,
  recordingId: string,
): Promise<{ readonly answered: Answered } | Taken> {
  const sessionId = place.sessionId;
  return deps.sql.begin(async (tx) => {
    const stored = await storedReceipt(tx, receipt);
    if (stored !== null) return { answered: await replayed(deps, tx, stored) };
    const refused = await place.policy.first(tx);
    if (refused) return refusing(refused.refusal, refused.facts);
    const [row] = await sessionRows(tx, sessionId, true);
    if (row === undefined) return refusing("NOT_FOUND");
    // The answer may have committed while this waited for the session's lock: replayed then (T54).
    const answered = await storedReceipt(tx, receipt);
    if (answered !== null) return { answered: await replayed(deps, tx, answered) };
    const consent = await consentRow(tx, row.user_id, "share");
    // Another session's recording, or another person's, is neither locked nor found: as a missing one (T7).
    const [recording] = await recordingRows(tx, recordingId, true, { sessionId: row.id, userId: row.user_id });
    const who = await place.policy.locked(tx);
    if ("refusal" in who) return refusing(who.refusal, who.facts);
    const now = who.now;
    const at = pgInstant(now.epochMicroseconds);
    const shut = sessionShut(row, now);
    if (shut) return refusing(shut.refusal);
    if (recording === undefined) return refusing("NOT_FOUND");
    if (recording.state === "transcribed") return refusing("STATE_CONFLICT");
    if (recording.state === "failed" && recording.failure !== null) return refusing(FAILED[recording.failure]);
    if (!(await voiceOn(tx, now))) return refusing("AI_UNAVAILABLE");
    if (!isCurrent(consent)) return refusing("VOICE_CONSENT_REQUIRED");
    await tx`DELETE FROM app.ai_call WHERE user_id = ${row.user_id} AND lease_until <= ${at}`;
    const taken = await tx`
      INSERT INTO app.ai_call (user_id, session_id, idempotency_key, request_sha256, started_at, lease_until,
                               recording_id)
      VALUES (${row.user_id}, ${row.id}, ${receipt.key}, ${receipt.hash}, ${at},
              ${pgInstant(now.epochMicroseconds + LEASE_US)}, ${recording.id})
      ON CONFLICT (user_id) DO NOTHING
      RETURNING 1`;
    if (taken.length === 0) {
      const [held] = await tx<
        { recording_id: string | null; idempotency_key: string; request_sha256: Buffer; left_us: string }[]
      >`
        SELECT recording_id, idempotency_key, request_sha256,
               (EXTRACT(EPOCH FROM lease_until - ${at}::timestamptz) * 1000000)::int8::text AS left_us
        FROM app.ai_call WHERE user_id = ${row.user_id}`;
      if (held === undefined) throw new Error("voice: a lease refused with none held");
      if (held.recording_id === recording.id && held.idempotency_key === receipt.key) {
        return held.request_sha256.equals(receipt.hash) ? refusing("STATE_CONFLICT") : refusing("IDEMPOTENCY_MISMATCH");
      }
      return refusing("RATE_LIMITED", {
        retry_after_seconds: Math.max(1, Math.ceil(Number(held.left_us) / 1_000_000)),
      });
    }
    // A transcription whose lease ran out (a request that died) is taken over under this key.
    await tx`
      UPDATE app.voice_recording
      SET state = 'transcribing', transcribe_key = ${receipt.key}, transcribe_sha256 = ${receipt.hash}, updated_at = ${at}
      WHERE id = ${recording.id}`;
    return { row, recording, startedAt: at };
  });
}

/**
 * Step 2, with no transaction open (T24, T55): the object read, at most MOST_RECORDING_BYTES; its size, its
 * container and its length checked (FQ60; ./media/mp4.ts); the recording read again, so a withdrawal, a
 * discard or the sweep that ended it meanwhile sends nothing to the model (FQ96); then the speech adapter,
 * its usage counted. None there: `absent`.
 */
async function hear(deps: Deps, mode: AiMode, recording: RecordingRow, key: string, usages: Usage[]): Promise<Heard> {
  const read = await deps.storage.read(PRIVATE_BUCKET.id, recordingPath(recording.id), MOST_RECORDING_BYTES);
  if (read.kind === "absent") return { kind: "absent" };
  if (read.kind === "too_large" || read.bytes.length !== recording.byte_size) {
    return { kind: "failed", failure: "size", audioMs: null };
  }
  const audioMs = mp4LengthMs(read.bytes);
  if (audioMs === null) return { kind: "failed", failure: "type", audioMs: null };
  if (audioMs > MOST_RECORDING_MS)
    return { kind: "failed", failure: "too_long", audioMs: Math.min(audioMs, MOST_KEPT_MS) };
  const [still] = await deps.sql`
    SELECT 1 FROM app.voice_recording WHERE id = ${recording.id} AND state = 'transcribing' AND transcribe_key = ${key}`;
  if (still === undefined) return { kind: "overtaken" };
  const used = (latencyMs: number, outcome: UsageOutcome): Usage => ({
    mode,
    model: deps.speech.model,
    versions: null,
    inputTokens: 0,
    outputTokens: 0,
    audioMs,
    latencyMs,
    outcome,
  });
  const started = performance.now();
  let answer: unknown;
  try {
    answer = (await transcribeWithin(deps.speech, { audio: read.bytes, audioMs })).text;
  } catch (error) {
    const outcome = error instanceof SpeechFailure ? error.outcome : "error";
    usages.push(used(Math.round(performance.now() - started), outcome));
    return { kind: "failed", failure: "unavailable", audioMs };
  }
  const text = heardText(answer);
  usages.push(used(Math.round(performance.now() - started), text === null ? "policy_reject" : "ok"));
  return text === null ? { kind: "failed", failure: "unclear", audioMs } : { kind: "transcribed", text, audioMs };
}

/**
 * Steps 3 and 4: in one transaction, the locks again in ADR-064's order and the clock; the recording still
 * the request's (`transcribing` under its key, and no other request's lease on it: one that took it over
 * after this one's lease ran out settles it); its session open; then the outcome, the receipt keeping the
 * recording's id for a transcript; the lease ended and the speech call charged last (ADR-061). Then the
 * object removed (ADR-060). Were the caller refused meanwhile (a shop's staff member whose grant ended
 * during the call: the policy is asked again after the locks; a buyer's `guidance.own` always holds), the
 * recording waits again, as after an error, its file left to a retry or the sweep (./voice-sweep.ts).
 */
async function settle(
  deps: Deps,
  place: VoicePlace,
  receipt: Receipt,
  taken: Taken,
  heard: Exclude<Heard, { kind: "absent" }>,
  usages: Usage[],
): Promise<Answered> {
  const { answered, ours } = await deps.sql.begin(async (tx): Promise<{ answered: Answered; ours: boolean }> => {
    let ours = false;
    const outcome = await (async (): Promise<Answered> => {
      const refused = await place.policy.first(tx);
      const [row] = await sessionRows(tx, taken.row.id, true);
      await consentRow(tx, taken.row.user_id, "share");
      const [recording] = await recordingRows(tx, taken.recording.id, true);
      const [other] = await tx`
        SELECT 1 FROM app.ai_call
        WHERE recording_id = ${taken.recording.id}
          AND NOT (idempotency_key = ${receipt.key} AND started_at = ${taken.startedAt}::timestamptz)
        FOR UPDATE`;
      const who = refused ? refused : await place.policy.locked(tx);
      if ("refusal" in who) {
        if (other === undefined) await waitAgain(deps, tx, receipt, taken.recording.id);
        return { refusal: who.refusal, facts: who.facts ?? {} };
      }
      const now = who.now;
      const at = pgInstant(now.epochMicroseconds);
      if (row === undefined || recording === undefined) throw new Error("voice: a leased recording isn't there");
      if (other !== undefined) return { refusal: "STATE_CONFLICT", facts: {} };
      ours = true;
      if (recording.state !== "transcribing" || recording.transcribe_key !== receipt.key) {
        return { refusal: refusalOf(recording) ?? "STATE_CONFLICT", facts: {} };
      }
      if (heard.kind === "overtaken") throw new Error("voice: a recording read as overtaken is still this request's");
      const failed = async (failure: Failure, audioMs: number | null) => {
        await tx`
          UPDATE app.voice_recording
          SET state = 'failed', failure = ${failure}, audio_ms = ${audioMs}, ended_at = ${at}, updated_at = ${at}
          WHERE id = ${recording.id}`;
      };
      const shut = sessionShut(row, now);
      if (shut) {
        await failed("ended", heard.audioMs);
        return { refusal: shut.refusal, facts: {} };
      }
      if (heard.kind === "failed") {
        await failed(heard.failure, heard.audioMs);
        return { refusal: FAILED[heard.failure], facts: {} };
      }
      const kept = await preparedWithin(tx, receipt, async (sp) => {
        await sp`
          UPDATE app.voice_recording
          SET state = 'transcribed', transcript = ${heard.text}, audio_ms = ${heard.audioMs}, ended_at = ${at},
              updated_at = ${at}
          WHERE id = ${recording.id}`;
        return { prepared: { kept: { recording_id: recording.id }, now, value: null } };
      });
      if ("refusal" in kept) return { refusal: kept.refusal, facts: kept.facts };
      return transcriptAnswer(recording.id, heard.text, now);
    })();
    await tx`
      DELETE FROM app.ai_call WHERE user_id = ${taken.row.user_id} AND started_at = ${taken.startedAt}::timestamptz
        AND recording_id = ${taken.recording.id}`;
    for (const usage of usages) await recordUsage(tx, deps.clock, usage);
    return { answered: outcome, ours };
  });
  usages.length = 0;
  if (ours) await removeObjects(deps, [taken.recording.id]);
  return answered;
}

/** What an ended recording, or one another request took over, answers this one; null while it's this one's or waits. */
function refusalOf(recording: RecordingRow, key?: string): ErrorCodeName | null {
  if (recording.state === "failed" && recording.failure !== null) return FAILED[recording.failure];
  if (recording.state === "transcribed") return "STATE_CONFLICT";
  if (recording.state === "transcribing" && key !== undefined && recording.transcribe_key !== key) {
    return "STATE_CONFLICT";
  }
  return null;
}

/** The recording back to `pending` while it's this request's, so the same key asks again; under its locks. */
async function waitAgain(deps: Deps, tx: postgres.TransactionSql, receipt: Receipt, recordingId: string) {
  const at = pgInstant((await deps.clock.sample(tx)).epochMicroseconds);
  await tx`
    UPDATE app.voice_recording SET state = 'pending', transcribe_key = NULL, transcribe_sha256 = NULL, updated_at = ${at}
    WHERE id = ${recordingId} AND state = 'transcribing' AND transcribe_key = ${receipt.key}`;
}

/**
 * No file yet (MEDIA_NOT_READY), an error, or a recording no longer this request's: the lease ended, the
 * recording back to `pending` while this request still holds it, nothing kept, each call charged
 * (ADR-061); what the recording answers now if it ended or another request holds it, else null, so the
 * same key asks again (the app, every 2 seconds).
 */
async function release(deps: Deps, receipt: Receipt, taken: Taken, usages: Usage[]): Promise<ErrorCodeName | null> {
  const refusal = await deps.sql.begin(async (tx) => {
    await sessionRows(tx, taken.row.id, true);
    await consentRow(tx, taken.row.user_id, "share");
    const [recording] = await recordingRows(tx, taken.recording.id, true);
    const ended = await tx`
      DELETE FROM app.ai_call WHERE user_id = ${taken.row.user_id} AND started_at = ${taken.startedAt}::timestamptz
        AND recording_id = ${taken.recording.id}
      RETURNING 1`;
    if (ended.length > 0) await waitAgain(deps, tx, receipt, taken.recording.id);
    for (const usage of usages) await recordUsage(tx, deps.clock, usage);
    return recording === undefined ? null : refusalOf(recording, receipt.key);
  });
  usages.length = 0;
  return refusal;
}

/** A recording's transcript, for the buyer's session (transcribeIntentGuidanceRecording; B05 / Transcription). */
export async function transcribeIntentGuidanceRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  return transcribeRecording(deps, request, reply, buyerPlace(deps, request, "transcribeIntentGuidanceRecording"));
}

/**
 * A recording's transcript, for its session's owner (B05 / Transcription en cours, Transcription; M07 /
 * Transcription): the policy on the session first (T7), then a key; the lease (step 1), the work
 * with no transaction open (step 2), the outcome (step 3) and the object's removal (step 4).
 * docs/plans/stage-2a-voice.md section 4 says what each failure answers.
 */
export async function transcribeRecording(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
  place: VoicePlace,
): Promise<FastifyReply> {
  const { recording_id: recordingId } = request.params as { recording_id: string };
  const policy = await deps.sql.begin((tx) => place.policy.first(tx));
  if (policy) return problem(reply, policy.refusal, policy.facts);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = sessionReceipt(request, place, key);
  const taken = await leaseRecording(deps, place, receipt, recordingId);
  if ("answered" in taken) return sendAnswered(reply, taken.answered);
  const usages: Usage[] = [];
  try {
    const heard = await hear(deps, place.mode, taken.recording, receipt.key, usages);
    if (heard.kind === "absent" || heard.kind === "overtaken") {
      // A withdrawal, a discard or the sweep that ended it meanwhile answers as it does to any key.
      const refusal = await release(deps, receipt, taken, usages);
      if (refusal !== null) return await problem(reply, refusal);
      return heard.kind === "absent"
        ? await problem(reply, "MEDIA_NOT_READY", { param: "recording_id" })
        : await problem(reply, "STATE_CONFLICT");
    }
    return await sendAnswered(reply, await settle(deps, place, receipt, taken, heard, usages));
  } catch (error) {
    // Whatever failed after the lease: it ends, the recording waits again for its next try, and each call
    // made is charged all the same (ADR-061).
    await release(deps, receipt, taken, usages);
    throw error;
  }
}
