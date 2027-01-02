// Studio's server-side client for the v1 API (packages/contracts). Each call names its operation,
// as the contract does; types come from the contract's TypeBox schemas, so a change there fails
// Studio's typecheck. Errors keep the contract's codes; Studio decides from the code, never from
// the message (the contract's Error schema).
import type { Static, TSchema } from "typebox";
import type {
  ApiError,
  BranchProductPage,
  CatalogArchive,
  CatalogArchivePreview,
  CatalogPublishPreview,
  CategoryList,
  CodeChallenge,
  DailyPackChange,
  DailyPackStopPreview,
  DocumentReadUrl,
  FeatureSwitchChange,
  FeatureSwitchChangePage,
  FeatureSwitchList,
  FeatureSwitchPreview,
  GeographyChange,
  GeographyChangePage,
  GeographyPreview,
  SecondFactorEnrollment,
  Session,
  SignedIn,
  SignInStep,
  StudioAccountAction,
  StudioAccountSearchResult,
  StudioAccountView,
  StudioAiModels,
  StudioAiSpending,
  StudioServiceHealth,
  StudioAiUsage,
  StudioIndexingJob,
  StudioIndexingJobPage,
  StudioReindex,
  StudioCampaign,
  StudioCampaignPage,
  StudioCaseDecisionPreview,
  StudioCatalogMeasures,
  StudioUnmetSearchPage,
  StudioLocalityList,
  StudioOverview,
  StudioCatalogEntry,
  StudioCatalogPage,
  StudioCatalogProposal,
  StudioCatalogProposalPage,
  StudioCatalogSubmissionPage,
  StudioCatalogSuggestion,
  StudioCategoryList,
  StudioBranchCheck,
  StudioBranchCheckPage,
  StudioShop,
  StudioShopPage,
  StudioShopType,
  StudioShopTypeList,
  ShopTypePreview,
  StudioVocabularyPage,
  StudioVocabularyTerm,
  StudioVocabularyTermDetail,
  StudioStaffList,
  StudioSupportCase,
  StudioSupportCasePage,
  StudioBuyingPlan,
  StudioBuyingPlanPage,
  StudioBuyingPlanReportPage,
  StudioDetailsReport,
  StudioDetailsReportPage,
  ShopRecordingLink,
  StudioMessageReport,
  StudioMessageReportPage,
  StudioPriceCheck,
  StudioPriceCheckPage,
  StudioPriceDrop,
  StudioPriceDropPage,
  StudioPayment,
  StudioPaymentCheck,
  StudioPaymentSearchResult,
  StudioPaymentToCheckPage,
  StudioRefund,
  StudioRefundCheck,
  StudioRefundPage,
  StudioHeldSalePage,
  StudioDifference,
  StudioDifferenceCheck,
  StudioDifferencePage,
  StudioStatement,
  StudioMoneyHealth,
  StudioStatementPage,
  StudioPayout,
  StudioPayoutCheck,
  StudioPayoutPage,
  StudioPayoutSending,
  StudioPayoutSendingPreview,
  StudioReviewReport,
  StudioReviewReportPage,
  StudioIntent,
  StudioIntentDecision,
  StudioIntentRemovalPreview,
  StudioIntentReportPage,
  StudioCatalogImage,
  StudioCatalogImagePage,
  CatalogImageRevocation,
  CatalogImageUpload,
  ImageReadUrl,
  StudioVerification,
  Variant,
  VariantMerge,
  VariantMergePreview,
  UploadTicket,
} from "@monbro/contracts";

import { apiUrl, mockMode } from "./config.ts";
import { withoutOperatorIds, type Named } from "./operators.ts";

/** An answer's type as Studio keeps it: each operator taken down to its name (src/operators.ts). */
type Answer<S extends TSchema> = Named<Static<S>>;

