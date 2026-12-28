"use server";
// S04 / Dossier's server action (./steps.ts): one step on the case, named by the form sent, at the
// version and read time the page showed, with what was typed. A decision is shown for a check first,
// and sent only by the check's own button (src/decision.ts). The case is read again after a step
// that changed it or found it changed (`refresh`), so the page shows what the API now says. A session
// the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../../src/decision.ts";
import { field } from "../../../../../src/form.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { act, actionOf, caseIdOf, caseStateOf, instantOf, typedOf, versionOf, type CaseActionState } from "./steps.ts";
import { isDecided, review } from "./check.ts";

export async function caseStep(previous: unknown, form: FormData): Promise<CaseActionState> {
  const from = caseStateOf(previous);
  const action = actionOf(field(form, "action"));
  const caseId = caseIdOf(field(form, "case"));
  const version = versionOf(field(form, "version"));
  const readAt = instantOf(field(form, "read-at"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (action === null || caseId === null || version === null || readAt === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const typed = typedOf({
    text: field(form, "text"),
    message: form.has("message") ? field(form, "message") : null,
    reason: field(form, "reason"),
    outcome: form.get("outcome"),
    question: form.get("question"),
    look: form.get("look"),
  });
  const step = decisionStepOf(form.get("step"));
  if (isDecided(action) && step !== "confirm") {
    return review(from, action, typed, step, readAt);
  }
  const outcome = await act(
    from,
    action,
    caseId,
    version,
    readAt,
    typed,
    session.access_token,
    await mockCookie(),
    pressOf(form),
  );
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
