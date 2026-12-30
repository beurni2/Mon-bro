// A shop's products in words (M07; ADR-089; docs/plans/stage-6-app-listing.md): what a line of Mes produits and of the
// search says, and what stands under the two boxes of a product's own page. The screens only draw what these give.
// - A price is written while its 24 hours run, by the server's time (T2), beside « Stock épuisé » too; past that, what's to
//   do about it. The shop's public price only: an offer's is never read here (T4, T28).
// - A stock is written as it was counted; never counted, by what the shop said of it, and nothing when it said nothing.
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import type { PriceSaid } from "../api/priceSaid.ts";
import type { OwnCard, OwnProduct, OwnSheet, OwnSheetLine, OwnStock } from "../api/products.ts";
import { tp } from "../copy/index.ts";
import { folded } from "../prefs/search.ts";
import type { ShelfView } from "../screens/MyProducts.tsx";
import { grouped, unitsWord } from "./catalogWords.ts";
import { hiddenTitle, priceStateOf, untilWords } from "./priceWords.ts";
import { cardLine, conditionWord } from "./productWords.ts";

/** What Mes produits' lines need of a registration. */
export type ShelfProduct = Pick<
  OwnProduct,
  "id" | "variant" | "archived" | "condition" | "state" | "availability" | "price" | "stock"
>;

/** `hidden`: none of the branch's prices reaches buyers now. */
function priceOnLine(price: PriceSaid | undefined, now: number, hidden: boolean, out: boolean) {
  if (price === undefined || hidden) return null;
  const state = priceStateOf(price, now);
  switch (state) {
    // None left, or none free: the stock's own line says so, under the price the shop gave.
    case "inProducts":
    case "noUnit":
    case "shown": {
      const { last, withdrawn } = price;
      if (!last || withdrawn || last.availability === "unavailable" || now >= Date.parse(last.expiresAt)) return null;
      return { text: formatAmount(last.amount), spoken: spokenAmount(last.amount), amount: true };
    }
    case "never":
      return out ? null : todo("add");
    // Said unavailable on the price list alone (M08): what brings it back is its price given again.
    case "expired":
    case "unavailable":
      return out ? null : todo("again");
    case "withdrawn":
      return out ? null : todo("withdrawn");
  }
}
const todo = (key: "add" | "again" | "withdrawn") => {
  const text = tp(`products.shelf.price.${key}`);
  return { text, spoken: text, amount: false };
};

/** None left, as the count or the shop's own word has it, whichever says so. */
export const isOut = ({ availability, stock }: Pick<OwnProduct, "availability" | "stock">): boolean =>
  availability === "unavailable" || stock?.onHand === 0;

function stockOnLine(product: ShelfProduct, counts: boolean) {
  const { state, archived, availability, stock } = product;
  // What buyers were promised comes before all else, for whoever may count: nobody else can settle it.
  if (counts && stock?.missing) {
    const short = tp("stock.short", { units: unitsWord(stock.missing) });
    const beside = archived
      ? tp("products.shelf.archived")
      : state === "paused"
        ? tp("products.state.paused")
        : isOut(product)
          ? tp("products.shelf.out")
          : null;
    return { text: [beside, short].filter(Boolean).join(". "), alert: true };
  }
  if (archived) return { text: tp("products.shelf.archived"), alert: true };
  if (state === "paused") return { text: tp("products.state.paused"), alert: false };
  if (isOut(product)) return { text: tp("products.shelf.out"), alert: true };
  if (!stock) return availability === "available" ? { text: tp("products.shelf.in"), alert: false } : null;
  const left = tp("products.shelf.left", { n: grouped(stock.onHand) });
  if (stock.reserved === 0) return { text: left, alert: false };
  const reserved = tp(stock.reserved === 1 ? "stock.says.reservedOne" : "stock.says.reservedMany", {
    n: grouped(stock.reserved),
  });
  return { text: `${left} · ${reserved}`, alert: false };
}

const viewOf = (card: OwnCard) => ({
  id: card.id,
  title: card.title,
  line: cardLine(card),
  named: [card.title, cardLine(card)].filter(Boolean).join(", "),
  photo: card.image ?? null,
});

