// A shop's Plans d'offre (spec §10, §12, §13, §18, §30; ux §16; M13 to M16, M18; T9, T10, T20, T22 to T24, T31, T36, T54).
// Declared in Stage 6's contract, part 2 (`docs/plans/stage-6-api.md` sections 8 and 9). Every call names its branch, and
// answers that branch's alone (T20). None takes a price once a plan is published: it never changes (FQ136).
import Type from "typebox";

import { pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as c from "../schemas/branch-campaigns.ts";
import { BranchPurchase } from "../schemas/counter.ts";

export const BRANCH_CAMPAIGN_OPERATIONS: Operation[] = [
  {
    id: "getBranchCampaignReadiness",
    method: "get",
    path: "/v1/branches/{branch_id}/campaign-readiness",
    summary: "Read whether the branch can publish a plan",
    description:
      "For the owner or a manager holding `publish_offers` there (M13; spec §18): what the shop still lacks to publish a Plan d'offre, each thing named, and what a plan may be now. Other staff there get FORBIDDEN.",
    ok: { status: 200, json: c.CampaignReadiness },
    errors: ["FORBIDDEN"],
  },
  {
    id: "previewBranchCampaign",
    method: "post",
    path: "/v1/branches/{branch_id}/campaign-previews",
    summary: "Check a plan before publishing it",
    description:
      "For staff holding `publish_offers` there (M13; spec §10.2; T31): every problem of a draft on its own field, what a piece brings at each price, and what buyers will read. Nothing is kept, set aside or sent. A read sent as a `POST`: it takes no key. A product the branch never registered, INVALID_REQUEST naming `registration_id`. Other staff there get FORBIDDEN.",
    body: c.CampaignPreviewRequest,
    ok: { status: 200, json: c.CampaignPreview },
    errors: ["FORBIDDEN"],
  },
  {
    id: "publishBranchCampaign",
    method: "post",
    path: "/v1/branches/{branch_id}/campaigns",
    summary: "Publish a plan",
    description:
      "« Publier » (M13; spec §10, §30; T22, T23, T31), for staff holding `publish_offers` there: the terms are fixed for good (FQ136), and as many units as places leave the branch's free stock for the plan. In this order: a shop or an address that may not publish now (`can_publish` is false: `getBranchCampaignReadiness` says why), STATE_CONFLICT; a product another of the branch's plans sells and hasn't closed, PREVIEW_STALE (one at a time, FQ175); too few free units, STOCK_CONFLICT with how many there are (A09); terms with any other problem, or that no longer say what the hash names, because the product, the address or the hours changed since, PREVIEW_STALE. A product the branch never registered, INVALID_REQUEST naming `registration_id`, before all of these. In answer to a Plan d'achat (`buying_plan_id`), one this branch can't answer, or answers already, is said before those conflicts, naming it. Nothing is written on any error. A retry with the same key answers the plan it published; another key asks for another plan, so the phone keeps the key with the draft until it has an answer. Other staff there get FORBIDDEN.",
    idempotent: true,
    body: c.CampaignPublication,
    ok: { status: 201, json: c.BranchCampaign },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "STOCK_CONFLICT", "PREVIEW_STALE"],
  },
  {
    id: "listBranchCampaigns",
    method: "get",
    path: "/v1/branches/{branch_id}/campaigns",
    summary: "List the branch's plans",
    description:
      "The plans this branch published (Offres; M14; « Plans d’offre en cours », M18), for staff holding `publish_offers` or `view_settlements` there. Other staff there get FORBIDDEN: the cashier finds what to hand over among the purchases.",
    query: Type.Object({
      view: opt(
        Type.Enum(["running", "ended"], {
          description: "running: not decided yet; ended: decided or cancelled. Without, all.",
        }),
      ),
      ...pageQuery,
    }),
    ok: { status: 200, json: c.BranchCampaignPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getBranchCampaign",
    method: "get",
    path: "/v1/branches/{branch_id}/campaigns/{campaign_id}",
    summary: "Read one of the branch's plans",
    description:
      "M14 while it runs, M15 once it's decided, for staff holding `publish_offers` or `view_settlements` there: its three numbers (T37), its terms, and what it brought. Never a buyer (T9). Other staff there get FORBIDDEN; another branch's plan, NOT_FOUND (T7).",
    ok: { status: 200, json: c.BranchCampaign },
    errors: ["FORBIDDEN"],
  },
  {
    id: "confirmCampaignAddress",
    method: "post",
    path: "/v1/branches/{branch_id}/campaigns/{campaign_id}/address",
    summary: "Say that new buyers collect at the branch's new address",
    description:
      "« Confirmer cette adresse » (M14; T18, T31; FQ176), for staff holding `publish_offers` there, on a plan that `address_changed` stops: new buyers collect at the branch's address as it is now, and can join again unless something else stops the plan. Nothing else of the plan changes, and whoever joined it reads both addresses already. Another address than the branch's now, PREVIEW_STALE: it changed since the page was read. A plan that takes no buyers any more, or that isn't stopped for that, STATE_CONFLICT; another branch's, NOT_FOUND (T7). Other staff there get FORBIDDEN.",
    idempotent: true,
    body: c.CampaignAddress,
    ok: { status: 201, json: c.BranchCampaign },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "PREVIEW_STALE"],
  },
  {
    id: "cancelBranchCampaign",
    method: "post",
    path: "/v1/branches/{branch_id}/campaigns/{campaign_id}/cancellation",
    summary: "Cancel a plan",
    description:
      "« Annuler le plan » (M14; spec §12; T36), for staff holding `publish_offers` there, until the plan is decided: it ends for good, what every buyer paid for the product goes back, and the units return to free stock. A plan decided or already cancelled, STATE_CONFLICT; another branch's, NOT_FOUND (T7). Other staff there get FORBIDDEN.",
    idempotent: true,
    ok: { status: 201, json: c.BranchCampaign },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "reportPurchaseNotSupplied",
    method: "post",
    path: "/v1/branches/{branch_id}/purchases/{purchase_id}/not-supplied",
    summary: "Say that a piece can't be supplied",
    description:
      "« Je ne peux pas fournir » (M16; spec §12, §13; F12; FQ140), for the owner or a manager holding `publish_offers` there, on a purchase from a plan still to hand over: it ends with all of its pieces, all that's left of what the buyer paid for the product goes back, and each unit is released as any reservation's: it first covers one the branch promised and doesn't have (`uncovered`), else it's free again. So a piece broken or lost is also recorded as such (`recordStockMovement`, discrepancy), or it would be sold again. The final price of the others doesn't move. A customer's open case doesn't stop it: they get their money now, and Mon Bro closes the case. A purchase that isn't from a plan, or was handed over or ended, STATE_CONFLICT; another branch's, NOT_FOUND (T7). Other staff there get FORBIDDEN.",
    idempotent: true,
    body: c.PurchaseNotSupplied,
    ok: { status: 201, json: BranchPurchase },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
];
