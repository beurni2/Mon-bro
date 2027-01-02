// Where a buyer was going when the app asked them to sign in, kept through sign-in and B03 so they
// land there after (T19; ux §01, "Back, resume and account gates"). It travels as the routes'
// `next` parameter, which a link can set too, so only the app's own places are accepted: anything
// else lands on Accueil, never somewhere a link chose. A destination is a place; the object and its
// quantity join with the actions that need them. Stage 2's first gated action is sending a
// request (spec §4, "Guest to account"): a guest signs in from Trouve-moi ça's results and lands back on them, the
// draft carried into the account (src/requests/draft.ts), and nothing goes until they press again; reserving what it
// found, or reporting what its shop says, comes back to that shop's price (ADR-097). Stage 3's is asking for a price: back on the
// same pack of Le Prix du Jour, whose page anyone can open; and reserving at one of its prices, back on the
// review of that shop's price, which holds nothing until « Réserver » is pressed there; and watching a pack's
// price, back on its form, which makes no alert by itself; and keeping a pack or a shop, back on its page,
// where nothing is kept until the heart is pressed again. Stage 6's is joining a Plan d'offre, back on its page, where
// nothing is joined until « Je participe » is pressed again. Stage 7's is joining a Plan d'achat, back on its zones as ticked
// (src/plans/ZonesFlow.tsx), where nothing is joined until the button is pressed again; and starting one, back on its page as
// filled, where nothing is published until then either.
export const DESTINATIONS = [
  "/accueil",
  "/recherches",
  "/bons-plans",
  "/moi",
  "/pro/accueil",
  "/trouve-moi-ca/resultats",
] as const;
export type Destination =
  | (typeof DESTINATIONS)[number]
  | `/prix-du-jour/${string}`
  | `/trouve-moi-ca/article/${string}`
  | `/boutique/${string}`
  | `/plans-d-offre/${string}`
  | `/plans-d-achat/${string}`;

/** A pack's page in Le Prix du Jour, by an id like the catalog's: letters, digits, « _ » and « - » alone. */
const PACK = /^\/prix-du-jour\/(?!zones$|demandes$|alertes$)[A-Za-z0-9_-]{1,80}$/u;
/** The review of one of its prices, by that price's id. */
const PRICE =
  /^\/prix-du-jour\/(?!zones\/|demandes\/|alertes\/)[A-Za-z0-9_-]{1,80}\/reserver\?prix=[A-Za-z0-9_-]{1,120}$/u;
/** The form of an alert on its price. */
const ALERT = /^\/prix-du-jour\/(?!zones\/|demandes\/|alertes\/)[A-Za-z0-9_-]{1,80}\/alerte$/u;
const isPack = (value: unknown): value is `/prix-du-jour/${string}` =>
  typeof value === "string" && (PACK.test(value) || PRICE.test(value) || ALERT.test(value));

/** A product Trouve-moi ça found at a shop, or the review of its price there: by the product, that price, the shop's zone,
 * where it's read again, and how many when it's several. */
const LISTED =
  /^\/trouve-moi-ca\/article\/[A-Za-z0-9_-]{1,80}(\/reserver)?\?prix=[A-Za-z0-9_-]{1,120}&zone=[A-Za-z0-9_-]{1,80}(&nombre=[1-9][0-9]{0,3})?$/u;
const isListed = (value: unknown): value is `/trouve-moi-ca/article/${string}` =>
  typeof value === "string" && LISTED.test(value);
/** One of Trouve-moi ça's: a guest's search goes with them through the sign-in it opened (src/requests/draft.ts). */
export const isOfSearch = (destination: Destination) => destination.startsWith("/trouve-moi-ca/");

const several = (quantity: number) => (quantity > 1 ? (`&nombre=${String(quantity)}` as const) : "");
export const listedPage = (variantId: string, priceId: string, zoneId: string, quantity: number) =>
  `/trouve-moi-ca/article/${variantId}?prix=${priceId}&zone=${zoneId}${several(quantity)}` as const;
export const listedReview = (variantId: string, priceId: string, zoneId: string, quantity: number) =>
  `/trouve-moi-ca/article/${variantId}/reserver?prix=${priceId}&zone=${zoneId}${several(quantity)}` as const;

