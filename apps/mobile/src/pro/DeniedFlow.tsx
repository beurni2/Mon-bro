// M03 / Accès refusé (handoff 2's F11; handoff 4's part 6, F06 to F08) in place of a screen the active
// role may not open: Demandes, Offres, Ventes, the stock, the fiche or the team (T20). « Revenir à Boutique »
// and Android's Back both lead to Boutique, whichever tab the refusal is in, as the frames' notes say:
// Boutique's own pages close onto it, another tab's open it from there. The stock is refused in both
// (M11 in Boutique, the movement of a reservation released in Ventes).
import { usePathname, useRouter } from "expo-router";

import { useAndroidBack } from "../nav/back.ts";
import { AccessDenied, type DeniedProps } from "../screens/Branches.tsx";
import type { BranchAccess, ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import { placeOf } from "./ProductsFlow.tsx";
import { rolesLine } from "./words.ts";

export function Denied({
  context,
  active,
  what,
}: {
  context: ProContextState;
  active: BranchAccess;
  what: DeniedProps["what"];
}) {
  const header = useProHeader(context);
  const router = useRouter();
  const inBoutique = usePathname().startsWith("/pro/boutique");
  const back = () => {
    if (inBoutique) router.dismissTo("/pro/boutique");
    else router.navigate("/pro/boutique");
  };
  useAndroidBack(back);
  return (
    <AccessDenied
      header={header}
      place={placeOf(context, active)}
      what={what}
      role={rolesLine(active.roles)}
      onBack={back}
    />
  );
}
