// Studio's payouts, statements, differences and corrections as the mock serves them (S11, S12), on Tuesday
// 8 December 2026 at 10:00: the same payouts and blocked sales as Boutique A reads (./shop-money.ts), and
// the same payments as S09 (./studio-payments.ts).
// - One payout of Boutique A's and one of Boutique Awa's wait to be sent (FQ124). In a list, a page and a last look of its
//   own, so does one of Comptoir Issa's, whose money the partner has refused twice.
// - For the fan `H6WN-2PQD`, we gave back 5 000 and the statement of the 7th has 5 500: that alone holds its
//   10 000. The founder proposes that the 500 are the partner's fee, and a second operator approves (FQ127).
// - The partner took 4 000 nobody asked for, and 2 500 where 3 000 were asked (F13).
// - It took back the deposit of a polo already handed over, and nobody bears it yet (spec §17).
// The other examples are other days': a payout its statement left out, one it refused and may have paid, a
// refund it sent twice, a payment of more than was asked.
// Everything is the simulated partner's (T44), and synthetic (T60): its references begin with `SIM-`.
import type { Examples } from "./examples.ts";
import { without } from "./payments.ts";
import { SHOP_STORY as shop } from "./shop-money.ts";
import { STUDIO_MONEY_CASES } from "./studio-cases.ts";
import { branches, people } from "./world.ts";

const NOW = shop.now;
const founder = { user_id: people.founder.id };
const second = { user_id: "usr_finance", display_name: "Fatou" };
const boutiqueA = branches.boutiqueAGounghin;
const dec = (day: number, time: string) => `2026-12-${String(day).padStart(2, "0")}T${time}:00Z`;
const step = (kind: string, at: string, more: object = {}) => ({ kind, at, ...more });
const word = (status: string, heardAt: string, more: object = {}) => ({ status, heard_at: heardAt, ...more });

// S11: the payouts.

const { preparing, noWord, refused, paid, before } = shop.payouts;
const summary = <T extends object>(payout: T, more: object = {}) => ({
  ...without(payout as T & Record<string, unknown>, "currency", "lines", "server_time"),
  branch: boutiqueA,
  holder: "shop",
  account_verified_at: "2026-11-20T09:02:00Z",
  no_trace: false,
  ...more,
});
/** A record on another page, by its reference; `over` says that a case or a difference is. */
const link = ({ id, reference }: { id: string; reference: string }) => ({ id, reference });
const followed = (one: { id: string; reference: string }, over = false) => ({ ...link(one), resolved: over });
const preparingRow = { ...summary(preparing), refused_before: 0 };
const awaRow = {
  ...preparingRow,
  id: "pyo_awa_1208",
  reference: "L6RC-9WKB",
  branch: branches.boutiqueAwaPissy,
  amount_xof: 28_500,
  sales: 2,
  network: "Réseau B",
  number_suffix: "08",
  holder: "owner",
  account_verified_at: "2026-11-27T15:10:00Z",
};
const refusedTwiceRow = {
  ...awaRow,
  id: "pyo_issa_1208",
  reference: "D8JT-4QMV",
  branch: branches.comptoirIssaPatteDoie,
  amount_xof: 75_000,
  sales: 1,
  number_suffix: "31",
  account_verified_at: "2026-11-24T11:35:00Z",
  refused_before: 2,
};
const paidRow = summary(paid, {
  partner: word("confirmed", dec(7, "08:01"), { effective_at: paid.paid_at }),
});
const beforeRow = summary(before, {
  partner: word("confirmed", "2026-11-25T09:00:00Z", { effective_at: before.paid_at }),
});
const noWordRow = summary(noWord, { trouble: "no_answer", partner: word("pending", dec(8, "09:00")) });
const refusedRow = summary(refused, { refusal: "other", partner: word("failed", dec(8, "09:10")) });
const sentRow = summary(preparing, { state: "sent", sent_at: dec(8, "10:05") });
const awaSentRow = { ...without(awaRow, "refused_before"), state: "sent", sent_at: dec(8, "10:05") };

const money = {
  simulated: true,
  at_partner_xof: shop.finances.at_partner_xof,
  ready_xof: shop.finances.ready_xof,
  on_its_way_xof: shop.finances.on_its_way_xof,
  waiting_xof: shop.finances.waiting_xof,
  blocked_xof: shop.finances.blocked_xof,
};
const kitLine = (reference: string) => ({
  sale_id: `ord_kit_${reference.slice(0, 4).toLowerCase()}`,
  reference,
  payment_id: `pay_kit_${reference.slice(0, 4).toLowerCase()}`,
  product_title: "Kit solaire",
  quantity: 1,
  amount_xof: 40_000,
  collected_at: dec(5, "17:00"),
});
const page = <T extends object>(row: T, more: object = {}) => ({
  ...row,
  currency: "XOF",
  lines: [kitLine("C4TM-8NXR")],
  branch_money: money,
  history: [step("created", preparing.prepared_at)],
  can_send: false,
  kept_by: [],
  can_check: false,
  server_time: NOW,
  ...more,
});
const preparingPage = page(preparingRow, { can_send: true });
/** Sent on the 6th, then on the 7th, and refused both times. */
const refusedTwicePage = page(refusedTwiceRow, {
  last_refused: { id: "pyo_issa_1207", reference: "M3KC-7PWX" },
  lines: [{ ...kitLine("W5RD-8NHL"), amount_xof: 75_000, collected_at: dec(3, "09:20") }],
  branch_money: {
    ...{ simulated: true, at_partner_xof: 75_000, ready_xof: 75_000 },
    ...{ on_its_way_xof: 0, waiting_xof: 0, blocked_xof: 0 },
  },
  can_send: true,
});
const sentPage = page(sentRow, {
  branch_money: { ...money, ready_xof: 0, on_its_way_xof: 40_000 },
  history: [...preparingPage.history, step("sent", dec(8, "10:05"), { amount_xof: 40_000, by: founder })],
  can_check: true,
  server_time: dec(8, "10:05"),
});
const noWordPage = page(noWordRow, {
  provider_reference: "SIM-OUT-000044",
  lines: [kitLine("N4XC-7QRB")],
  branch_money: { ...money, at_partner_xof: 220_000, on_its_way_xof: 40_000 },
  case: followed(STUDIO_MONEY_CASES.shop_payout),
  history: [
    ...preparingPage.history,
    step("sent", dec(8, "09:00"), { amount_xof: 40_000, by: founder }),
    step("answered", dec(8, "09:00"), { said: "pending" }),
    step("asked", dec(8, "09:30")),
    step("no_answer", dec(8, "09:30")),
  ],
  can_check: true,
});
const noWordPaid = {
  ...without(noWordPage, "trouble"),
  state: "paid",
  paid_at: dec(8, "09:42"),
  partner: word("confirmed", dec(8, "10:10"), { effective_at: dec(8, "09:42") }),
  branch_money: money,
  history: [
    ...noWordPage.history,
    step("asked", dec(8, "10:10"), { by: founder, note: "La boutique ne voit rien sur son compte." }),
    step("answered", dec(8, "10:10"), { said: "confirmed", effective_at: dec(8, "09:42"), amount_xof: 40_000 }),
    step("confirmed", dec(8, "10:10")),
  ],
  can_check: false,
  server_time: dec(8, "10:10"),
};
/** Its sale is to be paid again, by a later payout. */
const REFUSED_OUT = "SIM-OUT-000045";
const refusedPage = page(refusedRow, {
  provider_reference: REFUSED_OUT,
  lines: [kitLine("K7DV-2HWM")],
  branch_money: { ...money, at_partner_xof: 220_000, ready_xof: 80_000 },
  history: [
    ...preparingPage.history,
    step("sent", dec(8, "09:00"), { amount_xof: 40_000, by: founder }),
    step("heard", dec(8, "09:10"), { said: "failed" }),
    step("failed", dec(8, "09:10")),
  ],
});
const paidPage = page(paidRow, {
  provider_reference: "SIM-OUT-000041",
  lines: paid.lines.map((line) => ({
    ...line,
    payment_id: line.sale_id === "ord_debby_ventilateur" ? "pay_debby_ventilateur" : line.sale_id.replace("ord", "pay"),
  })),
  history: [
    step("created", paid.prepared_at),
    step("sent", paid.sent_at, { amount_xof: paid.amount_xof, by: founder }),
    step("answered", paid.sent_at, { said: "pending" }),
    step("heard", dec(7, "08:01"), { said: "confirmed", effective_at: paid.paid_at, amount_xof: paid.amount_xof }),
    step("confirmed", dec(7, "08:01")),
  ],
});

