"use server";
// S02 / Indexation / Échec's server action (./steps.ts): the retry of the job the form names, at the
// version it names, with the reason. The page is read again after the retry, a job no longer failed or
// a version conflict (`refresh`), so the job it shows is the API's now. A session the API no longer
// takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { field } from "../../../../../src/form.ts";
import { jobIdOf, retryTypedOf } from "../../../../../src/indexing.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { fromForm, retry, stateOf, versionOf, type RetryState } from "./steps.ts";

export async function retryStep(previous: unknown, form: FormData): Promise<RetryState> {
  const job = jobIdOf(form.get("job"));
  const version = versionOf(form.get("version"));
  // A form Studio wouldn't send, or one sent from a step that has no form (a second press queued
  // behind a retry that went through), does nothing: the page keeps what it shows, which is the
  // browser's own.
  if (job === null || version === null || !fromForm(previous)) return previous as RetryState;
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous, job);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const typed = retryTypedOf({ reason: field(form, "reason") });
  const outcome = await retry(from, version, typed, session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}
