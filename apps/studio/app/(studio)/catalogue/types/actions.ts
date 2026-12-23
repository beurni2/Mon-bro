"use server";
// S02 / Types de boutique's server actions (./steps.ts): a type changed, a type created. Each form's
// fields are checked there, never trusted. A type saved or created opens its place in the list, which
// says so. A session the API no longer takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { field as formField } from "../../../../src/form.ts";
import { endSession } from "../../../../src/sign-out.ts";
import { baseOf, type TypeForm } from "../../../../src/shop-types.ts";
import {
  createStateOf,
  createType,
  doubtOf,
  saveTargetOf,
  saveType,
  type CreateState,
  type SaveState,
} from "./steps.ts";

const field = (form: FormData, name: string): string => formField(form, name).slice(0, 2000);

/** At most this many values of a list field are read: more than the contract takes, never unbounded. */
const LIST_READ_MAX = 400;

const list = (form: FormData, name: string) =>
  form
    .getAll(name)
    .slice(0, LIST_READ_MAX)
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.slice(0, 100));

const typedOf = (form: FormData): TypeForm => ({
  name: field(form, "name"),
  categoryIds: list(form, "category"),
  familyIds: list(form, "family"),
  reason: field(form, "reason"),
});

const typePage = (typeId: string, done: "enregistre" | "cree") =>
  `/catalogue/types?type=${encodeURIComponent(typeId)}&${done}=1`;

export async function saveTypeStep(previous: unknown, form: FormData): Promise<SaveState> {
  const target = saveTargetOf(field(form, "type"), field(form, "version"));
  // A form that names nothing Studio would send does nothing.
  if (target === null) return { view: "form" };
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  // What the form started from: laid under the fields the operator didn't touch if the type changed.
  const base = baseOf(field(form, "base-name"), list(form, "base-category"), list(form, "base-family"));
  const outcome = await saveType(
    target,
    typedOf(form),
    base,
    doubtOf(previous),
    session.access_token,
    await mockCookie(),
  );
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if ("saved" in outcome) redirect(typePage(outcome.saved, "enregistre"));
  return outcome.state;
}

export async function createTypeStep(previous: unknown, form: FormData): Promise<CreateState> {
  // The state the browser sent back: its key and its doubt, checked (./steps.ts).
  const from = createStateOf(previous);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  // A new type has no family yet: they're added on its page.
  const outcome = await createType(from, { ...typedOf(form), familyIds: [] }, session.access_token, await mockCookie());
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if ("created" in outcome) redirect(typePage(outcome.created, "cree"));
  return outcome.state;
}
