// Studio's cases about a payment as the mock serves them (S07), beside the pickup problems of ./support.ts:
// the two fans of ./shop-money.ts, Debby's refund that never came (./payments.ts), what a shop owes, and a
// shop's own questions about its money. Finance reads these and no other case (FQ71); the partner's references stay on the
// payment's page (S09). The simulated partner's money (T44); everything is synthetic (T60).
import type { Examples } from "./examples.ts";
import { difference, huile, late, PAYMENT_CASE, products, ventilateur, without } from "./payments.ts";
import { PURCHASE_CASE_EXAMPLES as purchases, PURCHASE_CASES } from "./purchase-cases.ts";
import { photo, SHOP_STORY as story } from "./shop-money.ts";
import { branches, people } from "./world.ts";

const founder = { user_id: people.founder.id };
const ben = { account_id: "acc_ben", reference: "B3KD-5RWU", phone_suffix: people.ben.phone_suffix };
const debby = { account_id: "acc_debby", reference: "A8HV-2NZE", phone_suffix: people.debby.phone_suffix };
const shop = branches.boutiqueAGounghin;
const step = (kind: string, at: string, more: object = {}) => ({ kind, at, ...more });
const mine = { by: founder };

// Ben's fan: he reports it before the shop is paid, and the money waits.
const BROKEN = "La grille du ventilateur est cassée.";
const BEN_PHOTO = "upl_case_ben_fan";
const NEWS = "2026-12-09T16:00:00Z";
/** A refund as its buyer reads it; confirmed unless told otherwise. */
const refund = (id: string, reference: string, amount: number, why: string, more: object) => ({
  id,
  reference,
  amount_xof: amount,
  reason: why,
  late: false,
  awaiting_recovery: false,
  ...more,
});
const DIFFERENCE_BACK = {
  state: "confirmed",
  owed_since: "2026-12-04T18:00:00Z",
  sent_at: "2026-12-05T08:30:00Z",
  confirmed_at: "2026-12-05T14:10:00Z",
};
const fanOrder = {
  id: story.disputed.sale.sale_id,
  reference: story.disputed.sale.reference,
  state: "successful",
  for: products.ventilateur,
  maximum_price_xof: 15_000,
  final_price_xof: 10_000,
  collected_at: story.disputed.sale.collected_at,
  share: { amount_xof: 10_000, state: "held", reasons: ["dispute"] },
};
const benMoney = {
  payment_id: "pay_ben_ventilateur",
  payment_reference: "Q6XC-3FHT",
  payment_state: "confirmed",
  simulated: true,
  problem: "defective",
  received_xof: 15_000,
  confirmed_back_xof: 5_000,
  refund_owed_xof: 0,
  refunds: [refund("ref_ben_difference", "N3GC-6YHV", 5_000, "price_difference", DIFFERENCE_BACK)],
  order: fanOrder,
};
const benTaken = {
  id: "cas_ben_ventilateur",
  reference: "D4VS-7NKE",
  kind: "payment_problem",
  state: "in_review",
  opened_by: "buyer",
  account: ben,
  money: { ...benMoney, holds_share: true },
  shop: { branch: shop, simulated: true, reference: story.disputed.reference, evidence: [] as unknown[] },
  statement: BROKEN,
  evidence: [photo(BEN_PHOTO, story.asked)],
  can_ask_shop: true,
  can_decide: true,
  on_hold: false,
  assignee: founder,
  history: [step("opened", story.opened, { text: BROKEN, photos: 1 }), step("taken", story.taken, mine)],
  version: 2,
  opened_at: story.opened,
  updated_at: story.taken,
  server_time: story.taken,
};
const benAsked = {
  ...benTaken,
  shop: { ...benTaken.shop, question: story.question },
  can_ask_shop: false,
  history: [...benTaken.history, step("shop_asked", story.asked, { text: story.question.text, ...mine })],
  version: 3,
  updated_at: story.asked,
  server_time: story.asked,
};
const benNews = {
  ...benAsked,
  next_news_at: NEWS,
  history: [...benAsked.history, step("news_promised", "2026-12-07T09:05:00Z", { next_news_at: NEWS, ...mine })],
  version: 4,
  updated_at: "2026-12-07T09:05:00Z",
  server_time: "2026-12-07T09:05:00Z",
};
const benAnswered = {
  ...benNews,
  shop: {
    ...benNews.shop,
    question: { ...story.question, waits: false, answered_at: story.answered },
    evidence: [photo(story.photo, story.answered)],
  },
  can_ask_shop: true,
  evidence: [photo(BEN_PHOTO, story.answered)],
  history: [...benNews.history, step("shop_answered", story.answered, { text: story.answer, photos: 1 })],
  version: 5,
  updated_at: story.answered,
  server_time: story.answered,
};
const FOR_BEN = "L’article a été remis avec une grille cassée. La décision est en ta faveur.";
const RETURNED = "Le client a rapporté le ventilateur ; la boutique confirme l’avoir repris.";
const WHY = "Photo du client et réponse de la boutique lues : la grille était cassée à la remise.";
const RETURNED_AT = "2026-12-10T10:40:00Z";
const returned = step("note", RETURNED_AT, { text: RETURNED, ...mine });
const givenBack = {
  outcome: "closed",
  decision: "given_back",
  message: FOR_BEN,
  shop_message: story.decision,
  product: "returned",
  reason: WHY,
  by: founder,
  decided_at: story.decided,
  money: { paid_online_xof: 15_000, paid_at_counter_xof: 0, refund_due_xof: 10_000 },
};
const none = { amount_xof: 0, state: "none", reasons: [] as string[] };
const benDecided = {
  ...without(benAnswered, "next_news_at"),
  state: "resolved",
  money: {
    ...benMoney,
    refund_owed_xof: 10_000,
    refunds: [
      ...benMoney.refunds,
      refund("ref_ben_dispute", "X8KP-2WTD", 10_000, "dispute", { state: "due", owed_since: story.decided }),
    ],
    order: { ...fanOrder, share: none },
    decision: "given_back",
  },
  shop: { ...benAnswered.shop, evidence: [photo(story.photo, story.decided)] },
  evidence: [photo(BEN_PHOTO, story.decided)],
  can_ask_shop: false,
  can_decide: false,
  history: [...benAnswered.history, returned, step("resolved", story.decided, { text: FOR_BEN, ...mine })],
  resolution: givenBack,
  version: 7,
  updated_at: story.decided,
  server_time: story.decided,
};
const appeal = { statement: story.appeal, sent_at: story.after };
const benShopAppeal = {
  ...benDecided,
  state: "appealed",
  shop: { ...benDecided.shop, appeal, evidence: [photo(story.photo, story.after)] },
  evidence: [photo(BEN_PHOTO, story.after)],
  can_ask_shop: true,
  history: [...benDecided.history, step("shop_appealed", story.after, { text: story.appeal })],
  version: 8,
  updated_at: story.after,
  server_time: story.after,
};
const benShopAnswered = {
  ...benShopAppeal,
  state: "resolved",
  shop: {
    ...benDecided.shop,
    evidence: [photo(story.photo, story.appealAnswered)],
    appeal: { ...appeal, answer: story.appealAnswer, answered_at: story.appealAnswered },
  },
  evidence: [photo(BEN_PHOTO, story.appealAnswered)],
  can_ask_shop: false,
  history: [
    ...benShopAppeal.history,
    step("shop_appeal_answered", story.appealAnswered, { text: story.appealAnswer, ...mine }),
  ],
  version: 9,
  updated_at: story.appealAnswered,
  server_time: story.appealAnswered,
};
// The other end: decided for the shop, contested by Ben before its payout, then decided for him (FQ128).
const AGREED_FOR_BEN = "L’article était conforme quand il t’a été remis.";
const benAgreed = {
  ...without(benAnswered, "next_news_at"),
  state: "resolved",
  money: {
    ...benMoney,
    order: {
      ...fanOrder,
      share: { amount_xof: 10_000, state: "waiting", reasons: [] as string[], payable_from: "2026-12-12T11:00:00Z" },
    },
    decision: "supplied_as_agreed",
  },
  shop: { ...benAnswered.shop, evidence: [photo(story.photo, story.decided)] },
  evidence: [photo(BEN_PHOTO, story.decided)],
  can_ask_shop: false,
  can_decide: false,
  history: [...benAnswered.history, step("resolved", story.decided, { text: AGREED_FOR_BEN, ...mine })],
  resolution: {
    ...without(givenBack, "product"),
    decision: "supplied_as_agreed",
    message: AGREED_FOR_BEN,
    shop_message: story.asAgreed,
    reason: "La photo ne montre pas de défaut à la remise.",
    money: { ...givenBack.money, refund_due_xof: 0 },
  },
  version: 6,
  updated_at: story.decided,
  server_time: story.decided,
};
const CONTESTED = "La grille était déjà cassée dans le carton. Voici la photo.";
const benContested = {
  ...benAgreed,
  state: "appealed",
  money: { ...benMoney, holds_share: true, decision: "supplied_as_agreed" },
  shop: { ...benAgreed.shop, evidence: [photo(story.photo, story.reopened)] },
  evidence: [photo(BEN_PHOTO, story.reopened)],
  can_ask_shop: true,
  can_decide: true,
  history: [...benAgreed.history, step("appealed", story.reopened, { text: CONTESTED })],
  appeal: { statement: CONTESTED, sent_at: story.reopened },
  version: 7,
  updated_at: story.reopened,
  server_time: story.reopened,
};
const UPHELD = "2026-12-11T10:00:00Z";
const benUpheld = {
  ...benContested,
  state: "resolved",
  money: {
    ...benDecided.money,
    refunds: [
      ...benMoney.refunds,
      refund("ref_ben_dispute", "X8KP-2WTD", 10_000, "dispute", { state: "due", owed_since: UPHELD }),
    ],
  },
  shop: { ...benAgreed.shop, evidence: [photo(story.photo, UPHELD)] },
  evidence: [photo(BEN_PHOTO, UPHELD)],
  can_ask_shop: false,
  can_decide: false,
  history: [...benContested.history, step("appeal_answered", UPHELD, { text: FOR_BEN, ...mine })],
  resolution: { ...givenBack, decided_at: UPHELD },
  appeal: { ...benContested.appeal, answer: FOR_BEN, answered_at: UPHELD },
  version: 8,
  updated_at: UPHELD,
  server_time: UPHELD,
};

