// The catalog's own addresses for creating a product (./nouveau/page.tsx, ./nouvelle-famille/page.tsx,
// ./nouvelle-variante/page.tsx), each with the shop's proposal it's created for, when there is one
// (slice 4c).
export const NEW_PRODUCT = "/catalogue/produits/nouveau";
export const NEW_FAMILY = "/catalogue/produits/nouvelle-famille";
export const NEW_VARIANT = "/catalogue/produits/nouvelle-variante";

function href(path: string, params: Readonly<Record<string, string | null>>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) if (value !== null) query.set(name, value);
  const text = query.toString();
  return text === "" ? path : `${path}?${text}`;
}

/** A new variant of this family. */
export const newVariantHref = (familyId: string, proposal: string | null = null) =>
  href(NEW_VARIANT, { famille: familyId, proposition: proposal });

/** A new family of this category. */
export const newFamilyHref = (categoryId: string, proposal: string | null = null) =>
  href(NEW_FAMILY, { categorie: categoryId, proposition: proposal });

/** Choosing where a new product goes, from a category once it's known. */
export const newProductHref = (categoryId: string | null = null) => href(NEW_PRODUCT, { categorie: categoryId });
