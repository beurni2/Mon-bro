// S03's own check of an address (FQ146), as the smoke tests need it and the contract's examples don't give
// it (e2e/fixtures.ts, which serves these; geography.spec.ts checks each against the contract): Awa
// Dassasgho, which Maison Awa added once Studio had let it in, sent, sent back and sent again; then what
// Studio answers. Read on Thursday 3 December 2026 at 10:20, synthetic (T60). Its photo is a link to a
// public derivative, never drawn (FQ19).
import type { WebFixture } from "./fixtures.ts";

const READ_AT = "2026-12-03T10:20:00Z";
const DECIDED_AT = "2026-12-03T10:25:00Z";
const ONCE_DECIDED = "2026-12-03T10:26:00Z";
const dassasgho = { id: "zone_dassasgho", name: "Dassasgho" };
const ref = { id: "br_awa_dassasgho", merchant_id: "mer_maison_awa", name: "Awa Dassasgho", zone: dassasgho };
const branch = {
  ...ref,
  locality: { id: "loc_ouagadougou", name: "Ouagadougou" },
  address: "Adresse fictive, Dassasgho",
  landmark: "Face au repère fictif",
  hours: [
    { day: "monday", opens: "08:00", closes: "18:00" },
    { day: "tuesday", opens: "08:00", closes: "18:00" },
  ],
  photos: [
    {
      id: "pho_awa_dassasgho",
      url: "https://storage.example.invalid/object/public/photos/pho_awa_dassasgho.jpg",
      width: 1200,
      height: 900,
    },
  ],
  version: 3,
  check_state: "submitted",
};
const history = [
  { status: "submitted", at: "2026-12-02T16:10:00Z", by: "merchant" },
  {
    status: "needs_information",
    at: "2026-12-02T17:30:00Z",
    by: "studio",
    reason: "Envoyez un document au nom de la boutique, à cette adresse.",
  },
  { status: "submitted", at: "2026-12-03T09:05:00Z", by: "merchant" },
];
const waiting = {
  branch,
  merchant: {
    id: "mer_maison_awa",
    business_name: "Maison Awa",
    business_phone_suffix: "27",
    verification_id: "ver_maison_awa",
    verification_status: "approved",
  },
  state: "submitted",
  documents: [
    {
      id: "doc_awa_dassasgho_bail",
      kind: "branch_document",
      branch: ref,
      content_type: "application/pdf",
      byte_size: 214_000,
      uploaded_at: "2026-12-03T09:00:00Z",
    },
  ],
  note: "Voici le bail de la boutique.",
  requested_items: ["branch_document"],
  history,
  version: 3,
  server_time: READ_AT,
};
const answered = (state: string, reason: string, fields: Readonly<Record<string, unknown>> = {}) => ({
  ...waiting,
  branch: { ...branch, check_state: state },
  state,
  requested_items: [],
  ...fields,
  history: [...history, { status: state, at: DECIDED_AT, by: "studio", reason }],
  version: 4,
  server_time: ONCE_DECIDED,
});
const after = {
  approved: answered("approved", "Bail et façade conformes."),
  asked: answered("needs_information", "La façade ne se voit pas en entier. Quels sont vos horaires le samedi ?", {
    requested_items: ["branch_hours", "branch_photo"],
  }),
  rejected: answered("rejected", "Le bail est au nom d’une autre boutique."),
};
const read = {
  operation: "getStudioBranchCheck",
  method: "GET",
  path: "/v1/studio/branch-checks/{branch_id}",
  status: 200,
} as const;
const decided = {
  operation: "decideBranchCheck",
  method: "POST",
  path: "/v1/studio/branch-checks/{branch_id}/decisions",
  status: 201,
} as const;
const list = {
  operation: "listStudioBranchChecks",
  method: "GET",
  path: "/v1/studio/branch-checks",
  status: 200,
} as const;
const line = (of: typeof ref, business_name: string, state: string, submitted_at: string) => ({
  branch: of,
  merchant: { id: of.merchant_id, business_name },
  state,
  submitted_at,
});
const menage = {
  id: "br_faso_menage_5",
  merchant_id: "mer_faso_menage",
  name: "Faso Ménage 5",
  zone: { id: "zone_pissy", name: "Pissy" },
};

export const BRANCH_CHECK_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-branch-checks": {
    ...list,
    body: {
      items: [
        line(menage, "Faso Ménage", "submitted", "2026-12-02T11:00:00Z"),
        line(ref, "Maison Awa", "submitted", "2026-12-03T09:05:00Z"),
      ],
      next_cursor: "page-2",
      server_time: READ_AT,
    },
  },
  "web-branch-checks-approved": {
    ...list,
    body: { items: [line(ref, "Maison Awa", "approved", "2026-12-03T09:05:00Z")], server_time: ONCE_DECIDED },
  },
  "web-branch-check": { ...read, body: waiting },
  // The shop's own file waits, or was refused: the address may be answered, and opens to nobody.
  "web-branch-check-shop-waiting": {
    ...read,
    body: { ...waiting, merchant: { ...waiting.merchant, verification_status: "submitted" } },
  },
  "web-branch-check-shop-refused": {
    ...read,
    body: { ...waiting, merchant: { ...waiting.merchant, verification_status: "rejected" } },
  },
  // Changed by its shop since it was read: it still waits, at another version.
  "web-branch-check-moved": {
    ...read,
    body: { ...waiting, branch: { ...branch, landmark: "À côté du repère fictif", version: 4 }, version: 4 },
  },
  "web-branch-check-approved": { ...read, body: after.approved },
  "web-branch-check-asked": { ...read, body: after.asked },
  "web-branch-check-rejected": { ...read, body: after.rejected },
  "web-branch-check-decided-approved": { ...decided, body: after.approved },
  "web-branch-check-decided-asked": { ...decided, body: after.asked },
  "web-branch-check-decided-rejected": { ...decided, body: after.rejected },
};
