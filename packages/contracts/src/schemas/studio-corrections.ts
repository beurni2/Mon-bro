// The corrections of our accounts (spec §16, §17, §19; ux S12; F13; T40 to T43; FQ127): a difference with the
// partner that no evidence explains, or a payment the partner took back that nobody bears yet. Declared in
// Stage 4's contract, part 3 (`docs/plans/stage-4-contract.md`, whose section 3 says which correction is
// offered when). An operator picks one the server offers, with the sums it worked out, and another person
// approves it: nobody types an amount or an account.
import Type from "typebox";

import { amountXof, BranchRef, id, input, instant, noteText, totalXof, version } from "../common.ts";
import { named, opt } from "../registry.ts";
import { moneyReference, simulated } from "./payments.ts";
import { saleReference } from "./shop-money.ts";
import { HoldReason } from "./studio-payments.ts";
import { Operator } from "./studio.ts";

const reason = () => noteText(500, "Why, kept in the audit trail (spec §19).");

export const CorrectionKind = named(
  "CorrectionKind",
  "What a correction says happened. keep_ours: our record is right, whatever the partner's says, and it wrote so: nothing moves, and the same words of its open nothing again, unless they're then about money that a statement has at last or that's still to give back; but for a refund or a payout still waiting, then confirmed at our sum (`effect.confirms_xof`). match_payment: a payment of more than was asked is its order's after all (`effect.order`), while that order still waits for it, and what's above the sum asked goes back. partner_fee: the partner kept it as its fee. loss: nobody can be made to bear it, so it's written off, and neither the shop nor the buyer pays it; what a buyer received by it counts as given back to them (T39). own_money: Mon Bro itself put it at the partner, for the fees and the losses it bears, or the partner gave some of those back; it's all of money that came in for nothing of ours, and nobody else's (FQ149). shop_bears, for a payment taken back alone: the shop bears it, out of its share while the partner holds it, else as a debt, and never for more than it had. None says that the partner did or didn't move money: only its own evidence does (T34).",
  Type.Enum(["keep_ours", "match_payment", "partner_fee", "loss", "own_money", "shop_bears"]),
);

export const CorrectionOrder = named(
  "CorrectionOrder",
  "The order that money would pay for, by the reference its shop reads (« Vente »).",
  Type.Object({ id: id(), reference: saleReference() }),
);

export const CorrectionEffect = named(
  "CorrectionEffect",
  "What a correction would do, each sum worked out by the server (T43); with match_payment alone, the `order` it would pay for. It changes our accounts alone: a refund it owes leaves by the usual way, and money it frees with a later payout.",
  Type.Object({
    amount_xof: totalXof("The sum it's about; 0 with keep_ours."),
    refund_xof: amountXof("With match_payment: what's above the sum asked, owed back to its buyer."),
    shop_loses_xof: amountXof("What would come off the shop's share, not paid out yet."),
    shop_owes_xof: amountXof("What the shop would have to give back, because it was already paid."),
    lost_xof: totalXof("What would be written off as lost."),
    left_xof: amountXof("With shop_bears: what nobody would bear yet. It stays open for another correction."),
    order: opt(CorrectionOrder),
    confirms_xof: opt(
      amountXof(
        "With a refund or a payout that still waits for the partner's word: it's then confirmed (S10, S11), at our sum, this one, and at the partner's moment. Whoever approves it says that it moved. Absent when it was confirmed already, was refused, or there's none.",
        1,
      ),
    ),
    frees: Type.Array(
      Type.Object({
        sale_id: id(),
        reference: saleReference(),
        branch: BranchRef,
        share_xof: amountXof("What the shop would have of it.", 1),
        still_held_by: Type.Array(HoldReason, {
          uniqueItems: true,
          description: "The other reasons that would still hold it. Empty: nothing would, once its time comes.",
        }),
      }),
      {
        maxItems: 200,
        description:
          "Each sale it would stop holding. Empty when it holds none, or when nothing of it would be left; with own_money too, though a sale that waits for that money (`loss_to_cover`) may then be paid. Of a correction that waits, as it is now; once decided, as it was proposed.",
      },
    ),
  }),
);

