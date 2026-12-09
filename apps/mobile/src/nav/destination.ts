// Where a buyer was going when the app asked them to sign in, kept through sign-in and B03 so they
// land there after (T19; ux §01, "Back, resume and account gates"). It travels as the routes'
// `next` parameter, which a link can set too, so only the app's own places are accepted: anything
// else lands on Accueil, never somewhere a link chose. Stage 1 has no gated action yet (publishing
// a request comes in Stage 2), so a destination is a place; the object and its quantity join with
// the actions that need them.
export const DESTINATIONS = ["/accueil", "/recherches", "/bons-plans", "/moi", "/pro/accueil"] as const;
export type Destination = (typeof DESTINATIONS)[number];

export const HOME: Destination = "/accueil";

/** The place a `next` parameter names, if it's one of the app's; Accueil otherwise. */
export function destinationOf(next: unknown): Destination {
  const value = Array.isArray(next) ? (next as unknown[])[0] : next;
  return (DESTINATIONS as readonly unknown[]).includes(value) ? (value as Destination) : HOME;
}
