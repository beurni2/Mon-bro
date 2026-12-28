// A Plan d'offre's terms said in the shop's own words (Stage 6, slice 12; ai §7.2, §10.1; the contract's
// `createCampaignGuidance`, `getCampaignGuidance`, `sendCampaignGuidanceMessage` and `discardCampaignGuidance`;
// docs/plans/stage-6-app-guided-terms.md). Each call answers the whole session, bound to one branch. It lives in M13's
// memory alone, never in the query cache's persisted copy, and its words are never logged (T68). An answer that isn't the
// contract's session, or that names another branch (T20), is `unusable`: the shop writes its plan itself.
import { commandHeaders } from "./commands.ts";
import { failureOf } from "./failures.ts";
import type { ApiRequest } from "./http.ts";
import { FailureError } from "./query.ts";
import type { Send } from "./session.ts";
import { isCampaignGuidance, type CampaignGuidanceBody, type GuidanceMessageBody } from "./shapes.ts";

/** The session as it stands, or null: an answer the app can't use. Any refusal throws its FailureError. */
type PlanGuided = CampaignGuidanceBody | null;

async function guided(send: Send, branchId: string, request: ApiRequest): Promise<PlanGuided> {
  const answer = await send(request);
  if (answer.kind !== "ok") throw new FailureError(failureOf(answer));
  return isCampaignGuidance(answer.body) && answer.body.branch.id === branchId ? answer.body : null;
}

const PATH = "/v1/branches/{branch_id}/campaign-guidance";
const at = ({ id, branch }: CampaignGuidanceBody) => ({ branch_id: branch.id, guidance_id: id });

/** A new session, when the shop asks to say its terms. */
export const createPlanGuide = (send: Send, branchId: string, key: string) =>
  guided(send, branchId, {
    method: "POST",
    path: PATH,
    params: { branch_id: branchId },
    headers: commandHeaders(key),
  });

/** The session as it stands, with no model call. */
export const readPlanGuide = (send: Send, session: CampaignGuidanceBody) =>
  guided(send, session.branch.id, { method: "GET", path: `${PATH}/{guidance_id}`, params: at(session) });

/** The shop's words, under the message's key, at the version read. */
export const sendPlanGuideMessage = (send: Send, session: CampaignGuidanceBody, key: string, text: string) => {
  const body: GuidanceMessageBody = { text };
  return guided(send, session.branch.id, {
    method: "POST",
    path: `${PATH}/{guidance_id}/messages`,
    params: at(session),
    body,
    headers: commandHeaders(key, session.version),
  });
};

/** M13 closed. Sent once and never retried: a session nobody discards expires 24 hours after its last change (FQ98). */
export const discardPlanGuide = (send: Send, session: CampaignGuidanceBody, key: string) =>
  guided(send, session.branch.id, {
    method: "POST",
    path: `${PATH}/{guidance_id}/discard`,
    params: at(session),
    headers: commandHeaders(key),
  });
