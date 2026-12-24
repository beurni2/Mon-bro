"use server";
// S04 / Récupération ou suppression's server action (./steps.ts): one action on the account opened,
// named by the button pressed, with the reason. A request already recorded, an access that ended or
// one that isn't the operator's reads the account again (`refresh`), so the page shows what the API
// now says. A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { field } from "../../../../../src/form.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { accessIdOf, act, actionOf, requestStateOf, type RequestState } from "./steps.ts";

export async function requestStep(previous: unknown, form: FormData): Promise<RequestState> {
  const kind = actionOf(field(form, "action"));
  const accessId = accessIdOf(field(form, "access"));
  const fromForm = typeof previous === "object" && previous !== null && "view" in previous && previous.view === "form";
  // A press queued behind an action that went through, or a form Studio wouldn't send, does
  // nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  if (kind === null || accessId === null || !fromForm) return previous as RequestState;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await act(
    requestStateOf(previous),
    kind,
    accessId,
    field(form, "reason"),
    session.access_token,
    await mockCookie(),
    pressOf(form),
  );
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