// Decided for the shop, Ben reports that sale again instead of contesting: it's read like any other, and the shop is
// paid on time, unless Mon Bro asks it about that report (FQ145).
const AGAIN = "Le ventilateur s’est arrêté ce matin.";
const AGAIN_AT = "2026-12-11T08:30:00Z";
const AGAIN_TAKEN = "2026-12-11T08:50:00Z";
const AGAIN_ASKED = "2026-12-11T09:10:00Z";
const againQuestion = {
  text: "Ce ventilateur s’est arrêté après la remise. Que proposez-vous ?",
  asked_at: AGAIN_ASKED,
  answer_by: "2026-12-13T09:10:00Z",
  waits: true,
  late: false,
};
const benAgain = {
  id: "cas_ben_ventilateur_2",
  reference: "P8TM-4XRC",
  kind: "payment_problem",
  state: "in_review",
  opened_by: "buyer",
  account: ben,
  money: { ...benAgreed.money, holds_share: false },
  shop: { branch: shop, simulated: true, reference: "H6WV-2JFD", evidence: [] as unknown[] },
  statement: AGAIN,
  evidence: [],
  can_ask_shop: true,
  can_decide: true,
  on_hold: false,
  assignee: founder,
  history: [step("opened", AGAIN_AT, { text: AGAIN }), step("taken", AGAIN_TAKEN, mine)],
  version: 2,
  opened_at: AGAIN_AT,
  updated_at: AGAIN_TAKEN,
  server_time: AGAIN_TAKEN,
};
/** The shop asked about it: it holds the sale's money from then on, until it's decided. */
const benAgainAsked = {
  ...benAgain,
  money: { ...benMoney, holds_share: true, decision: "supplied_as_agreed" },
  shop: { ...benAgain.shop, question: againQuestion },
  can_ask_shop: false,
  history: [...benAgain.history, step("shop_asked", AGAIN_ASKED, { text: againQuestion.text, ...mine })],
  version: 3,
  updated_at: AGAIN_ASKED,
  server_time: AGAIN_ASKED,
};

