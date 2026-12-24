"use server";
// S03's server actions (./steps.ts). `verificationStep` runs the dossier's forms (./flow.tsx): show a
// decision's check before the page's scripts run, or send the decision at the version the page
// showed. A decision recorded and a dossier changed meanwhile read it again (`refresh`), so the page
// never shows the one a lost answer or a conflict left behind. `readDocumentLink` asks for a
// document's link: the page calls it with the document's id and the reason only, outside the forms'
// state, so the link it answers never travels back here (T14). A session the API no longer takes is
// forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../src/decision.ts";
import { field } from "../../../../src/form.ts";
import { sessionOver } from "../../../../src/session-over.ts";
import { endSession } from "../../../../src/sign-out.ts";
import {
  decide,
  decisionOf,
  draftOf,
  idOf,
  readDocument,
  stateOf,
  versionOf,
  type Outcome,
  type ReadOutcome,
} from "./steps.ts";
import { formFor, review, type VerificationState } from "./verification-form.ts";

async function settle(form: FormData, outcome: Outcome): Promise<VerificationState> {
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function verificationStep(previous: unknown, form: FormData): Promise<VerificationState> {
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  // The step the form came from, as the browser sent it back: checked, never trusted.
  const from = stateOf(previous);
  const decision = decisionOf(field(form, "form"));
  const id = idOf(field(form, "verification"));
  const version = versionOf(field(form, "version"));
  // A form Studio's pages don't write does nothing: the page keeps what it shows.
  if (decision === null || id === null || version === null) return from;
  const draft = draftOf(decision, {
    activities: form.getAll("activity"),
    items: form.getAll("item"),
    reason: field(form, "reason"),
  });
  const at = formFor(from, decision, id, draft);
  const step = decisionStepOf(field(form, "step"));
  if (step !== "confirm") return review(at, step);
  return settle(form, await decide(at, version, session.access_token, await mockCookie(), pressOf(form)));
}

/** A document's link, or why there's none; when the session has ended, where the page goes. The
 * page is called directly rather than through a form, so the session's end comes back as an answer
 * the page acts on, not as Next's redirect thrown into its handler. */
export type DocumentLinkOutcome =
  | Exclude<ReadOutcome, { readonly kind: "ended" }>
  | { readonly kind: "ended"; readonly to: "/connexion?motif=session" };

export async function readDocumentLink(documentId: unknown, reason: unknown): Promise<DocumentLinkOutcome> {
  const id = idOf(documentId);
  if (id === null || typeof reason !== "string") return { kind: "gone" };
  const session = await sessionState();
  if (session === null) return { kind: "ended", to: "/connexion?motif=session" };
  const outcome = await readDocument(id, reason, session.access_token, await mockCookie());
  if (outcome.kind === "ended") {
    await endSession();
    return { kind: "ended", to: "/connexion?motif=session" };
  }
  return outcome;
}
