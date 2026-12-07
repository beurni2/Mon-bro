// Founder Studio's first queues (spec §19, §32; ux §27; S01 to S03, S14). Every Studio call needs a
// Studio session, made with the second factor (T21). Consequential changes are previewed first:
// the preview names who is affected and returns a token, and the change applies that preview with
// the operator's reason, or refuses with STATE_CONFLICT when the facts moved since (ux §27).
import Type from "typebox";

import {
  BranchRef,
  count,
  displayText,
  id,
  input,
  instant,
  MerchantRef,
  page,
  phoneSuffix,
  serverTime,
  VariantRef,
  version,
} from "../common.ts";
import { VerificationItem } from "../errors.ts";
import { named, opt, tagged } from "../registry.ts";
import { ProposedVariant, CatalogProposalStatus } from "./catalog.ts";
import { Activity, Branch, CampaignEligibility, VerificationStatus } from "./pro.ts";

const reason = (description = "The operator's reason, kept in the audit trail (spec §19).") =>
  displayText(500, description);
const previewId = () => id("From the preview: the change applies exactly what was previewed.");

export const StudioRole = named(
  "StudioRole",
  "A Studio role (spec §32): admin for configuration, support for case-scoped access, finance for money. Each is granted separately, least privilege first.",
  Type.Enum(["admin", "support", "finance"]),
);

export const StudioQueue = named(
  "StudioQueue",
  "One queue's open cases.",
  Type.Object({
    queue: Type.Enum(["catalog_proposals", "verifications"], {
      description: "The queues that exist so far; later stages add theirs.",
    }),
    open: count("Cases waiting."),
  }),
);

export const StudioOverview = named(
  "StudioOverview",
  "Studio's overview (S01): the operator's roles, the market's shape and the queues. In Stage 0 its counts are zero: \"Aucun dossier à traiter\".",
  Type.Object({
    viewer_roles: Type.Array(StudioRole, { minItems: 1 }),
    localities: Type.Object({ active: count("Open localities."), inactive: count("Listed but not open.") }),
    active_branches: count("Branches in an active zone."),
    queues: Type.Array(StudioQueue),
    server_time: serverTime(),
  }),
);

export const StudioZone = named(
  "StudioZone",
  "A zone as Studio sees it.",
  Type.Object({
    id: id(),
    name: Type.String(),
    active: Type.Boolean(),
    branch_count: count("Branches whose active zone it is."),
  }),
);

export const StudioLocality = named(
  "StudioLocality",
  "A locality and every zone in it, active or not.",
  Type.Object({ id: id(), name: Type.String(), active: Type.Boolean(), zones: Type.Array(StudioZone) }),
);

export const StudioLocalityList = named(
  "StudioLocalityList",
  "The geography as Studio manages it (S01).",
  Type.Object({
    geography_version: version("The geography's version: every change raises it."),
    items: Type.Array(StudioLocality),
  }),
);

export const GeographyAction = named(
  "GeographyAction",
  "A change to the geography (spec §2, §19): open or close a locality, or a zone. A closed zone takes no new activity; existing arrangements keep their snapshots (T17).",
  Type.Enum(["activate_locality", "deactivate_locality", "activate_zone", "archive_zone"]),
);

export const GeographyPreviewRequest = named(
  "GeographyPreviewRequest",
  "Preview a geography change.",
  input({ action: GeographyAction, target_id: id("The locality or zone.") }),
);

export const Impact = named(
  "Impact",
  "Who a change affects, counted when it was previewed.",
  Type.Object({
    branches: count("Branches affected."),
    buyers: count("Buyers whose Mes zones it touches."),
    open_requests: count("Open requests that reach an affected zone (zero until Stage 2)."),
  }),
);

