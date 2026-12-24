"use server";
// The editor's server action (./flow.tsx): saves the changes as the product's draft (../save.ts). A
// save that went through opens the product again, which says so once (`?enregistre=1`), in the
// editor's place in the browser's history: its form was made for a version now past. Anything else
// stays in the editor, over what was typed; a conflict reads the entry again under it. A session the
// API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";

import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryHref, entryPlaceOf } from "../../../../../../src/entries.ts";
import { formValuesOf } from "../../../../../../src/entry-form.ts";
import { field } from "../../../../../../src/form.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { save } from "../save.ts";
import { stateOf, targetOf, type EntryState } from "../steps.ts";

export async function saveStep(previous: unknown, form: FormData): Promise<EntryState> {
  // The state the browser sent back: checked, never trusted (../steps.ts).
  const from = stateOf(previous);
  const target = targetOf(field(form, "entry"), field(form, "version"));
  if (target === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const doubt = (from.view === "entry" && from.saveDoubt === true) || pressOf(form).again;
  const outcome = await save(target, formValuesOf(form), doubt, session.access_token, await mockCookie());
  if (outcome.ended) return sessionOver(form);
  const { state } = outcome;
  if (state.view === "entry" && state.saved !== undefined) {
    const place = entryPlaceOf(Object.fromEntries(new URLSearchParams(field(form, "place"))));
    // The browser's Back would otherwise show the product as it was before this save.
    refresh();
    redirect(entryHref(target.id, place, null, "enregistre"), RedirectType.replace);
  }
  if (outcome.reread) refresh();
  return state;
}
