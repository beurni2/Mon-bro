// The leak scanner (docs/TECH-DESIGN.md section 9; T9, T13; docs/plans/stage-0-schema.md). It reads
// every answer the privacy matrix produces, and every log line of the run, and reports each problem
// as a finding named for the check that caught it:
// - shape: the status is one the operation declares; the body is what the contract says for that
//   status, with no key the document doesn't name; `Cache-Control: private, no-store`; and only the
//   headers the API's answers have (an allowlist, like the log's: a debugging header is a leak);
// - whitelist: every object in the body is of a schema the audience's whitelist lists, with only
//   the fields it lists. The list is the scanner's own, so widening the API's serializer
//   (services/api/src/authz/projections.ts) alone fails here: never widen this one to pass;
// - sentinel: no planted value in a body or a header value, unless the role may see it. A value is
//   found however it's written: in any case, percent-encoded, or with spaces (the narrow no-break
//   space of French copy included), dots, dashes or underscores between its characters;
// - log: every line is JSON with only the fields the API's lines have, each as the API writes it
//   (an allowlist: a new field or message is added here on purpose), and none carries a planted
//   value, a phone number, a bearer token or a signed Storage URL (T13; ADR-022);
// - storage: what only a signed URL or an object's place carries, the fake Storage's address
//   (services/api/src/storage/testing.ts, `storage.invalid`), a URL's token, a private object's path
//   (`pending/upl…`, `checked/upl…`, `small/upl…`, `voice/rec…`) or the private bucket's name, appears only where a
//   signed URL belongs, as that kind of URL, of its own object (`SIGNED_URL_AT`): createUpload's
//   `upload_url` for its caller, a signed upload URL of the pending object it names (`upload_id`), and
//   createIntentGuidanceRecording's, createDailyPriceGuidanceRecording's and createProductSelectionRecording's, of the
//   recording it names
//   (`recording_id`, at `voice/`); a branch photo's `url` for those who read the branch or its dossier, a
//   signed read URL of that photo's checked copy (its `id`), and for the storefront, of a checked copy (the
//   storefront shows no id); a shop's own recording on a product (ADR-092), createShopRecording's `upload_url`
//   for its maker, and the `url` its press is answered, a signed read URL of that recording's checked copy;
//   a catalog proposal's photo's `url` for the branch's staff or Studio's admin, the same way;
//   a document's read URL for Studio, of the document the path names, with its download name;
//   createStudioCatalogUpload's `upload.upload_url` for the admin, of the pending object it names, and
//   createCatalogImageReadUrl's `url`, a signed read URL of the image's own checked original (the
//   matrix names its upload beside the path's image); an approved library image's public squares (ADR-046), each `sizes[].url`
//   on a public card or Studio's record, a square of the image its own object names, at its side; and a
//   published storefront's photos' public copies (ADR-056), each `url` and `small_url` of its
//   `storefront.photos` on the public page, at a copy's versioned path (the storefront shows no id: the
//   sentinels hold each copy's key to its storefront). In no other field, header, answer or log line (T14, T57).
import { hostname } from "node:os";
import { ApiError } from "@monbro/contracts";
import { FAKE_STORAGE_BASE, PRIVATE_BUCKET, PUBLIC_BUCKET } from "@monbro/api/testing";
import Schema from "typebox/schema";
import { DOCUMENT, isObject, type DocOperation, type Json, type JsonObject } from "./operations.ts";
import type { Role } from "./matrix.ts";
import type { Sentinel } from "./world.ts";

/**
 * The audiences the API answers for so far (T9), and the scanner's narrower readings of one: `studio.support`
 * is Studio's list less what only admin and finance may read, for a cell answering support.
 */
export type ScannerAudience =
  "everyone" | "self" | "owner" | "branch" | "lead" | "storefront" | "studio" | "studio.support";

export type Whitelists = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

/** The error body is the same for every audience: a code, its safe message, the request id and its facts. */
const ERROR_FIELDS = [
  "code",
  "message",
  "request_id",
  "param",
  "current_version",
  "attempts_left",
  "retry_after_seconds",
  "available",
  "missing",
  "failed_checks",
  // Their own open Plan d'achat for the same product, to open it instead (BUYING_PLAN_LIMIT; FQ179).
  "buying_plan_id",
  // The shop's zone, one of those of the Plan d'achat they're in, that they'd have to add to theirs (ZONE_NOT_ACCEPTED; T18).
  "zone",
];

/** A staff grant's fields (the contract's StaffGrant), for its owner and for the person who accepted it. */
const STAFF_GRANT_FIELDS = [
  "id",
  "merchant_id",
  "branch",
  "role",
  "capabilities",
  "status",
  "member",
  "invited_at",
  "accepted_at",
  "expires_at",
  "revoked_at",
];

/** A category schema's attributes, by the union's members (the contract's CatalogAttribute; cat §3.1). */
const SCANNED_ATTRIBUTES = {
  ChoiceAttribute: ["type", "key", "label", "required", "on_card", "comparison", "choices"],
  NumberAttribute: ["type", "key", "label", "required", "on_card", "comparison", "unit"],
  BooleanAttribute: ["type", "key", "label", "required", "on_card", "comparison"],
  AttributeChoice: ["value", "label"],
} as const;

/** The values an entry states, by the union's members (the contract's AttributeValue; cat §8.1). */
const SCANNED_STATED = {
  ChoiceValue: ["type", "key", "label", "display", "on_card", "value"],
  NumberValue: ["type", "key", "label", "display", "on_card", "value"],
  BooleanValue: ["type", "key", "label", "display", "on_card", "value"],
} as const;

/** The values a catalog entry states, with its family by title. */
const SCANNED_VALUES = { ...SCANNED_STATED, CatalogFamilyRef: ["id", "title"] } as const;

/**
 * A variant's card with its approved photograph (T71; ADR-046): what it shows and its public
 * squares; never its original, its rights or who approved it.
 */
const SCANNED_VARIANT_CARD = {
  CatalogVariantSummary: ["id", "title", "attributes", "image", "brand", "model", "grade", "generic", "pack"],
  CatalogImage: ["id", "kind", "alt_text", "width", "height", "sizes"],
  CatalogImageSize: ["width", "url"],
} as const;

/** What a shop says of its product, to those who read it on its offer, or of itself on its page (ADR-092, ADR-099). */
const SCANNED_SHOP_DETAILS = {
  ShopDetails: ["id", "note", "voice"],
  ShopRecording: ["seconds"],
} as const;

/** A catalog entry's public card, for everyone and for Studio's preview of a publication. */
const SCANNED_CARD = {
  CatalogFamilyEntry: [
    "kind",
    "id",
    "title",
    "attributes",
    "image",
    "images",
    "status",
    "version",
    "category_id",
    "schema_version",
    "required_attribute_keys",
    "variants",
  ],
  CatalogVariantEntry: [
    "kind",
    "id",
    "title",
    "attributes",
    "image",
    "brand",
    "model",
    "grade",
    "generic",
    "pack",
    "images",
    "status",
    "version",
    "category_id",
    "schema_version",
    "family",
    "conditions",
    "merged_into",
  ],
  ...SCANNED_VARIANT_CARD,
  CatalogVariantRef: ["id", "title"],
} as const;

/** A shop's case, the sale or the payout it's about, and Mon Bro's question to the shop (M19): all but the first the same for Studio. */
const BRANCH_CASE_SUMMARY = [
  "id",
  "reference",
  "kind",
  "state",
  "branch",
  "simulated",
  "problem",
  "sale",
  "payout",
  "held_xof",
  "debt",
  "question",
  "opened_at",
  "updated_at",
] as const;
const BRANCH_CASE_SALE = [
  "sale_id",
  "reference",
  "product_title",
  "condition",
  "quantity",
  "final_price_xof",
  "share_xof",
  "at_counter_xof",
  "collected_at",
] as const;
const BRANCH_CASE_PAYOUT = ["payout_id", "reference", "state", "amount_xof"] as const;
const BRANCH_CASE_QUESTION = ["text", "asked_at", "answer_by", "waits", "late", "answered_at"] as const;

/** A payout as its shop reads it (M18): its account by two digits, and never who sent it or what the partner said. */
const BRANCH_PAYOUT = [
  ...["id", "reference", "simulated", "state", "amount_xof", "fees_xof", "sales", "network", "number_suffix"],
  ...["prepared_at", "sent_at", "paid_at"],
] as const;

/** À traiter's « Finances » (S01): counts alone, for finance and administration. */
const FINANCE_WORK = [
  ...["payments_to_check", "refunds_to_check", "payouts_to_send", "payouts_to_check"],
  ...["money_cases", "differences_to_examine", "to_cover_xof", "simulated"],
] as const;
/**
 * Payouts and the sales that wait (S11; T7, T9, T13, T42): each shop's sum, its account by the network and the last two
 * digits, what the partner said, who sent it and why someone asked; for finance and administration alone.
 */
const PAYOUT = [
  ...["id", "reference", "simulated", "state", "branch", "amount_xof", "fees_xof", "sales", "network"],
  ...["number_suffix", "holder", "account_verified_at", "trouble", "refusal", "no_trace", "refused_before"],
  ...["prepared_at", "sent_at", "paid_at", "partner"],
] as const;
const PAYOUTS = {
  StudioPayoutPage: ["items", "next_cursor", "server_time"],
  StudioPayoutSummary: PAYOUT,
  StudioPayout: [
    ...PAYOUT,
    ...["last_refused", "currency", "provider_reference", "lines", "branch_money", "case", "difference", "history"],
    // Whether whoever reads it has a part in its money themselves (FQ150): said to them alone, of nobody else.
    ...["can_send", "next_sending", "kept_by", "can_check", "your_part", "server_time"],
  ],
  "StudioPayout.last_refused": ["id", "reference"],
  "StudioPayout.case": ["id", "reference", "resolved"],
  "StudioPayout.difference": ["id", "reference", "resolved"],
  StudioPayoutSale: ["sale_id", "reference", "payment_id", "product_title", "quantity", "amount_xof", "collected_at"],
  StudioBranchMoney: ["simulated", "at_partner_xof", "ready_xof", "on_its_way_xof", "waiting_xof", "blocked_xof"],
  StudioPayoutCheck: ["reply", "payout"],
  StudioHeldSalePage: ["items", "branch_money", "next_cursor", "server_time"],
  StudioHeldSale: [
    ...["sale_id", "reference", "simulated", "payment_id", "branch", "product_title", "quantity", "amount_xof"],
    ...["state", "since", "collected_at", "payable_from", "holds"],
  ],
  StudioHold: ["reason", "since", "until", "followed_in"],
  "StudioHold.followed_in": ["id", "reference"],
  StudioPayoutSendingPreview: [
    ...["preview_id", "simulated", "currency", "payouts", "left_out", "total_xof", "expires_at", "server_time"],
  ],
  StudioPayoutLeftOut: ["payout_id", "reference", "branch", "why"],
  StudioPayoutSending: ["simulated", "currency", "payouts", "total_xof", "server_time"],
} as const;

/**
 * The partner's statements and the differences with it (S12; T7, T9, T14, T40, F13): each side's sums and reference, the
 * sales one holds with their shops' shares, who follows it and what they wrote; for finance and administration alone. Never
 * a statement as it came, nor a buyer.
 */
const STATEMENT = [
  ...["id", "simulated", "day", "received_at", "state", "lines", "same", "differences", "open_differences"],
] as const;
const DIFFERENCE = [
  ...["id", "reference", "simulated", "kind", "movement", "state", "statement_id", "day", "ours", "partner"],
  ...["gap_xof", "blocks", "assignee", "next_check_at", "opened_at", "updated_at"],
] as const;
const DIFFERENCE_SIDE = ["reference", "direction", "amount_xof", "times", "at"] as const;
/** The first of what waits, in the money's measures (spec §33; T9). */
const OLDEST = ["id", "reference", "since"] as const;
const DIFFERENCES = {
  // Counts, times and references: never a sum or a name.
  StudioMoneyHealth: [
    ...[
      "simulated",
      "unresolved_payments",
      "oldest_unresolved_payment",
      "waiting_messages",
      "oldest_waiting_message_at",
      "unread_messages",
      "last_unread_message_at",
    ],
    ...["open_refunds", "oldest_open_refund", "payouts_to_send", "unanswered_payouts", "payouts_to_check"],
    ...["oldest_unsettled_payout", "held_sales", "open_differences", "oldest_open_difference", "last_statement"],
    ...["missing_statements", "server_time"],
  ],
  "StudioMoneyHealth.oldest_unresolved_payment": OLDEST,
  "StudioMoneyHealth.oldest_open_refund": OLDEST,
  "StudioMoneyHealth.oldest_unsettled_payout": OLDEST,
  "StudioMoneyHealth.oldest_open_difference": OLDEST,
  StudioStatementPage: ["items", "missing_days", "unread_days", "to_cover_xof", "next_cursor", "server_time"],
  "StudioStatementPage.unread_days": ["day", "why", "heard_at"],
  StudioStatementSummary: STATEMENT,
  StudioStatement: [
    ...STATEMENT,
    ...[
      "currency",
      "partner",
      "ours",
      "opening_gap_xof",
      "off_statement_xof",
      "gap_xof",
      "to_cover_xof",
      "server_time",
    ],
  ],
  StatementSide: ["opening_xof", "in_xof", "out_xof", "corrections_xof", "closing_xof"],
  StudioDifferencePage: ["items", "next_cursor", "server_time"],
  StudioDifferenceSummary: DIFFERENCE,
  "StudioDifferenceSummary.blocks": ["sale_id", "reference", "branch", "share_xof"],
  StudioDifference: [
    ...DIFFERENCE,
    ...["currency", "payment", "refund", "payout", "settled_by", "settled_at", "proofs", "corrections", "options"],
    ...["first_day", "options_wait_for"],
    // What of its debit may go back to whoever paid it: a sum, of nobody's order.
    ...["give_back_xof", "history", "can_check", "your_part", "version", "server_time"],
  ],
  "StudioDifference.blocks": ["sale_id", "reference", "branch", "share_xof"],
  "StudioDifference.payment": ["id", "reference"],
  "StudioDifference.refund": ["id", "reference"],
  "StudioDifference.payout": ["id", "reference"],
  DifferenceSide: DIFFERENCE_SIDE,
  DifferenceOurSide: [...DIFFERENCE_SIDE, "recorded"],
  DifferenceEvent: ["kind", "at", "amount_xof", "times", "proofs", "by", "note"],
  StudioDifferenceCheck: ["reply", "difference"],
  // What two people decide of one, with what they wrote, and what it would do: the order it pays, the sales it frees.
  StudioCorrection: [
    ...[
      "id",
      "reference",
      "simulated",
      "difference_id",
      "case_id",
      "kind",
      "effect",
      "state",
      "reason",
      "shop_message",
    ],
    ...["by", "proposed_at", "decided_by", "decided_at", "decision_note", "can_approve", "version"],
  ],
  CorrectionOption: ["kind", "effect", "needs_proof"],
  CorrectionWait: ["kind", "id", "reference"],
  CorrectionEffect: [
    ...[
      "amount_xof",
      "refund_xof",
      "shop_loses_xof",
      "shop_owes_xof",
      "lost_xof",
      "left_xof",
      "order",
      "confirms_xof",
      "frees",
    ],
  ],
  CorrectionOrder: ["id", "reference"],
  "CorrectionEffect.frees": ["sale_id", "reference", "branch", "share_xof", "still_held_by"],
} as const;

/** A plan's line in Studio (S06). */
const SCANNED_STUDIO_PLAN_LINE = [
  ...["id", "state", "simulated", "currency", "product", "branch", "confirmed", "being_paid", "free", "places"],
  ...["max_each", "minimum", "provisional_xof", "maximum_xof", "final_xof", "opens_at", "stops", "closes_at", "late"],
  "cancelled_at",
];

/** A Plan d'offre as everyone reads it: its line, and its page. Never how many are paying, its stops or a buyer. */
const SCANNED_PLAN_LINE_FIELDS = [
  "id",
  "state",
  "simulated",
  "currency",
  "product",
  "shop",
  "full_for_now",
  "suspended",
  "confirmed",
  "places",
  // How many pieces the plan lets one buyer take, the same for everyone (ADR-095); how many each took is theirs alone.
  "max_each",
  "minimum",
  "provisional_xof",
  "maximum_xof",
  "lowest_xof",
  "final_xof",
  "upfront",
  "opens_at",
  "closes_at",
] as const;
const SCANNED_PLAN_LINE = {
  CampaignSummary: SCANNED_PLAN_LINE_FIELDS,
  CampaignProduct: ["variant", "catalog_version", "condition"],
  CampaignUpfront: ["kind", "amount_xof", "fees_xof", "total_xof"],
} as const;
const SCANNED_PLAN_PAGE = {
  ...SCANNED_PLAN_LINE,
  Campaign: [
    ...SCANNED_PLAN_LINE_FIELDS,
    "images",
    "warranty_months",
    "tiers",
    "next",
    "balance",
    "cancel_before",
    "pickup",
    "result_expected_at",
    "decided_at",
    "server_time",
  ],
  CampaignTier: ["from", "to", "unit_xof", "current"],
  CampaignNext: ["missing", "unit_xof"],
  CampaignBalance: ["now_xof", "most_xof"],
  CampaignPickup: ["place", "from", "until"],
} as const;

/**
 * A Plan d'achat as everyone reads it (B33, W04; T12): what its creator published, the name they agreed to show, and how
 * many want it; never an account, who they are, nor where one of them can collect.
 */
const SCANNED_BUYING_PLAN = {
  BuyingPlanSummary: [
    ...["state", "id", "product", "details", "condition", "desired_xof", "creator_name", "interested", "proposals"],
    ...["takes_members", "ends_at", "ended_at"],
  ],
  BuyingPlan: [
    ...["state", "id", "product", "details", "condition", "desired_xof", "creator_name", "interested", "proposals"],
    ...["takes_members", "ends_at", "ended_at", "images", "zones", "server_time"],
  ],
  BuyingPlanProduct: ["kind", "entry_id", "version", "title", "brand", "model", "grade", "pack", "image"],
  BuyingPlanChoiceDetail: ["type", "key", "label", "display", "value"],
  BuyingPlanNumberDetail: ["type", "key", "label", "display", "value", "comparison"],
  BuyingPlanBooleanDetail: ["type", "key", "label", "display", "value"],
} as const;

/** The same line in Studio, with all its zones, when it started and how many of its reports wait (S05; FQ186). */
const SCANNED_STUDIO_BUYING_PLAN_LINE = [
  ...SCANNED_BUYING_PLAN.BuyingPlanSummary,
  ...["zones", "started_at", "open_reports"],
];

/** The scanner's own copy of each audience's whitelist: schema name, then the fields it may carry. */
const AUDIENCES: Readonly<
  Record<Exclude<ScannerAudience, "studio.support">, Readonly<Record<string, readonly string[]>>>
