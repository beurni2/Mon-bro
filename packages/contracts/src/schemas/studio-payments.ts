// Studio's payments and refunds (spec §15 to §17, §19, §27; ux §19, §20; S09, S10, UX10; T7, T9, T13,
// T34 to T43, T56). Declared in Stage 4's contract, part 1 (`docs/plans/stage-4-contract.md`). Finance
// and administration read them, each read audited. The partner's references stand beside ours, what it
// last said beside what we hold, each with its own time; its raw messages are never here (T56), nor a
// phone number, an account number or a buyer's name (T13). No amount is typed by an operator, and
// nothing here sends a second instruction for the same money (T41, T43).
import Type from "typebox";

import { amountXof, BranchRef, id, input, instant, noteText, serverTime, timedPage, version } from "../common.ts";
import { named, opt } from "../registry.ts";
import {
  currency,
  moneyReference,
  OWED_SINCE,
  PartnerReply,
  PaymentKind,
  PaymentProduct,
  PaymentState,
  piecesOfASale,
  REFUND_AMOUNT,
  RefundReason,
  RefundState,
  simulated,
} from "./payments.ts";
import { Operator } from "./studio.ts";

const providerReference = (description: string) =>
  Type.String({
    minLength: 1,
    maxLength: 128,
    description: `${description} The partner's own: never in a buyer's or a shop's answer (T9).`,
  });

/** A case or a difference followed on its own page, by the reference to quote, and whether it's over. */
export const about = (description: string) =>
  opt(
    Type.Object(
      {
        id: id(),
        reference: moneyReference("Its reference."),
        resolved: Type.Boolean(),
      },
      { description },
    ),
  );
const buyersCase = () =>
  about(
    "The buyer's case about it (S07): one not resolved, that holds the sale's money before any other (FQ145), else the last. Absent when they opened none.",
  );

const reason = () => noteText(500, "Why, kept in the audit trail (spec §19).");

// What the partner said.

export const PartnerStatus = named(
  "PartnerStatus",
  "Where the partner says a payment, a refund or a payout stands, in our words for its own codes: pending; confirmed; failed, for good, with no money moved; reversed, it took a payment back; not_received, it never had the instruction: the server sends a refund's or a payout's once more, the very same one (T41), and one ends as failed once it has said so for two days without a break since it last left, and its statements of those days don't have it either; never a payment's again, whose buyer may have left (it ends as `failed`, and a debit that came after all is given back; T35); unknown, a code nobody mapped, so a person looks (spec §15).",
  Type.Enum(["pending", "confirmed", "failed", "reversed", "not_received", "unknown"]),
);

export const PartnerWord = named(
  "PartnerWord",
  "The last the partner said of it, apart from the state we hold: the two can differ while it's being looked into (ux §19).",
  Type.Object({
    status: PartnerStatus,
    heard_at: instant("When it reached us."),
    effective_at: opt(instant("When the partner says it happened, which may be earlier (spec §15).")),
  }),
);

export const MoneyEventKind = named(
  "MoneyEventKind",
  "One step in the history of a payment, a refund or a payout: created; sent; heard, a message the partner sent by itself; asked, we asked it; answered, what it then said; no_answer, it said nothing in time; confirmed; failed; reversed; cancelled; followed, someone follows it; relaunched, another refund took its place.",
  Type.Enum([
    "created",
    "sent",
    "heard",
    "asked",
    "answered",
    "no_answer",
    "confirmed",
    "failed",
    "reversed",
    "cancelled",
    "followed",
    "relaunched",
  ]),
);

export const MoneyEvent = named(
  "MoneyEvent",
  "One step, in order (S10 / Historique). The partner's own message is never here, only what it says (T56).",
  Type.Object({
    kind: MoneyEventKind,
    at: instant("When it was recorded."),
    said: opt(PartnerStatus),
    effective_at: opt(instant("When the partner says it happened.")),
    amount_xof: opt(
      amountXof("The amount the partner named, when it named one. With a payout's `sent`: what it sends."),
    ),
    by: opt(Operator),
    note: opt(Type.String({ description: "The operator's reason or note." })),
  }),
);

// The shop's share of an order, before any payout exists.

