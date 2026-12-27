// Where a buyer was going when the app asked them to sign in, kept through sign-in and B03 so they
// land there after (T19; ux §01, "Back, resume and account gates"). It travels as the routes'
// `next` parameter, which a link can set too, so only the app's own places are accepted: anything
// else lands on Accueil, never somewhere a link chose. A destination is a place; the object and its
// quantity join with the actions that need them. Stage 2's first gated action is publishing a
// request (spec §4, "Guest to account"): a guest signs in from B06 and lands on B07's check page, the
// draft carried into the account (src/requests/draft.ts). Stage 3's is asking for a price: back on the
// same pack of Le Prix du Jour, whose page anyone can open; and reserving at one of its prices, back on the
// review of that shop's price, which holds nothing until « Réserver » is pressed there; and watching a pack's
// price, back on its form, which makes no alert by itself; and keeping a pack or a shop, back on its page,
// where nothing is kept until the heart is pressed again. Stage 6's is joining a Plan d'offre, back on its page, where
// nothing is joined until « Je participe » is pressed again.
export const DESTINATIONS = [
  "/accueil",
  "/recherches",
  "/bons-plans",
  "/moi",
  "/pro/accueil",
  "/trouve-moi-ca/apercu",
] as const;
export type Destination =
  (typeof DESTINATIONS)[number] | `/prix-du-jour/${string}` | `/boutique/${string}` | `/plans-d-offre/${string}`;

/** A pack's page in Le Prix du Jour, by an id like the catalog's: letters, digits, « _ » and « - » alone. */
const PACK = /^\/prix-du-jour\/(?!zones$|demandes$|alertes$)[A-Za-z0-9_-]{1,80}$/u;
/** The review of one of its prices, by that price's id. */
const PRICE =
  /^\/prix-du-jour\/(?!zones\/|demandes\/|alertes\/)[A-Za-z0-9_-]{1,80}\/reserver\?prix=[A-Za-z0-9_-]{1,120}$/u;
/** The form of an alert on its price. */
const ALERT = /^\/prix-du-jour\/(?!zones\/|demandes\/|alertes\/)[A-Za-z0-9_-]{1,80}\/alerte$/u;
const isPack = (value: unknown): value is `/prix-du-jour/${string}` =>
  typeof value === "string" && (PACK.test(value) || PRICE.test(value) || ALERT.test(value));

/** A shop's public page, by its public id. */
const SHOP = /^\/boutique\/[A-Za-z0-9_-]{1,80}$/u;
const isShop = (value: unknown): value is `/boutique/${string}` => typeof value === "string" && SHOP.test(value);

/** A Plan d'offre, by its id. */
const PLAN = /^\/plans-d-offre\/[A-Za-z0-9_-]{1,80}$/u;
const isPlan = (value: unknown): value is `/plans-d-offre/${string}` => typeof value === "string" && PLAN.test(value);

/** One of the pages anyone may see, a guest among them: a pack's, a shop's or a Plan d'offre's. */
export type OpenPage = `/prix-du-jour/${string}` | `/boutique/${string}` | `/plans-d-offre/${string}`;
export const isOpenPage = (path: string): path is OpenPage => PACK.test(path) || isShop(path) || isPlan(path);

export const priceReview = (variantId: string, priceId: string) =>
  `/prix-du-jour/${variantId}/reserver?prix=${priceId}` as const;

export const newAlert = (variantId: string) => `/prix-du-jour/${variantId}/alerte` as const;

export const HOME: Destination = "/accueil";

/** The place a `next` parameter names, if it's one of the app's; Accueil otherwise. */
export function destinationOf(next: unknown): Destination {
  const value = Array.isArray(next) ? (next as unknown[])[0] : next;
  if (isPack(value) || isShop(value) || isPlan(value)) return value;
  return (DESTINATIONS as readonly unknown[]).includes(value) ? (value as Destination) : HOME;
}
