// The app's guards on the answers it reads: each checks what the screens rely on and lets a field
// it doesn't know pass, since answers may gain fields (the contract's rule). An answer that fails
// its guard is refused like any other, never trusted. tests/api-shapes.test.ts checks every guard
// against the contract's own examples. Each slice adds the guards of the operations its screens read.
import type { Static } from "typebox";
import type {
  Branch,
  BranchBlockedSalePage,
  BranchCampaign,
  BranchCampaignPage,
  BranchCase,
  BranchCasePage,
  BranchFinances,
  BranchListedProductPage,
  BranchOffer,
  BranchOfferPage,
  BranchPayoutPage,
  BranchPriceConfirmation,
  BranchPriceInquiryPage,
  BranchPriceList,
  BranchPriceResults,
  BranchProduct,
  BranchProductBatch,
  BranchProductDetails,
  BranchProductSave,
  BranchProductSaved,
  BranchProductSheet,
  BranchDashboard,
  BranchPurchase,
  BranchPurchasePage,
  BranchReservationPage,
  BuyerOffer,
  BuyerUpload,
  BranchBuyingPlan,
  BranchBuyingPlanPage,
  BuyingPlan,
  BuyingPlanPage,
  BuyingPlanProposalPage,
  Campaign,
  CampaignPage,
  CampaignJoined,
  CampaignGuidance,
  CampaignPreview,
  CampaignPublication,
  CampaignQuote,
  CampaignReadiness,
  CampaignTerms,
  CatalogEntry,
  CatalogEntryPage,
  CatalogProposal,
  CatalogProposalAnswer,
  CatalogProposalCreate,
  CatalogProposalWithdrawal,
  CatalogProposalPage,
  CatalogSuggestion,
  CatalogSuggestionAnswer,
  CatalogSuggestionCreate,
  CatalogSuggestionPage,
  CategoryList,
  CategorySchema,
  DailyPriceAnswer,
  DailyPriceComparison,
  DailyPriceGuidance,
  DailyPriceGuidanceCreate,
  DailyProductPage,
  FavouritePage,
  FavouriteResult,
  GuidanceMessageCreate,
  Intent,
  IntentChange,
  IntentCreate,
  IntentGuidance,
  IntentGuidanceAnswer,
  IntentGuidanceCreate,
  IntentMatchPage,
  IntentNews,
  IntentPage,
  IntentPreview,
  IntentPreviewRequest,
  IntentRevision,
  Lead,
  LeadPage,
  ListedProducts,
  ListedSearch,
  LocalityList,
  Me,
  MyReview,
  Merchant,
  OfferCreate,
  OfferRevise,
  MyParticipationPage,
  Participation,
  ParticipationCancelled,
  Payment,
  PaymentCheck,
  MyBuyingPlan,
  BuyingPlanCreate,
  MyBuyingPlanPage,
  MyBuyingPlanProposalPage,
  MyCampaign,
  PaymentPage,
  PayoutAccountChange,
  PayoutAccountCode,
  PayoutAccountView,
  PickupCode,
  PickupCodeReissue,
  PriceAnswerCreate,
  PriceAnswerResult,
  PriceAlertList,
  PriceAlertResult,
  PriceInquiry,
  PriceInquiryCount,
  PriceInquiryPage,
  ProContext,
  PublicReviewPage,
  PublicStorefrontView,
  Purchase,
  SupportCase,
  SupportCasePage,
  Redemption,
  ReviewCreate,
  Savings,
  SeenMark,
  SeenMarked,
  StaffGrant,
  StaffGrantList,
  StockLine,
  StockMovement,
  StockMovementPage,
  StockPage,
  StorefrontCardPage,
  StorefrontPreview,
  ReportReceipt,
  Reservation,
  ReservationCreate,
  ReservationPage,
  ReservationPreview,
  ShopAudience,
  ShopProductDetails,
  ShopNewsPage,
  ShopPrice,
  ShopRecordingLink,
  ShopRecordingUpload,
  Thread,
  ThreadMessage,
  ThreadList,
  ThreadMessagePage,
  Upload,
  UploadTicket,
  Variant,
  Verification,
  ZoneList,
  VoiceConsent,
  VoiceRecordingTicket,
  VoiceTranscript,
  ProductSelectionAnswer,
  ProductSelectionGuidance,
  ProductSelectionGuidanceCreate,
  OfferGuidance,
  OfferGuidanceAnswer,
} from "@monbro/contracts";

export type MeBody = Static<typeof Me>;
export type ProBody = Static<typeof ProContext>;
export type MerchantBody = Static<typeof Merchant>;
export type VerificationBody = Static<typeof Verification>;
/** An address's own check, as its owner reads it (M02; FQ146). */
export type BranchCheckBody = NonNullable<MerchantBody["branch_checks"]>[number];
export type BranchBody = Static<typeof Branch>;
export type LocalityListBody = Static<typeof LocalityList>;
export type ZoneListBody = Static<typeof ZoneList>;
export type CategoryListBody = Static<typeof CategoryList>;
export type TicketBody = Static<typeof UploadTicket>;
export type UploadBody = Static<typeof Upload>;
export type VariantBody = Static<typeof Variant>;
export type ProposalBody = Static<typeof CatalogProposal>;
/** Part 4d (B06, B08): a buyer's suggestion of a missing product, as its buyer reads it. */
export type SuggestionBody = Static<typeof CatalogSuggestion>;
export type SuggestionPageBody = Static<typeof CatalogSuggestionPage>;
export type SuggestionCreateBody = Static<typeof CatalogSuggestionCreate>;
export type SuggestionAnswerBody = Static<typeof CatalogSuggestionAnswer>;
export type ProposalPageBody = Static<typeof CatalogProposalPage>;
/** What `proposeVariant`, `answerCatalogProposal` and `withdrawCatalogProposal` send (requests:
 * checked at compile time, not by a guard). */
export type ProposalCreateBody = Static<typeof CatalogProposalCreate>;
export type ProposalAnswerBody = Static<typeof CatalogProposalAnswer>;
export type ProposalWithdrawalBody = Static<typeof CatalogProposalWithdrawal>;
/** Units reservations hold that the branch no longer has (the api lane's slice 5 part 2, given only
 * while above zero, free stock zero meanwhile); in the contract once that part merges. */
type Uncovered = { uncovered?: number };
export type StockLineBody = Static<typeof StockLine> & { counts: Uncovered };
export type StockPageBody = Static<typeof StockPage>;
/** `uncovered_delta`: the change in uncovered units, given only when not zero (slice 5 part 2); a
 * reservation's handover at the counter (the api lane's slice 6 part 1), in the contract once it merges. */
export type MovementBody = Omit<Static<typeof StockMovement>, "reason"> & {
  reason: Static<typeof StockMovement>["reason"] | "handover";
  counts_after: Uncovered;
  uncovered_delta?: number;
};
export type MovementPageBody = Static<typeof StockMovementPage>;
export type PreviewBody = Static<typeof StorefrontPreview>;
export type StorefrontBody = Static<typeof PublicStorefrontView>;
/** The shops of some zones, what changed at those a buyer follows, and a shop's own audience (ADR-100). */
export type StorefrontPageBody = Static<typeof StorefrontCardPage>;
export type ShopNewsPageBody = Static<typeof ShopNewsPage>;
export type ShopAudienceBody = Static<typeof ShopAudience>;
/** A shop's price of the day, as its page and its news say it. */
export type ShopPriceBody = Static<typeof ShopPrice>;
export type StorefrontReviewsBody = Static<typeof PublicReviewPage>;
export type StaffGrantBody = Static<typeof StaffGrant>;
export type StaffGrantListBody = Static<typeof StaffGrantList>;
export type BranchProductBody = Static<typeof BranchProduct>;
export type BranchListedProductPageBody = Static<typeof BranchListedProductPage>;
export type BranchProductSheetBody = Static<typeof BranchProductSheet>;
/** What `saveBranchProduct` sends (a request: checked at compile time, not by a guard). */
export type BranchProductSaveBody = Static<typeof BranchProductSave>;
export type BranchProductSavedBody = Static<typeof BranchProductSaved>;
export type BranchProductBatchBody = Static<typeof BranchProductBatch>;
export type CatalogEntryBody = Static<typeof CatalogEntry>;
export type CatalogEntryPageBody = Static<typeof CatalogEntryPage>;
export type CategorySchemaBody = Static<typeof CategorySchema>;
export type BuyerUploadBody = Static<typeof BuyerUpload>;
export type IntentPreviewRequestBody = Static<typeof IntentPreviewRequest>;
export type IntentPreviewBody = Static<typeof IntentPreview>;
export type IntentCreateBody = Static<typeof IntentCreate>;
export type IntentBody = Static<typeof Intent>;
export type IntentPageBody = Static<typeof IntentPage>;
export type IntentSummaryBody = IntentPageBody["items"][number];
export type IntentNewsBody = Static<typeof IntentNews>;
export type SeenMarkBody = Static<typeof SeenMark>;
export type SeenMarkedBody = Static<typeof SeenMarked>;
export type IntentChangeBody = Static<typeof IntentChange>;
export type IntentRevisionBody = Static<typeof IntentRevision>;
/** Slice 5 (M05): a branch's leads, one lead, and its own offer. */
export type LeadPageBody = Static<typeof LeadPage>;
export type LeadSummaryBody = LeadPageBody["items"][number];
export type LeadBody = Static<typeof Lead>;
export type BranchOfferBody = Static<typeof BranchOffer>;
/** Slice 6a (M06): the branch's offers, and what its commands send (requests: checked at compile
 * time, not by a guard). */
export type BranchOfferPageBody = Static<typeof BranchOfferPage>;
export type BranchOfferSummaryBody = BranchOfferPageBody["items"][number];
export type OfferCreateBody = Static<typeof OfferCreate>;
export type OfferReviseBody = Static<typeof OfferRevise>;
/** Slice 6b (B09): an offer as its request's buyer reads it, and the request's offers. */
export type BuyerOfferBody = Static<typeof BuyerOffer>;
export type IntentMatchPageBody = Static<typeof IntentMatchPage>;
/** Slice 6c (B09, M06): a private thread between a request's buyer and one branch, and its messages. */
export type ThreadBody = Static<typeof Thread>;
export type ThreadMessageBody = Static<typeof ThreadMessage>;
export type ThreadMessagePageBody = Static<typeof ThreadMessagePage>;
/** Part 6d, part 2 (B08): a request's threads, for its buyer. */
export type ThreadListBody = Static<typeof ThreadList>;
/** Slice 6d (B09, M06): a message reported to Studio, its receipt. */
export type ReportReceiptBody = Static<typeof ReportReceipt>;
/** Slice 7a (B22): what reserving would hold, a reservation for its buyer, and what reserving sends
 * (a request: checked at compile time, not by a guard). */
export type ReservationPreviewBody = Static<typeof ReservationPreview>;
export type ReservationBody = Static<typeof Reservation>;
export type ReservationCreateBody = Static<typeof ReservationCreate>;
/** Slice 7b (B22 / Mes réservations, B04 / Retrait du jour): the buyer's reservations. */
export type ReservationPageBody = Static<typeof ReservationPage>;
/** Slice 7c (M12): the branch's reservations, for its staff holding `confirm_pickups`. */
export type BranchReservationPageBody = Static<typeof BranchReservationPage>;
/** Slice 8a (B23): the buyer's pickup code, a new one asked for, and the purchase a reservation makes. */
export type PickupCodeBody = Static<typeof PickupCode>;
export type PickupCodeReissueBody = Static<typeof PickupCodeReissue>;
export type PurchaseBody = Static<typeof Purchase>;
export type MyReviewBody = Static<typeof MyReview>;
/** Slice 10 (B30): the buyer's support cases. */
export type SupportCaseBody = Static<typeof SupportCase>;
export type SupportCasePageBody = Static<typeof SupportCasePage>;
export type SupportCaseSummaryBody = SupportCasePageBody["items"][number];
export type ReviewCreateBody = Static<typeof ReviewCreate>;
/** Slice 8b (M16, M17): the branch's purchases, one at the counter, and the handover sent (a request:
 * checked at compile time, not by a guard). */
export type BranchPurchasePageBody = Static<typeof BranchPurchasePage>;
export type BranchDashboardBody = Static<typeof BranchDashboard>;
/** Stage 3, slice 4a (B10, B11): the packs Le Prix du Jour follows, and one's prices. */
export type DailyProductPageBody = Static<typeof DailyProductPage>;
export type DailyPriceComparisonBody = Static<typeof DailyPriceComparison>;
export type ListedSearchBody = Static<typeof ListedSearch>;
export type ListedProductsBody = Static<typeof ListedProducts>;
/** Slice 5 (B12, B08): a price asked for with its private answers, the list, and how many shops it reaches. */
export type PriceInquiryBody = Static<typeof PriceInquiry>;
export type PriceInquiryPageBody = Static<typeof PriceInquiryPage>;
export type PriceAlertListBody = Static<typeof PriceAlertList>;
export type PriceAlertResultBody = Static<typeof PriceAlertResult>;
/** Slice 9 (B26, B27): what a buyer keeps, and what their purchases saved. */
export type FavouritePageBody = Static<typeof FavouritePage>;
export type FavouriteResultBody = Static<typeof FavouriteResult>;
export type SavingsBody = Static<typeof Savings>;
export type PaymentPageBody = Static<typeof PaymentPage>;
export type CampaignPageBody = Static<typeof CampaignPage>;
export type CampaignBody = Static<typeof Campaign>;
export type MyCampaignBody = Static<typeof MyCampaign>;
/** Stage 7 (B15, B33, B34): Plans d'achat, as anyone reads them and as someone in them does. */
export type BranchBuyingPlanBody = Static<typeof BranchBuyingPlan>;
export type BranchBuyingPlanPageBody = Static<typeof BranchBuyingPlanPage>;
export type BuyingPlanBody = Static<typeof BuyingPlan>;
export type BuyingPlanPageBody = Static<typeof BuyingPlanPage>;
export type BuyingPlanProposalPageBody = Static<typeof BuyingPlanProposalPage>;
export type MyBuyingPlanBody = Static<typeof MyBuyingPlan>;
export type BuyingPlanCreateBody = Static<typeof BuyingPlanCreate>;
export type MyBuyingPlanPageBody = Static<typeof MyBuyingPlanPage>;
export type MyBuyingPlanProposalPageBody = Static<typeof MyBuyingPlanProposalPage>;
export type CampaignQuoteBody = Static<typeof CampaignQuote>;
export type CampaignJoinedBody = Static<typeof CampaignJoined>;
/** A shop's own plans (Stage 6, slice 7): what it may publish, a draft checked, and one published. */
export type CampaignReadinessBody = Static<typeof CampaignReadiness>;
export type CampaignPreviewBody = Static<typeof CampaignPreview>;
export type CampaignTermsBody = Static<typeof CampaignTerms>;
export type CampaignPublicationBody = Static<typeof CampaignPublication>;
export type BranchCampaignBody = Static<typeof BranchCampaign>;
export type BranchCampaignPageBody = Static<typeof BranchCampaignPage>;
export type ParticipationBody = Static<typeof Participation>;
export type MyParticipationPageBody = Static<typeof MyParticipationPage>;
export type ParticipationCancelledBody = Static<typeof ParticipationCancelled>;
export type PaymentBody = Static<typeof Payment>;
export type PaymentCheckBody = Static<typeof PaymentCheck>;
/** What's left of a debt comes with every one (the api lane's PR #420): an answer without it is refused. */
type WithLeft<D> = D & { left_xof: number };
/** Stage 4, slice 4 (M18): a branch's money, what blocks a sale's, and its payouts. */
type Finances = Static<typeof BranchFinances>;
export type BranchFinancesBody = Omit<Finances, "debts"> & { debts: WithLeft<Finances["debts"][number]>[] };
export type BranchBlockedSalePageBody = Static<typeof BranchBlockedSalePage>;
export type BranchPayoutPageBody = Static<typeof BranchPayoutPage>;
/** Slice 5 (M18 / Compte de versement): the account that receives a shop's payouts, the code that changes it, and the
 * change itself. */
export type PayoutAccountViewBody = Static<typeof PayoutAccountView>;
export type PayoutAccountCodeBody = Static<typeof PayoutAccountCode>;
export type PayoutAccountChangeBody = Static<typeof PayoutAccountChange>;
/** Slice 6a (M19): a shop's cases, one of them, and what the shop writes in it. */
type CaseWithLeft<C extends { debt?: object | undefined }> = C & { debt?: WithLeft<NonNullable<C["debt"]>> };
export type BranchCaseBody = CaseWithLeft<Static<typeof BranchCase>>;
type CasePage = Static<typeof BranchCasePage>;
export type BranchCasePageBody = Omit<CasePage, "items"> & { items: CaseWithLeft<CasePage["items"][number]>[] };
export type BranchCaseSummaryBody = BranchCasePageBody["items"][number];
export const PAYOUT_ACCOUNT_STATES = ["checking", "verified", "refused"] as const;
export const PAYOUT_HOLDERS = ["owner", "shop"] as const;
export type PriceInquiryCountBody = Static<typeof PriceInquiryCount>;
/** Stage 3, slice 3 (M08): the branch's price list, its confirmation and its rows' results. */
export type BranchPriceListBody = Static<typeof BranchPriceList>;
export type BranchPriceConfirmationBody = Static<typeof BranchPriceConfirmation>;
export type BranchPriceResultsBody = Static<typeof BranchPriceResults>;
/** Slice 6 (M09): the prices asked of a branch, what answering one buyer sends (a request: checked at
 * compile time, not by a guard), and the branch's answer as a command left it. */
export type BranchPriceInquiryPageBody = Static<typeof BranchPriceInquiryPage>;
export type PriceAnswerCreateBody = Static<typeof PriceAnswerCreate>;
export type PriceAnswerResultBody = Static<typeof PriceAnswerResult>;
export type BranchPurchaseBody = Static<typeof BranchPurchase>;
export type RedemptionBody = Static<typeof Redemption>;
/** Stage 2A, slice 3 (B05): a buyer's Trouve-moi ça session, and what its calls send (requests:
 * checked at compile time, not by a guard). */
export type IntentGuidanceBody = Static<typeof IntentGuidance>;
export type IntentGuidanceCreateBody = Static<typeof IntentGuidanceCreate>;
export type GuidanceMessageBody = Static<typeof GuidanceMessageCreate>;
export type GuidanceAnswerBody = Static<typeof IntentGuidanceAnswer>;
export type ProductSelectionGuidanceBody = Static<typeof ProductSelectionGuidance>;
export type ProductSelectionGuidanceCreateBody = Static<typeof ProductSelectionGuidanceCreate>;
export type SelectionAnswerBody = Static<typeof ProductSelectionAnswer>;
/** Slice 6 (M06): a shop's session on one lead's private offer, and the values its form confirms. */
export type OfferGuidanceBody = Static<typeof OfferGuidance>;
export type OfferGuidanceAnswerBody = Static<typeof OfferGuidanceAnswer>;
/** Stage 6 (M13): a shop's session on one plan's terms. */
export type CampaignGuidanceBody = Static<typeof CampaignGuidance>;
/** Stage 3 (B10): a buyer's search in Le Prix du Jour, and a tap on it. */
export type DailyPriceGuidanceBody = Static<typeof DailyPriceGuidance>;
export type DailyPriceGuidanceCreateBody = Static<typeof DailyPriceGuidanceCreate>;
export type DailyPriceAnswerBody = Static<typeof DailyPriceAnswer>;
/** Slice 4 (B05's voice; B29): the account's consent to cloud transcription, a recording's upload
 * URL, and its transcript, the buyer's own (T70). */