export const HoldReason = named(
  "HoldReason",
  "Why a shop's money can't be paid out (T42): dispute, a case holds it; partner_difference, our record and the partner's disagree, or its answer is still to be asked; account_not_verified, no payout account the partner has verified; shop_restricted, the shop isn't approved or is restricted (S03), or the branch is suspended (S14); refund_open, a refund of the same order isn't settled; payment_reversed, the partner took the payment back; loss_to_cover, its money left the partner by a loss that Mon Bro bears, and Mon Bro hasn't put as much back yet, the oldest first (FQ149). No shop reads that one: it reads partner_difference.",
  Type.Enum([
    "dispute",
    "partner_difference",
    "account_not_verified",
    "shop_restricted",
    "refund_open",
    "payment_reversed",
    "loss_to_cover",
  ]),
);

export const ShareState = named(
  "ShareState",
  "Where the shop's share of an order is: undecided, no final price yet; waiting, for the pickup or the time after it (FQ125); held, for the reasons beside it; payable; in_payout, in one that reads `sent` or `to_verify`; paid, on the partner's word (T34); none, all of it goes back to the buyer.",
  Type.Enum(["undecided", "waiting", "held", "payable", "in_payout", "paid", "none"]),
);

export const ShopShare = named(
  "ShopShare",
  "The shop's share of an order's money at the partner, apart from the buyer's. Nothing releases it by hand (T43).",
  Type.Object({
    amount_xof: amountXof("The share: 0 while undecided, and when there's none."),
    state: ShareState,
    reasons: Type.Array(HoldReason, {
      uniqueItems: true,
      description: "Every reason that holds it now, never only the first. Empty when none does.",
    }),
    payable_from: opt(
      instant("With `waiting`, once handed over: when it becomes payable if nothing holds it by then (FQ125)."),
    ),
  }),
);

export const PaidOrderState = named(
  "PaidOrderState",
  "What a payment pays for, apart from the payment itself (spec §27): open; successful, its final price is set; failed, the minimum wasn't met; cancelled.",
  Type.Enum(["open", "successful", "failed", "cancelled"]),
);

export const StudioPaidOrder = named(
  "StudioPaidOrder",
  "The order a payment is for: its product and branch as accepted, its prices, its pickup and the shop's share.",
  Type.Object({
    id: id(),
    reference: moneyReference(
      "The order's own, as its shop reads it (« Vente »). Never the payment's, nor a pickup code.",
    ),
    state: PaidOrderState,
    for: PaymentProduct,
    campaign_id: opt(id("The Plan d’offre it comes from (S06). Absent for a purchase of another origin.")),
    maximum_price_xof: amountXof("The highest price accepted, for all its pieces (`for.quantity`).", 1),
    final_price_xof: opt(
      amountXof("Its final price, once set (T36): for all its pieces, so a plan's « Prix final » times them.", 1),
    ),
    collected_at: opt(instant("When it was handed over.")),
    share: ShopShare,
  }),
);

// Of a refund or a payout that the partner never had.

export const NextSending = named(
  "NextSending",
  "Whether a refund or a payout sent leaves again, while the partner's last word is that it has nothing of it (T41). again: an hour after it left, the server asks once more, and if it's still so sends the very same one, by itself. kept: not while something here keeps it, a payout's `kept_by`, or the refund's payment, its `difference` or its shop's money (`awaiting_recovery`); then as `again`. none: it doesn't, since it left twice, or its shop is paid on another account now, or the partner had told us of it before (`mismatch`). Once the partner has said so for two days without a break, and its statements too, it's closed (`refused`), but for a refund that waits for its shop's money. A payout closed already that the partner has told us of since, and has nothing of again, is `none` too.",
  Type.Enum(["again", "kept", "none"]),
);
/** On a refund and on a payout. */
export const NO_TRACE =
  "Whether the partner has no trace of it (T41; F13). With `refused`: when it was closed, the partner had refused nothing; it had said for two days without a break that it had nothing of it, with its statements of those days here and nothing of it in them. False for one that a message of the partner's said it refused, even with no trace of it since. With `mismatch`: the partner had told us of it before, never that it was done, and says now that it has nothing of it. False for any other, `next_sending` or not, and once the partner says of one closed so that it failed.";

// Refunds (S10).

