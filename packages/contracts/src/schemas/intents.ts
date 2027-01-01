// Trouve-moi ça (spec §4, §5; ai §5, §7; cat §8; T8, T26, T64, T65, T66, T72, T73): a buyer's request by
// catalog identity, the shops' leads through the one eligibility predicate, their private offers,
// the request's matches and its threads. The budget is the request owner's alone: it's in `Intent`
// and in no schema a shop reads (T8). A shop sees a request by its reference, never a buyer's name or
// phone (FQ48), and never another shop's offer (T10).
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  cursor,
  displayText,
  id,
  input,
  instant,
  MOST_ZONES,
  noteText,
  serverTime,
  timedPage,
  version,
  ZoneRef,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogImage, CatalogVariantSummary, ItemCondition, Pack } from "./catalog.ts";
import { ShopDetails } from "./shop-details.ts";
import { UploadStatus } from "./uploads.ts";

const ATTRIBUTE_KEY = "^[a-z][a-z0-9_]{0,39}$";

const reference = (description: string) =>
  Type.String({
    pattern: "^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$",
    description: `${description} Drawn once when the request is published, from letters and digits a person can read out (no 0, O, 1 or I), unique among requests. Served on every request. A label only: every operation takes the request's id, so a reference opens nothing (T7), and it names nothing else (FQ48).`,
  });

// What the buyer asks for.

export const IntentCondition = named(
  "IntentCondition",
  "The condition the buyer accepts (spec §4): new, used, or either.",
  Type.Enum(["new", "used", "either"]),
);

export const IntentWarranty = named(
  "IntentWarranty",
  "Whether the buyer needs a warranty (spec §4): required filters offers; preferred is shown; not_needed says nothing.",
  Type.Enum(["required", "preferred", "not_needed"]),
);

export const RequirementImportance = named(
  "RequirementImportance",
  'required: an offer must meet it, and an unknown value never does (cat §8.1); preferred: shown, never a filter. "Je ne sais pas" is no requirement at all, so it\'s never sent (ai §5.2).',
  Type.Enum(["required", "preferred"]),
);

export const RequirementSource = named(
  "RequirementSource",
  "Where a requirement came from (ai §5.1): explicit, the buyer chose it; confirmed, proposed and confirmed by the buyer; default, a default the buyer kept. An unconfirmed proposal is never sent.",
  Type.Enum(["explicit", "confirmed", "default"]),
);

const requirementInputFields = {
  key: Type.String({ pattern: ATTRIBUTE_KEY, description: "A key of the product's category schema." }),
  importance: RequirementImportance,
  source: RequirementSource,
};
export const ChoiceRequirementInput = named(
  "ChoiceRequirementInput",
  "A choice attribute's required or preferred value: one of the schema's choices.",
  input({ type: Type.Literal("choice"), ...requirementInputFields, value: Type.String({ pattern: ATTRIBUTE_KEY }) }),
);
export const NumberRequirementInput = named(
  "NumberRequirementInput",
  "A number attribute's value, in the schema's unit, compared as the schema says (equal, at least or at most).",
  input({ type: Type.Literal("number"), ...requirementInputFields, value: Type.Number() }),
);
export const BooleanRequirementInput = named(
  "BooleanRequirementInput",
  "A yes-or-no attribute's value.",
  input({ type: Type.Literal("boolean"), ...requirementInputFields, value: Type.Boolean() }),
);
export const RequirementInput = tagged(
  "RequirementInput",
  "One requirement on the product's attributes (ai §5.1). Its key and type must be the category schema's: another answers INVALID_REQUEST naming `requirements`.",
  "type",
  [ChoiceRequirementInput, NumberRequirementInput, BooleanRequirementInput],
);

const requirementFields = {
  key: Type.String({ pattern: ATTRIBUTE_KEY }),
  label: Type.String({ description: 'The schema\'s label: "Écran".' }),
  display: Type.String({ description: 'As shown: "43 pouces", "Oui".' }),
  importance: RequirementImportance,
  source: RequirementSource,
};
export const ChoiceRequirement = named(
  "ChoiceRequirement",
  "A choice attribute's required or preferred value.",
  Type.Object({ type: Type.Literal("choice"), ...requirementFields, value: Type.String() }),
);
export const NumberRequirement = named(
  "NumberRequirement",
  "A number attribute's value and how it's compared.",
  Type.Object({
    type: Type.Literal("number"),
    ...requirementFields,
    value: Type.Number(),
    comparison: Type.Enum(["equal", "at_least", "at_most"]),
  }),
);
export const BooleanRequirement = named(
  "BooleanRequirement",
  "A yes-or-no attribute's value.",
  Type.Object({ type: Type.Literal("boolean"), ...requirementFields, value: Type.Boolean() }),
);
export const Requirement = tagged("Requirement", "One requirement, with its label and value as shown.", "type", [
  ChoiceRequirement,
  NumberRequirement,
  BooleanRequirement,
]);

