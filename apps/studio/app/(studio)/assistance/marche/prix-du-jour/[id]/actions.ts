"use server";
// S05 / Contrôle de prix's server action (./steps.ts): the result of the price the form names, with what
// was chosen and typed. The price is read again after a result recorded or found made (`refresh`), so the
// page shows what the API now says. A session the API no longer takes is forgotten, and the sign-in says
// so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../../../src/decision.ts";
import { field } from "../../../../../../src/form.ts";
import { checkIdOf } from "../../../../../../src/price-checks.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { review } from "./review.ts";
import { keyed, record, stateOf, typedOf, type CheckState } from "./steps.ts";

export async function checkStep(previous: unknown, form: FormData): Promise<CheckState> {
  const from = stateOf(previous);
  const check = checkIdOf(form.get("check"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (check === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const typed = typedOf({ outcome: form.get("outcome"), note: field(form, "note") });
  // Shown for a check first; only the check's own button sends it (src/decision.ts).
  const step = decisionStepOf(form.get("step"));
  if (step !== "confirm") return review(await keyed(from, check, typed, pressOf(form)), typed, step);
  const outcome = await record(from, check, typed, session.access_token, await mockCookie(), pressOf(form));
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
