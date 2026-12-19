// B05's voice, through cloud transcription (Stage 2A slice 4; ai §11.1; ADR-049, ADR-060; T14, T15,
// T70; FQ60, FQ96; the contract's `getVoiceConsent`, `recordVoiceConsent`, `withdrawVoiceConsent`,
// `createIntentGuidanceRecording` and `transcribeIntentGuidanceRecording`;
// docs/plans/stage-2a-app-voice.md).
// - The consent is the account's, for both modes, given for one disclosure: the app holds the words
//   of the versions in DISCLOSURES (`disclosureOf`) and holds the microphone for any other, never asking consent to
//   words it can't show (the contract's VoiceConsent). It lives in the query cache's memory only, never in its persisted copy
//   (src/api/cache.ts PERSISTED).
// - A recording goes as an upload does (src/api/uploads.ts): a signed URL for the session's owner,
//   one `PUT` of the exact bytes with exactly the ticket's headers, without the session's token, a
//   cookie or a redirect, then the transcription, which answers the transcript in the same call. The
//   ticket and its URL live only inside `transcribe`, never in the cache, a note on the phone, a log
//   or an error (T15). Each step has its key, made once per recording, so a retry after a lost answer
//   gets a fresh URL for the same recording, or the transcript the server kept, with no second model
//   call (T54). The transcript is the buyer's alone (T70): it goes back to the screen, nowhere else.
import { File } from "expo-file-system";

import type { BuyerKey, ProKey } from "../copy/index.ts";

import { commandHeaders } from "./commands.ts";
import { FailureError, fetched } from "./query.ts";
import type { Send } from "./session.ts";
import { isVoiceConsent, isVoiceTicket, isVoiceTranscript, type VoiceConsentBody } from "./shapes.ts";
import { putToStorage, type Put } from "./uploads.ts";

type Suffix<T> = T extends `voice.${infer K}` ? K : never;
/** A key of the voice's words that both string files hold, `voice.<key>`: in tu in `buyer.json`
 * for B05, in vous in `pro.json` for M07, so the copy lint reads both. */
export type VoiceKey = Suffix<BuyerKey> & Suffix<ProKey>;

/** The disclosures whose words the app holds, by version, each as its paragraphs (strings
 * `voice.consent*`): FQ96's default, version 1. B05 / Consentement and M07 / Consentement draw these
 * and nothing else. */
const DISCLOSURES: Readonly<Partial<Record<number, readonly VoiceKey[]>>> = {
  1: ["consent1Sent", "consent1Purpose", "consent1Deleted", "consent1Provider", "consent1Choice"],
};
/** A disclosure's paragraphs, or none when the app has no words for it. */
export const disclosureOf = (version: number): readonly VoiceKey[] => DISCLOSURES[version] ?? [];
/** The contract's type for a recording: AAC in MPEG-4, as the recorder writes it (ADR-049). */
export const RECORDING_TYPE = "audio/mp4";
/** The contract's limits: 30 seconds (FQ60), 1 MB. */
export const MOST_RECORDING_MS = 30_000;
export const MOST_RECORDING_BYTES = 1_000_000;

/** `GET /v1/me/voice-consent`: the account's consent, with the disclosure in force. */
export const voiceConsentQuery = (send: Send) => () =>
  fetched(send, { method: "GET", path: "/v1/me/voice-consent" }, isVoiceConsent);

/** `POST /v1/me/voice-consent`: consent for the disclosure the app showed, never one echoed back. */
export const giveVoiceConsent = (send: Send, key: string, shown: number) =>
  fetched(
    send,
    {
      method: "POST",
      path: "/v1/me/voice-consent",
      body: { disclosure_version: shown },
      headers: commandHeaders(key),
    },
    isVoiceConsent,
  );

/** `POST /v1/me/voice-consent/withdrawal`: from Moi's preferences (B29 / Transcription vocale). */
export const withdrawVoiceConsent = (send: Send, key: string) =>
  fetched(
    send,
    { method: "POST", path: "/v1/me/voice-consent/withdrawal", headers: commandHeaders(key) },
    isVoiceConsent,
  );

