// Espace Pro: merchants, their branches, staff grants and verification (spec §18, §26, §32; ux §16;
// M01 to M03, M20, M21; T20, T21). The same personal account works in an explicitly labelled
// professional context; the server resolves membership, capability and branch for every action,
// and switching branch on the phone grants nothing (T20).
import Type from "typebox";

import {
  BranchRef,
  displayText,
  id,
  input,
  instant,
  LocalityRef,
  MerchantRef,
  noteText,
  phoneNumber,
  phoneSuffix,
  serverTime,
  version,
  ZoneRef,
} from "../common.ts";
import { VerificationItem } from "../errors.ts";
import { named, opt } from "../registry.ts";
import { BranchPresentation, BranchPresentationSave, ShopDetails } from "./shop-details.ts";

export const StaffRole = named(
  "StaffRole",
  "A role at a merchant (spec §18): the owner manages the merchant, its branches and staff; a manager adjusts stock and publishes offers within scope; a sales clerk answers for an assigned branch; a cashier confirms pickups and counter payments; finance sees authorized settlements.",
  Type.Enum(["owner", "manager", "sales_clerk", "cashier", "finance"]),
);

export const InvitableRole = named(
  "InvitableRole",
  "A role an owner can invite someone to. The owner's own role comes with creating the merchant.",
  Type.Enum(["manager", "sales_clerk", "cashier", "finance"]),
);

export const Capability = named(
  "Capability",
  "Something a grant lets its holder do at a branch, as the server resolves it from the role (spec §18; T20). The app shows only the tasks the current branch permits.",
  Type.Enum([
    "answer_requests",
    "confirm_prices",
    "publish_offers",
    "adjust_stock",
    "confirm_pickups",
    "view_settlements",
    "manage_branches",
    "manage_staff",
  ]),
);

export const Activity = named(
  "Activity",
  "A commercial activity a verification permits (spec §18, §19): answering requests, confirming daily prices, and offering Plans d’offre. Paid campaigns also need `campaign_eligibility`.",
  Type.Enum(["answer_requests", "confirm_daily_prices", "offer_plans"]),
);

export const VerificationStatus = named(
  "VerificationStatus",
  "A merchant's review state (spec §18): draft, submitted, needs information, approved, restricted or rejected.",
  Type.Enum(["draft", "submitted", "needs_information", "approved", "restricted", "rejected"]),
);

export const Verification = named(
  "Verification",
  "The verification the merchant has, as the merchant sees it: its state, what's asked for, and what it permits (spec §18).",
  Type.Object({
    id: id(),
    status: VerificationStatus,
    permitted_activities: Type.Array(Activity, { description: "Empty until approved; a restriction narrows it." }),
    requested_items: Type.Array(VerificationItem, { description: "With needs_information: what Studio asked for." }),
    reason: opt(Type.String({ description: "Studio's reason, with needs_information, restricted or rejected." })),
    submitted_at: opt(instant("When it was last submitted.")),
    decided_at: opt(instant("When Studio last decided.")),
    version: version(),
  }),
);

export const BranchCheckState = named(
  "BranchCheckState",
  "Where an address's own check stands (FQ146): to_send, its owner hasn't sent it yet; submitted, Studio is looking; needs_information, Studio asked for something, and its owner sends it again; approved; rejected, for good: its owner may add the address afresh, which starts another check.",
  Type.Enum(["to_send", "submitted", "needs_information", "approved", "rejected"]),
);

export const CampaignEligibility = named(
  "CampaignEligibility",
  "Whether the merchant can publish Plans d'offre, apart from its verification (spec §18). Other activities don't wait for it. pending: it lacks something; eligible: nothing; suspended: the shop is restricted or suspended, whatever it has; not_started: a server from before plans existed. What it lacks: settlement_identity, a payout account the partner has checked (FQ129); operational_readiness, Mon Bro allowing it this activity; paid_feature, plans open now, which no shop can change. When only paying is closed, a plan can be published and takes nobody meanwhile.",
  Type.Object({
    status: Type.Enum(["not_started", "pending", "eligible", "suspended"]),
    missing: Type.Array(Type.Enum(["settlement_identity", "operational_readiness", "paid_feature"]), {
      description: "What's still missing, while not eligible.",
    }),
  }),
);

