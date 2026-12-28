// Founder Studio's operations (spec §19, §32; S01 to S03, S14; T21). Every one needs a Studio
// session, made with the second factor, and one of the Studio roles it names (least privilege:
// spec §32). Any other caller gets FORBIDDEN before anything is looked up (T7). Previews are owned
// by the operator who made them; another operator's preview answers NOT_FOUND.
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import { BranchProductPage, RegistrationState } from "../schemas/assortment.ts";
import { CatalogProposalStatus } from "../schemas/catalog.ts";
import { VerificationStatus } from "../schemas/pro.ts";
import * as st from "../schemas/studio.ts";

export const STUDIO_OPERATIONS: Operation[] = [
  {
    id: "getStudioOverview",
    method: "get",
    path: "/v1/studio/overview",
    summary: "Open Studio's overview",
    description:
      "The operator's own name and roles, the market's shape and the counts of the queues their roles may list (S01). Empty in Stage 0.",
    studioRoles: ["admin", "support", "finance"],
    ok: { status: 200, json: st.StudioOverview },
  },
  {
    id: "getStudioServiceHealth",
    method: "get",
    path: "/v1/studio/service-health",
    summary: "Read what Mon Bro hasn't done by itself",
    description:
      "Réglages, Technique, Service (spec §33): each kind of work that waits half an hour after it was due or began to fail, how much of it and since when. Administrators alone. Counts and times: it leaves no line in the trail, as the overview doesn't.",
    studioRoles: ["admin"],
    ok: { status: 200, json: st.StudioServiceHealth },
  },
  {
    id: "listStudioLocalities",
    method: "get",
    path: "/v1/studio/localities",
    summary: "Read the geography",
    description: "Every locality and zone, active or not, with branch counts and the geography's version (S01).",
    studioRoles: ["admin", "support"],
    ok: { status: 200, json: st.StudioLocalityList },
  },
  {
    id: "previewGeographyChange",
    method: "post",
    path: "/v1/studio/geography-previews",
    summary: "Preview a geography change",
    description:
      "Counts the branches, buyers and requests a change would affect, and names the branches (S01; spec §19). Changes nothing.",
    studioRoles: ["admin"],
    body: st.GeographyPreviewRequest,
    ok: { status: 200, json: st.GeographyPreview },
  },
  {
    id: "applyGeographyChange",
    method: "post",
    path: "/v1/studio/geography-changes",
    summary: "Make a previewed geography change",
    description:
      "Applies the preview, with the operator's reason, as a versioned and audited change (spec §19). A closed zone takes no new activity; existing requests, memberships and reservations keep their snapshots, and affected buyers are offered replacement zones (spec §2; T17). A preview that's expired, or whose geography changed since, answers PREVIEW_STALE.",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.PreviewApplication,
    ok: { status: 201, json: st.GeographyChange },
    errors: ["PREVIEW_STALE"],
  },
  {
    id: "listGeographyChanges",
    method: "get",
    path: "/v1/studio/geography-changes",
    summary: "Read the geography's history",
    description:
      "Every geography change, newest first, with its reason and operator: the audit trail, and the path back, since a change is undone by another (S01, S14; spec §19).",
    studioRoles: ["admin", "support"],
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: st.GeographyChangePage },
  },
  {
    id: "listStudioCatalogProposals",
    method: "get",
    path: "/v1/studio/catalog-proposals",
    summary: "Review proposed products",
    description: "Proposals with their photos and possible duplicates (S02).",
    studioRoles: ["admin"],
    query: Type.Object({ status: opt(CatalogProposalStatus), ...pageQuery }),
    ok: { status: 200, json: st.StudioCatalogProposalPage },
  },
  {
    id: "getStudioCatalogProposal",
    method: "get",
    path: "/v1/studio/catalog-proposals/{proposal_id}",
    summary: "Examine a proposed product",
    description:
      "One proposal with its photos, possible duplicates and, once decided, the decision (S02), for a link that opens it directly with its queue behind it (ux §01).",
    studioRoles: ["admin"],
    ok: { status: 200, json: st.StudioCatalogProposal },
  },
  {
    id: "decideCatalogProposal",
    method: "post",
    path: "/v1/studio/catalog-proposals/{proposal_id}/decisions",
    summary: "Decide on a proposed product",
    description:
      "Accept it as a new variant, match it to an existing one, or reject it with a reason (S02). An accepted variant joins the catalog as a published variant of its product's family, following its category's latest published schema (ADR-044); a category whose schema versions are all drafts answers INVALID_REQUEST naming `outcome` (publish its schema first), and so does a family that's archived, or whose published version states a value or requires a key the variant doesn't state (the publication checks `family` and `required_attributes`; match or reject instead). Stage 1's three outcomes, kept until S02 decides through decideCatalogSubmission (slice 2d): an accept makes the variant from Stage 1's description (name, brand, grade, pack and specs, new), so with the shop's consent it registers it at the branch as decideCatalogSubmission's approval does (FQ79: an accept counts as described); a match never registers it. A proposal that states more than Stage 1's description (a model, a barcode, attributes, a used condition) or whose shop corrected it answers an accept with INVALID_REQUEST naming `outcome`: approve it through decideCatalogSubmission, as the variant Studio makes in the editor. A proposal not waiting for Studio (decided, withdrawn, or waiting for the shop's answer) answers STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.CatalogDecision,
    ok: { status: 201, json: st.StudioCatalogProposal },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "previewVariantMerge",
    method: "post",
    path: "/v1/studio/variant-merge-previews",
    summary: "Preview merging a duplicate variant",
    description:
      "Counts what a merge would touch (S02; ux §27): the branches, stock lines and units, the registrations and which of them it removes, the open requests and offers that name the duplicate. Changes nothing. While the duplicate has units reserved or pooled, UNITS_COMMITTED. Each condition's units go to the target's line in the same condition (ADR-052): units in a condition the target's latest published catalog version doesn't allow (new alone for one never published), where nothing could move them again, or more than the target's line can hold, answer INVALID_REQUEST naming `source_variant_id`.",
    studioRoles: ["admin"],
    body: st.VariantMergePreviewRequest,
    ok: { status: 200, json: st.VariantMergePreview },
    errors: ["UNITS_COMMITTED"],
  },
  {
    id: "mergeVariants",
    method: "post",
    path: "/v1/studio/variant-merges",
    summary: "Merge a duplicate variant",
    description:
      "Applies the preview: the duplicate points at the target and its history is kept, so no existing agreement changes (spec §19, §26). At each branch, a `merge_out` and a `merge_in` movement move its units into the target's line through the ledger (T22, T24). Each of the duplicate's registrations moves to the target, or is removed where the branch has the target registered in that condition already or the target's catalog entry doesn't allow it (ADR-053). A preview that's expired, or whose variants, stock or registrations changed since, or whose target can no longer take the duplicate's units, answers PREVIEW_STALE; a duplicate that has units reserved or pooled since answers UNITS_COMMITTED.",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.PreviewApplication,
    ok: { status: 201, json: st.VariantMerge },
    errors: ["PREVIEW_STALE", "UNITS_COMMITTED"],
  },
  {
    id: "getStudioVerification",
    method: "get",
    path: "/v1/studio/verifications/{verification_id}",
    summary: "Examine a verification",
    description:
      "The merchant, its branches, the documents' facts and the history (S03). The decision covers the branches without `check_state`: one that has it was added since, and has its own check (`getStudioBranchCheck`; FQ146). A document's contents are read through a short-lived URL, with a reason. The owner's verified name, and the reason of a step that recorded it, are for administration alone (T9): support's answer has `verified_names` with the shop's name, and that step without its reason.",
    studioRoles: ["admin", "support"],
    ok: { status: 200, json: st.StudioVerification },
  },
  {
    id: "createDocumentReadUrl",
    method: "post",
    path: "/v1/studio/documents/{document_id}/read-urls",
    summary: "Read a verification document",
    description:
      "Issues a short-lived URL for this operator and document, after the authorization check, and audits the reason (ADR-010; spec §32; T13, T14). Each call is audited and signs a new URL; nothing is kept to replay, so it takes no `Idempotency-Key`.",
    studioRoles: ["admin"],
    body: st.DocumentReadRequest,
    ok: { status: 200, json: st.DocumentReadUrl },
  },
  {
    id: "decideVerification",
    method: "post",
    path: "/v1/studio/verifications/{verification_id}/decisions",
    summary: "Decide on a verification",
    description:
      "Approve with the permitted activities, request information, restrict a stated capability, or reject, with a reason (S03; spec §19). The merchant is told. An approval or a restriction keeps the business's name as it is then, and an approval may give the owner's too (`verified_names`; FQ129). A verification that isn't waiting for a decision answers STATE_CONFLICT; a restriction that permits all three activities, INVALID_REQUEST naming `permitted_activities`.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: st.VerificationDecision,
    ok: { status: 201, json: st.StudioVerification },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "recordVerifiedOwnerName",
    method: "post",
    path: "/v1/studio/verifications/{verification_id}/owner-name",
    summary: "Write down the owner's verified name",
    description:
      "For a shop already approved or restricted (S03; FQ129): the name of its owner, as their identity document gives it, so the shop may be paid on an account in that name. It also corrects one, with a reason: an account of the owner's given under the former name is then refused, whatever the partner had said of it, and payouts wait until the shop gives it again. A verification not decided yet, or rejected, answers STATE_CONFLICT; a correction without its reason, INVALID_REQUEST naming `reason`.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: st.VerifiedOwnerName,
    ok: { status: 201, json: st.StudioVerification },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listFeatureSwitches",
    method: "get",
    path: "/v1/studio/feature-switches",
    summary: "Read the feature switches",
    description: "Every switch, at every scope where one is set (S14).",
    studioRoles: ["admin"],
    ok: { status: 200, json: st.FeatureSwitchList },
  },
  {
    id: "previewFeatureSwitch",
    method: "post",
    path: "/v1/studio/feature-switch-previews",
    summary: "Preview a feature switch",
    description:
      "Counts who a switch would affect (S14; spec §19). Changes nothing. Turning paid joins on outside `dev` before a contracted partner's evidence is recorded answers PAID_JOINS_LOCKED here already, before any reason is typed (T44); an AI workflow, AI_LOCKED (FQ59). An AI feature at any scope but `platform`, or another feature there, answers INVALID_REQUEST naming `scope`.",
    studioRoles: ["admin"],
    body: st.FeatureSwitchPreviewRequest,
    ok: { status: 200, json: st.FeatureSwitchPreview },
    errors: ["PAID_JOINS_LOCKED", "AI_LOCKED"],
  },
  {
    id: "applyFeatureSwitch",
    method: "post",
    path: "/v1/studio/feature-switch-changes",
    summary: "Make a previewed feature switch",
    description:
      "Applies the preview with the operator's reason: versioned, audited, and undone by switching back (S14). A preview that's expired, or whose switch changed since, answers PREVIEW_STALE. Paid joins stay off outside `dev` until the partner's evidence is recorded, checked again here and on a replay: PAID_JOINS_LOCKED (T44); so do the AI workflows until the founder's own yes: AI_LOCKED (FQ59).",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.PreviewApplication,
    ok: { status: 201, json: st.FeatureSwitchChange },
    errors: ["PREVIEW_STALE", "PAID_JOINS_LOCKED", "AI_LOCKED"],
  },
  {
    id: "listFeatureSwitchChanges",
    method: "get",
    path: "/v1/studio/feature-switch-changes",
    summary: "Read the switches' history",
    description:
      "Every switch change, newest first, with its reason and operator: the audit trail, and the path back (S14; spec §19).",
    studioRoles: ["admin"],
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: st.FeatureSwitchChangePage },
  },
  {
    id: "listStudioBranchChecks",
    method: "get",
    path: "/v1/studio/branch-checks",
    summary: "List the addresses to check",
    description:
      "The addresses that have a check of their own (S03; FQ146), in one state, the longest sent first. One not sent yet isn't listed.",
    studioRoles: ["admin", "support"],
    query: Type.Object({
      state: opt(
        Type.Enum(["submitted", "needs_information", "approved", "rejected"], {
          description: "`submitted` by default.",
        }),
      ),
      ...pageQuery,
    }),
    ok: { status: 200, json: st.StudioBranchCheckPage },
  },
  {
    id: "getStudioBranchCheck",
    method: "get",
    path: "/v1/studio/branch-checks/{branch_id}",
    summary: "Examine an address",
    description:
      "The branch with its photos, its shop, the documents' facts and the history (S03; FQ146). A document's contents are read as a file's are, through `createDocumentReadUrl`. An address judged with its shop's file, or not sent yet, answers NOT_FOUND.",
    studioRoles: ["admin", "support"],
    ok: { status: 200, json: st.StudioBranchCheck },
  },
  {
    id: "decideBranchCheck",
    method: "post",
    path: "/v1/studio/branch-checks/{branch_id}/decisions",
    summary: "Answer on an address",
    description:
      "Approve the address, ask for more, or refuse it, with a reason (S03; spec §19; FQ146). The shop is told. Once approved, the address gets the open requests it can answer, and its public page. One that isn't waiting for an answer answers STATE_CONFLICT, and so does asking for more once the shop's own file is refused, since it can send nothing more; `If-Match` names the version you read, which a change of the address raises.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: st.BranchCheckDecision,
    ok: { status: 201, json: st.StudioBranchCheck },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioShops",
    method: "get",
    path: "/v1/studio/shops",
    summary: "List the shops",
    description:
      "The shops (Boutiques; studio §7.1): each merchant with its branches, their localities and where its verification stands. By business name, then id; with `status=submitted`, those waiting for Studio, oldest submission first. A cursor continues the order it came from: one of the other order, or that names nothing, answers INVALID_REQUEST with `param` `cursor`.",
    studioRoles: ["admin", "support"],
    query: Type.Object({
      q: opt(
        Type.String({
          minLength: 1,
          maxLength: 80,
          description:
            "Words of the business name or of a branch's name: \"awa\". Or a merchant's or a branch's id, whole: a part of one finds nothing.",
        }),
      ),
      status: opt(VerificationStatus),
      locality_id: opt(id("With a branch in this locality.")),
      zone_id: opt(id("With a branch in this zone.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: st.StudioShopPage },
  },
  {
    id: "getStudioShop",
    method: "get",
    path: "/v1/studio/shops/{merchant_id}",
    summary: "Open a shop",
    description:
      "A shop's page in Studio (Boutique): its details, its verification, and each branch with its public page, how many products it registers and its team. Its documents, its history and any decision stay in the verification (S03). Never a private offer, a price, a stock quantity, a buyer, a staff member's name or a whole number (T9, T13).",
    studioRoles: ["admin", "support"],
    ok: { status: 200, json: st.StudioShop },
  },
  {
    id: "listStudioBranchProducts",
    method: "get",
    path: "/v1/studio/branches/{branch_id}/products",
    summary: "List a branch's products",
    description:
      "The products a branch registers, as its own staff list them (`GET /v1/branches/{branch_id}/products`): each variant, its condition, its state, whether the shop says it has it, and when it last confirmed. Never a stock quantity, a price or an offer.",
    studioRoles: ["admin", "support"],
    query: Type.Object({ state: opt(RegistrationState), ...pageQuery }),
    ok: { status: 200, json: BranchProductPage },
  },
  {
    id: "listStudioStaff",
    method: "get",
    path: "/v1/studio/staff",
    summary: "List Studio's operators",
    description:
      "Operators, their roles and whether their second factor is enrolled, masked by default (S14; T13). For now, Studio roles are granted and removed by the `ops` workflow's staff-grant script, which audits each change (docs/plans/stage-0.md, slices 6 and 8b); S14's own controls for them come in a later slice.",
    studioRoles: ["admin"],
    ok: { status: 200, json: st.StudioStaffList },
  },
];
