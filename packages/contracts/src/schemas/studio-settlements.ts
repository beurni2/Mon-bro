// Studio's payouts, the partner's statements and the differences between its books and ours (spec §16, §19,
// §33; ux S11, S12; F13, F14; T7, T9, T13, T34, T40 to T44; FQ23, FQ124, FQ125). Declared in Stage 4's
// contract, part 3 (`docs/plans/stage-4-contract.md`); the corrections are in ./studio-corrections.ts. Finance
// and administration read them, each read audited but the measures'. Every sum is given, so Studio adds none up (T38), and
// nobody types one or releases a held one (T43): money leaves by a payout as previewed, or goes back to
// whoever paid it.
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  cursor,
  id,
  input,
  instant,
  MOST_XOF,
  noteText,
  phoneSuffix,
  serverTime,
  timedPage,
  totalXof,
  version,
} from "../common.ts";
import { named, opt } from "../registry.ts";
import { currency, moneyReference, PartnerReply, piecesOfASale, simulated } from "./payments.ts";
import { PayoutHolder, PayoutState, saleReference } from "./shop-money.ts";
import { CorrectionOption, CorrectionWait, StudioCorrection } from "./studio-corrections.ts";
import { about, HoldReason, MoneyEvent, NextSending, NO_TRACE, PartnerWord, YourPart } from "./studio-payments.ts";
import { Operator } from "./studio.ts";
import { StudioProof } from "./support.ts";

const partnerReference = (description: string) =>
  Type.String({
    minLength: 1,
    maxLength: 128,
    description: `${description} The partner's own: never in a buyer's or a shop's answer (T9).`,
  });

/** A balance, or the gap between two. */
const signedXof = (description: string) =>
  Type.Integer({
    minimum: -MOST_XOF,
    maximum: MOST_XOF,
    description: `${description} In whole F CFA; it can be below 0.`,
  });

const day = (description: string) =>
  Type.String({
    pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
    description: `${description} A day in Ouagadougou (T48): "2026-12-07".`,
  });

/** Another record, by its page's id and the reference to quote. */
const record = (description: string) =>
  opt(Type.Object({ id: id(), reference: moneyReference("Its reference.") }, { description }));

// Payouts (S11).

export const PayoutTrouble = named(
  "PayoutTrouble",
  "Why a payout is `to_verify`: no_answer, 24 hours without the partner saying that it went through, or that it didn't (FQ126); unknown_status, it answered a code nobody mapped (spec §15); mismatch, it names another sum than ours, which a difference follows (S12), or another account or reference, or the opposite of how the payout had ended, which only its own answer ends (T34), or has no trace of one it had told us of (`no_trace`).",
  Type.Enum(["no_answer", "unknown_status", "mismatch"]),
);

export const PayoutRefusal = named(
  "PayoutRefusal",
  "Why the partner refused a payout, in our words for its own codes: account, it can't pay that account, so the account is `refused` and the merchant's payouts wait until the owner gives one again, the same or another (`account_not_verified`); other, anything else, one it has no trace of included (`no_trace` tells). Either way its sales are free, and the next preparation takes those that are payable.",
  Type.Enum(["account", "other"]),
);

const payoutFields = {
  id: id(),
  reference: moneyReference("The payout's reference (« Versement »), the one its shop reads."),
  simulated: simulated(),
  state: PayoutState,
  branch: BranchRef,
  amount_xof: totalXof("What the shop's account receives: its sales, less `fees_xof`.", 1),
  fees_xof: totalXof("The shop's fees taken out of it: 0 until the partner's contract sets one (spec §40)."),
  sales: count("How many sales it pays."),
  network: Type.String({ description: "The network of the account it goes to, by its name." }),
  number_suffix: phoneSuffix("The last two digits of the account it goes to: the whole number is in no answer (T13)."),
  holder: PayoutHolder,
  account_verified_at: instant("When the partner confirmed the account is in that name."),
  trouble: opt(PayoutTrouble),
  refusal: opt(PayoutRefusal),
  no_trace: Type.Boolean({ description: NO_TRACE }),
  refused_before: opt(
    count(
      "While `preparing`: how many payouts that held one of its sales the partner has refused for a reason it alone knows (`other`), for the sale that met the most of them. One it has no trace of isn't one of them. Absent once it's sent.",
    ),
  ),
  prepared_at: instant("When it was prepared."),
  sent_at: opt(instant("When it was sent. Absent while `preparing`.")),
  paid_at: opt(instant("With `paid`: when the partner says the account received it.")),
  partner: opt(PartnerWord),
};

