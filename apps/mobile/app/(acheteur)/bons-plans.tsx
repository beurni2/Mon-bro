// B15 · Bons plans. The kind of plan shown is the route's `kind` (Accueil's "Voir tout" opens it on
// one), and the segment rewrites it, so the two never disagree; Plans d'offre by default.
import { useLocalSearchParams, useRouter } from "expo-router";

import { Plans, type PlanKind } from "../../src/screens/Plans.tsx";

export default function BonsPlans() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const router = useRouter();
  const shown: PlanKind = kind === "buying" ? "buying" : "offers";
  return (
    <Plans
      kind={shown}
      onKind={(next) => {
        router.setParams({ kind: next });
      }}
    />
  );
}
