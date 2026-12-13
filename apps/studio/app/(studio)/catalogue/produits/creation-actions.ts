"use server";
// S02's server action for the new-entry forms (./creation.ts): a family in a category, a variant in
// a family. A creation that went through opens the new draft, saying it was created, with the shop's
// proposal it was prepared for when the form names one (slice 4c, `?proposition=`); a session the
// API no longer takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { idOf } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { formValuesOf } from "../../../../src/entry-form.ts";
import { endSession } from "../../../../src/sign-out.ts";
import { create, createStateOf, parentOf, type CreateState } from "./creation.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function createStep(previous: unknown, form: FormData): Promise<CreateState> {
  // The state the browser sent back: checked, never trusted (./creation.ts).
  const from = createStateOf(previous);
  const parent = parentOf(field(form, "kind"), field(form, "parent"));
  if (parent === null) return { ...from, problem: { kind: "parentGone" } };
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const outcome = await create(from, parent, formValuesOf(form), session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if ("created" in outcome) {
    const proposal = idOf(field(form, "proposal"));
    const kept = proposal === null ? "" : `&proposition=${encodeURIComponent(proposal)}`;
    redirect(`/catalogue/produits/${encodeURIComponent(outcome.created)}?cree=1${kept}`);
  }
  return outcome.state;
}
