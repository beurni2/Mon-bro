// « Partager » (Stage 6, slice 11; ux §11, §21; docs/plans/stage-6-app-around.md): the phone's own share sheet, with what
// the plan sells, its shop and its public page's address (W01), nothing else (T9): not who shares it, nor whether they
// take part. No price either: a message keeps it long after it stopped being true, and the page has the one of now. A
// simulated plan's says that no money is real (T44).
import { Share } from "react-native";

import { tb } from "../copy/index.ts";
import { buyingPlanAddress, planAddress } from "../session/site.ts";

export type SharedPlan = { id: string; title: string; exact: string; shop: string; simulated: boolean };

/** What's sent, one thing a line; null without a public site. */
export function sharedText({ id, title, exact, shop, simulated }: SharedPlan): string | null {
  const address = planAddress(id);
  const money = simulated ? tb("payments.simulated") : "";
  return address === null ? null : [title, exact, shop, money, address].filter(Boolean).join("\n");
}

/** Opens the sheet. Put away, or refused by the phone, nothing was sent and there's nothing to say. */
export function sharePlan(plan: SharedPlan) {
  const message = sharedText(plan);
  if (message !== null) Share.share({ message }).catch(() => undefined);
}

/** A Plan d'achat (Stage 7, slice 4; W04): what people want, and its public page. Neither who started it, nor who shares it,
 * nor « Prix souhaité », which the page says with what it is (T12, T28). */
export function buyingSharedText({ id, title, terms }: { id: string; title: string; terms: string }): string | null {
  const address = buyingPlanAddress(id);
  return address === null ? null : [tb("buying.title"), title, terms, address].filter(Boolean).join("\n");
}

export function shareBuyingPlan(plan: { id: string; title: string; terms: string }) {
  const message = buyingSharedText(plan);
  if (message !== null) Share.share({ message }).catch(() => undefined);
}
