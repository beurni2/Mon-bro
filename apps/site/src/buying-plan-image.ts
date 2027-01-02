// What a Plan d'achat's share image says (spec §21; docs/plans/stage-7-web.md « The picture »; T4, T9, T12, T16, T28,
// T29): the founder's template, filled from the page's own model. It carries the hour it was read, since a messenger
// keeps it longer than its counts stay true. No shop's price and no payment is on it, and nothing in it invites to join
// a plan nobody can join.
import { formatAmount, formatDateTime } from "@monbro/domain/format";

import { offersWords, peopleWords, type BuyingPlan } from "./buying-plan.ts";
import { drawable, said } from "./drawable.ts";
import { titleWords } from "./product.ts";
import { t } from "./strings.ts";

export interface BuyingPlanImage {
  /** « Plan d’achat », and that it's closed once it is. */
  readonly head: string;
  readonly product: string;
  /** What goes with it: a used one or either, and the brand and the pack its title doesn't state (T4). */
  readonly facts: string | null;
  readonly creator: string;
  readonly label: string;
  readonly amount: string;
  /** How many want it and how many shops answered, where there are any. */
  readonly counts: readonly string[];
  readonly foot: string;
}

/** Null for a plan whose product, brand or pack it can't write. A first name it can't write is « un acheteur », as once the
 * server no longer gives it: never misspelt. */
export function buyingPlanImage(plan: BuyingPlan): BuyingPlanImage | null {
  const { condition, brand, pack, interested, offers, serverTime: now } = plan;
  const besides = [condition === "new" ? null : t(`wanted.condition.${condition}`), brand, pack]
    .filter((one) => one !== null)
    .join(" · ");
  const [product, facts] = [drawable(titleWords(plan.title)), drawable(besides)];
  if (product === null || (facts === null && besides !== "")) return null;
  const creator = plan.creator === null ? null : drawable(plan.creator);
  const counts = [
    ...(interested === 0 ? [] : [peopleWords(interested)]),
    ...(offers === 0 ? [] : [offersWords(offers)]),
  ];
  return {
    head: said(t(plan.open ? "wanted.context" : "wanted.image.closed")),
    product,
    facts,
    creator: said(creator === null ? t("wanted.creatorSomeone") : t("wanted.creator", { creator })),
    label: said(t("wanted.price")),
    amount: said(formatAmount(plan.desiredXof)),
    counts: counts.map(said),
    foot: said(t(plan.joinable ? "wanted.image.join" : "wanted.image.see", { when: formatDateTime(now, { now }) })),
  };
}