export const IntentProductInput = named(
  "IntentProductInput",
  "The published catalog entry the request names, family or exact variant, with the version the buyer saw (T64). An entry that isn't published answers NOT_FOUND naming `entry_id`; a version no longer current, INVALID_REQUEST naming `version`: read the entry again.",
  input({ entry_id: id(), version: Type.Integer({ minimum: 1 }) }),
);

export const IntentProductKind = named(
  "IntentProductKind",
  "What a request names: a catalog family or an exact variant; or `wanted`, a product the catalog doesn't know, in the buyer's own words (ADR-094).",
  Type.Enum(["family", "variant", "wanted"]),
);

export const IntentProduct = named(
  "IntentProduct",
  "The request's product as snapshotted when it was published or revised (T64, T72): what shops answer, whatever the catalog does later. Of kind `wanted`, it's the buyer's own words as `title` and nothing else: no entry, version, brand, pack or image.",
  Type.Object({
    kind: IntentProductKind,
    entry_id: opt(id("The entry it names: always there but for `wanted`.")),
    version: opt(Type.Integer({ minimum: 1, description: "The catalog version it names, with `entry_id`." })),
    title: Type.String({ description: "The catalog's title, or the buyer's own words." }),
    brand: opt(Type.String()),
    model: opt(Type.String()),
    grade: opt(Type.String()),
    pack: opt(Pack),
    image: opt(CatalogImage),
    archived: Type.Boolean({
      description:
        "The entry was archived since: the request stays open, but no branch is eligible for it any more and its offers have ended; revise it to another product or close it (cat §2.3). false for a variant Studio merged into one still published: the request goes on as that one's (T64).",
    }),
  }),
);

const wantedWords = () =>
  displayText(
    100,
    "The product the buyer wants, in their own words, on one line, when the catalog doesn't know it (ADR-094). Shops read it: the app warns when it looks like contact details (T14).",
  );
const CATEGORY_CHOICE =
  "For a product the catalog knows, its own category or one above it: another answers INVALID_REQUEST naming `category_id`. With `wanted`, any offered category, which the buyer chooses: one that isn't offered answers NOT_FOUND naming it.";

const termFields = {
  product: opt(IntentProductInput),
  wanted: opt(wantedWords()),
  category_id: opt(
    id(
      `The category whose shops may answer when no shop of the zones has the product (ADR-094): the buyer's choice, never made for them. While a shop has the product, it changes nothing. ${CATEGORY_CHOICE}`,
    ),
  ),
  requirements: Type.Array(RequirementInput, {
    maxItems: 40,
    description:
      "The requirements on the product's attributes; a family's required attributes must each be here. None with `wanted`: INVALID_REQUEST naming `requirements`.",
  }),
  condition: IntentCondition,
  quantity: Type.Integer({ minimum: 1, maximum: 1000, description: "How many: 1 unless the buyer says." }),
  extra_zone_ids: opt(
    Type.Array(id(), {
      minItems: 1,
      maxItems: MOST_ZONES,
      uniqueItems: true,
      description:
        'Active zones added to Mes zones for this request only (B07: "Ajouter des zones à cette recherche"; spec §28: extra zones). Mes zones themselves come from the profile.',
    }),
  ),
};

export const IntentPreviewRequest = named(
  "IntentPreviewRequest",
  "A draft's terms, to count the branches eligible for them before publishing (ai §7.3). It names a product or, in `wanted`, the buyer's own words, never both: INVALID_REQUEST naming the one to fix. Nothing is kept.",
  input(termFields),
);

export const CategoryReach = named(
  "CategoryReach",
  "A category whose shops a request may be sent to when no shop has its product (ADR-094), with how many of them there are now in its zones.",
  Type.Object({
    id: id(),
    name: Type.String(),
    eligible_branches: Type.Integer({
      minimum: 1,
      description:
        "The branches of its zones that sell a product of the category now, in a condition the buyer accepts.",
    }),
  }),
);

export const IntentPreview = named(
  "IntentPreview",
  "How many branches the eligibility predicate admits for the draft's terms now (T65): real eligible branches, never stock, prices or quotes, naming none (ai §7.3; T73). For a product, the shops that have it; for the buyer's own words, the shops of the category chosen. Zero is answered as zero: publishing would reach nobody.",
  Type.Object({
    eligible_branches: count("Branches eligible now."),
    category: opt(CategoryReach),
    server_time: serverTime(),
  }),
);

const photoIds = (description: string) =>
  Type.Array(id(), { maxItems: 4, uniqueItems: true, description: `${description} Each must be ready.` });