// S11: the sales not payable yet.

const { disputed, otherSum } = shop.blocked;
const hold = (reason: string, since: string, more: object = {}) => ({ reason, since, ...more });
const polo = shop.takenBack.sale;
const heldPolo = {
  sale_id: polo.sale_id,
  reference: polo.reference,
  simulated: true,
  payment_id: "pay_ben_polo",
  branch: shop.takenBack.branch,
  product_title: polo.product_title,
  quantity: 1,
  amount_xof: polo.share_xof,
  state: "held",
  since: shop.takenBack.opened_at,
  collected_at: polo.collected_at,
  payable_from: dec(6, "17:30"),
  holds: [hold("payment_reversed", shop.takenBack.opened_at, { followed_in: link(STUDIO_MONEY_CASES.reversal) })],
};
const heldFan = (sale: typeof disputed | typeof otherSum, payment: string, payable: string, reason: object) => ({
  ...without(sale as typeof disputed, "reasons", "blocked_since", "case_id"),
  payment_id: payment,
  branch: boutiqueA,
  state: "held",
  since: sale.blocked_since,
  payable_from: payable,
  holds: [reason],
});
const heldDisputed = heldFan(
  disputed,
  "pay_ben_ventilateur",
  dec(7, "11:00"),
  hold("dispute", disputed.blocked_since, { followed_in: link(STUDIO_MONEY_CASES.asked) }),
);
const heldDifference = heldFan(
  otherSum,
  "pay_ventilateur_ecart",
  dec(7, "15:20"),
  hold("partner_difference", otherSum.blocked_since, {
    followed_in: { id: "dif_ventilateur", reference: "K2DP-8XHT" },
  }),
);
/** Its payment was taken back, and Mon Bro bears it: its shop is paid once Mon Bro has put as much at the partner. */
const heldForMonBro = { ...heldPolo, holds: [hold("loss_to_cover", dec(8, "15:00"))], since: dec(8, "15:00") };
const waitingKit = {
  sale_id: "ord_kit_t7wq",
  reference: "T7WQ-3DLN",
  simulated: true,
  payment_id: "pay_kit_t7wq",
  branch: boutiqueA,
  product_title: "Kit solaire",
  quantity: 1,
  amount_xof: 75_000,
  state: "waiting",
  since: dec(6, "18:00"),
  holds: [],
};
const collectedKit = {
  ...waitingKit,
  sale_id: "ord_kit_y2hb",
  reference: "Y2HB-6VPG",
  payment_id: "pay_kit_y2hb",
  amount_xof: 45_000,
  since: dec(6, "18:30"),
  collected_at: dec(7, "12:00"),
  payable_from: dec(9, "12:00"),
};
/** A case decided for the shop on the 10th: 48 hours more, so that the customer can appeal (FQ125). */
const decidedForShop = {
  ...without(heldDisputed, "holds"),
  state: "waiting",
  since: dec(4, "18:00"),
  payable_from: dec(12, "11:00"),
  holds: [],
};
/** Boutique Awa: a customer's report, then a refund the partner sent twice. */
const AWA = { sale_id: "ord_awa_ventilateur", reference: "N2KW-8JTB", branch: branches.boutiqueAwaPissy };
const TWICE = { id: "dif_double", reference: "D5GP-3YKW" };
const awaSale = {
  ...AWA,
  simulated: true,
  payment_id: "pay_awa_ventilateur",
  product_title: disputed.product_title,
  quantity: 1,
  amount_xof: 10_000,
  collected_at: dec(8, "16:00"),
  payable_from: dec(10, "16:00"),
};
const heldTwice = {
  ...awaSale,
  state: "held",
  since: dec(9, "09:00"),
  holds: [
    hold("dispute", dec(9, "09:00"), { followed_in: { id: "cas_awa_ventilateur", reference: "H3TM-6WRD" } }),
    hold("partner_difference", dec(10, "06:00"), { followed_in: TWICE }),
  ],
};
/** Its account changed: the 72 hours hold every sale of the branch, once its own time has come (FQ129). */
const newAccount = hold("account_not_verified", dec(8, "15:00"), { until: dec(11, "15:00") });
const heldForAll = {
  ...awaSale,
  sale_id: "ord_awa_kit",
  reference: "X8LQ-4DVN",
  payment_id: "pay_awa_kit",
  product_title: "Kit solaire",
  amount_xof: 28_500,
  collected_at: dec(7, "11:00"),
  payable_from: dec(9, "11:00"),
  state: "held",
  since: newAccount.since,
  holds: [newAccount],
};
const waitingForAll = {
  ...without(heldForAll, "collected_at", "payable_from"),
  sale_id: "ord_awa_kit_2",
  reference: "R6HJ-9PTC",
  payment_id: "pay_awa_kit_2",
  amount_xof: 60_000,
  state: "waiting",
  since: dec(9, "18:00"),
};
const noMoney = {
  simulated: true,
  ...{ at_partner_xof: 0, ready_xof: 0, on_its_way_xof: 0, waiting_xof: 0, blocked_xof: 0 },
};

// S11: a sending.

const leftOut = {
  payout_id: refusedTwiceRow.id,
  reference: refusedTwiceRow.reference,
  branch: refusedTwiceRow.branch,
  why: "nothing_left",
};
const preview = {
  preview_id: "prv_payouts_1",
  simulated: true,
  currency: "XOF",
  payouts: [preparingRow, awaRow],
  left_out: [] as object[],
  total_xof: 68_500,
  expires_at: dec(8, "10:12"),
  server_time: dec(8, "10:02"),
};

