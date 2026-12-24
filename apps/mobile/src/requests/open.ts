// The ways into a screen from several others. Trouve-moi ça, from Accueil's button and B08's
// "Créer une recherche" (T66, FQ52; docs/plans/stage-2-app-requests.md, part 4c): B05, or, with a
// request composed and kept on this phone, B06's "Reprends ta recherche" first (`reprendre=1`, F07).
// La boutique (B31, slice 9; docs/plans/stage-2-app-storefront.md): « Voir la boutique » on an offer,
// a reservation, a pickup or a shop's price of the day (B11), where the answer names the branch's public
// page.
import { useRouter } from "expo-router";

import { useFindDraft } from "./draft.ts";

export function useOpenFind(): () => void {
  const router = useRouter();
  const { draft } = useFindDraft();
  return () => {
    if (draft?.chosen && draft.terms) router.push({ pathname: "/trouve-moi-ca/composer", params: { reprendre: "1" } });
    else router.push("/trouve-moi-ca");
  };
}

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
