// The catalog's own addresses for adding a product (./nouveau/page.tsx; ADR-083), with what's known of it: its
// category, its general product, and the shop's proposal it's made for.
export const NEW_PRODUCT = "/catalogue/produits/nouveau";

/** The page that adds a product. A general product goes with its category, whose own the page offers. */
export function newProductHref({
  category = null,
  family = null,
  proposal = null,
}: {
  readonly category?: string | null;
  readonly family?: string | null;
  readonly proposal?: string | null;
} = {}): string {
  const query = new URLSearchParams();
  if (category !== null) query.set("categorie", category);
  if (family !== null) query.set("famille", family);
  if (proposal !== null) query.set("proposition", proposal);
  const text = query.toString();
  return text === "" ? NEW_PRODUCT : `${NEW_PRODUCT}?${text}`;
}

/** A shop's proposal, on its own page. */
export const proposalHref = (proposal: string) => `/catalogue/${encodeURIComponent(proposal)}`;
