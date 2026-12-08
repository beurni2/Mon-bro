// The words for each way a sign-in step can fail (B02; ux §23). A wrong or expired code reads the
// same either way (F06), and no message says whether a number has an account (T21). A rate limit
// shows the server's wait as it runs down, and "plus tard" when the server gave none: the app
// never invents a wait.
import { tb } from "../copy/index.ts";
import type { Failure } from "../signin/machine.ts";
import { countdown } from "../signin/clock.ts";

/** A wait as the buyer reads it: "00:42" under an hour (F07's shape), whole hours ("24 h") above. */
export function waitText(seconds: number): string {
  return seconds < 3600 ? countdown(seconds) : tb("signin.waitHours", { count: Math.ceil(seconds / 3600) });
}

/** The failures that belong to the field the person typed in, shown and announced there. */
export const onField = (failure: Failure | null) => failure === "invalid" || failure === "incomplete";

export function failureText(failure: Failure, step: "number" | "code", waitLeft: number): string {
  switch (failure) {
    case "invalid":
      return step === "number" ? tb("signin.numberInvalid") : tb("signin.codeInvalid");
    case "incomplete":
      return tb("signin.codeIncomplete");
    case "offline":
      return tb("signin.offline");
    case "rateLimited":
      return waitLeft > 0 ? tb("signin.rateLimited", { time: waitText(waitLeft) }) : tb("signin.rateLimitedLater");
    case "unavailable":
      return tb("signin.unavailable");
  }
}
