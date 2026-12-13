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
import { listBranchProducts, registerBranchProducts, updateBranchProducts } from "./branch-products.ts";
import { countCatalogRegistrations } from "./catalog-counts.ts";
import {
  createStudioCategory,
  getCategorySchema,
  getStudioCategory,
  listStudioCategories,
  publishCategorySchema,
  saveCategorySchemaDraft,
} from "./categories.ts";
import {
  createCatalogFamily,
  createCatalogVariant,
  discardCatalogDraft,
  getCatalogEntry,
  getStudioCatalogEntry,
  listStudioCatalog,
  saveCatalogVersion,
} from "./catalog-entries.ts";
import type { Deps } from "./deps.ts";
import {
  archiveCatalogEntry,
  previewCatalogArchive,
  previewCatalogPublish,
  publishCatalogEntry,
} from "./catalog-publish.ts";
import { getVariant, listCatalogProposals, proposeVariant, searchVariants } from "./catalog.ts";
import {
  createCatalogImageReadUrl,
  createStudioCatalogUpload,
  decideCatalogImage,
  getStudioCatalogImage,
  listStudioCatalogImages,
  revokeCatalogImage,
} from "./catalog-images.ts";
import { listCatalogBrands, listShopTypes, searchCatalog } from "./catalog-search.ts";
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
import {
  applyFeatureSwitch,
  listFeatureSwitchChanges,
  listFeatureSwitches,
  listStudioMerchants,
  listStudioStaff,
  previewFeatureSwitch,
} from "./studio-switches.ts";
import { getStudioOverview } from "./studio.ts";
import { createShopType, listStudioShopTypes, previewShopType, updateShopType } from "./shop-types.ts";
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
  listBranchProducts,
  registerBranchProducts,
  updateBranchProducts,
  countCatalogRegistrations,
  previewVariantMerge,
  mergeVariants,
  listStaffGrants,
  inviteStaff,
  acceptStaffGrant,
  revokeStaffGrant,
  listFeatureSwitches,
  previewFeatureSwitch,
  applyFeatureSwitch,
  listFeatureSwitchChanges,
  listStudioMerchants,
  listStudioStaff,
  listStudioCategories,
  createStudioCategory,
  getStudioCategory,
  saveCategorySchemaDraft,
  publishCategorySchema,
  getCategorySchema,
  listStudioCatalog,
  getStudioCatalogEntry,
  createCatalogFamily,
  createCatalogVariant,
  saveCatalogVersion,
  discardCatalogDraft,
  getCatalogEntry,
  previewCatalogPublish,
  publishCatalogEntry,
  previewCatalogArchive,
  archiveCatalogEntry,
  listStudioShopTypes,
  createShopType,
  updateShopType,
  previewShopType,
  listShopTypes,
  searchCatalog,
  listCatalogBrands,
  createStudioCatalogUpload,
  listStudioCatalogImages,
  getStudioCatalogImage,
  createCatalogImageReadUrl,
  decideCatalogImage,
  revokeCatalogImage,
};

const SLICE_2D_SUBMISSIONS =
  "Stage 2, slice 2d's first part (api/st2-submissions): shops' submissions v2 (docs/plans/stage-2-submissions.md sections 4 and 5)";
const SLICE_2D_SUGGESTIONS =
  "Stage 2, slice 2d's second part (api/st2-suggestions): buyers' suggestions (docs/plans/stage-2-submissions.md section 6)";
const SLICE_3 = "Stage 2, slice 3 (api/st2-requests): requests and Demandes (docs/plans/stage-2-api.md section 6)";
const SLICE_4 = "Stage 2, slice 4 (api/st2-offers): offers, matches and threads (docs/plans/stage-2-api.md section 7)";
const SLICE_5 =
  "Stage 2, slice 5 (api/st2-reservations): reservations and the pickup code (docs/plans/stage-2-api.md section 8)";
const SLICE_6 =
  "Stage 2, slice 6 (api/st2-handover): the handover, purchases, reviews and M04 (docs/plans/stage-2-api.md section 9)";
const SLICE_7 = "Stage 2, slice 7 (api/st2-storefront): the public storefront (docs/plans/stage-2-api.md section 10)";
const SLICE_8 =
  "Stage 2, slice 8 (api/st2-support): support cases, Studio's S04 and S05 (docs/plans/stage-2-api.md section 11)";