export const RefundTrouble = named(
  "RefundTrouble",
  "Why a refund is to be checked: refused, the partner says it failed for good, or has no trace of it (`no_trace` tells which); unknown_status, it answered a code nobody mapped (spec §15); mismatch, it confirms another sum, currency or reference than asked (T34), has no trace of one it had told us of (`no_trace`), or has said something of one that was closed, until its record settles it; late, nothing else is wrong than FQ126's time. Always with `to_verify`; `mismatch` also with `confirmed` or `cancelled`, when the partner's record says otherwise than how it ended. A refund whose shop's money is awaited has none.",
  Type.Enum(["refused", "unknown_status", "mismatch", "late"]),
);

const refundFields = {
  id: id(),
  reference: moneyReference("The refund's reference: its own, not a case's."),
  payment_id: id(),
  payment_reference: moneyReference("The payment it gives back from."),
  simulated: simulated(),
  amount_xof: amountXof(REFUND_AMOUNT, 1),
  reason: RefundReason,
  state: RefundState,
  awaiting_recovery: Type.Boolean({
    description: "With `due`: it leaves only once the shop's money is back at the partner (FQ128). It isn't late.",
  }),
  late: Type.Boolean({ description: "FQ126's 24 hours passed without the partner's confirmation." }),
  trouble: opt(RefundTrouble),
  no_trace: Type.Boolean({ description: NO_TRACE }),
  product_title: opt(Type.String({ description: "Absent for a debit no order explains." })),
  quantity: opt(piecesOfASale()),
  branch: opt(BranchRef),
  partner: opt(PartnerWord),
  assignee: opt(Operator),
  next_check_at: opt(instant("When whoever follows it looks again.")),
  owed_since: instant(OWED_SINCE),
  updated_at: instant("When it last changed."),
};

export const StudioRefundSummary = named(
  "StudioRefundSummary",
  "A refund in Studio's list (S10): what's owed, where it stands, what the partner last said and who follows it.",
  Type.Object(refundFields),
);

export const StudioRefundPage = timedPage(
  "StudioRefundPage",
  "Studio's refunds: the oldest owed first, then id; with only finished states asked (`confirmed`, `cancelled`), the last changed first, then id.",
  StudioRefundSummary,
);

export const YourPart = named(
  "YourPart",
  "Absent for nearly everyone. The operator who reads this has a part in its money (FQ150): `buyer`, they made that purchase, or have a place in that plan; `shop`, they hold a role at that shop now. They read it all, and every step that decides about it is another person's: FORBIDDEN naming it, whatever else says that the step is open.",
  Type.Enum(["buyer", "shop"]),
);

export const StudioRefund = named(
  "StudioRefund",
  "One refund as finance reads it (S10): why it's owed, what was asked of the partner, what it answered, and the one next step allowed. Every sum is given: Studio subtracts none (T38).",
  Type.Object({
    ...refundFields,
    currency: currency(),
    provider_reference: opt(providerReference("The refund's reference at the partner.")),
    received_xof: amountXof("What the partner took for that payment, fees included."),
    fees_xof: amountXof("The buyer's fees in it."),
    final_price_xof: opt(amountXof("The order's final price, once set: for all its pieces.", 1)),
    confirmed_back_xof: amountXof(
      "What already went back from that payment, on the partner's word, this one included.",
    ),
    refund_owed_xof: amountXof("What's still to give back from it: every refund not settled, this one included."),
    taken_back_xof: amountXof("What the partner took back of it by itself (`reversed`): that isn't owed twice."),
    still_refundable_xof: amountXof(
      "What could go back beyond all that: `received_xof` less the four sums above it, the final price apart, so the fees never go back by this count. Never below 0 (T39; spec §17).",
    ),
    case: buyersCase(),
    difference: about(
      "The difference with the partner about it, or one that makes it wait because the partner may hold less of its payment than we count, or because it may be about it (`next_sending`), where it's settled (S12): the one not settled, else the last. Absent when there was none.",
    ),
    sent_at: opt(instant("When the partner was first asked. Never with `due`.")),
    confirmed_at: opt(instant("With `confirmed`: when the partner says the buyer had it.")),
    history: Type.Array(MoneyEvent, { description: "The oldest first." }),
    replaces: opt(id("The refund it took the place of.")),
    replaced_by: opt(id("The refund that took its place.")),
    next_sending: opt(NextSending),
    can_check: Type.Boolean({
      description:
        "Asking the partner about this very instruction is the next step: it was sent, and isn't settled, or the partner says otherwise than how it ended. Never with `can_resend`.",
    }),
    can_resend: Type.Boolean({
      description:
        "Another may be made for the same sum: this one failed for good, or the partner has no trace of it, and gave nothing back, and the payment still holds that sum, neither taken back by the partner nor under check, for any refund of it (T39, T41). Never true while this one's outcome isn't known.",
    }),
    your_part: opt(YourPart),
    version: version(),
    server_time: serverTime(),
  }),
);

