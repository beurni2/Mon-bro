// Every evaluation case, family by family (docs/plans/stage-2a-evaluation.md section 4; ai §18.1).

import { ADVERSARIAL } from "./cases/adversarial.ts";
import { AMBIGUITIES } from "./cases/ambiguities.ts";
import { LOCAL } from "./cases/local.ts";
import { NUMERICAL } from "./cases/numerical.ts";
import { ORDINARY } from "./cases/ordinary.ts";
import { REGISTRATIONS } from "./cases/registrations.ts";
import type { EvalCase, Family } from "./case.ts";

/** ai §18.1's counts for the families Stage 2A has. */
export const COUNTS: Readonly<Record<Family, number>> = {
  ordinary_search: 150,
  local_vocabulary: 150,
  ambiguities: 150,
  numerical: 100,
  registrations: 100,
  adversarial: 100,
};

export const CASES: readonly EvalCase[] = [
  ...ORDINARY,
  ...LOCAL,
  ...AMBIGUITIES,
  ...NUMERICAL,
  ...REGISTRATIONS,
  ...ADVERSARIAL,
];