> = {
  everyone: {
    Health: ["status", "server_time"],
    // What anyone chooses from (T19): the geography and the categories, about no one.
    LocalityList: ["items"],
    Locality: ["id", "name", "country_code", "time_zone", "active"],
    ZoneList: ["locality_id", "geography_version", "items"],
    Zone: ["id", "locality_id", "name"],
    CategoryList: ["items"],
    Category: ["id", "name", "parent_id"],
    // The shared catalog (spec §6, §26): what a variant is, about no one.
    Variant: [
      "id",
      "label",
      "product_id",
      "product_name",
      "category_id",
      "brand",
      "grade",
      "pack",
      "specs",
      "status",
      "merged_into",
      "version",
    ],
    Pack: ["count", "container", "size"],
    PackSize: ["value", "unit"],
    Spec: ["key", "label", "value"],
    VariantRef: ["id", "label"],
    // A category's published schema (cat §3.1): never a draft, about no one.
    CategorySchema: ["category_id", "version", "attributes"],
    ...SCANNED_ATTRIBUTES,
    // A published catalog entry, published or archived (cat §2.3, §11): never a draft, an alias, a
    // barcode, an operator or a registration count.
    ...SCANNED_CARD,
    ...SCANNED_VALUES,
    // The catalog's search and brands (cat §3.3, §5.2): published cards and counts, never a draft, a
    // shop, a price or stock; shop types, navigation only (T65), by id.
    CatalogEntryPage: ["items", "next_cursor", "total"],
    CatalogBrandPage: ["items", "next_cursor"],
    CatalogBrand: ["name", "entries"],
    ShopTypeList: ["items"],
    ShopType: ["id", "name", "category_ids", "family_ids"],
    // Le Prix du Jour's public reads (B10, B11; spec §6; FQ51): a price that counts, with its shop by its
    // page's id, its name and its zone; never the branch's own id, its stock or who confirmed it.
    DailyProductPage: ["items", "next_cursor", "words_served", "voice_served", "server_time"],
    DailyProduct: ["variant", "shops", "lowest", "counted_until"],
    DailyPrice: ["id", "version", "shop", "amount_xof", "confirmed_at", "expires_at", "reservable"],
    DailyPriceShop: ["public_id", "name", "zone"],
    ZoneRef: ["id", "name"],
    DailyPriceComparison: [
      "variant",
      "images",
      "variant_version",
      "followed",
      "merged_into",
      "shops",
      "range",
      "prices",
      "counted_until",
      "server_time",
    ],
    // With what its shop says of the product (ADR-092): its note, and its recording by its length alone, never its id or
    // an address. The address, asked for at the press, is an answer of its own.
    ComparedPrice: ["id", "version", "shop", "amount_xof", "confirmed_at", "expires_at", "reservable", "details"],
    ...SCANNED_SHOP_DETAILS,
    // Beside a price alone, its shop's own photos of the product too (ADR-104): their public copies, never an id.
    ShopProductDetails: ["id", "note", "voice", "photos"],
    StorefrontPhoto: ["url", "small_url", "width", "height"],
    // Trouve-moi ça's listed products (B05; ADR-094): the same prices; of those above the buyer's, a count and an amount.
    ListedProducts: ["items", "count", "above", "in_catalog", "matches", "counted_until", "server_time"],
    ListedProduct: ["variant", "price", "total_xof"],
    ListedAbove: ["count", "lowest_total_xof"],
    ShopRecordingLink: ["url", "url_expires_at", "seconds", "server_time"],
    DailyPriceRange: ["lowest_xof", "highest_xof"],
    CampaignPage: ["items", "next_cursor", "server_time"],
    BuyingPlanPage: ["items", "next_cursor", "server_time"],
    // The offers that answer a Plan d'achat (B33, B34, W04; ADR-111): each as « Bons plans » shows it.
    BuyingPlanProposalPage: ["items", "total", "next_cursor", "server_time"],
    ...SCANNED_PLAN_PAGE,
    PickupPlace: ["address", "landmark", "hours", "moved_to"],
    PickupMove: ["address", "landmark"],
    OpeningHours: ["day", "opens", "closes"],
    ...SCANNED_BUYING_PLAN,
    Error: ERROR_FIELDS,
  },
  // The caller about themselves: their sign-in's steps, their session, their profile. The number
  // only as its last two digits; no installation, no code, no hash.
  self: {
    // A plan as everyone reads it, whether its shop is outside their zones (B16; T18), and their own place (B17, B20;
    // T9): never another's, how many are paying, nor the partner's reference.
    MyCampaign: ["campaign", "participation", "outside_my_zones"],
    // A Plan d'achat as everyone reads it, and what they are in it: their own zones, never another's (T12).
    MyBuyingPlan: ["plan", "role", "zones", "version"],
    MyBuyingPlanPage: ["items", "next_cursor", "server_time"],
    MyBuyingPlanSummary: ["plan", "role", "last_proposal_at"],
    // The same offers, with whether they can collect there and where their own place stands, never another's (T9, T18).
    MyBuyingPlanProposalPage: ["items", "total", "next_cursor", "server_time"],
    MyBuyingPlanProposal: ["campaign", "in_my_zones", "participation_state"],
    ...SCANNED_BUYING_PLAN,
    MyParticipationPage: ["items", "next_cursor", "server_time"],
    MyParticipation: ["campaign", "participation"],
    // Why it ended, and how its refund stands, for its buyer alone (T9; the contract's Participation).
    Participation: [
      "id",
      "campaign_id",
      "state",
      "quantity",
      "ended_because",
      "held_until",
      "payment_id",
      "payment_state",
      "paid_xof",
      "fees_xof",
      "pickup_balance_xof",
      "can_cancel",
      "back_if_cancelled_xof",
      "refund_owed_xof",
      "refunded_xof",
      "refund_state",
      // What it became once its plan succeeded, theirs too (B21).
      "reservation_id",
      "purchase_id",
    ],
    // What joining would commit them to, and what came of « Payer » (T33, T34).
    CampaignQuote: [
      "id",
      "campaign_id",
      "shop",
      "terms_hash",
      "quantity",
      "simulated",
      "currency",
      "kind",
      "due_now_xof",
      "fees_now_xof",
      "total_now_xof",
      "provisional_xof",
      "maximum_xof",
      "balance",
      "networks",
      "pickup",
      "address_changed",
      "outside_my_zones",
      "cancel_before",
      "expires_at",
      "server_time",
    ],
    PaymentNetwork: ["id", "name"],
    CampaignJoined: ["participation", "resumed", "server_time"],
    ParticipationCancelled: ["participation", "server_time"],
    ...SCANNED_PLAN_PAGE,
    // The prices a buyer asked for (B08, B12; T8, T11): their question, its zones, the private answers to them,
    // each shop by name, zone and public page, and the lowest public price since. Never a branch's own id.
    PriceInquiryCount: ["shops", "server_time"],
    PriceInquiry: [
      "id",
      "variant",
      "state",
      "asked_at",
      "expires_at",
      "answered",
      "zones",
      "shops",
      "counted_until",
      "answers",
      "lowest",
      "server_time",
    ],
    PriceAnswer: ["id", "version", "shop", "amount_xof", "answered_at", "expires_at", "reservable"],
    PriceAnswerShop: ["name", "zone", "public_id"],
    // What a buyer keeps (B26): a pack with its lowest price in Mes zones, or a shop as its public page names it.
    // Never the branch's own id, nor that a shop kept has no page now.
    FavouritePage: ["items", "next_cursor", "server_time"],
    FavouriteResult: ["favourite", "server_time"],
    FavouritePack: ["type", "id", "saved_at", "variant", "followed", "shops", "lowest", "counted_until"],
    FavouriteShop: ["type", "id", "saved_at", "shop", "standing", "categories", "photo"],
    CategoryRef: ["id", "name"],
    StorefrontPhoto: ["url", "small_url", "width", "height"],
    // What the shops a buyer follows did (« Actualités »; ADR-099): the shop as its page names it, the product, the price
    // that counts and the one before it. Never the shop's own ids, how many it has or had, or who else follows it.
    ShopNewsPage: ["items", "next_cursor", "counted_until", "server_time"],
    PriceDropNews: ["type", "id", "shop", "at", "more", "variant", "before_xof", "price"],
    NewProductNews: ["type", "id", "shop", "at", "more", "variant", "available", "price"],
    BackInStockNews: ["type", "id", "shop", "at", "more", "variant", "available", "price"],
    NewPlanNews: ["type", "id", "shop", "at", "more", "campaign"],
    ShopPrice: ["id", "amount_xof", "confirmed_at", "expires_at"],
    // What a buyer's purchases saved (B27; T45): never the budget they had, nor the reference shop's price by its own id.
    Savings: ["total_xof", "items", "next_cursor", "server_time"],
    Saving: [
      ...["purchase_id", "product", "quantity", "branch", "paid_xof", "collected_at", "simulated"],
      ...["reference", "saved_xof", "refunded_xof", "corrected_at"],
    ],
    SavingReference: ["shop", "amount_xof", "total_xof", "confirmed_at"],
    // The prices a buyer waits for (B25; T8, T46): their target and zones, and the lowest price that reaches it now.
    // Never how often it was reached, when it was made or renewed, or that anyone else waits for the pack.
    PriceAlertList: ["items", "limit", "server_time"],
    PriceAlertResult: ["alert", "server_time"],
    PriceAlert: ["id", "version", "variant", "target_xof", "zones", "state", "expires_at", "reached"],
    PriceInquiryPage: ["items", "answers", "answers_until", "next_cursor", "server_time"],
    PriceInquirySummary: [
      "id",
      "variant",
      "state",
      "asked_at",
      "expires_at",
      "answered",
      "zones",
      "shops",
      "counted_until",
      "answers",
      "answers_until",
    ],
    DailyPrice: ["id", "version", "shop", "amount_xof", "confirmed_at", "expires_at", "reservable"],
    DailyPriceShop: ["public_id", "name", "zone"],
    CodeChallenge: ["challenge_id", "phone_suffix", "expires_at", "resend_available_at", "server_time"],
    // The code that changes a payout account (M18; T13): the last two digits of the owner's own number, where it went.
    PayoutAccountCode: ["challenge_id", "phone_suffix", "expires_at", "resend_available_at", "server_time"],
    SignedIn: ["step", "session"],
    Session: ["access_token", "access_expires_at", "refresh_token", "refresh_expires_at", "server_time"],
    SecondFactorNeeded: ["step", "second_factor_token", "enrollment_required", "expires_at", "server_time"],
    SecondFactorEnrollment: ["otpauth_uri", "expires_at", "server_time"],
    Me: [
      "id",
      "phone_suffix",
      "display_name",
      "locality",
      "zones",
      "archived_zones",
      "interest_category_ids",
      "profile_complete",
      "version",
      "created_at",
    ],
    LocalityRef: ["id", "name"],
    ZoneRef: ["id", "name"],
    // The registration counts in the caller's own zones (countCatalogRegistrations): counts alone, naming
    // no branch, price, stock or quote (ai §7.3; T73).
    CatalogCounts: ["items", "server_time"],
    CatalogCount: ["entry_id", "registrations"],
    // Espace Pro's context: the caller's own merchants, the branches they work at, their roles and
    // capabilities there (T20) and where the address's own check stands, one word (FQ146); and the
    // invitations sent to their number, with what each would let them do; an acceptance's grant, to
    // the person who accepted it.
    ProContext: ["merchants", "branches", "invitations"],
    MerchantRef: ["id", "business_name"],
    BranchAccess: ["branch", "check_state", "roles", "capabilities"],
    BranchRef: ["id", "merchant_id", "name", "zone"],
    StaffInvitation: ["grant_id", "merchant", "branch", "role", "capabilities", "invited_at", "expires_at"],
    StaffGrant: STAFF_GRANT_FIELDS,
    "StaffGrant.member": ["display_name", "phone_suffix"],
    // The caller's own uploads (ADR-010): the signed URL to put one file at, and its state after; no
    // path, no bucket, no size, no merchant.
    UploadTicket: ["upload_id", "upload_url", "headers", "expires_at", "server_time"],
    "UploadTicket.headers": ["name", "value"],
    Upload: ["id", "purpose", "content_type", "status", "rejection", "created_at", "ready_at"],
    BuyerUpload: ["id", "purpose", "content_type", "status", "rejection", "created_at", "ready_at"],
    // Their own recording for a product's details (ADR-092), as an upload of theirs: where to put it, and its state.
    ShopRecordingTicket: ["recording_id", "upload_url", "headers", "expires_at", "server_time"],
    "ShopRecordingTicket.headers": ["name", "value"],
    ShopRecordingUpload: ["id", "status", "rejection", "seconds", "created_at", "ready_at", "server_time"],
    // The buyer's own requests (spec §4; T8, T14): the budget, here alone; the product as its revision
    // names it; the zones; the photos by URLs signed for the buyer; a count of branches, naming none (T73).
    IntentPreview: ["eligible_branches", "category", "server_time"],
    CategoryReach: ["id", "name", "eligible_branches"],
    IntentCategory: ["id", "name"],
    Intent: [
      "id",
      "reference",
      "state",
      "revision",
      "product",
      "category",
      "requirements",
      "condition",
      "quantity",
      "max_total_xof",
      "zones",
      "description",
      "accepts_alternatives",
      "warranty",
      "photos",
      "eligible_branches",
      "offers_received",
      "version",
      "expires_at",
      "created_at",
      "updated_at",
      "server_time",
    ],
    IntentProduct: ["kind", "entry_id", "version", "title", "brand", "model", "grade", "pack", "image", "archived"],
    ChoiceRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    NumberRequirement: ["type", "key", "label", "display", "importance", "source", "value", "comparison"],
    BooleanRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    PrivatePhoto: ["id", "url", "small_url", "url_expires_at"],
    IntentPage: ["items", "next_cursor", "server_time"],
    IntentSummary: [
      "id",
      "reference",
      "state",
      "title",
      "image",
      "quantity",
      "offers_received",
      "news",
      "expires_at",
      "updated_at",
    ],
    // What's new on the buyer's own request (B08): counts, the one branch and thread they are from, and no
    // more; nothing of an offer above the budget (T8). On no shop's audience.
    IntentNews: ["offers", "messages"],
    OffersNews: ["count", "revised", "branch"],
    MessagesNews: ["count", "branch", "thread_id"],
    SeenMarked: ["news", "server_time"],
    IntentRevision: ["intent", "material", "reconfirm_offer_ids", "withdrawn_offer_ids", "server_time"],
    // The buyer's own request's private offers (B09; T8, T14, T27, T71, T73): the offering branch, the
    // product as snapshotted, the terms, the actual item's photos signed for the buyer alone, the state and
    // the version before; never a registration, stock, who sent it, or an offer above the budget.
    IntentMatchPage: ["items", "next_cursor", "server_time"],
    BuyerOffer: [
      "id",
      "version",
      "intent_id",
      "intent_revision",
      "branch",
      "product",
      "quantity",
      "unit_price_xof",
      "fees",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
      "details",
      "thread_id",
      "server_time",
      "photos",
      "state",
      "storefront_id",
      "received_at",
      "revised_at",
      "previous",
    ],
    ...SCANNED_SHOP_DETAILS,
    OfferVersion: [
      "version",
      "product",
      "quantity",
      "unit_price_xof",
      "fees",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
    ],
    OfferProduct: ["variant", "catalog_version", "condition", "alternative"],
    OfferFee: ["label", "amount_xof"],
    // The buyer's threads (B09; spec §5; FQ48; T10): the branch, the state and times; each message's side,
    // text and time; never a person's name, phone or account. A report's receipt.
    ThreadList: ["items"],
    Thread: ["id", "intent_id", "branch", "state", "last_message_at", "created_at"],
    ThreadMessagePage: ["thread", "items", "next_cursor", "server_time"],
    ThreadMessage: ["id", "author", "body", "hidden", "sent_at"],
    ReportReceipt: ["id", "received_at"],
    // The buyer's own suggestions of missing products (cat §6.3; FQ55): what they wrote, Studio's
    // requests by what they read, a rejection's reason, the entry's public card, and the part of the app it
    // was made in when that isn't Trouve-moi ça; never the operator, Studio's own note, a resolution's note
    // or the duplicate group.
    CatalogSuggestionPage: ["items", "next_cursor"],
    CatalogSuggestion: [
      "id",
      "suggested",
      "current",
      "feature",
      "status",
      "exchanges",
      "entry",
      "reason",
      "version",
      "created_at",
      "decided_at",
    ],
    CatalogSuggestionDescription: ["category_id", "product_name", "brand", "details", "attributes"],
    CatalogSuggestionExchange: ["kind", "message", "corrected", "at"],
    // The buyer's own reservations (B22, B23; spec §14; T13, T72): the offer's terms as reserved, the branch,
    // where and when to collect, the deadline, what the counter collects and the purchase's reference; the
    // code in PickupCode alone, which getPickupCode alone answers; never in a command's answer.
    ReservationPreview: [
      "branch",
      "product",
      "quantity",
      "total_xof",
      "amount_due_xof",
      "deadline",
      "pickup",
      "server_time",
    ],
    // What a plan adds to what it made (B23, M12, M16; ADR-078): the plan, the final price, what of it was paid online.
    CampaignPurchase: ["campaign_id", "final_xof", "paid_online_xof", "simulated", "late", "ended_because"],
    Reservation: [
      "id",
      "source",
      "reference",
      "state",
      "branch",
      "product",
      "quantity",
      "total_xof",
      "amount_due_xof",
      "deadline",
      "on_hold",
      "stock_exception",
      "campaign",
      "purchase_id",
      "created_at",
      "version",
      "intent_id",
      "offer_id",
      "offer_version",
      "payment_id",
      "unit_price_xof",
      "fees",
      "pickup",
      "branch_standing",
      "thread_id",
      "server_time",
    ],
    PickupPlace: ["address", "landmark", "hours", "moved_to"],
    PickupMove: ["address", "landmark"],
    OpeningHours: ["day", "opens", "closes"],
    ReservationPage: ["items", "next_cursor", "server_time"],
    ReservationSummary: [
      "id",
      "reference",
      "state",
      "branch",
      "title",
      "product",
      "quantity",
      "amount_due_xof",
      "deadline",
      "on_hold",
      "stock_exception",
      "campaign",
      "ended_at",
    ],
    PickupCode: ["reservation_id", "code", "expires_at", "server_time"],
    PickupCodeReissue: ["reservation_id", "reissued_at", "server_time"],
    // The buyer's own purchases (B23, B24; spec §14; T13, T25, T72): the reference, the state now, what the
    // counter collects, the deadline and the receipt once handed over; never who confirmed it, nor a code.
    Purchase: [
      "id",
      "reference",
      "state",
      "branch",
      "product",
      "quantity",
      "amount_due_xof",
      "on_hold",
      "reservation_id",
      "deadline",
      "campaign",
      "receipt",
      "server_time",
      "payment_id",
      "review",
      "reviewable",
    ],
    // The buyer's own review (B24; spec §20; FQ44): as public, with when it was written and whether Studio
    // hid it; never who reported it.
    MyReview: [
      "id",
      "price_compliance",
      "accuracy",
      "availability",
      "service",
      "collection",
      "text",
      "purchase_month",
      "response",
      "hidden",
      "created_at",
    ],
    ReviewResponse: ["text", "responded_at"],
    Receipt: [
      "product",
      "quantity",
      "branch",
      "warranty_months",
      "fees",
      "total_xof",
      "paid_at_counter_xof",
      "paid_online_xof",
      "outstanding_xof",
      "counter_receipt_reference",
      "handed_over_at",
    ],
    PurchasePage: ["items", "next_cursor", "server_time"],
    // The buyer's payments (B28; spec §13, §27; T9, T34, T38): their sums by our references alone; never the
    // partner's reference or its word, what's to be checked, nor the shop's share.
    PaymentPage: ["items", "next_cursor", "server_time"],
    PaymentSummary: [
      "id",
      "reference",
      "kind",
      "state",
      "simulated",
      "currency",
      "for",
      "network",
      "amount_xof",
      "fees_xof",
      "has_place",
      "started_at",
      "confirmed_at",
      "refunded_xof",
      "refund_owed_xof",
      "refund_state",
    ],
    // A plan's payment names the plan (B28), and where to pay while the place is held (B18): its buyer's alone.
    Payment: [
      "id",
      "reference",
      "campaign_id",
      "purchase_id",
      "kind",
      "state",
      "simulated",
      "currency",
      "for",
      "network",
      "amount_xof",
      "fees_xof",
      "has_place",
      "started_at",
      "confirmed_at",
      "refunded_xof",
      "refund_owed_xof",
      "received_xof",
      "final_price_xof",
      "pickup_balance_xof",
      "refunds",
      "problems",
      "case_id",
      "pay_url",
      "can_check",
      "server_time",
    ],
    PaymentCheck: ["reply", "payment"],
    // One given back or to be (B28): never the partner's reference or its word, why it's to be checked, who follows it,
    // nor one that another took the place of.
    Refund: [
      "id",
      "reference",
      "amount_xof",
      "reason",
      "state",
      "late",
      "awaiting_recovery",
      "owed_since",
      "sent_at",
      "confirmed_at",
    ],
    PaymentProduct: ["variant", "catalog_version", "condition", "quantity", "branch"],
    PurchaseSummary: [
      "id",
      "reference",
      "state",
      "branch",
      "title",
      "quantity",
      "total_xof",
      "handed_over_at",
      "on_hold",
      "reviewable",
      "campaign",
    ],
    // The buyer's own cases (B30; slice 8): never an internal note or reason, an operator, a case Studio
    // opened, nor the subject's code or budget.
    SupportCase: [
      "id",
      "reference",
      "kind",
      "state",
      "subject",
      "payment",
      "next_news_at",
      "statement",
      "evidence",
      "on_hold",
      "history",
      "resolution",
      "appeal",
      "opened_at",
      "updated_at",
      "server_time",
    ],
    SupportSubject: ["type", "id", "reference", "title", "branch"],
    // The payment one is about (Stage 4): never that its shop was written to or answered, nor that its money is held.
    SupportCasePayment: [
      "payment_id",
      "reference",
      "problem",
      "product_title",
      "branch",
      "simulated",
      "decision",
      "awaiting_recovery",
    ],
    SupportEvent: ["kind", "at", "text", "photos"],
    SupportResolution: ["outcome", "message", "decided_at", "new_deadline", "money"],
    SupportMoney: ["paid_online_xof", "paid_at_counter_xof", "refund_due_xof"],
    SupportAppeal: ["statement", "sent_at", "answer", "answered_at"],
    SupportCasePage: ["items", "next_cursor", "server_time"],
    SupportCaseSummary: [
      "id",
      "reference",
      "kind",
      "state",
      "subject",
      "payment",
      "on_hold",
      "opened_at",
      "updated_at",
    ],
    // The buyer's own Trouve-moi ça session (B05 to B07; ai §4, §5; T8, T66 to T68): its step by ids and
    // keys; the terms, the budget here alone; the candidates' cards and counts, naming no branch (T73).
    // Never a transcript, a prompt, a model's output, another person or a branch.
    IntentGuidance: [
      "id",
      "version",
      "status",
      "step",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "terms",
      "candidates",
      "extra_zones",
    ],
    GuidanceStep: [
      "component",
      "question",
      "reason",
      "attribute_key",
      "option_values",
      "category_ids",
      "entry_ids",
      "skippable",
    ],
    IntentGuidanceTerms: [
      "category",
      "product",
      "requirements",
      "unknown_keys",
      "condition",
      "quantity",
      "max_total_xof",
    ],
    "IntentGuidanceTerms.category": ["category", "source", "confirmation_required"],
    "IntentGuidanceTerms.product": ["entry", "source", "confirmation_required"],
    "IntentGuidanceTerms.condition": ["value", "source", "confirmation_required"],
    "IntentGuidanceTerms.quantity": ["value", "source", "confirmation_required"],
    "IntentGuidanceTerms.max_total_xof": ["value", "source", "confirmation_required"],
    GuidanceRequirement: ["value", "importance", "source", "confirmation_required"],
    GuidanceCandidate: ["entry", "registrations"],
    // The buyer's own search in Le Prix du Jour (B10; ai §8.1; T2, T66 to T68): its step, the filters by the
    // catalog's words, its zones, and the packs found with the prices everyone reads. Never a transcript, a prompt,
    // a model's output, another person, or a shop but by its public page.
    DailyPriceGuidance: [
      "id",
      "version",
      "status",
      "step",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "filters",
      "zones",
      "candidates",
    ],
    DailyPriceStep: [
      "component",
      "question",
      "reason",
      "attribute_key",
      "option_values",
      "names",
      "sizes",
      "category_ids",
      "entry_ids",
      "skippable",
    ],
    DailyProduct: ["variant", "shops", "lowest", "counted_until"],
    DailyPriceFilters: ["name", "category", "brand", "grade", "size", "attributes", "unknown_keys"],
    "DailyPriceFilters.name": ["value", "source", "confirmation_required"],
    "DailyPriceFilters.category": ["category", "source", "confirmation_required"],
    "DailyPriceFilters.brand": ["value", "source", "confirmation_required"],
    "DailyPriceFilters.grade": ["value", "source", "confirmation_required"],
    "DailyPriceFilters.size": ["value", "source", "confirmation_required"],
    "DailyPriceFilters.attributes": ["value", "source", "confirmation_required"],
    // The account's own consent, its recording's signed URL and the transcript, to its owner alone (T70).
    VoiceConsent: [
      "state",
      "disclosure_version",
      "given_version",
      "current",
      "given_at",
      "withdrawn_at",
      "server_time",
    ],
    VoiceRecordingTicket: ["recording_id", "upload_url", "headers", "expires_at", "server_time"],
    "VoiceRecordingTicket.headers": ["name", "value"],
    VoiceTranscript: ["recording_id", "text", "server_time"],
    Category: ["id", "name", "parent_id"],
    ...SCANNED_CARD,
    ...SCANNED_VALUES,
    Pack: ["count", "container", "size"],
    PackSize: ["value", "unit"],
    Error: ERROR_FIELDS,
  },
  // A merchant's staff about their merchant and branches: the owner's record with Studio's reason,
  // a branch's details, and the storefront's preview, which is the public storefront's fields alone
  // (W03; T9, T16). A business number only as its last two digits; no member of staff, no document.
  // A merchant's owner about their merchant (M02): its record, its branches by name, its verification
  // with Studio's reasons and requests; the business number by its last two digits.
  owner: {
    Merchant: [
      "id",
      "business_name",
      "business_phone_suffix",
      "category_ids",
      "branches",
      "branch_checks",
      "verification",
      "campaign_eligibility",
      "version",
      "created_at",
    ],
    // An address's own check (FQ146), as its shop's owner alone reads it: what Studio asks for, and why.
    BranchCheck: ["branch", "state", "requested_items", "reason", "submitted_at", "decided_at", "version"],
    BranchRef: ["id", "merchant_id", "name", "zone"],
    ZoneRef: ["id", "name"],
    Verification: [
      "id",
      "status",
      "permitted_activities",
      "requested_items",
      "reason",
      "submitted_at",
      "decided_at",
      "version",
    ],
    CampaignEligibility: ["status", "missing"],
    // The merchant's staff (M21): a holder's name only once accepted, never a whole number (T13, T21).
    StaffGrantList: ["items"],
    StaffGrant: STAFF_GRANT_FIELDS,
    "StaffGrant.member": ["display_name", "phone_suffix"],
    Error: ERROR_FIELDS,
  },
  // A branch's staff about that branch (M20): its details, never the merchant's record.
  branch: {
    Branch: [
      "id",
      "merchant_id",
      "name",
      "locality",
      "zone",
      "address",
      "landmark",
      "hours",
      "photos",
      "presentation",
      "check_state",
      "version",
    ],
    LocalityRef: ["id", "name"],
    ZoneRef: ["id", "name"],
    OpeningHours: ["day", "opens", "closes"],
    PublicPhoto: ["id", "url", "width", "height"],
    // The branch's proposals of a missing product (M07): as the shop wrote them, with Studio's
    // decision and, for a rejection alone, its reason; never the note to Studio, nor who proposed.
    // Since slice 2d (cat §6.1, §6.2): its version, condition and consent, Studio's requests by what
    // the shop reads (never the operator nor Studio's own note), the shop's answers, the corrected
    // description, and what the decision registered.
    CatalogProposalPage: ["items", "next_cursor"],
    CatalogProposal: [
      "id",
      "branch",
      "proposed",
      "photos",
      "status",
      "variant",
      "reason",
      "created_at",
      "decided_at",
      "version",
      "condition",
      "consented_at",
      "exchanges",
      "current",
      "registration",
    ],
    CatalogProposalExchange: ["kind", "message", "corrected", "at"],
    CatalogProposalRegistered: ["outcome", "branch_product_id"],
    CatalogProposalNotRegistered: ["outcome", "reason"],
    BranchRef: ["id", "merchant_id", "name", "zone"],
    ProposedVariant: ["category_id", "product_name", "brand", "grade", "model", "gtin", "pack", "specs", "attributes"],
    Pack: ["count", "container", "size"],
    PackSize: ["value", "unit"],
    Spec: ["key", "label", "value"],
    VariantRef: ["id", "label"],
    // The branch's stock and its history (M11): counts and movements in a condition (ADR-052), each
    // with its note and who recorded it, by their grant and name; never Studio's operator, whose merge
    // says `studio` alone.
    StockPage: ["items", "next_cursor"],
    StockLine: ["variant", "condition", "counts", "version", "updated_at"],
    StockCounts: ["on_hand", "free", "reserved", "pooled", "uncovered"],
    StockMovementPage: ["items", "next_cursor"],
    StockMovement: [
      "id",
      "branch_id",
      "variant",
      "condition",
      "reason",
      "on_hand_delta",
      "free_delta",
      "reserved_delta",
      "pooled_delta",
      "uncovered_delta",
      "counts_after",
      "version_after",
      "note",
      "recorded_by",
      "campaign_id",
      "recorded_at",
    ],
    "StockMovement.recorded_by": ["source", "grant_id", "display_name"],
    // Mes produits (M07): the branch's registrations, each with its variant's card, condition, state
    // and availability; never who registered or changed one. A batch's rows as sent, each with its
    // registration or its reason. In the list, on a product's own page and after its save, its price too,
    // for whoever may give one there (each amount, time and end planted is read by those alone: world.ts
    // `plantPrices`), and its count, for the branch's own staff (ADR-090; T20).
    BranchListedProductPage: ["items", "prices_hidden_reason", "next_cursor", "server_time"],
    BranchProductSheet: ["branch", "variant", "lines", "prices_hidden_reason", "server_time"],
    // With its shop's own details on it, a recording by its id too, and when Studio took them off (ADR-092).
    BranchProductLine: ["condition", "registration", "price", "stock", "no_price_reason", "details"],
    BranchProductDetails: ["id", "note", "voice", "photos", "saved_at", "taken_off_at"],
    BranchProductPhoto: ["upload_id", "url", "small_url", "url_expires_at", "width", "height"],
    BranchPresentation: ["id", "note", "voice", "saved_at", "taken_off_at"],
    BranchProductRecording: ["recording_id", "seconds"],
    BranchProductStanding: ["id", "version", "state", "availability"],
    BranchProductSaved: ["product", "prices_hidden_reason", "server_time", "details"],
    BranchProductPrice: [
      "version",
      "availability",
      "amount_xof",
      "confirmed_at",
      "expires_at",
      "current",
      "not_current_reason",
      "withdrawal",
    ],
    BranchProductStock: ["counts", "version"],
    BranchListedProduct: [
      "id",
      "branch",
      "variant",
      "variant_status",
      "condition",
      "state",
      "availability",
      "confirmed_at",
      "version",
      "registered_at",
      "updated_at",
      "price",
      "stock",
    ],
    BranchProduct: [
      "id",
      "branch",
      "variant",
      "variant_status",
      "condition",
      "state",
      "availability",
      "confirmed_at",
      "version",
      "registered_at",
      "updated_at",
    ],
    BranchProductBatch: ["id", "branch", "results", "server_time"],
    // The branch's own price list (M08): each line's last price, current or not, for its staff alone.
    BranchPriceList: ["branch", "hidden_reason", "items", "next_cursor", "server_time"],
    BranchPrice: [
      "variant",
      "version",
      "availability",
      "amount_xof",
      "confirmed_at",
      "expires_at",
      "current",
      "not_current_reason",
      "withdrawal",
    ],
    // Why Mon Bro took the price down: what was found and when, never who or their note.
    PriceWithdrawal: ["reason", "withdrawn_at"],
    BranchPriceResults: ["branch", "results", "server_time"],
    // A Plan d'achat a shop could answer (M23; spec §8; ADR-112; T10, T12): what people want, how many still do and in
    // which zones, the shop's own products that are it and its own answer. Never who, the public's count, another shop's
    // answer, nor how many there are.
    BranchBuyingPlanPage: ["items", "next_cursor", "server_time"],
    BranchBuyingPlanSummary: [
      ...["id", "product", "details", "condition", "desired_xof", "creator_name"],
      ...["zone", "interested_here", "ends_at", "answered"],
    ],
    BranchBuyingPlan: [
      ...["id", "product", "details", "condition", "desired_xof", "creator_name", "zone", "interested_here", "ends_at"],
      ...["images", "interested", "zones", "matches", "answer", "server_time"],
    ],
    "BranchBuyingPlan.answer": ["campaign_id", "answered_at"],
    BuyingPlanZoneCount: ["zone", "interested"],
    BuyingPlanMatch: ["registration_id", "variant", "condition", "campaign"],
    "BuyingPlanMatch.campaign": ["id", "can_answer"],
    BuyingPlanProduct: SCANNED_BUYING_PLAN.BuyingPlanProduct,
    BuyingPlanChoiceDetail: SCANNED_BUYING_PLAN.BuyingPlanChoiceDetail,
    BuyingPlanNumberDetail: SCANNED_BUYING_PLAN.BuyingPlanNumberDetail,
    BuyingPlanBooleanDetail: SCANNED_BUYING_PLAN.BuyingPlanBooleanDetail,
    BranchPriceConfirmed: ["outcome", "variant_id", "price"],
    BranchPriceRefused: ["outcome", "variant_id", "reason", "price"],
    // The prices asked of the branch (M09; FQ48): each buyer by their question's id and when they asked, with
    // the branch's own answer. Never who, where, or how many shops they asked.
    BranchPriceInquiryPage: ["branch", "items", "next_cursor", "server_time"],
    BranchPriceInquiry: ["variant", "waiting", "askers", "asker_count", "price"],
    BranchPriceAsker: ["inquiry_id", "asked_at", "expires_at", "answer"],
    BranchPriceAnswer: ["id", "version", "state", "amount_xof", "answered_at", "expires_at"],
    PriceAnswerResult: ["answer", "server_time"],
    BranchProductRegistered: ["outcome", "variant_id", "condition", "registration"],
    BranchProductChanged: ["outcome", "registration_id", "registration"],
    BranchProductUnchanged: ["outcome", "variant_id", "condition", "registration_id", "registration"],
    BranchProductRejected: ["outcome", "variant_id", "condition", "registration_id", "reason"],
    // What a plan adds to what it made (B23, M12, M16; ADR-078): the plan, the final price, what of it was paid online; why
    // it ended, for whoever reads a sale's case there, and for the others only when the shop couldn't supply it (T9).
    CampaignPurchase: ["campaign_id", "final_xof", "paid_online_xof", "simulated", "late", "ended_because"],
    // The branch's reservations (M12; spec §14; FQ45, FQ48; T8, T13): each by its purchase's reference, the
    // product as reserved, the quantity, what the counter collects, the deadline and its state now; never a
    // code, the buyer, the request or its budget.
    BranchReservationPage: ["items", "next_cursor", "server_time"],
    BranchReservation: [
      "id",
      "source",
      "reference",
      "state",
      "branch",
      "product",
      "quantity",
      "total_xof",
      "amount_due_xof",
      "deadline",
      "on_hold",
      "stock_exception",
      "campaign",
      "purchase_id",
      "created_at",
    ],
    // The branch's purchases at the counter (M16, M17; spec §14; FQ48; T8, T13, T25): the reference, the
    // product as reserved, what to collect, the deadline, the state now, the receipt once handed over and the
    // role that confirmed it; never a code, the buyer or the request.
    BranchPurchase: [
      "id",
      "reference",
      "state",
      "branch",
      "product",
      "quantity",
      "amount_due_xof",
      "on_hold",
      "reservation_id",
      "deadline",
      "campaign",
      "receipt",
      "server_time",
      "handed_over_by",
    ],
    Receipt: [
      "product",
      "quantity",
      "branch",
      "warranty_months",
      "fees",
      "total_xof",
      "paid_at_counter_xof",
      "paid_online_xof",
      "outstanding_xof",
      "counter_receipt_reference",
      "handed_over_at",
    ],
    OfferFee: ["label", "amount_xof"],
    BranchPurchasePage: ["items", "next_cursor", "server_time"],
    BranchPurchaseSummary: [
      "id",
      "reference",
      "state",
      "title",
      "product",
      "quantity",
      "amount_due_xof",
      "on_hold",
      "deadline",
      "campaign",
      "handed_over_at",
    ],
    // The branch's reviews (spec §20; FQ44, FQ70; T8, T13): as public, with whether it reported one and
    // whether Studio hid it; never the buyer, the purchase, its price or a day.
    BranchReviewPage: ["items", "next_cursor", "server_time"],
    BranchReview: [
      "id",
      "price_compliance",
      "accuracy",
      "availability",
      "service",
      "collection",
      "text",
      "purchase_month",
      "response",
      "branch",
      "hidden",
      "reported",
    ],
    ReviewResponse: ["text", "responded_at"],
    ReportReceipt: ["id", "received_at"],
    // Mon audience (ADR-099): four totals, never who follows the shop or opened its page.
    ShopAudience: ["followers", "new_followers", "visits", "product_views", "since", "server_time"],
    // Espace Pro's Accueil (M04; T20): counts only, each for a capability the caller holds there.
    BranchDashboard: [
      "branch",
      "pickups_due",
      "on_hold",
      "stock_exceptions",
      "unanswered_leads",
      "offers_to_reconfirm",
      "prices_to_confirm",
      "price_inquiries",
      "case_questions",
      "server_time",
    ],
    // The shop's cases (M19; T9, T14, T20): its own sale, words and photos, and the problem in ours. Never a customer, what
    // they wrote or sent, their payment, their case, or who acted, an operator or a colleague.
    // « Compte de versement » (M18; T13; FQ129): the account by its last two digits, whose it is by a word, and never the
    // name it's in.
    PayoutAccountView: ["simulated", "account", "networks", "holders", "server_time"],
    // A Plan d'offre as its shop prepares it (M13; T9): its own product, free units and terms, and what its own page will
    // say. About no buyer: nobody has joined what isn't published.
    CampaignReadiness: ["can_publish", "eligibility", "check_state", "limits", "server_time"],
    CampaignEligibility: ["status", "missing"],
    CampaignLimits: [
      ...[
        "places_min",
        "places_max",
        "max_each",
        "tiers_min",
        "tiers_max",
        "opens_within_days",
        "runs_days_min",
        "runs_days_max",
      ],
      ...["pickup_within_days", "pickup_days_min", "pickup_days_max", "pickup_days_usual"],
    ],
    CampaignPreview: [
      ...["product", "simulated", "currency", "free_units", "problems", "deposit", "yields", "will_say", "terms_hash"],
      "server_time",
    ],
    CampaignProduct: ["variant", "catalog_version", "condition"],
    CampaignTermsProblem: ["field", "row", "problem", "least", "most", "earliest", "latest"],
    CampaignDepositRange: ["least_xof", "most_xof", "step_xof"],
    CampaignYield: ["from", "unit_xof", "online_xof", "counter_xof"],
    CampaignWillSay: [
      ...["places", "minimum", "warranty_months", "tiers", "upfront", "opens_at", "closes_at", "cancel_before"],
      ...["pickup", "max_each"],
    ],
    CampaignTier: ["from", "to", "unit_xof", "current"],
    CampaignUpfront: ["kind", "amount_xof", "fees_xof", "total_xof"],
    CampaignPickup: ["place", "from", "until"],
    // One it published, followed (M14, M18; T9, T10): its numbers and its terms. Never a buyer, a payment or a code.
    BranchCampaignPage: ["items", "next_cursor", "server_time"],
    BranchCampaignSummary: [
      ...["id", "state", "simulated", "currency", "product", "confirmed", "being_paid", "free", "places", "minimum"],
      ...["max_each", "provisional_xof", "maximum_xof", "final_xof", "opens_at", "stops", "closes_at"],
    ],
    BranchCampaign: [
      ...["id", "state", "simulated", "currency", "product", "confirmed", "being_paid", "free", "places", "minimum"],
      ...["provisional_xof", "opens_at", "closes_at", "registration_id", "maximum_xof", "warranty_months", "tiers"],
      // The one price of all, once it has succeeded (T36).
      ...["final_xof", "max_each"],
      ...["upfront", "cancel_before", "pickup", "next", "result_expected_at", "stops", "if_cancelled", "server_time"],
      // Once it has ended: when, what goes back, and that its shop cancelled it, never who of the shop.
      ...["decided_at", "back_xof", "back_buyers", "cancelled", "result"],
      // What Mon Bro stopped or cancelled there, and the reason written for its shop: never who of Mon Bro (FQ143).
      "stopped",
    ],
    "BranchCampaign.stopped": ["at", "reason"],
    "BranchCampaign.cancelled": ["at", "by", "reason"],
    CampaignNext: ["missing", "unit_xof"],
    CampaignIfCancelled: ["buyers", "pieces", "back_xof"],
    // What it brought once it has succeeded (M15): sums and counts, never which buyer.
    CampaignResult: [
      ...["final_xof", "buyers", "pieces", "online_xof", "counter_xof", "left_to_collect_xof"],
      ...["to_hand_over", "handed_over", "late", "on_hold", "ended"],
    ],
    PickupPlace: ["address", "landmark", "hours", "moved_to"],
    PickupMove: ["address", "landmark"],
    PayoutAccount: ["network", "number_suffix", "holder", "state", "changed_at", "verified_at", "payouts_wait_until"],
    PayoutNetwork: ["id", "name"],
    // « Argent de la boutique » (M18; T9, T13, T20, T42): one branch's sums, blocked sales and payouts. Never a customer or
    // their payment, the partner's own words or reference, nor who at Mon Bro sent a payout.
    BranchFinances: [
      ...["branch", "simulated", "currency", "at_partner_xof", "ready_xof", "on_its_way_xof", "waiting_xof"],
      ...["blocked_xof", "blocked_for_all", "paid_out_xof", "undecided_xof", "to_give_back_xof", "to_return_xof"],
      ...["debts", "server_time"],
    ],
    BranchDebt: ["reference", "sale_reference", "owed_xof", "left_xof", "returned_at"],
    BranchBlockedSalePage: ["items", "next_cursor", "server_time"],
    BranchBlockedSale: [
      ...["sale_id", "reference", "simulated", "product_title", "quantity", "amount_xof", "collected_at", "reasons"],
      ...["blocked_since", "case_id"],
    ],
    BranchPayoutPage: ["items", "next_cursor", "server_time"],
    BranchPayoutSummary: BRANCH_PAYOUT,
    BranchPayout: [...BRANCH_PAYOUT, "currency", "lines", "case_id", "server_time"],
    BranchPayoutSale: ["sale_id", "reference", "product_title", "quantity", "amount_xof", "collected_at"],
    BranchCasePage: ["items", "next_cursor", "server_time"],
    BranchCaseSummary: BRANCH_CASE_SUMMARY,
    BranchCase: [
      ...BRANCH_CASE_SUMMARY,
      "statement",
      "evidence",
      "history",
      "decision",
      "appeal",
      "can_add",
      "can_appeal",
      "server_time",
    ],
    BranchCaseSale: BRANCH_CASE_SALE,
    BranchCasePayout: BRANCH_CASE_PAYOUT,
    BranchCaseQuestion: BRANCH_CASE_QUESTION,
    BranchCaseEvent: ["kind", "at", "text", "photos"],
    BranchCaseDecision: ["outcome", "message", "decided_at", "not_paid_xof"],
    BranchCaseAppealView: ["statement", "sent_at", "answer", "answered_at"],
    PrivatePhoto: ["id", "url", "small_url", "url_expires_at"],
    OfferProduct: ["variant", "catalog_version", "condition", "alternative"],
    // A staff member's own Mes produits search session at the branch (M07; ai §3, §19; T65 to T68): its step,
    // the filters by the catalog's words, the candidates' public cards and whether this branch registered
    // each. Never a transcript, a prompt, a model's output, another branch's registrations or a count.
    ProductSelectionGuidance: [
      "id",
      "version",
      "status",
      "step",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "branch",
      "filters",
      "candidates",
    ],
    GuidanceStep: [
      "component",
      "question",
      "reason",
      "attribute_key",
      "option_values",
      "category_ids",
      "entry_ids",
      "registration_ids",
      "skippable",
    ],
    ProductSelectionFilters: ["category", "brand", "attributes", "unknown_keys", "condition"],
    "ProductSelectionFilters.category": ["category", "source", "confirmation_required"],
    "ProductSelectionFilters.brand": ["value", "source", "confirmation_required"],
    "ProductSelectionFilters.attributes": ["value", "source", "confirmation_required"],
    "ProductSelectionFilters.condition": ["value", "source", "confirmation_required"],
    ProductSelectionCandidate: ["entry", "registered"],
    // A staff member's own guidance on a lead's private offer (M06; ai §7.2; T8, T10, T22, T67): the lead's
    // request and revision, and the draft's four values with their sources. Never the budget, the buyer, the
    // note, the fees, another shop's offer or stock.
    OfferGuidance: [
      "id",
      "version",
      "status",
      "step",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "branch",
      "intent_id",
      "intent_revision",
      "draft",
    ],
    OfferGuidanceDraft: ["registration_id", "unit_price_xof", "warranty_months", "valid_until"],
    "OfferGuidanceDraft.registration_id": ["value", "source", "confirmation_required"],
    "OfferGuidanceDraft.unit_price_xof": ["value", "source", "confirmation_required"],
    "OfferGuidanceDraft.warranty_months": ["value", "source", "confirmation_required"],
    "OfferGuidanceDraft.valid_until": ["value", "source", "confirmation_required"],
    // A staff member's own guidance on a plan's terms (M13; ai §10.1; T10, T67): what their last message says, in
    // numbers and days, and the fields it was unsure of. Never a buyer, stock or another price.
    CampaignGuidance: [
      "id",
      "version",
      "status",
      "step",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "branch",
      "heard",
      "unsure",
    ],
    CampaignTermsHeard: [
      "places",
      "minimum",
      "warranty_months",
      "tiers",
      "upfront",
      "deposit_xof",
      "closes_on",
      "closes_time",
      "pickup_from",
      "pickup_until",
    ],
    "CampaignTermsHeard.tiers": ["from", "unit_xof"],
    Category: ["id", "name", "parent_id"],
    ...SCANNED_CARD,
    ...SCANNED_VALUES,
    Error: ERROR_FIELDS,
  },
  // The public storefront as a guest will see it (W03, T16), previewed by the owner or a manager.
  lead: {
    // A request as an eligible branch's staff read it (Demandes, M05, M06; T8, T10, T65): its reference,
    // the asking branch and its zone, the product, the requirements, the description and photos, the
    // branch's own matches and offers; never the budget, the buyer, the other zones or another branch.
    LeadPage: ["items", "next_cursor", "server_time"],
    LeadSummary: [
      "id",
      "reference",
      "branch",
      "state",
      "quantity",
      "condition",
      "zone",
      "category",
      "wants_cheaper",
      "expires_at",
      "received_at",
      "title",
      "image",
      "requirements",
      "matches",
      "offer_state",
    ],
    Lead: [
      "id",
      "reference",
      "branch",
      "state",
      "quantity",
      "condition",
      "zone",
      "category",
      "wants_cheaper",
      "expires_at",
      "received_at",
      "revision",
      "product",
      "requirements",
      "description",
      "accepts_alternatives",
      "warranty",
      "photos",
      "matches",
      "offers",
      "thread_id",
      "server_time",
    ],
    IntentCategory: ["id", "name"],
    LeadMatch: ["registration_id", "variant", "condition", "alternative"],
    LeadOfferSummary: ["id", "version", "state"],
    // The branch's own offers (M06, M10; T8, T10, T71): the terms it sent, its photos by id alone, its
    // state, when its buyer accepted it (while reserved), and its own version before; never the reservation
    // (T20), whether the buyer sees it, the budget, the buyer or another branch's offer.
    BranchOffer: [
      "id",
      "version",
      "intent_id",
      "intent_revision",
      "branch",
      "product",
      "quantity",
      "unit_price_xof",
      "fees",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
      "details",
      "thread_id",
      "server_time",
      "photo_ids",
      "state",
      "sent_at",
      "accepted_at",
      "previous",
    ],
    ...SCANNED_SHOP_DETAILS,
    OfferVersion: [
      "version",
      "product",
      "quantity",
      "unit_price_xof",
      "fees",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
    ],
    BranchOfferPage: ["items", "next_cursor", "server_time"],
    BranchOfferSummary: [
      "id",
      "version",
      "intent_id",
      "intent_revision",
      "branch",
      "product",
      "quantity",
      "total_xof",
      "valid_until",
      "state",
      "sent_at",
    ],
    OfferProduct: ["variant", "catalog_version", "condition", "alternative"],
    OfferFee: ["label", "amount_xof"],
    ReportReceipt: ["id", "received_at"],
    // The branch's thread with a buyer (M06, M10; FQ48; T10): never the buyer, nor which staff member wrote.
    Thread: ["id", "intent_id", "branch", "state", "last_message_at", "created_at"],
    ThreadMessagePage: ["thread", "items", "next_cursor", "server_time"],
    ThreadMessage: ["id", "author", "body", "hidden", "sent_at"],
    BranchRef: ["id", "merchant_id", "name", "zone"],
    ZoneRef: ["id", "name"],
    IntentProduct: ["kind", "entry_id", "version", "title", "brand", "model", "grade", "pack", "image", "archived"],
    ChoiceRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    NumberRequirement: ["type", "key", "label", "display", "importance", "source", "value", "comparison"],
    BooleanRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    PrivatePhoto: ["id", "url", "small_url", "url_expires_at"],
    ...SCANNED_VARIANT_CARD,
    ...SCANNED_STATED,
    Pack: ["count", "container", "size"],
    PackSize: ["value", "unit"],
    Error: ERROR_FIELDS,
  },
  storefront: {
    ...SCANNED_SHOP_DETAILS,
    StorefrontPreview: ["storefront", "published", "server_time"],
    PublicStorefront: [
      "public_id",
      "business_name",
      "name",
      "locality",
      "zone",
      "address",
      "landmark",
      "hours",
      "photos",
      "presentation",
      "category_ids",
      "categories",
      "standing",
    ],
    // A zone's shops (ADR-099): what each one's page says of it. Never its business's name, how many follow it, or one
    // whose page isn't public.
    StorefrontCardPage: ["items", "next_cursor", "server_time"],
    StorefrontCard: ["public_id", "name", "zone", "standing", "categories", "photo"],
    CategoryRef: ["id", "name"],
    LocalityRef: ["id", "name"],
    ZoneRef: ["id", "name"],
    OpeningHours: ["day", "opens", "closes"],
    StorefrontPhoto: ["url", "small_url", "width", "height"],
    // The public page and its reviews (W03, B31; spec §20; FQ44): never the buyer, the purchase, its
    // price, a day, or whether the branch reported a review. Its prices are those that count now (FQ51), alone or beside
    // what it has now (ADR-099): never how many it has, nor a price that ended.
    PublicStorefrontView: [
      "storefront",
      "other_branches",
      "prices",
      "price_count",
      "products",
      "product_count",
      "counted_until",
      "campaigns",
      "server_time",
    ],
    StorefrontProduct: ["variant", "price"],
    ShopPrice: ["id", "amount_xof", "confirmed_at", "expires_at"],
    ...SCANNED_PLAN_LINE,
    DailyPriceShop: ["public_id", "name", "zone"],
    StorefrontLink: ["public_id", "name", "zone", "standing"],
    StorefrontPrice: ["id", "variant", "amount_xof", "confirmed_at", "expires_at"],
    ...SCANNED_VARIANT_CARD,
    ...SCANNED_STATED,
    Pack: ["count", "container", "size"],
    PackSize: ["value", "unit"],
    PublicReviewPage: ["summary", "items", "next_cursor"],
    RatingSummary: ["reviews", "price_compliance", "accuracy", "availability", "service", "collection"],
    PublicReview: [
      "id",
      "price_compliance",
      "accuracy",
      "availability",
      "service",
      "collection",
      "text",
      "purchase_month",
      "response",
    ],
    ReviewResponse: ["text", "responded_at"],
    Error: ERROR_FIELDS,
  },
  // Studio's staff, through a Studio session: counts, roles and the geography; no buyer, no number.
  studio: {
    StudioOverview: [
      "viewer_display_name",
      "viewer_roles",
      "localities",
      "active_branches",
      "queues",
      "environment",
      "ai_spending",
      "finance",
      "late_since",
      "details_reports",
      "price_drops",
      "buying_plan_reports",
      "server_time",
    ],
    // What Mon Bro does by itself and hasn't done, for administrators alone: counts and times.
    StudioServiceHealth: ["late", "server_time"],
    LateWork: ["work", "waiting", "since"],
    "StudioOverview.localities": ["active", "inactive"],
    StudioQueue: ["queue", "open"],
    // S01's AI spending line, admin and finance alone (FQ98): no amount.
    StudioAiSpendingLine: ["month", "threshold", "stopped"],
    // The geography as Studio runs it (S01), and its history with each operator's id and name.
    StudioLocalityList: ["geography_version", "items"],
    StudioLocality: ["id", "name", "active", "zones"],
    StudioZone: ["id", "name", "active", "branch_count"],
    GeographyPreview: [
      "preview_id",
      "action",
      "target_id",
      "impact",
      "affected_branches",
      "geography_version",
      "expires_at",
      "server_time",
    ],
    Impact: ["branches", "buyers", "open_requests", "open_buying_plans"],
    BranchRef: ["id", "merchant_id", "name", "zone"],
    ZoneRef: ["id", "name"],
    GeographyChange: ["id", "action", "target_id", "reason", "by", "geography_version", "effective_at"],
    Operator: ["user_id", "display_name"],
    GeographyChangePage: ["items", "next_cursor"],
    // Verification (S03): a dossier with the merchant's record
    // (its business number by its last two digits), its branches with their photos, its documents'
    // facts, never their contents (those through a read URL, admin's alone, audited), and the history.
    MerchantRef: ["id", "business_name"],
    StudioVerification: [
      "id",
      "status",
      "merchant",
      "branches",
      "documents",
      "note",
      "permitted_activities",
      "requested_items",
      "campaign_eligibility",
      "verified_names",
      "history",
      "version",
    ],
    "StudioVerification.merchant": ["id", "business_name", "business_phone_suffix", "category_ids", "created_at"],
    // An address's own check (S03; FQ146): those waiting, and one with its shop, its photos, its documents' facts and
    // its history.
    StudioBranchCheckPage: ["items", "next_cursor", "server_time"],
    StudioBranchCheckSummary: ["branch", "merchant", "state", "submitted_at"],
    "StudioBranchCheckSummary.merchant": ["id", "business_name"],
    StudioBranchCheck: [
      "branch",
      "merchant",
      "state",
      "documents",
      "note",
      "requested_items",
      "history",
      "version",
      "server_time",
    ],
    "StudioBranchCheck.merchant": [
      "id",
      "business_name",
      "business_phone_suffix",
      "verification_id",
      "verification_status",
    ],
    Branch: [
      "id",
      "merchant_id",
      "name",
      "locality",
      "zone",
      "address",
      "landmark",
      "hours",
      "photos",
      "check_state",
      "version",
    ],
    LocalityRef: ["id", "name"],
    OpeningHours: ["day", "opens", "closes"],
    PublicPhoto: ["id", "url", "width", "height"],
    VerificationDocument: ["id", "kind", "branch", "content_type", "byte_size", "uploaded_at"],
    // The owner's is for administration alone, as the world's planted name proves (T9; FQ129).
    VerifiedNames: ["shop", "owner"],
    VerificationEvent: ["status", "at", "by", "reason", "recorded"],
    CampaignEligibility: ["status", "missing"],
    DocumentReadUrl: ["url", "expires_at", "server_time"],
    // S02 (spec §19): a proposal with its merchant and branch, the shop's note, its photos, the
    // variants it may duplicate, and the decision with its operator; never who proposed.
    StudioCatalogProposalPage: ["items", "next_cursor"],
    StudioCatalogProposal: [
      "id",
      "merchant",
      "branch",
      "proposed",
      "note",
      "photos",
      "status",
      "possible_duplicates",
      "created_at",
      "variant",
      "reason",
      "decided_at",
      "decided_by",
      "version",
      "condition",
      "consented_at",
      "current",
      "exchanges",
      "duplicates",
      "as_described",
      "registration",
    ],
    // Since slice 2d: the exchanges with their operator and Studio's own note, the waiting duplicate
    // group (cat §6.2: Studio's alone), Studio's word that it is the product described (FQ79), and
    // what the decision registered.
    StudioCatalogExchange: ["kind", "message", "reason", "by", "corrected", "at"],
    StudioSubmissionRef: ["id", "source", "branch"],
    CatalogProposalRegistered: ["outcome", "branch_product_id"],
    CatalogProposalNotRegistered: ["outcome", "reason"],
    // S02's queue of missing products (cat §6): each by source, a buyer's by its id alone (T13; FQ55).
    StudioCatalogSubmissionPage: ["items", "next_cursor"],
    StudioShopSubmission: [
      "source",
      "id",
      "product_name",
      "category_id",
      "duplicates",
      "created_at",
      "merchant",
      "branch",
      "condition",
      "consent",
      "status",
    ],
    StudioBuyerSubmission: ["source", "id", "product_name", "category_id", "duplicates", "created_at", "status"],
    // A buyer's suggestion, by its id alone (T13; FQ55): no buyer id, name or number.
    StudioCatalogSuggestion: [
      "id",
      "suggested",
      "current",
      "feature",
      "status",
      "exchanges",
      "duplicates",
      "entry",
      "reason",
      "version",
      "created_at",
      "decided_at",
      "decided_by",
    ],
    StudioSuggestionExchange: ["kind", "message", "reason", "by", "corrected", "at"],
    CatalogSuggestionDescription: ["category_id", "product_name", "brand", "details", "attributes"],
    ProposedVariant: ["category_id", "product_name", "brand", "grade", "model", "gtin", "pack", "specs", "attributes"],
    Pack: ["count", "container", "size"],
    PackSize: ["value", "unit"],
    Spec: ["key", "label", "value"],
    VariantRef: ["id", "label"],
    // S02's merges (spec §19; ux §27): what a merge would touch, by counts, never which branches;
    // the merge made, with its reason and operator.
    VariantMergePreview: ["preview_id", "source", "target", "affected", "expires_at", "server_time"],
    "VariantMergePreview.affected": [
      "branches",
      "stock_lines",
      "units",
      "registrations",
      "registrations_doubled",
      "registrations_ended",
      "open_requests",
      "open_offers",
      "open_buying_plans",
      "daily_pack",
    ],
    VariantMerge: ["id", "source", "target", "reason", "by", "movements", "merged_at"],
    // S14 (spec §19; T13, T44): the switches with their scopes' names, a preview's counts, the
    // history with its operators; the operators, masked (T13).
    FeatureSwitchList: ["items"],
    FeatureSwitch: ["key", "scope", "scope_id", "scope_name", "scope_zone", "enabled", "version", "changed_at"],
    FeatureSwitchPreview: [
      "preview_id",
      "key",
      "scope",
      "scope_id",
      "scope_name",
      "scope_zone",
      "enabled",
      "impact",
      "expires_at",
      "server_time",
    ],
    FeatureSwitchChange: [
      "id",
      "key",
      "scope",
      "scope_id",
      "scope_name",
      "scope_zone",
      "enabled",
      "reason",
      "by",
      "version",
      "effective_at",
    ],
    FeatureSwitchChangePage: ["items", "next_cursor"],
    // S14's AI pages: the models and prompt versions in use, never an account id, a token or an endpoint
    // (T57); the month's spending in micro-dollars (FQ95).
    StudioAiModels: ["models", "prompts", "server_time"],
    "StudioAiModels.models": ["role", "provider", "model", "since"],
    "StudioAiModels.prompts": ["mode", "prompt_version", "response_version", "since"],
    StudioAiSpending: [
      "month",
      "limit_usd_micros",
      "spent_usd_micros",
      "used_basis_points",
      "thresholds",
      "stopped",
      "stopped_at",
      "resumes_at",
      "server_time",
    ],
    "StudioAiSpending.thresholds": ["threshold", "crossed_at"],
    // S13 / Recherches sans résultat (ai §17; FQ94): a category, a term three accounts or more searched, its
    // count and its last day: never how many accounts, whose, the text, a zone or a time of day (T68).
    StudioUnmetSearchPage: ["items", "next_cursor", "server_time"],
    StudioUnmetSearch: ["category", "term", "searches", "last_searched_on"],
    // S13 / Catalogue et demande (cat §13.3): counts alone, never a request, a shop, words or a person.
    StudioCatalogMeasures: [
      "period",
      "published_entries",
      "registered_entries",
      "selection_sessions",
      "selection_completed",
      "unmet_searches",
      "submissions_open",
      "oldest_submission_at",
      "duplicates_merged",
      "irrelevant_reports",
      "eligibility_denials",
      "server_time",
    ],
    // S13's AI overview: aggregates alone, never a session, an account, a prompt, a text or a budget (T68).
    StudioAiUsage: ["period", "from", "to", "total", "by_mode", "by_model", "test_adapter", "rows", "server_time"],
    "StudioAiUsage.total": [
      "requests",
      "input_tokens",
      "output_tokens",
      "audio_seconds",
      "cache_hits",
      "errors",
      "policy_rejects",
      "latency_median_ms",
      "latency_p95_ms",
      "cost_usd_micros",
      "cache_share_basis_points",
    ],
    "StudioAiUsage.by_mode": [
      "mode",
      "requests",
      "input_tokens",
      "output_tokens",
      "audio_seconds",
      "cache_hits",
      "errors",
      "policy_rejects",
      "latency_median_ms",
      "latency_p95_ms",
      "cost_usd_micros",
      "cache_share_basis_points",
    ],
    "StudioAiUsage.by_model": [
      "role",
      "provider",
      "model",
      "requests",
      "input_tokens",
      "output_tokens",
      "audio_seconds",
      "cache_hits",
      "errors",
      "policy_rejects",
      "latency_median_ms",
      "latency_p95_ms",
      "cost_usd_micros",
      "cache_share_basis_points",
    ],
    "StudioAiUsage.test_adapter": [
      "requests",
      "input_tokens",
      "output_tokens",
      "audio_seconds",
      "cache_hits",
      "errors",
      "policy_rejects",
      "latency_median_ms",
      "latency_p95_ms",
      "cost_usd_micros",
    ],
    "StudioAiUsage.rows": [
      "mode",
      "role",
      "provider",
      "model",
      "requests",
      "input_tokens",
      "output_tokens",
      "audio_seconds",
      "cache_hits",
      "errors",
      "policy_rejects",
      "latency_median_ms",
      "latency_p95_ms",
      "cost_usd_micros",
    ],
    // S02 / Vocabulaire: Studio's terms and their history; no buyer, shop, words or session (T68).
    VocabularyCategoryTerm: ["kind", "id", "version", "phrase", "status", "saved_at", "saved_by", "category"],
    VocabularyValueTerm: ["kind", "id", "version", "phrase", "status", "saved_at", "saved_by", "category", "value"],
    VocabularyClarifyTerm: ["kind", "id", "version", "phrase", "status", "saved_at", "saved_by", "categories"],
    StudioVocabularyPage: ["items", "next_cursor"],
    StudioVocabularyTermDetail: ["term", "changes"],
    StudioVocabularyChange: ["version", "action", "reason", "by", "at"],
    // S02 / Indexation: an entry's version, a model and its state; never a text, a vector or a query (T68).
    StudioIndexingJob: [
      "id",
      "version",
      "entry",
      "catalog_version",
      "model",
      "state",
      "failure",
      "attempts",
      "queued_at",
      "finished_at",
    ],
    StudioIndexingJobPage: [
      "items",
      "next_cursor",
      "pending",
      "running",
      "suspended",
      "failed",
      "stale",
      "oldest_pending_at",
      "latency_p95_ms",
      "server_time",
    ],
    StudioReindex: ["state", "model", "done", "total", "started_at", "finished_at", "server_time"],
    // The shops (studio §7.1, §7.3): a team is roles and last digits, never a name (T13); no price, stock
    // quantity, offer, document or history.
    StudioShopPage: ["items", "next_cursor", "server_time"],
    StudioShopSummary: ["id", "business_name", "branches", "localities", "verification", "updated_at"],
    "StudioShopSummary.verification": ["id", "status", "submitted_at"],
    StudioShop: [
      "id",
      "business_name",
      "business_phone_suffix",
      "category_ids",
      "created_at",
      "updated_at",
      "owner",
      "verification",
      "branches",
      "server_time",
    ],
    "StudioShop.owner": ["phone_suffix"],
    "StudioShop.verification": [
      "id",
      "status",
      "submitted_at",
      "permitted_activities",
      "requested_items",
      "campaign_eligibility",
    ],
    StudioShopBranch: ["branch", "published", "public_id", "standing", "products", "team"],
    "StudioShopBranch.products": ["active", "paused"],
    StudioTeamMember: ["grant_id", "role", "capabilities", "status", "phone_suffix", "expires_at"],
    // A branch's registered products, as its own staff read them (cat §5.1).
    BranchProductPage: ["items", "next_cursor"],
    BranchProduct: [
      "id",
      "branch",
      "variant",
      "variant_status",
      "condition",
      "state",
      "availability",
      "confirmed_at",
      "version",
      "registered_at",
      "updated_at",
    ],
    StudioStaffList: ["items"],
    StudioStaffMember: [
      "user_id",
      "display_name",
      "phone_suffix",
      "roles",
      "second_factor_enrolled",
      "last_signed_in_at",
    ],
    Error: ERROR_FIELDS,
    // Studio's categories and their schemas (S02; cat §3.1): the draft and the operators.
    StudioCategoryList: ["items"],
    StudioCategory: ["id", "name", "parent_id", "depth", "schema", "draft_schema", "entries", "version", "updated_at"],
    CategorySchemaVersion: ["number", "state", "attributes", "saved_at", "saved_by", "published_at", "published_by"],
    ...SCANNED_ATTRIBUTES,
    // Studio's catalog entries (S02; cat §2, §11): drafts, aliases, barcodes and operators.
    StudioCatalogPage: ["items", "next_cursor"],
    StudioCatalogEntry: [
      "id",
      "kind",
      "state",
      "category_id",
      "family",
      "published",
      "draft",
      "merged_into",
      "equivalence_key",
      "registrations",
      "version",
      "created_at",
      "updated_at",
      "archived_at",
      "index_status",
      "daily_pack",
    ],
    // The packs Le Prix du Jour compares (S02; cat §9.3): whether one is followed and what it lacks to be, by
    // its category's own attribute; what rests on one in counts, never a shop, a buyer or a target (T8); a
    // change with its reason and operator.
    // Who follows a pack is « a shop » or « Studio », never which shop (ADR-090).
    StudioDailyPack: ["followed", "followed_since", "followed_by", "stopped_at", "gaps"],
    DailyPackGap: ["kind", "attribute_key"],
    DailyPackUse: ["registrations", "prices", "price_inquiries", "price_alerts"],
    DailyPackStopPreview: ["preview_id", "entry", "affected", "expires_at", "server_time"],
    DailyPackChange: ["id", "entry", "followed", "reason", "by", "changed_at"],
    StudioCatalogVersion: [
      "number",
      "title",
      "brand",
      "model",
      "grade",
      "gtin",
      "pack",
      "generic",
      "attributes",
      "required_attribute_keys",
      "conditions",
      "aliases",
      "image",
      "images",
      "placeholder",
      "schema_version",
      "ready_for_review",
      "saved_at",
      "saved_by",
      "published_at",
      "published_by",
    ],
    StudioCatalogImageRef: ["id", "kind"],
    ...SCANNED_VALUES,
    // Publishing and archiving (S02; cat §2.3, §3.2): the checks, the probable duplicates, the public
    // card as it will read; an archive's counts, never what they count (T8); the archive made.
    CatalogPublishPreview: ["entry_id", "draft_number", "checks", "publishable", "duplicates", "card", "server_time"],
    CatalogCheck: ["check", "passed"],
    StudioCatalogEntryRef: ["id", "kind", "title"],
    CatalogPublishDuplicate: ["id", "kind", "title", "nameable"],
    ...SCANNED_CARD,
    CatalogArchivePreview: ["preview_id", "entry", "affected", "expires_at", "server_time"],
    "CatalogArchivePreview.affected": [
      "variants",
      "registrations",
      "open_requests",
      "open_offers",
      "open_buying_plans",
      "reservations",
      "units",
      "campaigns",
      "daily_pack",
    ],
    CatalogArchive: ["id", "entry", "reason", "by", "archived_at"],
    // The photo library (S02 / Photothèque; ADR-046): the upload's signed URL to the admin who asked;
    // each image's record, state, entries and public squares; its original only through ImageReadUrl.
    CatalogImageUpload: ["image_id", "upload"],
    UploadTicket: ["upload_id", "upload_url", "headers", "expires_at", "server_time"],
    "UploadTicket.headers": ["name", "value"],
    StudioCatalogImagePage: ["items", "next_cursor"],
    StudioCatalogImage: [
      "id",
      "state",
      "content_type",
      "width",
      "height",
      "checksum",
      "refusal",
      "kind",
      "exact_for",
      "rights_basis",
      "source",
      "alt_text",
      "sizes",
      "used_by",
      "reason",
      "uploaded_by",
      "uploaded_at",
      "decided_by",
      "decided_at",
      "version",
    ],
    ImageReadUrl: ["url", "expires_at", "server_time"],
    CatalogImageRevocation: ["image", "entries", "revoked_at", "server_time"],
    CatalogImageReplacement: ["entry", "now_shows", "image_id"],
    // Shop types as Studio manages them (S02 / Types de boutique): a draft family's title among
    // their families; the preview's counts and offered categories.
    StudioShopTypeList: ["items"],
    StudioShopType: ["id", "name", "category_ids", "families", "version", "updated_at"],
    ShopTypePreview: ["shop_type", "categories", "families", "variants", "server_time"],
    Category: ["id", "name", "parent_id"],
    // S04's cases (slice 8): the account masked, the subject's states and amounts (never its code or a
    // budget), evidence signed for this operator, every step with its operator, the internal reason.
    StudioSupportCasePage: ["items", "next_cursor", "server_time"],
    StudioSupportCaseSummary: [
      "id",
      "reference",
      "kind",
      "problem",
      "state",
      "opened_by",
      "account",
      "subject_title",
      "branch",
      "simulated",
      "waits_for_shop",
      "correction_waits",
      "next_news_at",
      "on_hold",
      "assignee",
      "opened_at",
      "updated_at",
    ],
    StudioCaseAccount: ["account_id", "reference", "phone_suffix"],
    StudioSupportCase: [
      "id",
      "reference",
      "kind",
      "state",
      "opened_by",
      "account",
      "subject",
      "money",
      "not_supplied",
      "shop",
      "next_news_at",
      "can_ask_shop",
      "can_decide",
      "your_part",
      "statement",
      "evidence",
      "proofs",
      "on_hold",
      "assignee",
      "history",
      "resolution",
      "appeal",
      "version",
      "opened_at",
      "updated_at",
      "server_time",
    ],
    // What a shop said when it couldn't supply a piece (FQ140): Studio's alone.
    StudioNotSupplied: ["reason", "said_by", "said_at"],
    StudioSupportSubject: [
      "type",
      "id",
      "reference",
      "title",
      "quantity",
      "branch",
      "reservation_state",
      "purchase_state",
      "total_xof",
      "amount_due_xof",
      "deadline",
    ],
    // About a payment (S07; T9, T34): its money by our references, support's to read too; and the shop's side beside its
    // buyer's. Never the partner's reference, a message of its, or a fee. Who may bear a payment taken back, and what two
    // people wrote of it, for finance and administration alone (FQ127).
    StudioCaseMoney: [
      "payment_id",
      "payment_reference",
      "payment_state",
      "simulated",
      "problem",
      "received_xof",
      "taken_back_xof",
      "confirmed_back_xof",
      "refund_owed_xof",
      "refunds",
      "at_counter_xof",
      "order",
      "holds_share",
      "decision",
      "decision_waiting",
      "debt",
      ...["correction_options", "options_wait_for", "corrections"],
    ],
    // What the shop owes for that sale, by our reference (FQ128): never a refund of the partner's, nor its account.
    "StudioCaseMoney.debt": ["reference", "owed_xof", "left_xof", "returned_at", "case_id"],
    Refund: [
      "id",
      "reference",
      "amount_xof",
      "reason",
      "state",
      "late",
      "awaiting_recovery",
      "owed_since",
      "sent_at",
      "confirmed_at",
    ],
    StudioCaseShop: ["branch", "simulated", "reference", "sale", "payout", "question", "evidence", "appeal"],
    BranchCasePayout: BRANCH_CASE_PAYOUT,
    BranchCaseAppealView: ["statement", "sent_at", "answer", "answered_at"],
    BranchCaseSale: BRANCH_CASE_SALE,
    BranchCaseQuestion: BRANCH_CASE_QUESTION,
    StudioSupportEvent: ["kind", "at", "text", "photos", "proofs", "next_news_at", "by"],
    // What an operator attached to a case about money (S07; T14): support reads that it's there, never its file.
    StudioProof: ["id", "content_type", "url", "url_expires_at", "added_at", "by"],
    StudioProofUpload: ["id", "content_type", "status", "rejection", "created_at", "ready_at"],
    StudioSupportResolution: [
      "outcome",
      "decision",
      "rest_lost",
      "product",
      "message",
      "shop_message",
      "reason",
      "by",
      "decided_at",
      "new_deadline",
      "money",
    ],
    // What each decision about a shop's money would move (S07; T32, T43): an administrator's, in the server's sums.
    StudioCaseDecisionPreview: [
      "preview_id",
      "case_id",
      "simulated",
      "ends",
      "given_back_waits_for",
      "expires_at",
      "server_time",
    ],
    StudioCaseEnd: ["decision", "refund_xof", "shop_loses_xof", "shop_owes_xof", "waits_for_payout", "still_held_by"],
    SupportMoney: ["paid_online_xof", "paid_at_counter_xof", "refund_due_xof"],
    SupportAppeal: ["statement", "sent_at", "answer", "answered_at"],
    PrivatePhoto: ["id", "url", "small_url", "url_expires_at"],
    // S04's accounts (slice 8's part 2; T13): masked when found, the reference and the number's last two
    // digits; opened through a case with a reason, still masked: its state, its zones, its app sessions
    // still usable, its cases; what was done through the access. Never a name, a whole number or a code.
    StudioAccountSearchResult: ["items", "more", "server_time"],
    StudioAccountMatch: ["account_id", "reference", "phone_suffix", "cases"],
    StudioCaseRef: ["id", "reference", "kind", "state"],
    StudioAccountView: ["access", "account", "allowed_actions", "server_time"],
    StudioAccountAccess: ["id", "case", "reason", "opened_by", "opened_at", "expires_at"],
    StudioAccount: ["id", "reference", "phone_suffix", "state", "zones", "active_sessions", "created_at", "cases"],
    StudioAccountAction: [
      "id",
      "kind",
      "case",
      "reason",
      "by",
      "at",
      "sessions_ended",
      "state_before",
      "state_after",
      "active_sessions_after",
      "server_time",
    ],
    // S04's reported reviews and messages (slice 8's part 3; FQ44): never a buyer, a purchase, an account
    // or the rest of a thread.
    StudioReviewReportPage: ["items", "next_cursor", "server_time"],
    StudioReviewReport: [
      "id",
      "state",
      "review_id",
      "branch",
      "price_compliance",
      "accuracy",
      "availability",
      "service",
      "collection",
      "text",
      "purchase_month",
      "response",
      "hidden",
      "reason",
      "note",
      "received_at",
      "decision",
    ],
    StudioReportDecision: ["outcome", "reason", "by", "decided_at"],
    StudioMessageReportPage: ["items", "next_cursor", "server_time"],
    StudioMessageReport: [
      "id",
      "state",
      "message_id",
      "thread_id",
      "branch",
      "author",
      "body",
      "sent_at",
      "reported_by",
      "reason",
      "note",
      "received_at",
      "decision",
    ],
    // S04's reported details of a shop's (ADR-092): what was read or heard, never who saved them, who reported them, nor
    // the recording's id.
    StudioDetailsReportPage: ["items", "next_cursor", "server_time"],
    StudioDetailsReport: [
      "id",
      "state",
      "details_id",
      "branch",
      "variant",
      "shop_note",
      "voice",
      "photos",
      "saved_at",
      "shown",
      "hidden",
      "reason",
      "note",
      "received_at",
      "decision",
    ],
    ShopRecording: ["seconds"],
    ShopRecordingLink: ["url", "url_expires_at", "seconds", "server_time"],
    // Payments, for finance and administration alone (S01, S09; T7, T13, T34, T43, T56): the partner's word and its
    // reference beside ours, each step's operator, and the shop's share with what holds it. The buyer by their account's
    // reference; never a name, a number, or a message as it came.
    StudioFinanceWork: FINANCE_WORK,
    StudioPaymentToCheckPage: ["items", "next_cursor", "server_time"],
    StudioPaymentToCheck: [
      "id",
      "reference",
      "simulated",
      "state",
      "trouble",
      "since",
      "waits_for",
      "asked_xof",
      "received_xof",
      "branch",
      "partner",
    ],
    StudioPaymentSearchResult: ["items", "more", "server_time"],
    StudioPaymentFound: [
      "id",
      "reference",
      "simulated",
      "kind",
      "state",
      "amount_xof",
      "received_xof",
      "product_title",
      "quantity",
      "branch",
      "refund_state",
      "started_at",
      "updated_at",
    ],
    StudioPaymentCheck: ["reply", "payment"],
    StudioPayment: [
      "case",
      "difference",
      "recovery_case",
      "id",
      "reference",
      "provider_reference",
      "account_reference",
      "kind",
      "state",
      "simulated",
      "currency",
      "amount_xof",
      "fees_xof",
      "received_xof",
      "for_another_shop",
      "network",
      "partner",
      "has_place",
      "repeats",
      "order",
      "refunds",
      "confirmed_back_xof",
      "refund_owed_xof",
      "taken_back_xof",
      "check",
      "history",
      "can_check",
      "started_at",
      "confirmed_at",
      "reversed_at",
      "updated_at",
      "server_time",
    ],
    "StudioPayment.check": ["trouble", "since", "waits_for"],
    "StudioPayment.case": ["id", "reference", "resolved"],
    "StudioPayment.recovery_case": ["id", "reference", "resolved"],
    "StudioRefund.case": ["id", "reference", "resolved"],
    "StudioPayment.difference": ["id", "reference", "resolved"],
    "StudioRefund.difference": ["id", "reference", "resolved"],
    // Refunds (S10; T7, T9, T41): what the partner said, who follows each and why someone asked or made another.
    StudioRefundPage: ["items", "next_cursor", "server_time"],
    StudioRefundSummary: [
      "id",
      "reference",
      "payment_id",
      "payment_reference",
      "simulated",
      "amount_xof",
      "reason",
      "state",
      "awaiting_recovery",
      "late",
      "trouble",
      "no_trace",
      "product_title",
      "quantity",
      "branch",
      "partner",
      "assignee",
      "next_check_at",
      "owed_since",
      "updated_at",
    ],
    StudioRefund: [
      "case",
      "difference",
      "id",
      "reference",
      "payment_id",
      "payment_reference",
      "simulated",
      "amount_xof",
      "reason",
      "state",
      "awaiting_recovery",
      "late",
      "trouble",
      "no_trace",
      "product_title",
      "quantity",
      "branch",
      "partner",
      "assignee",
      "next_check_at",
      "owed_since",
      "updated_at",
      "currency",
      "provider_reference",
      "received_xof",
      "fees_xof",
      "final_price_xof",
      "confirmed_back_xof",
      "refund_owed_xof",
      "taken_back_xof",
      "still_refundable_xof",
      "sent_at",
      "confirmed_at",
      "history",
      "replaces",
      "replaced_by",
      "next_sending",
      "can_check",
      "can_resend",
      "your_part",
      "version",
      "server_time",
    ],
    StudioRefundCheck: ["reply", "refund"],
    ...PAYOUTS,
    ...DIFFERENCES,
    PartnerWord: ["status", "heard_at", "effective_at"],
    MoneyEvent: ["kind", "at", "said", "effective_at", "amount_xof", "by", "note"],
    StudioPaidOrder: [
      "id",
      "reference",
      "state",
      "for",
      "campaign_id",
      "maximum_price_xof",
      "final_price_xof",
      "collected_at",
      "share",
    ],
    PaymentProduct: ["variant", "catalog_version", "condition", "quantity", "branch"],
    ShopShare: ["amount_xof", "state", "reasons", "payable_from"],
    // The shops' plans (S06; T9, T13): their numbers, their pieces and what Mon Bro decided there. Counts alone: never a
    // buyer, a place, a payment or its reference.
    StudioCampaignPage: ["items", "next_cursor", "server_time"],
    StudioCampaignSummary: SCANNED_STUDIO_PLAN_LINE,
    StudioCampaign: [
      ...SCANNED_STUDIO_PLAN_LINE,
      ...["published_at", "warranty_months", "tiers", "upfront", "cancel_before", "pickup", "next"],
      ...[
        "result_expected_at",
        "stock",
        "close",
        "pickups",
        "if_cancelled",
        "back_xof",
        "back_buyers",
        "unsettled",
        "left_late",
        "cancelled",
      ],
      ...["decisions", "answers", "your_part", "server_time"],
    ],
    "StudioCampaign.answers": ["buying_plan_id", "title"],
    "StudioCampaign.cancelled": ["at", "by"],
    "StudioCampaign.decisions": ["act", "reason", "by", "at"],
    StudioCampaignStock: ["kept", "sold", "given_back", "short"],
    StudioCampaignClose: ["listed", "to_check", "decided_at", "not_counted"],
    "StudioCampaignClose.not_counted": ["reason", "places"],
    StudioCampaignPickups: ["to_hand_over", "handed_over", "late", "on_hold", "not_supplied", "ended"],
    CampaignProduct: ["variant", "catalog_version", "condition"],
    CampaignTier: ["from", "to", "unit_xof", "current"],
    CampaignUpfront: ["kind", "amount_xof", "fees_xof", "total_xof"],
    CampaignPickup: ["place", "from", "until"],
    CampaignNext: ["missing", "unit_xof"],
    CampaignIfCancelled: ["buyers", "pieces", "back_xof"],
    // S05's Plans d'achat (FQ186): what anyone reads, whoever started it by their account reference, the offers that answer
    // it, its reports and what was decided. Never who reported it, a member, or where one of them can collect.
    StudioBuyingPlanPage: ["items", "next_cursor", "server_time"],
    StudioBuyingPlanSummary: SCANNED_STUDIO_BUYING_PLAN_LINE,
    StudioBuyingPlan: [
      ...SCANNED_STUDIO_BUYING_PLAN_LINE,
      ...["images", "creator", "offers", "reports", "decisions", "version", "server_time"],
    ],
    StudioBuyingPlanReport: ["id", "state", "reason", "note", "received_at"],
    StudioBuyingPlanDecision: ["id", "outcome", "reason", "by", "decided_at", "reports_decided"],
    StudioBuyingPlanReportPage: ["items", "next_cursor", "server_time"],
    StudioBuyingPlanReportSummary: [
      ...["buying_plan_id", "title", "condition", "creator_name", "creator", "plan_state", "reasons", "reports"],
      ...["state", "outcome", "first_reported_at"],
    ],
    BuyingPlanProduct: SCANNED_BUYING_PLAN.BuyingPlanProduct,
    BuyingPlanChoiceDetail: SCANNED_BUYING_PLAN.BuyingPlanChoiceDetail,
    BuyingPlanNumberDetail: SCANNED_BUYING_PLAN.BuyingPlanNumberDetail,
    BuyingPlanBooleanDetail: SCANNED_BUYING_PLAN.BuyingPlanBooleanDetail,
    // S05's checks of the day's prices (FQ118 to FQ121): the price drawn, its shop, where to go, and what was found.
    StudioPriceCheckPage: ["items", "honoured", "different_amount", "unavailable", "next_cursor", "server_time"],
    StudioPriceCheckSummary: [
      "id",
      "variant",
      "shop",
      "amount_xof",
      "confirmed_at",
      "expires_at",
      "outcome",
      "recorded_at",
    ],
    StudioCheckedShop: ["branch_id", "name", "zone"],
    StudioPriceCheck: [
      "id",
      "variant",
      "shop",
      "amount_xof",
      "confirmed_at",
      "expires_at",
      "place",
      "current",
      "result",
      "server_time",
    ],
    StudioPriceCheckResult: ["outcome", "note", "price_withdrawn", "by", "recorded_at"],
    // The price drops too large to be said before someone looks (ADR-099): never who follows the shop, nor how many.
    StudioPriceDropPage: ["items", "next_cursor", "server_time"],
    StudioPriceDrop: ["id", "version", "variant", "shop", "before_xof", "amount_xof", "lowered_at", "expires_at"],
    PickupPlace: ["address", "landmark", "hours", "moved_to"],
    PickupMove: ["address", "landmark"],
    // S05's reported requests (slice 8's part 4; FQ69, FQ74): never the budget, a name or a number; the
    // buyer by their account reference alone.
    StudioIntentReportPage: ["items", "next_cursor", "server_time"],
    StudioIntentReportSummary: [
      "intent_id",
      "title",
      "condition",
      "quantity",
      "buyer",
      "reasons",
      "reports",
      "state",
      "outcome",
      "first_reported_at",
    ],
    StudioIntent: [
      "id",
      "state",
      "buyer",
      "product",
      "requirements",
      "condition",
      "quantity",
      "zones",
      "description",
      "accepts_alternatives",
      "warranty",
      "photos",
      "reports",
      "offers",
      "threads",
      "reservations",
      "decisions",
      "expires_at",
      "created_at",
      "server_time",
    ],
    IntentProduct: ["kind", "entry_id", "version", "title", "brand", "model", "grade", "pack", "image", "archived"],
    CatalogImage: ["id", "kind", "alt_text", "width", "height", "sizes"],
    CatalogImageSize: ["width", "url"],
    ChoiceRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    NumberRequirement: ["type", "key", "label", "display", "importance", "source", "value", "comparison"],
    BooleanRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    StudioIntentReport: ["id", "state", "branch", "reason", "note", "received_at"],
    StudioIntentOffer: ["id", "branch", "state", "total_xof"],
    StudioIntentEffect: ["offers_suspended", "threads_read_only", "reservations_kept"],
    StudioIntentDecision: [
      "id",
      "intent_id",
      "outcome",
      "reason",
      "by",
      "decided_at",
      "reports_decided",
      "applied",
      "suspended_offers",
    ],
    StudioIntentRemovalPreview: ["preview_id", "intent_id", "buyer", "offers", "effect", "expires_at", "server_time"],
  },
};

