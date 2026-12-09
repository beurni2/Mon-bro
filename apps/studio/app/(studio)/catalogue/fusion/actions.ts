"use server";
// S02's merge forms, one server action for the page's steps (./steps.ts): preview a merge, merge
// with the operator's reason, or go back to the choice of the two variants. A step that changed
// what the page shows reads it again (`refresh`); a session the API no longer takes is forgotten,
// and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { endSession } from "../../../../src/sign-out.ts";
import { idOf } from "../../../../src/catalog.ts";
import {
  applyMerge,
  CHOOSE,
  checksOf,
  previewMerge,
  staleFrom,
  stateOf,
  type MergeState,
  type Outcome,
} from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: Outcome): Promise<MergeState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function mergeStep(previous: unknown, form: FormData): Promise<MergeState> {
  const intent = field(form, "intent");
  if (intent === "cancel") {
    refresh();
    return CHOOSE;
  }
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  // A preview whose time ran out shows "Aperçu périmé" in the page alone (./flow.tsx), so its new
  // preview is asked from the preview step, as from that out-of-date one.
  if (intent === "preview" && (from.view === "choose" || from.view === "stale" || from.view === "preview")) {
    const source = idOf(field(form, "source"));
    const target = idOf(field(form, "target"));
    if (source === null || target === null || source === target) return from;
    const reason = field(form, "reason");
    const start = from.view === "preview" ? staleFrom(from, reason) : from;
    return settle(await previewMerge(start, source, target, reason, session.access_token, mock));
  }
  if (intent === "merge" && from.view === "preview") {
    const checks = checksOf(form.getAll("check"));
    return settle(await applyMerge(from, checks, field(form, "reason"), session.access_token, mock));
  }
  // A form that no longer fits the step (a second press queued behind a merge that went through)
  // does nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  return previous as MergeState;
}