export type VoiceConsentBody = Static<typeof VoiceConsent>;
export type VoiceTicketBody = Static<typeof VoiceRecordingTicket>;
export type ShopRecordingUploadBody = Static<typeof ShopRecordingUpload>;
export type ShopRecordingBody = Static<typeof ShopRecordingLink>;
export type OwnDetailsBody = Static<typeof BranchProductDetails>;
/** With its photos, beside a price alone: an offer's and a shop's own page's have none. */
export type ShopDetailsBody = Static<typeof ShopProductDetails>;
export type VoiceTranscriptBody = Static<typeof VoiceTranscript>;
/** An invitation waiting for the caller, with what it would give at its branch: the api lane adds
 * `capabilities` in its slice 7 (agreed 2026-12-10); until the contract has it, it may be absent. */
export type InvitationBody = ProBody["invitations"][number];

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isFlag = (value: unknown) => typeof value === "boolean";
const isWhole = (value: unknown, min: number) => typeof value === "number" && Number.isInteger(value) && value >= min;
const isListOf = (value: unknown, item: (one: unknown) => boolean) => Array.isArray(value) && value.every(item);

const isRef = (value: unknown) => isObject(value) && isText(value.id) && isText(value.name);
const isMerchantRef = (value: unknown) => isObject(value) && isText(value.id) && isText(value.business_name);
const isBranchRef = (value: unknown) =>
  isObject(value) && isText(value.id) && isText(value.merchant_id) && isText(value.name) && isRef(value.zone);

export function isMe(value: unknown): value is MeBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    typeof value.phone_suffix === "string" &&
    /^[0-9]{2}$/.test(value.phone_suffix) &&
    (value.display_name === undefined || typeof value.display_name === "string") &&
    (value.locality === undefined || isRef(value.locality)) &&
    isListOf(value.zones, isRef) &&
    isListOf(value.archived_zones, isRef) &&
    isListOf(value.interest_category_ids, isText) &&
    typeof value.profile_complete === "boolean" &&
    isWhole(value.version, 1)
  );
}

const isBranchAccess = (value: unknown) =>
  isObject(value) &&
  isBranchRef(value.branch) &&
  Array.isArray(value.roles) &&
  value.roles.length > 0 &&
  value.roles.every(isText) &&
  isListOf(value.capabilities, isText) &&
  isOptional(value.check_state, isCheckState);

const isInvitation = (value: unknown) =>
  isObject(value) &&
  isText(value.grant_id) &&
  isMerchantRef(value.merchant) &&
  isBranchRef(value.branch) &&
  isText(value.role) &&
  isText(value.invited_at) &&
  (value.expires_at === undefined || isText(value.expires_at)) &&
  isListOf(value.capabilities, isText);

export function isProContext(value: unknown): value is ProBody {
  return (
    isObject(value) &&
    isListOf(value.merchants, isMerchantRef) &&
    isListOf(value.branches, isBranchAccess) &&
    isListOf(value.invitations, isInvitation)
  );
}

const isLocality = (value: unknown) => isRef(value) && typeof (value as Fields).active === "boolean";

/** `GET /v1/localities`: every city, open or not, so B03 can explain one that isn't open. */
export function isLocalityList(value: unknown): value is LocalityListBody {
  return isObject(value) && isListOf(value.items, isLocality);
}

/** `GET /v1/zones`: a city's open zones, each in that city. */
export function isZoneList(value: unknown): value is ZoneListBody {
  return (
    isObject(value) &&
    isText(value.locality_id) &&
    isListOf(value.items, (zone) => isRef(zone) && (zone as Fields).locality_id === value.locality_id)
  );
}

const isCategory = (value: unknown) =>
  isRef(value) && ((value as Fields).parent_id === undefined || isText((value as Fields).parent_id));

/** `GET /v1/categories`: the catalog's open categories, parents before their children. */
export function isCategoryList(value: unknown): value is CategoryListBody {
  return isObject(value) && isListOf(value.items, isCategory);
}

const oneOf =
  (...allowed: readonly string[]) =>
  (value: unknown) =>
    typeof value === "string" && allowed.includes(value);
const isInstant = (value: unknown) => isText(value) && !Number.isNaN(Date.parse(value));
const isOptional = (value: unknown, guard: (one: unknown) => boolean) => value === undefined || guard(value);

const VERIFICATION_ITEMS = [
  "business_name",
  "business_phone",
  "categories",
  "branch_address",
  "branch_zone",
  "branch_hours",
  "branch_photo",
  "identity_document",
  "branch_document",
] as const;

/** A merchant's verification as its owner reads it (M02): the status and what M02 says of it. An
 * activity or item the app doesn't know yet is refused with the answer, never shown as another. */
export function isVerification(value: unknown): value is VerificationBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    oneOf("draft", "submitted", "needs_information", "approved", "restricted", "rejected")(value.status) &&
    isListOf(value.permitted_activities, oneOf("answer_requests", "confirm_daily_prices", "offer_plans")) &&
    isListOf(value.requested_items, oneOf(...VERIFICATION_ITEMS)) &&
    isOptional(value.reason, (reason) => typeof reason === "string") &&
    isOptional(value.submitted_at, isInstant) &&
    isOptional(value.decided_at, isInstant) &&
    isWhole(value.version, 1)
  );
}

const isEligibility = (value: unknown) =>
  isObject(value) &&
  oneOf("not_started", "pending", "eligible", "suspended")(value.status) &&
  isListOf(value.missing, oneOf("settlement_identity", "operational_readiness", "paid_feature"));

const isCheckState = oneOf("to_send", "submitted", "needs_information", "approved", "rejected");

/** `submitBranchCheck`'s answer, and each of `Merchant.branch_checks`: an address's own check, for its
 * owner (M02; docs/plans/stage-4-branch-check.md). */
export function isBranchCheck(value: unknown): value is BranchCheckBody {
  return (
    isObject(value) &&
    isBranchRef(value.branch) &&
    isCheckState(value.state) &&
    isListOf(value.requested_items, oneOf(...VERIFICATION_ITEMS)) &&
    isOptional(value.reason, (reason) => typeof reason === "string") &&
    isOptional(value.submitted_at, isInstant) &&
    isOptional(value.decided_at, isInstant) &&
    isOptional(value.version, (version) => isWhole(version, 1))
  );
}

/** `GET /v1/merchants/{id}`, for its owner (M02, M01 / Dossier incomplet). */
export function isMerchant(value: unknown): value is MerchantBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    isText(value.business_name) &&
    typeof value.business_phone_suffix === "string" &&
    /^[0-9]{2}$/.test(value.business_phone_suffix) &&
    isListOf(value.category_ids, isText) &&
    isListOf(value.branches, isBranchRef) &&
    isVerification(value.verification) &&
    isOptional(value.branch_checks, (checks) => isListOf(checks, isBranchCheck)) &&
    isEligibility(value.campaign_eligibility) &&
    isWhole(value.version, 1) &&
    isInstant(value.created_at)
  );
}

const TIME = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
const isPeriod = (value: unknown) =>
  isObject(value) &&
  oneOf("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")(value.day) &&
  typeof value.opens === "string" &&
  TIME.test(value.opens) &&
  typeof value.closes === "string" &&
  TIME.test(value.closes);

/** What the shop itself told of its product (ADR-092) or of itself (ADR-102): its voice by the recording a save sends back
 * to keep it. */
const isOwnDetails = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isOptional(value.note, isText) &&
  isOptional(value.voice, (voice) => isObject(voice) && isText(voice.recording_id) && isWhole(voice.seconds, 1)) &&
  isOptional(value.photos, (photos) =>
    isListOf(photos, (photo) => isObject(photo) && isText(photo.upload_id) && isPublicPhoto(photo)),
  ) &&
  isOptional(value.taken_off_at, isInstant);

/** What a shop tells the buyers about its product or about itself: its words, how long its voice lasts, its own photos of
 * the product. A photo that can't be drawn is left out (src/api/shopDetails.ts). */
export const isShopDetails = (value: unknown): value is ShopDetailsBody =>
  isObject(value) &&
  isText(value.id) &&
  isOptional(value.note, isText) &&
  isOptional(value.voice, (voice) => isObject(voice) && isWhole(voice.seconds, 1)) &&
  isOptional(value.photos, Array.isArray);

/** `GET /v1/branches/{id}`: the branch's address, hours and photos, for M01 / Dossier incomplet. */
export function isBranch(value: unknown): value is BranchBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    isText(value.merchant_id) &&
    isText(value.name) &&
    isRef(value.locality) &&
    isRef(value.zone) &&
    typeof value.address === "string" &&
    isOptional(value.landmark, (landmark) => typeof landmark === "string") &&
    isListOf(value.hours, isPeriod) &&
    isListOf(value.photos, (photo) => isObject(photo) && isText(photo.id)) &&
    isOptional(value.check_state, isCheckState) &&
    isOptional(value.presentation, isOwnDetails) &&
    isWhole(value.version, 1)
  );
}

/** An HTTP header's name, as RFC 9110 spells a token, and a value without a line break: a ticket's
 * header can't smuggle another header or a second request into the `PUT`. Nor can it name a
 * credential, a cookie or the host: the `PUT` carries none (src/api/uploads.ts). */
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const CREDENTIAL = /^(authorization|cookie|host|proxy-.*)$/i;
const isHeader = (value: unknown) =>
  isObject(value) &&
  typeof value.name === "string" &&
  TOKEN.test(value.name) &&
  !CREDENTIAL.test(value.name) &&
  typeof value.value === "string" &&
  !/[\r\n\0]/.test(value.value);

/** `POST /v1/uploads`: where to put one file. Only an https URL is taken (the contract's pattern),
 * so a file never travels in the clear, and one without a name and password in it; the screens
 * never see it (src/api/uploads.ts). */
export function isTicket(value: unknown): value is TicketBody {
  return (
    isObject(value) &&
    isText(value.upload_id) &&
    typeof value.upload_url === "string" &&
    /^https:\/\/[^/?#@\s]+\/\S*$/.test(value.upload_url) &&
    isListOf(value.headers, isHeader) &&
    isInstant(value.expires_at)
  );
}

const UPLOAD_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;

/** `GET /v1/uploads/{id}`: whether the file is ready, being checked, or refused and why. */
export function isUpload(value: unknown): value is UploadBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    oneOf(
      "verification_document",
      "branch_photo",
      "catalog_photo",
      "offer_photo",
      "product_photo",
      "case_evidence",
    )(value.purpose) &&
    oneOf(...UPLOAD_TYPES)(value.content_type) &&
    oneOf("pending", "processing", "ready", "rejected")(value.status) &&
    isOptional(value.rejection, oneOf("type", "size", "unreadable")) &&
    isInstant(value.created_at) &&
    isOptional(value.ready_at, isInstant)
  );
}

// Slice 6: the catalog and the branch's stock (M07, M11).
const isVariantRef = (value: unknown) => isObject(value) && isText(value.id) && isText(value.label);
const isPackSize = (value: unknown) =>
  isObject(value) &&
  typeof value.value === "number" &&
  value.value > 0 &&
  (value.unit === "g" || value.unit === "kg" || value.unit === "ml" || value.unit === "l");
const isPack = (value: unknown) =>
  isObject(value) &&
  isWhole(value.count, 1) &&
  isOptional(value.container, (container) => typeof container === "string") &&
  isOptional(value.size, isPackSize);
const isSpec = (value: unknown) =>
  isObject(value) && isText(value.key) && typeof value.label === "string" && typeof value.value === "string";
const isPageOf = (value: unknown, item: (one: unknown) => boolean) =>
  isObject(value) && isListOf(value.items, item) && isOptional(value.next_cursor, isText);

/** A variant of the shared catalog (M07): its exact product and pack. */
export function isVariant(value: unknown): value is VariantBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    isText(value.label) &&
    isText(value.product_name) &&
    isText(value.category_id) &&
    isOptional(value.brand, (brand) => typeof brand === "string") &&
    isOptional(value.grade, (grade) => typeof grade === "string") &&
    isPack(value.pack) &&
    isListOf(value.specs, isSpec) &&
    (value.status === "active" || value.status === "merged" || value.status === "archived") &&
    isOptional(value.merged_into, isVariantRef) &&
    isWhole(value.version, 1)
  );
}

/** Every status the contract names (slice 2d adds `needs_information` and `withdrawn`): an answer
 * with one of them is read, never refused, so the merchant's list stays whole once Studio asks. */
const PROPOSAL_STATUSES = ["submitted", "needs_information", "accepted", "matched", "rejected", "withdrawn"];
const isOptionalText = (value: unknown) => value === undefined || typeof value === "string";

/** A product as the shop described it, or as its latest answer corrected it (slice 2d: its model,
 * barcode and the category's attributes, each optional). */
const isProposed = (value: unknown) =>
  isObject(value) &&
  isText(value.product_name) &&
  isText(value.category_id) &&
  isOptionalText(value.brand) &&
  isOptionalText(value.grade) &&
  isOptionalText(value.model) &&
  isOptionalText(value.gtin) &&
  isPack(value.pack) &&
  isListOf(value.specs, isSpec) &&
  isOptional(value.attributes, (attributes) => isListOf(attributes, isAttributeValue));

/** Studio's request for information, or the shop's answer to it. */
const isExchange = (value: unknown) =>
  isObject(value) &&
  oneOf("request", "answer")(value.kind) &&
  typeof value.message === "string" &&
  isOptional(value.corrected, isProposed) &&
  isInstant(value.at);

/** What an approval or a match did at the branch: registered, or not with the first reason. */
const isProposalRegistration = (value: unknown) =>
  isObject(value) &&
  ((value.outcome === "registered" && isText(value.branch_product_id)) ||
    (value.outcome === "not_registered" &&
      oneOf("no_consent", "not_as_described", "condition_not_allowed", "not_authorized")(value.reason)));

/** A proposed product and Studio's decision, as its merchant sees it (M07: track review). */
export function isCatalogProposal(value: unknown): value is ProposalBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    isBranchRef(value.branch) &&
    isProposed(value.proposed) &&
    isListOf(value.photos, (photo) => isObject(photo) && isText(photo.id)) &&
    typeof value.status === "string" &&
    PROPOSAL_STATUSES.includes(value.status) &&
    isOptional(value.variant, isVariantRef) &&
    isOptional(value.reason, (reason) => typeof reason === "string") &&
    isText(value.created_at) &&
    isOptional(value.decided_at, isInstant) &&
    isOptional(value.version, (version) => isWhole(version, 1)) &&
    isOptional(value.condition, isCondition) &&
    isOptional(value.consented_at, isInstant) &&
    isOptional(value.exchanges, (exchanges) => isListOf(exchanges, isExchange)) &&
    isOptional(value.current, isProposed) &&
    isOptional(value.registration, isProposalRegistration)
  );
}

/** `GET /v1/merchants/{id}/catalog-proposals`. */
export const isCatalogProposalPage = (value: unknown): value is ProposalPageBody => isPageOf(value, isCatalogProposal);

/** Part 4d: every status the contract names for a buyer's suggestion. */
export const SUGGESTION_STATUSES = ["submitted", "needs_information", "resolved", "rejected"] as const;

/** A product as the buyer described it, or as their latest answer corrected it. */
const isSuggested = (value: unknown) =>
  isObject(value) &&
  isText(value.product_name) &&
  isOptional(value.category_id, isText) &&
  isOptionalText(value.brand) &&
  isOptionalText(value.details) &&
  isOptional(value.attributes, (attributes) => isListOf(attributes, isAttributeValue));

/** Studio's request for information about a suggestion, or the buyer's answer to it. */
const isSuggestionExchange = (value: unknown) =>
  isObject(value) &&
  oneOf("request", "answer")(value.kind) &&
  typeof value.message === "string" &&
  isOptional(value.corrected, isSuggested) &&
  isInstant(value.at);

/** A buyer's suggestion of a missing product (B06, B08; cat §6.3): its entry once resolved, as the
 * catalog shows it; Studio's reason once rejected. */
export function isCatalogSuggestion(value: unknown): value is SuggestionBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    isSuggested(value.suggested) &&
    isOptional(value.current, isSuggested) &&
    isOptional(value.feature, isText) &&
    typeof value.status === "string" &&
    (SUGGESTION_STATUSES as readonly string[]).includes(value.status) &&
    isListOf(value.exchanges, isSuggestionExchange) &&
    isOptional(value.entry, isCatalogEntry) &&
    isOptional(value.reason, (reason) => typeof reason === "string") &&
    isWhole(value.version, 1) &&
    isInstant(value.created_at) &&
    isOptional(value.decided_at, isInstant)
  );
}

/** `GET /v1/me/catalog-suggestions`. */
export const isCatalogSuggestionPage = (value: unknown): value is SuggestionPageBody =>
  isPageOf(value, isCatalogSuggestion);

/** A branch's counts for one variant: on hand is free, reserved and pooled together (spec §9), less the
 * units reservations hold that a count or a discrepancy didn't find (`uncovered`, the api lane's slice
 * 5 part 2: on hand + uncovered = free + reserved + pooled, free stock zero while any is uncovered). */
const isCounts = (value: unknown) =>
  isObject(value) &&
  isWhole(value.on_hand, 0) &&
  isWhole(value.free, 0) &&
  isWhole(value.reserved, 0) &&
  isWhole(value.pooled, 0) &&
  isOptional(value.uncovered, (uncovered) => isWhole(uncovered, 0)) &&
  (value.on_hand as number) + ((value.uncovered as number | undefined) ?? 0) ===
    (value.free as number) + (value.reserved as number) + (value.pooled as number) &&
  // No free stock while any reserved unit is missing: M11 never shows both at once.
  (((value.uncovered as number | undefined) ?? 0) === 0 || value.free === 0);

/** One variant's stock at a branch (M11), in one condition (ADR-052). */
export const isStockLine = (value: unknown): value is StockLineBody =>
  isObject(value) &&
  isVariantRef(value.variant) &&
  oneOf("new", "used")(value.condition) &&
  isCounts(value.counts) &&
  isWhole(value.version, 1) &&
  isText(value.updated_at);

/** `GET /v1/branches/{id}/stock`. */
export const isStockPage = (value: unknown): value is StockPageBody => isPageOf(value, isStockLine);

/** Stage 1's reasons, then a reservation's hold and its release (the api lane's slice 5: they move
 * units between free and reserved, none on hand), and its handover at the counter (its slice 6: the
 * reserved units leave the shelf with their buyer, recorded by the branch's person who confirmed it). */
const MOVEMENT_REASONS = [
  "received",
  "shelf_sale",
  "count",
  "discrepancy",
  "merge_out",
  "merge_in",
  "reserve",
  "release",
  "handover",
  // A Plan d'offre's units (Stage 6): set aside when it's published, each to its buyer's reservation once it succeeds,
  // what's left back when it ends.
  "pool",
  "allot",
  "unpool",
];
const MOVEMENT_SOURCES = ["branch", "studio", "reservation", "campaign"];

/** One movement of a branch's ledger, never edited (T22). */
export function isStockMovement(value: unknown): value is MovementBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    isText(value.branch_id) &&
    isVariantRef(value.variant) &&
    oneOf("new", "used")(value.condition) &&
    typeof value.reason === "string" &&
    MOVEMENT_REASONS.includes(value.reason) &&
    Number.isInteger(value.on_hand_delta) &&
    Number.isInteger(value.free_delta) &&
    Number.isInteger(value.reserved_delta) &&
    Number.isInteger(value.pooled_delta) &&
    isOptional(value.uncovered_delta, (delta) => Number.isInteger(delta)) &&
    isCounts(value.counts_after) &&
    isWhole(value.version_after, 1) &&
    isOptional(value.note, (note) => typeof note === "string") &&
    isObject(value.recorded_by) &&
    typeof value.recorded_by.source === "string" &&
    MOVEMENT_SOURCES.includes(value.recorded_by.source) &&
    isOptional(value.recorded_by.display_name, (name) => typeof name === "string") &&
    isOptional(value.campaign_id, isText) &&
    isText(value.recorded_at)
  );
}

/** `GET /v1/branches/{id}/stock-movements`. */
export const isStockMovementPage = (value: unknown): value is MovementPageBody => isPageOf(value, isStockMovement);

const STANDINGS = ["verified", "restricted", "closed"];

