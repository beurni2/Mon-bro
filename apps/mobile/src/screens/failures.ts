// The words for each way a sign-in step can fail (B02; ux §23; handoff 2's F02 to F04). A wrong or
// expired code reads the same either way (F06), and no message says whether a number has an account
// (T21). A rate limit shows the server's wait as it runs down, and "plus tard" when the server gave
// none: the app never invents a wait. Offline or with the service down, the panel says what was
// kept, by what failed: the number for a code asked for, the code for a code being checked.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import { tb } from "../copy/index.ts";
import type { Action, Failure } from "../signin/machine.ts";
import { countdown } from "../signin/clock.ts";

/** A wait as the buyer reads it: "00:42" under an hour (F07's shape), whole hours ("24 h") above. */
export function waitText(seconds: number): string {
  return seconds < 3600 ? countdown(seconds) : tb("signin.waitHours", { count: Math.ceil(seconds / 3600) });
}

/** Too many tries, as a buyer's write says it (B07, B08, F11, F27): the server's wait as it gave it,
 * or "plus tard" when it gave none; the app never invents one. */
export function tooManyTitle(wait: number | null): string {
  return wait === null ? tb("manage.rateLimitedLater") : tb("manage.rateLimited", { time: waitText(wait) });
}

/** The failures that belong to the field the person typed in, shown and announced there. */
export const onField = (failure: Failure | null) => failure === "invalid" || failure === "incomplete";

/** A failure that stops the step until it's tried again: "Réessayer" takes the dock's place. */
export const stops = (failure: Failure | null) => failure === "offline" || failure === "unavailable";

/** The field's own words for a refused number or code. */
export function fieldText(failure: "invalid" | "incomplete", step: "number" | "code"): string {
  if (failure === "incomplete") return tb("signin.codeIncomplete");
  return step === "number" ? tb("signin.numberInvalid") : tb("signin.codeInvalid");
}

export type PanelText = { title: string; body?: string | undefined };

/** The panel's words for a failure no field is at fault for (F02, F03, F04). */
export function panelText(
  failure: "offline" | "unavailable" | "rateLimited",
  action: Action,
  waitLeft: number,
): PanelText {
  const kept = action === "verify" ? "Code" : "Number";
  switch (failure) {
    case "offline":
      return { title: tb("signin.offlineTitle"), body: tb(`signin.offline${kept}`) };
    case "unavailable":
      return { title: tb("signin.unavailableTitle"), body: tb(`signin.unavailable${kept}`) };
    case "rateLimited":
      return waitLeft > 0
        ? { title: tb("signin.rateLimited", { time: waitText(waitLeft) }), body: tb("signin.rateLimitedBody") }
        : { title: tb("signin.rateLimitedLater") };
  }
}

/** What a screen reader says once when the panel appears: its title, then its line. */
export const spoken = (text: PanelText) => (text.body ? `${text.title} ${text.body}` : text.title);

/** "Dernier essai · 2 décembre à 08:40": the phone's clock when the refusal arrived, in branch time
 * (FQ29), and the full date for a screen reader (T4). Offline, the try never reached the server, so
 * no server time exists to give; a refusal the server sent could carry its own time, but the line
 * decides nothing (T1), and one source keeps every failure alike. */
export function lastTry(failedAt: number): { text: string; spoken: string } {
  const at = new Date(failedAt);
  return {
    text: tb("signin.lastTry", { when: formatDateTime(at, { now: at }) }),
    spoken: tb("signin.lastTry", { when: formatFullDateTime(at) }),
  };
}
