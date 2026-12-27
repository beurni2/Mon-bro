// Studio's payouts, statements, differences and corrections, and spec §33's measures of the money (spec
// §16, §17, §19, §33; ux S11, S12; T7, T9, T13, T34, T40 to T43; F13, F14; FQ124, FQ125, FQ127). Declared in
// Stage 4's contract, part 3 (`docs/plans/stage-4-contract.md`), built in `api/st4-settlements` (payouts),
// `api/st4-reconciliation` (statements, differences), `api/st4-corrections` and `api/st4-money-health`. Finance and
// administration alone; any other caller gets FORBIDDEN before anything is looked up (T7). Every read is
// audited with its operator and time (spec §19), but the measures', which name nobody: what they lead to is.
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import { PayoutState } from "../schemas/shop-money.ts";
import * as corrections from "../schemas/studio-corrections.ts";
import * as s from "../schemas/studio-settlements.ts";
import { StudioSupportCase } from "../schemas/support.ts";

const FINANCE = ["finance", "admin"] as const;

export const STUDIO_SETTLEMENT_OPERATIONS: Operation[] = [
  {
    id: "listStudioPayouts",
    method: "get",
    path: "/v1/studio/payouts",
    summary: "List the payouts",
    description:
      "S11 (FQ124): what the server prepares once a day for each branch, and what became of it. With `state`, only those states; with `branch_id`, only that branch's: one that doesn't exist answers an empty page.",
    studioRoles: FINANCE,
    query: Type.Object({
      state: opt(
        Type.Array(PayoutState, { minItems: 1, maxItems: 5, uniqueItems: true, description: "Only these states." }),
      ),
      branch_id: opt(id("Only this branch's.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioPayoutPage },
  },
  {
    id: "getStudioPayout",
    method: "get",
    path: "/v1/studio/payouts/{payout_id}",
    summary: "Read a payout",
    description:
      "S11: its sales, its fees, the account it goes to and whose it is, what the partner said, and the branch's money beside it. One whose last sale was held before it was sent is gone: NOT_FOUND.",
    studioRoles: FINANCE,
    ok: { status: 200, json: s.StudioPayout },
  },
  {
    id: "listStudioHeldSales",
    method: "get",
    path: "/v1/studio/held-sales",
    summary: "List the sales not payable yet",
    description:
      "S11 (T42): each sale with a final price whose money can't be paid out yet, and why. With `state`, only those `held` or only those `waiting`; with `branch_id`, only that branch's, and what the partner holds for it.",
    studioRoles: FINANCE,
    query: Type.Object({
      state: opt(Type.Enum(["waiting", "held"], { description: "Only these." })),
      branch_id: opt(id("Only this branch's.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioHeldSalePage },
  },
  {
    id: "previewStudioPayouts",
    method: "post",
    path: "/v1/studio/payout-sending-previews",
    summary: "Preview a sending of payouts",
    description:
      "S11 / Approbation (FQ124): asks every reason again (T42) and answers what each shop would receive, for the operator who asked, for 10 minutes. A payout that can't leave is in `left_out`, with why. An id that never was a payout answers NOT_FOUND naming `payout_ids`. Changes nothing.",
    studioRoles: FINANCE,
    body: s.StudioPayoutSendingRequest,
    ok: { status: 200, json: s.StudioPayoutSendingPreview },
  },
  {
    id: "sendStudioPayouts",
    method: "post",
    path: "/v1/studio/payout-sendings",
    summary: "Send payouts",
    description:
      "S11 (FQ124): sends the payouts exactly as previewed, all of them or none, each once (T41); from then on nothing holds their sales any more. A preview that isn't the operator's own answers NOT_FOUND naming `preview_id`; one that expired, or where a payout was sent, or a sum, a sale or an account moved since, PREVIEW_STALE, with nothing sent; one with nothing to send, STATE_CONFLICT. A retry with the same key answers the same sending and sends nothing more.",
    studioRoles: FINANCE,
    idempotent: true,
    body: s.StudioPayoutSend,
    ok: { status: 201, json: s.StudioPayoutSending },
    errors: ["STATE_CONFLICT", "PREVIEW_STALE"],
  },
  {
    id: "reconcileStudioPayout",
    method: "post",
    path: "/v1/studio/payouts/{payout_id}/reconcile",
    summary: "Ask the partner about a payout",
    description:
      "S11 / « Vérifier le statut »: asks the partner about this very payout, with the reason, and waits a few seconds at most. It never makes another: one the partner never had is sent once more by the server, the same (`next_sending`; T41). It asks at most once every 15 seconds. One not sent yet, paid or refused answers `nothing_to_ask`.",
    studioRoles: FINANCE,
    body: s.StudioPayoutReconcile,
    ok: { status: 200, json: s.StudioPayoutCheck },
  },
  {
    id: "listStudioStatements",
    method: "get",
    path: "/v1/studio/statements",
    summary: "List the partner's statements",
    description:
      "S12 (spec §16): one a day, fetched by the server, and the days whose statement is missing. Nobody uploads one.",
    studioRoles: FINANCE,
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: s.StudioStatementPage },
  },
  {
    id: "getStudioStatement",
    method: "get",
    path: "/v1/studio/statements/{statement_id}",
    summary: "Read a statement",
    description:
      "S12 (spec §16): the day's two sides, how many lines agree and how many don't. The partner's file itself is never here (T56).",
    studioRoles: FINANCE,
    ok: { status: 200, json: s.StudioStatement },
  },
  {
    id: "listStudioDifferences",
    method: "get",
    path: "/v1/studio/differences",
    summary: "List the differences with the partner",
    description:
      "S12 / Écarts (F13): what the partner's books and ours don't agree on. With `state`, only those states; with `statement_id`, only what that statement showed.",
    studioRoles: FINANCE,
    query: Type.Object({
      state: opt(
        Type.Array(Type.Enum(["open", "correction_proposed", "settled"]), {
          minItems: 1,
          maxItems: 3,
          uniqueItems: true,
          description: "Only these states.",
        }),
      ),
      statement_id: opt(id("Only this statement's.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StudioDifferencePage },
  },
  {
    id: "getStudioDifference",
    method: "get",
    path: "/v1/studio/differences/{difference_id}",
    summary: "Read a difference",
    description:
      "S12: both sides next to each other, what it holds, its proofs, its corrections, and what may be done now with what it would move.",
    studioRoles: FINANCE,
    ok: { status: 200, json: s.StudioDifference },
  },
  {
    id: "reconcileStudioDifference",
    method: "post",
    path: "/v1/studio/differences/{difference_id}/reconcile",
    summary: "Ask the partner about a difference",
    description:
      "S12: asks the partner's record about that very movement, with the reason, and waits a few seconds at most. If its answer explains it, our accounts take it (T34), the difference is settled and stops holding what it held; the money leaves only with a later payout (T43). What a statement shows, that record alone doesn't settle: a later statement does. At most once every 15 seconds; one settled, or without `can_check`, answers `nothing_to_ask`.",
    studioRoles: FINANCE,
    body: s.StudioDifferenceReconcile,
    ok: { status: 200, json: s.StudioDifferenceCheck },
  },
  {
    id: "followStudioDifference",
    method: "post",
    path: "/v1/studio/differences/{difference_id}/follow-ups",
    summary: "Follow a difference",
    description:
      "S12 (spec §19: an owner and a next check): the operator who sends it follows the difference from now, whoever did before. One settled answers STATE_CONFLICT.",
    studioRoles: FINANCE,
    versioned: true,
    body: s.StudioDifferenceFollow,
    ok: { status: 200, json: s.StudioDifference },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "addStudioDifferenceProofs",
    method: "post",
    path: "/v1/studio/differences/{difference_id}/proofs",
    summary: "Attach proofs to a difference",
    description:
      "S12 (spec §16): the partner's written answer, or another proof, with a note, in any state. An upload that isn't the operator's own answers NOT_FOUND naming `proof_upload_ids`; one not ready, MEDIA_NOT_READY. A retry with the same key answers the difference as it left it.",
    studioRoles: FINANCE,
    idempotent: true,
    versioned: true,
    body: s.StudioDifferenceProofs,
    ok: { status: 201, json: s.StudioDifference },
    errors: ["MEDIA_NOT_READY"],
  },
  {
    id: "giveBackStudioDifference",
    method: "post",
    path: "/v1/studio/differences/{difference_id}/returns",
    summary: "Give back money we should never have received",
    description:
      "S12 (spec §17): once someone has looked into it, what no order holds of a debit goes back to whoever paid it: a debit nobody asked for, another sum than asked, or what's above the sum recorded, `give_back_xof` exactly. It's a refund by the rule, never more than that debit took (T39), so it isn't a correction and one person starts it; the server sends it, and S10 follows it. The difference is settled and stops holding what it held. When `give_back_xof` is absent, STATE_CONFLICT. A retry with the same key answers the difference as it left it, and never makes a second refund.",
    studioRoles: FINANCE,
    idempotent: true,
    versioned: true,
    body: s.StudioDifferenceReturn,
    ok: { status: 201, json: s.StudioDifference },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "proposeStudioDifferenceCorrection",
    method: "post",
    path: "/v1/studio/differences/{difference_id}/corrections",
    summary: "Propose a correction",
    description:
      "S12 / Ajustement (spec §16; FQ127): one of the difference's `options`, with why. It moves nothing before another person approves it, and what it holds stays held until then. A correction that isn't one of them now, or whose proof is missing, answers STATE_CONFLICT. A retry with the same key answers the difference as it left it.",
    studioRoles: FINANCE,
    idempotent: true,
    versioned: true,
    body: corrections.StudioCorrectionProposal,
    ok: { status: 201, json: s.StudioDifference },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "proposeStudioCaseCorrection",
    method: "post",
    path: "/v1/studio/support-cases/{case_id}/corrections",
    summary: "Propose who bears a payment taken back",
    description:
      "S07 (spec §17: a signed adjustment; FQ127): one of the case's `correction_options`, with why and what the shop will read. Nothing moves, and the shop reads nothing of it, before another person approves it. A case of another kind answers STATE_CONFLICT, and NOT_FOUND to finance when it isn't about money (FQ71); so does a correction that isn't one of them now, and none is while another waits. A retry with the same key answers the case as it left it.",
    studioRoles: FINANCE,
    idempotent: true,
    versioned: true,
    body: corrections.StudioCaseCorrectionProposal,
    ok: { status: 201, json: StudioSupportCase },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "decideStudioCorrection",
    method: "post",
    path: "/v1/studio/corrections/{correction_id}/decision",
    summary: "Approve or refuse a correction",
    description:
      "S12 (FQ127). Approving is another person's than whoever proposed it, else FORBIDDEN naming `decision`, where a role's refusal names nothing: our accounts change by exactly its `effect`, once; the difference is settled; or the case says who bears the payment, its shop reads it, and it resolves, unless `left_xof` waits for another correction. What the shop then owes is followed in a case of its own. What was held is freed only for a later payout (T43). Refusing is open to its author too: nothing moves, and another may be proposed. One `outdated`, or that would no longer do what was shown, answers PREVIEW_STALE and moves nothing; one already decided, or approved while `options_wait_for` is there, STATE_CONFLICT. A retry with the same key answers the same decision.",
    studioRoles: FINANCE,
    idempotent: true,
    versioned: true,
    body: corrections.StudioCorrectionDecision,
    ok: { status: 201, json: corrections.StudioCorrection },
    errors: ["STATE_CONFLICT", "PREVIEW_STALE"],
  },
  {
    id: "getStudioMoneyHealth",
    method: "get",
    path: "/v1/studio/money-health",
    summary: "Read the money's measures",
    description:
      "Spec §33: the oldest payment not settled, the partner's messages not handled, the refunds' and payouts' age, what's held, and the statements that are missing. Counts and times alone: no sum, no name.",
    studioRoles: FINANCE,
    ok: { status: 200, json: s.StudioMoneyHealth },
  },
];
