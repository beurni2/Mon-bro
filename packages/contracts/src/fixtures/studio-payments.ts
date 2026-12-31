// Studio's payments and refunds as the mock serves them (S09, S10; ux §19, §20): the same four payments
// of Debby's as ./payments.ts on Saturday 5 December 2026 at 10:00, as finance reads them, and three the
// buyer's pages never show: another sum than asked, a debit nobody asked for, and one the partner took
// back; and the second debit of her polo, three days before. The partner's references say whose they are (`SIM-…`): a synthetic partner's (T44, T60).
import type { Examples } from "./examples.ts";
import {
  day5,
  difference,
  huile,
  late,
  NETWORK,
  polo,
  products,
  riz,
  second,
  twice,
  ventilateur,
  without,
} from "./payments.ts";
import { people } from "./world.ts";

const READ = day5("10:00");
const founder = { user_id: people.founder.id };
/** Debby's account, as support's examples know it (./support.ts). */
const DEBBY = "A8HV-2NZE";
const BEN = "B3KD-5RWU";

/** What the buyer's own example says of a payment. */
type Paid = Pick<typeof riz, "id" | "reference" | "kind" | "state" | "for" | "amount_xof" | "started_at">;
const word = (status: string, heardAt: string) => ({ status, heard_at: heardAt });
const step = (kind: string, at: string, more: object = {}) => ({ kind, at, ...more });

const order = (
  id: string,
  reference: string,
  paid: { for: object },
  state: string,
  maximum: number,
  share: object,
  more: object = {},
) => ({
  id,
  reference,
  state,
  for: paid.for,
  maximum_price_xof: maximum,
  share,
  ...more,
});
const noShare = (state: string) => ({ amount_xof: 0, state, reasons: [] as string[] });

const refundOf = <T extends typeof late>(payment: Paid, refund: T) => ({
  ...without(refund, "sent_at"),
  payment_id: payment.id,
  payment_reference: payment.reference,
  simulated: true,
  no_trace: false,
  product_title: payment.for.variant.title,
  quantity: 1,
  branch: payment.for.branch,
});

const differenceRow = {
  ...refundOf(ventilateur, difference),
  partner: word("pending", day5("08:30")),
  updated_at: day5("08:30"),
};
const lateRow = {
  ...refundOf(huile, late),
  trouble: "late",
  partner: word("pending", "2026-12-04T18:00:00Z"),
  assignee: founder,
  next_check_at: day5("16:00"),
  updated_at: day5("09:30"),
};
/** A refund the partner refused for good: another may be made. */
const refusedRow = {
  id: "ref_ben_kit",
  reference: "V3PC-7HYD",
  payment_id: "pay_ben_kit",
  payment_reference: "J4XN-2MGT",
  simulated: true,
  amount_xof: 5_000,
  reason: "seller_cancelled",
  state: "to_verify",
  awaiting_recovery: false,
  late: false,
  trouble: "refused",
  no_trace: false,
  product_title: "Kit solaire",
  quantity: 1,
  branch: products.ventilateur.branch,
  partner: word("failed", day5("07:15")),
  owed_since: day5("07:00"),
  updated_at: day5("07:15"),
};

/** What went back of a payment, what's owed and what's left, each given (T38): no fees, nothing taken back. */
const sums = (back: number, owed: number, still: number) => ({
  fees_xof: 0,
  confirmed_back_xof: back,
  refund_owed_xof: owed,
  taken_back_xof: 0,
  still_refundable_xof: still,
});

