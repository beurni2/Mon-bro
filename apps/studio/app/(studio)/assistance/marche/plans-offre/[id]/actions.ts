"use server";
// The server action of S06's three acts (./steps.ts): the plan and the act its form names, with the reason typed.
// The action itself reads nothing again: an act recorded shows its outcome until « Voir le plan » is followed, and
// before the page's scripts run, beside what the page then reads (./act.tsx). A session the API no longer takes is
// forgotten, and the sign-in says so.
import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { field } from "../../../../../../src/form.ts";
import { idOf } from "../../../../../../src/reading.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { actOf, decide, stateOf, UNSENT, type ActState } from "./steps.ts";

export async function planActStep(previous: unknown, form: FormData): Promise<ActState> {
  const planId = idOf(form.get("plan"));
  const act = actOf(form.get("act"));
  // A form Studio wouldn't send does nothing.
  if (planId === null || act === null) return UNSENT;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await decide(
    stateOf(previous, planId, act),
    { planId, act, typed: field(form, "reason") },
    { token: session.access_token, mock: await mockCookie(), press: pressOf(form) },
  );
  return outcome.ended ? sessionOver(form) : outcome.state;
}
