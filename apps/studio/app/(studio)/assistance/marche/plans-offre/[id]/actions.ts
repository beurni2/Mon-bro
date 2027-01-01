"use server";
// The server action of S06's three acts (./steps.ts): the plan and the act its form names, with the reason typed.
// A cancellation that would give back more than its page said has the plan read again. Otherwise the action reads
// nothing again: an act recorded shows its outcome until « Voir le plan » is followed, and
// before the page's scripts run, beside what the page then reads (./act.tsx). A session the API no longer takes is
// forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { field } from "../../../../../../src/form.ts";
import { idOf } from "../../../../../../src/reading.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { actOf, decide, seenOf, stateOf, UNSENT, type ActState } from "./steps.ts";

export async function planActStep(previous: unknown, form: FormData): Promise<ActState> {
  const planId = idOf(form.get("plan"));
  const act = actOf(form.get("act"));
  const seen = act === "cancel" ? seenOf(form) : null;
  // A form Studio wouldn't send does nothing.
  if (planId === null || act === null || (act === "cancel" && seen === null)) return UNSENT;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await decide(
    stateOf(previous, planId, act),
    { planId, act, typed: field(form, "reason"), seen },
    { token: session.access_token, mock: await mockCookie(), press: pressOf(form) },
  );
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread === true) refresh();
  return outcome.state;
}