export const IntentCreate = named(
  "IntentCreate",
  'Publish a request (spec §4; ai §7.3): the product by catalog identity, or the buyer\'s own words with a category (`wanted`; ADR-094), never both nor neither (INVALID_REQUEST naming the one to fix); the requirements, the condition, the quantity, the private budget for that quantity, the zones, the description and photos. One `Idempotency-Key` across every retry of "Publier ma recherche".',
  input({
    ...termFields,
    max_total_xof: amountXof(
      '"Budget total pour cette quantité": private to the buyer; the server compares offers with it and no shop ever reads it (T8).',
      1,
    ),
    description: noteText(
      1000,
      "What the buyer wrote, which shops read (FQ66). The app shows it as shops will, warning when it looks like contact details (T14).",
    ),
    accepts_alternatives: Type.Boolean({
      description: 'Whether a shop may offer another of its registered products, labelled "Alternative" (spec §5).',
    }),
    warranty: IntentWarranty,
    photo_upload_ids: opt(photoIds("The buyer's `request_photo` uploads, which shops read through short-lived URLs.")),
    guidance_id: opt(
      id(
        "The buyer's own Trouve-moi ça session it was prepared in (ai §4.3), which it completes; its transcript stays with the request for the request's life, for its buyer and the server alone (T70). One that isn't the buyer's answers NOT_FOUND naming `guidance_id`; one already expired, discarded, failed or completed is left as it is, since the body states every term and nothing is read from the session (T67).",
      ),
    ),
  }),
);

export const PrivatePhoto = named(
  "PrivatePhoto",
  "A private photograph, through a URL signed for this reader after the authorization check (T14): a request's reference photo, an offer's photo of the actual item, a support case's evidence, or a photo a shop added to a product, reported (`StudioDetailsReport`), for its buyer or for the Studio operator reading it. Never cached, logged or shared; ask again once it expires.",
  Type.Object({
    id: id(),
    url: Type.String({
      format: "uri",
      pattern: "^https://",
      description:
        "The whole photo, at most 4 096 pixels a side: loaded when its reader opens it. Works until `url_expires_at`.",
    }),
    small_url: Type.Optional(
      Type.String({
        format: "uri",
        pattern: "^https://",
        description:
          "The same photo, whole, at most 640 pixels a side, always a JPEG (what was transparent is white): for a page that shows it before anyone opens it (T52). Works until `url_expires_at`. `url` itself for a photo checked before small copies were kept. Always sent; optional until both apps read it.",
      }),
    ),
    url_expires_at: instant(
      "When both URLs stop working: an hour at most. Each answer signs new ones, so a page that already shows the photo goes on with the ones it has until then, in memory only.",
    ),
  }),
);

export const IntentState = named(
  "IntentState",
  "active: open to offers; reserved: the buyer reserved an offer, no new solicitation; closed by the buyer; expired at its expiry (server time, T1); fulfilled once a purchase for it was handed over (spec §4); removed by Mon Bro after a report (spec §19): out of every branch's queue, its offers suspended and its threads read-only, its reservations kept. Its buyer still reads a removed request, told it was removed by Mon Bro with a way to reach support, never the internal reason (FQ74); it can't be edited, renewed, closed or reserved (STATE_CONFLICT).",
  Type.Enum(["active", "reserved", "closed", "expired", "fulfilled", "removed"]),
);

export const IntentCategory = named(
  "IntentCategory",
  "The category whose shops a request reaches (ADR-094), because no shop of its zones had its product when its buyer sent it to them, or because the catalog doesn't know it. It stays with the request while its product does: the category's shops of a zone added later are asked too, and a renewal asks them again. Absent from any other request, which reaches the shops that have the product.",
  Type.Object({ id: id(), name: Type.String() }),
);

export const Intent = named(
  "Intent",
  "A request, for its buyer alone: with its private budget (T8). Its revision changes with every material edit (T26).",
  Type.Object({
    id: id(),
    reference: reference("The request's short reference, the one its shops read (FQ48)."),
    state: IntentState,
    revision: Type.Integer({ minimum: 1, description: "The requirement version offers answer (T26)." }),
    product: IntentProduct,
    category: opt(IntentCategory),
    requirements: Type.Array(Requirement),
    condition: IntentCondition,
    quantity: Type.Integer({ minimum: 1 }),
    max_total_xof: amountXof("The buyer's private budget for the quantity (T8)."),
    zones: Type.Array(ZoneRef, { description: "Mes zones when published, with the zones added." }),
    description: Type.String(),
    accepts_alternatives: Type.Boolean(),
    warranty: IntentWarranty,
    photos: Type.Array(PrivatePhoto),
    eligible_branches: count("Branches eligible for it now (ai §7.3)."),
    offers_received: count('"Offres reçues": the offers the buyer can see now (spec §4).'),
    version: version(),
    expires_at: instant("Seven days after publishing or the last renewal, by the server's clock (spec §4; T1)."),
    created_at: instant("When it was published."),
    updated_at: instant("When it last changed."),
    server_time: serverTime(),
  }),
);

