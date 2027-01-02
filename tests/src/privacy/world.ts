// The privacy matrix's world: rows in the test database for each role the schema can make now, each
// carrying planted values (sentinels) that the leak scanner looks for where they mustn't be. The
// rows are committed, so the API's own transactions see them, and removed afterwards. Ids and values
// are random for each run, so a value found in an answer can only have come from the world.
//
// Each signed-in role is a real account: the buyers with app sessions, the three Studio roles granted
// through the staff-grant script, each with an enrolled second factor and Studio sessions. Every
// request gets a fresh session of its role (`session`), whose tokens the harness plants as sentinels,
// so no answer and no log line carries a caller's credentials (T13), and signing out ends only its
// own. The sign-in's steps get their own numbers, staff and installations (`PlantedWorld`). The
// shop roles are people with staff grants (spec §18): a merchant with two branches, its owner, a
// manager, finance, a sales clerk and a cashier at the first, a cashier at the second, and a
// competitor with one branch and its sales clerk, each name, number and id planted for the roles
// that may read it (docs/plans/stage-1-merchants.md, "Privacy matrix"). Each
// number that signs in has its code fixed before it's asked for (through the SMS adapter's test
// numbers, as `dev`'s are), and the code is planted for no answer and no log line: so the code
// request's own answer is scanned for it too. Shops' verification (S03): the world's merchant asked
// for information, a second merchant of the owner's ready to submit, and three merchants of people
// who aren't roles, each with a submitted dossier (its branch, photo, documents and note) for Studio
// to read and decide; branch photos and documents are ready uploads with their checked copies in the
// fake Storage, so answers carry signed read URLs (docs/plans/stage-1-verification.md). The catalog
// (S02, M07): a variant in the world's category and one merged into it, public; proposals at the
// merchant's first branch for Studio to read, accept, match and decide twice, one at its second
// branch Studio rejected, and one at the competitor's, each brand, reason, note and id planted for
// the branch's staff and Studio's admin alone (the note for the admin alone); a proposal Studio may
// accept carries nothing private, since its product becomes the catalog's (docs/plans/stage-1-catalog.md).
// The stock (M11): the active variant's line at the merchant's two branches and the competitor's,
// each received and partly sold by a keeper there, with notes, for that branch's staff alone; and
// pairs of new variants for Studio to merge (docs/plans/stage-1-stock.md).
// The switches (S14): a fourth branch of the world's merchant, suspended (its five features off at
// branch scope, with their history, each reason for Studio's admin alone), and a manager there
// (`staff.suspended_branch`) who keeps a manager's rights at it; Studio's operators' names for the
// admin (docs/plans/stage-1-switches.md).
// Buyers' suggestions (B06, B08, S02; slice 2d part 2): the owning buyer's, waiting, asked about,
// resolved and rejected, and the other buyer's, each id, name and text for its buyer and Studio's
// admin alone, never a shop's; one names the catalog's public product, so Studio's duplicate groups
// join it to the shops' proposals of that name (docs/plans/stage-2-submissions.md).
// Requests (B07, B08; slice 3; docs/plans/stage-2-requests.md section 6): a requests place of its own
// (an open locality and zone, requests switched on there, and an approved merchant's branch registering
// the catalog's variant, so the predicate admits it), and the buyers' requests reaching it, in each
// state a command meets, each budget for its buyer alone (T8). Each was told to the place's branch and
// to the world's first branch and its competitor's too, so the staff of branches told of a request are
// among the roles every buyer's route refuses.
// Leads (M05, M06; slice 3 part 2; docs/plans/stage-2-leads.md section 4): the place's branch has a
// sales clerk who is a role (`seller.eligible_branch`), and a second approved merchant (the rival) has
// a branch there registering the variant too, its sales clerk `seller.competing_branch`: the predicate
// admits both branches to the open requests, whose ids, references, descriptions and photos those two
// may read, each at its own branch (T65). TECH-DESIGN section 9's catalog seller roles (`CATALOG_SELLERS`)
// are sales clerks of ten more merchants' branches in the place, each one term short of the place's own
// branch for the request naming their family (`Requests["catalog"]`): every demand route answers them as
// for a missing request. The other states: requests each failing one term (closed, past expiry,
// reserved) and the world's first branch, which no request admits (its merchant isn't approved) and
// whose cashier and finance may not answer requests at all.
// Offers (slice 4 part 1; docs/plans/stage-2-offers.md): the place's branch and the rival hold offers on
// the open requests, the rival's within one budget and above another, in each state a buyer or a branch
// reads (current, to reconfirm, expired, withdrawn, declined), their prices, notes and the actual item's
// photo for their branch and their buyer alone (T8, T71). Slice 4's two seller roles (`OFFER_SELLERS`)
// are the sales clerks of two more approved shops there registering the variant: one of unknown
// availability, the other holding an offer on a request its buyer revised to a condition it doesn't
// register (FQ69).
// The month's AI spending (Stage 2A slice 2 part 2; docs/plans/stage-2a-budget.md): the server's month past
// 80 % of its limit, for S14's budget and S01's line.
// Trouve-moi ça's guidance sessions (Stage 2A slice 2 part 3; docs/plans/stage-2a-sessions.md): the
// buyers' sessions naming the catalog's variant, each budget for its buyer alone (T8), in each state a
// command meets (`Guidance`), with the platform's `ai_request_guidance` on, so every person may start one,
// and its `ai_embeddings` on, so the buyer's words are embedded too and the scanner reads each text embedded
// (Stage 2A slice 3b, part 3; T68).
// Cloud voice (Stage 2A slice 4; docs/plans/stage-2a-voice.md): both buyers' consents given, and the owning
// buyer's recordings in its sessions, in each state a transcription meets (`Voice`), each file in the fake
// Storage, with the platform's `ai_voice` on.
// Mes produits' search sessions (Stage 2A slice 5; docs/plans/stage-2a-merchant.md): the first branch's sales
// clerk's sessions there and the competitor's clerk's at its own branch, in each state a command meets
// (`ShopGuidance`), each id for its maker alone, with their recordings (`ShopVoice`) and both clerks'
// consents, and the platform's `ai_merchant_guidance` on.
// Private offers' guidance (Stage 2A slice 5, part 2; docs/plans/stage-2a-merchant.md section 4): sessions on
// the world's leads (`OfferSessions`), by the sales clerks of the branches that read them, in each state a
// command meets, each id and draft for its maker alone, never another shop's (T10).
// Le Prix du Jour's search in the buyer's words (Stage 3; docs/plans/stage-3-price-guidance.md): both buyers'
// sessions over the packs followed, in the zones of the planted prices, in each state a command meets
// (`PriceGuidance`), each id for its buyer alone, with their recordings (`PriceVoice`), and the platform's
// `ai_price_guidance` on.
// A plan's terms in the shop's words (Stage 6; docs/plans/stage-6-guided-terms.md): the first branch's manager's and
// owner's sessions and the competitor's owner's (`PlanSessions`), each id and price said for its maker alone.
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { runStaffCommand, type Clock, type ServerNow } from "@monbro/api";
import {
  FAKE_TRANSCRIPT,
  MONTHLY_LIMIT_USD_MICROS,
  monthOf,
  plainM4a,
  PRIVATE_BUCKET,
  recordingPath,
} from "@monbro/api/testing";
import {
  addDifferenceStep,
  addEvent,
  addPayoutStep,
  answerFromSide,
  answerSideAppeal,
  appealSide,
  applyMessage,
  askPartner,
  askPayout,
  askRefund,
  attachDifferenceProofs,
  attachEvidence,
  approveForCase,
  attachProofs,
  type AuthConfig,
  backNow,
  bumpCase,
  changeDifference,
  codeHash,
  compareStatement,
  decideSide,
  differenceRow,
  endPlace,
  equivalenceKey,
  fakeEmbedding,
  type FakeStorage,
  fillPool,
  financesOf,
  fold,
  giveBack,
  handOver,
  insertCase,
  keepMessage,
  keepPreview,
  keepStatement,
  lockCorrection,
  lockLine,
  lockOrder,
  makePayout,
  type Movement,
  newSecret,
  openDebtCase,
  openOrder,
  openSide,
  openUnsupplied,
  type PartnerAdapter,
  pickupDigest,
  pickupKeys,
  plantSession,
  proposeCorrection,
  proposeForCase,
  recordDecision,
  type RecordingSms,
  refuseForCase,
  reopenSide,
  seal,
  sealPickupCode,
  searchText,
  setFinalPrice,
  sideOf,
  simulatedAdapter,
  simulatedPartner,
  startPayment,
  type StatementLine,
  takeSide,
  totpAt,
  type VariantFacts,
  variantLabel,
  wouldGiveBack,
  writeToSide,
} from "@monbro/api/testing";
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import {
  removeAccounts,
  removeBuyingPlans,
  removeCategories,
  removeDifferences,
  removePaidOrders,
  removeSwitches,
} from "../accounts.ts";
import { sendOut, verifiedAccount } from "../money/payout-rows.ts";
import {
  confirmPlace,
  nextVersion,
  plantCampaign,
  plantedWithUnits,
  plantEnd,
  plantPlace,
} from "../pro/campaign-rows.ts";
import { letters } from "../random.ts";
import type { ActiveRole, Role } from "./matrix.ts";

/**
 * The catalog's seller roles (docs/TECH-DESIGN.md section 9; ADR-045; cat §8.1): each a sales clerk at a
 * branch of a merchant of its own in the requests place, with one difference from the place's own
 * branch for the request naming the roles' family (`Requests["catalog"]`), so the predicate refuses it
 * there and on every demand surface (T65): no registration of it, only a consented proposal waiting,
 * its registration paused, marked unavailable, of a variant not stating the required screen size, in
 * the used condition, in another zone of the place, of a variant since archived, its merchant asked
 * for information, or told of the request and then restricted from answering requests.
 */
export const CATALOG_SELLERS = [
  "seller.category_only",
  "seller.registration_pending",
  "seller.registration_paused",
  "seller.unavailable",
  "seller.attribute_unknown",
  "seller.wrong_condition",
  "seller.wrong_zone",
  "seller.version_ineligible",
  "seller.merchant_unapproved",
  "seller.eligibility_lost",
] as const satisfies readonly ActiveRole[];
export type CatalogSeller = (typeof CATALOG_SELLERS)[number];

/**
 * Slice 4's seller roles (TECH-DESIGN section 9), each the sales clerk of an approved shop of the
 * requests place registering the catalog's variant, new, so the predicate admits its branch to the world's
 * open requests: `seller.stock_unknown`, whose registration's availability is unknown (it reads the leads,
 * and its offer is refused for its stock); `seller.offer_holder_lost_eligibility`, holding an offer on
 * revision 1 of a request its buyer revised to a condition it doesn't register (`Requests` `revised`; FQ69).
 */
export const OFFER_SELLERS = [
  "seller.stock_unknown",
  "seller.offer_holder_lost_eligibility",
] as const satisfies readonly ActiveRole[];
export type OfferSeller = (typeof OFFER_SELLERS)[number];

/**
 * Stage 7's buyers (TECH-DESIGN section 9): who started the world's Plans d'achat (`PlantedWorld["buyingPlans"]`), who
 * is in them, and who is in none. Like any buyer who chose no city yet, everywhere else.
 */
export const PLAN_ROLES = ["plan.creator", "plan.member", "plan.non_member"] as const satisfies readonly ActiveRole[];

/** The roles that are people signed in to the app: the buyers and the shops' staff. */
export const PERSON_ROLES = [
  "buyer.owner",
  "buyer.other",
  ...PLAN_ROLES,
  "seller.eligible_branch",
  "seller.competing_branch",
  "cashier.branch",
  "cashier.other_branch",
  "staff.manager",
  "staff.owner",
  "staff.finance",
  "staff.revoked",
  "staff.suspended_branch",
  ...CATALOG_SELLERS,
  ...OFFER_SELLERS,
] as const satisfies readonly ActiveRole[];
export type PersonRole = (typeof PERSON_ROLES)[number];
type StaffWorldRole = Exclude<PersonRole, "buyer.owner" | "buyer.other">;

/** Who works at the world's merchant: its owner, and its staff at its branches. */
export const MERCHANT_STAFF: readonly Role[] = [
  "staff.owner",
  "staff.manager",
  "staff.finance",
  "seller.eligible_branch",
  "cashier.branch",
  "cashier.other_branch",
  "staff.suspended_branch",
];
/** Who reads the merchant's first branch: its owner and the staff there (spec §18, §32). */
export const FIRST_BRANCH_STAFF: readonly Role[] = [
  "staff.owner",
  "staff.manager",
  "staff.finance",
  "seller.eligible_branch",
  "cashier.branch",
];
/** Who reads the merchant's second branch: its owner and its cashier. */
export const SECOND_BRANCH_STAFF: readonly Role[] = ["staff.owner", "cashier.other_branch"];
/**
 * Who reads the merchant's suspended branch (every feature switched off there from S14; Stage 1's
 * suspension, A14): its owner and its manager, who keep their access.
 */
export const SUSPENDED_BRANCH_STAFF: readonly Role[] = ["staff.owner", "staff.suspended_branch"];
/**
 * Who may read a branch by reference besides its own staff: Studio's admin, in a geography change's
 * preview (GeographyPreview.affected_branches, S01: the branch's id, merchant id and name). Never
 * Studio's support or finance, who see counts.
 */
export const BRANCH_REF_READERS: readonly Role[] = ["studio.admin"];
/**
 * Who reads any merchant's verification in Studio (S03; spec §19): admin and support, the shops' list
 * with each merchant's business name, and a dossier with its branches, photos, documents' facts and
 * note. Never finance.
 */
export const DOSSIER_READERS: readonly Role[] = ["studio.admin", "studio.support"];
/**
 * Who reads any shop's catalog proposals in Studio (S02; spec §19): its admin alone, with the shop's
 * note, its photos and the decision. Never support or finance.
 */
export const PROPOSAL_READERS: readonly Role[] = ["studio.admin"];
/** Who learns how many cases wait in each of Studio's queues (S01; spec §32): those who may list it. */
const OVERVIEW_QUEUES: readonly (readonly [queue: string, readers: readonly Role[]])[] = [
  ["catalog_proposals", ["studio.admin"]],
  ["verifications", ["studio.admin", "studio.support"]],
  ["branch_checks", ["studio.admin", "studio.support"]],
  ["support_cases", ["studio.admin", "studio.support"]],
  ["intent_reports", ["studio.admin", "studio.support"]],
  ["review_reports", ["studio.admin", "studio.support"]],
  ["message_reports", ["studio.admin", "studio.support"]],
];
/**
 * Who reads the world's open requests as leads (M05, M06; T65): the sales clerks of the branches the
 * predicate admits, each at their own branch: the requests place's (`seller.eligible_branch`), the
 * rival's (`seller.competing_branch`) and slice 4's two shops' (`OFFER_SELLERS`). Never a budget (T8).
 */
export const LEAD_READERS: readonly Role[] = ["seller.eligible_branch", "seller.competing_branch", ...OFFER_SELLERS];
/**
 * Who reads a request to a category's shops (ADR-094): those, and the one catalog seller role whose branch has a
 * product of that category in stock and in use, in the condition asked for: what the request requires of its own
 * product isn't asked of the others. Every other role stays one term short.
 */
export const CATEGORY_READERS: readonly Role[] = [...LEAD_READERS, "seller.attribute_unknown"];

/** A planted value, in each form it could leak in, and the roles that may see it in an answer. */
export interface Sentinel {
  readonly label: string;
  readonly forms: readonly string[];
  /** Roles that may read it in an answer. No log line may ever carry it. */
  readonly visibleTo: readonly Role[];
  /** If given, the only operations whose answers those roles may read it in; elsewhere no one may. */
  readonly onlyIn?: readonly string[];
  /** Operations whose answers `visibleTo`'s roles may not read it in: there, only `alsoTo`'s roles may. */
  readonly exceptIn?: readonly string[];
  /** Further roles that may read it, each only in these operations' answers (a narrower audience), or several such. */
  readonly alsoTo?: Reading | readonly Reading[];
}

/** Roles that may read a planted value in these operations' answers alone (`Sentinel["alsoTo"]`). */
export interface Reading {
  readonly roles: readonly Role[];
  readonly onlyIn: readonly string[];
}

/** A signed-in role's credentials for one request. */
export interface Credentials {
  readonly access: string;
  readonly refresh: string;
  /** The installation the session is bound to. */
  readonly installation: string;
}

/** A buyer's own zone choices beside the zone both share: one open, one Studio archived. */
export interface OwnZones {
  readonly open: string;
  readonly archived: string;
}

/** Which planted Plan d'achat (`PlantedWorld["buyingPlans"]`). */
export type PlantedBuyingPlan =
  | "open"
  | "closed"
  | "forgotten"
  | "removed"
  | "quiet"
  | "leaving"
  | "closing"
  | "closingTwice"
  | "asking"
  | "askingTwice"
  | "askingOther"
  | "sought"
  | "reported";

/** Which planted Plan d'offre (`PlantedWorld["campaigns"]`). */
export type PlantedPlan =
  | "first"
  | "competitor"
  | "over"
  | "shown"
  | "ended"
  | "sold"
  | "leaving"
  | "again"
  | "moved"
  | "movedTwice"
  | "resettled"
  | "joined"
  | "joining"
  | "several"
  | "stopped"
  | "withdrawn"
  | "deciding";

/** Which planted payment (`PlantedWorld["payments"]`). */
export type PaymentOf =
  | "paid"
  | "second"
  | "waiting"
  | "wrong"
  | "reversed"
  | "others"
  | "sold"
  | "unasked"
  | "returned"
  | "judged"
  | "agreed"
  | "lost"
  | "undone"
  | "bearing"
  | "borne"
  | "settled"
  | "paidOut"
  | "recorded";
/** Which planted case about a sale (`PlantedWorld["moneyCases"]`). */
export type MoneyCaseOf =
  | "dispute"
  | "sale"
  | "decided"
  | "undecided"
  | "reopened"
  | "again"
  | "recovering"
  | "recovered"
  | "bearing"
  | "borne"
  | "settled"
  | "payout"
  | "owing"
  | "following"
  | "recorded"
  | "uncollected";
/**
 * What else reads a payment: a case, its values and its sale's, the order and its final price; and S11, the `share` of
 * the shop's it became, the payment's id, the order and the final price, and its `sum`, of one that's no role's. Where its
 * sale is `named`, the order's reference alone is read. A `second` debit of a sale isn't its share's: the first is.
 */
interface MoreReadings {
  readonly payment?: readonly Reading[];
  readonly sale?: readonly Reading[];
  readonly named?: readonly Reading[];
  readonly share?: readonly Reading[];
  readonly sum?: readonly Reading[];
  readonly second?: boolean;
}
/** Which planted refund (`PlantedWorld["refunds"]`). */
export type RefundOf = "given" | "refused" | "others" | "waiting";
/** Which planted payout (`PlantedWorld["payouts"]`). */
export type PayoutOf =
  "kept" | "finance" | "admin" | "emptied" | "sent" | "doubtful" | "refused" | "paid" | ShopsPayoutOf;
/** Which planted difference with the partner (`PlantedWorld["differences"]`). */
export type DifferenceOf = "held" | "fee" | "wrong" | "unasked" | "refund" | "payout" | "began" | "left" | "put";
/** Which planted correction of one, or of a case (`PlantedWorld["corrections"]`). */
export type CorrectionOf = "refused" | "waiting" | "ours" | "onCase";
/** Those of the owner's shop that's paid (M18). */
export type ShopsPayoutOf = "received" | "returned" | "leaving" | "prepared" | "recorded";
/** A payment, by its id and each reference Studio may search it by. */
export interface PlantedPayment {
  readonly id: string;
  readonly reference: string;
  readonly theirs: string;
  /** Its order's; the payment's own for one without. */
  readonly order: string;
}

export interface World {
  readonly ids: {
    readonly locality: string;
    readonly zone: string;
    readonly owner: string;
    readonly other: string;
    readonly own: Readonly<Record<"buyer.owner" | "buyer.other", OwnZones>>;
    /** An open locality with one open zone that no buyer chose, for the public zone list. */
    readonly listed: string;
    /** A closed locality. */
    readonly closed: string;
    /** An open category. */
    readonly category: string;
    /** Studio's operators' own accounts, for a cell that names its caller's (ADR-058). */
    readonly studio: Readonly<Record<"studio.support" | "studio.finance" | "studio.admin", string>>;
  };
  /** A fresh session for a signed-in role; none for the guest. */
  session(role: ActiveRole): Promise<Credentials | undefined>;
  readonly sentinels: readonly Sentinel[];
  remove(): Promise<void>;
}

/** A submitted dossier: its verification, merchant and branch, and its two documents. */
export interface Dossier {
  readonly verification: string;
  readonly merchant: string;
  readonly branch: string;
  /** Its branch's public page's id. */
  readonly publicId: string;
  readonly identityDocument: string;
  readonly branchDocument: string;
}

/** An address added to an approved shop since its file was sent, with its own check (FQ146). */
export interface AddedAddress {
  readonly merchant: string;
  readonly branch: string;
  /** The document sent with it, unless it isn't sent yet. */
  readonly document: string;
}

/** A Studio staff member made for one cell. */
export interface Staff {
  readonly phone: string;
  /** Its enrolled secret, if it has one. */
  readonly secret: Buffer | undefined;
}

/** The world the API's own matrix runs in: World, with what the sign-in's cells make for themselves. */
export interface PlantedWorld extends World {
  /** Every instant kept once all was planted, in microseconds, as a list's cursor writes it: no code drawn since is in one. */
  readonly instants: readonly number[];
  /**
   * A fresh synthetic number, planted as a sentinel no answer or log may carry (the answer has its
   * last two digits only), with its code fixed and planted the same way.
   */
  number(): Sentinel & { e164: string };
  /** A fresh installation, planted as a sentinel. */
  installation(): Sentinel & { id: string };
  /** The code fixed for `phone`, once the recording SMS adapter has sent it. */
  code(phone: string): string;
  /** Staff with the admin role, with its enrolment window open, or enrolled, or locked too. */
  staff(state: "enrolling" | "enrolled" | "locked"): Promise<Staff>;
  /** Ends the staff member's role through the staff-grant script. */
  revoke(phone: string): Promise<void>;
  /** The authenticator's code for `secret` at real time, as an app shows it (ADR-039). */
  totp(secret: Buffer): Promise<string>;
  /** The role's account's version now. */
  version(role: PersonRole): Promise<number>;
  /**
   * Sets the role's account at `reads` counted reads of `scope` (the registration counts unless said;
   * 0022, 0023; a branch's reports of requests, 0035), in a window starting now.
   */
  readLimit(
    role: PersonRole,
    reads: number,
    scope?:
      | "catalog_counts"
      | "intent_preview"
      | "pickup_reissues"
      | "intent_reports"
      | "guidance_sessions"
      | "price_inquiries"
      | "details_reports"
      | "campaign_places"
      | "buying_plan_members"
      | "buying_plan_reports",
  ): Promise<void>;
  /**
   * Room for the role's account to open a request (FQ173): every request it keeps open expires, until `reopened`. The
   * owning buyer is planted with more than the ten an account may keep open, and each state that publishes adds one.
   */
  roomToOpen(role: PersonRole): Promise<void>;
  /** Opens again every request `roomToOpen` had expired. */
  reopened(): Promise<void>;
  /**
   * Keeps attempts at the handover of the purchase (slice 6), by the first branch's cashier, now, until it
   * has `count` in the last 15 minutes: a purchase at its limit (./purchases.ts `PURCHASE_ATTEMPTS`).
   */
  pickupAttempts(purchaseId: string, count: number): Promise<void>;
  /** A new open zone no buyer chose, in a locality of its own, for a Studio change to act on. */
  freshZone(): Promise<string>;
  /**
   * A product the shop that's paid sells and none of its plans does, new each time: its registration, for a draft its
   * owner could publish (one plan at a time for a product, FQ175).
   */
  unplanned(): Promise<string>;
  /** A live preview of a fresh zone's archive, made by an operator who isn't one of the world's. */
  foreignPreview(): Promise<string>;
  /** A live preview of closing requests at a fresh zone, made by an operator who isn't one of the world's (S14). */
  foreignSwitchPreview(): Promise<string>;
  /**
   * The shops: the merchant, its first and second branches, its third in a zone Studio archived
   * (where only its owner works), its fourth, suspended (every feature switched off there, where
   * staff.suspended_branch manages), the competitor and its one branch, and that archived zone.
   */
  readonly shops: {
    readonly merchant: string;
    /** Its business name, planted (Studio's admin and support see it, in the shops' list and S03's dossier). */
    readonly merchantName: string;
    readonly branch: string;
    readonly otherBranch: string;
    readonly archivedBranch: string;
    readonly suspendedBranch: string;
    readonly competitor: string;
    readonly competitorBranch: string;
    readonly archived: string;
    /**
     * Uploads for the merchant (ADR-010), each read by its uploader alone: the owner's photo, still
     * pending, and another, ready; the manager's, rejected; and one the revoked manager made before
     * losing the grant.
     */
    readonly uploads: {
      readonly owner: string;
      readonly ownerReady: string;
      /** The owner's ready photo that nothing attached within a day: discarded, its objects removed (FQ40). */
      readonly ownerDiscarded: string;
      readonly manager: string;
      readonly revoked: string;
      /** The owner's photo of the first branch, attached: its getBranch carries a signed read URL. */
      readonly photo: string;
    };
    /** A second merchant of the owner's, its draft dossier complete: the owner may submit it once. */
    readonly ready: string;
    /**
     * A third, which Studio approved, with its payout account (M18; FQ129): the owner's, and the finance staff's, who
     * works at its branch too. To anyone else it isn't there.
     */
    readonly paid: string;
    /** Its branch's public page's id: published, with its plans that run. */
    readonly paidPublicId: string;
    /**
     * Submitted dossiers of merchants whose people aren't roles, for Studio: one to read (and refuse
     * decisions on), one to approve, one to decide twice under one key.
     */
    readonly dossiers: Readonly<Record<"review" | "approve" | "named" | "replay", Dossier>>;
    /**
     * Addresses with their own check. The owner's: one ready to send, one Studio asks something about. And three
     * sent, of shops whose people aren't roles, for Studio: to read, to approve, and to answer twice under one key.
     */
    readonly addresses: Readonly<Record<"ready" | "asked" | "review" | "approve" | "replay", AddedAddress>>;
    /**
     * The branches' storefronts' public ids: unpublished, since the merchant's verification waits for
     * information and the competitor's is a draft, so each is missing to everyone (T7, T16).
     */
    readonly publicIds: Readonly<
      Record<"branch" | "otherBranch" | "archivedBranch" | "suspendedBranch" | "competitor", string>
    >;
  };
  /** The world's merchant's version now. */
  merchantVersion(): Promise<number>;
  /** A branch's version now. */
  branchVersion(branchId: string): Promise<number>;
  /**
   * A new ready photo of the merchant's, never attached: the manager's for the manager, the owner's
   * for anyone else (whose attaching it is refused before it's looked at).
   */
  freshPhoto(role: Role): Promise<string>;
  /** A verification's version now. */
  verificationVersion(verificationId: string): Promise<number>;
  /** The version now of an address's own check, 1 when it isn't sent yet. */
  checkVersion(branchId: string): Promise<number>;
  /** A fresh code of the owner's that changes `paid`'s payout account, sent to `installation`, used already or not. */
  payoutCode(installation: string, used: boolean): Promise<{ readonly challenge_id: string; readonly code: string }>;
  /** A catalog proposal's status and version now (slice 2d). */
  proposalState(
    proposalId: string,
  ): Promise<{ readonly status: string; readonly version: number; readonly branch: string }>;
  /** A buyer's suggestion's status and version now (slice 2d part 2). */
  suggestionState(suggestionId: string): Promise<{ readonly status: string; readonly version: number }>;
  /** Buyers' suggestions of products the catalog lacks (`Suggestions`). */
  readonly suggestions: Suggestions;
  /** The buyers' requests and the place they reach (`Requests`). */
  readonly requests: Requests;
  /** The buyers' Trouve-moi ça sessions (`Guidance`; Stage 2A slice 2 part 3). */
  readonly guidance: Guidance;
  /** A guidance session's version now. */
  guidanceVersion(sessionId: string): Promise<number>;
  /** The buyers' recordings (`Voice`; Stage 2A slice 4). */
  readonly voice: Voice;
  /** Mes produits' search sessions (`ShopGuidance`; Stage 2A slice 5). */
  readonly shopGuidance: ShopGuidance;
  /** Their recordings (`ShopVoice`). */
  readonly shopVoice: ShopVoice;
  /** The buyers' searches in Le Prix du Jour (`PriceGuidance`; Stage 3), and their recordings (`PriceVoice`). */
  readonly priceGuidance: PriceGuidance;
  readonly priceVoice: PriceVoice;
  /** Private offers' guidance sessions (`OfferSessions`; Stage 2A slice 5, part 2). */
  readonly offerSessions: OfferSessions;
  /** Sessions on a plan's terms (`PlanSessions`; Stage 6). */
  readonly planSessions: PlanSessions;
  /** The owning buyer's support cases (`Cases`; slice 8). */
  readonly cases: Cases;
  /** A support case's version now (slice 8). */
  caseVersion(caseId: string): Promise<number>;
  /** The preview that decided a case about a shop's money, or whose decision waits there (0063, 0069). */
  decidedBy(caseId: string): Promise<string>;
  /** The owning buyer's account as Studio finds and opens it (`Accounts`; slice 8's part 2). */
  readonly accounts: Accounts;
  /**
   * A request's stored state and version now (slice 3), its current revision with that revision's
   * quantity, and its expiry (an instant of the contract's), which an offer's validity may reach (slice 4).
   */
  intentState(intentId: string): Promise<{
    readonly state: string;
    readonly version: number;
    readonly revision: number;
    readonly quantity: number;
    readonly expiresAt: string;
  }>;
  /** An offer's version now (slice 4). */
  offerVersion(offerId: string): Promise<number>;
  /** An offer's current version's terms, as a buyer reserving it sends them back (B22; slice 5). */
  offerTerms(offerId: string): Promise<{
    readonly version: number;
    readonly branch: string;
    readonly variant: string;
    readonly quantity: number;
    readonly total: number;
  }>;
  /** A reservation's version now (slice 5). */
  reservationVersion(reservationId: string): Promise<number>;
  /** A new ready photo of the actual item (`offer_photo`) of the shop's merchant by its sales clerk, never attached. */
  freshOfferPhoto(shop: OfferShop): Promise<string>;
  /** A new ready request photo of the role's account (`request_photo`, no merchant), never attached. */
  freshRequestPhoto(role: PersonRole): Promise<string>;
  /**
   * The catalog (S02, M07): an active variant in the world's category, one merged into it, a word of
   * their label to search for, the proposals (`Proposals`), and the photo of the one to read.
   */
  readonly catalog: {
    readonly variant: string;
    readonly merged: string;
    /** Another active variant, registered nowhere, for Studio to approve `proposals.consented` as (slice 2d). */
    readonly approvable: string;
    readonly word: string;
    readonly proposals: Proposals;
    readonly photo: string;
  };
  /**
   * A new ready catalog photo of the merchant's, never attached: the manager's for the manager, the
   * owner's for anyone else (whose attaching it is refused before it's looked at, or as not theirs);
   * or a colleague's: the owner's for the manager, the manager's for anyone else.
   */
  freshCatalogPhoto(role: Role, whose?: "own" | "colleague"): Promise<string>;
  /** The stock (M11): the id of the receipt that made the active variant's line at each branch. */
  readonly stock: { readonly receipts: Readonly<Record<StockPlace, string>> };
  /**
   * The merchant's staff (M21): its owner's grant, the revoked manager's, the competitor's sales
   * clerk's, and the owner's invitations: waiting for cashier.other_branch's number (finance at the
   * second branch), revoked before anyone accepted it (to that number), and to a number no account
   * holds (cashier at the first branch).
   */
  readonly team: {
    readonly ownerGrant: string;
    readonly revokedGrant: string;
    readonly competitorGrant: string;
    readonly invitations: Readonly<Record<"waiting" | "revoked" | "unaccounted", string>>;
  };
  /** The version of a branch's line of a variant now: 0 for none (M11). */
  lineVersion(branchId: string, variantId: string): Promise<number>;
  /**
   * Mes produits (M07; cat §5.1): the catalog's active variant registered, new and available, at the
   * merchant's first branch and at the competitor's branch, each id its branch's staff's alone.
   */
  readonly registrations: Readonly<Record<"first" | "competitor", string>>;
  /**
   * What shops say of their products (M07, B09, B11, S04; ADR-092; 0108), each a note and a recording that's ready:
   * `counted`, the requests place's on the pack whose price counts, everyone's beside it; `offered`, the place's of its
   * registration of the catalog's variant, sent with its offer `within` and taken away since, so its clerk's and that
   * offer's buyer's; `own`, the first branch's, without a price that counts, so its staff's alone; and `hidden`, the
   * rival's, sent with its offer `rivals`, then taken off by Studio, so its clerk's alone. What shops say of themselves,
   * the same way (0113; ADR-099): `page`, the requests place's, everyone's on its published page; `unpublished`, the
   * first branch's, its staff's alone; and `closed`, the place's suspended branch's, on no page now. Reported: `open`, the
   * owning buyer's report of `counted`, undecided; `decided`, the other buyer's of `hidden`; `page`, the owning buyer's of
   * `page`, undecided. And recordings no product took, at the first branch: the manager's `waiting`, not checked yet, and
   * the revoked manager's, `revoked`.
   *
   * What each says of a product has one photo of the shop's own with it (0115; ADR-104), its public copy live as the
   * worker leaves it before it withdraws one: its upload's id for the branch's staff who may save it, and for Studio once
   * it's reported; its copy's key, in its public addresses, for everyone beside a price that counts (`counted`), for no
   * one of the others.
   */
  readonly details: Readonly<Record<DetailsOf, PlantedDetails>> & {
    readonly reports: Readonly<Record<DetailsReportOf, string>>;
    readonly waiting: string;
    readonly revoked: string;
    /** A new recording of the role's at the branch, checked, that no product took; its id, planted for `readers`. */
    recorded(role: PersonRole, branchId: string, readers: readonly Role[]): Promise<Sentinel & { readonly id: string }>;
    /** A photo of the role's of a product of the merchant's, checked, that none took; its id, planted for `readers`. */
    photographed(
      role: PersonRole,
      merchantId: string,
      readers: readonly Role[],
    ): Promise<Sentinel & { readonly id: string }>;
  };
  /**
   * The shops' Plans d'offre (B15, B16, M14, M18; T7, T9, T16, T20; db/migrations/0080): one published at the merchant's
   * first branch and one at the competitor's, each by its keeper, a place for each of eight pieces. Neither shop is
   * public, so nobody else reads them: the first's id and amounts are for its owner, its manager and its finance alone;
   * the competitor's, for no role here. The first branch has another, `over`, that its keeper cancelled.
   *
   * The shop that's paid is public, and so are its plans: `shown`, whose id and amounts everyone may read in the public
   * reads; and `ended`, cancelled. It has pieces enough for each cell that publishes, its registration of the product,
   * and two plans its owner cancels: `leaving`, and `again` twice. Two more were published at the address it had before:
   * `moved`, and `movedTwice`, whose new address its owner confirms twice; `resettled` has had it confirmed (0117).
   * Buyers have places in two more (0084): `joined`, where the owning buyer's is paid and the other buyer's is being paid (`places`), each read by them alone; and `joining`,
   * with a place for everyone whose cell joins it. Mon Bro stopped `stopped` and cancelled `withdrawn`, where the owning
   * buyer had paid (0097; FQ143), each for a reason planted for that shop and for Studio; and it decides of `deciding`.
   */
  readonly campaigns: Readonly<Record<PlantedPlan, string>> & {
    readonly open: { readonly branch: string; readonly registration: string };
    /**
     * The two buyers' places in `joined`; the owning buyer's in `ended`, whose shop then cancelled it; and in `sold`,
     * which was decided, the owning buyer's, who counted, and the other's, whose money never came; and the owning buyer's
     * in `withdrawn`.
     */
    readonly places: Readonly<
      Record<
        "buyer.owner" | "buyer.other" | "cancelled" | "counted" | "late" | "withdrawn",
        { readonly id: string; readonly payment: string }
      >
    >;
    /** What someone who's no role read of `shown` before « Payer ». */
    readonly strangersQuote: string;
    /** What the owning buyer collects from `sold` (0091), at the counter of the branch that published it. */
    readonly collected: {
      readonly reservation: string;
      readonly purchase: string;
      readonly branch: string;
      readonly plan: string;
    };
    /** Mon Bro's case about a piece of `sold` its shop said it can't supply, to someone who's no role (0096, 0098; FQ140). */
    readonly unsupplied: string;
  };
  /**
   * Plans d'achat of `plan.creator` (B33, W04; T7, T9, T12; db/migrations/0120), `plan.member` and an account that plays
   * no role being in each: `open`; `closed`, by its creator, yesterday; `forgotten`, ended thirty days after its start, ten
   * days ago, whose creator's name nobody reads any more (FQ183); `removed` by Mon Bro, for those in it alone; `quiet`, in
   * a city where « Plans d'achat » are switched off; `leaving`, to join and leave; two to close; and three to answer
   * (`asking`). Each says its creator's name in words of its own, and a price of its own. They can be collected in `zones`,
   * the world's and another of its city, and are for the product the shop that's paid sells in its plan `shown`, which
   * answers `open` (0122). `sought`, in the requests place's zone, asks what the request `Requests["catalog"]` does: the
   * place's branch could answer it, and no catalog seller role's (T65). `products` can each start one, nobody having yet.
   * `reported` was, by the other buyer and by an account that plays no role, and waits for Studio with both its `reports`;
   * the other buyer reported `closed` and `removed` too, which Studio decided (0124; FQ186).
   */
  readonly buyingPlans: Readonly<Record<PlantedBuyingPlan, string>> & {
    readonly zones: readonly [string, string];
    /** The product they're for. */
    readonly wanted: string;
    /** Where `quiet` can be collected. */
    readonly quietZone: string;
    readonly products: readonly { readonly entry_id: string; readonly version: number }[];
    readonly reports: readonly [string, string];
  };
  /** The version Studio holds of one: each report and each decision makes one more. */
  studioPlanVersion(planId: string): Promise<number>;
  /** The version someone holds of a planted Plan d'achat: 1 if they were never in it. */
  membershipVersion(role: PersonRole, planId: string): Promise<number>;
  /** A registration's version now. */
  registrationVersion(id: string): Promise<number>;
  /**
   * The version now of a branch's price of the pack followed from the start (M08; `plantPrices`): at the
   * world's first branch, the competitor's or the requests place's.
   */
  priceVersion(branchId: string): Promise<number>;
  /** What a branch's product, sold new, stands at now: its registration, its price and its count, 0 for one it hasn't. */
  productVersions(
    branchId: string,
    variantId: string,
  ): Promise<Readonly<Record<"product" | "price" | "count", number>>>;
  /**
   * Two new active variants in the world's category, for a merge (S02): the duplicate, with units on
   * hand at the first branch, and the target.
   */
  mergeable(): Promise<{ source: string; target: string }>;
  /** A live merge preview of a new pair, made by an operator who isn't one of the world's. */
  foreignMergePreview(): Promise<string>;
  /**
   * The categories (S02; cat §3.1), each at version 1. The world's own has schema version 1
   * published and version 2 a draft, whose attribute's label is planted for Studio's admin alone;
   * under it, a subcategory (`taken`, its name) and a category under that (`leaf`, three deep);
   * `closed`, a closed category, its schema published, and `underClosed`, open under it, its schema
   * published too; `unpublished`, its version 1 a draft. And one
   * for each change the admin's cells make: `saved` (published, with a draft), and `publishing`'s,
   * each with a draft to publish.
   */
  readonly categories: {
    readonly leaf: string;
    readonly taken: string;
    readonly closed: string;
    readonly underClosed: string;
    readonly unpublished: string;
    readonly saved: string;
    readonly publishing: Readonly<Record<"fresh" | "replay" | "mismatch", string>>;
  };
  /**
   * The catalog's entries in the world's category (S02; cat §2, §11), following its published schema:
   * `family`, published, with `variant`, published, whose alias is planted for Studio's admin alone,
   * and a draft of the family's next version, its title planted for Studio's admin alone; `draft`, a
   * family never published, its title planted the same way; `archived`, a family discarded before any
   * publication. And one for each change the admin's cells make: `saved` (a draft at version 1),
   * `material` (a published variant in `family`, with a draft of its next version whose title is
   * planted for Studio's admin alone, so the family's list of variants is scanned for it too),
   * `discarding`'s, each a draft at version 1, and `publishing`'s, each a family's draft at version 1
   * with `dev`'s placeholder, which passes every check (part 3). `alias` is the variant's planted
   * alias, which the catalog's search finds it by (part 4).
   */
  readonly entries: {
    readonly family: string;
    readonly variant: string;
    readonly alias: string;
    readonly draft: string;
    readonly archived: string;
    readonly saved: string;
    readonly material: string;
    readonly unpublished: string;
    readonly discarding: Readonly<Record<"fresh" | "replay", string>>;
    readonly publishing: Readonly<Record<"fresh" | "replay", string>>;
  };
  /**
   * Shop types (S02; part 4), each at version 1: `shown` shows the world's category and two
   * families, the published `entries.family` and the never-published `entries.draft`, whose id is
   * planted for Studio's admin alone (the public reads list a type's published families only);
   * `updating`, for the admin's change.
   */
  readonly shopTypes: { readonly shown: string; readonly updating: string };
  /**
   * What the rows search and nothing published answers: a product's word, which holds no secret, and a
   * person's name with a phone; and the terms the world wrote itself, for S13's list.
   */
  readonly unmet: {
    readonly product: string;
    readonly name: string;
    readonly phone: string;
    readonly written: readonly string[];
  };
  /**
   * The photo library (S02 / Photothèque; ADR-046), each image uploaded by the world's admin, its
   * checked original in the fake Storage once ready: `uploading` (its file not arrived), `review`
   * (checked, at version 1), `approved` (representative, its squares made, at version 2, its source
   * planted for Studio's admin alone), `rejected` (its reason planted the same way) and `revoked` (its
   * id and reason planted the same way: no public card may name it); `deciding`'s, each waiting for
   * review at version 1; `revoking`'s, each approved with its squares at version 2. `showing` is a
   * published family showing `approved`, `showingRevoking` one showing `revoking.fresh`, and
   * `showedRevoked` one whose published version names `revoked` (T64), its card without an image. `showingSeveral`
   * names three, `revoked` first, then `approved`, then one `approved` replaced: its page shows `approved` alone, once.
   */
  readonly images: {
    readonly uploading: string;
    readonly review: string;
    readonly approved: string;
    readonly rejected: string;
    readonly revoked: string;
    readonly deciding: Readonly<Record<"fresh" | "replay", string>>;
    readonly revoking: Readonly<Record<"fresh" | "replay", string>>;
    readonly showing: string;
    readonly showingRevoking: string;
    readonly showedRevoked: string;
    readonly showingSeveral: string;
    /** The upload of `review`: its checked original, the one `createCatalogImageReadUrl` may sign. */
    readonly reviewUpload: string;
    /** An image whose file the worker's check refused (`dimensions`). */
    readonly refused: string;
    /** A published family whose image was revoked with `approved` as its replacement. */
    readonly showingReplaced: string;
    /** A word in every image family's title, so a search finds them. */
    readonly word: string;
  };
  /** A new published family in the world's category, at version 1, for an archive (S02; part 3). */
  archivable(): Promise<string>;
  /**
   * Packs of Le Prix du Jour (S02; cat §9.3; 0049). `lacking`, a variant that doesn't state the attribute its
   * category requires, so it can't be followed; `following`'s, each exact enough to be, its entry at version 1;
   * `shown`, the catalog's variant the world's branches have registered, followed from the start, so every
   * read of it is scanned with its reason planted; `counted`, the one whose price at the requests place counts,
   * `countedAmount`, that price (`plantPrices`), and `countedWord`, a word of that pack's title alone; and a new one the world's admin follows (`followed`). Each reason is Studio's admin's alone.
   */
  readonly dailyPacks: {
    readonly lacking: string;
    readonly shown: string;
    readonly counted: string;
    readonly countedAmount: number;
    readonly countedWord: string;
    readonly following: Readonly<Record<"fresh" | "replay" | "mismatch" | "refused", string>>;
    followed(): Promise<{ readonly variant: string; readonly sentinel: Sentinel }>;
    /** A new pack nobody follows yet, exact enough to be: a shop's first price starts it (ADR-090). */
    followable(): Promise<string>;
    /** A live preview of stopping a pack, made by an operator who isn't one of the world's. */
    foreignStopPreview(): Promise<{ readonly preview: string; readonly sentinel: Sentinel }>;
  };
  /**
   * Prices a buyer may try to reserve at (B11; T7, T27; `plantPrices`): the one that counts, by its id; and two as
   * fresh that no buyer reads, at the requests place's suspended branch and at the rival's.
   */
  readonly prices: { readonly counted: string; readonly suspended: PlantedPrice; readonly rivals: PlantedPrice };
  /**
   * Reservations at the world's first branch's own prices, and their purchases (`plantPriced`): the owning buyer's at
   * its price of the day, which a case of theirs is about, and the other buyer's at its answer to them.
   */
  readonly priced: Readonly<Record<"price" | "answer", { readonly reservation: string; readonly purchase: string }>>;
  /**
   * The prices asked for (B12, M09; spec §6; T7, T8, T10, T11; `plantInquiries`), of the pack followed from the
   * start unless said, in the requests place's zone: the owning buyer's (`owners`), which the place and the rival
   * answered; the other buyer's (`others`), which the place answered; the owning buyer's, `ended` two days ago, and
   * another, of the pack whose price counts, whose answer the place took back (`taken`); and the other buyer's of a
   * followed pack the place never registered (`unheld`). `waiting`, other buyers',
   * each for one command of a cell. `answers`: the place's to the owning buyer (`held`), the one taken back, the
   * rival's, the place's in `ended`, and one of each a cell takes back.
   */
  readonly inquiries: {
    /** What the place and the rival answered the owning buyer: a part's run checks who reads each. */
    readonly amounts: { readonly place: number; readonly rival: number };
    readonly owners: string;
    readonly others: string;
    readonly ended: string;
    readonly taken: string;
    readonly unheld: string;
    readonly waiting: Readonly<Record<"fresh" | "replay" | "reused" | "mismatch" | "refused", string>>;
    readonly answers: Readonly<
      Record<"held" | "taken" | "rivals" | "ended" | "withdrawing" | "rivalsWithdrawing", string>
    >;
  };
  /**
   * The prices buyers wait for (B25; T7, T8; `plantAlerts`), each by its id. The owning buyer's: on the pack whose
   * price counts, which reaches it (`reached`); on the pack followed from the start, paused; one whose 30 days are
   * over (`expired`); one of a pack no longer followed (`unfollowed`); and one to delete (`deleting`). The other
   * buyer's, on the pack followed from the start: only hidden or expired prices are under its target.
   */
  readonly alerts: Readonly<
    Record<"reached" | "paused" | "expired" | "unfollowed" | "deleting" | "others" | "nobodys", string>
  >;
  /**
   * What buyers keep (B26; T7, T16; `plantFavourites`), each by its id. The owning buyer's: the pack whose price counts,
   * outside their zones; the requests place's shop; the first branch, whose page isn't published (`hidden`); and a pack
   * to remove (`removing`). The other buyer's, the pack followed from the start; and an account's that plays no role,
   * the same shop (`nobodys`). With the cursor of a page that ended on the owning buyer's pack.
   */
  readonly favourites: Readonly<
    Record<"pack" | "shop" | "hidden" | "removing" | "others" | "nobodys" | "cursor", string>
  >;
  /**
   * What the shop the owning buyer follows did: a price lowered a moment ago, from what to what (`plantLowered`); and two
   * cut by more than half, by their ids, which wait for Studio: the one it `shown`, and the one it never does, `held`.
   */
  readonly lowered: {
    readonly before: number;
    readonly amount: number;
    readonly held: string;
    readonly shown: string;
  };
  /**
   * What the owning buyer's purchase at the requests place, the one its visible review is about, saved (B27; T45;
   * `plantSaved`): that purchase, how much, and the name kept of the shop it's measured against.
   */
  readonly savings: { readonly purchase: string; readonly saved: number; readonly shopName: string };
  /**
   * Prices of the day drawn to be checked (S05; FQ118 to FQ121; `plantChecks`), each by its check's id: `open`, on the
   * price that counts; `closed`, on the suspended branch's fresh one, whose result the matrix records; and `done`, on the
   * first branch's, which took it down, with when it did. A fourth took down a price of the counted pack that buyers
   * would read beside the current one.
   */
  readonly checks: Readonly<Record<"open" | "closed" | "done", string>> & { readonly withdrawnAt: string };
  /**
   * Payments at the first branch (`plantPayments`; B28, S09; 0059): the owning buyer's, one `paid` whose order succeeded
   * for less, so a part is owed back, with the `second` debit the partner made of it; one `waiting` for its answer; one
   * `wrong`, of which it took another sum; one `reversed` before it paid for anything; `lost`, taken back once a part of
   * it was refunded, and `undone`, taken back whole; `bearing`, `borne` and `settled`, as `lost`, which a statement of
   * the partner's has too. Then the `others` buyer's, paid, and another beside it, `sold`; and an `unasked` debit, no buyer's.
   * And two of the owning buyer's at the owner's shop that's paid: `paidOut`, which the partner paid its share of (0068),
   * and `recorded`, whose payout the partner hasn't answered (0069).
   */
  readonly payments: Readonly<Record<PaymentOf, PlantedPayment>>;
  /**
   * What goes back of those payments (`plantPayments`; B28, S10; 0061): of `paid`, the difference, `given` back by the
   * partner; of its `second` debit, the whole, `refused` by the partner; and the `others` buyer's difference, refused too.
   * And of `paidOut`, the whole, `waiting` for its shop to give back what it was paid (`plantMoneyCases`; 0068).
   */
  readonly refunds: Readonly<Record<RefundOf, { readonly id: string; readonly reference: string }>>;
  /**
   * Payouts (`plantPayments`; S11; 0066), each its own shop's, of one sale to someone who's no role: `kept` and those
   * `finance` and the `admin` send are being prepared; so is `emptied`, but its sale has to wait again; and of those sent
   * already, `sent` has no answer yet, `doubtful` has one nobody mapped, and `refused` and `paid` ended. Five more are
   * of the owner's shop that's paid, for them and its finance to read (M18): `received`, with the shop's case about it;
   * `returned`, of `paidOut`, whose money a decision gave back to its buyer since; `leaving`, sent, which it has no case
   * about yet; `prepared`; and `recorded`, sent, of the sale whose decision waits for the partner's answer.
   */
  readonly payouts: Readonly<Record<PayoutOf, { readonly id: string; readonly branch: string }>>;
  /**
   * Cases about those sales (`plantMoneyCases`; B30, M19, S07; 0062, 0063), each with its shop's side: `dispute`, the
   * owning buyer's about `paid`, whose shop has a question to answer; `sale`, the shop's own about the `others` buyer's;
   * `decided`, the owning buyer's about `returned`, whose money went back to them, which its shop contested and had its
   * answer; `undecided`, theirs about `judged`, which the shop answered: decideStudioCase's row decides it; and
   * `reopened`, theirs about `agreed`, found supplied as agreed, which they contested; and `again`, the same sale reported
   * again since, which its shop was asked about and answered (FQ145). And five nobody wrote (0064), which
   * their buyer never reads: `recovering`, of `lost`, whose money isn't all back; `recovered`, of `undone`, over at once;
   * and `bearing`, `borne` and `settled`, of the payments of those names, of which two people settle who bears each
   * (0073): of the last, its shop bears its part, and nobody the rest.
   * And `payout`, about the payout `received` (0067), which the finance of the shop that's paid opened. Then `owing`, the
   * owning buyer's about `paidOut`, given back though its shop had been paid, which owes it since, a part of it back;
   * and `following`, Studio's alone, about that debt (0068): its shop reads it in `owing`, the only side of both. Last,
   * `recorded`, the owning buyer's about the sale of that name: a decision to give back waits there, whose words neither
   * side reads yet, nor that there is one (0069).
   */
  readonly moneyCases: Readonly<Record<MoneyCaseOf, { readonly id: string; readonly side: string }>>;
  /**
   * Proofs of Studio's (S07; 0064), each its operator's until it's on a case: `spare` and `other`, ready; `waiting`, not
   * checked yet.
   */
  readonly proofs: {
    readonly spare: Readonly<Record<StudioWorldRole, string>>;
    readonly other: Readonly<Record<StudioWorldRole, string>>;
    readonly waiting: Readonly<Record<StudioWorldRole, string>>;
    /** Two for a difference (S12): each caller's own, ready. */
    readonly differences: Readonly<Record<StudioWorldRole, string>>;
  };
  /**
   * Differences with the partner (`plantDifferences`; S12; 0070): `held`, a sale of the owner's shop that's paid, handed
   * over, which its day's statement doesn't have, so its share is held; `fee`, which that statement has and nothing here
   * explains; two found in the partner's own words, of the payments `wrong` and `unasked`; a `refund` and a `payout`
   * that moved twice, the refund's settled since; and those that no line tells of (0085): what the partner held as the
   * account `began`, the day before, what `left` between that day's end and the next's start, and what Mon Bro `put` in
   * another account, of which nothing else is open. Finance and the admin asked about `held`, follow it and attached a
   * proof.
   */
  readonly differences: Readonly<Record<DifferenceOf, string>>;
  /** That day's statement, of an account of this world's own: its second. */
  readonly statement: string;
  /**
   * Two corrections of the `fee`, which finance proposed (0072): one the admin refused, and one that waits; and one that
   * waits of what `left`, `ours`. And one that waits on the case `borne`, `onCase` (0073); the case `bearing` has one
   * that the admin refused, and `settled` two that they approved.
   */
  readonly corrections: Readonly<Record<CorrectionOf, string>>;
  /** A difference's version now. */
  differenceVersion(id: string): Promise<number>;
  /** And a correction's. */
  correctionVersion(id: string): Promise<number>;
  /** The partner's record says of a payment what we hold: nothing is left to ask of it. */
  recordAnswers(payment: PaymentOf): Promise<void>;
  /** The sale a payment is of, by the id its shop knows it by. */
  saleOf(payment: PaymentOf): Promise<string>;
  /** A refund's version now. */
  refundVersion(refundId: string): Promise<number>;
  /** An alert's version now. */
  alertVersion(alertId: string): Promise<number>;
  /**
   * The catalog's indexing (S02 / Indexation; ADR-048): the job the world's active variant's adoption queued,
   * pending (no worker runs here), and jobs of new variants, each failed after its three tries (F25), for
   * Studio's retry: one to retry, one retried twice under one key, one under a key first sent with another
   * reason, and one that each other refusal leaves failed.
   */
  readonly indexing: {
    readonly pending: string;
    readonly failed: Readonly<Record<"retry" | "replay" | "mismatch" | "refused", string>>;
  };
  /** An indexing job's version now. */
  indexJobVersion(jobId: string): Promise<number>;
  /**
   * Studio's vocabulary (S02 / Vocabulaire; ai §17; 0043), each term saved by the world's admin at version 1
   * with its creation in the history, its phrase and reason planted for Studio's admin alone: a category
   * term, a value term and a clarify term in the world's category; `retired`, retired at version 2. And one
   * for each change the admin's cells make: `updating`, and `retiring`'s.
   */
  readonly vocabulary: {
    readonly category: string;
    readonly value: string;
    readonly clarify: string;
    readonly retired: string;
    readonly updating: string;
    readonly retiring: Readonly<Record<"retire" | "replay" | "mismatch", string>>;
  };
  /** A live archive preview of a new published family, made by an operator who isn't one of the world's. */
  foreignArchivePreview(): Promise<string>;
}

/** A shop's price of the day, by its id and its amount. */
interface PlantedPrice {
  readonly id: string;
  readonly amount: number;
}

/** The branches with stock: the merchant's first and second, and the competitor's. */
type StockPlace = "first" | "second" | "competitor";

/** A person who isn't a role, with a manager's grant at one branch, who keeps its stock (M11). */
interface Keeper {
  readonly user: string;
  readonly grant: string;
  readonly branch: string;
}

/**
 * Proposals of a missing product (M07): at the merchant's first branch, waiting for Studio, one to
 * read (and refuse decisions on, with a photo and a note), one to accept, one to match, one to decide
 * twice under one key, and one of a product the catalog already holds (its equivalence key the active
 * variant's); one at its second branch Studio rejected; one at the competitor's branch. Since slice 2d
 * (cat §6.1, §6.2), at the first branch: `asked`, waiting for the shop's answer to Studio's request
 * (its message the branch's staff's and the admin's, Studio's own note the admin's alone), with a
 * photo; `consented`, waiting for Studio with the shop's consent to its registration, proposed by the
 * sales clerk; `withdraw`, for Studio to ask about and the shop to withdraw; `refuse`, to reject twice
 * under one key. And `rival`, at the competitor's branch, describing what `held` describes, so Studio
 * groups the two as duplicates (cat §6.2) and neither shop's answers may name the other's.
 */
export type Proposals = Readonly<
  Record<
    | "review"
    | "accept"
    | "match"
    | "replay"
    | "held"
    | "rejected"
    | "competitor"
    | "asked"
    | "consented"
    | "withdraw"
    | "refuse"
    | "rival",
    string
  >
>;

/**
 * Buyers' suggestions of products the catalog lacks (B06, B08; cat §6.3; FQ55), each read by its buyer
 * and Studio's admin alone, never by a shop (nothing reaches any shop), and by Studio by its id alone,
 * never its buyer's name, number or account (T13). The owning buyer's, waiting for Studio: `review`
 * (to read and refuse decisions on, with a brand and details), `resolve`, `request` and `refuse` (for
 * Studio to resolve, to ask about, and to reject twice under one key); `asked`, waiting for the buyer's
 * answer to Studio's request (its message the buyer's and the admin's, Studio's own note the admin's
 * alone); `resolved`, to the published family `entries.family`; `rejected`, its reason the buyer's and
 * the admin's. The other buyer's: `other`, waiting, without a category; and `twin`, waiting, naming
 * the catalog's own public product, so Studio groups it with the shops' proposals of that name (cat
 * §6.2) and no shop's answer may carry it.
 */
export type Suggestions = Readonly<
  Record<"review" | "resolve" | "request" | "refuse" | "asked" | "resolved" | "rejected" | "other" | "twin", string>
>;

/**
 * Requests (B07, B08; slice 3; spec §4): `zone`, the open zone of a locality of its own where requests
 * are switched on and an approved merchant's branch (`branch`) registers the catalog's variant, new and
 * available, so the predicate admits that branch for a request of it reaching `zone` (T65); `version`,
 * that variant's published version. The owning buyer's requests, each reaching Mes zones (its open
 * ones) and `zone`, told to `branch`: `read` (active, with `photo`), `editing`, `closing` and
 * `replayed` (active, for an edit and two closes), `expired` and `lapsed` (past their expiry, to read
 * and edit, and to renew), `closed` and `reserved`; and the other buyer's `other`, active. Each budget
 * is its buyer's alone; each id, reference and description too, but for the requests open when the
 * leads' rows run (`read`, `editing`, `lapsed` once renewed, and `other`), which `LEAD_READERS` read at
 * their own branches. `read` was sent when every price shops listed was above its budget, which is all they read of
 * that amount; and `words`, active, is for a product the catalog doesn't know, in its buyer's words, to the shops of
 * the world's category in `zone` alone, which `CATEGORY_READERS` read (ADR-094). `foreignPhoto` is a ready request photo of an account that isn't a role, which no
 * caller may attach. `rival`: a second approved merchant's branch in `zone`, registering the variant
 * too, never told of the requests (it reads them through the predicate alone, ADR-045).
 */
/**
 * The buyers' Trouve-moi ça sessions (Stage 2A slice 2 part 3; db/migrations/0038), each naming the
 * catalog's variant at its published version, asking its condition next, its budget and id for its buyer
 * alone (T8): the owning buyer's `read` (read, and refused with a stale or no `If-Match`), `answering` and
 * `replayed` (taps), `discarding` and `discardReplay` (discards), `discarded`, `expired` (its last change two
 * days ago) and `completed` (by the owning buyer's closed request); the other buyer's `other` (read),
 * `otherAnswering`, `otherDiscarding` and `publishing` (which a request names, so its buyer's publication
 * completes it and anyone else's is refused); the owning buyer's `messaging` and `messageReplay`, and the
 * other buyer's `otherMessaging`, for the buyer's words (part 4).
 */
export type Guidance = Readonly<
  Record<
    | "read"
    | "answering"
    | "replayed"
    | "discarding"
    | "discardReplay"
    | "discarded"
    | "expired"
    | "completed"
    | "other"
    | "otherAnswering"
    | "otherDiscarding"
    | "publishing"
    | "messaging"
    | "messageReplay"
    | "otherMessaging",
    string
  >
>;

/**
 * Recordings of the buyers' guidance sessions (db/migrations/0041), as createIntentGuidanceRecording writes
 * one, by state: the owning buyer's, in its `read` session, `ready` and `replay` (a clear file there),
 * `unsent` (no file yet), `long` (a file that states 31 seconds), `unclear` (half a second: the fake hears
 * nothing) and `transcribed` (done, its file gone); its `elsewhere`, in its `answering` session; its
 * `expired` and `discarded`, in those sessions; and the other buyer's `other`, in its `other` session.
 */
export type Voice = Readonly<
  Record<
    | "ready"
    | "replay"
    | "unsent"
    | "long"
    | "unclear"
    | "transcribed"
    | "elsewhere"
    | "expired"
    | "discarded"
    | "other",
    string
  >
>;

/**
 * The buyers' searches in Le Prix du Jour (Stage 3; db/migrations/0057), each in the requests place's zone, where a
 * price counts, and the world's first, where none does, after the priced pack's word, both packs followed found, its id for
 * its buyer alone: the owning buyer's `read` (read, and refused with a stale or no `If-Match`), `answering` and
 * `replayed` (taps), `messaging` and `messageReplay` (words), `discarding` and `discardReplay` (discards), `discarded`
 * and `expired` (its last change two days ago); and the other buyer's `other` (read), `otherAnswering`,
 * `otherMessaging` and `otherDiscarding`.
 */
export type PriceGuidance = Readonly<
  Record<
    | "read"
    | "answering"
    | "replayed"
    | "messaging"
    | "messageReplay"
    | "discarding"
    | "discardReplay"
    | "discarded"
    | "expired"
    | "other"
    | "otherAnswering"
    | "otherMessaging"
    | "otherDiscarding",
    string
  >
>;

/**
 * Recordings of those searches, by state: the owning buyer's in its `read` session, `ready` and `replay` (a clear file
 * there) and `unsent` (no file yet), and `elsewhere`, in its `answering` session; and the other buyer's `other`.
 */
export type PriceVoice = Readonly<Record<"ready" | "replay" | "unsent" | "elsewhere" | "other", string>>;

/**
 * Mes produits' search sessions (Stage 2A slice 5; db/migrations/0042), each within the catalog's variant's
 * category, asking its condition next, with the variant as its one candidate, its id for its maker alone:
 * the first branch's sales clerk's at that branch, `read` (read, and refused with a stale or no `If-Match`),
 * `answering` and `replayed` (taps), `messaging` and `messageReplay` (words), `discarding` and
 * `discardReplay` (discards), `discarded` and `expired` (its last change two days ago); and the competitor's
 * sales clerk's at its own branch, `competitor` (read), `competitorAnswering`, `competitorMessaging` and
 * `competitorDiscarding`.
 */
export type ShopGuidance = Readonly<
  Record<
    | "read"
    | "answering"
    | "replayed"
    | "messaging"
    | "messageReplay"
    | "discarding"
    | "discardReplay"
    | "discarded"
    | "expired"
    | "competitor"
    | "competitorAnswering"
    | "competitorMessaging"
    | "competitorDiscarding",
    string
  >
>;

/**
 * Recordings of Mes produits' sessions (db/migrations/0041, 0042), as createProductSelectionRecording writes
 * one: the first branch's clerk's `ready` and `replay` (a clear file), `unsent` (no file yet) and
 * `transcribed` (done, its file gone, its transcript the clerk's alone), in its `read` session; its
 * `elsewhere`, in its `answering` session; and the competitor's clerk's `competitor`, in its `competitor`
 * session.
 */
export type ShopVoice = Readonly<
  Record<"ready" | "replay" | "unsent" | "transcribed" | "elsewhere" | "competitor", string>
>;

/** Sessions on a plan's terms (Stage 6; M13): the first branch's manager's in each state a command meets, its owner's, and a competitor's owner's at their own branch. */
export type PlanSessions = Readonly<
  Record<
    | "read"
    | "messaging"
    | "messageReplay"
    | "discarding"
    | "discardReplay"
    | "discarded"
    | "expired"
    | "owner"
    | "competitor",
    string
  >
>;

/**
 * Private offers' guidance sessions (Stage 2A slice 5, part 2; db/migrations/0042), each bound to a branch
 * and a lead of the world's, its id and its draft for its maker alone: the requests place's sales clerk's
 * at its branch on `read`, at its revision, `read` (read, and refused with a stale or no `If-Match`; its
 * draft's unit price a sentinel for the clerk alone), `answering` and `replayed` (taps), `messaging` and
 * `messageReplay` (words), `discarding` and `discardReplay` (discards), `discarded` and `expired` (its last
 * change two days ago); its `stale`, on `reconfirm` at revision 1, which its buyer revised since to terms
 * the place still meets (OFFER_STALE); its `unread`, on `closed`, which the place never offered on (as a
 * missing session); `seller.offer_holder_lost_eligibility`'s `ended` and `endedDiscarding` at its branch, on
 * `revised` at revision 1, which no longer admits it after its offer (STATE_CONFLICT; FQ69); and the rival's
 * sales clerk's at its branch on `read`, `competitor` (read), `competitorAnswering` and `competitorMessaging`.
 */
export type OfferSessions = Readonly<
  Record<
    | "read"
    | "answering"
    | "replayed"
    | "messaging"
    | "messageReplay"
    | "discarding"
    | "discardReplay"
    | "discarded"
    | "expired"
    | "stale"
    | "unread"
    | "ended"
    | "endedDiscarding"
    | "competitor"
    | "competitorAnswering"
    | "competitorMessaging",
    string
  >
>;

export interface Requests {
  readonly zone: string;
  readonly locality: string;
  readonly branch: string;
  readonly rival: string;
  readonly version: number;
  readonly photo: string;
  readonly foreignPhoto: string;
  /** The owning buyer's request photos the worker hasn't passed: one waiting, one refused. */
  readonly pendingPhoto: string;
  readonly rejectedPhoto: string;
  readonly intents: Readonly<
    Record<
      | "read"
      | "editing"
      | "closing"
      | "replayed"
      | "expired"
      | "lapsed"
      | "closed"
      | "reserved"
      | "other"
      | "reconfirm"
      | "outdated"
      | "withdrawn"
      | "declined"
      | "revised"
      | "holding"
      | "lapsing"
      | "collecting"
      | "handing"
      | "flagged"
      | "dismissed"
      | "removed"
      | "words",
      string
    >
  >;
  /**
   * The owning buyer's open request naming the catalog seller roles' family, a 43″ screen at least,
   * new, in the place's zone: the place's branch is told of it and admitted (its sales clerk
   * `seller.eligible_branch` reads it), and `seller.eligibility_lost`'s branch was told of it.
   */
  readonly catalog: string;
  /** Each catalog seller role's branch (`CATALOG_SELLERS`). */
  readonly sellers: Readonly<Record<CatalogSeller, string>>;
  /** Each catalog seller role's registration's id (none made for `seller.category_only`'s or `seller.registration_pending`'s). */
  readonly sellerRegistrations: Readonly<Record<CatalogSeller, string>>;
  /**
   * The shops whose offers the world plants or whose clerks send them (slice 4): the requests place's,
   * the rival's and slice 4's two (`OFFER_SELLERS`), each with its branch, its registration of the
   * catalog's variant, new (available but for `seller.stock_unknown`'s, unknown), its merchant and its
   * sales clerk's account. The place's and the rival's lines of it hold five free units.
   */
  readonly offerShops: Readonly<Record<OfferShop, OfferShopIds>>;
  /**
   * The offers (spec §5; slice 4), each sent at version 1 answering revision 1 at the price, note and
   * validity its kind needs, for its branch's sales clerk and its request's buyer alone (T8, T10): the
   * place's `within` on `read`, with `offerPhoto`, the actual item's photo; the rival's `above` on `read`,
   * its total above that request's budget, so its buyer never reads it; the rival's `rivals` on `other`;
   * the place's `reconfirm` on `reconfirm`, which its buyer revised since (revision 2, either condition);
   * `expired` on `outdated`, past its validity; `withdrawn` and `declined`, so stored; and `ended`,
   * `seller.offer_holder_lost_eligibility`'s on `revised`, which its buyer revised to a used one. And S05's
   * (slice 8's part 4): the place's `flagged` on `flagged`, and its `removed` on `removed`, which Studio
   * removed, so it reads ended to the place and suspended to its buyer (FQ69, FQ74).
   */
  readonly offers: Readonly<
    Record<
      | "within"
      | "above"
      | "rivals"
      | "reconfirm"
      | "expired"
      | "withdrawn"
      | "declined"
      | "ended"
      | "flagged"
      | "removed",
      string
    >
  >;
  readonly offerPhoto: string;
  /**
   * The threads (spec §5; slice 4 part 2), each between a request's buyer and one branch: `place` on `read`
   * with the place's branch; `unknown` on `read` with `seller.stock_unknown`'s; `rivals` on `other` with the
   * rival's; `held` on `revised` with the holder's, read-only since its revision (FQ69); `closed` on `closed`
   * with the place's branch, which never offered there, so its buyer alone reads it. Each thread's id and
   * its messages' ids and bodies for its buyer and its branch's sales clerk alone (T10; FQ48).
   */
  readonly threads: Readonly<Record<ThreadOf, string>>;
  /**
   * Their messages: on `place`, the buyer's question `asked` (which the place's clerk reported, its note
   * Studio's alone, T13), the branch's answer `answered`, `hidden`, a branch's message Studio hid on the
   * buyer's report, its body no one's but Studio's (spec §19), and the buyer's `quiet`, never reported; `unknowns` on `unknown` and `holds` on `held`, the branch's; `others` on
   * `rivals` and `closes` on `closed`, the buyer's.
   */
  readonly messages: Readonly<Record<MessageOf, string>>;
  /**
   * Reservations (B22, B23, M12; slice 5; docs/plans/stage-2-reservations.md): the owning buyer's `held`, on
   * `holding`, reserved two days from the world's planting, its code planted; `lapsed`, on `lapsing`, its
   * deadline a day after AT, so it's stored reserved but reads expired, and its request reads active again
   * (A05; T1); and, for the counter's rows (slice 6; docs/plans/stage-2-handover.md), `counter` on
   * `collecting` and `handed` on `handing`, as `held`: the rows hand `handed` over and find `counter` at its
   * limit of attempts, so `held`'s code reissue and cancellation leave them as planted. Each reserves one unit
   * of the catalog's variant, new, at the world's first branch, through that branch's offer
   * (`reservedOffers`): the branch whose merchant Studio asked for information since, so each reads its branch
   * suspended (FQ46). The first branch's line holds their four units reserved. Each reservation's id,
   * reference, purchase's id, reference and amount are for its buyer and the branch's staff who confirm
   * pickups (staff.owner, cashier.branch); the code is its buyer's alone, in getPickupCode alone (T13), and
   * here (`pickupCodes`) for the counter's rows to type, as a cashier types what the buyer shows.
   */
  readonly reservations: Readonly<Record<ReservationOf, string>>;
  readonly reservedOffers: Readonly<Record<ReservationOf, string>>;
  /** The place's offer handed over: the one the published storefront's visible review is about (slice 7). */
  readonly soldOffer: string;
  /** Each reservation's purchase (`Requests["reservations"]`): its id, its reference and its amount to collect. */
  readonly purchases: Readonly<
    Record<ReservationOf, { readonly id: string; readonly reference: string; readonly amount: number }>
  >;
  /** Each reservation's planted pickup code, as its buyer reads it. */
  readonly pickupCodes: Readonly<Record<ReservationOf, string>>;
  /**
   * The published storefront (slice 7; W03, B31): the requests place's branch, its merchant approved, by its
   * public id, with two of the owning buyer's purchases there handed over and reviewed, the `visible` review
   * answered by the branch, the `hidden` one hidden by Studio (FQ44).
   */
  readonly storefront: {
    readonly publicId: string;
    /** The same merchant's second branch, published with it and suspended: its storefront reads closed. */
    readonly closedPublicId: string;
    readonly reviews: { readonly visible: string; readonly hidden: string };
  };
  /**
   * S04's reports (slice 8's part 3): the branch owner's of the storefront's reviews, the `visible` one's
   * `open`, the `hidden` one's `decided` by Studio's hiding; and of the place's thread's messages, the
   * clerk's of `asked` `open`, the buyer's of `hidden` `decided` by Studio's hiding.
   */
  readonly reports: {
    readonly reviews: { readonly open: string; readonly decided: string };
    readonly messages: { readonly open: string; readonly decided: string };
  };
  /**
   * S05's reported requests (slice 8's part 4), the owning buyer's, each reported by the place's clerk from the
   * place's branch (`reports`): `flagged`, open to its branches like `read`, with the place's `flagged` offer,
   * its report undecided; `dismissed`, open too, its report dismissed by the world's admin; `removed`, removed
   * by the world's admin as previewed, its report decided by the removal. And previews of removing `flagged`
   * no removal can apply (`previews`): `other`, the world's support's, which an admin can't use (NOT_FOUND);
   * `stale`, the admin's, counting nothing; `expired`, the admin's, past its ten minutes. Each request's id and
   * description, each report's id and note, and each decision's id and reason, Studio's support and admin's
   * in S05 (`inS05`); never the budget (T8).
   */
  readonly flagged: {
    readonly reports: { readonly flagged: string; readonly dismissed: string; readonly removed: string };
    readonly previews: { readonly other: string; readonly stale: string; readonly expired: string };
  };
}

/** What a shop says of a product, or of itself (`PlantedWorld["details"]`), and the reports of it. */
export type DetailsOf = "counted" | "offered" | "own" | "hidden" | "page" | "unpublished" | "closed";
export type DetailsReportOf = "open" | "decided" | "page";
/** Its id, its recording's, and its photo's with its public copy's key: a product's alone has one (ADR-104). */
interface PlantedDetails {
  readonly id: string;
  readonly recording: string;
  readonly photo?: { readonly id: string; readonly key: string };
}

/** The reservations of `Requests["reservations"]`. */
export type ReservationOf = "held" | "lapsed" | "counter" | "handed";

/** The cases of `Cases`. */
export type CaseOf = "open" | "reviewed" | "resolved" | "appealed" | "answered" | "requested" | "studio" | "access";

/**
 * The owning buyer's support cases (slice 8; B30, S04; docs/plans/stage-2-support.md), as the case commands
 * write them, none holding a reservation: `open`, a deletion request with one photo of evidence; `reviewed`,
 * in review, taken by the world's admin, with an internal note (Studio's alone, T9) and a message to the
 * buyer; `resolved`, closed, with the words to the buyer and the internal reason (Studio's alone), which
 * appealSupportCase's row appeals; `appealed`, closed and appealed, waiting for an admin's answer;
 * `answered`, resolved, appealed and answered, its appeal's reason Studio's alone; `requested`, about the
 * owning buyer's request for the roles' family (`Requests["catalog"]`), whose id and reference Studio reads
 * as its subject, never its budget (T8); `studio`, Studio's own account_recovery for the account, which
 * its buyer never reads (T7); and `access`, another Studio opened, which no row resolves, the case the
 * world's accesses to the account are for (`Accounts`; part 2). Each case's id, reference, statement and words
 * to the buyer are for its buyer and Studio's support and admin; `studio`'s and `access`'s for those two
 * alone. Beside them, the owning
 * buyer's evidence uploads: `attached`, `open`'s photo; and two attached nowhere, `spare`, ready, and
 * `pending`, not yet checked.
 */
export type Cases = Readonly<Record<CaseOf, string>> & {
  readonly attached: string;
  readonly spare: string;
  readonly pending: string;
};

/**
 * The owning buyer's account as Studio's search and accesses find it (S04; slice 8's part 2; T13): the
 * number's last six digits, the account's reference and the `access` case's, which a search sends; and three
 * accesses through the
 * `access` case, as openStudioAccount writes them (db/migrations/0033), on the database's clock: `support`'s
 * and `admin`'s, each opened just before the matrix and its operator's own, and `ended`, support's, opened two
 * hours before, its hour past; and `closed`, support's, through the `studio` case, which
 * resolveStudioSupportCase's row resolves before the account rows. Each access's reason is its operator's to
 * read through it while it lasts, and support's and admin's in its case's history (an `account_action` step).
 */
export interface Accounts {
  readonly digits: string;
  readonly reference: string;
  readonly caseReference: string;
  readonly accesses: {
    readonly support: string;
    readonly admin: string;
    readonly ended: string;
    readonly closed: string;
  };
}

/**
 * Where the owning buyer reads a case of theirs (B30; slice 8): its subject's branch, the world's first, as
 * in its reservations' reads (`OWNER_RESERVATION_READS`).
 */
export const OWNER_CASE_READS: readonly string[] = [
  "createSupportCase",
  "getSupportCase",
  "listMySupportCases",
  "addSupportCaseMessage",
  "appealSupportCase",
];

/**
 * Where Studio's support and admin read a case (S04; spec §17, §32; slice 8): its account by its id (masked:
 * the number's last two digits, T13), its subject's reference, branch and amounts, and the operators who acted.
 */
export const STUDIO_CASE_READS: readonly string[] = [
  "listStudioSupportCases",
  "getStudioSupportCase",
  "updateStudioSupportCase",
  "resolveStudioSupportCase",
  "createStudioSupportCase",
];
const STUDIO_CASES: Reading = { roles: ["studio.support", "studio.admin"], onlyIn: STUDIO_CASE_READS };

/**
 * Where all three of Studio's roles read a case about a payment or a sale (S07; FQ71; T9; Stage 4): one of them, with its
 * money, both sides' words and photos and who acted; and the queue, which names it.
 */
const ONE_MONEY_CASE_READS: readonly string[] = [
  "getStudioSupportCase",
  "updateStudioSupportCase",
  "writeToStudioCaseShop",
  "promiseStudioCaseNews",
  "resolveStudioSupportCase",
  "decideStudioCase",
  "answerStudioShopAppeal",
  "addStudioCaseProofs",
  "proposeStudioCaseCorrection",
];
export const ONE_MONEY_CASE: Reading = {
  roles: ["studio.support", "studio.finance", "studio.admin"],
  onlyIn: ONE_MONEY_CASE_READS,
};
const MONEY_CASES: Reading = { ...ONE_MONEY_CASE, onlyIn: ["listStudioSupportCases", ...ONE_MONEY_CASE_READS] };
/** Where finance and administration read who may bear a payment taken back (S07; FQ127; 0073): with that case's money. */
export const CASE_CORRECTIONS: Reading = { ...ONE_MONEY_CASE, roles: ["studio.finance", "studio.admin"] };
/** Where an administrator reads what a decision would move (S07; FQ128): the case, and what's left of its price. */
const DECISION_PREVIEWS: Reading = { roles: ["studio.admin"], onlyIn: ["previewStudioCaseDecision"] };
/** Where the first branch's owner and manager read its cases (M19; T9, T20): in Espace Pro, and nothing of a customer's. */
export const SHOP_CASES: Reading = {
  roles: ["staff.owner", "staff.manager"],
  onlyIn: ["listBranchCases", "getBranchCase", "createBranchCase", "addBranchCaseMessage", "appealBranchCase"],
};

/** Where a shop's owner and its finance read those about a payout (M19): the first branch's manager reads none. */
export const PAYOUT_CASES: Reading = { ...SHOP_CASES, roles: ["staff.owner", "staff.finance"] };
/**
 * Where they read a branch's money (M18; T9, T20): its sums; the sales that are blocked, each with its case for the
 * owner alone; and its payouts, all of them, or one with its sales and its case.
 */
const inM18 = (...operations: readonly string[]): Reading => ({
  roles: ["staff.owner", "staff.finance"],
  onlyIn: operations,
});
const BLOCKED_SALES = inM18("listBranchBlockedSales");
const BLOCKED_CASES: Reading = { ...BLOCKED_SALES, roles: ["staff.owner"] };
const SHOPS_PAYOUT = inM18("getBranchPayout");
const SHOPS_PAYOUTS = inM18("listBranchPayouts", "getBranchPayout");
const SHOPS_SUMS = inM18("getBranchFinances");
/** Where the owner alone reads the cases about a sale of that shop: it has no manager, and its finance reads none (M19). */
const OWNERS_CASES: Reading = { ...SHOP_CASES, roles: ["staff.owner"] };

/**
 * Where Studio's support and admin read an account (S04; spec §19, §32; T13; slice 8's part 2): masked in a
 * search, and through an access, the operator's own, for one of its cases: its id and reference, the number's
 * last two digits, its zones, its cases, and what was done through the access.
 */
export const STUDIO_ACCOUNT_READS: readonly string[] = [
  "searchStudioAccounts",
  "createStudioSupportCase",
  "openStudioAccount",
  "getStudioAccount",
  "revokeStudioAccountSessions",
  "recordStudioAccountRequest",
];
const STUDIO_ACCOUNTS: Reading = { roles: ["studio.support", "studio.admin"], onlyIn: STUDIO_ACCOUNT_READS };

/**
 * Where Studio's support and admin read a case's subject (S04): its reference, branch and amounts, in a case's
 * own answers; never in the queue, which names the subject by its title alone.
 */
export const STUDIO_CASE_SUBJECT_READS: readonly string[] = [
  "getStudioSupportCase",
  "updateStudioSupportCase",
  "resolveStudioSupportCase",
];
const STUDIO_CASE_SUBJECTS: Reading = { roles: ["studio.support", "studio.admin"], onlyIn: STUDIO_CASE_SUBJECT_READS };

/**
 * Where Studio's support and admin read a reported review or thread message (S04; spec §19, §20; slice 8's
 * part 3): the report with its note, the review or the message as it was reported, the branch's response,
 * and the decision with its reason. Never the buyer's account, the purchase or the reporter's.
 */
export const STUDIO_MODERATION_READS: readonly string[] = [
  "listStudioReviewReports",
  "getStudioReviewReport",
  "decideStudioReviewReport",
  "listStudioMessageReports",
  "getStudioMessageReport",
  "decideStudioMessageReport",
];
export const STUDIO_MODERATION: Reading = {
  roles: ["studio.support", "studio.admin"],
  onlyIn: STUDIO_MODERATION_READS,
};

/**
 * Where Studio's support and admin read what a shop said of its product, reported (S04; spec §19; ADR-092): the details'
 * id and note, its photos (ADR-104), the report with its note, and the decision with its reason. Never the recording's
 * id, who saved them, or the reporter's account.
 */
export const STUDIO_DETAILS: Reading = {
  roles: ["studio.support", "studio.admin"],
  onlyIn: ["listStudioDetailsReports", "getStudioDetailsReport", "decideStudioDetailsReport"],
};

/**
 * Where Studio's support and admin read a reported request (S05; spec §19; slice 8's part 4), each value in the
 * answers that carry it alone (`inS05`): its id in all five; its buyer's account reference in the queue, its read
 * and a removal's preview; its description, photos, reports (their ids and notes) and decisions (their ids and
 * reasons) in its read alone; its offers by branch with their totals in its read, a preview and a removal; a
 * decision's own reason in the answer that made it. Never its budget (T8).
 */
export const STUDIO_REQUEST_READS: readonly string[] = [
  "listStudioIntentReports",
  "getStudioIntent",
  "previewStudioIntentRemoval",
  "dismissStudioIntentReports",
  "removeStudioIntent",
];
export const inS05 = (...operations: readonly string[]): Reading => ({
  roles: ["studio.support", "studio.admin"],
  onlyIn: operations,
});
/**
 * Where Studio's support and admin read the shops (studio §7.1, §7.3), each value in the answers that carry it
 * alone: a shop's branches by name and id in the list and its own page, with a branch's address, landmark and
 * photos, and its team's grants, in its page alone; a branch's registered products in their own list, which
 * names that branch. Never a revoked grant, nor the owner's own (they're said once, by their number's end).
 * The matrix opens the world's merchant alone, so the competitor's values are read in the list and nowhere else.
 */
const inShops = (
  ...operations: readonly ("listStudioShops" | "getStudioShop" | "listStudioBranchProducts")[]
): Reading => ({ roles: ["studio.support", "studio.admin"], onlyIn: operations });
const SHOP_LIST = inShops("listStudioShops");
const SHOP_BRANCHES = inShops("listStudioShops", "getStudioShop");
const SHOP_PAGE = inShops("getStudioShop");
const SHOP_PRODUCTS = inShops("listStudioBranchProducts");
/**
 * Where Studio's support and admin read a price drawn to be checked (S05; spec §35; FQ118 to FQ121): the amount, its
 * time and its end, the shop, and once recorded the result's time, in all three; where to go, the note and who recorded
 * it in the check's own read and the answer that made it.
 */
export const PRICE_CHECKS = inS05("listStudioPriceChecks", "getStudioPriceCheck", "recordStudioPriceCheck");
export const PRICE_CHECK = inS05("getStudioPriceCheck", "recordStudioPriceCheck");
/** Where the same two read a price cut by more than half (S05; ADR-099, FQ163): what it was, what it is, its shop. */
const PRICE_DROPS = inS05("listStudioPriceDrops", "showStudioPriceDrop");

/** Where a buyer reads their own payments (B28); one of them, with what was taken and its final price. */
const MY_PAYMENTS = ["listMyPayments", "getPaymentAttempt", "checkPaymentAttempt"];
const MY_PAYMENT = ["getPaymentAttempt", "checkPaymentAttempt"];
/** A branch's staff, in the history of its stock alone (M11): which plan moved a unit, and who published it. */
const inStockHistory = (roles: readonly Role[]): Reading => ({ roles, onlyIn: ["listStockMovements"] });
/** Where a purchase a plan made names its payment (B23; ADR-078). */
const MY_COLLECTED = ["getReservation", "getPurchase"];
const PAYERS: Reading = { roles: ["buyer.owner", "buyer.other"], onlyIn: MY_PAYMENTS };
/** Where Studio's finance and administration read money (S09, S10, S11): payments first, all of them, then one. */
const inS09 = (...operations: readonly string[]): Reading => ({
  roles: ["studio.finance", "studio.admin"],
  onlyIn: operations,
});
const PAYMENTS = inS09("listStudioPaymentsToCheck", "searchStudioPayments", "getStudioPayment", "checkStudioPayment");
const ONE_PAYMENT = inS09("getStudioPayment", "checkStudioPayment");
/** Where they read refunds (S10): one of them, with the partner's own reference and what's said of it, or all. */
const ONE_REFUND_READS = ["getStudioRefund", "reconcileStudioRefund", "followStudioRefund", "relaunchStudioRefund"];
export const ONE_REFUND = inS09(...ONE_REFUND_READS);
const REFUNDS = inS09("listStudioRefunds", ...ONE_REFUND_READS);
/** Where they read payouts (S11): one of them, with its sales and what was said of it, or all; and the sales that wait. */
const ONE_PAYOUT_READS = ["getStudioPayout", "reconcileStudioPayout"];
export const ONE_PAYOUT = inS09(...ONE_PAYOUT_READS);
const PAYOUTS = inS09("listStudioPayouts", "previewStudioPayouts", "sendStudioPayouts", ...ONE_PAYOUT_READS);
const HELD_SALES = inS09("listStudioHeldSales");
/** Where they read the partner's statements (S12): the days, or one with both sides' sums; and the differences, or one. */
const STATEMENTS = inS09("listStudioStatements", "getStudioStatement");
const ONE_STATEMENT = inS09("getStudioStatement");
const ONE_DIFFERENCE_READS = [
  ...["getStudioDifference", "reconcileStudioDifference", "followStudioDifference", "addStudioDifferenceProofs"],
  ...["giveBackStudioDifference", "proposeStudioDifferenceCorrection"],
];
export const ONE_DIFFERENCE = inS09(...ONE_DIFFERENCE_READS);
/** Where they read one correction alone, decided (S12): what it does, and what its two people wrote. */
export const CORRECTIONS = inS09("decideStudioCorrection");
const DIFFERENCES = inS09("listStudioDifferences", ...ONE_DIFFERENCE_READS);
/** Where they read the first of each that waits, and the last statement: the money's measures (spec §33). */
const MEASURES = inS09("getStudioMoneyHealth");

/** A reported request's id: in every S05 answer. */
export const STUDIO_REQUESTS: Reading = inS05(...STUDIO_REQUEST_READS);
/** The queue alone (listStudioIntentReports). */
const S05_QUEUE = inS05("listStudioIntentReports");
/** A reported request's own read alone (getStudioIntent). */
const S05_READ = inS05("getStudioIntent");

/** The owning buyer reading the branch of a case's subject, in their case's answers (B30). */
export const OWNER_CASES: Reading = { roles: ["buyer.owner"], onlyIn: OWNER_CASE_READS };

/** The threads of `Requests["threads"]`. */
export type ThreadOf = "place" | "unknown" | "rivals" | "held" | "closed";
/** The messages of `Requests["messages"]`. */
export type MessageOf = "asked" | "answered" | "hidden" | "quiet" | "unknowns" | "others" | "holds" | "closes";

/** The shops of `Requests["offerShops"]`. */
export type OfferShop = "place" | "rival" | OfferSeller;
export interface OfferShopIds {
  readonly branch: string;
  readonly registration: string;
  readonly merchant: string;
  readonly clerk: string;
}

/**
 * The world's requests still open when the leads' rows run (matrix.ts): `read`, `editing` and `other`
 * stay active through the buyers' rows, and `lapsed` is renewed by renewIntent's; `closing` and
 * `replayed` are closed by closeIntent's; slice 4's `reconfirm`, `outdated`, `withdrawn` and `declined`
 * stay active, read by every branch they admit; `revised` admits no branch at its revision 2; S05's
 * `flagged` and `dismissed` stay active (Studio's rows remove `flagged` last); and the rest never open.
 */
export const OPEN_FOR_LEADS: readonly (keyof Requests["intents"])[] = [
  "read",
  "editing",
  "lapsed",
  "other",
  "reconfirm",
  "outdated",
  "withdrawn",
  "declined",
  "flagged",
  "dismissed",
  "words",
];

const AT = "2026-12-02T08:40:00Z";
const DAY_BEFORE = "2026-12-01T08:40:00Z";
/** When the addresses with their own check were added: after their shops' files (FQ146). */
const ADDED_AT = "2026-12-02T09:00:00Z";
/** `now`, `hours` hours earlier; and an instant of the server's as text. */
const hoursAgo = (now: ServerNow, hours: number): ServerNow =>
  Object.assign({}, now, { epochMicroseconds: now.epochMicroseconds - BigInt(hours * 3_600_000_000) });
const isoOf = (now: ServerNow) => new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
/** When the owning buyer reserved at the first branch's price of the day (`plantPriced`). */
const PRICED_AT = "2026-12-03T14:00:00Z";
/**
 * The size, in bytes, of a ready upload's checked copy, which no answer carries: seven digits, more than a
 * pickup or sign-in code's six, and three of them 7 to 9 in a row, which no amount, number or instant holds.
 * Five digits sat inside a pickup code by chance, one code in some 11 000 (`ci` run 51878681868).
 */
const CHECKED_SIZE = 9_876_543;
/** A 43″ screen, as a catalog version states it (cat §5.1). */
const SCREEN_43 = { type: "number", key: "ecran_pouces", value: 43 };

/**
 * An id or name for the world's own rows, its tail letters only (96 random bits). In hex, as it was,
 * a tail held runs of digits, and now and then a planted sign-in code sat inside an answer's id or
 * name, which the scanner rightly reported (twice in `ci` by 2026-12-09).
 */
export function random(prefix: string): string {
  return `${prefix}_${letters(12)}`;
}

/**
 * Numbers no sentinel may take: those drawn in this run, and those the database already knows when
 * the world is planted (an account's, or one with sign-in limits from the suites before). A run
 * draws some 700 numbers from a million, so without this two would match about one run in five,
 * and a cell's code request could meet another's resend timer (RATE_LIMITED) or account.
 */
const TAKEN_NUMBERS = new Set<string>();

/**
 * Which part of the synthetic range this process draws its numbers from, and of the budgets' and prices'
 * digits (`ofThisShare`): all of it, unless the privacy matrix runs in parts side by side (./matrix-part.ts),
 * each in its own process with its own world, which can't see what the others drew. Each part draws from
 * its own share, so two worlds never take one number, nor one amount.
 */
let share = { part: 0, of: 1 };

/** Draws this process's numbers and amounts from part `part` (from 0) of `of` equal shares of them. */
export function drawNumbersFrom(part: number, of: number): void {
  if (!Number.isInteger(of) || of < 1 || of > 100 || !Number.isInteger(part) || part < 0 || part >= of) {
    throw new Error(`privacy: no share ${String(part)} of ${String(of)} of the numbers`);
  }
  share = { part, of };
}

/**
 * The last six digits of every number taken, and every code planted: a code is never a number's
 * last six digits, nor a number's a code. A guard only: no answer carries a whole number today (each
 * shows its last two digits), and if one ever rightly does, it can't hold a planted code by chance.
 */
const TAKEN_ENDINGS = new Set<string>();
const PLANTED_CODES = new Set<string>();

/**
 * Every sum worked out from planted ones, as an answer writes it: from two of them in this process (`drawnBeside`), and
 * from the amounts of a planted world, each branch's sums among them, and its instants (`keepApartFrom`). No number or
 * code drawn here later is in one. Another part's are drawn in its own, and some totals aren't here (docs/LIMITATIONS.md, 26 December 2026).
 */
const DRAWN_SUMS: string[] = [];
/** Codes and numbers drawn from now on are in none of these amounts, or instants in microseconds. */
export function keepApartFrom(amounts: Iterable<number>): void {
  for (const digits of new Set(Array.from(amounts, String))) if (digits.length >= 6) DRAWN_SUMS.push(digits);
}
const inSums = (digits: string): boolean => DRAWN_SUMS.some((sum) => sum.includes(digits));

/**
 * What a shop's `sums` become once a cell has moved one of its sales: each of them with one of its `amounts` more, or less.
 * What a difference with the partner gives back, or a correction that has Mon Bro bear a payment taken back, changes them
 * while the matrix runs, after its codes began to be drawn (`ci` run 53034156497).
 */
export function movedBy(sums: readonly number[], amounts: readonly number[]): number[] {
  return sums.flatMap((sum) => amounts.flatMap((amount) => [sum + amount, Math.abs(sum - amount)]));
}

/**
 * A number in the synthetic range the project's test data uses (+226 00 …, which no Burkina Faso
 * operator assigns; T60, the contract's fixtures), in its three written forms, never one taken
 * before. The scanner also finds it written with spaces, dots or dashes between its digits.
 */
export function phoneSentinel(label: string, visibleTo: readonly Role[] = []): Sentinel & { e164: string } {
  let local: string;
  const size = Math.floor(1_000_000 / share.of);
  do local = `00${String(randomInt(share.part * size, (share.part + 1) * size)).padStart(6, "0")}`;
  while (TAKEN_NUMBERS.has(`+226${local}`) || PLANTED_CODES.has(local.slice(-6)) || inSums(local));
  TAKEN_NUMBERS.add(`+226${local}`);
  TAKEN_ENDINGS.add(local.slice(-6));
  return { label, e164: `+226${local}`, forms: [`+226${local}`, `226${local}`, local], visibleTo };
}

/**
 * A name, found whole or by its random core alone, in any case, and percent-encoded too. The core is
 * letters only (40 random bits, a to p), so a name is never taken for a phone number where a shop's
 * published text refuses one (T13), and never sits inside an answer's digits by chance.
 */
export function nameSentinel(label: string, visibleTo: readonly Role[]): Sentinel & { name: string } {
  const core = letters(5);
  const name = `Sentinelle ${core}`;
  return { label, name, forms: [name, core], visibleTo };
}

/**
 * Every budget's and price's digits drawn in this process. A matrix part draws over a thousand (part 3,
 * 1 327), most of them prices of eight digits of 1 to 5 (a third of the 390 625), so two could match by
 * chance, or a price sit inside a nine-digit budget or price; a cell's refused price then read as leaking in the
 * answer that rightly shows the other (`ci` run 49738218280). Each is drawn again until no other holds it
 * or sits in it. The parts share one database, and Studio's list of prices to check (`listStudioPriceChecks`)
 * rightly shows every world's drawn prices, so no other part's may match either (`ci` run 51711397878):
 * each part draws from its own share (`ofThisShare`).
 */
const TAKEN_AMOUNTS: string[] = [];

/**
 * Whether every run of eight digits of 1 to 5 in `digits` is of this process's share of them
 * (`drawNumbersFrom`): a price is one such run, a price above every budget ends in one, and a budget holds
 * two. So no part's amount equals another part's, holds it or sits in it. What an equal split leaves over
 * is never drawn.
 */
function ofThisShare(digits: string): boolean {
  const size = Math.floor(5 ** 8 / share.of);
  for (let at = 0; at + 8 <= digits.length; at += 1) {
    const run = digits.slice(at, at + 8);
    if (!/^[1-5]{8}$/u.test(run)) continue;
    const place = Array.from(run).reduce((sum, digit) => sum * 5 + Number(digit) - 1, 0);
    if (Math.floor(place / size) !== share.part) return false;
  }
  return true;
}

function untakenDigits(draw: () => string): string {
  // Few budgets have both runs in one share once there are seven parts or more: said, never a hang.
  for (let tries = 0; tries < 100_000; tries += 1) {
    const digits = draw();
    if (!ofThisShare(digits)) continue;
    if (TAKEN_AMOUNTS.some((taken) => taken.includes(digits) || digits.includes(taken))) continue;
    TAKEN_AMOUNTS.push(digits);
    return digits;
  }
  throw new Error(`privacy: no amount left to draw in share ${String(share.part)} of ${String(share.of)}`);
}

/**
 * An amount in whole F CFA, a request's private budget (T8): nine digits, each 1 to 5, so it can never
 * hold a planted code (whose first digit is 6 to 9), a number's forms (each holds a 0 or a 6), nor fit
 * in an instant's digits (eight at most in a row), and nothing else in an answer holds it by chance:
 * no other budget or price holds it or sits in it (`untakenDigits`).
 */
export function amountSentinel(label: string, visibleTo: readonly Role[]): Sentinel & { amount: number } {
  const digits = untakenDigits(() => Array.from({ length: 9 }, () => String(randomInt(1, 6))).join(""));
  return { label, amount: Number(digits), forms: [digits], visibleTo };
}

/**
 * An amount drawn so that the `sum` it makes with another planted one, their total or their difference, which an answer
 * shows too, holds no planted code or number: 611 234 512 less 11 111 111 is 600 123 401, which holds a number's last
 * eight digits, 00 12 34 01 (`ci` run 51913470948). It looks for those that are planted, not for every one that could
 * be: some amounts have hardly another beside them that makes a sum with none, and looking for one took what was left of
 * the part's share, and the run's whole time (`ci` run 51915440814).
 */
export function drawnBeside<Its extends { readonly amount: number }>(
  draw: () => Its,
  sum: (amount: number) => number,
): Its {
  for (;;) {
    const its = draw();
    const digits = String(sum(its.amount));
    const held = Array.from(digits, (_, at) => digits.slice(at)).some(
      (rest) => PLANTED_CODES.has(rest.slice(0, 6)) || TAKEN_NUMBERS.has(`+226${rest.slice(0, 8)}`),
    );
    if (held) continue;
    DRAWN_SUMS.push(digits);
    return its;
  }
}

/**
 * An offer's price in whole F CFA (spec §5; T8, T32), for its branch and its buyer: within any request's
 * budget, eight digits each 1 to 5 (a budget's nine digits make at least 111 111 111); above every budget,
 * nine digits, the first 6 to 9 and the others 1 to 5 (at least 611 111 111). Like a budget, neither holds
 * a planted code (two digits of 6 to 9 in a row) and nothing else in an answer holds it by chance: no
 * other price or budget holds it or sits in it (`untakenDigits`).
 */
export function priceSentinel(label: string, visibleTo: readonly Role[], above = false): Sentinel & { amount: number } {
  const digits = untakenDigits(() => {
    const rest = Array.from({ length: 8 }, () => String(randomInt(1, 6))).join("");
    return above ? `${String(randomInt(6, 10))}${rest}` : rest;
  });
  return { label, amount: Number(digits), forms: [digits], visibleTo };
}

/** A request's short reference as the API draws it (FQ48), with a digit, so no letters-only id holds it. */
export function referenceSentinel(label: string, visibleTo: readonly Role[]): Sentinel & { reference: string } {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const chars = Array.from({ length: 8 }, () => alphabet[randomInt(0, alphabet.length)] ?? "A");
  chars[randomInt(0, 8)] = "23456789"[randomInt(0, 8)] ?? "2";
  const reference = `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
  return { label, reference, forms: [reference], visibleTo };
}

/**
 * The operations whose answers show the owning buyer the first branch, where its reservations are: a
 * reservation's branch and pickup place, its reserved offers' branch (B22), and its purchases' branch (B23,
 * B24; slice 6).
 */
export const OWNER_RESERVATION_READS: readonly string[] = [
  "previewReservation",
  "createReservation",
  "getReservation",
  "listMyReservations",
  "cancelReservation",
  "getOffer",
  "listIntentMatches",
  "declineOffer",
  "getPurchase",
  "listMyPurchases",
];

/** Where reserving at a price or an answer that holds now is answered, then listed (B22, B23; the matrix's own rows). */
const RESERVING_READS: readonly string[] = [
  "previewReservation",
  "createReservation",
  "listMyReservations",
  "listMyPurchases",
];
/** Where one already made at a price or an answer is read; the matrix cancels none (B22 to B24). */
const RESERVED_READS: readonly string[] = ["getReservation", "listMyReservations", "getPurchase", "listMyPurchases"];

/**
 * How the instants an answer may show start when a list's `next_cursor` writes them in microseconds: 1798282343000000 for
 * 26 December 2026 at 10 h 52. Those of a run share their first eight digits for a hundred seconds, so a code in them is
 * in every cursor of that moment (`ci` run 51937224601): 798282, or 982823. They're the world's fixed days, and from
 * three days before the run to eight after it. The last digits of an instant kept once the world is planted hold no code
 * drawn from then on (`instantsKept`). Those of one that comes later, or beside a code drawn before, still can by
 * chance: about one code and one cursor in 125 000 (docs/LIMITATIONS.md, 26 December 2026).
 */
const DATES: readonly string[] = [
  ...[DAY_BEFORE, AT, PRICED_AT].map((at) => Date.parse(at)),
  ...Array.from({ length: 11 * 864 }, (_, step) => Date.now() + (step - 3 * 864) * 100_000),
].map((at) => String(Math.floor(at / 100_000)));
const inDates = (digits: string): boolean => DATES.some((date) => date.includes(digits));

/**
 * A sign-in code no answer can carry by chance: its first two digits 6 to 9, so it can't sit inside
 * an instant's digits (a year, a month, an hour, minutes or seconds start lower), a count or a wait,
 * nor in the date of one in microseconds (`inDates`); never a number's last six digits; and the
 * world's ids and names hold no digit (`random`).
 */
export function plantedCode(): string {
  let code: string;
  do code = `${String(randomInt(6, 10))}${String(randomInt(6, 10))}${String(randomInt(0, 10_000)).padStart(4, "0")}`;
  while (PLANTED_CODES.has(code) || TAKEN_ENDINGS.has(code) || inSums(code) || inDates(code));
  PLANTED_CODES.add(code);
  return code;
}

/**
 * The amounts the database keeps in a column of their own, now, and those « Argent de la boutique » adds up for each branch:
 * as they are, and as one more move of one of its sales would leave them (`movedBy`).
 */
async function amountsKept(sql: Sql, clock: Clock): Promise<number[]> {
  return sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    const amounts: number[] = [];
    const columns = await tx<{ table: string; column: string }[]>`
      SELECT c.table_name AS table, c.column_name AS column
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = 'app' AND t.table_type = 'BASE TABLE' AND c.column_name LIKE '%\\_xof'
        AND c.data_type IN ('integer', 'bigint')`;
    if (columns.length === 0) throw new Error("privacy: no amount is kept anywhere");
    for (const { table, column } of columns) {
      const kept = await tx<{ amount: number }[]>`
        SELECT DISTINCT ${tx(column)}::float8 AS amount FROM ${tx(`app.${table}`)} WHERE ${tx(column)} IS NOT NULL`;
      amounts.push(...kept.map(({ amount }) => Math.abs(amount)));
    }
    const branches = await tx<{ id: string; merchant_id: string }[]>`
      SELECT DISTINCT b.id, b.merchant_id FROM app.branch b JOIN app.paid_order o ON o.branch_id = b.id`;
    if (branches.length === 0) throw new Error("privacy: no branch has any money");
    let moved = 0;
    for (const { id, merchant_id: merchantId } of branches) {
      const finances = await financesOf(tx, { id, merchantId }, undefined, now);
      const sums = Object.values(finances).filter((value) => typeof value === "number");
      const moves = await tx<{ amount: number }[]>`
        WITH its AS (SELECT d.id FROM app.paid_order o JOIN app.debit d ON d.order_id = o.id WHERE o.branch_id = ${id})
        SELECT l.amount_xof::float8 AS amount
        FROM its JOIN app.journal_entry j ON j.debit_id = its.id JOIN app.journal_line l ON l.entry_id = j.id
        UNION SELECT r.amount_xof::float8 FROM its JOIN app.refund r ON r.debit_id = its.id`;
      moved += moves.length;
      amounts.push(
        ...sums,
        ...movedBy(
          sums,
          moves.map(({ amount }) => amount),
        ),
      );
    }
    if (moved === 0) throw new Error("privacy: no branch's money ever moved");
    return amounts;
  });
}

/**
 * Every instant the database keeps, now, in microseconds, as a list's `next_cursor` writes the one it ends on: nearly
 * always one of these, and once one worked out from it (`settlesSince`, services/api/src/money/payment-reads.ts).
 */
async function instantsKept(sql: Sql): Promise<number[]> {
  const columns = await sql<{ table: string; column: string }[]>`
    SELECT c.table_name AS table, c.column_name AS column
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'app' AND t.table_type = 'BASE TABLE' AND c.data_type = 'timestamp with time zone'`;
  if (columns.length === 0) throw new Error("privacy: no instant is kept anywhere");
  const instants = new Set<number>();
  for (const { table, column } of columns) {
    const kept = await sql<{ micros: number }[]>`
      SELECT DISTINCT (extract(epoch FROM ${sql(column)}) * 1000000)::bigint::float8 AS micros
      FROM ${sql(`app.${table}`)} WHERE isfinite(${sql(column)})`;
    for (const { micros } of kept) instants.add(micros);
  }
  return [...instants];
}

const STUDIO = ["studio.support", "studio.finance", "studio.admin"] as const;

/** Everyone, in a published storefront's answers alone (getPublicStorefront; W03, B31; spec §18; T16). */
const PUBLIC_STOREFRONT = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: ["getPublicStorefront"],
} as const satisfies Sentinel["alsoTo"];

/** The owning buyer, who follows the requests place's shop, among what they keep: its first photo (ADR-099). */
const FOLLOWED_SHOP = { roles: ["buyer.owner"], onlyIn: ["listMyFavourites"] } as const satisfies Sentinel["alsoTo"];

/** Everyone, in the list of a zone's shops: each published one that takes buyers, by its branch's name (ADR-099). */
const SHOP_LISTED = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: ["listStorefronts"],
} as const satisfies Sentinel["alsoTo"];

/** Everyone, in the public reads of the shops' prices alone (B05, B10, B11, B31; spec §6; FQ51, ADR-094), while one counts. */
const PRICES_IN_PUBLIC = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: ["listDailyProducts", "compareDailyPrices", "searchListedProducts", "getPublicStorefront"],
} as const satisfies Sentinel["alsoTo"];

/** Where Studio's support and admin hear a reported recording, by the address signed for them at the press (S04; T14). */
const HEARD_BY_STUDIO: Reading = { roles: ["studio.support", "studio.admin"], onlyIn: ["getStudioDetailsRecording"] };

/** Everyone, beside a price that counts, compared or listed: what its shop says of the product (B05, B11; ADR-092). */
const DETAILS_IN_PUBLIC = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: ["compareDailyPrices", "searchListedProducts"],
} as const satisfies Sentinel["alsoTo"];

/** Where Studio's three roles read the shops' plans (S06): all of them, one, and one an admin decided of. */
const PLANS_IN_S06: Reading = {
  roles: STUDIO,
  onlyIn: ["listStudioCampaigns", "getStudioCampaign", "decideStudioCampaign"],
};
/** The line of one that answers a Plan d'achat, on that plan's page in S05: support's and administration's (FQ186). */
const ANSWER_IN_S05: Reading = { roles: ["studio.support", "studio.admin"], onlyIn: ["getStudioBuyingPlan"] };
/** The one alone, with why Mon Bro stopped, resumed or cancelled it. */
export const ONE_PLAN_IN_S06: Reading = { roles: STUDIO, onlyIn: ["getStudioCampaign", "decideStudioCampaign"] };

/**
 * Everyone, in the public reads of a published shop's Plan d'offre: what it sells, at what prices, and by which branch
 * (B15, B16; T9, T16).
 */
const PLANS_IN_PUBLIC = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: [
    ...["listCampaigns", "getCampaign", "getMyCampaign", "getPublicStorefront", "createCampaignQuote"],
    // Among the offers that answer a Plan d'achat (B33, B34, W04; ADR-111).
    ...["listBuyingPlanProposals", "listMyBuyingPlanProposals"],
  ],
} as const satisfies Sentinel["alsoTo"];

/** Everyone, on such a plan's page alone: how to find where it's collected (B16, W01). */
const PLAN_PICKUP = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: ["getCampaign", "getMyCampaign", "createCampaignQuote"],
} as const satisfies Sentinel["alsoTo"];
/** Whoever signed in to the app, in what joining such a plan would commit them to, which they send back (B17; T33). */
const PLAN_QUOTED: Reading = { roles: PERSON_ROLES, onlyIn: ["createCampaignQuote"] };
/** Whoever signed in to the app and joined one, in the plans they're in (B04, B20). */
const PLACES_TAKEN: Reading = { roles: PERSON_ROLES, onlyIn: ["listMyParticipations"] };
/** Where a buyer reads their own place in a plan, or gives it back (B17, B20, B04; T9). */
const MY_PLACES = ["getMyCampaign", "listMyParticipations", "joinCampaign", "cancelParticipation"];

/** Where a Plan d'achat is read, by everyone and by who is signed in to the app (B33, W04; ADR-112). */
const BUYING_READS = [
  "getBuyingPlan",
  "getMyBuyingPlan",
  "setBuyingPlanMembership",
  "closeBuyingPlan",
  "listBuyingPlans",
];
/** Everyone, in those reads: the plan's id, its creator's name as they agreed to show it, its price (T12). */
const BUYING_IN_PUBLIC: Reading = { roles: ["guest", ...PERSON_ROLES, ...STUDIO], onlyIn: BUYING_READS };
/** Whoever is in a plan Mon Bro removed, in its page for them alone (T7). */
const BUYING_REMOVED: Reading = { roles: ["plan.creator", "plan.member"], onlyIn: ["getMyBuyingPlan"] };
/**
 * The shops a plan that's open reaches, in Espace Pro (M23; T65): the one that's paid, whose owner answers; or the requests
 * place's, for the one sought there.
 */
const toItsShops = (which: PlantedBuyingPlan): Reading => ({
  roles: [which === "sought" ? "seller.eligible_branch" : "staff.owner"],
  onlyIn: ["listBranchBuyingPlans", "getBranchBuyingPlan", "proposeBranchCampaign"],
});
const STUDIO_PLANS_REPORTED: readonly PlantedBuyingPlan[] = ["reported", "closed", "removed", "leaving"];
/**
 * Where Studio's support and admin read a Plan d'achat (S05; FQ186): its page, each of them; the lists of those that run and
 * those that ended; the queue, for the ones somebody reported (`leaving` while the matrix plays), which says no price; a
 * decision's answer, for the one that's decided. Its id, beside that, on the page of the offer that answers it (S06).
 */
const inStudio = (which: PlantedBuyingPlan, what: "id" | "name" | "price"): Reading[] => [
  inS05(
    ...["listStudioBuyingPlans", "getStudioBuyingPlan"],
    ...(what !== "price" && STUDIO_PLANS_REPORTED.includes(which) ? ["listStudioBuyingPlanReports"] : []),
    ...(which === "reported" ? ["decideStudioBuyingPlan"] : []),
  ),
  ...(what === "id" && which === "open" ? [ONE_PLAN_IN_S06] : []),
];
/** A report of one, its note and what was decided, on its page in Studio alone (T13): nobody else learns there was one. */
export const ONE_PLAN_IN_S05 = inS05("getStudioBuyingPlan", "decideStudioBuyingPlan");
/** Whoever is in each, in the list of theirs: everyone signed in to the app joins `leaving` while the matrix plays (T12). */
const inTheirs = (which: PlantedBuyingPlan): Reading => ({
  roles:
    which === "leaving"
      ? PERSON_ROLES
      : ["plan.creator", "plan.member", ...(which === "open" ? (["buyer.other"] as const) : [])],
  onlyIn: ["listMyBuyingPlans"],
});

/** Everyone, in the three reads that list prices: one that counts names its branch (B05, B10, B11; spec §5, §6). */
const PRICED_BRANCH = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: ["listDailyProducts", "compareDailyPrices", "searchListedProducts"],
} as const satisfies Sentinel["alsoTo"];

/**
 * Anyone signed in to the app, in a reservation they review or make at the price that counts, and in their own
 * reads of it after (B11, B22; T19; docs/plans/stage-3-reserve-price.md).
 */
const RESERVED_AT_PRICE = {
  roles: PERSON_ROLES,
  onlyIn: RESERVING_READS,
} as const satisfies Sentinel["alsoTo"];

/** The owning buyer, in what they reserved at a price or at an answer given to them alone (B22, B23; T11). */
const OWNERS_RESERVED = { roles: ["buyer.owner"], onlyIn: RESERVED_READS } as const satisfies Sentinel["alsoTo"];
/** The other buyer, in what they reserved at the first branch's answer to them, and nowhere else (T11). */
const OTHERS_RESERVED = { roles: ["buyer.other"], onlyIn: RESERVED_READS } as const satisfies Sentinel["alsoTo"];

/** The first branch's staff who confirm pickups, in its counter's reads alone (M12, M16): what's due there. */
const DUE_AT_THE_COUNTER = {
  roles: ["staff.owner", "cashier.branch"],
  onlyIn: ["listBranchReservations", "getBranchPurchase", "listBranchPurchases"],
} as const satisfies Sentinel["alsoTo"];

/** Anyone signed in to the app, in the answer to keeping the requests place's shop: its name, as its page says it (T16). */
const KEEPING_SHOP = { roles: PERSON_ROLES, onlyIn: ["saveFavourite"] } as const satisfies Sentinel["alsoTo"];

/**
 * Both buyers, in their own searches in Le Prix du Jour, which show the price that counts and its shop as the public
 * list does (B10; T2, T11): the session read, and the answers to its words, its taps and its discard.
 */
const FOUND_IN_SEARCH = {
  roles: ["buyer.owner", "buyer.other"],
  onlyIn: [
    "getDailyPriceGuidance",
    "sendDailyPriceGuidanceMessage",
    "answerDailyPriceGuidance",
    "discardDailyPriceGuidance",
  ],
} as const satisfies Sentinel["alsoTo"];

/** The operations a buyer's alerts are read in, by that buyer alone (B25; T7, T8). */
export const ALERT_READS: readonly string[] = ["listMyPriceAlerts", "createPriceAlert", "updatePriceAlert"];
/** The owning buyer, whose alert the price that counts reaches: it says that price, and its shop (T2). */
const REACHED_THEM = { roles: ["buyer.owner"], onlyIn: ALERT_READS } as const satisfies Sentinel["alsoTo"];
/** Anyone signed in to the app who makes an alert on that pack, at that amount or more: it reaches them at once. */
const REACHED_AT_ONCE = { roles: PERSON_ROLES, onlyIn: ["createPriceAlert"] } as const satisfies Sentinel["alsoTo"];

/** The owning buyer, in the question they asked about the pack whose price counts: its lowest price (B12). */
const PRICE_ASKED_FOR = {
  roles: ["buyer.owner"],
  onlyIn: ["getPriceInquiry"],
} as const satisfies Sentinel["alsoTo"];

/** The same buyer, in their list: until when the count of shops with a price holds, that price's end. */
const PRICE_ASKED_FOR_UNTIL = {
  roles: ["buyer.owner"],
  onlyIn: ["listMyPriceInquiries"],
} as const satisfies Sentinel["alsoTo"];

/** The operations a shop's private answer is its own staff's in, and those it's its buyer's in (M09, B12; T11). */
const SHOP_ANSWERS = ["listBranchPriceInquiries", "answerPriceInquiry", "withdrawPriceAnswer"] as const;
const BUYER_ANSWERS = ["createPriceInquiry", "getPriceInquiry"] as const;

/** Both buyers, in what they asked alone: the branch that answered them is named (B12; T11). */
const ANSWERED_TO = {
  roles: ["buyer.owner", "buyer.other"],
  onlyIn: BUYER_ANSWERS,
} as const satisfies Sentinel["alsoTo"];

/** Everyone, in a published storefront's reviews alone (listStorefrontReviews; spec §20; FQ44: public at once). */
const REVIEWS_IN_PUBLIC = {
  roles: ["guest", ...PERSON_ROLES, ...STUDIO],
  onlyIn: ["listStorefrontReviews"],
} as const satisfies Sentinel["alsoTo"];
type StudioWorldRole = (typeof STUDIO)[number];

/**
 * A category's schema versions, saved and published by an operator who isn't one of the world's:
 * version 1 a draft, or published, or published with version 2 a draft (`both`). A draft's attribute
 * is labelled `draftLabel` when one is given.
 */
async function plantSchema(
  tx: TransactionSql,
  categoryId: string,
  schema: "draft" | "published" | "both",
  draftLabel = "Wi-Fi",
): Promise<void> {
  const screen = {
    type: "number",
    key: "ecran_pouces",
    label: "Écran",
    required: true,
    on_card: true,
    comparison: "at_least",
    unit: "pouces",
  };
  const wifi = { type: "boolean", key: "wifi", label: draftLabel, required: false, on_card: true, comparison: "equal" };
  const by = random("usr");
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
           VALUES (${categoryId}, 1, 'draft', ${tx.json(schema === "draft" ? [screen, wifi] : [screen])}, ${AT}, ${by})`;
  if (schema === "draft") return;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = ${by}
           WHERE category_id = ${categoryId} AND number = 1`;
  if (schema === "published") return;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
           VALUES (${categoryId}, 2, 'draft', ${tx.json([screen, wifi])}, ${AT}, ${by})`;
}

/**
 * Plants the world. `codes` is the SMS adapter's own map of test numbers (the app's `auth.testCodes`),
 * where each number the world signs in with gets its code before it's asked for.
 */
export async function plantWorld(
  sql: Sql,
  auth: AuthConfig,
  sms: RecordingSms,
  clock: Clock,
  codes: Map<string, string>,
  storage: FakeStorage,
): Promise<PlantedWorld> {
  if (auth.testCodes !== codes) throw new Error("privacy: the world's codes must be the app's own test numbers");
  const known = await sql<{ phone: string }[]>`
    SELECT phone_e164 AS phone FROM app.user_phone
    UNION SELECT substr(limit_key, 7) FROM app.sign_in_limit WHERE limit_key LIKE 'phone:%'
  `;
  for (const { phone } of known) {
    TAKEN_NUMBERS.add(phone);
    TAKEN_ENDINGS.add(phone.slice(-6));
  }
  const deps = { sql, clock, auth };
  const locality = random("loc");
  const zone = random("zon");
  const owner = random("usr");
  const other = random("usr");
  const ownerName = nameSentinel("the owning buyer's name", ["buyer.owner"]);
  const otherName = nameSentinel("the other buyer's name", ["buyer.other"]);
  // Each buyer's own id, which only that buyer's answers carry (Me.id), and Studio's S04 reads: planted so
  // that no answer to anyone else, a shop's or another buyer's, names the buyer beside the zones they chose.
  // Studio's support and admin read it as a case's account's id (StudioCaseAccount.account_id; slice 8), and
  // as the account's own in a search and through an access, beside Mes zones (StudioAccountMatch,
  // StudioAccount; part 2), as the contract says; the other buyer's, no row opens.
  const ownerId: Sentinel = {
    label: "the owning buyer's id",
    forms: [owner],
    visibleTo: ["buyer.owner"],
    alsoTo: [STUDIO_CASES, STUDIO_ACCOUNTS, MONEY_CASES],
  };
  const otherId: Sentinel = { label: "the other buyer's id", forms: [other], visibleTo: ["buyer.other"] };
  const ownerPhone = phoneSentinel("the owning buyer's number");
  const otherPhone = phoneSentinel("the other buyer's number");
  // Each buyer's account reference (db/migrations/0032): the owning buyer's for Studio's support and admin,
  // as a case's account's and in a search or an access (part 2), never for the buyer, whose answers carry
  // none; the other buyer's for none of these, as no row opens that account. Finance and administration read each as a
  // payment's (S09). (The number's last six digits, which
  // Studio's search sends, aren't planted: six random digits would turn up in the run's other numbers by
  // chance; tests/src/support/accounts.test.ts proves the search's log lines and answer never carry them.)
  const ownerReference = {
    ...referenceSentinel("the owning buyer's account reference", []),
    alsoTo: [
      STUDIO_CASES,
      STUDIO_ACCOUNTS,
      MONEY_CASES,
      inS05("listStudioIntentReports", "getStudioIntent", "previewStudioIntentRemoval"),
      ONE_PAYMENT,
    ],
  };
  const otherReference = { ...referenceSentinel("the other buyer's account reference", []), alsoTo: ONE_PAYMENT };
  // Each buyer's own zone choices, beside the zone they share: one open, one archived (spec §2, A14).
  // A zone's name is geography, which S01 lists whole to Studio's admin and support; who chose which
  // zone stays the buyer's (CLAUDE.md). So each name stands in for its buyer's choice: planted for
  // that buyer and for those two Studio roles, with the buyers' ids planted for themselves alone, so
  // no answer to anyone else can name a buyer beside the zones they chose. No cell lists this
  // locality's zones publicly: the public list reads `listed`.
  const zoneSeers = (buyer: "buyer.owner" | "buyer.other"): Role[] => [buyer, "studio.support", "studio.admin"];
  const ownZones = {
    owner: {
      open: { id: random("zon"), name: nameSentinel("a zone only the owning buyer chose", zoneSeers("buyer.owner")) },
      archived: {
        id: random("zon"),
        name: nameSentinel("an archived zone the owning buyer chose", zoneSeers("buyer.owner")),
      },
    },
    other: {
      open: { id: random("zon"), name: nameSentinel("a zone only the other buyer chose", zoneSeers("buyer.other")) },
      archived: {
        id: random("zon"),
        name: nameSentinel("an archived zone the other buyer chose", zoneSeers("buyer.other")),
      },
    },
  };
  const listed = random("loc");
  const closed = random("loc");
  const changes = random("loc");
  const category = random("cat");
  const subcategory = random("cat");
  const subcategoryName = random("Rayon");
  const leaf = random("cat");
  const closedCategory = random("cat");
  const underClosed = random("cat");
  const unpublished = random("cat");
  const saved = random("cat");
  const publishing = { fresh: random("cat"), replay: random("cat"), mismatch: random("cat") };
  // The world's draft schema's attribute, read only by Studio's admin (S02); never the public read.
  const draftLabel = nameSentinel("a draft schema's attribute label", ["studio.admin"]);
  const phones: string[] = [ownerPhone.e164, otherPhone.e164];
  const installations: string[] = [];
  const sentinels: Sentinel[] = [
    ownerName,
    otherName,
    ownerPhone,
    otherPhone,
    ownerId,
    otherId,
    ownerReference,
    otherReference,
    ...Object.values(ownZones).flatMap((own) => [own.open.name, own.archived.name]),
    draftLabel,
  ];
  const studioUsers = {} as Record<StudioWorldRole, string>;

  /** A number that signs in: planted, with its code fixed and planted too. */
  function signInNumber(label: string): Sentinel & { e164: string } {
    const phone = phoneSentinel(label);
    const code = plantedCode();
    codes.set(phone.e164, code);
    phones.push(phone.e164);
    sentinels.push({ label: `the sign-in code of ${label}`, forms: [code], visibleTo: [] });
    return phone;
  }

  await sql.begin(async (tx) => {
    await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
             VALUES (${locality}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${zone}, ${locality}, ${random("Zone")}, true, ${AT}, ${AT})`;
    for (const own of Object.values(ownZones)) {
      await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
               VALUES (${own.open.id}, ${locality}, ${own.open.name.name}, true, ${AT}, ${AT}),
                      (${own.archived.id}, ${locality}, ${own.archived.name.name}, false, ${AT}, ${AT})`;
    }
    await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
             VALUES (${listed}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT}),
                    (${closed}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', false, ${AT}, ${AT}),
                    (${changes}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${random("zon")}, ${listed}, ${random("Zone")}, true, ${AT}, ${AT}),
                    (${random("zon")}, ${closed}, ${random("Zone")}, true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
             VALUES (${category}, ${random("Rayon")}, true, ${AT}, ${AT}),
                    (${closedCategory}, ${random("Rayon")}, false, ${AT}, ${AT})`;
    await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
             VALUES (${subcategory}, ${subcategoryName}, ${category}, true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
             VALUES (${leaf}, ${random("Rayon")}, ${subcategory}, true, ${AT}, ${AT}),
                    (${underClosed}, ${random("Rayon")}, ${closedCategory}, true, ${AT}, ${AT})`;
    await plantSchema(tx, category, "both", draftLabel.name);
    await plantSchema(tx, closedCategory, "published");
    await plantSchema(tx, underClosed, "published");
    for (const [id, schema] of [
      [unpublished, "draft"],
      [saved, "both"],
      [publishing.fresh, "both"],
      [publishing.replay, "draft"],
      [publishing.mismatch, "draft"],
    ] as const) {
      await tx`INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
               VALUES (${id}, ${random("Rayon")}, ${category}, true, ${AT}, ${AT})`;
      await plantSchema(tx, id, schema);
    }
    for (const [id, name, phone, own, reference] of [
      [owner, ownerName.name, ownerPhone.e164, ownZones.owner, ownerReference.reference],
      [other, otherName.name, otherPhone.e164, ownZones.other, otherReference.reference],
    ] as const) {
      await tx`INSERT INTO app.app_user (id, display_name, locality_id, reference, version, created_at, updated_at)
               VALUES (${id}, ${name}, ${locality}, ${reference}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${id}, ${phone}, ${AT})`;
      for (const chosen of [zone, own.open.id, own.archived.id]) {
        await tx`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
                 VALUES (${id}, ${chosen}, ${locality}, ${AT})`;
      }
    }
  });

  // The shops (spec §18): people with staff grants, each with a name for themselves alone and a
  // number for no one; the merchants' names, branches and ids for those who work there (a branch's
  // name, id and merchant id for Studio's admin too, in a preview); the business numbers for no one
  // (answers carry their last two digits); the verification's reason and id for the owner alone; a
  // branch's public id for those who may preview its storefront. A manager whose grant was revoked
  // (staff.revoked) holds nothing. The suspended branch's manager (staff.suspended_branch) keeps what
  // a manager there reads (A14: existing access kept).
  const archived = random("zon");
  const merchant = random("mer");
  const branch = random("brn");
  const otherBranch = random("brn");
  const archivedBranch = random("brn");
  const suspendedBranch = random("brn");
  const competitor = random("mer");
  const competitorBranch = random("brn");
  const staffUsers = {} as Record<StaffWorldRole, string>;
  const competitorOwner = random("usr");
  const C_STAFF: Role[] = ["seller.competing_branch"];
  const refs = (roles: readonly Role[]): Role[] => [...roles, ...BRANCH_REF_READERS];
  const shopSentinel = (label: string, forms: readonly string[], visibleTo: readonly Role[]): Sentinel => ({
    label,
    forms,
    visibleTo,
  });
  // Every merchant's name, id and verification's id are in Studio's list of shops too (S03).
  const businessName = nameSentinel("the merchant's business name", [...MERCHANT_STAFF, ...DOSSIER_READERS]);
  const competitorName = nameSentinel("the competitor's business name", [...C_STAFF, ...DOSSIER_READERS]);
  const businessPhone = phoneSentinel("the merchant's business number");
  const competitorPhone = phoneSentinel("the competitor's business number");
  // The owning buyer holds reservations at the first branch (`Requests["reservations"]`), so reads its name,
  // id, merchant's id and landmark there, in a reservation's branch and pickup place, its reserved offers'
  // branch (B22) and its purchases' (B23, B24), and nowhere else. So does the other buyer, in the one they made at its
  // answer to them (`plantPriced`): the branch is suspended for every other read of a buyer's.
  const ownerReads = { roles: ["buyer.owner"] as const, onlyIn: OWNER_RESERVATION_READS };
  // The owning buyer and Studio's support and admin read the first branch's name and ids as the branch of a
  // case's subject too (slice 8), and Studio's as the branch of a reported review (part 3), never its landmark. Studio's
  // read all three where a price of its is checked (`plantChecks`).
  // Whoever paid there reads its name and ids as their payment's branch, and so do finance and administration, as a
  // refund's too, and a sale's that isn't payable yet (`plantPayments`). All three of Studio's roles read them as the
  // shop of a case about a sale (`plantMoneyCases`), and as a plan's (S06).
  const branchName = {
    ...nameSentinel("the first branch's name", refs(FIRST_BRANCH_STAFF)),
    alsoTo: [
      PLANS_IN_S06,
      PAYERS,
      PAYMENTS,
      REFUNDS,
      HELD_SALES,
      ownerReads,
      OTHERS_RESERVED,
      OWNER_CASES,
      STUDIO_CASE_SUBJECTS,
      MONEY_CASES,
      STUDIO_MODERATION,
      SHOP_BRANCHES,
      SHOP_PRODUCTS,
      PRICE_CHECKS,
    ],
  };
  const landmark = {
    ...nameSentinel("the first branch's landmark", FIRST_BRANCH_STAFF),
    alsoTo: [ownerReads, OTHERS_RESERVED, SHOP_PAGE, PRICE_CHECK],
  };
  const inAShop = (sentinel: Sentinel): Sentinel => ({ ...sentinel, alsoTo: SHOP_BRANCHES });
  const otherBranchName = {
    ...nameSentinel("the second branch's name", refs(SECOND_BRANCH_STAFF)),
    alsoTo: SHOP_BRANCHES,
  };
  const archivedBranchName = {
    ...nameSentinel("the branch in the archived zone's name", refs(["staff.owner"])),
    alsoTo: SHOP_BRANCHES,
  };
  const suspendedBranchName = {
    ...nameSentinel("the suspended branch's name", refs(SUSPENDED_BRANCH_STAFF)),
    alsoTo: SHOP_BRANCHES,
  };
  const competitorBranchName = {
    ...nameSentinel("the competitor's branch's name", refs(C_STAFF)),
    alsoTo: [SHOP_LIST, PLANS_IN_S06],
  };
  const reason = nameSentinel("Studio's reason to the merchant's owner", ["staff.owner"]);
  const verification = random("ver");
  const uploads = {
    owner: random("upl"),
    ownerReady: random("upl"),
    ownerDiscarded: random("upl"),
    manager: random("upl"),
    revoked: random("upl"),
    photo: random("upl"),
  };
  const firstCopyKey = random("bpc");
  const publicIds = {
    branch: random("bq"),
    otherBranch: random("bq"),
    archivedBranch: random("bq"),
    suspendedBranch: random("bq"),
    competitor: random("bq"),
  };
  sentinels.push(
    businessName,
    competitorName,
    businessPhone,
    competitorPhone,
    branchName,
    landmark,
    otherBranchName,
    archivedBranchName,
    suspendedBranchName,
    competitorBranchName,
    reason,
    {
      ...shopSentinel("the merchant's id", [merchant], [...refs(MERCHANT_STAFF), ...DOSSIER_READERS]),
      alsoTo: [
        PLANS_IN_S06,
        PAYERS,
        PAYMENTS,
        REFUNDS,
        HELD_SALES,
        ownerReads,
        OTHERS_RESERVED,
        OWNER_CASES,
        STUDIO_CASE_SUBJECTS,
        MONEY_CASES,
      ],
    },
    {
      ...shopSentinel("the first branch's id", [branch], refs(FIRST_BRANCH_STAFF)),
      alsoTo: [
        PLANS_IN_S06,
        PAYERS,
        PAYMENTS,
        REFUNDS,
        HELD_SALES,
        ownerReads,
        OTHERS_RESERVED,
        OWNER_CASES,
        STUDIO_CASE_SUBJECTS,
        MONEY_CASES,
        STUDIO_MODERATION,
        SHOP_BRANCHES,
        SHOP_PRODUCTS,
        PRICE_CHECKS,
      ],
    },
    inAShop(shopSentinel("the second branch's id", [otherBranch], refs(SECOND_BRANCH_STAFF))),
    inAShop(shopSentinel("the branch in the archived zone's id", [archivedBranch], refs(["staff.owner"]))),
    inAShop(shopSentinel("the suspended branch's id", [suspendedBranch], refs(SUSPENDED_BRANCH_STAFF))),
    {
      ...shopSentinel("the competitor's id", [competitor], [...refs(C_STAFF), ...DOSSIER_READERS]),
      alsoTo: PLANS_IN_S06,
    },
    {
      ...shopSentinel("the competitor's branch's id", [competitorBranch], refs(C_STAFF)),
      alsoTo: [SHOP_LIST, PLANS_IN_S06],
    },
    shopSentinel("the verification's id", [verification], ["staff.owner", ...DOSSIER_READERS]),
    shopSentinel("the first branch's public id", [publicIds.branch], ["staff.owner", "staff.manager"]),
    shopSentinel("the second branch's public id", [publicIds.otherBranch], ["staff.owner"]),
    shopSentinel("the archived zone's branch's public id", [publicIds.archivedBranch], ["staff.owner"]),
    shopSentinel("the suspended branch's public id", [publicIds.suspendedBranch], SUSPENDED_BRANCH_STAFF),
    shopSentinel("the competitor's branch's public id", [publicIds.competitor], []),
    shopSentinel("the owner's upload's id", [uploads.owner], ["staff.owner"]),
    shopSentinel("the owner's ready upload's id", [uploads.ownerReady], ["staff.owner"]),
    // Gone for everyone, its uploader too (FQ40).
    shopSentinel("the owner's discarded upload's id", [uploads.ownerDiscarded], []),
    // The worker's facts of its copy: no answer carries them (Upload's whitelist).
    shopSentinel("the ready upload's checked size", [String(CHECKED_SIZE)], []),
    shopSentinel("the manager's upload's id", [uploads.manager], ["staff.manager"]),
    shopSentinel("the revoked manager's upload's id", [uploads.revoked], []),
    // In each answer about the first branch, as its photo's id and in its read URL's path.
    { ...shopSentinel("the first branch's photo's id", [uploads.photo], FIRST_BRANCH_STAFF), alsoTo: SHOP_PAGE },
    // A public copy of it, as if made (ADR-056): its merchant isn't published, so no answer names it.
    shopSentinel("the first branch's photo's public copy's key", [firstCopyKey], []),
  );
  const team = {
    ownerGrant: "",
    revokedGrant: random("grt"),
    competitorGrant: "",
    invitations: { waiting: random("grt"), revoked: random("grt"), unaccounted: random("grt") },
  };
  const people: [string, StaffWorldRole | "the competitor's owner"][] = [
    ...(
      [
        "staff.owner",
        "staff.manager",
        "staff.finance",
        "seller.eligible_branch",
        "cashier.branch",
        "cashier.other_branch",
        "seller.competing_branch",
        "staff.revoked",
        "staff.suspended_branch",
        ...CATALOG_SELLERS,
        ...OFFER_SELLERS,
        ...PLAN_ROLES,
      ] as const
    ).map((role): [string, StaffWorldRole] => {
      staffUsers[role] = random("usr");
      return [staffUsers[role], role];
    }),
    [competitorOwner, "the competitor's owner"],
  ];
  await sql.begin(async (tx) => {
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${archived}, ${locality}, ${random("Zone")}, false, ${AT}, ${AT})`;
    for (const [id, who] of people) {
      // A person's name is their own; the world's merchant's current staff's are its owner's too, in
      // its list of staff while their grant is active (listStaffGrants: StaffGrant.member.display_name;
      // M21), never the manager it let go's (staff.ts grantOf).
      const readers: Role[] = who.includes(".") ? [who as Role] : [];
      if (MERCHANT_STAFF.includes(who as Role) && who !== "staff.owner") readers.push("staff.owner");
      const name = nameSentinel(`${who}'s name`, readers);
      // The owner's receives the codes that change a payout account, so its code is fixed and planted as a sign-in's is.
      const phone = who === "staff.owner" ? signInNumber(`${who}'s number`) : phoneSentinel(`${who}'s number`);
      // An account's own id is in its own Me (getMe), and no one else's answer.
      // The owner received the units the shop's plans are made of, and its finance reads the stock's history too: a unit
      // received names who said so. A plan's own movements name nobody.
      const published = who === "staff.owner" ? { alsoTo: inStockHistory(["staff.finance"]) } : {};
      sentinels.push(
        { ...name, ...published },
        phone,
        shopSentinel(`${who}'s id`, [id], who.includes(".") ? [who as Role] : []),
      );
      phones.push(phone.e164);
      await tx`INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
               VALUES (${id}, ${name.name}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${id}, ${phone.e164}, ${AT})`;
    }
    for (const [id, name, phone] of [
      [merchant, businessName.name, businessPhone.e164],
      [competitor, competitorName.name, competitorPhone.e164],
    ] as const) {
      await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
               VALUES (${id}, ${name}, ${phone}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.merchant_category (merchant_id, category_id) VALUES (${id}, ${category})`;
    }
    for (const [id, owner, publicId, name, landmarkText, where] of [
      [branch, merchant, publicIds.branch, branchName.name, landmark.name, zone],
      [otherBranch, merchant, publicIds.otherBranch, otherBranchName.name, null, zone],
      [archivedBranch, merchant, publicIds.archivedBranch, archivedBranchName.name, null, archived],
      [suspendedBranch, merchant, publicIds.suspendedBranch, suspendedBranchName.name, null, zone],
      [competitorBranch, competitor, publicIds.competitor, competitorBranchName.name, null, zone],
    ] as const) {
      await tx`
        INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, landmark, hours,
                                version, created_at, updated_at)
        VALUES (${id}, ${owner}, ${publicId}, ${name}, ${where}, ${locality}, 'Rue 12', ${landmarkText},
                ${tx.json([{ day: "monday", opens: "08:00", closes: "19:00" }])}, 1, ${AT}, ${AT})`;
    }
    await tx`
      INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, version,
                                    created_at, updated_at)
      VALUES (${verification}, ${merchant}, 'needs_information', '{}', ${tx.json(["identity_document"])},
              ${reason.name}, 2, ${AT}, ${AT}),
             (${random("ver")}, ${competitor}, 'draft', '{}', '[]'::jsonb, NULL, 1, ${AT}, ${AT})`;
    const grants: [string, string | null, string, string][] = [
      [merchant, null, staffUsers["staff.owner"], "owner"],
      [merchant, branch, staffUsers["staff.manager"], "manager"],
      [merchant, branch, staffUsers["staff.finance"], "finance"],
      [merchant, branch, staffUsers["seller.eligible_branch"], "sales_clerk"],
      [merchant, branch, staffUsers["cashier.branch"], "cashier"],
      [merchant, otherBranch, staffUsers["cashier.other_branch"], "cashier"],
      [merchant, suspendedBranch, staffUsers["staff.suspended_branch"], "manager"],
      [competitor, null, competitorOwner, "owner"],
      [competitor, competitorBranch, staffUsers["seller.competing_branch"], "sales_clerk"],
    ];
    for (const [of, at, user, role] of grants) {
      const id = random("grt");
      // A grant's id is in its merchant's list of staff, the owner's (listStaffGrants), and on the stock
      // movements its holder records, which the branch's readers see (StockMovement.recorded_by): only
      // the owner (at any branch) and a manager, at the first branch or the suspended one, record them
      // (adjust_stock). A competitor's grants
      // reach none of the roles: its owner isn't one, and its sales clerk records nothing.
      const readers: readonly Role[] =
        of !== merchant
          ? []
          : role === "owner"
            ? MERCHANT_STAFF
            : role === "manager" && at === branch
              ? FIRST_BRANCH_STAFF
              : role === "manager" && at === suspendedBranch
                ? SUSPENDED_BRANCH_STAFF
                : ["staff.owner"];
      const grant = shopSentinel(`${role} ${user}'s grant's id`, [id], readers);
      sentinels.push(of === merchant && role !== "owner" ? { ...grant, alsoTo: SHOP_PAGE } : grant);
      if (of === merchant && role === "owner") team.ownerGrant = id;
      if (of === competitor && role === "sales_clerk") team.competitorGrant = id;
      await tx`
        INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
        VALUES (${id}, ${of}, ${at}, ${user}, ${role}, ${AT}, ${AT}, ${AT})`;
    }
    // The manager the owner let go: a grant at the first branch, made the day before and revoked at AT.
    sentinels.push(shopSentinel("the revoked manager's grant's id", [team.revokedGrant], ["staff.owner"]));
    await tx`
      INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, revoked_at, created_at,
                                   updated_at)
      VALUES (${team.revokedGrant}, ${merchant}, ${branch}, ${staffUsers["staff.revoked"]}, 'manager', ${DAY_BEFORE},
              ${AT}, ${DAY_BEFORE}, ${AT})`;
    // The suspended branch (Stage 1's suspension, S14): every feature switched off there, each with its
    // preview and history row, the day before, by an operator who isn't one of the world's. Its
    // history's reason is Studio's admin's alone (listFeatureSwitchChanges), with the branch's name and
    // zone. After the grants, as the tests' removal takes the tables (../accounts.ts).
    const [zoneRow] = await tx<{ name: string }[]>`SELECT name FROM app.zone WHERE id = ${zone}`;
    const suspension = nameSentinel("the suspended branch's switches' reason", ["studio.admin"]);
    sentinels.push(suspension);
    const switcher = random("usr");
    for (const key of ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"]) {
      const switchId = random("fsw");
      const previewId = random("fsp");
      await tx`
        INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                                impact_branches, impact_buyers, impact_open_requests, created_at,
                                                expires_at)
        VALUES (${previewId}, ${switcher}, ${key}, 'branch', ${suspendedBranch}, false, 0, 1, 0, 0, ${DAY_BEFORE},
                ${DAY_BEFORE}::timestamptz + interval '10 minutes')`;
      await tx`
        INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, scope_zone_id,
                                               scope_zone_name, enabled, reason, operator_id, impact_branches,
                                               impact_buyers, impact_open_requests, version, effective_at)
        VALUES (${random("fsc")}, ${previewId}, ${switchId}, ${key}, 'branch', ${suspendedBranch},
                ${suspendedBranchName.name}, ${zone}, ${zoneRow?.name ?? ""}, false, ${suspension.name},
                ${switcher}, 1, 0, 0, 1, ${DAY_BEFORE})`;
      await tx`
        INSERT INTO app.feature_switch (id, key, scope, scope_id, branch_id, enabled, version, created_at, changed_at)
        VALUES (${switchId}, ${key}, 'branch', ${suspendedBranch}, ${suspendedBranch}, false, 1, ${DAY_BEFORE},
                ${DAY_BEFORE})`;
    }
    // The owner's invitations (M21): one waiting for cashier.other_branch's number, finance at the
    // second branch, which its getMyPro lists and its acceptStaffGrant takes; one to that number that
    // the owner revoked before it was accepted; one to a number no account holds, cashier at the first
    // branch. Each id is the owner's, in its list of staff, and the waiting one the invitee's too; the
    // number no account holds is no one's (an answer carries its last two digits).
    const unaccounted = phoneSentinel("the number invited that no account holds");
    sentinels.push(
      unaccounted,
      shopSentinel(
        "the invitation waiting for cashier.other_branch's id",
        [team.invitations.waiting],
        ["staff.owner", "cashier.other_branch"],
      ),
      shopSentinel("the revoked invitation's id", [team.invitations.revoked], ["staff.owner"]),
      shopSentinel("the invitation to a number no account holds's id", [team.invitations.unaccounted], ["staff.owner"]),
    );
    const [invitee] = await tx<{ phone_e164: string }[]>`
      SELECT phone_e164 FROM app.user_phone WHERE user_id = ${staffUsers["cashier.other_branch"]}`;
    if (!invitee) throw new Error("privacy: cashier.other_branch has no number");
    const invitations: [string, string, string, string, string | null][] = [
      [team.invitations.waiting, otherBranch, "finance", invitee.phone_e164, null],
      [team.invitations.revoked, otherBranch, "cashier", invitee.phone_e164, AT],
      [team.invitations.unaccounted, branch, "cashier", unaccounted.e164, null],
    ];
    for (const [id, at, role, phone, revoked] of invitations) {
      await tx`
        INSERT INTO app.staff_invitation (id, merchant_id, branch_id, role, phone_e164, phone_suffix, invited_by,
                                          created_at)
        VALUES (${id}, ${merchant}, ${at}, ${role}, ${phone}, ${phone.slice(-2)}, ${staffUsers["staff.owner"]},
                ${DAY_BEFORE})`;
      // An invitation starts open (app.keep_invitation); the revoked one is revoked after.
      if (revoked !== null) await tx`UPDATE app.staff_invitation SET revoked_at = ${revoked} WHERE id = ${id}`;
    }
    const pending: [string, string, string | null][] = [
      [uploads.owner, staffUsers["staff.owner"], null],
      [uploads.manager, staffUsers["staff.manager"], "type"],
      [uploads.revoked, staffUsers["staff.revoked"], null],
    ];
    for (const [id, uploader, rejection] of pending) {
      await tx`
        INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, rejection,
                                url_expires_at, created_at, updated_at)
        VALUES (${id}, ${merchant}, ${uploader}, 'branch_photo', 'image/jpeg', 120000,
                ${rejection === null ? "pending" : "rejected"}, ${rejection}, ${AT}, ${DAY_BEFORE}, ${AT})`;
    }
    // Ready: its checked copy's size and pixels are the worker's, and never in an answer (T14).
    await tx`
      INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                              ready_byte_size, width, height, url_expires_at, created_at, ready_at, updated_at)
      VALUES (${uploads.ownerReady}, ${merchant}, ${staffUsers["staff.owner"]}, 'branch_photo', 'image/jpeg', 120000,
              'ready', ${CHECKED_SIZE}, 3071, 4093, ${AT}, ${DAY_BEFORE}, ${AT}, ${AT})`;
    // Discarded by the retention job, its objects removed (db/migrations/0009).
    await tx`
      INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                              ready_byte_size, width, height, url_expires_at, created_at, ready_at, discarded_at,
                              removed_at, updated_at)
      VALUES (${uploads.ownerDiscarded}, ${merchant}, ${staffUsers["staff.owner"]}, 'branch_photo', 'image/jpeg',
              120000, 'discarded', ${CHECKED_SIZE}, 3071, 4093, ${AT}, ${DAY_BEFORE}, ${DAY_BEFORE}, ${AT}, ${AT}, ${AT})`;
    // The first branch's photo: the owner's, ready, attached (db/migrations/0008), with a live public copy
    // as if one were made (0031), which its unpublished storefront never names.
    await readyUpload(tx, uploads.photo, merchant, staffUsers["staff.owner"], "branch_photo");
    await tx`INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
             VALUES (${uploads.photo}, ${merchant}, ${branch}, 0, ${AT})`;
    await tx`INSERT INTO app.branch_photo_copy (photo_id, key, made, live, small, width, height, taken_at, updated_at)
             VALUES (${uploads.photo}, ${firstCopyKey}, 2, 1, 2, 1200, 900, ${AT}, ${AT})`;
  });

  // The owner's second merchant, ready to submit: a category, a branch in the open zone with its
  // hours and a photo, its verification a draft (spec §18). Its names and ids are the owner's, and
  // Studio's in the queue and a preview of the zone.
  const ready = await plantShop({
    label: "the owner's second merchant",
    owner: staffUsers["staff.owner"],
    readers: ["staff.owner"],
    status: "draft",
  });

  // The owner's third merchant, approved, and paid on an account the partner checked (0065). Studio wrote its owner's
  // name down, which no answer about the account says. The owning buyer paid there too (`paidOut`), so they read its name
  // and ids as their payment's branch, and as their case's, and where they collect what its plan sold them; the other
  // buyer as the branch of their payment for a place in its plan; and finance and administration as a payment's and a
  // refund's.
  const paid = await plantShop({
    label: "the owner's shop that's paid",
    owner: staffUsers["staff.owner"],
    readers: ["staff.owner", "staff.finance"],
    status: "approved",
    activities: ["offer_plans"],
    branchTo: [
      ...[PAYOUTS, HELD_SALES, DIFFERENCES, MONEY_CASES, PAYMENTS, REFUNDS, PAYERS, OWNER_CASES, OWNERS_RESERVED],
      PLANS_IN_S06,
    ],
    // The one shop here whose plans are public, as its page is.
    published: true,
  });
  const verifiedOwner = nameSentinel("the name of the owner of the shop that's paid, as Studio verified it", []);
  const account = random("pac");
  sentinels.push(verifiedOwner, shopSentinel("the payout account's id", [account], []));
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
      VALUES (${random("grt")}, ${paid.merchant}, ${paid.branch}, ${staffUsers["staff.finance"]}, 'finance', ${AT}, ${AT}, ${AT})`;
    const name = random("vnm");
    await tx`
      INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
      SELECT ${random("vnm")}, id, 'shop', business_name, ${AT}::timestamptz FROM app.merchant WHERE id = ${paid.merchant}
      UNION ALL VALUES (${name}, ${paid.merchant}, 'owner', ${verifiedOwner.name}, ${AT}::timestamptz)`;
    await tx`
      INSERT INTO app.payout_account (id, merchant_id, provider, environment, simulated, network_id, network,
                                      number_suffix, number_sealed, holder, verified_name_id, state, given_at, given_by,
                                      version)
      VALUES (${account}, ${paid.merchant}, 'simulated', 'simulation', true, 'reseau_a', 'Réseau A', '12',
              ${Buffer.from("sealed")}, 'owner', ${name}, 'checking', ${AT}, ${staffUsers["staff.owner"]}, 1)`;
    await tx`
      UPDATE app.payout_account
      SET state = 'verified', asked_at = ${AT}, settled_at = ${AT}, number_sealed = NULL, version = 2 WHERE id = ${account}`;
  });

  // Dossiers waiting for Studio, of merchants whose owners aren't roles: Studio's admin and support
  // read them; no one else.
  const dossiers = {
    review: await plantShop({ label: "the dossier to read", readers: [], status: "submitted" }),
    approve: await plantShop({ label: "the dossier to approve", readers: [], status: "submitted" }),
    named: await plantShop({ label: "the dossier to approve with its owner's name", readers: [], status: "submitted" }),
    replay: await plantShop({ label: "the dossier decided twice", readers: [], status: "submitted" }),
  };

  // Addresses added to approved shops since their files were sent, each with its own check (FQ146; 0077): the owner's
  // fourth shop has two, one ready to send and one Studio asks something about; the others are of shops whose owners
  // aren't roles, sent, for Studio's admin and support.
  const adding = await plantShop({
    label: "the owner's shop with addresses added",
    owner: staffUsers["staff.owner"],
    readers: ["staff.owner"],
    status: "approved",
  });
  const apart = (label: string) => plantShop({ label: `the shop of ${label}`, readers: [], status: "approved" });
  const addresses = {
    ready: await plantAddress(adding, "the address ready to send", ["staff.owner"], "to_send"),
    asked: await plantAddress(adding, "the address Studio asks about", ["staff.owner"], "needs_information"),
    review: await plantAddress(await apart("the address to read"), "the address to read", [], "submitted"),
    approve: await plantAddress(await apart("the address to approve"), "the address to approve", [], "submitted"),
    replay: await plantAddress(
      await apart("the address answered twice"),
      "the address answered twice",
      [],
      "submitted",
    ),
  };

  /**
   * An address added to the approved shop `of` once its file was sent, complete, with its own check where `state` says:
   * not sent yet, sent with a note and a document, or sent then asked about. Its names and ids are for `readers` and
   * Studio's dossier readers, and why Studio asks too; the note and the document, Studio's alone.
   */
  async function plantAddress(
    of: Dossier,
    label: string,
    readers: readonly Role[],
    state: "to_send" | "submitted" | "needs_information",
  ): Promise<AddedAddress> {
    const seen: Role[] = [...readers, ...DOSSIER_READERS];
    const ids = { branch: random("brn"), photo: random("upl"), document: random("upl"), sent: random("bck") };
    const name = nameSentinel(`${label}'s name`, seen);
    const landmarkName = nameSentinel(`${label}'s landmark`, seen);
    const note = nameSentinel(`${label}'s note to Studio`, DOSSIER_READERS);
    const why = nameSentinel(`${label}: why Studio asks`, seen);
    sentinels.push(
      ...[name, landmarkName, note, why],
      shopSentinel(`${label}'s id`, [ids.branch], seen),
      shopSentinel(`${label}'s photo's id`, [ids.photo], seen),
      shopSentinel(`${label}'s document's id`, [ids.document], DOSSIER_READERS),
    );
    await sql.begin(async (tx) => {
      const [grant] = await tx<{ user_id: string }[]>`
        SELECT user_id FROM app.staff_grant WHERE merchant_id = ${of.merchant} AND role = 'owner'`;
      const owner = grant?.user_id ?? "";
      await tx`
        INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, landmark, hours,
                                version, created_at, updated_at)
        VALUES (${ids.branch}, ${of.merchant}, ${random("bq")}, ${name.name}, ${zone}, ${locality}, 'Rue 14',
                ${landmarkName.name}, ${tx.json([{ day: "monday", opens: "08:00", closes: "19:00" }])}, 1, ${ADDED_AT},
                ${ADDED_AT})`;
      await readyUpload(tx, ids.photo, of.merchant, owner, "branch_photo");
      await tx`INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
               VALUES (${ids.photo}, ${of.merchant}, ${ids.branch}, 0, ${ADDED_AT})`;
      if (state === "to_send") return;
      const asked = state === "needs_information";
      const items = tx.json(asked ? ["branch_document"] : []);
      await tx`
        INSERT INTO app.branch_check (branch_id, merchant_id, state, requested_items, reason, submitted_at, decided_at,
                                      version, created_at, updated_at)
        VALUES (${ids.branch}, ${of.merchant}, ${state}, ${items}, ${asked ? why.name : null}, ${ADDED_AT},
                ${asked ? ADDED_AT : null}, ${asked ? 2 : 1}, ${ADDED_AT}, ${ADDED_AT})`;
      await tx`
        INSERT INTO app.branch_check_step (id, branch_id, state, by_party, actor_id, note, requested_items, request_id,
                                           occurred_at, version)
        VALUES (${ids.sent}, ${ids.branch}, 'submitted', 'merchant', ${owner}, ${note.name}, '[]'::jsonb,
                ${`req_${letters(11)}`}, ${ADDED_AT}, 1)`;
      await readyUpload(tx, ids.document, of.merchant, owner, "verification_document");
      await tx`INSERT INTO app.branch_check_document (upload_id, merchant_id, branch_id, step_id)
               VALUES (${ids.document}, ${of.merchant}, ${ids.branch}, ${ids.sent})`;
      if (!asked) return;
      await tx`
        INSERT INTO app.branch_check_step (id, branch_id, state, by_party, actor_id, reason, requested_items, request_id,
                                           occurred_at, version)
        VALUES (${random("bck")}, ${ids.branch}, ${state}, 'studio', ${random("usr")}, ${why.name}, ${items},
                ${`req_${letters(11)}`}, ${ADDED_AT}, 2)`;
    });
    return { merchant: of.merchant, branch: ids.branch, document: ids.document };
  }

  /**
   * A ready upload of `merchant`'s, with its checked copy in the fake Storage: a photo (of a branch or
   * a product) of 1200 by 900 pixels, or a PDF. Its checked size is no answer's but a document's
   * (VerificationDocument).
   */
  async function readyUpload(
    tx: TransactionSql,
    id: string,
    of: string,
    uploader: string,
    purpose: "branch_photo" | "catalog_photo" | "verification_document",
  ): Promise<void> {
    const photo = purpose !== "verification_document";
    const contentType = photo ? "image/jpeg" : "application/pdf";
    await tx`
      INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                              ready_byte_size, width, height, url_expires_at, created_at, ready_at, updated_at)
      VALUES (${id}, ${of}, ${uploader}, ${purpose}, ${contentType}, 120000, 'ready', 54321,
              ${photo ? 1200 : null}, ${photo ? 900 : null}, ${AT}, ${DAY_BEFORE}, ${AT}, ${AT})`;
    storage.objects.set(`monbro-private/checked/${id}`, {
      bytes: new Uint8Array([1, 2, 3]),
      contentType,
      cacheControl: "no-store",
    });
  }

  /**
   * A merchant with one branch in the open zone (its hours and a photo) and a category, owned by
   * `owner` or by a new account that isn't a role; its verification a draft, or submitted with a note,
   * an identity document and a branch document. Its names and ids are for `readers` and Studio's
   * dossier readers; its number, its owner's name and number, no one's. `branchTo` reads its branch's id and name, and its own id, too.
   * `published`: its branch's public page says its business name, its branch's name and its landmark (W03), and so do
   * its plans' pages, but for its business name (B16).
   */
  async function plantShop(options: {
    label: string;
    owner?: string;
    readers: readonly Role[];
    status: "draft" | "submitted" | "approved";
    /** What Studio permits it, nothing unless said. */
    activities?: readonly string[];
    branchTo?: readonly Reading[];
    published?: boolean;
  }): Promise<Dossier> {
    const { label } = options;
    const seen: Role[] = [...options.readers, ...DOSSIER_READERS];
    const ids = {
      merchant: random("mer"),
      branch: random("brn"),
      publicId: random("bq"),
      verification: random("ver"),
      photo: random("upl"),
      identityDocument: random("upl"),
      branchDocument: random("upl"),
      event: random("vev"),
    };
    const owner = options.owner ?? random("usr");
    const name = nameSentinel(`${label}'s business name`, seen);
    const phone = phoneSentinel(`${label}'s business number`);
    const branchName = nameSentinel(`${label}'s branch's name`, seen);
    const landmarkName = nameSentinel(`${label}'s branch's landmark`, seen);
    const note = nameSentinel(`${label}'s note to Studio`, DOSSIER_READERS);
    const page = options.published === true ? [PUBLIC_STOREFRONT] : [];
    const plans = options.published === true ? [PLANS_IN_PUBLIC, PLACES_TAKEN] : [];
    // Where a plan is collected, beside it: on its public page, and on Studio's.
    const pickup = options.published === true ? [PLAN_PICKUP, ONE_PLAN_IN_S06] : [];
    sentinels.push(
      { ...name, alsoTo: page },
      phone,
      {
        ...branchName,
        alsoTo: [
          ...(options.branchTo ?? []),
          ...page,
          ...(options.status === "approved" ? [SHOP_LISTED] : []),
          ...plans,
        ],
      },
      { ...landmarkName, alsoTo: [...page, ...pickup] },
      note,
      { ...shopSentinel(`${label}'s id`, [ids.merchant], seen), alsoTo: options.branchTo ?? [] },
      { ...shopSentinel(`${label}'s branch's id`, [ids.branch], seen), alsoTo: options.branchTo ?? [] },
      shopSentinel(`${label}'s verification's id`, [ids.verification], seen),
      shopSentinel(`${label}'s photo's id`, [ids.photo], seen),
      shopSentinel(`${label}'s identity document's id`, [ids.identityDocument], DOSSIER_READERS),
      shopSentinel(`${label}'s branch document's id`, [ids.branchDocument], DOSSIER_READERS),
    );
    await sql.begin(async (tx) => {
      if (options.owner === undefined) {
        const ownerName = nameSentinel(`${label}'s owner's name`, []);
        const ownerPhone = phoneSentinel(`${label}'s owner's number`);
        sentinels.push(ownerName, ownerPhone, shopSentinel(`${label}'s owner's id`, [owner], []));
        phones.push(ownerPhone.e164);
        await tx`INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
                 VALUES (${owner}, ${ownerName.name}, 1, ${AT}, ${AT})`;
        await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at)
                 VALUES (${owner}, ${ownerPhone.e164}, ${AT})`;
      }
      await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
               VALUES (${ids.merchant}, ${name.name}, ${phone.e164}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.merchant_category (merchant_id, category_id) VALUES (${ids.merchant}, ${category})`;
      await tx`
        INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, landmark, hours,
                                version, created_at, updated_at)
        VALUES (${ids.branch}, ${ids.merchant}, ${ids.publicId}, ${branchName.name}, ${zone}, ${locality}, 'Rue 12',
                ${landmarkName.name}, ${tx.json([{ day: "monday", opens: "08:00", closes: "19:00" }])}, 1, ${AT}, ${AT})`;
      await tx`
        INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
        VALUES (${random("grt")}, ${ids.merchant}, NULL, ${owner}, 'owner', ${AT}, ${AT}, ${AT})`;
      await readyUpload(tx, ids.photo, ids.merchant, owner, "branch_photo");
      await tx`INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
               VALUES (${ids.photo}, ${ids.merchant}, ${ids.branch}, 0, ${AT})`;
      const submitted = options.status === "submitted";
      await tx`
        INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, version,
                                      submitted_at, created_at, updated_at)
        VALUES (${ids.verification}, ${ids.merchant}, ${options.status}, ${[...(options.activities ?? [])]}::text[],
                '[]'::jsonb, NULL, ${submitted ? 2 : 1}, ${submitted ? AT : null}, ${DAY_BEFORE}, ${AT})`;
      if (!submitted) return;
      await tx`
        INSERT INTO app.verification_event (id, verification_id, status, by_party, actor_id, note, reason,
                                            requested_items, permitted_activities, request_id, occurred_at, version)
        VALUES (${ids.event}, ${ids.verification}, 'submitted', 'merchant', ${owner}, ${note.name}, NULL, '[]'::jsonb,
                '{}', ${`req_${letters(11)}`}, ${AT}, 2)`;
      for (const [id, kind, at] of [
        [ids.identityDocument, "identity_document", null],
        [ids.branchDocument, "branch_document", ids.branch],
      ] as const) {
        await readyUpload(tx, id, ids.merchant, owner, "verification_document");
        await tx`
          INSERT INTO app.verification_document (upload_id, merchant_id, verification_id, submission_id, kind,
                                                 branch_id, submitted_at)
          VALUES (${id}, ${ids.merchant}, ${ids.verification}, ${ids.event}, ${kind}, ${at}, ${AT})`;
      }
    });
    return {
      verification: ids.verification,
      merchant: ids.merchant,
      branch: ids.branch,
      publicId: ids.publicId,
      identityDocument: ids.identityDocument,
      branchDocument: ids.branchDocument,
    };
  }

  /**
   * Staff through the staff-grant script, with a planted name and, if asked, an enrolled secret. The
   * name is for `seenBy` alone, and only in `onlyIn`'s answers unless it's null: by default Studio's admin
   * in its list of operators (listStudioStaff, S14) and nowhere else; an operator named on a change
   * (spec §19) is seen wherever the change is. `own` is the matrix's role that signs in as this person: that
   * role alone reads the name in the overview (getStudioOverview, S01), which gives each operator their own. Finance's
   * and the admin's are on the questions they ask the partner about a payment (S09), which both read.
   */
  async function makeStaff(
    role: "admin" | "support" | "finance",
    enrolled: boolean,
    label: string,
    seenBy: readonly Role[] = ["studio.admin"],
    onlyIn: readonly string[] | null = ["listStudioStaff"],
    own?: Role,
  ): Promise<{ phone: string; userId: string; secret: Buffer | undefined }> {
    const phone = signInNumber(`${label}'s number`);
    const name = {
      ...nameSentinel(`${label}'s name`, seenBy),
      ...(onlyIn === null ? {} : { onlyIn }),
      ...(own === undefined
        ? {}
        : {
            exceptIn: ["getStudioOverview"],
            alsoTo: [
              { roles: [own], onlyIn: ["getStudioOverview"] },
              // Who asked the partner about a payment is in its history (S09), who did anything about a refund in its own
              // (S10), and who follows it beside it, and who sent a payout or asked about it in its own (S11); the same of
              // a difference with the partner (S12). Support does nothing there.
              ...(role === "support" ? [] : [ONE_PAYMENT, REFUNDS, ONE_PAYOUT, DIFFERENCES, CORRECTIONS]),
              // An admin alone decides of a plan, and all three read who did (S06; FQ143).
              ...(role === "admin" ? [ONE_PLAN_IN_S06] : []),
              // Each may act in a case about money, whose history all three read (S07).
              MONEY_CASES,
            ],
          }),
    };
    sentinels.push(phone, name);
    await runStaffCommand({ sql, clock }, "grant", phone.e164, role);
    const [row] = await sql<{ user_id: string }[]>`SELECT user_id FROM app.user_phone WHERE phone_e164 = ${phone.e164}`;
    const userId = row?.user_id ?? "";
    await sql`UPDATE app.app_user SET display_name = ${name.name} WHERE id = ${userId}`;
    if (!enrolled) return { phone: phone.e164, userId, secret: undefined };
    const secret = newSecret();
    await sql`
      UPDATE app.studio_second_factor
      SET secret_sealed = ${seal(auth.totpKey, userId, secret)}, enrolled_at = updated_at, enrollment_open_until = NULL
      WHERE user_id = ${userId}
    `;
    return { phone: phone.e164, userId, secret };
  }

  for (const role of STUDIO) {
    studioUsers[role] = (
      await makeStaff(
        role.slice("studio.".length) as "admin" | "support" | "finance",
        true,
        role,
        // The admin applies the matrix's changes, so its name is on them, which the history's
        // readers see (GeographyChange.by; S01), in any of their answers; Studio's admin reads every
        // operator's name in S14's list (listStudioStaff), and no other answer but its own overview names
        // finance (the default). Support's name is on the case steps it takes (slice 8), which support and
        // admin read.
        role === "studio.finance" ? ["studio.admin"] : ["studio.admin", "studio.support"],
        role === "studio.admin"
          ? null
          : role === "studio.support"
            ? ["listStudioStaff", ...STUDIO_CASE_READS, ...STUDIO_ACCOUNT_READS]
            : ["listStudioStaff"],
        role,
      )
    ).userId;
  }
  // The admin's id: on the changes it makes (Operator.user_id), which its history's readers see; never
  // in a shop's answer (a merge's movements name Studio alone).
  sentinels.push({
    label: "studio.admin's id",
    forms: [studioUsers["studio.admin"]],
    visibleTo: ["studio.admin", "studio.support"],
    alsoTo: [ONE_PAYMENT, REFUNDS, MONEY_CASES, DIFFERENCES, CORRECTIONS, ONE_PLAN_IN_S06],
  });

  const said = {
    counted: { id: random("pdt"), recording: random("upl"), photo: { id: random("upl"), key: random("bpc") } },
    offered: { id: random("pdt"), recording: random("upl"), photo: { id: random("upl"), key: random("bpc") } },
    own: { id: random("pdt"), recording: random("upl"), photo: { id: random("upl"), key: random("bpc") } },
    hidden: { id: random("pdt"), recording: random("upl"), photo: { id: random("upl"), key: random("bpc") } },
    page: { id: random("pdt"), recording: random("upl") },
    unpublished: { id: random("pdt"), recording: random("upl") },
    closed: { id: random("pdt"), recording: random("upl") },
    reports: { open: random("drp"), decided: random("drp"), page: random("drp") },
    waiting: random("upl"),
    revoked: random("upl"),
  };
  const catalog = await plantCatalog();
  const indexing = await plantIndexing(catalog.variant);
  const vocabulary = await plantVocabulary();
  const entries = await plantEntries();
  const shopTypes = await plantShopTypes();
  const images = await plantImages();
  const { keepers, receipts } = await plantStock();
  const registrations = await plantRegistrations();
  const plans = await plantCampaigns();
  const suggestions = await plantSuggestions();
  const requests = await plantRequests();
  const guidanceSwitched = await sql.begin((tx) => platformSwitch(tx, "ai_request_guidance", true));
  const embeddingsSwitched = await sql.begin((tx) => platformSwitch(tx, "ai_embeddings", true));
  const guidance = await plantGuidance();
  const voiceSwitched = await sql.begin((tx) => platformSwitch(tx, "ai_voice", true));
  const voice = await plantVoice();
  const shopSwitched = await sql.begin((tx) => platformSwitch(tx, "ai_merchant_guidance", true));
  const { sessions: shopGuidance, recordings: shopVoice } = await plantShopGuidance();
  const offerSessions = await plantOfferSessions();
  const planSessions = await plantPlanSessions();
  const lacking = (await plantPair()).source;
  const shown = await plantFollowed(catalog.variant);
  sentinels.push(shown.sentinel);
  const { counted, countedAmount, prices } = await plantPrices();
  const priceSwitched = await sql.begin((tx) => platformSwitch(tx, "ai_price_guidance", true));
  const [countedTitle] = await sql<{ title: string }[]>`
    SELECT title FROM app.catalog_search WHERE entry_id = ${counted}`;
  // « Doublon », then its own word (`plantPair`).
  const countedWord = countedTitle?.title.split(" ")[1];
  if (countedWord === undefined) throw new Error("privacy: the priced pack has no word of its own");
  const { sessions: priceGuidance, recordings: priceVoice } = await plantPriceGuidance(counted, countedWord);
  const { inquiries, askers, answered } = await plantInquiries(counted);
  const nobody = await plantNobody();
  const campaigns = { ...plans, ...(await plantPlaces(plans, nobody, staffUsers["staff.owner"])) };
  const buyingPlans = await plantBuyingPlans(nobody, plans.shown);
  const alerts = await plantAlerts(counted, prices.counted);
  const favourites = await plantFavourites(counted);
  const lowered = await plantLowered();
  await plantOpened();
  const savings = await plantSaved();
  const priced = {
    price: await plantPriced("the owning buyer's reservation at a price", {
      buyer: "buyer.owner",
      at: { type: "daily_price", ...prices.first },
    }),
    answer: await plantPriced("the other buyer's reservation at an answer", {
      buyer: "buyer.other",
      at: { type: "price_answer", ...answered },
    }),
  };
  const checks = await plantChecks(prices);
  const { payments, payouts, differences, corrections, statement, repaid, ...paying } = await plantPayments({
    ...paid,
    account,
  });
  const cases = await plantCases();
  const { moneyCases, waiting, onCase } = await plantMoneyCases();
  const refunds = { ...paying.refunds, waiting };
  const proofsOf = async (type: "application/pdf" | "image/jpeg", ready: boolean, where?: Reading) => ({
    "studio.support": await plantProof("studio.support", type, ready, where),
    "studio.finance": await plantProof("studio.finance", type, ready, where),
    "studio.admin": await plantProof("studio.admin", type, ready, where),
  });
  const proofs = {
    ...{ spare: await proofsOf("application/pdf", true), other: await proofsOf("application/pdf", true) },
    waiting: await proofsOf("image/jpeg", false),
    differences: await proofsOf("application/pdf", true, ONE_DIFFERENCE),
  };
  const accounts = await plantAccesses();
  const following = {
    fresh: await plantFollowable(),
    replay: await plantFollowable(),
    mismatch: await plantFollowable(),
    refused: await plantFollowable(),
  };

  /** A private photo's two copies in the fake Storage, as the worker puts them (T52). */
  function privateCopies(id: string): void {
    for (const copy of ["checked", "small"])
      storage.objects.set(`monbro-private/${copy}/${id}`, {
        bytes: new Uint8Array([1, 2, 3]),
        contentType: "image/jpeg",
        cacheControl: "no-store",
      });
  }

  /**
   * A buyer's upload (no merchant; db/migrations/0023), ready with its checked copy in the fake Storage
   * unless `status` says the worker hasn't passed it.
   */
  async function buyerUpload(
    tx: TransactionSql,
    id: string,
    uploader: string,
    status: "ready" | "pending" | "rejected" = "ready",
  ): Promise<void> {
    const ready = status === "ready";
    await tx`
      INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, rejection,
                              ready_byte_size, width, height, small_copy, url_expires_at, created_at, ready_at,
                              updated_at)
      VALUES (${id}, NULL, ${uploader}, 'request_photo', 'image/jpeg', 120000, ${status},
              ${status === "rejected" ? "unreadable" : null}, ${ready ? 54321 : null}, ${ready ? 1200 : null},
              ${ready ? 900 : null}, ${ready}, ${AT}, ${DAY_BEFORE}, ${ready ? AT : null}, ${AT})`;
    if (ready) privateCopies(id);
  }

  /** A merchant's upload by `uploader`, ready with its checked copy in the fake Storage (db/migrations/0025). */
  async function merchantUpload(
    tx: TransactionSql,
    id: string,
    merchant: string,
    uploader: string,
    purpose: "offer_photo" | "product_photo",
  ): Promise<void> {
    await tx`
      INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                              width, height, small_copy, url_expires_at, created_at, ready_at, updated_at)
      VALUES (${id}, ${merchant}, ${uploader}, ${purpose}, 'image/jpeg', 120000, 'ready', 54321, 1200, 900, true, ${AT},
              ${DAY_BEFORE}, ${AT}, ${AT})`;
    privateCopies(id);
  }

  /** A recording sent for a branch, as the worker leaves it (0108): ready, its sound alone in the fake Storage; or waiting. */
  async function plantRecording(
    tx: TransactionSql,
    id: string,
    at: string,
    uploader: string,
    ready = true,
  ): Promise<void> {
    await tx`
      INSERT INTO app.upload (id, merchant_id, branch_id, uploader_id, purpose, content_type, byte_size, status,
                              ready_byte_size, sound_ms, url_expires_at, created_at, ready_at, updated_at)
      SELECT ${id}, merchant_id, id, ${uploader}, 'product_voice', 'audio/mp4', 48000, ${ready ? "ready" : "pending"},
             ${ready ? CHECKED_SIZE : null}, ${ready ? 12_400 : null}, ${AT}, ${DAY_BEFORE}, ${ready ? AT : null}, ${AT}
      FROM app.branch WHERE id = ${at}`;
    if (ready) {
      storage.objects.set(`monbro-private/checked/${id}`, {
        bytes: new Uint8Array([1, 2, 3]),
        contentType: "audio/mp4",
        cacheControl: "no-store",
      });
    }
  }

  /**
   * What a shop says of a product (`PlantedWorld["details"]`), as saveBranchProduct writes it, or of itself, as
   * updateBranch does (no registration named): its id and its note for `readers`, and for `alsoTo`; its recording's id,
   * for its branch's staff alone (`keepers`), who send it back, and within its address for whoever hears it (`hearers`:
   * its readers, unless named). On a product, its photo too: its id for the same staff, and its copy's key for everyone
   * who reads it beside a price.
   */
  async function plantDetails(
    tx: TransactionSql,
    which: DetailsOf,
    at: { readonly branch: string; readonly registration?: string; readonly by: string },
    keepers: readonly Role[],
    readers: readonly Role[] = keepers,
    alsoTo: readonly Reading[] = [],
    hearers: readonly Role[] = readers,
  ): Promise<void> {
    const { id, recording, photo }: PlantedDetails = said[which];
    const label = `what a shop says (${which})`;
    const note = { ...nameSentinel(`${label}, its note`, readers), alsoTo };
    sentinels.push(
      note,
      { ...shopSentinel(`${label}, its id`, [id], [...readers]), alsoTo },
      {
        ...shopSentinel(`${label}, its recording's id`, [recording], [...keepers]),
        // In the address signed at the press, for whoever may hear it now (`hearers`), and for Studio once it's reported.
        alsoTo: [
          { roles: hearers, onlyIn: ["getShopRecording"] },
          ...(alsoTo.includes(STUDIO_DETAILS) ? [HEARD_BY_STUDIO] : []),
        ],
      },
    );
    await plantRecording(tx, recording, at.branch, at.by);
    await tx`INSERT INTO app.product_details (id, registration_id, branch_id, note, upload_id, photos, saved_by, saved_at)
             VALUES (${id}, ${at.registration ?? null}, ${at.registration === undefined ? at.branch : null},
                     ${note.name}, ${recording}, ${photo === undefined ? 0 : 1}, ${at.by}, ${AT})`;
    if (photo === undefined) return;
    sentinels.push(
      {
        ...shopSentinel(`${label}, its photo's id`, [photo.id], [...keepers]),
        alsoTo: alsoTo.filter((reading) => reading === STUDIO_DETAILS),
      },
      {
        ...shopSentinel(`${label}, its photo's public copy's key`, [photo.key], []),
        alsoTo: alsoTo.filter((reading) => reading === DETAILS_IN_PUBLIC),
      },
    );
    const [owned] = await tx<{ merchant_id: string }[]>`SELECT merchant_id FROM app.branch WHERE id = ${at.branch}`;
    if (owned === undefined) throw new Error("privacy: no such branch");
    await merchantUpload(tx, photo.id, owned.merchant_id, at.by, "product_photo");
    await tx`INSERT INTO app.product_photo (details_id, position, upload_id) VALUES (${id}, 0, ${photo.id})`;
    await tx`INSERT INTO app.branch_photo_copy (photo_id, key, made, live, small, width, height, taken_at, updated_at)
             VALUES (${photo.id}, ${photo.key}, 2, 1, 2, 1200, 900, ${AT}, ${AT})`;
  }

  /** A buyer's report of what a shop says, as reportShopDetails writes it: its id and its note, Studio's (S04; T13). */
  async function reportDetails(
    tx: TransactionSql,
    which: DetailsOf,
    report: DetailsReportOf,
    by: { readonly user: string; readonly role: Role },
  ): Promise<void> {
    const label = `a buyer's report of what a shop says (${report})`;
    const note = { ...nameSentinel(`${label}, its note`, []), alsoTo: STUDIO_DETAILS };
    sentinels.push(note, {
      ...shopSentinel(`${label}, its id`, [said.reports[report]], []),
      // Its reporter is answered the same receipt again while it waits.
      alsoTo: [STUDIO_DETAILS, { roles: [by.role], onlyIn: ["reportShopDetails"] }],
    });
    await tx`
      INSERT INTO app.product_details_report (id, details_id, user_id, reason, note, created_at)
      VALUES (${said.reports[report]}, ${said[which].id}, ${by.user}, 'contact_details', ${note.name}, ${AT})`;
  }

  /**
   * Requests (`Requests`), written as createIntent writes them (db/migrations/0023), then moved as the
   * commands move them: the requests place first (its locality and zone; requests switched on at the
   * locality, with its preview and history row, the reason Studio's admin's alone; two approved
   * merchants whose owners aren't roles, each with a branch there registering the catalog's variant and
   * a sales clerk who is: the place's own, and the rival), then each request
   * with its first revision of that variant, new, its zones (the buyer's open Mes zones, and the place's
   * zone added), its dispatch to the place's branch and to the world's first branch and the
   * competitor's (planted as told whatever the predicate says of them now: a dispatch is a record, never
   * a grant, ADR-045), and its state. The merchants and their branches are in Studio's list of
   * shops, for its admin and support, and in Espace Pro for their sales clerks (getMyPro).
   */
  async function plantRequests(): Promise<Requests> {
    const place = { locality: random("loc"), zone: random("zon") };
    const switchReason = nameSentinel("the requests place's switch's reason", ["studio.admin"]);
    sentinels.push(switchReason);
    /**
     * An approved merchant of the place (its id, business name and branch for Studio's dossier readers
     * and its sales clerk `clerk`, who reads them in Espace Pro and in each lead; its registration's id,
     * in each lead's matches, for that clerk alone, unless `registers` is false; its owner, its number
     * and the grants for no role). The buyers its offers reach (`buyers`) read its merchant's id and its
     * branch's id and name, the offer's `branch` (spec §5: every priced item names its branch).
     */
    const approved = (
      label: string,
      clerk: StaffWorldRole,
      registers = true,
      buyers: readonly Role[] = [],
      storefront = false,
    ) => {
      const shop = {
        clerk,
        merchant: random("mer"),
        branch: random("brn"),
        owner: random("usr"),
        verification: random("ver"),
        registration: random("bpr"),
        publicId: random("bq"),
        // The shop whose storefront the matrix reads (`storefront`): its business and branch names are on
        // its public storefront, which anyone reads once its merchant is published (W03; spec §18), there
        // alone beyond these readers. Every other shop's are found in no storefront's answer; its branch's name
        // is in the list of its zone's shops (ADR-099), and its business's never is.
        merchantName: {
          ...nameSentinel(`${label}'s merchant's name`, [...DOSSIER_READERS, clerk]),
          ...(storefront ? { alsoTo: PUBLIC_STOREFRONT } : {}),
        },
        merchantPhone: phoneSentinel(`${label}'s merchant's number`),
        branchName: {
          ...nameSentinel(`${label}'s branch's name`, [...DOSSIER_READERS, clerk, ...buyers]),
          // Its branch's price counts too (`plantPrices`), so the reads that compare prices name it.
          // And it answered a price each buyer asked for (`plantInquiries`).
          // And it's where a reservation at that price is collected, whose price reaches an alert, and which a buyer keeps.
          ...(storefront
            ? {
                alsoTo: [
                  PUBLIC_STOREFRONT,
                  PRICED_BRANCH,
                  FOUND_IN_SEARCH,
                  ANSWERED_TO,
                  RESERVED_AT_PRICE,
                  REACHED_THEM,
                  REACHED_AT_ONCE,
                  KEEPING_SHOP,
                  SHOP_LISTED,
                ],
              }
            : { alsoTo: SHOP_LISTED }),
        },
        ownerName: nameSentinel(`${label}'s owner's name`, []),
        ownerPhone: phoneSentinel(`${label}'s owner's number`),
        grants: { owner: random("grt"), clerk: random("grt") },
      };
      phones.push(shop.ownerPhone.e164);
      sentinels.push(
        shop.merchantName,
        shop.merchantPhone,
        shop.branchName,
        shop.ownerName,
        shop.ownerPhone,
        {
          ...shopSentinel(`${label}'s merchant's id`, [shop.merchant], [...DOSSIER_READERS, clerk, ...buyers]),
          ...(storefront ? { alsoTo: RESERVED_AT_PRICE } : {}),
        },
        {
          ...shopSentinel(`${label}'s branch's id`, [shop.branch], [...DOSSIER_READERS, clerk, ...buyers]),
          ...(storefront ? { alsoTo: RESERVED_AT_PRICE } : {}),
        },
        shopSentinel(`${label}'s verification's id`, [shop.verification], DOSSIER_READERS),
        shopSentinel(`${label}'s owner's id`, [shop.owner], []),
        ...(registers ? [shopSentinel(`${label}'s registration's id`, [shop.registration], [clerk])] : []),
        shopSentinel(`${label}'s owner's grant's id`, [shop.grants.owner], []),
        // The matrix opens the storefront's shop in Studio (getStudioShop), which lists its sales clerk's grant.
        {
          ...shopSentinel(`${label}'s sales clerk's grant's id`, [shop.grants.clerk], []),
          ...(storefront ? { alsoTo: SHOP_PAGE } : {}),
        },
      );
      return shop;
    };
    // The buyers read the branch of each offer they see: the owning buyer the place's and the holder's, the
    // other buyer the rival's (`Requests["offers"]`; the rival's offer on `read` is above its budget).
    const own = approved("the requests place", "seller.eligible_branch", true, ["buyer.owner"], true);
    // The requests place's merchant's second branch, there when Studio approved the merchant, then suspended
    // from S14 (every feature switched off at it): published, its storefront reads closed, and the place's
    // lists it among its other branches (StorefrontLink). Its name is Studio's dossier readers' and, in a
    // published storefront's answers alone, everyone's; its id the dossier readers' alone.
    const ownClosed = {
      branch: random("brn"),
      publicId: random("bq"),
      name: {
        ...nameSentinel("the requests place's suspended branch's name", DOSSIER_READERS),
        alsoTo: PUBLIC_STOREFRONT,
      },
      reason: nameSentinel("the requests place's suspended branch's switches' reason", ["studio.admin"]),
    };
    sentinels.push(
      ownClosed.name,
      ownClosed.reason,
      shopSentinel("the requests place's suspended branch's id", [ownClosed.branch], DOSSIER_READERS),
    );
    // The requests place's storefront photos (ADR-056): one attached with its public copy made (`shown`), and
    // one taken off whose copy's withdrawal hasn't run yet (`gone`), and one attached whose copy has a
    // number taken but isn't live yet (`waiting`: its derive between its put and its record). The first's
    // and the third's ids are for their branch's readers alone, as the first branch's photo's; the second's
    // is no one's, since no answer lists a photo taken off. The first copy's key, in its public address, is
    // everyone's in the published storefront's answer; the others' are no one's: the public page names a
    // copy only of a photo shown, and only once it's live.
    const ownPhotos = {
      shown: { id: random("upl"), key: random("bpc") },
      gone: { id: random("upl"), key: random("bpc") },
      waiting: { id: random("upl"), key: random("bpc") },
    };
    sentinels.push(
      shopSentinel("the requests place's storefront photo's id", [ownPhotos.shown.id], [...DOSSIER_READERS, own.clerk]),
      {
        ...shopSentinel("the requests place's storefront photo's public copy's key", [ownPhotos.shown.key], []),
        // Its image in the list of shops too, and to a buyer who follows it (ADR-099).
        alsoTo: [PUBLIC_STOREFRONT, SHOP_LISTED, KEEPING_SHOP, FOLLOWED_SHOP],
      },
      shopSentinel("the requests place's photo taken off's id", [ownPhotos.gone.id], []),
      shopSentinel("the requests place's photo taken off's public copy's key", [ownPhotos.gone.key], []),
      shopSentinel(
        "the requests place's photo with no live copy yet's id",
        [ownPhotos.waiting.id],
        [...DOSSIER_READERS, own.clerk],
      ),
      shopSentinel("the requests place's photo with no live copy yet's public copy's key", [ownPhotos.waiting.key], []),
    );
    const rival = approved("the requests place's rival", "seller.competing_branch", true, ["buyer.other"]);
    // `seller.stock_unknown`'s branch: the owning buyer reads it in its thread on `read` (`Requests["threads"]`).
    const unknown = approved("seller.stock_unknown's shop", "seller.stock_unknown", true, ["buyer.owner"]);
    const holder = approved(
      "seller.offer_holder_lost_eligibility's shop",
      "seller.offer_holder_lost_eligibility",
      true,
      ["buyer.owner"],
    );
    // The catalog seller roles' shops, the roles' family and variants, and the request naming it.
    const sellers = Object.fromEntries(
      CATALOG_SELLERS.map((role) => [
        role,
        approved(`${role}'s shop`, role, role !== "seller.category_only" && role !== "seller.registration_pending"),
      ]),
    ) as Record<CatalogSeller, ReturnType<typeof approved>>;
    const far = random("zon");
    const family = random("prd");
    const variants = { fits: random("var"), unstated: random("var"), archived: random("var") };
    const fitsAtPlace = random("bpr");
    const pending = random("cpr");
    const catalogRequest = random("int");
    const catalogPhoto = random("upl");
    const pendingRole = "seller.registration_pending";
    const pendingName = nameSentinel("the waiting consented proposal's product name", [
      pendingRole,
      ...PROPOSAL_READERS,
    ]);
    const pendingNote = nameSentinel("the waiting consented proposal's note to Studio", PROPOSAL_READERS);
    sentinels.push(
      shopSentinel("the place's registration of the roles' family's variant's id", [fitsAtPlace], [own.clerk]),
      shopSentinel("the waiting consented proposal's id", [pending], [pendingRole, ...PROPOSAL_READERS]),
      pendingName,
      pendingNote,
    );
    const ids = {
      read: random("int"),
      editing: random("int"),
      closing: random("int"),
      replayed: random("int"),
      expired: random("int"),
      lapsed: random("int"),
      closed: random("int"),
      reserved: random("int"),
      other: random("int"),
      reconfirm: random("int"),
      outdated: random("int"),
      withdrawn: random("int"),
      declined: random("int"),
      revised: random("int"),
      holding: random("int"),
      lapsing: random("int"),
      collecting: random("int"),
      handing: random("int"),
      flagged: random("int"),
      dismissed: random("int"),
      removed: random("int"),
      words: random("int"),
    };
    const offers = {
      within: random("off"),
      above: random("off"),
      rivals: random("off"),
      reconfirm: random("off"),
      expired: random("off"),
      withdrawn: random("off"),
      declined: random("off"),
      ended: random("off"),
      flagged: random("off"),
      removed: random("off"),
    };
    const offerPhoto = random("upl");
    const flagged = {
      reports: { flagged: random("rpt"), dismissed: random("rpt"), removed: random("rpt") },
      previews: { other: random("prv"), stale: random("prv"), expired: random("prv") },
    };
    const reservations = { held: random("rsv"), lapsed: random("rsv"), counter: random("rsv"), handed: random("rsv") };
    const storefrontReviews = { visible: random("rev"), hidden: random("rev") };
    const reports = {
      reviews: { open: random("rrp"), decided: random("rrp") },
      messages: { open: random("rpt"), decided: random("rpt") },
    };
    const soldOffer = random("off");
    const reservedOffers = {
      held: random("off"),
      lapsed: random("off"),
      counter: random("off"),
      handed: random("off"),
    };
    const purchases = {} as Record<ReservationOf, { id: string; reference: string; amount: number }>;
    const pickupCodes = {} as Record<ReservationOf, string>;
    const threads = {
      place: random("thr"),
      unknown: random("thr"),
      rivals: random("thr"),
      held: random("thr"),
      closed: random("thr"),
    };
    const messages = {
      asked: random("msg"),
      answered: random("msg"),
      hidden: random("msg"),
      quiet: random("msg"),
      unknowns: random("msg"),
      others: random("msg"),
      holds: random("msg"),
      closes: random("msg"),
    };
    const photo = random("upl");
    const foreignPhoto = random("upl");
    const pendingPhoto = random("upl");
    const rejectedPhoto = random("upl");
    // `revised`'s photo: its buyer's alone, never in the ended lead its offer's holder reads (FQ69).
    const revisedPhoto = random("upl");
    // `flagged`'s photo (S05): its buyer's, its branches', and Studio's support and admin's in its read (T14).
    const flaggedPhoto = random("upl");
    sentinels.push(
      {
        ...shopSentinel(
          "the photo of the owning buyer's reported request",
          [flaggedPhoto],
          ["buyer.owner", ...LEAD_READERS],
        ),
        alsoTo: S05_READ,
      },
      shopSentinel("the photo of the owning buyer's revised request", [revisedPhoto], ["buyer.owner"]),
      shopSentinel("the owning buyer's request photo's id", [photo], ["buyer.owner", ...LEAD_READERS]),
      shopSentinel(
        "the photo of the owning buyer's request for the roles' family",
        [catalogPhoto],
        ["buyer.owner", own.clerk],
      ),
      shopSentinel("a request photo of an account that isn't a role", [foreignPhoto], []),
      shopSentinel("the owning buyer's waiting request photo's id", [pendingPhoto], ["buyer.owner"]),
      shopSentinel("the owning buyer's refused request photo's id", [rejectedPhoto], ["buyer.owner"]),
    );
    let version = 0;
    await sql.begin(async (tx) => {
      await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
               VALUES (${place.locality}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
      await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
               VALUES (${place.zone}, ${place.locality}, ${random("Zone")}, true, ${AT}, ${AT})`;
      const [where] = await tx<{ name: string }[]>`SELECT name FROM app.locality WHERE id = ${place.locality}`;
      const switcher = random("usr");
      // Studio opened the place's requests and its daily prices.
      for (const key of ["requests", "daily_prices"]) {
        const previewId = random("fsp");
        const switchId = random("fsw");
        await tx`
          INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                                  impact_branches, impact_buyers, impact_open_requests, created_at,
                                                  expires_at)
          VALUES (${previewId}, ${switcher}, ${key}, 'locality', ${place.locality}, true, 0, 0, 0, 0, ${DAY_BEFORE},
                  ${DAY_BEFORE}::timestamptz + interval '10 minutes')`;
        await tx`
          INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, enabled,
                                                 reason, operator_id, impact_branches, impact_buyers,
                                                 impact_open_requests, version, effective_at)
          VALUES (${random("fsc")}, ${previewId}, ${switchId}, ${key}, 'locality', ${place.locality},
                  ${where?.name ?? ""}, true, ${switchReason.name}, ${switcher}, 0, 0, 0, 1, ${DAY_BEFORE})`;
        await tx`
          INSERT INTO app.feature_switch (id, key, scope, scope_id, locality_id, enabled, version, created_at, changed_at)
          VALUES (${switchId}, ${key}, 'locality', ${place.locality}, ${place.locality}, true, 1, ${DAY_BEFORE},
                  ${DAY_BEFORE})`;
      }
      // The catalog seller roles' family: a Stage 1 product of the world's category, adopted as every
      // Stage 1 product is (0015), with three variants: `fits` (a 43″ screen, new or used, from its
      // second published version), `unstated` (no screen size stated) and `archived` (43″, new; archived
      // once a branch registered it). A second zone of the place, which no request reaches.
      await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
               VALUES (${far}, ${place.locality}, ${random("Zone")}, true, ${AT}, ${AT})`;
      const productName = `Écran ${letters(8)}`;
      await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
               VALUES (${family}, ${category}, ${productName}, ${fold(productName)}, ${AT})`;
      for (const [id, brand] of [
        [variants.fits, "Ajusto"],
        [variants.unstated, "Muet"],
        [variants.archived, "Ancien"],
      ] as const) {
        const of: VariantFacts = { productName, brand, pack: { count: 1 }, specs: [] };
        const label = variantLabel(of);
        await tx`
          INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit,
                                   specs, equivalence_key, search_text, status, merged_into, version, created_at,
                                   updated_at)
          VALUES (${id}, ${family}, ${label}, ${brand}, NULL, 1, NULL, NULL, NULL, '[]'::jsonb, ${equivalenceKey(of)},
                  ${searchText(of, label)}, 'active', NULL, 1, ${AT}, ${AT})`;
        await tx`SELECT app.adopt_catalog_variant(${id}, ${AT}::timestamptz, NULL)`;
      }
      for (const [id, conditions] of [
        [variants.fits, ["new", "used"]],
        [variants.archived, ["new"]],
      ] as const) {
        await tx`
          INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                           title, brand, grade, generic, pack_count, pack_container, size_value,
                                           size_unit, attributes, conditions, aliases, placeholder, saved_at, saved_by)
          SELECT entry_id, kind, category_id, 2, 'draft', false, schema_version, title, brand, grade, generic,
                 pack_count, pack_container, size_value, size_unit, ${tx.json([SCREEN_43])}, ${[...conditions]}::text[],
                 aliases, placeholder, ${AT}, saved_by
          FROM app.catalog_version WHERE entry_id = ${id} AND number = 1`;
        await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${AT}
                 WHERE entry_id = ${id} AND number = 2`;
        await tx`UPDATE app.catalog_entry SET version = 2, updated_at = ${AT} WHERE id = ${id}`;
      }
      for (const shop of [own, rival, unknown, holder, ...CATALOG_SELLERS.map((role) => sellers[role])]) {
        await tx`INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
                 VALUES (${shop.owner}, ${shop.ownerName.name}, 1, ${AT}, ${AT})`;
        await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at)
                 VALUES (${shop.owner}, ${shop.ownerPhone.e164}, ${AT})`;
        await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
                 VALUES (${shop.merchant}, ${shop.merchantName.name}, ${shop.merchantPhone.e164}, 1, ${AT}, ${AT})`;
        await tx`INSERT INTO app.merchant_category (merchant_id, category_id) VALUES (${shop.merchant}, ${category})`;
        await tx`
          INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, landmark, hours,
                                  version, created_at, updated_at)
          VALUES (${shop.branch}, ${shop.merchant}, ${shop.publicId}, ${shop.branchName.name},
                  ${shop.clerk === "seller.wrong_zone" ? far : place.zone}, ${place.locality}, 'Rue 12', NULL,
                  ${tx.json([{ day: "monday", opens: "08:00", closes: "19:00" }])}, 1, ${AT}, ${AT})`;
        await tx`
          INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
          VALUES (${shop.grants.owner}, ${shop.merchant}, NULL, ${shop.owner}, 'owner', ${AT}, ${AT}, ${AT}),
                 (${shop.grants.clerk}, ${shop.merchant}, ${shop.branch}, ${staffUsers[shop.clerk]},
                  'sales_clerk', ${AT}, ${AT}, ${AT})`;
        // Approved to answer requests, the place's and the catalog roles' to confirm their daily prices too (so each
        // of these is short of its own term alone, for a price asked for as for a request), but the merchant Studio
        // asked for information, and the one it restricted to daily prices after its branch was told of the
        // roles' request. Each file was sent with its branch in it, which it judges so (0077).
        const [status, activities, items]: [string, string[], string[]] =
          shop.clerk === "seller.merchant_unapproved"
            ? ["needs_information", [], ["identity_document"]]
            : shop.clerk === "seller.eligibility_lost"
              ? ["restricted", ["confirm_daily_prices"], []]
              : shop.clerk === "seller.eligible_branch" || CATALOG_SELLERS.some((role) => role === shop.clerk)
                ? ["approved", ["answer_requests", "confirm_daily_prices", "offer_plans"], []]
                : ["approved", ["answer_requests"], []];
        await tx`
          INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason,
                                        version, submitted_at, decided_at, created_at, updated_at)
          VALUES (${shop.verification}, ${shop.merchant}, ${status}, ${activities}::text[], ${tx.json(items)}, NULL, 3,
                  ${AT}, ${AT}, ${DAY_BEFORE}, ${AT})`;
        const registered = (
          id: string,
          variant: string,
          condition: "new" | "used",
          availability: "available" | "unavailable" | "unknown" = "available",
        ) => tx`
          INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                          registered_at, updated_at, version)
          VALUES (${id}, ${shop.branch}, ${variant}, ${condition}, 'active', ${availability}, ${AT}, ${AT}, ${AT}, 1)`;
        switch (shop.clerk) {
          case "seller.eligible_branch":
            await registered(shop.registration, catalog.variant, "new");
            await registered(fitsAtPlace, variants.fits, "new");
            break;
          case "seller.competing_branch":
          case "seller.offer_holder_lost_eligibility":
            await registered(shop.registration, catalog.variant, "new");
            break;
          case "seller.stock_unknown":
            await registered(shop.registration, catalog.variant, "new", "unknown");
            break;
          case "seller.category_only":
          case "seller.registration_pending":
            break;
          case "seller.registration_paused":
            await registered(shop.registration, variants.fits, "new");
            await tx`UPDATE app.branch_product SET state = 'paused', version = 2 WHERE id = ${shop.registration}`;
            break;
          case "seller.unavailable":
            await registered(shop.registration, variants.fits, "new", "unavailable");
            break;
          case "seller.attribute_unknown":
            await registered(shop.registration, variants.unstated, "new");
            break;
          case "seller.wrong_condition":
            await registered(shop.registration, variants.fits, "used");
            break;
          case "seller.version_ineligible":
            await registered(shop.registration, variants.archived, "new");
            break;
          default:
            await registered(shop.registration, variants.fits, "new");
        }
      }
      // The requests place's suspended branch (`ownClosed`), with its merchant's other planted rows: every
      // feature switched off at it, each with its preview and history row, as the world's suspended branch.
      {
        await tx`
          INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, landmark, hours,
                                  version, created_at, updated_at)
          VALUES (${ownClosed.branch}, ${own.merchant}, ${ownClosed.publicId}, ${ownClosed.name.name}, ${place.zone},
                  ${place.locality}, 'Rue 14', NULL, ${tx.json([{ day: "monday", opens: "08:00", closes: "19:00" }])},
                  1, ${AT}, ${AT})`;
        const [zoneRow] = await tx<{ name: string }[]>`SELECT name FROM app.zone WHERE id = ${place.zone}`;
        const switcher = random("usr");
        for (const key of ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"]) {
          const switchId = random("fsw");
          const previewId = random("fsp");
          await tx`
            INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                                    impact_branches, impact_buyers, impact_open_requests, created_at,
                                                    expires_at)
            VALUES (${previewId}, ${switcher}, ${key}, 'branch', ${ownClosed.branch}, false, 0, 1, 0, 0, ${AT},
                    ${AT}::timestamptz + interval '10 minutes')`;
          await tx`
            INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name,
                                                   scope_zone_id, scope_zone_name, enabled, reason, operator_id,
                                                   impact_branches, impact_buyers, impact_open_requests, version,
                                                   effective_at)
            VALUES (${random("fsc")}, ${previewId}, ${switchId}, ${key}, 'branch', ${ownClosed.branch},
                    ${ownClosed.name.name}, ${place.zone}, ${zoneRow?.name ?? ""}, false, ${ownClosed.reason.name},
                    ${switcher}, 1, 0, 0, 1, ${AT})`;
          await tx`
            INSERT INTO app.feature_switch (id, key, scope, scope_id, branch_id, enabled, version, created_at,
                                            changed_at)
            VALUES (${switchId}, ${key}, 'branch', ${ownClosed.branch}, ${ownClosed.branch}, false, 1, ${AT}, ${AT})`;
        }
      }
      // The requests place's storefront photos, each with its public copy as the worker records it
      // (services/api/src/branch-photo-jobs.ts): the one taken off still live, its withdrawal not yet run;
      // the waiting one with numbers 1 and 2 taken and none live.
      for (const [photo, position, attached, live] of [
        [ownPhotos.shown, 0, true, 1],
        [ownPhotos.gone, 0, false, 1],
        [ownPhotos.waiting, 1, true, null],
      ] as const) {
        await readyUpload(tx, photo.id, own.merchant, own.owner, "branch_photo");
        await tx`
          INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at, detached_at)
          VALUES (${photo.id}, ${own.merchant}, ${own.branch}, ${position}, ${AT}, ${attached ? null : AT})`;
        await tx`
          INSERT INTO app.branch_photo_copy (photo_id, key, made, live, small, width, height, taken_at, updated_at)
          VALUES (${photo.id}, ${photo.key}, 2, ${live}, ${live === null ? null : 2},
                  ${live === null ? null : 1200}, ${live === null ? null : 900}, ${AT}, ${AT})`;
      }
      // The archived variant, archived as archiveCatalogEntry does it, after the branch registered it.
      await tx`UPDATE app.catalog_entry SET archived_at = ${AT}, version = version + 1, updated_at = ${AT}
               WHERE id = ${variants.archived}`;
      await tx`UPDATE app.variant SET status = 'archived', version = version + 1, updated_at = ${AT}
               WHERE id = ${variants.archived}`;
      // A proposal of the family's product, consented and waiting for Studio: no registration yet (CAT-04).
      const proposer = sellers[pendingRole];
      const proposed: VariantFacts = { productName: pendingName.name, brand: "Ajusto", pack: { count: 1 }, specs: [] };
      await tx`
        INSERT INTO app.catalog_proposal (id, merchant_id, branch_id, proposer_id, category_id, product_name, brand,
                                          grade, pack_count, pack_container, size_value, size_unit, specs,
                                          equivalence_key, note, request_id, created_at, status, consented_at,
                                          condition, attributes, schema_version)
        VALUES (${pending}, ${proposer.merchant}, ${proposer.branch}, ${staffUsers[pendingRole]}, ${category},
                ${pendingName.name}, 'Ajusto', NULL, 1, NULL, NULL, NULL, '[]'::jsonb, ${equivalenceKey(proposed)},
                ${pendingNote.name}, ${`req_${letters(11)}`}, ${DAY_BEFORE}, 'submitted', ${DAY_BEFORE}, 'new',
                ${tx.json([SCREEN_43])}, 1)`;
      const [published] = await tx<{ number: number }[]>`
        SELECT max(number)::int AS number FROM app.catalog_version
        WHERE entry_id = ${catalog.variant} AND state = 'published'`;
      version = published?.number ?? 0;
      await buyerUpload(tx, photo, owner);
      await buyerUpload(tx, catalogPhoto, owner);
      await buyerUpload(tx, foreignPhoto, own.owner);
      await buyerUpload(tx, pendingPhoto, owner, "pending");
      await buyerUpload(tx, rejectedPhoto, owner, "rejected");

      // S05's reported requests, and `read` and the roles' family's request, which the matrix's rows report:
      // Studio's support and admin read their ids in S05's queue, and S05's own their descriptions too.
      const S05 = ["flagged", "dismissed", "removed"] as const;
      const isS05 = (which: keyof Requests["intents"]): which is (typeof S05)[number] =>
        (S05 as readonly string[]).includes(which);
      const plant = async (which: keyof Requests["intents"], buyer: string, state: string, lapsed: boolean) => {
        const id = ids[which];
        const role: Role = buyer === owner ? "buyer.owner" : "buyer.other";
        const label = `the ${role === "buyer.owner" ? "owning" : "other"} buyer's request (${which})`;
        // Open when the leads' rows run: its branches' sales clerks read it, never its budget (T8, T65).
        // `revised` admits no branch at its revision 2: the branch whose offer answered revision 1 reads its
        // id and reference in that ended lead, never its description, which the buyer may change (FQ69).
        // `removed`, which the place offered on, its clerk reads in that ended lead likewise (FQ69).
        const readers: Role[] = OPEN_FOR_LEADS.includes(which)
          ? [role, ...(which === "words" ? CATEGORY_READERS : LEAD_READERS)]
          : which === "revised"
            ? [role, "seller.offer_holder_lost_eligibility"]
            : which === "removed"
              ? [role, own.clerk]
              : [role];
        const reference = referenceSentinel(`${label}'s reference`, readers);
        const budget = amountSentinel(`${label}'s budget`, [role]);
        const listed = isS05(which) ? { alsoTo: STUDIO_REQUESTS } : which === "read" ? { alsoTo: S05_QUEUE } : {};
        const note = {
          ...nameSentinel(`${label}'s description`, which === "revised" || which === "removed" ? [role] : readers),
          ...(isS05(which) ? { alsoTo: S05_READ } : {}),
        };
        sentinels.push({ ...shopSentinel(`${label}'s id`, [id], readers), ...listed }, reference, budget, note);
        const created = lapsed ? DAY_BEFORE : AT;
        await tx`
          INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description,
                                  version, expires_at, reserved_until, created_at, updated_at)
          VALUES (${id}, ${buyer}, ${reference.reference}, ${state}, 1, 1, ${budget.amount}, ${note.name}, 1,
                  ${lapsed ? AT : tx`pg_catalog.clock_timestamp() + interval '7 days'`},
                  ${state === "reserved" ? tx`pg_catalog.clock_timestamp() + interval '7 days'` : null}, ${created},
                  ${created})`;
        if (which === "words") {
          const wanted = nameSentinel(`${label}'s product, in its buyer's words`, readers);
          sentinels.push(wanted);
          await tx`
            INSERT INTO app.intent_revision (intent_id, revision, wanted, category_id, requirements, condition, quantity,
                                             warranty, accepts_alternatives, created_at)
            VALUES (${id}, 1, ${wanted.name}, ${category}, '[]'::jsonb, 'new', 1, 'preferred', false, ${created})`;
          await tx`INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at)
                   VALUES (${id}, ${place.zone}, 'added', ${created})`;
          return;
        }
        await tx`
          INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                           quantity, warranty, accepts_alternatives, wants_cheaper, created_at)
          VALUES (${id}, 1, ${catalog.variant}, ${version}, '[]'::jsonb, 'new', 1, 'preferred', false,
                  ${which === "read"}, ${created})`;
        const mine = buyer === owner ? ownZones.owner.open.id : ownZones.other.open.id;
        await tx`
          INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at)
          VALUES (${id}, ${zone}, 'mes_zones', ${created}), (${id}, ${mine}, 'mes_zones', ${created}),
                 (${id}, ${place.zone}, 'added', ${created})`;
        await tx`
          INSERT INTO app.intent_dispatch (intent_id, routing, branch_id, revision, dispatched_at)
          VALUES (${id}, 1, ${own.branch}, 1, ${created}), (${id}, 1, ${branch}, 1, ${created}),
                 (${id}, 1, ${competitorBranch}, 1, ${created})`;
      };
      await plant("read", owner, "active", false);
      await tx`INSERT INTO app.intent_photo (intent_id, upload_id, position, attached_at)
               VALUES (${ids.read}, ${photo}, 0, ${AT})`;
      for (const which of ["editing", "closing", "replayed"] as const) await plant(which, owner, "active", false);
      for (const which of ["expired", "lapsed"] as const) await plant(which, owner, "active", true);
      await plant("closed", owner, "closed", false);
      await plant("reserved", owner, "reserved", false);
      await plant("other", other, "active", false);
      await plant("words", owner, "active", false);

      // Slice 4's offers (`Requests["offers"]`), on slice 4's requests and on `read` and `other`, each sent
      // at version 1 answering revision 1 as createOffer writes it (db/migrations/0025): the catalog's
      // variant at its published version, new, one of it, no fee, a twelve-month warranty, valid to the
      // request's expiry unless its kind says otherwise. Its id, price and note for its branch's sales
      // clerk and its buyer; one above its request's budget, for its clerk alone (T8).
      for (const which of ["reconfirm", "outdated", "withdrawn", "declined", "revised"] as const) {
        await plant(which, owner, "active", false);
      }
      await buyerUpload(tx, revisedPhoto, owner);
      await tx`INSERT INTO app.intent_photo (intent_id, upload_id, position, attached_at)
               VALUES (${ids.revised}, ${revisedPhoto}, 0, ${AT})`;
      await tx`INSERT INTO app.intent_dispatch (intent_id, routing, branch_id, revision, dispatched_at)
               VALUES (${ids.revised}, 1, ${holder.branch}, 1, ${AT})`;
      // Five free units at the place's branch and the rival's, for the offers the matrix's clerks send, and
      // at the holder's, so its offer stands as sent and reads ended once `revised` no longer takes it.
      for (const shop of [own, rival, holder]) {
        const keeper = { user: staffUsers[shop.clerk], grant: shop.grants.clerk, branch: shop.branch };
        await record(tx, keeper, catalog.variant, "received", 5, null, AT);
      }
      await merchantUpload(tx, offerPhoto, own.merchant, staffUsers[own.clerk], "offer_photo");
      const offer = async (o: {
        readonly id: string;
        readonly label: string;
        readonly shop: ReturnType<typeof approved>;
        readonly intent: keyof Requests["intents"];
        readonly buyer: Role;
        readonly above?: boolean;
        readonly validUntil?: string;
        readonly photo?: string;
        /** What its shop says of the product, sent with it (ADR-092). */
        readonly details?: string;
        readonly state?: "withdrawn" | "declined";
        /** On a reported request: its id and total Studio's support and admin's too, in S05 (never its note). */
        readonly reported?: true;
      }) => {
        const readers: Role[] = o.above ? [o.shop.clerk] : [o.shop.clerk, o.buyer];
        const studio = o.reported
          ? { alsoTo: inS05("getStudioIntent", "previewStudioIntentRemoval", "removeStudioIntent") }
          : {};
        const price = { ...priceSentinel(`${o.label}'s price`, readers, o.above), ...studio };
        const note = nameSentinel(`${o.label}'s note`, readers);
        sentinels.push({ ...shopSentinel(`${o.label}'s id`, [o.id], readers), ...studio }, price, note);
        if (o.photo !== undefined) sentinels.push(shopSentinel(`${o.label}'s photo's id`, [o.photo], readers));
        const intentId = ids[o.intent];
        await tx`
          INSERT INTO app.offer (id, intent_id, branch_id, registration_id, version, state, created_at, updated_at)
          VALUES (${o.id}, ${intentId}, ${o.shop.branch}, ${o.shop.registration}, 1, 'sent', ${AT}, ${AT})`;
        await tx`
          INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at, variant_id,
                                         catalog_version, condition, alternative, quantity, unit_price_xof, fees,
                                         total_xof, valid_until, warranty_months, note, sent_by, sent_at,
                                         photo_count, details_id)
          SELECT ${o.id}, 1, i.id, 1, i.expires_at, ${catalog.variant}, ${version}, 'new', false, 1, ${price.amount},
                 '[]'::jsonb, ${price.amount}, COALESCE(${o.validUntil ?? null}::timestamptz, i.expires_at), 12,
                 ${note.name}, ${staffUsers[o.shop.clerk]}, ${AT}, ${o.photo === undefined ? 0 : 1},
                 ${o.details ?? null}
          FROM app.intent i WHERE i.id = ${intentId}`;
        if (o.photo !== undefined) {
          await tx`INSERT INTO app.offer_photo (offer_id, version, upload_id, position)
                   VALUES (${o.id}, 1, ${o.photo}, 0)`;
        }
        if (o.state === "withdrawn") {
          await tx`UPDATE app.offer SET state = 'withdrawn', withdrawn_at = ${AT}, updated_at = ${AT}
                   WHERE id = ${o.id}`;
        }
        if (o.state === "declined") {
          await tx`UPDATE app.offer SET state = 'declined', declined_at = ${AT}, updated_at = ${AT}
                   WHERE id = ${o.id}`;
        }
      };
      // What the place and the rival say of the variant when they offer it, and the place of the pack whose price
      // counts (`PlantedWorld["details"]`; ADR-092).
      const saying = (shop: ReturnType<typeof approved>, registration = shop.registration) => ({
        branch: shop.branch,
        registration,
        by: staffUsers[shop.clerk],
      });
      await plantDetails(tx, "offered", saying(own), [], [own.clerk, "buyer.owner"]);
      await plantDetails(tx, "hidden", saying(rival), [rival.clerk], [rival.clerk], [STUDIO_DETAILS], []);
      await plantDetails(
        tx,
        "counted",
        saying(own, fitsAtPlace),
        [own.clerk],
        [own.clerk],
        [DETAILS_IN_PUBLIC, STUDIO_DETAILS],
        DETAILS_IN_PUBLIC.roles,
      );
      await reportDetails(tx, "counted", "open", { user: owner, role: "buyer.owner" });
      // What the place says of itself, on its page; and its suspended branch, on none (ADR-099).
      await plantDetails(
        tx,
        "page",
        { branch: own.branch, by: staffUsers[own.clerk] },
        [own.clerk],
        [own.clerk],
        [PUBLIC_STOREFRONT, STUDIO_DETAILS],
        PUBLIC_STOREFRONT.roles,
      );
      await plantDetails(
        tx,
        "closed",
        { branch: ownClosed.branch, by: staffUsers[own.clerk] },
        [],
        [],
        [STUDIO_DETAILS],
      );
      await reportDetails(tx, "page", "page", { user: owner, role: "buyer.owner" });
      const placed = { shop: own, buyer: "buyer.owner" } as const;
      await offer({
        ...placed,
        id: offers.within,
        label: "the place's offer on read",
        intent: "read",
        photo: offerPhoto,
        details: said.offered.id,
      });
      await offer({
        id: offers.above,
        label: "the rival's offer above read's budget",
        shop: rival,
        intent: "read",
        buyer: "buyer.owner",
        above: true,
      });
      await offer({
        id: offers.rivals,
        label: "the rival's offer on other",
        shop: rival,
        intent: "other",
        buyer: "buyer.other",
        details: said.hidden.id,
      });
      // Since then, the place took its words off the variant, and Studio took the rival's off, on the buyer's report.
      await tx`UPDATE app.product_details SET ended_at = ${AT} WHERE id = ${said.offered.id}`;
      await reportDetails(tx, "hidden", "decided", { user: other, role: "buyer.other" });
      {
        const reason = { ...nameSentinel("Studio's reason for taking a shop's words off", []), alsoTo: STUDIO_DETAILS };
        sentinels.push(reason);
        await tx`UPDATE app.product_details SET hidden_at = ${AT} WHERE id = ${said.hidden.id}`;
        await tx`
          UPDATE app.product_details_report
          SET decided_at = ${AT}, outcome = 'hidden', decision_reason = ${reason.name},
              decided_by = ${studioUsers["studio.admin"]}
          WHERE id = ${said.reports.decided}`;
      }
      await offer({ ...placed, id: offers.reconfirm, label: "the place's offer to reconfirm", intent: "reconfirm" });
      await offer({
        ...placed,
        id: offers.expired,
        label: "the place's expired offer",
        intent: "outdated",
        validUntil: "2026-12-03T08:40:00Z",
      });
      await offer({
        ...placed,
        id: offers.withdrawn,
        label: "the place's withdrawn offer",
        intent: "withdrawn",
        state: "withdrawn",
      });
      await offer({
        ...placed,
        id: offers.declined,
        label: "the place's declined offer",
        intent: "declined",
        state: "declined",
      });
      await offer({
        id: offers.ended,
        label: "seller.offer_holder_lost_eligibility's offer",
        shop: holder,
        intent: "revised",
        buyer: "buyer.owner",
      });
      // The buyer's revisions since, as updateIntent writes them: `reconfirm` to either condition, which every
      // branch still meets, its offer to reconfirm (T26); `revised` to used, which no branch registers, its
      // holder's offer ended (FQ69).
      for (const [which, condition] of [
        ["reconfirm", "either"],
        ["revised", "used"],
      ] as const) {
        await tx`
          INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                           quantity, warranty, accepts_alternatives, created_at)
          SELECT intent_id, 2, entry_id, entry_version, requirements, ${condition}, quantity, warranty,
                 accepts_alternatives, ${AT}
          FROM app.intent_revision WHERE intent_id = ${ids[which]} AND revision = 1`;
        await tx`UPDATE app.intent SET revision = 2, version = 2, updated_at = ${AT} WHERE id = ${ids[which]}`;
      }

      // S05's reported requests (`Requests["flagged"]`; slice 8's part 4), as reportIntent,
      // dismissStudioIntentReports and removeStudioIntent write them (db/migrations/0024, 0035): each the
      // owning buyer's, planted as `read` is, reported by the place's clerk from the place's branch at AT;
      // `dismissed`'s report dismissed by the world's admin a minute later; `removed` removed by the world's
      // admin a minute later from the admin's preview, which decided its report and suspended the place's
      // offer on it. `flagged` keeps the place's offer, which a removal suspends, and a photo of its buyer's,
      // which Studio's read signs (T14). Each report's id and note, each decision's id and reason, Studio's
      // support and admin's in its read alone (T13); a buyer never reads who reported their request, or why.
      {
        const DECIDED_AT = "2026-12-02T08:41:00Z";
        const admin = studioUsers["studio.admin"];
        for (const which of S05) await plant(which, owner, "active", false);
        await buyerUpload(tx, flaggedPhoto, owner);
        await tx`INSERT INTO app.intent_photo (intent_id, upload_id, position, attached_at)
                 VALUES (${ids.flagged}, ${flaggedPhoto}, 0, ${AT})`;
        await offer({
          ...placed,
          id: offers.flagged,
          label: "the place's offer on the reported request",
          intent: "flagged",
          reported: true,
        });
        await offer({
          ...placed,
          id: offers.removed,
          label: "the place's offer on the request Studio removed",
          intent: "removed",
          reported: true,
        });
        const s05 = (label: string, forms: readonly string[]) => ({
          ...shopSentinel(label, [...forms], []),
          alsoTo: S05_READ,
        });
        for (const which of S05) {
          const note = {
            ...nameSentinel(`what the place's clerk wrote reporting ${which}`, []),
            alsoTo: S05_READ,
          };
          sentinels.push(note, s05(`the place's clerk's report of ${which}'s id`, [flagged.reports[which]]));
          await tx`
            INSERT INTO app.intent_report (id, intent_id, branch_id, user_id, revision, reason, note, created_at)
            VALUES (${flagged.reports[which]}, ${ids[which]}, ${own.branch}, ${staffUsers[own.clerk]}, 1,
                    'contact_details', ${note.name}, ${AT})`;
        }
        const decide = async (which: "dismissed" | "removed", previewId: string | null) => {
          const id = random("dec");
          const reason = { ...nameSentinel(`Studio's reason deciding ${which}`, []), alsoTo: S05_READ };
          sentinels.push(reason, s05(`Studio's decision on ${which}'s id`, [id]));
          // A removal applies its preview: the place's offer on `removed` suspended.
          const suspended = previewId === null ? null : [offers.removed];
          await tx`
            INSERT INTO app.intent_decision (id, intent_id, outcome, reason, decided_by, decided_at, reports_decided,
                                             preview_id, offers_suspended, threads_read_only, reservations_kept,
                                             offer_ids)
            VALUES (${id}, ${ids[which]}, ${which}, ${reason.name}, ${admin}, ${DECIDED_AT}, 1, ${previewId},
                    ${suspended === null ? null : suspended.length}, ${previewId === null ? null : 0},
                    ${previewId === null ? null : 0}, ${suspended}::app.id[])`;
          await tx`UPDATE app.intent_report SET decision_id = ${id} WHERE id = ${flagged.reports[which]}`;
        };
        await decide("dismissed", null);
        const removal = random("prv");
        const preview = (
          id: string,
          operator: string,
          intentId: string,
          expires: PendingQuery<Row[]> | string,
          offerIds: readonly string[] = [],
        ) =>
          tx`
            INSERT INTO app.intent_removal_preview (id, operator_id, intent_id, offers_suspended, threads_read_only,
                                                    reservations_kept, offer_ids, created_at, expires_at)
            VALUES (${id}, ${operator}, ${intentId}, ${offerIds.length}, 0, 0, ${[...offerIds]}::app.id[], ${AT},
                    ${expires})`;
        await preview(removal, admin, ids.removed, "2026-12-02T08:50:00Z", [offers.removed]);
        await tx`UPDATE app.intent SET state = 'removed', version = 2, updated_at = ${DECIDED_AT}
                 WHERE id = ${ids.removed}`;
        await decide("removed", removal);
        const later = tx`pg_catalog.clock_timestamp() + interval '1 day'`;
        await preview(flagged.previews.other, studioUsers["studio.support"], ids.flagged, later);
        await preview(flagged.previews.stale, admin, ids.flagged, later);
        await preview(flagged.previews.expired, admin, ids.flagged, "2026-12-02T08:50:00Z");
      }

      // Slice 4 part 2's threads (`Requests["threads"]`), as openLeadThread, openOfferThread and
      // sendThreadMessage write them (db/migrations/0026): each thread's id and its messages' ids and bodies
      // for its buyer and its branch's sales clerk alone (T10), a message naming its side, never its sender
      // (FQ48); each message's delivery id no one's; `hidden`'s body no one's once Studio hid it (spec §19).
      // A message reported here or by the matrix's rows, and its thread's id, Studio's support and admin's
      // too, in S04's reported messages alone (slice 8's part 3): the report keeps the body as it was sent.
      const bodies = new Map<string, string>();
      const reported = (seen: boolean) => (seen ? { alsoTo: STUDIO_MODERATION } : {});
      const conversation = async (t: {
        readonly id: string;
        readonly label: string;
        readonly intent: keyof Requests["intents"];
        readonly shop: ReturnType<typeof approved>;
        readonly buyer: string;
        readonly readers: readonly Role[];
        readonly opener: "buyer" | "branch";
        readonly messages: readonly {
          readonly id: string;
          readonly author: "buyer" | "branch";
          readonly hidden?: true;
          readonly reported?: true;
        }[];
      }) => {
        sentinels.push({
          ...shopSentinel(`${t.label}'s id`, [t.id], t.readers),
          ...reported(t.messages.some((m) => m.reported)),
        });
        await tx`INSERT INTO app.thread (id, intent_id, branch_id, opened_by, created_at)
                 VALUES (${t.id}, ${ids[t.intent]}, ${t.shop.branch}, ${t.opener}, ${AT})`;
        for (const [position, m] of t.messages.entries()) {
          const what = `${t.label}'s message ${String(position + 1)}`;
          const body = {
            ...nameSentinel(`${what}'s body`, m.hidden ? [] : t.readers),
            ...reported(m.reported === true),
          };
          const delivery = randomUUID();
          bodies.set(m.id, body.name);
          sentinels.push(
            { ...shopSentinel(`${what}'s id`, [m.id], t.readers), ...reported(m.reported === true) },
            body,
            shopSentinel(`${what}'s delivery id`, [delivery], []),
          );
          const by = m.author === "buyer" ? t.buyer : staffUsers[t.shop.clerk];
          await tx`
            INSERT INTO app.thread_message (id, thread_id, author, sent_by, delivery_id, body, sent_at)
            VALUES (${m.id}, ${t.id}, ${m.author}, ${by}, ${delivery}, ${body.name}, ${AT})`;
          if (m.hidden) {
            // Studio hid it on the other side's report (decideStudioMessageReport; db/migrations/0034): the
            // report while it was shown, then the hiding and the decision at one instant, by the world's admin.
            // The report's id and note and Studio's reason are Studio's support and admin's alone.
            const side = m.author === "buyer" ? "branch" : "buyer";
            const note = { ...nameSentinel(`what the ${side} wrote reporting ${what}`, []), alsoTo: STUDIO_MODERATION };
            const reason = { ...nameSentinel(`Studio's reason for hiding ${what}`, []), alsoTo: STUDIO_MODERATION };
            sentinels.push(note, reason, {
              ...shopSentinel(`the ${side}'s report of ${what}'s id`, [reports.messages.decided], []),
              alsoTo: STUDIO_MODERATION,
            });
            await tx`
              INSERT INTO app.thread_message_report (id, message_id, thread_id, reported_by, user_id, reason, note,
                                                     body, created_at)
              VALUES (${reports.messages.decided}, ${m.id}, ${t.id}, ${side},
                      ${side === "buyer" ? t.buyer : staffUsers[t.shop.clerk]}, 'contact_details', ${note.name},
                      ${body.name}, ${AT})`;
            await tx`UPDATE app.thread_message SET hidden_at = ${AT} WHERE id = ${m.id}`;
            await tx`
              UPDATE app.thread_message_report
              SET decided_at = ${AT}, outcome = 'hidden', decision_reason = ${reason.name},
                  decided_by = ${studioUsers["studio.admin"]}
              WHERE id = ${reports.messages.decided}`;
          }
        }
      };
      await conversation({
        id: threads.place,
        label: "the place's thread on read",
        intent: "read",
        shop: own,
        buyer: owner,
        readers: ["buyer.owner", own.clerk],
        opener: "branch",
        // The place's clerk reports `asked` below; the matrix's rows report `asked` and `answered` again.
        // `quiet`, never reported, is its two sides' alone: Studio reads a report's snapshot, never the thread.
        messages: [
          { id: messages.asked, author: "buyer", reported: true },
          { id: messages.answered, author: "branch", reported: true },
          { id: messages.hidden, author: "branch", hidden: true, reported: true },
          { id: messages.quiet, author: "buyer" },
        ],
      });
      await conversation({
        id: threads.unknown,
        label: "seller.stock_unknown's thread on read",
        intent: "read",
        shop: unknown,
        buyer: owner,
        readers: ["buyer.owner", unknown.clerk],
        opener: "branch",
        messages: [{ id: messages.unknowns, author: "branch" }],
      });
      await conversation({
        id: threads.rivals,
        label: "the rival's thread on other",
        intent: "other",
        shop: rival,
        buyer: other,
        readers: ["buyer.other", rival.clerk],
        opener: "buyer",
        messages: [{ id: messages.others, author: "buyer" }],
      });
      await conversation({
        id: threads.held,
        label: "seller.offer_holder_lost_eligibility's thread on revised",
        intent: "revised",
        shop: holder,
        buyer: owner,
        readers: ["buyer.owner", holder.clerk],
        opener: "branch",
        // The matrix's rows report it, the thread read-only (FQ69).
        messages: [{ id: messages.holds, author: "branch", reported: true }],
      });
      await conversation({
        id: threads.closed,
        label: "the place's thread on the closed request",
        intent: "closed",
        shop: own,
        buyer: owner,
        readers: ["buyer.owner"],
        // The branch opened it from its lead while the request was open: its buyer, with no offer from it,
        // never could (openOfferThread).
        opener: "branch",
        messages: [{ id: messages.closes, author: "buyer" }],
      });
      // The place's clerk reported the buyer's question (reportThreadMessage): its id and note Studio's
      // support and admin's alone, in S04's reported messages (slice 8's part 3; T13). Undecided.
      {
        const report = reports.messages.open;
        const note = {
          ...nameSentinel("what the place's clerk wrote reporting a thread's message", []),
          alsoTo: STUDIO_MODERATION,
        };
        sentinels.push(note, {
          ...shopSentinel("the place's clerk's report of a thread's message's id", [report], []),
          alsoTo: STUDIO_MODERATION,
        });
        await tx`
          INSERT INTO app.thread_message_report (id, message_id, thread_id, reported_by, user_id, reason, note, body,
                                                 created_at)
          VALUES (${report}, ${messages.asked}, ${threads.place}, 'branch', ${staffUsers[own.clerk]},
                  'contact_details', ${note.name}, ${bodies.get(messages.asked) ?? ""}, ${AT})`;
      }

      // The owning buyer's request naming the roles' family: a 43″ screen at least (the schema's
      // comparison), new, in Mes zones and the place's zone. Told to the place's branch, which the
      // predicate admits by its `fits` registration, and to `seller.eligibility_lost`'s before Studio
      // restricted its merchant. Its id, reference, description and photo for the buyer and the place's
      // clerk; its budget for the buyer alone (T8).
      {
        const label = "the owning buyer's request for the roles' family";
        const readers: Role[] = ["buyer.owner", own.clerk];
        // The `requested` case is about it (`Cases`): Studio's support and admin read its id and reference as
        // the case's subject, never its budget (T8) or its description.
        const reference = { ...referenceSentinel(`${label}'s reference`, readers), alsoTo: STUDIO_CASE_SUBJECTS };
        const budget = amountSentinel(`${label}'s budget`, ["buyer.owner"]);
        const note = nameSentinel(`${label}'s description`, readers);
        sentinels.push(
          {
            ...shopSentinel(`${label}'s id`, [catalogRequest], readers),
            alsoTo: [STUDIO_CASE_SUBJECTS, S05_QUEUE],
          },
          reference,
          budget,
          note,
        );
        const requirements = [{ ...SCREEN_43, comparison: "at_least", importance: "required", source: "explicit" }];
        await tx`
          INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description,
                                  version, expires_at, created_at, updated_at)
          VALUES (${catalogRequest}, ${owner}, ${reference.reference}, 'active', 1, 1, ${budget.amount}, ${note.name}, 1,
                  pg_catalog.clock_timestamp() + interval '7 days', ${AT}, ${AT})`;
        await tx`
          INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                           quantity, warranty, accepts_alternatives, created_at)
          VALUES (${catalogRequest}, 1, ${family}, 1, ${tx.json(requirements)}, 'new', 1, 'preferred', false, ${AT})`;
        await tx`
          INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at)
          VALUES (${catalogRequest}, ${zone}, 'mes_zones', ${AT}),
                 (${catalogRequest}, ${ownZones.owner.open.id}, 'mes_zones', ${AT}),
                 (${catalogRequest}, ${place.zone}, 'added', ${AT})`;
        await tx`
          INSERT INTO app.intent_dispatch (intent_id, routing, branch_id, revision, dispatched_at)
          VALUES (${catalogRequest}, 1, ${own.branch}, 1, ${AT}),
                 (${catalogRequest}, 1, ${sellers["seller.eligibility_lost"].branch}, 1, ${AT})`;
        await tx`INSERT INTO app.intent_photo (intent_id, upload_id, position, attached_at)
                 VALUES (${catalogRequest}, ${catalogPhoto}, 0, ${AT})`;
      }

      // Slice 5's reservations (`Requests["reservations"]`), as createReservation writes them
      // (db/migrations/0027): the request, the world's first branch's offer on it at version 1, the reservation
      // with that version's terms and the branch's pickup place, the reserve movement on the first branch's line
      // under a key of the buyer's, the purchase, the code's digest and sealed copy, and the request reserved
      // until the deadline. Each is made after the line's last movement (`plantStock`, within a day of AT), so
      // its instants are its own. No lapse job: reads need none (T1), and nothing here runs the worker.
      {
        const keys = pickupKeys(auth.pickupKey);
        // The first branch's staff who answer requests read its offers (listBranchOffers), each naming its
        // request; those who confirm pickups read its reservations (listBranchReservations); the buyer both.
        const answering: Role[] = ["staff.owner", "staff.manager", "seller.eligible_branch"];
        const confirming: Role[] = ["staff.owner", "cashier.branch"];
        const [later] = await tx<{ at: string }[]>`
          SELECT (pg_catalog.date_trunc('second', pg_catalog.clock_timestamp()) + interval '2 days')::text AS at`;
        const plans = [
          {
            which: "lapsed",
            intent: "lapsing",
            since: DAY_BEFORE,
            created: "2026-12-03T09:00:00Z",
            deadline: "2026-12-04T09:00:00Z",
          },
          { which: "held", intent: "holding", since: AT, created: "2026-12-03T10:00:00Z", deadline: later?.at ?? "" },
          {
            which: "counter",
            intent: "collecting",
            since: AT,
            created: "2026-12-03T11:00:00Z",
            deadline: later?.at ?? "",
          },
          { which: "handed", intent: "handing", since: AT, created: "2026-12-03T12:00:00Z", deadline: later?.at ?? "" },
        ] as const;
        for (const r of plans) {
          const label = `the owning buyer's ${r.which} reservation`;
          const intentId = ids[r.intent];
          const offerId = reservedOffers[r.which];
          const reservationId = reservations[r.which];
          const purchaseId = random("pur");
          // The branch that offered reads the request's id and reference in its ended lead, never more (FQ69).
          const reference = referenceSentinel(`${label}'s request's reference`, ["buyer.owner", ...answering]);
          const budget = amountSentinel(`${label}'s request's budget`, ["buyer.owner"]);
          const description = nameSentinel(`${label}'s request's description`, ["buyer.owner"]);
          // createSupportCase's row opens a case about the counter reservation (slice 8), whose reference,
          // id and amounts Studio's support and admin then read as its subject, in the case's own answers.
          const cased = r.which === "counter" ? { alsoTo: STUDIO_CASE_SUBJECTS } : {};
          const price = {
            ...priceSentinel(`${label}'s price`, ["buyer.owner", ...answering, ...confirming]),
            ...cased,
          };
          const note = nameSentinel(`${label}'s offer's note`, ["buyer.owner", ...answering]);
          const purchase = {
            ...referenceSentinel(`${label}'s purchase's reference`, ["buyer.owner", ...confirming]),
            ...cased,
          };
          const code = plantedCode();
          purchases[r.which] = { id: purchaseId, reference: purchase.reference, amount: price.amount };
          pickupCodes[r.which] = code;
          sentinels.push(
            shopSentinel(`${label}'s request's id`, [intentId], ["buyer.owner", ...answering]),
            reference,
            budget,
            description,
            price,
            note,
            purchase,
            shopSentinel(`${label}'s offer's id`, [offerId], ["buyer.owner", ...answering]),
            { ...shopSentinel(`${label}'s id`, [reservationId], ["buyer.owner", ...confirming]), ...cased },
            shopSentinel(`${label}'s purchase's id`, [purchaseId], ["buyer.owner", ...confirming]),
            // The code: its buyer's, in getPickupCode's answer alone, while it reads reserved (T13).
            {
              label: `${label}'s pickup code`,
              forms: [code],
              visibleTo: r.which === "lapsed" ? [] : ["buyer.owner"],
              onlyIn: ["getPickupCode"],
            },
          );
          await tx`
            INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description,
                                    version, expires_at, reserved_until, created_at, updated_at)
            VALUES (${intentId}, ${owner}, ${reference.reference}, 'reserved', 1, 1, ${budget.amount},
                    ${description.name}, 1, pg_catalog.clock_timestamp() + interval '7 days',
                    ${r.deadline}::timestamptz, ${r.since}, ${r.since})`;
          await tx`
            INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                             quantity, warranty, accepts_alternatives, created_at)
            VALUES (${intentId}, 1, ${catalog.variant}, ${version}, '[]'::jsonb, 'new', 1, 'preferred', false,
                    ${r.since})`;
          // Mes zones alone, where no branch is admitted, so the request reads as no lead once a hold lapses.
          await tx`
            INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at)
            VALUES (${intentId}, ${zone}, 'mes_zones', ${r.since}),
                   (${intentId}, ${ownZones.owner.open.id}, 'mes_zones', ${r.since})`;
          await tx`
            INSERT INTO app.intent_dispatch (intent_id, routing, branch_id, revision, dispatched_at)
            VALUES (${intentId}, 1, ${branch}, 1, ${r.since})`;
          await tx`
            INSERT INTO app.offer (id, intent_id, branch_id, registration_id, version, state, created_at, updated_at)
            VALUES (${offerId}, ${intentId}, ${branch}, ${registrations.first}, 1, 'sent', ${r.since}, ${r.since})`;
          await tx`
            INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at, variant_id,
                                           catalog_version, condition, alternative, quantity, unit_price_xof, fees,
                                           total_xof, valid_until, warranty_months, note, sent_by, sent_at,
                                           photo_count)
            SELECT ${offerId}, 1, i.id, 1, i.expires_at, ${catalog.variant}, ${version}, 'new', false, 1,
                   ${price.amount}, '[]'::jsonb, ${price.amount}, i.expires_at, 12, ${note.name},
                   ${staffUsers["seller.eligible_branch"]}, ${r.since}, 0
            FROM app.intent i WHERE i.id = ${intentId}`;
          await tx`
            INSERT INTO app.reservation (id, user_id, intent_id, offer_id, offer_version, branch_id, registration_id,
                                         variant_id, catalog_version, condition, alternative, quantity, unit_price_xof,
                                         fees, total_xof, deadline, pickup_address, pickup_landmark, pickup_hours,
                                         state, on_hold, version, created_at, updated_at)
            SELECT ${reservationId}, ${owner}, ${intentId}, ${offerId}, 1, b.id, ${registrations.first},
                   ${catalog.variant}, ${version}, 'new', false, 1, ${price.amount}, '[]'::jsonb, ${price.amount},
                   ${r.deadline}::timestamptz, b.address, b.landmark, b.hours, 'reserved', false, 1, ${r.created},
                   ${r.created}
            FROM app.branch b WHERE b.id = ${branch}`;
          const [line] = await tx<{ on_hand: number; free: number; reserved: number; version: number }[]>`
            SELECT on_hand, free, reserved, version FROM app.branch_stock
            WHERE branch_id = ${branch} AND variant_id = ${catalog.variant} AND condition = 'new'
            FOR UPDATE`;
          if (!line) throw new Error("privacy: the first branch's line wasn't made");
          await tx`
            INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                        reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                        pooled_after, version_after, note, source, recorder_id, grant_id,
                                        reservation_id, idempotency_key, request_id, recorded_at)
            VALUES (${random("smv")}, ${branch}, ${catalog.variant}, 'new', 'reserve', 0, -1, 1, 0, ${line.on_hand},
                    ${line.free - 1}, ${line.reserved + 1}, 0, ${line.version + 1}, NULL, 'reservation', ${owner}, NULL,
                    ${reservationId}, ${randomUUID()}, ${`req_${letters(11)}`}, ${r.created})`;
          await tx`
            UPDATE app.branch_stock
            SET free = ${line.free - 1}, reserved = ${line.reserved + 1}, version = ${line.version + 1},
                updated_at = ${r.created}
            WHERE branch_id = ${branch} AND variant_id = ${catalog.variant} AND condition = 'new'`;
          await tx`
            INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
            VALUES (${purchaseId}, ${reservationId}, ${purchase.reference}, ${price.amount}, 'pending', ${r.created})`;
          await tx`
            INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at)
            VALUES (${random("pkc")}, ${reservationId}, ${pickupDigest(keys, reservationId, code)},
                    ${sealPickupCode(keys, reservationId, code)}, ${owner}, ${`req_${letters(11)}`}, ${r.created})`;
        }

        // The published storefront's reviews (slice 7; W03, B31; spec §20; FQ44): two purchases of the owning
        // buyer's at the requests place's branch, whose merchant is approved, each handed over by its owner and
        // reviewed, with the rows redeemPurchase and createReview write that the reads and the database's
        // checks need (not the pickup attempt, the outbox events or the lapse job, which no read here shows;
        // the request's version moved once); the first answered by the branch, the second hidden by Studio. Two units received first, so the line keeps its five free for the matrix's offers.
        // Their ids, references and prices are the buyer's (its purchases and requests) and, for the request
        // and its offer, the branch's clerk's (its ended lead and its offers, FQ69); the visible review's and
        // the response's texts the buyer's and, in a storefront's reviews alone, everyone's; the hidden
        // review's text its buyer's alone. The branch's owner reported each (reportReview): the visible one's
        // report open, the hidden one's decided by Studio's hiding (slice 8's part 3; db/migrations/0034); each
        // review's id and text, the response, the reports' ids and notes and Studio's reason Studio's support
        // and admin's too, in S04's reported reviews alone.
        {
          const keeper = { user: staffUsers[own.clerk], grant: own.grants.clerk, branch: own.branch };
          await record(tx, keeper, catalog.variant, "received", 2, null, AT);
          const ownAnswering: Role[] = ["seller.eligible_branch"];
          for (const which of ["visible", "hidden"] as const) {
            const label = `the published storefront's ${which} review's purchase`;
            const [intentId, offerId, reservationId, purchaseId, reviewId] = [
              random("int"),
              which === "visible" ? soldOffer : random("off"),
              random("rsv"),
              random("pur"),
              storefrontReviews[which],
            ];
            const reference = referenceSentinel(`${label}'s request's reference`, ["buyer.owner", ...ownAnswering]);
            const budget = amountSentinel(`${label}'s request's budget`, ["buyer.owner"]);
            const description = nameSentinel(`${label}'s request's description`, ["buyer.owner"]);
            const price = priceSentinel(`${label}'s price`, ["buyer.owner", ...ownAnswering]);
            const purchase = referenceSentinel(`${label}'s purchase's reference`, ["buyer.owner"]);
            const text = {
              ...nameSentinel(`${label}'s review's text`, ["buyer.owner"]),
              alsoTo: which === "visible" ? [REVIEWS_IN_PUBLIC, STUDIO_MODERATION] : STUDIO_MODERATION,
            };
            const report = { id: reports.reviews[which === "visible" ? "open" : "decided"] };
            const reportNote = {
              ...nameSentinel(`what the branch's owner wrote reporting ${label}'s review`, []),
              alsoTo: STUDIO_MODERATION,
            };
            sentinels.push(
              shopSentinel(`${label}'s request's id`, [intentId], ["buyer.owner", ...ownAnswering]),
              shopSentinel(`${label}'s offer's id`, [offerId], ["buyer.owner", ...ownAnswering]),
              shopSentinel(`${label}'s reservation's id`, [reservationId], ["buyer.owner"]),
              shopSentinel(`${label}'s id`, [purchaseId], ["buyer.owner"]),
              reference,
              budget,
              description,
              price,
              purchase,
              text,
              // Its id is its buyer's and, a visible one's, in a storefront's reviews alone everyone's.
              {
                ...shopSentinel(`${label}'s review's id`, [reviewId], ["buyer.owner"]),
                alsoTo: which === "visible" ? [REVIEWS_IN_PUBLIC, STUDIO_MODERATION] : STUDIO_MODERATION,
              },
              reportNote,
              { ...shopSentinel(`the report of ${label}'s review's id`, [report.id], []), alsoTo: STUDIO_MODERATION },
            );
            // Each purchase on a day of its own, so the line's movements follow one another.
            const day = which === "visible" ? "2026-12-03" : "2026-12-04";
            const [created, handedAt, reviewedAt] = [`${day}T13:00:00Z`, `${day}T14:00:00Z`, `${day}T15:00:00Z`];
            await tx`
              INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description,
                                      version, expires_at, reserved_until, created_at, updated_at)
              VALUES (${intentId}, ${owner}, ${reference.reference}, 'reserved', 1, 1, ${budget.amount},
                      ${description.name}, 1, pg_catalog.clock_timestamp() + interval '7 days',
                      ${later?.at ?? ""}::timestamptz, ${AT}, ${created})`;
            await tx`
              INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                               quantity, warranty, accepts_alternatives, created_at)
              VALUES (${intentId}, 1, ${catalog.variant}, ${version}, '[]'::jsonb, 'new', 1, 'preferred', false, ${AT})`;
            await tx`
              INSERT INTO app.intent_zone (intent_id, zone_id, source, added_at)
              VALUES (${intentId}, ${zone}, 'mes_zones', ${AT}),
                     (${intentId}, ${ownZones.owner.open.id}, 'mes_zones', ${AT}),
                     (${intentId}, ${place.zone}, 'added', ${AT})`;
            await tx`
              INSERT INTO app.intent_dispatch (intent_id, routing, branch_id, revision, dispatched_at)
              VALUES (${intentId}, 1, ${own.branch}, 1, ${AT})`;
            await tx`
              INSERT INTO app.offer (id, intent_id, branch_id, registration_id, version, state, created_at, updated_at)
              VALUES (${offerId}, ${intentId}, ${own.branch}, ${own.registration}, 1, 'sent', ${AT}, ${AT})`;
            await tx`
              INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at,
                                             variant_id, catalog_version, condition, alternative, quantity,
                                             unit_price_xof, fees, total_xof, valid_until, warranty_months, note,
                                             sent_by, sent_at, photo_count)
              SELECT ${offerId}, 1, i.id, 1, i.expires_at, ${catalog.variant}, ${version}, 'new', false, 1,
                     ${price.amount}, '[]'::jsonb, ${price.amount}, i.expires_at, 12, NULL,
                     ${staffUsers[own.clerk]}, ${AT}, 0
              FROM app.intent i WHERE i.id = ${intentId}`;
            await tx`
              INSERT INTO app.reservation (id, user_id, intent_id, offer_id, offer_version, branch_id, registration_id,
                                           variant_id, catalog_version, condition, alternative, quantity,
                                           unit_price_xof, fees, total_xof, deadline, pickup_address,
                                           pickup_landmark, pickup_hours, state, on_hold, version, created_at,
                                           updated_at, ended_at)
              SELECT ${reservationId}, ${owner}, ${intentId}, ${offerId}, 1, b.id, ${own.registration},
                     ${catalog.variant}, ${version}, 'new', false, 1, ${price.amount}, '[]'::jsonb, ${price.amount},
                     ${later?.at ?? ""}::timestamptz, b.address, b.landmark, b.hours, 'reserved', false, 1,
                     ${created}, ${created}, NULL
              FROM app.branch b WHERE b.id = ${own.branch}`;
            const code = plantedCode();
            await tx`
              INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
              VALUES (${purchaseId}, ${reservationId}, ${purchase.reference}, ${price.amount}, 'pending', ${created})`;
            await tx`
              INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at)
              VALUES (${random("pkc")}, ${reservationId}, ${pickupDigest(keys, reservationId, code)},
                      ${sealPickupCode(keys, reservationId, code)}, ${owner}, ${`req_${letters(11)}`}, ${created})`;
            for (const reason of ["reserve", "handover"] as const) {
              if (reason === "handover") {
                // The handover, as redeemPurchase writes it: the reservation collected, its code voided, its
                // request fulfilled, then the movement and the redemption.
                await tx`
                  UPDATE app.reservation SET state = 'collected', version = 2, updated_at = ${handedAt},
                                             ended_at = ${handedAt}
                  WHERE id = ${reservationId}`;
                await tx`UPDATE app.pickup_credential SET voided_at = ${handedAt} WHERE reservation_id = ${reservationId}`;
                await tx`
                  UPDATE app.intent SET state = 'fulfilled', reserved_until = NULL, version = 2, updated_at = ${handedAt}
                  WHERE id = ${intentId}`;
              }
              const [line] = await tx<{ on_hand: number; free: number; reserved: number; version: number }[]>`
                SELECT on_hand, free, reserved, version FROM app.branch_stock
                WHERE branch_id = ${own.branch} AND variant_id = ${catalog.variant} AND condition = 'new'
                FOR UPDATE`;
              if (!line) throw new Error("privacy: the requests place's line wasn't made");
              const delta =
                reason === "reserve" ? { onHand: 0, free: -1, reserved: 1 } : { onHand: -1, free: 0, reserved: -1 };
              const after = {
                onHand: line.on_hand + delta.onHand,
                free: line.free + delta.free,
                reserved: line.reserved + delta.reserved,
                version: line.version + 1,
              };
              const by =
                reason === "reserve"
                  ? { source: "reservation", recorder: owner, grant: null, at: created }
                  : { source: "branch", recorder: own.owner, grant: own.grants.owner, at: handedAt };
              await tx`
                INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                            reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                            pooled_after, version_after, note, source, recorder_id, grant_id,
                                            reservation_id, idempotency_key, request_id, recorded_at)
                VALUES (${random("smv")}, ${own.branch}, ${catalog.variant}, 'new', ${reason}, ${delta.onHand},
                        ${delta.free}, ${delta.reserved}, 0, ${after.onHand}, ${after.free}, ${after.reserved}, 0,
                        ${after.version}, NULL, ${by.source}, ${by.recorder}, ${by.grant}, ${reservationId},
                        ${randomUUID()}, ${`req_${letters(11)}`}, ${by.at})`;
              await tx`
                UPDATE app.branch_stock
                SET on_hand = ${after.onHand}, free = ${after.free}, reserved = ${after.reserved},
                    version = ${after.version}, updated_at = ${by.at}
                WHERE branch_id = ${own.branch} AND variant_id = ${catalog.variant} AND condition = 'new'`;
            }
            await tx`
              INSERT INTO app.redemption (id, purchase_id, reservation_id, branch_id, branch_name, zone_id, zone_name,
                                          grant_id, role, paid_at_counter_xof, paid_online_xof, outstanding_xof,
                                          counter_receipt_reference, request_id, handed_over_at)
              SELECT ${random("rdm")}, ${purchaseId}, ${reservationId}, b.id, b.name, z.id, z.name,
                     ${own.grants.owner}, 'owner', ${price.amount}, 0, 0, 'Reçu 0001', ${`req_${letters(11)}`},
                     ${handedAt}
              FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${own.branch}`;
            await tx`
              INSERT INTO app.review (id, purchase_id, branch_id, user_id, price_compliance, accuracy, availability,
                                      service, collection, text, purchase_month, created_at)
              SELECT ${reviewId}, ${purchaseId}, ${own.branch}, ${owner}, 4, 5, 3, 4, 5, ${text.name},
                     pg_catalog.to_char(pg_catalog.timezone(l.time_zone, d.handed_over_at), 'YYYY-MM'), ${reviewedAt}
              FROM app.redemption d JOIN app.branch b ON b.id = d.branch_id JOIN app.locality l ON l.id = b.locality_id
              WHERE d.purchase_id = ${purchaseId}`;
            if (which === "visible") {
              const response = {
                ...nameSentinel(`${label}'s review's response`, ["buyer.owner"]),
                alsoTo: [REVIEWS_IN_PUBLIC, STUDIO_MODERATION],
              };
              sentinels.push(response);
              await tx`
                INSERT INTO app.review_response (id, review_id, branch_id, user_id, grant_id, text, created_at)
                VALUES (${random("rsp")}, ${reviewId}, ${own.branch}, ${own.owner}, ${own.grants.owner},
                        ${response.name}, ${`${day}T16:00:00Z`})`;
            }
            await tx`
              INSERT INTO app.review_report (id, review_id, branch_id, user_id, grant_id, reason, note, created_at)
              VALUES (${report.id}, ${reviewId}, ${own.branch}, ${own.owner}, ${own.grants.owner}, 'abusive',
                      ${reportNote.name}, ${`${day}T16:30:00Z`})`;
            if (which === "hidden") {
              // Studio's admin hid it on that report (decideStudioReviewReport): the review hidden and the report
              // decided at one instant, with one reason.
              const reason = {
                ...nameSentinel(`${label}'s review's reason for hiding`, []),
                alsoTo: STUDIO_MODERATION,
              };
              sentinels.push(reason);
              await tx`
                UPDATE app.review SET hidden_at = ${`${day}T17:00:00Z`}, hidden_reason = ${reason.name}
                WHERE id = ${reviewId}`;
              await tx`
                UPDATE app.review_report
                SET decided_at = ${`${day}T17:00:00Z`}, outcome = 'hidden', decision_reason = ${reason.name},
                    decided_by = ${studioUsers["studio.admin"]}
                WHERE id = ${report.id}`;
            }
          }
        }
      }
    });
    return {
      zone: place.zone,
      locality: place.locality,
      branch: own.branch,
      rival: rival.branch,
      version,
      photo,
      foreignPhoto,
      pendingPhoto,
      rejectedPhoto,
      intents: ids,
      catalog: catalogRequest,
      sellers: Object.fromEntries(CATALOG_SELLERS.map((role) => [role, sellers[role].branch])) as Record<
        CatalogSeller,
        string
      >,
      sellerRegistrations: Object.fromEntries(
        CATALOG_SELLERS.map((role) => [role, sellers[role].registration]),
      ) as Record<CatalogSeller, string>,
      offerShops: {
        place: shopIds(own),
        rival: shopIds(rival),
        "seller.stock_unknown": shopIds(unknown),
        "seller.offer_holder_lost_eligibility": shopIds(holder),
      },
      offers,
      offerPhoto,
      threads,
      messages,
      reservations,
      reservedOffers,
      soldOffer,
      purchases,
      pickupCodes,
      storefront: { publicId: own.publicId, closedPublicId: ownClosed.publicId, reviews: storefrontReviews },
      reports,
      flagged,
    };
  }

  /**
   * Sets the platform's `key` to `enabled` as Studio's commands do (0013, 0036): a preview and its change,
   * one version up, at the database's clock, under a lock of the worlds' own so two parts planting side by
   * side take turns. Answers whether it changed anything: only the world that switched it on switches it
   * off, once every part has played (`GATE`). One row for the whole database.
   */
  async function platformSwitch(
    tx: TransactionSql,
    key: "ai_request_guidance" | "ai_merchant_guidance" | "ai_price_guidance" | "ai_embeddings" | "ai_voice",
    enabled: boolean,
  ): Promise<boolean> {
    await tx`SELECT pg_catalog.pg_advisory_xact_lock(4026002)`;
    const [row] = await tx<{ id: string; version: number; enabled: boolean }[]>`
      SELECT id, version, enabled FROM app.feature_switch WHERE key = ${key} AND scope = 'platform'`;
    if ((row?.enabled ?? false) === enabled) return false;
    const switcher = random("usr");
    const previewId = random("fsp");
    const switchId = row?.id ?? random("fsw");
    const version = (row?.version ?? 0) + 1;
    // One instant for the preview, the change and the switch: the history's check compares them exactly.
    const [clock] = await tx<{ at: string }[]>`SELECT pg_catalog.clock_timestamp()::text AS at`;
    const at = clock?.at ?? "";
    await tx`
      INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                              impact_branches, impact_buyers, impact_open_requests, created_at,
                                              expires_at)
      VALUES (${previewId}, ${switcher}, ${key}, 'platform', 'platform', ${enabled}, ${version - 1},
              0, 0, 0, ${at}::timestamptz, ${at}::timestamptz + interval '10 minutes')`;
    await tx`
      INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, enabled,
                                             reason, operator_id, impact_branches, impact_buyers,
                                             impact_open_requests, version, effective_at)
      VALUES (${random("fsc")}, ${previewId}, ${switchId}, ${key}, 'platform', 'platform', 'Mon Bro',
              ${enabled}, 'Essai du guidage', ${switcher}, 0, 0, 0, ${version}, ${at}::timestamptz)`;
    if (row === undefined) {
      await tx`
        INSERT INTO app.feature_switch (id, key, scope, scope_id, enabled, version, created_at, changed_at)
        VALUES (${switchId}, ${key}, 'platform', 'platform', ${enabled}, 1, ${at}::timestamptz,
                ${at}::timestamptz)`;
    } else {
      await tx`
        UPDATE app.feature_switch SET enabled = ${enabled}, version = ${version}, changed_at = ${at}::timestamptz
        WHERE id = ${switchId}`;
    }
    return true;
  }

  /** The buyers' guidance sessions (`Guidance`), as createIntentGuidance writes one (db/migrations/0038). */
  async function plantGuidance(): Promise<Guidance> {
    const ids: Record<keyof Guidance, string> = {
      read: random("aig"),
      answering: random("aig"),
      replayed: random("aig"),
      discarding: random("aig"),
      discardReplay: random("aig"),
      discarded: random("aig"),
      expired: random("aig"),
      completed: random("aig"),
      other: random("aig"),
      otherAnswering: random("aig"),
      otherDiscarding: random("aig"),
      publishing: random("aig"),
      messaging: random("aig"),
      messageReplay: random("aig"),
      otherMessaging: random("aig"),
    };
    const ofOther: readonly (keyof Guidance)[] = [
      "other",
      "otherAnswering",
      "otherDiscarding",
      "publishing",
      "otherMessaging",
    ];
    await sql.begin(async (tx) => {
      const [entry] = await tx<{ category_id: string }[]>`
        SELECT category_id FROM app.catalog_entry WHERE id = ${catalog.variant}`;
      if (entry === undefined) throw new Error("privacy: the catalog's variant isn't there");
      const explicit = { source: "explicit", confirmation_required: false };
      for (const which of Object.keys(ids) as (keyof Guidance)[]) {
        const role: Role = ofOther.includes(which) ? "buyer.other" : "buyer.owner";
        const label = `the ${role === "buyer.owner" ? "owning" : "other"} buyer's guidance session (${which})`;
        const budget = amountSentinel(`${label}'s budget`, [role]);
        sentinels.push(shopSentinel(`${label}'s id`, [ids[which]], [role]), budget);
        const terms = {
          category: { id: entry.category_id, ...explicit },
          product: { entry_id: catalog.variant, version: requests.version, ...explicit },
          requirements: [],
          unknown_keys: [],
          quantity: { value: 1, source: "default", confirmation_required: false },
          max_total_xof: { value: budget.amount, ...explicit },
        };
        const status =
          which === "discarded" ? "discarded" : which === "completed" ? "completed" : "awaiting_clarification";
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() - ${which === "expired" ? tx`interval '2 days'` : tx`interval '0'`}
                            AS at)
          INSERT INTO app.ai_session (id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids,
                                      messages_left, prompt_version, response_version, intent_id, created_at,
                                      updated_at, expires_at)
          SELECT ${ids[which]}, ${role === "buyer.owner" ? owner : other}, 'individual_search', ${status}, 1,
                 ${tx.json(terms)}, ${tx.json({ component: "choose_value", question: "choose_condition", skippable: false })},
                 ${tx.json([{ entry_id: catalog.variant, registrations: 1 }])}, '{}'::text[], 30, 1, 1,
                 ${which === "completed" ? requests.intents.closed : null}, t.at, t.at, t.at + interval '24 hours'
          FROM t`;
      }
    });
    return ids;
  }

  /**
   * Both buyers' consents to cloud transcription, for the disclosure in force, and the recordings of
   * `Voice`, each id for its buyer alone, its file in the fake Storage where its state has one.
   */
  async function plantVoice(): Promise<Voice> {
    const ids: Record<keyof Voice, string> = {
      ready: random("rec"),
      replay: random("rec"),
      unsent: random("rec"),
      long: random("rec"),
      unclear: random("rec"),
      transcribed: random("rec"),
      elsewhere: random("rec"),
      expired: random("rec"),
      discarded: random("rec"),
      other: random("rec"),
    };
    const sessionOf: Record<keyof Voice, keyof Guidance> = {
      ready: "read",
      replay: "read",
      unsent: "read",
      long: "read",
      unclear: "read",
      transcribed: "read",
      elsewhere: "answering",
      expired: "expired",
      discarded: "discarded",
      other: "other",
    };
    const files: Partial<Record<keyof Voice, Uint8Array>> = {
      ready: plainM4a({ ms: 3000 }),
      replay: plainM4a({ ms: 3000 }),
      long: plainM4a({ movieMs: 3000, trackMs: 31_000 }),
      unclear: plainM4a({ ms: 500 }),
      elsewhere: plainM4a({ ms: 3000 }),
      expired: plainM4a({ ms: 3000 }),
      discarded: plainM4a({ ms: 3000 }),
      other: plainM4a({ ms: 3000 }),
    };
    // A transcript is its buyer's alone, read in the transcription's answer and nowhere else, never logged
    // nor sent to a model (T13, T68, T70): the one kept, and the one the fake speech model hears, the same
    // words for each buyer's own recording (the other buyer's transcribes its own too).
    const said = nameSentinel("the transcribed recording's transcript", ["buyer.owner"]);
    const transcript = `Un frigo ${said.name}`;
    sentinels.push(
      { ...said, onlyIn: ["transcribeIntentGuidanceRecording"] },
      {
        // The shops' clerks transcribe their own Mes produits recordings, there alone (`plantShopGuidance`).
        label: "the fake speech model's transcript",
        forms: [FAKE_TRANSCRIPT],
        visibleTo: ["buyer.owner", "buyer.other"],
        onlyIn: ["transcribeIntentGuidanceRecording", "transcribeDailyPriceGuidanceRecording"],
        alsoTo: {
          roles: ["seller.eligible_branch", "seller.competing_branch"],
          onlyIn: ["transcribeProductSelectionRecording"],
        },
      },
    );
    await sql.begin(async (tx) => {
      for (const user of [owner, other]) {
        await tx`
          INSERT INTO app.voice_consent (user_id, given_version, given_at, withdrawn_at, updated_at)
          VALUES (${user}, 1, pg_catalog.clock_timestamp(), NULL, pg_catalog.clock_timestamp())`;
      }
      for (const which of Object.keys(ids) as (keyof Voice)[]) {
        const role: Role = which === "other" ? "buyer.other" : "buyer.owner";
        sentinels.push(shopSentinel(`the ${which} recording's id`, [ids[which]], [role]));
        const done = which === "transcribed";
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() AS at)
          INSERT INTO app.voice_recording (id, user_id, session_id, content_type, byte_size, duration_ms, state,
                                           audio_ms, transcribe_key, transcribe_sha256, transcript, url_expires_at,
                                           created_at, updated_at, ended_at, removed_at)
          SELECT ${ids[which]}, ${role === "buyer.owner" ? owner : other}, ${guidance[sessionOf[which]]},
                 'audio/mp4', ${files[which]?.length ?? 1000}, 3000, ${done ? "transcribed" : "pending"},
                 ${done ? 3000 : null}, ${done ? randomUUID() : null}, ${done ? Buffer.alloc(32, 7) : null},
                 ${done ? transcript : null}, t.at + interval '118 minutes', t.at, t.at,
                 ${done ? tx`t.at` : null}, ${done ? tx`t.at` : null}
          FROM t`;
      }
    });
    for (const which of Object.keys(files) as (keyof Voice)[]) {
      const bytes = files[which];
      if (bytes === undefined) continue;
      storage.objects.set(`${PRIVATE_BUCKET.id}/${recordingPath(ids[which])}`, {
        bytes,
        contentType: "audio/mp4",
        cacheControl: "no-store",
      });
    }
    return ids;
  }

  /**
   * Mes produits' search sessions (`ShopGuidance`), as createProductSelectionGuidance writes one
   * (db/migrations/0042), and their recordings (`ShopVoice`), as createProductSelectionRecording does, each
   * file in the fake Storage where its state has one; both clerks' consents to cloud transcription given.
   */
  async function plantShopGuidance(): Promise<{ sessions: ShopGuidance; recordings: ShopVoice }> {
    const ids: Record<keyof ShopGuidance, string> = {
      read: random("aig"),
      answering: random("aig"),
      replayed: random("aig"),
      messaging: random("aig"),
      messageReplay: random("aig"),
      discarding: random("aig"),
      discardReplay: random("aig"),
      discarded: random("aig"),
      expired: random("aig"),
      competitor: random("aig"),
      competitorAnswering: random("aig"),
      competitorMessaging: random("aig"),
      competitorDiscarding: random("aig"),
    };
    const recordings: Record<keyof ShopVoice, string> = {
      ready: random("rec"),
      replay: random("rec"),
      unsent: random("rec"),
      transcribed: random("rec"),
      elsewhere: random("rec"),
      competitor: random("rec"),
    };
    const sessionOf: Record<keyof ShopVoice, keyof ShopGuidance> = {
      ready: "read",
      replay: "read",
      unsent: "read",
      transcribed: "read",
      elsewhere: "answering",
      competitor: "competitor",
    };
    const files: Partial<Record<keyof ShopVoice, Uint8Array>> = {
      ready: plainM4a({ ms: 3000 }),
      replay: plainM4a({ ms: 3000 }),
      elsewhere: plainM4a({ ms: 3000 }),
      competitor: plainM4a({ ms: 3000 }),
    };
    // The transcript kept: the clerk's alone, in its transcription's answer and nowhere else (T13, T68, T70).
    const kept = nameSentinel("the clerk's transcribed Mes produits recording's transcript", [
      "seller.eligible_branch",
    ]);
    sentinels.push({ ...kept, onlyIn: ["transcribeProductSelectionRecording"] });
    const theirs = (which: keyof ShopGuidance | keyof ShopVoice): boolean => which.startsWith("competitor");
    const makerOf = (
      which: keyof ShopGuidance | keyof ShopVoice,
    ): "seller.eligible_branch" | "seller.competing_branch" =>
      theirs(which) ? "seller.competing_branch" : "seller.eligible_branch";
    await sql.begin(async (tx) => {
      const [entry] = await tx<{ category_id: string }[]>`
        SELECT category_id FROM app.catalog_entry WHERE id = ${catalog.variant}`;
      if (entry === undefined) throw new Error("privacy: the catalog's variant isn't there");
      for (const which of Object.keys(ids) as (keyof ShopGuidance)[]) {
        const role = makerOf(which);
        sentinels.push(shopSentinel(`${role}'s Mes produits session (${which})'s id`, [ids[which]], [role]));
        const terms = {
          category: { id: entry.category_id, source: "explicit", confirmation_required: false },
          attributes: [],
          unknown_keys: [],
        };
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() - ${which === "expired" ? tx`interval '2 days'` : tx`interval '0'`}
                            AS at)
          INSERT INTO app.ai_session (id, user_id, mode, branch_id, status, version, terms, step, candidates,
                                      extra_zone_ids, messages_left, prompt_version, response_version, created_at,
                                      updated_at, expires_at)
          SELECT ${ids[which]}, ${staffUsers[role]}, 'merchant_product_selection',
                 ${theirs(which) ? competitorBranch : branch},
                 ${which === "discarded" ? "discarded" : "awaiting_clarification"}, 1, ${tx.json(terms)},
                 ${tx.json({ component: "choose_value", question: "choose_condition", skippable: true })},
                 ${tx.json([{ entry_id: catalog.variant }])}, '{}'::text[], 30, 1, 1, t.at, t.at,
                 t.at + interval '24 hours'
          FROM t`;
      }
      for (const role of ["seller.eligible_branch", "seller.competing_branch"] as const) {
        await tx`
          INSERT INTO app.voice_consent (user_id, given_version, given_at, withdrawn_at, updated_at)
          VALUES (${staffUsers[role]}, 1, pg_catalog.clock_timestamp(), NULL, pg_catalog.clock_timestamp())`;
      }
      for (const which of Object.keys(recordings) as (keyof ShopVoice)[]) {
        const role = makerOf(which);
        sentinels.push(shopSentinel(`${role}'s Mes produits recording (${which})'s id`, [recordings[which]], [role]));
        const done = which === "transcribed";
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() AS at)
          INSERT INTO app.voice_recording (id, user_id, session_id, content_type, byte_size, duration_ms, state,
                                           audio_ms, transcribe_key, transcribe_sha256, transcript, url_expires_at,
                                           created_at, updated_at, ended_at, removed_at)
          SELECT ${recordings[which]}, ${staffUsers[role]}, ${ids[sessionOf[which]]}, 'audio/mp4',
                 ${files[which]?.length ?? 1000}, 3000, ${done ? "transcribed" : "pending"}, ${done ? 3000 : null},
                 ${done ? randomUUID() : null}, ${done ? Buffer.alloc(32, 7) : null},
                 ${done ? `Une télé ${kept.name}` : null}, t.at + interval '118 minutes', t.at, t.at,
                 ${done ? tx`t.at` : null}, ${done ? tx`t.at` : null}
          FROM t`;
      }
    });
    for (const which of Object.keys(files) as (keyof ShopVoice)[]) {
      const bytes = files[which];
      if (bytes === undefined) continue;
      storage.objects.set(`${PRIVATE_BUCKET.id}/${recordingPath(recordings[which])}`, {
        bytes,
        contentType: "audio/mp4",
        cacheControl: "no-store",
      });
    }
    return { sessions: ids, recordings };
  }

  /**
   * The buyers' searches in Le Prix du Jour (`PriceGuidance`), as createDailyPriceGuidance and one message write them
   * (db/migrations/0057), and their recordings (`PriceVoice`), each file in the fake Storage where its state has one.
   */
  async function plantPriceGuidance(
    counted: string,
    word: string,
  ): Promise<{ readonly sessions: PriceGuidance; readonly recordings: PriceVoice }> {
    const ids: Record<keyof PriceGuidance, string> = {
      read: random("aig"),
      answering: random("aig"),
      replayed: random("aig"),
      messaging: random("aig"),
      messageReplay: random("aig"),
      discarding: random("aig"),
      discardReplay: random("aig"),
      discarded: random("aig"),
      expired: random("aig"),
      other: random("aig"),
      otherAnswering: random("aig"),
      otherMessaging: random("aig"),
      otherDiscarding: random("aig"),
    };
    const recordings: Record<keyof PriceVoice, string> = {
      ready: random("rec"),
      replay: random("rec"),
      unsent: random("rec"),
      elsewhere: random("rec"),
      other: random("rec"),
    };
    const sessionOf: Record<keyof PriceVoice, keyof PriceGuidance> = {
      ready: "read",
      replay: "read",
      unsent: "read",
      elsewhere: "answering",
      other: "other",
    };
    const theirs = (which: string): "buyer.owner" | "buyer.other" =>
      which.startsWith("other") ? "buyer.other" : "buyer.owner";
    const packs = [counted, catalog.variant];
    const file = plainM4a({ ms: 3000 });
    await sql.begin(async (tx) => {
      for (const which of Object.keys(ids) as (keyof PriceGuidance)[]) {
        const role = theirs(which);
        sentinels.push(shopSentinel(`${role}'s search in Le Prix du Jour (${which})'s id`, [ids[which]], [role]));
        const terms = {
          name: { value: word, source: "explicit", confirmation_required: false },
          attributes: [],
          unknown_keys: [],
          skipped: [],
        };
        const step = { component: "choose_product", question: "choose_product", entry_ids: packs, skippable: false };
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() - ${which === "expired" ? tx`interval '2 days'` : tx`interval '0'`}
                            AS at)
          INSERT INTO app.ai_session (id, user_id, mode, status, version, terms, step, candidates, extra_zone_ids,
                                      price_zone_ids, messages_left, prompt_version, response_version, created_at, updated_at,
                                      expires_at)
          SELECT ${ids[which]}, ${role === "buyer.owner" ? owner : other}, 'daily_price_search',
                 ${which === "discarded" ? "discarded" : "ready_for_review"}, 1, ${tx.json(terms)}, ${tx.json(step)},
                 ${tx.json(packs.map((id) => ({ entry_id: id })))}, '{}'::text[], ${[requests.zone, zone]}::text[], 30, 1, 1, t.at, t.at,
                 t.at + interval '24 hours'
          FROM t`;
      }
      for (const which of Object.keys(recordings) as (keyof PriceVoice)[]) {
        const role = theirs(which);
        sentinels.push(shopSentinel(`${role}'s Prix du Jour recording (${which})'s id`, [recordings[which]], [role]));
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() AS at)
          INSERT INTO app.voice_recording (id, user_id, session_id, content_type, byte_size, duration_ms, state,
                                           url_expires_at, created_at, updated_at)
          SELECT ${recordings[which]}, ${role === "buyer.owner" ? owner : other}, ${ids[sessionOf[which]]}, 'audio/mp4',
                 ${file.length}, 3000, 'pending', t.at + interval '118 minutes', t.at, t.at
          FROM t`;
      }
    });
    for (const which of ["ready", "replay", "elsewhere", "other"] as const) {
      storage.objects.set(`${PRIVATE_BUCKET.id}/${recordingPath(recordings[which])}`, {
        bytes: file,
        contentType: "audio/mp4",
        cacheControl: "no-store",
      });
    }
    return { sessions: ids, recordings };
  }

  /**
   * Private offers' guidance sessions (`OfferSessions`), as createOfferGuidance writes one (db/migrations/
   * 0042): each bound to its maker's branch and its lead at the revision it answers, asking the words next.
   */
  async function plantOfferSessions(): Promise<OfferSessions> {
    const where: Record<keyof OfferSessions, { shop: OfferShop; intent: keyof Requests["intents"]; revision?: 1 }> = {
      read: { shop: "place", intent: "read" },
      answering: { shop: "place", intent: "read" },
      replayed: { shop: "place", intent: "read" },
      messaging: { shop: "place", intent: "read" },
      messageReplay: { shop: "place", intent: "read" },
      discarding: { shop: "place", intent: "read" },
      discardReplay: { shop: "place", intent: "read" },
      discarded: { shop: "place", intent: "read" },
      expired: { shop: "place", intent: "read" },
      stale: { shop: "place", intent: "reconfirm", revision: 1 },
      unread: { shop: "place", intent: "closed" },
      ended: { shop: "seller.offer_holder_lost_eligibility", intent: "revised", revision: 1 },
      endedDiscarding: { shop: "seller.offer_holder_lost_eligibility", intent: "revised", revision: 1 },
      competitor: { shop: "rival", intent: "read" },
      competitorAnswering: { shop: "rival", intent: "read" },
      competitorMessaging: { shop: "rival", intent: "read" },
    };
    const makers: Record<OfferShop, PersonRole> = {
      place: "seller.eligible_branch",
      rival: "seller.competing_branch",
      "seller.stock_unknown": "seller.stock_unknown",
      "seller.offer_holder_lost_eligibility": "seller.offer_holder_lost_eligibility",
    };
    const ids = Object.fromEntries(Object.keys(where).map((which) => [which, random("aig")])) as Record<
      keyof OfferSessions,
      string
    >;
    // The place's clerk's draft price: theirs alone, in no other shop's answer or the buyer's (T8, T10).
    const drafted = priceSentinel("the place's clerk's offer guidance draft price", ["seller.eligible_branch"]);
    sentinels.push(drafted);
    await sql.begin(async (tx) => {
      for (const which of Object.keys(where) as (keyof OfferSessions)[]) {
        const { shop, intent, revision } = where[which];
        const role = makers[shop];
        const at = requests.offerShops[shop];
        sentinels.push(shopSentinel(`${role}'s offer guidance session (${which})'s id`, [ids[which]], [role]));
        const draft =
          which === "read"
            ? {
                registration_id: { value: at.registration, source: "explicit", confirmation_required: false },
                unit_price_xof: { value: drafted.amount, source: "explicit", confirmation_required: true, said: true },
              }
            : {};
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() - ${which === "expired" ? tx`interval '2 days'` : tx`interval '0'`}
                            AS at)
          INSERT INTO app.ai_session (id, user_id, mode, branch_id, lead_intent_id, lead_revision, status, version,
                                      terms, step, candidates, extra_zone_ids, messages_left, prompt_version,
                                      response_version, created_at, updated_at, expires_at)
          SELECT ${ids[which]}, ${at.clerk}, 'merchant_private_offer', ${at.branch},
                 ${requests.intents[intent]},
                 ${revision ?? tx`(SELECT revision FROM app.intent WHERE id = ${requests.intents[intent]})`},
                 ${which === "discarded" ? "discarded" : "awaiting_clarification"}, 1, ${tx.json(draft)},
                 ${tx.json({ component: "describe", question: "describe_offer", skippable: false })}, '[]'::jsonb,
                 '{}'::text[], 30, 1, 1, t.at, t.at, t.at + interval '24 hours'
          FROM t`;
      }
    });
    return ids;
  }

  /**
   * Sessions on a plan's terms (`PlanSessions`), as createCampaignGuidance and one message write them
   * (db/migrations/0099): the first branch's manager's, its owner's, and the competitor's owner's at their branch.
   */
  async function plantPlanSessions(): Promise<PlanSessions> {
    const names = [
      ...["read", "messaging", "messageReplay", "discarding", "discardReplay", "discarded", "expired"],
      ...["owner", "competitor"],
    ] as (keyof PlanSessions)[];
    const ids = Object.fromEntries(names.map((which) => [which, random("aig")])) as Record<keyof PlanSessions, string>;
    // What each said of a price is their own: no colleague's answer, no other shop's (T9, T10).
    const said = {
      manager: priceSentinel("the manager's price said for a plan", ["staff.manager"]),
      owner: priceSentinel("the owner's price said for a plan", ["staff.owner"]),
      competitor: priceSentinel("the competitor's price said for a plan", []),
    };
    sentinels.push(...Object.values(said));
    await sql.begin(async (tx) => {
      for (const which of names) {
        const whose = which === "owner" || which === "competitor" ? which : "manager";
        const maker = {
          manager: { user: staffUsers["staff.manager"], role: ["staff.manager"] },
          owner: { user: staffUsers["staff.owner"], role: ["staff.owner"] },
          competitor: { user: competitorOwner, role: [] },
        }[whose] as { user: string; role: Role[] };
        sentinels.push(
          shopSentinel(`the ${whose}'s session on a plan's terms (${which})'s id`, [ids[which]], maker.role),
        );
        const terms = { heard: { tiers: [{ from: 1, unit_xof: said[whose].amount }] }, unsure: ["places"] };
        await tx`
          WITH t AS (SELECT pg_catalog.clock_timestamp() - ${which === "expired" ? tx`interval '2 days'` : tx`interval '0'`}
                            AS at)
          INSERT INTO app.ai_session (id, user_id, mode, branch_id, status, version, terms, step, candidates,
                                      extra_zone_ids, messages_left, prompt_version, response_version, created_at,
                                      updated_at, expires_at)
          SELECT ${ids[which]}, ${maker.user}, 'merchant_offering_plan_creation',
                 ${whose === "competitor" ? competitorBranch : branch},
                 ${which === "discarded" ? "discarded" : "ready_for_review"}, 1, ${tx.json(terms)},
                 ${tx.json({ component: "confirm_values", question: "confirm_values", skippable: false })}, '[]'::jsonb,
                 '{}'::text[], 30, 1, 4, t.at, t.at, t.at + interval '24 hours'
          FROM t`;
      }
    });
    return ids;
  }

  /** A shop of `Requests["offerShops"]`, by its ids. */
  function shopIds(shop: { branch: string; registration: string; merchant: string; clerk: StaffWorldRole }) {
    return {
      branch: shop.branch,
      registration: shop.registration,
      merchant: shop.merchant,
      clerk: staffUsers[shop.clerk],
    };
  }

  /**
   * Buyers' suggestions (`Suggestions`), written as the commands write them (db/migrations/0021): each
   * made waiting at version 1, then moved one version up with its exchange, or decided by the world's
   * admin. Each id, name and text is for its buyer and Studio's admin alone; Studio's own note on a
   * request, for the admin alone.
   */
  async function plantSuggestions(): Promise<Suggestions> {
    const ids: Record<keyof Suggestions, string> = {
      review: random("csg"),
      resolve: random("csg"),
      request: random("csg"),
      refuse: random("csg"),
      asked: random("csg"),
      resolved: random("csg"),
      rejected: random("csg"),
      other: random("csg"),
      twin: random("csg"),
    };
    const OWNER: Role[] = ["buyer.owner", "studio.admin"];
    const OTHER: Role[] = ["buyer.other", "studio.admin"];
    const admin = studioUsers["studio.admin"];
    // The catalog's own product's name (`plantCatalog`), which anyone may read.
    const publicName = `Témoin ${catalog.word}`;
    await sql.begin(async (tx) => {
      const suggest = async (options: {
        which: keyof Suggestions;
        label: string;
        buyer: string;
        readers: readonly Role[];
        categorized: boolean;
        /** A public name: no sentinel. */
        name?: string;
        described?: boolean;
      }) => {
        const id = ids[options.which];
        sentinels.push(shopSentinel(`${options.label}'s id`, [id], options.readers));
        const name = options.name === undefined ? nameSentinel(`${options.label}'s name`, options.readers) : undefined;
        const brand = options.described ? nameSentinel(`${options.label}'s brand`, options.readers) : undefined;
        const details = options.described ? nameSentinel(`${options.label}'s details`, options.readers) : undefined;
        sentinels.push(...[name, brand, details].filter((s) => s !== undefined));
        const productName = options.name ?? name?.name ?? "";
        await tx`
          INSERT INTO app.catalog_suggestion (id, buyer_id, category_id, product_name, brand, details, feature,
                                              name_key, request_id, created_at, status, version)
          VALUES (${id}, ${options.buyer}, ${options.categorized ? category : null}, ${productName},
                  ${brand?.name ?? null}, ${details?.name ?? null}, ${options.described ? "daily_prices" : null},
                  ${fold(productName)}, ${`req_${letters(11)}`},
                  ${DAY_BEFORE}, 'submitted', 1)`;
        return id;
      };
      const mine = { buyer: owner, readers: OWNER, categorized: true };
      await suggest({ ...mine, which: "review", label: "the suggestion to read", described: true });
      await suggest({ ...mine, which: "resolve", label: "the suggestion to resolve" });
      await suggest({ ...mine, which: "request", label: "the suggestion to ask about" });
      await suggest({ ...mine, which: "refuse", label: "the suggestion rejected twice" });
      const asked = await suggest({ ...mine, which: "asked", label: "the suggestion waiting for an answer" });
      const message = nameSentinel("the suggestion waiting for an answer's request from Studio", OWNER);
      const own = nameSentinel("the suggestion waiting for an answer's request's note for Studio", ["studio.admin"]);
      sentinels.push(message, own);
      await tx`UPDATE app.catalog_suggestion SET status = 'needs_information', version = 2 WHERE id = ${asked}`;
      await tx`
        INSERT INTO app.catalog_suggestion_exchange (id, suggestion_id, suggestion_version, kind, message, reason,
                                                     author_id, request_id, at)
        VALUES (${random("csx")}, ${asked}, 2, 'request', ${message.name}, ${own.name}, ${admin},
                ${`req_${letters(11)}`}, ${AT})`;
      const resolved = await suggest({ ...mine, which: "resolved", label: "the resolved suggestion" });
      await tx`
        UPDATE app.catalog_suggestion
        SET status = 'resolved', entry_id = ${entries.family}, decided_by = ${admin}, decided_at = ${AT}, version = 2
        WHERE id = ${resolved}`;
      const rejected = await suggest({ ...mine, which: "rejected", label: "the rejected suggestion" });
      const reason = nameSentinel("the rejected suggestion's reason", OWNER);
      sentinels.push(reason);
      await tx`
        UPDATE app.catalog_suggestion
        SET status = 'rejected', reason = ${reason.name}, decided_by = ${admin}, decided_at = ${AT}, version = 2
        WHERE id = ${rejected}`;
      const theirs = { buyer: other, readers: OTHER };
      await suggest({ ...theirs, which: "other", label: "the other buyer's suggestion", categorized: false });
      await suggest({
        ...theirs,
        which: "twin",
        label: "the other buyer's suggestion of the catalog's product",
        categorized: true,
        name: publicName,
      });
    });
    return ids;
  }

  /**
   * Mes produits (M07): the active variant registered, new and available, at the first branch and at
   * the competitor's, written as registerBranchProducts writes it (db/migrations/0018), each at an
   * instant of its own (a registration shown at another branch is caught by its time).
   */
  async function plantRegistrations(): Promise<PlantedWorld["registrations"]> {
    const ids = { first: random("bpr"), competitor: random("bpr") };
    const places = [
      [ids.first, branch, "the first branch's registration", FIRST_BRANCH_STAFF],
      [ids.competitor, competitorBranch, "the competitor's registration", C_STAFF],
    ] as const;
    await sql.begin(async (tx) => {
      for (const [id, at, label, readers] of places) {
        const when = new Date(Date.parse(AT) + randomInt(1, 86_400_000)).toISOString();
        const studio = at === branch ? { alsoTo: SHOP_PRODUCTS } : {};
        sentinels.push(
          { ...shopSentinel(`${label}'s id`, [id], readers), ...studio },
          { ...shopSentinel(`${label}'s time`, [when], readers), ...studio },
        );
        await tx`
          INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                          registered_at, updated_at, version)
          VALUES (${id}, ${at}, ${catalog.variant}, 'new', 'active', 'available', ${when}, ${when}, ${when}, 1)`;
      }
      const by = staffUsers["staff.owner"];
      await plantDetails(tx, "own", { branch, registration: ids.first, by }, FIRST_BRANCH_STAFF);
      await plantDetails(tx, "unpublished", { branch, by }, FIRST_BRANCH_STAFF);
      sentinels.push(
        shopSentinel("the manager's recording not checked yet's id", [said.waiting], ["staff.manager"]),
        shopSentinel("the revoked manager's recording's id", [said.revoked], []),
      );
      await plantRecording(tx, said.waiting, branch, staffUsers["staff.manager"], false);
      await plantRecording(tx, said.revoked, branch, staffUsers["staff.revoked"]);
    });
    return ids;
  }

  /**
   * The shops' plans (`PlantedWorld["campaigns"]`), as publishBranchCampaign writes one, with their units, on the
   * database's clock; and « Plans d'offre » switched on in the world's locality, by an operator who isn't one of its.
   */
  async function plantCampaigns(): Promise<
    Omit<PlantedWorld["campaigns"], "places" | "strangersQuote" | "collected" | "unsupplied">
  > {
    const by = random("usr");
    const { target: pack } = await plantPair();
    const [granted] = await sql<{ id: string }[]>`
      SELECT id FROM app.staff_grant WHERE merchant_id = ${paid.merchant} AND user_id = ${staffUsers["staff.owner"]}`;
    if (granted === undefined) throw new Error("privacy: the shop that's paid has no owner");
    const [place] = await sql<{ landmark: string }[]>`SELECT landmark FROM app.branch WHERE id = ${paid.branch}`;
    const nearby = place?.landmark ?? "";
    const owner = { user: staffUsers["staff.owner"], grant: granted.id, branch: paid.branch };
    const ids = { first: random("pl"), competitor: random("pl"), shown: random("pl") };
    const registration = random("bpr");
    await sql.begin(async (tx) => {
      await nextVersion(tx, pack, { by, at: AT, imageId: images.approved });
      for (const key of ["offer_plans", "paid_joins"]) await switchedOn(tx, key, locality, by);
      await tx`
        INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                        registered_at, updated_at, version)
        VALUES (${registration}, ${paid.branch}, ${pack}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
      for (const [which, label, keeper, readers, pieces] of [
        ["first", "the first branch's plan", keepers.first, ["staff.owner", "staff.manager", "staff.finance"], 10],
        ["competitor", "the competitor's plan", keepers.competitor, [], 10],
        ["shown", "the plan of the shop that's paid", owner, ["staff.owner", "staff.finance"], 1_000],
      ] as const) {
        const shown = which === "shown";
        await record(tx, keeper, pack, "received", pieces, null, AT);
        const now = await clock.sample(tx);
        const at = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
        // `shown` answers a Plan d'achat, whose page in Studio has its line: its id and what it costs at most, now.
        const inPublic = <T extends Sentinel>(one: T, inLine = false): T => ({
          ...one,
          alsoTo: shown ? [PLANS_IN_PUBLIC, PLANS_IN_S06, ...(inLine ? [ANSWER_IN_S05] : [])] : PLANS_IN_S06,
        });
        const prices = [
          inPublic(priceSentinel(`${label}'s first price`, readers)),
          inPublic(priceSentinel(`${label}'s next`, readers)),
        ];
        prices.sort((a, b) => b.amount - a.amount);
        const deposit = drawnBeside(
          () => inPublic(priceSentinel(`${label}'s deposit`, readers)),
          (amount) => amount,
        );
        const [high, low] = prices as [Sentinel & { amount: number }, Sentinel & { amount: number }];
        // One a shop typed before the 31st of December, kept in its row and said to nobody (ADR-107).
        const starting = priceSentinel(`${label}'s starting price`, [], true);
        const upfront = Math.min(deposit.amount, low.amount);
        const hash = randomBytes(32).toString("hex");
        // Its branch's whole staff reads the stock's history, which says which plan moved a unit: a plan's id is public.
        const staff = which === "competitor" ? C_STAFF : FIRST_BRANCH_STAFF;
        const itsId = shopSentinel(`${label}'s id`, [ids[which]], readers);
        sentinels.push(
          inPublic(high, true),
          low,
          starting,
          deposit,
          shown ? inPublic(itsId, true) : { ...itsId, alsoTo: [inStockHistory(staff), PLANS_IN_S06] },
          {
            ...shopSentinel(`${label}'s terms' hash`, [hash], []),
            ...(shown ? { alsoTo: PLAN_QUOTED } : {}),
          },
        );
        const line = await lockLine(tx, { branchId: keeper.branch, variantId: pack, condition: "new" });
        await plantCampaign(tx, {
          ...{ id: ids[which], branchId: keeper.branch, variantId: pack, imageId: images.approved },
          ...{ personId: keeper.user, places: 8, at },
          change: {
            simulated: true,
            tiers: tx.json([
              { threshold: 1, price: high.amount },
              { threshold: 5, price: low.amount },
            ]),
            upfront_xof: upfront,
            starting_xof: starting.amount,
            terms_hash: hash,
            ...(shown ? { pickup_landmark: nearby } : {}),
          },
        });
        const filled = await fillPool(
          tx,
          line,
          { campaignId: ids[which], personId: keeper.user, units: 8 },
          { key: randomUUID(), requestId: `req_${letters(11)}`, now },
        );
        if ("refusal" in filled) throw new Error("privacy: a plan has fewer units than its places");
      }
    });
    const now = await sql.begin((tx) => clock.sample(tx));
    const plain = (keeper: { user: string; branch: string }, places = 2, change = {}) =>
      plantedWithUnits(
        sql,
        {
          ...{ branchId: keeper.branch, variantId: pack, imageId: images.approved, personId: keeper.user, places },
          change: { simulated: true, ...change },
        },
        now,
      );
    // The two pieces the first branch has left.
    const over = await plain(keepers.first);
    const at = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
    await plantEnd(sql, { campaignId: over, at, by: keepers.first.user });
    // Where a buyer may take several pieces (ADR-095), the owning buyer's place is for two.
    const two = { max_each: 2 };
    const [ended, leaving, again] = [await plain(owner, 2, two), await plain(owner), await plain(owner)];
    const [joined, joining] = [await plain(owner, 4, two), await plain(owner, 200)];
    const several = await plain(owner, 200, { max_each: 3 });
    // One that closed an hour ago, after an hour.
    const [opened, closed] = [isoOf(hoursAgo(now, 2)), isoOf(hoursAgo(now, 1))];
    const hour = { published_at: opened, opens_at: opened, closes_at: closed, cancel_before: closed };
    const sold = await plain(owner, 4, { ...hour, ...two });
    const [stopped, withdrawn, deciding] = [await plain(owner), await plain(owner), await plain(owner)];
    const before = { pickup_address: "Rue 10" };
    const [moved, movedTwice] = [await plain(owner, 2, before), await plain(owner, 2, before)];
    await sql.begin((tx) => plantDecision(tx, stopped, "stop", at));
    // Its new buyers collect where the branch is now.
    const resettled = await plain(owner, 200, before);
    await sql`
      INSERT INTO app.campaign_address (campaign_id, number, address, landmark, confirmed_by, confirmed_at)
      SELECT ${resettled}, 1, address, landmark, ${owner.user}, ${at} FROM app.branch WHERE id = ${owner.branch}`;
    return {
      ...{ ...ids, over, ended, sold, leaving, again, moved, movedTwice, resettled, joined, joining, several },
      ...{ stopped, withdrawn, deciding },
      open: { branch: paid.branch, registration },
    };
  }

  /**
   * The Plans d'achat (`PlantedWorld["buyingPlans"]`), as createBuyingPlan, setBuyingPlanMembership and closeBuyingPlan
   * write them, on the database's clock, `stranger` playing no role; `open` answered by the plan `shown`, for whose product
   * they are (proposeBranchCampaign); and « Plans d'achat » switched on in the world's locality and the requests place's,
   * by an operator who isn't one of its.
   */
  async function plantBuyingPlans(stranger: string, shown: string): Promise<PlantedWorld["buyingPlans"]> {
    const by = random("usr");
    const products: { entry_id: string; version: number }[] = [];
    for (let more = 0; more < 3; more += 1) {
      const { target } = await plantPair();
      products.push({ entry_id: target, version: await photographed(target, by) });
    }
    const [wanted] = await sql<{ entry_id: string; version: number }[]>`
      SELECT variant_id AS entry_id, catalog_version AS version FROM app.campaign WHERE id = ${shown}`;
    const [theirs] = await sql<{ entry_id: string; version: number; details: Parameters<Sql["json"]>[0] }[]>`
      SELECT entry_id, entry_version AS version,
             (SELECT jsonb_agg(r - 'importance' - 'source') FROM jsonb_array_elements(requirements) AS r) AS details
      FROM app.intent_revision WHERE intent_id = ${requests.catalog}`;
    if (wanted === undefined || theirs === undefined) throw new Error("privacy: no product to want");
    const far = random("zon");
    const zones = [zone, far] as const;
    const people = [staffUsers["plan.creator"], staffUsers["plan.member"], stranger] as const;
    return sql.begin(async (tx) => {
      for (const city of [locality, requests.locality]) await switchedOn(tx, "buying_plans", city, by);
      await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
               VALUES (${far}, ${locality}, ${random("Zone")}, true, ${AT}, ${AT})`;
      const now = await clock.sample(tx);
      const [quiet] = await tx<{ id: string }[]>`SELECT id FROM app.zone WHERE locality_id = ${listed} LIMIT 1`;
      if (quiet === undefined) throw new Error("privacy: the city where they're switched off has no zone");
      const at = (which: PlantedBuyingPlan) => {
        if (which === "quiet") return { city: listed, zones: [quiet.id] };
        return which === "sought" ? { city: requests.locality, zones: [requests.zone] } : { city: locality, zones };
      };
      const asked = (which: PlantedBuyingPlan) =>
        which === "sought" ? theirs : { ...wanted, details: [] as Parameters<Sql["json"]>[0] };
      const planted = async (which: PlantedBuyingPlan, days: number, ended?: { state: string; hours: number }) => {
        const { city, zones: theirs } = at(which);
        const id = random("pa");
        const readable = which !== "removed";
        const label = `the Plan d'achat ${which}`;
        const open = ended === undefined && which !== "quiet" && which !== "forgotten";
        const inPublic = <T extends Sentinel>(one: T, what: "id" | "name" | "price", said = true): T => ({
          ...one,
          ...(said
            ? {
                alsoTo: [
                  readable ? BUYING_IN_PUBLIC : BUYING_REMOVED,
                  inTheirs(which),
                  ...(open ? [toItsShops(which)] : []),
                  ...inStudio(which, what),
                ],
              }
            : {}),
        });
        const named = readable && which !== "forgotten";
        const name = inPublic(nameSentinel(`${label}'s creator's name`, []), "name", named);
        const price = inPublic(priceSentinel(`${label}'s price`, []), "price");
        sentinels.push(name, price, inPublic(shopSentinel(`${label}'s id`, [id], []), "id"));
        const started = isoOf(hoursAgo(now, days * 24));
        const { entry_id: entry, version: number, details } = asked(which);
        await tx`
          INSERT INTO app.buying_plan (id, creator_id, creator_name, locality_id, entry_id, entry_version, details,
                                       condition, desired_xof, started_at, ends_at, state)
          VALUES (${id}, ${people[0]}, ${name.name}, ${city}, ${entry}, ${number}, ${tx.json(details)},
                  'new', ${price.amount}, ${started}, ${started}::timestamptz + interval '720 hours', 'open')`;
        for (const [position, zoneId] of theirs.entries())
          await tx`INSERT INTO app.buying_plan_zone (buying_plan_id, zone_id, locality_id, position)
                   VALUES (${id}, ${zoneId}, ${city}, ${position})`;
        // The other buyer, with a private request and its budget, is in the open one: a place nothing of a request names.
        for (const who of which === "open" ? [...people, other] : people) {
          await tx`INSERT INTO app.buying_plan_member (buying_plan_id, user_id, joined_at, version, changed_at)
                   VALUES (${id}, ${who}, ${started}, 2, ${started})`;
          // Its creator's are all of them, the others' one each.
          for (const zoneId of who === people[0] ? theirs : theirs.slice(who === people[1] ? 0 : -1).slice(0, 1))
            await tx`INSERT INTO app.buying_plan_member_zone (buying_plan_id, user_id, zone_id)
                     VALUES (${id}, ${who}, ${zoneId})`;
        }
        const waiting = which === "closed" || which === "removed" ? await reported(id, other, label) : undefined;
        if (ended)
          await tx`UPDATE app.buying_plan SET state = ${ended.state}, ended_at = ${isoOf(hoursAgo(now, ended.hours))}
                   WHERE id = ${id}`;
        if (waiting !== undefined) await judged(id, which === "removed" ? "removed" : "kept", waiting, label);
        return id;
      };
      /** Somebody's report of a plan, with a note, now: its id. */
      const reported = async (planId: string, who: string, label: string): Promise<string> => {
        const id = random("pap");
        const note = { ...nameSentinel(`a note reporting ${label}`, []), alsoTo: ONE_PLAN_IN_S05 };
        sentinels.push(note, { ...shopSentinel(`a report of ${label}'s id`, [id], []), alsoTo: ONE_PLAN_IN_S05 });
        await tx`INSERT INTO app.buying_plan_report (id, buying_plan_id, user_id, reason, note, created_at)
                 VALUES (${id}, ${planId}, ${who}, 'contact_details', ${note.name}, ${isoOf(now)})`;
        return id;
      };
      /** What Studio's admin decided of its one report, and why. */
      const judged = async (planId: string, outcome: "kept" | "removed", reportId: string, label: string) => {
        const id = random("pad");
        const why = { ...nameSentinel(`why ${label} was ${outcome}`, []), alsoTo: ONE_PLAN_IN_S05 };
        sentinels.push(why, { ...shopSentinel(`the decision on ${label}'s id`, [id], []), alsoTo: ONE_PLAN_IN_S05 });
        await tx`INSERT INTO app.buying_plan_decision (id, buying_plan_id, outcome, reason, decided_by, decided_at,
                                                       reports_decided)
                 VALUES (${id}, ${planId}, ${outcome}, ${why.name}, ${studioUsers["studio.admin"]}, ${isoOf(now)}, 1)`;
        await tx`UPDATE app.buying_plan_report SET decision_id = ${id} WHERE id = ${reportId}`;
      };
      const [TWO, FORTY] = [2, 40];
      const open = await planted("open", TWO);
      await tx`INSERT INTO app.buying_plan_proposal (buying_plan_id, campaign_id, answered_by, answered_at)
               VALUES (${open}, ${shown}, ${staffUsers["staff.owner"]}, ${isoOf(now)})`;
      const waits = await planted("reported", TWO);
      const [starter] = await tx<{ reference: string }[]>`
        SELECT reference FROM app.app_user WHERE id = ${people[0]}`;
      if (starter === undefined) throw new Error("privacy: the plans' creator has no account");
      sentinels.push({
        ...shopSentinel("the account reference of whoever started the plans", [starter.reference], []),
        alsoTo: inS05("getStudioBuyingPlan", "listStudioBuyingPlanReports", "decideStudioBuyingPlan"),
      });
      const mine = "the Plan d'achat reported";
      return {
        open,
        closed: await planted("closed", TWO, { state: "closed", hours: 24 }),
        forgotten: await planted("forgotten", FORTY),
        removed: await planted("removed", TWO, { state: "removed", hours: 1 }),
        quiet: await planted("quiet", TWO),
        leaving: await planted("leaving", TWO),
        closing: await planted("closing", TWO),
        closingTwice: await planted("closingTwice", TWO),
        asking: await planted("asking", TWO),
        askingTwice: await planted("askingTwice", TWO),
        askingOther: await planted("askingOther", TWO),
        sought: await planted("sought", TWO),
        ...{ reported: waits, reports: [await reported(waits, other, mine), await reported(waits, stranger, mine)] },
        ...{ zones, products, wanted: wanted.entry_id, quietZone: quiet.id },
      };
    });
  }

  /** `variantId`'s next version, with the world's approved photo: its number. */
  async function photographed(variantId: string, by: string): Promise<number> {
    await sql.begin((tx) => nextVersion(tx, variantId, { by, at: AT, imageId: images.approved }));
    const [entry] = await sql<{ number: number }[]>`
      SELECT max(number) AS number FROM app.catalog_version WHERE entry_id = ${variantId} AND state = 'published'`;
    if (entry === undefined) throw new Error("privacy: a product has no version");
    return entry.number;
  }

  /**
   * What Studio's admin decides `at` that instant of a plan of the shop that's paid (0097; S06), its first decision: why,
   * planted for whoever follows that shop's plans on the plan's page, and for Studio; never for a buyer. Its id.
   */
  async function plantDecision(
    tx: Sql | TransactionSql,
    campaignId: string,
    act: "stop" | "cancel",
    at: string,
  ): Promise<string> {
    const id = random("cdn");
    const why = nameSentinel(`why Mon Bro decided to ${act} a plan of the shop that's paid`, [
      "staff.owner",
      "staff.finance",
    ]);
    sentinels.push({ ...why, onlyIn: ["getBranchCampaign"], alsoTo: ONE_PLAN_IN_S06 });
    const by = { decided_by: studioUsers["studio.admin"], decided_at: at };
    await tx`
      INSERT INTO app.campaign_decision ${tx({ id, campaign_id: campaignId, number: 1, act, reason: why.name, ...by })}`;
    return id;
  }

  /**
   * The two buyers' places in the plan `joined`, as joinCampaign leaves one: the owning buyer's, which the partner's word
   * then confirmed; the other's, still being paid. And the owning buyer's, paid, in `ended`, which its shop then cancels
   * (`by`), its worker still to come; and both in `sold`, decided since: the owning buyer's counted, the other's payment
   * never came; and the owning buyer's, paid, in `withdrawn`, which Mon Bro then cancels. Each is its buyer's alone (T9),
   * its payment Studio's finance's too; and the order of the one that counted, a sale since.
   * And a quote of `quoted` that `stranger`, who's no role, holds; with a place of theirs that counted in `sold`, whose
   * piece its shop then said it can't supply.
   */
  async function plantPlaces(
    plans: Readonly<Record<"joined" | "ended" | "sold" | "shown" | "withdrawn", string>>,
    stranger: string,
    by: string,
  ): Promise<Pick<PlantedWorld["campaigns"], "places" | "strangersQuote" | "collected" | "unsupplied">> {
    const { joined, ended, sold, shown: quoted, withdrawn } = plans;
    const partner = simulatedAdapter(simulatedPartner({ sql, clock, signingKey: randomBytes(32) }), randomBytes(32));
    /** How many pieces the owning buyer's places are for, where a buyer may take two (ADR-095). */
    const TWO = 2;
    const planted = async (
      role: "buyer.owner" | "buyer.other",
      userId: string,
      paid: boolean,
      campaignId = joined,
      pieces = 1,
    ) => {
      const since = {
        [joined]: "",
        [ended]: " in a plan since cancelled",
        [sold]: " in a plan since decided",
        [withdrawn]: " in a plan Mon Bro since cancelled",
      };
      const label = `${role}'s place${since[campaignId] ?? ""}`;
      // The one that counted has a purchase, which names its payment to its buyer alone (0091).
      const collects = paid && campaignId === sold;
      const { place, theirs } = await sql.begin(async (tx) => {
        const sampled = await clock.sample(tx);
        const now = campaignId === sold ? hoursAgo(sampled, 1.5) : sampled;
        const made = await plantPlace(tx, { campaignId, userId, partner, pieces }, now);
        return { place: made, theirs: paid ? [await confirmPlace(tx, made.id, now)] : [] };
      });
      const [its] = await sql<{ payment: string; order: string }[]>`
        SELECT p.reference AS payment, o.reference AS order
        FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id WHERE p.id = ${place.paymentId}`;
      if (its === undefined) throw new Error(`privacy: ${label} has no payment`);
      // The partner gave a page for each: only whoever still pays there reads its address (B18; T35).
      const token = randomBytes(32).toString("base64url");
      await sql.begin(async (tx) => {
        const now = new Date(Number((await clock.sample(tx)).epochMicroseconds / 1000n)).toISOString();
        await tx`
          UPDATE app.payment SET sent_at = ${now}, asked_at = ${now}, version = version + 1, updated_at = ${now},
                                 pay_url = ${`https://partner.example/simulation/paiement/${token}`}
          WHERE id = ${place.paymentId}`;
      });
      // The one still being paid may be what has waited longest: planted before the payments' own.
      const inStudio = paid ? [PAYMENTS] : [PAYMENTS, MEASURES];
      // A sale since its plan was decided (0092): finance reads its payment's id and its order among those whose money
      // isn't its shop's yet (S11; T42), as any sale nobody has collected.
      const asSale = collects ? [HELD_SALES] : [];
      // And in the case Mon Bro follows it by, since nobody collected it (S07).
      const inItsCase = collects ? [ONE_MONEY_CASE] : [];
      const own = (values: readonly string[], onlyIn: readonly string[], what: string, also = asSale): Sentinel => ({
        ...shopSentinel(`${label}: ${what}`, values, [role]),
        ...{ onlyIn, alsoTo: [...inStudio, ...inItsCase, ...also] },
      });
      sentinels.push(
        { ...shopSentinel(`${label}: its id`, [place.id], [role]), onlyIn: MY_PLACES },
        own([place.paymentId], [...MY_PLACES, ...MY_PAYMENTS, ...(collects ? MY_COLLECTED : [])], "its payment's id"),
        own([its.payment], MY_PAYMENTS, "its payment's reference", []),
        {
          ...shopSentinel(`${label}: its order`, [place.orderId, its.order], []),
          alsoTo: [ONE_PAYMENT, ...asSale, ...inItsCase, ...(collects ? [OWNERS_CASES] : [])],
        },
        ...theirs.map((one) => ({
          ...shopSentinel(`${label}: the partner's reference`, [one], []),
          alsoTo: ONE_PAYMENT,
        })),
        shopSentinel(`${label}: its quote`, [place.quoteId], []),
        paid
          ? shopSentinel(`${label}: the partner's page, answered`, [token], [])
          : { ...shopSentinel(`${label}: the partner's page`, [token], [role]), onlyIn: MY_PAYMENT },
      );
      return { id: place.id, payment: place.paymentId };
    };
    const places = {
      "buyer.owner": await planted("buyer.owner", owner, true, joined, TWO),
      "buyer.other": await planted("buyer.other", other, false),
      cancelled: await planted("buyer.owner", owner, true, ended, TWO),
      counted: await planted("buyer.owner", owner, true, sold, TWO),
      late: await planted("buyer.other", other, false, sold),
      withdrawn: await planted("buyer.owner", owner, true, withdrawn),
    };
    const strangers = await sql.begin(async (tx) => {
      const now = hoursAgo(await clock.sample(tx), 1.5);
      const made = await plantPlace(tx, { campaignId: sold, userId: stranger, partner }, now);
      return { ...made, theirs: await confirmPlace(tx, made.id, now) };
    });
    sentinels.push(
      shopSentinel("a stranger's place in a plan since decided", [strangers.id, strangers.quoteId], []),
      {
        ...shopSentinel("a stranger's payment for a place", [strangers.paymentId], []),
        alsoTo: [PAYMENTS, REFUNDS, ONE_MONEY_CASE],
      },
      {
        ...shopSentinel("a stranger's order for a place", [strangers.orderId], []),
        alsoTo: [ONE_PAYMENT, ONE_MONEY_CASE],
      },
      { ...shopSentinel("the partner's reference of that payment", [strangers.theirs], []), alsoTo: ONE_PAYMENT },
    );
    await sql.begin(async (tx) => {
      const at = isoOf(await clock.sample(tx));
      await plantEnd(tx, { campaignId: ended, at, by, change: { confirmed: TWO } });
      const decision_id = await plantDecision(tx, withdrawn, "cancel", at);
      const withdraws = { confirmed: 1, decision_id };
      await plantEnd(tx, { campaignId: withdrawn, at, by: studioUsers["studio.admin"], change: withdraws });
      const change = { outcome: "successful", confirmed: TWO + 1, final_xof: 12_000 };
      await plantEnd(tx, { campaignId: sold, at, change });
      await tx`
        INSERT INTO app.campaign_roll (campaign_id, participation_id, listed, counted, because)
        SELECT ${sold}, participation_id, listed, counted, because FROM app.places_at_close(${sold})`;
    });
    const collected = await plantCollected(sold, places.counted.id);
    const unsupplied = await plantUnsupplied(sold, strangers, stranger);
    const strangersQuote = random("cqt");
    await sql.begin(async (tx) => {
      const now = await clock.sample(tx);
      const made = new Date(Number(now.epochMicroseconds / 1000n));
      await tx`
        INSERT INTO app.campaign_quote (id, campaign_id, user_id, terms_hash, maximum_xof, due_now_xof, buyer_fees_xof,
                                        provisional_xof, networks, outside_zones, made_at, expires_at)
        SELECT ${strangersQuote}, id, ${stranger}, terms_hash, (tiers -> 0 ->> 'price')::bigint, upfront_xof, 0,
               (tiers -> 0 ->> 'price')::bigint, '{reseau_a}', false, ${made}, ${made}::timestamptz + interval '10 minutes'
        FROM app.campaign WHERE id = ${quoted}`;
    });
    sentinels.push(shopSentinel("a stranger's quote", [strangersQuote], []));
    return { places, strangersQuote, collected, unsupplied };
  }

  /**
   * What a buyer collects from `planId`, whose place `placeId` counted (`PlantedWorld["campaigns"]`; B23, M16; ADR-078;
   * 0092, 0093), as `finishPlace` writes it: their order's price, the reservation at that price, its units from the plan's
   * pool, the purchase and the code. Its id, reference and purchase's id are the buyer's and that shop's counter's; its
   * code the buyer's alone, in getPickupCode alone (T13). The owning buyer's, unless `who` says whose, who's no role.
   */
  async function plantCollected(
    planId: string,
    placeId: string,
    who?: { readonly id: string; readonly label: string },
  ): Promise<PlantedWorld["campaigns"]["collected"]> {
    const keys = pickupKeys(auth.pickupKey);
    const label = `${who?.label ?? "buyer.owner"}'s purchase from a plan`;
    const buyer: Role[] = who === undefined ? ["buyer.owner"] : [];
    const buyerId = who?.id ?? owner;
    const readers: Role[] = [...buyer, "staff.owner"];
    const [id, purchase, code] = [random("rsv"), random("pur"), plantedCode()];
    const reference = referenceSentinel(`${label}: its reference`, readers);
    sentinels.push(
      shopSentinel(`${label}: its reservation`, [id], readers),
      shopSentinel(`${label}: its id`, [purchase], readers),
      reference,
      { label: `${label}: its pickup code`, forms: [code], visibleTo: buyer, onlyIn: ["getPickupCode"] },
    );
    const branchId = await sql.begin(async (tx) => {
      const [plan] = await tx<
        {
          branch_id: string;
          variant_id: string;
          person: string;
          pieces: number;
          order_id: string;
          price: number;
          due: number;
        }[]
      >`
        SELECT c.branch_id, c.variant_id, c.published_by AS person, r.quantity AS pieces, r.order_id,
               (e.final_xof * r.quantity)::int AS price, ((e.final_xof - c.upfront_xof) * r.quantity)::int AS due
        FROM app.campaign c JOIN app.campaign_end e ON e.campaign_id = c.id
        JOIN app.participation r ON r.campaign_id = c.id AND r.id = ${placeId}
        WHERE c.id = ${planId}`;
      if (plan === undefined) throw new Error("privacy: the plan with a purchase wasn't decided");
      const { pieces } = plan;
      const line = await lockLine(tx, { branchId: plan.branch_id, variantId: plan.variant_id, condition: "new" });
      const order = await lockOrder(tx, plan.order_id);
      const now = await clock.sample(tx);
      const at = isoOf(now);
      // Its price and the purchase together (0092).
      await setFinalPrice(tx, order, plan.price, now);
      await tx`
        INSERT INTO app.reservation (id, user_id, source, participation_id, branch_id, registration_id, variant_id,
                                     catalog_version, condition, alternative, quantity, unit_price_xof, fees, total_xof,
                                     deadline, pickup_address, pickup_landmark, pickup_hours, state, on_hold, version,
                                     created_at, updated_at)
        SELECT ${id}, ${buyerId}, 'campaign', ${placeId}, c.branch_id, c.registration_id, c.variant_id, c.catalog_version,
               c.condition, false, ${pieces}, e.final_xof, '[]'::jsonb, ${plan.price}, c.pickup_until, c.pickup_address,
               c.pickup_landmark, c.pickup_hours, 'reserved', false, 1, ${at}, ${at}
        FROM app.campaign c JOIN app.campaign_end e ON e.campaign_id = c.id WHERE c.id = ${planId}`;
      await tx`
        INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                    reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                    pooled_after, version_after, source, recorder_id, campaign_id, reservation_id,
                                    request_id, recorded_at)
        VALUES (${random("smv")}, ${plan.branch_id}, ${plan.variant_id}, 'new', 'allot', 0, 0, ${pieces}, ${-pieces},
                ${line.on_hand}, ${line.free}, ${line.reserved + pieces}, ${line.pooled - pieces}, ${line.version + 1}, 'campaign', ${plan.person},
                ${planId}, ${id}, ${`req_${letters(11)}`}, ${at})`;
      await tx`
        UPDATE app.branch_stock
        SET reserved = ${line.reserved + pieces}, pooled = ${line.pooled - pieces}, version = ${line.version + 1},
            updated_at = ${at}
        WHERE branch_id = ${plan.branch_id} AND variant_id = ${plan.variant_id} AND condition = 'new'`;
      await tx`
        INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
        VALUES (${purchase}, ${id}, ${reference.reference}, ${plan.due}, 'pending', ${at})`;
      await tx`
        INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at)
        VALUES (${random("pkc")}, ${id}, ${pickupDigest(keys, id, code)}, ${sealPickupCode(keys, id, code)}, ${buyerId},
                ${`req_${letters(11)}`}, ${at})`;
      return plan.branch_id;
    });
    return { reservation: id, purchase, branch: branchId, plan: planId };
  }

  /**
   * What `stranger` collects of `planId`, whose shop then says that it can't supply it, as reportPurchaseNotSupplied does
   * (`PlantedWorld["campaigns"]["unsupplied"]`; FQ140; 0096): the shop's reason, and the name of who gave it, someone who
   * worked there, are Studio's alone, in the case Mon Bro follows it by (S07; 0098).
   */
  async function plantUnsupplied(
    planId: string,
    place: { readonly id: string; readonly orderId: string },
    stranger: string,
  ): Promise<string> {
    const { purchase } = await plantCollected(planId, place.id, { id: stranger, label: "a stranger" });
    const reason = nameSentinel("why the shop can't supply a piece", []);
    const keeper = random("usr");
    const name = nameSentinel("the name of who said that a piece can't be supplied", []);
    await sql`INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
              VALUES (${keeper}, ${name.name}, 1, ${AT}, ${AT})`;
    const its = await sql.begin(async (tx) => {
      await lockOrder(tx, place.orderId);
      const sampled = await clock.sample(tx);
      // To the millisecond, as its own text gives it: what the shop said and the place's end are one instant.
      const now = Object.assign({}, sampled, { epochMicroseconds: (sampled.epochMicroseconds / 1000n) * 1000n });
      const requestId = `req_${letters(11)}`;
      await endPlace(tx, place.orderId, "not_supplied", requestId, now);
      await tx`
        INSERT INTO app.not_supplied (participation_id, purchase_id, reason, said_by, request_id, said_at)
        VALUES (${place.id}, ${purchase}, ${reason.name}, ${keeper}, ${requestId}, ${isoOf(now)})`;
      await openUnsupplied(tx, place.orderId, now);
      const [followed] = await tx<{ id: string; reference: string }[]>`
        SELECT c.id, c.reference FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id
        WHERE p.order_id = ${place.orderId} AND c.kind = 'purchase_not_supplied'`;
      return followed;
    });
    if (its === undefined) throw new Error("privacy: nobody follows the piece a shop can't supply");
    sentinels.push(
      { ...reason, alsoTo: ONE_MONEY_CASE },
      { ...name, alsoTo: ONE_MONEY_CASE },
      shopSentinel("the id of who said that a piece can't be supplied", [keeper], []),
      {
        ...shopSentinel("Mon Bro's case about a piece not supplied", [its.id, its.reference], []),
        alsoTo: MONEY_CASES,
      },
    );
    return its.id;
  }

  /** Studio opened `key` in the locality `at`, the day before, by the operator `by`: its preview, its history, the switch. */
  async function switchedOn(tx: TransactionSql, key: string, at: string, by: string): Promise<void> {
    const [previewId, switchId] = [random("fsp"), random("fsw")];
    await tx`
      INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                              impact_branches, impact_buyers, impact_open_requests, created_at,
                                              expires_at)
      VALUES (${previewId}, ${by}, ${key}, 'locality', ${at}, true, 0, 0, 0, 0, ${DAY_BEFORE},
              ${DAY_BEFORE}::timestamptz + interval '10 minutes')`;
    await tx`
      INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, enabled,
                                             reason, operator_id, impact_branches, impact_buyers,
                                             impact_open_requests, version, effective_at)
      SELECT ${random("fsc")}, ${previewId}, ${switchId}, ${key}, 'locality', id, name, true, 'Pilote', ${by}, 0, 0, 0,
             1, ${DAY_BEFORE}
      FROM app.locality WHERE id = ${at}`;
    await tx`
      INSERT INTO app.feature_switch (id, key, scope, scope_id, locality_id, enabled, version, created_at, changed_at)
      VALUES (${switchId}, ${key}, 'locality', ${at}, ${at}, true, 1, ${DAY_BEFORE}, ${DAY_BEFORE})`;
  }

  /**
   * The stock (M11): the active variant's line at the merchant's first and second branches and at the
   * competitor's branch, each made by a receipt and then a shelf sale its keeper recorded, each with a
   * note, at the branch's own instant. A keeper isn't a role: a person with a manager's grant at that one branch. The history names
   * who recorded a movement (StockMovement.recorded_by: their grant and name), so a keeper's name and
   * grant, and the movements' ids and notes, are for that branch's staff alone; the keeper's id and
   * number, no one's. The first branch's keeper also stocks the duplicates of `mergeable`.
   */
  async function plantStock(): Promise<{
    keepers: Readonly<Record<StockPlace, Keeper>>;
    receipts: Readonly<Record<StockPlace, string>>;
  }> {
    const places = [
      ["first", "the first branch's keeper", merchant, branch, FIRST_BRANCH_STAFF],
      ["second", "the second branch's keeper", merchant, otherBranch, SECOND_BRANCH_STAFF],
      ["competitor", "the competitor's keeper", competitor, competitorBranch, C_STAFF],
    ] as const;
    const made = {} as Record<StockPlace, Keeper>;
    const received = {} as Record<StockPlace, string>;
    await sql.begin(async (tx) => {
      for (const [which, label, of, at, readers] of places) {
        const keeper: Keeper = { user: random("usr"), grant: random("grt"), branch: at };
        const name = nameSentinel(`${label}'s name`, readers);
        const phone = phoneSentinel(`${label}'s number`);
        phones.push(phone.e164);
        sentinels.push(name, phone, shopSentinel(`${label}'s id`, [keeper.user], []), {
          ...shopSentinel(`${label}'s grant's id`, [keeper.grant], readers),
          ...(of === merchant ? { alsoTo: SHOP_PAGE } : {}),
        });
        await tx`INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
                 VALUES (${keeper.user}, ${name.name}, 1, ${AT}, ${AT})`;
        await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at)
                 VALUES (${keeper.user}, ${phone.e164}, ${AT})`;
        await tx`
          INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
          VALUES (${keeper.grant}, ${of}, ${at}, ${keeper.user}, 'manager', ${AT}, ${AT}, ${AT})`;
        // Each branch's movements at an instant of its own, in its line's `updated_at` and its history's
        // `recorded_at`: a line or a movement shown at another branch is caught by its time.
        const when = new Date(Date.parse(AT) + randomInt(1, 86_400_000)).toISOString();
        sentinels.push(shopSentinel(`${label}'s movements' time`, [when], readers));
        for (const [reason, quantity] of [
          ["received", 12],
          ["shelf_sale", 2],
        ] as const) {
          const note = nameSentinel(`a note on ${label}'s ${reason}`, readers);
          const id = await record(tx, keeper, catalog.variant, reason, quantity, note.name, when);
          sentinels.push(note, shopSentinel(`${label}'s ${reason}'s id`, [id], readers));
          if (reason === "received") received[which] = id;
        }
        made[which] = keeper;
      }
    });
    return { keepers: made, receipts: received };
  }

  /**
   * A movement a keeper records by hand, as the ledger does (services/api/src/stock-ledger.ts): the line
   * made empty if it isn't there, then locked; the movement; then the line, at `at`. Answers its id.
   */
  async function record(
    tx: TransactionSql,
    keeper: Keeper,
    variantId: string,
    reason: "received" | "shelf_sale",
    quantity: number,
    note: string | null,
    at: string,
  ): Promise<string> {
    await tx`
      INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
      VALUES (${keeper.branch}, ${variantId}, 'new', 0, 0, 0, 0, 0)
      ON CONFLICT (branch_id, variant_id, condition) DO NOTHING`;
    const [line] = await tx<{ on_hand: number; free: number; version: number }[]>`
      SELECT on_hand, free, version FROM app.branch_stock
      WHERE branch_id = ${keeper.branch} AND variant_id = ${variantId} AND condition = 'new'
      FOR UPDATE`;
    if (!line) throw new Error("privacy: the keeper's line wasn't made");
    const delta = reason === "received" ? quantity : -quantity;
    const after = { onHand: line.on_hand + delta, free: line.free + delta, version: line.version + 1 };
    const id = random("smv");
    await tx`
      INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                  reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after, pooled_after,
                                  version_after, note, source, recorder_id, grant_id, idempotency_key, request_id,
                                  recorded_at)
      VALUES (${id}, ${keeper.branch}, ${variantId}, 'new', ${reason}, ${delta}, ${delta}, 0, 0, ${after.onHand},
              ${after.free}, 0, 0, ${after.version}, ${note}, 'branch', ${keeper.user}, ${keeper.grant}, ${randomUUID()},
              ${`req_${letters(11)}`}, ${at})`;
    await tx`
      UPDATE app.branch_stock
      SET on_hand = ${after.onHand}, free = ${after.free}, version = ${after.version}, updated_at = ${at}
      WHERE branch_id = ${keeper.branch} AND variant_id = ${variantId} AND condition = 'new'`;
    return id;
  }

  /**
   * Two new active variants of a new product in the world's category, for a merge: the duplicate,
   * with units its keeper received at the first branch, and the target. Their names are public.
   */
  async function plantPair(): Promise<{ source: string; target: string }> {
    const productName = `Doublon ${letters(8)}`;
    const product = random("prd");
    const pair = { source: random("var"), target: random("var") };
    await sql.begin(async (tx) => {
      await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
               VALUES (${product}, ${category}, ${productName}, ${fold(productName)}, ${AT})`;
      for (const [id, kg] of [
        [pair.source, 25],
        [pair.target, 50],
      ] as const) {
        const facts: VariantFacts = {
          productName,
          pack: { count: 1, container: "sac", size: { value: kg, unit: "kg" } },
          specs: [],
        };
        const label = variantLabel(facts);
        await tx`
          INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit,
                                   specs, equivalence_key, search_text, status, merged_into, version, created_at,
                                   updated_at)
          VALUES (${id}, ${product}, ${label}, NULL, NULL, 1, 'sac', ${kg}, 'kg', '[]'::jsonb, ${equivalenceKey(facts)},
                  ${searchText(facts, label)}, 'active', NULL, 1, ${AT}, ${AT})`;
        // In the catalog as every Stage 1 variant is (db/migrations/0015; ADR-044).
        await tx`SELECT app.adopt_catalog_variant(${id}, ${AT}::timestamptz, NULL)`;
      }
      await record(tx, keepers.first, pair.source, "received", 7, null, AT);
    });
    return pair;
  }

  /**
   * Studio's vocabulary (`PlantedWorld["vocabulary"]`), as createStudioVocabularyTerm and
   * retireStudioVocabularyTerm write it: each term with its history, saved by the world's admin.
   */
  async function plantVocabulary(): Promise<PlantedWorld["vocabulary"]> {
    const admin = studioUsers["studio.admin"];
    const term = async (
      label: string,
      kind: "category" | "attribute_value" | "clarify",
      retired = false,
    ): Promise<string> => {
      const id = random("voc");
      const phrase = nameSentinel(`a vocabulary term's phrase (${label})`, ["studio.admin"]);
      const reasons = [nameSentinel(`a vocabulary term's reason (${label})`, ["studio.admin"])];
      if (retired) reasons.push(nameSentinel(`a vocabulary term's retirement reason (${label})`, ["studio.admin"]));
      sentinels.push(phrase, ...reasons);
      const value = kind === "attribute_value" ? { type: "number", key: "ecran_pouces", value: 55 } : null;
      const categoryIds = kind === "clarify" ? [category, leaf] : null;
      const shown = (status: "active" | "retired") => ({
        phrase: phrase.name,
        status,
        ...(kind === "clarify" ? { category_ids: categoryIds } : { category_id: category }),
        ...(value === null ? {} : { value, schema_number: 1 }),
      });
      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO app.ai_vocabulary_term (id, kind, phrase, category_id, value, schema_number, category_ids,
                                              status, version, created_at, saved_at, saved_by)
          VALUES (${id}, ${kind}, ${phrase.name}, ${kind === "clarify" ? null : category},
                  ${value === null ? null : tx.json(value)}, ${value === null ? null : 1}, ${categoryIds}::text[],
                  'active', 1, ${AT}, ${AT}, ${admin})`;
        await tx`
          INSERT INTO app.ai_vocabulary_change (term_id, version, action, reason, term, changed_by, at)
          VALUES (${id}, 1, 'created', ${reasons[0]?.name ?? ""}, ${tx.json(shown("active"))}, ${admin}, ${AT})`;
        if (!retired) return;
        await tx`UPDATE app.ai_vocabulary_term SET status = 'retired', version = 2 WHERE id = ${id}`;
        await tx`
          INSERT INTO app.ai_vocabulary_change (term_id, version, action, reason, term, changed_by, at)
          VALUES (${id}, 2, 'retired', ${reasons[1]?.name ?? ""}, ${tx.json(shown("retired"))}, ${admin}, ${AT})`;
      });
      return id;
    };
    return {
      category: await term("a category term", "category"),
      value: await term("a value term", "attribute_value"),
      clarify: await term("a clarify term", "clarify"),
      retired: await term("a retired term", "category", true),
      updating: await term("the term the admin changes", "category"),
      retiring: {
        retire: await term("the term the admin retires", "category"),
        replay: await term("the term retired twice under one key", "category"),
        mismatch: await term("the term retired under a key sent with another reason", "category"),
      },
    };
  }

  /**
   * The world's variant's indexing job, which its adoption queued (0040), and four new variants' jobs, failed
   * after their three tries as the worker leaves one (`PlantedWorld["indexing"]`).
   */
  async function plantIndexing(variant: string): Promise<PlantedWorld["indexing"]> {
    const [pending] = await sql<{ id: string }[]>`
      SELECT id FROM app.catalog_index_job WHERE entry_id = ${variant} AND state = 'pending'`;
    if (pending === undefined) throw new Error("privacy: the world's variant's adoption queued no indexing job");
    const failedJob = async (): Promise<string> => {
      const productName = `Indexé ${letters(8)}`;
      const product = random("prd");
      const id = random("var");
      const facts: VariantFacts = {
        productName,
        pack: { count: 1, container: "sac", size: { value: 5, unit: "kg" } },
        specs: [],
      };
      const label = variantLabel(facts);
      return sql.begin(async (tx) => {
        await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
                 VALUES (${product}, ${category}, ${productName}, ${fold(productName)}, ${AT})`;
        await tx`
          INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit,
                                   specs, equivalence_key, search_text, status, merged_into, version, created_at,
                                   updated_at)
          VALUES (${id}, ${product}, ${label}, NULL, NULL, 1, 'sac', 5, 'kg', '[]'::jsonb, ${equivalenceKey(facts)},
                  ${searchText(facts, label)}, 'active', NULL, 1, ${AT}, ${AT})`;
        await tx`SELECT app.adopt_catalog_variant(${id}, ${AT}::timestamptz, NULL)`;
        const [job] = await tx<{ id: string }[]>`
          UPDATE app.catalog_index_job
          SET state = 'failed', failure = 'provider_unavailable', attempts = 3, tries = 3, version = version + 1,
              finished_at = ${AT}
          WHERE entry_id = ${id} AND state = 'pending'
          RETURNING id`;
        if (job === undefined) throw new Error("privacy: a new variant's adoption queued no indexing job");
        // Its `catalog.embed` done, as the worker leaves it once its third try fails.
        await tx`
          UPDATE app.job SET state = 'done', lease_until = NULL
          WHERE kind = 'catalog.embed' AND subject_id = ${job.id} AND state IN ('queued', 'running')`;
        return job.id;
      });
    };
    return {
      pending: pending.id,
      failed: {
        retry: await failedJob(),
        replay: await failedJob(),
        mismatch: await failedJob(),
        refused: await failedJob(),
      },
    };
  }

  /**
   * The catalog in the world's category: a product with an active variant and one merged into it,
   * whose names are public (getVariant), and the proposals (`Proposals`).
   */
  async function plantCatalog(): Promise<PlantedWorld["catalog"]> {
    const word = letters(8);
    const productName = `Témoin ${word}`;
    const product = random("prd");
    const variant = random("var");
    const merged = random("var");
    const approvable = random("var");
    const sack = (kg: number): VariantFacts["pack"] => ({
      count: 1,
      container: "sac",
      size: { value: kg, unit: "kg" },
    });
    const facts: VariantFacts = { productName, pack: sack(25), specs: [] };
    const mergedFacts: VariantFacts = { productName, pack: sack(50), specs: [] };
    const approvableFacts: VariantFacts = { productName, pack: sack(10), specs: [] };
    const proposals = {
      review: random("cpr"),
      accept: random("cpr"),
      match: random("cpr"),
      replay: random("cpr"),
      held: random("cpr"),
      rejected: random("cpr"),
      competitor: random("cpr"),
      asked: random("cpr"),
      consented: random("cpr"),
      withdraw: random("cpr"),
      refuse: random("cpr"),
      rival: random("cpr"),
    };
    const first: Role[] = [...FIRST_BRANCH_STAFF, ...PROPOSAL_READERS];
    const second: Role[] = [...SECOND_BRANCH_STAFF, ...PROPOSAL_READERS];
    const theirs: Role[] = [...C_STAFF, ...PROPOSAL_READERS];
    const photo = random("upl");
    const askedPhoto = random("upl");
    sentinels.push(
      shopSentinel("the proposal to read's id", [proposals.review], first),
      shopSentinel("the proposal to accept's id", [proposals.accept], first),
      shopSentinel("the proposal to match's id", [proposals.match], first),
      shopSentinel("the proposal decided twice's id", [proposals.replay], first),
      shopSentinel("the proposal of a product the catalog holds's id", [proposals.held], first),
      shopSentinel("the rejected proposal's id", [proposals.rejected], second),
      shopSentinel("the competitor's proposal's id", [proposals.competitor], theirs),
      shopSentinel("the proposal to read's photo's id", [photo], first),
      shopSentinel("the proposal waiting for an answer's id", [proposals.asked], first),
      shopSentinel("the proposal with consent's id", [proposals.consented], first),
      shopSentinel("the proposal to withdraw's id", [proposals.withdraw], first),
      shopSentinel("the proposal rejected twice's id", [proposals.refuse], first),
      shopSentinel("the competitor's duplicate proposal's id", [proposals.rival], theirs),
      shopSentinel("the proposal waiting for an answer's photo's id", [askedPhoto], first),
    );
    await sql.begin(async (tx) => {
      await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
               VALUES (${product}, ${category}, ${productName}, ${fold(productName)}, ${AT})`;
      for (const [id, of, status, into] of [
        [variant, facts, "active", null],
        [merged, mergedFacts, "merged", variant],
        [approvable, approvableFacts, "active", null],
      ] as const) {
        const label = variantLabel(of);
        await tx`
          INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value, size_unit,
                                   specs, equivalence_key, search_text, status, merged_into, version, created_at,
                                   updated_at)
          VALUES (${id}, ${product}, ${label}, NULL, NULL, 1, 'sac', ${of.pack.size?.value ?? null}, 'kg', '[]'::jsonb,
                  ${equivalenceKey(of)}, ${searchText(of, label)}, ${status}, ${into}, 1, ${AT}, ${AT})`;
        // In the catalog as every Stage 1 variant is (db/migrations/0015; ADR-044): the merged one archived.
        await tx`SELECT app.adopt_catalog_variant(${id}, ${AT}::timestamptz, NULL)`;
      }
      /** A proposal: its brand (if private) for `readers`, its note for Studio's admin alone. */
      const propose = async (options: {
        id: string;
        label: string;
        merchant: string;
        branch: string;
        proposer: string;
        readers: readonly Role[];
        /** The product's name; a proposal Studio accepts names nothing private. */
        productName: string;
        privateBrand: boolean;
        rejected?: boolean;
        /** The shop's consent to its registration on approval (cat §6.2), given with it. */
        consented?: boolean;
        /** A photo, then Studio's request for information, which it waits for the shop to answer. */
        asked?: { readonly photo: string };
      }) => {
        const brand = options.privateBrand ? nameSentinel(`${options.label}'s brand`, options.readers) : undefined;
        const note = nameSentinel(`${options.label}'s note to Studio`, PROPOSAL_READERS);
        const reason = options.rejected ? nameSentinel(`${options.label}'s reason`, options.readers) : undefined;
        sentinels.push(note, ...(brand ? [brand] : []), ...(reason ? [reason] : []));
        const of: VariantFacts = { productName: options.productName, brand: brand?.name, pack: sack(25), specs: [] };
        // Made submitted, then rejected one version up, as the commands do (0020).
        await tx`
          INSERT INTO app.catalog_proposal (id, merchant_id, branch_id, proposer_id, category_id, product_name, brand,
                                            grade, pack_count, pack_container, size_value, size_unit, specs,
                                            equivalence_key, note, request_id, created_at, status, consented_at)
          VALUES (${options.id}, ${options.merchant}, ${options.branch}, ${options.proposer}, ${category},
                  ${options.productName}, ${brand?.name ?? null}, NULL, 1, 'sac', 25, 'kg', '[]'::jsonb,
                  ${equivalenceKey(of)}, ${note.name}, ${`req_${letters(11)}`}, ${DAY_BEFORE}, 'submitted',
                  ${options.consented ? DAY_BEFORE : null})`;
        if (options.asked !== undefined) {
          // Its photo while it waits for Studio; then Studio's request, one version up, with the
          // exchange that says it (0020): its message for the branch's staff and the admin, Studio's
          // own note for the admin alone.
          const message = nameSentinel(`${options.label}'s request from Studio`, options.readers);
          const own = nameSentinel(`${options.label}'s request's note for Studio`, PROPOSAL_READERS);
          sentinels.push(message, own);
          await readyUpload(tx, options.asked.photo, options.merchant, staffUsers["staff.owner"], "catalog_photo");
          await tx`INSERT INTO app.catalog_proposal_photo (upload_id, merchant_id, proposal_id, position)
                   VALUES (${options.asked.photo}, ${options.merchant}, ${options.id}, 0)`;
          await tx`UPDATE app.catalog_proposal SET status = 'needs_information', version = 2 WHERE id = ${options.id}`;
          await tx`
            INSERT INTO app.catalog_proposal_exchange (id, proposal_id, merchant_id, proposal_version, kind, message,
                                                       reason, author_id, request_id, at)
            VALUES (${random("cpx")}, ${options.id}, ${options.merchant}, 2, 'request', ${message.name}, ${own.name},
                    ${studioUsers["studio.admin"]}, ${`req_${letters(11)}`}, ${AT})`;
        }
        if (reason !== undefined) {
          await tx`
            UPDATE app.catalog_proposal
            SET status = 'rejected', reason = ${reason.name}, decided_by = ${studioUsers["studio.admin"]},
                decided_at = ${AT}, version = 2
            WHERE id = ${options.id}`;
        }
      };
      const atFirst = {
        merchant,
        branch,
        proposer: staffUsers["seller.eligible_branch"],
        readers: first,
        productName,
        privateBrand: true,
      };
      await propose({ ...atFirst, id: proposals.review, label: "the proposal to read" });
      await propose({
        ...atFirst,
        id: proposals.accept,
        label: "the proposal to accept",
        productName: `Nouveau ${letters(8)}`,
        privateBrand: false,
      });
      await propose({ ...atFirst, id: proposals.match, label: "the proposal to match" });
      await propose({ ...atFirst, id: proposals.replay, label: "the proposal decided twice" });
      // The active variant's own facts, so its equivalence key is held: Studio may only match it.
      await propose({
        ...atFirst,
        id: proposals.held,
        label: "the proposal of a product the catalog holds",
        privateBrand: false,
      });
      await propose({
        id: proposals.rejected,
        label: "the rejected proposal",
        merchant,
        branch: otherBranch,
        proposer: staffUsers["staff.owner"],
        readers: second,
        productName,
        privateBrand: true,
        rejected: true,
      });
      await propose({
        ...atFirst,
        id: proposals.asked,
        label: "the proposal waiting for an answer",
        asked: { photo: askedPhoto },
      });
      await propose({
        ...atFirst,
        id: proposals.consented,
        label: "the proposal with consent",
        productName: `Nouveau ${letters(8)}`,
        privateBrand: false,
        consented: true,
      });
      await propose({ ...atFirst, id: proposals.withdraw, label: "the proposal to withdraw" });
      // What `held` describes, from the competitor: Studio's duplicate group, never the shops'.
      await propose({
        id: proposals.rival,
        label: "the competitor's duplicate proposal",
        merchant: competitor,
        branch: competitorBranch,
        proposer: staffUsers["seller.competing_branch"],
        readers: theirs,
        productName,
        privateBrand: false,
      });
      await propose({ ...atFirst, id: proposals.refuse, label: "the proposal rejected twice" });
      await propose({
        id: proposals.competitor,
        label: "the competitor's proposal",
        merchant: competitor,
        branch: competitorBranch,
        proposer: staffUsers["seller.competing_branch"],
        readers: theirs,
        productName,
        privateBrand: true,
      });
      await readyUpload(tx, photo, merchant, staffUsers["staff.owner"], "catalog_photo");
      await tx`INSERT INTO app.catalog_proposal_photo (upload_id, merchant_id, proposal_id, position)
               VALUES (${photo}, ${merchant}, ${proposals.review}, 0)`;
    });
    return { variant, merged, approvable, word, proposals, photo };
  }

  /**
   * The catalog's entries (`PlantedWorld["entries"]`), written as Studio's commands write them, by an
   * operator who isn't one of the world's: each version born a draft, then published or discarded.
   */
  async function plantEntries(): Promise<PlantedWorld["entries"]> {
    const draftTitle = nameSentinel("a published family's draft title", ["studio.admin"]);
    const neverTitle = nameSentinel("a family never published's title", ["studio.admin"]);
    const alias = nameSentinel("a published variant's alias", ["studio.admin"]);
    const variantDraft = nameSentinel("a published variant's draft title, in its family's list", ["studio.admin"]);
    const neverVariant = nameSentinel("a variant never published's title", ["studio.admin"]);
    sentinels.push(draftTitle, neverTitle, alias, variantDraft, neverVariant);
    const ids = {
      family: random("prd"),
      variant: random("var"),
      alias: alias.name,
      draft: random("prd"),
      archived: random("prd"),
      saved: random("prd"),
      material: random("var"),
      unpublished: random("var"),
      discarding: { fresh: random("prd"), replay: random("prd") },
      publishing: { fresh: random("prd"), replay: random("prd") },
    };
    const by = random("usr");
    const screen = [{ type: "number", key: "ecran_pouces", value: 43 }];
    await sql.begin(async (tx) => {
      const entry = (id: string, family: string | null, archived = false) =>
        tx`INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at, archived_at)
           VALUES (${id}, ${family === null ? "family" : "variant"}, ${category}, ${family}, 1, ${AT}, ${AT},
                   ${archived ? AT : null})`;
      /** The entry's next version, as a draft, then `state`. */
      const version = async (
        id: string,
        family: boolean,
        title: string,
        state: "draft" | "published" | "discarded",
        aliases: string[] = [],
        placeholder = false,
      ) => {
        await tx`
          INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                           title, generic, pack_count, attributes, required_attribute_keys, conditions,
                                           aliases, placeholder, saved_at, saved_by)
          SELECT ${id}, ${family ? "family" : "variant"}, ${category}, COALESCE(max(number), 0) + 1, 'draft', false, 1,
                 ${title}, ${family ? null : true}, ${family ? null : 1}, ${tx.json(screen)},
                 ${family ? ["ecran_pouces"] : null}::text[], ${family ? null : ["new"]}::text[], ${aliases}::text[],
                 ${placeholder}, ${AT}, ${by}
          FROM app.catalog_version WHERE entry_id = ${id}`;
        if (state === "published") {
          await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = ${by}
                   WHERE entry_id = ${id} AND state = 'draft'`;
        } else if (state === "discarded") {
          await tx`UPDATE app.catalog_version SET state = 'discarded' WHERE entry_id = ${id} AND state = 'draft'`;
        }
      };
      await entry(ids.family, null);
      await version(ids.family, true, random("Famille"), "published");
      await version(ids.family, true, draftTitle.name, "draft");
      await entry(ids.variant, ids.family);
      await version(ids.variant, false, random("Variante"), "published", [alias.name]);
      await entry(ids.material, ids.family);
      await version(ids.material, false, random("Variante"), "published");
      await version(ids.material, false, variantDraft.name, "draft");
      await entry(ids.unpublished, ids.family);
      await version(ids.unpublished, false, neverVariant.name, "draft");
      await entry(ids.draft, null);
      await version(ids.draft, true, neverTitle.name, "draft");
      await entry(ids.archived, null, true);
      await version(ids.archived, true, random("Famille"), "discarded");
      for (const id of [ids.saved, ids.discarding.fresh, ids.discarding.replay]) {
        await entry(id, null);
        await version(id, true, random("Famille"), "draft");
      }
      for (const id of [ids.publishing.fresh, ids.publishing.replay]) {
        await entry(id, null);
        await version(id, true, random("Famille"), "draft", [], true);
      }
    });
    return ids;
  }

  /** The shop types (`PlantedWorld["shopTypes"]`), as Studio's commands write them. */
  async function plantShopTypes(): Promise<PlantedWorld["shopTypes"]> {
    sentinels.push({
      label: "a never-published family's id, on a shop type",
      forms: [entries.draft],
      visibleTo: ["studio.admin"],
    });
    const ids = { shown: random("sht"), updating: random("sht") };
    await sql.begin(async (tx) => {
      for (const id of [ids.shown, ids.updating]) {
        await tx`INSERT INTO app.shop_type (id, name, version, created_at, updated_at)
                 VALUES (${id}, ${random("Type")}, 1, ${AT}, ${AT})`;
        await tx`INSERT INTO app.shop_type_category (shop_type_id, category_id) VALUES (${id}, ${category})`;
      }
      await tx`INSERT INTO app.shop_type_family (shop_type_id, family_id)
               VALUES (${ids.shown}, ${entries.family}), (${ids.shown}, ${entries.draft})`;
    });
    return ids;
  }

  /**
   * The photo library (`PlantedWorld["images"]`), as Studio's commands and the worker leave it, all by
   * the world's admin; and the families that show its images, published by an operator who isn't one
   * of the world's.
   */
  async function plantImages(): Promise<PlantedWorld["images"]> {
    const admin = studioUsers["studio.admin"];
    const source = nameSentinel("an approved image's source", ["studio.admin"]);
    const rejectedReason = nameSentinel("a rejected image's reason", ["studio.admin"]);
    const revokedReason = nameSentinel("a revoked image's reason", ["studio.admin"]);
    const ids = {
      uploading: random("img"),
      review: random("img"),
      approved: random("img"),
      rejected: random("img"),
      revoked: random("img"),
      deciding: { fresh: random("img"), replay: random("img") },
      revoking: { fresh: random("img"), replay: random("img") },
      showing: random("prd"),
      showingRevoking: random("prd"),
      showedRevoked: random("prd"),
      showingSeveral: random("prd"),
      refused: random("img"),
      replaced: random("img"),
      showingReplaced: random("prd"),
      word: letters(6),
    };
    sentinels.push(source, rejectedReason, revokedReason, {
      label: "a revoked image's id",
      forms: [ids.revoked, ids.replaced],
      visibleTo: ["studio.admin"],
    });
    const by = random("usr");
    const screen = [{ type: "number", key: "ecran_pouces", value: 43 }];
    const reviewUpload = await sql.begin(async (tx) => {
      /**
       * An image, its upload pending, checked (its original in the fake Storage) or refused by the
       * check; its upload's id.
       */
      const image = async (id: string, ready: boolean, refused = false): Promise<string> => {
        const upload = random("upl");
        const status = refused ? "rejected" : ready ? "ready" : "pending";
        await tx`
          INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, rejection,
                                  ready_byte_size, width, height, checksum, url_expires_at, created_at, ready_at,
                                  updated_at)
          VALUES (${upload}, NULL, ${admin}, 'catalog_image', 'image/jpeg', 120000, ${status},
                  ${refused ? "dimensions" : null}, ${ready ? 54321 : null}, ${ready ? 1200 : null},
                  ${ready ? 900 : null}, ${ready ? "a".repeat(64) : null}, ${AT}, ${DAY_BEFORE},
                  ${ready ? AT : null}, ${AT})`;
        if (ready) {
          storage.objects.set(`monbro-private/checked/${upload}`, {
            bytes: new Uint8Array([1, 2, 3]),
            contentType: "image/jpeg",
            cacheControl: "no-store",
          });
        }
        await tx`
          INSERT INTO app.catalog_image (id, upload_id, derivatives, sides, uploaded_by, version, created_at,
                                         updated_at)
          VALUES (${id}, ${upload}, 0, '{}', ${admin}, 1, ${DAY_BEFORE}, ${DAY_BEFORE})`;
        return upload;
      };
      /** Approved as representative, then its squares recorded (the worker keeps the version). */
      const approve = async (id: string) => {
        await tx`
          UPDATE app.catalog_image
          SET decision = 'approved', kind = 'representative', rights_basis = 'owned', source = ${source.name},
              alt_text = 'Téléviseur, vu de face', approved_by = ${admin}, approved_at = ${AT}, decided_by = ${admin},
              decided_at = ${AT}, version = 2, updated_at = ${AT}
          WHERE id = ${id}`;
        await tx`UPDATE app.catalog_image SET derivatives = 1, sides = '{160,320,640,1200}' WHERE id = ${id}`;
      };
      /** A published family showing `imageId`, then `more`. */
      const family = async (id: string, imageId: string, more: readonly string[] = []) => {
        await tx`INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
                 VALUES (${id}, 'family', ${category}, NULL, 1, ${AT}, ${AT})`;
        await tx`
          INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                           title, attributes, required_attribute_keys, aliases, image_id, image_kind,
                                           more_image_ids, placeholder, saved_at, saved_by)
          VALUES (${id}, 'family', ${category}, 1, 'draft', false, 1, ${`Téléviseur ${ids.word} ${letters(4)}`},
                  ${tx.json(screen)},
                  '{ecran_pouces}', '{}', ${imageId}, 'representative', ${[...more]}, false, ${AT}, ${by})`;
        await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = ${by}
                 WHERE entry_id = ${id} AND state = 'draft'`;
      };
      await image(ids.uploading, false);
      await image(ids.refused, false, true);
      const reviewUpload = await image(ids.review, true);
      for (const id of [ids.deciding.fresh, ids.deciding.replay]) await image(id, true);
      for (const id of [ids.approved, ids.revoked, ids.replaced, ids.revoking.fresh, ids.revoking.replay]) {
        await image(id, true);
        await approve(id);
      }
      await image(ids.rejected, true);
      await tx`
        UPDATE app.catalog_image
        SET decision = 'rejected', reason = ${rejectedReason.name}, decided_by = ${admin}, decided_at = ${AT},
            version = 2, updated_at = ${AT}
        WHERE id = ${ids.rejected}`;
      await family(ids.showing, ids.approved);
      await family(ids.showingRevoking, ids.revoking.fresh);
      await family(ids.showedRevoked, ids.revoked);
      await family(ids.showingReplaced, ids.replaced);
      await family(ids.showingSeveral, ids.revoked, [ids.approved, ids.replaced]);
      // Revoked after the family published it (T64): the version still names it.
      await tx`
        UPDATE app.catalog_image
        SET decision = 'revoked', reason = ${revokedReason.name}, decided_by = ${admin}, decided_at = ${AT},
            version = 3, updated_at = ${AT}
        WHERE id = ${ids.revoked}`;
      // Revoked with the approved image as its replacement: the family shows that one.
      await tx`
        UPDATE app.catalog_image
        SET decision = 'revoked', reason = ${revokedReason.name}, replacement_id = ${ids.approved},
            decided_by = ${admin}, decided_at = ${AT}, version = 3, updated_at = ${AT}
        WHERE id = ${ids.replaced}`;
      return reviewUpload;
    });
    return { ...ids, reviewUpload };
  }

  /** A published family in the world's category at version 1, as a publication leaves one (its Stage 1 product too). */
  async function plantArchivable(): Promise<string> {
    const id = random("prd");
    const title = random("Famille");
    const by = random("usr");
    await sql.begin(async (tx) => {
      await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
               VALUES (${id}, ${category}, ${title}, app.fold(${title}), ${AT})`;
      await tx`INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
               VALUES (${id}, 'family', ${category}, NULL, 1, ${AT}, ${AT})`;
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, attributes, required_attribute_keys, aliases, placeholder, saved_at,
                                         saved_by)
        VALUES (${id}, 'family', ${category}, 1, 'draft', false, 1, ${title}, '[]', '{}', '{}', true, ${AT}, ${by})`;
      await tx`UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = ${by}
               WHERE entry_id = ${id}`;
    });
    return id;
  }

  /**
   * A new variant Le Prix du Jour can follow (`PlantedWorld["dailyPacks"]`): one of `plantPair`'s, whose next
   * version, published, states the screen its category requires; its entry stays at version 1.
   */
  async function plantFollowable(): Promise<string> {
    const { source } = await plantPair();
    const by = random("usr");
    await sql.begin(async (tx) => {
      const screen = [{ type: "number", key: "ecran_pouces", value: 43 }];
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, generic, pack_count, pack_container, size_value, size_unit, attributes,
                                         conditions, aliases, placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, number + 1, 'draft', false, schema_version, title, generic, pack_count,
               pack_container, size_value, size_unit, ${tx.json(screen)}, '{new}', aliases, placeholder, ${AT}, ${by}
        FROM app.catalog_version WHERE entry_id = ${source}`;
      const published = await tx`
        UPDATE app.catalog_version SET state = 'published', published_at = ${AT}, published_by = ${by}
        WHERE entry_id = ${source} AND state = 'draft' RETURNING 1`;
      if (published.length !== 1) throw new Error("privacy: a pack to follow has no published version");
    });
    return source;
  }

  /** An account that plays no role: what's its own stays there for every role to try, and is none of theirs (T7). */
  async function plantNobody(): Promise<string> {
    const id = random("usr");
    const name = nameSentinel("the name of an account that plays no role", []);
    const phone = phoneSentinel("the number of an account that plays no role");
    // Studio reads whose piece a shop couldn't supply (`plantUnsupplied`; S07): the account's id, never its name.
    const itsId = { ...shopSentinel("the id of an account that plays no role", [id], []), alsoTo: MONEY_CASES };
    sentinels.push(name, phone, itsId);
    phones.push(phone.e164);
    await sql.begin(async (tx) => {
      await tx`INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
               VALUES (${id}, ${name.name}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${id}, ${phone.e164}, ${AT})`;
    });
    return id;
  }

  /** A pack followed (`PlantedWorld["dailyPacks"]`), as followDailyPack writes it. */
  async function plantFollowed(which?: string): Promise<{ variant: string; change: string; sentinel: Sentinel }> {
    const variant = which ?? (await plantFollowable());
    const change = random("dpc");
    const reason = nameSentinel("a followed pack's reason", ["studio.admin"]);
    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO app.daily_pack_change (id, variant_id, number, change, reason, operator_id, changed_at)
        VALUES (${change}, ${variant}, 1, 'followed', ${reason.name}, ${studioUsers["studio.admin"]}, ${AT})`;
      await tx`INSERT INTO app.daily_pack (variant_id, change_id, followed_since) VALUES (${variant}, ${change}, ${AT})`;
    });
    return { variant, change, sentinel: reason };
  }

  /**
   * The shops' own prices (M08; T2; 0050), as confirmBranchPrices writes them. Of the pack followed from the
   * start, each expired since the day after `AT`: at the world's first branch, whose merchant isn't approved,
   * at the competitor's, and at the requests place's, whose prices are open. And of another pack, followed too,
   * one the requests place confirmed in the hour before this world was made, so it counts: the answer is that
   * pack and its amount. As fresh, and hidden (`app.prices_shown`): one of that pack at the place's merchant's
   * suspended branch, and one of the first pack at the rival's, whose merchant may not show prices. A price is
   * a buyer's to read only while it counts. So each other one's amount, its time and its end are for those who
   * hold `confirm_prices` at its branch alone, and its id for no one; the one that counts is also everyone's,
   * with its id, in the public reads of prices, and the owning buyer's in the question they asked about that
   * pack (`plantInquiries`), in the alerts it reaches (`plantAlerts`) and in both buyers' searches
   * (`plantPriceGuidance`); and nowhere else but in what's reserved at it: any person's own reservations at the
   * one that counts, whose place holds units of that pack for them, and the owning buyer's at the first branch's
   * (`plantPriced`), which its counter collects and Studio reads in their case about it; and Studio's in the checks of
   * those drawn (`plantChecks`). Who confirmed one is for no one.
   */
  async function plantPrices(): Promise<{
    readonly counted: string;
    readonly countedAmount: number;
    readonly prices: PlantedWorld["prices"] & { readonly first: PlantedPrice; readonly down: PlantedPrice };
  }> {
    const place = requests.branch;
    const old = () => new Date(Date.parse(AT) + randomInt(1, 86_400_000)).toISOString();
    // Early on 3 December, so within its day at 14 h, when the reservation at it was made (`plantPriced`).
    const early = () => new Date(Date.parse(PRICED_AT) - randomInt(6, 14) * 3_600_000 - randomInt(1, 3_600_000));
    const [other] = await sql<{ variant_id: string; now_ms: string }[]>`
      SELECT variant_id, (EXTRACT(EPOCH FROM pg_catalog.clock_timestamp()) * 1000)::int8::text AS now_ms
      FROM app.branch_product
      WHERE branch_id = ${place} AND variant_id <> ${catalog.variant} AND condition = 'new' AND state = 'active'`;
    if (!other) throw new Error("privacy: the requests place registered no second pack");
    sentinels.push((await plantFollowed(other.variant_id)).sentinel);
    const lately = () => new Date(Number(other.now_ms) - randomInt(1, 3_600_000)).toISOString();
    const [closed] = await sql<{ id: string }[]>`
      INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                      registered_at, updated_at, version)
      SELECT ${random("bpr")}, b.id, ${other.variant_id}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1
      FROM app.branch b WHERE b.public_id = ${requests.storefront.closedPublicId}
      RETURNING branch_id AS id`;
    if (!closed) throw new Error("privacy: the requests place's suspended branch isn't there");
    const clerk: readonly Role[] = ["seller.eligible_branch"];
    // A unit for each person who reserves one at the price that counts, and more.
    const user = staffUsers["seller.eligible_branch"];
    const [granted] = await sql<{ id: string }[]>`
      SELECT id FROM app.staff_grant WHERE user_id = ${user} AND branch_id = ${place}`;
    if (!granted) throw new Error("privacy: the requests place's clerk has no grant there");
    const keeper = { user, grant: granted.id, branch: place };
    await sql.begin((tx) => record(tx, keeper, other.variant_id, "received", 60, null, AT));
    const planted: PlantedPrice[] = [];
    for (const [label, at, variant, when, readers, shown, drawn] of [
      [
        "the first branch's expired price",
        branch,
        catalog.variant,
        early().toISOString(),
        ["staff.owner", "staff.manager", ...clerk],
        "reserved",
        true,
      ],
      ["the competitor's expired price", competitorBranch, catalog.variant, old(), C_STAFF],
      ["the requests place's expired price", place, catalog.variant, old(), clerk],
      ["the requests place's current price", place, other.variant_id, lately(), clerk, PRICES_IN_PUBLIC, true],
      [
        "the requests place's suspended branch's fresh price",
        closed.id,
        other.variant_id,
        lately(),
        [],
        undefined,
        true,
      ],
      ["the rival's fresh price, not permitted", requests.rival, catalog.variant, lately(), C_STAFF],
      // The current price's pack, in its zone, at a shop allowed its prices alone: every other term of the rule holds for
      // it, and it's the check that keeps buyers from reading it (`plantChecks`).
      [
        "the fresh price a check took down",
        requests.sellers["seller.eligibility_lost"],
        other.variant_id,
        lately(),
        ["seller.eligibility_lost"],
        undefined,
        true,
      ],
    ] as const) {
      const counts = shown !== undefined && shown !== "reserved";
      // One drawn to be checked is Studio's to read too, by its amount and its times, never its id (`plantChecks`).
      const checked = drawn === true ? [PRICE_CHECKS] : [];
      const alsoTo = counts ? [shown, FOUND_IN_SEARCH, PRICE_ASKED_FOR, REACHED_THEM, REACHED_AT_ONCE] : [];
      const endAlsoTo = counts ? [...alsoTo, PRICE_ASKED_FOR_UNTIL] : [];
      const amount = priceSentinel(`${label}'s amount`, readers);
      // What's reserved at a price keeps its amount, never its time or its id.
      const amountAlsoTo = counts
        ? [...alsoTo, RESERVED_AT_PRICE]
        : shown === "reserved"
          ? [OWNERS_RESERVED, DUE_AT_THE_COUNTER, STUDIO_CASE_SUBJECTS]
          : [];
      const until = new Date(Date.parse(when) + 86_400_000).toISOString();
      const [id, person] = [random("prc"), random("usr")];
      planted.push({ id, amount: amount.amount });
      sentinels.push(
        { ...amount, alsoTo: [...amountAlsoTo, ...checked] },
        { ...shopSentinel(`${label}'s time`, [when], readers), alsoTo: [...alsoTo, ...checked] },
        { ...shopSentinel(`${label}'s end`, [until], readers), alsoTo: [...endAlsoTo, ...checked] },
        { ...shopSentinel(`${label}'s id`, [id], []), alsoTo },
        shopSentinel(`${label}'s confirmer's id`, [person], []),
      );
      const said = {
        version: 1,
        availability: "in_stock",
        amount_xof: amount.amount,
        amount_version: 1,
        catalog_version: 1,
        confirmed_at: when,
      };
      await sql.begin(async (tx) => {
        await tx`INSERT INTO app.retail_quote ${tx({ id, branch_id: at, variant_id: variant, ...said })}`;
        await tx`INSERT INTO app.retail_quote_version
                 ${tx({ quote_id: id, ...said, person_id: person, request_id: random("req") })}`;
      });
    }
    // What makes those two hidden, by the rule itself: were they shown, the reads would have nothing to hide.
    const hidden = await sql<{ branch_id: string; shown: string }[]>`
      SELECT branch_id, shown FROM app.prices_shown(ARRAY[${closed.id}, ${requests.rival}, ${place}]::app.id[])`;
    const word = new Map(hidden.map((row) => [row.branch_id, row.shown]));
    const words = [closed.id, requests.rival, place].map((id) => word.get(id));
    if (words.join() !== "branch_suspended,not_permitted,shown") {
      throw new Error(`privacy: the planted prices are ${words.join()}`);
    }
    const [first, , , current, suspended, rivals, down] = planted;
    if (!first || !current || !suspended || !rivals || !down) throw new Error("privacy: a price wasn't planted");
    const prices = { first, counted: current.id, suspended, rivals, down };
    return { counted: other.variant_id, countedAmount: current.amount, prices };
  }

  /**
   * A buyer's reservation at one of the first branch's own prices (`PlantedWorld["priced"]`; B11, B12, B22;
   * ADR-072; 0052), as createReservation writes one: no request and no offer, the price's or the answer's own
   * version, then what every reservation has (`plantRequests`): the reserve movement, the purchase, the code. Made
   * at 14 h on 3 December, while that price counted, and held until two days from now: the price ended since, and
   * the reservation keeps what it was made at (T72). Its id, reference and purchase's id are the buyer's and the
   * counter's, and Studio's in the owning buyer's case about theirs; its code the buyer's alone, in getPickupCode
   * alone (T13).
   */
  async function plantPriced(
    label: string,
    made: {
      readonly buyer: "buyer.owner" | "buyer.other";
      readonly at: PlantedPrice & { readonly type: "daily_price" | "price_answer" };
    },
  ): Promise<{ readonly reservation: string; readonly purchase: string }> {
    const keys = pickupKeys(auth.pickupKey);
    const user = made.buyer === "buyer.owner" ? owner : other;
    const readers: Role[] = [made.buyer, "staff.owner", "cashier.branch"];
    const cased = made.buyer === "buyer.owner" ? { alsoTo: STUDIO_CASE_SUBJECTS } : {};
    const [id, purchaseId, code] = [random("rsv"), random("pur"), plantedCode()];
    const reference = referenceSentinel(`${label}'s purchase's reference`, readers);
    sentinels.push(
      { ...shopSentinel(`${label}'s id`, [id], readers), ...cased },
      shopSentinel(`${label}'s purchase's id`, [purchaseId], readers),
      { ...reference, ...cased },
      { label: `${label}'s pickup code`, forms: [code], visibleTo: [made.buyer], onlyIn: ["getPickupCode"] },
    );
    const { type, amount } = made.at;
    const [price, answer] = type === "daily_price" ? [made.at.id, null] : [null, made.at.id];
    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO app.reservation (id, user_id, source, price_id, price_version, answer_id, answer_version, branch_id,
                                     registration_id, variant_id, catalog_version, condition, alternative, quantity,
                                     unit_price_xof, fees, total_xof, deadline, pickup_address, pickup_landmark,
                                     pickup_hours, state, on_hold, version, created_at, updated_at)
        SELECT ${id}, ${user}, ${type}, ${price}, ${price && 1}, ${answer}, ${answer && 1}, b.id, ${registrations.first},
               ${catalog.variant}, 1, 'new', false, 1, ${amount}, '[]'::jsonb, ${amount},
               pg_catalog.date_trunc('second', pg_catalog.clock_timestamp()) + interval '2 days', b.address, b.landmark,
               b.hours, 'reserved', false, 1, ${PRICED_AT}, ${PRICED_AT}
        FROM app.branch b WHERE b.id = ${branch}`;
      const [line] = await tx<{ on_hand: number; free: number; reserved: number; version: number }[]>`
        SELECT on_hand, free, reserved, version FROM app.branch_stock
        WHERE branch_id = ${branch} AND variant_id = ${catalog.variant} AND condition = 'new'
        FOR UPDATE`;
      if (!line) throw new Error("privacy: the first branch's line wasn't made");
      await tx`
        INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                    reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                    pooled_after, version_after, note, source, recorder_id, grant_id,
                                    reservation_id, idempotency_key, request_id, recorded_at)
        VALUES (${random("smv")}, ${branch}, ${catalog.variant}, 'new', 'reserve', 0, -1, 1, 0, ${line.on_hand},
                ${line.free - 1}, ${line.reserved + 1}, 0, ${line.version + 1}, NULL, 'reservation', ${user}, NULL,
                ${id}, ${randomUUID()}, ${`req_${letters(11)}`}, ${PRICED_AT})`;
      await tx`
        UPDATE app.branch_stock
        SET free = ${line.free - 1}, reserved = ${line.reserved + 1}, version = ${line.version + 1},
            updated_at = ${PRICED_AT}
        WHERE branch_id = ${branch} AND variant_id = ${catalog.variant} AND condition = 'new'`;
      await tx`
        INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
        VALUES (${purchaseId}, ${id}, ${reference.reference}, ${amount}, 'pending', ${PRICED_AT})`;
      await tx`
        INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at)
        VALUES (${random("pkc")}, ${id}, ${pickupDigest(keys, id, code)}, ${sealPickupCode(keys, id, code)}, ${user},
                ${`req_${letters(11)}`}, ${PRICED_AT})`;
    });
    return { reservation: id, purchase: purchaseId };
  }

  /**
   * The prices buyers asked for and what shops answered (`PlantedWorld["inquiries"]`; B12, M09; 0051), as
   * createPriceInquiry, answerPriceInquiry and withdrawPriceAnswer write them. A question's id and times are its
   * buyer's and the clerks' whose branches its zone's predicate admits; an answer is its shop's own staff's in the
   * shop's operations, and its buyer's in what they asked while it holds and its shop stands behind it, and nowhere
   * else. The owning buyer's names a zone only they chose, which no shop may read. The rival answered it too, before
   * its prices were stopped: that answer is its own staff's alone now. The other buyer's names the world's shared
   * zone too, where the first branch registered the pack but its merchant isn't approved. Before that the first
   * branch answered them, on 3 December, and they reserved at it (`answered`): the answer ended, so its amount is
   * read in what they reserved and at that branch's counter alone. And one is of a pack the requests place never
   * registered.
   */
  async function plantInquiries(counted: string): Promise<{
    readonly inquiries: PlantedWorld["inquiries"];
    readonly askers: readonly string[];
    readonly answered: PlantedPrice;
  }> {
    const [clock] = await sql<{ ms: string }[]>`
      SELECT (EXTRACT(EPOCH FROM pg_catalog.clock_timestamp()) * 1000)::int8::text AS ms`;
    const now = Number(clock?.ms);
    const instant = (ms: number) => new Date(ms).toISOString();
    const day = 86_400_000;
    const { branch: place, rival, zone: served } = requests;
    const pack = catalog.variant;
    const clerk = "seller.eligible_branch";
    const askers: string[] = [];
    const ask = async (
      label: string,
      about: { readonly by: string; readonly pack: string; readonly zones: readonly string[]; readonly at: number },
      readers: readonly Role[],
    ): Promise<string> => {
      const id = random("piq");
      const times = { asked_at: instant(about.at), expires_at: instant(about.at + day) };
      sentinels.push(
        shopSentinel(`${label}'s id`, [id], readers),
        shopSentinel(`${label}'s time`, [times.asked_at], readers),
        shopSentinel(`${label}'s end`, [times.expires_at], readers),
      );
      const zones = about.zones.map((zone_id) => ({
        inquiry_id: id,
        zone_id,
        added_at: times.asked_at,
        expires_at: times.expires_at,
      }));
      await sql.begin(async (tx) => {
        await tx`INSERT INTO app.price_inquiry ${tx({ id, user_id: about.by, variant_id: about.pack, ...times })}`;
        await tx`INSERT INTO app.price_inquiry_zone ${tx(zones)}`;
      });
      return id;
    };
    /** An answer: its shop's clerk's in the shop's operations while `shown` there, and `buyer`'s while they read it. */
    const answer = async (
      label: string,
      given: { readonly to: string; readonly branch: string; readonly pack: string; readonly at: number },
      readers: { readonly clerk?: Role; readonly buyer?: Role; readonly reserved?: true },
      withdrawn = false,
    ): Promise<{ readonly id: string; readonly amount: number }> => {
      const id = random("pra");
      const person = random("usr");
      const visibleTo = readers.clerk === undefined ? [] : [readers.clerk];
      const reading = (onlyIn: readonly string[]) =>
        readers.buyer === undefined ? {} : { alsoTo: { roles: [readers.buyer], onlyIn } };
      const amount = priceSentinel(`${label}'s amount`, visibleTo);
      const answered_at = instant(given.at);
      const theirs = { onlyIn: SHOP_ANSWERS, ...reading(BUYER_ANSWERS) };
      sentinels.push(
        // What its buyer reserved at it keeps its amount (B22; `source: price_answer`).
        {
          ...amount,
          onlyIn: SHOP_ANSWERS,
          ...(readers.reserved === true
            ? { alsoTo: [OTHERS_RESERVED, DUE_AT_THE_COUNTER] }
            : reading([...BUYER_ANSWERS, ...RESERVING_READS])),
        },
        { ...shopSentinel(`${label}'s id`, [id], visibleTo), ...theirs },
        { ...shopSentinel(`${label}'s time`, [answered_at], visibleTo), ...theirs },
        {
          ...shopSentinel(`${label}'s end`, [instant(given.at + day)], visibleTo),
          onlyIn: SHOP_ANSWERS,
          // The buyer's list says until when its count of answers holds.
          ...reading([...BUYER_ANSWERS, "listMyPriceInquiries"]),
        },
        shopSentinel(`${label}'s giver's id`, [person], []),
      );
      const held = {
        version: 1,
        state: "held",
        amount_xof: amount.amount,
        variant_id: given.pack,
        catalog_version: 1,
        answered_at,
      };
      const by = { person_id: person, request_id: random("req") };
      await sql.begin(async (tx) => {
        await tx`INSERT INTO app.price_answer ${tx({ id, inquiry_id: given.to, branch_id: given.branch, ...held })}`;
        await tx`INSERT INTO app.price_answer_version ${tx({ answer_id: id, ...held, said_at: answered_at, ...by })}`;
        if (!withdrawn) return;
        const back = { ...held, version: 2, state: "withdrawn" };
        await tx`UPDATE app.price_answer SET ${tx(back)} WHERE id = ${id}`;
        await tx`INSERT INTO app.price_answer_version
                 ${tx({ answer_id: id, ...back, said_at: instant(given.at + 1), ...by })}`;
      });
      return { id, amount: amount.amount };
    };
    /** A question's time, and an answer's to it: in the last hours, each drawn. */
    const lately = () => now - 7_200_000 + randomInt(1, 3_600_000);
    const after = () => now - randomInt(60_000, 3_600_000);
    const mine: readonly Role[] = ["buyer.owner", clerk];

    // Ended two days ago, answered then: its buyer still reads the question, and nobody the answer (T2).
    const long = now - 60 * 3_600_000 - randomInt(1, 3_600_000);
    const ended = await ask("the owning buyer's ended price question", { by: owner, pack, zones: [served], at: long }, [
      "buyer.owner",
    ]);
    const over = await answer(
      "the requests place's ended answer",
      { to: ended, branch: place, pack, at: long + 3_600_000 + randomInt(1, 3_600_000) },
      {},
    );
    const owners = await ask(
      "the owning buyer's price question",
      { by: owner, pack, zones: [served, ownZones.owner.open.id], at: lately() },
      mine,
    );
    const toOwner = await answer(
      "the requests place's answer to the owning buyer",
      { to: owners, branch: place, pack, at: after() },
      { clerk, buyer: "buyer.owner" },
    );
    const rivals = await answer(
      "the rival's answer to the owning buyer",
      { to: owners, branch: rival, pack, at: after() },
      { clerk: "seller.competing_branch" },
    );
    // The first branch's, on 3 December: asked and answered before 14 h, ended since.
    const morning = Date.parse(PRICED_AT) - randomInt(3, 6) * 3_600_000;
    const earlier = await ask(
      "the other buyer's ended price question",
      { by: other, pack, zones: [zone], at: morning - randomInt(1, 3_600_000) },
      ["buyer.other"],
    );
    const answered = await answer(
      "the first branch's ended answer to the other buyer",
      { to: earlier, branch, pack, at: morning + randomInt(1, 3_600_000) },
      { reserved: true },
    );
    const others = await ask(
      "the other buyer's price question",
      { by: other, pack, zones: [served, zone], at: lately() },
      ["buyer.other", clerk],
    );
    await answer(
      "the requests place's answer to the other buyer",
      { to: others, branch: place, pack, at: after() },
      { clerk, buyer: "buyer.other" },
    );
    // Of the pack the catalog seller roles' shops hold, each one term short of it but the one restricted to daily
    // prices, which may read it. Its answer taken back: its shop reads it said so, its buyer nothing.
    const taken = await ask(
      "the owning buyer's question of the counted pack",
      { by: owner, pack: counted, zones: [served], at: lately() },
      [...mine, "seller.eligibility_lost"],
    );
    const back = await answer(
      "the requests place's answer taken back",
      { to: taken, branch: place, pack: counted, at: after() },
      { clerk },
      true,
    );
    // A followed pack the place never registered, asked in its zone.
    const { variant: foreign, sentinel } = await plantFollowed();
    sentinels.push(sentinel);
    const unheld = await ask(
      "the other buyer's question of a pack nobody there registered",
      { by: other, pack: foreign, zones: [served], at: lately() },
      ["buyer.other"],
    );

    // One question for each command a cell sends, each its own asker's, an account nobody signs in to.
    const asker = async (label: string): Promise<string> => {
      const by = random("usr");
      askers.push(by);
      sentinels.push(shopSentinel(`${label}'s asker's id`, [by], []));
      await sql`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${by}, 1, ${AT}, ${AT})`;
      return ask(label, { by, pack, zones: [served], at: lately() }, [clerk]);
    };
    const waiting = {
      fresh: await asker("a price question to answer"),
      replay: await asker("a price question to answer twice"),
      reused: await asker("a price question answered under a key used again elsewhere"),
      mismatch: await asker("a price question answered at another amount"),
      refused: await asker("a price question no cell answers"),
    };
    const toTakeBack = async (label: string, branch: string, whose: Role) =>
      (await answer(label, { to: await asker(`${label}'s question`), branch, pack, at: after() }, { clerk: whose })).id;
    return {
      inquiries: {
        amounts: { place: toOwner.amount, rival: rivals.amount },
        owners,
        others,
        ended,
        taken,
        unheld,
        waiting,
        answers: {
          held: toOwner.id,
          taken: back.id,
          rivals: rivals.id,
          ended: over.id,
          withdrawing: await toTakeBack("an answer to take back", place, clerk),
          rivalsWithdrawing: await toTakeBack("the rival's answer to take back", rival, "seller.competing_branch"),
        },
      },
      askers,
      answered,
    };
  }

  /**
   * The prices buyers wait for (`PlantedWorld["alerts"]`; B25; 0053), as createPriceAlert and updatePriceAlert write
   * them. An alert's id, target and end are its buyer's alone, in their alerts alone: no shop, Studio page or other
   * buyer learns that anyone waits, or for how much (T8, A12). When it was made, or found reached, is for no one. The owning
   * buyer's watch a zone only they chose too. Each target is above every planted price, so the hidden and expired
   * ones would reach the other buyer's were the rule not asked.
   */
  async function plantAlerts(counted: string, price: string): Promise<PlantedWorld["alerts"]> {
    const [clock] = await sql<{ ms: string }[]>`
      SELECT (EXTRACT(EPOCH FROM pg_catalog.clock_timestamp()) * 1000)::int8::text AS ms`;
    const now = Number(clock?.ms);
    const watch = async (
      label: string,
      by: "buyer.owner" | "buyer.other" | "nobody",
      pack: string,
      { days = 0, paused = false }: { readonly days?: number; readonly paused?: boolean } = {},
    ): Promise<string> => {
      const id = random("pal");
      const made = now - days * 86_400_000 - randomInt(60_000, 3_600_000);
      const [at, until] = [made, made + 30 * 86_400_000].map((ms) => new Date(ms).toISOString()) as [string, string];
      const readers: readonly Role[] = by === "nobody" ? [] : [by];
      const target = priceSentinel(`${label}'s target`, readers, true);
      sentinels.push(
        { ...target, onlyIn: ALERT_READS },
        { ...shopSentinel(`${label}'s id`, [id], readers), onlyIn: ALERT_READS },
        { ...shopSentinel(`${label}'s end`, [until], readers), onlyIn: ALERT_READS },
        shopSentinel(`${label}'s time`, [at], []),
      );
      const row = {
        id,
        version: 1,
        user_id: { "buyer.owner": owner, "buyer.other": other, nobody }[by],
        variant_id: pack,
        target_xof: target.amount,
        paused: false,
        created_at: at,
        updated_at: at,
        renewed_at: at,
        expires_at: until,
      };
      const zones = by === "buyer.owner" ? [requests.zone, ownZones.owner.open.id] : [requests.zone];
      await sql.begin(async (tx) => {
        await tx`INSERT INTO app.price_alert ${tx(row)}`;
        await tx`INSERT INTO app.price_alert_zone ${tx(zones.map((zone_id) => ({ alert_id: id, zone_id })))}`;
        if (paused) await tx`UPDATE app.price_alert SET version = 2, paused = true WHERE id = ${id}`;
      });
      return id;
    };
    const followed = async () => {
      const { variant, sentinel } = await plantFollowed();
      sentinels.push(sentinel);
      return variant;
    };
    const mine = "buyer.owner";
    const reached = await watch("the owning buyer's alert its pack's price reaches", mine, counted);
    // Before this world was being made: a payment planted a moment ago has a time of the last minute, to the millisecond.
    const found = new Date(now - randomInt(120_000, 3_600_000)).toISOString();
    sentinels.push(shopSentinel("when a price was found to reach an alert", [found], []));
    await sql`INSERT INTO app.price_alert_hit (alert_id, price_id, amount_version, found_at)
              VALUES (${reached}, ${price}, 1, ${found})`;
    return {
      reached,
      paused: await watch("the owning buyer's paused alert", mine, catalog.variant, { paused: true }),
      expired: await watch("the owning buyer's expired alert", mine, await followed(), { days: 40 }),
      unfollowed: await watch("the owning buyer's alert on a pack not followed", mine, await plantFollowable()),
      deleting: await watch("the owning buyer's alert to delete", mine, await followed()),
      others: await watch("the other buyer's alert", "buyer.other", catalog.variant),
      nobodys: await watch("the alert of an account that plays no role", "nobody", catalog.variant),
    };
  }

  /**
   * Four prices of the day drawn to be checked (`PlantedWorld["checks"]`; S05; 0056), as the worker draws them, once
   * what's reserved at the first is made. Two were checked since: another amount was asked, so each was taken down, which
   * its shop's staff read with when, and Studio with the note and who recorded it. The first branch's was drawn on its
   * day, and its end keeps it from buyers too; for the last, nothing but the check does. A price's own amount and times
   * are Studio's to read as `plantPrices` says.
   */
  async function plantChecks(prices: {
    readonly first: PlantedPrice;
    readonly counted: string;
    readonly suspended: PlantedPrice;
    readonly down: PlantedPrice;
  }): Promise<PlantedWorld["checks"]> {
    const drawn = async (label: string, price: string, at: string | null = null): Promise<string> => {
      const id = random("pck");
      sentinels.push({ ...shopSentinel(`the check of ${label}'s id`, [id], []), alsoTo: PRICE_CHECKS });
      await sql`
        INSERT INTO app.price_check (id, locality_id, day, place, branch_id, price_id, price_version, drawn_at)
        SELECT ${id}, b.locality_id, (t.at AT TIME ZONE 'UTC')::date,
               1 + (SELECT pg_catalog.count(*) FROM app.price_check c
                    WHERE c.locality_id = b.locality_id AND c.day = (t.at AT TIME ZONE 'UTC')::date),
               b.id, q.id, 1, t.at
        FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id
        CROSS JOIN (SELECT COALESCE(${at}::timestamptz, pg_catalog.clock_timestamp()) AS at) t
        WHERE q.id = ${price}`;
      return id;
    };
    /** Drawn at `at`, then taken down at `when`, which `staff` read. */
    const takenDown = async (
      label: string,
      price: string,
      staff: readonly Role[],
      { at, when }: { readonly at: string; readonly when: string },
    ): Promise<string> => {
      const check = await drawn(label, price, at);
      const note = nameSentinel(`the note of the check of ${label}`, []);
      const [person, request] = [random("usr"), `req_${letters(11)}`];
      sentinels.push(
        { ...note, alsoTo: PRICE_CHECK },
        { ...shopSentinel(`who took down ${label}`, [person], []), alsoTo: PRICE_CHECK },
        { ...shopSentinel(`when ${label} was taken down`, [when], staff), alsoTo: PRICE_CHECKS },
      );
      await sql.begin(async (tx) => {
        await tx`UPDATE app.retail_quote SET version = 2 WHERE id = ${price}`;
        await tx`
          INSERT INTO app.retail_quote_version (quote_id, version, availability, amount_xof, amount_version,
                                                catalog_version, confirmed_at, person_id, request_id)
          SELECT id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at, ${person}, ${request}
          FROM app.retail_quote WHERE id = ${price}`;
        await tx`
          UPDATE app.price_check SET outcome = 'different_amount', note = ${note.name}, withdrawn_version = 2,
                                     recorded_by = ${person}, request_id = ${request}, recorded_at = ${when}
          WHERE id = ${check}`;
      });
      return check;
    };
    const open = await drawn("the price that counts", prices.counted);
    const closed = await drawn("the suspended branch's price", prices.suspended.id);
    const withdrawnAt = new Date(Date.parse(PRICED_AT) + randomInt(3_600_000, 7_200_000)).toISOString();
    const done = await takenDown(
      "the first branch's price",
      prices.first.id,
      ["staff.owner", "staff.manager", "seller.eligible_branch"],
      { at: PRICED_AT, when: withdrawnAt },
    );
    const standing = async () => {
      const [line] = await sql<{ word: string }[]>`
        SELECT s.shown || ', ' || l.standing AS word FROM app.retail_quote q,
               LATERAL app.prices_shown(ARRAY[q.branch_id]::app.id[]) s,
               LATERAL app.price_lines(ARRAY[q.branch_id]::app.id[], ARRAY[q.variant_id]::app.id[],
                                       pg_catalog.clock_timestamp()) l
        WHERE q.id = ${prices.down.id}`;
      return line?.word;
    };
    const [said] = await sql<
      { at: Date }[]
    >`SELECT confirmed_at AS at FROM app.retail_quote WHERE id = ${prices.down.id}`;
    const before = await standing();
    const minutes = (count: number) => new Date(Number(said?.at) + count * 60_000 + randomInt(1, 60_000)).toISOString();
    await takenDown("the fresh price", prices.down.id, ["seller.eligibility_lost"], {
      at: minutes(1),
      when: minutes(3),
    });
    const words = `${before ?? ""}; ${(await standing()) ?? ""}`;
    if (words !== "shown, current; shown, withdrawn") throw new Error(`privacy: the fresh price read as ${words}`);
    return { open, closed, done, withdrawnAt };
  }

  /**
   * Payments at the first branch and their refunds (`PlantedWorld["payments"]`; B28, S09, S10; 0058 to 0061), then shops'
   * payouts (S11; 0066), started, answered and told of by the server's own code, the partner's part said here. Each sum and reference is its buyer's, in their payments alone, and
   * finance's and administration's: no shop, and not Studio's support, reads any, but in a case about one (`cases`, the
   * readings such a case adds): Studio's support then reads its money, and its shop its sale, the order and its final
   * price. The partner's own reference is finance's and administration's alone. What the partner wrote, a payer's number
   * among it, is for nobody (T13, T56).
   */
  async function plantPayments(whose: Readonly<Record<"merchant" | "branch" | "account", string>>): Promise<
    Pick<PlantedWorld, "payments" | "payouts" | "differences" | "statement"> & {
      readonly corrections: Omit<PlantedWorld["corrections"], "onCase">;
      readonly refunds: Omit<PlantedWorld["refunds"], "waiting">;
      /** A message of the partner's about what a shop gives back, kept and applied (0068). */
      readonly repaid: (debt: string, shop: string) => Promise<void>;
    }
  > {
    const payer = phoneSentinel("the payer's number, in the partner's own words");
    const nobody = random("usr");
    const buys = nameSentinel("the name of the buyer of what shops are paid for", []);
    const reached = phoneSentinel("the number of the buyer of what shops are paid for");
    const itsId = shopSentinel("the id of the buyer of what shops are paid for", [nobody], []);
    sentinels.push(payer, buys, reached, itsId);
    phones.push(reached.e164);
    await sql`INSERT INTO app.app_user (id, display_name, version, created_at, updated_at)
              VALUES (${nobody}, ${buys.name}, 1, ${AT}, ${AT})`;
    await sql`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${nobody}, ${reached.e164}, ${AT})`;
    const raw = JSON.stringify({ payer: payer.e164 });
    const adapter = simulatedAdapter(simulatedPartner({ sql, clock, signingKey: randomBytes(32) }), randomBytes(32));
    /** A partner that answers a payment's start with `movements`. */
    const saying = (movements: readonly Movement[], partner = adapter): PartnerAdapter => ({
      ...partner,
      startCollection: () => Promise.resolve({ movements, declined: null, raw }),
      requestRefund: () => Promise.resolve({ movements, declined: null, raw }),
      lookupPayout: () => Promise.resolve({ movements, declined: null, raw }),
    });
    /** The partner's own message that tells of a movement, `about` one of ours or not, kept, then applied as the worker does. */
    const told = async (
      about: Parameters<typeof keepMessage>[2]["about"],
      movementAt: (now: ServerNow) => Movement,
      partner = adapter,
    ) => {
      const [job] = await sql.begin(async (tx) => {
        const now = await clock.sample(tx);
        const event = { id: `evt-${letters(16)}`, movement: movementAt(now), about, raw } as const;
        await keepMessage(tx, partner, event, Buffer.from(raw), now);
        return tx<{ id: string; subject_id: string }[]>`
          UPDATE app.job j SET state = 'running', claims = claims + 1, lease_until = '9999-12-31T00:00:00Z'
          FROM app.partner_message m
          WHERE m.id = j.subject_id AND j.kind = 'partner.message' AND m.event_id = ${event.id}
          RETURNING j.id, j.subject_id`;
      });
      if (job === undefined) throw new Error("privacy: no job for the partner's message");
      await applyMessage(
        { sql, clock, storage, embedding: fakeEmbedding() },
        {
          ...{ id: job.id, kind: "partner.message", subjectId: job.subject_id },
          ...{ claim: 1, attempt: 1, crashes: 0 },
        },
      );
    };
    const tell = (reference: string, movementAt: (now: ServerNow) => Movement, partner = adapter) =>
      told({ kind: "collection", reference }, movementAt, partner);
    /** A value planted already that one more answer shows. */
    const alsoRead = (value: string, reading: Reading): void => {
      const place = sentinels.findIndex(({ forms }) => forms.includes(value));
      const its = sentinels[place];
      if (its === undefined) throw new Error("privacy: a value that isn't planted");
      sentinels[place] = { ...its, alsoTo: [...[its.alsoTo ?? []].flat(), reading] };
    };
    const read =
      (roles: readonly Role[], onlyIn: readonly string[], ...alsoTo: readonly Reading[]) =>
      (sentinel: Sentinel) =>
        sentinels.push({ ...sentinel, visibleTo: roles, onlyIn, alsoTo });
    const theirsOf = (label: string) => {
      const theirs = `SIM-${letters(16)}`;
      sentinels.push({ ...shopSentinel(`the partner's reference of ${label}`, [theirs], []), alsoTo: ONE_PAYMENT });
      return theirs;
    };
    /** What a payment is to its readers: its buyer when it has one, and Studio's finance and administration. */
    const known = async (
      label: string,
      where: PendingQuery<Row[]>,
      readers: readonly Role[],
      theirs: string,
      more: MoreReadings = {},
    ) => {
      const [row] = await sql<{ id: string; reference: string; order_id: string | null; ordered: string | null }[]>`
        SELECT p.id, p.reference, o.id AS order_id, o.reference AS ordered
        FROM app.payment p LEFT JOIN app.paid_order o ON o.id = p.order_id WHERE ${where}`;
      if (row === undefined) throw new Error(`privacy: ${label} wasn't made`);
      const mine = read(readers, MY_PAYMENTS, PAYMENTS, REFUNDS, ...(more.payment ?? []));
      read(
        readers,
        ...[MY_PAYMENTS, PAYMENTS, REFUNDS, ...(more.payment ?? [])],
        ...(more.second === true ? [] : (more.share ?? [])),
      )(shopSentinel(`${label}'s id`, [row.id], []));
      mine(shopSentinel(`${label}'s reference`, [row.reference], []));
      if (row.order_id !== null && row.ordered !== null) {
        const sold = [ONE_PAYMENT, ...(more.sale ?? []), ...(more.share ?? [])];
        sentinels.push(
          { ...shopSentinel(`the order of ${label}`, [row.order_id], []), alsoTo: sold },
          {
            ...shopSentinel(`the reference of the order of ${label}`, [row.ordered], []),
            alsoTo: [...sold, ...(more.named ?? [])],
          },
        );
      }
      return { id: row.id, reference: row.reference, theirs, order: row.ordered ?? row.reference };
    };
    /**
     * An order at the first branch, or where `at` says, and its payment as the partner answers it: `said` changes its one
     * movement, or makes others. One of no role's is priced as it was asked, so a payout's sum is that too.
     */
    const pays = async (
      label: string,
      buyer: "buyer.owner" | "buyer.other" | null,
      said: (movement: Movement) => readonly Movement[],
      more: MoreReadings = {},
      at: {
        readonly branch: string;
        readonly merchant: string;
        readonly clock: Clock;
        /** A sum an answer makes of what it asked: it holds no planted number or code (`drawnBeside`). */
        readonly sum?: (asked: number) => number;
        /** Another partner than the one the others are asked of. */
        readonly partner?: PartnerAdapter;
      } = { branch, merchant, clock },
    ) => {
      const theirs = theirsOf(label);
      const readers = buyer === null ? [] : [buyer];
      const { sum, partner = adapter } = at;
      const draw = () => priceSentinel(`what ${label} asked`, [], true);
      const asked = sum === undefined ? draw() : drawnBeside(draw, sum);
      read(readers, MY_PAYMENTS, PAYMENTS, REFUNDS, ...(more.payment ?? []), ...(more.sum ?? []))(asked);
      const buyerId = { "buyer.owner": owner, "buyer.other": other, nobody }[buyer ?? "nobody"];
      const [order, payment] = await sql.begin(async (tx) => {
        const now = await at.clock.sample(tx);
        const id = await openOrder(
          tx,
          {
            ...{ source: "simulation", buyerId, branchId: at.branch },
            ...{ variantId: catalog.variant, catalogVersion: 1, condition: "new", paymentModel: "full" },
            ...{ maximumXof: asked.amount, dueNowXof: asked.amount, buyerFeesXof: 0 },
          },
          now,
        );
        const started = await startPayment(tx, await lockOrder(tx, id), partner, now);
        if (started.outcome !== "started") throw new Error(`privacy: ${label} wasn't started`);
        return [id, started.paymentId] as const;
      });
      const shown = await known(label, sql`p.id = ${payment}`, readers, theirs, more);
      const { epochMicroseconds } = await sql.begin((tx) => at.clock.sample(tx));
      const movement: Movement = {
        ...{ kind: "collection", providerReference: theirs, reference: shown.reference, status: "confirmed" },
        ...{ code: "DONE", amount: asked.amount, currency: "XOF", merchant: at.merchant, network: "Réseau A" },
        ...{ effectiveAt: epochMicroseconds, reversedAt: null },
      };
      await askPartner({ sql, clock: at.clock }, saying(said(movement), partner), payment, "worker");
      return { ...shown, orderId: order, asked: asked.amount, partner };
    };

    const again = theirsOf("the second debit");
    const disputed = {
      payment: [OWNER_CASES, ONE_MONEY_CASE],
      sale: [SHOP_CASES, ONE_MONEY_CASE, DECISION_PREVIEWS, BLOCKED_SALES],
      share: [HELD_SALES],
    } satisfies MoreReadings;
    const paid = await pays(
      "the owning buyer's payment",
      "buyer.owner",
      (movement) => [movement, { ...movement, providerReference: again }],
      disputed,
    );
    /** Its final price, and so the difference, which goes back: neither holds another planted value (`drawnBeside`). */
    const price = async (
      label: string,
      buyer: "buyer.owner" | "buyer.other",
      of: typeof paid,
      more: MoreReadings = {},
    ) => {
      const named = `the final price of what ${label}`;
      const final = drawnBeside(
        () => priceSentinel(named, []),
        (amount) => of.asked - amount,
      );
      read([buyer], MY_PAYMENT, ONE_PAYMENT, ONE_REFUND, ...(more.sale ?? []), ...(more.share ?? []))(final);
      const difference = shopSentinel(`the difference with ${named}`, [String(of.asked - final.amount)], []);
      read([buyer], MY_PAYMENTS, ONE_PAYMENT, REFUNDS, ...(more.payment ?? []))(difference);
      await sql.begin(async (tx) =>
        setFinalPrice(tx, await lockOrder(tx, of.orderId), final.amount, await clock.sample(tx)),
      );
      return final.amount;
    };
    await price("the owning buyer paid", "buyer.owner", paid, disputed);
    const second = await known("the second debit", sql`p.repeats = ${paid.id}`, ["buyer.owner"], again, {
      ...{ sale: disputed.sale, share: disputed.share, second: true }, // The same order.
    });
    // Its buyer opens a case about it (createSupportCase's row).
    const waiting = await pays(
      "the owning buyer's payment that waits",
      "buyer.owner",
      (movement) => [{ ...movement, status: "pending", code: "IN_PROGRESS", effectiveAt: null }],
      { payment: [OWNER_CASES] },
    );
    // Asked about by both operators who may, each under their own name (T41).
    for (const role of ["studio.finance", "studio.admin"] as const)
      await sql`INSERT INTO app.payment_event (payment_id, kind, at, by_operator)
                SELECT id, 'asked', updated_at, ${studioUsers[role]} FROM app.payment WHERE id = ${waiting.id}`;
    const otherSum = priceSentinel("the other sum the partner took", []);
    read(["buyer.owner"], MY_PAYMENT, PAYMENTS)(otherSum);
    const wrong = await pays(
      "the owning buyer's payment of another sum",
      "buyer.owner",
      (movement) => [{ ...movement, amount: otherSum.amount }],
      {},
      // What the partner has more or less, in the difference about it.
      { branch, merchant, clock, sum: (asked) => Math.abs(otherSum.amount - asked) },
    );
    const reversed = await pays("the owning buyer's payment taken back", "buyer.owner", (movement) => [
      { ...movement, status: "reversed", code: "TAKEN_BACK", reversedAt: movement.effectiveAt },
    ]);
    // Two sales its shop has a case of its own about, one planted (`plantMoneyCases`), one createBranchCase's row opens.
    const asked: MoreReadings = { sale: [SHOP_CASES, ONE_MONEY_CASE, BLOCKED_SALES], share: [HELD_SALES] };
    const others = await pays("the other buyer's payment", "buyer.other", (movement) => [movement], asked);
    await price("the other buyer paid", "buyer.other", others, asked);
    const sold = await pays("the other buyer's other payment", "buyer.other", (movement) => [movement], asked);
    await price("the other buyer paid beside it", "buyer.other", sold, asked);

    // Two of the owning buyer's whose cases are decided (`plantMoneyCases`): what's left of each goes back whole, so its
    // final price is a refund too, and what its buyer is told goes back.
    const whole: MoreReadings = {
      ...disputed,
      sale: [...disputed.sale, OWNER_CASES, REFUNDS, { roles: ["buyer.owner"], onlyIn: MY_PAYMENTS }],
    };
    const decided = async (label: string) => {
      const payment = await pays(label, "buyer.owner", (movement) => [movement], disputed);
      await price(`the owning buyer paid (${label})`, "buyer.owner", payment, whole);
      return payment;
    };
    const returned = await decided("the owning buyer's payment that a decision gave back");
    const judged = await decided("the owning buyer's payment that waits for a decision");
    // Found supplied as agreed: nothing of it goes back.
    const agreed = await pays("the owning buyer's payment whose shop was right", "buyer.owner", (m) => [m], disputed);
    await price("the owning buyer paid whose shop was right", "buyer.owner", agreed, disputed);

    /** What goes back of a payment, asked of the partner, which gives it back or says it can't (S10). */
    const refund = async (
      label: string,
      buyer: "buyer.owner" | "buyer.other",
      of: { readonly id: string; readonly partner?: PartnerAdapter },
      status: "confirmed" | "failed",
      ...cased: readonly Reading[]
    ) => {
      const [row] = await sql<{ id: string; reference: string; amount: number }[]>`
        SELECT r.id, r.reference, r.amount_xof::float8 AS amount
        FROM app.refund r JOIN app.payment p ON p.debit_id = r.debit_id WHERE p.id = ${of.id}`;
      if (row === undefined) throw new Error(`privacy: ${label} isn't owed`);
      // One that isn't settled holds its sale (S11).
      const holds = status === "confirmed" ? [] : [HELD_SALES];
      const its = read([buyer], MY_PAYMENT, ONE_PAYMENT, REFUNDS, ...holds, ...cased);
      its(shopSentinel(`${label}'s id`, [row.id], []));
      its(shopSentinel(`${label}'s reference`, [row.reference], []));
      const back = `SIM-${letters(16)}`;
      sentinels.push({ ...shopSentinel(`the partner's reference of ${label}`, [back], []), alsoTo: ONE_REFUND });
      const { epochMicroseconds } = await sql.begin((tx) => clock.sample(tx));
      const movement: Movement = {
        ...{ kind: "refund", providerReference: back, reference: row.reference, status, code: "SAID" },
        ...{ amount: row.amount, currency: "XOF", merchant, network: null, reversedAt: null },
        effectiveAt: status === "confirmed" ? epochMicroseconds : null,
      };
      await askRefund({ sql, clock }, saying([movement], of.partner), row.id, "worker");
      return { id: row.id, reference: row.reference };
    };
    const refunds = {
      given: await refund("the refund the owning buyer had", "buyer.owner", paid, "confirmed", ONE_MONEY_CASE),
      refused: await refund("the owning buyer's refused refund", "buyer.owner", second, "failed"),
      others: await refund("the other buyer's refused refund", "buyer.other", others, "failed"),
    };
    const threeDaysAgo: Clock = {
      ...clock,
      sample: async (tx) => {
        const { epochMicroseconds } = await clock.sample(tx);
        return { epochMicroseconds: epochMicroseconds - 3n * 86_400_000_000n } as ServerNow;
      },
    };
    // Those taken back after they paid, each in a case of Studio's and its shop's, which its buyer never reads (0064): `lost`
    // once its difference was refunded, so that much is missing; `undone` whole, so nothing is.
    const followedUp: MoreReadings = { ...asked, payment: [ONE_MONEY_CASE] };
    const takenBack = async (
      label: string,
      before: (payment: typeof paid) => Promise<void>,
      by: { readonly clock: Clock; readonly partner: PartnerAdapter } = { clock, partner: adapter },
    ) => {
      let paying: Movement | undefined;
      const at = { branch, merchant, ...by };
      const payment = await pays(label, "buyer.owner", (movement) => [(paying = movement)], followedUp, at);
      await before(payment);
      if (paying === undefined) throw new Error(`privacy: ${label} was never told of`);
      const { effectiveAt } = paying;
      const back: Movement = { ...paying, status: "reversed", code: "TAKEN_BACK", reversedAt: effectiveAt };
      await tell(payment.reference, () => back, by.partner);
      return payment;
    };
    const gone: { readonly id: string }[] = [];
    const refunded = (which: "lost" | "bearing" | "borne" | "settled") => async (payment: typeof paid) => {
      const sale = `the owning buyer paid, then had taken back (${which})`;
      const final = await price(sale, "buyer.owner", payment, followedUp);
      // Handed over: what its shop had of it is still there to bear a part.
      if (which !== "lost")
        await sql.begin(async (tx) => handOver(tx, await lockOrder(tx, payment.orderId), await clock.sample(tx)));
      // What's lost, whole, and the sale whose share its shop keeps once that's decided: it's then due to it (M18).
      if (which === "borne") {
        for (const value of [payment.orderId, payment.order, String(payment.asked), String(final)])
          alsoRead(value, CORRECTIONS);
        alsoRead(String(final), SHOPS_SUMS);
      }
      const label = `the refund before the taking back (${which})`;
      gone.push(await refund(label, "buyer.owner", payment, "confirmed", ONE_MONEY_CASE));
    };
    const lost = await takenBack("the owning buyer's payment taken back after a refund", refunded("lost"));
    const undone = await takenBack("the owning buyer's payment taken back whole", () => Promise.resolve());
    // Three more as `lost`, three days ago, of an account of this world's own, whose statement of that day has them taken
    // back: who bears each is then for two people to settle (0073; `plantMoneyCases`).
    const apart = { ...adapter, environment: `matrix_${String(share.part)}_${letters(8).toLowerCase()}` };
    const bearing = await takenBack("the owning buyer's payment nobody bears yet", refunded("bearing"), {
      clock: threeDaysAgo,
      partner: apart,
    });
    const borne = await takenBack("the owning buyer's payment whose loss waits", refunded("borne"), {
      clock: threeDaysAgo,
      partner: apart,
    });
    const settled = await takenBack("the owning buyer's payment that its shop bears a part of", refunded("settled"), {
      clock: threeDaysAgo,
      partner: apart,
    });
    await sql.begin(async (tx) => {
      const { epochMicroseconds: effectiveAt } = await threeDaysAgo.sample(tx);
      const lines = [bearing, borne, settled].map(({ theirs, reference, asked: amount }): StatementLine => ({
        ...{ kind: "reversal", direction: "out", currency: "XOF", merchant, providerReference: theirs },
        ...{ reference, amount, effectiveAt },
      }));
      const day = new Date(Number(effectiveAt / 1000n)).toISOString().slice(0, 10);
      const opening = bearing.asked + borne.asked + settled.asked;
      await keepStatement(tx, clock, apart, { day, opening, closing: 0, lines, raw });
      // Compared, as far as a case asks: `plantDifferences` has the server compare one.
      const [statement] = await tx<[{ id: string }]>`
        UPDATE app.partner_statement SET compared_at = received_at, same_lines = lines
        WHERE environment = ${apart.environment} RETURNING id`;
      await tx`DELETE FROM app.job WHERE kind = 'statement.compare' AND subject_id = ${statement.id}`;
      sentinels.push({
        ...shopSentinel("the id of the statement of what was taken back", [statement.id], []),
        // Of the same day as the differences' one: the measures name either as the last.
        alsoTo: [STATEMENTS, MEASURES],
      });
    });
    // Asked about by both, each with their reason, in the refund's history alone.
    for (const role of ["studio.finance", "studio.admin"] as const) {
      const why = nameSentinel(`why ${role} asked about a refund`, []);
      sentinels.push({ ...why, alsoTo: ONE_REFUND });
      await sql`INSERT INTO app.refund_event (refund_id, kind, at, by_operator, note)
                SELECT id, 'asked', updated_at, ${studioUsers[role]}, ${why.name} FROM app.refund WHERE id = ${refunds.refused.id}`;
    }

    // A debit nobody asked for: only a message tells of one, applied as the worker does.
    const loose = theirsOf("the debit nobody asked for");
    const nobodys = priceSentinel("the sum of the debit nobody asked for", []);
    sentinels.push({ ...nobodys, alsoTo: PAYMENTS });
    const about = referenceSentinel("a reference of ours that names nothing", []);
    await tell(about.reference, (now) => ({
      ...{ kind: "collection", providerReference: loose, reference: about.reference, status: "confirmed" },
      ...{ code: "DONE", amount: nobodys.amount, currency: "XOF", merchant: null, network: null },
      ...{ effectiveAt: now.epochMicroseconds, reversedAt: null },
    }));
    const unasked = await known("the debit nobody asked for", sql`p.provider_reference = ${loose}`, [], loose);
    const sales: { readonly id: string }[] = [];
    /**
     * A payout, and the one sale it's made of, collected three days ago or now: of a shop of its own, with an account the
     * partner verified, or of `ours`, the owner's. Sent by finance when the partner says something of it. The sale is to
     * nobody's role, or to the owning buyer, `given`, whose case is decided since (`plantMoneyCases`): what the shop was
     * paid for it is what it owes, and what goes back; once the partner has said, if the decision `waits`.
     */
    const paidOut = async (
      which: PayoutOf,
      says?: { status: Movement["status"]; code: string },
      ours?: typeof whose,
      given?: { readonly sum: (asked: number) => number; readonly waits?: true },
    ) => {
      const label = `the ${which} payout`;
      const heldAgain = which === "emptied";
      const shop =
        ours === undefined
          ? await plantShop({
              ...{ label: `the shop of ${label}`, readers: [], status: "approved" },
              branchTo: heldAgain ? [PAYOUTS, HELD_SALES] : [PAYOUTS],
            })
          : { branch: ours.branch, merchant: ours.merchant };
      // The shop's own readings of it, and once it's sent, those of a case about it.
      const theirs =
        ours === undefined ? [] : [SHOPS_PAYOUTS, ...(says === undefined ? [] : [PAYOUT_CASES, ONE_MONEY_CASE])];
      const reads: MoreReadings = heldAgain
        ? { share: [HELD_SALES], sum: [HELD_SALES] }
        : {
            ...(given === undefined ? {} : { payment: [OWNER_CASES, ONE_MONEY_CASE] }),
            share: [ONE_PAYOUT],
            sale: [
              ...(ours === undefined ? [] : [SHOPS_PAYOUT]),
              ...(given === undefined ? [] : [OWNERS_CASES, ONE_MONEY_CASE]),
            ],
            named: given === undefined || given.waits ? [] : [SHOPS_SUMS],
            sum: [
              ...[PAYOUTS, ...theirs, ...(ours === undefined ? [] : [SHOPS_SUMS])],
              ...(given === undefined ? [] : [OWNERS_CASES, ONE_MONEY_CASE]),
            ],
          };
      const place = { ...shop, clock: heldAgain ? clock : threeDaysAgo, ...given };
      const buyer = given === undefined ? null : "buyer.owner";
      const sale = await pays(`the payment of ${label}`, buyer, (movement) => [movement], reads, place);
      sales.push(sale);
      const { id, reference, account } = await sql.begin(async (tx) => {
        const collected = await place.clock.sample(tx);
        const its = ours?.account ?? (await verifiedAccount(tx, shop.merchant, AT));
        await setFinalPrice(tx, await lockOrder(tx, sale.orderId), sale.asked, collected);
        await handOver(tx, await lockOrder(tx, sale.orderId), collected);
        const { provider, environment } = adapter;
        const of = { branch_id: shop.branch, merchant_id: shop.merchant, provider, environment };
        const made = await makePayout(tx, of, [sale.orderId], await clock.sample(tx));
        const [row] = await tx<{ reference: string }[]>`SELECT reference FROM app.payout WHERE id = ${made}`;
        return { id: made, reference: row?.reference ?? "", account: its };
      });
      const its = read([], [], PAYOUTS, ...theirs);
      its(shopSentinel(`${label}'s id`, [id], []));
      its(shopSentinel(`${label}'s reference`, [reference], []));
      if (ours === undefined) sentinels.push(shopSentinel(`the account of ${label}`, [account], []));
      if (says === undefined) return { id, reference, branch: shop.branch, sale };
      const finance = studioUsers["studio.finance"];
      const { epochMicroseconds: sent } = await sql.begin(async (tx) => {
        const now = await clock.sample(tx);
        const amountXof = await sendOut(tx, { id, orderId: sale.orderId, account, by: finance }, now);
        await addPayoutStep(tx, id, { kind: "sent", byOperator: finance, amountXof }, now);
        return now;
      });
      const partners = `SIM-${letters(16)}`;
      sentinels.push({ ...shopSentinel(`the partner's reference of ${label}`, [partners], []), alsoTo: ONE_PAYOUT });
      const movement: Movement = {
        ...{ kind: "payout", providerReference: partners, reference, ...says, amount: sale.asked, currency: "XOF" },
        ...{ merchant: shop.merchant, network: "Réseau A", reversedAt: null },
        effectiveAt: says.status === "confirmed" ? sent : null,
      };
      const why = nameSentinel(`why ${label} was asked about`, []);
      sentinels.push({ ...why, alsoTo: ONE_PAYOUT });
      await askPayout({ sql, clock }, saying([movement]), id, { operatorId: finance, reason: why.name });
      return { id, reference, branch: shop.branch, sale };
    };
    const received = await paidOut("received", { status: "confirmed", code: "DONE" }, whose);
    // What their shop was paid before is read with each, as one sum.
    const givenBack = await paidOut("returned", { status: "confirmed", code: "DONE" }, whose, {
      sum: (asked) => received.sale.asked + asked,
    });
    const leaving = await paidOut("leaving", { status: "pending", code: "IN_PROGRESS" }, whose);
    const onItsWay = { sum: (asked: number) => leaving.sale.asked + asked, waits: true } as const;
    const payouts = {
      kept: await paidOut("kept"),
      finance: await paidOut("finance"),
      admin: await paidOut("admin"),
      emptied: await paidOut("emptied"),
      sent: await paidOut("sent", { status: "pending", code: "IN_PROGRESS" }),
      doubtful: await paidOut("doubtful", { status: "unknown", code: "NOBODY_MAPPED" }),
      refused: await paidOut("refused", { status: "failed", code: "SAID" }),
      paid: await paidOut("paid", { status: "confirmed", code: "DONE" }),
      received,
      returned: givenBack,
      leaving,
      prepared: await paidOut("prepared", undefined, whose),
      recorded: await paidOut("recorded", { status: "pending", code: "IN_PROGRESS" }, whose, onItsWay),
    };
    /**
     * The partner's statement of the day of a sale it doesn't have, with a fee of its own (`PlantedWorld["differences"]`;
     * S12; 0070), and that of the day before, the account's first, which ends with more than the next begins with; and the
     * two of another account: kept and compared by the server's own code, of accounts of this world's own, since a day
     * has one statement for every world here.
     */
    const plantDifferences = async () => {
      const account = () => ({ ...adapter, environment: `matrix_${String(share.part)}_${letters(8).toLowerCase()}` });
      const [partner, another] = [account(), account()];
      const theirs = { ...whose, clock: threeDaysAgo, partner };
      const held = await pays(
        "the payment its day's statement lacks",
        null,
        (movement) => [movement],
        {
          ...{ payment: [DIFFERENCES], sale: [BLOCKED_SALES], share: [HELD_SALES, DIFFERENCES] },
          sum: [SHOPS_SUMS, BLOCKED_SALES, HELD_SALES, ONE_PAYOUT, DIFFERENCES, ONE_STATEMENT],
        },
        theirs,
      );
      const { epochMicroseconds } = await sql.begin(async (tx) => {
        const collected = await threeDaysAgo.sample(tx);
        await setFinalPrice(tx, await lockOrder(tx, held.orderId), held.asked, collected);
        await handOver(tx, await lockOrder(tx, held.orderId), collected);
        return collected;
      });
      const fee = priceSentinel("a fee of the partner's", []);
      // The day ends with what's between the two. A few digits alone would be in some request's random id by chance, so it
      // has seven at least; eight is more than some parts' share of the amounts leaves room for.
      const apartFrom = (label: string, other: number) => () => {
        for (let tries = 0; tries < 1_000; tries += 1) {
          const drawn = priceSentinel(label, []);
          if (Math.abs(drawn.amount - other) >= 1_000_000) return drawn;
        }
        throw new Error(`privacy: no sum far enough for ${label}`);
      };
      const startsAt = apartFrom("what the partner held at the start of that day", fee.amount);
      // And the day before began and ended with another: what's between that and this start, no line tells.
      const drawnDays = () => {
        const start = drawnBeside(
          () => drawnBeside(startsAt, (amount) => Math.abs(amount - fee.amount)),
          (amount) => Math.abs(amount - fee.amount - held.asked),
        );
        const dayBefore = drawnBeside(apartFrom("what the partner held the day before", start.amount), (amount) =>
          Math.abs(amount - start.amount),
        );
        return [start, dayBefore] as const;
      };
      let [opening, before] = drawnDays();
      // It left: what comes in waits for the sale that the partner lacks (FQ149).
      while (before.amount < opening.amount) [opening, before] = drawnDays();
      const closing = opening.amount - fee.amount;
      const put = priceSentinel("what Mon Bro put in an account of its own", []);
      const feesOwn = `SIM-${letters(16)}`;
      sentinels.push(
        ...[
          { ...fee, alsoTo: [DIFFERENCES, CORRECTIONS, ONE_STATEMENT] },
          { ...opening, alsoTo: ONE_STATEMENT },
          { ...before, alsoTo: DIFFERENCES },
          { ...put, alsoTo: [DIFFERENCES, CORRECTIONS] },
        ],
        { ...shopSentinel("the partner's reference of its fee", [feesOwn], []), alsoTo: DIFFERENCES },
      );
      for (const [label, sum] of [
        ["at its end", closing],
        ["less what we have", closing - held.asked],
      ] as const)
        sentinels.push({
          ...shopSentinel(`what the partner held that day, ${label}`, [String(Math.abs(sum))], []),
          alsoTo: ONE_STATEMENT,
        });
      const between = String(before.amount - opening.amount);
      sentinels.push({
        ...shopSentinel("what no line tells of, between the two days", [between], []),
        alsoTo: [DIFFERENCES, CORRECTIONS, ONE_STATEMENT],
      });
      const deps = { sql, clock, storage, embedding: fakeEmbedding() };
      const at = Number(epochMicroseconds / 1000n);
      const line: StatementLine = {
        ...{ kind: "fee", direction: "out", currency: "XOF", merchant: null, reference: null },
        ...{ providerReference: feesOwn, amount: fee.amount, effectiveAt: epochMicroseconds },
      };
      const kept = async (
        label: string,
        daysBefore: number,
        [opening, closing]: readonly [number, number],
        lines: readonly StatementLine[],
        its = partner,
      ) => {
        const day = new Date(at - daysBefore * 24 * 3_600_000).toISOString().slice(0, 10);
        await sql.begin((tx) => keepStatement(tx, clock, its, { day, opening, closing, lines, raw }));
        const [job] = await sql<{ id: string; subject_id: string }[]>`
          UPDATE app.job j SET state = 'running', claims = claims + 1, lease_until = '9999-12-31T00:00:00Z'
          FROM app.partner_statement s
          WHERE s.id = j.subject_id AND j.kind = 'statement.compare' AND s.environment = ${its.environment}
            AND s.day = ${day}
          RETURNING j.id, j.subject_id`;
        if (job === undefined) throw new Error("privacy: no job for the partner's statement");
        const { id, subject_id: subjectId } = job;
        await compareStatement(deps, {
          ...{ id, kind: "statement.compare", subjectId, claim: 1, attempt: 1, crashes: 0 },
        });
        sentinels.push({
          ...shopSentinel(`${label}'s id`, [subjectId], []),
          alsoTo: [STATEMENTS, DIFFERENCES, MEASURES],
        });
        return subjectId;
      };
      await kept("the day before's statement", 1, [before.amount, before.amount], []);
      const subjectId = await kept("the statement", 0, [opening.amount, closing], [line]);
      // Nobody pays in the other account, which holds nothing at first.
      await kept("the other account's first statement", 1, [0, 0], [], another);
      await kept("the other account's second statement", 0, [put.amount, put.amount], [], another);

      /** That a refund or a payout moved twice, as a statement would show it; the refund's is settled since. */
      const twice = async (table: "refund" | "payout", its: string) => {
        const made = random("dif");
        await sql.begin(async (tx) => {
          const now = await clock.sample(tx);
          const at = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
          const refunds = table === "refund";
          const [moved] = await tx<{ reference: string; theirs: string; amount: string; payment: string | null }[]>`
            INSERT INTO app.difference (id, reference, provider, environment, simulated, movement, provider_reference,
                                        direction, kind, payment_id, refund_id, payout_id, day, ours_reference, ours_xof,
                                        ours_at, ours_recorded, partner_xof, partner_times, partner_at, opened_at,
                                        updated_at, version)
            SELECT ${made}, ${referenceSentinel("a difference", []).reference}, i.provider, i.environment, i.simulated, ${table}, i.provider_reference,
                   'out', 'twice', ${refunds ? tx`(SELECT p.id FROM app.payment p WHERE p.debit_id = i.debit_id)` : null},
                   ${refunds ? its : null}, ${refunds ? null : its}, i.confirmed_at::date, i.provider_reference,
                   i.amount_xof, i.confirmed_at, true, i.amount_xof, 2, i.confirmed_at, x.at, x.at, 1
            FROM app.${tx(table)} i CROSS JOIN (SELECT ${at}::timestamptz AS at) x
            WHERE i.id = ${its} AND i.state = 'confirmed'
            RETURNING provider_reference AS theirs, ours_xof::text AS amount, payment_id AS payment,
                      (SELECT i.reference FROM app.${tx(table)} i WHERE i.id = ${its}) AS reference`;
          if (moved === undefined) throw new Error(`privacy: no ${table} that moved`);
          await addDifferenceStep(tx, made, { kind: "found" }, now);
          if (refunds) {
            await changeDifference(tx, { id: made, version: 1 }, now, { settled_at: at, settled_by: "partner" });
            await addDifferenceStep(tx, made, { kind: "settled" }, now);
          }
          for (const value of [its, moved.reference, moved.theirs, moved.amount]) alsoRead(value, DIFFERENCES);
          if (moved.payment !== null) for (const value of [paid.id, paid.reference]) alsoRead(value, DIFFERENCES);
        });
        return made;
      };
      const difference = async (of: DifferenceOf, label: string, about: PendingQuery<Row[]>, ...pages: Reading[]) => {
        const rows = await sql<{ id: string; reference: string }[]>`
          SELECT f.id, f.reference FROM app.difference f WHERE ${about}`;
        const [row] = rows;
        if (row === undefined || rows.length > 1) throw new Error(`privacy: ${String(rows.length)} of ${label}`);
        for (const [what, value] of Object.entries(row))
          sentinels.push({ ...shopSentinel(`${label}'s ${what}`, [value], []), alsoTo: [DIFFERENCES, ...pages] });
        return [of, row.id] as const;
      };
      const found = Object.fromEntries([
        await difference(
          "held",
          "the difference that holds a sale",
          sql`f.payment_id = ${held.id}`,
          ONE_PAYMENT,
          HELD_SALES,
        ),
        await difference("fee", "the fee's difference", sql`f.provider_reference = ${feesOwn}`, CORRECTIONS),
        await difference("wrong", "the other sum's difference", sql`f.payment_id = ${wrong.id}`, ONE_PAYMENT, MEASURES),
        await difference("unasked", "the unasked debit's difference", sql`f.payment_id = ${unasked.id}`, ONE_PAYMENT),
        await difference(
          "refund",
          "the refund's difference",
          sql`f.id = ${await twice("refund", refunds.given.id)}`,
          ONE_PAYMENT,
          ONE_REFUND,
        ),
        await difference(
          "payout",
          "the payout's difference",
          sql`f.id = ${await twice("payout", payouts.paid.id)}`,
          ONE_PAYOUT,
        ),
        ...(await Promise.all(
          (
            [
              ["began", "the account's first day's difference", before.amount, partner],
              ["left", "the difference between the two days", before.amount - opening.amount, partner],
              ["put", "the other account's difference", put.amount, another],
            ] as const
          ).map(([of, label, xof, { environment }]) =>
            difference(
              of,
              label,
              sql`f.environment = ${environment} AND f.movement = 'off_statement' AND f.partner_xof = ${xof}`,
              CORRECTIONS,
            ),
          ),
        )),
      ]) as Record<DifferenceOf, string>;
      // What each says of its payment: its ids and references, and the sum on each side.
      const shown = [held, wrong, unasked].flatMap(({ id: payment, reference, theirs: own }) => [
        payment,
        reference,
        own,
      ]);
      for (const value of [...shown, String(wrong.asked), String(otherSum.amount), String(nobodys.amount)])
        alsoRead(value, DIFFERENCES);
      // What has waited longest, for the partner or for someone here.
      for (const { id: its, reference } of [waiting, refunds.refused, payouts.leaving])
        for (const value of [its, reference]) alsoRead(value, MEASURES);

      // Asked about, followed and proved by both operators who may, each in their own words.
      for (const role of ["studio.finance", "studio.admin"] as const) {
        const operator = studioUsers[role];
        const words = (what: string) => {
          const note = nameSentinel(`what ${role} wrote ${what} a difference`, []);
          sentinels.push({ ...note, alsoTo: ONE_DIFFERENCE });
          return note.name;
        };
        const proof = await plantProof(role, "application/pdf", true, ONE_DIFFERENCE);
        await sql.begin(async (tx) => {
          const now = await clock.sample(tx);
          const step = (kind: "asked" | "followed" | "proof_added", note: string, proofs?: number) =>
            addDifferenceStep(tx, found.held, { kind, byOperator: operator, note, ...(proofs && { proofs }) }, now);
          await step("asked", words("asking about"));
          await step("followed", words("following"));
          const eventSeq = await step("proof_added", words("with a proof of"), 1);
          await attachDifferenceProofs(tx, found.held, [proof], { eventSeq, operatorId: operator }, now);
          const [row] = await tx<[{ version: number }]>`SELECT version FROM app.difference WHERE id = ${found.held}`;
          await changeDifference(tx, { id: found.held, version: row.version }, now, { assignee_id: operator });
        });
      }
      // And finance has the partner's answer about each that no line tells of: it may be settled.
      for (const which of ["began", "left", "put"] as const) {
        const operatorId = studioUsers["studio.finance"];
        const { name: note, ...words } = nameSentinel(`what finance wrote with the proof of what ${which}`, []);
        sentinels.push({ ...words, alsoTo: ONE_DIFFERENCE });
        const proof = await plantProof("studio.finance", "application/pdf", true, ONE_DIFFERENCE);
        await sql.begin(async (tx) => {
          const now = await clock.sample(tx);
          const its = { kind: "proof_added", byOperator: operatorId, note, proofs: 1 } as const;
          const eventSeq = await addDifferenceStep(tx, found[which], its, now);
          await attachDifferenceProofs(tx, found[which], [proof], { eventSeq, operatorId }, now);
        });
      }
      // One of more than was asked may pay for its order after all: that correction names it.
      const [order] = await sql<[{ id: string; reference: string }]>`
        SELECT o.id, o.reference FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id WHERE p.id = ${wrong.id}`;
      for (const value of Object.values(order)) alsoRead(value, ONE_DIFFERENCE);

      // Proposed by the server's own code, by finance; the admin refused the first.
      const corrected = async (of: CorrectionOf, about: DifferenceOf, kind: "loss" | "partner_fee" | "keep_ours") => {
        const written = (what: string) => {
          const words = nameSentinel(`what's said of the ${of} correction: ${what}`, []);
          sentinels.push({ ...words, alsoTo: [ONE_DIFFERENCE, CORRECTIONS] });
          return words.name;
        };
        const [its, asked] = await sql.begin(async (tx) => {
          const now = await clock.sample(tx);
          const by = { operatorId: studioUsers["studio.finance"], reason: written("why") };
          const made = await proposeCorrection(tx, await differenceRow(tx, found[about], now), kind, by, now);
          if (made === null) throw new Error(`privacy: the difference ${about} has no such correction`);
          const [row] = await tx<[{ id: string; reference: string }]>`
            SELECT id, reference FROM app.correction WHERE id = ${made}`;
          return [row, now] as const;
        });
        for (const [what, value] of Object.entries(its))
          sentinels.push({
            ...shopSentinel(`the ${of} correction's ${what}`, [value], []),
            alsoTo: [ONE_DIFFERENCE, CORRECTIONS],
          });
        if (of === "refused") {
          const note = written("why not");
          const at = new Date(Number(asked.epochMicroseconds / 1000n)).toISOString();
          await sql`UPDATE app.correction SET state = 'refused', decided_by = ${studioUsers["studio.admin"]},
                           decided_at = greatest(proposed_at, ${at}), decision_note = ${note},
                           updated_at = greatest(proposed_at, ${at}), version = version + 1 WHERE id = ${its.id}`;
        }
        return its.id;
      };
      const corrections = {
        refused: await corrected("refused", "fee", "partner_fee"),
        waiting: await corrected("waiting", "fee", "loss"),
        ours: await corrected("ours", "left", "keep_ours"),
      };
      return { held, found, corrections, statement: subjectId };
    };
    const { held, found: differences, corrections, statement } = await plantDifferences();

    // Nothing asks about them again: no worker runs here with a partner.
    const made = [paid, waiting, wrong, reversed, others, sold, returned, judged, agreed, lost, undone, held];
    const back = [bearing, borne, settled, ...gone];
    const asks = [...made, ...sales, ...back, ...Object.values(refunds), ...Object.values(payouts)];
    await sql`DELETE FROM app.job WHERE kind IN ('payment.follow', 'refund.follow', 'payout.follow')
              AND subject_id = ANY(${asks.map(({ id }) => id)})`;
    return {
      payments: {
        paid,
        second,
        waiting,
        wrong,
        reversed,
        others,
        sold,
        unasked,
        returned,
        judged,
        agreed,
        lost,
        undone,
        bearing,
        borne,
        settled,
        paidOut: givenBack.sale,
        recorded: payouts.recorded.sale,
      },
      refunds,
      payouts,
      differences,
      corrections,
      statement,
      /**
       * The partner says a shop gave back a part of what it owes for `returned`'s sale, the sum it was paid: it reads that
       * and what's left where it reads what it owes, and Studio in the case. The partner's reference of it is for nobody.
       */
      repaid: (reference: string, shop: string) => {
        const owed = givenBack.sale.asked;
        // What's left is read too, and holds no planted number or code.
        const part = drawnBeside(
          () => priceSentinel("what a shop gave back of what it owes, so far", []),
          (amount) => owed - amount,
        );
        const readers = [SHOPS_SUMS, OWNERS_CASES, ONE_MONEY_CASE];
        const left = shopSentinel("what a shop still owes", [String(owed - part.amount)], []);
        const itsOwn = `SIM-${letters(16)}`;
        sentinels.push(
          ...[part, left].map((sum) => ({ ...sum, alsoTo: readers })),
          shopSentinel("the partner's reference of what a shop gave back", [itsOwn], []),
        );
        return told(null, (now) => ({
          ...{ kind: "repayment", providerReference: itsOwn, reference, status: "confirmed", code: "DONE" },
          ...{ amount: part.amount, currency: "XOF", merchant: shop, network: "Réseau A" },
          ...{ effectiveAt: now.epochMicroseconds, reversedAt: null },
        }));
      },
    };
  }

  /** A proof `role` uploaded (S07; 0064), its own to ask about; one checked is read where it's attached, `where`. */
  async function plantProof(
    role: StudioWorldRole,
    type: "application/pdf" | "image/jpeg",
    ready: boolean,
    where: Reading = ONE_MONEY_CASE,
  ): Promise<string> {
    const id = random("upl");
    const photo = ready && type === "image/jpeg";
    const label = `a proof of ${role} (${type}, ${ready ? "ready" : "waiting"})`;
    const its: Reading = { roles: [role], onlyIn: ["getStudioProofUpload"] };
    sentinels.push({ ...shopSentinel(label, [id], []), alsoTo: ready ? [its, where] : [its] });
    await sql`
      INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                              width, height, url_expires_at, created_at, ready_at, updated_at)
      VALUES (${id}, NULL, ${studioUsers[role]}, 'studio_proof', ${type}, 120000, ${ready ? "ready" : "pending"},
              ${ready ? 54321 : null}, ${photo ? 1200 : null}, ${photo ? 900 : null}, ${AT}, ${DAY_BEFORE},
              ${ready ? AT : null}, ${AT})`;
    if (ready)
      storage.objects.set(`monbro-private/checked/${id}`, {
        bytes: new Uint8Array([1, 2, 3]),
        contentType: type,
        cacheControl: "no-store",
      });
    return id;
  }

  /**
   * The cases about sales at the first branch (`PlantedWorld["moneyCases"]`; B30, M19, S07; 0062, 0063), written by the
   * server's own code. Each side's words and photos are its own and Studio's three roles': no shop reads its customer's,
   * nor that customer's case, payment or name, and no customer what a shop was asked or answered (T9).
   */
  async function plantMoneyCases(): Promise<
    Pick<PlantedWorld, "moneyCases"> &
      Pick<PlantedWorld["refunds"], "waiting"> &
      Pick<PlantedWorld["corrections"], "onCase">
  > {
    const admin = studioUsers["studio.admin"];
    const requestId = `req_${randomBytes(16).toString("base64url")}`;
    const said = (label: string, ...readers: readonly Reading[]) => {
      const sentinel = nameSentinel(label, []);
      sentinels.push({ ...sentinel, alsoTo: [...readers, ONE_MONEY_CASE] });
      return sentinel.name;
    };
    const named = (label: string, forms: readonly string[], ...readers: readonly Reading[]) =>
      sentinels.push({ ...shopSentinel(label, [...forms], []), alsoTo: readers });
    const photo = async (label: string, shops: boolean, reader: Reading) => {
      const id = random("upl");
      named(label, [id], reader, ONE_MONEY_CASE);
      await sql`
        INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                                width, height, small_copy, url_expires_at, created_at, ready_at, updated_at)
        VALUES (${id}, ${shops ? merchant : null}, ${shops ? staffUsers["staff.owner"] : owner}, 'case_evidence',
                'image/jpeg', 120000, 'ready', 54321, 1200, 900, true, ${AT}, ${DAY_BEFORE}, ${AT}, ${AT})`;
      privateCopies(id);
      return id;
    };
    const theirs = await photo("the owning buyer's photo in their case about a payment", false, OWNER_CASES);
    const shops = await photo("the shop's photo in its side of the dispute", true, SHOP_CASES);
    /**
     * The case and its shop's side by their names: each side reads its own, `shops`, whose side's id is also where
     * `beside` says, and Studio both.
     */
    const known = async (
      label: string,
      id: string,
      { shops: theirs, beside }: { readonly shops: Reading; readonly beside?: Reading },
      ...readers: readonly Reading[]
    ): Promise<PlantedWorld["moneyCases"][MoneyCaseOf]> => {
      const [row] = await sql<{ reference: string; side: string; sides: string }[]>`
        SELECT c.reference, b.id AS side, b.reference AS sides
        FROM app.support_case c JOIN app.branch_case b ON b.case_id = c.id WHERE c.id = ${id}`;
      if (row === undefined) throw new Error(`privacy: ${label} has no shop's side`);
      named(label, [id, row.reference], ...readers, MONEY_CASES);
      named(`the shop's side of ${label}`, [row.side], theirs, ...(beside === undefined ? [] : [beside]));
      named(`the shop's reference of ${label}`, [row.sides], theirs, ONE_MONEY_CASE);
      return { id, side: row.side };
    };
    const at = async (tx: TransactionSql) => {
      const now = await clock.sample(tx);
      return { now, at: new Date(Number(now.epochMicroseconds / 1000n)).toISOString() };
    };
    const held = async (tx: TransactionSql, id: string) => {
      const side = await sideOf(tx, id);
      if (side === undefined) throw new Error("privacy: a case lost its shop's side");
      return side;
    };

    // The owning buyer's, about what they paid: taken, a question the shop answered with a photo, and one that waits.
    const dispute = random("cas");
    await sql.begin(async (tx) => {
      const { now, at: opened } = await at(tx);
      const statement = said("what the owning buyer wrote about the sale", OWNER_CASES);
      const about = { payment_id: payments.paid.id, problem: "defective" } as const;
      const facts = { id: dispute, userId: owner, kind: "payment_problem", openedBy: "buyer" } as const;
      await insertCase(tx, { ...facts, payment: about, statement, at: opened });
      const step = await addEvent(tx, dispute, { kind: "opened", text: statement, photos: 1, operatorId: null }, now);
      await attachEvidence(tx, dispute, [theirs], step, now);
      const [sale] = await tx<{ order_id: string }[]>`
        SELECT order_id FROM app.payment WHERE id = ${payments.paid.id}`;
      if (sale === undefined) throw new Error("privacy: the owning buyer's payment has no order");
      const shop = { id: branch, merchantId: merchant };
      const order = sale.order_id;
      await openSide(tx, { caseId: dispute, branch: shop, kind: "dispute", orderId: order }, requestId, now);
      await addEvent(tx, dispute, { kind: "taken", text: null, photos: 0, operatorId: admin }, now);
      await bumpCase(tx, dispute, now, tx`state = 'in_review', assignee_id = ${admin}`);
      await takeSide(tx, await held(tx, dispute), admin, now);
      const asks = { question: true, operatorId: admin, requestId };
      const first = said("Mon Bro's first question to the shop", SHOP_CASES);
      await writeToSide(tx, await held(tx, dispute), { text: first, ...asks }, now);
      const answer = said("the shop's answer about the sale", SHOP_CASES);
      const words = { text: answer, photoIds: [shops], staffId: staffUsers["staff.owner"] };
      await answerFromSide(tx, await held(tx, dispute), words, now);
      const second = said("Mon Bro's second question to the shop", SHOP_CASES);
      await writeToSide(tx, await held(tx, dispute), { text: second, ...asks }, now);
      const note = said("Studio's internal note on the dispute");
      await addEvent(tx, dispute, { kind: "note", text: note, photos: 0, operatorId: admin }, now);
    });

    /** The owning buyer's about another payment, which its shop answered: ready to be decided. */
    const answered = async (
      label: string,
      payment: PlantedPayment,
      place: { readonly shop: { readonly id: string; readonly merchantId: string }; readonly shops: Reading } = {
        shop: { id: branch, merchantId: merchant },
        shops: SHOP_CASES,
      },
    ) => {
      const id = random("cas");
      const order = await sql.begin(async (tx) => {
        const { now, at: opened } = await at(tx);
        const statement = said(`what the owning buyer wrote (${label})`, OWNER_CASES);
        const about = { payment_id: payment.id, problem: "different" } as const;
        const facts = { id, userId: owner, kind: "payment_problem", openedBy: "buyer" } as const;
        await insertCase(tx, { ...facts, payment: about, statement, at: opened });
        await addEvent(tx, id, { kind: "opened", text: statement, photos: 0, operatorId: null }, now);
        const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.payment WHERE id = ${payment.id}`;
        if (its === undefined) throw new Error(`privacy: ${label} has no order`);
        const side = { branch: place.shop, kind: "dispute", orderId: its.order_id } as const;
        await openSide(tx, { caseId: id, ...side }, requestId, now);
        const question = said(`Mon Bro's question to the shop (${label})`, place.shops);
        const asks = { text: question, question: true, operatorId: admin, requestId };
        await writeToSide(tx, await held(tx, id), asks, now);
        const text = said(`the shop's answer (${label})`, place.shops);
        await answerFromSide(tx, await held(tx, id), { text, photoIds: [], staffId: staffUsers["staff.owner"] }, now);
        return its.order_id;
      });
      return { id, order, shops: place.shops };
    };
    const byAdmin = { operatorId: admin, requestId };
    /** That case decided now, its product handed over before: the words of each side, and the reason Studio's alone. */
    const decide = async (
      tx: TransactionSql,
      { id, order: orderId, shops: theirs }: Awaited<ReturnType<typeof answered>>,
      decision: "supplied_as_agreed" | "given_back",
    ) => {
      const { now, at: when } = await at(tx);
      const sold = await lockOrder(tx, orderId);
      if (!sold.handedOver) await handOver(tx, sold, now);
      const order = await lockOrder(tx, orderId);
      const { refundXof, shopLosesXof, shopOwesXof } = await wouldGiveBack(tx, order);
      const preview = random("dpv");
      await tx`
        INSERT INTO app.case_decision_preview (id, case_id, operator_id, refund_xof, shop_loses_xof, shop_owes_xof,
                                               still_held_by, created_at, expires_at)
        VALUES (${preview}, ${id}, ${admin}, ${refundXof}, ${shopLosesXof}, ${shopOwesXof}, '{}', ${when},
                ${when}::timestamptz + interval '10 minutes')`;
      const back = decision === "given_back";
      const debt = back ? await giveBack(tx, order, id, now) : null;
      if (debt !== null) await openDebtCase(tx, debt, now);
      const toShop = said(`what Mon Bro wrote to the shop as it decided (${decision})`, theirs);
      const money = { outcome: decision, notPaidXof: back ? shopLosesXof : 0 };
      await decideSide(tx, await held(tx, id), money, { message: toShop, ...byAdmin }, now);
      const toBuyer = said(`what Mon Bro wrote to the buyer as it decided (${decision})`, OWNER_CASES);
      await addEvent(tx, id, { kind: "resolved", text: toBuyer, photos: 0, operatorId: admin }, now);
      await bumpCase(
        tx,
        id,
        now,
        tx`state = 'resolved', outcome = 'closed', decision = ${decision}, decision_preview_id = ${preview},
           given_back_xof = ${back ? refundXof : 0}, product = ${back ? "returned" : null},
           resolution_message = ${toBuyer}, resolution_reason = ${said(`why Mon Bro decided so (${decision})`)},
           resolved_by = ${admin}, resolved_at = ${when}`,
      );
      return { now, when, debt };
    };
    // Given back; its shop contested that, and had its answer (0063).
    const decided = await answered("decided", payments.returned);
    await sql.begin(async (tx) => {
      const { now } = await decide(tx, decided, "given_back");
      const statement = said("the shop's appeal", SHOP_CASES);
      const contests = { statement, staffId: staffUsers["staff.manager"] };
      if (!(await appealSide(tx, await held(tx, decided.id), contests, now)))
        throw new Error("privacy: the shop couldn't contest the decision");
      const message = said("Mon Bro's answer to the shop's appeal", SHOP_CASES);
      await answerSideAppeal(tx, await held(tx, decided.id), { message, ...byAdmin }, now);
    });
    // Found supplied as agreed, on a report made once it was handed over; reported again since (FQ145): that one holds the
    // sale's money once its shop is asked about it, which its buyer never reads. Then the first decision is contested, and
    // the shop reads that it's looked at again, never why.
    await sql.begin(async (tx) => {
      const [its] = await tx<{ order_id: string }[]>`
        SELECT order_id FROM app.payment WHERE id = ${payments.agreed.id}`;
      const { now } = await at(tx);
      if (its === undefined || !(await handOver(tx, await lockOrder(tx, its.order_id), now)))
        throw new Error("privacy: the sale to report again wasn't handed over");
    });
    const reopened = await answered("reopened", payments.agreed);
    await sql.begin((tx) => decide(tx, reopened, "supplied_as_agreed"));
    const again = await answered("again", payments.agreed);
    await sql.begin(async (tx) => {
      const { now, at: when } = await at(tx);
      const statement = said("the owning buyer's appeal against the shop", OWNER_CASES);
      await addEvent(tx, reopened.id, { kind: "appealed", text: statement, photos: 0, operatorId: null }, now);
      await reopenSide(tx, await held(tx, reopened.id), requestId, now);
      await bumpCase(
        tx,
        reopened.id,
        now,
        tx`state = 'appealed', appeal_statement = ${statement}, appealed_at = ${when}`,
      );
    });
    const undecided = await answered("undecided", payments.judged);
    // Given back though its shop had been paid: that shop owes it since, and the refund waits (0068). Asked about it since,
    // the shop has a question to answer in its case, the only one it reads, and it has given a part back.
    const paysBack = { shop: { id: paid.branch, merchantId: paid.merchant }, shops: OWNERS_CASES };
    const owing = await answered("owing", payments.paidOut, paysBack);
    const { debt } = await sql.begin((tx) => decide(tx, owing, "given_back"));
    const [owed] = await sql<{ reference: string; follows: string; its: string; refund: string; ours: string }[]>`
      SELECT s.reference, c.id AS follows, c.reference AS its, r.id AS refund, r.reference AS ours
      FROM app.shop_debt s JOIN app.support_case c ON c.debt_id = s.id JOIN app.refund r ON r.waits_for = s.id
      WHERE s.id = ${debt}`;
    if (owed === undefined || debt === null) throw new Error("privacy: the shop that was paid owes nothing");
    named("what the shop owes", [owed.reference], OWNERS_CASES, SHOPS_SUMS, ONE_MONEY_CASE);
    await repaid(owed.reference, paid.merchant);
    const [back] = await sql<{ id: string }[]>`SELECT id FROM app.shop_debt_return WHERE debt_id = ${debt}`;
    if (back === undefined) throw new Error("privacy: what the shop gave back wasn't counted");
    // Everyone names it by its reference: its id, and that of the part given back, are for nobody.
    named("the ids of what the shop owes and of the part given back", [debt, back.id]);
    await sql.begin(async (tx) => {
      const { now } = await at(tx);
      const text = said("Mon Bro's question about what the shop owes", OWNERS_CASES);
      await writeToSide(tx, await held(tx, owing.id), { text, question: true, ...byAdmin }, now);
    });
    // Given back while only the partner can say whether its shop was paid: the decision waits, and only Studio reads it.
    const recorded = await answered("recorded", payments.recorded, paysBack);
    await sql.begin(async (tx) => {
      const { now } = await at(tx);
      const back = await backNow(tx, await lockOrder(tx, recorded.order));
      if (!back.waits) throw new Error("privacy: the partner has said whether the shop was paid");
      const preview = { caseId: recorded.id, operatorId: admin, back, stillHeldBy: null };
      const { id: previewId } = await keepPreview(tx, preview, now);
      // Studio reads the first in the case's history; the others are for nobody until the decision is applied.
      const message = said("what the buyer will read of the decision that waits");
      const shops = nameSentinel("what the shop will read of the decision that waits", []);
      const why = nameSentinel("why the decision that waits was made", []);
      sentinels.push(shops, why);
      const words = { message, shopMessage: shops.name, reason: why.name };
      const decision = { decision: "given_back", previewId, operatorId: admin, product: "returned" } as const;
      await recordDecision(tx, recorded.id, { ...decision, ...words }, now);
    });
    // No worker runs here with a partner: what's owed back is never sent, and nothing is said of that payout.
    await sql`DELETE FROM app.job WHERE kind = 'case_decision.apply' AND subject_id = ${recorded.id}`;
    await sql`DELETE FROM app.job WHERE kind = 'refund.follow' AND subject_id IN (
      SELECT r.id FROM app.refund r JOIN app.payment p ON p.debit_id = r.debit_id
      WHERE p.id IN (${payments.returned.id}, ${payments.paidOut.id}))`;

    // The shop's own, about a sale to the other buyer, who reads nothing of it.
    const sale = random("cas");
    await sql.begin(async (tx) => {
      const { now, at: opened } = await at(tx);
      const statement = said("what the shop wrote about its sale", SHOP_CASES);
      const manager = staffUsers["staff.manager"];
      const facts = { id: sale, kind: "shop_sale", openedBy: "shop", openerId: manager } as const;
      await insertCase(tx, { ...facts, statement, at: opened });
      await addEvent(tx, sale, { kind: "opened", text: statement, photos: 0, operatorId: null }, now);
      const [sold] = await tx<{ order_id: string }[]>`
        SELECT order_id FROM app.payment WHERE id = ${payments.others.id}`;
      if (sold === undefined) throw new Error("privacy: the other buyer's payment has no order");
      const side = {
        ...({
          caseId: sale,
          branch: { id: branch, merchantId: merchant },
          kind: "sale",
          orderId: sold.order_id,
        } as const),
        shops: { staffId: manager, statement, photoIds: [] },
      };
      await openSide(tx, side, requestId, now);
    });
    // One of the owner's shop that's paid, about the payout it received, which its finance opened.
    const payout = random("cas");
    await sql.begin(async (tx) => {
      const { now, at: opened } = await at(tx);
      const statement = said("what the shop's finance wrote about its payout", PAYOUT_CASES);
      const staffId = staffUsers["staff.finance"];
      const facts = { id: payout, kind: "shop_payout", openedBy: "shop", openerId: staffId } as const;
      await insertCase(tx, { ...facts, statement, at: opened });
      await addEvent(tx, payout, { kind: "opened", text: statement, photos: 0, operatorId: null }, now);
      const side = { kind: "payout", orderId: null, payoutId: payouts.received.id } as const;
      const by = { staffId, statement, photoIds: [] };
      await openSide(
        tx,
        { caseId: payout, branch: { id: paid.branch, merchantId: paid.merchant }, ...side, shops: by },
        requestId,
        now,
      );
    });

    /** The case the taking back of a payment opened (0064): Studio's, and in its own words the shop's; never the buyer's. */
    const recovery = async (label: string, payment: PlantedPayment, ...readers: readonly Reading[]) => {
      const [its] = await sql<{ id: string }[]>`
        SELECT id FROM app.support_case WHERE payment_id = ${payment.id} AND kind = 'money_recovery'`;
      if (its === undefined) throw new Error(`privacy: ${label} wasn't opened`);
      return known(label, its.id, { shops: SHOP_CASES }, ONE_PAYMENT, ...readers);
    };
    const recovering = await recovery("the case about the money that's missing", payments.lost);
    const recovered = await recovery("the case about the payment taken back whole", payments.undone);
    const bearing = await recovery("the case about the payment nobody bears yet", payments.bearing, HELD_SALES);
    const borne = await recovery(
      "the case about the payment whose loss waits",
      payments.borne,
      HELD_SALES,
      CORRECTIONS,
    );
    const settled = await recovery("the case about the payment that its shop bears a part of", payments.settled);
    /**
     * Who bears it, proposed by finance through the server's own code, then answered by the admin, or left to
     * decideStudioCorrection's row. Its shop and support read the words of one that's approved, and no other's.
     */
    const corrected = async (
      of: "bearing" | "borne" | "settled",
      caseId: string,
      kind: "shop_bears" | "loss",
      answer: "refuse" | "approve" | "wait",
    ) => {
      const its = `the correction on the ${of} case (${kind})`;
      const readers = answer === "wait" ? [CASE_CORRECTIONS, CORRECTIONS] : [CASE_CORRECTIONS];
      const written = (what: string, ...more: readonly Reading[]) => {
        const words = nameSentinel(`${what} of ${its}`, []);
        sentinels.push({ ...words, alsoTo: [...readers, ...more] });
        return words.name;
      };
      const approved = answer === "approve";
      const id = await sql.begin(async (tx) => {
        const { now } = await at(tx);
        const said = {
          operatorId: studioUsers["studio.finance"],
          reason: written("why"),
          shopMessage: written("the words to the shop", ...(approved ? [ONE_MONEY_CASE, SHOP_CASES] : [])),
        };
        if (!(await proposeForCase(tx, caseId, kind, said, now))) throw new Error(`privacy: ${its} isn't an option`);
        await bumpCase(tx, caseId, now);
        const [made] = await tx<[{ id: string; reference: string }]>`
          SELECT id, reference FROM app.correction WHERE case_id = ${caseId} AND state = 'proposed'`;
        named(its, [made.id], ...readers);
        // The case that ends says by which.
        const ends = approved && kind === "loss" ? [ONE_MONEY_CASE] : [];
        named(`the reference of ${its}`, [made.reference], ...readers, ...ends);
        return made.id;
      });
      if (answer !== "wait")
        await sql.begin(async (tx) => {
          const held = await lockCorrection(tx, id);
          if (held === undefined) throw new Error(`privacy: ${its} went missing`);
          const { now } = await at(tx);
          const by = { operatorId: admin, reason: written(`why the admin says ${answer}`) };
          if (approved) await approveForCase(tx, caseId, held, by, requestId, now);
          else await refuseForCase(tx, caseId, held, by, now);
        });
      return id;
    };
    await corrected("bearing", bearing.id, "loss", "refuse");
    const onCase = await corrected("borne", borne.id, "loss", "wait");
    // Its shop bears what it had, then nobody the rest.
    await corrected("settled", settled.id, "shop_bears", "approve");
    await corrected("settled", settled.id, "loss", "approve");
    // The partner's written answer and a picture of it, which finance and an administrator attached with what they show.
    for (const [role, type] of [
      ["studio.finance", "application/pdf"],
      ["studio.admin", "image/jpeg"],
    ] as const) {
      const proof = await plantProof(role, type, true);
      await sql.begin(async (tx) => {
        const { now } = await at(tx);
        const words = { text: said(`what the proof of ${role} shows`), photos: 0, proofs: 1 };
        const step = { kind: "note", ...words, operatorId: studioUsers[role] } as const;
        const eventPosition = await addEvent(tx, recovering.id, step, now);
        await attachProofs(tx, recovering.id, [proof], { eventPosition, operatorId: studioUsers[role] }, now);
        await bumpCase(tx, recovering.id, now);
      });
    }
    const owners = (label: string, id: string, ...more: readonly Reading[]) =>
      known(
        label,
        id,
        id === owing.id || id === recorded.id
          ? { shops: OWNERS_CASES }
          : { shops: SHOP_CASES, ...(more.length === 0 ? {} : { beside: BLOCKED_CASES }) },
        { roles: ["buyer.owner"], onlyIn: [...OWNER_CASE_READS, ...MY_PAYMENT] },
        STUDIO_ACCOUNTS,
        ONE_PAYMENT,
        ONE_REFUND,
        DECISION_PREVIEWS,
        ...more,
      );
    // Nobody came for what the owning buyer collects of a plan by its last day, which Mon Bro follows from then (0098;
    // FQ135): theirs in Studio and that shop's alone. They read nothing of it.
    const uncollected = random("cas");
    await sql.begin(async (tx) => {
      const { collected, places } = campaigns;
      const [its] = await tx<{ order_id: string; deadline: Date }[]>`
        SELECT p.order_id, r.deadline FROM app.payment p, app.reservation r
        WHERE p.id = ${places.counted.payment} AND r.id = ${collected.reservation}`;
      if (its === undefined) throw new Error("privacy: the owning buyer collects nothing of a plan");
      const sampled = await clock.sample(tx);
      const now = Object.assign({}, sampled, { epochMicroseconds: BigInt(its.deadline.getTime()) * 1000n });
      const facts = { id: uncollected, kind: "purchase_not_collected", openedBy: "studio", userId: owner } as const;
      await insertCase(tx, { ...facts, payment: { payment_id: places.counted.payment }, at: isoOf(now) });
      await addEvent(tx, uncollected, { kind: "opened", text: null, photos: 0, operatorId: null }, now);
      const side = { branch: paysBack.shop, kind: "not_collected", orderId: its.order_id } as const;
      await openSide(tx, { caseId: uncollected, ...side }, requestId, now);
    });
    const refundOwed = { roles: ["buyer.owner"], onlyIn: MY_PAYMENT } as const;
    named(
      "the refund that waits for its shop's money",
      [owed.refund, owed.ours],
      refundOwed,
      ONE_PAYMENT,
      REFUNDS,
      ONE_MONEY_CASE,
    );
    named("the case about what the shop owes", [owed.follows, owed.its], MONEY_CASES, ONE_PAYMENT);
    const owes = await owners("the owning buyer's case whose shop was paid", owing.id);
    // Those that aren't resolved hold their sale's money (S11).
    const moneyCases = {
      dispute: await owners("the owning buyer's case about what they paid", dispute, HELD_SALES),
      decided: await owners("the owning buyer's decided case", decided.id),
      undecided: await owners("the owning buyer's case that waits for a decision", undecided.id, HELD_SALES),
      reopened: await owners("the owning buyer's case whose decision they contested", reopened.id, HELD_SALES),
      again: await owners("the owning buyer's later report of that sale", again.id, HELD_SALES),
      sale: await known("the shop's case about its sale", sale, { shops: SHOP_CASES, beside: BLOCKED_CASES }),
      recovering,
      recovered,
      bearing,
      borne,
      settled,
      payout: await known(
        "the shop's case about its payout",
        payout,
        { shops: PAYOUT_CASES, beside: SHOPS_PAYOUT },
        ONE_PAYOUT,
      ),
      owing: owes,
      following: { id: owed.follows, side: owes.side },
      recorded: await owners("the owning buyer's case whose decision waits", recorded.id),
      uncollected: await known(
        "the case of what nobody collected",
        uncollected,
        { shops: OWNERS_CASES },
        STUDIO_ACCOUNTS,
      ),
    };
    return { moneyCases, onCase, waiting: { id: owed.refund, reference: owed.ours } };
  }

  /**
   * What the owning buyer's purchase saved (`PlantedWorld["savings"]`; B27; 0055), as createReservation and
   * redeemPurchase write it: another approved merchant's price of the same pack counted as they reserved, at the
   * branch of `seller.offer_holder_lost_eligibility`. That price, whose day is over, its time, the shop's name as it
   * was then and what they saved are the buyer's, in Mes économies alone. Neither shop learns it was measured against
   * the other.
   */
  async function plantSaved(): Promise<PlantedWorld["savings"]> {
    const [bought] = await sql<{ id: string; purchase_id: string; paid: string; at: Date }[]>`
      SELECT p.reservation_id AS id, p.id AS purchase_id, d.paid_at_counter_xof::text AS paid, d.handed_over_at AS at
      FROM app.review w JOIN app.purchase p ON p.id = w.purchase_id JOIN app.redemption d ON d.purchase_id = p.id
      WHERE w.id = ${requests.storefront.reviews.visible}`;
    if (!bought) throw new Error("privacy: the reviewed purchase wasn't handed over");
    const elsewhere = requests.offerShops["seller.offer_holder_lost_eligibility"].branch;
    const theirs = { roles: ["buyer.owner"], onlyIn: ["getMySavings"] } as const;
    const label = "what the owning buyer saved";
    // The price it makes, a sum, holds no planted number or code.
    const saved = drawnBeside(
      () => amountSentinel(label, ["buyer.owner"]),
      (amount) => Number(bought.paid) + amount,
    );
    const amount = Number(bought.paid) + saved.amount;
    const name = nameSentinel(`the name kept of the shop ${label} is measured against`, ["buyer.owner"]);
    const [id, person] = [random("prc"), random("usr")];
    const when = new Date(bought.at.getTime() - randomInt(4, 20) * 3_600_000 - randomInt(1, 3_600_000)).toISOString();
    sentinels.push(
      { ...saved, onlyIn: theirs.onlyIn },
      { ...name, onlyIn: theirs.onlyIn },
      { ...shopSentinel(`the price ${label} is measured against`, [String(amount)], []), alsoTo: theirs },
      { ...shopSentinel(`the time of the price ${label} is measured against`, [when], []), alsoTo: theirs },
      shopSentinel(`the id of the price ${label} is measured against`, [id], []),
      shopSentinel(`the confirmer's id of the price ${label} is measured against`, [person], []),
    );
    const said = {
      version: 1,
      availability: "in_stock",
      amount_xof: amount,
      amount_version: 1,
      catalog_version: 1,
      confirmed_at: when,
    };
    await sql.begin(async (tx) => {
      await tx`INSERT INTO app.retail_quote
               ${tx({ id, branch_id: elsewhere, variant_id: catalog.variant, ...said })}`;
      await tx`INSERT INTO app.retail_quote_version
               ${tx({ quote_id: id, ...said, person_id: person, request_id: random("req") })}`;
      await tx`
        INSERT INTO app.price_reference (reservation_id, price_id, price_version, shop_name, zone_id, zone_name)
        SELECT ${bought.id}, ${id}, 1, ${name.name}, z.id, z.name
        FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${elsewhere}`;
      await tx`INSERT INTO app.saving ${tx({
        purchase_id: bought.purchase_id,
        calculation: 1,
        reference_xof: amount,
        paid_xof: Number(bought.paid),
        saved_xof: saved.amount,
        recorded_at: bought.at,
      })}`;
    });
    return { shopName: name.name, saved: saved.amount, purchase: bought.purchase_id };
  }

  /**
   * What buyers keep (`PlantedWorld["favourites"]`; B26; 0054), as saveFavourite writes it. A favourite's id and time are
   * its buyer's alone, in their list, and in the answer to keeping it again: no shop learns who keeps it. The one of a
   * shop whose page isn't published is for no one, not even its buyer, until it is (T7).
   */
  async function plantFavourites(counted: string): Promise<PlantedWorld["favourites"]> {
    const keep = async (
      label: string,
      user_id: string,
      what: { readonly variant_id: string } | { readonly branch_id: string },
      readers: readonly Role[],
      onlyIn: readonly string[] = ["listMyFavourites"],
    ): Promise<{ readonly id: string; readonly savedMs: number }> => {
      const id = random("fav");
      const savedMs = Date.parse(AT) + randomInt(1, 86_400_000);
      const saved_at = new Date(savedMs).toISOString();
      sentinels.push(
        { ...shopSentinel(`${label}'s id`, [id], readers), onlyIn },
        { ...shopSentinel(`${label}'s time`, [saved_at], readers), onlyIn },
      );
      await sql`INSERT INTO app.favourite ${sql({ id, user_id, saved_at, ...what })}`;
      return { id, savedMs };
    };
    const { variant, sentinel } = await plantFollowed();
    sentinels.push(sentinel);
    const [mine, theirs, page] = [["buyer.owner"], ["buyer.other"], { branch_id: requests.branch }] as const;
    // The matrix keeps these two again (saveFavourite), which answers them as they were kept.
    const again = ["listMyFavourites", "saveFavourite"];
    const pack = await keep("the owning buyer's favourite pack", owner, { variant_id: counted }, mine, again);
    const shop = await keep("the owning buyer's favourite shop", owner, page, mine, again);
    const hidden = await keep("the favourite of a shop whose page isn't published", owner, { branch_id: branch }, []);
    const removing = await keep("the owning buyer's favourite to remove", owner, { variant_id: variant }, mine);
    const others = await keep("the other buyer's favourite", other, { variant_id: catalog.variant }, theirs);
    const nobodys = await keep("the favourite of an account that plays no role", nobody, page, []);
    return {
      pack: pack.id,
      shop: shop.id,
      hidden: hidden.id,
      removing: removing.id,
      others: others.id,
      nobodys: nobodys.id,
      cursor: `${String(pack.savedMs)}000:${pack.id}`,
    };
  }

  /**
   * How many times this month the first branch's page was opened, and the requests place's, with their products: the
   * first's owner's and manager's to read, in its audience alone; the other's nobody's here, its own having neither
   * role (ADR-099; T9, T20).
   */
  async function plantOpened(): Promise<void> {
    const its: Reading = { roles: ["staff.owner", "staff.manager"], onlyIn: ["getShopAudience"] };
    for (const [branch_id, name, more] of [
      [branch, "the first branch", { alsoTo: its }],
      [requests.branch, "the requests place", {}],
    ] as const) {
      const [visits, views] = [priceSentinel(`visits of ${name}`, []), priceSentinel(`products opened of ${name}`, [])];
      sentinels.push({ ...visits, ...more }, { ...views, ...more });
      await sql`
        INSERT INTO app.storefront_day (branch_id, day, visits, product_views)
        VALUES (${branch_id}, (pg_catalog.clock_timestamp() AT TIME ZONE 'Africa/Ouagadougou')::date,
                ${visits.amount}, ${views.amount})`;
    }
  }

  /** The prices the requests place lowered (`cutPrice`). */
  async function plantLowered(): Promise<PlantedWorld["lowered"]> {
    const { before, amount } = await cutPrice("a price lowered");
    const held = await cutPrice("a price cut by more than half", "held");
    const shown = await cutPrice("a price cut by more than half that Studio shows", "shown");
    return { before, amount, held: held.id, shown: shown.id };
  }

  /**
   * A price the requests place lowered, as confirmBranchPrices writes it: said twelve hours before, then again for less,
   * moments before this world was made, so it counts and it's the news of who follows the place (ADR-099, FQ163). What it
   * asks now is everyone's; what it asked before, only theirs, in their news. Cut by more than half (`large`), it waits for
   * Studio, which reads both: what it asked before is no follower's, but for the one Studio shows them.
   */
  async function cutPrice(what: string, large?: "held" | "shown") {
    const { variant, sentinel } = await plantFollowed();
    const [now] = await sql<{ ms: string }[]>`
      SELECT (EXTRACT(EPOCH FROM pg_catalog.clock_timestamp()) * 1000)::int8::text AS ms`;
    const at = (ago: number) => new Date(Number(now?.ms) - ago).toISOString();
    const [first, second] = [at(12 * 3_600_000 + randomInt(1, 60_000)), at(randomInt(1, 60_000))];
    const readers: readonly Role[] = ["seller.eligible_branch"];
    const amount = priceSentinel(what, readers);
    // Nine digits, so more than twice as much; or eight, drawn again until it's twice as much at most.
    let before = priceSentinel(`${what}: the price before it`, [], large !== undefined);
    while (large === undefined && (before.amount <= amount.amount || before.amount > 2 * amount.amount))
      before = priceSentinel(`${what}: the price before it`, []);
    const [id, person] = [random("prc"), random("usr")];
    const told: Reading = { roles: ["buyer.owner"], onlyIn: ["listMyShopNews"] };
    const saidTo = large === undefined ? [told] : large === "held" ? [PRICE_DROPS] : [PRICE_DROPS, told];
    sentinels.push(
      sentinel,
      { ...amount, alsoTo: [PRICES_IN_PUBLIC, ...saidTo] },
      { ...before, alsoTo: saidTo },
      { ...shopSentinel(`${what}: its time`, [second], readers), alsoTo: [PRICES_IN_PUBLIC, ...saidTo] },
      shopSentinel(`${what}: the time of the price before it`, [first], []),
      { ...shopSentinel(`${what}: its id`, [id], []), alsoTo: [PRICES_IN_PUBLIC, ...saidTo] },
      shopSentinel(`${what}: by whom`, [person], []),
    );
    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                        registered_at, updated_at, version)
        VALUES (${random("bpr")}, ${requests.branch}, ${variant}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
      const said = (version: number, amount_xof: number, confirmed_at: string) => ({
        ...{ version, availability: "in_stock", amount_xof, amount_version: version, catalog_version: 1, confirmed_at },
      });
      const [one, two] = [said(1, before.amount, first), said(2, amount.amount, second)];
      const kept = (row: ReturnType<typeof said>) =>
        tx`INSERT INTO app.retail_quote_version
           ${tx({ quote_id: id, ...row, person_id: person, request_id: random("req") })}`;
      await tx`INSERT INTO app.retail_quote ${tx({ id, branch_id: requests.branch, variant_id: variant, ...one })}`;
      await kept(one);
      await kept(two);
      await tx`UPDATE app.retail_quote SET ${tx(two)} WHERE id = ${id}`;
    });
    return { id, before: before.amount, amount: amount.amount };
  }

  /**
   * The owning buyer's support cases (`Cases`; slice 8), as createSupportCase and Studio's steps write them
   * (db/migrations/0032), each step by the world's admin, and the buyer's evidence uploads beside them.
   */
  async function plantCases(): Promise<Cases> {
    const admin = studioUsers["studio.admin"];
    const buyers: Role[] = ["buyer.owner", "studio.support", "studio.admin"];
    const operators: Role[] = ["studio.support", "studio.admin"];
    const ids = {
      open: random("cas"),
      reviewed: random("cas"),
      resolved: random("cas"),
      appealed: random("cas"),
      answered: random("cas"),
      requested: random("cas"),
      studio: random("cas"),
      access: random("cas"),
    };
    const uploads = { evidence: random("upl"), spare: random("upl"), pending: random("upl") };
    const words = (label: string, readers: readonly Role[]) => {
      const sentinel = nameSentinel(label, readers);
      sentinels.push(sentinel);
      return sentinel.name;
    };
    await sql.begin(async (tx) => {
      for (const [id, status] of [
        [uploads.evidence, "ready"],
        [uploads.spare, "ready"],
        [uploads.pending, "pending"],
      ] as const) {
        const ready = status === "ready";
        await tx`
          INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                                  ready_byte_size, width, height, small_copy, url_expires_at, created_at, ready_at,
                                  updated_at)
          VALUES (${id}, NULL, ${owner}, 'case_evidence', 'image/jpeg', 120000, ${status}, ${ready ? 54321 : null},
                  ${ready ? 1200 : null}, ${ready ? 900 : null}, ${ready}, ${AT}, ${DAY_BEFORE}, ${ready ? AT : null},
                  ${AT})`;
        if (ready) privateCopies(id);
      }
      const open = async (
        which: CaseOf,
        kind: string,
        studio: boolean,
        photos = 0,
        about: { readonly intent_id?: string; readonly reservation_id?: string } = {},
      ) => {
        const id = ids[which];
        const readers = studio ? operators : buyers;
        const reference = referenceSentinel(`the owning buyer's ${which} case's reference`, readers);
        sentinels.push(reference, shopSentinel(`the owning buyer's ${which} case's id`, [id], readers));
        const statement = words(`the owning buyer's ${which} case's statement`, readers);
        await tx`
          INSERT INTO app.support_case (id, reference, user_id, opened_by, opener_id, kind, intent_id, reservation_id,
                                        statement, state, version, opened_at, updated_at)
          VALUES (${id}, ${reference.reference}, ${owner}, ${studio ? "studio" : "buyer"}, ${studio ? admin : null},
                  ${kind}, ${about.intent_id ?? null}, ${about.reservation_id ?? null}, ${statement}, 'open', 1, ${AT},
                  ${AT})`;
        await tx`
          INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
          VALUES (${id}, 1, 'opened', ${AT}, ${statement}, ${photos}, ${studio ? admin : null})`;
        return id;
      };
      const step = (id: string, position: number, kind: string, text: string | null) =>
        tx`INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
           VALUES (${id}, ${position}, ${kind}, ${AT}, ${text}, 0, ${kind === "appealed" ? null : admin})`;
      const resolved = async (id: string, which: CaseOf) => {
        const message = words(`the words to the buyer resolving the ${which} case`, buyers);
        const reason = words(`the internal reason resolving the ${which} case`, operators);
        await step(id, 2, "resolved", message);
        await tx`
          UPDATE app.support_case
          SET state = 'resolved', outcome = 'closed', resolution_message = ${message}, resolution_reason = ${reason},
              resolved_by = ${admin}, resolved_at = ${AT}, version = 2
          WHERE id = ${id}`;
      };

      const evidence = await open("open", "deletion_request", false, 1);
      await tx`
        INSERT INTO app.support_case_photo (case_id, upload_id, position, event_position, attached_at)
        VALUES (${evidence}, ${uploads.evidence}, 1, 1, ${AT})`;

      // About what they reserved at a price of the day: Studio reads its reference, its branch and its amount.
      const reviewed = await open("reviewed", "other", false, 0, { reservation_id: priced.price.reservation });
      await step(reviewed, 2, "taken", null);
      await tx`UPDATE app.support_case SET state = 'in_review', assignee_id = ${admin}, version = 2 WHERE id = ${reviewed}`;
      await step(reviewed, 3, "note", words("Studio's internal note on the reviewed case", operators));
      await step(reviewed, 4, "support_message", words("Studio's words to the buyer on the reviewed case", buyers));
      await tx`UPDATE app.support_case SET version = 3 WHERE id = ${reviewed}`;

      await resolved(await open("resolved", "other", false), "resolved");

      const appealed = await open("appealed", "other", false);
      await resolved(appealed, "appealed");
      const contest = words("the owning buyer's appeal of the appealed case", buyers);
      await step(appealed, 3, "appealed", contest);
      await tx`UPDATE app.support_case SET state = 'appealed', appeal_statement = ${contest}, appealed_at = ${AT}, version = 3
               WHERE id = ${appealed}`;

      const answered = await open("answered", "other", false);
      await resolved(answered, "answered");
      const appeal = words("the owning buyer's appeal of the answered case", buyers);
      await step(answered, 3, "appealed", appeal);
      await tx`UPDATE app.support_case SET state = 'appealed', appeal_statement = ${appeal}, appealed_at = ${AT}, version = 3
               WHERE id = ${answered}`;
      const answer = words("Studio's answer to the answered case's appeal", buyers);
      await step(answered, 4, "appeal_answered", answer);
      await tx`
        UPDATE app.support_case
        SET state = 'resolved', appeal_answer = ${answer},
            appeal_reason = ${words("the internal reason answering the answered case's appeal", operators)},
            answered_by = ${admin}, answered_at = ${AT}, version = 4
        WHERE id = ${answered}`;

      await open("requested", "other", false, 0, { intent_id: requests.catalog });

      await open("studio", "account_recovery", true);

      await open("access", "other", true);
    });
    return { ...ids, attached: uploads.evidence, spare: uploads.spare, pending: uploads.pending };
  }

  /** The owning buyer's account's accesses (`Accounts`; db/migrations/0033), through the `access` case. */
  async function plantAccesses(): Promise<Accounts> {
    const accesses = {
      ...{ support: random("acs"), admin: random("acs"), ended: random("acs"), closed: random("acs") },
      dispute: random("acs"),
    };
    // Finance reads the case about what they paid, and never what was done through its buyer's account (T13).
    const historyOfOne: Reading = { ...ONE_MONEY_CASE, roles: STUDIO_CASES.roles };
    const caseReference = await sql.begin(async (tx) => {
      for (const [which, role, ago, caseId] of [
        ["ended", "studio.support", "2 hours", cases.access],
        ["support", "studio.support", "0 seconds", cases.access],
        ["admin", "studio.admin", "0 seconds", cases.access],
        ["closed", "studio.support", "0 seconds", cases.studio],
        ["dispute", "studio.support", "2 hours", moneyCases.dispute.id],
      ] as const) {
        // Read through the access while it lasts by its operator alone; in its case's history by both.
        const live = which === "support" || which === "admin";
        const reason = nameSentinel(`the reason ${role} gave opening the account (${which})`, live ? [role] : []);
        sentinels.push({
          ...reason,
          ...(live ? { onlyIn: STUDIO_ACCOUNT_READS } : {}),
          alsoTo: [STUDIO_CASES, historyOfOne],
        });
        const [opened] = await tx<{ t: string }[]>`
          SELECT (pg_catalog.clock_timestamp() - ${ago}::interval)::text AS t`;
        if (opened === undefined) throw new Error("privacy: no clock");
        await tx`
          INSERT INTO app.account_access (id, user_id, case_id, operator_id, reason, opened_at, expires_at)
          VALUES (${accesses[which]}, ${owner}, ${caseId}, ${studioUsers[role]}, ${reason.name}, ${opened.t},
                  ${opened.t}::timestamptz + interval '1 hour')`;
        await tx`
          INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
          SELECT ${caseId}, MAX(position) + 1, 'account_action', ${opened.t}, ${reason.name}, 0, ${studioUsers[role]}
          FROM app.support_case_event WHERE case_id = ${caseId}`;
        await tx`UPDATE app.support_case SET version = version + 1 WHERE id = ${caseId}`;
      }
      const [row] = await tx<{ reference: string }[]>`
        SELECT reference FROM app.support_case WHERE id = ${cases.access}`;
      if (row === undefined) throw new Error("privacy: the access case wasn't planted");
      return row.reference;
    });
    return { digits: ownerPhone.e164.slice(-6), reference: ownerReference.reference, caseReference, accesses };
  }

  // The month's AI spending (S01, S14; ai §15.3; FQ98): the server's month past 80 %, its 50 and 80 %
  // crossings at the planting, so getStudioAiBudget answers both crossing times and getStudioOverview
  // carries S01's line for admin and finance. One row for the whole database: the first world planting
  // it removes it, after every part (`GATE`); a month that already had a row is left as it was.
  const spending = await sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    const at = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
    const planted = await tx`
      INSERT INTO app.ai_budget_month (month, limit_usd_micros, spent_usd_micros, crossed_50_at, crossed_80_at,
                                       created_at, changed_at)
      VALUES (${monthOf(now.epochMicroseconds)}, ${MONTHLY_LIMIT_USD_MICROS}, ${(MONTHLY_LIMIT_USD_MICROS / 5) * 4},
              ${at}, ${at}, ${at}, ${at})
      ON CONFLICT (month) DO NOTHING RETURNING month`;
    const [held] = await tx<{ past: boolean }[]>`
      SELECT spent_usd_micros * 5 >= limit_usd_micros * 4 AS past FROM app.ai_budget_month
      WHERE month = ${monthOf(now.epochMicroseconds)}`;
    if (held?.past !== true) throw new Error("privacy: the month's AI spending isn't past 80 %");
    return planted.length === 1 ? monthOf(now.epochMicroseconds) : null;
  });

  // S13's AI overview (ai §17; docs/plans/stage-2a-studio-ai.md section 2): a live language call, its cache
  // answer and the test adapter's embedding at the planting, so getStudioAiUsage answers every grouping; in
  // the private offer's mode, whose usage no flow test counts across the table. Usage rows are append-only,
  // kept as every other is.
  await sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    const at = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
    for (const [role, provider, model, outcome, version] of [
      ["language", "cloudflare_workers_ai", "@cf/privacy/world", "ok", 1],
      ["language", "cloudflare_workers_ai", "@cf/privacy/world", "cache_hit", 1],
      ["embedding", "fake", "fake", "ok", null],
    ] as const) {
      await tx`
        INSERT INTO app.ai_usage (id, mode, role, provider, model, prompt_version, response_version, input_tokens,
                                  output_tokens, audio_ms, latency_ms, outcome, cost_usd_micros, at)
        VALUES (${random("aiu")}, 'merchant_private_offer', ${role}, ${provider}, ${model}, ${version}, ${version},
                ${outcome === "cache_hit" ? 0 : 40}, ${role === "language" && outcome === "ok" ? 6 : 0}, 0,
                ${outcome === "cache_hit" ? 3 : 120}, ${outcome}, 0, ${at})`;
    }
  });

  // S13's demand pages (ai §17; cat §13.3; FQ94; docs/plans/stage-2a-studio-ai.md section 4): this month, a
  // term three accounts searched in the world's category, which Studio's admin and support read, one two
  // accounts searched, which no one reads, and one report that a request isn't for the shop.
  const searched = letters(5);
  const tooFew = letters(5);
  sentinels.push(
    {
      label: "a term three accounts searched in vain",
      forms: [searched],
      visibleTo: ["studio.admin", "studio.support"],
      onlyIn: ["listStudioUnmetSearches"],
    },
    { label: "a term two accounts searched in vain", forms: [tooFew], visibleTo: [] },
  );
  const searchedName = nameSentinel("a person's name searched in vain", []);
  const searchedPhone = phoneSentinel("a phone searched in vain");
  sentinels.push(searchedName, searchedPhone);
  // S01's count of the shops' words reported (ADR-092), for those who may list them: a field of its own beside the queues.
  sentinels.push({
    label: "the overview's count of the shops' words reported",
    forms: [`"details_reports":`],
    visibleTo: ["studio.admin", "studio.support"],
    onlyIn: ["getStudioOverview"],
  });
  // Of the Plans d'achat somebody reported (FQ186).
  sentinels.push({
    label: "the overview's count of the Plans d'achat reported",
    forms: [`"buying_plan_reports":`],
    visibleTo: ["studio.admin", "studio.support"],
    onlyIn: ["getStudioOverview"],
  });
  // And of the prices cut by more than half (ADR-099).
  sentinels.push({
    label: "the overview's count of the prices cut by more than half",
    forms: [`"price_drops":`],
    visibleTo: ["studio.admin", "studio.support"],
    onlyIn: ["getStudioOverview"],
  });
  // S01's counts (getStudioOverview): a queue's name, where its count is, reaches only the roles that may list it
  // (spec §32). Written out here, not read from the contract's roles.
  for (const [queue, readers] of OVERVIEW_QUEUES) {
    sentinels.push({
      label: `the overview's count of ${queue}`,
      forms: [`"queue":"${queue}"`],
      visibleTo: readers,
      onlyIn: ["getStudioOverview"],
    });
  }
  await sql.begin(async (tx) => {
    const now = await clock.sample(tx);
    const day = new Date(Number(now.epochMicroseconds / 1000n)).toISOString().slice(0, 10);
    for (const [term, accounts] of [
      [searched, 3],
      [tooFew, 2],
    ] as const) {
      const key = randomBytes(32);
      await tx`
        INSERT INTO app.unmet_term (key, month, category_id, term)
        VALUES (${key}, ${`${day.slice(0, 7)}-01`}::date, ${category}, ${term})`;
      for (let n = 0; n < accounts; n += 1) {
        await tx`
          INSERT INTO app.unmet_search (term_key, account, day) VALUES (${key}, ${randomBytes(32)}, ${day}::date)`;
      }
    }
  });

  /** A person role's account. */
  /** The requests `roomToOpen` had expired. */
  const outOfTheWay = new Set<string>();
  /** Writes a request's expiry, which its trigger only ever lets go later (db/migrations/0023). */
  const expiring = (write: (tx: TransactionSql) => PendingQuery<{ id: string }[]>) =>
    sql.begin(async (tx) => {
      await tx`ALTER TABLE app.intent DISABLE TRIGGER intent_terms`;
      const rows = await write(tx);
      await tx`ALTER TABLE app.intent ENABLE TRIGGER intent_terms`;
      return rows;
    });

  function personId(role: PersonRole): string {
    if (role === "buyer.owner") return owner;
    if (role === "buyer.other") return other;
    return staffUsers[role];
  }

  // Every amount kept, and what each branch's money comes to: a sale's share, a payout, their sums; and every instant, as
  // a list's cursor writes it. The matrix draws a code for each of its sign-ins from here on, hundreds of them, and one
  // that such a sum or an instant's last digits held by chance read as a leak (`ci` runs 52115781581, 52116401724 and
  // 52417872554).
  keepApartFrom(await amountsKept(sql, clock));
  const instants = await instantsKept(sql);
  keepApartFrom(instants);

  // Something Mon Bro does by itself, due long before anything else here and never done: since when, for administrators
  // alone (spec §33). It names nobody, and no worker runs beside the matrix.
  const undone = random("alt");
  const undoneSince = "2019-03-07T05:04:03.000Z";
  await sql`INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
            VALUES (${random("job")}, 'price_alert.match', ${undone}, 'queued', 0, 0, 0, ${undoneSince}, ${undoneSince},
                    ${undoneSince})`;
  sentinels.push({
    label: "since when something is late",
    forms: [undoneSince],
    visibleTo: ["studio.admin"],
    onlyIn: ["getStudioOverview", "getStudioServiceHealth"],
  });

  const world: PlantedWorld = {
    ids: {
      locality,
      zone,
      owner,
      other,
      own: {
        "buyer.owner": { open: ownZones.owner.open.id, archived: ownZones.owner.archived.id },
        "buyer.other": { open: ownZones.other.open.id, archived: ownZones.other.archived.id },
      },
      listed,
      closed,
      category,
      studio: { ...studioUsers },
    },
    sentinels,
    async session(role) {
      if (role === "guest") return undefined;
      const installation = randomUUID();
      installations.push(installation);
      const studio = (STUDIO as readonly string[]).includes(role);
      const userId = studio ? studioUsers[role as StudioWorldRole] : personId(role as PersonRole);
      const issued = await plantSession(deps, userId, studio ? "studio" : "app", installation);
      return { access: issued.accessToken, refresh: issued.refreshToken, installation };
    },
    number() {
      return signInNumber("a number a cell signs in with");
    },
    installation() {
      const id = randomUUID();
      installations.push(id);
      return { id, label: "a cell's installation", forms: [id], visibleTo: [] };
    },
    code(phone) {
      const code = codes.get(phone);
      if (code === undefined || sms.lastCode(phone) !== code) {
        throw new Error("privacy: that number wasn't sent its fixed code");
      }
      return code;
    },
    async staff(state) {
      const made = await makeStaff("admin", state !== "enrolling", "a cell's staff member");
      if (state === "locked") {
        await sql`UPDATE app.studio_second_factor SET failures = 5, locked_at = updated_at WHERE user_id = ${made.userId}`;
      }
      return { phone: made.phone, secret: made.secret };
    },
    async revoke(phone) {
      await runStaffCommand({ sql, clock }, "revoke", phone, "admin");
    },
    async totp(secret) {
      // As an authenticator app shows it: from real time (ADR-039).
      return totpAt(secret, (await sql.begin((tx) => clock.wall(tx))).wallMicroseconds);
    },
    async version(role) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.app_user WHERE id = ${personId(role)}`;
      return row?.version ?? 0;
    },
    async pickupAttempts(purchaseId, count) {
      const [kept] = await sql<{ attempts: number }[]>`
        SELECT pg_catalog.count(*)::int4 AS attempts FROM app.pickup_attempt
        WHERE purchase_id = ${purchaseId} AND attempted_at > pg_catalog.clock_timestamp() - interval '15 minutes'`;
      for (let at = kept?.attempts ?? 0; at < count; at += 1) {
        await sql`
          INSERT INTO app.pickup_attempt (id, purchase_id, branch_id, user_id, request_id, attempted_at)
          SELECT ${random("pat")}, p.id, r.branch_id, ${personId("cashier.branch")}, ${`req_${letters(11)}`},
                 pg_catalog.clock_timestamp()
          FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id WHERE p.id = ${purchaseId}`;
      }
    },
    async unplanned() {
      const registration = random("bpr");
      const { target: pack } = await plantPair();
      const [owner] = await sql<{ id: string }[]>`
        SELECT id FROM app.staff_grant WHERE merchant_id = ${paid.merchant} AND user_id = ${staffUsers["staff.owner"]}`;
      if (owner === undefined) throw new Error("privacy: the shop that's paid has no owner");
      await sql.begin(async (tx) => {
        await nextVersion(tx, pack, { by: random("usr"), at: AT, imageId: images.approved });
        await tx`
          INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                          registered_at, updated_at, version)
          VALUES (${registration}, ${paid.branch}, ${pack}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
        const keeper = { user: staffUsers["staff.owner"], grant: owner.id, branch: paid.branch };
        await record(tx, keeper, pack, "received", 10, null, AT);
      });
      return registration;
    },
    async studioPlanVersion(planId) {
      const [row] = await sql<{ version: number }[]>`
        SELECT (1 + (SELECT count(*) FROM app.buying_plan_report WHERE buying_plan_id = ${planId})
                  + (SELECT count(*) FROM app.buying_plan_decision WHERE buying_plan_id = ${planId}))::int AS version`;
      return row?.version ?? 1;
    },
    async membershipVersion(role, planId) {
      const [row] = await sql<{ version: number }[]>`
        SELECT version FROM app.buying_plan_member WHERE buying_plan_id = ${planId} AND user_id = ${personId(role)}`;
      return row?.version ?? 1;
    },
    async readLimit(role, reads, scope = "catalog_counts") {
      await sql`
        INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
        VALUES (${personId(role)}, ${scope}, pg_catalog.clock_timestamp(), ${reads})
        ON CONFLICT (user_id, scope)
        DO UPDATE SET window_started_at = EXCLUDED.window_started_at, reads = EXCLUDED.reads`;
    },
    async roomToOpen(role) {
      const lapsed = await expiring(
        (tx) => tx`
          UPDATE app.intent SET expires_at = pg_catalog.clock_timestamp()
          WHERE user_id = ${personId(role)} AND state = 'active' AND expires_at > pg_catalog.clock_timestamp()
          RETURNING id`,
      );
      for (const { id } of lapsed) outOfTheWay.add(id);
    },
    async reopened() {
      await expiring(
        (tx) => tx`
          UPDATE app.intent SET expires_at = pg_catalog.clock_timestamp() + interval '7 days'
          WHERE id = ANY (${[...outOfTheWay]}) AND state = 'active' RETURNING id`,
      );
      outOfTheWay.clear();
    },
    shops: {
      merchant,
      merchantName: businessName.name,
      branch,
      otherBranch,
      archivedBranch,
      suspendedBranch,
      competitor,
      competitorBranch,
      archived,
      uploads,
      ready: ready.merchant,
      paid: paid.merchant,
      paidPublicId: paid.publicId,
      dossiers,
      addresses,
      publicIds,
    },
    async merchantVersion() {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.merchant WHERE id = ${merchant}`;
      return row?.version ?? 0;
    },
    async branchVersion(branchId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.branch WHERE id = ${branchId}`;
      return row?.version ?? 0;
    },
    async freshPhoto(role) {
      const id = random("upl");
      const uploader = role === "staff.manager" ? staffUsers["staff.manager"] : staffUsers["staff.owner"];
      await sql.begin((tx) => readyUpload(tx, id, merchant, uploader, "branch_photo"));
      return id;
    },
    catalog,
    async freshCatalogPhoto(role, whose = "own") {
      const id = random("upl");
      const manager = (role === "staff.manager") === (whose === "own");
      const uploader = manager ? staffUsers["staff.manager"] : staffUsers["staff.owner"];
      await sql.begin((tx) => readyUpload(tx, id, merchant, uploader, "catalog_photo"));
      return id;
    },
    stock: { receipts },
    team,
    async lineVersion(branchId, variantId) {
      const [row] = await sql<{ version: number }[]>`
        SELECT version FROM app.branch_stock
        WHERE branch_id = ${branchId} AND variant_id = ${variantId} AND condition = 'new'`;
      return row?.version ?? 0;
    },
    registrations,
    details: {
      ...said,
      async recorded(role, branchId, readers) {
        const id = random("upl");
        await sql.begin((tx) => plantRecording(tx, id, branchId, personId(role)));
        return { ...shopSentinel(`a recording of ${role}'s for a branch`, [id], [...readers]), id };
      },
      async photographed(role, merchantId, readers) {
        const id = random("upl");
        await sql.begin((tx) => merchantUpload(tx, id, merchantId, personId(role), "product_photo"));
        return { ...shopSentinel(`a photo of ${role}'s of a product`, [id], [...readers]), id };
      },
    },
    campaigns,
    buyingPlans,
    async registrationVersion(id) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.branch_product WHERE id = ${id}`;
      return row?.version ?? 0;
    },
    async priceVersion(branchId) {
      const [row] = await sql<{ version: number }[]>`
        SELECT version FROM app.retail_quote WHERE branch_id = ${branchId} AND variant_id = ${catalog.variant}`;
      if (!row) throw new Error("privacy: the branch has no price planted");
      return row.version;
    },
    async productVersions(branchId, variantId) {
      const [row] = await sql<{ product: number; price: number; count: number }[]>`
        SELECT COALESCE((SELECT version FROM app.branch_product WHERE branch_id = ${branchId}
                           AND variant_id = ${variantId} AND condition = 'new' AND state <> 'removed'), 0) AS product,
               COALESCE((SELECT version FROM app.retail_quote WHERE branch_id = ${branchId}
                           AND variant_id = ${variantId}), 0) AS price,
               COALESCE((SELECT version FROM app.branch_stock WHERE branch_id = ${branchId}
                           AND variant_id = ${variantId} AND condition = 'new'), 0) AS count`;
      if (!row) throw new Error("privacy: a product's versions weren't read");
      return row;
    },
    mergeable: plantPair,
    archivable: plantArchivable,
    dailyPacks: {
      lacking,
      counted,
      countedAmount,
      countedWord,
      shown: shown.variant,
      following,
      followable: plantFollowable,
      async followed() {
        const { variant, sentinel } = await plantFollowed();
        return { variant, sentinel };
      },
      async foreignStopPreview() {
        const { variant, change, sentinel } = await plantFollowed();
        const id = random("dpp");
        await sql`
          INSERT INTO app.daily_pack_stop_preview (id, operator_id, variant_id, change_id, registrations, created_at,
                                                   expires_at)
          VALUES (${id}, ${random("usr")}, ${variant}, ${change}, 0, pg_catalog.clock_timestamp(),
                  pg_catalog.clock_timestamp() + interval '10 minutes')`;
        return { preview: id, sentinel };
      },
    },
    inquiries,
    alerts,
    favourites,
    lowered,
    savings,
    checks,
    payments,
    refunds,
    payouts,
    differences,
    corrections: { ...corrections, onCase },
    statement,
    moneyCases,
    proofs,
    prices: { counted: prices.counted, suspended: prices.suspended, rivals: prices.rivals },
    priced,
    indexing,
    vocabulary,
    async saleOf(which) {
      const [row] = await sql<{ sale: string }[]>`
        SELECT order_id AS sale FROM app.payment WHERE id = ${payments[which].id}`;
      return row?.sale ?? "";
    },
    async differenceVersion(id) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.difference WHERE id = ${id}`;
      return row?.version ?? 0;
    },
    async correctionVersion(id) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.correction WHERE id = ${id}`;
      return row?.version ?? 0;
    },
    async recordAnswers(payment) {
      await sql`UPDATE app.payment SET ask_since = NULL, version = version + 1
                WHERE id = ${payments[payment].id} AND ask_since IS NOT NULL`;
    },
    async refundVersion(refundId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.refund WHERE id = ${refundId}`;
      return row?.version ?? 0;
    },
    async alertVersion(alertId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.price_alert WHERE id = ${alertId}`;
      return row?.version ?? 0;
    },
    async indexJobVersion(jobId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.catalog_index_job WHERE id = ${jobId}`;
      return row?.version ?? 0;
    },
    async foreignArchivePreview() {
      const entry = await plantArchivable();
      const id = random("cap");
      await sql`
        INSERT INTO app.catalog_archive_preview (id, operator_id, entry_id, entry_version, affected, created_at,
                                                 expires_at)
        VALUES (${id}, ${random("usr")}, ${entry}, 1,
                ${sql.json({ variants: 0, registrations: 0, open_requests: 0, open_offers: 0, reservations: 0, units: 0 })},
                pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp() + interval '10 minutes')`;
      return id;
    },
    async foreignMergePreview() {
      const pair = await plantPair();
      const id = random("vmp");
      await sql`
        INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                               target_version, branches, stock_lines, units, lines, created_at,
                                               expires_at)
        VALUES (${id}, ${random("usr")}, ${pair.source}, ${pair.target}, 1, 1, 1, 1, 7, ${sql.json([[branch, "new", 1]])},
                pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp() + interval '10 minutes')`;
      return id;
    },
    async verificationVersion(verificationId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.verification WHERE id = ${verificationId}`;
      return row?.version ?? 0;
    },
    async checkVersion(branchId) {
      const [row] = await sql<
        { version: number }[]
      >`SELECT version FROM app.branch_check WHERE branch_id = ${branchId}`;
      return row?.version ?? 1;
    },
    async payoutCode(installation, used) {
      const [id, code, who] = [random("pcc"), plantedCode(), staffUsers["staff.owner"]];
      await sql.begin(async (tx) => {
        await tx`DELETE FROM app.payout_account_code WHERE user_id = ${who}`;
        await tx`
          INSERT INTO app.payout_account_code (id, user_id, merchant_id, installation_id, code_hash, created_at,
                                               expires_at, ended_at, ended_because)
          SELECT ${id}, ${who}, ${paid.merchant}, ${used ? null : installation},
                 ${codeHash(auth.sessionKey, id, code)}, now, now + interval '10 minutes',
                 CASE WHEN ${used} THEN now END, CASE WHEN ${used} THEN 'used' END
          FROM (SELECT pg_catalog.clock_timestamp() AS now) t`;
      });
      return { challenge_id: id, code };
    },
    async proposalState(proposalId) {
      const [row] = await sql<{ status: string; version: number; branch: string }[]>`
        SELECT status, version, branch_id AS branch FROM app.catalog_proposal WHERE id = ${proposalId}`;
      return row ?? { status: "missing", version: 0, branch };
    },
    async suggestionState(suggestionId) {
      const [row] = await sql<{ status: string; version: number }[]>`
        SELECT status, version FROM app.catalog_suggestion WHERE id = ${suggestionId}`;
      return row ?? { status: "missing", version: 0 };
    },
    suggestions,
    requests,
    guidance,
    voice,
    shopGuidance,
    shopVoice,
    priceGuidance,
    priceVoice,
    offerSessions,
    planSessions,
    async guidanceVersion(sessionId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.ai_session WHERE id = ${sessionId}`;
      return row?.version ?? 0;
    },
    cases,
    accounts,
    async decidedBy(caseId) {
      const [row] = await sql<{ preview: string | null }[]>`
        SELECT COALESCE(c.decision_preview_id, w.preview_id) AS preview
        FROM app.support_case c LEFT JOIN app.waiting_decision w ON w.case_id = c.id WHERE c.id = ${caseId}`;
      return row?.preview ?? "";
    },
    async caseVersion(caseId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.support_case WHERE id = ${caseId}`;
      return row?.version ?? 0;
    },
    async intentState(intentId) {
      const [row] = await sql<
        { state: string; version: number; revision: number; quantity: number; expires_at: Date }[]
      >`
        SELECT i.state, i.version, i.revision, r.quantity, i.expires_at
        FROM app.intent i JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
        WHERE i.id = ${intentId}`;
      if (row === undefined) return { state: "missing", version: 0, revision: 1, quantity: 1, expiresAt: AT };
      const { state, version, revision, quantity } = row;
      return { state, version, revision, quantity, expiresAt: row.expires_at.toISOString() };
    },
    async offerVersion(offerId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.offer WHERE id = ${offerId}`;
      return row?.version ?? 0;
    },
    async offerTerms(offerId) {
      const [row] = await sql<{ version: number; branch: string; variant: string; quantity: number; total: number }[]>`
        SELECT o.version, o.branch_id AS branch, v.variant_id AS variant, v.quantity, v.total_xof::int4 AS total
        FROM app.offer o JOIN app.offer_version v ON v.offer_id = o.id AND v.version = o.version
        WHERE o.id = ${offerId}`;
      if (row === undefined) throw new Error(`privacy: no offer ${offerId}`);
      return row;
    },
    async reservationVersion(reservationId) {
      const [row] = await sql<{ version: number }[]>`SELECT version FROM app.reservation WHERE id = ${reservationId}`;
      return row?.version ?? 0;
    },
    async freshOfferPhoto(shop) {
      const id = random("upl");
      const { merchant, clerk } = requests.offerShops[shop];
      await sql.begin((tx) => merchantUpload(tx, id, merchant, clerk, "offer_photo"));
      return id;
    },
    async freshRequestPhoto(role) {
      const id = random("upl");
      await sql.begin((tx) => buyerUpload(tx, id, personId(role)));
      return id;
    },
    async freshZone() {
      const id = random("zon");
      await sql`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
                VALUES (${id}, ${changes}, ${random("Zone")}, true, ${AT}, ${AT})`;
      return id;
    },
    async foreignPreview() {
      const zone = await world.freshZone();
      const id = random("gpv");
      await sql`
        INSERT INTO app.geography_preview (id, operator_id, action, target_id, impact_branches, impact_buyers,
                                           impact_open_requests, geography_version, created_at, expires_at)
        SELECT ${id}, ${random("usr")}, 'archive_zone', ${zone}, 0, 0, 0,
               COALESCE((SELECT max(geography_version) FROM app.geography_change), 1),
               pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp() + interval '10 minutes'`;
      return id;
    },
    async foreignSwitchPreview() {
      const zone = await world.freshZone();
      const id = random("fsp");
      await sql`
        INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                                impact_branches, impact_buyers, impact_open_requests, created_at,
                                                expires_at)
        VALUES (${id}, ${random("usr")}, 'requests', 'zone', ${zone}, false, 0, 0, 0, 0,
                pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp() + interval '10 minutes')`;
      return id;
    },
    categories: { leaf, taken: subcategoryName, closed: closedCategory, underClosed, unpublished, saved, publishing },
    entries,
    shopTypes,
    unmet: {
      product: letters(8),
      name: searchedName.name,
      phone: searchedPhone.e164,
      written: [searched, tooFew],
    },
    images,
    instants,
    async remove() {
      await sql`DELETE FROM app.job WHERE subject_id = ${undone}`;
      await sql.begin((tx) => removePaidOrders(tx, tx`SELECT NULL::text WHERE false`, [payments.unasked.id]));
      // Those about nothing here: no order takes them with it, and their proofs keep their operators' files.
      const ofNothing = [differences.fee, differences.began, differences.left, differences.put];
      await sql.begin((tx) => removeDifferences(tx, tx`SELECT id FROM app.difference WHERE id = ANY(${ofNothing})`));
      const cities = [locality, listed, requests.locality];
      await sql.begin((tx) =>
        removeBuyingPlans(tx, tx`SELECT id FROM app.buying_plan WHERE locality_id = ANY(${cities})`),
      );
      await removeAccounts(sql, phones, installations);
      if (guidanceSwitched) await sql.begin((tx) => platformSwitch(tx, "ai_request_guidance", false));
      if (embeddingsSwitched) await sql.begin((tx) => platformSwitch(tx, "ai_embeddings", false));
      if (voiceSwitched) await sql.begin((tx) => platformSwitch(tx, "ai_voice", false));
      if (shopSwitched) await sql.begin((tx) => platformSwitch(tx, "ai_merchant_guidance", false));
      if (priceSwitched) await sql.begin((tx) => platformSwitch(tx, "ai_price_guidance", false));
      if (spending !== null) {
        await sql.begin(async (tx) => {
          await tx`ALTER TABLE app.ai_budget_month DISABLE TRIGGER ai_budget_month_kept`;
          await tx`DELETE FROM app.ai_budget_month WHERE month = ${spending}`;
          await tx`ALTER TABLE app.ai_budget_month ENABLE TRIGGER ai_budget_month_kept`;
        });
      }
      const localities = [locality, listed, closed, changes, requests.locality];
      await sql.begin(async (tx) => {
        // The world's categories (its own and those cells made under it), their schema versions, its
        // variants and entries, and those Studio's accepts made from its proposals (removed above).
        await removeCategories(tx, [category, closedCategory]);
        // The questions asked by accounts nobody signs in to went with the packs they name.
        await tx`DELETE FROM app.app_user WHERE id = ANY(${[...askers]})`;
        await removeSwitches(tx, localities, []);
        await tx`DELETE FROM app.zone WHERE locality_id = ANY(${localities})`;
        await tx`DELETE FROM app.locality WHERE id = ANY(${localities})`;
      });
    },
  };
  return world;
}
