// Payments and refunds (spec §11, §13, §15, §17, §27, §30; ux §15; B28; T9, T13, T33 to T41, T44, T56).
// Declared in Stage 4's contract, part 1 (`docs/plans/stage-4-contract.md`). A buyer reads their own
// payments by our references: never the partner's reference, nor an account of the journal (T9). Only
// the partner's evidence makes a state `confirmed` (T34), and the simulated partner's money says so in
// every answer (T44). Studio's side is in studio-payments.ts.
import Type from "typebox";

import { amountXof, BranchRef, id, instant, serverTime, timedPage } from "../common.ts";
import { named, opt } from "../registry.ts";
import { CatalogVariantSummary, ItemCondition } from "./catalog.ts";

/** A reference of ours, as every other: random, short enough to read aloud. */
export const moneyReference = (description: string) =>
  Type.String({
    pattern: "^[A-Z0-9]{4}-[A-Z0-9]{4}$",
    description: `${description} Random: it names nothing else and is never a secret (T13).`,
  });

/** What every record of money says of its partner (T44). */
export const simulated = () =>
  Type.Boolean({
    description:
      "The simulated partner's money: shown with « Simulation — aucun argent réel » wherever it appears (T44; ADR-009). The screens take that label from this field alone.",
  });

export const currency = () => Type.Literal("XOF", { description: "The amounts' currency (T38)." });

export const PaymentKind = named(
  "PaymentKind",
  "deposit: an acompte, the rest paid at pickup; full: the highest price paid in advance, the difference given back (spec §13).",
  Type.Enum(["deposit", "full"]),
);

export const PaymentState = named(
  "PaymentState",
  "pending: the partner hasn't answered yet; to_verify: no answer in time, answers that disagree, another sum than asked, or a debit nobody asked for (« Ton paiement est en cours de vérification. Ne paie pas une deuxième fois. »); confirmed: the partner's own evidence says the money was taken, and nothing about it is in doubt (T34); failed: it says none was; reversed: it took back a payment it had confirmed. One looked into becomes `confirmed` too, matched to its order or all of it owed back: `has_place` tells which. The end of a hold changes none of them (T35).",
  Type.Enum(["pending", "to_verify", "confirmed", "failed", "reversed"]),
);

export const RefundState = named(
  "RefundState",
  "due: owed, and not at the partner: not sent yet, or never received and sent again; in_progress: the partner was asked (« Remboursement en cours »); confirmed: the partner's evidence says the buyer has it, the only state that reads « remboursé » (T34); to_verify: late, refused by the partner, or answered in a way someone must read (« Remboursement à vérifier »; FQ126); cancelled: closed with nothing given back, because the partner took the payment back first, or because another refund took its place (T41).",
  Type.Enum(["due", "in_progress", "confirmed", "to_verify", "cancelled"]),
);

export const RefundReason = named(
  "RefundReason",
  "Why money goes back (spec §13): price_difference, paid more than the final price; minimum_not_met; seller_cancelled, the shop cancelled its Plan d’offre; plan_cancelled, Mon Bro cancelled it (S06); buyer_cancelled; not_supplied, the shop can't supply; no_place, a payment that came too late or twice; amount_mismatch, not the amount asked; not_asked, a debit Mon Bro never asked for, which no buyer reads, or one taken for another shop than its sale’s (F13); dispute, decided for the buyer (FQ128).",
  Type.Enum([
    "price_difference",
    "minimum_not_met",
    "seller_cancelled",
    "plan_cancelled",
    "buyer_cancelled",
    "not_supplied",
    "no_place",
    "amount_mismatch",
    "not_asked",
    "dispute",
  ]),
);

