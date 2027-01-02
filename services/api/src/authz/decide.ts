// The authorization module (T6, T7, T20; spec §18, §32; docs/TECH-DESIGN.md section 6): the one
// place that answers "may this actor do this to this object, now". Every route, job, match,
// notification, search, public page and share card asks it; no handler re-implements a check.
//
// Its answers follow T7: UNAUTHENTICATED without the session the action needs; FORBIDDEN only for an
// action on an object the actor can already see; NOT_FOUND for everything else, the same answer as
// for a missing object, so it says nothing about what's hidden.
//
// The object's facts (its owner, its merchant, its branch) come from the database, read by the
// caller for the object the request names; never from the request itself. The actor's grants come
// from the database too (./actor.ts). The rules here are the contract's own
// (packages/contracts/src/operations/), each named with its operations. Answering requests,
// confirming prices, publishing a Plan d'offre, confirming a pickup and reading settlements come with
// the stages that build them (docs/plans/stage-0-schema.md).

import type { ServerNow } from "../time/clock.ts";
import type { Actor, StaffGrant, StaffRole, StudioRole } from "./actor.ts";
import { capabilitiesOf, type Capability } from "./capabilities.ts";

export type Refusal = "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND";
export type Decision = { readonly allowed: true } | { readonly allowed: false; readonly refusal: Refusal };

/** A branch as the database has it: read by its id, so its merchant is the branch's own, never the path's. */
export interface BranchFacts {
  readonly id: string;
  readonly merchantId: string;
}

/**
 * Whether guests read a branch's storefront (spec §18, §32: public active storefronts; FQ88), as the
 * database's `app.branch_published` answers it (db/migrations/0077): its merchant's verification approved
 * or restricted, and the branch judged with it or approved by its own check (FQ146), so the page shows only
 * "verified branch information" (spec §18). Written there alone, since a price counts by it too (./prices.ts),
 * and the eligibility predicate asks it first (T65).
 */
export interface StorefrontFacts {
  readonly published: boolean;
}

/**
 * What decides whether a branch's photos are public: its storefront's facts, and whether the branch or
 * its merchant is suspended from S14 (every feature switched off at either: db/migrations/0013
 * `app.branch_suspended`).
 */
export interface StorefrontPhotoFacts extends StorefrontFacts {
  readonly suspended: boolean;
}

/**
 * Whether a branch's attached photos are public (ADR-056; FQ89's default): while its storefront is
 * published (`StorefrontFacts`) and neither it nor its merchant is suspended. A suspension is how
 * Studio takes a shop's photos off the public page at once, for one it judges unfit, until the founder
 * answers FQ89; the storefront itself stays published, closed (spec §21), and lifting the suspension
 * shows the photos again. A photo taken off is never public, whatever its branch. Decided here alone:
 * the public page, the worker's jobs and its hourly look ask it (../storefront-facts.ts `photosShownOn`).
 */
export function storefrontPhotosShown(facts: StorefrontPhotoFacts): boolean {
  return facts.published && !facts.suspended;
}

/**
 * Whether what a shop says of itself, its words and its voice, is public: as its photos, and only while it takes buyers
 * (`open`: its zone and its city are open too). A shop closed on Mon Bro shows none of it (FQ166, ADR-102).
 */
export function presentationShown(facts: StorefrontPhotoFacts & { readonly open: boolean }): boolean {
  return storefrontPhotosShown(facts) && facts.open;
}

/** Whose money it is, as the database has it: who made the purchase, and its shop. None where nobody here is known. */
export interface MoneyFacts {
  readonly buyerId: string | null;
  readonly merchantId: string | null;
}
/** Somebody of Studio's before some money: who they are, and the roles they hold at shops, in the app. */
export interface BeforeMoney {
  readonly money: MoneyFacts;
  readonly atShops: readonly StaffGrant[];
}

