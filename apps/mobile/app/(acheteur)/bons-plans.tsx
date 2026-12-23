// B15 · Bons plans. The kind of plan shown is the route's `kind`, which the segment rewrites, so the
// two never disagree; Plans d'offre by default. The
// buyer's zones go under its empty states (src/prefs/scope.ts).
import { useLocalSearchParams, useRouter } from "expo-router";

import { useBuyerScope } from "../../src/prefs/scope.ts";
import { Plans, type PlanKind } from "../../src/screens/Plans.tsx";

export default function BonsPlans() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const router = useRouter();
  const shown: PlanKind = kind === "buying" ? "buying" : "offers";
  const { zones } = useBuyerScope();
  return (
    <Plans
      kind={shown}
      zones={zones}
      onKind={(next) => {
        router.setParams({ kind: next });
      }}
    />
  );
}
