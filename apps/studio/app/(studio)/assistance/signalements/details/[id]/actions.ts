"use server";
// S04 / Détails signalés' server actions: the decision on the report the form names, with what was chosen and typed
// (../../report-steps.ts), and the recording's address, asked for at the press and answered to that page alone
// (src/recording.ts; T14). The report is read again after a decision recorded or found made (`refresh`), so the page
// shows what the API now says. A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { decisionStepOf } from "../../../../../../src/decision.ts";
import { field } from "../../../../../../src/form.ts";
import { reportIdOf } from "../../../../../../src/review-reports.ts";
import { hearRecording, type Hearing } from "../../../../../../src/recording.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { signedIn, type Shown } from "../../../../signed-step.ts";
import { review } from "../../report-check.ts";
import { decide, stateOf, typedOf, type DecisionState } from "../../report-steps.ts";

export async function decisionStep(previous: unknown, form: FormData): Promise<DecisionState> {
  const from = stateOf(previous);
  const report = reportIdOf(form.get("report"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (report === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const typed = typedOf({ outcome: form.get("outcome"), reason: field(form, "reason") });
  // Shown for a check first; only the check's own button sends it (src/decision.ts).
  const step = decisionStepOf(form.get("step"));
  if (step !== "confirm") return review(from, typed, step);
  const outcome = await decide(from, "details", report, typed, session.access_token, await mockCookie(), pressOf(form));
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}

/** Where to hear the recording of the reported details, for the operator who pressed. */
export async function hear(reportId: unknown): Promise<Shown<Hearing>> {
  const report = reportIdOf(reportId);
  if (report === null) return { kind: "gone" };
  return signedIn<Hearing>(({ token, mock }) => hearRecording(report, token, mock, storageOrigin()));
}