export const PaymentProblem = named(
  "PaymentProblem",
  "What a buyer reports about a payment (spec §17): not_confirmed, the money left their account and Mon Bro doesn't say so; refund_missing; not_supplied, the shop doesn't have the product or won't hand it over; asked_more, it asks more than agreed; defective; different, not what was agreed; other. The four about the shop hold its money for this order until the case is decided (T42), but for one that comes once the product was found supplied as agreed on a report made since its pickup (FQ145).",
  Type.Enum(["not_confirmed", "refund_missing", "not_supplied", "asked_more", "defective", "different", "other"]),
);

/** On a payment, its order and the case about them. */
export const piecesOfASale = () =>
  Type.Integer({
    minimum: 1,
    description:
      "How many pieces of it the buyer took, in a Plan d'offre too (ADR-095). Every price and amount beside it is for them all. Always sent for a sale; optional until every page reads it.",
  });

export const PaymentProduct = named(
  "PaymentProduct",
  "What a payment is for: the product, its version and its condition, how many, and the shop's branch, kept as they were accepted (T59).",
  Type.Object({
    variant: CatalogVariantSummary,
    catalog_version: Type.Integer({ minimum: 1 }),
    condition: ItemCondition,
    quantity: opt(piecesOfASale()),
    branch: BranchRef,
  }),
);

/** The buyer's and Studio's refunds say these the same way. */
export const REFUND_AMOUNT =
  "What goes back. The buyer's fees are in it when the payment gave no place, and otherwise only if the partner's contract gives them back (spec §15): the simulation has none.";
export const OWED_SINCE =
  "Since when it's owed: FQ126's 24 hours run from it, or, for one that waited for the shop's money, from the day all of it was back. One made again after a refusal keeps the first one's.";

export const Refund = named(
  "Refund",
  "Money going back to the buyer for one payment, as its buyer reads it.",
  Type.Object({
    id: id(),
    reference: moneyReference("The refund's reference, to quote to Mon Bro."),
    amount_xof: amountXof(REFUND_AMOUNT, 1),
    reason: RefundReason,
    state: RefundState,
    late: Type.Boolean({
      description:
        "FQ126's 24 hours passed without the partner's confirmation: only then is it said to be late. Always with `to_verify`, which has other reasons too.",
    }),
    awaiting_recovery: Type.Boolean({
      description:
        "Decided, but the shop was already paid: it leaves only once that money is back at the partner (FQ128). Always with `due`, and never said to be on its way.",
    }),
    owed_since: instant(OWED_SINCE),
    sent_at: opt(instant("When the partner was first asked. Never with `due`.")),
    confirmed_at: opt(instant("With `confirmed`: when the partner says the buyer had it.")),
  }),
);

const paymentFields = {
  id: id(),
  reference: moneyReference(
    "The payment's own reference: one for one instruction to the partner, whatever is pressed again (T33). A second debit the partner makes for it is a payment of its own, with a reference of its own.",
  ),
  kind: PaymentKind,
  state: PaymentState,
  simulated: simulated(),
  currency: currency(),
  for: PaymentProduct,
  network: opt(
    Type.String({
      description: "The mobile money network, by its name, as the partner says it. Absent until then. Never a number.",
    }),
  ),
  amount_xof: amountXof("What was asked for the product: the deposit, or the highest price.", 1),
  fees_xof: amountXof("The buyer's fees, asked with it: 0 when there are none."),
  has_place: Type.Boolean({
    description:
      "Whether this payment serves its order, even one that later fails. false until it's `confirmed`, once it's `reversed`, and for one confirmed too late or twice: only then, `confirmed` without a place, does all of it go back (T35).",
  }),
  started_at: instant("When it was started."),
  confirmed_at: opt(instant("With `confirmed` or `reversed`: when the partner says the money was taken.")),
  refunded_xof: amountXof("What the partner confirmed it gave back, over all its refunds."),
  refund_owed_xof: amountXof("What's still to give back: its refunds neither confirmed nor cancelled."),
};

export const PaymentSummary = named(
  "PaymentSummary",
  "A payment in its buyer's list (B28): its type, amount, shop, date and where it stands. Its refunds are never rows of their own.",
  Type.Object({
    ...paymentFields,
    refund_state: opt(RefundState),
  }),
);