// S12: the statements.

const statement = (day: number, sums: number[], more: object = {}) => ({
  id: `stm_12${String(day).padStart(2, "0")}`,
  simulated: true,
  day: `2026-12-${String(day).padStart(2, "0")}`,
  received_at: dec(day + 1, "05:50"),
  state: "agrees",
  lines: sums[0],
  same: sums[1],
  differences: sums[2],
  open_differences: sums[3],
  ...more,
});
const statement7 = statement(7, [14, 13, 1, 1], { state: "differs" });
const statement6 = statement(6, [9, 9, 0, 0]);
const statement4 = statement(4, [11, 11, 0, 0]);
const statement8 = statement(8, [6, 6, 0, 0]);
const side = (opening: number, into: number, out: number, corrections = 0) => ({
  opening_xof: opening,
  in_xof: into,
  out_xof: out,
  corrections_xof: corrections,
  closing_xof: opening + into - out + corrections,
});
const statementPage = (
  row: object,
  partner: ReturnType<typeof side>,
  ours: typeof partner,
  now: string,
  toCover = 0,
) => ({
  ...row,
  currency: "XOF",
  partner,
  ours,
  opening_gap_xof: partner.opening_xof - ours.opening_xof,
  gap_xof: partner.closing_xof - ours.closing_xof,
  to_cover_xof: toCover,
  server_time: now,
});
const day7 = [side(612_000, 96_000, 130_500), side(612_000, 96_000, 130_000)] as const;
const page7 = statementPage(statement7, ...day7, NOW);
/** The same day once its difference is settled: its sums stay what they were (T40). */
const page7Settled = statementPage({ ...statement7, state: "settled", open_differences: 0 }, ...day7, dec(9, "08:00"));
/** The next day: the fee approved that day brings the two together, and Mon Bro has 500 to put back. */
const day8 = [side(day7[0].closing_xof, 34_000, 40_000), side(day7[1].closing_xof, 34_000, 40_000, -500)] as const;
const page8 = statementPage(statement8, ...day8, dec(9, "08:00"), 500);
const page8Checking = statementPage(statement(8, [6, 0, 0, 0], { state: "checking" }), ...day8, dec(9, "05:51"), 500);
/** The 9th began with 1 200 less at the partner than the 8th had ended with, though each of its lines is ours too. */
const statement9 = statement(9, [4, 4, 1, 1], { state: "differs" });
const day9 = [side(day8[0].closing_xof - 1_200, 21_000, 0), side(day8[1].closing_xof, 21_000, 0)] as const;
const page9 = { ...statementPage(statement9, ...day9, dec(10, "08:00"), 500), off_statement_xof: -1_200 };

// S12: the differences.

const partnerSide = (reference: string, direction: string, amount: number, at: string, times = 1) => ({
  reference,
  direction,
  amount_xof: amount,
  times,
  at,
});
/** Ours: `recorded` on the partner's word, or only asked for. */
const ourSide = (recorded: boolean, ...side: Parameters<typeof partnerSide>) => ({ ...partnerSide(...side), recorded });
const REFUNDED = dec(7, "09:12");
const FAN = {
  sale_id: otherSum.sale_id,
  reference: otherSum.reference,
  branch: boutiqueA,
  share_xof: otherSum.amount_xof,
};
const fanRow = {
  id: "dif_ventilateur",
  reference: "K2DP-8XHT",
  simulated: true,
  kind: "amount",
  movement: "refund",
  state: "open",
  statement_id: statement7.id,
  day: "2026-12-07",
  ours: ourSide(true, "SIM-REF-000240", "out", 5_000, REFUNDED),
  partner: partnerSide("SIM-REF-000240", "out", 5_500, REFUNDED),
  gap_xof: -500,
  blocks: [FAN],
  assignee: founder,
  next_check_at: dec(9, "10:00"),
  opened_at: otherSum.blocked_since,
  updated_at: dec(8, "09:40"),
};
const unaskedRow = {
  id: "dif_sans_demande",
  reference: "B9QW-5TGC",
  simulated: true,
  kind: "partner_only",
  movement: "payment",
  state: "open",
  day: "2026-12-05",
  partner: partnerSide("SIM-PAY-000390", "in", 4_000, dec(5, "06:00")),
  gap_xof: 4_000,
  blocks: [] as object[],
  opened_at: dec(5, "06:00"),
  updated_at: dec(5, "06:00"),
};
const otherAmountRow = {
  ...unaskedRow,
  id: "dif_riz",
  reference: "R3VN-7JLX",
  kind: "amount",
  ours: ourSide(false, "SIM-PAY-000385", "in", 3_000, dec(5, "09:30")),
  partner: partnerSide("SIM-PAY-000385", "in", 2_500, dec(5, "09:31")),
  gap_xof: -500,
  opened_at: dec(5, "09:31"),
  updated_at: dec(5, "09:31"),
};
const settledRow = {
  id: "dif_versement",
  reference: "G5MF-2WZP",
  simulated: true,
  kind: "ours_only",
  movement: "payout",
  state: "settled",
  statement_id: "stm_1124",
  day: "2026-11-24",
  ours: ourSide(true, "SIM-OUT-000033", "out", before.amount_xof, before.paid_at),
  gap_xof: before.amount_xof,
  blocks: [] as object[],
  opened_at: "2026-11-25T06:00:00Z",
  updated_at: "2026-11-26T06:00:00Z",
};

