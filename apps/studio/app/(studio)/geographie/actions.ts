"use server";
// S01's geography forms, one server action for the page's steps (./steps.ts): preview a change,
// apply it with the operator's reason, or go back to the list. A step that changed what the list
// shows reads it again (`refresh`); a session the API no longer takes is forgotten, and the sign-in
// says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { endSession } from "../../../src/sign-out.ts";
import { applyChange, pickedOf, previewChange, type GeographyState, type Outcome } from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: Outcome): Promise<GeographyState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function geographyStep(previous: GeographyState, form: FormData): Promise<GeographyState> {
  const intent = field(form, "intent");
  if (intent === "cancel") return { view: "list" };
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  if (intent === "preview") {
    const picked = pickedOf(field(form, "target"));
    if (picked === null) return previous;
    return settle(await previewChange(previous, picked, field(form, "reason"), session.access_token, mock));
  }
  if (intent === "apply" && previous.view === "preview") {
    return settle(await applyChange(previous, field(form, "reason"), session.access_token, mock));
  }
  return previous;
}
