// Which Studio roles may call each Studio operation Studio uses (spec §32; the contract's
// `studioRoles`). Studio shows a destination or an action only to the roles that may use it
// (ux §01: "Hide actions outside the operator's role"). Hiding isn't the guard: the API answers
// FORBIDDEN to anyone else (T6), and the page shows the refused state.
// The map is Studio's own, so the contract's fixtures stay out of Studio's server; src/roles.test.ts
// checks it against the contract's operations, so a role changed there fails Studio's tests.
import type { OverviewBody } from "./api.ts";
import { t } from "./strings.ts";

export type StudioRole = OverviewBody["viewer_roles"][number];

export const OPERATION_ROLES = {
  getStudioOverview: ["admin", "support", "finance"],
  listStudioLocalities: ["admin", "support"],
  previewGeographyChange: ["admin"],
  applyGeographyChange: ["admin"],
  listGeographyChanges: ["admin", "support"],
  listStudioShops: ["admin", "support"],
  getStudioShop: ["admin", "support"],
  listStudioBranchProducts: ["admin", "support"],
  getStudioVerification: ["admin", "support"],
  createDocumentReadUrl: ["admin"],
  decideVerification: ["admin"],
  listStudioBranchChecks: ["admin", "support"],
  getStudioBranchCheck: ["admin", "support"],
  decideBranchCheck: ["admin"],
  recordVerifiedOwnerName: ["admin"],
  getStudioCatalogProposal: ["admin"],
  decideCatalogSubmission: ["admin"],
  listStudioCatalogSubmissions: ["admin"],
  getStudioCatalogSuggestion: ["admin"],
  decideCatalogSuggestion: ["admin"],
  previewVariantMerge: ["admin"],
  mergeVariants: ["admin"],
  listFeatureSwitches: ["admin"],
  previewFeatureSwitch: ["admin"],
  applyFeatureSwitch: ["admin"],
  listFeatureSwitchChanges: ["admin"],
  listStudioStaff: ["admin"],
  listStudioCategories: ["admin"],
  listStudioCatalog: ["admin"],
  getStudioCatalogEntry: ["admin"],
  previewCatalogPublish: ["admin"],
  publishCatalogEntry: ["admin"],
  discardCatalogDraft: ["admin"],
  saveCatalogVersion: ["admin"],
  createCatalogFamily: ["admin"],
  createCatalogVariant: ["admin"],
  previewCatalogArchive: ["admin"],
  archiveCatalogEntry: ["admin"],
  followDailyPack: ["admin"],
  previewDailyPackStop: ["admin"],
  stopDailyPack: ["admin"],
  createStudioCategory: ["admin"],
  getStudioCategory: ["admin"],
  saveCategorySchemaDraft: ["admin"],
  publishCategorySchema: ["admin"],
  listStudioShopTypes: ["admin"],
  createShopType: ["admin"],
  updateShopType: ["admin"],
  previewShopType: ["admin"],
  listStudioVocabulary: ["admin"],
  getStudioVocabularyTerm: ["admin"],
  createStudioVocabularyTerm: ["admin"],
  updateStudioVocabularyTerm: ["admin"],
  retireStudioVocabularyTerm: ["admin"],
  searchStudioAccounts: ["support", "admin"],
  createStudioSupportCase: ["support", "admin"],
  openStudioAccount: ["support", "admin"],
  getStudioAccount: ["support", "admin"],
  revokeStudioAccountSessions: ["support", "admin"],
  recordStudioAccountRequest: ["support", "admin"],
  listStudioSupportCases: ["support", "finance", "admin"],
  getStudioSupportCase: ["support", "finance", "admin"],
  updateStudioSupportCase: ["support", "finance", "admin"],
  resolveStudioSupportCase: ["admin"],
  writeToStudioCaseShop: ["support", "finance", "admin"],
  promiseStudioCaseNews: ["support", "finance", "admin"],
  previewStudioCaseDecision: ["admin"],
  decideStudioCase: ["admin"],
  answerStudioShopAppeal: ["admin"],
  createStudioProofUpload: ["support", "finance", "admin"],
  getStudioProofUpload: ["support", "finance", "admin"],
  addStudioCaseProofs: ["support", "finance", "admin"],
  listStudioReviewReports: ["support", "admin"],
  getStudioReviewReport: ["support", "admin"],
  decideStudioReviewReport: ["admin"],
  listStudioIntentReports: ["support", "admin"],
  getStudioIntent: ["support", "admin"],
  previewStudioIntentRemoval: ["support", "admin"],
  dismissStudioIntentReports: ["admin"],
  removeStudioIntent: ["admin"],
  listStudioMessageReports: ["support", "admin"],
  getStudioMessageReport: ["support", "admin"],
  decideStudioMessageReport: ["admin"],
  listStudioDetailsReports: ["support", "admin"],
  getStudioDetailsReport: ["support", "admin"],
  getStudioDetailsRecording: ["support", "admin"],
  decideStudioDetailsReport: ["admin"],
  listStudioBuyingPlans: ["support", "admin"],
  listStudioBuyingPlanReports: ["support", "admin"],
  getStudioBuyingPlan: ["support", "admin"],
  decideStudioBuyingPlan: ["admin"],
  listStudioPriceChecks: ["support", "admin"],
  listStudioPriceDrops: ["support", "admin"],
  showStudioPriceDrop: ["admin"],
  getStudioPriceCheck: ["support", "admin"],
  recordStudioPriceCheck: ["admin"],
  listStudioCampaigns: ["admin", "support", "finance"],
  getStudioCampaign: ["admin", "support", "finance"],
  decideStudioCampaign: ["admin"],
  listStudioPaymentsToCheck: ["admin", "finance"],
  searchStudioPayments: ["admin", "finance"],
  getStudioPayment: ["admin", "finance"],
  checkStudioPayment: ["admin", "finance"],
  listStudioRefunds: ["admin", "finance"],
  getStudioRefund: ["admin", "finance"],
  reconcileStudioRefund: ["admin", "finance"],
  relaunchStudioRefund: ["admin", "finance"],
  followStudioRefund: ["admin", "finance"],
  listStudioPayouts: ["admin", "finance"],
  getStudioPayout: ["admin", "finance"],
  reconcileStudioPayout: ["admin", "finance"],
  previewStudioPayouts: ["admin", "finance"],
  sendStudioPayouts: ["admin", "finance"],
  listStudioHeldSales: ["admin", "finance"],
  listStudioStatements: ["admin", "finance"],
  getStudioStatement: ["admin", "finance"],
  listStudioDifferences: ["admin", "finance"],
  getStudioDifference: ["admin", "finance"],
  reconcileStudioDifference: ["admin", "finance"],
  followStudioDifference: ["admin", "finance"],
  addStudioDifferenceProofs: ["admin", "finance"],
  giveBackStudioDifference: ["admin", "finance"],
  proposeStudioDifferenceCorrection: ["admin", "finance"],
  proposeStudioCaseCorrection: ["admin", "finance"],
  decideStudioCorrection: ["admin", "finance"],
  createStudioCatalogUpload: ["admin"],
  listStudioCatalogImages: ["admin"],
  getStudioCatalogImage: ["admin"],
  createCatalogImageReadUrl: ["admin"],
  decideCatalogImage: ["admin"],
  revokeCatalogImage: ["admin"],
  getStudioAiModels: ["admin"],
  getStudioAiBudget: ["admin", "finance"],
  getStudioServiceHealth: ["admin"],
  getStudioAiUsage: ["admin", "finance"],
  listStudioUnmetSearches: ["admin", "support"],
  getStudioCatalogMeasures: ["admin"],
  listStudioIndexingJobs: ["admin"],
  getStudioIndexingJob: ["admin"],
  retryStudioIndexingJob: ["admin"],
  getStudioReindex: ["admin"],
} as const satisfies Readonly<Record<string, readonly StudioRole[]>>;