/** What the actor asks to do, with the object's facts as the database has them. */
export type Request =
  /**
   * Going on from a right `studio` sign-in code, or with a second factor's token, towards a Studio
   * session (verifySignInCode, enrollSecondFactor, verifySecondFactor), with the account's active
   * Studio roles as the database has them (for a token, those it was issued under). The caller has
   * no session yet, so it's asked before a guest is refused. Staff only: anyone else FORBIDDEN,
   * with no account and no session written (spec §32; T21).
   */
  | { readonly action: "studio.sign_in"; readonly roles: readonly StudioRole[] }
  /**
   * A branch's public storefront and its reviews (getPublicStorefront, listStorefrontReviews; W03, B31;
   * spec §18, §20; T16), with the branch's facts as the database has them, or null for a `public_id`
   * nobody holds: anyone, signed in or not, the same, when it's published (`StorefrontFacts`); to
   * everyone, its own staff included, it's missing otherwise, as an unknown one is (T7, T16). Asked before
   * a guest is refused: a public page takes no session, and a session changes nothing.
   */
  | { readonly action: "storefront.public"; readonly storefront: StorefrontFacts | null }
  /**
   * Ending one's own session (signOut): any signed-in actor, the app's or Studio's. Asked by the
   * session check before the request's body is read, like the two below.
   */
  | { readonly action: "session.own" }
  /** Any operation of the app's, before its body is read: an account signed in to the app. */
  | { readonly action: "app.call" }
  /** A Studio operation, with the roles its contract declaration names (`studioRoles`; spec §32). */
  | { readonly action: "studio.call"; readonly roles: readonly StudioRole[] }
  /** The caller's own account: getMe, updateMe, replaceMyZones. */
  | { readonly action: "account.own"; readonly ownerId: string }
  /**
   * S04: opening an account through one of its cases (openStudioAccount; spec §19, §32; ADR-058), after
   * `studio.call`: any account but the operator's own, whose data and sessions aren't theirs to act on as
   * support (FORBIDDEN).
   */
  | { readonly action: "account.open"; readonly accountId: string }
  /**
   * S12, S07: approving a correction of our accounts (decideStudioCorrection, StudioCorrection.can_approve; spec §16;
   * FQ127), after `studio.call`, with whoever proposed it as the database has them: anyone but them (FORBIDDEN).
   */
  | { readonly action: "correction.approve"; readonly authorId: string }
  /**
   * Any step in Studio that decides about money (S07, S10, S11, S12; FQ150), after `studio.call`: anyone but whoever made
   * that purchase, and but whoever holds a role at that shop now (FORBIDDEN). They still read it.
   */
  | ({ readonly action: "money.decide" } & BeforeMoney)
  /**
   * A case of `kind`, or its place in the queue (S04, S07; FQ71), after `studio.call`: support and administration read
   * every kind; finance those about money alone (`MONEY_CASES`), and any other is missing to it (T7).
   */
  | { readonly action: "case.studio"; readonly kind: string }
  /**
   * An operator's own proof (getStudioProofUpload, addStudioCaseProofs; S07; T14), after `studio.call`, with whoever
   * uploaded it as the database has it: theirs alone. Another's, or an upload that isn't a proof, is missing (T7).
   */
  | { readonly action: "proof.own"; readonly uploaderId: string; readonly purpose: string }
  /**
   * The file of a proof (StudioProof.url; S07, S12; spec §32): finance's and administration's, since it may name the
   * partner's references or the payer. Support reads that it's there.
   */
  | { readonly action: "proof.read" }
  /**
   * S04: an access to an account (getStudioAccount, revokeStudioAccountSessions, recordStudioAccountRequest,
   * and a replay of openStudioAccount), after `studio.call`, with its operator as the database has it: its
   * operator alone. Another operator's is missing, exactly as one that isn't there (T7). Whether it is still
   * live is `accessLive`'s.
   */
  | { readonly action: "account.access"; readonly operatorId: string }
  /**
   * A buyer's suggestion of a missing product, with its buyer as the database has it
   * (getMyCatalogSuggestion, answerCatalogSuggestion; B06, B08; cat §6.3; FQ55): its buyer alone. To
   * anyone else, a shop's staff and its owner included, it's missing (T7); Studio reads it through its
   * own operations.
   */
  | { readonly action: "suggestion.own"; readonly buyerId: string }
  /**
   * A buyer's request (getIntent, updateIntent, renewIntent, closeIntent; B08; spec §4), with its buyer
   * as the database has it: its buyer alone, with its budget (T8). To anyone else it's missing (T7);
   * a shop reads a request only through the eligibility predicate, as a lead (slice 3's part 2).
   */
  | { readonly action: "intent.own"; readonly buyerId: string }
  /** A price a buyer asked for (getPriceInquiry; B12), as the database has it: its buyer alone; a shop reads
   * one only through the eligibility predicate, without its buyer (T7, T8). */
  | { readonly action: "price_inquiry.own"; readonly buyerId: string }
  /** An alert on a price (updatePriceAlert, deletePriceAlert; B25), as the database has it: its buyer alone, and
   * never its target to anyone else (T7, T8). */
  | { readonly action: "price_alert.own"; readonly buyerId: string }
  /** A pack or a shop a buyer keeps (removeFavourite; B26), as the database has it: its buyer alone (T7). */
  | { readonly action: "favourite.own"; readonly buyerId: string }
  /**
   * Closing a Plan d'achat the caller reads (closeBuyingPlan; B33; spec §7), with who started it as the database has them:
   * its creator alone, FORBIDDEN to the others. Who reads one is ./buying-plans.ts's.
   */
  | { readonly action: "buying_plan.close"; readonly creatorId: string }
  /** Reporting one the caller reads (reportBuyingPlan; B33; spec §19): anyone but its creator, FORBIDDEN to them. */
  | { readonly action: "buying_plan.report"; readonly creatorId: string }
  /**
   * A buyer's guidance session (getIntentGuidance, answerIntentGuidance, discardIntentGuidance; B05; ai
   * §4.1), with its buyer and mode as the database has them, on the route of `routeMode`: its buyer
   * alone, on its own mode's route (T66). To anyone else, and to its buyer on another mode's route, it's
   * missing (T7); Studio reads no session.
   */
  | { readonly action: "guidance.own"; readonly buyerId: string; readonly mode: string; readonly routeMode: string }
  /**
   * A shop's guidance session at the path's branch (Mes produits' search, M07; the private offer's
   * guidance, M06; ai §3.1, §7.2, §19), on the route of `routeMode`, needing that mode's task there: a
   * catalog task for Mes produits (`CATALOG_TASKS`, as `catalog.register`: the owner, a manager, a sales
   * clerk; FQ41), `answer_requests` for the private offer (as `createOffer`), `publish_offers` for a plan's
   * terms (M13; ai §10.1; as `previewBranchCampaign`). The branch's other staff are
   * refused; to anyone else the branch doesn't exist (T7, T20). With `session`, an existing one's account,
   * branch and mode as the database has them: its maker alone, at that branch, on its own mode's route. A
   * colleague's session, another branch's or another mode's is missing, exactly as one that isn't there
   * (T7, T66); Studio reads no session. Whether the private offer's lead is still readable is the
   * eligibility predicate's, asked after this (T65).
   */
  | {
      readonly action: "guidance.branch";
      readonly branch: BranchFacts;
      readonly routeMode: ShopMode;
      readonly session?: { readonly ownerId: string; readonly branchId: string; readonly mode: string };
    }
  /**
   * A buyer's reservation and its pickup code (getReservation, cancelReservation, getPickupCode,
   * reissuePickupCode; B22, B23; spec §14), with its buyer as the database has it: its buyer alone (T13).
   * To anyone else, the branch's staff and its owner included, it's missing (T7); a branch reads its
   * reservations only through `confirm_pickups` there (M12), never a code.
   */
  | { readonly action: "reservation.own"; readonly buyerId: string }
  /**
   * A buyer's payment (getPaymentAttempt, checkPaymentAttempt; B28; spec §27), with its order's buyer as the database
   * has them. To anyone else, the shop's staff included, it's missing (T7), and so is a debit that nobody asked for,
   * which has no buyer. Studio reads payments through its own operations.
   */
  | { readonly action: "payment.own"; readonly buyerId: string }
  /**
   * A buyer's support case (getSupportCase, addSupportCaseMessage, appealSupportCase; B30; spec §17), with
   * its account and who opened it as the database has them: its buyer alone, and only a case the buyer
   * opened. A case Studio opened for the account (account recovery, spec §32) is Studio's alone, since a
   * lost or recycled number may be in someone else's hands: to its account's buyer, as to anyone else,
   * the branch's staff included, it's missing (T7). Studio reads cases through its own operations.
   */
  | { readonly action: "case.own"; readonly buyerId: string; readonly openedBy: "buyer" | "studio" | "shop" }
  /**
   * One kind of a branch's own cases (listBranchCases to addBranchCaseMessage; M19; spec §18): about a payout, whoever
   * holds `view_settlements` there; about a sale or a restriction, `manage_branches`. An owner holds both. The branch's
   * other staff are refused, and to anyone else it doesn't exist (T7, T20). The customer's case is never one of them.
   */
  | { readonly action: "branch.case"; readonly branch: BranchFacts; readonly kind: BranchCaseKind }
  /**
   * A buyer's own upload (getMyUpload; a replay of createMyUpload), with its uploader and purpose as the
   * database has them: its uploader alone, and only a buyer's purpose (a request's photo, a case's
   * evidence). A shop's upload read through it, or anyone else's, is missing (T7).
   */
  | { readonly action: "upload.own"; readonly uploaderId: string; readonly purpose: string }
  /** The merchant's full record (getMerchant): its owner; its other staff see only its name elsewhere. */
  | { readonly action: "merchant.read"; readonly merchantId: string }
  /** The merchant's owner's changes: updateMerchant, submitVerification, createBranch, changePayoutAccount. */
  | { readonly action: "merchant.manage"; readonly merchantId: string }
  /**
   * The merchant's payout account (getPayoutAccount; FQ129), which is every branch's: its owner, and whoever holds
   * `view_settlements` at one of them. Its owner alone changes it, by `merchant.manage`.
   */
  | { readonly action: "payout_account.read"; readonly merchantId: string }
  /**
   * The merchant's staff (listStaffGrants, inviteStaff): its owner. Its other staff can see the
   * merchant, so the contract answers them FORBIDDEN.
   */
  | { readonly action: "staff.manage"; readonly merchantId: string }
  /**
   * A grant, named by its own id (revokeStaffGrant), with its merchant as the database has it: only
   * the merchant's owner sees it; to anyone else it's missing (the contract lists no FORBIDDEN).
   */
  | { readonly action: "grant.revoke"; readonly merchantId: string }
  /**
   * An invitation, named by its own id (acceptStaffGrant), with the number it was sent to, the
   * caller's verified number and the account that accepted it, if one has, as the database has them:
   * before acceptance, the account signed in with that number; after, the account that accepted. To
   * anyone else it's missing (T7; the contract lists no FORBIDDEN), and it says nothing about whether
   * the number has an account (T21). An invitation whose number was cleared after it closed matches
   * no one.
   */
  | {
      readonly action: "invitation.accept";
      readonly invitedPhone: string | null;
      readonly callerPhone: string | null;
      readonly acceptedBy: string | null;
    }
  /** A branch (getBranch, listBranchStock, listStockMovements): the owner and that branch's own staff. */
  | { readonly action: "branch.read"; readonly branch: BranchFacts }
  /** A branch's details and its stock (updateBranch, recordStockMovement): the owner or a manager there. */
  | { readonly action: "branch.manage"; readonly branch: BranchFacts }
  /**
   * A task at a branch that one capability allows (spec §18; T20): someone whose roles there give
   * it. Someone who works there without it is refused; to anyone else the branch doesn't exist.
   */
  | { readonly action: "branch.capability"; readonly branch: BranchFacts; readonly capability: Capability }
  /**
   * A branch's published plans, followed (listBranchCampaigns, getBranchCampaign; M14, M15, M18; T20): whoever holds
   * `publish_offers` or `view_settlements` there. The branch's other staff are refused; to anyone else it doesn't exist.
   */
  | { readonly action: "branch.campaigns"; readonly branch: BranchFacts }
  /**
   * The Plans d'achat a branch could answer, read (listBranchBuyingPlans, getBranchBuyingPlan; M23; T20): whoever holds
   * `answer_requests` or `publish_offers` there. Which of them it could is the predicate's (./eligibility.ts; T65). The
   * branch's other staff are refused; to anyone else it doesn't exist.
   */
  | { readonly action: "branch.buying_plans"; readonly branch: BranchFacts }
  /**
   * The purchases at a branch's counter, read (listBranchPurchases, getBranchPurchase; M15 to M17; T20): whoever holds
   * `confirm_pickups` there; or `publish_offers` alone, for those its plans made and no other (FQ140), which the read
   * itself keeps to (./purchases.ts). The branch's other staff are refused; to anyone else it doesn't exist.
   */
  | { readonly action: "branch.purchases"; readonly branch: BranchFacts }
  /**
   * A proposal of a missing product from a branch (proposeVariant; M07; spec §6): someone whose tasks
   * there name a variant (`CATALOG_TASKS`: the owner, a manager, a sales clerk). The branch's other
   * staff are refused; to anyone else the branch doesn't exist (T7, T20).
   */
  | { readonly action: "catalog.propose"; readonly branch: BranchFacts }
  /**
   * A branch's registrations (registerBranchProducts, updateBranchProducts; M07; cat §5.2): the same
   * people as a proposal (FQ41's reading: the owner, a manager, a sales clerk). The branch's other
   * staff, who read them (`branch.read`), are refused; to anyone else the branch doesn't exist (T7).
   */
  | { readonly action: "catalog.register"; readonly branch: BranchFacts }
  /**
   * An upload for a merchant (createUpload; ADR-010): a verification document, its owner alone, who
   * alone submits the verification it goes in; a branch or catalog photo, the owner or whoever holds
   * `manage_branches` at one of its branches (FQ35); an offer's photo of the actual item, also whoever
   * holds `answer_requests` at one of them (spec §18; T71); a shop's own photo of a product, whoever may list products
   * at one of them (`catalog.register`; ADR-104); a photo for one of the shop's cases, whoever may open one at a branch
   * of it (`branch.case`). Its other staff can see the merchant, so
   * they're refused; to anyone else it doesn't exist (T7).
   */
  | { readonly action: "upload.create"; readonly merchantId: string; readonly purpose: UploadPurpose }
  /**
   * An upload's state (getUpload; a replay of createUpload), with its facts as the database has them:
   * its uploader alone, while they may still make that upload for its merchant. To anyone else,
   * the merchant's owner included, it's missing: the contract names no FORBIDDEN.
   */
  | {
      readonly action: "upload.read";
      readonly merchantId: string;
      readonly purpose: UploadPurpose;
      readonly uploaderId: string;
    };

