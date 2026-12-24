"use server";
// S02 / Schémas de catégorie's server action for the draft's editor (./save.ts). The form names the
// category, the version its editor was made against and the attributes as typed; each is checked,
// never trusted. A draft saved opens the category's page, which says so and offers its publication.
// A session the API no longer takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { field } from "../../../../../../src/form.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { doubtOf, saveDraft, saveTargetOf, type SaveState } from "./save.ts";

export async function saveStep(previous: unknown, form: FormData): Promise<SaveState> {
  const target = saveTargetOf(field(form, "category"), field(form, "version"));
  // A form that names nothing Studio would send does nothing: the editor keeps what it shows, and
  // nothing the browser sent back is returned to it.
  if (target === null) return { view: "form" };
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await saveDraft(
    target,
    field(form, "attributes"),
    doubtOf(previous) || pressOf(form).again,
    session.access_token,
    await mockCookie(),
  );
  if (outcome.ended) return sessionOver(form);
  if ("saved" in outcome) {
    redirect(`/catalogue/schemas/${encodeURIComponent(target.categoryId)}?enregistre=${String(outcome.saved.number)}`);
  }
  return outcome.state;
}