export const PaymentPage = timedPage(
  "PaymentPage",
  "Mes paiements: the last started first, then id. `refund_state` is the least settled of a payment's refunds, in this order: to_verify, due, in_progress, confirmed, so a sum not sent yet is never said to be on its way (T34); absent when it has none, or when each was cancelled. The amount beside it is `refund_owed_xof` until it's `confirmed`, then `refunded_xof`.",
  PaymentSummary,
);

export const Payment = named(
  "Payment",
  "One payment, for its buyer alone (B28): what was taken, what went back, what's left to pay at pickup. Each its own line, never one sum (T38).",
  Type.Object({
    ...paymentFields,
    received_xof: opt(
      amountXof(
        "What the partner says it took, fees included. Absent until it says so; it may differ from what was asked.",
      ),
    ),
    final_price_xof: opt(
      amountXof(
        "The order's final price, once set: it never changes (T36). For all its pieces (`for.quantity`), as every amount here.",
        1,
      ),
    ),
    pickup_balance_xof: opt(
      amountXof(
        "What's left to pay at the shop: the final price less the deposit, 0 for a full payment. Absent until there's a final price, once the product was handed over or the order ended without it, and whenever `has_place` is false.",
      ),
    ),
    refunds: Type.Array(Refund, {
      description: "The oldest first. One that another replaced isn't here: the buyer is owed one sum, once.",
    }),
    problems: Type.Array(PaymentProblem, {
      uniqueItems: true,
      description:
        "What a case may be opened for now (`createSupportCase`), the likeliest first. Before the pickup days of its plan, neither `defective` nor `different`: nobody has seen the product yet. While `case_id` leads to one: nothing more, or the problems with the shop alone when that case is about something else, since only they hold its money (FQ130).",
    }),
    case_id: opt(
      id(
        "« Suivre mon dossier »: the buyer's case about this payment, while it isn't resolved, or while the refund it decided waits for the shop's money (`awaiting_recovery`). Of two, the one about the shop.",
      ),
    ),
    campaign_id: opt(id("The Plan d'offre it was made for (`getMyCampaign`).")),
    purchase_id: opt(id("The purchase it belongs to, once its plan has succeeded with it.")),
    pay_url: opt(
      Type.String({
        format: "uri",
        pattern: "^https://",
        maxLength: 2_048,
        description:
          "Where the buyer pays: the page the partner gave for this payment, to open as it is. Only while the payment is `pending` and its place is `paying` (`getMyCampaign`). So it's absent for a moment after joining, until the partner gives it, and for good from the end of the five minutes, the plan's close, the buyer's leaving or the partner's answer, another sum than asked included: nobody is sent to pay for a place that may be gone, nor twice (T35). `can_check` doesn't depend on it. Opening it, or coming back from it, confirms nothing (T34).",
      }),
    ),
    can_check: Type.Boolean({
      description:
        "« Vérifier le statut » may ask the partner again (`checkPaymentAttempt`): the state is `pending` or `to_verify`, and the partner may still say how it ends. False when only Mon Bro can settle it, as with another amount than asked.",
    }),
    server_time: serverTime(),
  }),
);

export const PartnerReply = named(
  "PartnerReply",
  "What came of asking the partner again: answered, it said where things stand; unreachable, no answer in time, so nothing changed; asked_recently, less than 15 seconds ago, so it wasn't asked again; nothing_to_ask, its outcome is known, or it was never sent. None starts, sends or confirms anything by itself (T41).",
  Type.Enum(["answered", "unreachable", "asked_recently", "nothing_to_ask"]),
);

export const PaymentCheck = named(
  "PaymentCheck",
  "What the partner answered about this same payment, and the payment as it is now.",
  Type.Object({ reply: PartnerReply, payment: Payment }),
);