/** A shop's guidance mode (ai §3): Mes produits' search, the private offer's guidance, or a plan's terms. */
export type ShopMode = "merchant_product_selection" | "merchant_private_offer" | "merchant_offering_plan_creation";

/** What a buyer's own upload is for (the contract's BuyerUploadPurpose). */
export const BUYER_UPLOADS: readonly string[] = ["request_photo", "case_evidence"];

/** What an upload is for (the contract's UploadPurpose). */
export type UploadPurpose =
  "verification_document" | "branch_photo" | "catalog_photo" | "offer_photo" | "case_evidence" | "product_photo";

/** The cases about money, which finance reads (FQ71). */
export const MONEY_CASES: readonly string[] = [
  "payment_problem",
  "shop_sale",
  "shop_payout",
  "money_recovery",
  "purchase_not_collected",
  "purchase_not_supplied",
];

/** What a shop's case is about (the contract's BranchCaseKind). */
export type BranchCaseKind = "dispute" | "sale" | "restriction" | "payment_taken_back" | "not_collected" | "payout";
/** What reading, and opening, each takes at its branch (M19). */
const CASE_CAPABILITY: Readonly<Record<BranchCaseKind, Capability>> = {
  dispute: "manage_branches",
  sale: "manage_branches",
  restriction: "manage_branches",
  payment_taken_back: "manage_branches",
  not_collected: "manage_branches",
  payout: "view_settlements",
};

