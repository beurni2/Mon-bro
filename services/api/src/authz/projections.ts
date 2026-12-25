// The projections (T9; docs/TECH-DESIGN.md section 6: the authorization module owns the
// serializers, one per audience, each with its field whitelist). An answer is built only through
// `project`, which copies the fields its audience's whitelist names for the schema and nothing
// else, so a field added to a row, or to a value a handler builds, reaches nobody until a whitelist
// names it. The leak scanner keeps its own copy of these lists (tests/src/privacy/scanner.ts), so a
// change here alone fails the privacy matrix: never widen a whitelist to make a test pass.
//
// A whitelist entry is a field's name for a plain value; `name[]` for a list of plain values;
// `name:Schema` for an object, projected by the same audience's list for `Schema`; `name:Schema[]`
// for a list of them. A nested object declared inside its parent in the contract is named
// `Parent.field`, as the leak scanner names it. A tagged union (the contract's `tagged`: a `oneOf`
// told apart by one field) is named by the union, and each value is projected by its member's own
// list, chosen by its tag (UNIONS), as the leak scanner reads it; a tag the union doesn't have throws.

/** The audiences of T9. Each later stage adds its own as its answers arrive. */
export type Audience =
  /** Anyone, signed in or not: the health check, the geography and the categories (and, from Stage 7, the public pages). */
  | "everyone"
  /** The caller about themselves: their sign-in's steps, their session, their profile. */
  | "self"
  /**
   * A merchant's owner about their merchant (spec §18, M02): its record, its branches by name, and its
   * verification with Studio's reasons and requests, which are the owner's alone. Never a whole
   * number: the business number's last two digits only.
   */
  | "owner"
  /** A branch's staff about that branch, as the authorization module lets them read it (spec §18; T20). */
  | "branch"
  /**
   * An eligible branch's staff about a buyer's request (Demandes, M05, M06; spec §5; T8, T10, T65): what
   * the predicate lets them read, never the budget, a buyer's name or phone, the request's other zones or
   * another branch's registrations.
   */
  | "lead"
  /** The public storefront as guests will see it (W03; T16): previewed by the owner or a manager. */
  | "storefront"
  /** Studio's staff, through a Studio session (spec §19, §32). */
  | "studio";

/** A category schema's attributes, the same for every audience that reads a schema (cat §3.1). */
const ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  ChoiceAttribute: ["type", "key", "label", "required", "on_card", "comparison", "choices:AttributeChoice[]"],
  NumberAttribute: ["type", "key", "label", "required", "on_card", "comparison", "unit"],
  BooleanAttribute: ["type", "key", "label", "required", "on_card", "comparison"],
  AttributeChoice: ["value", "label"],
};

/** The values an entry states, by the union's members (AttributeValue), wherever an entry's card is read. */
const STATED: Readonly<Record<string, readonly string[]>> = {
  ChoiceValue: ["type", "key", "label", "display", "on_card", "value"],
  NumberValue: ["type", "key", "label", "display", "on_card", "value"],
  BooleanValue: ["type", "key", "label", "display", "on_card", "value"],
};

/** The values a catalog entry states, with their labels, the same for every audience that reads an entry. */
const VALUES: Readonly<Record<string, readonly string[]>> = {
  ...STATED,
  CatalogFamilyRef: ["id", "title"],
};

/**
 * A variant's card (the contract's CatalogVariantSummary) with its approved photograph (T71; ADR-046):
 * its id, what it shows, its alt text and its public squares on the storage host; never its original,
 * its rights or who approved it. The same for everyone, Studio and a branch's Mes produits.
 */
const VARIANT_CARD: Readonly<Record<string, readonly string[]>> = {
  CatalogVariantSummary: [
    "id",
    "title",
    "attributes:AttributeValue[]",
    "image:CatalogImage",
    "brand",
    "model",
    "grade",
    "generic",
    "pack:Pack",
  ],
  CatalogImage: ["id", "kind", "alt_text", "sizes:CatalogImageSize[]"],
  CatalogImageSize: ["width", "url"],
};

/**
 * A catalog entry's public card (the contract's CatalogEntry), the same for everyone and for Studio's
 * preview of a publication (previewCatalogPublish's `card`).
 */
const CARD: Readonly<Record<string, readonly string[]>> = {
  CatalogFamilyEntry: [
    "kind",
    "id",
    "title",
    "attributes:AttributeValue[]",
    "image:CatalogImage",
    "status",
    "version",
    "category_id",
    "schema_version",
    "required_attribute_keys[]",
    "variants:CatalogVariantSummary[]",
  ],
  CatalogVariantEntry: [
    "kind",
    "id",
    "title",
    "attributes:AttributeValue[]",
    "image:CatalogImage",
    "brand",
    "model",
    "grade",
    "generic",
    "pack:Pack",
    "status",
    "version",
    "category_id",
    "schema_version",
    "family:CatalogFamilyRef",
    "conditions[]",
    "merged_into:CatalogVariantRef",
  ],
  ...VARIANT_CARD,
  CatalogVariantRef: ["id", "title"],
};

/**
 * The tagged unions the answers carry: the field that tells the members apart, and each tag's
 * member. A unit test checks them against the contract's discriminators.
 */
export const UNIONS: Readonly<
  Record<string, { readonly key: string; readonly members: Readonly<Record<string, string>> }>
> = {
  CatalogAttribute: {
    key: "type",
    members: { choice: "ChoiceAttribute", number: "NumberAttribute", boolean: "BooleanAttribute" },
  },
  AttributeValue: {
    key: "type",
    members: { choice: "ChoiceValue", number: "NumberValue", boolean: "BooleanValue" },
  },
  CatalogEntry: { key: "kind", members: { family: "CatalogFamilyEntry", variant: "CatalogVariantEntry" } },
  StudioVocabularyTerm: {
    key: "kind",
    members: {
      category: "VocabularyCategoryTerm",
      attribute_value: "VocabularyValueTerm",
      clarify: "VocabularyClarifyTerm",
    },
  },
  BranchProductResult: {
    key: "outcome",
    members: {
      registered: "BranchProductRegistered",
      changed: "BranchProductChanged",
      unchanged: "BranchProductUnchanged",
      rejected: "BranchProductRejected",
    },
  },
  BranchPriceResult: {
    key: "outcome",
    members: { confirmed: "BranchPriceConfirmed", refused: "BranchPriceRefused" },
  },
  CatalogProposalRegistration: {
    key: "outcome",
    members: { registered: "CatalogProposalRegistered", not_registered: "CatalogProposalNotRegistered" },
  },
  StudioCatalogSubmission: {
    key: "source",
    members: { shop: "StudioShopSubmission", buyer: "StudioBuyerSubmission" },
  },
  Favourite: { key: "type", members: { pack: "FavouritePack", shop: "FavouriteShop" } },
  Requirement: {
    key: "type",
    members: { choice: "ChoiceRequirement", number: "NumberRequirement", boolean: "BooleanRequirement" },
  },
};

/**
 * A guidance session's next step (the contract's GuidanceStep), the same for the buyer and a shop: by
 * component, question key and ids alone (T67).
 */
const GUIDANCE_STEP: readonly string[] = [
  "component",
  "question",
  "reason",
  "attribute_key",
  "option_values[]",
  "category_ids[]",
  "entry_ids[]",
  "skippable",
];

/** A shop's session's step: the shared fields, and the private offer's registrations to choose among (its own). */
const SHOP_GUIDANCE_STEP: readonly string[] = [...GUIDANCE_STEP, "registration_ids[]"];

/** What an approval or a match registered (slice 2d), the same for the shop and for Studio. */
const REGISTRATION: Readonly<Record<string, readonly string[]>> = {
  CatalogProposalRegistered: ["outcome", "branch_product_id"],
  CatalogProposalNotRegistered: ["outcome", "reason"],
};