export const StudioPayoutSummary = named(
  "StudioPayoutSummary",
  "A payout in Studio's list (S11): one branch's, to its merchant's one account (FQ124).",
  Type.Object(payoutFields),
);

export const StudioPayoutPage = timedPage(
  "StudioPayoutPage",
  "Studio's payouts: the last prepared first, then id.",
  StudioPayoutSummary,
);

export const StudioPayoutSale = named(
  "StudioPayoutSale",
  "A sale a payout pays.",
  Type.Object({
    sale_id: id(),
    reference: saleReference(),
    payment_id: id("The payment it was paid with (S09)."),
    product_title: Type.String({ description: "As accepted (T59)." }),
    quantity: opt(piecesOfASale()),
    amount_xof: amountXof("The shop's share of it, in this payout.", 1),
    collected_at: instant("When it was handed over."),
  }),
);

export const StudioBranchMoney = named(
  "StudioBranchMoney",
  "What the partner holds for the branch now, as its shop reads it (`getBranchFinances`): the four sums after the first add up to it. A payment the partner took back is in none, unless a payout had left with its share: that money is no longer there. `simulated` is always sent; the contract makes it required once every example of Studio's carries it.",
  Type.Object({
    simulated: simulated(),
    at_partner_xof: totalXof("The shop's share the partner still holds."),
    ready_xof: totalXof("Ready to pay out, a payout still `preparing` included."),
    on_its_way_xof: totalXof("In a payout that reads `sent` or `to_verify`."),
    waiting_xof: totalXof(
      "Waiting for the pickup, or for the 48 hours after it, or after a case that held it was decided for the shop (FQ125, FQ145).",
    ),
    blocked_xof: totalXof("What the partner still holds of the sales `held`: `listStudioHeldSales` says why, each."),
  }),
);

export const StudioHold = named(
  "StudioHold",
  "One reason a sale's money is held, or that keeps here a payout the partner never had, and where it's followed.",
  Type.Object({
    reason: HoldReason,
    since: instant("Since when."),
    until: opt(
      instant(
        "With `account_not_verified`, once the partner has checked the account: when its 72 hours end (FQ129). Absent when no date ends it.",
      ),
    ),
    followed_in: record(
      "Where it's followed: with `dispute` or `payment_reversed`, the case (S07); with `refund_open`, the refund (S10); with `partner_difference`, the difference (S12), absent for the moment it takes to find it. Absent for the two that hold the whole branch, and with `loss_to_cover`: `listStudioStatements` says what Mon Bro has to put back.",
    ),
  }),
);

export const StudioPayout = named(
  "StudioPayout",
  "One payout as finance reads it (S11): its sum, its account, its sales, what the partner said of it, and what may be done now.",
  Type.Object({
    ...payoutFields,
    last_refused: record(
      "With `refused_before` at 1 or more: the last payout the partner refused with that sale, the one to ask it about.",
    ),
    currency: currency(),
    provider_reference: opt(partnerReference("The payout's reference at the partner.")),
    lines: Type.Array(StudioPayoutSale, {
      minItems: 1,
      maxItems: 200,
      description:
        "Every sale in it, the first handed over first. Once `refused`, they're to be paid again, by a later payout.",
    }),
    branch_money: StudioBranchMoney,
    case: about(
      "The shop's case about it (S07): the one not resolved, else the last. Absent when the shop opened none.",
    ),
    difference: about(
      "The difference with the partner about it (S12): the one not settled, else the last. Absent when there was none.",
    ),
    history: Type.Array(MoneyEvent, { description: "The oldest first." }),
    can_send: Type.Boolean({ description: "It may be sent now, once previewed: it's `preparing`." }),
    next_sending: opt(NextSending),
    kept_by: Type.Array(StudioHold, {
      description:
        "With `next_sending` `kept`, what keeps it here, each once, the oldest first: what holds one of its sales or its shop since it was sent (T42), and a difference with the partner that may be it. With `none`, that difference alone, which keeps it from being closed. Empty when one of its sales only waits its 48 hours again, after a case was decided for the shop (FQ125), and otherwise.",
    }),
    can_check: Type.Boolean({
      description:
        "Asking the partner about this very payout is allowed now: it's `sent` or `to_verify`, and the partner was told of it, which the server does a moment after the operator sends it.",
    }),
    your_part: opt(YourPart),
    server_time: serverTime(),
  }),
);

