"use server";
// S04 / Récupération ou suppression's server action (./steps.ts): one action on the account opened,
// named by the button pressed, with the reason. A request already recorded, an access that ended or
// one that isn't the operator's reads the account again (`refresh`), so the page shows what the API
// now says. A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { accessIdOf, act, actionOf, requestStateOf, type RequestState } from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function requestStep(previous: unknown, form: FormData): Promise<RequestState> {
  const kind = actionOf(field(form, "action"));
  const accessId = accessIdOf(field(form, "access"));
  const fromForm = typeof previous === "object" && previous !== null && "view" in previous && previous.view === "form";
  // A press queued behind an action that went through, or a form Studio wouldn't send, does
  // nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  if (kind === null || accessId === null || !fromForm) return previous as RequestState;
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const outcome = await act(
    requestStateOf(previous),
    kind,
    accessId,
    field(form, "reason"),
    session.access_token,
    await mockCookie(),
  );
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}
