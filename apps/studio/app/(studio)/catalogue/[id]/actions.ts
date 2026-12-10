"use server";
// S02's server action for a proposal's forms (./steps.ts): open a decision's form, look for an
// existing variant, send the decision, go from an acceptance the catalog refused to the match or
// the rejection, or go back to the proposal. A decision recorded, a proposal
// decided meanwhile, and every way back read the proposal again (`refresh`), so the proposal shown
// is never the one a lost answer or a conflict left behind. A session the API no longer takes is
// forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { idOf } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { endSession } from "../../../../src/sign-out.ts";
import {
  decide,
  draftOf,
  findVariants,
  formOf,
  instead,
  openForm,
  PROPOSAL,
  stateOf,
  type ProposalState,
  type StepOutcome,
} from "./steps.ts";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function settle(outcome: StepOutcome): Promise<ProposalState> {
  if (outcome.ended) {
    await endSession();
    redirect("/connexion?motif=session");
  }
  if (outcome.reread) refresh();
  return outcome.state;
}

export async function proposalStep(previous: unknown, form: FormData): Promise<ProposalState> {
  const intent = field(form, "intent");
  if (intent === "back") {
    // Back to the proposal, read again.
    refresh();
    return PROPOSAL;
  }
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts).
  const from = stateOf(previous);
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  if (intent === "open" && from.view === "proposal") {
    const view = formOf(field(form, "form"));
    const id = idOf(field(form, "proposal"));
    if (view === null || id === null) return from;
    return openForm(view, id);
  }
  if ((intent === "instead-match" || intent === "instead-reject") && from.view === "accept") {
    // From an acceptance the catalog refused (the refusal read the proposal again).
    return instead(from, intent === "instead-match" ? "match" : "reject");
  }
  if (
    (intent === "search" || intent === "decide") &&
    (from.view === "accept" || from.view === "match" || from.view === "reject")
  ) {
    const draft = draftOf(from.view, { variant: field(form, "variant"), reason: field(form, "reason") });
    if (intent === "search") return settle(await findVariants(from, draft, field(form, "q"), await mockCookie()));
    return settle(await decide(from, draft, session.access_token, await mockCookie()));
  }
  // A form that no longer fits the step (a second press queued behind a decision that went through)
  // does nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  return previous as ProposalState;
}
