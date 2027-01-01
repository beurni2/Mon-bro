// The words of what changed at the shops a buyer follows (ADR-100; docs/plans/stage-6-app-mes-boutiques.md): which shop, when,
// what, and the price of now. The server says each (`listMyShopNews`), and nothing here is worked out but what time it is, by
// the server's clock (T1): a price past its 24 hours is no longer said (T2), and a plan that has ended says how, never that it
// can be joined (T28, T36).
import { formatAmountShort, formatConfirmedAt, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { BuyerEntry } from "../api/requests.ts";
import type { ShopNews } from "../api/shops.ts";
import { tb } from "../copy/index.ts";
import { counts } from "../daily/dayWords.ts";
import { endsOfPlan, planLineOf, stageAt } from "../plans/planWords.ts";
import { entryLine } from "../requests/termWords.ts";

export type NewsView = {
  id: string;
  /** What it opens: this shop's product at its price of now; without one, the product's page in Le Prix du Jour, where
   * others say theirs or where one is asked for; the shop's page for one it ran out of; or the plan. */
  opens:
    | { kind: "product"; publicId: string; variantId: string; zoneId: string; amount: number }
    | { kind: "prices"; publicId: string; variantId: string; zone: { id: string; name: string } }
    | { kind: "shop"; publicId: string }
    | { kind: "plan"; id: string };
  shop: string;
  shopPhoto: string | null;
  /** « Aujourd'hui à 09:20 »; null when its line says that time already, the price's own. */
  when: string | null;
  /** « Baisse de prix », « Nouveau produit », « De retour », « Nouveau bon plan ». */
  what: string;
  /** A price put down, on sunshine: a real chance to pay less. */
  drop: boolean;
  entry: BuyerEntry;
  title: string;
  /** What tells the exact product and its title doesn't say (T64). */
  exact: string;
  price: string | null;
  /** What a plan's price is, beside it: « prix de départ », « prix provisoire », « dès 3 pièces réservées » (T28). */
  beside: string | null;
  /** « Frais à part », of a plan that has fees (T38). */
  apart: string | null;
  /** The price before, crossed out; only beside a price that still counts. */
  before: string | null;
  /** « Confirmé aujourd'hui à 09:20 », « Peut encore baisser à 6 000 F », « Ce plan est terminé », « Prix à voir en boutique ». */
  line: string | null;
  /** « Et 3 autres baisses de prix dans la boutique ». */
  more: string | null;
  simulated: boolean;
  spoken: string;
};

const WHAT = {
  price_drop: "myShops.drop",
  new_product: "myShops.product",
  back_in_stock: "myShops.back",
  new_plan: "myShops.plan",
} as const;

/** What its card says of the thing itself. */
type Now = Pick<NewsView, "price" | "beside" | "apart" | "before" | "line" | "opens"> & { spoken: (string | null)[] };

function planNow(plan: Extract<ShopNews, { kind: "new_plan" }>["plan"], now: number, readAt: string): Now {
  const opens = { kind: "plan" as const, id: plan.id };
  const live = planLineOf(plan, now, readAt, false);
  if (live) {
    const { price, held, when } = live;
    const lower = price.lower && `${tb("plan.lower")} ${price.lower.text}`;
    return {
      opens,
      price: price.amount.text,
      beside: price.beside,
      apart: price.apart,
      before: null,
      // Why nobody new can join now comes before how low it may go.
      line: held ?? lower ?? when.text,
      spoken: [
        price.label,
        price.amount.spoken,
        held ?? (price.lower && `${tb("plan.lower")} ${price.lower.spoken}`),
        price.apart,
        when.spoken,
      ],
    };
  }
  const stage = stageAt(plan, now, readAt);
  const final = plan.finalPrice;
  const how = tb(
    stage === "cancelled" ? "plan.cancelled" : stage === "verifying" ? "plan.verifying.title" : "plan.ended",
  );
  const line = final === null ? how : `${tb("plan.price.final")} · ${how}`;
  return {
    opens,
    price: final === null ? null : formatAmountShort(final),
    beside: null,
    apart: null,
    before: null,
    line,
    spoken: [final === null ? null : spokenAmount(final), line],
  };
}

/** The instants at which one of them says something else: its price's last, its plan's ends. */
export const endsOfNews = (one: ShopNews, readAt: string): string[] =>
  one.kind === "new_plan" ? endsOfPlan(one.plan, readAt) : one.price ? [one.price.expiresAt] : [];

/** One of them as of `now`, by the server's clock in milliseconds; null for a price put down that no longer counts.
 * `shopPhoto`: its shop's, as the shops followed say it. */
export function newsViewOf(one: ShopNews, now: number, readAt: string, shopPhoto: string | null): NewsView | null {
  const entry = one.kind === "new_plan" ? one.plan.entry : one.entry;
  const what = tb(WHAT[one.kind]);
  const priceNow = (): Now | null => {
    if (one.kind === "new_plan") return planNow(one.plan, now, readAt);
    const price = one.price && counts(one.price, now) ? one.price : null;
    if (one.kind === "price_drop" && !price) return null;
    if (price) {
      const before = one.kind === "price_drop" ? one.before : null;
      // Every price says when it was confirmed (T4).
      const confirmed = tb("daily.tileConfirmed", {
        when: formatConfirmedAt(price.confirmedAt, { now: new Date(now).toISOString(), start: false }),
      });
      return {
        opens: {
          kind: "product",
          publicId: one.shop.id,
          variantId: entry.id,
          zoneId: one.shop.zone.id,
          amount: price.amount,
        },
        price: formatAmountShort(price.amount),
        beside: null,
        apart: null,
        before: before === null ? null : formatAmountShort(before),
        line: confirmed,
        spoken: [
          spokenAmount(price.amount),
          before === null ? null : tb("myShops.before", { amount: spokenAmount(before) }),
          confirmed,
        ],
      };
    }
    const gone = one.kind !== "price_drop" && !one.available;
    const line = tb(gone ? "myShops.soldOut" : "shop.noPrice");
    return {
      opens: gone
        ? { kind: "shop", publicId: one.shop.id }
        : { kind: "prices", publicId: one.shop.id, variantId: entry.id, zone: one.shop.zone },
      price: null,
      beside: null,
      apart: null,
      before: null,
      line,
      spoken: [line],
    };
  };
  const said = priceNow();
  if (!said) return null;
  const exact = entryLine(entry);
  // The time once: a price just put down was confirmed at that instant, and its line says so.
  const once = one.kind !== "new_plan" && said.price !== null && one.price?.confirmedAt === one.at;
  const when = once ? null : formatConfirmedAt(one.at, { now: new Date(now).toISOString(), start: true });
  const more =
    one.more === 0 ? null : one.more === 1 ? tb("myShops.oneMore") : tb("myShops.others", { count: one.more });
  const { spoken, ...shown } = said;
  return {
    id: one.id,
    ...shown,
    shop: one.shop.name,
    shopPhoto,
    when,
    what,
    drop: one.kind === "price_drop",
    entry,
    title: entry.title,
    exact,
    more,
    simulated: one.kind === "new_plan" && one.plan.simulated,
    spoken: [what, one.shop.name, entry.title, exact, ...spoken, once ? null : formatFullDateTime(one.at), more]
      .filter(Boolean)
      .join(". "),
  };
}