export const OffersNews = named(
  "OffersNews",
  "The offers the buyer can reserve now and hasn't had on their page at this version (B08 / Nouvelle offre).",
  Type.Object({
    count: Type.Integer({ minimum: 1, description: "How many." }),
    revised: count(
      "How many of them the buyer has had in an earlier version: revised since (B09 / Offre modifiée). One that was above the budget until now was never on their page, so it's new (T8).",
    ),
    branch: opt(BranchRef),
  }),
);

export const MessagesNews = named(
  "MessagesNews",
  "The shops' messages the buyer hasn't had on their page (B08 / Nouvelle offre), without those Studio hid.",
  Type.Object({
    count: Type.Integer({ minimum: 1, description: "How many." }),
    branch: opt(BranchRef),
    thread_id: opt(id("Their thread, with its branch, when they are all in one.")),
  }),
);

export const IntentNews = named(
  "IntentNews",
  "What's new on a request since its buyer last had its offers and threads on their page (`markIntentSeen`; spec §3), each part absent when it holds nothing; `branch` is there when one branch sent it all. The buyer's alone: no shop is told what was read.",
  Type.Object({ offers: opt(OffersNews), messages: opt(MessagesNews) }),
);

export const IntentSummary = named(
  "IntentSummary",
  "A request in the buyer's list (B08), without its budget or photos.",
  Type.Object({
    id: id(),
    reference: reference("The request's short reference."),
    state: IntentState,
    title: Type.String({ description: "The product's title." }),
    image: opt(CatalogImage),
    quantity: Type.Integer({ minimum: 1 }),
    offers_received: count("The offers the buyer can see now."),
    news: opt(IntentNews),
    expires_at: instant("When it expires."),
    updated_at: instant("When it last changed."),
  }),
);

export const IntentPage = timedPage(
  "IntentPage",
  "The buyer's requests: active and reserved first, then by last change, then id.",
  IntentSummary,
);

export const SeenOffer = named(
  "SeenOffer",
  "An offer on the buyer's page, at the version shown.",
  input({ offer_id: id(), version: Type.Integer({ minimum: 1, maximum: 2_147_483_647 }) }),
);

export const SeenMark = named(
  "SeenMark",
  "What was on the buyer's page: the offers shown, or the newest of the shop's messages shown in a thread, which marks the thread up to it. At least one of the two.",
  input(
    {
      offers: opt(
        Type.Array(SeenOffer, { minItems: 1, maxItems: 100, description: "The offers shown: at most a page of them." }),
      ),
      message_id: opt(id("The newest of the shop's messages shown in a thread. One of the buyer's own marks nothing.")),
    },
    { minProperties: 1 },
  ),
);

export const SeenMarked = named(
  "SeenMarked",
  "Marked: what's still new on the request, read once the marks are kept. A repeat under the same key marks nothing again, and reads it anew.",
  Type.Object({ news: opt(IntentNews), server_time: serverTime() }),
);

export const IntentChange = named(
  "IntentChange",
  "Edit a request (spec §4, §28), with `If-Match`. A material edit makes a new revision, and earlier offers wait for their shop's reconfirmation (T26): the product or the buyer's words, the requirements, the condition or the quantity (spec §4), the warranty or whether alternatives are welcome, since both decide which offers comply, and the category whose shops it reaches. The description and photos aren't material: shops read the current ones. Zones are only added. Lowering the budget recomputes the buyer's matches and tells no shop (T8). `product` puts a catalog product in place of the buyer's own words, and `wanted` the other way round: each then needs what a publication does (ADR-094).",
  input(
    {
      product: opt(IntentProductInput),
      wanted: opt(wantedWords()),
      category_id: opt(
        id(
          `The category whose shops may answer when no shop has the product (ADR-094). A request that reaches a category's shops keeps it until its product changes, or another is given here. ${CATEGORY_CHOICE}`,
        ),
      ),
      requirements: opt(termFields.requirements),
      condition: opt(IntentCondition),
      quantity: opt(termFields.quantity),
      extra_zone_ids: opt(termFields.extra_zone_ids),
      max_total_xof: opt(amountXof("The new private budget.", 1)),
      description: opt(noteText(1000, "The new description.")),
      accepts_alternatives: opt(Type.Boolean()),
      warranty: opt(IntentWarranty),
      photo_upload_ids: opt(photoIds("The photos it shows from now: the list replaces the old one.")),
    },
    { minProperties: 1 },
  ),
);

export const IntentRevision = named(
  "IntentRevision",
  "An edit made (spec §28): the request now, whether it made a new revision, the offers that wait for reconfirmation, and those withdrawn because the new terms no longer take them from their registration (FQ69, FQ83).",
  Type.Object({
    intent: Intent,
    material: Type.Boolean({ description: "A new revision: earlier offers need their shop's reconfirmation." }),
    reconfirm_offer_ids: Type.Array(id(), {
      description:
        'Offers the buyer can see, shown "À reconfirmer" until their shop answers (T26). An offer above the budget is never named (T8).',
    }),
    withdrawn_offer_ids: Type.Array(id(), {
      description:
        'Offers the buyer could see, now "Cette offre n’est plus disponible pour ta recherche modifiée." (FQ69, FQ83): withdrawn by the edit alone, never one its shop withdrew or paused meanwhile. An offer above the budget is never named (T8).',
    }),
    server_time: serverTime(),
  }),
);