const time = (description: string) => Type.String({ pattern: "^(?:[01][0-9]|2[0-3]):[0-5][0-9]$", description });
const openingHoursFields = {
  day: Type.Enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]),
  opens: time('"08:00".'),
  closes: time('"19:00": after `opens`.'),
};
const OPENING_HOURS = "One opening period, in branch time. A day with no period is closed; a day can have two.";

export const OpeningHours = named("OpeningHours", OPENING_HOURS, Type.Object(openingHoursFields));
export const OpeningHoursInput = named("OpeningHoursInput", OPENING_HOURS, input(openingHoursFields));

export const PublicPhoto = named(
  "PublicPhoto",
  "A merchandising photo's public derivative, stripped of its metadata (ADR-010; T14).",
  Type.Object({
    id: id(),
    url: Type.String({ format: "uri", pattern: "^https://", description: "The public derivative." }),
    width: Type.Integer({ minimum: 1 }),
    height: Type.Integer({ minimum: 1 }),
  }),
);

export const Branch = named(
  "Branch",
  "A physical branch: where stock is, where buyers collect, and the name every priced item shows (spec §2, §18). One active zone at a time (T17). What it says of itself (`presentation`; ADR-099) is in `getBranch` and `updateBranch` alone: Studio judges it from a report (`getStudioDetailsReport`).",
  Type.Object({
    id: id(),
    merchant_id: id(),
    name: Type.String({ description: 'Shown with its zone: "Maison Awa · Gounghin".' }),
    locality: LocalityRef,
    zone: ZoneRef,
    address: Type.String({ description: "The physical address, as the shop wrote it." }),
    landmark: opt(Type.String({ description: "A landmark that helps find it." })),
    hours: Type.Array(OpeningHours),
    photos: Type.Array(PublicPhoto, { description: "Empty shows the labelled missing-photo state (FQ19)." }),
    presentation: opt(BranchPresentation),
    check_state: opt(BranchCheckState),
    version: version(),
  }),
);

export const StorefrontPhoto = named(
  "StorefrontPhoto",
  "A shop's photo where buyers see it, on its branch's public storefront or beside its price of a product (`ShopProductDetails.photos`): the public derivatives alone, stripped of their metadata (ADR-010, ADR-104; T14), without the id the shop's own forms use.",
  Type.Object({
    url: Type.String({
      format: "uri",
      pattern: "^https://",
      description:
        "The public derivative: the whole photo, at most 1 200 pixels a side. In the owner's preview, the photo itself, signed for an hour.",
    }),
    small_url: opt(
      Type.String({
        format: "uri",
        pattern: "^https://",
        description:
          "The same photo, whole, at most 640 pixels a side: for a page that shows it before anyone opens it (T52). Its proportions are those of `width` and `height`. Absent until the worker has made it, and in the owner's preview: `url` then.",
      }),
    ),
    width: Type.Integer({ minimum: 1, description: "Of `url`, in pixels." }),
    height: Type.Integer({ minimum: 1, description: "Of `url`, in pixels." }),
  }),
);

export const CategoryRef = named(
  "CategoryRef",
  "A category by its name, beside what it describes.",
  Type.Object({ id: id(), name: Type.String() }),
);

/** What a branch's public page says of it, for guests and for Studio. */
export const branchStanding = () =>
  Type.Enum(["verified", "restricted", "closed"], {
    description:
      "What guests read about the branch (spec §18: publish the specific verification achieved; ux §27, W03: a restricted or closed branch). verified: the merchant's verification is approved, its address and front examined. restricted: approved with some activities restricted. closed: its zone or locality is closed, or the branch or merchant is suspended; an existing link still explains it and offers nothing (spec §21; T16).",
  });