export type StudioOperation = keyof typeof OPERATION_ROLES;

/** True when one of the viewer's roles may call the operation, false while the roles are unknown (null).
 * A page's action is offered then all the same (`roles === null || allows(…)`), since "reserved to an
 * administrator" would be said to one: the API refuses whoever may not (T6). */
export function allows(roles: readonly StudioRole[] | null, operation: StudioOperation): boolean {
  if (roles === null) return false;
  const permitted: readonly StudioRole[] = OPERATION_ROLES[operation];
  return roles.some((role) => permitted.includes(role));
}

/** Whether finance is an operator's only role: it reads the cases about money alone, and has their count (FQ71). */
export const financeAlone = (roles: readonly StudioRole[]): boolean =>
  roles.length > 0 && roles.every((role) => role === "finance");

/** The roles that may call one operation at least, for a refusal that names them. */
export function operationRoles(operations: readonly StudioOperation[]): readonly StudioRole[] {
  return [...new Set(operations.flatMap((operation): readonly StudioRole[] => OPERATION_ROLES[operation]))];
}

/** Every role Studio's map names. */
const KNOWN: ReadonlySet<string> = new Set(Object.values(OPERATION_ROLES).flat());

/** The roles Studio's map names, for what goes to the browser (T9): nothing else the overview
 * might hold. */
export function knownRoles(roles: readonly StudioRole[]): readonly StudioRole[] {
  return roles.filter((role) => KNOWN.has(role));
}

const ALL = new Intl.ListFormat("fr-FR", { style: "long", type: "conjunction" });
const EITHER = new Intl.ListFormat("fr-FR", { style: "long", type: "disjunction" });

/** The roles' names, "Administration et Finances" (`all`) or "Administration ou Support" (`either`). */
export function roleNames(roles: readonly StudioRole[], join: "all" | "either" = "all"): string {
  const names = roles.map((role) => t(`overview.role.${role}`));
  return (join === "all" ? ALL : EITHER).format(names);
}

/** An operator with their roles, "Ben · Administration"; the roles alone while their account has no name. */
export function operatorWords(name: string | null, roles: readonly StudioRole[]): string {
  const words = roleNames(roles);
  return name === null ? words : t("access.operator", { name, roles: words });
}