const nothingMoves = {
  amount_xof: 0,
  refund_xof: 0,
  shop_loses_xof: 0,
  shop_owes_xof: 0,
  lost_xof: 0,
  left_xof: 0,
  frees: [] as object[],
};
const option = (kind: string, effect: object, needsProof = false) => ({
  kind,
  effect: { ...nothingMoves, ...effect },
  needs_proof: needsProof,
});
const frees = (sale: object, stillHeldBy: string[] = []) => ({ frees: [{ ...sale, still_held_by: stillHeldBy }] });
const theirFee = option("partner_fee", { amount_xof: 500, ...frees(FAN) });
const fanOptions = [
  theirFee,
  option("keep_ours", frees(FAN), true),
  option("loss", { amount_xof: 500, lost_xof: 500, ...frees(FAN) }),
];
const difference = <T extends object, M extends object>(row: T, more: M) => ({
  ...row,
  currency: "XOF",
  proofs: [] as object[],
  corrections: [] as object[],
  options: [] as object[],
  can_check: true,
  version: 1,
  server_time: NOW,
  ...more,
});
const fanHistory = [
  step("found", fanRow.opened_at),
  step("followed", dec(8, "09:40"), { by: founder, note: "Le partenaire est prévenu : 500 F de plus." }),
];
const fanPage = difference(fanRow, {
  payment: { id: "pay_ventilateur_ecart", reference: "Y7CG-4MNT" },
  refund: { id: "ref_ventilateur_ecart", reference: "J8SB-6XLP" },
  options: fanOptions,
  history: fanHistory,
  version: 2,
});
const askedSteps = [
  step("asked", dec(8, "10:05"), { by: founder, note: "Le relevé dit 5 500." }),
  step("answered", dec(8, "10:05"), { amount_xof: 5_500, times: 1 }),
];
const fanAsked = {
  ...fanPage,
  history: [...fanHistory, ...askedSteps],
  updated_at: dec(8, "10:05"),
  version: 3,
  server_time: dec(8, "10:05"),
};
const PROOF_AT = dec(8, "10:15");
const proof = (now: string, until: string) => ({
  id: "upl_proof_ecart",
  content_type: "application/pdf",
  url: "https://storage.example.invalid/object/sign/private/proofs/upl_proof_ecart?token=mock",
  url_expires_at: until,
  added_at: now,
  by: founder,
});
const fanProof = {
  ...fanAsked,
  options: fanOptions.map((one) => ({ ...one, needs_proof: false })),
  proofs: [proof(PROOF_AT, dec(8, "11:15"))],
  history: [
    ...fanAsked.history,
    step("proof_added", PROOF_AT, {
      proofs: 1,
      by: founder,
      note: "Réponse écrite du partenaire : 500 F de frais sur ce remboursement.",
    }),
  ],
  updated_at: PROOF_AT,
  version: 4,
  server_time: PROOF_AT,
};
const WHY = "Le partenaire confirme par écrit 500 F de frais.";
const correction = {
  id: "cor_frais",
  reference: "Z4LK-6NPR",
  simulated: true,
  difference_id: fanRow.id,
  kind: theirFee.kind,
  effect: theirFee.effect,
  state: "proposed",
  reason: WHY,
  by: founder,
  proposed_at: dec(8, "10:20"),
  can_approve: false,
  version: 1,
};
const fanProposed = {
  ...fanProof,
  state: "correction_proposed",
  corrections: [correction],
  options: [],
  history: [...fanProof.history, step("proposed", correction.proposed_at, { by: founder, note: WHY })],
  updated_at: correction.proposed_at,
  version: 5,
  server_time: correction.proposed_at,
};
/** As the second operator reads it: the correction is theirs to decide (FQ127). */
const fanToDecide = {
  ...fanProposed,
  corrections: [{ ...correction, can_approve: true }],
  server_time: dec(8, "10:55"),
};
const APPROVED_AT = dec(8, "11:00");
const AGREED = "La réponse du partenaire est jointe.";
const approved = {
  ...correction,
  state: "approved",
  decided_by: second,
  decided_at: APPROVED_AT,
  decision_note: AGREED,
  version: 2,
};
const fanSettled = {
  ...fanProposed,
  blocks: [],
  state: "settled",
  settled_by: "correction",
  settled_at: APPROVED_AT,
  corrections: [approved],
  proofs: [proof(PROOF_AT, dec(8, "12:00"))],
  history: [
    ...fanProposed.history,
    step("approved", APPROVED_AT, { by: second, note: AGREED }),
    step("settled", APPROVED_AT),
  ],
  can_check: false,
  updated_at: APPROVED_AT,
  version: 6,
  server_time: APPROVED_AT,
};
/** Refused by the second operator: nothing moved, and another may be proposed. */
const NOT_A_FEE = "La réponse du partenaire ne parle pas de frais.";
const refusedCorrection = { ...approved, state: "refused", decision_note: NOT_A_FEE };
const fanRefused = {
  ...fanProof,
  corrections: [refusedCorrection],
  proofs: [proof(PROOF_AT, dec(8, "12:00"))],
  history: [...fanProposed.history, step("refused", APPROVED_AT, { by: second, note: NOT_A_FEE })],
  updated_at: APPROVED_AT,
  version: 6,
  server_time: APPROVED_AT,
};
/** The partner then says 5 300: what was proposed would no longer be true, so it lapsed. */
const CHANGED_AT = dec(8, "10:40");
const lesser = <T extends { effect: { amount_xof: number; lost_xof: number } }>(one: T) => ({
  ...one,
  effect: {
    ...one.effect,
    amount_xof: one.effect.amount_xof === 0 ? 0 : 300,
    lost_xof: one.effect.lost_xof === 0 ? 0 : 300,
  },
});
const fanOutdated = {
  ...fanProof,
  partner: partnerSide("SIM-REF-000240", "out", 5_300, REFUNDED),
  gap_xof: -300,
  corrections: [{ ...correction, state: "outdated", version: 2 }],
  options: fanProof.options.map(lesser),
  history: [
    ...fanProposed.history,
    step("asked", CHANGED_AT, { by: founder, note: "Il parle maintenant de 300 F." }),
    step("answered", CHANGED_AT, { amount_xof: 5_300, times: 1 }),
    step("outdated", CHANGED_AT),
  ],
  updated_at: CHANGED_AT,
  version: 6,
  server_time: CHANGED_AT,
};
/** Another refund of the same sale is on its way: its answer comes first (ADR-077). */
const fanWaits = {
  ...fanPage,
  options: [],
  options_wait_for: { kind: "refund", id: "ref_ventilateur_ecart_2", reference: "B7RX-5NJD" },
};
const unaskedPage = difference(unaskedRow, {
  payment: { id: "pay_unasked", reference: "X2HG-9LVP" },
  give_back_xof: 4_000,
  history: [step("found", unaskedRow.opened_at)],
  // Nobody asked the partner for it: there's nothing of ours to ask about.
  can_check: false,
});
const GIVEN_AT = dec(8, "10:30");
const unaskedGivenBack = {
  ...without(unaskedPage, "give_back_xof"),
  state: "settled",
  refund: { id: "ref_unasked", reference: "T5NR-2CXG" },
  settled_by: "given_back",
  settled_at: GIVEN_AT,
  history: [
    ...unaskedPage.history,
    step("given_back", GIVEN_AT, { amount_xof: 4_000, by: founder, note: "Aucune demande de notre part." }),
    step("settled", GIVEN_AT),
  ],
  can_check: false,
  updated_at: GIVEN_AT,
  version: 2,
  server_time: GIVEN_AT,
};
const otherAmountPage = difference(otherAmountRow, {
  payment: { id: "pay_ben_riz", reference: "Z6TB-4QCN" },
  give_back_xof: 2_500,
  history: [step("found", otherAmountRow.opened_at)],
});
/** 3 500 taken for a deposit of 3 000: it can still be its order's, and the rest goes back. */
const tooMuchPage = difference(
  {
    ...otherAmountRow,
    id: "dif_trop",
    reference: "M4VT-8ZQB",
    day: "2026-12-09",
    ours: ourSide(false, "SIM-PAY-000402", "in", 3_000, dec(9, "14:00")),
    partner: partnerSide("SIM-PAY-000402", "in", 3_500, dec(9, "14:01")),
    gap_xof: 500,
    opened_at: dec(9, "14:01"),
    updated_at: dec(9, "14:01"),
  },
  {
    payment: { id: "pay_awa_riz", reference: "C9NL-7KHG" },
    options: [
      option("match_payment", {
        amount_xof: 3_500,
        refund_xof: 500,
        order: { id: "ord_awa_riz", reference: "W4BZ-9KPS" },
      }),
    ],
    give_back_xof: 3_500,
    history: [step("found", dec(9, "14:01"))],
    server_time: dec(9, "15:00"),
  },
);
/** A refund of 2 000 that left twice: a customer's report and the 72 hours hold the same sale, and still would. */
const STILL = ["account_not_verified", "dispute"];
const twicePage = difference(
  {
    ...fanRow,
    ...TWICE,
    kind: "twice",
    statement_id: "stm_1209",
    day: "2026-12-09",
    ours: ourSide(true, "SIM-REF-000251", "out", 2_000, dec(9, "08:20")),
    partner: partnerSide("SIM-REF-000251", "out", 2_000, dec(9, "08:20"), 2),
    gap_xof: -2_000,
    blocks: [{ ...AWA, share_xof: awaSale.amount_xof }],
    next_check_at: dec(11, "10:00"),
    opened_at: dec(10, "06:00"),
    updated_at: dec(10, "09:00"),
  },
  {
    payment: { id: awaSale.payment_id, reference: "P3YD-6BMX" },
    refund: { id: "ref_awa_ventilateur", reference: "S9FT-2RGC" },
    options: [
      option("keep_ours", frees({ ...AWA, share_xof: awaSale.amount_xof }, STILL), true),
      option("loss", {
        amount_xof: 2_000,
        lost_xof: 2_000,
        ...frees({ ...AWA, share_xof: awaSale.amount_xof }, STILL),
      }),
    ],
    history: [step("found", dec(10, "06:00")), step("followed", dec(10, "09:00"), { by: founder })],
    version: 2,
    server_time: dec(10, "10:00"),
  },
);
/** A payout the statement left out: nothing is paid again unless the partner itself says it never left (T34). */
const missingPayout = difference(
  { ...settledRow, state: "open", updated_at: settledRow.opened_at },
  {
    payout: link(before),
    options: [option("keep_ours", {}, true)],
    history: [step("found", settledRow.opened_at)],
    server_time: "2026-11-25T08:00:00Z",
  },
);
/** The payout refused on the 8th, which the statement of that day has as paid: its sale waits for the truth. */
const [refusedSale] = refusedPage.lines;
const paidAfterAll = difference(
  {
    ...unaskedRow,
    id: "dif_versement_refuse",
    reference: "V9XK-4BTD",
    movement: "payout",
    statement_id: statement8.id,
    day: statement8.day,
    partner: partnerSide(REFUSED_OUT, "out", refused.amount_xof, dec(8, "09:05")),
    gap_xof: -refused.amount_xof,
    blocks: [
      {
        sale_id: refusedSale?.sale_id,
        reference: refusedSale?.reference,
        branch: boutiqueA,
        share_xof: refused.amount_xof,
      },
    ],
    opened_at: dec(9, "05:55"),
    updated_at: dec(9, "06:00"),
  },
  {
    payout: link(refused),
    options: [
      option(
        "keep_ours",
        frees({
          sale_id: refusedSale?.sale_id,
          reference: refusedSale?.reference,
          branch: boutiqueA,
          share_xof: refused.amount_xof,
        }),
        true,
      ),
    ],
    history: [step("found", dec(9, "05:55")), step("asked", dec(9, "05:55")), step("no_answer", dec(9, "06:00"))],
    server_time: dec(9, "08:00"),
  },
);
/** The same: the partner says that it paid it, and the next day's statement has it. */
const ASKED_AT = "2026-11-25T09:00:00Z";
const settledPage = difference(settledRow, {
  payout: link(before),
  settled_by: "partner",
  settled_at: settledRow.updated_at,
  history: [
    ...missingPayout.history,
    step("asked", ASKED_AT, { by: founder, note: "Absent du relevé du 24." }),
    step("answered", ASKED_AT, { amount_xof: before.amount_xof, times: 1 }),
    step("settled", settledRow.updated_at),
  ],
  can_check: false,
  version: 4,
});

