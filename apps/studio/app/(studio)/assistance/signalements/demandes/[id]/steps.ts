// S05 / Demande's decisions on Studio's server (handoff 4's part 8; spec §19; ux §19; T1, T6, T7,
// T8, T54): remove the reported request after previewing what it touches, or dismiss its open reports
// and leave it as it is, each with the operator's reason. The server action (./actions.ts) runs them
// for the page's forms (./flow.tsx).
// - Removing starts with a preview (the contract's previewStudioIntentRemoval), which changes nothing:
//   the open offers it suspends, by branch, and the threads made read-only and reservations kept,
//   counts only (T8). It comes with a new Idempotency-Key for its removal (T54) and the time it stays
//   valid, counted down on the API's clock (T1). The removal sends the preview's id and the trimmed
//   reason, with the key kept while the body is the same (src/command.ts keyFor): a double press or a
//   retry after a lost answer gets the first receipt, never a second removal. A preview the API no
//   longer takes (expired, its counts moved, or not this operator's: PREVIEW_STALE, NOT_FOUND) shows
//   "Aperçu périmé" with the reason kept, to preview again.
// - Dismissing names the open reports the operator read, every one or past 50 the 50 oldest
//   (src/intents.ts openReportIds), as the page sends them, with the reason; its key is made when the
//   operator chooses to dismiss, on Studio's server, and kept while the body is the same.
// - An attempt that got no answer may have been recorded: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter), and a later refusal says the decision recorded may be the
//   operator's own (`uncertain`).
// - A request removed, closed or fulfilled meanwhile (STATE_CONFLICT at the preview), or whose open
//   reports changed (STATE_CONFLICT at the dismissal: one came, or one named was decided), shows "La
//   demande a changé", to read it again; one the API no longer shows is missing (T7); FORBIDDEN shows
//   the refused state (F47) without signing out. A decision recorded shows "Décision enregistrée"
//   (F11) from the API's answer, whose decision is the request's.
// Each step says when the session ended (401), which only the caller can act on.
import { randomUUID } from "node:crypto";

import { formatDateTime } from "@monbro/domain/format";

