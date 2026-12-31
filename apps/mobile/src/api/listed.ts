// What shops already list (B05; ADR-094; docs/plans/stage-6-app-listed-first.md): Trouve-moi ça's first answer. Nothing is
// asked of any shop, and nothing is kept: what the buyer would pay goes in the body alone (T8), never in an address, a
// query's key or the phone's cache. The prices are the shops' own, each with its shop and its last instant (T2, T4).
import { dayPrice, type DayPrice } from "./daily.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { buyerVariant, composeProduct, type BuyerEntry } from "./requests.ts";
import type { ComposeProduct } from "../requests/terms.ts";
import type { Send } from "./session.ts";
import { isListedProducts, type ListedProductsBody, type ListedSearchBody } from "./shapes.ts";

/** A product at one shop, at its price. */
export type ListedItem = {
  entry: BuyerEntry;
  price: DayPrice;
  /** The price for how many were asked. */
  total: number;
};

export type Listed = {
  /** At the buyer's price or below, cheapest first: the first fifty. */
  items: ListedItem[];
  /** How many there are, those past the fiftieth included. */
  count: number;
  /** Listed above it: from how much. Never which ones. */
  above: { lowest: number } | null;
  /** With nothing listed at that price, what a request could name, best first; none when the catalog doesn't know it. */
  matches: ComposeProduct[];
  /** Until when that's known: the first of those prices to end (T2). */
  until?: string;
  serverTime: string;
};

/** `POST /v1/listed-product-searches`. */
export const listedQuery = (send: Send, body: ListedSearchBody) => async (): Promise<Fetched<Listed>> => {
  const { data, at }: Fetched<ListedProductsBody> = await fetched(
    send,
    { method: "POST", path: "/v1/listed-product-searches", body },
    isListedProducts,
  );
  // A total that isn't the price for that many, or is past what the buyer would pay, is no answer to this search.
  const most = body.max_total_xof ?? Infinity;
  if (data.items.some((one) => one.total_xof !== one.price.amount_xof * body.quantity || one.total_xof > most))
    throw new FailureError({ kind: "unavailable" });
  return {
    data: {
      items: data.items.map((one) => ({
        entry: buyerVariant(one.variant),
        price: dayPrice(one.price),
        total: one.total_xof,
      })),
      count: data.count,
      above: data.above ? { lowest: data.above.lowest_total_xof } : null,
      matches: data.matches.filter((one) => one.status === "published").map(composeProduct),
      ...(data.counted_until === undefined ? {} : { until: data.counted_until }),
      serverTime: data.server_time,
    },
    at,
  };
};