/** A branch's public photo (`StorefrontPhoto`), which B31 draws. */
export const isPublicPhoto = (value: unknown) =>
  isObject(value) && typeof value.url === "string" && value.url.startsWith("https://");

/** The public projection of a branch (`PublicStorefront`, T9), as M20's preview and B31 read it. Its
 * photos are only checked to be a list: B31 leaves out one it can't draw, and the preview shows none. */
const isPublicFront = (front: unknown) =>
  isObject(front) &&
  isText(front.public_id) &&
  isText(front.business_name) &&
  isText(front.name) &&
  isRef(front.locality) &&
  isRef(front.zone) &&
  typeof front.address === "string" &&
  isOptional(front.landmark, (landmark) => typeof landmark === "string") &&
  isListOf(front.hours, isPeriod) &&
  Array.isArray(front.photos) &&
  isListOf(front.category_ids, isText) &&
  isOptional(front.categories, (list) => isListOf(list, isRef)) &&
  typeof front.standing === "string" &&
  STANDINGS.includes(front.standing);

/** `GET /v1/branches/{id}/storefront-preview` (M20 / Aperçu public): the server's public projection
 * of the branch, which the screen shows field by field (src/api/storefront.ts `ownPreview`). */
export const isStorefrontPreview = (value: unknown): value is PreviewBody =>
  isObject(value) &&
  typeof value.published === "boolean" &&
  isInstant(value.server_time) &&
  isPublicFront(value.storefront);

/** A shop's price of the day: the amount, when it was confirmed and its last instant (T2, T4). */
const isShopPrice = (value: unknown): value is ShopPriceBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.amount_xof, 1) &&
  isInstant(value.confirmed_at) &&
  isInstant(value.expires_at);

/** A shop's photo beside its name: whatever isn't an address to draw is no photo (src/api/shops.ts `photoUrl`), and never
 * takes the shop away. */
const isPhotoOrNot = (value: unknown) => value === undefined || isObject(value);

/** `GET /v1/branches/{id}/audience` (M24): counts only. */
export const isShopAudience = (value: unknown): value is ShopAudienceBody =>
  isObject(value) &&
  isWhole(value.followers, 0) &&
  isWhole(value.new_followers, 0) &&
  isWhole(value.visits, 0) &&
  isWhole(value.product_views, 0) &&
  isInstant(value.since) &&
  isInstant(value.server_time);

/** `GET /v1/storefronts/{public_id}` (B31): the branch's public projection, what it sells, its plans (`shopOf` reads
 * each) and the merchant's other published branches. */
export const isPublicStorefront = (value: unknown): value is StorefrontBody =>
  isObject(value) &&
  isPublicFront(value.storefront) &&
  isOptional(value.products, (list) =>
    isListOf(list, (one) => isObject(one) && isVariantSummary(one.variant) && isOptional(one.price, isShopPrice)),
  ) &&
  isOptional(value.product_count, (count) => isWhole(count, 0)) &&
  (value.campaigns === undefined || Array.isArray(value.campaigns)) &&
  isListOf(
    value.other_branches,
    (one) =>
      isObject(one) &&
      isText(one.public_id) &&
      isText(one.name) &&
      isRef(one.zone) &&
      typeof one.standing === "string" &&
      STANDINGS.includes(one.standing),
  ) &&
  isInstant(value.server_time);

/** A shop in « Les boutiques » (ADR-100): its public card. */
export const isShopCard = (value: unknown): value is StorefrontPageBody["items"][number] =>
  isObject(value) &&
  isText(value.public_id) &&
  isText(value.name) &&
  isRef(value.zone) &&
  typeof value.standing === "string" &&
  STANDINGS.includes(value.standing) &&
  isListOf(value.categories, isRef) &&
  isPhotoOrNot(value.photo);

/** `GET /v1/storefronts`: each shop is read on its own (`isShopCard`), so that one this version can't read is left out and
 * the others stay. */
export const isStorefrontPage = (value: unknown): value is StorefrontPageBody =>
  isPageOf(value, isObject) && isObject(value) && isInstant(value.server_time);

/** What changed at a shop followed: a price put down, below what it was; a product added or back, with its price if it has
 * one; or a Plan d'offre. */
export const isShopNews = (value: unknown): value is ShopNewsPageBody["items"][number] =>
  isObject(value) &&
  isText(value.id) &&
  isInstant(value.at) &&
  isOptional(value.more, (more) => isWhole(more, 1)) &&
  isObject(value.shop) &&
  isText(value.shop.public_id) &&
  isText(value.shop.name) &&
  isRef(value.shop.zone) &&
  (value.type === "new_plan"
    ? isCampaignCard(value.campaign)
    : isVariantSummary(value.variant) &&
      (value.type === "price_drop"
        ? isShopPrice(value.price) && isWhole(value.before_xof, value.price.amount_xof + 1)
        : oneOf("new_product", "back_in_stock")(value.type) &&
          typeof value.available === "boolean" &&
          isOptional(value.price, isShopPrice)));

/** `GET /v1/me/shop-news`: each is read on its own (`isShopNews`), so that a kind of news a later server tells takes none of
 * the others away. */
export const isShopNewsPage = (value: unknown): value is ShopNewsPageBody =>
  isPageOf(value, isObject) && isObject(value) && isInstant(value.server_time);

const GRANT_STATUSES = ["invited", "active", "revoked", "expired"];
const isMember = (value: unknown) =>
  isObject(value) &&
  (value.display_name === undefined || typeof value.display_name === "string") &&
  typeof value.phone_suffix === "string" &&
  /^[0-9]{2}$/.test(value.phone_suffix);

/** A staff grant as the owner reads it (M21): one branch, or none for the owner's own grant. */
export function isStaffGrant(value: unknown): value is StaffGrantBody {
  return (
    isObject(value) &&
    isText(value.id) &&
    isText(value.merchant_id) &&
    isOptional(value.branch, isBranchRef) &&
    isText(value.role) &&
    isListOf(value.capabilities, isText) &&
    oneOf(...GRANT_STATUSES)(value.status) &&
    isMember(value.member) &&
    isInstant(value.invited_at) &&
    isOptional(value.accepted_at, isInstant) &&
    isOptional(value.expires_at, isInstant) &&
    isOptional(value.revoked_at, isInstant)
  );
}

/** `GET /v1/merchants/{id}/staff-grants`: the merchant's grants, active and invited first. */
export function isStaffGrantList(value: unknown): value is StaffGrantListBody {
  return isObject(value) && isListOf(value.items, isStaffGrant);
}

// Slice 3a: catalog v2 and Mes produits (M07; cat §2, §5; T64, T65, T71).
const ATTRIBUTE_KEY = /^[a-z][a-z0-9_]{0,39}$/;
/** An attribute's value as its type has it (the contract's): a choice's key, a finite number, a
 * yes or no; anything else is refused, never kept (slice 3b keeps a proposal's values). */
const isTypedValue = (type: unknown, value: unknown) =>
  type === "choice"
    ? typeof value === "string" && ATTRIBUTE_KEY.test(value)
    : type === "number"
      ? typeof value === "number" && Number.isFinite(value)
      : type === "boolean" && typeof value === "boolean";
const isAttributeValue = (value: unknown) =>
  isObject(value) &&
  oneOf("choice", "number", "boolean")(value.type) &&
  isText(value.key) &&
  typeof value.label === "string" &&
  typeof value.display === "string" &&
  typeof value.on_card === "boolean" &&
  isTypedValue(value.type, value.value);
const isImageSize = (value: unknown) =>
  isObject(value) && isWhole(value.width, 1) && typeof value.url === "string" && value.url.startsWith("https://");
/** A Studio-approved photograph (T71): exact or representative, at least one size, its own shape if it's said. */
const isCatalogImage = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  oneOf("exact", "representative")(value.kind) &&
  typeof value.alt_text === "string" &&
  isOptional(value.width, (width) => isWhole(width, 1)) &&
  isOptional(value.height, (height) => isWhole(height, 1)) &&
  Array.isArray(value.sizes) &&
  value.sizes.length > 0 &&
  isListOf(value.sizes, isImageSize);
const CONDITIONS = ["new", "used"];
const isCondition = (value: unknown) => typeof value === "string" && CONDITIONS.includes(value);

/** All the photos of a product, on what's read about it alone: the main one first. */
const areCatalogImages = (value: unknown) => isOptional(value, (images) => isListOf(images, isCatalogImage));

/** A variant as a card shows it: its identity, its pack and its distinguishing attributes. */
const isVariantSummary = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isText(value.title) &&
  isListOf(value.attributes, isAttributeValue) &&
  isOptional(value.image, isCatalogImage) &&
  isOptional(value.brand, (brand) => typeof brand === "string") &&
  isOptional(value.model, (model) => typeof model === "string") &&
  typeof value.generic === "boolean" &&
  isPack(value.pack);

/** A published family or variant (`searchCatalog`, `getCatalogEntry`): a variant with the
 * conditions a branch may register it in, a family with its variants when read alone. */
export function isCatalogEntry(value: unknown): value is CatalogEntryBody {
  if (!isObject(value) || !oneOf("published", "archived")(value.status) || !isWhole(value.version, 1)) return false;
  if (!isText(value.category_id) || !areCatalogImages(value.images)) return false;
  if (value.kind === "variant")
    return (
      isVariantSummary(value) &&
      isObject(value.family) &&
      isText(value.family.id) &&
      Array.isArray(value.conditions) &&
      value.conditions.length > 0 &&
      isListOf(value.conditions, isCondition)
    );
  return (
    value.kind === "family" &&
    isText(value.id) &&
    isText(value.title) &&
    isListOf(value.attributes, isAttributeValue) &&
    isListOf(value.required_attribute_keys, isText) &&
    isOptional(value.image, isCatalogImage) &&
    isOptional(value.variants, (variants) => isListOf(variants, isVariantSummary))
  );
}

// Stage 2A, slice 3 (B05; ai §4, §5.1, §12.2, §13.1; T8, T67): the buyer's Trouve-moi ça session.
// The guard checks its shape and the contract's words for each enum; what the buyer's mode may draw
// is checked again where it's drawn (src/requests/guided.ts `stepOf`), so a component, a question key
// or an id the session can't back is drawn as the manual form, never as text (T67).
const GUIDANCE_STATUSES = [
  "created",
  "understanding",
  "awaiting_clarification",
  "ready_for_review",
  "retrieving_matches",
  "completed",
  "discarded",
  "expired",
  "failed",
];
const GUIDANCE_COMPONENTS = [
  "describe",
  "choose_category",
  "choose_product",
  "choose_value",
  "enter_value",
  "confirm_values",
  "explain",
  "review",
  "no_match",
  "manual",
];
const GUIDANCE_QUESTIONS = [
  "describe_need",
  "choose_category",
  "choose_product",
  "choose_attribute",
  "enter_attribute",
  "choose_condition",
  "enter_quantity",
  "confirm_values",
  "review_request",
  "describe_product",
  "choose_brand",
  "choose_grade",
  "choose_size",
  "review_selection",
  "describe_offer",
  "choose_registration",
  "explain_requirement",
  "review_offer",
  "no_match",
  "manual_form",
  "describe_terms",
];
const GUIDANCE_REASONS = [
  "ambiguous_term",
  "conflicting_values",
  "negation",
  "unknown_specification",
  "unclear_speech",
  "required_missing",
  "model_invalid",
];
const isKey = (value: unknown) => typeof value === "string" && ATTRIBUTE_KEY.test(value);
const isIdList = (value: unknown) => Array.isArray(value) && value.length > 0 && isListOf(value, isText);
const isGuidanceStep = (value: unknown) =>
  isObject(value) &&
  oneOf(...GUIDANCE_COMPONENTS)(value.component) &&
  oneOf(...GUIDANCE_QUESTIONS)(value.question) &&
  isOptional(value.reason, oneOf(...GUIDANCE_REASONS)) &&
  isOptional(value.attribute_key, isKey) &&
  isOptional(value.option_values, (values) => Array.isArray(values) && isListOf(values, isKey)) &&
  isOptional(value.category_ids, isIdList) &&
  isOptional(value.entry_ids, isIdList) &&
  isOptional(value.registration_ids, isIdList) &&
  typeof value.skippable === "boolean";
/** A value with where it came from (ai §5.1): its own field checked by `field`. */
const isSourced = (value: unknown, field: (fields: Fields) => boolean) =>
  isObject(value) &&
  oneOf("explicit", "confirmed", "default", "inferred")(value.source) &&
  typeof value.confirmation_required === "boolean" &&
  field(value);
const isGuidanceTerms = (value: unknown) =>
  isObject(value) &&
  isOptional(value.category, (one) => isSourced(one, (fields) => isCategory(fields.category))) &&
  isOptional(value.product, (one) => isSourced(one, (fields) => isCatalogEntry(fields.entry))) &&
  isListOf(value.requirements, (one) =>
    isSourced(one, (fields) => isAttributeValue(fields.value) && oneOf("required", "preferred")(fields.importance)),
  ) &&
  isListOf(value.unknown_keys, isKey) &&
  isOptional(value.condition, (one) => isSourced(one, (fields) => oneOf("new", "used", "either")(fields.value))) &&
  isOptional(value.quantity, (one) =>
    isSourced(one, (fields) => isWhole(fields.value, 1) && (fields.value as number) <= 1000),
  ) &&
  isOptional(value.max_total_xof, (one) => isSourced(one, (fields) => isWhole(fields.value, 1)));

const isSelectionFilters = (value: unknown) =>
  isObject(value) &&
  isOptional(value.category, (one) => isSourced(one, (fields) => isCategory(fields.category))) &&
  isOptional(value.brand, (one) => isSourced(one, (fields) => isText(fields.value))) &&
  isListOf(value.attributes, (one) => isSourced(one, (fields) => isAttributeValue(fields.value))) &&
  isListOf(value.unknown_keys, isKey) &&
  isOptional(value.condition, (one) => isSourced(one, (fields) => oneOf("new", "used")(fields.value)));

/** `createIntentGuidance`, `getIntentGuidance`, a message, a tap or a discard: the buyer's own
 * session, in Trouve-moi ça's mode alone (T66), with its budget only here (T8). */
export const isIntentGuidance = (value: unknown): value is IntentGuidanceBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  value.mode === "individual_search" &&
  oneOf(...GUIDANCE_STATUSES)(value.status) &&
  isGuidanceStep(value.step) &&
  typeof value.voice_available === "boolean" &&
  isWhole(value.messages_left, 0) &&
  (value.messages_left as number) <= 30 &&
  isInstant(value.created_at) &&
  isInstant(value.expires_at) &&
  isInstant(value.server_time) &&
  isGuidanceTerms(value.terms) &&
  isListOf(value.candidates, (one) => isObject(one) && isCatalogEntry(one.entry) && isWhole(one.registrations, 0)) &&
  isListOf(value.extra_zones, isRef);

/** `createProductSelectionGuidance`, a read, a message, a tap or a discard: a shop's Mes produits
 * search, in its own mode alone (T66), bound to one branch (T20); its filters and candidates name no
 * buyer, budget or price. */
export const isProductSelectionGuidance = (value: unknown): value is ProductSelectionGuidanceBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  value.mode === "merchant_product_selection" &&
  oneOf(...GUIDANCE_STATUSES)(value.status) &&
  isGuidanceStep(value.step) &&
  typeof value.voice_available === "boolean" &&
  isWhole(value.messages_left, 0) &&
  (value.messages_left as number) <= 30 &&
  isInstant(value.created_at) &&
  isInstant(value.expires_at) &&
  isInstant(value.server_time) &&
  isBranchRef(value.branch) &&
  isSelectionFilters(value.filters) &&
  isListOf(
    value.candidates,
    (one) => isObject(one) && isCatalogEntry(one.entry) && typeof one.registered === "boolean",
  );

const isOfferDraft = (value: unknown) =>
  isObject(value) &&
  isOptional(value.registration_id, (one) => isSourced(one, (fields) => isText(fields.value))) &&
  isOptional(value.unit_price_xof, (one) => isSourced(one, (fields) => isWhole(fields.value, 1))) &&
  isOptional(value.warranty_months, (one) =>
    isSourced(one, (fields) => isWhole(fields.value, 0) && (fields.value as number) <= 60),
  ) &&
  isOptional(value.valid_until, (one) => isSourced(one, (fields) => isInstant(fields.value)));

/** `createOfferGuidance`, a read, a message, an answer or a discard: a shop's session on one lead, in
 * the private offer's mode alone (T66), bound to one branch and one lead (T20); its draft names no
 * buyer, budget, note or fee (T8, T67). */
export const isOfferGuidance = (value: unknown): value is OfferGuidanceBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  value.mode === "merchant_private_offer" &&
  oneOf(...GUIDANCE_STATUSES)(value.status) &&
  isGuidanceStep(value.step) &&
  typeof value.voice_available === "boolean" &&
  isWhole(value.messages_left, 0) &&
  (value.messages_left as number) <= 30 &&
  isInstant(value.created_at) &&
  isInstant(value.expires_at) &&
  isInstant(value.server_time) &&
  isBranchRef(value.branch) &&
  isText(value.intent_id) &&
  isWhole(value.intent_revision, 1) &&
  isOfferDraft(value.draft);

const isPlanDay = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value);
/** What a shop's sentence says of its plan: each field on its own, none of them due (ai §10.1). */
const isTermsHeard = (value: unknown) =>
  isObject(value) &&
  isOptional(value.places, (one) => isWhole(one, 0)) &&
  isOptional(value.minimum, (one) => isWhole(one, 0)) &&
  isOptional(value.warranty_months, (one) => isWhole(one, 0)) &&
  isOptional(
    value.tiers,
    (tiers) =>
      Array.isArray(tiers) &&
      tiers.length > 0 &&
      isListOf(tiers, (one) => isObject(one) && isWhole(one.from, 0) && isWhole(one.unit_xof, 0)),
  ) &&
  isOptional(value.upfront, oneOf("deposit", "full")) &&
  isOptional(value.deposit_xof, (one) => isWhole(one, 0)) &&
  isOptional(value.closes_on, isPlanDay) &&
  isOptional(value.closes_time, (one) => typeof one === "string" && /^\d{2}:\d{2}$/u.test(one)) &&
  isOptional(value.pickup_from, isPlanDay) &&
  isOptional(value.pickup_until, isPlanDay);

/** `createCampaignGuidance`, a read, a message or a discard: a shop's session on one plan's terms, in that mode alone
 * (T66), bound to one branch (T20). */
export const isCampaignGuidance = (value: unknown): value is CampaignGuidanceBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  value.mode === "merchant_offering_plan_creation" &&
  oneOf(...GUIDANCE_STATUSES)(value.status) &&
  isGuidanceStep(value.step) &&
  isWhole(value.messages_left, 0) &&
  isInstant(value.expires_at) &&
  isInstant(value.server_time) &&
  isBranchRef(value.branch) &&
  isTermsHeard(value.heard) &&
  isListOf(value.unsure, isText);

/** `GET /v1/catalog/entries`, with how many entries match (F05's "Page 1 sur 2"). */
export const isCatalogEntryPage = (value: unknown): value is CatalogEntryPageBody =>
  isPageOf(value, isCatalogEntry) && isWhole((value as Fields).total, 0);

/** A branch's registration of a variant in one condition (cat §5.1). */
export const isBranchProduct = (value: unknown): value is BranchProductBody =>
  isObject(value) &&
  isText(value.id) &&
  isBranchRef(value.branch) &&
  isVariantSummary(value.variant) &&
  oneOf("published", "archived")(value.variant_status) &&
  isCondition(value.condition) &&
  oneOf("active", "paused", "removed")(value.state) &&
  oneOf("unknown", "available", "unavailable")(value.availability) &&
  isInstant(value.confirmed_at) &&
  isWhole(value.version, 1) &&
  isInstant(value.registered_at) &&
  isInstant(value.updated_at);

