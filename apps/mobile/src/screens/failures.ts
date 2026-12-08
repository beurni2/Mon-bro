// The words for each way a sign-in step can fail (B02; ux §23). A wrong or expired code reads the
// same either way (F06), and no message says whether a number has an account (T21).
import { tb } from "../copy/index.ts";
import type { Failure } from "../signin/machine.ts";
import { countdown } from "../signin/clock.ts";

export function failureText(failure: Failure, step: "number" | "code", retryAfter: number | null): string {
  switch (failure) {
    case "invalid":
      return step === "number" ? tb("signin.numberInvalid") : tb("signin.codeInvalid");
    case "offline":
      return tb("signin.offline");
    case "rateLimited":
      return tb("signin.rateLimited", { time: countdown(retryAfter ?? 60) });
    case "unavailable":
      return tb("signin.unavailable");
  }
}
