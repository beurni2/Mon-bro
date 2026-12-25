// A check's result before it's sent (studio §4.4, "Decision review"; src/decision.ts): what the form
// lacks, or the result to check; or its words again, to change them. Nothing goes to the API, and an
// attempt in doubt stays so. The page does it itself, with nothing to wait for (./flow.tsx); before its
// scripts run, Studio's server does (./actions.ts). So nothing here may be the server's alone.
import { resultBody, type Typed } from "../../../../../../src/price-checks.ts";
import type { CheckState, Ending } from "./steps.ts";

export function review(from: CheckState, typed: Typed, step: "review" | "edit"): CheckState {
  const checked = resultBody(typed);
  const ending: Ending =
    step === "edit"
      ? { kind: "edit" }
      : "missing" in checked
        ? { kind: "missing", fields: checked.missing }
        : { kind: "review" };
  return { ...from, last: { typed, ending } };
}