export type CodeChallengeBody = Answer<typeof CodeChallenge>;
export type SignInStepBody = Answer<typeof SignInStep>;
export type SignedInBody = Answer<typeof SignedIn>;
export type SessionBody = Answer<typeof Session>;
export type EnrollmentBody = Answer<typeof SecondFactorEnrollment>;
export type OverviewBody = Answer<typeof StudioOverview>;
export type ApiErrorBody = Static<typeof ApiError>;
export type LocalityListBody = Answer<typeof StudioLocalityList>;
export type GeographyPreviewBody = Answer<typeof GeographyPreview>;
export type GeographyChangeBody = Answer<typeof GeographyChange>;
export type GeographyChangePageBody = Answer<typeof GeographyChangePage>;
export type ShopPageBody = Answer<typeof StudioShopPage>;
export type ShopBody = Answer<typeof StudioShop>;
export type BranchProductPageBody = Answer<typeof BranchProductPage>;
export type VerificationBody = Answer<typeof StudioVerification>;
export type BranchCheckBody = Answer<typeof StudioBranchCheck>;
export type BranchCheckPageBody = Answer<typeof StudioBranchCheckPage>;
export type DocumentReadUrlBody = Answer<typeof DocumentReadUrl>;
export type CategoryListBody = Answer<typeof CategoryList>;
export type ProposalPageBody = Answer<typeof StudioCatalogProposalPage>;
export type ProposalBody = Answer<typeof StudioCatalogProposal>;
export type SubmissionPageBody = Answer<typeof StudioCatalogSubmissionPage>;
export type SuggestionBody = Answer<typeof StudioCatalogSuggestion>;
export type VariantBody = Answer<typeof Variant>;
export type MergePreviewBody = Answer<typeof VariantMergePreview>;
export type MergeBody = Answer<typeof VariantMerge>;
export type FeatureSwitchListBody = Answer<typeof FeatureSwitchList>;
export type FeatureSwitchPreviewBody = Answer<typeof FeatureSwitchPreview>;
export type FeatureSwitchChangeBody = Answer<typeof FeatureSwitchChange>;
export type FeatureSwitchChangePageBody = Answer<typeof FeatureSwitchChangePage>;
export type StaffListBody = Answer<typeof StudioStaffList>;
export type StudioCategoryListBody = Answer<typeof StudioCategoryList>;
export type StudioShopTypeBody = Answer<typeof StudioShopType>;
export type StudioShopTypeListBody = Answer<typeof StudioShopTypeList>;
export type ShopTypePreviewBody = Answer<typeof ShopTypePreview>;
export type VocabularyPageBody = Answer<typeof StudioVocabularyPage>;
export type VocabularyTermBody = Answer<typeof StudioVocabularyTerm>;
export type VocabularyTermDetailBody = Answer<typeof StudioVocabularyTermDetail>;
export type CatalogEntryBody = Answer<typeof StudioCatalogEntry>;
export type CatalogPageBody = Answer<typeof StudioCatalogPage>;
export type PublishPreviewBody = Answer<typeof CatalogPublishPreview>;
export type ArchivePreviewBody = Answer<typeof CatalogArchivePreview>;
export type ArchiveBody = Answer<typeof CatalogArchive>;
export type DailyPackStopPreviewBody = Answer<typeof DailyPackStopPreview>;
export type DailyPackChangeBody = Answer<typeof DailyPackChange>;
export type AccountSearchResultBody = Answer<typeof StudioAccountSearchResult>;
export type SupportCaseBody = Answer<typeof StudioSupportCase>;
export type CaseDecisionPreviewBody = Answer<typeof StudioCaseDecisionPreview>;
export type SupportCasePageBody = Answer<typeof StudioSupportCasePage>;
export type ReviewReportBody = Answer<typeof StudioReviewReport>;
export type ReviewReportPageBody = Answer<typeof StudioReviewReportPage>;
export type IntentReportPageBody = Answer<typeof StudioIntentReportPage>;
export type StudioIntentBody = Answer<typeof StudioIntent>;
export type IntentRemovalPreviewBody = Answer<typeof StudioIntentRemovalPreview>;
export type IntentDecisionBody = Answer<typeof StudioIntentDecision>;
export type MessageReportBody = Answer<typeof StudioMessageReport>;
export type MessageReportPageBody = Answer<typeof StudioMessageReportPage>;
export type DetailsReportBody = Answer<typeof StudioDetailsReport>;
export type DetailsReportPageBody = Answer<typeof StudioDetailsReportPage>;
export type BuyingPlanPageBody = Answer<typeof StudioBuyingPlanPage>;
export type ReportedPlanPageBody = Answer<typeof StudioBuyingPlanReportPage>;
export type BuyingPlanBody = Answer<typeof StudioBuyingPlan>;
export type RecordingLinkBody = Answer<typeof ShopRecordingLink>;
export type PriceCheckBody = Answer<typeof StudioPriceCheck>;
export type PriceCheckPageBody = Answer<typeof StudioPriceCheckPage>;
export type PriceDropBody = Answer<typeof StudioPriceDrop>;
export type PriceDropPageBody = Answer<typeof StudioPriceDropPage>;
export type PlanPageBody = Answer<typeof StudioCampaignPage>;
export type PlanBody = Answer<typeof StudioCampaign>;
export type PaymentToCheckPageBody = Answer<typeof StudioPaymentToCheckPage>;
export type PaymentSearchResultBody = Answer<typeof StudioPaymentSearchResult>;
export type PaymentBody = Answer<typeof StudioPayment>;
export type PaymentCheckBody = Answer<typeof StudioPaymentCheck>;
export type RefundPageBody = Answer<typeof StudioRefundPage>;
export type RefundBody = Answer<typeof StudioRefund>;
export type RefundCheckBody = Answer<typeof StudioRefundCheck>;
export type PayoutPageBody = Answer<typeof StudioPayoutPage>;
export type PayoutBody = Answer<typeof StudioPayout>;
export type PayoutCheckBody = Answer<typeof StudioPayoutCheck>;
export type PayoutPreviewBody = Answer<typeof StudioPayoutSendingPreview>;
export type PayoutSendingBody = Answer<typeof StudioPayoutSending>;
export type MoneyHealthBody = Answer<typeof StudioMoneyHealth>;
export type StatementPageBody = Answer<typeof StudioStatementPage>;
export type StatementBody = Answer<typeof StudioStatement>;
export type DifferencePageBody = Answer<typeof StudioDifferencePage>;
export type DifferenceBody = Answer<typeof StudioDifference>;
export type DifferenceCheckBody = Answer<typeof StudioDifferenceCheck>;
export type HeldSalePageBody = Answer<typeof StudioHeldSalePage>;
export type CatalogImageBody = Answer<typeof StudioCatalogImage>;
export type CatalogImagePageBody = Answer<typeof StudioCatalogImagePage>;
export type CatalogImageUploadBody = Answer<typeof CatalogImageUpload>;
export type UploadTicketBody = Answer<typeof UploadTicket>;
export type ImageReadUrlBody = Answer<typeof ImageReadUrl>;
export type CatalogImageRevocationBody = Answer<typeof CatalogImageRevocation>;
export type AccountViewBody = Answer<typeof StudioAccountView>;
export type AccountActionBody = Answer<typeof StudioAccountAction>;
export type AiModelsBody = Answer<typeof StudioAiModels>;
export type AiSpendingBody = Answer<typeof StudioAiSpending>;
export type ServiceHealthBody = Answer<typeof StudioServiceHealth>;
export type AiUsageBody = Answer<typeof StudioAiUsage>;
export type UnmetSearchPageBody = Answer<typeof StudioUnmetSearchPage>;
export type IndexingJobBody = Answer<typeof StudioIndexingJob>;
export type IndexingJobPageBody = Answer<typeof StudioIndexingJobPage>;
export type ReindexBody = Answer<typeof StudioReindex>;
export type CatalogMeasuresBody = Answer<typeof StudioCatalogMeasures>;

