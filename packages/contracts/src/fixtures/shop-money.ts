// A shop's money and its cases as the mock serves them (M18, M19; design handoff 7's brief); Studio reads the
// same cases in ./studio-cases.ts (S07), and the same payouts in ./studio-settlements.ts (S11). Boutique A · Gounghin on Tuesday 8 December 2026 at 10:00: 180 000 still
// at the partner, 165 000 paid out in two payouts. Two fans are blocked, both handed over on 5 December:
// - Ben's, `J5RX-9KTC`: he reported a broken grille on the 7th at 8:40, before the 48 hours ended (FQ125).
//   Mon Bro asks the shop, which has until the 9th; on the 10th it's decided for Ben, and the money never
//   reaches the shop (FQ128);
// - `H6WN-2PQD`: the partner names another sum.
// Debby's fan, `V5KD-8HWN` (./payments.ts), was paid to the shop on the 7th at 8:00, an hour before she
// reported it: decided for her on the 10th, the shop owes that money, and her refund waits for it.
// Maison Awa reads what became of a payment the partner took back (./studio-payments.ts). Everything is the
// simulated partner's (T44), and synthetic (T60).
import type { Examples } from "./examples.ts";
import { polo, products, without } from "./payments.ts";
import { PURCHASE_CASE_EXAMPLES as purchases } from "./purchase-cases.ts";
import { branches, people } from "./world.ts";

const NOW = "2026-12-08T10:00:00Z";
const DECIDED = "2026-12-10T11:00:00Z";
const AFTER = "2026-12-10T11:30:00Z";
const shop = branches.boutiqueAGounghin;
const fan = products.ventilateur;
const signed = (path: string) => `https://storage.example.invalid/object/sign/private/${path}?token=mock`;
const hourAfter = (instant: string) => new Date(Date.parse(instant) + 3_600_000).toISOString().replace(".000Z", "Z");
/** A private photo, through a URL signed for whoever reads it at `now` (T14). */
export const photo = (id: string, now: string) => ({
  id,
  url: signed(`cases/${id}`),
  small_url: signed(`small/cases/${id}`),
  url_expires_at: hourAfter(now),
});

// M18: the branch's money.

const finances = {
  branch: shop,
  simulated: true,
  currency: "XOF",
  at_partner_xof: 180_000,
  ready_xof: 40_000,
  on_its_way_xof: 0,
  waiting_xof: 120_000,
  blocked_xof: 20_000,
  blocked_for_all: [] as string[],
  paid_out_xof: 165_000,
  undecided_xof: 9_000,
  to_give_back_xof: 6_000,
  to_return_xof: 0,
  debts: [] as unknown[],
  server_time: NOW,
};
const nothing = {
  ...finances,
  at_partner_xof: 0,
  ready_xof: 0,
  waiting_xof: 0,
  blocked_xof: 0,
  paid_out_xof: 0,
  undecided_xof: 0,
  to_give_back_xof: 0,
};

const CASE = "cas_shop_ventilateur";
const OPENED = "2026-12-07T08:40:00Z";
const TAKEN = "2026-12-07T08:50:00Z";
const ASKED = "2026-12-07T09:00:00Z";
const COLLECTED = "2026-12-05T11:00:00Z";
const disputed = {
  sale_id: "ord_ben_ventilateur",
  reference: "J5RX-9KTC",
  simulated: true,
  product_title: fan.variant.title,
  quantity: 1,
  amount_xof: 10_000,
  collected_at: COLLECTED,
  reasons: ["dispute"],
  blocked_since: OPENED,
  case_id: CASE,
};
const otherSum = {
  sale_id: "ord_ventilateur_ecart",
  reference: "H6WN-2PQD",
  simulated: true,
  product_title: fan.variant.title,
  quantity: 1,
  amount_xof: 10_000,
  collected_at: "2026-12-05T15:20:00Z",
  reasons: ["partner_difference"],
  blocked_since: "2026-12-08T06:00:00Z",
};