/** Whether the microphone may be offered under this consent: the disclosure in force is one whose
 * words the app holds. */
export const knowsDisclosure = (consent: VoiceConsentBody) => disclosureOf(consent.disclosure_version).length > 0;

/** One recording on the phone, in memory only: where its copy is, its exact size, the recorder's
 * length, and the keys of its two steps, made once when it stopped. */
export type Recording = {
  readonly uri: string;
  readonly size: number;
  readonly durationMs: number;
  readonly uploadKey: string;
  readonly transcribeKey: string;
};

/** How far one recording got, across tries: its id once issued, and whether its bytes reached
 * storage (then its copy is deleted, and a retry only asks for the transcript). */
export type Sent = { recordingId: string | null; stored: boolean };
export const newSent = (): Sent => ({ recordingId: null, stored: false });

/** What the transcription gave, or why there's none; any other refusal, and no answer at all,
 * throw their FailureError, and the screen offers to try again. */
export type Heard =
  | { kind: "transcript"; text: string; recordingId: string }
  /** AUDIO_UNCLEAR: B05 / Parole pas claire. */
  | { kind: "unclear" }
  /** AUDIO_TOO_LONG, or a copy that can't be read as it was recorded: only another recording helps. */
  | { kind: "lost" }
  /** VOICE_CONSENT_REQUIRED: withdrawn since, or a new disclosure. */
  | { kind: "consent" }
  /** AI_UNAVAILABLE: voice switched off or stopped meanwhile (T69). */
  | { kind: "off" }
  /** SESSION_EXPIRED: the guidance starts again from the draft. */
  | { kind: "expired" }
  /** The session ended (completed, discarded or failed), or isn't the buyer's any more. */
  | { kind: "ended" };

export type Deps = {
  put: Put;
  read: (uri: string) => Promise<Uint8Array>;
  wait: (ms: number) => Promise<void>;
  /** The bytes reached storage: the copy on the phone goes now (ADR-060). */
  stored: () => void;
  /** Aborted when the buyer leaves the step (« Annuler », « Écrire plutôt », Back, B05 closed): no
   * further step goes, and an upload on its way stops, so nothing the buyer cancelled is transcribed. */
  cancel: AbortSignal;
};

/** The buyer left the step while it was on its way: nothing more was sent. */
export class Cancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "Cancelled";
  }
}
const goOn = (deps: Deps) => {
  if (deps.cancel.aborted) throw new Cancelled();
};

/** A recording of 30 seconds at about 32 kbit/s weighs about 120 KB: a minute is ample on 3G. */
export const PUT_TIMEOUT_MS = 60_000;
/** MEDIA_NOT_READY while storage confirms the file: asked again every 2 seconds, 5 times. */
const NOT_READY_MS = 2_000;
const NOT_READY_TRIES = 5;

export const defaultDeps = (): Omit<Deps, "stored" | "cancel"> => ({
  put: putToStorage,
  read: (uri) => new File(uri).bytes(),
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
});

const ruleOf = (error: unknown): string | null =>
  error instanceof FailureError && error.failure.kind === "rule" ? error.failure.code : null;

/** A refusal that says what became of the recording, or null for one to throw. */
function heardOf(error: unknown): Heard | null {
  switch (ruleOf(error)) {
    case "AUDIO_UNCLEAR":
      return { kind: "unclear" };
    case "AUDIO_TOO_LONG":
      return { kind: "lost" };
    case "VOICE_CONSENT_REQUIRED":
      return { kind: "consent" };
    case "AI_UNAVAILABLE":
      return { kind: "off" };
    case "SESSION_EXPIRED":
      return { kind: "expired" };
    default:
      break;
  }
  if (!(error instanceof FailureError)) return null;
  const kind = error.failure.kind;
  return kind === "stateConflict" || kind === "missing" || kind === "forbidden" ? { kind: "ended" } : null;
}

/** Where a session's recordings go: its own paths, the buyer's request's or a branch's Mes produits
 * search (`src/api/selection.ts` `selectionVoice`), with the parameters naming the session. */
export type VoicePlace = { recordings: string; params: (guidanceId: string) => Record<string, string> };

