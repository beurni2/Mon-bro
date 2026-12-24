"use server";
// S02 / Vocabulaire / Nouveau terme and Modifier's server actions (./term-steps.ts): a term created, a
// term changed. Each form's fields are read as text and checked there, never trusted; the state the
// browser sends back gives only a key and a doubt. A change's form also sends the version it sends as
// If-Match and what it started from (`base-*`), the term as read then: it only says which fields the
// operator left alone. A term created or saved opens its page, which says so. A session the API no
// longer takes is forgotten, and the sign-in says so.
import { redirect } from "next/navigation";

import { pressOf } from "../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { field as formField } from "../../../../src/form.ts";
import { sessionOver } from "../../../../src/session-over.ts";
import { baseOf, type TermTyped } from "../../../../src/term-form.ts";
import { termHref, termIdOf, vocabularyPlaceOf } from "../../../../src/vocabulary.ts";
import {
  createStateOf,
  createTerm,
  doubtOf,
  formVersionOf,
  saveTerm,
  type CreateState,
  type SaveState,
} from "./term-steps.ts";

const field = (form: FormData, name: string): string => formField(form, name).slice(0, 2000);

/** At most this many boxes are read: more than the contract's five categories, never unbounded. */
const BOXES_READ_MAX = 50;

const boxes = (form: FormData, name: string): readonly string[] =>
  form
    .getAll(name)
    .slice(0, BOXES_READ_MAX)
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.slice(0, 100));

function typedOfForm(form: FormData): TermTyped {
  return {
    kind: field(form, "kind"),
    phrase: field(form, "phrase"),
    category: field(form, "category"),
    attribute: field(form, "attribute"),
    value: field(form, "value"),
    categories: boxes(form, "categories"),
    reason: field(form, "reason"),
  };
}

export async function createTermStep(previous: unknown, form: FormData): Promise<CreateState> {
  // The state the browser sent back: its key and its doubt, checked (./term-steps.ts).
  const from = createStateOf(previous);
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await createTerm(from, typedOfForm(form), session.access_token, await mockCookie(), pressOf(form));
  if (outcome.ended) return sessionOver(form);
  if ("created" in outcome) redirect(termHref(outcome.created, null, { done: "cree" }));
  return outcome.state;
}

export async function saveTermStep(previous: unknown, form: FormData): Promise<SaveState> {
  const termId = termIdOf(form.get("term"));
  // The version the form sends as If-Match: the term's as the page read it, or the one the form took
  // after a change made meanwhile (./term-form.tsx).
  const version = formVersionOf(form.get("version"));
  // A form that names nothing Studio would send sends nothing, and says so; a doubt stays.
  if (termId === null || version === null) {
    return {
      view: "form",
      problem: { kind: "refused", reference: null },
      ...(doubtOf(previous) ? { unanswered: true } : {}),
    };
  }
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await saveTerm(
    { termId, version },
    typedOfForm(form),
    baseOf({
      phrase: field(form, "base-phrase"),
      category: field(form, "base-category"),
      attribute: field(form, "base-attribute"),
      value: field(form, "base-value"),
      categories: boxes(form, "base-categories"),
    }),
    // Whether an earlier change of this form's got no answer: nothing else is read from the state.
    doubtOf(previous) || pressOf(form).again,
    session.access_token,
    await mockCookie(),
  );
  if (outcome.ended) return sessionOver(form);
  if ("saved" in outcome) {
    // Where the term was opened from goes along, for the way back.
    const place = vocabularyPlaceOf(
      Object.fromEntries(["recherche", "type", "curseur"].map((name) => [name, field(form, name)])),
    );
    redirect(termHref(outcome.saved, place, { done: "enregistre" }));
  }
  return outcome.state;
}