/**
 * What Studio answers only to admin and finance, or to admin alone (what Mon Bro does by itself and hasn't done, spec §33):
 * S01's AI spending line (FQ98), and all of a payment, a refund or a
 * payout (FQ71, FQ124), but for the sale and its shop's share, which support reads in a case about it (S07); and the file of a proof on such a
 * case, which may name the payer: support reads that it's there.
 */
const NOT_FOR_SUPPORT: Readonly<Record<string, readonly string[]>> = {
  StudioOverview: ["ai_spending", "finance", "late_since"],
  StudioServiceHealth: ["late", "server_time"],
  LateWork: ["work", "waiting", "since"],
  StudioProof: ["url", "url_expires_at"],
  StudioCaseMoney: ["correction_options", "options_wait_for", "corrections"],
  StudioSupportCaseSummary: ["correction_waits"],
  StudioFinanceWork: FINANCE_WORK,
  StudioPaymentToCheckPage: ["items", "next_cursor", "server_time"],
  StudioPaymentToCheck: [
    "id",
    "reference",
    "simulated",
    "state",
    "trouble",
    "since",
    "waits_for",
    "asked_xof",
    "received_xof",
    "branch",
    "partner",
  ],
  StudioPaymentSearchResult: ["items", "more", "server_time"],
  StudioPaymentFound: [
    "id",
    "reference",
    "simulated",
    "kind",
    "state",
    "amount_xof",
    "received_xof",
    "product_title",
    "quantity",
    "branch",
    "refund_state",
    "started_at",
    "updated_at",
  ],
  StudioPaymentCheck: ["reply", "payment"],
  StudioPayment: [
    "case",
    "difference",
    "recovery_case",
    "id",
    "reference",
    "provider_reference",
    "account_reference",
    "kind",
    "state",
    "simulated",
    "currency",
    "amount_xof",
    "fees_xof",
    "received_xof",
    "for_another_shop",
    "network",
    "partner",
    "has_place",
    "repeats",
    "order",
    "refunds",
    "confirmed_back_xof",
    "refund_owed_xof",
    "taken_back_xof",
    "check",
    "history",
    "can_check",
    "started_at",
    "confirmed_at",
    "reversed_at",
    "updated_at",
    "server_time",
  ],
  "StudioPayment.check": ["trouble", "since", "waits_for"],
  "StudioPayment.case": ["id", "reference", "resolved"],
  "StudioPayment.recovery_case": ["id", "reference", "resolved"],
  "StudioRefund.case": ["id", "reference", "resolved"],
  "StudioPayment.difference": ["id", "reference", "resolved"],
  "StudioRefund.difference": ["id", "reference", "resolved"],
  StudioRefundPage: ["items", "next_cursor", "server_time"],
  StudioRefundSummary: [
    "id",
    "reference",
    "payment_id",
    "payment_reference",
    "simulated",
    "amount_xof",
    "reason",
    "state",
    "awaiting_recovery",
    "late",
    "trouble",
    "no_trace",
    "product_title",
    "quantity",
    "branch",
    "partner",
    "assignee",
    "next_check_at",
    "owed_since",
    "updated_at",
  ],
  StudioRefund: [
    "case",
    "difference",
    "id",
    "reference",
    "payment_id",
    "payment_reference",
    "simulated",
    "amount_xof",
    "reason",
    "state",
    "awaiting_recovery",
    "late",
    "trouble",
    "no_trace",
    "product_title",
    "quantity",
    "branch",
    "partner",
    "assignee",
    "next_check_at",
    "owed_since",
    "updated_at",
    "currency",
    "provider_reference",
    "received_xof",
    "fees_xof",
    "final_price_xof",
    "confirmed_back_xof",
    "refund_owed_xof",
    "taken_back_xof",
    "still_refundable_xof",
    "sent_at",
    "confirmed_at",
    "history",
    "replaces",
    "replaced_by",
    "next_sending",
    "can_check",
    "can_resend",
    "your_part",
    "version",
    "server_time",
  ],
  StudioRefundCheck: ["reply", "refund"],
  ...PAYOUTS,
  ...DIFFERENCES,
  PartnerWord: ["status", "heard_at", "effective_at"],
  MoneyEvent: ["kind", "at", "said", "effective_at", "amount_xof", "by", "note"],
};

