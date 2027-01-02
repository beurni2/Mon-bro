// B15 · Bons plans. The kind of plan shown is the route's `kind`, which the segment rewrites, so the
// two never disagree; Plans d'offre by default (src/plans/PlansFlow.tsx), or Plans d'achat (src/plans/BuyingFlow.tsx). The buyer's zones go under its
// empty states (src/prefs/scope.ts).
import { useLocalSearchParams, useRouter } from "expo-router";

import { useBuyingPlans } from "../../src/plans/BuyingFlow.tsx";
import { usePlans } from "../../src/plans/PlansFlow.tsx";
import { useBuyerScope } from "../../src/prefs/scope.ts";
import { Plans, type PlanKind } from "../../src/screens/Plans.tsx";

export default function BonsPlans() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const router = useRouter();
  const shown: PlanKind = kind === "buying" ? "buying" : "offers";
  const { zones } = useBuyerScope();
  const plans = usePlans(shown === "offers");
  const buying = useBuyingPlans(shown === "buying");
  return (
    <Plans
      kind={shown}
      zones={zones}
      onKind={(next) => {
        router.setParams({ kind: next });
      }}
      buying={buying}
      {...plans}
    />
  );
}