/** A shop's public page, by its public id. */
const SHOP = /^\/boutique\/[A-Za-z0-9_-]{1,80}$/u;
const isShop = (value: unknown): value is `/boutique/${string}` => typeof value === "string" && SHOP.test(value);

/** A product at a shop, from the shop's own page or its news (ADR-100), or the review of its price there: read in the shop's
 * zone, wherever the buyer's are. */
const SHOP_PRODUCT =
  /^\/boutique\/[A-Za-z0-9_-]{1,80}\/produit\/[A-Za-z0-9_-]{1,80}(\/reserver\?prix=[A-Za-z0-9_-]{1,120}&|\?)zone=[A-Za-z0-9_-]{1,80}$/u;
const isShopProduct = (value: unknown): value is `/boutique/${string}` =>
  typeof value === "string" && SHOP_PRODUCT.test(value);
export const shopProduct = (publicId: string, variantId: string, zoneId: string) =>
  `/boutique/${publicId}/produit/${variantId}?zone=${zoneId}` as const;
export const shopProductReview = (publicId: string, variantId: string, priceId: string, zoneId: string) =>
  `/boutique/${publicId}/produit/${variantId}/reserver?prix=${priceId}&zone=${zoneId}` as const;

/** A Plan d'offre, by its id. */
const PLAN = /^\/plans-d-offre\/[A-Za-z0-9_-]{1,80}$/u;
/** The same, from the Plan d'achat it answers. */
const ANSWER = /^\/plans-d-offre\/[A-Za-z0-9_-]{1,80}\?achat=[A-Za-z0-9_-]{1,80}$/u;
const isPlan = (value: unknown): value is `/plans-d-offre/${string}` => typeof value === "string" && PLAN.test(value);
const isAnswer = (value: unknown): value is `/plans-d-offre/${string}` =>
  typeof value === "string" && ANSWER.test(value);
export const planPage = (planId: string, wantedId: string | null) =>
  wantedId === null ? (`/plans-d-offre/${planId}` as const) : (`/plans-d-offre/${planId}?achat=${wantedId}` as const);

/** A Plan d'achat, by its id, or the zones to join it with. */
const WANTED = /^\/plans-d-achat\/[A-Za-z0-9_-]{1,80}(\/zones)?$/u;
const isWanted = (value: unknown): value is `/plans-d-achat/${string}` =>
  typeof value === "string" && WANTED.test(value);

/** The Plan d'achat being written, by its product: back to its page as it was filled (src/plans/CreateFlow.tsx). */
const CREATING = /^\/plans-d-achat\/creer\/plan\?produit=[A-Za-z0-9_-]{1,80}&mien=1$/u;
const isCreating = (value: unknown): value is `/plans-d-achat/${string}` =>
  typeof value === "string" && CREATING.test(value);
export const isOfCreating = (destination: Destination) => isCreating(destination);
export const creatingPlan = (entryId: string) => `/plans-d-achat/creer/plan?produit=${entryId}&mien=1` as const;

/** One of the pages anyone may see, a guest among them: a pack's, a shop's, a Plan d'offre's or a Plan d'achat's. */
export type OpenPage =
  `/prix-du-jour/${string}` | `/boutique/${string}` | `/plans-d-offre/${string}` | `/plans-d-achat/${string}`;
export const isOpenPage = (path: string): path is OpenPage =>
  PACK.test(path) || isShop(path) || isPlan(path) || isWanted(path);

export const priceReview = (variantId: string, priceId: string) =>
  `/prix-du-jour/${variantId}/reserver?prix=${priceId}` as const;

export const newAlert = (variantId: string) => `/prix-du-jour/${variantId}/alerte` as const;

export const HOME: Destination = "/accueil";

/** The place a `next` parameter names, if it's one of the app's; Accueil otherwise. */
export function destinationOf(next: unknown): Destination {
  const value = Array.isArray(next) ? (next as unknown[])[0] : next;
  if (isPack(value) || isListed(value) || isShop(value) || isShopProduct(value) || isPlan(value) || isWanted(value))
    return value;
  if (isCreating(value) || isAnswer(value)) return value;
  return (DESTINATIONS as readonly unknown[]).includes(value) ? (value as Destination) : HOME;
}