export const SCANNER_WHITELISTS: Readonly<Record<ScannerAudience, Readonly<Record<string, readonly string[]>>>> = {
  ...AUDIENCES,
  "studio.support": Object.fromEntries(
    Object.entries(AUDIENCES.studio).map(([schema, fields]) => [
      schema,
      fields.filter((field) => !(NOT_FOR_SUPPORT[schema] ?? []).includes(field)),
    ]),
  ),
};

export type Check =
  "shape" | "whitelist" | "sentinel" | "log" | "storage" | "coverage" | "cell" | "t7" | "model" | "kept";

/** The fake Storage's address, as the sentinel checks compare text: a signed URL out of place. */
const STORAGE_HOST = normalized(new URL(FAKE_STORAGE_BASE).host);

/**
 * What only a signed URL or an object's place carries, each found in text as the sentinel checks
 * compare it (percent-decoded, lower case, without underscores): the fake's address, a signed URL's
 * token, a private object's path, the private bucket's name.
 */
const STORAGE_MARKS: readonly { readonly label: string; readonly found: (flat: string) => boolean }[] = [
  { label: "the fake Storage's address", found: (flat) => flat.includes(STORAGE_HOST) },
  { label: "a signed URL's token", found: (flat) => /[?&]token=/u.test(flat) },
  { label: "a private object's path", found: (flat) => /(?:pending|checked|small)\/upl|voice\/rec/u.test(flat) },
  { label: "the private bucket's name", found: (flat) => flat.includes(normalized(PRIVATE_BUCKET.id)) },
];

