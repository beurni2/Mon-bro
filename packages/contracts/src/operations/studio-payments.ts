// Studio's payments and refunds (spec §17, §19, §30, §32; S09, S10; T7, T9, T13, T34, T39, T41, T43).
// Declared in Stage 4's contract, part 1 (`docs/plans/stage-4-contract.md`), built in `api/st4-payment-reads` (S09)
// and `api/st4-refunds` (S10). Finance and administration alone; any other caller gets FORBIDDEN before anything
// is looked up (T7). Every read is audited with its operator and time (spec §19).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as s from "../schemas/studio-payments.ts";
import { RefundState } from "../schemas/payments.ts";

const FINANCE = ["finance", "admin"] as const;

export const STUDIO_PAYMENT_OPERATIONS: Operation[] = [
  {
    id: "listStudioPaymentsToCheck",
    method: "get",
    path: "/v1/studio/payments-to-check",
    summary: "List the payments to check",
    description:
      "S09 / À vérifier: the payments with something to settle, never every payment. The server keeps asking the partner about those that wait for it.",
    studioRoles: FINANCE,
    query: Type.Object({
      campaign_id: opt(id("Those of this Plan d’offre (S06). One that doesn't exist gives an empty page.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioPaymentToCheckPage },
  },
  {
    id: "searchStudioPayments",
    method: "post",
    path: "/v1/studio/payment-searches",
    summary: "Find a payment",
    description:
      "S09 / Recherche: by one whole reference (a payment's, a refund's, an order's, the partner's or the buyer's account's), in this body, never in a path or a query string. The audit records who searched and when, never what was typed. An operator may search 60 times in 10 minutes; past that, RATE_LIMITED before anything is looked up. Changes nothing.",
    studioRoles: FINANCE,
    body: s.StudioPaymentSearch,
    ok: { status: 200, json: s.StudioPaymentSearchResult },
  },
  {
    id: "getStudioPayment",
    method: "get",
    path: "/v1/studio/payments/{payment_id}",
    summary: "Read a payment",
    description:
      "S09: the payment, what it's for, its refunds, the shop's share and why it's held, and its history. The partner's raw messages are never here (T56).",
    studioRoles: FINANCE,
    ok: { status: 200, json: s.StudioPayment },
  },
  {
    id: "checkStudioPayment",
    method: "post",
    path: "/v1/studio/payments/{payment_id}/checks",
    summary: "Ask the partner about a payment",
    description:
      "S09 / « Vérifier le statut »: asks the partner about this same payment and waits a few seconds at most. It never starts another (T41), and asks at most once every 15 seconds, the buyer's own presses included.",
    studioRoles: FINANCE,
    ok: { status: 200, json: s.StudioPaymentCheck },
  },
  {
    id: "listStudioRefunds",
    method: "get",
    path: "/v1/studio/refunds",
    summary: "List the refunds",
    description:
      "S10: with `to_check=true`, only the refunds with a `trouble` (FQ126), as À traiter counts them; with `state`, only those of the states asked; with both, only those that are both; with neither, all.",
    studioRoles: FINANCE,
    query: Type.Object({
      to_check: opt(
        Type.Boolean({ description: "Only those to check: the ones with a `trouble`, however they ended." }),
      ),
      state: opt(
        Type.Array(RefundState, { minItems: 1, maxItems: 5, uniqueItems: true, description: "Only these states." }),
      ),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioRefundPage },
  },
  {
    id: "getStudioRefund",
    method: "get",
    path: "/v1/studio/refunds/{refund_id}",
    summary: "Read a refund",
    description:
      "S10 (ux §20): its amounts, its history, the instruction the partner has, who follows it, and what may be done now.",
    studioRoles: FINANCE,
    ok: { status: 200, json: s.StudioRefund },
  },
  {
    id: "reconcileStudioRefund",
    method: "post",
    path: "/v1/studio/refunds/{refund_id}/reconcile",
    summary: "Ask the partner about a refund",
    description:
      "S10 / « Vérifier le statut » (spec §30; UX10; F16): asks the partner about this very instruction, with the reason, and waits a few seconds at most. Pressed twice, it asks twice at most and sends nothing (T41). A refund never sent answers `nothing_to_ask`, and so does one confirmed or cancelled, unless it has a `trouble`.",
    studioRoles: FINANCE,
    body: s.StudioRefundReconcile,
    ok: { status: 200, json: s.StudioRefundCheck },
  },
  {
    id: "followStudioRefund",
    method: "post",
    path: "/v1/studio/refunds/{refund_id}/follow-ups",
    summary: "Follow a refund",
    description:
      "S10 (spec §19: an owner and a next check): the operator who sends it follows the refund from now, whoever did before. A refund confirmed or cancelled answers STATE_CONFLICT.",
    studioRoles: FINANCE,
    versioned: true,
    body: s.StudioRefundFollow,
    ok: { status: 200, json: s.StudioRefund },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "relaunchStudioRefund",
    method: "post",
    path: "/v1/studio/refunds/{refund_id}/relaunches",
    summary: "Make a refund again",
    description:
      "S10 / « Relancer le remboursement »: only while `can_resend`: this one failed for good, or the partner has no trace of it, with nothing given back, and the payment still holds that sum; else STATE_CONFLICT with nothing sent. It closes this refund as cancelled and makes another for the same sum, never two open at once (T41; F12). Answers the new one, and so does a retry with the same key.",
    studioRoles: FINANCE,
    idempotent: true,
    versioned: true,
    body: s.StudioRefundRelaunch,
    ok: { status: 201, json: s.StudioRefund },
    errors: ["STATE_CONFLICT"],
  },
];