const lateHistory = [
  step("created", late.owed_since),
  step("sent", late.sent_at, { amount_xof: 6_000 }),
  step("answered", "2026-12-03T18:01:00Z", { said: "pending" }),
  step("asked", "2026-12-04T18:00:00Z"),
  step("answered", "2026-12-04T18:00:00Z", { said: "pending" }),
  step("followed", day5("09:30"), { by: founder, note: "Le partenaire répond « en cours » depuis deux jours." }),
];
const latePage = {
  ...lateRow,
  currency: "XOF",
  provider_reference: "SIM-REF-000214",
  received_xof: 6_000,
  ...sums(0, 6_000, 0),
  sent_at: late.sent_at,
  history: lateHistory,
  can_check: true,
  can_resend: false,
  version: 3,
  server_time: READ,
};
const refusedPage = {
  ...refusedRow,
  currency: "XOF",
  provider_reference: "SIM-REF-000231",
  received_xof: 5_000,
  ...sums(0, 5_000, 0),
  sent_at: day5("07:01"),
  history: [
    step("created", day5("07:00")),
    step("sent", day5("07:01"), { amount_xof: 5_000 }),
    step("heard", day5("07:15"), { said: "failed", effective_at: day5("07:14") }),
    step("failed", day5("07:15")),
  ],
  can_check: false,
  can_resend: true,
  version: 2,
  server_time: READ,
};
const differencePage = {
  ...differenceRow,
  currency: "XOF",
  provider_reference: "SIM-REF-000229",
  received_xof: 15_000,
  final_price_xof: 10_000,
  ...sums(0, 5_000, 10_000),
  sent_at: difference.sent_at,
  history: [
    step("created", difference.owed_since),
    step("sent", difference.sent_at, { amount_xof: 5_000 }),
    step("answered", difference.sent_at, { said: "pending" }),
  ],
  can_check: true,
  can_resend: false,
  version: 2,
  server_time: READ,
};
const lateConfirmed = {
  ...without(latePage, "assignee", "next_check_at", "trouble"),
  state: "confirmed",
  late: false,
  partner: { ...word("confirmed", day5("10:01")), effective_at: day5("09:58") },
  ...sums(6_000, 0, 0),
  confirmed_at: day5("09:58"),
  updated_at: day5("10:01"),
  history: [
    ...lateHistory,
    step("asked", day5("10:01"), { by: founder, note: "La cliente demande où en est son argent." }),
    step("answered", day5("10:01"), { said: "confirmed", effective_at: day5("09:58"), amount_xof: 6_000 }),
    step("confirmed", day5("10:01")),
  ],
  can_check: false,
  version: 4,
  server_time: day5("10:01"),
};
/** The partner's record then shows a second movement for the one instruction. */
const movedTwice = {
  ...lateConfirmed,
  trouble: "mismatch",
  updated_at: day5("10:05"),
  history: [
    ...lateConfirmed.history,
    step("heard", day5("10:04"), { said: "confirmed", effective_at: day5("10:03"), amount_xof: 6_000 }),
    step("answered", day5("10:05"), { said: "confirmed", effective_at: day5("10:03"), amount_xof: 6_000 }),
  ],
  can_check: true,
  version: 6,
  server_time: day5("10:05"),
};
const relaunched = {
  ...without(refusedPage, "provider_reference", "partner", "sent_at", "trouble"),
  id: "ref_ben_kit_2",
  reference: "E9LK-5RWB",
  state: "due",
  replaces: refusedPage.id,
  updated_at: day5("10:05"),
  history: [step("created", day5("10:05"), { by: founder, note: "Refusé par le partenaire, rien n’a été rendu." })],
  can_resend: false,
  version: 1,
  server_time: day5("10:05"),
};
/** Decided for the buyer once the shop was paid (FQ128), days after the difference went back. */
const waitingPage = {
  ...without(differencePage, "provider_reference", "partner", "sent_at"),
  id: "ref_debby_ventilateur_2",
  reference: "N5GD-1VKY",
  amount_xof: 10_000,
  reason: "dispute",
  state: "due",
  awaiting_recovery: true,
  ...sums(5_000, 10_000, 0),
  owed_since: "2026-12-10T11:00:00Z",
  updated_at: "2026-12-10T11:00:00Z",
  history: [step("created", "2026-12-10T11:00:00Z", { by: founder })],
  can_check: false,
  version: 1,
  server_time: "2026-12-10T11:30:00Z",
};

// Payments.
const paid = <T extends object>(payment: Paid, provider: string, more: T) => ({
  id: payment.id,
  reference: payment.reference,
  provider_reference: provider,
  account_reference: DEBBY,
  kind: payment.kind,
  state: payment.state,
  simulated: true,
  currency: "XOF",
  amount_xof: payment.amount_xof,
  fees_xof: 0,
  network: NETWORK,
  has_place: true,
  refunds: [] as unknown[],
  confirmed_back_xof: 0,
  refund_owed_xof: 0,
  can_check: false,
  started_at: payment.started_at,
  server_time: READ,
  ...more,
});