// A shop's side: leads.

export const LeadState = named(
  "LeadState",
  "open: the branch may answer; paused: no new offer for now; ended: no longer open to this branch, for a reason it isn't told (a close, an expiry, a purchase elsewhere or eligibility lost read alike: FQ69).",
  Type.Enum(["open", "paused", "ended"]),
);

export const LeadMatch = named(
  "LeadMatch",
  "One of the branch's own registrations the request matches (ai §7.2), which an offer comes from.",
  Type.Object({
    registration_id: id(),
    variant: CatalogVariantSummary,
    condition: ItemCondition,
    alternative: Type.Boolean({
      description: 'Not the product asked for, but another the buyer accepts: labelled "Alternative" (spec §5).',
    }),
  }),
);

export const BranchOfferState = named(
  "BranchOfferState",
  "What the branch knows of its offer: sent; to_reconfirm after the request's revision (T26); withdrawn by the branch, or while its registration is paused, removed, not available or short of the quantity's free stock (it stands again once the registration does); expired at its validity; declined by the buyer (T27); ended with the lead, or once the request's current revision no longer takes it from its registration (the branch answers again from another registration that matches), for a reason it isn't told (FQ69, FQ83); reserved by the buyer, and still so once handed over at the counter, until the buyer opens the request again for another unit: while the request is open again to this branch, it reads as every earlier offer does (spec §4), and a branch that no longer answers it isn't told that it opened again (T65). Whether the buyer sees it is never said: an offer above the budget reads exactly like any other, and is never declined (T8).",
  Type.Enum(["sent", "to_reconfirm", "withdrawn", "expired", "declined", "ended", "reserved"]),
);

export const LeadOfferSummary = named(
  "LeadOfferSummary",
  "One of the branch's own offers on the lead.",
  Type.Object({ id: id(), version: version(), state: BranchOfferState }),
);

const leadFields = {
  id: id("The request's id, which the branch's operations take."),
  reference: reference("The request's short reference, which the branch's staff read and say (FQ48)."),
  branch: BranchRef,
  state: LeadState,
  quantity: Type.Integer({ minimum: 1 }),
  condition: IntentCondition,
  zone: ZoneRef,
  category: opt(IntentCategory),
  wants_cheaper: opt(
    Type.Boolean({
      description:
        "Shops of the request's zones listed this product in Le Prix du Jour when it was asked for, every one above what this buyer would pay (ADR-094): the only thing a shop ever reads of that amount (T8), the same for each. It's worked out when the product, its requirements, the condition or the quantity are first asked for, and no later price, budget or added zone changes it. false otherwise, which says nothing of the amount: no price was listed, one was within it, or the request is for a used product or in the buyer's own words. Always sent; optional until both apps read it.",
    }),
  ),
  expires_at: instant(
    "When it leaves the branch's queue. Kept as it was when the lead ended for the branch, so a later renewal shows nowhere it doesn't reach.",
  ),
  received_at: instant("When the branch first became eligible for it."),
};

export const LeadSummary = named(
  "LeadSummary",
  "A request in a branch's Demandes (M05): the product, its requirements, the branch's registrations it matched and its own offer's state; no budget, buyer name or phone (T8; FQ48).",
  Type.Object({
    ...leadFields,
    title: Type.String({
      description: "The product's title, or the buyer's own words for one the catalog doesn't know.",
    }),
    image: opt(CatalogImage),
    requirements: Type.Array(Requirement),
    matches: Type.Array(LeadMatch, {
      description:
        "Of a request that reached the shops of a category (`category`), the first five at most: what the branch already offered, then the product asked for, then by title; none for a shop of that category that has another product alone, when the buyer accepts no other.",
    }),
    offer_state: opt(BranchOfferState),
  }),
);

export const LeadPage = timedPage(
  "LeadPage",
  "A branch's leads: open first, then the newest received, then id.",
  LeadSummary,
);

export const Lead = named(
  "Lead",
  "A request as an eligible branch's staff read it (spec §5; ai §7.2): the product, requirements, condition, quantity, the branch's zone among the request's, the description and photos, the branch's matching registrations and its own offers. Never the budget, a buyer's name or phone, the other zones or another shop's offer (T8, T10; FQ48).",
  Type.Object({
    ...leadFields,
    revision: Type.Integer({
      minimum: 1,
      description:
        "The revision the branch may read and an offer answers: the current one while the predicate admits the branch, else the one its offer answered (T65).",
    }),
    product: IntentProduct,
    requirements: Type.Array(Requirement),
    description: Type.String(),
    accepts_alternatives: Type.Boolean(),
    warranty: IntentWarranty,
    photos: Type.Array(PrivatePhoto),
    matches: Type.Array(LeadMatch, {
      description:
        "The branch's registrations an offer may come from. Of a request that reached the shops of a category (`category`), the first fifty at most: what the branch already offered, then the product asked for, then by title. Any other active and available one of that category, in a condition the buyer accepts, may be offered too, by its id, when the request is in the buyer's own words or welcomes alternatives. None on an open lead: the branch sells the category, not the product, and answers once it has added it to its own (cat §7).",
    }),
    offers: Type.Array(LeadOfferSummary),
    thread_id: opt(id("The branch's thread with the buyer, once open.")),
    server_time: serverTime(),
  }),
);

