// B10's search in the buyer's own words (Stage 3; ai §8.1; the contract's `createDailyPriceGuidance` and the
// six operations under it; docs/plans/stage-3-app-price-guidance.md). Each call answers the whole session,
// Le Prix du Jour's alone (T66), kept in the page's memory and nowhere else: never in the cache's persisted
// copy (T14), its words never logged (T68). An answer that isn't the contract's session is `unusable`: the
// server kept what it answered, so B10 goes back to its own search instead of retrying.
import { commandHeaders } from "./commands.ts";
import { failureOf } from "./failures.ts";
import type { ApiRequest } from "./http.ts";
import { FailureError } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isDailyPriceGuidance,
  type DailyPriceAnswerBody,
  type DailyPriceGuidanceBody,
  type DailyPriceGuidanceCreateBody,
  type GuidanceMessageBody,
} from "./shapes.ts";
import type { VoicePlace } from "./voice.ts";

/** What a call gave: the session as it stands, or an answer the app can't use. Any refusal throws its
 * FailureError, as `fetched` does. */
export type DayGuided = { kind: "session"; session: DailyPriceGuidanceBody } | { kind: "unusable" };

async function guided(send: Send, request: ApiRequest): Promise<DayGuided> {
  const answer = await send(request);
  if (answer.kind !== "ok") throw new FailureError(failureOf(answer));
  return isDailyPriceGuidance(answer.body) ? { kind: "session", session: answer.body } : { kind: "unusable" };
}

const BASE = "/v1/daily-price-guidance";
const path = (rest = "") => `${BASE}/{guidance_id}${rest}`;

/** The most zones a session compares in (the contract's): with more, B10 keeps its own search. */
export const MOST_GUIDED_ZONES = 50;

/** `POST /v1/daily-price-guidance`: a new session, for the zones the page compares. */
export const createDayGuidance = (send: Send, zoneIds: readonly string[], key: string) => {
  const body: DailyPriceGuidanceCreateBody = { zone_ids: [...zoneIds] };
  return guided(send, { method: "POST", path: BASE, body, headers: commandHeaders(key) });
};

/** `GET …/{guidance_id}`: the session as it stands, with no model call. */
export const readDayGuidance = (send: Send, guidanceId: string) =>
  guided(send, { method: "GET", path: path(), params: { guidance_id: guidanceId } });

/** `POST …/messages`: the buyer's words, under the message's id, at the version read; a transcript names its
 * recording (T70). */
export const sendDayMessage = (
  send: Send,
  guidanceId: string,
  key: string,
  version: number,
  text: string,
  recordingId?: string,
) => {
  const body: GuidanceMessageBody = recordingId === undefined ? { text } : { text, recording_id: recordingId };
  return guided(send, {
    method: "POST",
    path: path("/messages"),
    params: { guidance_id: guidanceId },
    body,
    headers: commandHeaders(key, version),
  });
};

/** `POST …/answers`: a tap, applied with no model call, under its own key at the version read. */
export const answerDayGuidance = (
  send: Send,
  guidanceId: string,
  key: string,
  version: number,
  body: DailyPriceAnswerBody,
) =>
  guided(send, {
    method: "POST",
    path: path("/answers"),
    params: { guidance_id: guidanceId },
    body,
    headers: commandHeaders(key, version),
  });

/** `POST …/discard`: B10 left. Sent once and never retried: a session nobody discards expires 24 hours after
 * its last change (FQ98). */
export const discardDayGuidance = (send: Send, guidanceId: string, key: string) =>
  guided(send, {
    method: "POST",
    path: path("/discard"),
    params: { guidance_id: guidanceId },
    headers: commandHeaders(key),
  });

/** Where a recording goes: the session's own paths (`createDailyPriceGuidanceRecording`,
 * `transcribeDailyPriceGuidanceRecording`). */
export const dayVoice: VoicePlace = {
  recordings: path("/recordings"),
  params: (guidanceId) => ({ guidance_id: guidanceId }),
};