/** Why buyers don't see a price, and why they see none of the branch's (M07, M08; T2). */
const NOT_CURRENT = ["product_unavailable", "never_priced", "expired", "unavailable", "withdrawn", "no_free_unit"];
const HIDDEN = ["prices_off", "not_permitted", "branch_suspended", "zone_closed", "branch_not_published"];

/** What the shop last said of a price comes whole or not at all: availability, amount, times (T2, T4); one that counts
 * was said in stock, and nothing stands against it. `unlisted`: that of a product the branch no longer sells, which
 * doesn't count and gives no reason. */
const isPriceSaid = (value: Fields, unlisted = false) => {
  if (!isWhole(value.version, 0) || typeof value.current !== "boolean") return false;
  const said = [value.availability, value.amount_xof, value.confirmed_at, value.expires_at];
  const never = said.every((one) => one === undefined);
  return (
    (never ||
      (oneOf("in_stock", "unavailable")(value.availability) &&
        isWhole(value.amount_xof, 1) &&
        isInstant(value.confirmed_at) &&
        isInstant(value.expires_at))) &&
    (value.current
      ? !unlisted && value.availability === "in_stock" && value.not_current_reason === undefined
      : oneOf(...NOT_CURRENT)(value.not_current_reason) || (unlisted && value.not_current_reason === undefined)) &&
    isOptional(
      value.withdrawal,
      (one) =>
        !never && isObject(one) && oneOf("different_amount", "unavailable")(one.reason) && isInstant(one.withdrawn_at),
    )
  );
};
/** How many the branch has, once counted. */
const isProductStock = (value: unknown) => isObject(value) && isCounts(value.counts) && isWhole(value.version, 1);

/** A line of Mes produits (ADR-090): the registration, with its price for whoever may give one, and its count. */
const isListedProduct = (value: unknown) =>
  isBranchProduct(value) &&
  isOptional((value as Fields).price, (price) => isObject(price) && isPriceSaid(price)) &&
  isOptional((value as Fields).stock, isProductStock);

/** `GET /v1/branches/{id}/products`. */
export const isBranchListedProductPage = (value: unknown): value is BranchListedProductPageBody =>
  isPageOf(value, isListedProduct) &&
  isOptional((value as Fields).prices_hidden_reason, oneOf(...HIDDEN)) &&
  isOptional((value as Fields).server_time, isInstant);

/** `getShopRecordingUpload`: where the branch's recording stands, as an upload's (isUpload). */
export const isShopRecordingUpload = (value: unknown): value is ShopRecordingUploadBody =>
  isObject(value) &&
  isText(value.id) &&
  oneOf("pending", "processing", "ready", "rejected")(value.status) &&
  isOptional(value.rejection, oneOf("type", "size", "length"));

/** A product in one condition, at the branch (ADR-090): never a price beside the reason there's none. */
const isProductLine = (value: unknown) => {
  if (!isObject(value) || !isCondition(value.condition)) return false;
  const unlisted = value.registration === undefined;
  return (
    isOptional(
      value.registration,
      (one) =>
        isObject(one) &&
        isText(one.id) &&
        isWhole(one.version, 1) &&
        oneOf("active", "paused")(one.state) &&
        oneOf("unknown", "available", "unavailable")(one.availability),
    ) &&
    isOptional(value.price, (price) => isObject(price) && isPriceSaid(price, unlisted)) &&
    isOptional(value.stock, isProductStock) &&
    isOptional(value.no_price_reason, oneOf("used", "not_exact", "stopped")) &&
    isOptional(value.details, isOwnDetails) &&
    (value.price === undefined || value.no_price_reason === undefined)
  );
};
/** `GET /v1/branches/{id}/products/{variant_id}`: each condition once. */
export const isBranchProductSheet = (value: unknown): value is BranchProductSheetBody =>
  isObject(value) &&
  isBranchRef(value.branch) &&
  isCatalogEntry(value.variant) &&
  value.variant.kind === "variant" &&
  isListOf(value.lines, isProductLine) &&
  new Set((value.lines as Fields[]).map((line) => line.condition)).size === (value.lines as Fields[]).length &&
  isOptional(value.prices_hidden_reason, oneOf(...HIDDEN)) &&
  isInstant(value.server_time);

/** `POST /v1/branches/{id}/product-saves`: the product as Mes produits lists it now. */
export const isBranchProductSaved = (value: unknown): value is BranchProductSavedBody =>
  isObject(value) &&
  isListedProduct(value.product) &&
  isOptional(value.prices_hidden_reason, oneOf(...HIDDEN)) &&
  isInstant(value.server_time);

const REJECTIONS = ["not_published", "archived", "family", "condition_not_allowed", "version_conflict", "removed"];
const isResult = (value: unknown) => {
  if (!isObject(value)) return false;
  switch (value.outcome) {
    case "registered":
      return isText(value.variant_id) && isCondition(value.condition) && isBranchProduct(value.registration);
    case "changed":
      return isText(value.registration_id) && isBranchProduct(value.registration);
    case "unchanged":
      return isBranchProduct(value.registration);
    case "rejected":
      return typeof value.reason === "string" && REJECTIONS.includes(value.reason);
    default:
      return false;
  }
};

/** A batch's results, in the order sent (cat §12.1): `registerBranchProducts`, `updateBranchProducts`. */
export const isBranchProductBatch = (value: unknown): value is BranchProductBatchBody =>
  isObject(value) &&
  isText(value.id) &&
  isBranchRef(value.branch) &&
  isListOf(value.results, isResult) &&
  isInstant(value.server_time);

// Slice 4b: the composer (B06; ai §5.2; cat §3.1; T14).
const isChoiceOption = (value: unknown) => isObject(value) && isText(value.value) && isText(value.label);
const isSchemaAttribute = (value: unknown) => {
  if (!isObject(value) || !isText(value.key) || !isText(value.label)) return false;
  if (typeof value.required !== "boolean" || typeof value.on_card !== "boolean") return false;
  switch (value.type) {
    case "choice":
      return value.comparison === "equal" && isListOf(value.choices, isChoiceOption);
    case "number":
      return (
        oneOf("equal", "at_least", "at_most")(value.comparison) &&
        isOptional(value.unit, (unit) => typeof unit === "string")
      );
    case "boolean":
      return value.comparison === "equal";
    default:
      return false;
  }
};

/** `GET /v1/categories/{id}/schema`: the attributes a request may ask for, in the forms' order. */
export const isCategorySchema = (value: unknown): value is CategorySchemaBody =>
  isObject(value) &&
  isText(value.category_id) &&
  isWhole(value.version, 1) &&
  isListOf(value.attributes, isSchemaAttribute);

/** `GET /v1/me/uploads/{id}`: the buyer's own photo, ready, being checked, or refused and why; it
 * never carries a read URL (T14). */
export const isBuyerUpload = (value: unknown): value is BuyerUploadBody =>
  isObject(value) &&
  isText(value.id) &&
  oneOf("request_photo", "case_evidence")(value.purpose) &&
  oneOf("image/jpeg", "image/png")(value.content_type) &&
  oneOf("pending", "processing", "ready", "rejected")(value.status) &&
  isOptional(value.rejection, oneOf("type", "size", "unreadable")) &&
  isInstant(value.created_at) &&
  isOptional(value.ready_at, isInstant);

// Stage 2, part 4c: Trouve-moi ça's requests (B07, B08).

/** `POST /v1/intent-previews`: how many branches the draft would reach now, naming none (T65, T73), with the
 * server's time; and, when no shop has the product, the category whose shops could be asked instead (ADR-094). */
export const isIntentPreview = (value: unknown): value is IntentPreviewBody =>
  isObject(value) &&
  isWhole(value.eligible_branches, 0) &&
  isOptional(value.category, (one) => isRef(one) && isWhole((one as Fields).eligible_branches, 1)) &&
  isInstant(value.server_time);

const INTENT_STATES = ["active", "reserved", "closed", "expired", "fulfilled", "removed"];
const isIntentState = (value: unknown) => typeof value === "string" && INTENT_STATES.includes(value);

/** A requirement as the request shows it: its label and value as the catalog writes them. */
const isRequirement = (value: unknown) => {
  if (
    !isObject(value) ||
    !isText(value.key) ||
    typeof value.label !== "string" ||
    typeof value.display !== "string" ||
    !oneOf("required", "preferred")(value.importance) ||
    !oneOf("explicit", "confirmed", "default")(value.source)
  )
    return false;
  switch (value.type) {
    case "choice":
      return typeof value.value === "string";
    case "number":
      return (
        typeof value.value === "number" &&
        Number.isFinite(value.value) &&
        oneOf("equal", "at_least", "at_most")(value.comparison)
      );
    case "boolean":
      return typeof value.value === "boolean";
    default:
      return false;
  }
};

/** The request's product as snapshotted (T64): its entry, the version, its title and photo; or, `wanted`, the buyer's own
 * words alone, for a product the catalog doesn't know (ADR-094). */
const isIntentProduct = (value: unknown) =>
  isObject(value) &&
  (value.kind === "wanted"
    ? value.entry_id === undefined && value.version === undefined
    : oneOf("family", "variant")(value.kind) && isText(value.entry_id) && isWhole(value.version, 1)) &&
  isText(value.title) &&
  isOptional(value.brand, (brand) => typeof brand === "string") &&
  isOptional(value.image, isCatalogImage) &&
  typeof value.archived === "boolean";

/** A private photo through its short-lived URL (T14): read, never kept. */
const isPrivatePhoto = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.url === "string" &&
  value.url.startsWith("https://") &&
  isOptional(value.small_url, (small) => typeof small === "string" && small.startsWith("https://")) &&
  isInstant(value.url_expires_at);

/** A request's short reference as the server draws it (FQ48): two groups of four capitals and
 * digits a person can read out, without 0, O, 1 or I. A label only: nothing is opened by it (T7). */
const isRequestReference = (value: unknown) =>
  typeof value === "string" && /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(value);

/** `GET /v1/intents/{id}` and `POST /v1/intents` (B07, B08): the buyer's own request, with its
 * private budget (T8). */
export const isIntent = (value: unknown): value is IntentBody =>
  isObject(value) &&
  isText(value.id) &&
  isRequestReference(value.reference) &&
  isIntentState(value.state) &&
  isWhole(value.revision, 1) &&
  isIntentProduct(value.product) &&
  isListOf(value.requirements, isRequirement) &&
  oneOf("new", "used", "either")(value.condition) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.max_total_xof, 0) &&
  isListOf(value.zones, isRef) &&
  typeof value.description === "string" &&
  typeof value.accepts_alternatives === "boolean" &&
  oneOf("required", "preferred", "not_needed")(value.warranty) &&
  isListOf(value.photos, isPrivatePhoto) &&
  isWhole(value.eligible_branches, 0) &&
  isWhole(value.offers_received, 0) &&
  isWhole(value.version, 1) &&
  isInstant(value.expires_at) &&
  isInstant(value.created_at) &&
  isInstant(value.updated_at) &&
  isInstant(value.server_time) &&
  isOptional(value.category, isRef);

/** `PATCH /v1/intents/{id}` (B08, part 4e): the request after an edit, whether it made a new
 * revision, and the offers it names to reconfirm or withdrawn (FQ69). */
export const isIntentRevision = (value: unknown): value is IntentRevisionBody =>
  isObject(value) &&
  isIntent(value.intent) &&
  typeof value.material === "boolean" &&
  isListOf(value.reconfirm_offer_ids, isText) &&
  isListOf(value.withdrawn_offer_ids, isText) &&
  isInstant(value.server_time);

/** What's new on a request since its pages were last in front of its buyer (B08 / Nouvelle offre): each
 * part there only when it holds something, its branch only when one sent it all. */
const isIntentNews = (value: unknown) =>
  isObject(value) &&
  isOptional(
    value.offers,
    (offers) =>
      isObject(offers) &&
      isWhole(offers.count, 1) &&
      isWhole(offers.revised, 0) &&
      isOptional(offers.branch, isBranchRef),
  ) &&
  isOptional(
    value.messages,
    (messages) => isObject(messages) && isWhole(messages.count, 1) && isOptional(messages.branch, isBranchRef),
  );

/** `POST /v1/intents/{id}/seen`: what's still new once the marks are kept. */
export const isSeenMarked = (value: unknown): value is SeenMarkedBody =>
  isObject(value) && isOptional(value.news, isIntentNews) && isInstant(value.server_time);

/** A request in the buyer's list (B08), without its budget or photos. */
const isIntentSummary = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isRequestReference(value.reference) &&
  isIntentState(value.state) &&
  isText(value.title) &&
  isOptional(value.image, isCatalogImage) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.offers_received, 0) &&
  isOptional(value.news, isIntentNews) &&
  isInstant(value.expires_at) &&
  isInstant(value.updated_at);

/** `GET /v1/me/intents` (B08): the buyer's requests, with the server's time. */
export const isIntentPage = (value: unknown): value is IntentPageBody =>
  isPageOf(value, isIntentSummary) && isInstant((value as Fields).server_time);

// Stage 2, slice 5: Espace Pro's Demandes (M05; T8, T14, T20, T65).

const LEAD_STATES = ["open", "paused", "ended"];
const BRANCH_OFFER_STATES = ["sent", "to_reconfirm", "withdrawn", "expired", "declined", "ended", "reserved"];
const isLeadCondition = oneOf("new", "used", "either");

/** One of the branch's registrations a lead matched (ai §7.2): what an offer comes from. */
const isLeadMatch = (value: unknown) =>
  isObject(value) &&
  isText(value.registration_id) &&
  isVariantSummary(value.variant) &&
  isCondition(value.condition) &&
  typeof value.alternative === "boolean";

/** What a lead's summary and its detail share: no budget, buyer name or phone in either (T8). */
const isLeadBase = (value: Fields) =>
  isText(value.id) &&
  isRequestReference(value.reference) &&
  isBranchRef(value.branch) &&
  oneOf(...LEAD_STATES)(value.state) &&
  isWhole(value.quantity, 1) &&
  isLeadCondition(value.condition) &&
  isRef(value.zone) &&
  isInstant(value.expires_at) &&
  isInstant(value.received_at) &&
  isListOf(value.requirements, isRequirement) &&
  isListOf(value.matches, isLeadMatch) &&
  isOptional(value.category, isRef) &&
  isOptional(value.wants_cheaper, (one) => typeof one === "boolean");

const isLeadSummary = (value: unknown) =>
  isObject(value) &&
  isLeadBase(value) &&
  isText(value.title) &&
  isOptional(value.image, isCatalogImage) &&
  isOptional(value.offer_state, oneOf(...BRANCH_OFFER_STATES));

/** `GET /v1/branches/{id}/leads` (M05): the branch's leads, with the server's time. */
export const isLeadPage = (value: unknown): value is LeadPageBody =>
  isPageOf(value, isLeadSummary) && isInstant((value as Fields).server_time);

/** `GET /v1/branches/{id}/leads/{intent_id}` (M05's detail): the request as the branch may read it,
 * its reference photos through signed URLs (T14), its matches and the branch's own offers. */
export const isLead = (value: unknown): value is LeadBody =>
  isObject(value) &&
  isLeadBase(value) &&
  isWhole(value.revision, 1) &&
  isIntentProduct(value.product) &&
  typeof value.description === "string" &&
  typeof value.accepts_alternatives === "boolean" &&
  oneOf("required", "preferred", "not_needed")(value.warranty) &&
  isListOf(value.photos, isPrivatePhoto) &&
  isListOf(
    value.offers,
    (offer) =>
      isObject(offer) && isText(offer.id) && isWhole(offer.version, 1) && oneOf(...BRANCH_OFFER_STATES)(offer.state),
  ) &&
  isOptional(value.thread_id, isText) &&
  isInstant(value.server_time);

const isOfferFee = (value: unknown) => isObject(value) && isText(value.label) && isWhole(value.amount_xof, 0);

/** `GET /v1/branches/{id}/offers/{offer_id}` (F18, F20, F21): the branch's own offer, its photos by
 * id alone (T71), never whether the buyer sees it (T8). */
export const isBranchOffer = (value: unknown): value is BranchOfferBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  isText(value.intent_id) &&
  isWhole(value.intent_revision, 1) &&
  isBranchRef(value.branch) &&
  isObject(value.product) &&
  isVariantSummary(value.product.variant) &&
  isWhole(value.product.catalog_version, 1) &&
  isCondition(value.product.condition) &&
  typeof value.product.alternative === "boolean" &&
  isWhole(value.quantity, 1) &&
  isWhole(value.unit_price_xof, 0) &&
  isListOf(value.fees, isOfferFee) &&
  isWhole(value.total_xof, 0) &&
  isInstant(value.valid_until) &&
  isWhole(value.warranty_months, 0) &&
  isOptionalText(value.note) &&
  isListOf(value.photo_ids, isText) &&
  oneOf(...BRANCH_OFFER_STATES)(value.state) &&
  isInstant(value.sent_at) &&
  isOptional(value.accepted_at, isInstant) &&
  isOptional(value.previous, isOfferVersion) &&
  isOptional(value.thread_id, isText) &&
  isInstant(value.server_time);

/** One of the branch's offers as Produits lists it (slice 6a): its product, total, validity and state,
 * never whether the buyer sees it (T8). */
const isBranchOfferSummary = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  isText(value.intent_id) &&
  isWhole(value.intent_revision, 1) &&
  isBranchRef(value.branch) &&
  isObject(value.product) &&
  isVariantSummary(value.product.variant) &&
  isCondition(value.product.condition) &&
  typeof value.product.alternative === "boolean" &&
  isWhole(value.quantity, 1) &&
  isWhole(value.total_xof, 0) &&
  isInstant(value.valid_until) &&
  oneOf(...BRANCH_OFFER_STATES)(value.state) &&
  isInstant(value.sent_at);

/** `GET /v1/branches/{id}/offers` (Produits): the branch's offers, newest sent first. */
export const isBranchOfferPage = (value: unknown): value is BranchOfferPageBody =>
  isPageOf(value, isBranchOfferSummary) && isInstant((value as Fields).server_time);

// Stage 2, slice 6b: the buyer's comparison (B09; T8, T14, T71, T72, T73).

const BUYER_OFFER_STATES = ["active", "to_reconfirm", "withdrawn", "expired", "declined", "reserved", "suspended"];

/** The terms an offer and its earlier version both state. */
const isOfferTerms = (value: Fields) =>
  isObject(value.product) &&
  isVariantSummary(value.product.variant) &&
  isWhole(value.product.catalog_version, 1) &&
  isCondition(value.product.condition) &&
  typeof value.product.alternative === "boolean" &&
  isWhole(value.unit_price_xof, 0) &&
  isListOf(value.fees, isOfferFee) &&
  isWhole(value.total_xof, 0) &&
  isInstant(value.valid_until) &&
  isWhole(value.warranty_months, 0) &&
  isOptionalText(value.note);