// Debby's: her report came an hour after the shop was paid, so her refund waits for that money (FQ128).
const DEBBY_OPENED = "2026-12-07T09:00:00Z";
const debbyQuestion = story.owing.question;
const debbyHistory = [
  step("opened", DEBBY_OPENED, { text: BROKEN }),
  step("taken", "2026-12-07T09:30:00Z", mine),
  step("shop_asked", debbyQuestion.asked_at, { text: debbyQuestion.text, ...mine }),
  step("shop_answered", debbyQuestion.answered_at, { text: story.owingAnswer }),
  returned,
];
const debbyMoney = {
  ...benMoney,
  payment_id: ventilateur.id,
  payment_reference: ventilateur.reference,
  refunds: [{ ...difference, ...DIFFERENCE_BACK }],
  order: {
    ...fanOrder,
    id: story.owing.sale.sale_id,
    reference: story.owing.sale.reference,
    collected_at: story.owing.sale.collected_at,
    share: { amount_xof: 10_000, state: "paid", reasons: [] as string[] },
  },
};
const debbyDecided = {
  id: "cas_debby_ventilateur",
  reference: "R2WM-8QXF",
  kind: "payment_problem",
  state: "resolved",
  opened_by: "buyer",
  account: debby,
  money: {
    ...debbyMoney,
    refund_owed_xof: 10_000,
    refunds: [
      ...debbyMoney.refunds,
      refund("ref_debby_ventilateur_2", "N5GD-1VKY", 10_000, "dispute", {
        state: "due",
        awaiting_recovery: true,
        owed_since: story.decided,
      }),
    ],
    decision: "given_back",
    debt: { ...without(story.debt, "sale_reference"), case_id: "cas_recovery_ventilateur" },
  },
  shop: { branch: shop, simulated: true, reference: story.owing.reference, question: debbyQuestion, evidence: [] },
  statement: BROKEN,
  evidence: [],
  can_ask_shop: false,
  can_decide: false,
  on_hold: false,
  assignee: founder,
  history: [...debbyHistory, step("resolved", story.decided, { text: FOR_BEN, ...mine })],
  resolution: {
    ...givenBack,
    shop_message: story.owing.decision.message,
    reason: "Même défaut constaté ; la boutique avait déjà été payée.",
  },
  version: 6,
  opened_at: DEBBY_OPENED,
  updated_at: story.decided,
  server_time: story.decided,
};
/** Had the partner not answered about that payout yet: decided, and nobody else reads it before its word. */
const debbyWaiting = {
  ...without(debbyDecided, "resolution"),
  state: "in_review",
  money: {
    ...debbyMoney,
    order: { ...debbyMoney.order, share: { ...debbyMoney.order.share, state: "in_payout" } },
    holds_share: true,
    decision_waiting: "given_back",
  },
  can_ask_shop: true,
  history: [...debbyHistory, step("decision_recorded", story.decided, { text: FOR_BEN, ...mine })],
};
/** What that shop owes, followed on its own. The server opened it with the decision. */
const recovery = {
  id: "cas_recovery_ventilateur",
  reference: "V6JM-2QTS",
  kind: "money_recovery",
  state: "in_review",
  opened_by: "studio",
  money: { ...debbyDecided.money, debt: without(debbyDecided.money.debt, "case_id") },
  shop: { ...without(debbyDecided.shop, "question") },
  evidence: [],
  can_ask_shop: true,
  can_decide: false,
  on_hold: false,
  assignee: founder,
  history: [step("opened", story.decided), step("taken", story.after, mine)],
  version: 2,
  opened_at: story.decided,
  updated_at: story.after,
  server_time: story.after,
};
/** Maison Awa's polo: the partner took back a deposit after the handover, and nobody bears it yet (spec §17). */
const reversal = {
  id: "cas_recovery_polo",
  reference: "E9TB-4LXN",
  kind: "money_recovery",
  state: "open",
  opened_by: "studio",
  money: {
    payment_id: "pay_ben_polo",
    payment_reference: "K3WS-6PZF",
    payment_state: "reversed",
    simulated: true,
    received_xof: 1_000,
    taken_back_xof: 1_000,
    confirmed_back_xof: 0,
    refund_owed_xof: 0,
    refunds: [],
    at_counter_xof: 1_500,
    order: {
      id: story.takenBack.sale.sale_id,
      reference: story.takenBack.sale.reference,
      state: "successful",
      for: products.polo,
      maximum_price_xof: 3_000,
      final_price_xof: 2_500,
      collected_at: story.takenBack.sale.collected_at,
      share: { amount_xof: 1_000, state: "held", reasons: ["payment_reversed"] },
    },
  },
  shop: { branch: story.takenBack.branch, simulated: true, reference: story.takenBack.reference, evidence: [] },
  evidence: [],
  can_ask_shop: true,
  can_decide: false,
  on_hold: false,
  history: [step("opened", story.takenBack.opened_at)],
  version: 1,
  opened_at: story.takenBack.opened_at,
  updated_at: story.takenBack.opened_at,
  server_time: "2026-12-05T10:00:00Z",
};

