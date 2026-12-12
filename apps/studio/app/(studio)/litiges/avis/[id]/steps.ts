// S04 / Avis signalé's decision on Studio's server (spec §19, §20; ux §19; T6, T54): keep the
// reported review or hide it, with the reason. The server action (./actions.ts) runs it for the
// report's form (./decision.tsx).
// - One command, `decideStudioReviewReport`, with an Idempotency-Key kept while the report and the
//   body are the same (src/command.ts keyFor): a double press or a retry after a lost answer gets the
//   first receipt, never a second decision. The contract doesn't version a report, so there's no
//   If-Match; a report already decided answers STATE_CONFLICT.
// - An attempt that got no answer may have been recorded: the page says so, and a retry with nothing
//   changed sends the same key, whose answer settles it. Until then it stays in doubt (`unanswered`,
//   src/command.ts unansweredAfter). If the operator then edits the choice or the reason, the new key
//   meets the decided report: STATE_CONFLICT, which says the decision recorded may be their own.
// - Done and STATE_CONFLICT read the report again (`reread`), so the page shows what the API now
//   says; what was typed is kept on every failure. NOT_FOUND says the report is gone where the form
//   was, without reading it again (the page's own missing state would take the panel and the focus
//   away); FORBIDDEN shows the refused state without signing out; both end the step. 401 ends the
//   session, which only the caller can act on.
import { randomUUID } from "node:crypto";

import { call, type ReviewReportBody } from "../../../../../src/api.ts";
import {
  clip,
  commandOf,
  digestOf,
  keyFor,
  REASON_MAX,
  settlesDoubt,
  unansweredAfter,
  unansweredOf,
  type CommandKey,
} from "../../../../../src/command.ts";
import { decisionBody, outcomeOf, reportIdOf, type Missing, type Typed } from "../../../../../src/review-reports.ts";
import type { StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";

/** How the last send ended, as the page says it. */
export type Result =
  | { readonly kind: "done" }
  | { readonly kind: "missing"; readonly fields: readonly Missing[] }
  /** No answer: the decision may have been recorded. */
  | { readonly kind: "unknown" }
  /** STATE_CONFLICT: the report was decided meanwhile; `uncertain` when an attempt of this page's got
   * no answer, so the decision recorded may be the operator's own. */
  | { readonly kind: "conflict"; readonly uncertain: boolean }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface DecisionState {
  /** The report the key is for: a state from another report's page sends nothing under its key. */
  readonly report?: string;
  /** The key and the body it was last sent with (T54); none before the first send. */
  readonly command?: CommandKey;
  /** The key of an attempt that got no answer, "*" for several. */
  readonly unanswered?: string;
  /** The last send: what was typed, and how it ended. */
  readonly last?: { readonly typed: Typed; readonly result: Result };
}

/** A send's result: the next state, or the session's end; and whether to read the report again. */
export type DecisionOutcome =
  { readonly ended: true } | { readonly ended: false; readonly state: DecisionState; readonly reread: boolean };

/** The page's state before its first send: no key yet, so a page the browser shows again (Back)
 * never sends a key it already used; the first send makes it, on Studio's server. */
export const UNSENT: DecisionState = {};

/** A reason as kept between sends: what was typed, up to a little more than the contract takes, so a
 * reason too long is refused as such rather than cut. */
const KEPT_REASON = REASON_MAX + 100;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What the form sent: the outcome chosen, and the reason kept to a little more than the contract takes. */
export function typedOf(fields: { readonly outcome: unknown; readonly reason: unknown }): Typed {
  return {
    outcome: outcomeOf(fields.outcome),
    reason: typeof fields.reason === "string" ? clip(fields.reason, KEPT_REASON) : "",
  };
}

/**
 * The state the form was sent from, as the browser sent it back (`useActionState` keeps it in the
 * page), checked before it's used: the report, its key and the attempt in doubt; anything else, or
 * anything malformed, is the state before any send. What was typed comes from the form, never from
 * here. The API still decides what a decision may do (T6).
 */
export function stateOf(value: unknown): DecisionState {
  if (!isRecord(value)) return UNSENT;
  const report = reportIdOf(value["report"]);
  const command = commandOf(value["command"]);
  if (report === null || command === null) return UNSENT;
  return { report, command, ...unansweredOf(value["unanswered"]) };
}

const next = (state: DecisionState, reread = false): DecisionOutcome => ({ ended: false, state, reread });

/** Sends the decision on `report` from what the form held. */
export async function decide(
  previous: DecisionState,
  report: string,
  typed: Typed,
  token: string,
  mock: string | undefined,
): Promise<DecisionOutcome> {
  // A state from another report's page keeps nothing: its key is that report's.
  const from = previous.report === report ? previous : UNSENT;
  const kept = {
    report,
    ...(from.command === undefined ? {} : { command: from.command }),
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  };
  const checked = decisionBody(typed);
  if ("missing" in checked)
    return next({ ...kept, last: { typed, result: { kind: "missing", fields: checked.missing } } });
  const { body } = checked;
  const current = from.command ?? { key: randomUUID(), sentFor: null };
  const command = keyFor(current, await digestOf({ report, body }), randomUUID);
  const result = await call<ReviewReportBody>("decideStudioReviewReport", {
    method: "post",
    path: `/v1/studio/review-reports/${encodeURIComponent(report)}/decision`,
    body,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const unanswered = unansweredAfter(
    from.unanswered,
    command.key,
    result.ok || (result.kind === "error" && settlesDoubt(result.error.code)),
  );
  const base = { report, command, ...(unanswered === undefined ? {} : { unanswered }) };
  const ending = (outcome: Result, reread = false, state: DecisionState = base) =>
    next({ ...state, last: { typed, result: outcome } }, reread);
  if (result.ok) return ending({ kind: "done" }, true);
  if (result.kind === "unreachable") return ending({ kind: "unknown" });
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { ended: true };
    case "FORBIDDEN":
      return ending({ kind: "forbidden", roles: await viewerRoles(), reference });
    case "STATE_CONFLICT":
      // `unanswered` here is an earlier attempt still in doubt (this answer settled its own key).
      return ending({ kind: "conflict", uncertain: unanswered !== undefined }, true);
    case "NOT_FOUND":
      return ending({ kind: "gone" });
    case "IDEMPOTENCY_MISMATCH":
      // Not expected (keyFor changes the key with the body), but a new key is the way out.
      return ending({ kind: "refused", reference }, false, { ...base, command: { key: randomUUID(), sentFor: null } });
    default:
      if (code === "INVALID_REQUEST" && result.error.param === "reason") {
        return ending({ kind: "missing", fields: ["reason"] });
      }
      return ending({ kind: "refused", reference });
  }
}
