// Every operation of the contract, in the order the document lists them: Stage 0's, Stage 1's, Stage 2's, Stage 2A's, then Stage 3's.
import type { Operation } from "../operation.ts";
import { AI_OPERATIONS } from "./ai.ts";
import { CATALOG_OPERATIONS, CATALOG_V2_OPERATIONS } from "./catalog.ts";
import { COUNTER_OPERATIONS } from "./counter.ts";
import { GEOGRAPHY_OPERATIONS } from "./geography.ts";
import { IDENTITY_OPERATIONS } from "./identity.ts";
import { INTENT_OPERATIONS } from "./intents.ts";
import { PRICE_OPERATIONS } from "./prices.ts";
import { PRO_OPERATIONS } from "./pro.ts";
import { STUDIO_CATALOG_OPERATIONS } from "./studio-catalog.ts";
import { STUDIO_OPERATIONS } from "./studio.ts";
import { SUPPORT_OPERATIONS } from "./support.ts";

export const OPERATIONS: readonly Operation[] = [
  ...IDENTITY_OPERATIONS,
  ...GEOGRAPHY_OPERATIONS,
  ...PRO_OPERATIONS,
  ...CATALOG_OPERATIONS,
  ...STUDIO_OPERATIONS,
  ...CATALOG_V2_OPERATIONS,
  ...STUDIO_CATALOG_OPERATIONS,
  ...INTENT_OPERATIONS,
  ...COUNTER_OPERATIONS,
  ...SUPPORT_OPERATIONS,
  ...AI_OPERATIONS,
  ...PRICE_OPERATIONS,
];