/** Money that left the partner between two days, that no line says: it gave no reference, and nothing of ours is asked. */
const noLine = difference(
  {
    id: "dif_sans_ligne",
    reference: "T6KH-3WPM",
    simulated: true,
    kind: "partner_only",
    movement: "off_statement",
    state: "open",
    statement_id: statement9.id,
    day: statement9.day,
    partner: { direction: "out", amount_xof: 1_200, times: 1, at: dec(9, "00:00") },
    gap_xof: -1_200,
    blocks: [] as object[],
    opened_at: dec(10, "05:52"),
    updated_at: dec(10, "05:52"),
  },
  {
    options: [
      option("keep_ours", {}, true),
      option("partner_fee", { amount_xof: 1_200 }, true),
      option("loss", { amount_xof: 1_200, lost_xof: 1_200 }, true),
    ],
    history: [step("found", dec(10, "05:52"))],
    can_check: false,
    server_time: dec(10, "08:00"),
  },
);
/** The same, while our accounts may count it already, or another difference be about it: it isn't written off twice. */
const noLineCounted = { ...noLine, options: [option("keep_ours", {}, true)] };
/** More at the partner than there should be: nobody paid it, so there's nobody to give it back to. Mon Bro may have. */
const noLineIn = {
  ...noLine,
  options: [option("keep_ours", {}, true), option("own_money", { amount_xof: 1_200 }, true)],
  id: "dif_sans_ligne_entree",
  reference: "Q4ZR-7NFC",
  partner: { ...noLine.partner, direction: "in" },
  gap_xof: 1_200,
};
/** There before the first payment: the account's first day, the 2nd, should have begun with nothing. */
const noLineFirst = {
  ...noLineIn,
  id: "dif_sans_ligne_premier_jour",
  reference: "B9KV-6RTD",
  statement_id: "stm_1202",
  day: "2026-12-02",
  first_day: true,
  partner: { ...noLineIn.partner, amount_xof: 100_000, at: dec(2, "00:00") },
  gap_xof: 100_000,
  options: [option("keep_ours", {}, true), option("own_money", { amount_xof: 100_000 }, true)],
  opened_at: dec(3, "05:50"),
  updated_at: dec(3, "05:50"),
  history: [step("found", dec(3, "05:50"))],
  server_time: dec(3, "08:00"),
};

/**
 * What Mon Bro put at the partner for what it bears, on a line of its own that names nothing of ours (FQ149): two people
 * say so, on what shows where it came from.
 */
