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
import { createBranch, createMerchant, getBranch, getMerchant, getMyPro, updateBranch, updateMerchant } from "./pro.ts";
import { getPublicStorefront, getStorefrontPreview, listStorefrontReviews } from "./storefront.ts";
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
import {
  answerCatalogProposal,
  decideCatalogSubmission,
  getCatalogProposal,
  listStudioCatalogSubmissions,
  withdrawCatalogProposal,
} from "./submissions.ts";
import {
  answerCatalogSuggestion,
  decideCatalogSuggestion,
  getMyCatalogSuggestion,
  getStudioCatalogSuggestion,
  listMyCatalogSuggestions,
  suggestCatalogProduct,
} from "./suggestions.ts";
import { mergeVariants, previewVariantMerge } from "./studio-merge.ts";
import {
  listIntentThreads,
  listThreadMessages,
  openLeadThread,
  openOfferThread,
  reportThreadMessage,
  sendThreadMessage,
} from "./threads.ts";
import {
  applyFeatureSwitch,
  listFeatureSwitchChanges,
  listFeatureSwitches,
  listStudioMerchants,
  listStudioStaff,
  previewFeatureSwitch,
} from "./studio-switches.ts";
import { getStudioOverview } from "./studio.ts";
import { getStudioAiBudget, getStudioAiModels } from "./studio-ai.ts";
import { createShopType, listStudioShopTypes, previewShopType, updateShopType } from "./shop-types.ts";
import { acceptStaffGrant, inviteStaff, listStaffGrants, revokeStaffGrant } from "./staff.ts";
import { listBranchStock, listStockMovements, recordStockMovement } from "./stock.ts";
import { createMyUpload, createUpload, getMyUpload, getUpload } from "./uploads.ts";
import {
  closeIntent,
  createIntent,
  getIntent,
  listMyIntents,
  previewIntent,
  renewIntent,
  updateIntent,
} from "./intents.ts";
import {
  answerIntentGuidance,
  createIntentGuidance,
  discardIntentGuidance,
  getIntentGuidance,
  sendIntentGuidanceMessage,
} from "./intent-guidance.ts";
import { getLead, listLeads, reportIntent } from "./leads.ts";
import {
  createOffer,
  declineOffer,
  getBranchOffer,
  getOffer,
  listBranchOffers,
  listIntentMatches,
  reviseOffer,
  withdrawOffer,
} from "./offers.ts";
import {
  cancelReservation,
  createReservation,
  getPickupCode,
  getReservation,
  listBranchReservations,
  listMyReservations,
  previewReservation,
  reissuePickupCode,
} from "./reservations.ts";
import { getBranchPurchase, getPurchase, listBranchPurchases, listMyPurchases, redeemPurchase } from "./purchases.ts";
import { createReview, listBranchReviews, reportReview, respondToReview } from "./reviews.ts";
import { getBranchDashboard } from "./dashboard.ts";
import { submitVerification } from "./verification.ts";
import {
  addSupportCaseMessage,
  appealSupportCase,
  createSupportCase,
  getSupportCase,
  listMySupportCases,
} from "./support-cases.ts";
import {
  getStudioSupportCase,
  listStudioSupportCases,
  resolveStudioSupportCase,
  updateStudioSupportCase,
} from "./studio-support.ts";
import {
  decideStudioMessageReport,
  decideStudioReviewReport,
  getStudioMessageReport,
  getStudioReviewReport,
  listStudioMessageReports,
  listStudioReviewReports,
} from "./studio-moderation.ts";
import {
  dismissStudioIntentReports,
  getStudioIntent,
  listStudioIntentReports,
  previewStudioIntentRemoval,
  removeStudioIntent,
} from "./studio-requests.ts";
import {
  createStudioSupportCase,
  getStudioAccount,
  openStudioAccount,
  recordStudioAccountRequest,
  revokeStudioAccountSessions,
  searchStudioAccounts,
} from "./studio-accounts.ts";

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
  getStudioAiModels,
  getStudioAiBudget,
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
  getCatalogProposal,
  answerCatalogProposal,
  withdrawCatalogProposal,
  listStudioCatalogSubmissions,
  decideCatalogSubmission,
  suggestCatalogProduct,
  listMyCatalogSuggestions,
  getMyCatalogSuggestion,
  answerCatalogSuggestion,
  getStudioCatalogSuggestion,
  decideCatalogSuggestion,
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
  previewIntent,
  createIntent,
  getIntent,
  listMyIntents,
  updateIntent,
  renewIntent,
  closeIntent,
  createIntentGuidance,
  getIntentGuidance,
  sendIntentGuidanceMessage,
  answerIntentGuidance,
  discardIntentGuidance,
  createMyUpload,
  getMyUpload,
  listLeads,
  getLead,
  reportIntent,
  createOffer,
  reviseOffer,
  withdrawOffer,
  getBranchOffer,
  listBranchOffers,
  getOffer,
  declineOffer,
  listIntentMatches,
  listIntentThreads,
  openLeadThread,
  openOfferThread,
  listThreadMessages,
  sendThreadMessage,
  reportThreadMessage,
  previewReservation,
  createReservation,
  getReservation,
  listMyReservations,
  cancelReservation,
  getPickupCode,
  reissuePickupCode,
  listBranchReservations,
  listBranchPurchases,
  getBranchPurchase,
  redeemPurchase,
  getPurchase,
  listMyPurchases,
  createReview,
  listBranchReviews,
  respondToReview,
  reportReview,
  getBranchDashboard,
  getPublicStorefront,
  listStorefrontReviews,
  createSupportCase,
  listMySupportCases,
  getSupportCase,
  addSupportCaseMessage,
  appealSupportCase,
  listStudioSupportCases,
  getStudioSupportCase,
  updateStudioSupportCase,
  resolveStudioSupportCase,
  searchStudioAccounts,
  createStudioSupportCase,
  openStudioAccount,
  getStudioAccount,
  revokeStudioAccountSessions,
  recordStudioAccountRequest,
  listStudioReviewReports,
  getStudioReviewReport,
  decideStudioReviewReport,
  listStudioMessageReports,
  getStudioMessageReport,
  decideStudioMessageReport,
  listStudioIntentReports,
  getStudioIntent,
  previewStudioIntentRemoval,
  dismissStudioIntentReports,
  removeStudioIntent,
};