/** A line of Mes produits. `now`: the server's time, in milliseconds; `hidden`: buyers see none of the shop's prices;
 * `counts`: for someone who may count the stock. */
export function shelfLine(product: ShelfProduct, now: number, hidden = false, counts = false): ShelfView {
  const view = viewOf(product.variant);
  const says = [view.line, conditionWord(product.condition)].filter(Boolean).join(" · ");
  const quiet = product.archived || product.state !== "active";
  const price = quiet ? null : priceOnLine(product.price, now, hidden, isOut(product));
  const stock = stockOnLine(product, counts);
  return {
    ...view,
    line_id: product.id,
    says,
    price: price && { text: price.text, amount: price.amount },
    stock,
    have: false,
    spoken: [view.title, says, price?.spoken, stock?.text].filter(Boolean).join(". "),
  };
}

/** Whether a name holds another as whole words: « Smart TV 43 pouces » says « Smart TV », « Savonnerie » not « Savon ». */
function saysWhole(name: string, words: string): boolean {
  const plain = (text: string) =>
    ` ${folded(text)
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()} `;
  return plain(name).includes(plain(words));
}

/** A line of the search. `have`: the branch sells it already. The kind of product comes first under the name, unless the
 * name says it: « savon » finds a brand's, and the line says why. */
export function foundLine(card: OwnCard, have: boolean): ShelfView {
  const view = viewOf(card);
  const kind = card.family !== undefined && !saysWhole(card.title, card.family) ? card.family : "";
  const says = [kind, view.line].filter(Boolean).join(" · ");
  return {
    ...view,
    line_id: card.id,
    says,
    price: null,
    stock: null,
    have,
    spoken: [view.title, says, have ? tp("products.find.have") : ""].filter(Boolean).join(". "),
  };
}

/** What the price's box stands for, as the page is filled in. */
export type PriceStands = {
  price: PriceSaid;
  now: number;
  /** The branch sells it already in this condition. */
  listed: boolean;
  /** What the box holds: nothing, the last price given, or another. */
  typed: "none" | "last" | "other";
  /** Units left as the page says it; null when it doesn't say. `reserved`: those already promised. */
  units: number | null;
  reserved: number;
};

/** Under « Votre prix »: how long what's typed will be shown, or what stands now. */
export function priceHint({ price, now, listed, typed, units, reserved }: PriceStands): string {
  const state = priceStateOf(price, now);
  if (units === null ? state === "noUnit" : units <= reserved) return tp("prices.noUnit");
  if (state === "withdrawn") return tp(`prices.withdrawn.${price.withdrawn ?? "different_amount"}`);
  if (state === "unavailable" && typed === "none") return tp("products.page.priceOff");
  const last = price.last && {
    amount: formatAmount(price.last.amount),
    until: untilWords(price.last.expiresAt, now),
  };
  // One taken away and sold again finds its price as it was, while its 24 hours run.
  if (state === "shown" && last && typed === "none") return tp("products.page.priceStays", last);
  if (listed && typed === "last") {
    if (state === "shown" && last) return tp("products.page.priceMore", { until: last.until });
    if (state === "expired") return tp("products.page.priceAgain");
  }
  return tp("products.page.priceShown");
}

/** In the box's place, why a product has no price to give: said to whoever gives prices alone. */
export function noPriceWords(line: OwnSheetLine, hidden: OwnSheet["hidden"]): string | null {
  if (line.noPrice === "used") return tp("products.page.priceAsked");
  if (line.noPrice !== undefined) return tp("products.page.priceNotShown");
  return hidden === undefined ? null : tp("products.page.priceHidden", { reason: hiddenTitle(hidden) });
}

/** Under « Combien en avez-vous ? »: those buyers already have. */
export const countHint = (stock: OwnStock | undefined): string | undefined =>
  stock === undefined || stock.reserved === 0
    ? undefined
    : tp(stock.reserved === 1 ? "products.page.countReservedOne" : "products.page.countReservedMany", {
        n: grouped(stock.reserved),
      });