/** The operations Studio calls so far, by the contract's operation id. */
export type OperationId =
  | "requestSignInCode"
  | "verifySignInCode"
  | "enrollSecondFactor"
  | "verifySecondFactor"
  | "refreshSession"
  | "signOut"
  | "getStudioOverview"
  | "listStudioLocalities"
  | "previewGeographyChange"
  | "applyGeographyChange"
  | "listGeographyChanges"
  | "listStudioShops"
  | "getStudioShop"
  | "listStudioBranchProducts"
  | "getStudioVerification"
  | "createDocumentReadUrl"
  | "decideVerification"
  | "listStudioBranchChecks"
  | "getStudioBranchCheck"
  | "decideBranchCheck"
  | "recordVerifiedOwnerName"
  | "listCategories"
  | "listStudioCatalogSubmissions"
  | "getStudioCatalogSuggestion"
  | "decideCatalogSuggestion"
  | "getStudioCatalogProposal"
  | "decideCatalogSubmission"
  | "getVariant"
  | "previewVariantMerge"
  | "mergeVariants"
  | "listFeatureSwitches"
  | "previewFeatureSwitch"
  | "applyFeatureSwitch"
  | "listFeatureSwitchChanges"
  | "listStudioStaff"
  | "listStudioCategories"
  | "listStudioCatalog"
  | "getStudioCatalogEntry"
  | "previewCatalogPublish"
  | "publishCatalogEntry"
  | "discardCatalogDraft"
  | "saveCatalogVersion"
  | "createCatalogFamily"
  | "createCatalogVariant"
  | "previewCatalogArchive"
  | "archiveCatalogEntry"
  | "followDailyPack"
  | "previewDailyPackStop"
  | "stopDailyPack"
  | "createStudioCategory"
  | "getStudioCategory"
  | "saveCategorySchemaDraft"
  | "publishCategorySchema"
  | "listStudioShopTypes"
  | "createShopType"
  | "updateShopType"
  | "previewShopType"
  | "listStudioVocabulary"
  | "getStudioVocabularyTerm"
  | "createStudioVocabularyTerm"
  | "updateStudioVocabularyTerm"
  | "retireStudioVocabularyTerm"
  | "searchStudioAccounts"
  | "createStudioSupportCase"
  | "openStudioAccount"
  | "getStudioAccount"
  | "revokeStudioAccountSessions"
  | "recordStudioAccountRequest"
  | "listStudioSupportCases"
  | "getStudioSupportCase"
  | "updateStudioSupportCase"
  | "resolveStudioSupportCase"
  | "writeToStudioCaseShop"
  | "promiseStudioCaseNews"
  | "previewStudioCaseDecision"
  | "decideStudioCase"
  | "answerStudioShopAppeal"
  | "createStudioProofUpload"
  | "getStudioProofUpload"
  | "addStudioCaseProofs"
  | "listStudioReviewReports"
  | "getStudioReviewReport"
  | "decideStudioReviewReport"
  | "listStudioIntentReports"
  | "getStudioIntent"
  | "previewStudioIntentRemoval"
  | "dismissStudioIntentReports"
  | "removeStudioIntent"
  | "listStudioMessageReports"
  | "getStudioMessageReport"
  | "decideStudioMessageReport"
  | "listStudioDetailsReports"
  | "getStudioDetailsReport"
  | "getStudioDetailsRecording"
  | "decideStudioDetailsReport"
  | "listStudioBuyingPlans"
  | "listStudioBuyingPlanReports"
  | "getStudioBuyingPlan"
  | "decideStudioBuyingPlan"
  | "listStudioPriceChecks"
  | "getStudioPriceCheck"
  | "recordStudioPriceCheck"
  | "listStudioPriceDrops"
  | "showStudioPriceDrop"
  | "listStudioCampaigns"
  | "getStudioCampaign"
  | "decideStudioCampaign"
  | "listStudioPaymentsToCheck"
  | "searchStudioPayments"
  | "getStudioPayment"
  | "checkStudioPayment"
  | "listStudioRefunds"
  | "getStudioRefund"
  | "reconcileStudioRefund"
  | "relaunchStudioRefund"
  | "followStudioRefund"
  | "listStudioPayouts"
  | "getStudioPayout"
  | "reconcileStudioPayout"
  | "previewStudioPayouts"
  | "sendStudioPayouts"
  | "listStudioHeldSales"
  | "getStudioMoneyHealth"
  | "listStudioStatements"
  | "getStudioStatement"
  | "listStudioDifferences"
  | "getStudioDifference"
  | "reconcileStudioDifference"
  | "followStudioDifference"
  | "addStudioDifferenceProofs"
  | "giveBackStudioDifference"
  | "proposeStudioDifferenceCorrection"
  | "proposeStudioCaseCorrection"
  | "decideStudioCorrection"
  | "createStudioCatalogUpload"
  | "listStudioCatalogImages"
  | "getStudioCatalogImage"
  | "createCatalogImageReadUrl"
  | "decideCatalogImage"
  | "revokeCatalogImage"
  | "getStudioAiModels"
  | "getStudioAiBudget"
  | "getStudioServiceHealth"
  | "getStudioAiUsage"
  | "listStudioUnmetSearches"
  | "listStudioIndexingJobs"
  | "getStudioIndexingJob"
  | "retryStudioIndexingJob"
  | "getStudioReindex"
  | "getStudioCatalogMeasures";

