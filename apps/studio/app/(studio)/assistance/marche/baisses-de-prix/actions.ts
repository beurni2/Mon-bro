"use server";
// The price drops' server action (./steps.ts): shows the one the pressed line names, at the version it names, and reads
// the list again when it changed (`refresh`). A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { idOf, versionOf } from "../../../../../src/reading.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { lastCommand, show, type ShowState } from "./steps.ts";

export async function showStep(previous: unknown, form: FormData): Promise<ShowState> {
  const id = idOf(form.get("drop"));
  const version = versionOf(form.get("version"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows, which is the browser's own.
  if (id === null || version === null) return previous as ShowState;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const drop = { id, version };
  const outcome = await show(drop, lastCommand(previous), pressOf(form), session.access_token, await mockCookie());
  if (outcome === null) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