export const ReportReason = named(
  "ReportReason",
  "Why it's reported (spec §19): a prohibited item; contact details in it; abusive; spam; another reason, said in the note.",
  Type.Enum(["prohibited", "contact_details", "abusive", "spam", "other"]),
);

export const ReportCreate = named(
  "ReportCreate",
  "Report something to Studio, with a reason.",
  input({ reason: ReportReason, note: opt(noteText(500, "What the reporter adds.")) }),
);

export const IntentReportReason = named(
  "IntentReportReason",
  "Why a shop reports a request (spec §19; cat §13.3): ReportReason's five, for Studio's moderation; or `not_relevant`, the request isn't for this shop, which is counted in S13's measures and never enters S05's queue (FQ102).",
  Type.Enum(["prohibited", "contact_details", "abusive", "spam", "other", "not_relevant"]),
);

export const IntentReportCreate = named(
  "IntentReportCreate",
  "Report a request, with a reason. `not_relevant` takes no note: one with it answers INVALID_REQUEST naming `note`.",
  input({ reason: IntentReportReason, note: opt(noteText(500, "What the reporter adds.")) }),
);

export const ReportReceipt = named(
  "ReportReceipt",
  "A report received: the same answer whatever Studio decides later.",
  Type.Object({ id: id(), received_at: instant("When it was received.") }),
);

// Offers.

export const OfferFee = named(
  "OfferFee",
  "A mandatory charge on top of the price (spec §5), in the comparable total.",
  Type.Object({
    label: Type.String({ description: '"Livraison", "Installation".' }),
    amount_xof: amountXof("The fee."),
  }),
);
export const OfferFeeInput = named(
  "OfferFeeInput",
  "A mandatory charge on top of the price.",
  input({ label: displayText(60, '"Installation".'), amount_xof: amountXof("The fee.", 1) }),
);

const offerTermFields = {
  intent_revision: Type.Integer({
    minimum: 1,
    description: "The request's revision answered; an older one answers OFFER_STALE (T26).",
  }),
  quantity: Type.Integer({
    minimum: 1,
    maximum: 1000,
    description:
      "The quantity offered, as spec §28 lists it: the revision's quantity, which every offer is for (spec §5: a comparable total for the requested quantity). Another answers INVALID_REQUEST naming `quantity`.",
  }),
  unit_price_xof: amountXof(
    "The price of one unit. Its total, the price times the quantity plus the fees, may not pass 1 000 000 000: a larger one answers INVALID_REQUEST naming `unit_price_xof`.",
    1,
  ),
  fees: Type.Array(OfferFeeInput, { maxItems: 5 }),
  valid_until: instant("When the offer lapses: at most the request's expiry."),
  warranty_months: Type.Integer({
    minimum: 0,
    maximum: 60,
    description: "0 for no warranty, which a request requiring one refuses: INVALID_REQUEST naming `warranty_months`.",
  }),
  note: opt(noteText(500, "What the shop adds: the item's state, what's included.")),
  photo_upload_ids: opt(
    Type.Array(id(), {
      maxItems: 6,
      uniqueItems: true,
      description:
        "The shop's `offer_photo` uploads of the actual item (T71), read by the buyer and Studio alone through short-lived URLs; each must be ready.",
    }),
  ),
};

export const OfferCreate = named(
  "OfferCreate",
  "Answer a lead from one of the branch's matching registrations (spec §5; cat §7): its stock, price, fees, validity, warranty and photos of the actual item.",
  input({
    branch_id: id(),
    registration_id: id(
      "One of the lead's `matches`, or one its description allows: another, or an alternative the request doesn't welcome, answers INVALID_REQUEST naming it.",
    ),
    ...offerTermFields,
  }),
);

export const OfferRevise = named(
  "OfferRevise",
  "A new version of the offer, restating every term but its registration: a reconfirmation answers the request's current revision. The buyer accepts it afresh before reserving (spec §5; T27).",
  input(offerTermFields),
);

export const OfferProduct = named(
  "OfferProduct",
  "What the offer sells, as snapshotted with it (T72): the registered variant at its catalog version, in a condition.",
  Type.Object({
    variant: CatalogVariantSummary,
    catalog_version: Type.Integer({ minimum: 1 }),
    condition: ItemCondition,
    alternative: Type.Boolean({
      description:
        'Labelled "Alternative" (spec §5): as this version answered the request. A later version says it afresh, since a revision may change it (FQ83).',
    }),
  }),
);

