// The app's guards on the answers it reads: each checks what the screens rely on and lets a field
// it doesn't know pass, since answers may gain fields (the contract's rule). An answer that fails
// its guard is refused like any other, never trusted. tests/api-shapes.test.ts checks every guard
// against the contract's own examples. Each slice adds the guards of the operations its screens read.
import type { Static } from "typebox";
import type {
  Branch,
  CategoryList,
  LocalityList,
  Me,
  Merchant,
  ProContext,
  Upload,
  UploadTicket,
  Verification,
  ZoneList,
} from "@monbro/contracts";

export type MeBody = Static<typeof Me>;
export type ProBody = Static<typeof ProContext>;
export type MerchantBody = Static<typeof Merchant>;
export type VerificationBody = Static<typeof Verification>;
export type BranchBody = Static<typeof Branch>;
export type LocalityListBody = Static<typeof LocalityList>;
export type ZoneListBody = Static<typeof ZoneList>;
export type CategoryListBody = Static<typeof CategoryList>;
export type TicketBody = Static<typeof UploadTicket>;
export type UploadBody = Static<typeof Upload>;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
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
  isListOf(value.capabilities, isText);

const isInvitation = (value: unknown) =>
  isObject(value) &&
  isText(value.grant_id) &&
  isMerchantRef(value.merchant) &&
  isBranchRef(value.branch) &&
  isText(value.role);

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
    oneOf("verification_document", "branch_photo", "catalog_photo")(value.purpose) &&
    oneOf(...UPLOAD_TYPES)(value.content_type) &&
    oneOf("pending", "processing", "ready", "rejected")(value.status) &&
    isOptional(value.rejection, oneOf("type", "size", "unreadable")) &&
    isInstant(value.created_at) &&
    isOptional(value.ready_at, isInstant)
  );
}
