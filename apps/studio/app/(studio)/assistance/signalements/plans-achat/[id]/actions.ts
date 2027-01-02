"use server";
// S05 / Plan d'achat signalé's server action: the decision on the plan the form names, with what its page read of it (its
// version, and the reports that waited) and what was chosen and typed (../../report-steps.ts; T54). The plan is read
// again after a decision recorded or refused because it changed (`refresh`), so the page shows what the API now says. A
// session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { DECIDE_MAX } from "../../../../../../src/buying-plans.ts";
import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../../../src/decision.ts";
import { field } from "../../../../../../src/form.ts";
import { idOf, versionOf } from "../../../../../../src/reading.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { review } from "../../report-check.ts";
import { decide, stateOf, typedOf, type DecisionState } from "../../report-steps.ts";

export async function decisionStep(previous: unknown, form: FormData): Promise<DecisionState> {
  const from = stateOf(previous);
  const plan = idOf(form.get("report"));
  const version = versionOf(form.get("version"));
  const named = form.getAll("read").map(idOf);
  const reports = named.filter((id) => id !== null);
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (plan === null || version === null || reports.length !== named.length) return from;
  if (reports.length === 0 || reports.length > DECIDE_MAX) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const typed = typedOf({ outcome: form.get("outcome"), reason: field(form, "reason") });
  // Shown for a check first; only the check's own button sends it (src/decision.ts).
  const step = decisionStepOf(form.get("step"));
  if (step !== "confirm") return review(from, typed, step);
  const press = pressOf(form);
  const read = { version, reports };
  const outcome = await decide(from, "plan", plan, typed, session.access_token, await mockCookie(), press, read);
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
