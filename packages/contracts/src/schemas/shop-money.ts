// A branch's money at the partner, and the account that receives its payouts (spec §12, §16, §18, §32;
// ux §15; M18; T6, T7, T9, T13, T20, T32, T34, T42 to T44; FQ125, FQ129). Declared in Stage 4's contract,
// part 2 (`docs/plans/stage-4-contract.md`). Its owner and its finance role read one branch at a time:
// never another branch's sums, a buyer's name, number, network, words or payment reference, nor the
// partner's own references. Every total is given, and nothing here moves money (T43).
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  id,
  input,
  instant,
  phoneNumber,
  phoneSuffix,
  serverTime,
  timedPage,
  totalXof,
} from "../common.ts";
import { named, opt } from "../registry.ts";
import { currency, moneyReference, piecesOfASale, simulated } from "./payments.ts";

export const saleReference = () =>
  moneyReference("The sale's own reference (« Vente V5KD-8HWN »): never the payment's, nor a pickup code.");

/** A name of a network, as the partner says it. */
const network = (description: string) => Type.String({ description: `${description} By its name, never a number.` });

export const BranchHoldReason = named(
  "BranchHoldReason",
  "Why a sale's money is blocked, as its shop reads it (T42): dispute, a customer reported a problem; partner_difference, our record and the partner's disagree, or its answer is still to be asked; account_not_verified, the payout account waits for its check; shop_restricted, the shop isn't approved or is restricted, or the branch is suspended; refund_open, a refund of this sale isn't settled. A payment the partner took back isn't here: that money is no longer at the partner, and the shop reads it as a case.",
  Type.Enum(["dispute", "partner_difference", "account_not_verified", "shop_restricted", "refund_open"]),
);

export const BranchWideHold = named(
  "BranchWideHold",
  "What blocks every sale of the branch at once, and not one of them alone: account_not_verified, no payout account the partner has checked, or its 72 hours (FQ129); shop_restricted, the shop isn't approved or is restricted, or the branch is suspended.",
  Type.Enum(["account_not_verified", "shop_restricted"]),
);

export const BranchDebt = named(
  "BranchDebt",
  "What the shop has to give back to the partner for one sale, because it was already paid when the decision came, or because a correction says it bears a payment taken back. It's never taken from its next payouts by itself (FQ128).",
  Type.Object({
    reference: moneyReference("The reference to give with that money."),
    sale_reference: saleReference(),
    owed_xof: amountXof("What was to give back, whole.", 1),
    left_xof: amountXof(
      "What's still to give back, as the partner confirms what came back so far: the same as `owed_xof` until something does, 0 once `returned_at` is there.",
    ),
    returned_at: opt(
      instant(
        "When the partner had confirmed the whole of it. Absent until then (T34), and again if it takes some of it back.",
      ),
    ),
  }),
);

export const BranchFinances = named(
  "BranchFinances",
  "« Argent de la boutique » (M18): what the partner still holds for this branch, and what it paid out. `ready_xof`, `on_its_way_xof`, `waiting_xof` and `blocked_xof` add up to `at_partner_xof`, before any payout's fees, and no sale is counted in two. What the partner took back of a payment leaves them at once, unless a payout had left with its sale. The sums after them stand apart: that money isn't the shop's yet, isn't at all, or is to come back from it.",
  Type.Object({
    branch: BranchRef,
    simulated: simulated(),
    currency: currency(),
    at_partner_xof: totalXof(
      "« Fonds confirmés auprès du prestataire »: the shop's share the partner said it received (T34), until a payout with it reads `paid`: what's in a payout on its way is still in it.",
    ),
    ready_xof: totalXof(
      "Ready to pay out, a payout still `preparing` included: a sale blocked since leaves it at once.",
    ),
    on_its_way_xof: totalXof(
      "In a payout that reads `sent` or `to_verify`, which the partner may have paid already: whatever blocks one of its sales since, it counts here, not as blocked. A payout the partner refused and may have paid after all isn't in it: its sales are blocked (`partner_difference`).",
    ),
    waiting_xof: totalXof(
      "Waiting for the pickup, or for the 48 hours after it, or after a case that held it was decided for the shop (FQ125, FQ145).",
    ),
    blocked_xof: totalXof(
      "Blocked: `listBranchBlockedSales` says each sale's reasons. A sale with a reason of its own counts here until its payout is sent; one with only a branch-wide reason, once it would be ready.",
    ),
    blocked_for_all: Type.Array(BranchWideHold, {
      uniqueItems: true,
      description: "What blocks every sale of the branch now. Empty when the sales not blocked are paid as usual.",
    }),
    paid_out_xof: totalXof(
      "« Montant réglé »: what the partner confirmed it paid the shop, the sum of its payouts `paid` (T34).",
    ),
    undecided_xof: totalXof(
      "Paid by customers for sales without a final price yet: not the shop's until it's set. A payment whose sum isn't the one asked is in none of these sums until Mon Bro has looked into it.",
    ),
    to_give_back_xof: totalXof(
      "Refunds to customers the partner hasn't confirmed yet: never the shop's. A refund that waits for the shop's own money isn't in it: `to_return_xof` is that money.",
    ),
    to_return_xof: totalXof(
      "What the shop still has to give back to the partner (`debts`), what came back of it taken off. It was already paid, so it's in `paid_out_xof` too, and it's never taken out of the other sums by itself (FQ128).",
    ),
    debts: Type.Array(BranchDebt, {
      description:
        "What makes `to_return_xof`, each with the reference to give: the oldest first. None that came back.",
    }),
    server_time: serverTime(),
  }),
);

