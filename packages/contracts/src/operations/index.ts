// Every operation of the contract, in the order the document lists them: Stage 0's, then Stage 1's.
import type { Operation } from "../operation.ts";
import { CATALOG_OPERATIONS } from "./catalog.ts";
import { GEOGRAPHY_OPERATIONS } from "./geography.ts";
import { IDENTITY_OPERATIONS } from "./identity.ts";
import { PRO_OPERATIONS } from "./pro.ts";
import { STUDIO_OPERATIONS } from "./studio.ts";

export const OPERATIONS: readonly Operation[] = [
  ...IDENTITY_OPERATIONS,
  ...GEOGRAPHY_OPERATIONS,
  ...PRO_OPERATIONS,
  ...CATALOG_OPERATIONS,
  ...STUDIO_OPERATIONS,
];