export const StudioPayoutReconcile = named(
  "StudioPayoutReconcile",
  "Ask the partner about this very payout. It never sends another (T41).",
  input({ reason: noteText(500, "Why, kept in the audit trail (spec §19).") }),
);

export const StudioPayoutCheck = named(
  "StudioPayoutCheck",
  "What the partner answered about this same payout, and the payout as it is now.",
  Type.Object({ reply: PartnerReply, payout: StudioPayout }),
);

export const StudioHeldSale = named(
  "StudioHeldSale",
  "A sale whose money can't be paid out yet, with every reason, never only the first (T42). Nothing releases it by hand (T43).",
  Type.Object({
    sale_id: id(),
    reference: saleReference(),
    simulated: simulated(),
    payment_id: id("The payment it was paid with (S09)."),
    branch: BranchRef,
    product_title: Type.String({ description: "As accepted (T59)." }),
    quantity: opt(piecesOfASale()),
    amount_xof: amountXof("The shop's share of it.", 1),
    state: Type.Enum(["waiting", "held"], {
      description:
        "waiting: for the pickup, or for the 48 hours after it or after a case that held it was decided for the shop (FQ125, FQ145); held: by a reason of its own, or by what holds the whole branch once its time has come.",
    }),
    since: instant("With `held`, when the first of `holds` came; with `waiting`, when its final price was set."),
    collected_at: opt(instant("When it was handed over. Absent before.")),
    payable_from: opt(
      instant(
        "Once handed over: when it becomes payable if nothing holds it by then, 48 hours after the pickup, or after a case that held it was decided for the shop when that's later (FQ125, FQ145).",
      ),
    ),
    holds: Type.Array(StudioHold, {
      description: "The oldest first. With `waiting`, only what holds the whole branch, if anything does.",
    }),
  }),
);

