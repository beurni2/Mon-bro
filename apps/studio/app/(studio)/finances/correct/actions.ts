"use server";
// The server action that corrects Mon Bro's accounts (./steps.ts): the one form pressed, for the record it names, at the
// version the page read. The record is read again (`refresh`) once something may have changed. A session the API no
// longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { decisionOf, typedOf } from "../../../../src/correcting.ts";
import { correctedOf } from "../../../../src/corrections.ts";
import { field } from "../../../../src/form.ts";
import { idOf, versionOf } from "../../../../src/reading.ts";
import { sessionOver } from "../../../../src/session-over.ts";
import { actOf, correct, recordOf, stateOf, UNSENT, type CorrectState } from "./steps.ts";

export async function correctStep(previous: unknown, form: FormData): Promise<CorrectState> {
  const about = correctedOf(form.get("about"));
  const recordId = idOf(form.get("record"));
  if (about === null || recordId === null) return UNSENT;
  const from = stateOf(previous, recordOf(about, recordId));
  const act = actOf(form.get("act"));
  const version = versionOf(form.get("version"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (act === null || version === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await correct(
    from,
    {
      about,
      recordId,
      act,
      version,
      correctionId: idOf(form.get("correction")),
      decision: decisionOf(form.get("decision")),
      typed: typedOf({
        kind: form.get("kind"),
        reason: field(form, "reason"),
        shopMessage: field(form, "shop-message"),
      }),
    },
    { token: session.access_token, mock: await mockCookie(), press: pressOf(form) },
  );
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