const offerFields = {
  id: id(),
  version: version(
    "The offer's version: only a revision makes a new one, and `If-Match` sends the version its sender saw.",
  ),
  intent_id: id(),
  intent_revision: Type.Integer({ minimum: 1 }),
  branch: BranchRef,
  product: OfferProduct,
  quantity: Type.Integer({
    minimum: 1,
    description: "The quantity the revision asks for: every offer is for it (spec §5).",
  }),
  unit_price_xof: amountXof("One unit's price."),
  fees: Type.Array(OfferFee),
  total_xof: amountXof(
    "The comparable total for the requested quantity: the price times the quantity, plus the fees (spec §5), computed by the server.",
  ),
  valid_until: instant("When it lapses."),
  warranty_months: Type.Integer({ minimum: 0 }),
  note: opt(Type.String()),
  details: opt(ShopDetails),
  thread_id: opt(id("The thread between the buyer and this branch, once open.")),
  server_time: serverTime(),
};

export const BuyerOfferState = named(
  "BuyerOfferState",
  "active: comparable, and reservable unless another offer on its request is reserved (STATE_CONFLICT until that reservation is cancelled or lapses; spec §4); to_reconfirm: waiting for the shop after the buyer's revision (T26); withdrawn by its shop, for a revision that no longer takes it from its registration (FQ69, FQ83), or while its registration is paused, removed, not available or short of the quantity's free stock (cat §5.3; spec §5); expired; declined by the buyer; reserved, and still so once handed over at the counter, until the buyer opens the request again for another unit, when it reads as every earlier offer does (spec §4; T26); suspended with its request's removal by Mon Bro (spec §19; FQ74). Only active may be reservable; the others stay readable with their action disabled (T27).",
  Type.Enum(["active", "to_reconfirm", "withdrawn", "expired", "declined", "reserved", "suspended"]),
);

export const OfferVersion = named(
  "OfferVersion",
  "An offer's version before its current one, its terms then (T27): for the buyer's \"Comparer les changements\" (B09 / Offre modifiée), left out while its total is above the request's budget now, as an offer above it is (T8); for its branch (M06 / Révision acceptée), there from version 2 on, so its absence tells a shop nothing of what the buyer sees.",
  Type.Object({
    version: Type.Integer({ minimum: 1 }),
    product: OfferProduct,
    quantity: opt(
      Type.Integer({
        minimum: 1,
        description:
          "The quantity it was for, which a revision of the request may have changed since (T26): every answer made since it was added carries it (a decline's replay answers as first made); optional so that clients typed before it still read the contract.",
      }),
    ),
    unit_price_xof: amountXof("One unit's price."),
    fees: Type.Array(OfferFee),
    total_xof: amountXof("The comparable total then."),
    valid_until: instant("When it would have lapsed."),
    warranty_months: Type.Integer({ minimum: 0 }),
    note: opt(Type.String()),
  }),
);

export const BuyerOffer = named(
  "BuyerOffer",
  "A private offer, for the request's buyer (spec §5): every card the same fields in the same order (T73), with the branch named on it. `details` are the shop's own on the product, as they were when this version was sent (T72; ADR-092), unless Studio took them off since. Reserving names the version reviewed, so a newer one needs the buyer's fresh acceptance (T27).",
  Type.Object({
    ...offerFields,
    photos: Type.Array(PrivatePhoto, {
      description:
        "The actual item, read by the buyer and Studio alone (T71), apart from the catalog's official image, which never stands for it.",
    }),
    state: BuyerOfferState,
    storefront_id: opt(id("The branch's public storefront, for B31, once published.")),
    received_at: instant(
      "When its shop first sent it: the default order (FQ61). An offer first sent above the budget keeps this time, though the buyer could read it only later (T8).",
    ),
    revised_at: opt(
      instant(
        "When its shop last revised it: the `recent` sort's time, with `received_at` before any. Not by itself a change the buyer saw: B09's Offre modifiée compares only with `previous`, which a version above the budget leaves out (T8).",
      ),
    ),
    previous: opt(OfferVersion),
  }),
);

export const BranchOffer = named(
  "BranchOffer",
  "The branch's own offer, for its staff: never whether the buyer sees it, so an offer above the budget gets the same answer as any other (T8). `details` are those its buyer reads with it (ADR-092).",
  Type.Object({
    ...offerFields,
    photo_ids: Type.Array(id(), {
      description:
        "The uploads the branch attached, without a read URL: an offer's actual-item photos are read by the buyer and Studio alone (T71).",
    }),
    state: BranchOfferState,
    sent_at: instant("When this version was sent."),
    accepted_at: opt(
      instant(
        "When the buyer accepted this version, by reserving it (T27; M06 / Révision acceptée): there while the offer reads reserved, and only then.",
      ),
    ),
    previous: opt(OfferVersion),
  }),
);

