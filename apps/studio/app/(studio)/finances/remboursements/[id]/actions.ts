"use server";
// S10's server action (./steps.ts): the one form pressed, for the refund it names, at the version the page
// read. The new refund is shown for a check first; only the check's own button sends it (src/decision.ts).
// The refund is read again (`refresh`) once something may have changed. A session the API no longer takes is
// forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../../src/decision.ts";
import { field } from "../../../../../src/form.ts";
import { idOf, instant, versionOf } from "../../../../../src/reading.ts";
import { typedOf } from "../../../../../src/refunds.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { review } from "./review.ts";
import { actionOf, check, follow, keyed, relaunch, stateOf, UNSENT, type RefundState } from "./steps.ts";

export async function refundStep(previous: unknown, form: FormData): Promise<RefundState> {
  const refund = idOf(form.get("refund"));
  const from = refund === null ? UNSENT : stateOf(previous, refund);
  const action = actionOf(form.get("action"));
  const version = versionOf(form.get("version"));
  const readAt = instant(form.get("read-at"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (refund === null || action === null || version === null || readAt === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const typed = typedOf({ reason: field(form, "reason"), look: form.get("look"), note: field(form, "note") });
  const pressed = { refund, version, readAt, typed };
  const press = pressOf(form);
  if (action === "relaunch") {
    const step = decisionStepOf(form.get("step"));
    if (step !== "confirm") return review(await keyed(from, pressed, press), typed, step);
  }
  const act = { check, relaunch, follow }[action];
  const outcome = await act(from, pressed, { token: session.access_token, mock: await mockCookie(), press });
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
