"use server";
// S11's sending, its server action (./send-steps.ts): only the check's own button sends the payouts of the preview it
// names (src/decision.ts). « Voir les montants à jour » reads them again, and changes nothing. A session the API no
// longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../src/decision.ts";
import { idOf } from "../../../../src/reading.ts";
import { sessionOver } from "../../../../src/session-over.ts";
import { send, stateOf, type SendState } from "./send-steps.ts";

export async function sendStep(previous: unknown, form: FormData): Promise<SendState> {
  const from = stateOf(previous);
  if (form.get("step") === "renew") {
    refresh();
    return { ...from, last: { kind: "renewed" } };
  }
  const previewId = idOf(form.get("preview"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (previewId === null || decisionStepOf(form.get("step")) !== "confirm") return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await send(from, previewId, {
    token: session.access_token,
    mock: await mockCookie(),
    press: pressOf(form),
  });
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