/** `GET /v1/product-details/{id}/recording`: where that voice is heard, for ten minutes (T14). */
export const isShopRecording = (value: unknown): value is ShopRecordingBody =>
  isObject(value) &&
  typeof value.url === "string" &&
  /^https:\/\/[^/?#@\s]+\/\S*$/.test(value.url) &&
  isInstant(value.url_expires_at) &&
  isWhole(value.seconds, 1);

/** An offer's version before its current one (T27), for its buyer (B09) and its branch (M06). */
const isOfferVersion = (value: unknown) =>
  isObject(value) &&
  isWhole(value.version, 1) &&
  isOptional(value.quantity, (quantity) => isWhole(quantity, 1)) &&
  isOfferTerms(value);

/** `GET /v1/offers/{id}` and `POST /v1/offers/{id}/decline` (B09): an offer for its request's
 * buyer, its photos of the actual item through short-lived URLs (T14, T71). */
export const isBuyerOffer = (value: unknown): value is BuyerOfferBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  isText(value.intent_id) &&
  isWhole(value.intent_revision, 1) &&
  isBranchRef(value.branch) &&
  isOfferTerms(value) &&
  isWhole(value.quantity, 1) &&
  isListOf(value.photos, isPrivatePhoto) &&
  oneOf(...BUYER_OFFER_STATES)(value.state) &&
  isInstant(value.received_at) &&
  isOptional(value.revised_at, isInstant) &&
  isOptional(value.previous, isOfferVersion) &&
  isOptional(value.thread_id, isText) &&
  isOptional(value.storefront_id, isText) &&
  isOptional(value.details, isShopDetails) &&
  isInstant(value.server_time);

/** `GET /v1/intents/{id}/matches` (B09): the request's offers in the order asked. */
export const isIntentMatchPage = (value: unknown): value is IntentMatchPageBody =>
  isPageOf(value, isBuyerOffer) && isInstant((value as Fields).server_time);

// Stage 2, slice 6c: the private threads (B09, M06; spec §5; T10, FQ48).

/** A thread between a request's buyer and one branch: open, or read-only once the request ended for
 * the branch. */
export const isThread = (value: unknown): value is ThreadBody =>
  isObject(value) &&
  isText(value.id) &&
  isText(value.intent_id) &&
  isBranchRef(value.branch) &&
  oneOf("open", "read_only")(value.state) &&
  isOptional(value.last_message_at, isInstant) &&
  isInstant(value.created_at);

/** One message, by its side alone, never a person (FQ48); a hidden one has an empty body. */
export const isThreadMessage = (value: unknown): value is ThreadMessageBody =>
  isObject(value) &&
  isText(value.id) &&
  oneOf("buyer", "branch")(value.author) &&
  typeof value.body === "string" &&
  typeof value.hidden === "boolean" &&
  isInstant(value.sent_at);

/** `GET /v1/threads/{id}/messages`: the thread as it is now, then a page of messages, newest first. */
export const isThreadMessagePage = (value: unknown): value is ThreadMessagePageBody =>
  isPageOf(value, isThreadMessage) && isThread((value as Fields).thread) && isInstant((value as Fields).server_time);

/** `GET /v1/intents/{id}/threads`: the request's threads, for its buyer, the newest message first. */
export const isThreadList = (value: unknown): value is ThreadListBody =>
  isObject(value) && Array.isArray(value.items) && value.items.every(isThread);

// Stage 2, slice 6d: a message reported (spec §19).

/** `POST /v1/threads/{id}/messages/{message_id}/reports`: the report received, whatever Studio
 * decides later. */
export const isReportReceipt = (value: unknown): value is ReportReceiptBody =>
  isObject(value) && isText(value.id) && isInstant(value.received_at);

// Stage 2, slice 7a: reserving an offer (B22; spec §14; T1, T13, T72; FQ46, FQ47).

const isSpot = (value: unknown) => isObject(value) && isText(value.address) && isOptionalText(value.landmark);

/** Where and when to collect: the branch's address, an optional landmark, its hours, and its new address if it has
 * one (FQ176). */
const isPickupPlace = (value: unknown) =>
  isObject(value) &&
  isSpot(value) &&
  isListOf(value.hours, isPeriod) &&
  (value.moved_to === undefined || isSpot(value.moved_to));

/** The offer's product as reserved (T72). */
const isReservedProduct = (value: unknown) =>
  isObject(value) &&
  isVariantSummary(value.variant) &&
  isWhole(value.catalog_version, 1) &&
  isCondition(value.condition) &&
  typeof value.alternative === "boolean";

const RESERVATION_STATES = ["reserved", "collected", "cancelled", "expired", "resolved"];
const RESERVATION_REFERENCE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** What a Plan d'offre adds to the reservation and the purchase it made (Stage 6; ADR-078): what was paid online is a
 * part of its final price, and the counter collects the rest: exactly that while it's still to hand over, or nothing once
 * it's over, and only then a reason (T39). The receipt of one handed over says the same two sums. All of them are for
 * every piece the buyer took (ADR-095): one's price, where it's said, times how many. */
const isPlanSale = (plan: unknown, sale: Fields) =>
  isObject(plan) &&
  isText(plan.campaign_id) &&
  typeof plan.final_xof === "number" &&
  isWhole(plan.final_xof, 1) &&
  typeof plan.paid_online_xof === "number" &&
  isWhole(plan.paid_online_xof, 0) &&
  plan.paid_online_xof <= plan.final_xof &&
  isOptional(plan.simulated, isFlag) &&
  (sale.amount_due_xof === plan.final_xof - plan.paid_online_xof ||
    (sale.amount_due_xof === 0 && !["ready", "reserved"].includes(String(sale.state)))) &&
  (plan.ended_because === undefined || !["ready", "reserved"].includes(String(sale.state))) &&
  (!isObject(sale.receipt) ||
    (sale.receipt.total_xof === plan.final_xof &&
      sale.receipt.paid_online_xof === plan.paid_online_xof &&
      sale.receipt.outstanding_xof === 0 &&
      sale.receipt.paid_at_counter_xof === plan.final_xof - plan.paid_online_xof)) &&
  isWhole(sale.quantity, 1) &&
  (sale.unit_price_xof === undefined ||
    plan.final_xof === (sale.unit_price_xof as number) * (sale.quantity as number)) &&
  typeof plan.late === "boolean" &&
  isOptionalText(plan.ended_because);

/** `POST /v1/reservation-previews` (B22 / À retirer): what reserving now would hold, its deadline by
 * the server's clock (T1; FQ47). */
export const isReservationPreview = (value: unknown): value is ReservationPreviewBody =>
  isObject(value) &&
  isBranchRef(value.branch) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.total_xof, 0) &&
  isWhole(value.amount_due_xof, 0) &&
  isInstant(value.deadline) &&
  isPickupPlace(value.pickup) &&
  isInstant(value.server_time);

/** The offer a reservation was made on, its three fields together (T27); or none of them, for one made at a
 * day's price or at a shop's private answer (Stage 3, slice 7). */
const isOfferReserved = (value: Record<string, unknown>) =>
  (isText(value.intent_id) && isText(value.offer_id) && isWhole(value.offer_version, 1)) ||
  (value.intent_id === undefined && value.offer_id === undefined && value.offer_version === undefined);

/** `POST /v1/reservations`, `GET /v1/reservations/{id}` and its cancellation (B22): a reservation for
 * its buyer, never its code (T13). */
export const isReservation = (value: unknown): value is ReservationBody =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  oneOf(...RESERVATION_STATES)(value.state) &&
  isBranchRef(value.branch) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.total_xof, 0) &&
  isWhole(value.amount_due_xof, 0) &&
  isInstant(value.deadline) &&
  typeof value.on_hold === "boolean" &&
  typeof value.stock_exception === "boolean" &&
  isText(value.purchase_id) &&
  isInstant(value.created_at) &&
  isWhole(value.version, 1) &&
  isOfferReserved(value) &&
  isWhole(value.unit_price_xof, 0) &&
  isListOf(value.fees, isOfferFee) &&
  isPickupPlace(value.pickup) &&
  oneOf("active", "suspended")(value.branch_standing) &&
  isOptional(value.storefront_id, isText) &&
  isOptional(value.thread_id, isText) &&
  // One a plan made names its payment too, where its money and its help are.
  (value.campaign === undefined
    ? value.source !== "campaign"
    : isPlanSale(value.campaign, value) && isText(value.payment_id)) &&
  isInstant(value.server_time);

/** One of the buyer's reservations in their list (slice 7b): what its card shows, never a code. */
const isReservationSummary = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  oneOf(...RESERVATION_STATES)(value.state) &&
  isBranchRef(value.branch) &&
  isText(value.title) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.amount_due_xof, 0) &&
  isInstant(value.deadline) &&
  typeof value.on_hold === "boolean" &&
  isOptional(value.ended_at, isInstant) &&
  // Its card says no more of a plan than this: a sum its own page would refuse never empties the whole list.
  isOptional(
    value.campaign,
    (plan) => isObject(plan) && typeof plan.late === "boolean" && isOptional(plan.simulated, isFlag),
  );

/** `GET /v1/me/reservations` (B22 / Mes réservations; B04 / Retrait du jour): the buyer's
 * reservations, each state as of the read, with the server's time of the read (T1). */
export const isReservationPage = (value: unknown): value is ReservationPageBody =>
  isPageOf(value, isReservationSummary) && isInstant((value as Fields).server_time);

/** One of the branch's reservations (slice 7c, M12): what its card and M12 / Libérée show, and the
 * purchase a reserved one opens at the counter (M17, slice 8b), never a code, a buyer's name or phone
 * (T13; FQ48). */
const isBranchReservation = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  oneOf(...RESERVATION_STATES)(value.state) &&
  isBranchRef(value.branch) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.amount_due_xof, 0) &&
  isInstant(value.deadline) &&
  typeof value.on_hold === "boolean" &&
  typeof value.stock_exception === "boolean" &&
  isText(value.purchase_id) &&
  isOptional(value.campaign, (plan) => isPlanSale(plan, value));

/** `GET /v1/branches/{branch_id}/reservations` (M12): the branch's reservations, each state as of this
 * read (T1). */
export const isBranchReservationPage = (value: unknown): value is BranchReservationPageBody =>
  isPageOf(value, isBranchReservation) && isInstant((value as Fields).server_time);

// Stage 2, slice 8a: the buyer's pickup (B23; spec §14; T1, T13; FQ50).

const PICKUP_CODE = /^[0-9]{6}$/;

/** `GET /v1/reservations/{id}/pickup-code` (B23): the code, six digits, for the reservation's buyer
 * alone, with when it stops working (its deadline) and the server's time (T1, T13). */
export const isPickupCode = (value: unknown): value is PickupCodeBody =>
  isObject(value) &&
  isText(value.reservation_id) &&
  typeof value.code === "string" &&
  PICKUP_CODE.test(value.code) &&
  isInstant(value.expires_at) &&
  isInstant(value.server_time);

/** `POST /v1/reservations/{id}/pickup-code-reissues` (B23): a new code issued, the old one void; it
 * carries no code (`getPickupCode` reads it). */
export const isPickupCodeReissue = (value: unknown): value is PickupCodeReissueBody =>
  isObject(value) && isText(value.reservation_id) && isInstant(value.reissued_at) && isInstant(value.server_time);

/** A handover's receipt (spec §14): B23 / Déjà remis reads when it was handed over; B24 the rest
 * (slice 8c). */
const isReceipt = (value: unknown) =>
  isObject(value) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isBranchRef(value.branch) &&
  // None said: a day's price or a private answer states no warranty (Stage 3, slice 7).
  isOptional(value.warranty_months, (months) => isWhole(months, 0)) &&
  isListOf(value.fees, isOfferFee) &&
  isWhole(value.total_xof, 0) &&
  isWhole(value.paid_at_counter_xof, 0) &&
  isWhole(value.paid_online_xof, 0) &&
  isWhole(value.outstanding_xof, 0) &&
  isOptionalText(value.counter_receipt_reference) &&
  isInstant(value.handed_over_at);

const PURCHASE_STATES = ["ready", "collected", "cancelled"];

const isRating = (value: unknown) => isWhole(value, 1) && (value as number) <= 5;

/** A review as anyone reads it (`PublicReview`; B31): the five ratings apart, each from 1 to 5 (spec
 * §20), the text, the purchase's month and the branch's one response. Never the buyer's name (FQ44). */
const isPublicReview = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isRating(value.price_compliance) &&
  isRating(value.accuracy) &&
  isRating(value.availability) &&
  isRating(value.service) &&
  isRating(value.collection) &&
  isOptionalText(value.text) &&
  typeof value.purchase_month === "string" &&
  /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value.purchase_month) &&
  isOptional(value.response, (one) => isObject(one) && typeof one.text === "string" && isInstant(one.responded_at));

/** `GET /v1/storefronts/{public_id}/reviews` (B31): the branch's visible reviews, the newest first.
 * Their summary isn't read: F56 draws none. */
export const isStorefrontReviews = (value: unknown): value is StorefrontReviewsBody => isPageOf(value, isPublicReview);

/** `POST /v1/purchases/{id}/review` (B24), and a purchase's review once given: the public review, with
 * when it was written and whether Studio hid it, for its author. */
export const isMyReview = (value: unknown): value is MyReviewBody =>
  isObject(value) && isPublicReview(value) && typeof value.hidden === "boolean" && isInstant(value.created_at);

/** `GET /v1/purchases/{id}` (B23, B24): the purchase, for its buyer alone, its receipt once handed
 * over (the contract's `PurchaseState`: "collected: handed over, with its receipt", so one collected
 * without it is refused), and its review once given. */
export const isPurchase = (value: unknown): value is PurchaseBody =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  oneOf(...PURCHASE_STATES)(value.state) &&
  isBranchRef(value.branch) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.amount_due_xof, 0) &&
  typeof value.on_hold === "boolean" &&
  isText(value.reservation_id) &&
  isInstant(value.deadline) &&
  (value.state === "collected" ? isReceipt(value.receipt) : isOptional(value.receipt, isReceipt)) &&
  // Paid online, in part or in whole, by a plan alone, whose payment it names.
  (value.campaign === undefined
    ? !isObject(value.receipt) || value.receipt.paid_online_xof === 0
    : isPlanSale(value.campaign, value) && isText(value.payment_id)) &&
  isOptional(value.review, isMyReview) &&
  typeof value.reviewable === "boolean" &&
  isInstant(value.server_time);

// Stage 2, slice 10: the buyer's support cases (B30; spec §14, §17; T7, T9, T13, T14).

const isCaseKind = oneOf("pickup_problem", "purchase_problem", "payment_problem", "deletion_request", "other");
const isCaseState = oneOf("open", "in_review", "resolved", "appealed");

/** What a case is about: its type, the reference the buyer holds, the product's title, the branch. */
const isCaseSubject = (value: unknown) =>
  isObject(value) &&
  oneOf("reservation", "purchase", "intent")(value.type) &&
  isText(value.id) &&
  isOptional(value.reference, (one) => typeof one === "string" && RESERVATION_REFERENCE.test(one)) &&
  typeof value.title === "string" &&
  isOptional(value.branch, isBranchRef);

/** The payment a payment_problem is about (Stage 4, slice 3). A problem or a decision this version doesn't know
 * says nothing (src/api/support.ts). */
const isCasePayment = (value: unknown) =>
  isObject(value) &&
  isText(value.payment_id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  isText(value.problem) &&
  isText(value.product_title) &&
  isBranchRef(value.branch) &&
  typeof value.simulated === "boolean" &&
  isOptional(value.decision, isText) &&
  typeof value.awaiting_recovery === "boolean";

/** One step of the history the buyer reads; Studio's internal steps are refused, never shown. */
const isCaseStep = (value: unknown) =>
  isObject(value) &&
  oneOf(
    "opened",
    "evidence_added",
    "buyer_message",
    "taken",
    "support_message",
    "resolved",
    "appealed",
    "appeal_answered",
  )(value.kind) &&
  isInstant(value.at) &&
  isOptional(value.text, (one) => typeof one === "string") &&
  isOptional(value.photos, (one) => isWhole(one, 0));

const isCaseMoney = (value: unknown) =>
  isObject(value) &&
  isWhole(value.paid_online_xof, 0) &&
  isWhole(value.paid_at_counter_xof, 0) &&
  isWhole(value.refund_due_xof, 0);

const isCaseResolution = (value: unknown) =>
  isObject(value) &&
  oneOf("hold_lifted", "reservation_cancelled", "closed")(value.outcome) &&
  typeof value.message === "string" &&
  isInstant(value.decided_at) &&
  isOptional(value.new_deadline, isInstant) &&
  isOptional(value.money, isCaseMoney);

const isCaseAppeal = (value: unknown) =>
  isObject(value) &&
  typeof value.statement === "string" &&
  isInstant(value.sent_at) &&
  isOptional(value.answer, (one) => typeof one === "string") &&
  isOptional(value.answered_at, isInstant);

const isCaseHead = (value: unknown): value is Record<string, unknown> =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  isCaseKind(value.kind) &&
  isCaseState(value.state) &&
  isOptional(value.subject, isCaseSubject) &&
  (value.kind === "payment_problem" ? isCasePayment(value.payment) : isOptional(value.payment, isCasePayment)) &&
  typeof value.on_hold === "boolean" &&
  isInstant(value.opened_at) &&
  isInstant(value.updated_at);

/** `GET /v1/support-cases/{id}`, and every write's answer (B30): a resolved case has its resolution,
 * an appealed one its appeal too; a case without them can't say what was decided, so it's refused. */
export const isSupportCase = (value: unknown): value is SupportCaseBody =>
  isCaseHead(value) &&
  typeof value.statement === "string" &&
  Array.isArray(value.evidence) &&
  isListOf(value.history, isCaseStep) &&
  (value.state === "resolved" || value.state === "appealed"
    ? isCaseResolution(value.resolution)
    : isOptional(value.resolution, isCaseResolution)) &&
  (value.state === "appealed" ? isCaseAppeal(value.appeal) : isOptional(value.appeal, isCaseAppeal)) &&
  isInstant(value.server_time);

/** `GET /v1/me/support-cases`: the buyer's cases, those not resolved first. */
export const isSupportCasePage = (value: unknown): value is SupportCasePageBody =>
  isObject(value) &&
  isListOf(value.items, isCaseHead) &&
  isOptionalText(value.next_cursor) &&
  isInstant(value.server_time);

// Stage 2, slice 8b: the counter (M16, M17; spec §14; T1, T13, T20, T25).

/** One of the branch's purchases in a list, its product as reserved (the api lane's PR #198): never
 * a code, a buyer's name or phone (T13; FQ48). */
const isBranchPurchaseSummary = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  oneOf(...PURCHASE_STATES)(value.state) &&
  isText(value.title) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.amount_due_xof, 0) &&
  typeof value.on_hold === "boolean" &&
  isInstant(value.deadline) &&
  isOptional(value.handed_over_at, isInstant) &&
  isOptional(value.campaign, (plan) => isPlanSale(plan, value));

/** `GET /v1/branches/{branch_id}/purchases` (M16): the branch's purchases, each state as of this read
 * (T1). */
export const isBranchPurchasePage = (value: unknown): value is BranchPurchasePageBody =>
  isPageOf(value, isBranchPurchaseSummary) && isInstant((value as Fields).server_time);

/** `GET /v1/branches/{branch_id}/dashboard` (M04; slice 8d): the branch's counts, each absent for a
 * caller who can't act on it (T20). */
export const isBranchDashboard = (value: unknown): value is BranchDashboardBody =>
  isObject(value) &&
  isBranchRef(value.branch) &&
  [
    value.pickups_due,
    value.on_hold,
    value.stock_exceptions,
    value.unanswered_leads,
    value.offers_to_reconfirm,
    value.prices_to_confirm,
    value.price_inquiries,
    value.case_questions,
  ].every((count) => isOptional(count, (one) => isWhole(one, 0))) &&
  isInstant(value.server_time);

/** A line of the shop's price list (M08). */
const isBranchPrice = (value: unknown) => isObject(value) && isVariantSummary(value.variant) && isPriceSaid(value);
export const isBranchPriceList = (value: unknown): value is BranchPriceListBody =>
  isPageOf(value, isBranchPrice) &&
  isObject(value) &&
  isBranchRef(value.branch) &&
  isOptional(value.hidden_reason, oneOf(...HIDDEN)) &&
  isInstant(value.server_time);

/** One row of a confirmation: done, with the line as it is now, or refused with why. */
const isBranchPriceResult = (value: unknown) =>
  isObject(value) &&
  isText(value.variant_id) &&
  (value.outcome === "confirmed"
    ? isBranchPrice(value.price)
    : value.outcome === "refused" &&
      oneOf("version_conflict", "not_followed", "not_registered")(value.reason) &&
      isOptional(value.price, isBranchPrice));
export const isBranchPriceResults = (value: unknown): value is BranchPriceResultsBody =>
  isObject(value) &&
  isBranchRef(value.branch) &&
  isListOf(value.results, isBranchPriceResult) &&
  isInstant(value.server_time);

/** A price of the day as a buyer or a guest reads it (B10, B11; T2, T4): its shop and zone, the amount,
 * when it was confirmed and its last instant. */
