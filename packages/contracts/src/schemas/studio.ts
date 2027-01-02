// Founder Studio's first queues (spec §19, §32; ux §27; S01 to S03, S14). Every Studio call needs a
// Studio session, made with the second factor (T21), and the Studio role each operation names.
// Consequential changes are previewed first: the preview names who is affected and returns an id
// that belongs to the operator who made it; the change applies that preview with the operator's
// reason, takes effect then, and refuses with PREVIEW_STALE when the facts moved since (ux §27).
import Type from "typebox";

import {
  BranchRef,
  count,
  displayText,
  noteText,
  id,
  input,
  instant,
  LocalityRef,
  MerchantRef,
  page,
  phoneSuffix,
  serverTime,
  timedPage,
  totalXof,
  VariantRef,
  version,
  ZoneRef,
} from "../common.ts";
import { VerificationItem } from "../errors.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogProposalRegistration, CatalogProposalStatus, ItemCondition, ProposedVariant } from "./catalog.ts";
import {
  Activity,
  Branch,
  BranchCheckState,
  branchStanding,
  CampaignEligibility,
  Capability,
  DocumentKind,
  InvitableRole,
  PublicPhoto,
  VerificationStatus,
} from "./pro.ts";
import { DailyPackUse } from "./prices.ts";
import { UploadContentType } from "./uploads.ts";

const reason = (description = "The operator's reason, kept in the audit trail (spec §19).") =>
  noteText(500, description);
const ownerName = (more = "") =>
  displayText(
    120,
    `The owner's name, as their identity document gives it: the partner checks the payout account against it.${more}`,
  );
const previewId = () =>
  id(
    "From the preview, by the operator who made it: the change applies exactly what was previewed. Another operator's preview answers NOT_FOUND.",
  );

export const Operator = named(
  "Operator",
  "The Studio operator who made a change, for the audit trail.",
  Type.Object({ user_id: id(), display_name: opt(Type.String()) }),
);

export const StudioRole = named(
  "StudioRole",
  "A Studio role (spec §32): admin for configuration, support for case-scoped access, finance for money. Each is granted separately, least privilege first.",
  Type.Enum(["admin", "support", "finance"]),
);

export const StudioQueue = named(
  "StudioQueue",
  "One queue's open cases.",
  Type.Object({
    queue: Type.Enum(
      [
        "catalog_proposals",
        "verifications",
        "branch_checks",
        "support_cases",
        "intent_reports",
        "review_reports",
        "message_reports",
      ],
      {
        description:
          "The queues that exist so far; later stages add theirs. `catalog_proposals` counts the missing products waiting for Studio, shops' proposals and, from slice 2d, buyers' suggestions; `verifications`, the shops' files sent and waiting for Studio's answer; `branch_checks`, the addresses added since that were sent and wait for theirs (FQ146); `support_cases`, the cases not resolved (S04); `intent_reports`, `review_reports` and `message_reports`, the reported requests (S05), reviews and thread messages not yet decided.",
      },
    ),
    open: count("Cases waiting."),
  }),
);

export const AiThreshold = named(
  "AiThreshold",
  "A share of the month's AI spending limit that raises an alert in Studio (ai §15.3; FQ63, FQ98): 50, 80 and 100 %.",
  Type.Enum([50, 80, 100]),
);

export const StudioAiSpendingLine = named(
  "StudioAiSpendingLine",
  "S01's line once the month's AI spending crossed a threshold (ai §15.3; FQ98: the alerts reach the founder in Studio alone), leading to S14's spending (getStudioAiBudget). Not a queue.",
  Type.Object({
    month: Type.String({ pattern: "^[0-9]{4}-(?:0[1-9]|1[0-2])$", description: 'In UTC: "2026-12".' }),
    threshold: AiThreshold,
    stopped: Type.Boolean({ description: "Inference stopped for the rest of the month (at 100 %)." }),
  }),
);

