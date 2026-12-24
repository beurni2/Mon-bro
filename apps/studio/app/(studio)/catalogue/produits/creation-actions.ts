"use server";
// S02's server action for the new-entry forms (./creation.ts): a family in a category, a variant in
// a family. A creation that went through opens the new draft, saying it was created, with the shop's
// proposal it was prepared for when the form names one (slice 4c, `?proposition=`); a session the
// API no longer takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { idOf } from "../../../../src/catalog.ts";
import { pressOf } from "../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { formValuesOf } from "../../../../src/entry-form.ts";
import { field } from "../../../../src/form.ts";
import { sessionOver } from "../../../../src/session-over.ts";
import { create, createStateOf, parentOf, type CreateState } from "./creation.ts";

export async function createStep(previous: unknown, form: FormData): Promise<CreateState> {
  // The state the browser sent back: checked, never trusted (./creation.ts).
  const from = createStateOf(previous);
  const parent = parentOf(field(form, "kind"), field(form, "parent"));
  if (parent === null) return { ...from, problem: { kind: "parentGone" } };
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await create(
    from,
    parent,
    formValuesOf(form),
    session.access_token,
    await mockCookie(),
    pressOf(form),
  );
  if (outcome.ended) return sessionOver(form);
  if ("created" in outcome) {
    const proposal = idOf(field(form, "proposal"));
    const kept = proposal === null ? "" : `&proposition=${encodeURIComponent(proposal)}`;
    redirect(`/catalogue/produits/${encodeURIComponent(outcome.created)}?cree=1${kept}`);
  }
  return outcome.state;
}