export const GeographyPreview = named(
  "GeographyPreview",
  "What a geography change would do, before it's made (S01).",
  Type.Object({
    preview_id: previewId(),
    action: GeographyAction,
    target_id: id(),
    impact: Impact,
    affected_branches: Type.Array(BranchRef, { description: "The first affected branches, by name." }),
    geography_version: version("The version it was previewed against."),
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const PreviewApplication = named(
  "PreviewApplication",
  "Apply a preview, with the operator's reason.",
  input({ preview_id: previewId(), reason: reason() }),
);

export const GeographyChange = named(
  "GeographyChange",
  "A geography change made: versioned and audited (spec §19).",
  Type.Object({
    id: id(),
    action: GeographyAction,
    target_id: id(),
    reason: Type.String(),
    geography_version: version("The geography's version after it."),
    effective_at: instant("When it took effect."),
  }),
);

export const StudioCatalogProposal = named(
  "StudioCatalogProposal",
  "A proposed product, as Studio reviews it (S02), with the existing variants that may be the same.",
  Type.Object({
    id: id(),
    merchant: MerchantRef,
    branch: BranchRef,
    proposed: ProposedVariant,
    note: opt(Type.String()),
    photo_count: count("Photos attached; they're read in the catalog tools, not here."),
    status: CatalogProposalStatus,
    possible_duplicates: Type.Array(VariantRef),
    created_at: instant("When it was proposed."),
  }),
);

export const StudioCatalogProposalPage = page(
  "StudioCatalogProposalPage",
  "A page of proposals, oldest waiting first.",
  StudioCatalogProposal,
);

export const CatalogAccept = named(
  "CatalogAccept",
  "Make a new variant from the proposal as written.",
  input({ outcome: Type.Literal("accept"), reason: opt(reason()) }),
);
export const CatalogMatch = named(
  "CatalogMatch",
  "The proposal is an existing variant: point it there.",
  input({ outcome: Type.Literal("match"), variant_id: id("The existing variant."), reason: opt(reason()) }),
);
export const CatalogReject = named(
  "CatalogReject",
  "Refuse the proposal, saying why.",
  input({ outcome: Type.Literal("reject"), reason: reason("Why, as the shop will read it.") }),
);

export const CatalogDecision = tagged("CatalogDecision", "Studio's decision on a proposed product (S02).", "outcome", [
  CatalogAccept,
  CatalogMatch,
  CatalogReject,
]);

export const VariantMergePreviewRequest = named(
  "VariantMergePreviewRequest",
  "Preview merging a duplicate variant into another.",
  input({
    source_variant_id: id("The duplicate, which stops taking new activity."),
    target_variant_id: id("The variant it becomes."),
  }),
);

export const VariantMergePreview = named(
  "VariantMergePreview",
  "What a merge would touch (ux §27: preview affected records before merging). Existing agreements keep their snapshots (spec §26).",
  Type.Object({
    preview_id: previewId(),
    source: VariantRef,
    target: VariantRef,
    affected: Type.Object({
      branches: count("Branches that stock the duplicate."),
      stock_lines: count("Stock lines that move to the target."),
    }),
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const VariantMerge = named(
  "VariantMerge",
  "A merge made: the duplicate points at the target, with its history kept (spec §19).",
  Type.Object({
    id: id(),
    source: VariantRef,
    target: VariantRef,
    reason: Type.String(),
    merged_at: instant("When it took effect."),
  }),
);

export const StudioVerificationSummary = named(
  "StudioVerificationSummary",
  "A verification in Studio's queue (S03).",
  Type.Object({
    id: id(),
    merchant: MerchantRef,
    status: VerificationStatus,
    branch_count: count("The merchant's branches."),
    document_count: count("Documents submitted."),
    submitted_at: opt(instant("When it was last submitted.")),
  }),
);

export const StudioVerificationPage = page(
  "StudioVerificationPage",
  "A page of verifications, oldest waiting first.",
  StudioVerificationSummary,
);

export const VerificationDocument = named(
  "VerificationDocument",
  "A submitted document's facts. Its contents are read only through `POST /v1/studio/documents/{document_id}/read-urls`, with a reason (T13, T14).",
  Type.Object({
    id: id(),
    content_type: Type.Enum(["image/jpeg", "image/png", "application/pdf"]),
    byte_size: Type.Integer({ minimum: 1 }),
    uploaded_at: instant("When it was uploaded."),
  }),
);

export const VerificationEvent = named(
  "VerificationEvent",
  "One step of a verification's history: kept whole, restrictions included (ux §27).",
  Type.Object({
    status: VerificationStatus,
    at: instant("When."),
    by: Type.Enum(["merchant", "studio"]),
    reason: opt(Type.String()),
  }),
);

export const StudioVerification = named(
  "StudioVerification",
  "A verification as Studio examines it (S03): the merchant's details, its branches, the documents' facts and the history. The business phone shows its last two digits (T13).",
  Type.Object({
    id: id(),
    status: VerificationStatus,
    merchant: Type.Object({
      id: id(),
      business_name: Type.String(),
      business_phone_suffix: phoneSuffix(),
      category_ids: Type.Array(id()),
      created_at: instant("When it registered."),
    }),
    branches: Type.Array(Branch),
    documents: Type.Array(VerificationDocument),
    note: opt(Type.String({ description: "The merchant's note to the reviewer." })),
    permitted_activities: Type.Array(Activity),
    requested_items: Type.Array(VerificationItem),
    campaign_eligibility: CampaignEligibility,
    history: Type.Array(VerificationEvent),
    version: version(),
  }),
);

export const DocumentReadRequest = named(
  "DocumentReadRequest",
  "Ask to read a document, saying why: the reason is audited (spec §32: restricted evidence download, reasoned audit).",
  input({ reason: reason() }),
);

export const DocumentReadUrl = named(
  "DocumentReadUrl",
  "A short-lived URL to read one document, for this operator only (ADR-010; T14). Never logged, stored or shared.",
  Type.Object({
    url: Type.String({ format: "uri", pattern: "^https://", description: "Works until `expires_at`." }),
    expires_at: instant("When it stops working: minutes, not hours."),
  }),
);

export const VerificationApprove = named(
  "VerificationApprove",
  "Approve, naming the activities it permits.",
  input({
    decision: Type.Literal("approve"),
    permitted_activities: Type.Array(Activity, { minItems: 1, uniqueItems: true }),
    reason: opt(reason()),
  }),
);
export const VerificationRequestInformation = named(
  "VerificationRequestInformation",
  "Ask the merchant for more, naming each item.",
  input({
    decision: Type.Literal("request_information"),
    requested_items: Type.Array(VerificationItem, { minItems: 1, uniqueItems: true }),
    reason: reason("What's needed, as the shop will read it."),
  }),
);
export const VerificationRestrict = named(
  "VerificationRestrict",
  "Restrict to the activities still permitted.",
  input({
    decision: Type.Literal("restrict"),
    permitted_activities: Type.Array(Activity, { uniqueItems: true }),
    reason: reason(),
  }),
);
export const VerificationReject = named(
  "VerificationReject",
  "Reject, saying why.",
  input({ decision: Type.Literal("reject"), reason: reason() }),
);

export const VerificationDecision = tagged(
  "VerificationDecision",
  "Studio's decision on a verification (S03): approve, request information, restrict a stated capability or reject.",
  "decision",
  [VerificationApprove, VerificationRequestInformation, VerificationRestrict, VerificationReject],
);

export const FeatureKey = named(
  "FeatureKey",
  "A switchable feature (spec §2, §19): Trouve-moi ça's requests, Le Prix du Jour, buying plans, Plans d’offre, and paid joins, which stay off everywhere but `dev` until a contracted partner's evidence is in (T44).",
  Type.Enum(["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"]),
);

export const FeatureSwitch = named(
  "FeatureSwitch",
  "A feature's state in one locality (spec §19: by market; by merchant and network later).",
  Type.Object({
    key: FeatureKey,
    locality_id: id(),
    enabled: Type.Boolean(),
    version: version(),
    changed_at: instant("When it last changed."),
  }),
);

export const FeatureSwitchList = named(
  "FeatureSwitchList",
  "Every feature in every locality.",
  Type.Object({ items: Type.Array(FeatureSwitch) }),
);

export const FeatureSwitchPreviewRequest = named(
  "FeatureSwitchPreviewRequest",
  "Preview turning a feature on or off in a locality.",
  input({ key: FeatureKey, locality_id: id(), enabled: Type.Boolean() }),
);

export const FeatureSwitchPreview = named(
  "FeatureSwitchPreview",
  "What the switch would do (S14: show impact before the change).",
  Type.Object({
    preview_id: previewId(),
    key: FeatureKey,
    locality_id: id(),
    enabled: Type.Boolean(),
    impact: Impact,
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const FeatureSwitchChange = named(
  "FeatureSwitchChange",
  "A switch made: versioned, audited, and undone by another change (S14: rollback path). Turning paid joins on outside `dev` is refused with STATE_CONFLICT until the partner's evidence is recorded (T44).",
  Type.Object({
    id: id(),
    key: FeatureKey,
    locality_id: id(),
    enabled: Type.Boolean(),
    reason: Type.String(),
    version: version("The switch's version after it."),
    effective_at: instant("When it took effect."),
  }),
);

export const StudioStaffMember = named(
  "StudioStaffMember",
  "A Studio operator (S14), masked by default (T13).",
  Type.Object({
    user_id: id(),
    display_name: opt(Type.String()),
    phone_suffix: phoneSuffix(),
    roles: Type.Array(StudioRole, { minItems: 1 }),
    second_factor_enrolled: Type.Boolean(),
    last_signed_in_at: opt(instant("Their last Studio sign-in.")),
  }),
);

export const StudioStaffList = named(
  "StudioStaffList",
  "Studio's operators.",
  Type.Object({ items: Type.Array(StudioStaffMember) }),
);