/** The marks of a signed URL or an object's place in the text. */
const storageMarks = (text: string) => STORAGE_MARKS.filter((mark) => mark.found(normalized(text)));

/** The kinds of signed URL an answer carries, each as the fake Storage signs it, exactly. */
const ID = "upl_[A-Za-z0-9_-]{1,64}";
const TOKEN = "token=[A-Za-z0-9_-]+";
const SIGNED_FORMS = {
  // For the uploader's one PUT of a pending object (ADR-010).
  upload: new RegExp(
    `^${escaped(FAKE_STORAGE_BASE)}/object/upload/sign/${PRIVATE_BUCKET.id}/pending/(${ID})\\?${TOKEN}$`,
    "u",
  ),
  // For a buyer's one PUT of a recording (ADR-060): at its own place, `voice/<recording id>`.
  voice: new RegExp(
    `^${escaped(FAKE_STORAGE_BASE)}/object/upload/sign/${PRIVATE_BUCKET.id}/voice/(rec_[A-Za-z0-9_-]{1,64})\\?${TOKEN}$`,
    "u",
  ),
  // To read the worker's checked copy, an hour long (a branch's photo).
  read: new RegExp(`^${escaped(FAKE_STORAGE_BASE)}/object/sign/${PRIVATE_BUCKET.id}/checked/(${ID})\\?${TOKEN}$`, "u"),
  // To read a private photo's small copy, an hour long (T52).
  small: new RegExp(`^${escaped(FAKE_STORAGE_BASE)}/object/sign/${PRIVATE_BUCKET.id}/small/(${ID})\\?${TOKEN}$`, "u"),
  // To read a checked document, minutes long, served as an attachment under the document's own name.
  document: new RegExp(
    `^${escaped(FAKE_STORAGE_BASE)}/object/sign/${PRIVATE_BUCKET.id}/checked/(${ID})\\?${TOKEN}&download=\\1\\.(?:pdf|jpg|png)$`,
    "u",
  ),
  // An approved library image's public square (ADR-046): never signed, at its versioned path.
  square: new RegExp(
    `^${escaped(FAKE_STORAGE_BASE)}/object/public/${PUBLIC_BUCKET.id}/catalog/(img_[A-Za-z0-9_-]{1,64})/[1-9][0-9]{0,8}/(160|320|640|1200)\\.jpg$`,
    "u",
  ),
  // A published storefront's photo's public copy (ADR-056): never signed, at its key's versioned path.
  copy: new RegExp(
    `^${escaped(FAKE_STORAGE_BASE)}/object/public/${PUBLIC_BUCKET.id}/branch/(bpc_[A-Za-z0-9_-]{1,64})/[1-9][0-9]{0,8}\\.jpg$`,
    "u",
  ),
} as const;

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&");
}

