// Trouve-moi ça's guidance for the buyer (Stage 2A slice 3; B05; ai §4, §13.1; the contract's
// `createIntentGuidance`, `getIntentGuidance`, `sendIntentGuidanceMessage`, `answerIntentGuidance`
// and `discardIntentGuidance`; docs/plans/stage-2a-app-guidance.md). Each call answers the whole
// session, which the screens draw only through the app's own components and strings
// (src/requests/guided.ts; T67). A session is the buyer's own, with their budget (T8), so it's kept in
// B05's memory alone, never in the query cache's persisted copy (PERSISTED), and its words are never
// logged (T68). An answer
// that isn't the contract's session is `unusable`, not a failure to retry: the server kept what it
// answered, and a retry would replay it, so B05 draws the manual form instead.
import { commandHeaders } from "./commands.ts";
import { failureOf } from "./failures.ts";
import type { ApiRequest } from "./http.ts";
import { FailureError } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isIntentGuidance,
  type GuidanceAnswerBody,
  type GuidanceMessageBody,
  type IntentGuidanceBody,
  type IntentGuidanceCreateBody,
} from "./shapes.ts";

/** The most a message holds (`GuidanceMessageCreate.text`; FQ98). */
export const MOST_MESSAGE = 500;

/** What a call gave: the session as it stands, or an answer the app can't use. Any refusal throws
 * its FailureError, as `fetched` does. */
export type Guided = { kind: "session"; session: IntentGuidanceBody } | { kind: "unusable" };

async function guided(send: Send, request: ApiRequest): Promise<Guided> {
  const answer = await send(request);
  if (answer.kind !== "ok") throw new FailureError(failureOf(answer));
  return isIntentGuidance(answer.body) ? { kind: "session", session: answer.body } : { kind: "unusable" };
}

const path = (rest = "") => `/v1/intent-guidance/{guidance_id}${rest}`;

/** `POST /v1/intent-guidance`: a new session when B05 opens, with the zones the draft added. */
export const createGuidance = (send: Send, key: string, body: IntentGuidanceCreateBody) =>
  guided(send, { method: "POST", path: "/v1/intent-guidance", body, headers: commandHeaders(key) });

/** `GET /v1/intent-guidance/{id}`: the session as it stands, with no model call (B05 / Reprise). */
export const readGuidance = (send: Send, guidanceId: string) =>
  guided(send, { method: "GET", path: path(), params: { guidance_id: guidanceId } });

/** `POST …/messages`: the buyer's words, under the message's id, at the version read; a transcript
 * names its recording (T70). */
export const sendGuidanceMessage = (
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
export const answerGuidance = (
  send: Send,
  guidanceId: string,
  key: string,
  version: number,
  body: GuidanceAnswerBody,
) =>
  guided(send, {
    method: "POST",
    path: path("/answers"),
    params: { guidance_id: guidanceId },
    body,
    headers: commandHeaders(key, version),
  });

/** `POST …/discard`: the search cleared or the draft deleted (ai §13). Sent once and never retried:
 * a session nobody discards expires 24 hours after its last change (FQ98). */
export const discardGuidance = (send: Send, guidanceId: string, key: string) =>
  guided(send, {
    method: "POST",
    path: path("/discard"),
    params: { guidance_id: guidanceId },
    headers: commandHeaders(key),
  });
