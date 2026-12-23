// Mes produits in words (M07; strings/pro.json "products"): a catalog card's line, a condition, a
// state, an availability, and the plural lines the frames draw ("2 produits sélectionnés"). French
// counts 0 and 1 as singular.
import { tp, type ProKey } from "../copy/index.ts";
import type { Availability, Condition, OwnAttribute, OwnCard, RegistrationState } from "../api/products.ts";

/** One attribute as a card says it: a yes-or-no one by its label ("Wi-Fi"), or "Wi-Fi : Non";
 * the others by their value ("43 pouces"). */
function cardWord(attribute: OwnAttribute): string {
  if (attribute.type !== "boolean") return attribute.display;
  return attribute.yes
    ? attribute.label
    : tp("products.attributeOf", { label: attribute.label, value: attribute.display });
}

/** A card's line: the attributes the catalog's cards show, in the schema's order (F02: "43 pouces ·
 * Smart TV · Wi-Fi"). */
export const cardLine = (card: OwnCard): string => cardWords(card).join(" · ");

/** The same, one by one. */
export const cardWords = (card: OwnCard): string[] => card.attributes.filter((one) => one.on_card).map(cardWord);

/** Every attribute the variant states, each with its label (F06: "Écran 43 pouces · Wi-Fi"). */
export const exactLine = (card: OwnCard): string =>
  card.attributes
    .map((one) =>
      one.type === "boolean" ? cardWord(one) : tp("products.exactOf", { label: one.label, value: one.display }),
    )
    .join(" · ");

export const conditionWord = (condition: Condition) => tp(`products.condition.${condition}`);
export const stateWord = (state: RegistrationState) => tp(`products.state.${state}`);
export const availabilityWord = (availability: Availability) => tp(`products.availability.${availability}`);

/** "1 produit sélectionné", "2 produits sélectionnés": the key ending in One for 0 and 1. */
export const counted = (one: ProKey, many: ProKey, count: number) => tp(count <= 1 ? one : many, { count });