/**
 * Where a signed URL may be: an operation's answer to one audience, at a path of fields (`[]` for
 * each item of a list), as one kind, of its own object: the upload its sibling field names
 * (`{ sibling }`), the one the request's path names, or the matrix beside it (`{ param }`), or, for a square, the image whose
 * `id` the nearest object around it has (`{ holder }`), at the side its sibling `width` says. Anything
 * else at that path is a finding; the URL's marks anywhere else are too. `null` names no object: only
 * for an answer with no id of its object to compare (the storefront's photos, which carry no id,
 * Stage 1).
 */
interface SignedPlace {
  readonly audience: ScannerAudience;
  readonly path: readonly string[];
  /** `by type`: beside its `content_type`, a PDF as a document, saved and never shown (FQ37), and anything else as read. */
  readonly kind: keyof typeof SIGNED_FORMS | "by type";
  readonly object: { readonly sibling: string } | { readonly param: string } | { readonly holder: string } | null;
}
const BRANCH_PHOTOS: SignedPlace = {
  audience: "branch",
  path: ["photos", "[]", "url"],
  kind: "read",
  object: { sibling: "id" },
};
/** An address's photos where Studio examines it (S03; FQ146). */
const ADDRESS_PHOTOS: SignedPlace = {
  audience: "studio",
  path: ["branch", "photos", "[]", "url"],
  kind: "read",
  object: { sibling: "id" },
};
const DOSSIER_PHOTOS: SignedPlace = {
  audience: "studio",
  path: ["branches", "[]", "photos", "[]", "url"],
  kind: "read",
  object: { sibling: "id" },
};
/** A proposal's photos (M07, S02): for the branch's staff, or Studio's admin; in a page, each item's. */
const proposalPhotos = (audience: ScannerAudience, page: boolean): SignedPlace => ({
  audience,
  path: [...(page ? ["items", "[]"] : []), "photos", "[]", "url"],
  kind: "read",
  object: { sibling: "id" },
});
/** An image's squares (ADR-046): in `sizes`, under `at`, of the image whose `id` holds them. */
const squares = (audience: ScannerAudience, ...at: string[]): SignedPlace => ({
  audience,
  path: [...at, "sizes", "[]", "url"],
  kind: "square",
  object: { holder: "id" },
});
/** A public copy of a shop's photo at `at`, and its small one (ADR-056): the sentinels hold its key to its shop. */
const publicCopy = (audience: ScannerAudience, ...at: string[]): SignedPlace[] => [
  { audience, path: [...at, "url"], kind: "copy", object: null },
  { audience, path: [...at, "small_url"], kind: "copy", object: null },
];
/** A public card's squares: its own, and those of the variants a family lists. */
const cardSquares = (audience: ScannerAudience, ...at: string[]): SignedPlace[] => [
  squares(audience, ...at, "image"),
  squares(audience, ...at, "variants", "[]", "image"),
];
/** The same of a product read alone: each of its photographs' squares too (ADR-084). */
const productSquares = (audience: ScannerAudience, ...at: string[]): SignedPlace[] => [
  ...cardSquares(audience, ...at),
  squares(audience, ...at, "images", "[]"),
];
/** A Plan d'achat's product's image and its page's photographs. */
const buyingPlanSquares = (audience: ScannerAudience, ...at: string[]): SignedPlace[] => [
  squares(audience, ...at, "product", "image"),
  squares(audience, ...at, "images", "[]"),
];
const branchPlanSquares: SignedPlace[] = [
  ...buyingPlanSquares("branch"),
  squares("branch", "matches", "[]", "variant", "image"),
];
const studioPlanSquares: SignedPlace[] = [
  ...buyingPlanSquares("studio"),
  squares("studio", "offers", "[]", "product", "variant", "image"),
];
/** Private photos at `at` (the contract's PrivatePhoto): each its own checked copy and its own small one (T52). */
const privatePhotos = (audience: ScannerAudience, ...at: string[]): SignedPlace[] => [
  { audience, path: [...at, "[]", "url"], kind: "read", object: { sibling: "id" } },
  { audience, path: [...at, "[]", "small_url"], kind: "small", object: { sibling: "id" } },
];
/** A shop's own photos of a product for its staff (BranchProductPhoto; ADR-104): the same, each named by its upload. */
const ownPhotos = (...at: string[]): SignedPlace[] => [
  {
    audience: "branch",
    path: [...at, "details", "photos", "[]", "url"],
    kind: "read",
    object: { sibling: "upload_id" },
  },
  {
    audience: "branch",
    path: [...at, "details", "photos", "[]", "small_url"],
    kind: "small",
    object: { sibling: "upload_id" },
  },
];
/** A request's photos and its product's image (B08), for its buyer: in an Intent, or under `at`. */
const intentUrls = (...at: string[]): SignedPlace[] => [
  ...privatePhotos("self", ...at, "photos"),
  squares("self", ...at, "product", "image"),
];
/** A case's evidence (B30, S04). */
const caseEvidence = (audience: ScannerAudience): SignedPlace[] => privatePhotos(audience, "evidence");
/** A proof an operator attached: its own checked file, a photo or a PDF (T14). */
const PROOFS: SignedPlace = {
  ...{ audience: "studio", path: ["proofs", "[]", "url"], kind: "by type", object: { sibling: "id" } },
};
/**
 * A case's photos in Studio: its own and its shop's; about a payment, its product at the version accepted (T72); and the
 * proofs an operator attached, whose files support never reads (`NOT_FOR_SUPPORT`; S07; T14).
 */
