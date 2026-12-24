"use server";
// S02 / Schémas de catégorie's server action for the new category's form (./create.ts). A category
// created opens its page, which says so and leads to its draft schema. A session the API no longer
// takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { pressOf } from "../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { field } from "../../../../../src/form.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { createCategory, createStateOf, type CreateState } from "./create.ts";

export async function createStep(previous: unknown, form: FormData): Promise<CreateState> {
  // The state the browser sent back: its key and its doubt, checked (./create.ts).
  const from = createStateOf(previous);
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await createCategory(
    from,
    field(form, "name"),
    field(form, "parent"),
    session.access_token,
    await mockCookie(),
    pressOf(form),
  );
  if (outcome.ended) return sessionOver(form);
  if ("created" in outcome) redirect(`/catalogue/schemas/${encodeURIComponent(outcome.created)}?cree=1`);
  return outcome.state;
}
