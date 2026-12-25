"use server";
// S09 / Recherche's server action (./steps.ts): a search, or back to the payments to check. A session the
// API no longer takes is forgotten, and the sign-in says so. Nothing here logs what was searched (T13).
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { field } from "../../../../src/form.ts";
import { sessionOver } from "../../../../src/session-over.ts";
import { search, START, type SearchState } from "./steps.ts";

export async function searchStep(_previous: unknown, form: FormData): Promise<SearchState> {
  if (field(form, "intent") === "back") return START;
  const session = await sessionState();
  if (session === null) return sessionOver(form);
  const outcome = await search(field(form, "reference"), session.access_token, await mockCookie());
  return outcome.ended ? sessionOver(form) : outcome.state;
}