/**
 * The tasks that name a catalog variant (spec §6, §9, §18): answering a request with an exact
 * product, confirming a price, publishing a Plan d'offre, counting stock. Whoever holds one at a
 * branch may propose a product the catalog lacks from there; a pickup or a settlement names none.
 */
export const CATALOG_TASKS: readonly Capability[] = [
  "answer_requests",
  "confirm_prices",
  "publish_offers",
  "adjust_stock",
];
/** The tasks a shop's guidance mode needs one of (`guidance.branch`). */
const MODE_TASKS: Readonly<Record<ShopMode, readonly Capability[]>> = {
  merchant_product_selection: CATALOG_TASKS,
  merchant_private_offer: ["answer_requests"],
  merchant_offering_plan_creation: ["publish_offers"],
};

const ALLOW: Decision = Object.freeze({ allowed: true });
const refuse = (refusal: Refusal): Decision => Object.freeze({ allowed: false, refusal });

/** A grant counts from its start until it ends or is revoked, whichever comes first (spec §26). */
export function isActive(grant: StaffGrant, now: ServerNow): boolean {
  const at = now.epochMicroseconds;
  if (at < grant.startsAt) return false;
  if (grant.endsAt !== null && at >= grant.endsAt) return false;
  if (grant.revokedAt !== null && at >= grant.revokedAt) return false;
  return true;
}

