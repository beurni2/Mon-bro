// What Trouve-moi ça says of what shops list, and of the request that may follow (ADR-097; src/screens/Listed.tsx draws it;
// docs/plans/stage-6-app-listed-first.md).
// - Every price names its shop, its zone and when it was confirmed (T4), all in the same words (T73).
// - Before anything goes: who would receive it, what they'd read (T14), and what they never do (T8).
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import type { Listed, ListedItem } from "../api/listed.ts";
import { tb } from "../copy/index.ts";
import { confirmedWhen } from "../daily/dayWords.ts";
import type { AskedView, ListedView, RequestView, SentView } from "../screens/Listed.tsx";
import type { Said } from "./matchWords.ts";
import {
  budgetOf,
  countText,
  MOST_QUANTITY,
  quantityOf,
  WANTED,
  type ComposeProduct,
  type SchemaAttribute,
  type Terms,
} from "./terms.ts";
import { checkRows, precisionsLine, productLine } from "./termWords.ts";
import type { Tried } from "./usePublish.ts";

/** « 1 pièce », « 2 pièces ». */
export const piecesText = (count: number) =>
  count === 1 ? tb("listed.pieceOne") : tb("listed.pieces", { count: countText(count) });

const said = (words: (amount: string) => string, amount: number): Said => ({
  text: words(formatAmount(amount)),
  spoken: words(spokenAmount(amount)),
});

/** « Ton prix : 150 000 F CFA maximum », and for how many when it's several. */
export const askedOf = (words: string, amount: number, quantity: number): AskedView => ({
  words,
  price: said(
    (written) =>
      quantity === 1
        ? tb("listed.asked", { amount: written })
        : tb("listed.askedFor", { count: piecesText(quantity), amount: written }),
    amount,
  ),
});

/** « 2 pièces : 250 000 F CFA »; none for one, whose price says it. */
export const totalFor = (quantity: number, total: number): Said | null =>
  quantity === 1
    ? null
    : said((written) => tb("listed.total", { count: piecesText(quantity), amount: written }), total);

/** The shop changed its price since the buyer found it at `before` (T27). */
export const movedOf = (before: number | undefined, amount: number): Said | null =>
  before === undefined || before === amount ? null : said((written) => tb("listed.moved", { amount: written }), before);

export const listedViewOf = ({ entry, price, total }: ListedItem, quantity: number, now: number): ListedView => {
  const when = confirmedWhen(price.confirmedAt, now);
  return {
    id: price.id,
    entry,
    amount: said((written) => written, price.amount),
    total: totalFor(quantity, total),
    shop: tb("daily.place", { shop: price.shop.name, zone: price.shop.zone }),
    confirmed: {
      text: tb("daily.onlyConfirmed", { when: when.text }),
      spoken: tb("daily.onlyConfirmed", { when: when.spoken }),
    },
  };
};

/** Why nothing is shown: listed above what they'd pay, from how much, or listed nowhere, and what can be done of it
 * unless nobody could answer. */
export const missingOf = (
  above: Listed["above"],
  quantity: number,
  nobody: boolean,
): { title: string; body: string | null } =>
  above
    ? {
        title: tb("listed.above"),
        body:
          quantity === 1
            ? tb("listed.aboveFrom", { amount: formatAmount(above.lowest) })
            : tb("listed.aboveFromFor", { count: piecesText(quantity), amount: formatAmount(above.lowest) }),
      }
    : { title: tb("listed.missing"), body: nobody ? null : tb("listed.missingBody") };

/** Whom the request would reach: the shops that have the product, or a category's, how many of them once it's known. */
export type Reached = {
  /** Null for a guest, who reads it once signed in. */
  count: number | null;
  /** The category's name, when it's its shops that would receive it. */
  category: string | null;
  /** Chosen by the buyer: another one may have shops. */
  picked: boolean;
};

