"use server";
// S02 / Photothèque's upload action (../../../upload-steps.ts): where the browser may put the file the page names
// by its type, its size and its SHA-256. The ticket goes back to the page alone. The page calls it
// directly, outside a form, so the session's end comes back as an answer the page acts on (where to
// go), not as Next's redirect thrown into its handler. A session the API no longer takes is
// forgotten, and the sign-in says so.
import { storageOrigin } from "../../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { endSession } from "../../../../../src/sign-out.ts";
import { CONTENT_TYPES } from "../../../../../src/photos.ts";
import { factsOf } from "../../../../../src/upload.ts";
import { askTicket, uploadStateOf, type TicketOutcome } from "../../../upload-steps.ts";
import { PHOTO_DOOR } from "./steps.ts";

/** The outcomes the page sees: the session's end says where to go. */
export type PageOutcome =
  | Exclude<TicketOutcome, { readonly kind: "ended" }>
  | { readonly kind: "ended"; readonly to: "/connexion?motif=session" };

export async function ticketStep(previous: unknown, file: unknown): Promise<PageOutcome> {
  const from = uploadStateOf(previous);
  const facts = factsOf(file, CONTENT_TYPES);
  // A file Studio's page wouldn't send: the page's own check says why before it asks.
  if (facts === null) return { kind: "file", state: from, problem: "type" };
  const session = await sessionState();
  if (session === null) return { kind: "ended", to: "/connexion?motif=session" };
  const outcome = await askTicket(PHOTO_DOOR, from, facts, session.access_token, await mockCookie(), storageOrigin());
  if (outcome.kind === "ended") {
    await endSession();
    return { kind: "ended", to: "/connexion?motif=session" };
  }
  return outcome;
}
