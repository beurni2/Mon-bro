// The buyer's place in a plan has just moved, or may have: they pressed « Payer » or « Annuler ma participation »
// (Stage 6, slices 4 and 5; B17, B20; T14, T33). Whatever became of it, and even when the page was left meanwhile, what
// was read before it no longer holds. The plan offers no place until it's read again, and no list says there's no
// payment, or that they take part, until it is. Nothing of an answer is written here: it may come after someone
// signed out.
import type { QueryClient } from "@tanstack/react-query";

import { keys } from "../api/keys.ts";
import { asAnyone } from "../api/plans.ts";
import { changeKept } from "../api/query.ts";

/** The lists, at the press itself: were the app closed before the answer, their copy would say nothing from before. */
export function forgetLists(client: QueryClient) {
  for (const queryKey of [keys.myPlans(), keys.paymentList(), keys.paymentsChecked(), keys.anyPayment()])
    void client.resetQueries({ queryKey });
}

/** The lists, and the place in the plan itself. */
export function forgetPlace(client: QueryClient, planId: string) {
  changeKept(client, keys.plan(planId), asAnyone);
  forgetLists(client);
}

/** Once it's answered, or won't be. */
export async function placeMoved(client: QueryClient, planId: string) {
  const queryKey = keys.plan(planId);
  // One still out was asked before the answer.
  await client.cancelQueries({ queryKey, exact: true });
  forgetPlace(client, planId);
  void client.invalidateQueries({ queryKey, exact: true });
  // The Plans d'achat it answers say « Tu participes » beside it.
  void client.invalidateQueries({ queryKey: ["buying-plan"] });
}