import {
  call,
  type ApiResult,
  type IntentDecisionBody,
  type IntentRemovalPreviewBody,
} from "../../../../../../src/api.ts";
import {
  answerOf,
  cleanReason,
  clip,
  commandOf,
  digestOf,
  keyFor,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../../../src/command.ts";
import {
  DISMISS_MAX,
  dismissalBody,
  KEPT_REASON,
  pickDecision,
  pickPreview,
  reportIdOf,
  type Decision,
  type PreviewBody,
} from "../../../../../../src/intents.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";

/** Why a step didn't go through, when the page stays where it was. */
export type Problem = { readonly kind: "unreachable" } | { readonly kind: "refused"; readonly reference: string };

/** A preview as the page shows it, with the time it was made in words ("2 décembre à 10:10"). */
export interface Previewed {
  readonly body: PreviewBody;
  readonly at: string;
}

/** A decision recorded, as F11 shows it, with its time in words. */
export interface Recorded {
  readonly decision: Decision;
  readonly at: string;
}

export type ModerationOperation = "previewStudioIntentRemoval" | "dismissStudioIntentReports" | "removeStudioIntent";

export type ModerationState =
  /** The request and the decisions it allows; `problem` when a preview just failed. */
  | { readonly view: "start"; readonly intentId: string; readonly problem?: Problem }
  /** The dismissal's review: the open reports it names, as the page read them. */
  | {
      readonly view: "dismissal";
      readonly intentId: string;
      readonly reports: readonly string[];
      readonly command: CommandKey;
      readonly reason: string;
      /** True when the dismissal was sent without a reason the contract takes. */
      readonly reasonMissing?: true;
      readonly problem?: Problem;
      /** The key of an attempt that got no answer, "*" for several: it may have been recorded. */
      readonly unanswered?: string;
    }
  /** The removal's review (R04), from its preview. */
  | {
      readonly view: "preview";
      readonly preview: Previewed;
      readonly command: CommandKey;
      readonly reason: string;
      readonly reasonMissing?: true;
      readonly problem?: Problem;
      readonly unanswered?: string;
    }
  /** "Aperçu périmé": the last preview, whose counts the page still shows; none when a new one failed. */
  | {
      readonly view: "stale";
      readonly intentId: string;
      readonly preview: Previewed | null;
      readonly reason: string;
      readonly problem?: Problem;
      readonly uncertain?: true;
    }
  /** "La demande a changé": nothing done; read it again. */
  | {
      readonly view: "changed";
      readonly intentId: string;
      readonly step: "dismiss" | "remove";
      /** The reason typed, which this step didn't record; "" when none was. In doubt, an earlier
       * attempt may have recorded the same words. */
      readonly reason: string;
      readonly uncertain?: true;
    }
  /** The request isn't there any more, or this account can't see it (T7). */
  | { readonly view: "gone"; readonly intentId: string }
  | { readonly view: "decided"; readonly recorded: Recorded }
  | {
      readonly view: "refused";
      readonly intentId: string;
      readonly operation: ModerationOperation;
      readonly roles: readonly StudioRole[] | null;
      /** The refusal's request id, for an administrator to look up. */
      readonly reference: string;
    };

/** A step's result: the next state, or the session's end. */
export type Outcome = { readonly ended: true } | { readonly ended: false; readonly state: ModerationState };

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A preview as the browser sent it back, rebuilt from its checked fields only, or null. */
function previewedOf(value: unknown): Previewed | null {
  if (!isRecord(value) || !isText(value["at"], 64)) return null;
  const body = pickPreview(value["body"]);
  return body === null ? null : { body, at: value["at"] };
}

/** The open reports a dismissal names, as the page sent them: report ids, at most 50, each once. */
export function reportsOf(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > DISMISS_MAX) return null;
  const ids = value.map(reportIdOf);
  if (!ids.every((id): id is string => id !== null) || new Set(ids).size !== ids.length) return null;
  return ids;
}

const uncertainOf = (value: unknown): { uncertain?: true } => (value === true ? { uncertain: true } : {});
const uncertainIf = (doubt: boolean): { uncertain?: true } => (doubt ? { uncertain: true } : {});

/**
 * The step a form was sent from, as the browser sent it back (`useActionState` keeps it in the page),
 * checked before it's used: the start, the dismissal's review, a preview, or the stale preview it may
 * retry from, each for `intentId`, the request the page shows; anything else, or anything malformed,
 * is the start for that request. The API still decides what a preview or a report id allows (T6).
 */
export function stateOf(value: unknown, intentId: string): ModerationState {
  const start: ModerationState = { view: "start", intentId };
  if (!isRecord(value)) return start;
  const reason = isText(value["reason"], KEPT_REASON) ? value["reason"] : "";
  if (value["view"] === "dismissal" && value["intentId"] === intentId) {
    const reports = reportsOf(value["reports"]);
    const command = commandOf(value["command"]);
    if (reports === null || command === null) return start;
    return { view: "dismissal", intentId, reports, command, reason, ...unansweredOf(value["unanswered"]) };
  }
  if (value["view"] === "preview") {
    const preview = previewedOf(value["preview"]);
    const command = commandOf(value["command"]);
    if (preview === null || command === null || preview.body.intent_id !== intentId) return start;
    return { view: "preview", preview, command, reason, ...unansweredOf(value["unanswered"]) };
  }
  if (value["view"] === "stale" && value["intentId"] === intentId) {
    const preview = previewedOf(value["preview"]);
    return {
      view: "stale",
      intentId,
      preview: preview?.body.intent_id === intentId ? preview : null,
      reason,
      ...uncertainOf(value["uncertain"]),
    };
  }
  return start;
}

/** The out-of-date step a preview becomes once its time ran out in the page: a new preview is asked
 * from there, with the reason typed (./actions.ts). */
