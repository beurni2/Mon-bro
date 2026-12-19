// M06's guided offer for a shop (Stage 2A slice 6; ai §3, §7.2; the contract's `createOfferGuidance`,
// `getOfferGuidance`, `sendOfferGuidanceMessage`, `answerOfferGuidance` and `discardOfferGuidance`;
// docs/plans/stage-2a-app-offer-guidance.md). Each call answers the whole session, bound to one branch
// and one lead, which M06 draws only through the app's own components and strings
// (src/pro/offerGuided.ts; T67). It's kept in the composer's memory alone, never in the query cache's
// persisted copy, and its words are never logged (T68). An answer that isn't the contract's session,
// or names another branch or lead (T20: taken as no answer, as every branch read is), is `unusable`:
// the server kept what it answered, so M06 opens its form instead of retrying.
import { commandHeaders } from "./commands.ts";
import { failureOf } from "./failures.ts";
import type { ApiRequest } from "./http.ts";
import { FailureError } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isOfferGuidance,
  type GuidanceMessageBody,
  type OfferGuidanceAnswerBody,
  type OfferGuidanceBody,
} from "./shapes.ts";

/** What a call gave: the session as it stands, or an answer the app can't use. Any refusal throws
 * its FailureError, as `fetched` does. */
export type OfferGuided = { kind: "session"; session: OfferGuidanceBody } | { kind: "unusable" };

/** The branch and the lead a session is for. */
export type OfferGuideFor = { branchId: string; intentId: string };

async function guided(send: Send, at: OfferGuideFor, request: ApiRequest): Promise<OfferGuided> {
  const answer = await send(request);
  if (answer.kind !== "ok") throw new FailureError(failureOf(answer));
  return isOfferGuidance(answer.body) && answer.body.branch.id === at.branchId && answer.body.intent_id === at.intentId
    ? { kind: "session", session: answer.body }
    : { kind: "unusable" };
}

const path = (rest = "") => `/v1/branches/{branch_id}/offer-guidance/{guidance_id}${rest}`;
const params = (at: OfferGuideFor, guidanceId: string) => ({ branch_id: at.branchId, guidance_id: guidanceId });

/** `POST /v1/branches/{id}/leads/{intent_id}/offer-guidance`: a new session when M06's composer opens
 * for a new offer. */
export const createOfferGuide = (send: Send, at: OfferGuideFor, key: string) =>
  guided(send, at, {
    method: "POST",
    path: "/v1/branches/{branch_id}/leads/{intent_id}/offer-guidance",
    params: { branch_id: at.branchId, intent_id: at.intentId },
    headers: commandHeaders(key),
  });

/** `GET …/offer-guidance/{guidance_id}`: the session as it stands, with no model call. */
export const readOfferGuide = (send: Send, at: OfferGuideFor, guidanceId: string) =>
  guided(send, at, { method: "GET", path: path(), params: params(at, guidanceId) });

/** `POST …/messages`: the shop's words, under the message's id, at the version read. */
export const sendOfferGuideMessage = (
  send: Send,
  at: OfferGuideFor,
  guidanceId: string,
  key: string,
  version: number,
  text: string,
) => {
  const body: GuidanceMessageBody = { text };
  return guided(send, at, {
    method: "POST",
    path: path("/messages"),
    params: params(at, guidanceId),
    body,
    headers: commandHeaders(key, version),
  });
};

/** `POST …/answers`: the form's values, applied with no model call, under its own key at the version
 * read. */
export const answerOfferGuide = (
  send: Send,
  at: OfferGuideFor,
  guidanceId: string,
  key: string,
  version: number,
  body: OfferGuidanceAnswerBody,
) =>
  guided(send, at, {
    method: "POST",
    path: path("/answers"),
    params: params(at, guidanceId),
    body,
    headers: commandHeaders(key, version),
  });

/** `POST …/discard`: the composer closed. Sent once and never retried: a session nobody discards
 * expires 24 hours after its last change (FQ98). */
export const discardOfferGuide = (send: Send, at: OfferGuideFor, guidanceId: string, key: string) =>
  guided(send, at, {
    method: "POST",
    path: path("/discard"),
    params: params(at, guidanceId),
    headers: commandHeaders(key),
  });