const isDailyPrice = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  isObject(value.shop) &&
  isText(value.shop.public_id) &&
  isText(value.shop.name) &&
  isRef(value.shop.zone) &&
  isWhole(value.amount_xof, 1) &&
  isInstant(value.confirmed_at) &&
  isInstant(value.expires_at) &&
  isOptional(value.details, isShopDetails) &&
  typeof value.reservable === "boolean";

/** A pack has a lowest price exactly when a shop has one. */
const isDailyProduct = (value: unknown) =>
  isObject(value) &&
  isVariantSummary(value.variant) &&
  isWhole(value.shops, 0) &&
  isOptional(value.counted_until, isInstant) &&
  (value.shops === 0 ? value.lowest === undefined : isDailyPrice(value.lowest));

/** `GET /v1/daily-prices` (B10, B04). */
export const isDailyProductPage = (value: unknown): value is DailyProductPageBody =>
  isPageOf(value, isDailyProduct) &&
  isObject(value) &&
  isInstant(value.server_time) &&
  typeof value.words_served === "boolean" &&
  typeof value.voice_served === "boolean";

const isDailyFilters = (value: unknown) =>
  isObject(value) &&
  ["name", "brand", "grade"].every((key) =>
    isOptional(value[key], (one) => isSourced(one, (fields) => isText(fields.value))),
  ) &&
  isOptional(value.category, (one) => isSourced(one, (fields) => isCategory(fields.category))) &&
  isOptional(value.size, (one) => isSourced(one, (fields) => isPackSize(fields.value))) &&
  isListOf(value.attributes, (one) => isSourced(one, (fields) => isAttributeValue(fields.value))) &&
  isListOf(value.unknown_keys, isKey);

/** `createDailyPriceGuidance`, a read, a message, a tap or a discard: a buyer's search in Le Prix du Jour,
 * in its own mode alone (T66). Its candidates are B10's own packs, priced by shops (T67). */
export const isDailyPriceGuidance = (value: unknown): value is DailyPriceGuidanceBody =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  value.mode === "daily_price_search" &&
  oneOf(...GUIDANCE_STATUSES)(value.status) &&
  isGuidanceStep(value.step) &&
  isObject(value.step) &&
  isOptional(value.step.names, (names) => isListOf(names, isText)) &&
  isOptional(value.step.sizes, (sizes) => isListOf(sizes, isPackSize)) &&
  typeof value.voice_available === "boolean" &&
  isWhole(value.messages_left, 0) &&
  (value.messages_left as number) <= 30 &&
  isInstant(value.created_at) &&
  isInstant(value.expires_at) &&
  isInstant(value.server_time) &&
  isListOf(value.zones, isRef) &&
  isDailyFilters(value.filters) &&
  isListOf(value.candidates, isDailyProduct);

/** The most prices one comparison gives (the contract's). */
const MOST_DAILY_PRICES = 100;

/** `GET /v1/daily-prices/{variant_id}` (B11): the count, the range and the prices agree, cheapest first,
 * and a pack no longer followed has none (cat §9.1; CAT-07). */
export const isDailyPriceComparison = (value: unknown): value is DailyPriceComparisonBody => {
  if (
    !isObject(value) ||
    !isVariantSummary(value.variant) ||
    !isWhole(value.variant_version, 1) ||
    !areCatalogImages(value.images) ||
    typeof value.followed !== "boolean" ||
    !isOptional(value.merged_into, (one) => isObject(one) && isText(one.id)) ||
    !isWhole(value.shops, 0) ||
    !isOptional(value.counted_until, isInstant) ||
    !isListOf(value.prices, isDailyPrice) ||
    !isInstant(value.server_time)
  )
    return false;
  const { shops, range } = value;
  const amounts = (value.prices as DailyPriceComparisonBody["prices"]).map((one) => one.amount_xof);
  if (amounts.length === 0) return shops === 0 && range === undefined;
  // More shops than prices only past the first hundred, the contract's most; the highest is then further.
  const all = shops === amounts.length;
  return (
    value.followed &&
    (all || (amounts.length === MOST_DAILY_PRICES && (shops as number) > amounts.length)) &&
    isObject(range) &&
    range.lowest_xof === amounts[0] &&
    (all ? range.highest_xof === amounts.at(-1) : isWhole(range.highest_xof, amounts.at(-1) ?? 1)) &&
    amounts.every((amount, index) => index === 0 || amount >= (amounts[index - 1] ?? 0))
  );
};

/** A product a shop lists now, at its price, with the total of as many as asked (ADR-094). */
const isListedPrice = (value: unknown) =>
  isObject(value) &&
  isVariantSummary(value.variant) &&
  isDailyPrice(value.price) &&
  isWhole(value.total_xof, 1) &&
  (value.total_xof as number) % (value.price as { amount_xof: number }).amount_xof === 0;

/** `POST /v1/listed-product-searches` (B05): what shops list at the buyer's price or below, how many above it, and what a
 * request could name when there's none. Never a list and what a request could name at once. */
export const isListedProducts = (value: unknown): value is ListedProductsBody =>
  isObject(value) &&
  isListOf(value.items, isListedPrice) &&
  isWhole(value.count, (value.items as unknown[]).length) &&
  isOptional(
    value.above,
    (above) => isObject(above) && isWhole(above.count, 1) && isWhole(above.lowest_total_xof, 1),
  ) &&
  typeof value.in_catalog === "boolean" &&
  isListOf(value.matches, isCatalogEntry) &&
  (value.count === 0 || (value.matches as unknown[]).length === 0) &&
  // What was counted holds until an instant (T2); with nothing counted, there's none.
  (value.count === 0 && value.above === undefined
    ? value.counted_until === undefined
    : isInstant(value.counted_until)) &&
  isInstant(value.server_time);

/** A price asked for (B12): the pack, the zones, until when shops may answer, and whether one did. */
const isPriceAsked = (value: unknown): value is Record<string, unknown> =>
  isObject(value) &&
  isText(value.id) &&
  isVariantSummary(value.variant) &&
  oneOf("not_followed", "expired", "open")(value.state) &&
  isInstant(value.asked_at) &&
  isInstant(value.expires_at) &&
  typeof value.answered === "boolean" &&
  isListOf(value.zones, isRef) &&
  isWhole(value.shops, 0) &&
  isOptional(value.counted_until, isInstant);

/** A shop's private answer, for the buyer who asked alone (T11). It has no public price's fields, so one
 * can't be read as the other. */
const isPriceAnswer = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  isObject(value.shop) &&
  isText(value.shop.name) &&
  isRef(value.shop.zone) &&
  isOptional(value.shop.public_id, isText) &&
  isWhole(value.amount_xof, 1) &&
  isInstant(value.answered_at) &&
  isInstant(value.expires_at) &&
  typeof value.reservable === "boolean";

/** `POST /v1/price-inquiries`, `GET /v1/price-inquiries/{inquiry_id}` (B12). */
export const isPriceInquiry = (value: unknown): value is PriceInquiryBody =>
  isPriceAsked(value) &&
  isListOf(value.answers, isPriceAnswer) &&
  isOptional(value.lowest, isDailyPrice) &&
  isInstant(value.server_time);

/** `GET /v1/me/price-inquiries` (B08 / Prix demandés). */
export const isPriceInquiryPage = (value: unknown): value is PriceInquiryPageBody =>
  isPageOf(value, (one) => isPriceAsked(one) && isWhole(one.answers, 0) && isOptional(one.answers_until, isInstant)) &&
  isObject(value) &&
  isWhole(value.answers, 0) &&
  isOptional(value.answers_until, isInstant) &&
  isInstant(value.server_time);

/** `POST /v1/price-inquiry-counts` (B11 / Aucun prix). */
export const isPriceInquiryCount = (value: unknown): value is PriceInquiryCountBody =>
  isObject(value) && isWhole(value.shops, 0) && isInstant(value.server_time);

/** A buyer's price alert (B25): the price that reached it is at or under its target, on an alert that watches
 * only. */
const isPriceAlert = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  isVariantSummary(value.variant) &&
  isWhole(value.target_xof, 1) &&
  isListOf(value.zones, isRef) &&
  oneOf("not_followed", "expired", "paused", "active")(value.state) &&
  isInstant(value.expires_at) &&
  (value.reached === undefined ||
    (value.state === "active" &&
      isDailyPrice(value.reached) &&
      (value.reached as { amount_xof: number }).amount_xof <= (value.target_xof as number)));

/** `GET /v1/me/price-alerts` (B25). */
export const isPriceAlertList = (value: unknown): value is PriceAlertListBody =>
  isObject(value) && isListOf(value.items, isPriceAlert) && isWhole(value.limit, 1) && isInstant(value.server_time);

/** `POST /v1/me/price-alerts`, `PATCH /v1/me/price-alerts/{alert_id}` (B25). */
export const isPriceAlertResult = (value: unknown): value is PriceAlertResultBody =>
  isObject(value) && isPriceAlert(value.alert) && isInstant(value.server_time);

/** The branch a price or a favourite names, by its public page (T4, T9). */
const isPublicShop = (value: unknown) =>
  isObject(value) && isText(value.public_id) && isText(value.name) && isRef(value.zone);

/** What a buyer keeps (B26): a pack no longer followed has no price (CAT-07). */
const isFavourite = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isInstant(value.saved_at) &&
  (value.type === "pack"
    ? isDailyProduct(value) && typeof value.followed === "boolean" && (value.followed || value.shops === 0)
    : value.type === "shop" &&
      isPublicShop(value.shop) &&
      typeof value.standing === "string" &&
      STANDINGS.includes(value.standing) &&
      isOptional(value.categories, (list) => isListOf(list, isRef)) &&
      isPhotoOrNot(value.photo));

/** `GET /v1/me/favourites` (B26). */
export const isFavouritePage = (value: unknown): value is FavouritePageBody =>
  isPageOf(value, isFavourite) && isObject(value) && isInstant(value.server_time);

/** `POST /v1/me/favourites` (B26). */
export const isFavouriteResult = (value: unknown): value is FavouriteResultBody =>
  isObject(value) && isFavourite(value.favourite) && isInstant(value.server_time);

/** A purchase and what it proves (B27; FQ109): saved is the reference less what was paid, never less than
 * nothing, and there's none without a reference. One whose money came back since saved nothing, a part of it as the
 * whole (A13, T45). */
const isSaving = (value: unknown) =>
  isObject(value) &&
  isText(value.purchase_id) &&
  isObject(value.product) &&
  isVariantSummary(value.product.variant) &&
  isWhole(value.quantity, 1) &&
  isBranchRef(value.branch) &&
  isWhole(value.paid_xof, 0) &&
  isInstant(value.collected_at) &&
  isOptional(value.refunded_xof, (back) => isWhole(back, 1) && (back as number) <= (value.paid_xof as number)) &&
  (value.reference === undefined
    ? value.saved_xof === undefined
    : isObject(value.reference) &&
      isPublicShop(value.reference.shop) &&
      isWhole(value.reference.total_xof, 1) &&
      isInstant(value.reference.confirmed_at) &&
      value.saved_xof ===
        (value.refunded_xof === undefined
          ? Math.max(0, (value.reference.total_xof as number) - (value.paid_xof as number))
          : 0)) &&
  isOptional(value.simulated, (one) => typeof one === "boolean");

/** `GET /v1/me/savings` (B27). */
export const isSavings = (value: unknown): value is SavingsBody =>
  isPageOf(value, isSaving) && isObject(value) && isWhole(value.total_xof, 0) && isInstant(value.server_time);

/** What became of a payment and of a refund, and why one goes back, as this version of the app knows them. One it
 * doesn't know yet passes, and is read as still being checked, never as confirmed (src/api/payments.ts; T34). */
export const PAYMENT_STATES = ["pending", "to_verify", "confirmed", "failed", "reversed"] as const;
export const REFUND_STATES = ["due", "in_progress", "confirmed", "to_verify", "cancelled"] as const;
export const REFUND_REASONS = [
  "price_difference",
  "minimum_not_met",
  "seller_cancelled",
  "plan_cancelled",
  "buyer_cancelled",
  "not_supplied",
  "no_place",
  "amount_mismatch",
  "not_asked",
  "dispute",
] as const;

/** What a case may be opened for (B30). */
export const PAYMENT_PROBLEMS = [
  "not_confirmed",
  "refund_missing",
  "not_supplied",
  "asked_more",
  "defective",
  "different",
  "other",
] as const;
/** Those with the shop: a case about one holds the sale until it's decided. */
export const SHOP_PROBLEMS = ["not_supplied", "asked_more", "defective", "different"] as const;

/** The partner's own time: there in the `timed` states, and in no other the app knows. */
const isTimed = (value: Fields, timed: readonly string[], known: readonly string[]) => {
  const state = value.state as string;
  if (timed.includes(state)) return isInstant(value.confirmed_at);
  return known.includes(state) ? value.confirmed_at === undefined : isOptional(value.confirmed_at, isInstant);
};

/** What the list and the page both say of a payment. Money taken, or taken back since, has the partner's own time
 * (T34); a place is only a confirmed payment's (T35). */
const isPaymentCore = (value: unknown): value is Fields =>
  isObject(value) &&
  isText(value.id) &&
  isText(value.reference) &&
  oneOf("deposit", "full")(value.kind) &&
  isText(value.state) &&
  typeof value.simulated === "boolean" &&
  value.currency === "XOF" &&
  isObject(value.for) &&
  isQuantity(value.for.quantity) &&
  isVariantSummary(value.for.variant) &&
  isBranchRef(value.for.branch) &&
  isOptional(value.network, isText) &&
  isWhole(value.amount_xof, 1) &&
  isWhole(value.fees_xof, 0) &&
  typeof value.has_place === "boolean" &&
  !(value.has_place && oneOf("pending", "to_verify", "failed", "reversed")(value.state)) &&
  isInstant(value.started_at) &&
  isTimed(value, ["confirmed", "reversed"], PAYMENT_STATES) &&
  isWhole(value.refunded_xof, 0) &&
  isWhole(value.refund_owed_xof, 0);

/** « Remboursé » only with the partner's time (T34); one that waits for the shop's money hasn't left (FQ128). */
const isPaymentRefund = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.amount_xof, 1) &&
  isText(value.reason) &&
  isText(value.state) &&
  typeof value.late === "boolean" &&
  typeof value.awaiting_recovery === "boolean" &&
  (!value.awaiting_recovery || value.state === "due") &&
  isTimed(value, ["confirmed"], REFUND_STATES);

/** `GET /v1/me/payments` (B28). */
export const isPaymentPage = (value: unknown): value is PaymentPageBody =>
  isPageOf(value, (one) => isPaymentCore(one) && isOptional(one.refund_state, isText)) &&
  isObject(value) &&
  isInstant(value.server_time);

/** `GET /v1/payment-attempts/{payment_id}` (B28). */
export const isPayment = (value: unknown): value is PaymentBody =>
  isPaymentCore(value) &&
  isOptional(value.received_xof, (one) => isWhole(one, 0)) &&
  isOptional(value.final_price_xof, (one) => isWhole(one, 1)) &&
  isOptional(value.pickup_balance_xof, (one) => isWhole(one, 0)) &&
  isListOf(value.refunds, isPaymentRefund) &&
  isListOf(value.problems, isText) &&
  isOptional(value.case_id, isText) &&
  isOptional(value.campaign_id, isText) &&
  // The partner's page, with nothing else but https (T34: opening it confirms nothing).
  isOptional(value.pay_url, (one) => typeof one === "string" && /^https:\/\/[^\s]{1,2040}$/u.test(one)) &&
  typeof value.can_check === "boolean" &&
  isInstant(value.server_time);

/** `POST /v1/payment-attempts/{payment_id}/checks` (« Vérifier le statut »). */
export const isPaymentCheck = (value: unknown): value is PaymentCheckBody =>
  isObject(value) &&
  oneOf("answered", "unreachable", "asked_recently", "nothing_to_ask")(value.reply) &&
  isPayment(value.payment);

/** Why a shop's money is blocked, as this version of the app knows them. Another reads as
 * something Mon Bro is checking, never as money paid (src/api/shopMoney.ts; T34). */
export const HOLD_REASONS = [
  "dispute",
  "partner_difference",
  "account_not_verified",
  "shop_restricted",
  "refund_open",
] as const;
export const WIDE_HOLDS = ["account_not_verified", "shop_restricted"] as const;

/** What a shop owes for a sale, and what's left of it to give back: nothing once the partner has it all, whose time is
 * then there (T34). */
const isOwed = (value: Fields) =>
  isWhole(value.owed_xof, 1) &&
  isOptional(value.returned_at, isInstant) &&
  isWhole(value.left_xof, 0) &&
  Number(value.left_xof) <= Number(value.owed_xof) &&
  (value.left_xof === 0) === (value.returned_at !== undefined);

/** `GET /v1/branches/{branch_id}/finances` (M18). Its sums are read as sent: nobody here adds them (T38). */
export const isBranchFinances = (value: unknown): value is BranchFinancesBody =>
  isObject(value) &&
  isBranchRef(value.branch) &&
  typeof value.simulated === "boolean" &&
  value.currency === "XOF" &&
  [
    value.at_partner_xof,
    value.ready_xof,
    value.on_its_way_xof,
    value.waiting_xof,
    value.blocked_xof,
    value.paid_out_xof,
    value.undecided_xof,
    value.to_give_back_xof,
    value.to_return_xof,
  ].every((sum) => isWhole(sum, 0)) &&
  isListOf(value.debts, (one) => isObject(one) && isText(one.reference) && isText(one.sale_reference) && isOwed(one)) &&
  isListOf(value.blocked_for_all, isText) &&
  isInstant(value.server_time);

/** `GET /v1/branches/{branch_id}/blocked-sales` (M18 / Bloqué): a sale is never blocked without a reason. */
export const isBranchBlockedSalePage = (value: unknown): value is BranchBlockedSalePageBody =>
  isPageOf(
    value,
    (one) =>
      isObject(one) &&
      isText(one.sale_id) &&
      isText(one.reference) &&
      typeof one.simulated === "boolean" &&
      isText(one.product_title) &&
      isQuantity(one.quantity) &&
      isWhole(one.amount_xof, 1) &&
      isOptional(one.collected_at, isInstant) &&
      isListOf(one.reasons, isText) &&
      (one.reasons as unknown[]).length > 0 &&
      isOptional(one.case_id, isText) &&
      isInstant(one.blocked_since),
  ) &&
  isObject(value) &&
  isInstant(value.server_time);

const isMoneyReference = (value: unknown) => typeof value === "string" && RESERVATION_REFERENCE.test(value);

const isBranchCaseSale = (value: unknown) =>
  isObject(value) &&
  isText(value.sale_id) &&
  isMoneyReference(value.reference) &&
  isText(value.product_title) &&
  isQuantity(value.quantity);

const isBranchCasePayout = (value: unknown) =>
  isObject(value) && isText(value.payout_id) && isMoneyReference(value.reference) && isWhole(value.amount_xof, 1);

const isBranchCaseDebt = (value: unknown) =>
  isObject(value) && isMoneyReference(value.reference) && isMoneyReference(value.sale_reference) && isOwed(value);

const isBranchCaseQuestion = (value: unknown) =>
  isObject(value) &&
  isText(value.text) &&
  isInstant(value.asked_at) &&
  isInstant(value.answer_by) &&
  typeof value.waits === "boolean" &&
  typeof value.late === "boolean" &&
  isOptional(value.answered_at, isInstant);

/** What the list and the page of a shop's case share. A kind, a problem or a step this version doesn't know is kept
 * out by src/api/shopCases.ts; a state it doesn't know can't be shown for another. */
