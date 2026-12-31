// What a shop's share image says (spec §21; the founder's Mes boutiques of 31 December 2026, §9.3; T7, T9,
// T16): who it is and where. A messenger keeps it longer than anything else stays true: no price, no plan, no
// standing.
import { drawable } from "./plan-image.ts";
import { initialOf, type Storefront } from "./storefront.ts";
import { t } from "./strings.ts";

export interface StorefrontImage {
  readonly name: string;
  readonly place: string;
  readonly line: string;
  /** The first letter of its name, where it has no photo or its photo can't be had. */
  readonly initial: string;
  /** Its first photo's public copy, the small one where there is one. */
  readonly photoUrl: string | null;
}

/** Null for a shop that welcomes no buyer, and for one whose name or place it can't write. */
export function storefrontImage(shop: Storefront): StorefrontImage | null {
  if (shop.standing === "closed") return null;
  const name = drawable(shop.name);
  const place = drawable(t("storefront.place", { zone: shop.zone, locality: shop.locality }));
  if (name === null || place === null) return null;
  const [photo] = shop.photos;
  return {
    name,
    place,
    line: t("storefront.image.line"),
    initial: initialOf(name),
    photoUrl: photo === undefined ? null : (photo.smallUrl ?? photo.url),
  };
}
