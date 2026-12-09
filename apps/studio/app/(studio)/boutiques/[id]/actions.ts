"use server";
// S03's server actions (./steps.ts). `verificationStep` runs the dossier's forms: open a decision's
// form, send the decision, or go back to the dossier; a decision recorded, a dossier that changed
// under it, and every way back read the dossier again (`refresh`), so the dossier shown is never
// the one a lost answer or a conflict left behind. `readDocumentLink` asks for a document's link: the
// page calls it with the document's id and the reason only, outside the forms' state, so the link
// it answers never travels back here (T14). A session the API no longer takes is forgotten, and the
// sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { endSession } from "../../../../src/sign-out.ts";
import {
  decide,
  draftOf,
  formOf,
  idOf,
  keptAfter,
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

export async function verificationStep(previous: unknown, form: FormData): Promise<VerificationState> {
  const intent = field(form, "intent");
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  if (intent === "back") {
    // Back to the dossier, read again; "Recharger le dossier" (F44) keeps the reason typed, for the
    // form and decision it was typed in.
    refresh();
    return { view: "dossier", kept: keptAfter(previous) };
  }
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  if (intent === "open" && from.view === "dossier") {
    const view = formOf(field(form, "form"));
    const id = idOf(field(form, "verification"));
    const version = versionOf(field(form, "version"));
    if (view === null || id === null || version === null) return from;
    return openForm(from, view, id, version);
  }
  if (intent === "decide" && from.view !== "dossier") {
    const draft = draftOf(from.view, {
      decision: field(form, "decision"),
      activities: form.getAll("activity"),
      items: form.getAll("item"),
      reason: field(form, "reason"),
    });
    return settle(await decide(from, draft, session.access_token, await mockCookie()));
  }
  // A form that no longer fits the step (a second press queued behind a decision that went through)
  // does nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  return previous as VerificationState;
}

/** A document's link, or why there's none; when the session has ended, where the page goes. The
 * page is called directly rather than through a form, so the session's end comes back as an answer
 * the page acts on, not as Next's redirect thrown into its handler. */
export type DocumentLinkOutcome =
  | Exclude<ReadOutcome, { readonly kind: "ended" }>
  | { readonly kind: "ended"; readonly to: "/connexion" | "/connexion?motif=session" };

export async function readDocumentLink(documentId: unknown, reason: unknown): Promise<DocumentLinkOutcome> {
  const id = idOf(documentId);
  if (id === null || typeof reason !== "string") return { kind: "gone" };
  const session = await sessionState();
  if (session === null) return { kind: "ended", to: "/connexion" };
  const outcome = await readDocument(id, reason, session.access_token, await mockCookie());
  if (outcome.kind === "ended") {
    await endSession();
    return { kind: "ended", to: "/connexion?motif=session" };
  }
  return outcome;
}