export const PickupMove = named(
  "PickupMove",
  "The branch's address now, when it isn't the one of the place any more (FQ176): whoever collects reads both, this one first. Absent once there's nothing left to collect.",
  Type.Object({ address: Type.String(), landmark: opt(Type.String()) }),
);

export const PickupPlace = named(
  "PickupPlace",
  "Where and when to collect, from the branch's own details: shown before reserving and kept with the reservation (spec §14).",
  Type.Object({
    address: Type.String(),
    landmark: opt(Type.String()),
    hours: Type.Array(OpeningHours),
    moved_to: opt(PickupMove),
  }),
);

export const PublicStorefront = named(
  "PublicStorefront",
  "A branch's storefront as guests see it (W03; spec §18: verified branch information; later stages add its Plans d’offre, fresh prices and verified-purchase reviews). These are the only fields a public page, a share card or the owner's preview of them may carry (T9, T16): never a phone number, a member of staff, a document, Studio's correspondence, or the merchant's or branch's own id. The shop's free text (names, address, landmark, and the note of its `presentation`) refuses phone numbers where it's written (T13).",
  Type.Object({
    public_id: id(
      "The storefront's stable opaque id: its page is `/boutique/<public_id>` from Stage 2 (docs/TECH-DESIGN.md section 7; T16). It names nothing else and grants nothing.",
    ),
    business_name: Type.String({ description: "The merchant's business name." }),
    name: Type.String({ description: 'The branch\'s name, shown with its zone: "Maison Awa · Gounghin".' }),
    locality: LocalityRef,
    zone: ZoneRef,
    address: Type.String({ description: "The physical address, as the shop wrote it." }),
    landmark: opt(Type.String({ description: "A landmark that helps find it." })),
    hours: Type.Array(OpeningHours),
    photos: Type.Array(StorefrontPhoto, { description: "Empty shows the labelled missing-photo state (FQ19)." }),
    presentation: opt(ShopDetails),
    category_ids: Type.Array(id(), {
      description: "The categories the merchant sells, named by `GET /v1/categories`.",
    }),
    categories: opt(
      Type.Array(CategoryRef, {
        description: "The same, by name, in the same order. Always sent; optional until both apps read it.",
      }),
    ),
    standing: branchStanding(),
  }),
);

export const StorefrontPreview = named(
  "StorefrontPreview",
  "What guests see of the branch, for its owner or a manager there (M20 / Aperçu public): the server's own public projection, so the app keeps no whitelist of its own (T9).",
  Type.Object({
    storefront: PublicStorefront,
    published: Type.Boolean({
      description:
        "Whether guests can open it: false until the merchant's verification is approved, and for an address with its own check until that is (spec §18, §32: public active storefronts; FQ146). Until then `storefront` shows it as it will read once approved. A closed branch stays published, with `standing` closed.",
    }),
    server_time: serverTime(),
  }),
);

const branchFields = {
  name: displayText(80, 'The branch\'s name, without its zone: "Maison Awa".'),
  address: displayText(200, "The physical address."),
  landmark: opt(displayText(200, "A landmark that helps find it.")),
  hours: Type.Array(OpeningHoursInput, { maxItems: 14 }),
};

const photoUploads = (description: string) => Type.Array(id(), { maxItems: 6, uniqueItems: true, description });

export const FirstBranch = named(
  "FirstBranch",
  "The merchant's first branch, in an active zone. Its photos are added once the merchant exists (`PATCH /v1/branches/{branch_id}`), since an upload names its merchant.",
  input({ ...branchFields, zone_id: id() }),
);

export const BranchCreate = named(
  "BranchCreate",
  "A new branch, in an active zone.",
  input({
    ...branchFields,
    zone_id: id(),
    photo_upload_ids: opt(
      photoUploads(
        "Ready uploads with purpose `branch_photo`, issued for this merchant. One removed after a day or more unattached (FQ40) answers NOT_FOUND.",
      ),
    ),
  }),
);

