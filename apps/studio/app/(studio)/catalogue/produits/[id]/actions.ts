"use server";
// S02's server action for the steps on one catalog entry (./steps.ts): check the draft before
// publishing, check it again, publish it, open the discard's confirmation, discard it, or go back to
// the entry. The editor's save is its own page's (./modifier/actions.ts).
// A publication or a discard recorded, a conflict, a check run again, and every way back read the
// entry again (`refresh`), so the entry shown is never the one a lost answer or a conflict left
// behind. A form for another entry or version than its step was opened for sends
// nothing: the entry is read again and says it changed. A session the API no longer takes is
// forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { field } from "../../../../../src/form.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import {
  checkAgain,
  discard,
  ENTRY,
  openDiscard,
  openPreview,
  publish,
  sameTarget,
  stateOf,
  targetOf,
  tickedOf,
  type EntryState,
  type StepOutcome,
} from "./steps.ts";

async function settle(form: FormData, outcome: StepOutcome): Promise<EntryState> {
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function entryStep(previous: unknown, form: FormData): Promise<EntryState> {
  const intent = field(form, "intent");
  if (intent === "back") {
    // Back to the entry, read again.
    refresh();
    return ENTRY;
  }
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  const target = targetOf(field(form, "entry"), field(form, "version"));
  if (target === null) return from;
  if ((from.view === "preview" || from.view === "discard") && !sameTarget(from.target, target)) {
    // The page shows another entry or version than the step was opened for: nothing is sent.
    refresh();
    return { view: "entry", notice: "changed" };
  }
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const mock = await mockCookie();
  if (intent === "check" && from.view === "entry")
    return settle(form, await openPreview(target, session.access_token, mock));
  if (intent === "again" && from.view === "preview") {
    return settle(form, await checkAgain(from, field(form, "reason"), session.access_token, mock));
  }
  if (intent === "publish" && from.view === "preview") {
    const ticked = tickedOf(
      from.preview,
      form.getAll("not_duplicate").filter((v): v is string => typeof v === "string"),
    );
    return settle(form, await publish(from, ticked, field(form, "reason"), session.access_token, mock, pressOf(form)));
  }
  if (intent === "discard-open" && from.view === "entry") return openDiscard(target);
  if (intent === "discard" && from.view === "discard")
    return settle(form, await discard(from, session.access_token, mock, pressOf(form)));
  // A form that no longer fits the step (a second press queued behind a step that went through)
  // does nothing: the page keeps what it shows, a publication's record included, which stateOf
  // would drop. That state is the browser's own, sent back to it, and nothing is sent from it.
  return previous as EntryState;
}