const isBranchCaseHead = (value: unknown): value is Record<string, unknown> =>
  isObject(value) &&
  isText(value.id) &&
  isMoneyReference(value.reference) &&
  isText(value.kind) &&
  oneOf("open", "in_review", "resolved", "appealed")(value.state) &&
  isBranchRef(value.branch) &&
  typeof value.simulated === "boolean" &&
  isOptional(value.problem, isText) &&
  isOptional(value.sale, isBranchCaseSale) &&
  isOptional(value.payout, isBranchCasePayout) &&
  isOptional(value.held_xof, (one) => isWhole(one, 1)) &&
  isOptional(value.debt, isBranchCaseDebt) &&
  isOptional(value.question, isBranchCaseQuestion) &&
  isInstant(value.opened_at) &&
  isInstant(value.updated_at);

const isBranchCaseStep = (value: unknown) =>
  isObject(value) &&
  isText(value.kind) &&
  isInstant(value.at) &&
  isOptional(value.text, (one) => typeof one === "string") &&
  isOptional(value.photos, (one) => isWhole(one, 0));

const isBranchCaseDecision = (value: unknown) =>
  isObject(value) &&
  isText(value.outcome) &&
  typeof value.message === "string" &&
  isInstant(value.decided_at) &&
  isOptional(value.not_paid_xof, (one) => isWhole(one, 1));

/** `GET /v1/branches/{branch_id}/support-cases/{case_id}`, and every write's answer (M19): a case that's decided, or
 * contested, says what was decided. */
export const isBranchCase = (value: unknown): value is BranchCaseBody =>
  isBranchCaseHead(value) &&
  isOptional(value.statement, (one) => typeof one === "string") &&
  Array.isArray(value.evidence) &&
  isListOf(value.history, isBranchCaseStep) &&
  (value.state === "resolved" || value.state === "appealed"
    ? isBranchCaseDecision(value.decision)
    : value.decision === undefined) &&
  typeof value.can_add === "boolean" &&
  typeof value.can_appeal === "boolean" &&
  isInstant(value.server_time);

/** `GET /v1/branches/{branch_id}/support-cases`: those whose question waits first (the server's order). */
export const isBranchCasePage = (value: unknown): value is BranchCasePageBody =>
  isPageOf(value, isBranchCaseHead) && isObject(value) && isInstant(value.server_time);

/** `GET /v1/branches/{branch_id}/payouts` (M18): one `paid` has the partner's own time (T34). */
export const isBranchPayoutPage = (value: unknown): value is BranchPayoutPageBody =>
  isPageOf(
    value,
    (one) =>
      isObject(one) &&
      isText(one.id) &&
      isText(one.reference) &&
      typeof one.simulated === "boolean" &&
      isText(one.state) &&
      isWhole(one.amount_xof, 1) &&
      isInstant(one.prepared_at) &&
      (one.state === "paid" ? isInstant(one.paid_at) : one.paid_at === undefined),
  ) &&
  isObject(value) &&
  isInstant(value.server_time);

/** A number as it's shown: its last two digits, nothing more of it (T13). */
const isTwoDigits = (value: unknown): value is string => typeof value === "string" && /^[0-9]{2}$/.test(value);

/** `GET /v1/merchants/{merchant_id}/payout-account` (M18), and what a change answers: a `verified` account has the
 * partner's own time. */
export const isPayoutAccountView = (value: unknown): value is PayoutAccountViewBody =>
  isObject(value) &&
  isOptional(
    value.account,
    (one) =>
      isObject(one) &&
      isText(one.network) &&
      isTwoDigits(one.number_suffix) &&
      isText(one.state) &&
      isInstant(one.changed_at) &&
      (one.state === "verified" ? isInstant(one.verified_at) : one.verified_at === undefined) &&
      isOptional(one.payouts_wait_until, isInstant),
  ) &&
  isListOf(value.networks, (one) => isObject(one) && isText(one.id) && isText(one.name)) &&
  isListOf(value.holders, isText) &&
  typeof value.simulated === "boolean" &&
  isInstant(value.server_time);

/** `POST /v1/merchants/{merchant_id}/payout-account/codes`: a code is on its way. */
export const isPayoutAccountCode = (value: unknown): value is PayoutAccountCodeBody =>
  isObject(value) &&
  isText(value.challenge_id) &&
  isTwoDigits(value.phone_suffix) &&
  isInstant(value.expires_at) &&
  isInstant(value.resend_available_at) &&
  isInstant(value.server_time);

/** The branch's own answer to one buyer (M09). */
const isBranchPriceAnswer = (value: unknown) =>
  isObject(value) &&
  isText(value.id) &&
  isWhole(value.version, 1) &&
  oneOf("held", "withdrawn")(value.state) &&
  isWhole(value.amount_xof, 1) &&
  isInstant(value.answered_at) &&
  isInstant(value.expires_at);

/** `GET /v1/branches/{branch_id}/price-inquiries` (M09): a pack, those who ask for its price, and the branch's
 * own line for it. The row never names more buyers than ask. */
export const isBranchPriceInquiryPage = (value: unknown): value is BranchPriceInquiryPageBody =>
  isPageOf(
    value,
    (one) =>
      isObject(one) &&
      isVariantSummary(one.variant) &&
      isWhole(one.waiting, 0) &&
      isListOf(
        one.askers,
        (asker) =>
          isObject(asker) &&
          isText(asker.inquiry_id) &&
          isInstant(asker.asked_at) &&
          isInstant(asker.expires_at) &&
          isOptional(asker.answer, isBranchPriceAnswer),
      ) &&
      isWhole(one.asker_count, (one.askers as unknown[]).length) &&
      isBranchPrice(one.price),
  ) &&
  isObject(value) &&
  isBranchRef(value.branch) &&
  isInstant(value.server_time);

/** `answerPriceInquiry` and `withdrawPriceAnswer` (M09). */
export const isPriceAnswerResult = (value: unknown): value is PriceAnswerResultBody =>
  isObject(value) && isBranchPriceAnswer(value.answer) && isInstant(value.server_time);

/** `GET /v1/branches/{branch_id}/purchases/{id}` and `POST /v1/purchases/{id}/redeem` (M17): a purchase
 * at the counter, its receipt once handed over (the contract's `PurchaseState`: "collected: handed
 * over, with its receipt", so one collected without it is refused) and the role that confirmed it. No
 * code (T13). */
export const isBranchPurchase = (value: unknown): value is BranchPurchaseBody =>
  isObject(value) &&
  isText(value.id) &&
  typeof value.reference === "string" &&
  RESERVATION_REFERENCE.test(value.reference) &&
  oneOf(...PURCHASE_STATES)(value.state) &&
  isBranchRef(value.branch) &&
  isReservedProduct(value.product) &&
  isWhole(value.quantity, 1) &&
  isWhole(value.amount_due_xof, 0) &&
  typeof value.on_hold === "boolean" &&
  isText(value.reservation_id) &&
  isInstant(value.deadline) &&
  (value.state === "collected" ? isReceipt(value.receipt) : isOptional(value.receipt, isReceipt)) &&
  isOptional(value.handed_over_by, oneOf("owner", "cashier")) &&
  isOptional(value.campaign, (plan) => isPlanSale(plan, value)) &&
  isInstant(value.server_time);

/** `getVoiceConsent`, `recordVoiceConsent`, `withdrawVoiceConsent`: the account's consent, with the
 * disclosure in force, whose words the app holds by version (FQ96). */
export const isVoiceConsent = (value: unknown): value is VoiceConsentBody =>
  isObject(value) &&
  oneOf("none", "given", "withdrawn")(value.state) &&
  isWhole(value.disclosure_version, 1) &&
  isOptional(value.given_version, (one) => isWhole(one, 1)) &&
  typeof value.current === "boolean" &&
  isOptional(value.given_at, isInstant) &&
  isOptional(value.withdrawn_at, isInstant);

/** `createIntentGuidanceRecording`: where to put one recording, an https URL only, as an upload's
 * (isTicket); the screens never see it (src/api/voice.ts). */
