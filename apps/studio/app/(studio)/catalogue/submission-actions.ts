"use server";
// The server action of a proposal's and a suggestion's forms (./submission-flow.tsx): look for a
// published entry, show the decision's check before the page's scripts run, or send the decision at
// the version the page showed (./submission-steps.ts). A decision recorded and a submission changed
// meanwhile read it again (`refresh`), so the page never shows the one a lost answer or a conflict left
// behind. A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { idOf } from "../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { decisionStepOf } from "../../../src/decision.ts";
import { field } from "../../../src/form.ts";
import { endSession } from "../../../src/sign-out.ts";
import { chooses } from "../../../src/submission-decision.ts";
import { sourceOf } from "../../../src/submissions.ts";
import { formFor, review, type SubmissionState } from "./submission-form.ts";
import { decide, draftOf, findEntries, outcomeOf, stateOf, versionOf, type StepOutcome } from "./submission-steps.ts";

async function settle(outcome: StepOutcome): Promise<SubmissionState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function submissionStep(previous: unknown, form: FormData): Promise<SubmissionState> {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  // The step the form came from, as the browser sent it back: checked, never trusted.
  const from = stateOf(previous);
  const source = sourceOf(field(form, "source"));
  const id = idOf(field(form, "submission"));
  const version = versionOf(field(form, "version"));
  const outcome = source === null ? null : outcomeOf(source, field(form, "form"));
  // A form Studio's pages don't write does nothing: the page keeps what it shows.
  if (source === null || id === null || version === null || outcome === null) return from;
  const draft = draftOf(outcome, {
    entry: field(form, "entry"),
    asDescribed: field(form, "as_described"),
    message: field(form, "message"),
    reason: field(form, "reason"),
  });
  const at = formFor(from, outcome, { source, id }, draft);
  const mock = await mockCookie();
  const asked = field(form, "step");
  if (asked === "search") {
    return chooses(outcome) ? settle(await findEntries(at, field(form, "q"), version, session.access_token, mock)) : at;
  }
  const step = decisionStepOf(asked);
  // Checked at the version the page showed: if it moves before the send, the send says so first.
  if (step !== "confirm") return review({ ...at, seen: at.seen ?? version }, step);
  return settle(await decide(at, version, session.access_token, mock));
}
