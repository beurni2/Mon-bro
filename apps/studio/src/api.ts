// Studio's server-side client for the v1 API (packages/contracts). Each call names its operation,
// as the contract does; types come from the contract's TypeBox schemas, so a change there fails
// Studio's typecheck. Errors keep the contract's codes; Studio decides from the code, never from
// the message (the contract's Error schema).
import type { Static } from "typebox";
import type {
  ApiError,
  CatalogArchive,
  CatalogArchivePreview,
  CatalogPublishPreview,
  CategoryList,
  CodeChallenge,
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
  StudioLocalityList,
  StudioOverview,
  StudioCatalogEntry,
  StudioCatalogPage,
  StudioCatalogProposal,
  StudioCatalogProposalPage,
  StudioCategoryList,
  StudioShopType,
  StudioShopTypeList,
  ShopTypePreview,
  StudioMerchantPage,
  StudioStaffList,
  StudioSupportCase,
  StudioSupportCasePage,
  StudioReviewReport,
  StudioReviewReportPage,
  StudioCatalogImage,
  StudioCatalogImagePage,
  CatalogImageRevocation,
  CatalogImageUpload,
  ImageReadUrl,
  StudioVerification,
  StudioVerificationPage,
  Variant,
  VariantMerge,
  VariantMergePreview,
  VariantPage,
} from "@monbro/contracts";

import { apiUrl, mockMode } from "./config.ts";

export type CodeChallengeBody = Static<typeof CodeChallenge>;
export type SignInStepBody = Static<typeof SignInStep>;
export type SignedInBody = Static<typeof SignedIn>;
export type SessionBody = Static<typeof Session>;
export type EnrollmentBody = Static<typeof SecondFactorEnrollment>;
export type OverviewBody = Static<typeof StudioOverview>;
export type ApiErrorBody = Static<typeof ApiError>;
export type LocalityListBody = Static<typeof StudioLocalityList>;
export type GeographyPreviewBody = Static<typeof GeographyPreview>;
export type GeographyChangeBody = Static<typeof GeographyChange>;
export type GeographyChangePageBody = Static<typeof GeographyChangePage>;
export type VerificationPageBody = Static<typeof StudioVerificationPage>;
export type VerificationBody = Static<typeof StudioVerification>;
export type DocumentReadUrlBody = Static<typeof DocumentReadUrl>;
export type CategoryListBody = Static<typeof CategoryList>;
export type ProposalPageBody = Static<typeof StudioCatalogProposalPage>;
export type ProposalBody = Static<typeof StudioCatalogProposal>;
export type VariantBody = Static<typeof Variant>;
export type VariantPageBody = Static<typeof VariantPage>;
export type MergePreviewBody = Static<typeof VariantMergePreview>;
export type MergeBody = Static<typeof VariantMerge>;
export type FeatureSwitchListBody = Static<typeof FeatureSwitchList>;
export type FeatureSwitchPreviewBody = Static<typeof FeatureSwitchPreview>;
export type FeatureSwitchChangeBody = Static<typeof FeatureSwitchChange>;
export type FeatureSwitchChangePageBody = Static<typeof FeatureSwitchChangePage>;
export type StaffListBody = Static<typeof StudioStaffList>;
export type MerchantPageBody = Static<typeof StudioMerchantPage>;
export type StudioCategoryListBody = Static<typeof StudioCategoryList>;
export type StudioShopTypeBody = Static<typeof StudioShopType>;
export type StudioShopTypeListBody = Static<typeof StudioShopTypeList>;
export type ShopTypePreviewBody = Static<typeof ShopTypePreview>;
export type CatalogEntryBody = Static<typeof StudioCatalogEntry>;
export type CatalogPageBody = Static<typeof StudioCatalogPage>;
export type PublishPreviewBody = Static<typeof CatalogPublishPreview>;
export type ArchivePreviewBody = Static<typeof CatalogArchivePreview>;
export type ArchiveBody = Static<typeof CatalogArchive>;
export type AccountSearchResultBody = Static<typeof StudioAccountSearchResult>;
export type SupportCaseBody = Static<typeof StudioSupportCase>;
export type SupportCasePageBody = Static<typeof StudioSupportCasePage>;
export type ReviewReportBody = Static<typeof StudioReviewReport>;
export type ReviewReportPageBody = Static<typeof StudioReviewReportPage>;
export type CatalogImageBody = Static<typeof StudioCatalogImage>;
export type CatalogImagePageBody = Static<typeof StudioCatalogImagePage>;
export type CatalogImageUploadBody = Static<typeof CatalogImageUpload>;
export type ImageReadUrlBody = Static<typeof ImageReadUrl>;
export type CatalogImageRevocationBody = Static<typeof CatalogImageRevocation>;
export type AccountViewBody = Static<typeof StudioAccountView>;
export type AccountActionBody = Static<typeof StudioAccountAction>;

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
  | "listStudioVerifications"
  | "getStudioVerification"
  | "createDocumentReadUrl"
  | "decideVerification"
  | "listCategories"
  | "listStudioCatalogProposals"
  | "getStudioCatalogProposal"
  | "decideCatalogProposal"
  | "searchVariants"
  | "getVariant"
  | "previewVariantMerge"
  | "mergeVariants"
  | "listFeatureSwitches"
  | "previewFeatureSwitch"
  | "applyFeatureSwitch"
  | "listFeatureSwitchChanges"
  | "listStudioMerchants"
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
  | "createStudioCategory"
  | "getStudioCategory"
  | "saveCategorySchemaDraft"
  | "publishCategorySchema"
  | "listStudioShopTypes"
  | "createShopType"
  | "updateShopType"
  | "previewShopType"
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
  | "listStudioReviewReports"
  | "getStudioReviewReport"
  | "decideStudioReviewReport"
  | "createStudioCatalogUpload"
  | "listStudioCatalogImages"
  | "getStudioCatalogImage"
  | "createCatalogImageReadUrl"
  | "decideCatalogImage"
  | "revokeCatalogImage";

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
  readonly fetch?: typeof fetch;
  readonly env?: NodeJS.ProcessEnv;
}

const TIMEOUT_MS = 10_000;

/** Calls one operation. A network failure, a timeout, a 5xx, or an answer that isn't the
 * contract's error body is `unreachable`: Studio then shows that the service didn't answer, never
 * a guess. */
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
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, kind: "unreachable" };
  }
  if (response.ok) {
    const answeredAt = instantOf(response.headers.get("date"));
    if (response.status === 204) return { ok: true, status: 204, data: undefined as T, answeredAt };
    try {
      return { ok: true, status: response.status, data: (await response.json()) as T, answeredAt };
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