const payout = <T extends object>(
  id: string,
  reference: string,
  state: string,
  amount: number,
  sales: number,
  preparedAt: string,
  more: T,
) => ({
  id,
  reference,
  simulated: true,
  state,
  amount_xof: amount,
  fees_xof: 0,
  sales,
  network: "Réseau A",
  number_suffix: "42",
  prepared_at: preparedAt,
  ...more,
});
const paid7 = payout("pyo_a_1207", "Q4LT-8BNH", "paid", 120_000, 3, "2026-12-07T06:00:00Z", {
  sent_at: "2026-12-07T07:45:00Z",
  paid_at: "2026-12-07T08:00:00Z",
});
const paid24 = payout("pyo_a_1124", "T9CD-3WXK", "paid", 45_000, 1, "2026-11-24T06:00:00Z", {
  sent_at: "2026-11-24T09:00:00Z",
  paid_at: "2026-11-24T09:04:00Z",
});
const preparing = payout("pyo_a_1208", "G7VM-5RPS", "preparing", 40_000, 1, "2026-12-08T06:00:00Z", {});
const noWord = payout("pyo_a_1209", "Z3HK-9QLD", "to_verify", 40_000, 1, "2026-12-08T06:00:00Z", {
  sent_at: "2026-12-08T09:00:00Z",
});
const refusedPayout = payout("pyo_a_1210", "N8PJ-4TGF", "refused", 40_000, 1, "2026-12-08T06:00:00Z", {
  sent_at: "2026-12-08T09:00:00Z",
});
const line = (sale: string, reference: string, title: string, amount: number, collectedAt: string) => ({
  sale_id: sale,
  reference,
  product_title: title,
  quantity: 1,
  amount_xof: amount,
  collected_at: collectedAt,
});
const kit = (reference: string, amount: number, collectedAt: string) =>
  line(`ord_kit_${reference.slice(0, 4).toLowerCase()}`, reference, "Kit solaire", amount, collectedAt);
const paid7Page = {
  ...paid7,
  currency: "XOF",
  lines: [
    kit("B6QN-7WTL", 75_000, "2026-12-03T10:00:00Z"),
    kit("D2FX-9MRV", 35_000, "2026-12-03T16:40:00Z"),
    line("ord_debby_ventilateur", "V5KD-8HWN", fan.variant.title, 10_000, "2026-12-04T18:30:00Z"),
  ],
  server_time: NOW,
};

// The payout account (FQ129).

// The second stands for a partner to come with several: the simulated one has the first alone.
const networks = [
  { id: "net_a", name: "Réseau A" },
  { id: "net_b", name: "Réseau B" },
];
const verified = {
  network: "Réseau A",
  number_suffix: "42",
  holder: "shop",
  state: "verified",
  changed_at: "2026-11-20T09:00:00Z",
  verified_at: "2026-11-20T09:02:00Z",
};
const changed = {
  network: "Réseau B",
  number_suffix: "17",
  holder: "owner",
  state: "checking",
  changed_at: NOW,
  payouts_wait_until: "2026-12-11T10:00:00Z",
};
const accountView = (account: object | undefined, now = NOW, holders = ["owner", "shop"]) => ({
  ...(account === undefined ? {} : { account }),
  networks,
  holders,
  simulated: true,
  server_time: now,
});

// M19: the shop's cases.

