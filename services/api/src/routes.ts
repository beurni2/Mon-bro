// Which of the contract's operations the API builds, and which slice builds each of the others
// (ADR-031: the routes register the contract's own declarations). `app.test.ts` fails when an
// operation is in neither list, or in both, or when a route and openapi.json disagree, so the
// contract and the server can't drift apart unseen.

import type { Operation } from "@monbro/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  enrollSecondFactor,
  refresh,
  requestSignInCode,
  signOutHandler,
  verifySecondFactorStep,
  verifySignInCode,
} from "./auth/handlers.ts";
import type { Deps } from "./deps.ts";
import { getVariant, listCatalogProposals, proposeVariant, searchVariants } from "./catalog.ts";
import { listCategories, listLocalities, listZones } from "./geography.ts";
import { health } from "./health.ts";
import { getMe, replaceMyZones, updateMe } from "./me.ts";
import {
  createBranch,
  createMerchant,
  getBranch,
  getMerchant,
  getMyPro,
  getStorefrontPreview,
  updateBranch,
  updateMerchant,
} from "./pro.ts";
import {
  applyGeographyChange,
  listGeographyChanges,
  listStudioLocalities,
  previewGeographyChange,
} from "./studio-geography.ts";
import {
  createDocumentReadUrl,
  decideVerification,
  getStudioVerification,
  listStudioVerifications,
} from "./studio-verification.ts";
import { decideCatalogProposal, getStudioCatalogProposal, listStudioCatalogProposals } from "./studio-catalog.ts";
import { mergeVariants, previewVariantMerge } from "./studio-merge.ts";
import { getStudioOverview } from "./studio.ts";
import { acceptStaffGrant, inviteStaff, listStaffGrants, revokeStaffGrant } from "./staff.ts";
import { listBranchStock, listStockMovements, recordStockMovement } from "./stock.ts";
import { createUpload, getUpload } from "./uploads.ts";
import { submitVerification } from "./verification.ts";

export type Handler = (deps: Deps, request: FastifyRequest, reply: FastifyReply) => Promise<FastifyReply>;

/** The operations built, by operationId. */
export const HANDLERS: Readonly<Record<string, Handler>> = {
  getHealth: health,
  requestSignInCode,
  verifySignInCode,
  enrollSecondFactor,
  verifySecondFactor: verifySecondFactorStep,
  refreshSession: refresh,
  signOut: signOutHandler,
  getMe,
  updateMe,
  replaceMyZones,
  listLocalities,
  listZones,
  listCategories,
  getMyPro,
  createMerchant,
  getMerchant,
  updateMerchant,
  createBranch,
  getBranch,
  updateBranch,
  getStorefrontPreview,
  submitVerification,
  createUpload,
  getUpload,
  getStudioOverview,
  listStudioLocalities,
  previewGeographyChange,
  applyGeographyChange,
  listGeographyChanges,
  listStudioVerifications,
  getStudioVerification,
  createDocumentReadUrl,
  decideVerification,
  searchVariants,
  getVariant,
  proposeVariant,
  listCatalogProposals,
  listStudioCatalogProposals,
  getStudioCatalogProposal,
  decideCatalogProposal,
  listBranchStock,
  recordStockMovement,
  listStockMovements,
  previewVariantMerge,
  mergeVariants,
  listStaffGrants,
  inviteStaff,
  acceptStaffGrant,
  revokeStaffGrant,
};

const STAGE_1 = "Stage 1";

/** The operations not built yet, and what builds each (docs/plans/stage-0-contract.md, "The operations"). */
export const PLANNED: Readonly<Record<string, string>> = {
  listFeatureSwitches: STAGE_1,
  previewFeatureSwitch: STAGE_1,
  applyFeatureSwitch: STAGE_1,
  listFeatureSwitchChanges: STAGE_1,
  listStudioMerchants: STAGE_1,
  listStudioStaff: STAGE_1,
};

/** Fastify's form of a contract path: `{name}` becomes `:name`. */
export function fastifyPath(op: Operation): string {
  return op.path.replace(/\{([a-z_]+)\}/gu, ":$1");
}
