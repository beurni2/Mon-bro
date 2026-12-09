// The app's guards on the answers it reads: each checks what the screens rely on and lets a field
// it doesn't know pass, since answers may gain fields (the contract's rule). An answer that fails
// its guard is refused like any other, never trusted. tests/api-shapes.test.ts checks every guard
// against the contract's own examples. Each slice adds the guards of the operations its screens read.
import type { Static } from "typebox";
import type { CategoryList, LocalityList, Me, ProContext, ZoneList } from "@monbro/contracts";

export type MeBody = Static<typeof Me>;
export type ProBody = Static<typeof ProContext>;
export type LocalityListBody = Static<typeof LocalityList>;
export type ZoneListBody = Static<typeof ZoneList>;
export type CategoryListBody = Static<typeof CategoryList>;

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