/** Each audience's whitelist: the contract's schema name, and the fields it may carry. */
export const WHITELISTS: Readonly<Record<Audience, Readonly<Record<string, readonly string[]>>>> = {
  everyone: {
    Health: ["status", "server_time"],
    LocalityList: ["items:Locality[]"],
    Locality: ["id", "name", "country_code", "time_zone", "active"],
    ZoneList: ["locality_id", "geography_version", "items:Zone[]"],
    Zone: ["id", "locality_id", "name"],
    CategoryList: ["items:Category[]"],
    Category: ["id", "name", "parent_id"],
    // The shared catalog (spec §6, §26; T19): what a variant is, about no one.
    VariantPage: ["items:Variant[]", "next_cursor"],
    Variant: [
      "id",
      "label",
      "product_id",
      "product_name",
      "category_id",
      "brand",
      "grade",
      "pack:Pack",
      "specs:Spec[]",
      "status",
      "merged_into:VariantRef",
      "version",
    ],
    Pack: ["count", "container", "size:PackSize"],
    PackSize: ["value", "unit"],
    Spec: ["key", "label", "value"],
    VariantRef: ["id", "label"],
    // A category's published schema (cat §3.1; the composer's manual form and the filters): never a
    // draft, about no one.
    CategorySchema: ["category_id", "version", "attributes:CatalogAttribute[]"],
    ...ATTRIBUTES,
    // A published catalog entry, published or archived (cat §2.3, §11; T64): never a draft, an alias,
    // a barcode, an operator or a registration count; its image only as approved, by its public squares.
    ...CARD,
    ...VALUES,
    // The catalog's search and brands (cat §3.3, §5.2; ADR-041): published cards and counts, never a
    // draft, a shop, a price or stock (FQ52); shop types, navigation only (T65): their offered
    // categories and published families by id.
    CatalogEntryPage: ["items:CatalogEntry[]", "next_cursor", "total"],
    CatalogBrandPage: ["items:CatalogBrand[]", "next_cursor"],
    CatalogBrand: ["name", "entries"],
    ShopTypeList: ["items:ShopType[]"],
    ShopType: ["id", "name", "category_ids[]", "family_ids[]"],
    // Le Prix du Jour as everyone reads it (B10, B11; spec §6; FQ51; T4, T11): a pack's prices that count
    // now, each with its shop by its public page's id, name and zone alone, never the branch's own id, its
    // stock, who confirmed it, or a price that no longer counts.
    DailyProductPage: ["items:DailyProduct[]", "next_cursor", "words_served", "voice_served", "server_time"],
    DailyProduct: ["variant:CatalogVariantSummary", "shops", "lowest:DailyPrice", "counted_until"],
    DailyPrice: ["id", "version", "shop:DailyPriceShop", "amount_xof", "confirmed_at", "expires_at", "reservable"],
    DailyPriceShop: ["public_id", "name", "zone:ZoneRef"],
    ZoneRef: ["id", "name"],
    DailyPriceComparison: [
      "variant:CatalogVariantSummary",
      "variant_version",
      "followed",
      "merged_into:CatalogVariantRef",
      "shops",
      "range:DailyPriceRange",
      "prices:DailyPrice[]",
      "counted_until",
      "server_time",
    ],
    DailyPriceRange: ["lowest_xof", "highest_xof"],
  },
  self: {
    // The prices a buyer asked for (B08, B12; spec §6; T8, T10, T11): their own question and its zones, the
    // private answers given to them, each with its shop by name, zone and public page, and the lowest public
    // price since, as everyone reads it. Never the branch's own id, or another buyer's question or answer.
    PriceInquiryCount: ["shops", "server_time"],
    PriceInquiry: [
      "id",
      "variant:CatalogVariantSummary",
      "state",
      "asked_at",
      "expires_at",
      "answered",
      "zones:ZoneRef[]",
      "shops",
      "counted_until",
      "answers:PriceAnswer[]",
      "lowest:DailyPrice",
      "server_time",
    ],
    PriceAnswer: ["id", "version", "shop:PriceAnswerShop", "amount_xof", "answered_at", "expires_at", "reservable"],
    PriceAnswerShop: ["name", "zone:ZoneRef", "public_id"],
    // Favoris, for their buyer alone (B26): what's kept, and what it is now as anyone reads it (T2, T16).
    FavouritePage: ["items:Favourite[]", "next_cursor", "server_time"],
    FavouriteResult: ["favourite:Favourite", "server_time"],
    FavouritePack: [
      "type",
      "id",
      "saved_at",
      "variant:CatalogVariantSummary",
      "followed",
      "shops",
      "lowest:DailyPrice",
      "counted_until",
    ],
    FavouriteShop: ["type", "id", "saved_at", "shop:DailyPriceShop", "standing"],
    // Mes économies, for their buyer alone (B27; T45): what was paid, and another shop's price then, by its public page.
    Savings: ["total_xof", "items:Saving[]", "next_cursor", "server_time"],
    Saving: [
      "purchase_id",
      "product:OfferProduct",
      "quantity",
      "branch:BranchRef",
      "paid_xof",
      "collected_at",
      "reference:SavingReference",
      "saved_xof",
    ],
    SavingReference: ["shop:DailyPriceShop", "amount_xof", "total_xof", "confirmed_at"],
    // Mes alertes, for their buyer alone (B25; T8): the target, and the lowest price that reached it, which is anyone's.
    PriceAlertList: ["items:PriceAlert[]", "limit", "server_time"],
    PriceAlertResult: ["alert:PriceAlert", "server_time"],
    PriceAlert: [
      "id",
      "version",
      "variant:CatalogVariantSummary",
      "target_xof",
      "zones:ZoneRef[]",
      "state",
      "expires_at",
      "reached:DailyPrice",
    ],
    PriceInquiryPage: ["items:PriceInquirySummary[]", "answers", "answers_until", "next_cursor", "server_time"],
    PriceInquirySummary: [
      "id",
      "variant:CatalogVariantSummary",
      "state",
      "asked_at",
      "expires_at",
      "answered",
      "zones:ZoneRef[]",
      "shops",
      "counted_until",
      "answers",
      "answers_until",
    ],
    DailyPrice: ["id", "version", "shop:DailyPriceShop", "amount_xof", "confirmed_at", "expires_at", "reservable"],
    DailyPriceShop: ["public_id", "name", "zone:ZoneRef"],
    CodeChallenge: ["challenge_id", "phone_suffix", "expires_at", "resend_available_at", "server_time"],
    SignedIn: ["step", "session:Session"],
    Session: ["access_token", "access_expires_at", "refresh_token", "refresh_expires_at", "server_time"],
    SecondFactorNeeded: ["step", "second_factor_token", "enrollment_required", "expires_at", "server_time"],
    SecondFactorEnrollment: ["otpauth_uri", "expires_at", "server_time"],
    Me: [
      "id",
      "phone_suffix",
      "display_name",
      "locality:LocalityRef",
      "zones:ZoneRef[]",
      "archived_zones:ZoneRef[]",
      "interest_category_ids[]",
      "profile_complete",
      "version",
      "created_at",
    ],
    LocalityRef: ["id", "name"],
    ZoneRef: ["id", "name"],
    // The registration counts in the caller's own zones (countCatalogRegistrations): counts alone, naming
    // no branch, price, stock or quote (ai §7.3; T73).
    CatalogCounts: ["items:CatalogCount[]", "server_time"],
    CatalogCount: ["entry_id", "registrations"],
    // Espace Pro's context: the caller's own merchants, branches, roles and capabilities (T20), and
    // the invitations sent to their number, with what each would let them do.
    ProContext: ["merchants:MerchantRef[]", "branches:BranchAccess[]", "invitations:StaffInvitation[]"],
    StaffInvitation: [
      "grant_id",
      "merchant:MerchantRef",
      "branch:BranchRef",
      "role",
      "capabilities[]",
      "invited_at",
      "expires_at",
    ],
    // The grant an acceptance makes, to the person who accepted it.
    StaffGrant: [
      "id",
      "merchant_id",
      "branch:BranchRef",
      "role",
      "capabilities[]",
      "status",
      "member:StaffGrant.member",
      "invited_at",
      "accepted_at",
      "expires_at",
      "revoked_at",
    ],
    "StaffGrant.member": ["display_name", "phone_suffix"],
    MerchantRef: ["id", "business_name"],
    BranchAccess: ["branch:BranchRef", "roles[]", "capabilities[]"],
    BranchRef: ["id", "merchant_id", "name", "zone:ZoneRef"],
    // The uploader about their own upload (ADR-010; T14, T15): the signed URL for its one `PUT`,
    // to its uploader alone, and never stored (the receipt keeps the id); its state, never a read URL.
    UploadTicket: ["upload_id", "upload_url", "headers:UploadTicket.headers[]", "expires_at", "server_time"],
    "UploadTicket.headers": ["name", "value"],
    Upload: ["id", "purpose", "content_type", "status", "rejection", "created_at", "ready_at"],
    BuyerUpload: ["id", "purpose", "content_type", "status", "rejection", "created_at", "ready_at"],
    // The buyer about their own requests (B07, B08; spec §4; T8, T14): the budget, which no other answer
    // carries; the product as its revision names it, with the public squares of its image; the zones; the
    // photos through URLs signed for the buyer alone; and how many branches the predicate admits, naming
    // none (T73). Never a branch, a dispatch or another person.
    IntentPreview: ["eligible_branches", "server_time"],
    Intent: [
      "id",
      "reference",
      "state",
      "revision",
      "product:IntentProduct",
      "requirements:Requirement[]",
      "condition",
      "quantity",
      "max_total_xof",
      "zones:ZoneRef[]",
      "description",
      "accepts_alternatives",
      "warranty",
      "photos:PrivatePhoto[]",
      "eligible_branches",
      "offers_received",
      "version",
      "expires_at",
      "created_at",
      "updated_at",
      "server_time",
    ],
    IntentProduct: [
      "kind",
      "entry_id",
      "version",
      "title",
      "brand",
      "model",
      "grade",
      "pack:Pack",
      "image:CatalogImage",
      "archived",
    ],
    ChoiceRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    NumberRequirement: ["type", "key", "label", "display", "importance", "source", "value", "comparison"],
    BooleanRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    PrivatePhoto: ["id", "url", "url_expires_at"],
    IntentPage: ["items:IntentSummary[]", "next_cursor", "server_time"],
    IntentSummary: [
      "id",
      "reference",
      "state",
      "title",
      "image:CatalogImage",
      "quantity",
      "offers_received",
      "news:IntentNews",
      "expires_at",
      "updated_at",
    ],
    // What's new on the buyer's own request (B08; T8), and the marks they left: no shop's answer carries
    // either.
    IntentNews: ["offers:OffersNews", "messages:MessagesNews"],
    OffersNews: ["count", "revised", "branch:BranchRef"],
    MessagesNews: ["count", "branch:BranchRef", "thread_id"],
    SeenMarked: ["news:IntentNews", "server_time"],
    IntentRevision: ["intent:Intent", "material", "reconfirm_offer_ids[]", "withdrawn_offer_ids[]", "server_time"],
    // The buyer about their own request's private offers (B09; spec §5; T8, T14, T27, T71, T73): each
    // offering branch by name and zone, the product as the offer snapshotted it (T72), the price, fees,
    // total, validity, warranty and note, the photos of the actual item through URLs signed for the buyer
    // alone, its state and the version before. Never another buyer, a registration, a stock count, who
    // sent it, or an offer above the budget (never listed).
    IntentMatchPage: ["items:BuyerOffer[]", "next_cursor", "server_time"],
    BuyerOffer: [
      "id",
      "version",
      "intent_id",
      "intent_revision",
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "unit_price_xof",
      "fees:OfferFee[]",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
      "thread_id",
      "server_time",
      "photos:PrivatePhoto[]",
      "state",
      "storefront_id",
      "received_at",
      "revised_at",
      "previous:OfferVersion",
    ],
    OfferVersion: [
      "version",
      "product:OfferProduct",
      "quantity",
      "unit_price_xof",
      "fees:OfferFee[]",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
    ],
    OfferProduct: ["variant:CatalogVariantSummary", "catalog_version", "condition", "alternative"],
    OfferFee: ["label", "amount_xof"],
    // The buyer's threads with the branches answering their request (B09; spec §5; FQ48; T10): each branch
    // by name and zone, open or read-only, when it opened and when its last message came; each message's
    // side, text (empty once Studio hid it) and time; never a person's name, phone or account. A report's
    // receipt.
    ThreadList: ["items:Thread[]"],
    Thread: ["id", "intent_id", "branch:BranchRef", "state", "last_message_at", "created_at"],
    ThreadMessagePage: ["thread:Thread", "items:ThreadMessage[]", "next_cursor", "server_time"],
    ThreadMessage: ["id", "author", "body", "hidden", "sent_at"],
    ReportReceipt: ["id", "received_at"],
    // The buyer about their own suggestions of missing products (B06, B08; cat §6.3; FQ55): what they
    // wrote and corrected, Studio's requests by what they read, a rejection's reason, and the entry it
    // resolved to by its public card (as everyone reads it); never the operator, Studio's own note, a
    // resolution's note or the duplicate group (cat §6.2).
    CatalogSuggestionPage: ["items:CatalogSuggestion[]", "next_cursor"],
    CatalogSuggestion: [
      "id",
      "suggested:CatalogSuggestionDescription",
      "current:CatalogSuggestionDescription",
      "feature",
      "status",
      "exchanges:CatalogSuggestionExchange[]",
      "entry:CatalogEntry",
      "reason",
      "version",
      "created_at",
      "decided_at",
    ],
    CatalogSuggestionDescription: ["category_id", "product_name", "brand", "details", "attributes:AttributeValue[]"],
    CatalogSuggestionExchange: ["kind", "message", "corrected:CatalogSuggestionDescription", "at"],
    // The buyer's own reservations (B22, B23; spec §14; T13, T72): the offer's terms as reserved, the
    // branch, where and when to collect, the deadline and what the counter collects, the purchase's
    // reference. The code only in PickupCode, which getPickupCode alone answers; never a command's answer.
    ReservationPreview: [
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "total_xof",
      "amount_due_xof",
      "deadline",
      "pickup:PickupPlace",
      "server_time",
    ],
    Reservation: [
      "id",
      "source",
      "reference",
      "state",
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "total_xof",
      "amount_due_xof",
      "deadline",
      "on_hold",
      "stock_exception",
      "purchase_id",
      "created_at",
      "version",
      "intent_id",
      "offer_id",
      "offer_version",
      "unit_price_xof",
      "fees:OfferFee[]",
      "pickup:PickupPlace",
      "branch_standing",
      "thread_id",
      "server_time",
    ],
    PickupPlace: ["address", "landmark", "hours:OpeningHours[]"],
    OpeningHours: ["day", "opens", "closes"],
    ReservationPage: ["items:ReservationSummary[]", "next_cursor", "server_time"],
    ReservationSummary: [
      "id",
      "reference",
      "state",
      "branch:BranchRef",
      "title",
      "product:OfferProduct",
      "quantity",
      "amount_due_xof",
      "deadline",
      "on_hold",
      "stock_exception",
      "ended_at",
    ],
    PickupCode: ["reservation_id", "code", "expires_at", "server_time"],
    PickupCodeReissue: ["reservation_id", "reissued_at", "server_time"],
    // The buyer's own purchases (B23, B24; spec §14, §20; T13, T25, T72): the reference, the state now, what
    // the counter collects, the deadline, and the receipt once handed over. Never the staff member who
    // confirmed it, nor a code.
    Purchase: [
      "id",
      "reference",
      "state",
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "amount_due_xof",
      "on_hold",
      "reservation_id",
      "deadline",
      "receipt:Receipt",
      "server_time",
      "review:MyReview",
      "reviewable",
    ],
    // The buyer's own review (B24; spec §20; FQ44): as public, with when it was written and whether Studio hid
    // it; never who reported it.
    MyReview: [
      "id",
      "price_compliance",
      "accuracy",
      "availability",
      "service",
      "collection",
      "text",
      "purchase_month",
      "response:ReviewResponse",
      "hidden",
      "created_at",
    ],
    ReviewResponse: ["text", "responded_at"],
    Receipt: [
      "product:OfferProduct",
      "quantity",
      "branch:BranchRef",
      "warranty_months",
      "fees:OfferFee[]",
      "total_xof",
      "paid_at_counter_xof",
      "paid_online_xof",
      "outstanding_xof",
      "counter_receipt_reference",
      "handed_over_at",
    ],
    PurchasePage: ["items:PurchaseSummary[]", "next_cursor", "server_time"],
    PurchaseSummary: [
      "id",
      "reference",
      "state",
      "branch:BranchRef",
      "title",
      "total_xof",
      "handed_over_at",
      "on_hold",
      "reviewable",
    ],
    // The buyer's own cases (B30; spec §14, §17; slice 8): the reference, what it's about by its reference,
    // title and branch, the statement and evidence (short-lived signed URLs, T14), the hold, the buyer's
    // eight steps without who acted, the resolution's words and money, the appeal. Never an internal note
    // or reason, an operator, a case Studio opened, nor the subject's code or budget (T8, T13).
    SupportCase: [
      "id",
      "reference",
      "kind",
      "state",
      "subject:SupportSubject",
      "statement",
      "evidence:PrivatePhoto[]",
      "on_hold",
      "history:SupportEvent[]",
      "resolution:SupportResolution",
      "appeal:SupportAppeal",
      "opened_at",
      "updated_at",
      "server_time",
    ],
    SupportSubject: ["type", "id", "reference", "title", "branch:BranchRef"],
    SupportEvent: ["kind", "at", "text", "photos"],
    SupportResolution: ["outcome", "message", "decided_at", "new_deadline", "money:SupportMoney"],
    SupportMoney: ["paid_online_xof", "paid_at_counter_xof", "refund_due_xof"],
    SupportAppeal: ["statement", "sent_at", "answer", "answered_at"],
    SupportCasePage: ["items:SupportCaseSummary[]", "next_cursor", "server_time"],
    SupportCaseSummary: [
      "id",
      "reference",
      "kind",
      "state",
      "subject:SupportSubject",
      "on_hold",
      "opened_at",
      "updated_at",
    ],
    // The buyer's own Trouve-moi ça session (B05 to B07; ai §4, §5; T8, T66 to T68): its step by component,
    // question key and ids; the terms by the catalog's words, each with its source, the budget here
    // alone; the candidates' public cards and registration counts, naming no branch (T73); the zones it
    // added. Never a transcript, a prompt, a model's output, another person or a branch.
    IntentGuidance: [
      "id",
      "version",
      "status",
      "step:GuidanceStep",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "terms:IntentGuidanceTerms",
      "candidates:GuidanceCandidate[]",
      "extra_zones:ZoneRef[]",
    ],
    GuidanceStep: GUIDANCE_STEP,
    IntentGuidanceTerms: [
      "category:IntentGuidanceTerms.category",
      "product:IntentGuidanceTerms.product",
      "requirements:GuidanceRequirement[]",
      "unknown_keys[]",
      "condition:IntentGuidanceTerms.condition",
      "quantity:IntentGuidanceTerms.quantity",
      "max_total_xof:IntentGuidanceTerms.max_total_xof",
    ],
    "IntentGuidanceTerms.category": ["category:Category", "source", "confirmation_required"],
    "IntentGuidanceTerms.product": ["entry:CatalogEntry", "source", "confirmation_required"],
    "IntentGuidanceTerms.condition": ["value", "source", "confirmation_required"],
    "IntentGuidanceTerms.quantity": ["value", "source", "confirmation_required"],
    "IntentGuidanceTerms.max_total_xof": ["value", "source", "confirmation_required"],
    GuidanceRequirement: ["value:AttributeValue", "importance", "source", "confirmation_required"],
    GuidanceCandidate: ["entry:CatalogEntry", "registrations"],
    // The buyer's own search in Le Prix du Jour (B10; ai §8.1; T2, T66 to T68): its step; the filters by the
    // catalog's words, each with its source; the zones it was started with; and the packs found, each with the prices
    // everyone reads (`DailyProduct`). Never a transcript, a prompt, a model's output, another person, or a shop but
    // by its public page.
    DailyPriceGuidance: [
      "id",
      "version",
      "status",
      "step:DailyPriceStep",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "filters:DailyPriceFilters",
      "zones:ZoneRef[]",
      "candidates:DailyProduct[]",
    ],
    // And the brands, grades and sizes to choose among, the catalog's own words.
    DailyPriceStep: [...GUIDANCE_STEP, "names[]", "sizes:PackSize[]"],
    DailyProduct: ["variant:CatalogVariantSummary", "shops", "lowest:DailyPrice", "counted_until"],
    DailyPriceFilters: [
      "name:DailyPriceFilters.name",
      "category:DailyPriceFilters.category",
      "brand:DailyPriceFilters.brand",
      "grade:DailyPriceFilters.grade",
      "size:DailyPriceFilters.size",
      "attributes:DailyPriceFilters.attributes[]",
      "unknown_keys[]",
    ],
    "DailyPriceFilters.name": ["value", "source", "confirmation_required"],
    "DailyPriceFilters.category": ["category:Category", "source", "confirmation_required"],
    "DailyPriceFilters.brand": ["value", "source", "confirmation_required"],
    "DailyPriceFilters.grade": ["value", "source", "confirmation_required"],
    "DailyPriceFilters.size": ["value:PackSize", "source", "confirmation_required"],
    "DailyPriceFilters.attributes": ["value:AttributeValue", "source", "confirmation_required"],
    // The account's own consent to cloud transcription (ai §11.1; FQ96), its recording's signed URL for its
    // one `PUT`, never stored (the receipt keeps the id; T14, T15), and the transcript, to its owner alone
    // (T70). Never the audio, its length as measured or why a recording failed beyond the answer's code.
    VoiceConsent: [
      "state",
      "disclosure_version",
      "given_version",
      "current",
      "given_at",
      "withdrawn_at",
      "server_time",
    ],
    VoiceRecordingTicket: [
      "recording_id",
      "upload_url",
      "headers:VoiceRecordingTicket.headers[]",
      "expires_at",
      "server_time",
    ],
    "VoiceRecordingTicket.headers": ["name", "value"],
    VoiceTranscript: ["recording_id", "text", "server_time"],
    Category: ["id", "name", "parent_id"],
    ...CARD,
    ...VALUES,
    Pack: ["count", "container", "size:PackSize"],
    PackSize: ["value", "unit"],
  },
  owner: {
    Merchant: [
      "id",
      "business_name",
      "business_phone_suffix",
      "category_ids[]",
      "branches:BranchRef[]",
      "verification:Verification",
      "campaign_eligibility:CampaignEligibility",
      "version",
      "created_at",
    ],
    BranchRef: ["id", "merchant_id", "name", "zone:ZoneRef"],
    ZoneRef: ["id", "name"],
    Verification: [
      "id",
      "status",
      "permitted_activities[]",
      "requested_items[]",
      "reason",
      "submitted_at",
      "decided_at",
      "version",
    ],
    CampaignEligibility: ["status", "missing[]"],
    // The merchant's staff (M21): every grant and invitation, its holder's name only once accepted,
    // never a whole number (T13, T21).
    StaffGrantList: ["items:StaffGrant[]"],
    StaffGrant: [
      "id",
      "merchant_id",
      "branch:BranchRef",
      "role",
      "capabilities[]",
      "status",
      "member:StaffGrant.member",
      "invited_at",
      "accepted_at",
      "expires_at",
      "revoked_at",
    ],
    "StaffGrant.member": ["display_name", "phone_suffix"],
  },
  branch: {
    Branch: [
      "id",
      "merchant_id",
      "name",
      "locality:LocalityRef",
      "zone:ZoneRef",
      "address",
      "landmark",
      "hours:OpeningHours[]",
      "photos:PublicPhoto[]",
      "version",
    ],
    LocalityRef: ["id", "name"],
    ZoneRef: ["id", "name"],
    OpeningHours: ["day", "opens", "closes"],
    PublicPhoto: ["id", "url", "width", "height"],
    // A shop's proposals of a missing product (M07): as written, with Studio's decision; a reason
    // only with a rejection (catalog.ts `proposalOf` leaves an accept's and a match's out: the
    // privacy matrix plants those for Studio's admin alone, so a regression shows), never the note
    // to Studio. Since slice 2d: its version, condition and consent, Studio's requests by what the
    // shop reads (never the operator or Studio's own note) and the shop's answers, the corrected
    // description, and what the decision registered (cat §6.1, §6.2).
    CatalogProposalPage: ["items:CatalogProposal[]", "next_cursor"],
    CatalogProposal: [
      "id",
      "branch:BranchRef",
      "proposed:ProposedVariant",
      "photos:PublicPhoto[]",
      "status",
      "variant:VariantRef",
      "reason",
      "created_at",
      "decided_at",
      "version",
      "condition",
      "consented_at",
      "exchanges:CatalogProposalExchange[]",
      "current:ProposedVariant",
      "registration:CatalogProposalRegistration",
    ],
    CatalogProposalExchange: ["kind", "message", "corrected:ProposedVariant", "at"],
    ...REGISTRATION,
    BranchRef: ["id", "merchant_id", "name", "zone:ZoneRef"],
    ProposedVariant: [
      "category_id",
      "product_name",
      "brand",
      "grade",
      "model",
      "gtin",
      "pack:Pack",
      "specs:Spec[]",
      "attributes:AttributeValue[]",
    ],
    Pack: ["count", "container", "size:PackSize"],
    PackSize: ["value", "unit"],
    Spec: ["key", "label", "value"],
    VariantRef: ["id", "label"],
    // A branch's stock and its history (M11; spec §9): counts and movements, each line's and
    // movement's condition (ADR-052), the person who recorded one by their name, never Studio's
    // operator or a reservation's buyer (a merge says `studio`, a reserve or release `reservation`, alone:
    // stock.ts `movementOf`).
    StockPage: ["items:StockLine[]", "next_cursor"],
    StockLine: ["variant:VariantRef", "condition", "counts:StockCounts", "version", "updated_at"],
    StockCounts: ["on_hand", "free", "reserved", "pooled", "uncovered"],
    StockMovementPage: ["items:StockMovement[]", "next_cursor"],
    StockMovement: [
      "id",
      "branch_id",
      "variant:VariantRef",
      "condition",
      "reason",
      "on_hand_delta",
      "free_delta",
      "reserved_delta",
      "pooled_delta",
      "uncovered_delta",
      "counts_after:StockCounts",
      "version_after",
      "note",
      "recorded_by:StockMovement.recorded_by",
      "recorded_at",
    ],
    "StockMovement.recorded_by": ["source", "grant_id", "display_name"],
    // Mes produits (M07; cat §5.1): the branch's registrations, each with its variant's card and
    // approved photograph, its condition, state and availability; who registered or changed one is
    // the audit trail's, never the answer's. A batch's rows answer as sent, with their registration
    // or their reason (cat §12.1).
    BranchProductPage: ["items:BranchProduct[]", "next_cursor"],
    BranchProduct: [
      "id",
      "branch:BranchRef",
      "variant:CatalogVariantSummary",
      "variant_status",
      "condition",
      "state",
      "availability",
      "confirmed_at",
      "version",
      "registered_at",
      "updated_at",
    ],
    BranchProductBatch: ["id", "branch:BranchRef", "results:BranchProductResult[]", "server_time"],
    // The branch's own price list in Le Prix du Jour (M08; ADR-045), for its staff holding `confirm_prices`:
    // an amount that no longer counts is read here alone (T2), and who confirmed it nowhere.
    BranchPriceList: ["branch:BranchRef", "hidden_reason", "items:BranchPrice[]", "next_cursor", "server_time"],
    BranchPrice: [
      "variant:CatalogVariantSummary",
      "version",
      "availability",
      "amount_xof",
      "confirmed_at",
      "expires_at",
      "current",
      "not_current_reason",
      "withdrawal:PriceWithdrawal",
    ],
    // Why Mon Bro took it down (FQ120): what the check found, never the operator or their note.
    PriceWithdrawal: ["reason", "withdrawn_at"],
    BranchPriceResults: ["branch:BranchRef", "results:BranchPriceResult[]", "server_time"],
    BranchPriceConfirmed: ["outcome", "variant_id", "price:BranchPrice"],
    BranchPriceRefused: ["outcome", "variant_id", "reason", "price:BranchPrice"],
    // The prices asked of the branch (M09; T8, T10; FQ48): each buyer by their question's id and when they
    // asked, with the branch's own answer to them. Never who, where, or how many shops they asked.
    BranchPriceInquiryPage: ["branch:BranchRef", "items:BranchPriceInquiry[]", "next_cursor", "server_time"],
    BranchPriceInquiry: [
      "variant:CatalogVariantSummary",
      "waiting",
      "askers:BranchPriceAsker[]",
      "asker_count",
      "price:BranchPrice",
    ],
    BranchPriceAsker: ["inquiry_id", "asked_at", "expires_at", "answer:BranchPriceAnswer"],
    BranchPriceAnswer: ["id", "version", "state", "amount_xof", "answered_at", "expires_at"],
    PriceAnswerResult: ["answer:BranchPriceAnswer", "server_time"],
    BranchProductRegistered: ["outcome", "variant_id", "condition", "registration:BranchProduct"],
    BranchProductChanged: ["outcome", "registration_id", "registration:BranchProduct"],
    BranchProductUnchanged: ["outcome", "variant_id", "condition", "registration_id", "registration:BranchProduct"],
    BranchProductRejected: ["outcome", "variant_id", "condition", "registration_id", "reason"],
    // The branch's reservations (M12; spec §14; FQ45, FQ48; T8, T13): each by its purchase's reference, the
    // product as reserved, the quantity, what the counter collects and the deadline, its state now. Never
    // a code, the buyer, the request or its budget.
    BranchReservationPage: ["items:BranchReservation[]", "next_cursor", "server_time"],
    BranchReservation: [
      "id",
      "source",
      "reference",
      "state",
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "total_xof",
      "amount_due_xof",
      "deadline",
      "on_hold",
      "stock_exception",
      "purchase_id",
      "created_at",
    ],
    // The branch's purchases at the counter (M16, M17; spec §14; FQ48; T8, T13, T25): each by its reference,
    // the product as reserved, what to collect, the deadline, its state now, the receipt once handed over and
    // the role of the staff member who confirmed it, kept for audit. Never a code, the buyer or the request.
    BranchPurchase: [
      "id",
      "reference",
      "state",
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "amount_due_xof",
      "on_hold",
      "reservation_id",
      "deadline",
      "receipt:Receipt",
      "server_time",
      "handed_over_by",
    ],
    Receipt: [
      "product:OfferProduct",
      "quantity",
      "branch:BranchRef",
      "warranty_months",
      "fees:OfferFee[]",
      "total_xof",
      "paid_at_counter_xof",
      "paid_online_xof",
      "outstanding_xof",
      "counter_receipt_reference",
      "handed_over_at",
    ],
    // The branch's own offer's fees, as its receipt keeps them (T72): new to a cashier, who reads the
    // purchase but never the offer (`confirm_pickups` without `answer_requests`), and the shop's own terms.
    OfferFee: ["label", "amount_xof"],
    BranchPurchasePage: ["items:BranchPurchaseSummary[]", "next_cursor", "server_time"],
    BranchPurchaseSummary: [
      "id",
      "reference",
      "state",
      "title",
      "product:OfferProduct",
      "quantity",
      "amount_due_xof",
      "on_hold",
      "deadline",
      "handed_over_at",
    ],
    // The branch's reviews (spec §20; FQ44, FQ70; T8, T13): as public, with whether it reported one and
    // whether Studio hid it; never the buyer, the purchase, its price or a day.
    BranchReviewPage: ["items:BranchReview[]", "next_cursor", "server_time"],
    BranchReview: [
      "id",
      "price_compliance",
      "accuracy",
      "availability",
      "service",
      "collection",
      "text",
      "purchase_month",
      "response:ReviewResponse",
      "branch:BranchRef",
      "hidden",
      "reported",
    ],
    ReviewResponse: ["text", "responded_at"],
    ReportReceipt: ["id", "received_at"],
    // Espace Pro's Accueil (M04; T20): counts only, each for a capability the caller holds there.
    BranchDashboard: [
      "branch:BranchRef",
      "pickups_due",
      "on_hold",
      "stock_exceptions",
      "unanswered_leads",
      "offers_to_reconfirm",
      "prices_to_confirm",
      "price_inquiries",
      "server_time",
    ],
    OfferProduct: ["variant:CatalogVariantSummary", "catalog_version", "condition", "alternative"],
    // A staff member's own Mes produits search session at the branch (M07; ai §3, §19; cat §5.2; T65 to
    // T68): its step by component, question key and ids; the filters by the catalog's words, each with its
    // source; the candidates' public cards and whether this branch registered each. Never a transcript, a
    // prompt, a model's output, another branch's registrations, a count across branches, a price or stock.
    ProductSelectionGuidance: [
      "id",
      "version",
      "status",
      "step:GuidanceStep",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "branch:BranchRef",
      "filters:ProductSelectionFilters",
      "candidates:ProductSelectionCandidate[]",
    ],
    GuidanceStep: SHOP_GUIDANCE_STEP,
    ProductSelectionFilters: [
      "category:ProductSelectionFilters.category",
      "brand:ProductSelectionFilters.brand",
      "attributes:ProductSelectionFilters.attributes[]",
      "unknown_keys[]",
      "condition:ProductSelectionFilters.condition",
    ],
    "ProductSelectionFilters.category": ["category:Category", "source", "confirmation_required"],
    "ProductSelectionFilters.brand": ["value", "source", "confirmation_required"],
    "ProductSelectionFilters.attributes": ["value:AttributeValue", "source", "confirmation_required"],
    "ProductSelectionFilters.condition": ["value", "source", "confirmation_required"],
    ProductSelectionCandidate: ["entry:CatalogEntry", "registered"],
    // A staff member's own guidance on a lead's private offer (M06; ai §7.2; T8, T10, T22, T67): the lead's
    // request by id and the revision it answers, and the draft of M06's structured values, each with its
    // source. Never the budget, the buyer, the note, the fees, another shop's offer, stock or a model's text.
    OfferGuidance: [
      "id",
      "version",
      "status",
      "step:GuidanceStep",
      "voice_available",
      "messages_left",
      "created_at",
      "expires_at",
      "server_time",
      "mode",
      "branch:BranchRef",
      "intent_id",
      "intent_revision",
      "draft:OfferGuidanceDraft",
    ],
    OfferGuidanceDraft: [
      "registration_id:OfferGuidanceDraft.registration_id",
      "unit_price_xof:OfferGuidanceDraft.unit_price_xof",
      "warranty_months:OfferGuidanceDraft.warranty_months",
      "valid_until:OfferGuidanceDraft.valid_until",
    ],
    "OfferGuidanceDraft.registration_id": ["value", "source", "confirmation_required"],
    "OfferGuidanceDraft.unit_price_xof": ["value", "source", "confirmation_required"],
    "OfferGuidanceDraft.warranty_months": ["value", "source", "confirmation_required"],
    "OfferGuidanceDraft.valid_until": ["value", "source", "confirmation_required"],
    Category: ["id", "name", "parent_id"],
    ...CARD,
    ...VALUES,
  },
  lead: {
    // A request as an eligible branch's staff read it (ai §7.2; FQ48): the short reference, the asking
    // branch and its zone alone, the product as the revision names it, the requirements, the description
    // and the photos (URLs signed for this read, T14), the branch's own matching registrations by their
    // published cards, and its own offers. Never `max_total_xof`, the buyer, the other zones, a dispatch
    // or another branch (T8, T10).
    LeadPage: ["items:LeadSummary[]", "next_cursor", "server_time"],
    LeadSummary: [
      "id",
      "reference",
      "branch:BranchRef",
      "state",
      "quantity",
      "condition",
      "zone:ZoneRef",
      "expires_at",
      "received_at",
      "title",
      "image:CatalogImage",
      "requirements:Requirement[]",
      "matches:LeadMatch[]",
      "offer_state",
    ],
    Lead: [
      "id",
      "reference",
      "branch:BranchRef",
      "state",
      "quantity",
      "condition",
      "zone:ZoneRef",
      "expires_at",
      "received_at",
      "revision",
      "product:IntentProduct",
      "requirements:Requirement[]",
      "description",
      "accepts_alternatives",
      "warranty",
      "photos:PrivatePhoto[]",
      "matches:LeadMatch[]",
      "offers:LeadOfferSummary[]",
      "thread_id",
      "server_time",
    ],
    LeadMatch: ["registration_id", "variant:CatalogVariantSummary", "condition", "alternative"],
    LeadOfferSummary: ["id", "version", "state"],
    // The branch's own offers (M06, M10; spec §5; T8, T10, T71): the terms it sent, its photos by id alone
    // (no read URL), and its state, never whether the buyer sees it, the budget, the buyer or another
    // branch's offer.
    BranchOffer: [
      "id",
      "version",
      "intent_id",
      "intent_revision",
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "unit_price_xof",
      "fees:OfferFee[]",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
      "thread_id",
      "server_time",
      "photo_ids[]",
      "state",
      "sent_at",
      "accepted_at",
      "previous:OfferVersion",
    ],
    // The shop's own version before, always there from version 2 on (T8).
    OfferVersion: [
      "version",
      "product:OfferProduct",
      "quantity",
      "unit_price_xof",
      "fees:OfferFee[]",
      "total_xof",
      "valid_until",
      "warranty_months",
      "note",
    ],
    BranchOfferPage: ["items:BranchOfferSummary[]", "next_cursor", "server_time"],
    BranchOfferSummary: [
      "id",
      "version",
      "intent_id",
      "intent_revision",
      "branch:BranchRef",
      "product:OfferProduct",
      "quantity",
      "total_xof",
      "valid_until",
      "state",
      "sent_at",
    ],
    OfferProduct: ["variant:CatalogVariantSummary", "catalog_version", "condition", "alternative"],
    OfferFee: ["label", "amount_xof"],
    ReportReceipt: ["id", "received_at"],
    // The branch's thread with a buyer (M06, M10; spec §5; FQ48; T10): as the buyer reads it, never the
    // buyer's name, phone or account, nor which staff member wrote a message.
    Thread: ["id", "intent_id", "branch:BranchRef", "state", "last_message_at", "created_at"],
    ThreadMessagePage: ["thread:Thread", "items:ThreadMessage[]", "next_cursor", "server_time"],
    ThreadMessage: ["id", "author", "body", "hidden", "sent_at"],
    BranchRef: ["id", "merchant_id", "name", "zone:ZoneRef"],
    ZoneRef: ["id", "name"],
    IntentProduct: [
      "kind",
      "entry_id",
      "version",
      "title",
      "brand",
      "model",
      "grade",
      "pack:Pack",
      "image:CatalogImage",
      "archived",
    ],
    ChoiceRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    NumberRequirement: ["type", "key", "label", "display", "importance", "source", "value", "comparison"],
    BooleanRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    PrivatePhoto: ["id", "url", "url_expires_at"],
    ...VARIANT_CARD,
    ...STATED,
    Pack: ["count", "container", "size:PackSize"],
    PackSize: ["value", "unit"],
  },
  storefront: {
    StorefrontPreview: ["storefront:PublicStorefront", "published", "server_time"],
    // The public projection's own fields (T9, T16): what a guest will see, and nothing else. W03's
    // public page (Stage 2) answers through this same list.
    PublicStorefront: [
      "public_id",
      "business_name",
      "name",
      "locality:LocalityRef",
      "zone:ZoneRef",
      "address",
      "landmark",
      "hours:OpeningHours[]",
      "photos:StorefrontPhoto[]",
      "category_ids[]",
      "standing",
    ],
    LocalityRef: ["id", "name"],
    ZoneRef: ["id", "name"],
    OpeningHours: ["day", "opens", "closes"],
    StorefrontPhoto: ["url", "width", "height"],
    // The public page (getPublicStorefront; W03, B31): the storefront above, and the merchant's other
    // branches by their public id, name, zone and standing alone (T16); its prices in Le Prix du Jour that
    // count now, as the comparison has them (FQ51), and never another it registered (ai §1.2).
    PublicStorefrontView: [
      "storefront:PublicStorefront",
      "other_branches:StorefrontLink[]",
      "prices:StorefrontPrice[]",
      "price_count",
      "counted_until",
      "server_time",
    ],
    StorefrontLink: ["public_id", "name", "zone:ZoneRef", "standing"],
    StorefrontPrice: ["id", "variant:CatalogVariantSummary", "amount_xof", "confirmed_at", "expires_at"],
    ...VARIANT_CARD,
    ...STATED,
    Pack: ["count", "container", "size:PackSize"],
    PackSize: ["value", "unit"],
    // Its reviews (listStorefrontReviews; spec §20; FQ44): the ratings, the text, the purchase's month and
    // the branch's response; never the buyer, the purchase, its price, a day, or whether it was reported.
    PublicReviewPage: ["summary:RatingSummary", "items:PublicReview[]", "next_cursor"],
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
      "response:ReviewResponse",
    ],
    ReviewResponse: ["text", "responded_at"],
  },
  studio: {
    StudioOverview: [
      "viewer_display_name",
      "viewer_roles[]",
      "localities:StudioOverview.localities",
      "active_branches",
      "queues:StudioQueue[]",
      "environment",
      "ai_spending:StudioAiSpendingLine",
      "server_time",
    ],
    "StudioOverview.localities": ["active", "inactive"],
    StudioQueue: ["queue", "open"],
    // S01's AI spending line (FQ98), for admin and finance alone: the month, the highest threshold crossed,
    // the stop; never an amount.
    StudioAiSpendingLine: ["month", "threshold", "stopped"],
    StudioLocalityList: ["geography_version", "items:StudioLocality[]"],
    StudioLocality: ["id", "name", "active", "zones:StudioZone[]"],
    StudioZone: ["id", "name", "active", "branch_count"],
    GeographyPreview: [
      "preview_id",
      "action",
      "target_id",
      "impact:Impact",
      "affected_branches:BranchRef[]",
      "geography_version",
      "expires_at",
      "server_time",
    ],
    Impact: ["branches", "buyers", "open_requests"],
    BranchRef: ["id", "merchant_id", "name", "zone:ZoneRef"],
    ZoneRef: ["id", "name"],
    GeographyChange: ["id", "action", "target_id", "reason", "by:Operator", "geography_version", "effective_at"],
    Operator: ["user_id", "display_name"],
    GeographyChangePage: ["items:GeographyChange[]", "next_cursor"],
    // S03 (spec §19; T13, T14): a dossier with the merchant's number's last two digits,
    // its branches, its documents' facts (never their contents: those through DocumentReadUrl, admin
    // only) and the history. A photo's URL and a document's URL are short-lived signed read URLs.
    MerchantRef: ["id", "business_name"],
    StudioVerification: [
      "id",
      "status",
      "merchant:StudioVerification.merchant",
      "branches:Branch[]",
      "documents:VerificationDocument[]",
      "note",
      "permitted_activities[]",
      "requested_items[]",
      "campaign_eligibility:CampaignEligibility",
      "history:VerificationEvent[]",
      "version",
    ],
    "StudioVerification.merchant": ["id", "business_name", "business_phone_suffix", "category_ids[]", "created_at"],
    Branch: [
      "id",
      "merchant_id",
      "name",
      "locality:LocalityRef",
      "zone:ZoneRef",
      "address",
      "landmark",
      "hours:OpeningHours[]",
      "photos:PublicPhoto[]",
      "version",
    ],
    LocalityRef: ["id", "name"],
    OpeningHours: ["day", "opens", "closes"],
    PublicPhoto: ["id", "url", "width", "height"],
    VerificationDocument: ["id", "kind", "branch:BranchRef", "content_type", "byte_size", "uploaded_at"],
    VerificationEvent: ["status", "at", "by", "reason"],
    CampaignEligibility: ["status", "missing[]"],
    DocumentReadUrl: ["url", "expires_at", "server_time"],
    // S02 (spec §19): a proposal with its merchant and branch, the shop's note, its photos (signed
    // read URLs), the variants it may duplicate, and the decision with its operator. Since slice 2d:
    // its version, condition and consent, the exchanges with the operator and Studio's own note, its
    // waiting duplicate group (cat §6.2: Studio's alone), Studio's word that it is the product
    // described (FQ79) and what the decision registered.
    StudioCatalogProposalPage: ["items:StudioCatalogProposal[]", "next_cursor"],
    StudioCatalogProposal: [
      "id",
      "merchant:MerchantRef",
      "branch:BranchRef",
      "proposed:ProposedVariant",
      "note",
      "photos:PublicPhoto[]",
      "status",
      "possible_duplicates:VariantRef[]",
      "created_at",
      "variant:VariantRef",
      "reason",
      "decided_at",
      "decided_by:Operator",
      "version",
      "condition",
      "consented_at",
      "current:ProposedVariant",
      "exchanges:StudioCatalogExchange[]",
      "duplicates:StudioSubmissionRef[]",
      "as_described",
      "registration:CatalogProposalRegistration",
    ],
    StudioCatalogExchange: ["kind", "message", "reason", "by:Operator", "corrected:ProposedVariant", "at"],
    StudioSubmissionRef: ["id", "source", "branch:BranchRef"],
    ...REGISTRATION,
    // S02's queue of missing products (cat §6; slice 2d): each by source, a buyer's by its id alone
    // (T13; FQ55), with its duplicate group's count.
    StudioCatalogSubmissionPage: ["items:StudioCatalogSubmission[]", "next_cursor"],
    StudioShopSubmission: [
      "source",
      "id",
      "product_name",
      "category_id",
      "duplicates",
      "created_at",
      "merchant:MerchantRef",
      "branch:BranchRef",
      "condition",
      "consent",
      "status",
    ],
    StudioBuyerSubmission: ["source", "id", "product_name", "category_id", "duplicates", "created_at", "status"],
    // A buyer's suggestion as Studio reviews it (S02; cat §6.3; FQ55): by its id alone, never its buyer's
    // name, phone or account (T13); its exchanges with the operator and Studio's own note; its waiting
    // duplicate group (cat §6.2); the entry it resolved to, by id, kind and title; the decision's operator.
    StudioCatalogSuggestion: [
      "id",
      "suggested:CatalogSuggestionDescription",
      "current:CatalogSuggestionDescription",
      "feature",
      "status",
      "exchanges:StudioSuggestionExchange[]",
      "duplicates:StudioSubmissionRef[]",
      "entry:StudioCatalogEntryRef",
      "reason",
      "version",
      "created_at",
      "decided_at",
      "decided_by:Operator",
    ],
    StudioSuggestionExchange: [
      "kind",
      "message",
      "reason",
      "by:Operator",
      "corrected:CatalogSuggestionDescription",
      "at",
    ],
    CatalogSuggestionDescription: ["category_id", "product_name", "brand", "details", "attributes:AttributeValue[]"],
    ProposedVariant: [
      "category_id",
      "product_name",
      "brand",
      "grade",
      "model",
      "gtin",
      "pack:Pack",
      "specs:Spec[]",
      "attributes:AttributeValue[]",
    ],
    Pack: ["count", "container", "size:PackSize"],
    PackSize: ["value", "unit"],
    Spec: ["key", "label", "value"],
    VariantRef: ["id", "label"],
    // S02's merges (spec §19, §26; ux §27): what a merge would touch, and the merge made.
    VariantMergePreview: [
      "preview_id",
      "source:VariantRef",
      "target:VariantRef",
      "affected:VariantMergePreview.affected",
      "expires_at",
      "server_time",
    ],
    "VariantMergePreview.affected": ["branches", "stock_lines", "units", "registrations", "daily_pack:DailyPackUse"],
    VariantMerge: ["id", "source:VariantRef", "target:VariantRef", "reason", "by:Operator", "movements", "merged_at"],
    // S14 (spec §19; T13, T44): the switches with their scopes' names (a branch's with its zone), a
    // preview's counts, the history with its operators; the operators, masked (T13).
    FeatureSwitchList: ["items:FeatureSwitch[]"],
    FeatureSwitch: ["key", "scope", "scope_id", "scope_name", "scope_zone:ZoneRef", "enabled", "version", "changed_at"],
    FeatureSwitchPreview: [
      "preview_id",
      "key",
      "scope",
      "scope_id",
      "scope_name",
      "scope_zone:ZoneRef",
      "enabled",
      "impact:Impact",
      "expires_at",
      "server_time",
    ],
    FeatureSwitchChange: [
      "id",
      "key",
      "scope",
      "scope_id",
      "scope_name",
      "scope_zone:ZoneRef",
      "enabled",
      "reason",
      "by:Operator",
      "version",
      "effective_at",
    ],
    FeatureSwitchChangePage: ["items:FeatureSwitchChange[]", "next_cursor"],
    // S14's AI pages (ai §12.1, §15.3, §17; FQ59, FQ63, FQ95, FQ98): the models and prompt versions in
    // use, never an account id, a token or an endpoint (T57); the month's spending in micro-dollars.
    StudioAiModels: ["models:StudioAiModels.models[]", "prompts:StudioAiModels.prompts[]", "server_time"],
    "StudioAiModels.models": ["role", "provider", "model", "since"],
    "StudioAiModels.prompts": ["mode", "prompt_version", "response_version", "since"],
    StudioAiSpending: [
      "month",
      "limit_usd_micros",
      "spent_usd_micros",
      "used_basis_points",
      "thresholds:StudioAiSpending.thresholds[]",
      "stopped",
      "stopped_at",
      "resumes_at",
      "server_time",
    ],
    "StudioAiSpending.thresholds": ["threshold", "crossed_at"],
    // S13's AI overview (ai §17; cat §13.3; FQ95): counts, latencies and costs by mode, role and model,
    // aggregates alone: never a session, an account, a prompt, a text or a budget (T68).
    StudioAiUsage: [
      "period",
      "from",
      "to",
      "total:StudioAiUsage.total",
      "by_mode:StudioAiUsage.by_mode[]",
      "by_model:StudioAiUsage.by_model[]",
      "test_adapter:StudioAiUsage.test_adapter",
      "rows:StudioAiUsage.rows[]",
      "server_time",
    ],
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
    // S02 / Vocabulaire (ai §17; ADR-041): Studio's terms, their categories, values and history, with the
    // operator who saved each; the vocabulary holds no buyer, shop, words or session (T68).
    VocabularyCategoryTerm: [
      "kind",
      "id",
      "version",
      "phrase",
      "status",
      "saved_at",
      "saved_by:Operator",
      "category:Category",
    ],
    VocabularyValueTerm: [
      "kind",
      "id",
      "version",
      "phrase",
      "status",
      "saved_at",
      "saved_by:Operator",
      "category:Category",
      "value:AttributeValue",
    ],
    VocabularyClarifyTerm: [
      "kind",
      "id",
      "version",
      "phrase",
      "status",
      "saved_at",
      "saved_by:Operator",
      "categories:Category[]",
    ],
    StudioVocabularyPage: ["items:StudioVocabularyTerm[]", "next_cursor"],
    StudioVocabularyTermDetail: ["term:StudioVocabularyTerm", "changes:StudioVocabularyChange[]"],
    StudioVocabularyChange: ["version", "action", "reason", "by:Operator", "at"],
    // S13 / Recherches sans résultat (ai §17; FQ94): a category, a term three accounts or more searched, its
    // count and its last day: never how many accounts, whose, the text, a zone or a time of day (T68).
    StudioUnmetSearchPage: ["items:StudioUnmetSearch[]", "next_cursor", "server_time"],
    StudioUnmetSearch: ["category:Category", "term", "searches", "last_searched_on"],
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
    // S02 / Indexation (ai §17; ADR-048, ADR-062): an entry's version, a model and its state, a failure in
    // Studio's words, the counts; never a text, a vector, a buyer's query or an account (T13, T57, T68).
    StudioIndexingJob: [
      "id",
      "version",
      "entry:StudioCatalogEntryRef",
      "catalog_version",
      "model",
      "state",
      "failure",
      "attempts",
      "queued_at",
      "finished_at",
    ],
    StudioIndexingJobPage: [
      "items:StudioIndexingJob[]",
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
    // The shops (studio §7.1, §7.3): where each one's verification stands, and one shop's branches with
    // their public page, their products counted and their team, masked (T13): a role and the number's last
    // two digits, never a name. Never a document, a price, a stock quantity or an offer.
    StudioShopPage: ["items:StudioShopSummary[]", "next_cursor", "server_time"],
    StudioShopSummary: [
      "id",
      "business_name",
      "branches:BranchRef[]",
      "localities:LocalityRef[]",
      "verification:StudioShopSummary.verification",
      "updated_at",
    ],
    "StudioShopSummary.verification": ["id", "status", "submitted_at"],
    StudioShop: [
      "id",
      "business_name",
      "business_phone_suffix",
      "category_ids[]",
      "created_at",
      "updated_at",
      "owner:StudioShop.owner",
      "verification:StudioShop.verification",
      "branches:StudioShopBranch[]",
      "server_time",
    ],
    "StudioShop.owner": ["phone_suffix"],
    "StudioShop.verification": [
      "id",
      "status",
      "submitted_at",
      "permitted_activities[]",
      "requested_items[]",
      "campaign_eligibility:CampaignEligibility",
    ],
    StudioShopBranch: [
      "branch:Branch",
      "published",
      "public_id",
      "standing",
      "products:StudioShopBranch.products",
      "team:StudioTeamMember[]",
    ],
    "StudioShopBranch.products": ["active", "paused"],
    StudioTeamMember: ["grant_id", "role", "capabilities[]", "status", "phone_suffix", "expires_at"],
    // A branch's registrations, as its own staff read them (cat §5.1).
    BranchProductPage: ["items:BranchProduct[]", "next_cursor"],
    BranchProduct: [
      "id",
      "branch:BranchRef",
      "variant:CatalogVariantSummary",
      "variant_status",
      "condition",
      "state",
      "availability",
      "confirmed_at",
      "version",
      "registered_at",
      "updated_at",
    ],
    StudioStaffList: ["items:StudioStaffMember[]"],
    StudioStaffMember: [
      "user_id",
      "display_name",
      "phone_suffix",
      "roles[]",
      "second_factor_enrolled",
      "last_signed_in_at",
    ],
    // Studio's categories and their schemas (S02; cat §3.1): the draft, the operators.
    StudioCategoryList: ["items:StudioCategory[]"],
    StudioCategory: [
      "id",
      "name",
      "parent_id",
      "depth",
      "schema:CategorySchemaVersion",
      "draft_schema:CategorySchemaVersion",
      "entries",
      "version",
      "updated_at",
    ],
    CategorySchemaVersion: [
      "number",
      "state",
      "attributes:CatalogAttribute[]",
      "saved_at",
      "saved_by:Operator",
      "published_at",
      "published_by:Operator",
    ],
    ...ATTRIBUTES,
    // Studio's catalog entries (S02; cat §2, §11): drafts, aliases, barcodes and operators, and the
    // library image each version names, Studio's alone.
    StudioCatalogPage: ["items:StudioCatalogEntry[]", "next_cursor"],
    StudioCatalogEntry: [
      "id",
      "kind",
      "state",
      "category_id",
      "family:CatalogFamilyRef",
      "published:StudioCatalogVersion",
      "draft:StudioCatalogVersion",
      "merged_into:VariantRef",
      "equivalence_key",
      "registrations",
      "version",
      "created_at",
      "updated_at",
      "archived_at",
      "index_status",
      "daily_pack:StudioDailyPack",
    ],
    // Le Prix du Jour's packs (S02; cat §9.3): whether a variant is followed, what it lacks to be, by its
    // category's own attribute; what rests on one, in counts only, never a shop, a buyer or a target (T8).
    StudioDailyPack: ["followed", "followed_since", "gaps:DailyPackGap[]"],
    DailyPackGap: ["kind", "attribute_key"],
    DailyPackUse: ["registrations", "prices", "price_inquiries", "price_alerts"],
    DailyPackStopPreview: [
      "preview_id",
      "entry:StudioCatalogEntryRef",
      "affected:DailyPackUse",
      "expires_at",
      "server_time",
    ],
    DailyPackChange: ["id", "entry:StudioCatalogEntryRef", "followed", "reason", "by:Operator", "changed_at"],
    StudioCatalogVersion: [
      "number",
      "title",
      "brand",
      "model",
      "grade",
      "gtin",
      "pack:Pack",
      "generic",
      "attributes:AttributeValue[]",
      "required_attribute_keys[]",
      "conditions[]",
      "aliases[]",
      "image:StudioCatalogImageRef",
      "placeholder",
      "schema_version",
      "ready_for_review",
      "saved_at",
      "saved_by:Operator",
      "published_at",
      "published_by:Operator",
    ],
    StudioCatalogImageRef: ["id", "kind"],
    ...VALUES,
    // Publishing and archiving (S02; cat §2.3, §3.2): the checks, the probable duplicates by id, kind
    // and title, the public card as it will read; an archive's counts (never what they count, T8),
    // then the archive with its reason and operator.
    CatalogPublishPreview: [
      "entry_id",
      "draft_number",
      "checks:CatalogCheck[]",
      "publishable",
      "duplicates:CatalogPublishDuplicate[]",
      "card:CatalogEntry",
      "server_time",
    ],
    CatalogCheck: ["check", "passed"],
    StudioCatalogEntryRef: ["id", "kind", "title"],
    CatalogPublishDuplicate: ["id", "kind", "title", "nameable"],
    ...CARD,
    CatalogArchivePreview: [
      "preview_id",
      "entry:StudioCatalogEntryRef",
      "affected:CatalogArchivePreview.affected",
      "expires_at",
      "server_time",
    ],
    "CatalogArchivePreview.affected": [
      "variants",
      "registrations",
      "open_requests",
      "open_offers",
      "daily_pack:DailyPackUse",
    ],
    CatalogArchive: ["id", "entry:StudioCatalogEntryRef", "reason", "by:Operator", "archived_at"],
    // The photo library (S02 / Photothèque; cat §4; ADR-046): the upload's signed URL, to the admin
    // who asked, never stored (the receipt keeps the ids); each image's record and state, the entries
    // that show it, its public squares once approved; the original only through ImageReadUrl, minutes
    // long, after the check (T14); a revocation's entries and what each shows now.
    CatalogImageUpload: ["image_id", "upload:UploadTicket"],
    UploadTicket: ["upload_id", "upload_url", "headers:UploadTicket.headers[]", "expires_at", "server_time"],
    "UploadTicket.headers": ["name", "value"],
    StudioCatalogImagePage: ["items:StudioCatalogImage[]", "next_cursor"],
    StudioCatalogImage: [
      "id",
      "state",
      "content_type",
      "width",
      "height",
      "checksum",
      "refusal",
      "kind",
      "exact_for:StudioCatalogEntryRef",
      "rights_basis",
      "source",
      "alt_text",
      "sizes:CatalogImageSize[]",
      "used_by:StudioCatalogEntryRef[]",
      "reason",
      "uploaded_by:Operator",
      "uploaded_at",
      "decided_by:Operator",
      "decided_at",
      "version",
    ],
    ImageReadUrl: ["url", "expires_at", "server_time"],
    CatalogImageRevocation: [
      "image:StudioCatalogImage",
      "entries:CatalogImageReplacement[]",
      "revoked_at",
      "server_time",
    ],
    CatalogImageReplacement: ["entry:StudioCatalogEntryRef", "now_shows", "image_id"],
    // Shop types as Studio manages them (S02 / Types de boutique; cat §3.1): drafts' titles among
    // their families, the version; the preview's counts (never what they count) and offered categories.
    StudioShopTypeList: ["items:StudioShopType[]"],
    StudioShopType: ["id", "name", "category_ids[]", "families:CatalogFamilyRef[]", "version", "updated_at"],
    ShopTypePreview: ["shop_type:StudioShopType", "categories:Category[]", "families", "variants", "server_time"],
    Category: ["id", "name", "parent_id"],
    // S04's cases (spec §17, §19, §32; slice 8): the account masked (its reference and the number's last two
    // digits, T13), the subject's states and amounts and its branch (never the pickup code or a budget, T8,
    // T13), the evidence through URLs signed for this operator after the check (T14), every step with its
    // operator, the resolution with its internal reason, the appeal.
    StudioSupportCasePage: ["items:StudioSupportCaseSummary[]", "next_cursor", "server_time"],
    StudioSupportCaseSummary: [
      "id",
      "reference",
      "kind",
      "state",
      "opened_by",
      "account:StudioCaseAccount",
      "subject_title",
      "on_hold",
      "assignee:Operator",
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
      "account:StudioCaseAccount",
      "subject:StudioSupportSubject",
      "statement",
      "evidence:PrivatePhoto[]",
      "on_hold",
      "assignee:Operator",
      "history:StudioSupportEvent[]",
      "resolution:StudioSupportResolution",
      "appeal:SupportAppeal",
      "version",
      "opened_at",
      "updated_at",
      "server_time",
    ],
    StudioSupportSubject: [
      "type",
      "id",
      "reference",
      "title",
      "branch:BranchRef",
      "reservation_state",
      "purchase_state",
      "total_xof",
      "amount_due_xof",
      "deadline",
    ],
    StudioSupportEvent: ["kind", "at", "text", "photos", "by:Operator"],
    StudioSupportResolution: [
      "outcome",
      "message",
      "reason",
      "by:Operator",
      "decided_at",
      "new_deadline",
      "money:SupportMoney",
    ],
    SupportMoney: ["paid_online_xof", "paid_at_counter_xof", "refund_due_xof"],
    SupportAppeal: ["statement", "sent_at", "answer", "answered_at"],
    PrivatePhoto: ["id", "url", "url_expires_at"],
    // S04's accounts (spec §19, §32; slice 8's part 2; T13): masked (the reference and the number's last two
    // digits) when found; opened only through a case with a reason, then still masked: its state, Mes zones,
    // its active app sessions and its cases, never its name, its whole number, a budget or a code (T8).
    StudioAccountSearchResult: ["items:StudioAccountMatch[]", "more", "server_time"],
    StudioAccountMatch: ["account_id", "reference", "phone_suffix", "cases:StudioCaseRef[]"],
    StudioCaseRef: ["id", "reference", "kind", "state"],
    StudioAccountView: ["access:StudioAccountAccess", "account:StudioAccount", "allowed_actions[]", "server_time"],
    StudioAccountAccess: ["id", "case:StudioCaseRef", "reason", "opened_by:Operator", "opened_at", "expires_at"],
    StudioAccount: [
      "id",
      "reference",
      "phone_suffix",
      "state",
      "zones:ZoneRef[]",
      "active_sessions",
      "created_at",
      "cases:StudioCaseRef[]",
    ],
    StudioAccountAction: [
      "id",
      "kind",
      "case:StudioCaseRef",
      "reason",
      "by:Operator",
      "at",
      "sessions_ended",
      "state_before",
      "state_after",
      "active_sessions_after",
      "server_time",
    ],
    // S04's reported reviews and messages (spec §19, §20; slice 8's part 3; FQ44): a review's ratings, text,
    // month and response, never its buyer, purchase or instant; a message's snapshot and which side wrote and
    // reported it, never an account or the rest of the thread; the branch's note and the decision's reason.
    StudioReviewReportPage: ["items:StudioReviewReport[]", "next_cursor", "server_time"],
    StudioReviewReport: [
      "id",
      "state",
      "review_id",
      "branch:BranchRef",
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
      "decision:StudioReportDecision",
    ],
    StudioReportDecision: ["outcome", "reason", "by:Operator", "decided_at"],
    StudioMessageReportPage: ["items:StudioMessageReport[]", "next_cursor", "server_time"],
    StudioMessageReport: [
      "id",
      "state",
      "message_id",
      "thread_id",
      "branch:BranchRef",
      "author",
      "body",
      "sent_at",
      "reported_by",
      "reason",
      "note",
      "received_at",
      "decision:StudioReportDecision",
    ],
    // S05's checks of the day's prices (spec §35; FQ118 to FQ121): the price drawn, its shop and where to go, then
    // what was found, with the operator and their note. No buyer, and no number of the shop's (FQ119).
    StudioPriceCheckPage: [
      "items:StudioPriceCheckSummary[]",
      "honoured",
      "different_amount",
      "unavailable",
      "next_cursor",
      "server_time",
    ],
    StudioPriceCheckSummary: [
      "id",
      "variant:CatalogVariantSummary",
      "shop:StudioCheckedShop",
      "amount_xof",
      "confirmed_at",
      "expires_at",
      "outcome",
      "recorded_at",
    ],
    StudioCheckedShop: ["branch_id", "name", "zone:ZoneRef"],
    StudioPriceCheck: [
      "id",
      "variant:CatalogVariantSummary",
      "shop:StudioCheckedShop",
      "amount_xof",
      "confirmed_at",
      "expires_at",
      "place:PickupPlace",
      "current",
      "result:StudioPriceCheckResult",
      "server_time",
    ],
    StudioPriceCheckResult: ["outcome", "note", "price_withdrawn", "by:Operator", "recorded_at"],
    PickupPlace: ["address", "landmark", "hours:OpeningHours[]"],
    // S05's reported requests (spec §19; slice 8's part 4; FQ69, FQ74): a request's terms, photos and reports,
    // the buyer by their account reference alone, its offers by branch with their totals, its decisions; never
    // its budget (T8), a name or a number (T13).
    StudioIntentReportPage: ["items:StudioIntentReportSummary[]", "next_cursor", "server_time"],
    StudioIntentReportSummary: [
      "intent_id",
      "title",
      "condition",
      "quantity",
      "buyer",
      "reasons[]",
      "reports",
      "state",
      "outcome",
      "first_reported_at",
    ],
    StudioIntent: [
      "id",
      "state",
      "buyer",
      "product:IntentProduct",
      "requirements:Requirement[]",
      "condition",
      "quantity",
      "zones:ZoneRef[]",
      "description",
      "accepts_alternatives",
      "warranty",
      "photos:PrivatePhoto[]",
      "reports:StudioIntentReport[]",
      "offers:StudioIntentOffer[]",
      "threads",
      "reservations",
      "decisions:StudioIntentDecision[]",
      "expires_at",
      "created_at",
      "server_time",
    ],
    IntentProduct: [
      "kind",
      "entry_id",
      "version",
      "title",
      "brand",
      "model",
      "grade",
      "pack:Pack",
      "image:CatalogImage",
      "archived",
    ],
    CatalogImage: ["id", "kind", "alt_text", "sizes:CatalogImageSize[]"],
    CatalogImageSize: ["width", "url"],
    ChoiceRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    NumberRequirement: ["type", "key", "label", "display", "importance", "source", "value", "comparison"],
    BooleanRequirement: ["type", "key", "label", "display", "importance", "source", "value"],
    StudioIntentReport: ["id", "state", "branch:BranchRef", "reason", "note", "received_at"],
    StudioIntentOffer: ["id", "branch:BranchRef", "state", "total_xof"],
    StudioIntentEffect: ["offers_suspended", "threads_read_only", "reservations_kept"],
    StudioIntentDecision: [
      "id",
      "intent_id",
      "outcome",
      "reason",
      "by:Operator",
      "decided_at",
      "reports_decided",
      "applied:StudioIntentEffect",
      "suspended_offers:StudioIntentOffer[]",
    ],
    StudioIntentRemovalPreview: [
      "preview_id",
      "intent_id",
      "buyer",
      "offers:StudioIntentOffer[]",
      "effect:StudioIntentEffect",
      "expires_at",
      "server_time",
    ],
  },
};

