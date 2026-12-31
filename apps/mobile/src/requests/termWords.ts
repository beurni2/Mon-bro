// A request's terms in the buyer's words (docs/plans/simple-publish.md), each said once: the line
// under a product's title (B05, B06, B07), the precisions a buyer added (B06), and the rows shops
// will read (B07 · Vérifie ta recherche; T14). Rules on the terms themselves are in terms.ts.
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import {
  countText,
  fixedOf,
  neededOf,
  quantityOf,
  shownOf,
  statedWords,
  type AskedProduct,
  type ComposeProduct,
  type SchemaAttribute,
  type ShownValue,
  type Terms,
} from "./terms.ts";

export const valueText = (value: ShownValue): string => {
  switch (value.kind) {
    case "choice":
      return value.label;
    case "yes":
      return tb("publish.yes");
    case "no":
      return tb("publish.no");
    case "number": {
      const plain = value.unit ? `${value.value}\u00a0${value.unit}` : value.value;
      return value.comparison === "at_least"
        ? tb("publish.atLeast", { value: plain })
        : value.comparison === "at_most"
          ? tb("publish.atMost", { value: plain })
          : plain;
    }
  }
};

type Branded = Pick<AskedProduct, "kind" | "title" | "brand">;

/** « Toutes marques », or a model's brand unless its title says it; nothing of the buyer's own words. */
const brandWords = ({ kind, title, brand }: Branded): string[] =>
  kind === "family"
    ? [tb("compose.allBrands")]
    : brand === undefined || title.toLocaleLowerCase("fr").includes(brand.toLocaleLowerCase("fr"))
      ? []
      : [brand];

/** The brand alone under a product's title, where nothing else is known of it (Recherche publiée). */
export const brandLine = (product: Branded): string => brandWords(product).join("");

/** « Toutes marques · 43 pouces · Smart TV · Wi-Fi », under a product's title: its brand, then what the
 * catalog fixes of it, without what the title already says. */
export const productLine = (product: ComposeProduct): string =>
  [
    ...brandWords(product),
    ...statedWords(
      product.title,
      fixedOf(product).map((one) => ({
        label: one.label,
        display: one.display,
        ...(one.type === "boolean" ? { yes: one.value === true } : {}),
      })),
    ),
  ].join(" · ");

/** The same line for a search's entry (B05): its brand, then what its card states. */
export const entryLine = (entry: BuyerEntry): string =>
  [
    ...brandWords(entry),
    ...(entry.kind === "family"
      ? []
      : statedWords(
          entry.title,
          entry.attributes.filter((one) => one.onCard),
        )),
  ].join(" · ");

/** An exact model on its receipt (B24): its brand, then all the catalog states of it, without what its
 * title already says; with the title, the exact variant (T64). */
export const modelLine = (entry: BuyerEntry): string =>
  [...brandWords(entry), ...statedWords(entry.title, entry.attributes)].join(" · ");

/** The precisions the buyer added, on one line of B06: « Résolution 4K · Garantie souhaitée ·
 * Description ajoutée »; empty when there are none. What the catalog must know isn't one. */
export function precisionsLine(product: ComposeProduct, schema: readonly SchemaAttribute[], terms: Terms): string {
  const shown = shownOf(product, schema, terms);
  const needed = neededOf(product);
  const answers = [...shown.required, ...shown.preferences].flatMap((one) =>
    one.value === null || needed.includes(one.key)
      ? []
      : [
          one.value.kind === "yes"
            ? one.label
            : `${one.label}${one.value.kind === "no" ? "\u00a0:" : ""} ${valueText(one.value)}`,
        ],
  );
  return [
    ...answers,
    ...(terms.warranty === "not_needed" ? [] : [tb(`compose.precisions.${terms.warranty}`)]),
    ...(terms.alternatives ? [] : [tb("compose.precisions.exactOnly")]),
    ...(terms.description.trim() === "" ? [] : [tb("compose.precisions.description")]),
    ...(terms.photoId === null ? [] : [tb("compose.precisions.photo")]),
  ].join(" · ");
}

/** What shops will read under the product (T14): the quantity, the condition, each answer the buyer
 * gave with what it asks of a shop, the warranty when one is asked, and whether a similar product
 * may be offered. What was left unanswered asks nothing and has no row. */
export function checkRows(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  terms: Terms,
): { label: string; value: string; testID: string }[] {
  const shown = shownOf(product, schema, terms);
  return [
    {
      label: tb("publish.quantity"),
      value: countText(quantityOf(terms.quantity) ?? 1),
      testID: "preview-quantity",
    },
    {
      label: tb("publish.condition"),
      value: tb(`compose.conditions.${terms.condition}`),
      testID: "preview-condition",
    },
    ...shown.required.map((one) => ({
      label: one.label,
      value: tb("publish.must", { value: valueText(one.value) }),
      testID: `preview-required-${one.key}`,
    })),
    ...shown.preferences.flatMap((one) =>
      one.value === null
        ? []
        : [
            {
              label: one.label,
              value: tb("publish.wish", { value: valueText(one.value) }),
              testID: `preview-preference-${one.key}`,
            },
          ],
    ),
    ...(terms.warranty === "not_needed"
      ? []
      : [
          {
            label: tb("compose.warranty"),
            value: tb(`compose.warranties.${terms.warranty}`),
            testID: "preview-warranty",
          },
        ]),
    {
      label: tb("publish.similar"),
      value: tb(terms.alternatives ? "publish.similarYes" : "publish.similarNo"),
      testID: "preview-alternatives",
    },
  ];
}
