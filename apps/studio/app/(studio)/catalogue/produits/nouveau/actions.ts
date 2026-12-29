"use server";
// Adding a product, its server action (./steps.ts): the page calls it directly, outside a form
// (../../../signed-step.ts), after its photo's file has gone up (../[id]/photo/actions.ts ticketStep).
import { refresh } from "next/cache";

import { newProductOf } from "../../../../../src/new-product.ts";
import { signedIn, type Shown } from "../../../signed-step.ts";
import { add, addStateOf, type AddOutcome } from "./steps.ts";

/** `doubt`: an earlier send had no answer. Null for what the page wouldn't send. */
export async function addStep(previous: unknown, sent: unknown, doubt: unknown): Promise<Shown<AddOutcome> | null> {
  const from = addStateOf(previous);
  const asked = newProductOf(sent);
  if (from === null || asked === null) return null;
  const outcome = await signedIn<AddOutcome>((auth) => add(from, asked, auth), doubt === true);
  // None of the pages kept for the browser's way back still lists the catalog without it.
  if (outcome.kind === "made") refresh();
  return outcome;
}
