"use server";
// S09's « Vérifier le statut » (./steps.ts): asks the partner about the payment the form names. The payment
// is read again after an answer (`refresh`). A session the API no longer takes is forgotten, and the sign-in
// says so.
import { refresh } from "next/cache";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { paymentIdOf } from "../../../../../src/payments.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { ask, UNASKED, type CheckState } from "./steps.ts";

export async function checkStep(_previous: unknown, form: FormData): Promise<CheckState> {
  const payment = paymentIdOf(form.get("payment"));
  // A form Studio wouldn't send does nothing.
  if (payment === null) return UNASKED;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await ask(payment, session.access_token, await mockCookie());
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