export const CorrectionOption = named(
  "CorrectionOption",
  "A correction that may be proposed, and what it would do.",
  Type.Object({
    kind: CorrectionKind,
    effect: CorrectionEffect,
    needs_proof: Type.Boolean({
      description:
        "The partner's written answer has to be attached first: proposing it now answers STATE_CONFLICT. false once a proof is there, and when none is needed.",
    }),
  }),
);

export const CorrectionWait = named(
  "CorrectionWait",
  "What the partner still has to answer before anything can be corrected about a payment or one of its refunds (ADR-077): another refund (S10) or payout (S11) of the same sale, on its way; or, on a money_recovery case alone, `payment`, the payment it's about, while the partner is asked about it again or a difference about it is open (S12), before anything else is. Never the one that's to be corrected, nor one it answered already and that waits for a person too; but who bears a payment taken back waits for any refund of it still owed, one that waits for a person included, and for a payout of that sale about which a difference is open (S12). One proposed before the partner had to say more of that payment or payout waits too: nobody approves it meanwhile, and it can be refused. Nothing has to come before the correction of a payout.",
  Type.Object({
    kind: Type.Enum(["refund", "payout", "payment"]),
    id: id(),
    reference: moneyReference("Its reference."),
  }),
);

export const StudioCorrection = named(
  "StudioCorrection",
  "A correction of our accounts (S12 / Ajustement; spec §16): one person proposes it (`by`), another approves it (`decided_by`; FQ127). What it corrects never changes (T40). Finance and administration alone read one: its reasons may quote the partner.",
  Type.Object({
    id: id(),
    reference: moneyReference("The correction's reference."),
    simulated: simulated(),
    difference_id: opt(id("The difference it settles. Absent for a case's.")),
    case_id: opt(id("The money_recovery case it's about. Absent for a difference's.")),
    kind: CorrectionKind,
    effect: CorrectionEffect,
    state: Type.Enum(["proposed", "approved", "refused", "outdated"], {
      description:
        "outdated: what it would do changed before anyone approved it, such as by the partner's word, so another has to be proposed. Only `approved` moved anything.",
    }),
    reason: Type.String({ description: "Why, as whoever proposed it wrote it." }),
    shop_message: opt(Type.String({ description: "For a case: what the shop reads in its own, once approved." })),
    by: Operator,
    proposed_at: instant("When it was proposed."),
    decided_by: opt(Operator),
    decided_at: opt(instant("When it was approved or refused.")),
    decision_note: opt(Type.String({ description: "What whoever decided wrote." })),
    can_approve: Type.Boolean({
      description:
        "This operator may approve it now: it's `proposed`, by someone else (FQ127), and nothing has to come first. While `options_wait_for` is there it's false for everyone, and approving answers STATE_CONFLICT; so false alone doesn't say who proposed it (`by`). While it's `proposed`, anyone with the role may refuse it, its author included.",
    }),
    version: version(),
  }),
);

export const StudioCorrectionProposal = named(
  "StudioCorrectionProposal",
  "Propose one of the difference's `options`. No amount: the server works each out again (T43).",
  input({ kind: Type.Enum(["keep_ours", "match_payment", "partner_fee", "loss", "own_money"]), reason: reason() }),
);

export const StudioCaseCorrectionProposal = named(
  "StudioCaseCorrectionProposal",
  "Propose who bears a payment the partner took back: one of the case's `money.correction_options`. No amount: the server works it out again (T43).",
  input({
    kind: Type.Enum(["shop_bears", "loss"]),
    reason: reason(),
    shop_message: noteText(
      1000,
      "What the shop reads in its own case once approved: never the buyer's words, name or number (T9). On a case without a shop's side, such as a second debit's, the case's conclusion, which Studio alone reads.",
    ),
  }),
);

export const StudioCorrectionDecision = named(
  "StudioCorrectionDecision",
  "Approve a correction someone else proposed, or refuse one (FQ127).",
  input({
    decision: Type.Enum(["approve", "refuse"]),
    note: noteText(500, "Why, kept in the audit trail and read by whoever proposed it."),
  }),
);