export function staleFrom(from: Extract<ModerationState, { view: "preview" }>, typed: string): ModerationState {
  return {
    view: "stale",
    intentId: from.preview.body.intent_id,
    preview: from.preview,
    reason: clip(typed, KEPT_REASON),
    ...uncertainIf(from.unanswered !== undefined),
  };
}

/** The dismissal's review, for the open reports the page read, with a new key (T54). */
export function dismissalFrom(intentId: string, reports: readonly string[], typed: string): ModerationState {
  return {
    view: "dismissal",
    intentId,
    reports,
    command: { key: randomUUID(), sentFor: null },
    reason: clip(typed, KEPT_REASON),
  };
}

function problemOf(result: Exclude<ApiResult<unknown>, { ok: true }>): Problem {
  return result.kind === "error" ? { kind: "refused", reference: result.error.request_id } : { kind: "unreachable" };
}

const next = (state: ModerationState): Outcome => ({ ended: false, state });

async function refused(intentId: string, operation: ModerationOperation, reference: string): Promise<Outcome> {
  return next({ view: "refused", intentId, operation, roles: await viewerRoles(), reference });
}

/** The decision of the API's answer, for the request asked about, with its time in words; or null. */
function recordedOf(data: unknown, intentId: string, answeredAt: string | undefined): Recorded | null {
  const decision = pickDecision(data);
  if (decision?.intentId !== intentId) return null;
  return { decision, at: formatDateTime(decision.decidedAt, { now: answeredAt ?? decision.decidedAt }) };
}

/** Previews removing `intentId`. `from` is the step it was asked from: the start, or "Aperçu périmé"
 * (whose reason is kept, and whose doubt stays). */
export async function previewRemoval(
  from: ModerationState,
  intentId: string,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const reason = clip(typed, KEPT_REASON);
  const result = await call<IntentRemovalPreviewBody>("previewStudioIntentRemoval", {
    method: "post",
    path: "/v1/studio/intent-removal-previews",
    body: { intent_id: intentId },
    token,
    mock,
  });
  const doubt = from.view === "stale" && from.uncertain === true;
  if (result.ok) {
    // Only the fields the page shows go on (T9); a preview for another request than the one asked
    // for, or one Studio can't read, opens nothing.
    const body = pickPreview(result.data);
    if (body?.intent_id !== intentId) return next({ view: "start", intentId, problem: { kind: "unreachable" } });
    const at = formatDateTime(body.server_time, { now: body.server_time });
    return next({ view: "preview", preview: { body, at }, command: { key: randomUUID(), sentFor: null }, reason });
  }
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(intentId, "previewStudioIntentRemoval", result.error.request_id);
    if (code === "STATE_CONFLICT")
      return next({ view: "changed", intentId, step: "remove", reason, ...uncertainIf(doubt) });
    if (code === "NOT_FOUND") return next({ view: "gone", intentId });
  }
  // From "Aperçu périmé", it stays, with the reason; otherwise the start says what failed.
  const problem = problemOf(result);
  if (from.view === "stale") return next({ ...from, reason, problem });
  return next({ view: "start", intentId, problem });
}