export const BranchBlockedSale = named(
  "BranchBlockedSale",
  "One sale whose money is blocked (M18 / Bloqué), with every reason, never only the first.",
  Type.Object({
    sale_id: id("The sale: what a case about it names (`createBranchCase`)."),
    reference: saleReference(),
    simulated: simulated(),
    product_title: Type.String({ description: "As accepted (T59)." }),
    quantity: opt(piecesOfASale()),
    amount_xof: amountXof("The shop's share of it.", 1),
    collected_at: opt(instant("When it was handed over. Absent before.")),
    reasons: Type.Array(BranchHoldReason, { minItems: 1, uniqueItems: true }),
    blocked_since: instant("Since when the first of them holds it."),
    case_id: opt(
      id(
        "« Voir le dossier »: the shop's case about it, for an owner or a manager alone, until it's resolved or while its appeal waits. Absent for anyone else, when there's none, and after, when they may open another (`createBranchCase`) if the sale is still held.",
      ),
    ),
  }),
);

export const BranchBlockedSalePage = timedPage(
  "BranchBlockedSalePage",
  "The sales `blocked_xof` adds up: the oldest blocked first, then id.",
  BranchBlockedSale,
);

// Payouts.

export const PayoutState = named(
  "PayoutState",
  "preparing: prepared, not sent yet, its sum and its sales those it would pay now (one that loses its last sale is dropped: no longer listed, and NOT_FOUND); sent: sent to the partner, or about to be, its sales settled for good; paid: the partner's evidence says the shop's account received it, the only state that reads « réglé » (T34); to_verify: no answer in time, or one that someone at Mon Bro must read, even once it read `paid` or `refused`; refused: it didn't go through, for good, by the partner's word, and its sales join a later payout.",
  Type.Enum(["preparing", "sent", "paid", "to_verify", "refused"]),
);

const payoutFields = {
  id: id(),
  reference: moneyReference("The payout's reference (« Versement »), to quote to Mon Bro."),
  simulated: simulated(),
  state: PayoutState,
  amount_xof: totalXof("What the shop's account receives: its sales, less `fees_xof`.", 1),
  fees_xof: totalXof("The shop's fees taken out of it: 0 until the partner's contract sets one (spec §40)."),
  sales: count("How many sales it pays."),
  network: network("The network of the account it goes to."),
  number_suffix: phoneSuffix("The last two digits of the account it goes to: the whole number is in no answer (T13)."),
  prepared_at: instant("When it was prepared."),
  sent_at: opt(instant("When it was sent. Absent while `preparing`.")),
  paid_at: opt(instant("With `paid`: when the partner says the account received it.")),
};

export const BranchPayoutSummary = named(
  "BranchPayoutSummary",
  "A payout in the branch's list (M18): its day, its sum and where it stands.",
  Type.Object(payoutFields),
);

export const BranchPayoutPage = timedPage(
  "BranchPayoutPage",
  "The branch's payouts: the last prepared first, then id.",
  BranchPayoutSummary,
);

