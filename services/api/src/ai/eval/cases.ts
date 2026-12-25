// Every evaluation case, family by family (docs/plans/stage-2a-evaluation.md section 4; ai §18.1).

import { ADVERSARIAL } from "./cases/adversarial.ts";
import { AMBIGUITIES } from "./cases/ambiguities.ts";
import { LOCAL } from "./cases/local.ts";
import { NUMERICAL } from "./cases/numerical.ts";
import { ORDINARY } from "./cases/ordinary.ts";
import { PRICES } from "./cases/prices.ts";
import { REGISTRATIONS } from "./cases/registrations.ts";
import type { EvalCase, Family } from "./case.ts";

/** ai §18.1's counts for the families Stage 2A has, and for Le Prix du Jour's (docs/plans/stage-3-price-evaluation.md). */
export const COUNTS: Readonly<Record<Family, number>> = {
  ordinary_search: 150,
  local_vocabulary: 150,
  ambiguities: 150,
  numerical: 100,
  registrations: 100,
  adversarial: 100,
  price_variants: 75,
};

export const CASES: readonly EvalCase[] = [
  ...ORDINARY,
  ...LOCAL,
  ...AMBIGUITIES,
  ...NUMERICAL,
  ...REGISTRATIONS,
  ...ADVERSARIAL,
  ...PRICES,
];

/**
 * What each of several language models reads, the same for all: every tenth case, so each family keeps its
 * weight (docs/plans/stage-2a-models.md section 3), from the ninth. The run of 23 December 2026 read those from
 * the first, and the instructions were corrected from what it missed, so those can't judge them
 * (docs/plans/stage-2a-other-details.md section 6).
 */
export const SAMPLE: readonly EvalCase[] = CASES.filter((_, place) => place % 10 === 8);
