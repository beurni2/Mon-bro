"use server";
// S07's decision, its server action (./steps.ts): the form pressed, for the case and the preview it names, at the
// version the page read. The decision is shown for a check first; only the check's own button sends it
// (src/decision.ts). « Voir les montants à jour » reads the case and its preview again, and changes nothing. A
// session the API no longer takes is forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { typedOf } from "../../../../../../src/case-decision.ts";
import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { decisionStepOf } from "../../../../../../src/decision.ts";
import { field } from "../../../../../../src/form.ts";
import { idOf, versionOf } from "../../../../../../src/reading.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { review } from "./review.ts";
import { decide, stateOf, UNSENT, type DecideState } from "./steps.ts";

export async function decideStep(previous: unknown, form: FormData): Promise<DecideState> {
  const caseId = idOf(form.get("case"));
  if (caseId === null) return UNSENT;
  const from = stateOf(previous, caseId);
  const typed = typedOf({
    choice: form.get("choice"),
    product: form.get("product"),
    message: form.has("message") ? field(form, "message") : null,
    shopMessage: field(form, "shop-message"),
    reason: field(form, "reason"),
  });
  if (form.get("step") === "renew") {
    refresh();
    return { ...from, last: { typed, ending: { kind: "renewed", version: versionOf(form.get("version")) } } };
  }
  const version = versionOf(form.get("version"));
  const previewId = idOf(form.get("preview"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (version === null || previewId === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const handedOver = form.get("handed-over") === "yes";
  const step = decisionStepOf(form.get("step"));
  if (step !== "confirm") return review(from, typed, step, version, previewId, handedOver);
  const outcome = await decide(
    from,
    { caseId, version, previewId, handedOver, typed },
    { token: session.access_token, mock: await mockCookie(), press: pressOf(form) },
  );
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
