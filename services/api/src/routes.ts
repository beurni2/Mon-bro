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
import { submitBranchCheck } from "./branch-checks.ts";
import { answerPriceInquiry, listBranchPriceInquiries, withdrawPriceAnswer } from "./branch-inquiries.ts";
import { confirmBranchPrices, listBranchPrices } from "./branch-prices.ts";
import { getBranchProduct, listBranchProducts, saveBranchProduct } from "./branch-product-page.ts";
import { registerBranchProducts, updateBranchProducts } from "./branch-products.ts";
import {
  cancelBranchCampaign,
  confirmCampaignAddress,
  getBranchCampaign,
  listBranchCampaigns,
  publishBranchCampaign,
} from "./branch-campaigns.ts";
import { getBranchCampaignReadiness, previewBranchCampaign } from "./campaign-drafts.ts";
import { createCampaignQuote, joinCampaign } from "./campaign-join.ts";
import { cancelParticipation } from "./campaign-leave.ts";
import { reportPurchaseNotSupplied } from "./campaign-not-supplied.ts";
import {
  closeBuyingPlan,
  createBuyingPlan,
  getBuyingPlan,
  getMyBuyingPlan,
  leaveBuyingPlan,
  setBuyingPlanMembership,
} from "./buying-plans.ts";
import { listBuyingPlans, listMyBuyingPlans } from "./buying-plan-lists.ts";
import { listBuyingPlanProposals, listMyBuyingPlanProposals } from "./buying-plan-proposals.ts";
import { reportBuyingPlan } from "./buying-plan-reports.ts";
import { getBranchBuyingPlan, listBranchBuyingPlans, proposeBranchCampaign } from "./branch-buying-plans.ts";
import { getCampaign, getMyCampaign, listCampaigns, listMyParticipations } from "./campaigns.ts";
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
import { followDailyPack, previewDailyPackStop, stopDailyPack } from "./daily-packs.ts";
import { compareDailyPrices, listDailyProducts } from "./daily-prices.ts";
import { getVariant, listCatalogProposals, proposeVariant } from "./catalog.ts";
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
import { health, workHealth } from "./health.ts";
import { getMe, replaceMyZones, updateMe } from "./me.ts";
import {
  countPriceInquiryShops,
  createPriceInquiry,
  getPriceInquiry,
  listMyPriceInquiries,
} from "./price-inquiries.ts";
import { listMyFavourites, removeFavourite, saveFavourite } from "./favourites.ts";
import { createPriceAlert, deletePriceAlert, listMyPriceAlerts, updatePriceAlert } from "./price-alerts.ts";
import { changePayoutAccount, getPayoutAccount, requestPayoutAccountCode } from "./payout-account.ts";
import { createBranch, createMerchant, getBranch, getMerchant, getMyPro, updateBranch, updateMerchant } from "./pro.ts";
import { getMySavings } from "./savings.ts";
import { receiveProviderEvent } from "./provider-events.ts";
import { checkPaymentAttempt, getPaymentAttempt, listMyPayments } from "./money/payment-reads.ts";
import {
  checkStudioPayment,
  getStudioPayment,
  listStudioPaymentsToCheck,
  searchStudioPayments,
} from "./studio-payments.ts";
import {
  followStudioRefund,
  getStudioRefund,
  listStudioRefunds,
  reconcileStudioRefund,
  relaunchStudioRefund,
} from "./studio-refunds.ts";
import {
  getStudioPayout,
  listStudioHeldSales,
  listStudioPayouts,
  previewStudioPayouts,
  reconcileStudioPayout,
  sendStudioPayouts,
} from "./studio-payouts.ts";
import { decideStudioCorrection, proposeStudioCaseCorrection } from "./studio-corrections.ts";
import {
  addStudioDifferenceProofs,
  giveBackStudioDifference,
  followStudioDifference,
  getStudioDifference,
  getStudioStatement,
  listStudioDifferences,
  listStudioStatements,
  proposeStudioDifferenceCorrection,
  reconcileStudioDifference,
} from "./studio-differences.ts";
import { getStudioMoneyHealth } from "./studio-money-health.ts";
import { getStudioServiceHealth } from "./studio-service.ts";
import { getStudioPriceCheck, listStudioPriceChecks, recordStudioPriceCheck } from "./price-checks.ts";
import { listStudioPriceDrops, showStudioPriceDrop } from "./price-drops.ts";
import { listMyShopNews } from "./shop-news.ts";
import { listStorefronts } from "./storefront-list.ts";
import { getShopAudience, recordStorefrontVisit } from "./storefront-audience.ts";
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
  recordVerifiedOwnerName,
} from "./studio-verification.ts";
import { decideBranchCheck, getStudioBranchCheck, listStudioBranchChecks } from "./studio-branch-checks.ts";
import {
  decideStudioBuyingPlan,
  getStudioBuyingPlan,
  listStudioBuyingPlanReports,
  listStudioBuyingPlans,
} from "./studio-buying-plans.ts";
import { decideStudioCampaign, getStudioCampaign, listStudioCampaigns } from "./studio-campaigns.ts";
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
  listStudioStaff,
  previewFeatureSwitch,
} from "./studio-switches.ts";
import { getStudioShop, listStudioBranchProducts, listStudioShops } from "./studio-shops.ts";
import { getStudioOverview } from "./studio.ts";
import { getStudioAiBudget, getStudioAiModels, getStudioAiUsage } from "./studio-ai.ts";
import { getStudioCatalogMeasures, listStudioUnmetSearches } from "./studio-demand.ts";
import {
  createStudioVocabularyTerm,
  getStudioVocabularyTerm,
  listStudioVocabulary,
  retireStudioVocabularyTerm,
  updateStudioVocabularyTerm,
} from "./studio-vocabulary.ts";
import {
  getStudioIndexingJob,
  getStudioReindex,
  listStudioIndexingJobs,
  retryStudioIndexingJob,
} from "./studio-indexing.ts";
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
import { searchListedProducts } from "./listed-products.ts";
import {
  answerProductSelectionGuidance,
  createProductSelectionGuidance,
  createProductSelectionRecording,
  discardProductSelectionGuidance,
  getProductSelectionGuidance,
  sendProductSelectionGuidanceMessage,
  transcribeProductSelectionRecording,
} from "./product-guidance.ts";
import { markIntentSeen } from "./news.ts";
import {
  answerDailyPriceGuidance,
  createDailyPriceGuidance,
  createDailyPriceGuidanceRecording,
  discardDailyPriceGuidance,
  getDailyPriceGuidance,
  sendDailyPriceGuidanceMessage,
  transcribeDailyPriceGuidanceRecording,
} from "./price-guidance.ts";
import {
  createCampaignGuidance,
  discardCampaignGuidance,
  getCampaignGuidance,
  sendCampaignGuidanceMessage,
} from "./campaign-guidance.ts";
import {
  answerOfferGuidance,
  createOfferGuidance,
  discardOfferGuidance,
  getOfferGuidance,
  sendOfferGuidanceMessage,
} from "./offer-guidance.ts";
import {
  createIntentGuidanceRecording,
  getVoiceConsent,
  recordVoiceConsent,
  transcribeIntentGuidanceRecording,
  withdrawVoiceConsent,
} from "./voice.ts";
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
import {
  addBranchCaseMessage,
  appealBranchCase,
  createBranchCase,
  getBranchCase,
  listBranchCases,
} from "./branch-cases.ts";
import { getBranchFinances, getBranchPayout, listBranchBlockedSales, listBranchPayouts } from "./branch-money.ts";
import { getBranchDashboard } from "./dashboard.ts";
import { addStudioCaseProofs, promiseStudioCaseNews, writeToStudioCaseShop } from "./studio-cases.ts";
import { answerStudioShopAppeal, decideStudioCase, previewStudioCaseDecision } from "./studio-decisions.ts";
import { createStudioProofUpload, getStudioProofUpload } from "./studio-proofs.ts";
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
  decideStudioDetailsReport,
  decideStudioMessageReport,
  decideStudioReviewReport,
  getStudioDetailsRecording,
  getStudioDetailsReport,
  getStudioMessageReport,
  getStudioReviewReport,
  listStudioDetailsReports,
  listStudioMessageReports,
  listStudioReviewReports,
} from "./studio-moderation.ts";
import { createShopRecording, getShopRecording, getShopRecordingUpload, reportShopDetails } from "./shop-details.ts";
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
  getWorkHealth: workHealth,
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
  submitBranchCheck,
  getStorefrontPreview,
  submitVerification,
  createUpload,
  getUpload,
  getStudioOverview,
  getStudioAiModels,
  getStudioAiBudget,
  getStudioAiUsage,
  listStudioVocabulary,
  getStudioVocabularyTerm,
  createStudioVocabularyTerm,
  updateStudioVocabularyTerm,
  retireStudioVocabularyTerm,
  listStudioUnmetSearches,
  getStudioCatalogMeasures,
  listStudioIndexingJobs,
  getStudioIndexingJob,
  retryStudioIndexingJob,
  getStudioReindex,
  listStudioLocalities,
  previewGeographyChange,
  applyGeographyChange,
  listGeographyChanges,
  getStudioVerification,
  createDocumentReadUrl,
  decideVerification,
  listStudioBranchChecks,
  getStudioBranchCheck,
  decideBranchCheck,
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
  listBranchPrices,
  confirmBranchPrices,
  listBranchPriceInquiries,
  answerPriceInquiry,
  withdrawPriceAnswer,
  listBranchProducts,
  getBranchProduct,
  saveBranchProduct,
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
  listStudioShops,
  getStudioShop,
  listStudioBranchProducts,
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
  followDailyPack,
  previewDailyPackStop,
  stopDailyPack,
  listStudioShopTypes,
  createShopType,
  updateShopType,
  previewShopType,
  listShopTypes,
  searchCatalog,
  listDailyProducts,
  compareDailyPrices,
  countPriceInquiryShops,
  createPriceInquiry,
  listMyPriceAlerts,
  createPriceAlert,
  updatePriceAlert,
  deletePriceAlert,
  listMyFavourites,
  listMyShopNews,
  recordStorefrontVisit,
  getShopAudience,
  listStorefronts,
  saveFavourite,
  removeFavourite,
  getMySavings,
  listMyPriceInquiries,
  getPriceInquiry,
  listCatalogBrands,
  createStudioCatalogUpload,
  listStudioCatalogImages,
  getStudioCatalogImage,
  createCatalogImageReadUrl,
  decideCatalogImage,
  revokeCatalogImage,
  searchListedProducts,
  previewIntent,
  createIntent,
  getIntent,
  listMyIntents,
  updateIntent,
  renewIntent,
  closeIntent,
  markIntentSeen,
  createIntentGuidance,
  getIntentGuidance,
  sendIntentGuidanceMessage,
  answerIntentGuidance,
  discardIntentGuidance,
  getVoiceConsent,
  recordVoiceConsent,
  withdrawVoiceConsent,
  createIntentGuidanceRecording,
  transcribeIntentGuidanceRecording,
  createProductSelectionGuidance,
  getProductSelectionGuidance,
  sendProductSelectionGuidanceMessage,
  answerProductSelectionGuidance,
  discardProductSelectionGuidance,
  createProductSelectionRecording,
  transcribeProductSelectionRecording,
  createDailyPriceGuidance,
  getDailyPriceGuidance,
  sendDailyPriceGuidanceMessage,
  answerDailyPriceGuidance,
  discardDailyPriceGuidance,
  createDailyPriceGuidanceRecording,
  transcribeDailyPriceGuidanceRecording,
  createOfferGuidance,
  getOfferGuidance,
  sendOfferGuidanceMessage,
  answerOfferGuidance,
  discardOfferGuidance,
  createCampaignGuidance,
  getCampaignGuidance,
  sendCampaignGuidanceMessage,
  discardCampaignGuidance,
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
  writeToStudioCaseShop,
  promiseStudioCaseNews,
  addStudioCaseProofs,
  createStudioProofUpload,
  getStudioProofUpload,
  previewStudioCaseDecision,
  decideStudioCase,
  answerStudioShopAppeal,
  listBranchCases,
  createBranchCase,
  getBranchCase,
  addBranchCaseMessage,
  appealBranchCase,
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
  listStudioPriceChecks,
  getStudioPriceCheck,
  recordStudioPriceCheck,
  listStudioPriceDrops,
  showStudioPriceDrop,
  receiveProviderEvent,
  listMyPayments,
  getPaymentAttempt,
  checkPaymentAttempt,
  listStudioPaymentsToCheck,
  searchStudioPayments,
  getStudioPayment,
  checkStudioPayment,
  listStudioRefunds,
  getStudioRefund,
  reconcileStudioRefund,
  followStudioRefund,
  relaunchStudioRefund,
  getBranchFinances,
  listBranchBlockedSales,
  listBranchPayouts,
  getBranchPayout,
  getPayoutAccount,
  requestPayoutAccountCode,
  changePayoutAccount,
  recordVerifiedOwnerName,
  listStudioPayouts,
  getStudioPayout,
  listStudioHeldSales,
  previewStudioPayouts,
  sendStudioPayouts,
  reconcileStudioPayout,
  listStudioStatements,
  getStudioStatement,
  listStudioDifferences,
  getStudioDifference,
  reconcileStudioDifference,
  followStudioDifference,
  addStudioDifferenceProofs,
  giveBackStudioDifference,
  proposeStudioDifferenceCorrection,
  proposeStudioCaseCorrection,
  decideStudioCorrection,
  getStudioMoneyHealth,
  getStudioServiceHealth,
  getBranchCampaignReadiness,
  previewBranchCampaign,
  publishBranchCampaign,
  listBranchCampaigns,
  getBranchCampaign,
  cancelBranchCampaign,
  confirmCampaignAddress,
  listCampaigns,
  getCampaign,
  getMyCampaign,
  listBuyingPlans,
  listMyBuyingPlans,
  listBuyingPlanProposals,
  listMyBuyingPlanProposals,
  listBranchBuyingPlans,
  getBranchBuyingPlan,
  proposeBranchCampaign,
  createBuyingPlan,
  getBuyingPlan,
  getMyBuyingPlan,
  setBuyingPlanMembership,
  leaveBuyingPlan,
  closeBuyingPlan,
  reportBuyingPlan,
  listStudioBuyingPlans,
  listStudioBuyingPlanReports,
  getStudioBuyingPlan,
  decideStudioBuyingPlan,
  listMyParticipations,
  createCampaignQuote,
  joinCampaign,
  cancelParticipation,
  reportPurchaseNotSupplied,
  listStudioCampaigns,
  getStudioCampaign,
  decideStudioCampaign,
  createShopRecording,
  getShopRecordingUpload,
  getShopRecording,
  reportShopDetails,
  listStudioDetailsReports,
  getStudioDetailsReport,
  getStudioDetailsRecording,
  decideStudioDetailsReport,
};

/**
 * The operations not built yet, and the slice that builds each: a contract slice may declare one before its route
 * (docs/plans/stage-7-api.md section 9). Until built, each answers as a path the API doesn't serve.
 */
export const PLANNED: Readonly<Record<string, string>> = {};

/** Fastify's form of a contract path: `{name}` becomes `:name`. */
export function fastifyPath(op: Operation): string {
  return op.path.replace(/\{([a-z_]+)\}/gu, ":$1");
}
