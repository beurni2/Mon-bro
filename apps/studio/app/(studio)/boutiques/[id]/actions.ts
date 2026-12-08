"use server";
// S03's server actions (./steps.ts). `verificationStep` runs the dossier's forms: open a decision's
// form, send the decision, or go back to the dossier; a decision recorded, or a dossier that changed
// under it, reads the dossier again (`refresh`). `readDocumentLink` asks for a document's link: the
// page calls it with the document's id and the reason only, outside the forms' state, so the link
// it answers never travels back here (T14). A session the API no longer takes is forgotten, and the
// sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { endSession } from "../../../../src/sign-out.ts";
import {
  decide,
  clip,
  draftOf,
  formOf,
  idOf,
  openForm,
  readDocument,
  stateOf,
  versionOf,
  type Outcome,
  type ReadOutcome,
  type VerificationState,
} from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function signedOut(): Promise<never> {
  await endSession();
  redirect("/connexion?motif=session");
}

async function settle(outcome: Outcome): Promise<VerificationState> {
  if (outcome.ended) return signedOut();
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function verificationStep(previous: VerificationState, form: FormData): Promise<VerificationState> {
  const intent = field(form, "intent");
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  if (intent === "back") {
    // "Recharger le dossier" (F44) keeps the reason typed for the next decision.
    const kept = previous.view === "conflict" && typeof previous.reason === "string" ? previous.reason : "";
    return { view: "dossier", reason: clip(kept, 600) };
  }
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  if (intent === "open") {
    const view = formOf(field(form, "form"));
    return view === null ? previous : openForm(from, view);
  }
  if (intent === "decide" && from.view !== "dossier") {
    const id = idOf(field(form, "verification"));
    const version = versionOf(field(form, "version"));
    if (id === null || version === null) return previous;
    const draft = draftOf(from.view, {
      decision: field(form, "decision"),
      activities: form.getAll("activity"),
      items: form.getAll("item"),
      reason: field(form, "reason"),
    });
    return settle(await decide(from, draft, id, version, session.access_token, await mockCookie()));
  }
  // A form that no longer fits the step (a second press queued behind a decision that went through)
  // does nothing: the page keeps what it shows.
  return previous;
}

export async function readDocumentLink(documentId: unknown, reason: unknown): Promise<ReadOutcome> {
  const id = idOf(documentId);
  if (id === null || typeof reason !== "string") return { kind: "gone" };
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const outcome = await readDocument(id, reason, session.access_token, await mockCookie());
  if (outcome.kind === "ended") return signedOut();
  return outcome;
}
