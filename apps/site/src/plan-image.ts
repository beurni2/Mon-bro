// What a Plan d'offre's share image says (spec §21; docs/plans/stage-6-web.md "The share image"; T4, T9, T16,
// T28, T36, T37, T44): the page's own model in fewer words, shorter where a line is short. It carries the hour it
// was read, since a messenger keeps it longer than its price stays true.
import { formatAmount, formatDateTime } from "@monbro/domain/format";

import { drawable, said } from "./drawable.ts";
import { endedKey, isRunning, planPrice, type Plan, type PriceSaid } from "./plan.ts";
import { titleWords } from "./product.ts";
import { t } from "./strings.ts";

export interface PlanImage {
  /** « Plan d’offre », and why nobody new can take part now, when that is so. */
  readonly head: string;
  readonly product: string;
  /** What the price goes with besides: a used product, and the pack its title doesn't state (T4). */
  readonly facts: string | null;
  readonly shop: string;
  readonly zone: string;
  readonly panel: {
    /** The plan's first price, struck out over the price once it's below it. */
    readonly struck: string | null;
    readonly label: string | null;
    readonly main: string;
    /** Whether `main` is an amount: the template's largest figures. */
    readonly amount: boolean;
    readonly lines: readonly string[];
  };
  readonly foot: string;
}

/** Which price it is, as the page says it (app/plan-price.tsx). */
function imageLabel({ from, single, startingXof }: PriceSaid): string {
  if (from !== null) return t("plan.image.from", { count: from });
  if (single) return t("plan.image.single");
  return t(startingXof === null ? "plan.image.first" : "plan.image.now");
}

/** The page's three prices at most (T28; ADR-106), the first struck out once the price is below it, and fees apart from
 * all of them (T32). What is paid now is on the plan's page, as it is for the app's cards (ADR-086). */
function panelOf(plan: Plan): PlanImage["panel"] {
  const { state, confirmed: count, places, priceXof } = plan;
  const price = planPrice(plan);
  if (price !== null) {
    const { startingXof, lowestXof, single } = price;
    const lower = lowestXof === null ? [] : [t("plan.image.lower", { amount: formatAmount(lowestXof) })];
    const fees = plan.payment.feesXof > 0 ? [t("plan.feesApart")] : [];
    if (state === "scheduled") {
      const amount = formatAmount(plan.maximumXof);
      return {
        struck: null,
        label: t("plan.image.opens"),
        main: formatDateTime(plan.opensAt, { now: plan.serverTime }),
        amount: false,
        lines: [t(single ? "plan.image.price" : "plan.image.starting", { amount }), ...lower, ...fees],
      };
    }
    return {
      struck: startingXof === null ? null : formatAmount(startingXof),
      label: imageLabel(price),
      main: formatAmount(price.xof),
      amount: true,
      lines: [...lower, ...fees, t("plan.image.confirmed", { count, places })],
    };
  }
  if (state === "successful" && priceXof !== null) {
    return {
      struck: null,
      label: t("plan.price.final.label"),
      main: formatAmount(priceXof),
      amount: true,
      lines: [count === 1 ? t("plan.bookedOne") : t("plan.booked", { count })],
    };
  }
  return { struck: null, label: null, main: t(endedKey(plan)), amount: false, lines: [] };
}

function headOf({ state, closedToNew }: Plan): string {
  if (state === "verifying") return t("plan.image.checking");
  if (!isRunning(state) || closedToNew === null) return t("plan.context");
  return t(closedToNew === "full" ? "plan.image.full" : "plan.image.stopped");
}

/** Null for a plan whose product, pack, shop or zone it can't write: a price never goes without them. */
export function planImage(plan: Plan): PlanImage | null {
  const besides = [plan.condition === "used" ? t("plan.condition.used") : null, plan.pack]
    .filter((one) => one !== null)
    .join(" · ");
  const [product, shop, zone] = [drawable(titleWords(plan.title)), drawable(plan.shop.name), drawable(plan.shop.zone)];
  const facts = drawable(besides);
  if (product === null || shop === null || zone === null || (facts === null && besides !== "")) return null;
  const { struck, label, main, amount, lines } = panelOf(plan);
  const moves = plan.state === "open" || plan.state === "verifying";
  const when = formatDateTime(plan.serverTime, { now: plan.serverTime });
  const foot = t(moves ? "plan.image.footPrice" : "plan.image.foot", { when });
  return {
    head: said(headOf(plan)),
    product,
    facts,
    shop,
    zone,
    panel: {
      struck: struck === null ? null : said(struck),
      label: label === null ? null : said(label),
      main: said(main),
      amount,
      lines: lines.map(said),
    },
    foot: said(plan.simulated ? t("plan.image.simulated", { foot }) : foot),
  };
}
