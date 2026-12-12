"use server";
// S04 / Dossier's server action (./steps.ts): one step on the case, named by the form sent, at the
// version and read time the page showed, with what was typed. The case is read again after a step
// that changed it or found it changed (`refresh`), so the page shows what the API now says. A session
// the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { act, actionOf, caseIdOf, caseStateOf, instantOf, typedOf, versionOf, type CaseActionState } from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function caseStep(previous: unknown, form: FormData): Promise<CaseActionState> {
  const from = caseStateOf(previous);
  const action = actionOf(field(form, "action"));
  const caseId = caseIdOf(field(form, "case"));
  const version = versionOf(field(form, "version"));
  const readAt = instantOf(field(form, "read-at"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (action === null || caseId === null || version === null || readAt === null) return from;
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const outcome = await act(
    from,
    action,
    caseId,
    version,
    readAt,
    typedOf({
      text: form.get("text"),
      message: form.get("message"),
      reason: form.get("reason"),
      outcome: form.get("outcome"),
    }),
    session.access_token,
    await mockCookie(),
  );
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}