/** Removes the request the preview the page shows names, with the reason typed. */
export async function applyRemoval(
  from: Extract<ModerationState, { view: "preview" }>,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const text = clip(typed, KEPT_REASON);
  const reason = cleanReason(text);
  const kept = { view: "preview", preview: from.preview, reason: text } as const;
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  if (reason === null) return next({ ...kept, ...doubt, command: from.command, reasonMissing: true });
  const body = { preview_id: from.preview.body.preview_id, reason };
  const command = keyFor(from.command, await digestOf(body), randomUUID);
  const result = await call<IntentDecisionBody>("removeStudioIntent", {
    method: "post",
    path: "/v1/studio/intent-removals",
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const intentId = from.preview.body.intent_id;
  if (result.ok) {
    const recorded = recordedOf(result.data, intentId, result.answeredAt);
    if (recorded === null) {
      // Not this request's removal: nothing to show as done, and the attempt stays in doubt.
      const unanswered = unansweredAfter(from.unanswered, command.key, false);
      return next({ ...kept, ...unansweredOf(unanswered), command, problem: { kind: "unreachable" } });
    }
    return next({ view: "decided", recorded });
  }
  // An answer to this key settles it, but a key conflict; a throttle leaves the doubt as it was
  // (src/command.ts answerOf).
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result));
  const unsure = uncertainIf(unanswered !== undefined);
  const stillDoubt = unanswered === undefined ? {} : { unanswered };
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(intentId, "removeStudioIntent", result.error.request_id);
    if (code === "PREVIEW_STALE" || code === "NOT_FOUND") {
      return next({ view: "stale", intentId, preview: from.preview, reason: text, ...unsure });
    }
    if (code === "STATE_CONFLICT") return next({ view: "changed", intentId, step: "remove", reason: text, ...unsure });
    if (code === "INVALID_REQUEST" && result.error.param === "reason") {
      return next({ ...kept, ...stillDoubt, command, reasonMissing: true });
    }
    // Not expected (keyFor changes the key with the body), but a new key is the way out.
    if (code === "IDEMPOTENCY_MISMATCH") {
      return next({
        ...kept,
        ...stillDoubt,
        command: { key: randomUUID(), sentFor: null },
        problem: problemOf(result),
      });
    }
  }
  return next({ ...kept, ...stillDoubt, command, problem: problemOf(result) });
}

/** Dismisses the open reports the review names, with the reason typed. */
export async function applyDismissal(
  from: Extract<ModerationState, { view: "dismissal" }>,
  typed: string,
  token: string,
  mock: string | undefined,
): Promise<Outcome> {
  const text = clip(typed, KEPT_REASON);
  const { intentId, reports } = from;
  const kept = { view: "dismissal", intentId, reports, reason: text } as const;
  const doubt = from.unanswered === undefined ? {} : { unanswered: from.unanswered };
  const checked = dismissalBody(reports, text);
  if ("missing" in checked) return next({ ...kept, ...doubt, command: from.command, reasonMissing: true });
  const { body } = checked;
  const command = keyFor(from.command, await digestOf({ intentId, body }), randomUUID);
  const result = await call<IntentDecisionBody>("dismissStudioIntentReports", {
    method: "post",
    path: `/v1/studio/intents/${encodeURIComponent(intentId)}/report-dismissals`,
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  if (result.ok) {
    const recorded = recordedOf(result.data, intentId, result.answeredAt);
    if (recorded === null) {
      const unanswered = unansweredAfter(from.unanswered, command.key, false);
      return next({ ...kept, ...unansweredOf(unanswered), command, problem: { kind: "unreachable" } });
    }
    return next({ view: "decided", recorded });
  }
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result));
  const unsure = uncertainIf(unanswered !== undefined);
  const stillDoubt = unanswered === undefined ? {} : { unanswered };
  if (result.kind === "error") {
    const code: string = result.error.code;
    if (code === "UNAUTHENTICATED") return { ended: true };
    if (code === "FORBIDDEN") return refused(intentId, "dismissStudioIntentReports", result.error.request_id);
    // `unanswered` here is an earlier attempt still in doubt (this answer settled its own key).
    if (code === "STATE_CONFLICT") return next({ view: "changed", intentId, step: "dismiss", reason: text, ...unsure });
    if (code === "NOT_FOUND") return next({ view: "gone", intentId });
    if (code === "INVALID_REQUEST" && result.error.param === "reason") {
      return next({ ...kept, ...stillDoubt, command, reasonMissing: true });
    }
    if (code === "IDEMPOTENCY_MISMATCH") {
      return next({
        ...kept,
        ...stillDoubt,
        command: { key: randomUUID(), sentFor: null },
        problem: problemOf(result),
      });
    }
  }
  return next({ ...kept, ...stillDoubt, command, problem: problemOf(result) });
}