/**
 * The roles the actor holds at a merchant's branch, from its active grants alone (T20): the owner's
 * grant covers every branch of its merchant; any other grant, only its own branch.
 */
export function rolesAt(grants: readonly StaffGrant[], branch: BranchFacts, now: ServerNow): Set<StaffRole> {
  const roles = new Set<StaffRole>();
  for (const grant of grants) {
    if (grant.merchantId !== branch.merchantId || !isActive(grant, now)) continue;
    const owner = grant.roles.includes("owner");
    if (grant.branchId === branch.id || (owner && grant.branchId === null)) {
      for (const role of grant.roles) roles.add(role);
    }
  }
  return roles;
}

/**
 * ALLOW when the roles the actor holds at the branch give `capability`; FORBIDDEN to its other staff,
 * who can see the branch; NOT_FOUND to anyone else (T7).
 */
function capableAt(
  grants: readonly StaffGrant[],
  branch: BranchFacts,
  capability: Capability,
  now: ServerNow,
): Decision {
  const roles = rolesAt(grants, branch, now);
  if (capabilitiesOf(roles).includes(capability)) return ALLOW;
  return roles.size > 0 ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
}

/** True when the actor holds an active grant anywhere at the merchant. */
export function worksAt(grants: readonly StaffGrant[], merchantId: string, now: ServerNow): boolean {
  return grants.some((grant) => grant.merchantId === merchantId && isActive(grant, now));
}