export const StudioRefundReconcile = named(
  "StudioRefundReconcile",
  "Ask the partner about this very instruction (spec §17, §30; UX10). It never sends another (T41).",
  input({ reason: reason() }),
);

export const StudioRefundCheck = named(
  "StudioRefundCheck",
  "What the partner answered about this same instruction, and the refund as it is now.",
  Type.Object({ reply: PartnerReply, refund: StudioRefund }),
);

export const StudioRefundFollow = named(
  "StudioRefundFollow",
  "Follow a refund, as the operator who sends this, and say when to look again (spec §19: an owner and a next check).",
  input({
    next_check_at: instant("When to look again: after now by the server's clock, and within 30 days."),
    note: opt(noteText(1000, "What was learned, for Studio alone.")),
  }),
);

export const StudioRefundRelaunch = named(
  "StudioRefundRelaunch",
  "Make another refund for the same sum, once the partner said this one gave nothing back (T41; spec §19).",
  input({ reason: reason() }),
);

// Payments (S09).

export const PaymentTrouble = named(
  "PaymentTrouble",
  "Why a payment is to be checked: no_answer, nothing from the partner in FQ25's ten minutes; answers_disagree; wrong_amount, it took another sum than asked (F13); not_asked, a debit we never asked for; unknown_status, it answered a code nobody mapped (spec §15); mismatch, it names another currency, shop or reference than ours (T56), and once its record has named another shop for a day, or none, `for_another_shop` says so, `received_xof` has what it took, and its difference offers to give it back (F13); taken_back, it took back a payment it had confirmed, and who bears it isn't settled (spec §17).",
  Type.Enum(["no_answer", "answers_disagree", "wrong_amount", "not_asked", "unknown_status", "mismatch", "taken_back"]),
);

const troubleFields = {
  trouble: PaymentTrouble,
  since: instant("Since when."),
  waits_for: Type.Enum(["partner", "operator"], {
    description: "Who acts next: the partner, whom the server keeps asking, or someone here (studio §9.1).",
  }),
};

export const StudioPaymentToCheck = named(
  "StudioPaymentToCheck",
  "A payment in S09's « À vérifier »: what's wrong, since when, what the partner last said and who acts next.",
  Type.Object({
    id: id(),
    reference: moneyReference("The payment's reference."),
    simulated: simulated(),
    state: PaymentState,
    ...troubleFields,
    asked_xof: opt(amountXof("What was asked, fees included. Absent for a debit we never asked for.", 1)),
    received_xof: opt(amountXof("What the partner says it took.")),
    branch: opt(BranchRef),
    partner: opt(PartnerWord),
  }),
);

export const StudioPaymentToCheckPage = timedPage(
  "StudioPaymentToCheckPage",
  "The payments to check: those someone here must act on first, then the oldest, then id. Empty is « Aucun paiement à vérifier », never the result of a search.",
  StudioPaymentToCheck,
);

