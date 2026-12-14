"use server";
// S02's server action for a buyer's suggestion's forms (./steps.ts): open a decision's form, look for
// a published entry, send the decision at the version the page showed, or go back to the suggestion.
// A decision recorded, a suggestion changed meanwhile, and every way back read the suggestion again
// (`refresh`), so the suggestion shown is never the one a lost answer or a conflict left behind. A
// session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { idOf } from "../../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import {
  decide,
  draftOf,
  findEntries,
  formOf,
  openForm,
  stateOf,
  SUGGESTION,
  versionOf,
  type FormState,
  type StepOutcome,
  type SuggestionState,
} from "./steps.ts";

const isForm = (state: SuggestionState): state is FormState => "command" in state;

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: StepOutcome): Promise<SuggestionState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function suggestionStep(previous: unknown, form: FormData): Promise<SuggestionState> {
  const intent = field(form, "intent");
  if (intent === "back") {
    // Back to the suggestion, read again.
    refresh();
    return SUGGESTION;
  }
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  if (intent === "open" && from.view === "suggestion") {
    const view = formOf(field(form, "form"));
    const id = idOf(field(form, "suggestion"));
    if (view === null || id === null) return from;
    return openForm(view, id, versionOf(field(form, "version")));
  }
  // A form decides the suggestion its page shows: a state sent back for another one does nothing.
  if ((intent === "search" || intent === "decide") && isForm(from) && field(form, "suggestion") === from.suggestion) {
    const draft = draftOf(from.view, {
      entry: field(form, "entry"),
      message: field(form, "message"),
      reason: field(form, "reason"),
    });
    const mock = await mockCookie();
    // The suggestion's version the page showed, for `If-Match`.
    const version = versionOf(field(form, "version"));
    if (intent === "search") {
      // Only a resolution looks for an entry.
      if (from.view !== "resolve") return previous as SuggestionState;
      return settle(await findEntries(from, draft, field(form, "q"), version, session.access_token, mock));
    }
    return settle(await decide(from, draft, version, session.access_token, mock));
  }
  // A form that no longer fits the step (a second press queued behind a decision that went through)
  // does nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  return previous as SuggestionState;
}
