"use server";
// S12's server action on a difference (./steps.ts): the one form pressed, for the difference it names, at the version the
// page read. It's read again (`refresh`) once something may have changed. A session the API no longer takes is
// forgotten, and the sign-in says so.
import { refresh } from "next/cache";

import { pressOf } from "../../../../../src/command.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { typedOf } from "../../../../../src/follow.ts";
import { field } from "../../../../../src/form.ts";
import { idOf, instant, versionOf } from "../../../../../src/reading.ts";
import { sessionOver } from "../../../../../src/session-over.ts";
import { actionOf, check, follow, stateOf, UNSENT, type DifferenceState } from "./steps.ts";

export async function differenceStep(previous: unknown, form: FormData): Promise<DifferenceState> {
  const difference = idOf(form.get("difference"));
  const from = difference === null ? UNSENT : stateOf(previous, difference);
  const action = actionOf(form.get("action"));
  const version = versionOf(form.get("version"));
  const readAt = instant(form.get("read-at"));
  // A form Studio wouldn't send does nothing: the page keeps what it shows.
  if (difference === null || action === null || version === null || readAt === null) return from;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const typed = typedOf({ reason: field(form, "reason"), look: form.get("look"), note: field(form, "note") });
  const outcome = await { check, follow }[action](
    from,
    { difference, version, readAt, typed },
    { token: session.access_token, mock: await mockCookie(), press: pressOf(form) },
  );
  if (outcome.ended) return sessionOver(form);
  if (outcome.reread) refresh();
  return outcome.state;
}