export const StudioFinanceWork = named(
  "StudioFinanceWork",
  "À traiter's « Finances » (S01; spec §19, §33): what waits for someone with the finance or administration role.",
  Type.Object({
    payments_to_check: count("The payments `listStudioPaymentsToCheck` says wait for an operator (S09)."),
    refunds_to_check: count("The refunds with a `trouble`: `listStudioRefunds` with `to_check=true` (S10)."),
    payouts_to_send: count("The payouts `preparing`: `listStudioPayouts` with that state (S11)."),
    payouts_to_check: count("The payouts `to_verify`: each one's `trouble` says why (S11)."),
    differences_to_examine: count(
      "The differences not settled: `listStudioDifferences` with `open` and `correction_proposed` (S12).",
    ),
    money_cases: opt(
      count(
        "The cases finance reads (S07) that wait for someone at Mon Bro: about money, not resolved or with an appeal that waits. For whoever reads no other: absent for an administrator, whose `support_cases` counts them.",
      ),
    ),
    to_cover_xof: opt(
      totalXof(
        "What Mon Bro has to put at the partner now, for the fees and the losses it bears (S12; FQ149). Absent when that's nothing.",
      ),
    ),
    simulated: Type.Boolean({
      description: "The simulated partner's money: shown with « Simulation — aucun argent réel » (T44; ADR-009).",
    }),
  }),
);

export const LateWork = named(
  "LateWork",
  "One kind of work that Mon Bro should have done by itself and hasn't (spec §33): how much of it waits, and since when.",
  Type.Object({
    work: Type.Enum(
      [
        "photos",
        "search",
        "alerts",
        "price_checks",
        "reservations",
        "payments",
        "refunds",
        "payouts",
        "statements",
        "plans",
        "cleanup",
      ],
      {
        description:
          "`photos`, photos and documents sent, to check or to show; `search`, the catalog's search by meaning; `alerts`, the buyers' price alerts; `price_checks`, the week's prices to check; `reservations`, those nobody collected, whose units go back on sale; `payments`, what the partner says of a payment; `refunds`, money to give back; `payouts`, what's paid to shops; `statements`, the partner's daily statements; `plans`, the close of a plan and what follows it for its buyers; `cleanup`, what Mon Bro must delete.",
      },
    ),
    waiting: count("How many of them wait."),
    since: instant("Since when the oldest one has been due, or has failed."),
  }),
);

export const StudioServiceHealth = named(
  "StudioServiceHealth",
  "What Mon Bro does by itself and hasn't done, half an hour after it was due, began to fail or first met the partner's silence, the oldest first; empty when all goes on. Never a name, an id or an error's words (T13). Mon Bro tries each again by itself.",
  Type.Object({ late: Type.Array(LateWork), server_time: serverTime() }),
);

export const StudioOverview = named(
  "StudioOverview",
  "Studio's overview (S01): the operator's own name and roles, the market's shape and the queues their roles may list. In Stage 0 its counts are zero: \"Aucun dossier à traiter\". From Stage 2A, `ai_spending` once the month's AI spending crossed a threshold, for admin and finance (FQ98). From Stage 4, `finance`, for them alone.",
  Type.Object({
    viewer_display_name: opt(
      Type.String({ description: "The signed-in operator's own name. Absent while the account has none." }),
    ),
    viewer_roles: Type.Array(StudioRole, { minItems: 1 }),
    localities: Type.Object({ active: count("Open localities."), inactive: count("Listed but not open.") }),
    active_branches: count("Branches in an active zone of an active locality."),
    queues: Type.Array(StudioQueue, {
      description:
        "Only the queues whose list one of the operator's roles may read (each list operation's `studioRoles`): another's count is left out, never given as 0. Empty for finance alone.",
    }),
    environment: Type.Enum(["dev", "prod"], {
      description:
        "The API's environment (ADR-004). On `dev`, paid joins run only against the simulated partner (T44), and Studio says so.",
    }),
    details_reports: opt(
      count(
        "Reports of a shop's own details, on a product or on itself, still to decide (`listStudioDetailsReports`; ADR-092), for whom `queues` are.",
      ),
    ),
    buying_plan_reports: opt(
      count(
        "Reported Plans d'achat still to decide (`listStudioBuyingPlanReports`), for whoever reads that list. Optional until Studio reads it.",
      ),
    ),
    price_drops: opt(
      count(
        "Prices cut by more than half that nobody has shown to their shop's followers yet (`listStudioPriceDrops`; ADR-099), for whoever reads that list.",
      ),
    ),
    ai_spending: opt(StudioAiSpendingLine),
    finance: opt(StudioFinanceWork),
    late_since: opt(
      instant(
        "Since when something Mon Bro does by itself has been late (`getStudioServiceHealth`), for administrators alone. Absent while nothing is.",
      ),
    ),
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
    open_requests: count(
      "Open requests that reach an affected zone, shown for the operator: requests expire and close on their own, so a different count when the change is applied doesn't make the preview stale.",
    ),
    open_buying_plans: opt(
      count(
        "Open Plans d'achat with a zone it affects, for the operator to see, like the requests. A zone that closes leaves their pages and counts nobody until it opens again (FQ183); with Plans d'achat off, they stay readable and take nobody. 0 for another feature's switch. Optional until Studio reads it.",
      ),
    ),
  }),
);