const ENTRY = /^([a-z_][a-z0-9_]*)(?::([A-Za-z._]+))?(\[\])?$/u;

function plain(value: unknown): boolean {
  return value === null || typeof value !== "object";
}

/**
 * The value as `audience` may see it as `schema`: only the fields its whitelist names. A schema the
 * audience has no list for throws, so a new answer can't go out unprojected; so does an object or a
 * list where the entry names a plain value, so nothing goes out whole.
 */
export function project(
  audience: Audience,
  schema: string,
  value: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const union = UNIONS[schema];
  if (union !== undefined) {
    const tag = value[union.key];
    const member = typeof tag === "string" && Object.hasOwn(union.members, tag) ? union.members[tag] : undefined;
    if (member === undefined) throw new Error(`projections: ${schema} has no member for its ${union.key} (T9)`);
    return project(audience, member, value);
  }
  const entries = WHITELISTS[audience][schema];
  if (entries === undefined) throw new Error(`projections: ${audience} has no whitelist for ${schema} (T9)`);
  const out: Record<string, unknown> = {};
  for (const entry of entries) {
    const [, field, nested, list] = ENTRY.exec(entry) ?? [];
    if (field === undefined) throw new Error(`projections: ${schema}'s entry ${entry} isn't one (T9)`);
    if (!Object.hasOwn(value, field) || value[field] === undefined) continue;
    const kept = value[field];
    const inside = (item: unknown): unknown => {
      if (nested === undefined) {
        if (!plain(item))
          throw new Error(`projections: ${schema}.${field} holds an object its whitelist doesn't name (T9)`);
        return item;
      }
      if (item === null || typeof item !== "object" || Array.isArray(item)) {
        throw new Error(`projections: ${schema}.${field} isn't an object (T9)`);
      }
      return project(audience, nested, item as Record<string, unknown>);
    };
    if (list !== undefined) {
      if (!Array.isArray(kept)) throw new Error(`projections: ${schema}.${field} isn't a list (T9)`);
      out[field] = kept.map(inside);
    } else {
      if (Array.isArray(kept))
        throw new Error(`projections: ${schema}.${field} holds a list its whitelist doesn't name (T9)`);
      out[field] = kept === null && nested !== undefined ? null : inside(kept);
    }
  }
  return out;
}