const noAnswer = { trouble: "no_answer", since: day5("10:00"), waits_for: "partner" };
const rizPage = paid(riz, "SIM-PAY-000388", {
  partner: word("pending", day5("09:50")),
  has_place: false,
  order: order("ord_debby_riz", "G4QX-7NVC", riz, "open", 15_000, noShare("undecided")),
  check: noAnswer,
  history: [
    step("created", day5("09:50")),
    step("sent", day5("09:50"), { amount_xof: 3_000 }),
    step("answered", day5("09:50"), { said: "pending" }),
    step("asked", day5("09:55")),
    step("no_answer", day5("09:55")),
  ],
  can_check: true,
  updated_at: READ,
});
const rizConfirmed = {
  ...without(rizPage, "check"),
  state: "confirmed",
  partner: { ...word("confirmed", day5("10:02")), effective_at: day5("09:51") },
  received_xof: 3_000,
  has_place: true,
  confirmed_at: day5("09:51"),
  history: [
    ...rizPage.history,
    step("asked", day5("10:02"), { by: founder }),
    step("answered", day5("10:02"), { said: "confirmed", effective_at: day5("09:51"), amount_xof: 3_000 }),
    step("confirmed", day5("10:02")),
  ],
  can_check: false,
  updated_at: day5("10:02"),
  server_time: day5("10:02"),
};
const ventilateurPage = paid(ventilateur, "SIM-PAY-000371", {
  received_xof: 15_000,
  partner: { ...word("confirmed", "2026-12-03T10:13:00Z"), effective_at: "2026-12-03T10:13:00Z" },
  order: order(
    "ord_debby_ventilateur",
    "V5KD-8HWN",
    ventilateur,
    "successful",
    15_000,
    { amount_xof: 10_000, state: "held", reasons: ["refund_open"] },
    { final_price_xof: 10_000, collected_at: "2026-12-04T18:30:00Z" },
  ),
  refunds: [differenceRow],
  refund_owed_xof: 5_000,
  history: [
    step("created", ventilateur.started_at),
    step("sent", ventilateur.started_at, { amount_xof: 15_000 }),
    step("heard", "2026-12-03T10:13:00Z", { said: "confirmed", amount_xof: 15_000 }),
    step("confirmed", "2026-12-03T10:13:00Z"),
  ],
  confirmed_at: ventilateur.confirmed_at,
  updated_at: "2026-12-04T18:00:00Z",
});
const huilePage = paid(huile, "SIM-PAY-000352", {
  received_xof: 6_000,
  partner: word("confirmed", "2026-12-01T11:06:00Z"),
  order: order("ord_debby_huile", "L8PT-2WRZ", huile, "failed", 6_000, noShare("none")),
  refunds: [lateRow],
  refund_owed_xof: 6_000,
  history: [
    step("created", huile.started_at),
    step("sent", huile.started_at, { amount_xof: 6_000 }),
    step("heard", huile.confirmed_at, { said: "confirmed", amount_xof: 6_000 }),
    step("confirmed", huile.confirmed_at),
  ],
  confirmed_at: huile.confirmed_at,
  updated_at: "2026-12-03T18:00:00Z",
});
/** The partner took 2 500 where 3 000 were asked (F13). */
const wrongSum = {
  ...without(rizConfirmed, "confirmed_at"),
  partner: { ...word("confirmed", day5("09:31")), effective_at: day5("09:31") },
  id: "pay_ben_riz",
  reference: "Z6TB-4QCN",
  provider_reference: "SIM-PAY-000385",
  account_reference: BEN,
  received_xof: 2_500,
  has_place: false,
  order: order("ord_ben_riz", "F6MJ-9DKB", riz, "open", 15_000, noShare("undecided")),
  check: { trouble: "wrong_amount", since: day5("09:31"), waits_for: "operator" },
  difference: { id: "dif_riz", reference: "R3VN-7JLX", resolved: false },
  history: [
    step("created", day5("09:30")),
    step("sent", day5("09:30"), { amount_xof: 3_000 }),
    step("heard", day5("09:31"), { said: "confirmed", amount_xof: 2_500 }),
  ],
  state: "to_verify",
  can_check: false,
  started_at: day5("09:30"),
  updated_at: day5("09:31"),
  server_time: READ,
};
/** The partner took the 3 000 asked, for another shop: its record has said so for a day (F13). */
const otherShop = {
  ...wrongSum,
  id: "pay_ben_riz_ailleurs",
  reference: "W8RD-3KFM",
  received_xof: 3_000,
  for_another_shop: true,
  check: { trouble: "mismatch", since: day5("09:31"), waits_for: "operator" },
  history: [
    step("created", day5("09:30")),
    step("sent", day5("09:30"), { amount_xof: 3_000 }),
    step("heard", day5("09:31"), { said: "confirmed", amount_xof: 3_000 }),
  ],
};
const notAsked = {
  id: "pay_unasked",
  reference: "X2HG-9LVP",
  provider_reference: "SIM-PAY-000390",
  state: "to_verify",
  simulated: true,
  currency: "XOF",
  received_xof: 4_000,
  network: NETWORK,
  partner: word("confirmed", day5("06:00")),
  has_place: false,
  refunds: [],
  confirmed_back_xof: 0,
  refund_owed_xof: 0,
  check: { trouble: "not_asked", since: day5("06:00"), waits_for: "operator" },
  difference: { id: "dif_sans_demande", reference: "B9QW-5TGC", resolved: false },
  history: [step("heard", day5("06:00"), { said: "confirmed", amount_xof: 4_000 })],
  can_check: false,
  updated_at: day5("06:00"),
  server_time: READ,
};
const takenBack = {
  ...paid({ ...polo, id: "pay_ben_polo", reference: "K3WS-6PZF" }, "SIM-PAY-000360", {}),
  account_reference: BEN,
  state: "reversed",
  received_xof: 1_000,
  partner: { ...word("reversed", day5("08:00")), effective_at: day5("07:58") },
  has_place: false,
  order: order(
    "ord_ben_polo",
    "S3YN-5HGQ",
    polo,
    "successful",
    3_000,
    { amount_xof: 1_000, state: "held", reasons: ["payment_reversed"] },
    { final_price_xof: 2_500, collected_at: "2026-12-04T17:30:00Z" },
  ),
  check: { trouble: "taken_back", since: day5("08:00"), waits_for: "operator" },
  recovery_case: { id: "cas_recovery_polo", reference: "E9TB-4LXN", resolved: false },
  history: [
    step("created", polo.started_at),
    step("sent", polo.started_at, { amount_xof: 1_000 }),
    step("heard", polo.confirmed_at, { said: "confirmed", amount_xof: 1_000 }),
    step("confirmed", polo.confirmed_at),
    step("heard", day5("08:00"), { said: "reversed", effective_at: day5("07:58"), amount_xof: 1_000 }),
    step("reversed", day5("08:00")),
  ],
  taken_back_xof: 1_000,
  confirmed_at: polo.confirmed_at,
  reversed_at: day5("07:58"),
  updated_at: day5("08:00"),
};

