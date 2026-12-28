"use server";
// S02 / Photo retirée's server action (./steps.ts): the revocation of the image the form names, at the version it
// names, with the reason and the tick (src/revocation.ts revokeTypedOf). The page is read again after a conflict
// (`refresh`), so the entries it shows are the API's now. A session the API no longer takes is forgotten, and the
// sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../../src/cookies.ts";
import { field } from "../../../../../../../src/form.ts";
import { photoIdOf } from "../../../../../../../src/photos.ts";
import { revokeTypedOf } from "../../../../../../../src/revocation.ts";
import { sessionOver } from "../../../../../../../src/session-over.ts";
import { fromForm, revoke, stateOf, versionOf, type RevokeState } from "./steps.ts";

export async function revokeStep(previous: unknown, form: FormData): Promise<RevokeState> {
  const image = photoIdOf(form.get("image"));
  const version = versionOf(form.get("version"));
  // A form Studio wouldn't send, or one sent from a step that has no form (a second press queued
  // behind a revocation that went through), does nothing: the page keeps what it shows, which is
  // the browser's own.
  if (image === null || version === null || !fromForm(previous)) return previous as RevokeState;
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous, image);
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const typed = revokeTypedOf({ confirm: form.get("confirm"), reason: field(form, "reason") });
  const outcome = await revoke(from, version, typed, session.access_token, await mockCookie(), pressOf(form));
  if (outcome.ended) return sessionOver(form);
  const { state } = outcome;
  // Once it's withdrawn, none of the pages kept for the browser's way back still shows it. A receipt that couldn't be
  // read leaves the page as it was: the products it names are the ones read before the send.
  if (outcome.reread || (state.view === "revoked" && state.revocation !== null)) refresh();
  return state;
}
