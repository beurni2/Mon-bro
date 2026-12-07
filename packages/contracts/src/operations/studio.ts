// Founder Studio's operations (spec §19, §32; S01 to S03, S14; T21). Every one needs a Studio
// session, made with the second factor, and one of the Studio roles it names (least privilege:
// spec §32). Any other caller gets FORBIDDEN before anything is looked up (T7). Previews are owned
// by the operator who made them; another operator's preview answers NOT_FOUND.
import Type from "typebox";

import { pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import { CatalogProposal, CatalogProposalStatus } from "../schemas/catalog.ts";
import { VerificationStatus } from "../schemas/pro.ts";
import * as st from "../schemas/studio.ts";

export const STUDIO_OPERATIONS: Operation[] = [
  {
    id: "getStudioOverview",
    method: "get",
    path: "/v1/studio/overview",
    summary: "Open Studio's overview",
    description: "The operator's roles, the market's shape and the queues' counts (S01). Empty in Stage 0.",
    studioRoles: ["admin", "support", "finance"],
    ok: { status: 200, json: st.StudioOverview },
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
      "Applies the preview, with the operator's reason, as a versioned and audited change (spec §19). A closed zone takes no new activity; existing requests, memberships and reservations keep their snapshots, and affected buyers are offered replacement zones (spec §2; T17). A preview that's expired or out of date answers STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.PreviewApplication,
    ok: { status: 201, json: st.GeographyChange },
    errors: ["STATE_CONFLICT"],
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
    id: "decideCatalogProposal",
    method: "post",
    path: "/v1/studio/catalog-proposals/{proposal_id}/decisions",
    summary: "Decide on a proposed product",
    description:
      "Accept it as a new variant, match it to an existing one, or reject it with a reason (S02). A decided proposal answers STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.CatalogDecision,
    ok: { status: 201, json: CatalogProposal },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "previewVariantMerge",
    method: "post",
    path: "/v1/studio/variant-merge-previews",
    summary: "Preview merging a duplicate variant",
    description:
      "Counts the branches, stock lines and units a merge would touch (S02; ux §27). Changes nothing. While the duplicate has units reserved or pooled, STATE_CONFLICT.",
    studioRoles: ["admin"],
    body: st.VariantMergePreviewRequest,
    ok: { status: 200, json: st.VariantMergePreview },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "mergeVariants",
    method: "post",
    path: "/v1/studio/variant-merges",
    summary: "Merge a duplicate variant",
    description:
      "Applies the preview: the duplicate points at the target and its history is kept, so no existing agreement changes (spec §19, §26). At each branch, a `merge_out` and a `merge_in` movement move its units into the target's line through the ledger (T22, T24). A preview that's expired or out of date, or a duplicate that has units reserved or pooled since, answers STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.PreviewApplication,
    ok: { status: 201, json: st.VariantMerge },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioVerifications",
    method: "get",
    path: "/v1/studio/verifications",
    summary: "Review merchant verifications",
    description: "The verification queue (S03), filtered by state.",
    studioRoles: ["admin", "support"],
    query: Type.Object({ status: opt(VerificationStatus), ...pageQuery }),
    ok: { status: 200, json: st.StudioVerificationPage },
  },
  {
    id: "getStudioVerification",
    method: "get",
    path: "/v1/studio/verifications/{verification_id}",
    summary: "Examine a verification",
    description:
      "The merchant, its branches, the documents' facts and the history (S03). A document's contents are read through a short-lived URL, with a reason.",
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
      "Approve with the permitted activities, request information, restrict a stated capability, or reject, with a reason (S03; spec §19). The merchant is told. A verification that isn't waiting for a decision answers STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    body: st.VerificationDecision,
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
    description: "Counts who a switch would affect (S14; spec §19). Changes nothing.",
    studioRoles: ["admin"],
    body: st.FeatureSwitchPreviewRequest,
    ok: { status: 200, json: st.FeatureSwitchPreview },
  },
  {
    id: "applyFeatureSwitch",
    method: "post",
    path: "/v1/studio/feature-switch-changes",
    summary: "Make a previewed feature switch",
    description:
      "Applies the preview with the operator's reason: versioned, audited, and undone by switching back (S14). Paid joins stay off outside `dev` until the partner's evidence is recorded: STATE_CONFLICT (T44).",
    studioRoles: ["admin"],
    idempotent: true,
    body: st.PreviewApplication,
    ok: { status: 201, json: st.FeatureSwitchChange },
    errors: ["STATE_CONFLICT"],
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
