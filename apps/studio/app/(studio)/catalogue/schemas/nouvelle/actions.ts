"use server";
// S02 / Schémas de catégorie's server action for the new category's form (./create.ts). A category
// created opens its page, which says so and leads to its draft schema. A session the API no longer
// takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { createCategory, createStateOf, type CreateState } from "./create.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function createStep(previous: unknown, form: FormData): Promise<CreateState> {
  // The state the browser sent back: its key and its doubt, checked (./create.ts).
  const from = createStateOf(previous);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const outcome = await createCategory(
    from,
    field(form, "name"),
    field(form, "parent"),
    session.access_token,
    await mockCookie(),
  );
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if ("created" in outcome) redirect(`/catalogue/schemas/${encodeURIComponent(outcome.created)}?cree=1`);
  return outcome.state;
}