// Debby's oil: her refund never came. Nothing of the shop's is held; the partner's written answer ends it.
const LATE_WORDS = "Je n’ai toujours pas reçu mes 6 000 F.";
const PROOF = "2026-12-05T11:00:00Z";
const huileTaken = {
  id: PAYMENT_CASE,
  reference: "C7JY-4RTP",
  kind: "payment_problem",
  state: "in_review",
  opened_by: "buyer",
  account: debby,
  money: {
    payment_id: huile.id,
    payment_reference: huile.reference,
    payment_state: "confirmed",
    simulated: true,
    problem: "refund_missing",
    received_xof: 6_000,
    confirmed_back_xof: 0,
    refund_owed_xof: late.amount_xof,
    refunds: [late],
  },
  statement: LATE_WORDS,
  evidence: [],
  can_decide: false,
  on_hold: false,
  assignee: founder,
  history: [step("opened", "2026-12-05T09:20:00Z", { text: LATE_WORDS }), step("taken", "2026-12-05T09:40:00Z", mine)],
  version: 2,
  opened_at: "2026-12-05T09:20:00Z",
  updated_at: "2026-12-05T09:40:00Z",
  server_time: "2026-12-05T10:00:00Z",
};
const NOTE = "Réponse écrite du partenaire : le remboursement partira aujourd’hui.";
const huileProof = {
  ...huileTaken,
  proofs: [
    {
      id: "upl_proof_1",
      content_type: "application/pdf",
      url: "https://storage.example.invalid/object/sign/private/proofs/upl_proof_1?token=mock",
      url_expires_at: "2026-12-05T12:00:00Z",
      added_at: PROOF,
      by: founder,
    },
  ],
  history: [...huileTaken.history, step("note", PROOF, { text: NOTE, proofs: 1, ...mine })],
  version: 3,
  updated_at: PROOF,
  server_time: PROOF,
};
/** The same proof as support reads it: that it's there, never the file. */
const huileProofForSupport = {
  ...huileProof,
  proofs: huileProof.proofs.map((proof) => without(proof, "url", "url_expires_at")),
};
/** A shop's own questions, about a payout and about a sale. */
const shopPayout = {
  id: "cas_studio_shop_payout",
  reference: story.payoutCase.reference,
  kind: "shop_payout",
  state: "open",
  opened_by: "shop",
  shop: {
    branch: shop,
    simulated: true,
    reference: story.payoutCase.reference,
    payout: story.payoutCase.payout,
    evidence: [],
  },
  statement: story.payoutCase.statement,
  evidence: [],
  can_ask_shop: true,
  on_hold: false,
  history: [step("opened", story.now, { text: story.payoutCase.statement })],
  version: 1,
  opened_at: story.now,
  updated_at: story.now,
  server_time: story.now,
};