/**
 * The operations not built yet, and what builds each: Stage 2A's, which its contract slice declared
 * before any route (docs/plans/stage-2a-contract.md; the slices are docs/plans/stage-2a-api.md
 * section 3's). Until built, each answers as a path the API doesn't serve.
 */
export const PLANNED: Readonly<Record<string, string>> = {
  getVoiceConsent: "Stage 2A slice 4, api/st2a-voice",
  recordVoiceConsent: "Stage 2A slice 4, api/st2a-voice",
  withdrawVoiceConsent: "Stage 2A slice 4, api/st2a-voice",
  createIntentGuidanceRecording: "Stage 2A slice 4, api/st2a-voice",
  transcribeIntentGuidanceRecording: "Stage 2A slice 4, api/st2a-voice",
  createProductSelectionGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  getProductSelectionGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  sendProductSelectionGuidanceMessage: "Stage 2A slice 5, api/st2a-merchant-guidance",
  answerProductSelectionGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  discardProductSelectionGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  createProductSelectionRecording: "Stage 2A slice 5, api/st2a-merchant-guidance",
  transcribeProductSelectionRecording: "Stage 2A slice 5, api/st2a-merchant-guidance",
  createOfferGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  getOfferGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  sendOfferGuidanceMessage: "Stage 2A slice 5, api/st2a-merchant-guidance",
  answerOfferGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  discardOfferGuidance: "Stage 2A slice 5, api/st2a-merchant-guidance",
  getStudioAiUsage: "Stage 2A slice 6, api/st2a-studio-ai",
  listStudioUnmetSearches: "Stage 2A slice 6, api/st2a-studio-ai",
  getStudioCatalogMeasures: "Stage 2A slice 6, api/st2a-studio-ai",
  listStudioVocabulary: "Stage 2A slice 6, api/st2a-studio-ai",
  getStudioVocabularyTerm: "Stage 2A slice 6, api/st2a-studio-ai",
  createStudioVocabularyTerm: "Stage 2A slice 6, api/st2a-studio-ai",
  updateStudioVocabularyTerm: "Stage 2A slice 6, api/st2a-studio-ai",
  retireStudioVocabularyTerm: "Stage 2A slice 6, api/st2a-studio-ai",
  listStudioIndexingJobs: "Stage 2A slice 3b part 2, api/st2a-retrieval",
  getStudioIndexingJob: "Stage 2A slice 3b part 2, api/st2a-retrieval",
  retryStudioIndexingJob: "Stage 2A slice 3b part 2, api/st2a-retrieval",
  getStudioReindex: "Stage 2A slice 3b part 2, api/st2a-retrieval",
};

/** Fastify's form of a contract path: `{name}` becomes `:name`. */
export function fastifyPath(op: Operation): string {
  return op.path.replace(/\{([a-z_]+)\}/gu, ":$1");
}
