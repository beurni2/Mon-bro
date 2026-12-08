import { useState } from "react";

import { Plans, type PlanKind } from "../../src/screens/Plans.tsx";

export default function BonsPlans() {
  const [kind, setKind] = useState<PlanKind>("offers");
  return <Plans kind={kind} onKind={setKind} />;
}
