// S04's decisions on a reported review (Avis signalé), message (Message signalé) or shop's own details on
// a product (Détails signalés), and S05's on a reported Plan d'achat (ADR-116), on Studio's server (spec §19,
// §20; ux §19; ADR-092; T6, T54): keep what was reported, or hide it, which for a plan is to remove it, with the
// reason. Each page's server action (avis/[id]/actions.ts, messages/[id]/actions.ts, details/[id]/actions.ts,
// plans-achat/[id]/actions.ts) runs it for the report's form (./report-decision.tsx).
// - One command, `DECISIONS`' own for what was reported, with an Idempotency-Key
//   kept while the report and the body are the same (src/command.ts keyFor): a double press or a
//   retry after a lost answer gets the first receipt, never a second decision. The contract doesn't
//   version a report, so there's no If-Match but for a plan (`PlanRead`); a report already decided answers
//   STATE_CONFLICT, and a plan with a report or a decision since it was read VERSION_CONFLICT. A
//   message's decision decides its other open reports with it, and so does that of a shop's details (the
//   contract's decideStudioMessageReport, decideStudioDetailsReport).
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

import { call } from "../../../../src/api.ts";
import {
  answerOf,
  clip,
  type CommandKey,
  commandOf,
  digestOf,
  keyFor,
  type Press,
  pressOf,
  REASON_MAX,
  unansweredAfter,
  unansweredOf,
} from "../../../../src/command.ts";
import {
  decisionBody,
  outcomeOf,
  reportIdOf,
  type DecisionBody,
  type Missing,
  type Typed,
} from "../../../../src/review-reports.ts";
import type { StudioOperation, StudioRole } from "../../../../src/roles.ts";
import { viewerRoles } from "../../../../src/viewer.ts";

/** What was reported: a review (S04 / Avis signalé), a thread's message (S04 / Message signalé), what a shop says of
 * a product (S04 / Détails signalés), or a Plan d'achat (S05), whose decision is the plan's. */
export const REPORT_KINDS = ["review", "message", "details", "plan"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** Each kind's decision: its operation and its path. */
const DECISIONS = {
  review: { operation: "decideStudioReviewReport", path: "/v1/studio/review-reports", act: "decision" },
  message: { operation: "decideStudioMessageReport", path: "/v1/studio/message-reports", act: "decision" },
  details: { operation: "decideStudioDetailsReport", path: "/v1/studio/details-reports", act: "decision" },
  plan: { operation: "decideStudioBuyingPlan", path: "/v1/studio/buying-plans", act: "decisions" },
} as const satisfies Readonly<
  Record<ReportKind, { readonly operation: StudioOperation; readonly path: string; readonly act: string }>
>;

/** What the operator read of a reported plan, which its decision is checked against (T54): the plan's version, and the
 * reports that waited. */
export interface PlanRead {
  readonly version: number;
  readonly reports: readonly string[];
}

/** The decision as the contract takes it: a plan's names the reports read, and « hidden », the choice that takes what
 * was reported away from everyone, is its removal. */
const bodyOf = (body: DecisionBody, read: PlanRead | null) =>
  read === null
    ? body
    : { outcome: body.outcome === "hidden" ? "removed" : "kept", report_ids: read.reports, reason: body.reason };

/** How the last send ended, as the page says it. */
export type Result =
  | { readonly kind: "done" }
  | { readonly kind: "missing"; readonly fields: readonly Missing[] }
  /** The decision to check before it's sent, or whose words are taken up again: nothing was sent. */
  | { readonly kind: "review" }
  | { readonly kind: "edit" }
  /** No answer: the decision may have been recorded. */
  | { readonly kind: "unknown" }
  /** STATE_CONFLICT: the report was decided meanwhile, or for a plan (VERSION_CONFLICT too) a report came; `uncertain`
   * when an attempt of this page's got no answer, so the decision recorded may be the operator's own. */
  | { readonly kind: "conflict"; readonly uncertain: boolean }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | { readonly kind: "forbidden"; readonly roles: readonly StudioRole[] | null; readonly reference: string };

export interface DecisionState {
  /** What was reported, and the report the key is for: a state from another report's page sends
   * nothing under its key. */
  readonly kind?: ReportKind;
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

/** The page's state before its first send: no key yet, its form holds its own (../../press-key.tsx). */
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
  const kind = REPORT_KINDS.find((known) => known === value["kind"]) ?? null;
  const report = reportIdOf(value["report"]);
  const command = commandOf(value["command"]);
  if (kind === null || report === null || command === null) return UNSENT;
  return { kind, report, command, ...unansweredOf(value["unanswered"]) };
}

const next = (state: DecisionState, reread = false): DecisionOutcome => ({ ended: false, state, reread });

/** Sends the decision on the `kind`'s `report` from what the form held. */
export async function decide(
  previous: DecisionState,
  kind: ReportKind,
  report: string,
  typed: Typed,
  token: string,
  mock: string | undefined,
  press: Press = pressOf(null),
  /** With a plan, and with a plan alone. */
  read: PlanRead | null = null,
): Promise<DecisionOutcome> {
  // A state from another report's page keeps nothing: its key is that report's.
  const from = previous.kind === kind && previous.report === report ? previous : UNSENT;
  const kept = {
    kind,
    report,
    ...(from.command === undefined ? {} : { command: from.command }),
    ...(from.unanswered === undefined ? {} : { unanswered: from.unanswered }),
  };
  const checked = decisionBody(typed);
  if ("missing" in checked)
    return next({ ...kept, last: { typed, result: { kind: "missing", fields: checked.missing } } });
  const body = bodyOf(checked.body, read);
  const version = read === null ? {} : { ifMatch: read.version };
  const command = await keyFor(from.command, await digestOf({ kind, report, body, ...version }), press);
  const { operation, path, act } = DECISIONS[kind];
  // The answer isn't read: the page reads the report again (`reread`).
  const result = await call<unknown>(operation, {
    method: "post",
    path: `${path}/${encodeURIComponent(report)}/${act}`,
    body,
    ...version,
    token,
    idempotencyKey: command.key,
    mock,
  });
  const unanswered = unansweredAfter(from.unanswered, command.key, answerOf(result), press);
  const base = { kind, report, command, ...(unanswered === undefined ? {} : { unanswered }) };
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
    case "VERSION_CONFLICT":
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
