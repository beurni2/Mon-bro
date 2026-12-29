"use server";
// A product's photo, its server actions (./steps.ts): where the browser may put the file, and the photo put on the
// product. The page calls them directly, outside a form (../../../../signed-step.ts).
import { refresh } from "next/cache";

import { storageOrigin } from "../../../../../../src/config.ts";
import { CONTENT_TYPES } from "../../../../../../src/photos.ts";
import { factsOf } from "../../../../../../src/upload.ts";
import { signedIn, type Shown } from "../../../../signed-step.ts";
import { askTicket, uploadStateOf, type TicketOutcome } from "../../../../upload-steps.ts";
import { PHOTO_DOOR, place, placeStateOf, placingOf, type PlaceOutcome } from "./steps.ts";

export async function ticketStep(previous: unknown, file: unknown): Promise<Shown<TicketOutcome>> {
  const from = uploadStateOf(previous);
  const facts = factsOf(file, CONTENT_TYPES);
  // A file Studio's page wouldn't send: the page's own check says why before it asks.
  if (facts === null) return { kind: "file", state: from, problem: "type" };
  return signedIn<TicketOutcome>(({ token, mock }) => askTicket(PHOTO_DOOR, from, facts, token, mock, storageOrigin()));
}

/** `doubt`: an earlier send had no answer. */
export async function placeStep(previous: unknown, sent: unknown, doubt: unknown): Promise<Shown<PlaceOutcome>> {
  const from = placeStateOf(previous);
  const asked = placingOf(sent);
  if (asked === null) return { kind: "gone", state: from };
  const outcome = await signedIn<PlaceOutcome>((auth) => place(from, asked, auth), doubt === true);
  // The product as it is now, for this page to show; and none of the pages kept for the browser's way back still shows
  // the photo it had.
  if (outcome.kind === "changed" || outcome.kind === "done") refresh();
  return outcome;
}