function whoWords({ count, category, picked }: Reached): string {
  if (count === null) return tb("listed.guest");
  if (count === 0) return tb(picked ? "listed.nobodyHere" : "listed.nobody");
  const who =
    category === null
      ? count === 1
        ? tb("listed.sellersOne")
        : tb("listed.sellers", { count: countText(count) })
      : count === 1
        ? tb("listed.ofCategoryOne", { category })
        : tb("listed.ofCategory", { count: countText(count), category });
  return `${who} ${tb("listed.onlyYours")}`;
}

/** The request as the buyer reads it before it goes (T14). */
export function requestViewOf({
  product,
  schema,
  terms,
  above,
  dearer,
  categories,
  chosenCategory,
  reached,
  matches,
  choosing,
}: {
  product: ComposeProduct;
  schema: readonly SchemaAttribute[];
  terms: Terms;
  /** Something is listed, above what the buyer would pay. */
  above: boolean;
  /** This product itself, in that state: its shops will know it's wanted cheaper, never at what price (T8). */
  dearer: boolean;
  /** The categories of a product the catalog doesn't know. */
  categories: readonly { id: string; name: string }[];
  chosenCategory: string | null;
  /** Null until whom it reaches is known. */
  reached: Reached | null;
  /** What the words found in the catalog. */
  matches: readonly ComposeProduct[];
  /** The buyer says it isn't the right product. */
  choosing: boolean;
}): RequestView {
  const wanted = product.kind === "wanted";
  const one = reached?.count === 1;
  // Read by nobody: no shop could answer, or the buyer hasn't said which ones.
  const nobody = reached?.count === 0 || (wanted && chosenCategory === null);
  const seen = {
    product: product.title,
    condition: tb(`listed.conditions.${terms.condition}`),
    count: piecesText(quantityOf(terms.quantity) ?? 1),
  };
  // The condition and how many are said already; « produit proche accepté » goes without saying, until the buyer refuses it.
  const said = ["preview-quantity", "preview-condition", ...(terms.alternatives ? ["preview-alternatives"] : [])];
  return {
    title: wanted ? tb("listed.which") : above ? tb("listed.better") : null,
    categories: wanted ? { items: categories, chosen: chosenCategory } : null,
    who: reached ? whoWords(reached) : null,
    seen: nobody
      ? null
      : {
          shown: tb(one ? "listed.seenOne" : "listed.seen", seen),
          hidden: tb(
            dearer ? (one ? "listed.cheaperOne" : "listed.cheaper") : one ? "listed.unseenOne" : "listed.unseen",
          ),
        },
    rows: checkRows(product, schema, terms).filter((row) => !said.includes(row.testID)),
    description: terms.description.trim() || null,
    photo: terms.photoId !== null,
    precised: precisionsLine(product, schema, terms) !== "",
    products:
      matches.length === 0
        ? null
        : {
            items: choosing
              ? [
                  ...matches.map((match) => ({ id: match.id, title: match.title, line: productLine(match) })),
                  { id: WANTED, title: tb("listed.anotherProduct"), line: "" },
                ]
              : [],
            chosen: product.id,
          },
  };
}

/** « Neuf · 1 pièce », on the request once it's sent. */
export const sentLine = (condition: Terms["condition"], quantity: number) =>
  [tb(`compose.conditions.${condition}`), piecesText(quantity)].join(" · ");

/** A request that may have gone, as it went. */
export const triedViewOf = ({ title, body }: Tried): SentView => ({
  title,
  line: sentLine(body.condition, body.quantity),
  description: body.description.trim() || null,
});

/** How many are asked for; one while what was typed can't be asked for. */
export const piecesIn = (typed: string): number => {
  const count = quantityOf(typed);
  return count !== null && count >= 1 && count <= MOST_QUANTITY ? count : 1;
};

/** The price a buyer typed, when it's one a search can use. */
export const priceIn = (typed: string): number | null => {
  const amount = budgetOf(typed);
  return amount === null || amount < 1 ? null : amount;
};
