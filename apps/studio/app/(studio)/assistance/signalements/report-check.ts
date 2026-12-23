// A report's decision before it's sent (studio §4.4, "Decision review"; src/decision.ts): what it lacks,
// or its words to check; or its words again, to change them. Nothing goes to the API, and an attempt in
// doubt stays so. The page does it itself, with nothing to wait for (./report-decision.tsx); before its
// scripts run, Studio's server does (messages/[id]/actions.ts, avis/[id]/actions.ts). So nothing here
// may be the server's alone.
import { decisionBody, type Typed } from "../../../../src/review-reports.ts";
import type { DecisionState, Result } from "./report-steps.ts";

export function review(from: DecisionState, typed: Typed, step: "review" | "edit"): DecisionState {
  const checked = decisionBody(typed);
  const result: Result =
    step === "edit"
      ? { kind: "edit" }
      : "missing" in checked
        ? { kind: "missing", fields: checked.missing }
        : { kind: "review" };
  return { ...from, last: { typed, result } };
}