/** Trouve-moi ça's (`createIntentGuidanceRecording`, `transcribeIntentGuidanceRecording`). */
export const intentVoice: VoicePlace = {
  recordings: "/v1/intent-guidance/{guidance_id}/recordings",
  params: (guidanceId) => ({ guidance_id: guidanceId }),
};

/** Sends one recording of the session's owner and answers its transcript, or finds where an earlier
 * try stands. Throws a FailureError when nothing came back, or for a refusal that judged nothing
 * (RATE_LIMITED), so the same keys go again; throws Cancelled once `deps.cancel` is aborted. */
export async function transcribe(
  send: Send,
  place: VoicePlace,
  guidanceId: string,
  recording: Recording,
  sent: Sent,
  deps: Deps,
): Promise<Heard> {
  const path = place.recordings;
  if (!sent.stored) {
    let bytes: Uint8Array;
    try {
      bytes = await deps.read(recording.uri);
    } catch {
      return { kind: "lost" };
    }
    if (bytes.length !== recording.size) return { kind: "lost" };
    goOn(deps);
    let ticket;
    try {
      ticket = await fetched(
        send,
        {
          method: "POST",
          path,
          params: place.params(guidanceId),
          body: { content_type: RECORDING_TYPE, byte_size: recording.size, duration_ms: recording.durationMs },
          headers: commandHeaders(recording.uploadKey),
        },
        isVoiceTicket,
      );
    } catch (error) {
      // A recording already issued answers STATE_CONFLICT once its file arrived (the contract's
      // `createIntentGuidanceRecording`): only its transcript is left to ask for.
      const arrived =
        sent.recordingId !== null && error instanceof FailureError && error.failure.kind === "stateConflict";
      if (!arrived) {
        const heard = heardOf(error);
        if (heard) return heard;
        throw error;
      }
      sent.stored = true;
      deps.stored();
    }
    goOn(deps);
    if (ticket) {
      sent.recordingId = ticket.data.recording_id;
      const declared = ticket.data.headers.find((header) => header.name.toLowerCase() === "content-type");
      if (declared?.value.toLowerCase() !== RECORDING_TYPE) throw new FailureError({ kind: "unavailable" });
      const headers = Object.fromEntries(ticket.data.headers.map((header) => [header.name, header.value]));
      const controller = new AbortController();
      const stop = () => {
        controller.abort();
      };
      const timer = setTimeout(stop, PUT_TIMEOUT_MS);
      deps.cancel.addEventListener("abort", stop);
      let status: number;
      try {
        status = await deps.put({ url: ticket.data.upload_url, headers, body: bytes, signal: controller.signal });
      } catch {
        goOn(deps);
        throw new FailureError({ kind: "offline" });
      } finally {
        clearTimeout(timer);
        deps.cancel.removeEventListener("abort", stop);
      }
      // Refused by storage: the URL ran out, or the bytes are there from a try whose answer was lost.
      // The same key asks for a fresh URL, or answers that the file arrived.
      if (status < 200 || status > 299) throw new FailureError({ kind: "unavailable" });
      sent.stored = true;
      deps.stored();
    }
  }
  if (sent.recordingId === null) throw new FailureError({ kind: "unavailable" });
  for (let tries = 1; ; tries += 1) {
    goOn(deps);
    try {
      const heard = await fetched(
        send,
        {
          method: "POST",
          path: `${path}/{recording_id}/transcription`,
          params: { ...place.params(guidanceId), recording_id: sent.recordingId },
          headers: commandHeaders(recording.transcribeKey),
        },
        isVoiceTranscript,
      );
      if (heard.data.recording_id !== sent.recordingId) throw new FailureError({ kind: "unavailable" });
      return { kind: "transcript", text: heard.data.text, recordingId: sent.recordingId };
    } catch (error) {
      if (ruleOf(error) === "MEDIA_NOT_READY" && tries < NOT_READY_TRIES) {
        await deps.wait(NOT_READY_MS);
        continue;
      }
      goOn(deps);
      if (ruleOf(error) === "MEDIA_NOT_READY") throw new FailureError({ kind: "unavailable" });
      const heard = heardOf(error);
      if (heard) return heard;
      throw error;
    }
  }
}