const ownMoney = {
  ...noLineIn,
  id: "dif_argent_mon_bro",
  reference: "W7BN-4KQE",
  movement: "other",
  partner: { reference: "SIM-IN-000412", direction: "in", amount_xof: 1_700, times: 1, at: dec(9, "15:20") },
  gap_xof: 1_700,
  options: [option("keep_ours", {}, true), option("own_money", { amount_xof: 1_700 }, true)],
};
const OWN_WHY = "Virement du compte de Mon Bro : 500 F de frais et 1 200 F de perte.";
const ownMoneyProposed = {
  ...ownMoney,
  state: "correction_proposed",
  proofs: [proof(dec(10, "08:10"), dec(10, "09:30"))],
  corrections: [
    {
      ...correction,
      id: "cor_argent_mon_bro",
      reference: "E3TX-8GRM",
      difference_id: ownMoney.id,
      kind: "own_money",
      effect: { ...nothingMoves, amount_xof: 1_700 },
      reason: OWN_WHY,
      proposed_at: dec(10, "08:20"),
      can_approve: true,
    },
  ],
  options: [],
  history: [
    ...ownMoney.history,
    step("proof_added", dec(10, "08:10"), { proofs: 1, by: founder, note: "Le reçu du virement." }),
    step("proposed", dec(10, "08:20"), { by: founder, note: OWN_WHY }),
  ],
  updated_at: dec(10, "08:20"),
  version: 3,
  server_time: dec(10, "08:30"),
};
const ownMoneyApproved = {
  ...ownMoneyProposed.corrections[0],
  can_approve: false,
  state: "approved",
  decided_by: second,
  decided_at: dec(10, "09:30"),
  decision_note: "Le reçu du virement est joint.",
  version: 2,
};
const ownMoneySettled = {
  ...ownMoneyProposed,
  state: "settled",
  settled_by: "correction",
  settled_at: dec(10, "09:30"),
  corrections: [ownMoneyApproved],
  history: [
    ...ownMoneyProposed.history,
    step("approved", dec(10, "09:30"), { by: second, note: "Le reçu du virement est joint." }),
    step("settled", dec(10, "09:30")),
  ],
  can_check: false,
  updated_at: dec(10, "09:30"),
  version: 4,
  server_time: dec(10, "09:30"),
};

// S07: who bears a payment the partner took back (spec §17; FQ127).

const reversal = STUDIO_MONEY_CASES.reversal;
const POLO = {
  sale_id: polo.sale_id,
  reference: polo.reference,
  branch: shop.takenBack.branch,
  share_xof: polo.share_xof,
};
const shopBears = option("shop_bears", { amount_xof: 1_000, shop_loses_xof: 1_000 });
const poloOptions = [
  shopBears,
  option("loss", { amount_xof: 1_000, lost_xof: 1_000, ...frees(POLO, ["loss_to_cover"]) }),
];
const PROPOSED_AT = dec(9, "11:00");
const POLO_WHY = "Repris par le partenaire sur demande de l’acheteur, polo remis.";
const poloCorrection = {
  id: "cor_polo",
  reference: "M7XE-3HFQ",
  simulated: true,
  case_id: reversal.id,
  kind: shopBears.kind,
  effect: shopBears.effect,
  state: "proposed",
  reason: POLO_WHY,
  shop_message: shop.loss.text,
  by: founder,
  proposed_at: PROPOSED_AT,
  can_approve: false,
  version: 1,
};
const reversalOpen = { ...reversal, money: { ...reversal.money, correction_options: poloOptions, corrections: [] } };
const partSums = { amount_xof: 3_000, shop_loses_xof: 2_500, left_xof: 500 };
/** Paid whole, 500 already given back, then all 3 000 taken back: the shop can bear its 2 500, and 500 stay open. */
const reversalPart = {
  ...reversalOpen,
  money: {
    ...without(reversalOpen.money, "at_counter_xof"),
    received_xof: 3_000,
    taken_back_xof: 3_000,
    confirmed_back_xof: 500,
    order: { ...reversal.money.order, share: { ...reversal.money.order.share, amount_xof: 2_500 } },
    correction_options: [
      option("shop_bears", partSums),
      option("loss", {
        amount_xof: 3_000,
        lost_xof: 3_000,
        ...frees({ ...POLO, share_xof: 2_500 }, ["loss_to_cover"]),
      }),
    ],
  },
};
/** Its payout is on its way: the partner answers first (ADR-077). */
const reversalWaits = {
  ...reversalOpen,
  money: {
    ...reversalOpen.money,
    order: { ...reversal.money.order, share: { ...reversal.money.order.share, state: "in_payout", reasons: [] } },
    correction_options: [],
    options_wait_for: { kind: "payout", id: "pyo_awa_1207", reference: "F2KV-8TNB" },
  },
};
/** The partner is asked about that payment again, or a difference about it is open: that comes before anything. */
const reversalDoubted = {
  ...reversalOpen,
  money: {
    ...reversalOpen.money,
    correction_options: [],
    options_wait_for: {
      kind: "payment",
      id: reversal.money.payment_id,
      reference: reversal.money.payment_reference,
    },
  },
};
const reversalProposed = {
  ...reversalOpen,
  state: "in_review",
  assignee: founder,
  money: { ...reversal.money, correction_options: [], corrections: [poloCorrection] },
  history: [...reversal.history, step("taken", dec(5, "11:00"), { by: founder })],
  updated_at: PROPOSED_AT,
  version: 3,
  server_time: PROPOSED_AT,
};
const poloApproved = {
  ...poloCorrection,
  state: "approved",
  decided_by: second,
  decided_at: shop.loss.at,
  decision_note: "Vu avec le partenaire.",
  version: 2,
};
const reversalSettled = {
  ...reversalProposed,
  state: "resolved",
  money: {
    ...reversalProposed.money,
    order: { ...reversal.money.order, share: { amount_xof: 0, state: "none", reasons: [] } },
    decision: "loss_to_shop",
    corrections: [poloApproved],
  },
  resolution: {
    outcome: "closed",
    decision: "loss_to_shop",
    message: shop.loss.text,
    reason: poloApproved.reference,
    by: second,
    decided_at: shop.loss.at,
  },
  can_ask_shop: false,
  history: [...reversalProposed.history, step("resolved", shop.loss.at, { text: shop.loss.text, by: second })],
  updated_at: shop.loss.at,
  version: 4,
  server_time: shop.loss.at,
};

/** The part it had, borne: the case goes on for the 500 it never had, and what it was told is a step of its own. */
const partBorne = { ...poloApproved, effect: option("shop_bears", partSums).effect };
const reversalPartBorne = {
  ...reversalPart,
  state: "in_review",
  assignee: founder,
  money: {
    ...reversalPart.money,
    order: reversalSettled.money.order,
    decision: "loss_to_shop",
    correction_options: [option("loss", { amount_xof: 500, lost_xof: 500 })],
    corrections: [partBorne],
  },
  can_ask_shop: false,
  history: [...reversalProposed.history, step("shop_message", shop.loss.at, { text: shop.loss.text, by: second })],
  updated_at: shop.loss.at,
  version: 4,
  server_time: shop.loss.at,
};
/** Then nobody bears the rest, which ends the case: what the shop bears stays its own. */
const REST_AT = dec(9, "15:00");
const restLost = {
  ...poloApproved,
  id: "cor_polo_reste",
  reference: "W4ND-9RKC",
  kind: "loss",
  effect: option("loss", { amount_xof: 500, lost_xof: 500 }).effect,
  reason: "Déjà rendu à l’acheteur avant la reprise.",
  shop_message: "Le reste du paiement repris n’est pas à la charge de la boutique.",
  proposed_at: dec(9, "14:30"),
  decided_at: REST_AT,
};
const reversalPartLost = {
  ...reversalPartBorne,
  state: "resolved",
  money: { ...reversalPartBorne.money, correction_options: [], corrections: [restLost, partBorne] },
  resolution: {
    outcome: "closed",
    decision: "loss_to_shop",
    rest_lost: true,
    message: restLost.shop_message,
    reason: restLost.reference,
    by: second,
    decided_at: REST_AT,
  },
  history: [...reversalPartBorne.history, step("resolved", REST_AT, { text: restLost.shop_message, by: second })],
  updated_at: REST_AT,
  version: 6,
  server_time: REST_AT,
};

