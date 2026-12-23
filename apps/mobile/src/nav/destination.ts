// Where a buyer was going when the app asked them to sign in, kept through sign-in and B03 so they
// land there after (T19; ux §01, "Back, resume and account gates"). It travels as the routes'
// `next` parameter, which a link can set too, so only the app's own places are accepted: anything
// else lands on Accueil, never somewhere a link chose. A destination is a place; the object and its
// quantity join with the actions that need them. Stage 2's first gated action is publishing a
// request (spec §4, "Guest to account"): a guest signs in from B06 and lands on B07's check page, the
// draft carried into the account (src/requests/draft.ts).
export const DESTINATIONS = [
  "/accueil",
  "/recherches",
  "/bons-plans",
  "/moi",
  "/pro/accueil",
  "/trouve-moi-ca/apercu",
] as const;
export type Destination = (typeof DESTINATIONS)[number];

export const HOME: Destination = "/accueil";

/** The place a `next` parameter names, if it's one of the app's; Accueil otherwise. */
export function destinationOf(next: unknown): Destination {
  const value = Array.isArray(next) ? (next as unknown[])[0] : next;
  return (DESTINATIONS as readonly unknown[]).includes(value) ? (value as Destination) : HOME;
}