const QUESTION = "Avez-vous vérifié l’article avec le client avant la remise ?";
const ANSWER = "Oui, nous l’avons branché ensemble au comptoir.";
const DECISION = "L’article a été remis avec une grille cassée.";
const ANSWERED = "2026-12-08T10:05:00Z";
const question = {
  text: QUESTION,
  asked_at: ASKED,
  answer_by: "2026-12-09T09:00:00Z",
  waits: true,
  late: false,
};
const fanSale = (sale: { sale_id: string; reference: string; collected_at: string }) => ({
  sale_id: sale.sale_id,
  reference: sale.reference,
  product_title: fan.variant.title,
  condition: "new",
  final_price_xof: 10_000,
  share_xof: 10_000,
  collected_at: sale.collected_at,
});
const asked = {
  id: CASE,
  reference: "W8DN-4HQP",
  kind: "dispute",
  state: "in_review",
  branch: shop,
  simulated: true,
  problem: "defective",
  sale: fanSale(disputed),
  held_xof: 10_000,
  question,
  opened_at: OPENED,
  updated_at: ASKED,
};
const askedPage = {
  ...asked,
  evidence: [] as unknown[],
  history: [
    { kind: "opened", at: OPENED },
    { kind: "taken", at: TAKEN },
    { kind: "question", at: ASKED, text: QUESTION },
  ],
  can_add: true,
  can_appeal: false,
  server_time: NOW,
};
const PHOTO = "upl_case_shop_1";
const answeredPage = {
  ...askedPage,
  question: { ...question, waits: false, answered_at: ANSWERED },
  evidence: [photo(PHOTO, ANSWERED)],
  history: [...askedPage.history, { kind: "answer", at: ANSWERED, text: ANSWER, photos: 1 }],
  updated_at: ANSWERED,
  server_time: ANSWERED,
};
const decidedPage = {
  ...without(answeredPage, "held_xof"),
  state: "resolved",
  evidence: [photo(PHOTO, AFTER)],
  history: [...answeredPage.history, { kind: "decided", at: DECIDED, text: DECISION }],
  decision: { outcome: "given_back", message: DECISION, decided_at: DECIDED, not_paid_xof: 10_000 },
  updated_at: DECIDED,
  can_add: false,
  can_appeal: true,
  server_time: AFTER,
};
/** The other end, for the shop; then the customer contests it, and the shop reads that Mon Bro looks again (FQ128). */
const AS_AGREED = "La remise était conforme.";
const agreedPage = {
  ...decidedPage,
  history: [...answeredPage.history, { kind: "decided", at: DECIDED, text: AS_AGREED }],
  decision: { outcome: "supplied_as_agreed", message: AS_AGREED, decided_at: DECIDED },
  can_appeal: false,
};
const REOPENED = "2026-12-10T15:00:00Z";
const reopenedPage = {
  ...without(agreedPage, "decision"),
  state: "in_review",
  held_xof: 10_000,
  evidence: [photo(PHOTO, REOPENED)],
  history: [...agreedPage.history, { kind: "reopened", at: REOPENED }],
  updated_at: REOPENED,
  can_add: true,
  server_time: REOPENED,
};
const KEPT = "2026-12-11T10:00:00Z";
const keptPage = {
  ...without(reopenedPage, "held_xof"),
  state: "resolved",
  evidence: [photo(PHOTO, KEPT)],
  history: [...reopenedPage.history, { kind: "decided", at: KEPT, text: AS_AGREED }],
  decision: agreedPage.decision,
  updated_at: KEPT,
  can_add: false,
  server_time: KEPT,
};
const APPEAL = "La grille était entière quand le client est parti.";
const appealedPage = {
  ...decidedPage,
  state: "appealed",
  history: [...decidedPage.history, { kind: "appealed", at: AFTER, text: APPEAL }],
  appeal: { statement: APPEAL, sent_at: AFTER },
  updated_at: AFTER,
  can_add: true,
  can_appeal: false,
};
const APPEAL_ANSWER = "Nous avons relu vos réponses et la photo : la décision est maintenue.";
const APPEAL_ANSWERED = "2026-12-11T09:00:00Z";
const appealAnsweredPage = {
  ...appealedPage,
  state: "resolved",
  evidence: [photo(PHOTO, APPEAL_ANSWERED)],
  history: [...appealedPage.history, { kind: "appeal_answered", at: APPEAL_ANSWERED, text: APPEAL_ANSWER }],
  appeal: { ...appealedPage.appeal, answer: APPEAL_ANSWER, answered_at: APPEAL_ANSWERED },
  updated_at: APPEAL_ANSWERED,
  can_add: false,
  server_time: APPEAL_ANSWERED,
};