/** The money_recovery case with its corrections, as `getStudioSupportCase` will answer it (../studio-settlements.test.ts). */
export const STUDIO_CORRECTION_CASES = {
  open: reversalOpen,
  part: reversalPart,
  waits: reversalWaits,
  doubted: reversalDoubted,
  proposed: reversalProposed,
  settled: reversalSettled,
  part_borne: reversalPartBorne,
  part_lost: reversalPartLost,
};

const health = {
  simulated: true,
  unresolved_payments: 2,
  oldest_unresolved_payment: { id: "pay_unasked", reference: "X2HG-9LVP", since: dec(5, "06:00") },
  waiting_messages: 0,
  unread_messages: 1,
  last_unread_message_at: dec(6, "16:20"),
  open_refunds: 2,
  oldest_open_refund: { id: "ref_ben_kit", reference: "V3PC-7HYD", since: dec(5, "07:00") },
  payouts_to_send: 2,
  unanswered_payouts: 0,
  payouts_to_check: 0,
  held_sales: 3,
  open_differences: 3,
  oldest_open_difference: { id: unaskedRow.id, reference: unaskedRow.reference, since: unaskedRow.opened_at },
  last_statement: statement7,
  missing_statements: 1,
  server_time: NOW,
};

export const STUDIO_SETTLEMENT_EXAMPLES: Record<string, Examples> = {
  listStudioPayouts: {
    to_send: {
      summary: "Two wait to be sent",
      value: { items: [preparingRow, awaRow], server_time: NOW },
    },
    all: {
      summary: "Every payout, the last prepared first",
      value: { items: [preparingRow, awaRow, paidRow, beforeRow], server_time: NOW },
    },
    trouble: {
      summary: "One without the partner's word, one it refused",
      value: { items: [noWordRow, refusedRow], server_time: NOW },
    },
    refused_before: {
      summary: "Two to send: the partner has refused the money of one twice",
      value: { items: [preparingRow, refusedTwiceRow], server_time: NOW },
    },
    none: { summary: "No payout", value: { items: [], server_time: NOW } },
  },
  getStudioPayout: {
    preparing: { summary: "Ready to be read and sent", value: preparingPage },
    yours: {
      summary: "The same, read by somebody with a role at that shop: another person sends it (FQ150)",
      value: { ...preparingPage, your_part: "shop" },
    },
    refused_before: { summary: "Its money was refused twice: to ask why before sending it", value: refusedTwicePage },
    sent: { summary: "Sent: the partner hasn't answered yet", value: sentPage },
    to_verify: { summary: "No answer from the partner, and the shop asks", value: noWordPage },
    paid: { summary: "Paid, on the partner's word, with its three sales", value: paidPage },
    refused: { summary: "Refused for good: its sales join a later payout", value: refusedPage },
  },
  listStudioHeldSales: {
    held: {
      summary: "Three held: a payment taken back, a customer's report, a difference",
      value: { items: [heldPolo, heldDisputed, heldDifference], server_time: NOW },
    },
    all: {
      summary: "The same, and two that wait: for the pickup, and for its 48 hours",
      value: { items: [heldPolo, waitingKit, collectedKit, heldDisputed, heldDifference], server_time: NOW },
    },
    branch: {
      summary: "One branch's: what the partner holds for it beside them",
      value: {
        items: [waitingKit, collectedKit, heldDisputed, heldDifference],
        branch_money: money,
        server_time: NOW,
      },
    },
    taken_back: {
      summary: "Another's: the only payment was taken back, so the partner holds nothing for it",
      value: { items: [heldPolo], branch_money: noMoney, server_time: NOW },
    },
    whole_branch: {
      summary: "On the 10th, a branch whose account changed: its 72 hours hold every sale, two reasons one of them",
      value: {
        items: [
          heldForAll,
          { ...heldTwice, holds: [newAccount, ...heldTwice.holds], since: newAccount.since },
          waitingForAll,
        ],
        branch_money: { ...noMoney, at_partner_xof: 98_500, waiting_xof: 60_000, blocked_xof: 38_500 },
        server_time: dec(10, "10:00"),
      },
    },
    decided_for_shop: {
      summary: "A case decided for the shop on the 10th at 11:00: 48 hours more",
      value: { items: [decidedForShop], server_time: dec(10, "11:30") },
    },
    loss_to_cover: {
      summary: "On the 9th, a payment taken back that Mon Bro bears: the shop's share waits for Mon Bro's money",
      value: { items: [heldForMonBro], server_time: dec(9, "10:00") },
    },
    none: { summary: "Nothing held", value: { items: [], server_time: NOW } },
  },
  previewStudioPayouts: {
    two: { summary: "Two shops, 68 500 together", value: preview },
    one_left_out: {
      summary: "A third can't leave: its only sale was held meanwhile",
      value: { ...preview, preview_id: "prv_payouts_2", left_out: [leftOut] },
    },
    your_shop: {
      summary: "The second is for a shop where the operator holds a role: another person sends it (FQ150)",
      value: {
        ...{ ...preview, preview_id: "prv_payouts_5", payouts: [preparingRow], total_xof: 40_000 },
        left_out: [{ payout_id: awaRow.id, reference: awaRow.reference, branch: awaRow.branch, why: "your_shop" }],
      },
    },
    refused_before: {
      summary: "Two shops, and the partner has refused the money of one twice",
      value: {
        ...{ ...preview, preview_id: "prv_payouts_4", payouts: [preparingRow, refusedTwiceRow], total_xof: 115_000 },
      },
    },
    nothing: {
      summary: "Nothing to send any more",
      value: { ...preview, preview_id: "prv_payouts_3", payouts: [], left_out: [leftOut], total_xof: 0 },
    },
  },
  sendStudioPayouts: {
    sent: {
      summary: "Both sent; none paid before the partner says so",
      value: {
        simulated: true,
        currency: "XOF",
        payouts: [sentRow, awaSentRow],
        total_xof: 68_500,
        server_time: dec(8, "10:05"),
      },
    },
  },
  reconcileStudioPayout: {
    paid: {
      summary: "The partner answers: the account received it",
      value: { reply: "answered", payout: noWordPaid },
    },
    unreachable: {
      summary: "The partner doesn't answer: nothing changes",
      value: { reply: "unreachable", payout: noWordPage },
    },
  },
  listStudioStatements: {
    some: {
      summary: "One to look into, and a day whose statement hasn't come",
      value: {
        items: [statement7, statement6, statement4],
        missing_days: ["2026-12-05"],
        next_cursor: "c3RtXzEyMDQ",
        server_time: NOW,
      },
    },
    to_cover: {
      summary: "Every day agrees, and Mon Bro has 1 700 to put at the partner",
      value: { items: [statement6, statement4], missing_days: [], to_cover_xof: 1_700, server_time: NOW },
    },
    unread: {
      summary: "A day's statement came, and one of its lines is dated another day",
      value: {
        items: [statement7, statement6, statement4],
        missing_days: ["2026-12-05"],
        unread_days: [{ day: "2026-12-05", why: "another_day", heard_at: NOW }],
        server_time: NOW,
      },
    },
    none: { summary: "No statement yet", value: { items: [], missing_days: [], server_time: NOW } },
  },
  getStudioStatement: {
    differs: { summary: "500 less at the partner than in our accounts", value: page7 },
    settled: { summary: "The same day, its difference settled the next", value: page7Settled },
    agrees: { summary: "The two agree, by the correction of that day: 500 for Mon Bro to put back", value: page8 },
    checking: { summary: "Just fetched: its lines are being compared", value: page8Checking },
    off_statement: { summary: "It began with 1 200 less than the day before had ended with", value: page9 },
  },
  listStudioDifferences: {
    open: {
      summary: "Three to look into: one holds a shop's money",
      value: { items: [unaskedRow, otherAmountRow, fanRow], server_time: NOW },
    },
    all: {
      summary: "The same, and one settled",
      value: { items: [unaskedRow, otherAmountRow, fanRow, settledRow], server_time: NOW },
    },
    none: { summary: "No difference", value: { items: [], server_time: NOW } },
  },
  getStudioDifference: {
    amount: { summary: "A refund of 5 000 for us, 5 500 for the partner: it holds one sale", value: fanPage },
    proposed: { summary: "A correction proposed: another person approves it", value: fanProposed },
    to_decide: { summary: "The same, as that other person reads it", value: fanToDecide },
    settled: { summary: "Settled by the approved correction: it holds nothing more", value: fanSettled },
    refused: { summary: "That correction refused: nothing moved, and another may be proposed", value: fanRefused },
    outdated: { summary: "The partner now says 5 300: what was proposed lapsed", value: fanOutdated },
    waits: { summary: "Another refund is on its way: nothing to propose before its answer", value: fanWaits },
    not_asked: { summary: "The partner has a payment nobody asked for: it can go back", value: unaskedPage },
    given_back: { summary: "Given back to whoever paid it: S10 follows the refund", value: unaskedGivenBack },
    wrong_amount: { summary: "It took 2 500 where 3 000 were asked: they can only go back", value: otherAmountPage },
    too_much: { summary: "It took 3 500 where 3 000 were asked: the order's after all, or back", value: tooMuchPage },
    yours: {
      summary: "The same, read by whoever made that purchase: another person settles it (FQ150)",
      value: { ...tooMuchPage, your_part: "buyer" },
    },
    twice: { summary: "A refund that left twice, on a sale a customer's report holds too", value: twicePage },
    missing_payout: { summary: "A payout its statement left out: the partner has to say", value: missingPayout },
    paid_after_refusal: {
      summary: "A payout it refused, then has as paid: its sale waits, so the shop isn't paid twice",
      value: paidAfterAll,
    },
    settled_by_partner: {
      summary: "A payout one statement left out and the next one has: the two sides agree again",
      value: settledPage,
    },
    off_statement: { summary: "1 200 left the partner with no line: two people settle it", value: noLine },
    off_statement_counted: {
      summary: "The same, that our accounts may count already: only our side may stand for now",
      value: noLineCounted,
    },
    off_statement_in: {
      summary: "1 200 came in with no line: our side may stand, or it's Mon Bro's own",
      value: noLineIn,
    },
    off_statement_first: { summary: "100 000 were there before the first payment", value: noLineFirst },
    own_money: { summary: "1 700 came in for nothing of ours: what Mon Bro put there itself", value: ownMoney },
    own_money_waits: {
      summary: "The same, while a statement or a payment is missing: it may explain it, so nothing may be said yet",
      value: { ...ownMoney, options: [] },
    },
    own_money_to_decide: {
      summary: "The same, with what shows where it came from: another person approves it",
      value: ownMoneyProposed,
    },
    own_money_settled: { summary: "Approved: it's Mon Bro's, and makes up for what it lost", value: ownMoneySettled },
  },
  reconcileStudioDifference: {
    same: {
      summary: "The partner answers the same: the difference stays",
      value: { reply: "answered", difference: fanAsked },
    },
    unreachable: {
      summary: "The partner doesn't answer: nothing changes",
      value: { reply: "unreachable", difference: fanPage },
    },
  },
  followStudioDifference: {
    followed: { summary: "The operator follows it, and looks again on the 9th at 10:00", value: fanPage },
  },
  addStudioDifferenceProofs: {
    attached: { summary: "The partner's written answer, attached", value: fanProof },
  },
  giveBackStudioDifference: {
    given_back: { summary: "Owed back to whoever paid it, and the difference settled", value: unaskedGivenBack },
  },
  proposeStudioDifferenceCorrection: {
    proposed: { summary: "Proposed: nothing moves before another person approves it", value: fanProposed },
  },
  proposeStudioCaseCorrection: {
    proposed: {
      summary: "Proposed: the shop would bear it, out of the share the partner still holds",
      value: reversalProposed,
    },
  },
  decideStudioCorrection: {
    approved: { summary: "Approved: the difference is settled, and the sale freed", value: approved },
    case_approved: { summary: "Approved, about a case: it resolves, and its shop reads it", value: poloApproved },
    own_money_approved: { summary: "Approved: that money is Mon Bro's own", value: ownMoneyApproved },
    refused: {
      summary: "Refused: nothing moves, and another may be proposed",
      value: refusedCorrection,
    },
    withdrawn: {
      summary: "Refused by its own author, before anyone approved it",
      value: { ...approved, state: "refused", decided_by: founder, decision_note: "Proposée par erreur." },
    },
  },
  getStudioMoneyHealth: {
    some: { summary: "Three differences, two payouts to send, one statement missing", value: health },
    quiet: {
      summary: "Nothing waits",
      value: {
        simulated: true,
        unresolved_payments: 0,
        waiting_messages: 0,
        unread_messages: 0,
        open_refunds: 0,
        payouts_to_send: 0,
        unanswered_payouts: 0,
        payouts_to_check: 0,
        held_sales: 0,
        open_differences: 0,
        last_statement: statement6,
        missing_statements: 0,
        server_time: dec(7, "10:00"),
      },
    },
  },
};
