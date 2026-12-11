"use server";
// S02 / Archivage's server action, one for the page's forms (./steps.ts): preview archiving the
// entry again, or archive it with the operator's reason. Every form names the entry the page shows
// (`entry`), and the step it came from is checked for that entry. Nothing reads the page again: an
// archive made shows its outcome until "Revenir à l'entrée" reads the entry. A session the API no
// longer takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryIdOf } from "../../../../../../src/entries.ts";
import { endSession } from "../../../../../../src/sign-out.ts";
import { applyArchive, previewArchive, staleFrom, stateOf, type ArchiveState, type Outcome } from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: Outcome): Promise<ArchiveState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  return outcome.state;
}

export async function archiveStep(previous: unknown, form: FormData): Promise<ArchiveState> {
  const entryId = entryIdOf(field(form, "entry"));
  // A form that names no entry Studio would send does nothing: the page keeps what it shows.
  if (entryId === null) return previous as ArchiveState;
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous, entryId);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  const intent = field(form, "intent");
  const reason = field(form, "reason");
  // A preview whose time ran out shows "Aperçu périmé" in the page alone (./flow.tsx), so its new
  // preview is asked from the preview step, as from that out-of-date one.
  if (intent === "preview" && from.view !== "decided" && from.view !== "archived" && from.view !== "refused") {
    const start = from.view === "preview" ? staleFrom(from, reason) : from;
    return settle(await previewArchive(start, entryId, reason, session.access_token, mock));
  }
  if (intent === "archive" && from.view === "preview") {
    return settle(await applyArchive(from, reason, session.access_token, mock));
  }
  // A form that no longer fits the step (a second press queued behind an archive that went
  // through) does nothing: the page keeps what it shows. That state is the browser's own.
  return previous as ArchiveState;
}