/** The second debit for one deposit of Debby's: no place, all of it on its way back (T35; F12). */
const twicePage = paid(twice, "SIM-PAY-000361", {
  received_xof: 1_000,
  partner: { ...word("confirmed", twice.confirmed_at), effective_at: twice.confirmed_at },
  has_place: false,
  repeats: polo.id,
  refunds: [{ ...refundOf(twice, second), partner: word("pending", second.sent_at), updated_at: second.sent_at }],
  refund_owed_xof: 1_000,
  history: [
    step("heard", twice.confirmed_at, { said: "confirmed", amount_xof: 1_000 }),
    step("confirmed", twice.confirmed_at),
  ],
  confirmed_at: twice.confirmed_at,
  updated_at: twice.confirmed_at,
  server_time: "2026-12-02T17:00:00Z",
});

interface Checked {
  id: string;
  reference: string;
  state: string;
  check: object;
  partner?: object;
  received_xof?: number;
}
const toCheck = (payment: Checked, more: object) => ({
  id: payment.id,
  reference: payment.reference,
  simulated: true,
  state: payment.state,
  ...payment.check,
  ...(payment.received_xof === undefined ? {} : { received_xof: payment.received_xof }),
  ...(payment.partner === undefined ? {} : { partner: payment.partner }),
  ...more,
});
const found = (payment: Paid, more: object) => ({
  id: payment.id,
  reference: payment.reference,
  simulated: true,
  kind: payment.kind,
  state: payment.state,
  amount_xof: payment.amount_xof,
  product_title: payment.for.variant.title,
  quantity: 1,
  branch: payment.for.branch,
  started_at: payment.started_at,
  ...more,
});

