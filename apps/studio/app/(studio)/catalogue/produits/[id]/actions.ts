"use server";
// S02's server action for one catalog entry's forms (./steps.ts): check the draft before publishing,
// check it again, publish it, open the discard's confirmation, discard it, or go back to the entry.
// A discard recorded, a conflict, and every way back read the entry again (`refresh`), so the entry
// shown is never the one a lost answer or a conflict left behind; a publication keeps the entry as
// read, which says what it changed (F21), until "Ouvrir l'entrée publiée" goes back. A session the API
// no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import {
  discard,
  ENTRY,
  openDiscard,
  openPreview,
  publish,
  stateOf,
  targetOf,
  tickedOf,
  type EntryState,
  type StepOutcome,
} from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: StepOutcome): Promise<EntryState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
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
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  if (intent === "check" && from.view === "entry") return settle(await openPreview(target, session.access_token, mock));
  if (intent === "again" && from.view === "preview") {
    return settle(await openPreview(target, session.access_token, mock));
  }
  if (intent === "publish" && from.view === "preview") {
    const ticked = tickedOf(
      from.preview,
      form.getAll("not_duplicate").filter((v): v is string => typeof v === "string"),
    );
    return settle(await publish(from, target, ticked, field(form, "reason"), session.access_token, mock));
  }
  if (intent === "discard-open" && from.view === "entry") return openDiscard();
  if (intent === "discard" && from.view === "discard")
    return settle(await discard(from, target, session.access_token, mock));
  // A form that no longer fits the step (a second press queued behind a step that went through)
  // does nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  return previous as EntryState;
}
