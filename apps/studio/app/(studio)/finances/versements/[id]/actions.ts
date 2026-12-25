"use server";
// S11's « Vérifier le statut » (./steps.ts): asks the partner about the payout the form names. The payout is read
// again after an answer (`refresh`). A session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { field } from "../../../../../src/form.ts";
import { idOf } from "../../../../../src/reading.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { ask, UNASKED, type AskState } from "./steps.ts";

export async function askStep(_previous: unknown, form: FormData): Promise<AskState> {
  const payout = idOf(form.get("payout"));
  // A form Studio wouldn't send does nothing.
  if (payout === null) return UNASKED;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await ask(payout, field(form, "reason"), {
    token: session.access_token,
    mock: await mockCookie(),
  });
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