/** What an operator is to some money, if anything: they made the purchase, or they work at the shop now (FQ150). */
export function partIn(userId: string, { money, atShops }: BeforeMoney, now: ServerNow): "buyer" | "shop" | null {
  if (userId === money.buyerId) return "buyer";
  return money.merchantId !== null && worksAt(atShops, money.merchantId, now) ? "shop" : null;
}

/** True when the actor holds the owner's active grant at the merchant. */
function owns(grants: readonly StaffGrant[], merchantId: string, now: ServerNow): boolean {
  return grants.some(
    (grant) =>
      grant.merchantId === merchantId &&
      grant.roles.includes("owner") &&
      grant.branchId === null &&
      isActive(grant, now),
  );
}

/** True when an active grant of the actor's at the merchant gives `capability` at its branch. */
function capableSomewhere(
  grants: readonly StaffGrant[],
  merchantId: string,
  capability: Capability,
  now: ServerNow,
): boolean {
  return grants.some(
    (grant) =>
      grant.merchantId === merchantId && isActive(grant, now) && capabilitiesOf(grant.roles).includes(capability),
  );
}

/** ALLOW when the actor may upload for the merchant with that purpose; else as T7 says. */
function mayUpload(
  grants: readonly StaffGrant[],
  merchantId: string,
  purpose: UploadPurpose,
  now: ServerNow,
): Decision {
  const allowed =
    purpose === "verification_document"
      ? owns(grants, merchantId, now)
      : owns(grants, merchantId, now) ||
        capableSomewhere(grants, merchantId, "manage_branches", now) ||
        (purpose === "offer_photo" && capableSomewhere(grants, merchantId, "answer_requests", now)) ||
        (purpose === "product_photo" &&
          CATALOG_TASKS.some((capability) => capableSomewhere(grants, merchantId, capability, now))) ||
        (purpose === "case_evidence" && capableSomewhere(grants, merchantId, "view_settlements", now));
  if (allowed) return ALLOW;
  return worksAt(grants, merchantId, now) ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
}

/**
 * The decision for `actor` on `request` at the server's time `now`, which only the time module's
 * clocks make (T1). Pure: the caller gives the facts and acts on the answer.
 */
