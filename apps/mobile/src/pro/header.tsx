// Espace Pro's header for each screen, from its context (src/pro/context.tsx): the business and the
// active branch's zone, pressable to M03 / Changer de boutique for someone who works at more than
// one branch; "Aucune boutique" for a business with no branch (F18), "Aucune entreprise" before
// any (D3), and, during M01, what the form says so far ("Première boutique": F21).
import { useRouter } from "expo-router";

import { tp } from "../copy/index.ts";
import { ProHeader, type ProHeaderProps, type ProScope } from "../screens/Pro.tsx";
import type { ProContextState } from "./context.tsx";

export function headerOf(context: ProContextState): ProHeaderProps {
  if (!context.pro) return {};
  if (!context.merchant)
    return {
      business: context.draft?.business_name.trim() || tp("header.noBusiness"),
      branch: tp("header.none"),
    };
  if (!context.active) return { business: context.merchant.business_name, branch: tp("header.none") };
  return { business: context.merchant.business_name, branch: context.active.branch.zone.name };
}

/** The active branch as the tabs' panels name it ("Maison Awa · Gounghin"). */
export function scopeOf(context: ProContextState): ProScope | undefined {
  if (!context.merchant || !context.active) return undefined;
  return { business: context.merchant.business_name, branch: context.active.branch.zone.name };
}

export function useProHeader(context: ProContextState) {
  const router = useRouter();
  const switchable = (context.pro?.branches.length ?? 0) > 1;
  return (
    <ProHeader
      {...headerOf(context)}
      onSwitch={
        switchable
          ? () => {
              router.navigate("/pro/boutique/changer");
            }
          : undefined
      }
    />
  );
}
