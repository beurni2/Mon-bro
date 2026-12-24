"use server";
// S01's geography forms, one server action for the page's steps (./steps.ts): preview a change,
// apply it with the operator's reason, or go back to the list. Going back, or a step that changed
// what the list shows, reads it again (`refresh`); a session the API no longer takes is forgotten, and
// the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { field } from "../../../../src/form.ts";
import { sessionOver } from "../../../../src/session-over.ts";
import { applyChange, LIST, pickedOf, previewChange, stateOf, type GeographyState, type Outcome } from "./steps.ts";

async function settle(form: FormData, outcome: Outcome): Promise<GeographyState> {
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function geographyStep(previous: GeographyState, form: FormData): Promise<GeographyState> {
  const intent = field(form, "intent");
  if (intent === "cancel") {
    refresh();
    return LIST;
  }
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const mock = await mockCookie();
  if (intent === "preview") {
    const picked = pickedOf(field(form, "target"));
    if (picked === null) return previous;
    return settle(form, await previewChange(from, picked, field(form, "reason"), session.access_token, mock));
  }
  if (intent === "apply" && from.view === "preview") {
    return settle(form, await applyChange(from, field(form, "reason"), session.access_token, mock, pressOf(form)));
  }
  // A form that no longer fits the step (a second press queued behind a change that went through)
  // does nothing: the page keeps what it shows.
  return previous;
}