/**
 * The operations not built yet, and what builds each: Stage 2's, which its contract slice declared
 * before any route (docs/plans/stage-2-contract.md). Until built, each answers as a path the API
 * doesn't serve.
 */
export const PLANNED: Readonly<Record<string, string>> = {
  getCatalogProposal: SLICE_2D_SUBMISSIONS,
  answerCatalogProposal: SLICE_2D_SUBMISSIONS,
  withdrawCatalogProposal: SLICE_2D_SUBMISSIONS,
  listStudioCatalogSubmissions: SLICE_2D_SUBMISSIONS,
  decideCatalogSubmission: SLICE_2D_SUBMISSIONS,
  suggestCatalogProduct: SLICE_2D_SUGGESTIONS,
  listMyCatalogSuggestions: SLICE_2D_SUGGESTIONS,
  getMyCatalogSuggestion: SLICE_2D_SUGGESTIONS,
  answerCatalogSuggestion: SLICE_2D_SUGGESTIONS,
  getStudioCatalogSuggestion: SLICE_2D_SUGGESTIONS,
  decideCatalogSuggestion: SLICE_2D_SUGGESTIONS,
  previewIntent: SLICE_3,
  createIntent: SLICE_3,
  getIntent: SLICE_3,
  listMyIntents: SLICE_3,
  updateIntent: SLICE_3,
  renewIntent: SLICE_3,
  closeIntent: SLICE_3,
  listLeads: SLICE_3,
  getLead: SLICE_3,
  reportIntent: SLICE_3,
  createMyUpload: SLICE_3,
  getMyUpload: SLICE_3,
  createOffer: SLICE_4,
  reviseOffer: SLICE_4,
  withdrawOffer: SLICE_4,
  listBranchOffers: SLICE_4,
  getBranchOffer: SLICE_4,
  getOffer: SLICE_4,
  declineOffer: SLICE_4,
  listIntentMatches: SLICE_4,
  listIntentThreads: SLICE_4,
  openLeadThread: SLICE_4,
  openOfferThread: SLICE_4,
  listThreadMessages: SLICE_4,
  sendThreadMessage: SLICE_4,
  reportThreadMessage: SLICE_4,
  previewReservation: SLICE_5,
  createReservation: SLICE_5,
  getReservation: SLICE_5,
  listMyReservations: SLICE_5,
  cancelReservation: SLICE_5,
  getPickupCode: SLICE_5,
  reissuePickupCode: SLICE_5,
  listBranchReservations: SLICE_5,
  listBranchPurchases: SLICE_6,
  getBranchPurchase: SLICE_6,
  redeemPurchase: SLICE_6,
  getPurchase: SLICE_6,
  listMyPurchases: SLICE_6,
  getBranchDashboard: SLICE_6,
  createReview: SLICE_6,
  listBranchReviews: SLICE_6,
  respondToReview: SLICE_6,
  reportReview: SLICE_6,
  getPublicStorefront: SLICE_7,
  listStorefrontReviews: SLICE_7,
  createSupportCase: SLICE_8,
  listMySupportCases: SLICE_8,
  getSupportCase: SLICE_8,
  addSupportCaseMessage: SLICE_8,
  appealSupportCase: SLICE_8,
  searchStudioAccounts: SLICE_8,
  createStudioSupportCase: SLICE_8,
  openStudioAccount: SLICE_8,
  getStudioAccount: SLICE_8,
  revokeStudioAccountSessions: SLICE_8,
  recordStudioAccountRequest: SLICE_8,
  listStudioSupportCases: SLICE_8,
  getStudioSupportCase: SLICE_8,
  updateStudioSupportCase: SLICE_8,
  resolveStudioSupportCase: SLICE_8,
  listStudioIntentReports: SLICE_8,
  getStudioIntent: SLICE_8,
  previewStudioIntentRemoval: SLICE_8,
  dismissStudioIntentReports: SLICE_8,
  removeStudioIntent: SLICE_8,
  listStudioReviewReports: SLICE_8,
  getStudioReviewReport: SLICE_8,
  decideStudioReviewReport: SLICE_8,
  listStudioMessageReports: SLICE_8,
  decideStudioMessageReport: SLICE_8,
};

/** Fastify's form of a contract path: `{name}` becomes `:name`. */
export function fastifyPath(op: Operation): string {
  return op.path.replace(/\{([a-z_]+)\}/gu, ":$1");
}