export const StudioHeldSalePage = named(
  "StudioHeldSalePage",
  "The sales whose money can't be paid out yet: the oldest `since` first, then id. Asked for one branch, `branch_money` says what the partner holds for it.",
  Type.Object({
    items: Type.Array(StudioHeldSale),
    branch_money: opt(StudioBranchMoney),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

export const StudioPayoutSendingRequest = named(
  "StudioPayoutSendingRequest",
  "The payouts to read once more before they leave (S11 / Approbation).",
  input({ payout_ids: Type.Array(id(), { minItems: 1, maxItems: 100, uniqueItems: true }) }),
);

export const StudioPayoutLeftOut = named(
  "StudioPayoutLeftOut",
  "A payout asked for that can't leave now: already_sent, someone sent it since; your_shop, it's for a shop where the operator holds a role, so another person sends it (FQ150); nothing_left, each of its sales is held now.",
  Type.Object({
    payout_id: id(),
    reference: moneyReference("The payout's reference."),
    branch: BranchRef,
    why: Type.Enum(["already_sent", "your_shop", "nothing_left"]),
  }),
);

export const StudioPayoutSendingPreview = named(
  "StudioPayoutSendingPreview",
  "What each shop would receive, worked out again now: a sale held since has left its payout. Changes nothing.",
  Type.Object({
    preview_id: id("The operator's own: the sending is exactly what was previewed."),
    simulated: simulated(),
    currency: currency(),
    payouts: Type.Array(StudioPayoutSummary, {
      maxItems: 100,
      description: "As they'd leave, in the order asked. Empty when none can: there's nothing to send.",
    }),
    left_out: Type.Array(StudioPayoutLeftOut, { maxItems: 100, description: "In the order asked." }),
    total_xof: totalXof("What the shops' accounts would receive together."),
    expires_at: instant("When it can no longer be sent: ten minutes after."),
    server_time: serverTime(),
  }),
);

export const StudioPayoutSend = named(
  "StudioPayoutSend",
  "Send the payouts exactly as previewed (FQ124).",
  input({ preview_id: id("From `previewStudioPayouts`.") }),
);

export const StudioPayoutSending = named(
  "StudioPayoutSending",
  "The payouts sent, each `sent`: none is paid before the partner says so (T34).",
  Type.Object({
    simulated: simulated(),
    currency: currency(),
    payouts: Type.Array(StudioPayoutSummary, { minItems: 1, maxItems: 100 }),
    total_xof: totalXof("What the shops' accounts are to receive together."),
    server_time: serverTime(),
  }),
);

// Statements (S12).

export const StatementSide = named(
  "StatementSide",
  "A day of the account at the partner, as one side has it: `opening_xof` and `in_xof`, less `out_xof`, more `corrections_xof`, are `closing_xof` (spec §16). A movement counts on the day the partner gives it; on our side, one we learned of once that day was compared counts on the first day that wasn't yet (T40).",
  Type.Object({
    opening_xof: signedXof("At the start of the day."),
    in_xof: totalXof("What came in."),
    out_xof: totalXof("What went out."),
    corrections_xof: signedXof(
      "What the corrections approved that day changed in that sum: 0 on the partner's side, and for those that only say whose the money is.",
    ),
    closing_xof: signedXof("At the end of the day."),
  }),
);

const statementFields = {
  id: id(),
  simulated: simulated(),
  day: day("The day it covers, whole."),
  received_at: instant("When it was fetched from the partner."),
  state: Type.Enum(["checking", "agrees", "differs", "settled"], {
    description:
      "checking: its lines are being compared with ours; agrees: it showed no difference, so nothing on either side lacks its equal, and it began with what the day before had ended with, once that day's statement is here too; differs: a difference it showed isn't settled; settled: each is.",
  }),
  lines: count("The partner's lines."),
  same: count("Those that agree with ours."),
  differences: count("The differences it showed, settled or not."),
  open_differences: count("Those not settled."),
};

export const StudioStatementSummary = named(
  "StudioStatementSummary",
  "One day's statement, in the list.",
  Type.Object(statementFields),
);

export const StudioStatementPage = named(
  "StudioStatementPage",
  "The partner's statements: the last day first.",
  Type.Object({
    items: Type.Array(StudioStatementSummary),
    missing_days: Type.Array(day("A day over, whose statement hasn't come."), {
      maxItems: 366,
      uniqueItems: true,
      description:
        "Every day over, since the first payment was asked for or taken, whose statement isn't here, the last first, on every page. The server keeps asking, and a day stays until its statement comes.",
    }),
    unread_days: opt(
      Type.Array(
        Type.Object({
          day: day("One of `missing_days`."),
          why: Type.Enum(["another_day", "sums", "lines", "text"], {
            description:
              "another_day, it or a line of it is dated another day; sums, a balance is missing, or its lines don't make its closing balance; lines, a line of it isn't one of a statement's, or it isn't in F CFA; text, nothing in it can be read.",
          }),
          heard_at: instant("When it last came."),
        }),
        {
          maxItems: 366,
          description:
            "Of `missing_days`, those whose statement came and can't be read (T56), in the same order, so whoever asks the partner knows what for. Absent when there's none.",
        },
      ),
    ),
    to_cover_xof: opt(
      totalXof(
        "What Mon Bro has to put at the partner now, on every page: the fees and the losses approved so far, less what it already put in (`own_money`). Absent when that's nothing.",
      ),
    ),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

export const StudioStatement = named(
  "StudioStatement",
  "One day's statement, its two sides next to each other (S12). They never change once compared: a correction counts on the day it's approved, in our side of that day (T40). `listStudioDifferences` lists its differences.",
  Type.Object({
    ...statementFields,
    currency: currency(),
    partner: StatementSide,
    ours: StatementSide,
    opening_gap_xof: signedXof("The partner's opening sum less ours: what earlier days left, and `off_statement_xof`."),
    off_statement_xof: opt(
      signedXof(
        "What it began with more than the day before had ended with, or the first day with more than nothing; less, below 0. No line says it: a difference about `off_statement` does. Absent when it began as it should, and while the statement of the day before isn't here.",
      ),
    ),
    gap_xof: signedXof(
      "The partner's closing sum less ours: `opening_gap_xof`, and what that day changed. Money the partner took by mistake is in both sums, so its difference changes neither.",
    ),
    to_cover_xof: totalXof(
      "The fees the partner kept and the losses, approved up to that day, less what Mon Bro had put in by then: Mon Bro's to put back at the partner, never a buyer's or a shop's. What nobody has decided yet isn't in it: a payment taken back has its case, and so has what a shop owes.",
    ),
    server_time: serverTime(),
  }),
);

// Differences (S12).

export const DifferenceKind = named(
  "DifferenceKind",
  "How the partner's books and ours differ (F13): ours_only, only we have it; partner_only, only the partner does; twice, the partner has it more than once; amount, the two sums differ, or the partner has in parts a refund or a payout that still waits.",
  Type.Enum(["ours_only", "partner_only", "twice", "amount"]),
);

export const MovementKind = named(
  "MovementKind",
  "What moved: payment, a buyer's; refund, to a buyer; payout, to a shop; taken_back, a payment the partner took back; shop_return, what a shop gave back; fee, one the partner names as its own; other, one nothing explains; off_statement, money that came in or left with no line at all: a day began with more or less than the day before had ended with, and the account's first day with anything but nothing.",
  Type.Enum(["payment", "refund", "payout", "taken_back", "shop_return", "fee", "other", "off_statement"]),
);

const sideFields = {
  reference: opt(partnerReference("The partner's reference for it, as this side has it. None for `off_statement`.")),
  direction: Type.Enum(["in", "out"], { description: "in: into the account at the partner; out: out of it." }),
  amount_xof: totalXof("Its sum, each time.", 1),
  times: Type.Integer({ minimum: 1, maximum: 100, description: "How many times it's there: 1 but with `twice`." }),
  at: instant("When it moved, as this side has it; for `off_statement`, the start of the day that shows it."),
};

export const DifferenceSide = named("DifferenceSide", "What the partner says moved.", Type.Object(sideFields));

export const DifferenceOurSide = named(
  "DifferenceOurSide",
  "What we have for that movement. An instruction the partner refused or that failed is nothing on our side: it's `partner_only`.",
  Type.Object({
    ...sideFields,
    recorded: Type.Boolean({
      description:
        "true: recorded on the partner's word, and our accounts hold it; false: what we asked for, when the partner names another sum.",
    }),
  }),
);

const differenceFields = {
  id: id(),
  reference: moneyReference("The difference's reference (« Différence »), to quote."),
  simulated: simulated(),
  kind: DifferenceKind,
  movement: MovementKind,
  state: Type.Enum(["open", "correction_proposed", "settled"], {
    description: "correction_proposed: it waits for another person's approval (FQ127).",
  }),
  statement_id: opt(
    id(
      "The first statement that shows it. Found by the partner's own message or answer, it has none until that day's statement comes: one movement has one difference not settled at a time.",
    ),
  ),
  day: day("The day the movement is on, by the partner's side when it has one."),
  ours: opt(DifferenceOurSide),
  partner: opt(DifferenceSide),
  gap_xof: signedXof("The partner's movement less ours, what came in above 0 and what went out below."),
  blocks: Type.Array(
    Type.Object({
      sale_id: id(),
      reference: saleReference(),
      branch: BranchRef,
      share_xof: amountXof("The shop's share it holds.", 1),
    }),
    {
      maxItems: 200,
      description:
        "Each sale whose money it holds, and never another's (F13): the one it's about; or, when the partner may have paid a payout it had refused, every sale of that payout not paid again since, so none is paid twice. Empty when it holds none: a payout sent or paid has its sales, and a difference settled holds nothing.",
    },
  ),
  assignee: opt(Operator),
  next_check_at: opt(instant("When whoever follows it looks again.")),
  opened_at: instant("When it was found."),
  updated_at: instant("When it last changed."),
};

export const StudioDifferenceSummary = named(
  "StudioDifferenceSummary",
  "A difference in the list (S12 / Écarts).",
  Type.Object(differenceFields),
);

export const StudioDifferencePage = timedPage(
  "StudioDifferencePage",
  "The differences: those not settled, the oldest found first, then the others, the last changed first; then id.",
  StudioDifferenceSummary,
);

export const DifferenceEvent = named(
  "DifferenceEvent",
  "One step in a difference's history: found; asked, we asked the partner; answered; no_answer, it said nothing in time, or nothing that can be read; followed, someone follows it; proof_added; then a correction: proposed, approved, refused, or outdated, something else came first; given_back, its money goes back to whoever paid it; settled.",
  Type.Object({
    kind: Type.Enum([
      "found",
      "asked",
      "answered",
      "no_answer",
      "followed",
      "proof_added",
      "proposed",
      "approved",
      "refused",
      "outdated",
      "given_back",
      "settled",
    ]),
    at: instant("When it was recorded."),
    amount_xof: opt(totalXof("With answered: the sum the partner named, each time. With given_back: what goes back.")),
    times: opt(
      Type.Integer({ minimum: 0, maximum: 100, description: "With answered: how many times it says that moved." }),
    ),
    proofs: opt(count("With proof_added: how many.")),
    by: opt(Operator),
    note: opt(Type.String({ description: "The operator's reason or note." })),
  }),
);

export const StudioDifference = named(
  "StudioDifference",
  "One difference (S12): both sides, the money it holds, what was attached and proposed, and what may be done now. No case is opened beside it.",
  Type.Object({
    ...differenceFields,
    currency: currency(),
    first_day: opt(
      Type.Literal(true, {
        description:
          "Of an `off_statement` whose day is the account's first: it should have begun with nothing, as no payment came before. Absent of any other.",
      }),
    ),
    payment: record("The payment it's about, its refund's too (S09). Absent when none is known."),
    refund: record("The refund it's about, or the one that gives its money back (S10)."),
    payout: record("The payout it's about (S11)."),
    settled_by: opt(
      Type.Enum(["partner", "correction", "given_back"], {
        description:
          "With `settled`: partner, its answer or a later statement was applied, and nothing differs any more under this reference and in this direction; correction, an approved one, so the partner may still say what it said; given_back, its money is owed back to whoever paid it, and the refund follows its own way.",
      }),
    ),
    settled_at: opt(instant("With `settled`: when.")),
    proofs: Type.Array(StudioProof, { description: "What operators attached, the oldest first." }),
    corrections: Type.Array(StudioCorrection, { description: "Every one proposed, the last first." }),
    options: Type.Array(CorrectionOption, {
      description:
        "What may be proposed now. Empty while a correction waits, once settled, while `options_wait_for` is there, and when only the partner can explain it. Until the statement of its day has been compared, match_payment alone may be there: the partner may still say otherwise. partner_fee and loss are for money that its statements have, all of it, and that its last word doesn't deny; or that left with no line, once our accounts are known to hold as much more than the partner, what the other differences explain apart, and no refund or payout sent before still waits for its answer: until then it may be counted already, or be that one's, and keep_ours alone is there; so it is of money on a line that's nothing of ours, while something kept as ours may be that very sum. With no line to say what that money was, each of the three needs the partner's written answer. For money that came in for nothing of ours, none is there until every statement is here and compared, and no payment our accounts have is missing there: then keep_ours and own_money, and its proof says which.",
    }),
    options_wait_for: opt(CorrectionWait),
    give_back_xof: opt(
      amountXof(
        "« Rendre cet argent »: what may go back now to whoever paid it (`giveBackStudioDifference`): the part of that debit that no order holds, all of it when we recorded nothing. Absent when there's none, when it's already on its way back as a payment of its own, and while a correction waits.",
        1,
      ),
    ),
    history: Type.Array(DifferenceEvent, { description: "The oldest first." }),
    can_check: Type.Boolean({
      description:
        "Asking the partner about that movement is allowed now: it isn't settled, and it's a payment, a refund or a payout of ours that the partner was asked for. Only a statement says more of any other.",
    }),
    your_part: opt(YourPart),
    version: version(),
    server_time: serverTime(),
  }),
);

export const StudioDifferenceReconcile = named(
  "StudioDifferenceReconcile",
  "Ask the partner about that movement. It sends no money, and changes only what its answer proves (T34).",
  input({ reason: noteText(500, "Why, kept in the audit trail (spec §19).") }),
);

export const StudioDifferenceCheck = named(
  "StudioDifferenceCheck",
  "Whether the partner answered about that movement, and the difference as it is now: its `history` says what the answer was, and it's `settled` if the two agree.",
  Type.Object({ reply: PartnerReply, difference: StudioDifference }),
);

export const StudioDifferenceFollow = named(
  "StudioDifferenceFollow",
  "Follow a difference, as the operator who sends this, and say when to look again (spec §19: an owner and a next check).",
  input({
    next_check_at: instant("When to look again: after now by the server's clock, and within 30 days."),
    note: opt(noteText(1000, "What was learned, for Studio alone.")),
  }),
);

export const StudioDifferenceReturn = named(
  "StudioDifferenceReturn",
  "Give back money we should never have received to whoever paid it and nobody else. No amount: it's `give_back_xof`.",
  input({ reason: noteText(500, "Why, kept in the audit trail (spec §19).") }),
);

export const StudioDifferenceProofs = named(
  "StudioDifferenceProofs",
  "Attach proofs to a difference, such as the partner's written answer, with a note saying what they show.",
  input({
    proof_upload_ids: Type.Array(id(), {
      minItems: 1,
      maxItems: 5,
      uniqueItems: true,
      description: "The operator's own ready uploads (`createStudioProofUpload`).",
    }),
    note: noteText(1000, "What they show."),
  }),
);

// Spec §33's measures of the money.

const oldest = (what: string) =>
  opt(
    Type.Object(
      { id: id(), reference: moneyReference("Its reference."), since: instant("Since when.") },
      { description: `${what} Absent when there's none.` },
    ),
  );

export const StudioMoneyHealth = named(
  "StudioMoneyHealth",
  "Spec §33's measures of the money, for the page where someone acts on each: payments and the partner's messages (S09), refunds (S10), payouts (S11), statements (S12). The delay at a plan's close is on the plans' own pages (`StudioCampaignSummary.late`); the notifications that wait join in Stage 5.",
  Type.Object({
    simulated: simulated(),
    unresolved_payments: count("The payments whose outcome isn't settled: `pending` or `to_verify`."),
    oldest_unresolved_payment: oldest("The one started first, or taken first when we never asked for it."),
    waiting_messages: count("The partner's messages kept and not handled yet."),
    oldest_waiting_message_at: opt(instant("When the first of them came.")),
    unread_messages: opt(
      count(
        "The partner's signed messages of the last 30 days that Mon Bro didn't understand, and that name nothing it can ask about: only the partner can say what they told.",
      ),
    ),
    last_unread_message_at: opt(instant("When the last of them came. Absent when there's none.")),
    open_refunds: count("The refunds the partner hasn't confirmed, those that wait for a shop's money apart."),
    oldest_open_refund: oldest("The one owed first."),
    payouts_to_send: count("The payouts `preparing`."),
    unanswered_payouts: count("The payouts `sent`, which the partner hasn't answered yet."),
    payouts_to_check: count("The payouts `to_verify`: each one's `trouble` says why."),
    oldest_unsettled_payout: oldest("The one of both sent first."),
    held_sales: count("The sales `held`: `listStudioHeldSales` says why."),
    open_differences: count("The differences not settled."),
    oldest_open_difference: oldest("The one found first."),
    last_statement: opt(StudioStatementSummary),
    missing_statements: count("How many `missing_days` `listStudioStatements` names."),
    server_time: serverTime(),
  }),
);