export const BranchOfferSummary = named(
  "BranchOfferSummary",
  "One of the branch's offers in its list (Espace Pro's Offres).",
  Type.Object({
    id: id(),
    version: version(),
    intent_id: id("The request's id, which the lead's operations take."),
    intent_revision: Type.Integer({ minimum: 1 }),
    branch: BranchRef,
    product: OfferProduct,
    quantity: Type.Integer({ minimum: 1 }),
    total_xof: amountXof("The comparable total."),
    valid_until: instant("When it lapses."),
    state: BranchOfferState,
    sent_at: instant("When this version was sent."),
  }),
);

export const BranchOfferPage = timedPage(
  "BranchOfferPage",
  "The branch's offers: the newest sent first, then id.",
  BranchOfferSummary,
);

export const IntentMatchPage = named(
  "IntentMatchPage",
  "The request's private offers alone (FQ51; T66), in the order asked, then id: a page.",
  Type.Object({
    items: Type.Array(BuyerOffer),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

// Threads.

export const ThreadState = named(
  "ThreadState",
  "open; read_only once the request ended for this branch, or Studio removed the request (spec §19).",
  Type.Enum(["open", "read_only"]),
);

export const Thread = named(
  "Thread",
  "The conversation between a request's buyer and one branch's staff (spec §5): no one else reads it.",
  Type.Object({
    id: id(),
    intent_id: id(),
    branch: BranchRef,
    state: ThreadState,
    last_message_at: opt(instant("When the last message was sent.")),
    created_at: instant("When it opened."),
  }),
);

export const ThreadList = named(
  "ThreadList",
  "A request's threads, for its buyer: the newest message first.",
  Type.Object({ items: Type.Array(Thread) }),
);

export const ThreadMessage = named(
  "ThreadMessage",
  "One message, by the buyer or by the branch: a buyer's name or phone and a staff member's name never show (FQ48). A message Studio hid after a report reads `hidden` with an empty body; it stays recorded (spec §19).",
  Type.Object({
    id: id(),
    author: Type.Enum(["buyer", "branch"]),
    body: Type.String({ description: "Empty once Studio hid it." }),
    hidden: Type.Boolean({ description: "Studio hid it after a report (spec §19)." }),
    sent_at: instant("When the server received it."),
  }),
);

export const ThreadMessagePage = named(
  "ThreadMessagePage",
  "A thread's messages, the newest first, then id; each next page goes further back.",
  Type.Object({
    thread: Thread,
    items: Type.Array(ThreadMessage),
    next_cursor: opt(cursor("The cursor of the older messages; absent once the first is in.")),
    server_time: serverTime(),
  }),
);

export const ThreadMessageCreate = named(
  "ThreadMessageCreate",
  "A message.",
  input({
    body: noteText(1000, "The message."),
    branch_id: opt(
      id(
        "Staff name the thread's branch (T20) and write as it; the buyer leaves it out. Another branch answers NOT_FOUND.",
      ),
    ),
  }),
);

export const ThreadReportCreate = named(
  "ThreadReportCreate",
  "Report a message to Studio, with a reason.",
  input({
    reason: ReportReason,
    note: opt(noteText(500, "What the reporter adds.")),
    branch_id: opt(id("Staff name the thread's branch (T20); the buyer leaves it out.")),
  }),
);

export const LeadThreadOpen = named(
  "LeadThreadOpen",
  "Open the branch's thread with the buyer on a lead.",
  input({ branch_id: id() }),
);

// The buyer's own uploads.

export const BuyerUploadPurpose = named(
  "BuyerUploadPurpose",
  "What a buyer's upload is for: a request's reference photo, or a support case's evidence (Stage 2's support). Both stay private (T14).",
  Type.Enum(["request_photo", "case_evidence"]),
);

export const BuyerUploadCreate = named(
  "BuyerUploadCreate",
  "Ask for a signed upload URL for one of the buyer's own photos. The worker re-encodes it and strips its metadata and location before anyone else reads it (spec §4; T14).",
  input({
    purpose: BuyerUploadPurpose,
    content_type: Type.Enum(["image/jpeg", "image/png"]),
    byte_size: Type.Integer({ minimum: 1, maximum: 10_000_000, description: "The file's exact size: at most 10 MB." }),
  }),
);

export const BuyerUpload = named(
  "BuyerUpload",
  "A buyer's upload's state, for its uploader. It never carries a read URL (T14).",
  Type.Object({
    id: id(),
    purpose: BuyerUploadPurpose,
    content_type: Type.Enum(["image/jpeg", "image/png"]),
    status: UploadStatus,
    rejection: opt(Type.Enum(["type", "size", "unreadable"], { description: "With rejected: why." })),
    created_at: instant("When the URL was issued."),
    ready_at: opt(instant("When it became ready.")),
  }),
);