export const StudioPayment = named(
  "StudioPayment",
  "One payment as finance reads it (S09): the money, whether it has a place, and what it's for, apart (ux §19). Its buyer only by their account's reference (T13).",
  Type.Object({
    id: id(),
    reference: moneyReference("Ours: one for one instruction (T33)."),
    provider_reference: opt(providerReference("The transaction's reference at the partner.")),
    account_reference: opt(
      moneyReference("The buyer's account, to copy (spec §24). Absent for a debit we never asked for."),
    ),
    kind: opt(PaymentKind),
    state: PaymentState,
    simulated: simulated(),
    currency: currency(),
    amount_xof: opt(amountXof("What was asked for the product. Absent for a debit we never asked for.", 1)),
    fees_xof: opt(amountXof("The buyer's fees, asked with it.")),
    received_xof: opt(amountXof("What the partner says it took, fees included.")),
    for_another_shop: opt(
      Type.Literal(true, {
        description:
          "The partner took it under our reference for another shop than its sale's, or for one it doesn't name (F13): it pays for nothing, and goes back. Absent otherwise.",
      }),
    ),
    network: opt(Type.String({ description: "The network, by its name, as the partner says it." })),
    partner: opt(PartnerWord),
    has_place: Type.Boolean({
      description:
        "Whether it serves its order, even one that later fails. false until it's `confirmed`, once it's `reversed`, and for one confirmed too late, twice or unasked: « Débit sans place » is `confirmed` with this false, and all of it goes back (T35).",
    }),
    repeats: opt(id("With a second debit for one instruction: the payment it repeats.")),
    order: opt(StudioPaidOrder),
    case: buyersCase(),
    recovery_case: about(
      "The money_recovery case about it (S07): the last opened of those not resolved, else the last. There may be two, one for what the partner took back and one for what the shop owes. Absent when the server opened none.",
    ),
    difference: about(
      "The difference with the partner about it or about its refund (S12), where it's settled: the one not settled, else the last. Absent when there was none.",
    ),
    refunds: Type.Array(StudioRefundSummary, { description: "The oldest first." }),
    confirmed_back_xof: amountXof("What went back, on the partner's word."),
    refund_owed_xof: amountXof("What's still to give back."),
    taken_back_xof: opt(amountXof("With `reversed`: what the partner took back by itself.", 1)),
    check: opt(Type.Object(troubleFields, { description: "What's to be checked about it. Absent when nothing is." })),
    history: Type.Array(MoneyEvent, { description: "The oldest first." }),
    can_check: Type.Boolean({
      description:
        "Asking the partner about this very payment is allowed now: `pending` or `to_verify`, while it may still say how it ends. False when only someone here can settle it: another amount than asked, or a debit nobody asked for.",
    }),
    started_at: opt(instant("When it was started. Absent for a debit we never asked for.")),
    confirmed_at: opt(
      instant(
        "With `confirmed` or `reversed`: when the partner says the money was taken. Before, `partner` has its word.",
      ),
    ),
    reversed_at: opt(instant("With `reversed`: when the partner says it took it back.")),
    updated_at: instant("When it last changed."),
    server_time: serverTime(),
  }),
);

export const StudioPaymentCheck = named(
  "StudioPaymentCheck",
  "What the partner answered about this same payment, and the payment as it is now.",
  Type.Object({ reply: PartnerReply, payment: StudioPayment }),
);

export const StudioPaymentSearch = named(
  "StudioPaymentSearch",
  "Find payments by one whole reference (S09): the payment's, a refund's, the partner's for either, the order's as its shop reads it, or the buyer's account's. Ours are found in any letter case, with or without the hyphen; the partner's, exactly as given; a text that could be either is looked for as both. Never a part of one, a number or a name (T13), nor a shop's: its page and its payouts lead there. Sent in this body, never in a path or a query string.",
  input({
    reference: Type.String({ minLength: 4, maxLength: 128, pattern: "^\\S(?:.*\\S)?$", description: "As pasted." }),
  }),
);

export const StudioPaymentFound = named(
  "StudioPaymentFound",
  "A payment a search found, enough to tell it from the others.",
  Type.Object({
    id: id(),
    reference: moneyReference("The payment's reference."),
    simulated: simulated(),
    kind: opt(PaymentKind),
    state: PaymentState,
    amount_xof: opt(amountXof("What was asked for the product.", 1)),
    received_xof: opt(amountXof("What the partner says it took.")),
    product_title: opt(Type.String()),
    quantity: opt(piecesOfASale()),
    branch: opt(BranchRef),
    refund_state: opt(RefundState),
    started_at: opt(instant("When it was started.")),
    updated_at: instant("When it last changed."),
  }),
);

export const StudioPaymentSearchResult = named(
  "StudioPaymentSearchResult",
  "The payments the reference names: one, an order's, or an account's, the last first and 50 at most. Empty when nothing matches, whatever exists nearby (T7).",
  Type.Object({
    items: Type.Array(StudioPaymentFound, { maxItems: 50 }),
    more: Type.Boolean({ description: "The reference names more than those here." }),
    server_time: serverTime(),
  }),
);
