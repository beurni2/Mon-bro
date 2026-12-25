// The new refund shown for a check before it's sent, or its reason taken up again: nothing is sent. Studio's
// server draws it for a form pressed before the page's scripts run, and the page itself after that.
import { cleanReason } from "../../../../../src/command.ts";
import type { DecisionStep } from "../../../../../src/decision.ts";
import type { Typed } from "../../../../../src/refunds.ts";
import type { Ending, RefundState } from "./steps.ts";

export function review(from: RefundState, typed: Typed, step: Exclude<DecisionStep, "confirm">): RefundState {
  const ending: Ending =
    step === "edit"
      ? { kind: "edit" }
      : cleanReason(typed.reason) === null
        ? { kind: "missing", fields: ["reason"] }
        : { kind: "review" };
  return { ...from, last: { action: "relaunch", typed, ending } };
}