export const BranchPayoutSale = named(
  "BranchPayoutSale",
  "A sale a payout pays.",
  Type.Object({
    sale_id: id(),
    reference: saleReference(),
    product_title: Type.String({ description: "As accepted (T59)." }),
    quantity: opt(piecesOfASale()),
    amount_xof: amountXof("Its share in this payout.", 1),
    collected_at: instant("When it was handed over."),
  }),
);

export const BranchPayout = named(
  "BranchPayout",
  "One payout and the sales it pays, whose amounts less `fees_xof` are its sum.",
  Type.Object({
    ...payoutFields,
    currency: currency(),
    lines: Type.Array(BranchPayoutSale, {
      minItems: 1,
      maxItems: 200,
      description: "Every sale in it, the first handed over first. A branch with more has another payout.",
    }),
    case_id: opt(id("The shop's case about this payout, while it isn't resolved.")),
    server_time: serverTime(),
  }),
);

// The payout account.

export const PayoutNetwork = named(
  "PayoutNetwork",
  "A mobile money network the partner can pay out to.",
  Type.Object({ id: id(), name: Type.String({ description: "As shown." }) }),
);

export const PayoutHolder = named(
  "PayoutHolder",
  "In whose name the account is (FQ129): owner, the owner whose identity Mon Bro verified; shop, the business it verified. The server gives the partner that verified name: nobody types one, so an account in anyone else's name is refused.",
  Type.Enum(["owner", "shop"]),
);

export const PayoutAccountState = named(
  "PayoutAccountState",
  "checking: the partner hasn't answered yet, so payouts wait; verified: it confirmed the account is in the owner's or the shop's verified name (FQ129); refused: it didn't, or it couldn't pay it since, or Mon Bro has corrected the name it was in since. Payouts then wait until the owner gives an account again, the same or another.",
  Type.Enum(["checking", "verified", "refused"]),
);

export const PayoutAccount = named(
  "PayoutAccount",
  "The mobile money account that receives the payouts of every branch of the shop, by its last two digits: the number is in no answer (T13).",
  Type.Object({
    network: network("The account's network."),
    number_suffix: phoneSuffix("The number's last two digits (T13)."),
    holder: PayoutHolder,
    state: PayoutAccountState,
    changed_at: instant("When it was given, so every owner sees a change they didn't make (FQ129)."),
    verified_at: opt(instant("With `verified`: when the partner confirmed it.")),
    payouts_wait_until: opt(
      instant(
        "While the 72 hours after a change run, whatever its `state`: no payout goes to it before, even once it's `verified` (FQ129). Absent after.",
      ),
    ),
  }),
);

export const PayoutAccountView = named(
  "PayoutAccountView",
  "« Compte de versement » (M18): the account now, if the shop gave one, and the networks a new one may be on.",
  Type.Object({
    simulated: simulated(),
    account: opt(PayoutAccount),
    networks: Type.Array(PayoutNetwork, { description: "In the order to show them." }),
    holders: Type.Array(PayoutHolder, {
      uniqueItems: true,
      description:
        "The names Mon Bro has verified for this shop, which a new account may be in. Empty until its check.",
    }),
    server_time: serverTime(),
  }),
);

const installationId = (description: string) => Type.String({ format: "uuid", description });

export const PayoutAccountCodeRequest = named(
  "PayoutAccountCodeRequest",
  "Ask for the code that changes the payout account.",
  input({ installation_id: installationId("The app's own: the code works from it alone.") }),
);

export const PayoutAccountCode = named(
  "PayoutAccountCode",
  "A code is on its way to the owner's own sign-in number.",
  Type.Object({
    challenge_id: id("What the change names, with the code."),
    phone_suffix: phoneSuffix("The last two digits of the number it went to: the owner's, never the account's."),
    expires_at: instant("When the code stops working."),
    resend_available_at: instant("When another may be asked for (T21)."),
    server_time: serverTime(),
  }),
);

export const PayoutAccountChange = named(
  "PayoutAccountChange",
  "Give the account that receives the payouts, or another in its place, with the code just sent (FQ129). The number is sealed until the partner has answered, then erased, and never logged or answered (T13).",
  input({
    challenge_id: id("From `requestPayoutAccountCode`."),
    code: Type.String({ pattern: "^[0-9]{6}$", description: "The six digits the SMS gave. Never kept (T13)." }),
    installation_id: installationId("The one that asked for the code."),
    network_id: id("One of `networks`."),
    holder: PayoutHolder,
    phone: phoneNumber("The account's number: +226 and eight digits. Only this request carries it."),
  }),
);