export const GeographyPreview = named(
  "GeographyPreview",
  "What a geography change would do, before it's made (S01). It takes effect when applied.",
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
    by: Operator,
    geography_version: version("The geography's version after it."),
    effective_at: instant("When it took effect."),
  }),
);

export const GeographyChangePage = page(
  "GeographyChangePage",
  "The geography's change history, newest first (S01, S14: audit trail and rollback path).",
  GeographyChange,
);

export const StudioCatalogExchange = named(
  "StudioCatalogExchange",
  "Studio's request for information or the submitter's answer, as Studio reads it: with the operator and Studio's own note on a request, and the corrected description on a shop's answer.",
  Type.Object({
    kind: Type.Enum(["request", "answer"]),
    message: Type.String({ description: "What the submitter reads, or what they answered." }),
    reason: opt(Type.String({ description: "Studio's own note on a request, which the submitter never reads." })),
    by: opt(Operator),
    corrected: opt(ProposedVariant),
    at: instant("When it was sent."),
  }),
);

export const StudioSubmissionRef = named(
  "StudioSubmissionRef",
  "Another waiting submission of the same duplicate group: a shop's proposal (with its branch) or a buyer's suggestion (never naming the buyer, T13).",
  Type.Object({ id: id(), source: Type.Enum(["shop", "buyer"]), branch: opt(BranchRef) }),
);

const STUDIO_SINCE_2D = "Always sent since slice 2d.";