/** Debby's fan: the shop was already paid, so it owes that money (FQ128). */
const DEBT = { reference: "R6YB-2KVN", sale_reference: "V5KD-8HWN", owed_xof: 10_000, left_xof: 10_000 };
const DEBT_MESSAGE = "L’article a été remis avec une grille cassée. La somme déjà versée est à rendre au prestataire.";
const owingQuestion = {
  text: "L’article a-t-il été contrôlé avant la remise ?",
  asked_at: "2026-12-07T09:35:00Z",
  answer_by: "2026-12-09T09:35:00Z",
  waits: false,
  late: false,
  answered_at: "2026-12-07T15:00:00Z",
};
const OWING_ANSWER = "Nous n’avons rien remarqué à la remise.";
const owing = {
  id: "cas_shop_ventilateur_2",
  reference: "F3QC-7ZTM",
  kind: "dispute",
  state: "resolved",
  branch: shop,
  simulated: true,
  problem: "defective",
  sale: fanSale({
    sale_id: "ord_debby_ventilateur",
    reference: "V5KD-8HWN",
    collected_at: "2026-12-04T18:30:00Z",
  }),
  debt: DEBT,
  question: owingQuestion,
  opened_at: ASKED,
  updated_at: DECIDED,
};
const owingBefore = { ...without(owing, "debt"), state: "in_review", updated_at: owingQuestion.answered_at };
const owingPage = {
  ...owing,
  evidence: [],
  history: [
    { kind: "opened", at: ASKED },
    { kind: "taken", at: "2026-12-07T09:30:00Z" },
    { kind: "question", at: owingQuestion.asked_at, text: owingQuestion.text },
    { kind: "answer", at: owingQuestion.answered_at, text: OWING_ANSWER },
    { kind: "decided", at: DECIDED, text: DEBT_MESSAGE },
  ],
  decision: { outcome: "given_back", message: DEBT_MESSAGE, decided_at: DECIDED },
  can_add: true,
  can_appeal: true,
  server_time: AFTER,
};
/** Maison Awa: the partner took back the deposit of a polo already handed over. */
const takenBackPage = {
  id: "cas_shop_polo",
  reference: "K9TX-6LWG",
  kind: "payment_taken_back",
  state: "open",
  branch: branches.maisonAwaGounghin,
  simulated: true,
  sale: {
    sale_id: "ord_ben_polo",
    reference: "S3YN-5HGQ",
    product_title: polo.for.variant.title,
    condition: "new",
    final_price_xof: 2_500,
    share_xof: 1_000,
    at_counter_xof: 1_500,
    collected_at: "2026-12-04T17:30:00Z",
  },
  opened_at: "2026-12-05T08:00:00Z",
  updated_at: "2026-12-05T08:00:00Z",
  evidence: [],
  history: [{ kind: "opened", at: "2026-12-05T08:00:00Z" }],
  can_add: true,
  can_appeal: false,
  server_time: "2026-12-05T10:00:00Z",
};
const LOSS = "Le paiement repris par le prestataire reste à la charge de la boutique.";
const LOSS_AT = "2026-12-09T14:00:00Z";
const lossPage = {
  ...takenBackPage,
  state: "resolved",
  history: [
    ...takenBackPage.history,
    { kind: "taken", at: "2026-12-05T11:00:00Z" },
    { kind: "decided", at: LOSS_AT, text: LOSS },
  ],
  decision: { outcome: "loss_to_shop", message: LOSS, decided_at: LOSS_AT, not_paid_xof: 1_000 },
  updated_at: LOSS_AT,
  can_add: false,
  can_appeal: true,
  server_time: LOSS_AT,
};
const ABOUT_PAYOUT = "Le versement du 8 décembre n’est pas arrivé sur notre compte.";
const payoutCasePage = {
  id: "cas_shop_payout",
  reference: "M5GR-8XDQ",
  kind: "payout",
  state: "open",
  branch: shop,
  simulated: true,
  payout: { payout_id: noWord.id, reference: noWord.reference, state: noWord.state, amount_xof: noWord.amount_xof },
  opened_at: NOW,
  updated_at: NOW,
  statement: ABOUT_PAYOUT,
  evidence: [],
  history: [{ kind: "opened", at: NOW, text: ABOUT_PAYOUT }],
  can_add: true,
  can_appeal: false,
  server_time: NOW,
};
const ABOUT_RESTRICTION = "Nous avons renvoyé le document demandé. La restriction est-elle toujours en place ?";
const restrictionPage = {
  ...without(payoutCasePage, "payout"),
  id: "cas_shop_restriction",
  reference: "C8VH-3NJB",
  kind: "restriction",
  statement: ABOUT_RESTRICTION,
  history: [{ kind: "opened", at: NOW, text: ABOUT_RESTRICTION }],
};
const ABOUT_SALE = "Le client a bien payé 10 000 F CFA. Pourquoi cette vente est-elle bloquée ?";
const saleCasePage = {
  ...without(payoutCasePage, "payout"),
  id: "cas_shop_sale",
  reference: "P2WL-6TKC",
  kind: "sale",
  sale: fanSale(otherSum),
  statement: ABOUT_SALE,
  history: [{ kind: "opened", at: NOW, text: ABOUT_SALE }],
};
const summaryOf = (page: object) =>
  without(
    page as Record<string, unknown>,
    "statement",
    "evidence",
    "history",
    "decision",
    "appeal",
    "can_add",
    "can_appeal",
    "server_time",
  );

