// The decision shown for a check before it's sent, or its words taken up again: nothing is sent. Studio's server
// draws it for a form pressed before the page's scripts run, and the page itself after that.
import { decisionBody, type Typed } from "../../../../../../src/case-decision.ts";
import type { DecisionStep } from "../../../../../../src/decision.ts";
import type { DecideState, Ending } from "./steps.ts";

export function review(
  from: DecideState,
  typed: Typed,
  step: Exclude<DecisionStep, "confirm">,
  version: number,
  previewId: string,
  handedOver: boolean,
): DecideState {
  const built = decisionBody(typed, previewId, handedOver);
  const ending: Ending =
    step === "edit"
      ? { kind: "edit" }
      : built.ok
        ? { kind: "review", version }
        : { kind: "missing", fields: built.missing };
  return { ...from, last: { typed, ending } };
}
