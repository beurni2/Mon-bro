// Stage 1's Espace Pro operations, in their first form: merchants, branches, staff grants,
// verification and uploads (spec §18, §26, §32; ADR-010; T14, T15, T20, T21). Every merchant command
// names its merchant or branch, and the server checks the caller's grant and capability there (T20):
// a merchant or branch the caller has no grant at answers NOT_FOUND (T7), and one they work at but
// whose action their role doesn't allow answers FORBIDDEN.
import type { Operation } from "../operation.ts";
import * as p from "../schemas/pro.ts";
import { Upload, UploadCreate, UploadTicket } from "../schemas/uploads.ts";

export const PRO_OPERATIONS: Operation[] = [
  {
    id: "getMyPro",
    method: "get",
    path: "/v1/me/pro",
    summary: "Open Espace Pro",
    description:
      "The caller's merchants, the branches they work at with their roles and effective capabilities, and invitations waiting for them (M01, M03, M21). Switching branch in the app grants nothing: every command is checked again (T20).",
    ok: { status: 200, json: p.ProContext },
  },
  {
    id: "createMerchant",
    method: "post",
    path: "/v1/merchants",
    summary: "Register a merchant and its first branch",
    description:
      "Registers the business and its first branch, with the caller as owner (M01; spec §18). It stays a draft until submitted for verification. The first branch's photos are added once it exists, since an upload names its merchant. A business name, branch name, address or landmark holding a phone number answers INVALID_REQUEST naming the field: they're published on the storefront, where no number may appear (T13).",
    idempotent: true,
    body: p.MerchantCreate,
    ok: { status: 201, json: p.Merchant },
    errors: ["ZONE_NOT_ACTIVE"],
  },
  {
    id: "getMerchant",
    method: "get",
    path: "/v1/merchants/{merchant_id}",
    summary: "Read a merchant",
    description:
      "For its owner (M02, M20): the business's details, branches, verification with Studio's reasons and requests, and campaign eligibility. Other staff get FORBIDDEN; they see the merchant's name and their branches in `GET /v1/me/pro` (spec §18: scope staff to their branch).",
    errors: ["FORBIDDEN"],
    ok: { status: 200, json: p.Merchant },
  },
  {
    id: "updateMerchant",
    method: "patch",
    path: "/v1/merchants/{merchant_id}",
    summary: "Change a merchant's details",
    description:
      "For its owner (M20). A business name, branch name, address or landmark holding a phone number answers INVALID_REQUEST naming the field: they're published on the storefront, where no number may appear (T13).",
    versioned: true,
    body: p.MerchantChange,
    ok: { status: 200, json: p.Merchant },
    errors: ["FORBIDDEN"],
  },
  {
    id: "submitVerification",
    method: "post",
    path: "/v1/merchants/{merchant_id}/verification-submissions",
    summary: "Submit the merchant for verification",
    description:
      "For its owner (M02; spec §18). Each document names its kind, and a branch document its branch. Something still missing answers VERIFICATION_INCOMPLETE with each item; a verification already submitted or decided answers STATE_CONFLICT, except one that needs information, which this resubmits. An upload or a branch that isn't this merchant's answers NOT_FOUND, as does an upload removed after a day or more unattached (FQ40).",
    idempotent: true,
    body: p.VerificationSubmission,
    ok: { status: 201, json: p.Verification },
    errors: ["FORBIDDEN", "VERIFICATION_INCOMPLETE", "MEDIA_NOT_READY", "STATE_CONFLICT"],
  },
  {
    id: "createBranch",
    method: "post",
    path: "/v1/merchants/{merchant_id}/branches",
    summary: "Add a branch",
    description:
      "For its owner (M20; spec §2: one active zone per branch). A business name, branch name, address or landmark holding a phone number answers INVALID_REQUEST naming the field: they're published on the storefront, where no number may appear (T13).",
    idempotent: true,
    body: p.BranchCreate,
    ok: { status: 201, json: p.Branch },
    errors: ["FORBIDDEN", "ZONE_NOT_ACTIVE", "MEDIA_NOT_READY"],
  },
  {
    id: "getBranch",
    method: "get",
    path: "/v1/branches/{branch_id}",
    summary: "Read a branch",
    description:
      "For the merchant's owner and the branch's own staff (M20); another branch's staff get NOT_FOUND (spec §18, §32; T7). Guests' storefront (W03) comes in Stage 2; its owner previews it at `GET /v1/branches/{branch_id}/storefront-preview`.",
    ok: { status: 200, json: p.Branch },
  },
  {
    id: "updateBranch",
    method: "patch",
    path: "/v1/branches/{branch_id}",
    summary: "Change a branch's details",
    description:
      "For its owner or a manager there (M20): name, address, landmark, hours and photos. A business name, branch name, address or landmark holding a phone number answers INVALID_REQUEST naming the field: they're published on the storefront, where no number may appear (T13).",
    versioned: true,
    body: p.BranchChange,
    ok: { status: 200, json: p.Branch },
    errors: ["FORBIDDEN", "MEDIA_NOT_READY"],
  },
  {
    id: "getStorefrontPreview",
    method: "get",
    path: "/v1/branches/{branch_id}/storefront-preview",
    summary: "Preview a branch's public storefront",
    description:
      "For its owner or a manager there (M20 / Aperçu public): the branch exactly as guests would see it, through the same public projection the storefront page uses (W03; T9), and whether they can see it now. Other staff there get FORBIDDEN.",
    ok: { status: 200, json: p.StorefrontPreview },
    errors: ["FORBIDDEN"],
  },
  {
    id: "listStaffGrants",
    method: "get",
    path: "/v1/merchants/{merchant_id}/staff-grants",
    summary: "List a merchant's staff",
    description: "For its owner (M21): every grant, revoked and expired ones kept for audit (spec §26).",
    ok: { status: 200, json: p.StaffGrantList },
    errors: ["FORBIDDEN"],
  },
  {
    id: "inviteStaff",
    method: "post",
    path: "/v1/merchants/{merchant_id}/staff-grants",
    summary: "Invite someone to a role at a branch",
    description:
      "For its owner (M21; spec §18). The invitation waits in Espace Pro for whoever signs in with that number; no message is sent to it from here. The answer shows only the number's last two digits, and is the same whether or not the number has an account (T13, T21).",
    idempotent: true,
    body: p.StaffGrantCreate,
    ok: { status: 201, json: p.StaffGrant },
    errors: ["FORBIDDEN"],
  },
  {
    id: "acceptStaffGrant",
    method: "post",
    path: "/v1/staff-grants/{grant_id}/acceptance",
    summary: "Accept an invitation",
    description:
      "For the invited person only: anyone else gets NOT_FOUND (T7). Accepting twice answers the active grant; a revoked or expired one answers STATE_CONFLICT.",
    ok: { status: 200, json: p.StaffGrant },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "revokeStaffGrant",
    method: "post",
    path: "/v1/staff-grants/{grant_id}/revocation",
    summary: "Revoke a grant",
    description:
      "For the merchant's owner (M21); anyone else gets NOT_FOUND, since only the owner sees the merchant's grants (T7). It takes effect on the holder's next call, and is kept for audit. The owner's own grant can't be revoked here: STATE_CONFLICT.",
    ok: { status: 200, json: p.StaffGrant },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "createUpload",
    method: "post",
    path: "/v1/uploads",
    summary: "Get a signed upload URL",
    description:
      "Issues a signed URL for one pending object, for the caller and that merchant only (ADR-010; T15). The worker then checks the file's type and size and strips its metadata before anyone else can read it (T14). The receipt keeps the upload's id, never the URL: a replay with the same key checks again and signs a fresh URL for the same pending upload; once its file has arrived, a replay answers STATE_CONFLICT (read it with `GET /v1/uploads/{upload_id}`). A merchant the caller doesn't own or manage answers NOT_FOUND or FORBIDDEN, as it can see the merchant or not.",
    idempotent: true,
    body: UploadCreate,
    ok: { status: 201, json: UploadTicket },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "getUpload",
    method: "get",
    path: "/v1/uploads/{upload_id}",
    summary: "Read an upload's state",
    description:
      "For its uploader: whether it's ready to use. It never carries a read URL (T14). A ready upload stays usable for at least a day after it became ready; one that nothing attached by then is removed within the hour after (FQ40), and then answers NOT_FOUND, as attaching it does: choose the file again.",
    ok: { status: 200, json: Upload },
  },
];
