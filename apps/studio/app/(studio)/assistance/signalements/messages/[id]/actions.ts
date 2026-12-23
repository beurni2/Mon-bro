"use server";
// S04 / Message signalé's server action (../../report-steps.ts): the decision on the report the form names, with
// what was chosen and typed. The report is read again after a decision recorded or found made, and
// after one gone (`refresh`), so the page shows what the API now says. A session the API no longer
// takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../../../src/decision.ts";
import { field } from "../../../../../../src/form.ts";
import { reportIdOf } from "../../../../../../src/review-reports.ts";
import { endSession } from "../../../../../../src/sign-out.ts";
import { review } from "../../report-check.ts";
import { decide, stateOf, typedOf, type DecisionState } from "../../report-steps.ts";

export async function decisionStep(previous: unknown, form: FormData): Promise<DecisionState> {
  const from = stateOf(previous);
  const report = reportIdOf(form.get("report"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (report === null) return from;
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const typed = typedOf({ outcome: form.get("outcome"), reason: field(form, "reason") });
  // Shown for a check first; only the check's own button sends it (src/decision.ts).
  const step = decisionStepOf(form.get("step"));
  if (step !== "confirm") return review(from, typed, step);
  const outcome = await decide(from, "message", report, typed, session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}