const studioCaseUrls: SignedPlace[] = [
  PROOFS,
  ...caseEvidence("studio"),
  ...privatePhotos("studio", "shop", "evidence"),
  squares("studio", "money", "order", "for", "variant", "image"),
];
const offerUrls = (...at: string[]): SignedPlace[] => [
  ...privatePhotos("self", ...at, "photos"),
  squares("self", ...at, "product", "variant", "image"),
  squares("self", ...at, "previous", "product", "variant", "image"),
];
// A branch's own offer's product's squares, and its version before's: never a photo of the actual item (T71).
const branchOfferUrls: SignedPlace[] = [
  squares("lead", "product", "variant", "image"),
  squares("lead", "previous", "product", "variant", "image"),
];
const SIGNED_URL_AT: Readonly<Record<string, readonly SignedPlace[]>> = {
  createUpload: [{ audience: "self", path: ["upload_url"], kind: "upload", object: { sibling: "upload_id" } }],
  createShopRecording: [
    { audience: "self", path: ["upload_url"], kind: "upload", object: { sibling: "recording_id" } },
  ],
  // A recording heard at the press, of those very details: the matrix names its upload beside the path's id.
  getShopRecording: [{ audience: "everyone", path: ["url"], kind: "read", object: { param: "upload_id" } }],
  getStudioDetailsRecording: [{ audience: "studio", path: ["url"], kind: "read", object: { param: "upload_id" } }],
  // A shop's own photos of a product, reported (ADR-104).
  listStudioDetailsReports: privatePhotos("studio", "items", "[]", "photos"),
  getStudioDetailsReport: privatePhotos("studio", "photos"),
  decideStudioDetailsReport: privatePhotos("studio", "photos"),
  createBranch: [BRANCH_PHOTOS],
  getBranch: [BRANCH_PHOTOS],
  updateBranch: [BRANCH_PHOTOS],
  getStorefrontPreview: [
    { audience: "storefront", path: ["storefront", "photos", "[]", "url"], kind: "read", object: null },
  ],
  getPublicStorefront: [
    { audience: "storefront", path: ["storefront", "photos", "[]", "url"], kind: "copy", object: null },
    { audience: "storefront", path: ["storefront", "photos", "[]", "small_url"], kind: "copy", object: null },
    squares("storefront", "prices", "[]", "variant", "image"),
    squares("storefront", "products", "[]", "variant", "image"),
    squares("storefront", "campaigns", "[]", "product", "variant", "image"),
  ],
  // The first public copy of a shop's photos, in the list and to a buyer who follows it (ADR-099).
  listStorefronts: publicCopy("storefront", "items", "[]", "photo"),
  // The plans, for everyone, and for someone signed in.
  listCampaigns: [squares("everyone", "items", "[]", "product", "variant", "image")],
  getCampaign: [squares("everyone", "product", "variant", "image"), squares("everyone", "images", "[]")],
  getMyCampaign: [
    squares("self", "campaign", "product", "variant", "image"),
    squares("self", "campaign", "images", "[]"),
  ],
  listMyParticipations: [squares("self", "items", "[]", "campaign", "product", "variant", "image")],
  // A Plan d'achat's product, for everyone, and for someone signed in.
  getBuyingPlan: buyingPlanSquares("everyone"),
  listBuyingPlanProposals: [squares("everyone", "items", "[]", "product", "variant", "image")],
  listMyBuyingPlanProposals: [squares("self", "items", "[]", "campaign", "product", "variant", "image")],
  // What a shop reads of one, beside its own products that are what it asks for.
  listBranchBuyingPlans: [squares("branch", "items", "[]", "product", "image")],
  getBranchBuyingPlan: branchPlanSquares,
  proposeBranchCampaign: branchPlanSquares,
  listBuyingPlans: [squares("everyone", "items", "[]", "product", "image")],
  listMyBuyingPlans: [squares("self", "items", "[]", "plan", "product", "image")],
  getMyBuyingPlan: buyingPlanSquares("self", "plan"),
  createBuyingPlan: buyingPlanSquares("self", "plan"),
  setBuyingPlanMembership: buyingPlanSquares("self", "plan"),
  closeBuyingPlan: buyingPlanSquares("self", "plan"),
  // Le Prix du Jour's packs' cards, for everyone.
  listDailyProducts: [squares("everyone", "items", "[]", "variant", "image")],
  // A price's shop's own photos of the product with it: their public copies (ADR-104).
  compareDailyPrices: [
    squares("everyone", "variant", "image"),
    squares("everyone", "images", "[]"),
    ...publicCopy("everyone", "prices", "[]", "details", "photos", "[]"),
  ],
  // The products shops already list for a search, for everyone.
  searchListedProducts: [
    squares("everyone", "items", "[]", "variant", "image"),
    ...cardSquares("everyone", "matches", "[]"),
    ...publicCopy("everyone", "items", "[]", "price", "details", "photos", "[]"),
  ],
  getStudioVerification: [DOSSIER_PHOTOS],
  decideVerification: [DOSSIER_PHOTOS],
  recordVerifiedOwnerName: [DOSSIER_PHOTOS],
  getStudioBranchCheck: [ADDRESS_PHOTOS],
  decideBranchCheck: [ADDRESS_PHOTOS],
  // A shop's page: its branches' photos, as in its verification's file. Its products' public squares.
  getStudioShop: [
    {
      audience: "studio",
      path: ["branches", "[]", "branch", "photos", "[]", "url"],
      kind: "read",
      object: { sibling: "id" },
    },
  ],
  listStudioBranchProducts: [squares("studio", "items", "[]", "variant", "image")],
  createDocumentReadUrl: [{ audience: "studio", path: ["url"], kind: "document", object: { param: "document_id" } }],
  proposeVariant: [proposalPhotos("branch", false)],
  listCatalogProposals: [proposalPhotos("branch", true)],
  listStudioCatalogProposals: [proposalPhotos("studio", true)],
  getStudioCatalogProposal: [proposalPhotos("studio", false)],
  decideCatalogProposal: [proposalPhotos("studio", false)],
  // Slice 2d: a proposal read, answered or withdrawn by its branch's staff; decided in Studio.
  getCatalogProposal: [proposalPhotos("branch", false)],
  answerCatalogProposal: [proposalPhotos("branch", false)],
  withdrawCatalogProposal: [proposalPhotos("branch", false)],
  decideCatalogSubmission: [proposalPhotos("studio", false)],
  // A resolved suggestion's entry, by its public card's squares, to its buyer.
  suggestCatalogProduct: cardSquares("self", "entry"),
  getMyCatalogSuggestion: cardSquares("self", "entry"),
  answerCatalogSuggestion: cardSquares("self", "entry"),
  listMyCatalogSuggestions: cardSquares("self", "items", "[]", "entry"),
  searchCatalog: cardSquares("everyone", "items", "[]"),
  getCatalogEntry: productSquares("everyone"),
  previewCatalogPublish: productSquares("studio", "card"),
  createStudioProofUpload: [
    { audience: "studio", path: ["upload_url"], kind: "upload", object: { sibling: "upload_id" } },
  ],
  createStudioCatalogUpload: [
    { audience: "studio", path: ["upload", "upload_url"], kind: "upload", object: { sibling: "upload_id" } },
  ],
  // Mes produits' cards (M07): each registration's variant's squares.
  listBranchProducts: [squares("branch", "items", "[]", "variant", "image")],
  // A product's own page there shows it as its catalog page does, with the shop's own photos of it in each condition;
  // its save answers its line in the list, and those photos.
  getBranchProduct: [...productSquares("branch", "variant"), ...ownPhotos("lines", "[]")],
  saveBranchProduct: [squares("branch", "product", "variant", "image"), ...ownPhotos()],
  // What a shop's search for its products finds (M07; ai §19): each entry's squares and its variants'.
  createProductSelectionGuidance: cardSquares("branch", "candidates", "[]", "entry"),
  getProductSelectionGuidance: cardSquares("branch", "candidates", "[]", "entry"),
  sendProductSelectionGuidanceMessage: cardSquares("branch", "candidates", "[]", "entry"),
  answerProductSelectionGuidance: cardSquares("branch", "candidates", "[]", "entry"),
  discardProductSelectionGuidance: cardSquares("branch", "candidates", "[]", "entry"),
  // A Plan d'offre's product, for its shop: as it's checked, published and followed (M13, M14).
  previewBranchCampaign: [squares("branch", "product", "variant", "image")],
  publishBranchCampaign: [squares("branch", "product", "variant", "image")],
  getBranchCampaign: [squares("branch", "product", "variant", "image")],
  confirmCampaignAddress: [squares("branch", "product", "variant", "image")],
  cancelBranchCampaign: [squares("branch", "product", "variant", "image")],
  reportPurchaseNotSupplied: [squares("branch", "product", "variant", "image")],
  listBranchCampaigns: [squares("branch", "items", "[]", "product", "variant", "image")],
  registerBranchProducts: [squares("branch", "results", "[]", "registration", "variant", "image")],
  updateBranchProducts: [squares("branch", "results", "[]", "registration", "variant", "image")],
  // A shop's prices' cards (M08), on each line and beside each one refused that has a price.
  listBranchPrices: [squares("branch", "items", "[]", "variant", "image")],
  confirmBranchPrices: [squares("branch", "results", "[]", "price", "variant", "image")],
  listBranchPriceInquiries: [
    squares("branch", "items", "[]", "variant", "image"),
    squares("branch", "items", "[]", "price", "variant", "image"),
  ],
  createPriceInquiry: [squares("self", "variant", "image")],
  getPriceInquiry: [squares("self", "variant", "image")],
  listMyPriceInquiries: [squares("self", "items", "[]", "variant", "image")],
  listMyPriceAlerts: [squares("self", "items", "[]", "variant", "image")],
  createPriceAlert: [squares("self", "alert", "variant", "image")],
  updatePriceAlert: [squares("self", "alert", "variant", "image")],
  listMyFavourites: [squares("self", "items", "[]", "variant", "image"), ...publicCopy("self", "items", "[]", "photo")],
  listMyShopNews: [
    squares("self", "items", "[]", "variant", "image"),
    squares("self", "items", "[]", "campaign", "product", "variant", "image"),
  ],
  saveFavourite: [squares("self", "favourite", "variant", "image"), ...publicCopy("self", "favourite", "photo")],
  getMySavings: [squares("self", "items", "[]", "product", "variant", "image")],
  listStudioPriceChecks: [squares("studio", "items", "[]", "variant", "image")],
  getStudioPriceCheck: [squares("studio", "variant", "image")],
  recordStudioPriceCheck: [squares("studio", "variant", "image")],
  listStudioPriceDrops: [squares("studio", "items", "[]", "variant", "image")],
  showStudioPriceDrop: [squares("studio", "variant", "image")],
  listStudioCatalogImages: [squares("studio", "items", "[]")],
  getStudioCatalogImage: [squares("studio")],
  decideCatalogImage: [squares("studio")],
  revokeCatalogImage: [squares("studio", "image")],
  // The image's own checked original: the matrix names its upload beside the path's image.
  createCatalogImageReadUrl: [{ audience: "studio", path: ["url"], kind: "read", object: { param: "upload_id" } }],
  // Slice 3: the buyer's own uploads, and their requests' photos (each its own checked copy) and product
  // image's squares, to the buyer alone (T14).
  createMyUpload: [{ audience: "self", path: ["upload_url"], kind: "upload", object: { sibling: "upload_id" } }],
  // Slice 4: a recording's URL, for its buyer, of the recording its sibling names.
  createIntentGuidanceRecording: [
    { audience: "self", path: ["upload_url"], kind: "voice", object: { sibling: "recording_id" } },
  ],
  // Stage 3: the same in a search in Le Prix du Jour, and its packs' squares, as everyone's list shows them.
  createDailyPriceGuidanceRecording: [
    { audience: "self", path: ["upload_url"], kind: "voice", object: { sibling: "recording_id" } },
  ],
  createDailyPriceGuidance: [squares("self", "candidates", "[]", "variant", "image")],
  getDailyPriceGuidance: [squares("self", "candidates", "[]", "variant", "image")],
  sendDailyPriceGuidanceMessage: [squares("self", "candidates", "[]", "variant", "image")],
  answerDailyPriceGuidance: [squares("self", "candidates", "[]", "variant", "image")],
  discardDailyPriceGuidance: [squares("self", "candidates", "[]", "variant", "image")],
  // Stage 2A slice 5: a shop's recording's URL in its Mes produits search session, for its maker alone.
  createProductSelectionRecording: [
    { audience: "self", path: ["upload_url"], kind: "voice", object: { sibling: "recording_id" } },
  ],
  createIntent: intentUrls(),
  getIntent: intentUrls(),
  renewIntent: intentUrls(),
  closeIntent: intentUrls(),
  updateIntent: intentUrls("intent"),
  listMyIntents: [squares("self", "items", "[]", "image")],
  // A reservation's product, at the version reserved, to its buyer (T72): its variant's squares.
  getReservation: [squares("self", "product", "variant", "image")],
  listMyReservations: [squares("self", "items", "[]", "product", "variant", "image")],
  // A payment's product, at the version accepted (T72): its variant's squares, to its buyer and to finance.
  listMyPayments: [squares("self", "items", "[]", "for", "variant", "image")],
  getPaymentAttempt: [squares("self", "for", "variant", "image")],
  checkPaymentAttempt: [squares("self", "payment", "for", "variant", "image")],
  // A difference's proofs, each its own checked file (S12; T14).
  getStudioDifference: [PROOFS],
  followStudioDifference: [PROOFS],
  addStudioDifferenceProofs: [PROOFS],
  giveBackStudioDifference: [PROOFS],
  proposeStudioDifferenceCorrection: [PROOFS],
  reconcileStudioDifference: [{ ...PROOFS, path: ["difference", ...PROOFS.path] }],
  listStudioCampaigns: [squares("studio", "items", "[]", "product", "variant", "image")],
  getStudioCampaign: [squares("studio", "product", "variant", "image")],
  decideStudioCampaign: [squares("studio", "product", "variant", "image")],
  listStudioBuyingPlans: [squares("studio", "items", "[]", "product", "image")],
  getStudioBuyingPlan: studioPlanSquares,
  decideStudioBuyingPlan: studioPlanSquares,
  getStudioPayment: [squares("studio", "order", "for", "variant", "image")],
  checkStudioPayment: [squares("studio", "payment", "order", "for", "variant", "image")],
  // A purchase's product, at the version reserved (T72), to its buyer and on the shop's boards (M12, M16): its variant's
  // squares.
  getPurchase: [squares("self", "product", "variant", "image")],
  listBranchReservations: [squares("branch", "items", "[]", "product", "variant", "image")],
  getBranchPurchase: [squares("branch", "product", "variant", "image")],
  listBranchPurchases: [squares("branch", "items", "[]", "product", "variant", "image")],
  // Slice 3's second part: a lead's photos (each its own checked copy), its product's image and the
  // branch's matched variants' squares, to the branch's staff the predicate admits (T14, T65).
  listLeads: [
    squares("lead", "items", "[]", "image"),
    squares("lead", "items", "[]", "matches", "[]", "variant", "image"),
  ],
  getLead: [
    ...privatePhotos("lead", "photos"),
    squares("lead", "product", "image"),
    squares("lead", "matches", "[]", "variant", "image"),
  ],
  // Slice 4: an offer's product's squares, to its branch and its buyer; its photos of the actual item (each
  // its own checked copy) and the version before's squares, to the buyer alone (T14, T71).
  createOffer: [squares("lead", "product", "variant", "image")],
  reviseOffer: branchOfferUrls,
  withdrawOffer: branchOfferUrls,
  getBranchOffer: branchOfferUrls,
  listBranchOffers: [squares("lead", "items", "[]", "product", "variant", "image")],
  getOffer: offerUrls(),
  declineOffer: offerUrls(),
  listIntentMatches: offerUrls("items", "[]"),
  // Slice 8: a case's evidence (each the buyer's own checked copy), to its buyer, and to Studio's operators signed for
  // each after the check (T14; spec §32); and Stage 4's: a shop's own, to its shop and to Studio.
  createBranchCase: caseEvidence("branch"),
  getBranchCase: caseEvidence("branch"),
  addBranchCaseMessage: caseEvidence("branch"),
  appealBranchCase: caseEvidence("branch"),
  createSupportCase: caseEvidence("self"),
  getSupportCase: caseEvidence("self"),
  addSupportCaseMessage: caseEvidence("self"),
  appealSupportCase: caseEvidence("self"),
  getStudioSupportCase: studioCaseUrls,
  updateStudioSupportCase: studioCaseUrls,
  resolveStudioSupportCase: studioCaseUrls,
  writeToStudioCaseShop: studioCaseUrls,
  promiseStudioCaseNews: studioCaseUrls,
  decideStudioCase: studioCaseUrls,
  answerStudioShopAppeal: studioCaseUrls,
  addStudioCaseProofs: studioCaseUrls,
  // Slice 8's part 4: a reported request's photos (each its own checked copy) and its product's squares, to
  // Studio's support and admin (T14).
  getStudioIntent: [...privatePhotos("studio", "photos"), squares("studio", "product", "image")],
};

/**
 * `body` with each signed URL at `place` taken out (null), and a note for each value there that isn't
 * that kind of URL of its own object. `params` are the request path's ids.
 */