/** An access to an account as the database has it (`account.access`; ADR-058), its instants in microseconds. */
export interface AccessFacts {
  readonly openedAt: bigint;
  readonly expiresAt: bigint;
  readonly caseState: string;
  /** When its case was first resolved, if it was: an appeal leaves the case not resolved, never the access live. */
  readonly caseResolvedAt: bigint | null;
}

/**
 * Whether an access still opens its account at `now` (ADR-058; T1, T13): from its opening to its hour, and
 * only while its case hasn't been resolved since it opened. An appeal reopens the case, never the access;
 * a clock before its opening (a clock set back) reads it as ended rather than as live.
 */
export function accessLive(facts: AccessFacts, now: ServerNow): boolean {
  const at = now.epochMicroseconds;
  if (at < facts.openedAt || at >= facts.expiresAt) return false;
  if (facts.caseState === "resolved") return false;
  return facts.caseResolvedAt === null || facts.caseResolvedAt < facts.openedAt;
}

export function decide(actor: Actor, request: Request, now: ServerNow): Decision {
  if (request.action === "studio.sign_in") return request.roles.length > 0 ? ALLOW : refuse("FORBIDDEN");
  if (request.action === "storefront.public") {
    return request.storefront?.published === true ? ALLOW : refuse("NOT_FOUND");
  }
  if (actor.kind === "guest") return refuse("UNAUTHENTICATED");
  if (request.action === "session.own") return ALLOW;

  if (request.action === "studio.call") {
    // Studio's operations: FORBIDDEN, before anything is looked up, to anyone without a Studio
    // session whose second factor is verified and who holds one of the roles the operation names.
    if (actor.kind !== "studio" || !actor.secondFactorVerified) return refuse("FORBIDDEN");
    return actor.roles.some((role) => request.roles.includes(role)) ? ALLOW : refuse("FORBIDDEN");
  }
  if (request.action === "account.open") {
    if (actor.kind !== "studio") return refuse("FORBIDDEN");
    return actor.userId === request.accountId ? refuse("FORBIDDEN") : ALLOW;
  }
  if (request.action === "correction.approve") {
    if (actor.kind !== "studio") return refuse("FORBIDDEN");
    return actor.userId === request.authorId ? refuse("FORBIDDEN") : ALLOW;
  }
  if (request.action === "money.decide") {
    return actor.kind !== "studio" || partIn(actor.userId, request, now) !== null ? refuse("FORBIDDEN") : ALLOW;
  }
  if (request.action === "case.studio") {
    if (actor.kind !== "studio") return refuse("FORBIDDEN");
    if (actor.roles.includes("support") || actor.roles.includes("admin")) return ALLOW;
    return actor.roles.includes("finance") && MONEY_CASES.includes(request.kind) ? ALLOW : refuse("NOT_FOUND");
  }
  if (request.action === "proof.own") {
    if (actor.kind !== "studio") return refuse("FORBIDDEN");
    return actor.userId === request.uploaderId && request.purpose === "studio_proof" ? ALLOW : refuse("NOT_FOUND");
  }
  if (request.action === "proof.read") {
    if (actor.kind !== "studio") return refuse("FORBIDDEN");
    return actor.roles.includes("finance") || actor.roles.includes("admin") ? ALLOW : refuse("FORBIDDEN");
  }
  if (request.action === "account.access") {
    if (actor.kind !== "studio") return refuse("FORBIDDEN");
    return actor.userId === request.operatorId ? ALLOW : refuse("NOT_FOUND");
  }
  // Everything else is the app's, for an account signed in to it: a Studio session isn't one.
  if (actor.kind !== "person") return refuse("UNAUTHENTICATED");

  switch (request.action) {
    case "app.call":
      return ALLOW;
    case "account.own":
      return actor.userId === request.ownerId ? ALLOW : refuse("NOT_FOUND");
    case "suggestion.own":
      return actor.userId === request.buyerId ? ALLOW : refuse("NOT_FOUND");
    case "intent.own":
    case "price_inquiry.own":
    case "price_alert.own":
    case "favourite.own":
    case "reservation.own":
    case "payment.own":
      return actor.userId === request.buyerId ? ALLOW : refuse("NOT_FOUND");
    case "buying_plan.close":
      return actor.userId === request.creatorId ? ALLOW : refuse("FORBIDDEN");
    case "buying_plan.report":
      return actor.userId === request.creatorId ? refuse("FORBIDDEN") : ALLOW;
    case "guidance.own":
      return actor.userId === request.buyerId && request.mode === request.routeMode ? ALLOW : refuse("NOT_FOUND");
    case "case.own":
      return actor.userId === request.buyerId && request.openedBy === "buyer" ? ALLOW : refuse("NOT_FOUND");
    case "upload.own":
      return actor.userId === request.uploaderId && BUYER_UPLOADS.includes(request.purpose)
        ? ALLOW
        : refuse("NOT_FOUND");
    case "merchant.read":
    case "merchant.manage":
    case "staff.manage":
      if (owns(actor.grants, request.merchantId, now)) return ALLOW;
      // The merchant's other staff can see it (its name, in Espace Pro), so the action is refused;
      // to anyone else it doesn't exist (T7).
      return worksAt(actor.grants, request.merchantId, now) ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
    case "payout_account.read":
      if (capableSomewhere(actor.grants, request.merchantId, "view_settlements", now)) return ALLOW;
      return worksAt(actor.grants, request.merchantId, now) ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
    case "grant.revoke":
      return owns(actor.grants, request.merchantId, now) ? ALLOW : refuse("NOT_FOUND");
    case "invitation.accept":
      if (request.acceptedBy !== null) return request.acceptedBy === actor.userId ? ALLOW : refuse("NOT_FOUND");
      return request.callerPhone !== null && request.callerPhone === request.invitedPhone ? ALLOW : refuse("NOT_FOUND");
    case "branch.read":
      return rolesAt(actor.grants, request.branch, now).size > 0 ? ALLOW : refuse("NOT_FOUND");
    case "branch.manage":
      // The branch's details and its storefront's preview: whoever holds `manage_branches` there, so
      // the capabilities Espace Pro is told of (getMyPro) and this decision can't disagree (FQ35).
      return capableAt(actor.grants, request.branch, "manage_branches", now);
    case "branch.capability":
      return capableAt(actor.grants, request.branch, request.capability, now);
    case "branch.campaigns": {
      const publisher = capableAt(actor.grants, request.branch, "publish_offers", now);
      return publisher.allowed ? publisher : capableAt(actor.grants, request.branch, "view_settlements", now);
    }
    case "branch.buying_plans": {
      const answers = capableAt(actor.grants, request.branch, "answer_requests", now);
      return answers.allowed ? answers : capableAt(actor.grants, request.branch, "publish_offers", now);
    }
    case "branch.purchases": {
      const counter = capableAt(actor.grants, request.branch, "confirm_pickups", now);
      return counter.allowed ? counter : capableAt(actor.grants, request.branch, "publish_offers", now);
    }
    case "branch.case":
      return capableAt(actor.grants, request.branch, CASE_CAPABILITY[request.kind], now);
    case "catalog.propose":
    case "catalog.register": {
      const roles = rolesAt(actor.grants, request.branch, now);
      if (capabilitiesOf(roles).some((capability) => CATALOG_TASKS.includes(capability))) return ALLOW;
      return roles.size > 0 ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
    }
    case "guidance.branch": {
      const roles = rolesAt(actor.grants, request.branch, now);
      const held = capabilitiesOf(roles);
      const may = held.some((capability) => MODE_TASKS[request.routeMode].includes(capability));
      if (!may) return roles.size > 0 ? refuse("FORBIDDEN") : refuse("NOT_FOUND");
      const session = request.session;
      if (session === undefined) return ALLOW;
      const own =
        session.ownerId === actor.userId &&
        session.branchId === request.branch.id &&
        session.mode === request.routeMode;
      return own ? ALLOW : refuse("NOT_FOUND");
    }
    case "upload.create":
      return mayUpload(actor.grants, request.merchantId, request.purpose, now);
    case "upload.read":
      if (actor.userId !== request.uploaderId) return refuse("NOT_FOUND");
      return mayUpload(actor.grants, request.merchantId, request.purpose, now).allowed ? ALLOW : refuse("NOT_FOUND");
  }
}
