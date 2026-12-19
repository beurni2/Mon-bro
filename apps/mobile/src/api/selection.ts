// Mes produits' search for a shop (Stage 2A slice 5; M07; ai §3, §19; cat §5.2; the contract's
// `createProductSelectionGuidance`, `getProductSelectionGuidance`, `sendProductSelectionGuidanceMessage`,
// `answerProductSelectionGuidance` and `discardProductSelectionGuidance`;
// docs/plans/stage-2a-app-pro-search.md). Each call answers the whole session, bound to one branch,
// which M07 draws only through the app's own components and strings (src/pro/guided.ts; T67). It's
// kept in M07's memory alone, never in the query cache's persisted copy, and its words are never
// logged (T68). An answer that isn't the contract's session, or names another branch (T20: taken as
// no answer, as every branch read is), is `unusable`: the server kept what it answered, so M07
// searches the catalog instead of retrying.
import { commandHeaders } from "./commands.ts";
import { failureOf } from "./failures.ts";
import type { ApiRequest } from "./http.ts";
import { FailureError } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isProductSelectionGuidance,
  type GuidanceMessageBody,
  type ProductSelectionGuidanceBody,
  type ProductSelectionGuidanceCreateBody,
  type SelectionAnswerBody,
} from "./shapes.ts";
import type { VoicePlace } from "./voice.ts";

/** What a call gave: the session as it stands, or an answer the app can't use. Any refusal throws
 * its FailureError, as `fetched` does. */
export type Selected = { kind: "session"; session: ProductSelectionGuidanceBody } | { kind: "unusable" };

async function selected(send: Send, branchId: string, request: ApiRequest): Promise<Selected> {
  const answer = await send(request);
  if (answer.kind !== "ok") throw new FailureError(failureOf(answer));
  return isProductSelectionGuidance(answer.body) && answer.body.branch.id === branchId
    ? { kind: "session", session: answer.body }
    : { kind: "unusable" };
}

const BASE = "/v1/branches/{branch_id}/product-guidance";
const path = (rest = "") => `${BASE}/{guidance_id}${rest}`;

/** `POST /v1/branches/{id}/product-guidance`: a new session when M07's search opens. */
export const createSelection = (send: Send, branchId: string, key: string) => {
  const body: ProductSelectionGuidanceCreateBody = {};
  return selected(send, branchId, {
    method: "POST",
    path: BASE,
    params: { branch_id: branchId },
    body,
    headers: commandHeaders(key),
  });
};

/** `GET …/{guidance_id}`: the session as it stands, with no model call. */
export const readSelection = (send: Send, branchId: string, guidanceId: string) =>
  selected(send, branchId, { method: "GET", path: path(), params: { branch_id: branchId, guidance_id: guidanceId } });

/** `POST …/messages`: the shop's words, under the message's id, at the version read; a transcript
 * names its recording (T70). */
export const sendSelectionMessage = (
  send: Send,
  branchId: string,
  guidanceId: string,
  key: string,
  version: number,
  text: string,
  recordingId?: string,
) => {
  const body: GuidanceMessageBody = recordingId === undefined ? { text } : { text, recording_id: recordingId };
  return selected(send, branchId, {
    method: "POST",
    path: path("/messages"),
    params: { branch_id: branchId, guidance_id: guidanceId },
    body,
    headers: commandHeaders(key, version),
  });
};

/** `POST …/answers`: a tap, applied with no model call, under its own key at the version read. */
export const answerSelection = (
  send: Send,
  branchId: string,
  guidanceId: string,
  key: string,
  version: number,
  body: SelectionAnswerBody,
) =>
  selected(send, branchId, {
    method: "POST",
    path: path("/answers"),
    params: { branch_id: branchId, guidance_id: guidanceId },
    body,
    headers: commandHeaders(key, version),
  });

/** `POST …/discard`: M07's search closed. Sent once and never retried: a session nobody discards
 * expires 24 hours after its last change (FQ98). */
export const discardSelection = (send: Send, branchId: string, guidanceId: string, key: string) =>
  selected(send, branchId, {
    method: "POST",
    path: path("/discard"),
    params: { branch_id: branchId, guidance_id: guidanceId },
    headers: commandHeaders(key),
  });

/** Where a shop's recording goes: its session's own paths (`createProductSelectionRecording`,
 * `transcribeProductSelectionRecording`). */
export const selectionVoice = (branchId: string): VoicePlace => ({
  recordings: path("/recordings"),
  params: (guidanceId) => ({ branch_id: branchId, guidance_id: guidanceId }),
});
