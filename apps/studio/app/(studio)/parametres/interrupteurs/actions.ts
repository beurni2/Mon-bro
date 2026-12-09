"use server";
// S14's switch forms, one server action for the page's steps (./steps.ts): preview a switch, apply
// it with the operator's reason, or go back to the list. Going back, or a step that changed what
// the list shows, reads it again (`refresh`); a session the API no longer takes is forgotten, and
// the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { endSession } from "../../../../src/sign-out.ts";
import { pickOf } from "../../../../src/switches.ts";
import { applySwitch, LIST, previewSwitch, stateOf, type Outcome, type SwitchState } from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: Outcome): Promise<SwitchState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}

// `previous` is whatever the browser sent back: typed unknown so nothing reads it unchecked. It's
// only ever echoed to the same browser, as the step it was.
export async function switchStep(previous: unknown, form: FormData): Promise<SwitchState> {
  const intent = field(form, "intent");
  if (intent === "cancel") {
    refresh();
    return LIST;
  }
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  if (intent === "preview") {
    // A set switch's button sends its pick; the new switch's form sends its three fields.
    const pick =
      pickOf(field(form, "pick")) ?? pickOf(`${field(form, "key")}:${field(form, "place")}:${field(form, "state")}`);
    if (pick === null) return previous as SwitchState;
    return settle(await previewSwitch(from, pick, field(form, "reason"), session.access_token, mock));
  }
  if (intent === "apply" && from.view === "preview") {
    return settle(await applySwitch(from, field(form, "reason"), session.access_token, mock));
  }
  // A form that no longer fits the step (a second press queued behind a change that went through)
  // does nothing: the page keeps what it shows.
  return previous as SwitchState;
}