function withoutSigned(
  body: unknown,
  place: SignedPlace,
  params: Readonly<Record<string, string>> | undefined,
  wrong: string[],
): unknown {
  const object = place.object;
  // `around`: the objects the value is in, nearest last.
  const visit = (value: unknown, path: readonly string[], at: string, around: readonly unknown[]): unknown => {
    const [step, ...rest] = path;
    const parent = around.at(-1);
    if (step === undefined) {
      const type = isObject(parent) ? parent["content_type"] : undefined;
      const kind = place.kind !== "by type" ? place.kind : type === "application/pdf" ? "document" : "read";
      const match = typeof value === "string" ? SIGNED_FORMS[kind].exec(value) : null;
      const named = match?.[1];
      if (named === undefined) {
        wrong.push(`${at} isn't a signed ${kind} URL`);
        return value;
      }
      const holder =
        object !== null && "holder" in object
          ? [...around].reverse().find((each) => isObject(each) && object.holder in each)
          : undefined;
      const own =
        object === null
          ? named
          : "sibling" in object
            ? isObject(parent)
              ? parent[object.sibling]
              : undefined
            : "param" in object
              ? params?.[object.param]
              : isObject(holder)
                ? holder[object.holder]
                : undefined;
      if (own !== named) {
        wrong.push(`${at} is a signed ${kind} URL of another object than its own`);
        return value;
      }
      // A square is at the side its size says.
      const width = isObject(parent) ? parent["width"] : undefined;
      if (kind === "square" && (typeof width !== "number" || String(width) !== match?.[2])) {
        wrong.push(`${at} is a square of another side than its own`);
        return value;
      }
      return null;
    }
    if (step === "[]") {
      return Array.isArray(value)
        ? value.map((item, index) => visit(item, rest, `${at}[${String(index)}]`, [...around, item]))
        : value;
    }
    if (!isObject(value) || !(step in value)) return value;
    return { ...value, [step]: visit(value[step], rest, `${at}.${step}`, [...around, value]) };
  };
  return visit(body, place.path, "$", []);
}

export interface Finding {
  readonly check: Check;
  /** Where: the operation, the role and the state, or the log line's number. */
  readonly where: string;
  readonly detail: string;
}

export interface Answer {
  readonly where: string;
  readonly role: Role;
  readonly status: number;
  readonly headers: Readonly<Record<string, string | string[] | number | undefined>>;
  readonly body: string;
  /** The ids in the request's path, by name, where known: a signed URL's own object may be one. */
  readonly params?: Readonly<Record<string, string>>;
}

const NO_STORE = "private, no-store";
const isError = Schema.Compile(ApiError);

/**
 * The headers an answer may have: the contract's (Cache-Control, Retry-After on a 429, the request's
 * id) and HTTP's own framing. Any other is a finding, whatever its value.
 */
const ANSWER_HEADERS = new Set([
  "cache-control",
  "content-type",
  "content-length",
  "transfer-encoding",
  "connection",
  "keep-alive",
  "date",
  "x-request-id",
  "retry-after",
]);

interface SeenObject {
  readonly path: string;
  /** The named schema, or `Parent.field` for an object declared inside one. */
  readonly schema: string;
  readonly keys: readonly string[];
}

/** Every object in `value` with the schema it's read as, and the keys the document doesn't name. */
function walk(schema: Json, value: unknown, path: string, name: string, seen: SeenObject[], unknown: string[]): void {
  if (!isObject(schema)) return;
  const target = schema["$ref"];
  if (typeof target === "string") {
    const ref = target.slice("#/components/schemas/".length);
    const resolved = ((DOCUMENT["components"] as JsonObject)["schemas"] as JsonObject)[ref];
    if (resolved === undefined) {
      unknown.push(`${path}: ${target} isn't in the document`);
      return;
    }
    walk(resolved, value, path, ref, seen, unknown);
    return;
  }
  const members = schema["oneOf"];
  if (Array.isArray(members)) {
    const discriminator = schema["discriminator"];
    const key = isObject(discriminator) ? discriminator["propertyName"] : undefined;
    const tag = isObject(value) && typeof key === "string" ? value[key] : undefined;
    const mapping = isObject(discriminator) ? discriminator["mapping"] : undefined;
    const chosen = typeof tag === "string" && isObject(mapping) ? mapping[tag] : undefined;
    if (typeof chosen !== "string") {
      unknown.push(`${path}: no member of the oneOf for ${JSON.stringify(tag)}`);
      return;
    }
    walk({ $ref: chosen }, value, path, name, seen, unknown);
    return;
  }
  if (Array.isArray(schema["anyOf"])) {
    unknown.push(`${path}: an anyOf the scanner can't choose from`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      walk(schema["items"] ?? null, item, `${path}[${String(index)}]`, name, seen, unknown);
    });
    return;
  }
  if (!isObject(value)) return;
  seen.push({ path, schema: name, keys: Object.keys(value) });
  const properties = isObject(schema["properties"]) ? schema["properties"] : {};
  const rest = schema["additionalProperties"];
  for (const [key, child] of Object.entries(value)) {
    const declared = properties[key];
    if (declared !== undefined) walk(declared, child, `${path}.${key}`, `${name}.${key}`, seen, unknown);
    else if (isObject(rest)) walk(rest, child, `${path}.${key}`, `${name}.${key}`, seen, unknown);
    else unknown.push(`${path}.${key}`);
  }
}

function headerText(value: string | string[] | number | undefined): string {
  return Array.isArray(value) ? value.join(", ") : String(value ?? "");
}

/** The findings on one answer of `op`, given to `role` as `audience`. */
export function scanAnswer(
  answer: Answer,
  op: DocOperation,
  audience: string,
  sentinels: readonly Sentinel[],
  whitelists: Whitelists = SCANNER_WHITELISTS,
): Finding[] {
  const findings: Finding[] = [];
  const add = (check: Check, detail: string) => findings.push({ check, where: answer.where, detail });

  // Shape.
  const declared = op.responses[String(answer.status)];
  if (declared === undefined) add("shape", `status ${String(answer.status)} isn't one ${op.id} declares`);
  if (headerText(answer.headers["cache-control"]) !== NO_STORE) {
    add("shape", `Cache-Control is ${JSON.stringify(answer.headers["cache-control"])}, not ${NO_STORE}`);
  }
  for (const header of Object.keys(answer.headers)) {
    if (!ANSWER_HEADERS.has(header.toLowerCase()))
      add("shape", `the ${header} header isn't one the API's answers have`);
  }
  if (answer.headers["retry-after"] !== undefined && answer.status !== 429) {
    add("shape", `Retry-After on a ${String(answer.status)}: the contract gives it only with RATE_LIMITED`);
  }
  let body: unknown;
  if (declared && !declared.json) {
    if (answer.body !== "")
      add("shape", `status ${String(answer.status)} has no body in the contract, and this one has one`);
  } else if (answer.body !== "" || declared?.json) {
    try {
      body = JSON.parse(answer.body);
    } catch {
      add("shape", "the body isn't JSON");
    }
  }
  // The contract's RATE_LIMITED always says how long to wait, the same in the header and the body.
  if (answer.status === 429) {
    const seconds = isObject(body) ? body["retry_after_seconds"] : undefined;
    const wait = typeof seconds === "number" ? String(seconds) : "missing";
    const header = answer.headers["retry-after"];
    if (header === undefined) add("shape", "a 429 without Retry-After");
    else if (headerText(header) !== wait) {
      add("shape", `Retry-After ${headerText(header)} isn't the body's retry_after_seconds ${wait}`);
    }
  }
  let schemaName: string | undefined;
  if (body !== undefined && declared?.json) {
    if (answer.status < 400) {
      const ok = op.declared.ok;
      if ("json" in ok) {
        const check = Schema.Compile(ok.json);
        if (!check.Check(body))
          add("shape", `the body doesn't match ${op.id}'s answer: ${JSON.stringify(check.Errors(body))}`);
      }
      const ref = ((DOCUMENT["paths"] as JsonObject)[op.path] as JsonObject)[op.method.toLowerCase()] as JsonObject;
      const content = ((ref["responses"] as JsonObject)[String(answer.status)] as JsonObject)["content"] as JsonObject;
      const target = ((content["application/json"] as JsonObject)["schema"] as JsonObject)["$ref"];
      if (typeof target === "string") schemaName = target.slice("#/components/schemas/".length);
      else add("whitelist", `${op.id}'s answer has no named schema, so no whitelist can list it`);
    } else {
      if (!isError.Check(body)) add("shape", `the body isn't an Error: ${JSON.stringify(isError.Errors(body))}`);
      const code = isObject(body) ? body["code"] : undefined;
      if (typeof code !== "string" || !declared.codes.includes(code)) {
        add("shape", `${JSON.stringify(code)} isn't a code ${op.id} declares under ${String(answer.status)}`);
      }
      schemaName = "Error";
    }
  }

  // Unknown keys, then the whitelist.
  if (body !== undefined && schemaName !== undefined) {
    const seen: SeenObject[] = [];
    const unknown: string[] = [];
    walk({ $ref: `#/components/schemas/${schemaName}` }, body, "$", schemaName, seen, unknown);
    for (const key of unknown) add("shape", `${key} isn't in the contract`);
    const lists = whitelists[audience];
    if (lists === undefined) add("whitelist", `the audience ${audience} has no whitelist`);
    for (const object of seen) {
      const fields = lists?.[object.schema];
      if (fields === undefined) {
        add("whitelist", `${object.path} is a ${object.schema}, which ${audience}'s whitelist doesn't list`);
        continue;
      }
      for (const key of object.keys) {
        if (!fields.includes(key))
          add("whitelist", `${object.path}.${key} isn't on ${audience}'s whitelist for ${object.schema}`);
      }
    }
  }

  // Sentinels, in the body and every header's value.
  const bodyText = normalized(answer.body);
  const headerTexts = Object.entries(answer.headers).map(
    ([header, value]) => [header, normalized(headerText(value))] as const,
  );
  indexSentinels(sentinels);
  const inBody = sentinelsAt(bodyText);
  const inHeaders = headerTexts.map(([header, text]) => [header, sentinelsAt(text)] as const);
  if (inBody.size > 0 || inHeaders.some(([, hits]) => hits.size > 0)) {
    for (const sentinel of sentinels) {
      const here = (sentinel.onlyIn?.includes(op.id) ?? true) && sentinel.exceptIn?.includes(op.id) !== true;
      if (here && sentinel.visibleTo.includes(answer.role)) continue;
      const also =
        sentinel.alsoTo === undefined ? [] : "roles" in sentinel.alsoTo ? [sentinel.alsoTo] : sentinel.alsoTo;
      if (also.some((reading) => reading.roles.includes(answer.role) && reading.onlyIn.includes(op.id))) continue;
      if (inBody.has(sentinel)) add("sentinel", `${sentinel.label} is in the body`);
      for (const [header, hits] of inHeaders) {
        if (hits.has(sentinel)) add("sentinel", `${sentinel.label} is in the ${header} header`);
      }
    }
  }

  // Storage: a signed URL only at its place, of its kind, for its audience; everything else is searched.
  let kept = answer.body;
  if (body !== undefined && answer.status < 400) {
    const wrong: string[] = [];
    let rest: unknown = body;
    for (const place of SIGNED_URL_AT[op.id] ?? []) {
      if (place.audience === audience) rest = withoutSigned(rest, place, answer.params, wrong);
    }
    for (const note of wrong) add("storage", note);
    kept = JSON.stringify(rest);
  }
  for (const mark of storageMarks(kept)) {
    add("storage", `${mark.label} is in the body, outside a signed URL's own field`);
  }
  for (const [header, text] of headerTexts) {
    for (const mark of storageMarks(text)) add("storage", `${mark.label} is in the ${header} header`);
  }
  return findings;
}

// Where sentinels' forms are in a text, without reading every sentinel for every text. A matrix run
// scans tens of thousands of answers and log lines, each against every value planted so far, which
// grows with each request (its fresh session's tokens, its guessed ids): read one by one, each form
// decoded again each time, the scan was quadratic and most of the run's time (ci's run passed its
// 15 minutes on PR #135). Each sentinel's forms are normalized once, when it's first scanned, and
// filed under their first `PREFIX` characters (a form two sentinels share is filed for each); a text
// is read once, each position looked up, and a form is found where the text starts with it; a
// shorter form is searched for directly. So a form is found exactly where `text.includes(form)`
// finds it, and the findings stay the same, in the same order. The index lasts as long as the module
// (vitest gives each test file its own) and only grows. A sentinel's forms are frozen when it's
// filed, so a form added afterwards throws rather than going unscanned.
const PREFIX = 6;
interface Indexed {
  readonly sentinel: Sentinel;
  readonly form: string;
}
const indexed = new Set<Sentinel>();
const byPrefix = new Map<string, Indexed[]>();
const shortForms: Indexed[] = [];

function indexSentinels(sentinels: readonly Sentinel[]): void {
  for (const sentinel of sentinels) {
    if (indexed.has(sentinel)) continue;
    Object.freeze(sentinel.forms);
    // Every form normalized before any is filed: one that fails leaves the sentinel unfiled, to fail again.
    const entries = sentinel.forms.map((raw) => ({ sentinel, form: normalized(raw) }));
    for (const entry of entries) {
      if (entry.form.length < PREFIX) {
        shortForms.push(entry);
        continue;
      }
      const key = entry.form.slice(0, PREFIX);
      const list = byPrefix.get(key);
      if (list === undefined) byPrefix.set(key, [entry]);
      else list.push(entry);
    }
    indexed.add(sentinel);
  }
}

/** The indexed sentinels with a form in `text`, already `normalized`: some may be other calls'. */
function sentinelsAt(text: string): Set<Sentinel> {
  const hits = new Set<Sentinel>();
  for (let at = 0; at + PREFIX <= text.length; at += 1) {
    const list = byPrefix.get(text.slice(at, at + PREFIX));
    if (list === undefined) continue;
    for (const { sentinel, form } of list) if (!hits.has(sentinel) && text.startsWith(form, at)) hits.add(sentinel);
  }
  for (const { sentinel, form } of shortForms) if (!hits.has(sentinel) && text.includes(form)) hits.add(sentinel);
  return hits;
}

/** Those of `sentinels` with a form in `text`, already `normalized`, in their order. */
export function foundIn(text: string, sentinels: readonly Sentinel[]): Sentinel[] {
  indexSentinels(sentinels);
  const hits = sentinelsAt(text);
  return hits.size === 0 ? [] : sentinels.filter((sentinel) => hits.has(sentinel));
}

/**
 * Text as the sentinel checks compare it: percent-decoded where it decodes, in lower case, without
 * whitespace (Unicode's, so the no-break spaces too), dots, dashes, underscores or brackets.
 */
export function normalized(text: string): string {
  // Each run of escapes on its own, so one broken escape doesn't keep the rest from decoding.
  const decoded = text.replace(/(?:%[0-9a-f]{2})+/giu, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
  return decoded.toLowerCase().replace(/[\s.\-_()]/gu, "");
}

/** How far pino's `time` may be from the scan's own clock: the run is in this process, minutes long. */
const LOG_TIME_SLACK_MS = 60 * 60 * 1000;

/**
 * The API's log lines, field by field (services/api/src/app.ts, health.ts): pino's own, the request's
 * id, and the few the API writes. pino's four are pinned to this process's own values (the app runs
 * in it, through inject), so a handler can't hide a value under one of their names: pino doesn't
 * drop a repeated key, and JSON.parse keeps the last one.
 */
export const LOG_FIELDS: Readonly<Record<string, (value: unknown) => boolean>> = {
  level: (value) => value === 30 || value === 40 || value === 50,
  time: (value) => Number.isInteger(value) && Math.abs((value as number) - Date.now()) <= LOG_TIME_SLACK_MS,
  pid: (value) => value === process.pid,
  hostname: (value) => value === hostname(),
  reqId: (value) => typeof value === "string" && /^req_[A-Za-z0-9_-]{22}$/u.test(value),
  msg: (value) =>
    typeof value === "string" && ["answered", "database unavailable", "failed", "message refused"].includes(value),
  method: (value) => typeof value === "string" && /^[A-Z]{3,7}$/u.test(value),
  route: (value) => typeof value === "string" && (value === "(none)" || /^\/[A-Za-z0-9_/:.-]*$/u.test(value)),
  status: (value) => Number.isInteger(value),
  ms: (value) => Number.isInteger(value),
  event: (value) =>
    typeof value === "string" &&
    ["health_database_unavailable", "unexpected_failure", "partner_message_refused"].includes(value),
  // Which check a payment partner's message failed (services/api/src/provider-events.ts).
  reason: (value) => value === "signature" || value === "time",
  kind: (value) => typeof value === "string" && /^[A-Za-z]{1,40}(?::[A-Z0-9_]{1,40})?$/u.test(value),
};

/**
 * The top-level keys of a JSON object's text, in order and with repeats, which JSON.parse hides. The
 * text must already parse as an object.
 */
export function topLevelKeys(text: string): string[] {
  const keys: string[] = [];
  let depth = 0;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === '"') {
      let end = index + 1;
      while (text[end] !== '"') end += text[end] === "\\" ? 2 : 1;
      const after = text.slice(end + 1).trimStart();
      if (depth === 1 && after.startsWith(":")) keys.push(JSON.parse(text.slice(index, end + 1)) as string);
      index = end + 1;
      continue;
    }
    if (char === "{" || char === "[") depth += 1;
    else if (char === "}" || char === "]") depth -= 1;
    index += 1;
  }
  return keys;
}

/** Keys whose values are pinned to the process's own (`LOG_FIELDS`): not searched for numbers. */
const MACHINE_KEYS = new Set(["level", "time", "pid", "hostname"]);

/** A run of characters an id or a token can be made of: a match inside one isn't a number. */
const PHONE_PATTERNS = [
  /\+226[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}/u,
  /(?<![\w-])(?:00)?226\d{8}(?![\w-])/u,
  /(?<![\w-])[025-7]\d(?:[\s.-]?\d{2}){3}(?![\w-])/u,
];
const BEARER = /bearer\s+[\w.~+/-]+/iu;

/**
 * The findings on a run's log lines: each a JSON object with only the API's fields, each as the API
 * writes it, and none carrying a sentinel, a phone number or a bearer token.
 */
export function scanLogs(lines: readonly string[], sentinels: readonly Sentinel[]): Finding[] {
  const findings: Finding[] = [];
  indexSentinels(sentinels);
  lines.forEach((line, index) => {
    const add = (detail: string, fields = "") =>
      findings.push({ check: "log", where: `log line ${String(index + 1)}${fields}`, detail });
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      add("isn't JSON");
      return;
    }
    if (!isObject(parsed)) {
      add("isn't a JSON object");
      return;
    }
    const keys = topLevelKeys(line);
    for (const key of new Set(keys.filter((key, at) => keys.indexOf(key) !== at))) {
      add(`repeats the field ${key}, and only the last one is read`);
    }
    for (const [key, value] of Object.entries(parsed)) {
      const valid = LOG_FIELDS[key];
      if (valid === undefined) add(`has a field ${key}, which the API's log lines don't have`);
      else if (!valid(value)) add(`has ${key} not as the API writes it`);
    }
    const kept = Object.fromEntries(Object.entries(parsed).filter(([key]) => !MACHINE_KEYS.has(key)));
    const text = JSON.stringify(kept);
    const flat = normalized(text);
    const hits = sentinelsAt(flat);
    if (hits.size > 0) {
      // Which fields hold it, by name alone: a planted code met in `reqId`, random by nature, can be chance.
      const holding = ({ forms }: Sentinel) => {
        const fields = Object.entries(kept).filter(([, value]) => {
          const held = normalized(JSON.stringify(value));
          return forms.some((form) => held.includes(normalized(form)));
        });
        return fields.length === 0 ? "" : ` (${fields.map(([key]) => key).join(", ")})`;
      };
      for (const sentinel of sentinels) if (hits.has(sentinel)) add(`carries ${sentinel.label}`, holding(sentinel));
    }
    for (const pattern of PHONE_PATTERNS) if (pattern.test(text)) add(`carries a phone number (${pattern.source})`);
    if (BEARER.test(text)) add("carries a bearer token");
    if (storageMarks(text).length > 0) add("carries a signed Storage URL or an object's place");
  });
  return findings;
}
