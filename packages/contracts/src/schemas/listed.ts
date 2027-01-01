// What shops already list, as Trouve-moi ça shows it first (B05; the founder, 30 December 2026; ADR-094; T1, T2, T4, T8,
// T9, T64, T66). A buyer says what they look for and, if they like, the price they'd pay: the products shops list at that
// price or below come back with their shop, and no request goes out. The prices are Le Prix du Jour's own, by its one
// rule: the same price has the same id there, and ends at the same instant. What the buyer would pay is read by the server
// for this answer alone: it's kept nowhere, reaches no shop, and is in no address or log (T8).
import Type from "typebox";

import { amountXof, count, id, input, instant, MOST_ZONES, serverTime } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogEntry, CatalogVariantSummary } from "./catalog.ts";
import { RequirementInput } from "./intents.ts";
import { ComparedPrice } from "./prices.ts";

export const ListedByWords = named(
  "ListedByWords",
  "By the buyer's words, read as `searchCatalog` reads them: a product's title, brand or model, or its family's name, so « smartphone » finds every smartphone listed.",
  input({ type: Type.Literal("words"), words: Type.String({ minLength: 1, maxLength: 100 }) }),
);
export const ListedByEntry = named(
  "ListedByEntry",
  "By a product of the catalog: an exact one, or a family, for every product of it that meets `requirements`. A merged product reads as the one it became. One that isn't published finds nothing.",
  input({
    type: Type.Literal("entry"),
    entry_id: id(),
    requirements: opt(
      Type.Array(RequirementInput, {
        maxItems: 40,
        description:
          "Only products that meet the required ones; a preferred one leaves nothing out. A key or a type that isn't the category's answers INVALID_REQUEST naming `requirements`.",
      }),
    ),
  }),
);
export const ListedWhat = tagged("ListedWhat", "What the buyer looks for.", "type", [ListedByWords, ListedByEntry]);

export const ListedSearch = named(
  "ListedSearch",
  "What the buyer looks for, how many, what they'd pay for them all, and where.",
  input({
    what: ListedWhat,
    quantity: Type.Integer({ minimum: 1, maximum: 1000, description: "How many: 1 unless the buyer says." }),
    max_total_xof: opt(
      amountXof(
        "What the buyer would pay for that quantity, at most: theirs alone (T8). Left out, every price is listed.",
        1,
      ),
    ),
    zone_ids: Type.Array(id(), {
      minItems: 1,
      maxItems: MOST_ZONES,
      uniqueItems: true,
      description:
        "Where: the buyer's Mes zones, with any added for this search. Nothing is saved (T17). One that isn't open, or doesn't exist, lists nothing.",
    }),
  }),
);

export const ListedProduct = named(
  "ListedProduct",
  "A product a shop lists now, new and in stock, at the price it confirmed (T2, T4). `price.reservable` is said of one piece: `createReservation` takes at most five (FQ115), and checks then what the shop has free for them.",
  Type.Object({
    variant: CatalogVariantSummary,
    price: ComparedPrice,
    total_xof: amountXof("The price for the quantity asked.", 1),
  }),
);

export const ListedAbove = named(
  "ListedAbove",
  "What the same shops list above the buyer's price: how many, and from how much. Never which ones: the buyer may raise their price, or send a request.",
  Type.Object({
    count: Type.Integer({ minimum: 1, description: "How many are listed above it." }),
    lowest_total_xof: amountXof("The lowest of their prices, for the quantity asked.", 1),
  }),
);

export const ListedProducts = named(
  "ListedProducts",
  "What the shops of these zones list for this search, at the buyer's price or below. The same for everyone who asks the same (T9). A price whose total for the quantity passes 1 000 000 000 F CFA counts nowhere here.",
  Type.Object({
    items: Type.Array(ListedProduct, {
      maxItems: 50,
      description:
        "By price, then the latest confirmation, then id: the first fifty, though `count` counts them all: past them, the buyer says more of what they look for. Empty when no shop lists one at that price.",
    }),
    count: count("How many are listed at the buyer's price or below."),
    above: opt(ListedAbove),
    in_catalog: Type.Boolean({
      description:
        "Whether the catalog has what's looked for. True with no price anywhere, no shop of these zones says its price now; false, the catalog doesn't know it, or the exact product named doesn't meet `requirements`.",
    }),
    matches: Type.Array(CatalogEntry, {
      maxItems: 5,
      description:
        "With `count` 0, what a request could name (`createIntent`), best first. For words: the products `above` counts, by price, each after its family when the words name that too; then what else the words find. For an entry: that entry, a merged one as what it became. Empty while something is listed at the buyer's price, and when `in_catalog` is false. A family's `required_attribute_keys` are asked of a request that names it.",
    }),
    counted_until: opt(
      instant(
        "The soonest `expires_at` among the prices `count` and `above` count, those past the fiftieth included: from then on they aren't known without a new read (T2). Until then they're what they were at `server_time`: a shop may confirm a price, or take one down, at any moment. Absent when they count none.",
      ),
    ),
    server_time: serverTime(),
  }),
);
