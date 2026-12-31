// The ways into a screen from several others. Trouve-moi ça, from Accueil's button and B08's
// "Créer une recherche" (T66, FQ52): its first page, filled in with what this phone kept (ADR-097).
// La boutique (B31, slice 9; docs/plans/stage-2-app-storefront.md): « Voir la boutique » on an offer,
// a reservation, a pickup or a shop's price of the day (B11), where the answer names the branch's public
// page.
import { useRouter } from "expo-router";

import { carryZones } from "../daily/zones.tsx";

export function useOpenFind(): () => void {
  const router = useRouter();
  return () => {
    router.push("/trouve-moi-ca");
  };
}

/** Opens a product's page in Le Prix du Jour, where shops say its price or where it's asked for: from a shop's page or its
 * news (ADR-100), with that shop's zone among those compared, for that visit alone (T17). */
export function toPrices(router: ReturnType<typeof useRouter>, variantId: string, zone: { id: string; name: string }) {
  carryZones([zone]);
  router.push({ pathname: "/prix-du-jour/[id]", params: { id: variantId } });
}

/** What a product cost where the buyer pressed on it, at that shop: its page says it when it has changed since. */
export const atShop = (publicId: string, variantId: string) => `${publicId}/${variantId}`;

/** Opens a branch's public page; undefined, so no link shows, without one. */
export const toShop = (
  router: ReturnType<typeof useRouter>,
  storefrontId: string | null | undefined,
): (() => void) | undefined =>
  storefrontId
    ? () => {
        router.push({ pathname: "/boutique/[id]", params: { id: storefrontId } });
      }
    : undefined;