export const StudioCatalogProposal = named(
  "StudioCatalogProposal",
  "A proposed product, as Studio reviews it (S02), with the existing variants that may be the same and, once decided, the decision: `variant` is the one accepted or matched.",
  Type.Object({
    id: id(),
    merchant: MerchantRef,
    branch: BranchRef,
    proposed: ProposedVariant,
    note: opt(Type.String()),
    photos: Type.Array(PublicPhoto, {
      description: "The shop's photos of it; empty shows the missing-photo state (FQ19).",
    }),
    status: CatalogProposalStatus,
    possible_duplicates: Type.Array(VariantRef),
    created_at: instant("When it was proposed."),
    variant: opt(VariantRef),
    reason: opt(
      Type.String({
        description:
          "The decision's reason, as the operator wrote it. With rejected, it's always there and the shop reads it (`CatalogProposal.reason`); with accepted or matched, it's an audit note the shop never sees.",
      }),
    ),
    decided_at: opt(instant("When Studio decided.")),
    decided_by: opt(Operator),
    version: opt(version(`Send it back in \`If-Match\` to decide (decideCatalogSubmission). ${STUDIO_SINCE_2D}`)),
    condition: opt(ItemCondition),
    consented_at: opt(
      instant("When the shop consented to its registration on approval (cat §6.2); absent without consent."),
    ),
    current: opt(ProposedVariant),
    exchanges: opt(Type.Array(StudioCatalogExchange, { description: `Oldest first. ${STUDIO_SINCE_2D}` })),
    duplicates: opt(
      Type.Array(StudioSubmissionRef, {
        description: `While it waits: the group's other waiting submissions, for Studio alone (cat §6.2): shops' proposals of its category with the same current equivalence key, and buyers' suggestions of its category whose current product names fold to the same words as its own. ${STUDIO_SINCE_2D}`,
      }),
    ),
    as_described: opt(
      Type.Boolean({
        description: "With an approval or a match: whether Studio found it the product the shop described (FQ79).",
      }),
    ),
    registration: opt(CatalogProposalRegistration),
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
  "Preview merging a duplicate variant into another. Both are active and different; while the duplicate has units reserved or pooled at any branch, the preview and the merge answer UNITS_COMMITTED, since those promises point at it.",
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
      stock_lines: count("The duplicate's stock lines, each added into the target's line at its branch."),
      units: count("Units on hand those lines hold."),
      registrations: opt(
        count(
          "The duplicate's registrations not removed (Mes produits, ADR-053): each moves to the target, but those of the two counts below, which the merge removes with the open offers made from them. Always sent since slice 2c.",
        ),
      ),
      registrations_doubled: opt(
        count(
          "Of `registrations`, those whose branch registered the target in that condition already: that registration stays as it is, sold or paused. Always sent; optional until Studio reads it.",
        ),
      ),
      registrations_ended: opt(
        count(
          "Of `registrations`, those in a condition the target isn't sold in: their branch stops selling the product, for good. Always sent; optional until Studio reads it.",
        ),
      ),
      open_requests: opt(
        count(
          "Open requests that name the duplicate: they go on, answered by the shops that sell the target. Counts only (T8). Always sent; optional until Studio reads it.",
        ),
      ),
      open_offers: opt(
        count(
          "Open offers made for the duplicate. One whose registration moves goes on at its terms, as long as the target answers its request too; the others end. Always sent; optional until Studio reads it.",
        ),
      ),
      open_buying_plans: opt(
        count(
          "Open Plans d'achat for the duplicate: they go on for the target (FQ183). Optional until Studio reads it.",
        ),
      ),
      daily_pack: opt(DailyPackUse),
    }),
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const VariantMerge = named(
  "VariantMerge",
  "A merge made: the duplicate points at the target, with its history kept (spec §19). At each branch, under the stock lock in the fixed order (T24), a `merge_out` movement empties the duplicate's line and a `merge_in` movement adds the same units to the target's, so stock moves only through the ledger (T22).",
  Type.Object({
    id: id(),
    source: VariantRef,
    target: VariantRef,
    reason: Type.String(),
    by: Operator,
    movements: count("Stock movements recorded: two per branch."),
    merged_at: instant("When it took effect."),
  }),
);

export const VerificationDocument = named(
  "VerificationDocument",
  "A submitted document's facts. Its contents are read only through `POST /v1/studio/documents/{document_id}/read-urls`, with a reason (T13, T14).",
  Type.Object({
    id: id(),
    kind: DocumentKind,
    branch: opt(BranchRef),
    content_type: UploadContentType,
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
    reason: opt(
      Type.String({
        description:
          "Why, when one was given. A `recorded` step's is for administration alone (T9), since it may say the name: absent for support, even when there is one.",
      }),
    ),
    recorded: opt(
      Type.Enum(["owner_name"], {
        description:
          "Present when this step decided nothing, and its `status` is the one the verification already had: owner_name, an administrator wrote down the owner's verified name, or corrected it (FQ129). The name itself isn't here.",
      }),
    ),
  }),
);

export const VerifiedNames = named(
  "VerifiedNames",
  "The names Mon Bro verified for a shop, once it's approved or restricted: a payout account must be in one of them, and the shop never types one (FQ129).",
  Type.Object({
    shop: Type.String({
      description: "The business's name as it was when Studio decided. A later change of the shop's doesn't change it.",
    }),
    owner: opt(
      Type.String({
        description:
          "The owner's, as their identity document gives it. For administration alone (T9), and absent until an administrator has written it down.",
      }),
    ),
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
    verified_names: opt(VerifiedNames),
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
  "A short-lived URL to read one document, issued for this operator after the check (ADR-010; T14). Anyone holding it could open it until it expires, so it's never logged, stored or shared; it serves the checked file as an attachment, with no referrer.",
  Type.Object({
    url: Type.String({ format: "uri", pattern: "^https://", description: "Works until `expires_at`." }),
    expires_at: instant("When it stops working: minutes, not hours."),
    server_time: serverTime(),
  }),
);

export const VerificationApprove = named(
  "VerificationApprove",
  "Approve, naming the activities it permits.",
  input({
    decision: Type.Literal("approve"),
    permitted_activities: Type.Array(Activity, { minItems: 1, uniqueItems: true }),
    reason: opt(reason()),
    owner_name: opt(
      ownerName(
        " Without it, the shop can only be paid on an account in its own name, until `recordVerifiedOwnerName`.",
      ),
    ),
  }),
);
export const VerifiedOwnerName = named(
  "VerifiedOwnerName",
  "Write down the owner's verified name, or correct it (FQ129).",
  input({
    owner_name: ownerName(),
    reason: opt(
      reason(
        "Why, for the audit trail. Needed to correct a name already written down. Say what was wrong, without the name itself: the audit keeps these words.",
      ),
    ),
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
    permitted_activities: Type.Array(Activity, {
      uniqueItems: true,
      // No maxItems: the API judges this after the dossier's own checks, and the privacy matrix's T7
      // check pins that order (a guessed id answers NOT_FOUND in that state); a schema rule would answer
      // before the lookup, which changing the matrix to allow would weaken (T58). Nothing leaks either way.
      description:
        "At most two of the three: a restriction that permits all three restricts nothing, and answers INVALID_REQUEST naming `permitted_activities`, after the dossier's own refusals (NOT_FOUND, VERSION_CONFLICT, STATE_CONFLICT).",
    }),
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

/** What Studio can ask of an address: its own items among a verification's. */
export const BRANCH_ITEMS = [
  "branch_address",
  "branch_zone",
  "branch_hours",
  "branch_photo",
  "branch_document",
] as const;

const checkedShop = () =>
  Type.Object({
    id: id(),
    business_name: Type.String(),
    business_phone_suffix: phoneSuffix(),
    verification_id: id("The shop's own file, which `GET /v1/studio/verifications/{verification_id}` opens."),
    verification_status: VerificationStatus,
  });

export const StudioBranchCheckSummary = named(
  "StudioBranchCheckSummary",
  "An address waiting for its own check, or answered (S03; FQ146).",
  Type.Object({
    branch: BranchRef,
    merchant: Type.Object({ id: id(), business_name: Type.String() }),
    state: BranchCheckState,
    submitted_at: instant("When it was last sent."),
  }),
);

export const StudioBranchCheckPage = timedPage(
  "StudioBranchCheckPage",
  "The addresses in one state, the longest sent first.",
  StudioBranchCheckSummary,
);

export const StudioBranchCheck = named(
  "StudioBranchCheck",
  "An address as Studio examines it (S03; FQ146): the branch with its photos, its shop, the documents' facts and the history. It may be answered whatever the shop's own file says; the address meets buyers only while that file is approved or restricted, and its own check approved.",
  Type.Object({
    branch: Branch,
    merchant: checkedShop(),
    state: BranchCheckState,
    documents: Type.Array(VerificationDocument),
    note: opt(Type.String({ description: "The owner's note, with its last sending." })),
    requested_items: Type.Array(VerificationItem, {
      description: "While it needs information, what Studio asked for; once sent again, the request it answers.",
    }),
    history: Type.Array(VerificationEvent, { description: "Oldest first." }),
    version: version("Raised too when the shop changes the address while Studio is looking."),
    server_time: serverTime(),
  }),
);

export const BranchCheckApprove = named(
  "BranchCheckApprove",
  "Approve the address: it meets buyers from now on, with what the shop's own file permits. There's no taking it back here: suspending the branch stops it later (S14).",
  input({ decision: Type.Literal("approve"), reason: opt(reason()) }),
);
export const BranchCheckRequestInformation = named(
  "BranchCheckRequestInformation",
  "Ask the shop for more about the address, naming each item.",
  input({
    decision: Type.Literal("request_information"),
    requested_items: Type.Array(Type.Enum([...BRANCH_ITEMS]), { minItems: 1, uniqueItems: true }),
    reason: reason("What's needed, as the shop will read it."),
  }),
);
export const BranchCheckReject = named(
  "BranchCheckReject",
  "Refuse the address, for good, saying why. Its owner may add it afresh, which starts another check.",
  input({ decision: Type.Literal("reject"), reason: reason("Why, as the shop will read it.") }),
);
export const BranchCheckDecision = tagged(
  "BranchCheckDecision",
  "Studio's answer on an address's own check (S03; FQ146).",
  "decision",
  [BranchCheckApprove, BranchCheckRequestInformation, BranchCheckReject],
);

export const FeatureKey = named(
  "FeatureKey",
  "A switchable feature (spec §2, §19): Trouve-moi ça's requests, Le Prix du Jour, buying plans, Plans d’offre, and paid joins. Paid joins stay off everywhere but `dev` until a contracted partner's evidence is in; even on, the switch is necessary but not sufficient: each campaign's payment model and each payment network is checked against the partner's evidence at publishing and at checkout (T44). Then the five AI workflows (ai §17; T69), each at the `platform` scope alone: `ai_request_guidance`, Trouve-moi ça's guided request; `ai_merchant_guidance`, Mes produits' search, the private offer's guidance and a plan's terms in one sentence (M13); `ai_price_guidance`, Le Prix du Jour's search in the buyer's words; `ai_voice`, every transcription; `ai_embeddings`, the catalog's semantic index and search. Off, a workflow's manual path stays (T69); each is off until turned on, and stays off outside `dev` until the founder's own yes (FQ59: AI_LOCKED).",
  Type.Enum([
    "requests",
    "daily_prices",
    "buying_plans",
    "offer_plans",
    "paid_joins",
    "ai_request_guidance",
    "ai_merchant_guidance",
    "ai_price_guidance",
    "ai_voice",
    "ai_embeddings",
  ]),
);

export const FeatureScope = named(
  "FeatureScope",
  "Where a switch applies (docs/MILESTONES.md, Stage 1: by zone, branch and feature; spec §19: by market and merchant). A feature is available at a branch only when its locality's switch is on and no switch on its zone, merchant or branch is off: a narrower switch can only close what a wider one opened. Switches by payment network come with the partner (T44). `platform` is Mon Bro as a whole, its `scope_id` `platform`, and the AI workflows' alone: an AI feature anywhere else, or another feature there, answers INVALID_REQUEST naming `scope`; it reaches no branch, buyer or request, so its impact counts none.",
  Type.Enum(["platform", "locality", "zone", "merchant", "branch"]),
);

export const FeatureSwitch = named(
  "FeatureSwitch",
  "A feature's state at one scope.",
  Type.Object({
    key: FeatureKey,
    scope: FeatureScope,
    scope_id: id("The locality, zone, merchant or branch; `platform` for the platform's own scope."),
    scope_name: Type.String({
      description:
        "The scope's own name now: the locality's or the zone's, the merchant's business name, or the branch's name, which Studio shows with its zone, `scope_zone`, present with a branch alone; \"Mon Bro\" for the platform.",
    }),
    scope_zone: opt(ZoneRef),
    enabled: Type.Boolean(),
    version: version(),
    changed_at: instant("When it last changed."),
  }),
);

export const FeatureSwitchList = named(
  "FeatureSwitchList",
  "Every switch, by feature, then from the widest scope to the narrowest.",
  Type.Object({ items: Type.Array(FeatureSwitch) }),
);

export const FeatureSwitchPreviewRequest = named(
  "FeatureSwitchPreviewRequest",
  "Preview turning a feature on or off at a scope.",
  input({
    key: FeatureKey,
    scope: FeatureScope,
    scope_id: id("The locality, zone, merchant or branch; `platform` for the platform's own scope."),
    enabled: Type.Boolean(),
  }),
);

export const FeatureSwitchPreview = named(
  "FeatureSwitchPreview",
  "What the switch would do (S14: show impact before the change). It takes effect when applied.",
  Type.Object({
    preview_id: previewId(),
    key: FeatureKey,
    scope: FeatureScope,
    scope_id: id(),
    scope_name: Type.String({
      description:
        "The scope's own name now: the locality's or the zone's, the merchant's business name, or the branch's name, which Studio shows with its zone, `scope_zone`, present with a branch alone; \"Mon Bro\" for the platform.",
    }),
    scope_zone: opt(ZoneRef),
    enabled: Type.Boolean(),
    impact: Impact,
    expires_at: instant("When the preview can no longer be applied."),
    server_time: serverTime(),
  }),
);

export const FeatureSwitchChange = named(
  "FeatureSwitchChange",
  "A switch made: versioned, audited, and undone by another change (S14: rollback path). Turning paid joins on outside `dev` is refused with PAID_JOINS_LOCKED until the partner's evidence is recorded (T44), and an AI workflow with AI_LOCKED until the founder's own yes (FQ59).",
  Type.Object({
    id: id(),
    key: FeatureKey,
    scope: FeatureScope,
    scope_id: id(),
    scope_name: Type.String({
      description:
        "The scope's own name when the change was made, kept with the audit record (T59): the locality's or the zone's, the merchant's business name, or the branch's name, which Studio shows with its zone, `scope_zone`, present with a branch alone; \"Mon Bro\" for the platform.",
    }),
    scope_zone: opt(ZoneRef),
    enabled: Type.Boolean(),
    reason: Type.String(),
    by: Operator,
    version: version("The switch's version after it."),
    effective_at: instant("When it took effect."),
  }),
);

export const FeatureSwitchChangePage = page(
  "FeatureSwitchChangePage",
  "The switches' change history, newest first (S14: audit trail and rollback path).",
  FeatureSwitchChange,
);

export const StudioShopSummary = named(
  "StudioShopSummary",
  "A shop (a merchant) in Studio's list, Boutiques: its branches, where they are, and where its verification stands. Nothing of its owner or staff.",
  Type.Object({
    id: id(),
    business_name: Type.String(),
    branches: Type.Array(BranchRef),
    localities: Type.Array(LocalityRef, { description: "The localities its branches are in, by name, each once." }),
    verification: Type.Object({
      id: id("The verification `GET /v1/studio/verifications/{verification_id}` opens."),
      status: VerificationStatus,
      submitted_at: opt(instant("When it was last submitted; absent until it is.")),
    }),
    updated_at: instant("When the shop, one of its branches or its verification last changed."),
  }),
);

export const StudioShopPage = timedPage(
  "StudioShopPage",
  "A page of merchants, by business name, then id; those waiting for Studio (`status=submitted`), oldest submission first.",
  StudioShopSummary,
);

export const StudioTeamMember = named(
  "StudioTeamMember",
  "Someone's effective access to a branch, as Studio reads it: the role granted there and what it lets them do. Masked (T13): the number's last two digits, never a name. A grant revoked, expired or not started yet isn't listed.",
  Type.Object({
    grant_id: id(),
    role: InvitableRole,
    capabilities: Type.Array(Capability, {
      description: "What the role lets its holder do at the branch, once active.",
    }),
    status: Type.Enum(["active", "invited"], { description: "invited: not accepted yet, so it lets nobody in." }),
    phone_suffix: phoneSuffix(),
    expires_at: opt(instant("When it ends by itself, if it does.")),
  }),
);

export const StudioShopBranch = named(
  "StudioShopBranch",
  "A branch on a shop's page in Studio: its details, what guests see of it, how many products it registers, and its team.",
  Type.Object({
    branch: Branch,
    published: Type.Boolean({
      description:
        "Whether guests can open its public page, as `StorefrontPreview.published` says it to the shop: false until the merchant's verification is approved, and for a branch whose own check isn't approved yet (FQ146).",
    }),
    public_id: opt(
      id("Its public page's id, `/boutique/<public_id>`, once it's published: Studio links no page guests can't open."),
    ),
    standing: opt(branchStanding()),
    products: Type.Object(
      {
        active: count("Registered and active, whatever their stock."),
        paused: count("Paused by the shop."),
      },
      {
        description:
          "Its registered products, counted; `GET /v1/studio/branches/{branch_id}/products` lists them. Never a stock quantity, a price or an offer.",
      },
    ),
    team: Type.Array(StudioTeamMember, { description: "Active first, then invited; each newest first." }),
  }),
);

export const StudioShop = named(
  "StudioShop",
  "A shop's page in Studio (Boutique): its details, its verification, and each branch with its public page, products and team. Its documents and history stay in the verification; its owner is their number's last two digits (T13).",
  Type.Object({
    id: id(),
    business_name: Type.String(),
    business_phone_suffix: phoneSuffix(),
    category_ids: Type.Array(id()),
    created_at: instant("When it registered."),
    updated_at: instant("When the shop, one of its branches or its verification last changed."),
    owner: Type.Object(
      { phone_suffix: opt(phoneSuffix()) },
      {
        description:
          "The owner, who has every branch. No digits for an account without a number (`dev`'s sample shops).",
      },
    ),
    verification: Type.Object({
      id: id("The verification `GET /v1/studio/verifications/{verification_id}` opens."),
      status: VerificationStatus,
      submitted_at: opt(instant("When it was last submitted; absent until it is.")),
      permitted_activities: Type.Array(Activity),
      requested_items: Type.Array(VerificationItem, { description: "What Studio asked for and still waits for." }),
      campaign_eligibility: CampaignEligibility,
    }),
    branches: Type.Array(StudioShopBranch, { description: "By name." }),
    server_time: serverTime(),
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