export const isVoiceTicket = (value: unknown): value is VoiceTicketBody =>
  isObject(value) &&
  isText(value.recording_id) &&
  typeof value.upload_url === "string" &&
  /^https:\/\/[^/?#@\s]+\/\S*$/.test(value.upload_url) &&
  isListOf(value.headers, isHeader) &&
  isInstant(value.expires_at);

/** `transcribeIntentGuidanceRecording`: the transcript, for its owner alone (T70), at most a
 * message's 500 characters, so it can be sent back unedited. */
export const isVoiceTranscript = (value: unknown): value is VoiceTranscriptBody =>
  isObject(value) && isText(value.recording_id) && isText(value.text) && value.text.length <= 500;

/** A Plan d'offre before it's decided or cancelled: only then does it have a price « provisoire » (T37). */
const UNDECIDED = ["scheduled", "open", "verifying"];

/** What a plan sells, as it was published (T72). */
const isCampaignProduct = (value: unknown) =>
  isObject(value) && isVariantSummary(value.variant) && oneOf("new", "used")(value.condition);

/** The most pieces one buyer may take (ADR-095). An answer kept with its command from before that doesn't say it: one each
 * (`atMostEach`). */
const isMostEach = (value: unknown) => isOptional(value, (one) => isWhole(one, 1));
export const atMostEach = ({ max_each }: { max_each?: number }): number => max_each ?? 1;
/** How many pieces a place, a sale or a payment is for: the same. */
const isQuantity = (value: unknown) => isOptional(value, (one) => isWhole(one, 1));
export const piecesOf = ({ quantity }: { quantity?: number }): number => quantity ?? 1;

/** A Plan d'offre as a line has it (B15; T28, T36 to T38, T44): one price at most, provisional or final, always
 * with its maximum and what is paid now, whose fees are apart. */
export const isCampaignCard = (value: unknown): value is Record<string, unknown> => {
  if (!isObject(value)) return false;
  const { product, shop, upfront } = value;
  return (
    isText(value.id) &&
    oneOf(...UNDECIDED, "successful", "unsuccessful", "cancelled")(value.state) &&
    typeof value.simulated === "boolean" &&
    value.currency === "XOF" &&
    isCampaignProduct(product) &&
    isObject(shop) &&
    isText(shop.public_id) &&
    isText(shop.name) &&
    isRef(shop.zone) &&
    typeof value.full_for_now === "boolean" &&
    typeof value.suspended === "boolean" &&
    isMostEach(value.max_each) &&
    isWhole(value.confirmed, 0) &&
    isWhole(value.places, value.confirmed as number) &&
    ((value.max_each ?? 1) as number) <= (value.places as number) &&
    (value.state === "open"
      ? value.full_for_now || (value.confirmed as number) < (value.places as number)
      : !value.full_for_now) &&
    isWhole(value.minimum, 1) &&
    (value.minimum as number) <= (value.places as number) &&
    (value.state !== "successful" || (value.confirmed as number) >= (value.minimum as number)) &&
    (value.state !== "unsuccessful" || (value.confirmed as number) < (value.minimum as number)) &&
    isWhole(value.maximum_xof, 1) &&
    (UNDECIDED.includes(value.state as string)
      ? isWhole(value.provisional_xof, 1) && (value.provisional_xof as number) <= (value.maximum_xof as number)
      : value.provisional_xof === undefined) &&
    (value.state === "successful"
      ? isWhole(value.final_xof, 1) && (value.final_xof as number) <= (value.maximum_xof as number)
      : value.final_xof === undefined) &&
    isObject(upfront) &&
    oneOf("deposit", "full")(upfront.kind) &&
    isWhole(upfront.amount_xof, 1) &&
    isWhole(upfront.fees_xof, 0) &&
    upfront.total_xof === (upfront.amount_xof as number) + (upfront.fees_xof as number) &&
    // The lowest its price can go, from a server that says it on a card.
    (value.lowest_xof === undefined ||
      (isWhole(value.lowest_xof, 1) &&
        (value.lowest_xof as number) <= ((value.provisional_xof ?? value.final_xof ?? value.maximum_xof) as number))) &&
    (upfront.kind === "full"
      ? upfront.amount_xof === value.maximum_xof
      : (upfront.amount_xof as number) < (value.maximum_xof as number) &&
        (upfront.amount_xof as number) <=
          ((value.provisional_xof ?? value.final_xof ?? value.maximum_xof) as number)) &&
    isInstant(value.opens_at) &&
    isInstant(value.closes_at) &&
    follows(value.opens_at, value.closes_at)
  );
};

/** One instant is before another. */
const follows = (first: unknown, then: unknown) => Date.parse(first as string) < Date.parse(then as string);

/** `GET /v1/campaigns` (B15). */
export const isCampaignPage = (value: unknown): value is CampaignPageBody =>
  isPageOf(value, isCampaignCard) && isObject(value) && isInstant(value.server_time);

const isCampaignTier = (value: unknown) =>
  isObject(value) &&
  isWhole(value.from, 1) &&
  isWhole(value.to, value.from as number) &&
  isWhole(value.unit_xof, 1) &&
  typeof value.current === "boolean";

/** A plan's steps (T31): up to its last place without a gap, each price lower than the one before. They start at one
 * buyer, or at the fewest the plan needs, since below that nobody buys (T36). */
const areSteps = (tiers: CampaignBody["tiers"], minimum: number, places: number) =>
  // One alone is a plan's whose minimum leaves room for no other.
  (tiers.length > 1 || tiers[0]?.from === minimum) &&
  tiers.every((one, index) => {
    const before = tiers[index - 1];
    return before === undefined
      ? one.from === 1 || one.from === minimum
      : one.from === before.to + 1 && one.unit_xof < before.unit_xof;
  }) &&
  tiers.at(-1)?.to === places;

/** The ladder (T31, T36): its first price the maximum, none under the deposit; the price now, or the final one, marked
 * on the step its confirmed payments reach, the first one until then, and on none once there's neither; the next price
 * that of the step after it, as long as someone may still join. */
function isLadder(plan: Record<string, unknown>): boolean {
  if (!isListOf(plan.tiers, isCampaignTier)) return false;
  const tiers = plan.tiers as CampaignBody["tiers"];
  const { confirmed, minimum, places, next, provisional_xof, final_xof, upfront } = plan as unknown as CampaignBody;
  const now = provisional_xof ?? final_xof;
  const reached = Math.max(tiers[0]?.from ?? 1, confirmed);
  const marked = tiers.filter((one) => one.current);
  const [current] = marked;
  const after =
    plan.state === "scheduled" || plan.state === "open" ? tiers.find((one) => one.from > reached) : undefined;
  return (
    areSteps(tiers, minimum, places) &&
    tiers[0]?.unit_xof === plan.maximum_xof &&
    (plan.lowest_xof === undefined || plan.lowest_xof === tiers.at(-1)?.unit_xof) &&
    (upfront.kind === "full" || tiers.every((one) => one.unit_xof >= upfront.amount_xof)) &&
    (now === undefined
      ? marked.length === 0
      : marked.length === 1 && current?.unit_xof === now && current.from <= reached && reached <= current.to) &&
    (after === undefined
      ? next === undefined
      : isObject(next) && next.unit_xof === after.unit_xof && next.missing === after.from - confirmed)
  );
}

/** What is left at the counter is the price without the deposit, now and at the maximum; nothing once it's all paid
 * online; and no longer said once the plan is decided (T39). */
function isLeft(plan: Record<string, unknown>): boolean {
  const { provisional_xof: now, maximum_xof: most, upfront, balance } = plan as unknown as CampaignBody;
  if (now === undefined) return balance === undefined;
  const left = (price: number) => (upfront.kind === "full" ? 0 : price - upfront.amount_xof);
  return isObject(balance) && balance.now_xof === left(now) && balance.most_xof === left(most);
}

/** Its instants, in their order: nobody leaves after the end, the price is set and collection starts after it (spec
 * §11; T1, T36). */
function areItsDates({
  state,
  closes_at,
  cancel_before,
  result_expected_at,
  decided_at,
  pickup,
}: Record<string, unknown>) {
  return (
    isInstant(closes_at) &&
    isInstant(cancel_before) &&
    !follows(closes_at, cancel_before) &&
    isInstant(result_expected_at) &&
    follows(closes_at, result_expected_at) &&
    (state === "successful" || state === "unsuccessful"
      ? isInstant(decided_at) && !follows(decided_at, closes_at)
      : isOptional(decided_at, isInstant)) &&
    isObject(pickup) &&
    isInstant(pickup.from) &&
    isInstant(pickup.until) &&
    follows(closes_at, pickup.from) &&
    follows(pickup.from, pickup.until)
  );
}

/** `GET /v1/campaigns/{campaign_id}` (B16). */
export const isCampaign = (value: unknown): value is CampaignBody =>
  isCampaignCard(value) &&
  areCatalogImages(value.images) &&
  isWhole(value.warranty_months, 0) &&
  isLadder(value) &&
  isLeft(value) &&
  areItsDates(value) &&
  isObject(value.pickup) &&
  isPickupPlace(value.pickup.place) &&
  isInstant(value.server_time);

/** A place in its plan: never more pieces than one buyer may take there, and paid for all of them or not at all, since
 * what's left is worked out from how many (T38, T39). Nothing is paid before the partner says so, nor once it took the
 * money back (T34). */
const isPlaceOf = (place: ParticipationBody, plan: Pick<CampaignBody, "max_each" | "upfront">) =>
  piecesOf(place) <= atMostEach(plan) &&
  (place.paid_xof === 0 || place.paid_xof === plan.upfront.amount_xof * piecesOf(place));

/** `GET /v1/me/campaigns/{campaign_id}`: the same plan, and whether its shop is outside the buyer's zones (T18). */
export const isMyCampaign = (value: unknown): value is MyCampaignBody => {
  if (!isObject(value)) return false;
  const { campaign, participation } = value;
  return (
    isCampaign(campaign) &&
    isOptional(
      participation,
      (one) => isParticipation(one) && one.campaign_id === campaign.id && isPlaceOf(one, campaign),
    ) &&
    typeof value.outside_my_zones === "boolean"
  );
};

/** Where a place stands and why one ended, as this version of the app knows them. Another passes, and is read as one
 * still being checked: never as confirmed, and never as free to pay again (src/api/plans.ts; T34, T35). */
export const PLACE_STATES = ["paying", "checking", "confirmed", "counted", "ended"] as const;
export const PLACE_ENDS = [
  "payment_failed",
  "not_confirmed",
  "no_place",
  "amount_mismatch",
  "buyer_cancelled",
  "payment_taken_back",
  "minimum_not_met",
  "plan_cancelled",
  "not_supplied",
  "dispute",
] as const;

/** A buyer's own place (T32). One that counts has its money by the partner's word, unless the partner took it back once
 * the product was collected: nothing is paid then, and the place still counts (T34, T36). */
export const isParticipation = (value: unknown): value is ParticipationBody =>
  isObject(value) &&
  isText(value.id) &&
  isText(value.campaign_id) &&
  isText(value.state) &&
  isOptional(value.ended_because, isText) &&
  isQuantity(value.quantity) &&
  isText(value.payment_id) &&
  isText(value.payment_state) &&
  isWhole(value.paid_xof, 0) &&
  isWhole(value.fees_xof, 0) &&
  typeof value.can_cancel === "boolean" &&
  isOptional(value.back_if_cancelled_xof, (one) => isWhole(one, 1)) &&
  isOptional(value.refund_state, isText) &&
  (!oneOf("confirmed", "counted")(value.state) ||
    (oneOf("confirmed", "to_verify")(value.payment_state) && isWhole(value.paid_xof, 1)) ||
    (value.state === "counted" &&
      value.payment_state === "reversed" &&
      value.paid_xof === 0 &&
      value.pickup_balance_xof === undefined)) &&
  isWhole(value.refund_owed_xof, 0) &&
  isWhole(value.refunded_xof, 0) &&
  isOptional(value.pickup_balance_xof, (one) => isWhole(one, 0)) &&
  isOptional(value.reservation_id, isText);

/** `joinCampaign` (T33): a place held and its payment started, or, `resumed`, the one this buyer already had (F01). */
export const isCampaignJoined = (value: unknown): value is CampaignJoinedBody =>
  isObject(value) &&
  isParticipation(value.participation) &&
  typeof value.resumed === "boolean" &&
  isInstant(value.server_time);

/** `GET /v1/me/participations`: the plans that run and this buyer's place in each. */
export const isMyParticipationPage = (value: unknown): value is MyParticipationPageBody =>
  isPageOf(
    value,
    (one) =>
      isObject(one) &&
      isCampaignCard(one.campaign) &&
      isParticipation(one.participation) &&
      one.participation.campaign_id === one.campaign.id &&
      isPlaceOf(one.participation, one.campaign as Pick<CampaignBody, "max_each" | "upfront">),
  ) &&
  isObject(value) &&
  isInstant(value.server_time);

/** `cancelParticipation` (F06): the place as it is once left. */
export const isParticipationCancelled = (value: unknown): value is ParticipationCancelledBody =>
  isObject(value) && isParticipation(value.participation) && isInstant(value.server_time);

/** `createCampaignQuote` (B17; T33, T38, T39): what joining commits to, each sum for all its pieces. What is paid now is
 * the product's part and the fees, apart; the rest is the price without it, now and at the maximum; and there's a network
 * to pay with. */
export const isCampaignQuote = (value: unknown): value is CampaignQuoteBody => {
  if (!isObject(value)) return false;
  const { shop, pickup, networks } = value;
  const { due_now_xof: due, fees_now_xof: fees, kind, balance } = value as CampaignQuoteBody;
  const { maximum_xof: most, provisional_xof: now } = value as CampaignQuoteBody;
  const left = (price: number) => (kind === "full" ? 0 : price - due);
  return (
    isText(value.id) &&
    isText(value.campaign_id) &&
    typeof value.terms_hash === "string" &&
    /^[0-9a-f]{64}$/.test(value.terms_hash) &&
    typeof value.simulated === "boolean" &&
    isObject(shop) &&
    isText(shop.public_id) &&
    isText(shop.name) &&
    isRef(shop.zone) &&
    isWhole(value.quantity, 1) &&
    oneOf("deposit", "full")(kind) &&
    isWhole(most, 1) &&
    isWhole(now, 1) &&
    now <= most &&
    isWhole(due, 1) &&
    (kind === "full" ? due === most : due <= now) &&
    isWhole(fees, 0) &&
    value.total_now_xof === due + fees &&
    isObject(balance) &&
    balance.now_xof === left(now) &&
    balance.most_xof === left(most) &&
    isListOf(networks, isRef) &&
    (networks as unknown[]).length > 0 &&
    isObject(pickup) &&
    isPickupPlace(pickup.place) &&
    isInstant(pickup.from) &&
    isInstant(pickup.until) &&
    isOptional(value.address_changed, (changed) => typeof changed === "boolean") &&
    typeof value.outside_my_zones === "boolean" &&
    isInstant(value.cancel_before) &&
    isInstant(value.expires_at) &&
    isInstant(value.server_time)
  );
};

const isBounds = (value: unknown, least: string, most: string) =>
  isObject(value) && isWhole(value[least], 1) && isWhole(value[most], value[least] as number);

/** `GET /v1/branches/{branch_id}/campaign-readiness` (M13; spec §18): whether the shop may publish, and what a plan may
 * be. It may only when nothing is missing and the address's own check, if it has one, is done (FQ146). */
export const isCampaignReadiness = (value: unknown): value is CampaignReadinessBody => {
  if (!isObject(value) || !isEligibility(value.eligibility)) return false;
  const { can_publish, eligibility, check_state, limits } = value as CampaignReadinessBody;
  return (
    isOptional(check_state, isCheckState) &&
    can_publish === (eligibility.status === "eligible" && (check_state === undefined || check_state === "approved")) &&
    isBounds(limits, "places_min", "places_max") &&
    isWhole(limits.max_each, 1) &&
    isBounds(limits, "tiers_min", "tiers_max") &&
    isBounds(limits, "runs_days_min", "runs_days_max") &&
    isBounds(limits, "pickup_days_min", "pickup_days_max") &&
    isWhole(limits.pickup_within_days, 1) &&
    isWhole(limits.pickup_days_usual, limits.pickup_days_min) &&
    limits.pickup_days_usual <= limits.pickup_days_max &&
    isInstant(value.server_time)
  );
};

/** One reason a draft can't be published. A field or a reason of a later version passes: the page says it in general
 * words, and publishes nothing. */
const isTermsProblem = (value: unknown) =>
  isObject(value) &&
  isText(value.field) &&
  isText(value.problem) &&
  isOptional(value.row, (one) => isWhole(one, 1)) &&
  isOptional(value.least, (one) => isWhole(one, 0)) &&
  isOptional(value.most, (one) => isWhole(one, 0)) &&
  isOptional(value.earliest, isInstant) &&
  isOptional(value.latest, isInstant);

/** What a piece brings at one price: both parts make the price, and nothing else (T38). */
const isYield = (value: unknown) =>
  isObject(value) &&
  isWhole(value.from, 1) &&
  isWhole(value.unit_xof, 1) &&
  isWhole(value.online_xof, 1) &&
  isWhole(value.counter_xof, 0) &&
  value.unit_xof === (value.online_xof as number) + (value.counter_xof as number);

/** The terms as they'd be published: their steps, none under the deposit (T31); one payment for everyone (T32); the
 * collection after the end. */
function isWillSay(value: unknown): boolean {
  if (!isObject(value) || !isListOf(value.tiers, isCampaignTier) || !isObject(value.upfront)) return false;
  const { places, minimum, tiers, upfront, closes_at, cancel_before, pickup } = value as NonNullable<
    CampaignPreviewBody["will_say"]
  >;
  const most = tiers[0]?.unit_xof ?? 0;
  return (
    isWhole(places, 2) &&
    isWhole(value.max_each, 1) &&
    (value.max_each as number) <= places &&
    isWhole(minimum, 1) &&
    minimum <= places &&
    isWhole(value.warranty_months, 0) &&
    tiers.length > 1 &&
    areSteps(tiers, minimum, places) &&
    oneOf("deposit", "full")(upfront.kind) &&
    isWhole(upfront.amount_xof, 1) &&
    isWhole(upfront.fees_xof, 0) &&
    upfront.total_xof === upfront.amount_xof + upfront.fees_xof &&
    (upfront.kind === "full"
      ? upfront.amount_xof === most
      : tiers.every((one) => one.unit_xof >= upfront.amount_xof)) &&
    isInstant(closes_at) &&
    isInstant(cancel_before) &&
    !follows(closes_at, cancel_before) &&
    isObject(pickup) &&
    isInstant(pickup.from) &&
    isInstant(pickup.until) &&
    follows(closes_at, pickup.from) &&
    follows(pickup.from, pickup.until)
  );
}

/** `POST /v1/branches/{branch_id}/campaign-previews` (M13; T31): what's wrong with a draft; and, with nothing wrong
 * alone, what buyers will read and the hash that names it. */
export const isCampaignPreview = (value: unknown): value is CampaignPreviewBody =>
  isObject(value) &&
  isCampaignProduct(value.product) &&
  typeof value.simulated === "boolean" &&
  value.currency === "XOF" &&
  isWhole(value.free_units, 0) &&
  isListOf(value.problems, isTermsProblem) &&
  isOptional(
    value.deposit,
    (one) => isBounds(one, "least_xof", "most_xof") && isObject(one) && isWhole(one.step_xof, 1),
  ) &&
  isListOf(value.yields, isYield) &&
  ((value.problems as unknown[]).length === 0
    ? isWillSay(value.will_say) &&
      typeof value.terms_hash === "string" &&
      /^[0-9a-f]{64}$/.test(value.terms_hash) &&
      (value.yields as unknown[]).length > 0
    : value.will_say === undefined && value.terms_hash === undefined) &&
  isInstant(value.server_time);

/** `POST /v1/branches/{branch_id}/campaigns`: the plan published, by what its confirmation says of it. An answer that
 * came is never taken for a lost one because of the rest, which M14 reads (`isBranchPlan`; T54). */
export const isBranchCampaign = (value: unknown): value is BranchCampaignBody =>
  isObject(value) &&
  isText(value.id) &&
  oneOf(...UNDECIDED, "successful", "unsuccessful", "cancelled")(value.state) &&
  isCampaignProduct(value.product) &&
  isWhole(value.places, 2) &&
  isInstant(value.closes_at) &&
  isInstant(value.server_time);

/** One of a shop's own plans, on its line in Produits (slice 8; M14; T28, T37): its three figures are its places as long as
 * anyone may join, nobody joins after the end, and its price is provisional or final, never both. Why it takes nobody
 * new may be a later version's word: it still does. */
const isBranchPlanCard = (value: unknown): value is Record<string, unknown> => {
  if (!isObject(value)) return false;
  const { state, confirmed, being_paid, free, places, minimum, maximum_xof: most } = value;
  if (![confirmed, being_paid, free].every((one) => isWhole(one, 0)) || !isWhole(places, 2)) return false;
  const total = (confirmed as number) + (being_paid as number) + (free as number);
  const undecided = UNDECIDED.includes(state as string);
  const price = (one: unknown) => isWhole(one, 1) && (one as number) <= (most as number);
  return (
    isText(value.id) &&
    oneOf(...UNDECIDED, "successful", "unsuccessful", "cancelled")(state) &&
    typeof value.simulated === "boolean" &&
    value.currency === "XOF" &&
    isCampaignProduct(value.product) &&
    (state === "open" || state === "scheduled" ? total === places : total <= (places as number) && free === 0) &&
    (undecided || being_paid === 0) &&
    isMostEach(value.max_each) &&
    ((value.max_each ?? 1) as number) <= (places as number) &&
    isWhole(minimum, 1) &&
    (minimum as number) <= (places as number) &&
    (state !== "successful" || (confirmed as number) >= (minimum as number)) &&
    (state !== "unsuccessful" || (confirmed as number) < (minimum as number)) &&
    isWhole(most, 1) &&
    (undecided ? price(value.provisional_xof) : value.provisional_xof === undefined) &&
    (state === "successful" ? price(value.final_xof) : value.final_xof === undefined) &&
    isListOf(value.stops, isText) &&
    isInstant(value.opens_at) &&
    isInstant(value.closes_at) &&
    follows(value.opens_at, value.closes_at)
  );
};

/** `GET /v1/branches/{branch_id}/campaigns` (Produits). */
export const isBranchPlanPage = (value: unknown): value is BranchCampaignPageBody =>
  isPageOf(value, isBranchPlanCard) && isObject(value) && isInstant(value.server_time);

/** How many buyers those pieces have (ADR-095): each has one at least, and no more than the plan lets one take. */
const areTheirBuyers = (buyers: unknown, pieces: unknown, { max_each }: Record<string, unknown>) =>
  isWhole(pieces, 0) &&
  isWhole(buyers, 0) &&
  (buyers as number) <= (pieces as number) &&
  (pieces as number) <= (buyers as number) * ((max_each ?? 1) as number);

/** What went back is so many pieces' money. An answer kept from before ADR-095 doesn't say how many buyers had them: one
 * piece each. */
const isGivenBack = (plan: Record<string, unknown>, each: number) => {
  const { back_xof, back_buyers, confirmed, max_each } = plan;
  if (!isWhole(back_xof, 0) || (back_xof as number) % each !== 0) return false;
  const pieces = (back_xof as number) / each;
  return (
    pieces <= (confirmed as number) &&
    (back_buyers === undefined ? (max_each ?? 1) === 1 : areTheirBuyers(back_buyers, pieces, plan))
  );
};

/** What a plan that succeeded brings (M15; T36, T38): one price for everyone who bought, the pieces its count decided it
 * by, each buyer's purchase handed over, to hand over or ended, and what's left at the counter within what the counter
 * brings. */
const isPlanResult = (value: unknown, plan: Record<string, unknown>) =>
  isObject(value) &&
  value.final_xof === plan.final_xof &&
  value.pieces === plan.confirmed &&
  areTheirBuyers(value.buyers, value.pieces, plan) &&
  [value.online_xof, value.counter_xof, value.left_to_collect_xof].every((one) => isWhole(one, 0)) &&
  (value.left_to_collect_xof as number) <= (value.counter_xof as number) &&
  [value.to_hand_over, value.handed_over, value.late, value.on_hold, value.ended].every((one) => isWhole(one, 0)) &&
  (value.to_hand_over as number) + (value.handed_over as number) + (value.ended as number) === value.buyers &&
  (value.late as number) <= (value.to_hand_over as number) &&
  (value.on_hold as number) <= (value.to_hand_over as number);

/** `GET /v1/branches/{branch_id}/campaigns/{campaign_id}` and its cancellation (M14, M15): the plan with its terms; what a
 * cancellation gives back only while one is possible, what went back only when the money does, a result only with its
 * price (T36, T37). A buyer whose payment the partner took back while the plan is checked still counts for its price,
 * and has their money already; what goes back is always what was paid for each piece. */
export const isBranchPlan = (value: unknown): value is BranchCampaignBody => {
  if (!isBranchPlanCard(value) || !isObject(value.upfront)) return false;
  const { state, upfront, if_cancelled: stopped, cancelled } = value;
  const undecided = UNDECIDED.includes(state as string);
  return (
    isText(value.registration_id) &&
    isWhole(value.warranty_months, 0) &&
    oneOf("deposit", "full")(upfront.kind) &&
    isWhole(upfront.amount_xof, 1) &&
    isWhole(upfront.fees_xof, 0) &&
    isLadder(value) &&
    areItsDates(value) &&
    isObject(value.pickup) &&
    isPickupPlace(value.pickup.place) &&
    (undecided
      ? isObject(stopped) &&
        areTheirBuyers(stopped.buyers, stopped.pieces, value) &&
        (stopped.pieces === value.confirmed ||
          (state === "verifying" && (stopped.pieces as number) < (value.confirmed as number))) &&
        stopped.back_xof === (stopped.pieces as number) * (upfront.amount_xof as number)
      : stopped === undefined) &&
    (state === "unsuccessful" || state === "cancelled"
      ? isGivenBack(value, upfront.amount_xof as number)
      : value.back_xof === undefined && value.back_buyers === undefined) &&
    (state === "successful" ? isPlanResult(value.result, value) : value.result === undefined) &&
    (state === "cancelled"
      ? isObject(cancelled) && isInstant(cancelled.at) && isText(cancelled.by) && isOptional(cancelled.reason, isText)
      : cancelled === undefined) &&
    isOptional(value.stopped, (it) => isObject(it) && isInstant(it.at) && isText(it.reason)) &&
    isInstant(value.server_time)
  );
};

/** What a Plan d'achat wants (T64), and one thing it must be. */
const isWantedProduct = (value: unknown) =>
  isObject(value) &&
  oneOf("family", "variant")(value.kind) &&
  isText(value.entry_id) &&
  isText(value.title) &&
  isOptional(value.brand, isText) &&
  isOptional(value.image, isCatalogImage);
const isWantedDetail = (value: unknown) =>
  isObject(value) &&
  oneOf("choice", "number", "boolean")(value.type) &&
  isText(value.key) &&
  isText(value.label) &&
  isText(value.display) &&
  isTypedValue(value.type, value.value) &&
  (value.type !== "number" || oneOf("equal", "at_least", "at_most")(value.comparison));

/** What people want, as buyers and shops both read it (T12, T29): a price nobody sells at. */
const isWantedTerms = (value: unknown): value is Fields =>
  isObject(value) &&
  isText(value.id) &&
  isWantedProduct(value.product) &&
  isListOf(value.details, isWantedDetail) &&
  oneOf("new", "used", "either")(value.condition) &&
  isWhole(value.desired_xof, 1) &&
  isOptional(value.creator_name, isText) &&
  isInstant(value.ends_at);

/** A Plan d'achat on a line (B15; T12, T29): people who want it, never pieces. */
const isBuyingPlanLine = (value: unknown): value is Fields =>
  isWantedTerms(value) &&
  oneOf("open", "closed", "removed")(value.state) &&
  isWhole(value.interested, 0) &&
  isWhole(value.proposals, 0) &&
  typeof value.takes_members === "boolean" &&
  (value.state === "open" || !value.takes_members) &&
  isOptional(value.ended_at, isInstant);

/** One that a branch could answer (M23): how many could collect in its zone. */
const isBranchBuyingPlanLine = (value: unknown): value is Fields =>
  isWantedTerms(value) && isRef(value.zone) && isWhole(value.interested_here, 0);

/** `GET /v1/branches/{branch_id}/buying-plans` (Espace Pro's Accueil). */
export const isBranchBuyingPlanPage = (value: unknown): value is BranchBuyingPlanPageBody =>
  isPageOf(value, (one) => isBranchBuyingPlanLine(one) && typeof one.answered === "boolean") &&
  isObject(value) &&
  isInstant(value.server_time);

/** `GET /v1/branches/{branch_id}/buying-plans/{buying_plan_id}`, and « Proposer mon plan en cours » (M23): never more people here
 * than everywhere, and a product of the branch's that fits. */
export const isBranchBuyingPlan = (value: unknown): value is BranchBuyingPlanBody =>
  isBranchBuyingPlanLine(value) &&
  areCatalogImages(value.images) &&
  isWhole(value.interested, 0) &&
  (value.interested_here as number) <= (value.interested as number) &&
  isListOf(value.zones, (one) => isObject(one) && isRef(one.zone) && isWhole(one.interested, 0)) &&
  isListOf(
    value.matches,
    (one) =>
      isObject(one) &&
      isText(one.registration_id) &&
      isCampaignProduct({ variant: one.variant, condition: one.condition }) &&
      isOptional(one.campaign, (it) => isObject(it) && isText(it.id) && typeof it.can_answer === "boolean"),
  ) &&
  (value.matches as unknown[]).length > 0 &&
  isOptional(value.answer, (it) => isObject(it) && isText(it.campaign_id) && isInstant(it.answered_at)) &&
  isInstant(value.server_time);

/** `GET /v1/buying-plans` (B15). */
export const isBuyingPlanPage = (value: unknown): value is BuyingPlanPageBody =>
  isPageOf(value, isBuyingPlanLine) && isObject(value) && isInstant(value.server_time);

/** `GET /v1/buying-plans/{buying_plan_id}` (B33). */
export const isBuyingPlan = (value: unknown): value is BuyingPlanBody =>
  isBuyingPlanLine(value) &&
  areCatalogImages(value.images) &&
  isListOf(value.zones, isRef) &&
  isInstant(value.server_time);

const isBuyingPlanRole = oneOf("creator", "member");

/** `GET /v1/me/buying-plans`: those they started or joined. */
export const isMyBuyingPlanPage = (value: unknown): value is MyBuyingPlanPageBody =>
  isPageOf(
    value,
    (one) =>
      isObject(one) &&
      isBuyingPlanLine(one.plan) &&
      isBuyingPlanRole(one.role) &&
      isOptional(one.last_proposal_at, isInstant),
  ) &&
  isObject(value) &&
  isInstant(value.server_time);

/** `GET /v1/me/buying-plans/{buying_plan_id}`: the same plan, with their own zones in it once they're in (T12). */
export const isMyBuyingPlan = (value: unknown): value is MyBuyingPlanBody =>
  isObject(value) &&
  isBuyingPlan(value.plan) &&
  isOptional(value.role, isBuyingPlanRole) &&
  (value.role === undefined ? value.zones === undefined : isListOf(value.zones, isRef)) &&
  isWhole(value.version, 1);

const isProposalPage = (value: unknown, item: (one: unknown) => boolean) =>
  isPageOf(value, item) && isObject(value) && isWhole(value.total, 0) && isInstant(value.server_time);

/** `GET /v1/buying-plans/{buying_plan_id}/proposals`, and the same for someone signed in (B34). */
export const isBuyingPlanProposalPage = (value: unknown): value is BuyingPlanProposalPageBody =>
  isProposalPage(value, isCampaignCard);
export const isMyBuyingPlanProposalPage = (value: unknown): value is MyBuyingPlanProposalPageBody =>
  isProposalPage(
    value,
    (one) =>
      isObject(one) &&
      isCampaignCard(one.campaign) &&
      isOptional(one.in_my_zones, isFlag) &&
      isOptional(one.participation_state, isText),
  );
