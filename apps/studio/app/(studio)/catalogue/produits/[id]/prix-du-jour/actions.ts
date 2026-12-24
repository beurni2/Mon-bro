"use server";
// The server action of a product's follow in Le Prix du Jour, one for the page's forms (./steps.ts):
// follow it, preview stopping again, or stop, with the operator's reason. Every form names the product
// the page shows (`entry`), and the step it came from is checked for that product. A session the API no
// longer takes is forgotten, and the sign-in says so.

import { pressOf } from "../../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { entryIdOf } from "../../../../../../src/entries.ts";
import { field } from "../../../../../../src/form.ts";
import { sessionOver } from "../../../../../../src/session-over.ts";
import { previewStop, send, staleFrom, stateOf, type DailyState } from "./steps.ts";

export async function dailyStep(previous: unknown, form: FormData): Promise<DailyState> {
  const entryId = entryIdOf(field(form, "entry"));
  // The step the form came from, as the browser sent it back: checked, never trusted (./steps.ts). A
  // form that fits none (a second press queued behind a change that went through) does nothing: the
  // page keeps what it shows, which is the browser's own.
  const from = entryId === null ? null : stateOf(previous, entryId);
  if (entryId === null || from === null) return previous as DailyState;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const mock = await mockCookie();
  const intent = field(form, "intent");
  const reason = field(form, "reason");
  const token = session.access_token;
  const outcome =
    intent === "preview" && from.view !== "follow"
      ? // A preview whose time ran out shows "Aperçu périmé" in the page alone (./flow.tsx), so its new
        // preview is asked from the preview step, as from that out-of-date one.
        await previewStop(from.view === "preview" ? staleFrom(from, reason) : from, entryId, reason, token, mock)
      : (intent === "follow" && from.view === "follow") || (intent === "stop" && from.view === "preview")
        ? await send(from, reason, token, mock, pressOf(form))
        : null;
  if (outcome === null) return previous as DailyState;
  return outcome.ended ? sessionOver(form) : outcome.state;
}