const shopSale = {
  ...shopPayout,
  id: "cas_studio_shop_sale",
  reference: story.saleCase.reference,
  kind: "shop_sale",
  shop: { branch: shop, simulated: true, reference: story.saleCase.reference, sale: story.saleCase.sale, evidence: [] },
  statement: story.saleCase.statement,
  history: [step("opened", story.now, { text: story.saleCase.statement })],
};

// What a decision would move.
const agreed = {
  decision: "supplied_as_agreed",
  refund_xof: 0,
  shop_loses_xof: 0,
  shop_owes_xof: 0,
  waits_for_payout: false,
  still_held_by: [] as string[],
};
const back = { ...agreed, decision: "given_back", refund_xof: 10_000, shop_loses_xof: 10_000 };
const preview = (id: string, caseId: string, ends: object[], more: object = {}) => ({
  preview_id: id,
  case_id: caseId,
  simulated: true,
  ends,
  expires_at: "2026-12-10T11:05:00Z",
  server_time: "2026-12-10T10:55:00Z",
  ...more,
});

const pending = {
  id: "upl_proof_1",
  content_type: "application/pdf",
  status: "pending",
  created_at: "2026-12-05T10:58:00Z",
};

export const STUDIO_CASE_EXAMPLES: Record<string, Examples> = {
  writeToStudioCaseShop: {
    asked: { summary: "The shop has two days to answer", value: benAsked },
    asked_again: { summary: "About a sale reported again: its money is held from now on", value: benAgainAsked },
  },
  promiseStudioCaseNews: { promised: { summary: "News for Ben on the 9th at 16:00", value: benNews } },
  addStudioCaseProofs: { attached: { summary: "The partner's written answer, attached", value: huileProof } },
  previewStudioCaseDecision: {
    before_payout: {
      summary: "The shop isn't paid yet: its share goes back to the buyer, or stays",
      value: preview("prv_case_ben", benTaken.id, [agreed, back]),
    },
    after_payout: {
      summary: "The shop was already paid: it would owe that money",
      value: preview("prv_case_debby", debbyDecided.id, [
        agreed,
        { ...back, shop_loses_xof: 0, shop_owes_xof: 10_000 },
      ]),
    },
    payout_on_its_way: {
      summary: "Its payout is on its way: giving back waits for the partner's word on it",
      value: preview("prv_case_sent", debbyDecided.id, [
        agreed,
        { ...back, shop_loses_xof: 0, shop_owes_xof: 10_000, waits_for_payout: true },
      ]),
    },
    too_early: {
      summary: "The shop still has time to answer: giving back isn't open yet",
      value: preview("prv_case_early", benTaken.id, [agreed], {
        given_back_waits_for: "shop_answer",
        expires_at: "2026-12-07T10:10:00Z",
        server_time: "2026-12-07T10:00:00Z",
      }),
    },
    reported_again: {
      summary: "A sale reported again, its shop not asked: nothing was held, and nothing moves",
      value: preview("prv_case_again", benAgain.id, [agreed], {
        given_back_waits_for: "shop_question",
        expires_at: "2026-12-11T09:05:00Z",
        server_time: "2026-12-11T08:55:00Z",
      }),
    },
    appeal_shop_not_asked: {
      summary: "The buyer's appeal, on a decision made without asking the shop: ask it first",
      value: preview("prv_case_appeal_early", benTaken.id, [], { given_back_waits_for: "shop_question" }),
    },
    appeal: {
      summary: "The buyer's appeal: give back after all",
      value: preview("prv_case_appeal", benTaken.id, [back], {
        expires_at: "2026-12-11T10:05:00Z",
        server_time: "2026-12-11T09:55:00Z",
      }),
    },
    ...purchases.previewStudioCaseDecision,
  },
  decideStudioCase: {
    given_back: { summary: "Given back before the shop was paid", value: benDecided },
    shop_owes: { summary: "Given back once the shop was paid: the refund waits for its money", value: debbyDecided },
    waiting: { summary: "Given back while its payout is on its way: it waits for the partner", value: debbyWaiting },
    as_agreed: { summary: "Supplied as agreed: 48 hours from now, the shop can be paid", value: benAgreed },
    appeal_upheld: { summary: "The buyer's appeal upheld: given back after all", value: benUpheld },
    ...purchases.decideStudioCase,
  },
  answerStudioShopAppeal: {
    answered: { summary: "The shop's appeal answered: nothing moves", value: benShopAnswered },
  },
  createStudioProofUpload: {
    issued: {
      summary: "Where to put the file",
      value: {
        upload_id: "upl_proof_1",
        upload_url: "https://storage.example.invalid/object/upload/sign/pending/upl_proof_1?token=mock",
        headers: [
          { name: "Content-Type", value: "application/pdf" },
          { name: "Cache-Control", value: "no-store" },
        ],
        expires_at: "2026-12-05T11:58:00Z",
        server_time: "2026-12-05T10:58:00Z",
      },
    },
  },
  getStudioProofUpload: {
    ready: {
      summary: "Ready to attach",
      value: { ...pending, status: "ready", ready_at: "2026-12-05T10:59:00Z" },
    },
    checking: { summary: "Being checked", value: { ...pending, status: "processing" } },
    refused: { summary: "Refused", value: { ...pending, status: "rejected", rejection: "type" } },
  },
};

/**
 * The same cases as `getStudioSupportCase` answers them, checked against the contract (../shop-money.test.ts). The mock
 * serves them as the examples of the operations that change a case.
 */
export const STUDIO_MONEY_CASES = {
  asked: benAsked,
  answered: benAnswered,
  given_back: benDecided,
  as_agreed: benAgreed,
  buyer_appealed: benContested,
  reported_again: benAgain,
  reported_again_asked: benAgainAsked,
  shop_appealed: benShopAppeal,
  shop_owes: debbyDecided,
  waiting: debbyWaiting,
  recovery,
  reversal,
  refund_missing: huileTaken,
  proof_for_support: huileProofForSupport,
  shop_payout: shopPayout,
  shop_sale: shopSale,
  // Read by somebody with a role at its shop (FQ150).
  yours: { ...benAnswered, your_part: "shop" },
  ...PURCHASE_CASES,
};
