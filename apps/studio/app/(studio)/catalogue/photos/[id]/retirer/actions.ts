"use server";
// S02 / Photo retirée's server action (./steps.ts): the revocation of the image the form names, at the
// version it names, with the reason, the replacement chosen and the tick (src/revocation.ts
// revokeTypedOf). The page is read again after a conflict or a replacement refused (`refresh`), so the
// entries and the replacements it shows are the API's now. A session the API no longer takes is
// forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { field } from "../../../../../../src/form.ts";
import { photoIdOf } from "../../../../../../src/photos.ts";
import { revokeTypedOf } from "../../../../../../src/revocation.ts";
import { endSession } from "../../../../../../src/sign-out.ts";
import { fromForm, revoke, stateOf, versionOf, type RevokeState } from "./steps.ts";

const FIELDS = ["replacement", "asked", "confirm"] as const;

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
  if (session === null) redirect("/connexion");
  const typed = revokeTypedOf({
    ...Object.fromEntries(FIELDS.map((name) => [name, form.get(name)])),
    reason: field(form, "reason"),
  });
  const outcome = await revoke(from, version, typed, session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}