export type ApiResult<T> =
  | {
      readonly ok: true;
      readonly status: number;
      readonly data: T;
      /** The answer's `Date` header, as an ISO instant: when the API answered (Studio's "Dernière
       * actualisation" for an answer that carries no `server_time`; T52). */
      readonly answeredAt?: string | undefined;
    }
  | { readonly ok: false; readonly kind: "error"; readonly status: number; readonly error: ApiErrorBody }
  | { readonly ok: false; readonly kind: "unreachable" };

export interface CallOptions {
  readonly method: "get" | "post" | "put" | "patch";
  readonly path: string;
  readonly body?: unknown;
  readonly token?: string | undefined;
  /** The command's Idempotency-Key, made when the action started and kept for its retries (T54). */
  readonly idempotencyKey?: string;
  /** The version read, for a versioned record's If-Match (T54). */
  readonly ifMatch?: number;
  /** The `mb_mock` cookie's value: honoured only in mock mode (src/config.ts). */
  readonly mock?: string | undefined;
  /** How long to wait for the answer, when a page can do without it: 10 seconds otherwise. */
  readonly timeoutMs?: number;
  readonly fetch?: typeof fetch;
  readonly env?: NodeJS.ProcessEnv;
}

const TIMEOUT_MS = 10_000;

/** Calls one operation. A network failure, a timeout, a 5xx, or an answer that isn't the
 * contract's error body is `unreachable`: Studio then shows that the service didn't answer, never
 * a guess. An answer comes back with each operator named behind a change taken down to its name
 * (T9, src/operators.ts), so no page, server action or browser gets that operator's account id. */
