"use server";
// S05 / Demande's server action, one for the page's forms (./steps.ts): choose to dismiss the open
// reports, dismiss them, preview the removal (again), remove the request, or go back to the request
// as the API now says it ("Choisir une autre décision", "Relire la demande", "Voir le dossier de
// modération"), which reads it again. Every form names the request the page shows (`intent`), and the
// step it came from is checked for that request. A session the API no longer takes is forgotten, and
// the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { intentIdOf } from "../../../../src/intents.ts";
import { endSession } from "../../../../src/sign-out.ts";
import {
  applyDismissal,
  applyRemoval,
  dismissalFrom,
  previewRemoval,
  reportsOf,
  staleFrom,
  stateOf,
  type ModerationState,
  type Outcome,
} from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: Outcome): Promise<ModerationState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  return outcome.state;
}

export async function moderationStep(previous: unknown, form: FormData): Promise<ModerationState> {
  const intentId = intentIdOf(field(form, "intent"));
  // A form that names no request Studio would send does nothing: the page keeps what it shows.
  if (intentId === null) return previous as ModerationState;
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous, intentId);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  const step = field(form, "step");
  const reason = field(form, "reason");
  if (step === "reread") {
    // The request as the API now says it, and its decisions from the start.
    refresh();
    return { view: "start", intentId };
  }
  if (step === "dismissal" && from.view === "start") {
    // The open reports the page read: none, or ones Studio wouldn't send, keep the page as it is.
    const reports = reportsOf(form.getAll("report"));
    return reports === null ? from : dismissalFrom(intentId, reports, reason);
  }
  if (step === "dismiss" && from.view === "dismissal") {
    return settle(await applyDismissal(from, reason, session.access_token, mock));
  }
  // A preview whose time ran out shows "Aperçu périmé" in the page alone (./flow.tsx), so its new
  // preview is asked from the preview step, as from that out-of-date one.
  if (step === "preview" && (from.view === "start" || from.view === "stale" || from.view === "preview")) {
    const start = from.view === "preview" ? staleFrom(from, reason) : from;
    return settle(await previewRemoval(start, intentId, reason, session.access_token, mock));
  }
  if (step === "remove" && from.view === "preview") {
    return settle(await applyRemoval(from, reason, session.access_token, mock));
  }
  // A form that no longer fits the step (a second press queued behind a decision that went through)
  // does nothing: the page keeps what it shows. That state is the browser's own.
  return previous as ModerationState;
}