export const STUDIO_PAYMENT_EXAMPLES: Record<string, Examples> = {
  listStudioPaymentsToCheck: {
    some: {
      summary: "Three wait for someone here, one for the partner",
      value: {
        items: [
          toCheck(notAsked, {}),
          toCheck(takenBack, { asked_xof: 1_000, branch: polo.for.branch }),
          toCheck(wrongSum, { asked_xof: 3_000, branch: riz.for.branch }),
          toCheck(rizPage, { asked_xof: 3_000, branch: riz.for.branch }),
        ],
        server_time: READ,
      },
    },
    none: { summary: "Nothing to check", value: { items: [], server_time: READ } },
  },
  searchStudioPayments: {
    account: {
      summary: "By the buyer's account: its payments, the last first",
      value: {
        items: [
          found(riz, { updated_at: READ }),
          found(ventilateur, {
            received_xof: 15_000,
            refund_state: "in_progress",
            updated_at: "2026-12-04T18:00:00Z",
          }),
          found(polo, { received_xof: 1_000, updated_at: polo.confirmed_at }),
          found(huile, { received_xof: 6_000, refund_state: "to_verify", updated_at: "2026-12-03T18:00:00Z" }),
        ],
        more: false,
        server_time: READ,
      },
    },
    one: {
      summary: "By a payment's own reference, or the partner's",
      value: { items: [found(riz, { updated_at: READ })], more: false, server_time: READ },
    },
    none: { summary: "Nothing under this reference", value: { items: [], more: false, server_time: READ } },
  },
  getStudioPayment: {
    no_answer: { summary: "No answer from the partner after ten minutes", value: rizPage },
    confirmed: {
      summary: "Confirmed; the difference is on its way back, and holds the shop's share",
      value: ventilateurPage,
    },
    refund_late: { summary: "Confirmed; all of it owed back, and late", value: huilePage },
    wrong_amount: { summary: "The partner took another sum than asked", value: wrongSum },
    other_shop: { summary: "The partner took it for another shop, or didn't say which", value: otherShop },
    received_twice: { summary: "A second debit for one payment: no place, all of it going back", value: twicePage },
    not_asked: { summary: "A debit Mon Bro never asked for", value: notAsked },
    taken_back: { summary: "Taken back by the partner after the pickup: who bears it isn't settled", value: takenBack },
  },
  checkStudioPayment: {
    confirmed: {
      summary: "The partner answers: the money was taken",
      value: { reply: "answered", payment: rizConfirmed },
    },
    unreachable: {
      summary: "The partner doesn't answer: nothing changes",
      value: { reply: "unreachable", payment: rizPage },
    },
    asked_recently: {
      summary: "Asked less than 15 seconds ago",
      value: { reply: "asked_recently", payment: rizPage },
    },
  },
  listStudioRefunds: {
    to_check: {
      summary: "One late, followed; one refused by the partner",
      value: { items: [lateRow, refusedRow], server_time: READ },
    },
    all: { summary: "Every refund", value: { items: [lateRow, differenceRow, refusedRow], server_time: READ } },
    none: { summary: "No refund to check", value: { items: [], server_time: READ } },
  },
  getStudioRefund: {
    late: { summary: "Past its 24 hours: the partner still says pending", value: latePage },
    refused: { summary: "Refused for good, nothing given back: another may be made", value: refusedPage },
    yours: {
      summary: "The same, read by whoever made that purchase: another person makes the new one (FQ150)",
      value: { ...refusedPage, your_part: "buyer" },
    },
    in_progress: { summary: "The difference at the final price, on its way", value: differencePage },
    confirmed: { summary: "Gone back, on the partner's word", value: lateConfirmed },
    moved_twice: { summary: "Gone back, and the partner now shows a second movement: to check", value: movedTwice },
    awaiting_recovery: {
      summary: "Decided after the shop was paid: it waits for the shop's money, the difference already back",
      value: waitingPage,
    },
  },
  reconcileStudioRefund: {
    confirmed: {
      summary: "The partner answers: the buyer has it",
      value: { reply: "answered", refund: lateConfirmed },
    },
    still_waiting: { summary: "The partner still says pending", value: { reply: "answered", refund: latePage } },
    unreachable: {
      summary: "The partner doesn't answer: nothing changes",
      value: { reply: "unreachable", refund: latePage },
    },
  },
  followStudioRefund: {
    followed: { summary: "The operator follows it, and looks again at 16:00", value: latePage },
  },
  relaunchStudioRefund: {
    made: { summary: "Another refund for the same sum, owed and not sent yet", value: relaunched },
  },
};
