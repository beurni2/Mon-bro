"use server";
// S04 / Recherche masquée and Motif d'accès's server action (./steps.ts): search, choose an account,
// go back to the results, or open the account for a case. An access opened opens the account's page.
// A session the API no longer takes is forgotten, and the sign-in says so. Nothing here logs what was
// searched (T13).
import { redirect } from "next/navigation";

import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { endSession } from "../../../src/sign-out.ts";
import { back, choose, open, search, stateOf, type Outcome, type SupportState } from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: Outcome): Promise<SupportState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if ("opened" in outcome) redirect(`/litiges/comptes/${encodeURIComponent(outcome.opened)}`);
  return outcome.state;
}

export async function supportStep(previous: unknown, form: FormData): Promise<SupportState> {
  const intent = field(form, "intent");
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  if (intent === "choose" && from.view === "search") return choose(from, field(form, "account"));
  if (intent === "back" && from.view === "reason") return back(from);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  if (intent === "search") return settle(await search(field(form, "query"), session.access_token, mock));
  if (intent === "open" && from.view === "reason") {
    const sent = {
      case: field(form, "case"),
      kind: field(form, "kind"),
      statement: field(form, "statement"),
      reason: field(form, "reason"),
    };
    return settle(await open(from, sent, session.access_token, mock));
  }
  // A form that no longer fits the step (a second press queued behind one that went through) does
  // nothing: the page keeps what it shows.
  return from;
}
