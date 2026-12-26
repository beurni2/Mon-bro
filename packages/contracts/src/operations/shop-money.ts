// A branch's money, its payouts, the account that receives them, and the shop's cases (spec §12, §16 to §18,
// §32; ux §15; M18, M19; T6, T7, T9, T13, T14, T20, T34, T42, T43; FQ125, FQ128, FQ129). Declared in Stage 4's
// contract, part 2 (`docs/plans/stage-4-contract.md`), built in `api/st4-disputes`, `api/st4-payout-account`
// and `api/st4-shop-finances`. Every call names its branch, and answers that branch's alone (T20). No
// operation here pays out, gives back or releases a sum (T43), and none takes an amount (T32).
import Type from "typebox";

import { pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as c from "../schemas/shop-cases.ts";
import * as m from "../schemas/shop-money.ts";

export const SHOP_MONEY_OPERATIONS: Operation[] = [
  {
    id: "getBranchFinances",
    method: "get",
    path: "/v1/branches/{branch_id}/finances",
    summary: "Read the branch's money",
    description:
      "« Argent de la boutique » (M18; spec §18), for the owner and the finance role at the branch, holding `view_settlements`: what the partner still holds for it, by what becomes of it, what it paid out, and what the shop has to give back. This branch's sums alone, though one account receives every branch's payouts (T20). Other staff there get FORBIDDEN.",
    ok: { status: 200, json: m.BranchFinances },
    errors: ["FORBIDDEN"],
  },
  {
    id: "listBranchBlockedSales",
    method: "get",
    path: "/v1/branches/{branch_id}/blocked-sales",
    summary: "List the branch's blocked sales",
    description:
      "M18 / Bloqué, for staff holding `view_settlements`: the sales `BranchFinances.blocked_xof` adds up, each with every reason. One still waiting for its pickup, held only by what blocks every sale (`blocked_for_all`), isn't there yet. Never the customer, nor their words or payment (T9). Other staff there get FORBIDDEN.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: m.BranchBlockedSalePage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "listBranchPayouts",
    method: "get",
    path: "/v1/branches/{branch_id}/payouts",
    summary: "List the branch's payouts",
    description:
      "M18's payouts, for staff holding `view_settlements`: with `state`, only those of the states asked (`state=paid`: those « Montant réglé » is made of); without, all. Other staff there get FORBIDDEN.",
    query: Type.Object({
      state: opt(
        Type.Array(m.PayoutState, { minItems: 1, maxItems: 5, uniqueItems: true, description: "Only these states." }),
      ),
      ...pageQuery,
    }),
    ok: { status: 200, json: m.BranchPayoutPage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getBranchPayout",
    method: "get",
    path: "/v1/branches/{branch_id}/payouts/{payout_id}",
    summary: "Read a payout",
    description:
      "For staff holding `view_settlements`: one payout of the branch and the sales it pays. Other staff there get FORBIDDEN; another branch's payout, NOT_FOUND (T7).",
    ok: { status: 200, json: m.BranchPayout },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getPayoutAccount",
    method: "get",
    path: "/v1/merchants/{merchant_id}/payout-account",
    summary: "Read the payout account",
    description:
      "« Compte de versement » (M18; FQ129), for the shop's owners and for anyone holding `view_settlements` at one of its branches: the account by its last two digits, whether the partner has checked it, and until when payouts wait (T13). Other staff of the shop get FORBIDDEN.",
    ok: { status: 200, json: m.PayoutAccountView },
    errors: ["FORBIDDEN"],
  },
  {
    id: "requestPayoutAccountCode",
    method: "post",
    path: "/v1/merchants/{merchant_id}/payout-account/codes",
    summary: "Send the code that changes the payout account",
    description:
      "For an owner of the shop alone (FQ129; spec §32: step-up verification): sends six digits by SMS to that owner's own sign-in number, for this change and nothing else. A sign-in code doesn't work in its place, nor this one to sign in. It's stored as a hash, bound to the installation that asked, and replaces the last one asked for; codes, resends and wrong tries are limited as a sign-in's are, and count apart from them (T21). Other staff of the shop get FORBIDDEN first; then a shop not verified yet, STATE_CONFLICT, since the account must be in the verified name, and so does any shop while no payment partner is there to pay it: `networks` is empty, and no code is sent. In `dev`, only listed test numbers receive a code.",
    body: m.PayoutAccountCodeRequest,
    ok: { status: 202, json: m.PayoutAccountCode },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "changePayoutAccount",
    method: "post",
    path: "/v1/merchants/{merchant_id}/payout-account/changes",
    summary: "Give or change the payout account",
    description:
      "« Changer de numéro » (M18; FQ129), for an owner of the shop alone, with the code just sent to them: the account reads `checking`, no payout goes to any account until the partner has confirmed this one and 72 hours have passed, and a payout already sent goes on. A newer change replaces one still being checked. Every owner reads it, and it's audited. In this order: other staff of the shop, FORBIDDEN; a shop not verified yet, STATE_CONFLICT; a network the partner doesn't pay out to, or a holder whose name isn't verified, INVALID_REQUEST naming `network_id` or `holder`; a wrong code, or one asked for by another owner, for another shop or from another installation, CODE_INVALID; one expired, replaced or used, CODE_EXPIRED. The request's record digests its body with the code and the number replaced by keyed digests, so none is kept in clear (T13). A retry with the same key answers the account as that change left it.",
    idempotent: true,
    body: m.PayoutAccountChange,
    ok: { status: 201, json: m.PayoutAccountView },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "CODE_INVALID", "CODE_EXPIRED"],
  },
  {
    id: "listBranchCases",
    method: "get",
    path: "/v1/branches/{branch_id}/support-cases",
    summary: "List the shop's cases",
    description:
      "« Assistance » in Boutique (M19): the branch's cases the caller may read. An owner reads them all; a manager, holding `manage_branches`, those about a sale, a dispute, a payment taken back or a restriction; a finance role, holding `view_settlements`, those about a payout. Staff with neither get FORBIDDEN.",
    query: Type.Object({ state: opt(c.BranchCaseState), ...pageQuery }),
    ok: { status: 200, json: c.BranchCasePage },
    errors: ["FORBIDDEN"],
  },
  {
    id: "createBranchCase",
    method: "post",
    path: "/v1/branches/{branch_id}/support-cases",
    summary: "Open a case for the shop",
    description:
      "M19 / Nouveau dossier (spec §17): a case about a sale or the restriction in force, for an owner or a manager; about a payout, for an owner or a finance role; anyone else at the branch gets FORBIDDEN. It holds no money and moves none. A sale, a payout or an upload that isn't this branch's or the caller's answers NOT_FOUND naming it (T7); a photo not ready, MEDIA_NOT_READY; no restriction in force, a payout still `preparing`, or a subject that already has a case of this branch's not resolved, a dispute included, STATE_CONFLICT: add to that one. A retry with the same key answers the case it opened.",
    idempotent: true,
    body: c.BranchCaseCreate,
    ok: { status: 201, json: c.BranchCase },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "getBranchCase",
    method: "get",
    path: "/v1/branches/{branch_id}/support-cases/{case_id}",
    summary: "Read one of the shop's cases",
    description:
      "M19, for whoever `listBranchCases` gives it to: the sale or the payout, Mon Bro's question and until when it waits, the shop's own words and photos (T14), the decision and the appeal. A case of the branch that isn't the caller's to read, another branch's, a customer's or Studio's answers NOT_FOUND (T7, T9). Staff who may read no case there get FORBIDDEN.",
    ok: { status: 200, json: c.BranchCase },
    errors: ["FORBIDDEN"],
  },
  {
    id: "addBranchCaseMessage",
    method: "post",
    path: "/v1/branches/{branch_id}/support-cases/{case_id}/messages",
    summary: "Answer Mon Bro, or add to the shop's case",
    description:
      "« Envoyer ma réponse » (M19), for whoever may read the case: words, photos or both. It answers the question that waits, if there's one, its time passed or not. The customer never reads it. An upload not the caller's answers NOT_FOUND naming it; a photo not ready, MEDIA_NOT_READY; a case the shop can't add to any more (`can_add`), STATE_CONFLICT. A retry with the same key answers the case as it left it, and sends nothing twice (T54).",
    idempotent: true,
    body: c.BranchCaseMessageCreate,
    ok: { status: 201, json: c.BranchCase },
    errors: ["FORBIDDEN", "STATE_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "appealBranchCase",
    method: "post",
    path: "/v1/branches/{branch_id}/support-cases/{case_id}/appeal",
    summary: "Contest a decision",
    description:
      "« Contester cette décision » (M19; spec §17; FQ128), once, for an owner or a manager: only while `can_appeal`, else STATE_CONFLICT. It's read, answered and kept, and moves no money: what it contests was given back to the customer, or will be once the shop's money is back, or was taken back by the partner (loss_to_shop). A retry with the same key answers the case as it left it.",
    idempotent: true,
    body: c.BranchCaseAppeal,
    ok: { status: 201, json: c.BranchCase },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
];