export async function call<T>(operation: OperationId, options: CallOptions): Promise<ApiResult<T>> {
  const env = options.env ?? process.env;
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.token !== undefined) headers["authorization"] = `Bearer ${options.token}`;
  if (options.idempotencyKey !== undefined) headers["idempotency-key"] = options.idempotencyKey;
  if (options.ifMatch !== undefined) headers["if-match"] = `"${String(options.ifMatch)}"`;
  const prefer = mockMode(env) ? mockPrefer(options.mock, operation) : undefined;
  if (prefer !== undefined) headers["prefer"] = prefer;
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(`${apiUrl(env)}${options.path}`, {
      method: options.method.toUpperCase(),
      headers,
      body: options.body === undefined ? null : JSON.stringify(options.body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    });
  } catch {
    return { ok: false, kind: "unreachable" };
  }
  if (response.ok) {
    const answeredAt = instantOf(response.headers.get("date"));
    if (response.status === 204) return { ok: true, status: 204, data: undefined as T, answeredAt };
    try {
      return { ok: true, status: response.status, data: withoutOperatorIds(await response.json()) as T, answeredAt };
    } catch {
      return { ok: false, kind: "unreachable" };
    }
  }
  // The contract's 500 and 503 carry no body: whatever answers one (a proxy, a crash) isn't the
  // API's refusal, so a write behind it may or may not have happened.
  if (response.status >= 500) return { ok: false, kind: "unreachable" };
  try {
    const error: unknown = await response.json();
    if (isErrorBody(error)) return { ok: false, kind: "error", status: response.status, error };
  } catch {
    // Not the contract's error body: below.
  }
  return { ok: false, kind: "unreachable" };
}

/** An HTTP date ("Tue, 08 Dec 2026 21:05:00 GMT") as an ISO instant, or undefined. */
export function instantOf(httpDate: string | null): string | undefined {
  if (httpDate === null) return undefined;
  const ms = Date.parse(httpDate);
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString();
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["code"] === "string" &&
    typeof record["message"] === "string" &&
    typeof record["request_id"] === "string"
  );
}

/** The mock's `Prefer` header for an operation, from the `mb_mock` cookie: a JSON object of
 * operation ids and Prism's values ("example=second_factor", "code=422, example=CODE_INVALID"). */
export function mockPrefer(cookie: string | undefined, operation: OperationId): string | undefined {
  if (cookie === undefined) return undefined;
  try {
    const choices: unknown = JSON.parse(cookie);
    if (typeof choices !== "object" || choices === null) return undefined;
    const value = (choices as Record<string, unknown>)[operation];
    return typeof value === "string" && /^[\w=, .-]{1,80}$/u.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