export const SHOP_MONEY_EXAMPLES: Record<string, Examples> = {
  getBranchFinances: {
    some: { summary: "180 000 at the partner in three sums, 165 000 paid out", value: finances },
    nothing: { summary: "Nothing paid online yet", value: nothing },
    all_blocked: {
      summary: "The payout account changed: every sale waits for its check, and the partner still has one payout",
      value: {
        ...finances,
        ready_xof: 0,
        on_its_way_xof: 25_000,
        blocked_xof: 35_000,
        blocked_for_all: ["account_not_verified"],
      },
    },
    owes: {
      summary: "On the 10th: one sale of a customer given back after its payout, whose money the shop has to return",
      value: {
        ...finances,
        at_partner_xof: 170_000,
        blocked_xof: 10_000,
        to_give_back_xof: 16_000,
        to_return_xof: 10_000,
        debts: [DEBT],
        server_time: AFTER,
      },
    },
  },
  listBranchBlockedSales: {
    two: {
      summary: "One a customer reported, one whose sum the partner disputes",
      value: { items: [disputed, otherSum], server_time: NOW },
    },
    finance: {
      summary: "The same for a finance role: no way into the case",
      value: { items: [without(disputed, "case_id"), otherSum], server_time: NOW },
    },
    none: { summary: "Nothing blocked", value: { items: [], server_time: NOW } },
  },
  listBranchPayouts: {
    paid: { summary: "What « Montant réglé » is made of", value: { items: [paid7, paid24], server_time: NOW } },
    all: {
      summary: "Every payout, one of them still being prepared",
      value: { items: [preparing, paid7, paid24], server_time: NOW },
    },
    trouble: {
      summary: "One without the partner's word, one it refused",
      value: { items: [noWord, refusedPayout], server_time: NOW },
    },
    none: { summary: "No payout yet", value: { items: [], server_time: NOW } },
  },
  getBranchPayout: { paid: { summary: "Paid, with its three sales", value: paid7Page } },
  getPayoutAccount: {
    verified: { summary: "Checked by the partner", value: accountView(verified) },
    none: { summary: "No account given yet", value: accountView(undefined) },
    not_verified: { summary: "A shop not checked yet: no name to give", value: accountView(undefined, NOW, []) },
    checking: { summary: "Just changed: payouts wait", value: accountView(changed) },
    still_waiting: {
      summary: "Checked, but its 72 hours aren't over",
      value: accountView(
        { ...changed, state: "verified", verified_at: "2026-12-08T10:03:00Z" },
        "2026-12-08T10:30:00Z",
      ),
    },
    refused: {
      summary: "The partner didn't recognise it: give another",
      value: accountView({ ...changed, state: "refused" }, "2026-12-08T10:30:00Z"),
    },
  },
  requestPayoutAccountCode: {
    sent: {
      summary: "A code to the owner's own number",
      value: {
        challenge_id: "chg_payout_1",
        phone_suffix: people.awaOwner.phone_suffix,
        expires_at: "2026-12-08T10:10:00Z",
        resend_available_at: "2026-12-08T10:01:00Z",
        server_time: NOW,
      },
    },
  },
  changePayoutAccount: { given: { summary: "Given: the partner checks it", value: accountView(changed) } },
  listBranchCases: {
    manager: {
      summary: "Two customers reported a problem: one question waits for the shop",
      value: { items: [summaryOf(askedPage), owingBefore], server_time: NOW },
    },
    decided: {
      summary: "Both decided: one leaves money to give back",
      value: { items: [summaryOf(decidedPage), summaryOf(owingPage)], server_time: AFTER },
    },
    finance: {
      summary: "A finance role: payouts alone",
      value: { items: [summaryOf(payoutCasePage)], server_time: NOW },
    },
    ...purchases.listBranchCases,
    none: { summary: "No case", value: { items: [], server_time: NOW } },
  },
  createBranchCase: {
    payout: { summary: "About a payout without news", value: payoutCasePage },
    sale: { summary: "About a sale whose money is blocked", value: saleCasePage },
    restriction: { summary: "About the restriction in force", value: restrictionPage },
  },
  getBranchCase: {
    question: { summary: "Mon Bro asks, until the 9th at 9:00", value: askedPage },
    question_late: {
      summary: "Its two days are over: an answer still counts until the decision",
      value: { ...askedPage, question: { ...question, late: true }, server_time: "2026-12-09T10:00:00Z" },
    },
    answered: { summary: "Answered, with a photo", value: answeredPage },
    given_back: { summary: "Decided for the customer before the money was paid out", value: decidedPage },
    owes: { summary: "Decided for the customer once the shop was paid: it owes that money", value: owingPage },
    returned: {
      summary: "That money is back at the partner",
      value: {
        ...owingPage,
        debt: { ...DEBT, left_xof: 0, returned_at: "2026-12-11T15:00:00Z" },
        can_add: false,
        updated_at: "2026-12-11T15:00:00Z",
        server_time: "2026-12-11T16:00:00Z",
      },
    },
    as_agreed: { summary: "Decided for the shop", value: agreedPage },
    reopened: { summary: "Mon Bro looks at it again: its money is blocked again", value: reopenedPage },
    kept: { summary: "Looked at again, and the decision kept", value: keptPage },
    appealed: { summary: "The decision contested", value: appealedPage },
    appeal_answered: { summary: "The appeal answered: the decision stands", value: appealAnsweredPage },
    taken_back: { summary: "The partner took a payment back", value: takenBackPage },
    loss_to_shop: { summary: "That payment is the shop's loss, by an approved correction", value: lossPage },
    ...purchases.getBranchCase,
  },
  addBranchCaseMessage: { answered: { summary: "The answer, with a photo", value: answeredPage } },
  appealBranchCase: { contested: { summary: "Contested: nothing moves", value: appealedPage } },
};

/** What Studio's side of the same cases says again (./studio-cases.ts). */
export const SHOP_STORY = {
  now: NOW,
  opened: OPENED,
  taken: TAKEN,
  asked: ASKED,
  answered: ANSWERED,
  decided: DECIDED,
  after: AFTER,
  question,
  answer: ANSWER,
  photo: PHOTO,
  decision: DECISION,
  disputed: askedPage,
  owing: owingPage,
  owingAnswer: OWING_ANSWER,
  asAgreed: AS_AGREED,
  reopened: REOPENED,
  debt: DEBT,
  takenBack: takenBackPage,
  saleCase: saleCasePage,
  appeal: APPEAL,
  appealAnswer: APPEAL_ANSWER,
  appealAnswered: APPEAL_ANSWERED,
  payoutCase: payoutCasePage,
  finances,
  blocked: { disputed, otherSum },
  payouts: { preparing, noWord, refused: refusedPayout, paid: paid7Page, before: paid24 },
  loss: { text: LOSS, at: LOSS_AT },
};