export const BranchChange = named(
  "BranchChange",
  "Change a branch's details (M20).",
  input(
    {
      zone_id: opt(
        id(
          "Another active zone, while the address is still to be judged: the shop's file, or the address's own check, is a draft or needs information. Later, STATE_CONFLICT: an address that was sent, or judged, keeps its zone.",
        ),
      ),
      name: opt(branchFields.name),
      address: opt(branchFields.address),
      landmark: opt(displayText(200, "A landmark that helps find it.")),
      hours: opt(branchFields.hours),
      photo_upload_ids: opt(
        photoUploads(
          "Replaces the photos, in order: ready uploads with purpose `branch_photo` issued for this merchant, or this branch's own photos' ids to keep them. Any other id answers NOT_FOUND, as does an upload removed after a day or more unattached (FQ40).",
        ),
      ),
      presentation: opt(BranchPresentationSave),
    },
    { minProperties: 1 },
  ),
);

export const BranchCheck = named(
  "BranchCheck",
  "An address's own check, as its owner reads it (M02, M20; FQ146). A shop's file judges the addresses that were there when it was first sent; one added later has this check, and until it's approved the address gets no request and no question about a price, sends no offer, shows no price and has no public page. Its products, stock, hours, photos and staff can be prepared meanwhile, and a reservation already made there is still collected.",
  Type.Object({
    branch: BranchRef,
    state: BranchCheckState,
    requested_items: Type.Array(VerificationItem, {
      description:
        "With needs_information, what Studio asked for, among branch_address, branch_zone, branch_hours, branch_photo and branch_document.",
    }),
    reason: opt(Type.String({ description: "Studio's reason, with needs_information or rejected." })),
    submitted_at: opt(instant("When it was last sent.")),
    decided_at: opt(instant("When Studio last answered.")),
    version: opt(version("Absent while it's to send.")),
  }),
);

export const Merchant = named(
  "Merchant",
  "A merchant, as its owner sees it (spec §18, §26): its verification's correspondence with Studio is the owner's alone. Staff see the merchant's name and their branches in `GET /v1/me/pro`.",
  Type.Object({
    id: id(),
    business_name: Type.String(),
    business_phone_suffix: phoneSuffix("The business number's last two digits (T13)."),
    category_ids: Type.Array(id(), { description: "The categories it sells." }),
    branches: Type.Array(BranchRef),
    branch_checks: opt(
      Type.Array(BranchCheck, {
        description:
          "The addresses that have a check of their own, by name. The others are judged with the shop's file. Always sent; optional until both apps read it.",
      }),
    ),
    verification: Verification,
    campaign_eligibility: CampaignEligibility,
    version: version(),
    created_at: instant("When it registered."),
  }),
);

export const MerchantCreate = named(
  "MerchantCreate",
  "Register a merchant and its first branch (M01). The caller becomes its owner. The application is saved as a draft until submitted.",
  input({
    business_name: displayText(80, "The business's name."),
    business_phone: phoneNumber("The business's number."),
    category_ids: Type.Array(id(), { minItems: 1, maxItems: 20, uniqueItems: true }),
    first_branch: FirstBranch,
  }),
);

export const MerchantChange = named(
  "MerchantChange",
  "Change the merchant's details.",
  input(
    {
      business_name: opt(displayText(80, "The business's name.")),
      business_phone: opt(phoneNumber("The business's number.")),
      category_ids: opt(Type.Array(id(), { minItems: 1, maxItems: 20, uniqueItems: true })),
    },
    { minProperties: 1 },
  ),
);

export const DocumentKind = named(
  "DocumentKind",
  "What a verification document proves (spec §18): the owner's identity, or a branch's existence at its address.",
  Type.Enum(["identity_document", "branch_document"]),
);

export const SubmittedDocument = named(
  "SubmittedDocument",
  "One document in a submission. A branch document names its branch.",
  input({
    upload_id: id("A ready upload with purpose `verification_document`, issued for this merchant."),
    kind: DocumentKind,
    branch_id: opt(id("With `branch_document`: the branch it's for, one of this merchant's.")),
  }),
);

