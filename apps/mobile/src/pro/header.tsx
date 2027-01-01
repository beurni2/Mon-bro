// Espace Pro's header for each screen, from its context (src/pro/context.tsx): « Maison Awa · Gounghin », the business and
// the active branch's zone, pressable to M03 / Changer de boutique for someone who works at more than one branch and for
// the owner, who adds another there (ADR-108); "Aucune boutique" for a business with no branch (F18), "Aucune entreprise"
// before any (D3), and, during M01, what the form says so far ("Première boutique": F21). On a page opened over a tab's
// first, the arrow back, which does what Android's Back does there.
import { useNavigation, useRoute, useRouter, useSegments, type Href } from "expo-router";

import { tp } from "../copy/index.ts";
import { pressBack } from "../nav/back.ts";
import { ProHeader, type ProHeaderProps } from "../screens/Pro.tsx";
import type { ProContextState } from "./context.tsx";
import { shopPlace } from "./place.ts";

export function headerOf(context: ProContextState): ProHeaderProps {
  if (!context.pro) return {};
  if (!context.merchant) return { business: context.draft?.business_name.trim() || tp("header.noBusiness") };
  if (!context.active) return { business: context.merchant.business_name, branch: tp("header.none") };
  return {
    business: context.merchant.business_name,
    branch: shopPlace(context.active.branch, context.pro),
  };
}

/** Whether another page of the same tab stands beneath this one, asked as it's left: a link opens one alone. */
export function useAbove() {
  const navigation = useNavigation();
  const { key } = useRoute();
  return () => (navigation.getState()?.routes.findIndex((one) => one.key === key) ?? 0) > 0;
}

/** What the arrow does on a page over a tab's first: Android's Back there, else the page beneath, or the tab's first for
 * one a link opened alone. */
export function useHeaderBack() {
  const router = useRouter();
  const above = useAbove();
  const segments: string[] = useSegments();
  return () => {
    pressBack(() => {
      if (above()) router.back();
      else router.dismissTo(`/pro/${segments[1] ?? "accueil"}` as Href);
    });
  };
}

export function useProHeader(context: ProContextState) {
  const router = useRouter();
  const { name } = useRoute();
  const segments: string[] = useSegments();
  const tab = segments[1] ?? "accueil";
  const back = useHeaderBack();
  // Not on « Changer de boutique » itself, which is there already.
  const switchable =
    name !== "changer" && ((context.pro?.branches.length ?? 0) > 1 || (context.owner && context.active !== null));
  return (
    <ProHeader
      {...headerOf(context)}
      onSwitch={
        switchable
          ? () => {
              router.navigate({ pathname: "/pro/boutique/changer", params: { de: tab } });
            }
          : undefined
      }
      onBack={name === "index" ? undefined : back}
    />
  );
}
