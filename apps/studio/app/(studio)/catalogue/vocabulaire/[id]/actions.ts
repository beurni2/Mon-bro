"use server";
// S02 / Vocabulaire / Terme's server action (./steps.ts): the retirement of the term the form names, at
// the version it names, with the reason. The page is read again after the retirement, a term retired
// meanwhile or a version conflict (`refresh`), so the term and its history it shows are the API's now.
// A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { field } from "../../../../../src/form.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { retireTypedOf, termIdOf } from "../../../../../src/vocabulary.ts";
import { fromForm, retire, stateOf, versionOf, type RetireState } from "./steps.ts";

export async function retireStep(previous: unknown, form: FormData): Promise<RetireState> {
  const term = termIdOf(form.get("term"));
  const version = versionOf(form.get("version"));
  // A form Studio wouldn't send, or one sent from a step that has no form (a second press queued
  // behind a retirement that went through), does nothing: the page keeps what it shows, which is the
  // browser's own.
  if (term === null || version === null || !fromForm(previous)) return previous as RetireState;
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous, term);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const typed = retireTypedOf({ reason: field(form, "reason") });
  const outcome = await retire(from, version, typed, session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}