export const VerificationSubmission = named(
  "VerificationSubmission",
  "Submit the application for review, with the documents asked for (spec §18: identity and branch documents only as required).",
  input({
    documents: Type.Array(SubmittedDocument, { maxItems: 10 }),
    note: opt(noteText(500, "A note for the reviewer.")),
  }),
);

export const BranchCheckSubmission = named(
  "BranchCheckSubmission",
  "Send an address for its own check, with the documents asked for, if any.",
  input({
    document_upload_ids: Type.Array(
      id("A ready upload with purpose `verification_document`, issued for this merchant, never sent before."),
      {
        maxItems: 10,
        uniqueItems: true,
        description: "What proves the shop is at this address. Empty unless Studio asked for a branch_document.",
      },
    ),
    note: opt(noteText(500, "A note for the reviewer.")),
  }),
);

export const StaffGrantStatus = named(
  "StaffGrantStatus",
  "A grant's state. A revoked or expired grant is kept for audit (spec §26).",
  Type.Enum(["invited", "active", "revoked", "expired"]),
);

export const StaffGrant = named(
  "StaffGrant",
  "A person's role at a merchant, scoped to one branch, as the owner sees it (M21). The owner's own grant covers every branch and has no `branch`.",
  Type.Object({
    id: id(),
    merchant_id: id(),
    branch: opt(BranchRef),
    role: StaffRole,
    capabilities: Type.Array(Capability, { description: "What it lets its holder do at that branch, while active." }),
    status: StaffGrantStatus,
    member: Type.Object({
      display_name: opt(
        Type.String({
          description:
            "Only once the person has accepted, and only if they have a name. An invitation's answer is the same whether or not the number has an account (T21).",
        }),
      ),
      phone_suffix: phoneSuffix(),
    }),
    invited_at: instant("When it was created."),
    accepted_at: opt(instant("When the person accepted.")),
    expires_at: opt(instant("When it ends by itself, if it does.")),
    revoked_at: opt(instant("When it was revoked.")),
  }),
);

export const StaffGrantList = named(
  "StaffGrantList",
  "A merchant's grants: active and invited first, then the rest, newest first.",
  Type.Object({ items: Type.Array(StaffGrant) }),
);

export const StaffGrantCreate = named(
  "StaffGrantCreate",
  "Invite someone, by phone number, to a role at one of this merchant's branches (spec §18). They accept from Espace Pro once signed in with that number. A branch of another merchant answers NOT_FOUND.",
  input({
    phone: phoneNumber("The person's number: they sign in with it to accept."),
    role: InvitableRole,
    branch_id: id(),
    expires_at: opt(instant("When the grant ends by itself, if it should.")),
  }),
);

export const BranchAccess = named(
  "BranchAccess",
  "A branch the caller works at, with their roles and effective capabilities there (M03, M21; T20). `check_state`: where the address's own check stands (FQ146); absent for one judged with the shop's file. It tells a refused address from the same one added again.",
  Type.Object({
    branch: BranchRef,
    check_state: opt(BranchCheckState),
    roles: Type.Array(StaffRole, { minItems: 1 }),
    capabilities: Type.Array(Capability),
  }),
);

export const StaffInvitation = named(
  "StaffInvitation",
  "An invitation waiting for the caller.",
  Type.Object({
    grant_id: id(),
    merchant: MerchantRef,
    branch: BranchRef,
    role: InvitableRole,
    capabilities: Type.Array(Capability, {
      description:
        "What the grant would let its holder do at that branch once accepted, resolved by the server as a grant's are (M21's Invitation reçue; T20).",
    }),
    invited_at: instant("When it was sent."),
    expires_at: opt(instant("When the grant would end by itself.")),
  }),
);

export const ProContext = named(
  "ProContext",
  "Everything Espace Pro needs to open: the caller's merchants, the branches they work at with what they may do there, and invitations waiting for them. Empty lists for someone not yet in Espace Pro (M01).",
  Type.Object({
    merchants: Type.Array(MerchantRef, { description: "Merchants where the caller holds an active grant." }),
    branches: Type.Array(BranchAccess),
    invitations: Type.Array(StaffInvitation),
  }),
);
