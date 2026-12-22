"use server";
// S02 / Approbation d'une photo's server action (./steps.ts): the decision on the image the form
// names, at the version it names, with what was chosen and typed (src/photos.ts decisionTypedOf). The
// image is read again after a decision recorded or found made (`refresh`), so the page shows what the
// API now says. A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { field } from "../../../../../src/form.ts";
import { decisionTypedOf, photoIdOf } from "../../../../../src/photos.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { decide, stateOf, versionOf, type DecisionState } from "./steps.ts";

const FIELDS = ["outcome", "identity", "kind", "variant", "rights", "source", "alt"] as const;

export async function decisionStep(previous: unknown, form: FormData): Promise<DecisionState> {
  const from = stateOf(previous);
  const image = photoIdOf(form.get("image"));
  const version = versionOf(form.get("version"));
  const typed = decisionTypedOf({
    ...Object.fromEntries(FIELDS.map((name) => [name, form.get(name)])),
    reason: field(form, "reason"),
  });
  // A form Studio wouldn't send, or no button pressed, does nothing: the page keeps what it shows.
  if (image === null || version === null || typed.outcome === null) return from;
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const outcome = await decide(from, image, version, typed, session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}
