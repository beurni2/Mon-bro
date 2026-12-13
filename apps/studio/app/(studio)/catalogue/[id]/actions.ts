"use server";
// S02's server action for a proposal's forms (./steps.ts): open a decision's form, look for a
// published variant, send the decision at the version the page showed, or go back to the proposal. A
// decision recorded, a proposal changed meanwhile, and every way back read the proposal again
// (`refresh`), so the proposal shown is never the one a lost answer or a conflict left behind. A
// session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { idOf } from "../../../../src/catalog.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { endSession } from "../../../../src/sign-out.ts";
import {
  choosesVariant,
  decide,
  draftOf,
  findVariants,
  formOf,
  openForm,
  PROPOSAL,
  stateOf,
  versionOf,
  type FormState,
  type ProposalState,
  type StepOutcome,
} from "./steps.ts";

const isForm = (state: ProposalState): state is FormState => "command" in state;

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
    return openForm(view, id, versionOf(field(form, "version")));
  }
  // A form decides the proposal its page shows: a state sent back for another one does nothing.
  if ((intent === "search" || intent === "decide") && isForm(from) && field(form, "proposal") === from.proposal) {
    const draft = draftOf(from.view, {
      variant: field(form, "variant"),
      asDescribed: field(form, "as_described"),
      message: field(form, "message"),
      reason: field(form, "reason"),
    });
    const mock = await mockCookie();
    // The proposal's version the page showed, for `If-Match`.
    const version = versionOf(field(form, "version"));
    if (intent === "search") {
      // Only an approval's or a match's form looks for a variant.
      if (!choosesVariant(from.view)) return previous as ProposalState;
      return settle(await findVariants(from, draft, field(form, "q"), version, session.access_token, mock));
    }
    return settle(await decide(from, draft, version, session.access_token, mock));
  }
  // A form that no longer fits the step (a second press queued behind a decision that went through)
  // does nothing: the page keeps what it shows. That state is the browser's own, sent back to it.
  return previous as ProposalState;
}
