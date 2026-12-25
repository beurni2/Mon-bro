// A case's decision before it's sent (studio §4.4, "Decision review"; src/decision.ts): what it lacks,
// or its words to check; or its words again, to change them. Nothing goes to the API, and a step still
// in doubt stays so. The page does it itself, with nothing to wait for (./case-actions.tsx); before its
// scripts run, Studio's server does (./actions.ts). So nothing here may be the server's alone.
import { actionBody, type CaseAction, type Typed } from "../../../../../src/cases.ts";
import { REASON_MAX } from "../../../../../src/command.ts";
import type { CaseActionState, Result } from "./steps.ts";

/** The actions checked before they're sent: an admin's. */
export const DECISIONS = ["resolve", "answer_appeal", "answer_shop"] as const satisfies readonly CaseAction[];
export type Decided = (typeof DECISIONS)[number];
export const isDecided = (action: CaseAction): action is Decided => DECISIONS.some((decided) => decided === action);

export function review(
  from: CaseActionState,
  action: Decided,
  typed: Typed,
  step: "review" | "edit",
  readAt: string,
): CaseActionState {
  const built = actionBody(action, typed, REASON_MAX, readAt);
  const result: Result =
    step === "edit" ? { kind: "edit" } : built.ok ? { kind: "review" } : { kind: "missing", fields: built.missing };
  return {
    commands: from.commands,
    unanswered: from.unanswered,
    doubts: from.doubts,
    last: { action, typed, result },
  };
}
