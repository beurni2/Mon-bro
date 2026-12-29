// Mon Bro's own cases about what a plan's buyer collects, as the mock serves them (FQ135, FQ140): Studio's (S07) and the
// shop's side of the first (M19). Boutique A · Gounghin's fans, of the plan of ./campaigns.ts:
// - Ben's, `M8QC-2VLK` at the counter: its last day is 11 December, and nobody came. In one ending he collects it the next
//   day; in the other, once the shop has answered, his 3 000 go back;
// - Debby's: on the 6th the shop says it can't supply it, and her 3 000 leave at once.
// The simulated partner's money (T44); everything is synthetic (T60).
import type { Examples } from "./examples.ts";
import { FAN_PLAN, products, without } from "./payments.ts";
import { branches, people } from "./world.ts";

const LAST = "2026-12-11T18:00:00Z";
const ASKED = "2026-12-12T08:30:00Z";
const ANSWERED = "2026-12-12T09:10:00Z";
const DECIDED = "2026-12-12T10:00:00Z";
const COLLECTED = "2026-12-12T16:20:00Z";
const shop = branches.boutiqueAGounghin;
const by = { by: { user_id: people.founder.id } };
const step = (kind: string, at: string, more: object = {}) => ({ kind, at, ...more });

/** What the shop reads once it was collected after all: the server's own words. */
const HANDED_OVER = "Le client a récupéré son produit. Ce dossier est terminé : vous n’avez rien à faire.";
const TO_SHOP = "Le client n’est pas venu : son argent lui est rendu. Vous pouvez remettre le produit en vente.";
const ANSWER = "Personne n’est venu. Le ventilateur est toujours mis de côté.";
const question = {
  text: "Le client est-il passé ? Le ventilateur est-il toujours mis de côté ?",
  asked_at: ASKED,
  answer_by: "2026-12-14T08:30:00Z",
  waits: true,
  late: false,
};
const answeredQuestion = { ...question, waits: false, answered_at: ANSWERED };

// Nobody collected it, as Mon Bro reads it.

const order = {
  id: "ord_ventilateur_oublie",
  reference: "W3PF-7KTD",
  state: "successful",
  for: products.ventilateur,
  campaign_id: FAN_PLAN,
  maximum_price_xof: 13_500,
  final_price_xof: 10_000,
  share: { amount_xof: 3_000, state: "waiting", reasons: [] as string[] },
};
const money = {
  payment_id: "pay_ventilateur_oublie",
  payment_reference: "N7GC-4XRB",
  payment_state: "confirmed",
  simulated: true,
  received_xof: 3_000,
  confirmed_back_xof: 0,
  refund_owed_xof: 0,
  refunds: [] as unknown[],
  order,
};
const waiting = {
  id: "cas_ventilateur_oublie",
  reference: "T5KN-8WQB",
  kind: "purchase_not_collected",
  state: "open",
  opened_by: "studio",
  account: { account_id: "acc_ben", reference: "B3KD-5RWU", phone_suffix: people.ben.phone_suffix },
  money,
  shop: { branch: shop, simulated: true, reference: "X3HD-6PLV", evidence: [] as unknown[] },
  evidence: [],
  can_ask_shop: true,
  can_decide: true,
  on_hold: false,
  history: [step("opened", LAST)],
  version: 1,
  opened_at: LAST,
  updated_at: LAST,
  server_time: "2026-12-12T08:00:00Z",
};
const answered = {
  ...waiting,
  shop: { ...waiting.shop, question: answeredQuestion },
  history: [
    ...waiting.history,
    step("shop_asked", ASKED, { text: question.text, ...by }),
    step("shop_answered", ANSWERED, { text: ANSWER }),
  ],
  version: 3,
  updated_at: ANSWERED,
  server_time: ANSWERED,
};
const ended = { state: "resolved", can_ask_shop: false, can_decide: false };
const givenBack = {
  ...answered,
  ...ended,
  money: {
    ...money,
    refund_owed_xof: 3_000,
    refunds: [
      {
        id: "ref_ventilateur_oublie",
        reference: "J2VT-9MKC",
        amount_xof: 3_000,
        reason: "dispute",
        state: "due",
        late: false,
        awaiting_recovery: false,
        owed_since: DECIDED,
      },
    ],
    order: { ...order, state: "cancelled", share: { amount_xof: 0, state: "none", reasons: [] } },
    decision: "given_back",
  },
  history: [...answered.history, step("resolved", DECIDED, by)],
  resolution: {
    outcome: "closed",
    decision: "given_back",
    shop_message: TO_SHOP,
    reason: "Le client ne répond plus, et la boutique a gardé le ventilateur une semaine.",
    ...by,
    decided_at: DECIDED,
  },
  version: 4,
  updated_at: DECIDED,
  server_time: DECIDED,
};
const collected = {
  ...answered,
  ...ended,
  money: {
    ...money,
    at_counter_xof: 7_000,
    order: {
      ...order,
      collected_at: COLLECTED,
      share: { ...order.share, payable_from: "2026-12-14T16:20:00Z" },
    },
  },
  history: [...answered.history, step("resolved", "2026-12-12T16:21:00Z")],
  version: 4,
  updated_at: "2026-12-12T16:21:00Z",
  server_time: "2026-12-12T17:00:00Z",
};

// And as its shop reads it: nothing of its customer's (T9).

const side = {
  id: "cas_shop_ventilateur_oublie",
  reference: "X3HD-6PLV",
  kind: "not_collected",
  state: "open",
  branch: shop,
  simulated: true,
  sale: {
    sale_id: order.id,
    reference: order.reference,
    product_title: products.ventilateur.variant.title,
    condition: "new",
    final_price_xof: 10_000,
    share_xof: 3_000,
  },
  question,
  opened_at: LAST,
  updated_at: ASKED,
};
const sidePage = {
  ...side,
  evidence: [],
  history: [step("opened", LAST), step("question", ASKED, { text: question.text })],
  can_add: true,
  can_appeal: false,
  server_time: "2026-12-12T09:00:00Z",
};
const sideAnswered = {
  ...sidePage,
  question: answeredQuestion,
  history: [...sidePage.history, step("answer", ANSWERED, { text: ANSWER })],
};
const sideGivenBack = {
  ...sideAnswered,
  state: "resolved",
  sale: without(side.sale, "share_xof"),
  history: [...sideAnswered.history, step("decided", DECIDED, { text: TO_SHOP })],
  decision: { outcome: "given_back", message: TO_SHOP, decided_at: DECIDED, not_paid_xof: 3_000 },
  updated_at: DECIDED,
  can_add: false,
  can_appeal: true,
  server_time: DECIDED,
};
const sideCollected = {
  ...sideAnswered,
  state: "resolved",
  sale: { ...side.sale, at_counter_xof: 7_000, collected_at: COLLECTED },
  history: [...sideAnswered.history, step("decided", "2026-12-12T16:21:00Z", { text: HANDED_OVER })],
  decision: { outcome: "closed", message: HANDED_OVER, decided_at: "2026-12-12T16:21:00Z" },
  updated_at: "2026-12-12T16:21:00Z",
  can_add: false,
  server_time: "2026-12-12T17:00:00Z",
};

// One the shop can't supply.

const SAID = "2026-12-06T09:20:00Z";
const CLOSED = "2026-12-06T10:30:00Z";
const notSupplied = {
  id: "cas_ventilateur_casse",
  reference: "R6LW-3FDP",
  kind: "purchase_not_supplied",
  state: "open",
  opened_by: "studio",
  account: { account_id: "acc_debby", reference: "A8HV-2NZE", phone_suffix: people.debby.phone_suffix },
  money: {
    ...money,
    payment_id: "pay_ventilateur_casse",
    payment_reference: "C9TK-2WHM",
    refund_owed_xof: 3_000,
    refunds: [
      {
        id: "ref_ventilateur_casse",
        reference: "F4RX-6BNQ",
        amount_xof: 3_000,
        reason: "not_supplied",
        state: "in_progress",
        late: false,
        awaiting_recovery: false,
        owed_since: SAID,
        sent_at: "2026-12-06T09:21:00Z",
      },
    ],
    order: {
      ...order,
      id: "ord_ventilateur_casse",
      reference: "G8MD-5VQT",
      state: "cancelled",
      share: { amount_xof: 0, state: "none", reasons: [] },
    },
  },
  not_supplied: {
    reason: "Le dernier ventilateur est tombé, son pied est cassé.",
    said_by: "Awa",
    said_at: SAID,
  },
  evidence: [],
  can_decide: false,
  on_hold: false,
  history: [step("opened", SAID)],
  version: 1,
  opened_at: SAID,
  updated_at: SAID,
  server_time: "2026-12-06T09:30:00Z",
};
const notSuppliedClosed = {
  ...notSupplied,
  state: "resolved",
  history: [...notSupplied.history, step("resolved", CLOSED, by)],
  resolution: {
    outcome: "closed",
    reason: "Un seul ventilateur cassé : le stock de la boutique est à jour.",
    ...by,
    decided_at: CLOSED,
  },
  version: 2,
  updated_at: CLOSED,
  server_time: CLOSED,
};

const preview = (id: string, ends: object[], more: object) => ({
  preview_id: id,
  case_id: waiting.id,
  simulated: true,
  ends,
  ...more,
});
/** What ./support.ts, ./studio-cases.ts and ./shop-money.ts add to their own operations. */
export const PURCHASE_CASE_EXAMPLES = {
  getStudioSupportCase: {
    not_collected: { summary: "A purchase nobody collected: its last day has passed", value: waiting },
    not_collected_handed_over: { summary: "Collected the next day: it ended by itself", value: collected },
    not_supplied: { summary: "A shop couldn't supply it: why, and the refund on its way", value: notSupplied },
  },
  resolveStudioSupportCase: {
    not_supplied: { summary: "What a shop couldn't supply, closed: no words to anyone", value: notSuppliedClosed },
  },
  previewStudioCaseDecision: {
    not_collected_early: {
      summary: "Nobody collected it: the shop has to be asked first",
      value: preview("prv_oublie_tot", [], {
        given_back_waits_for: "shop_question",
        expires_at: "2026-12-12T08:10:00Z",
        server_time: "2026-12-12T08:00:00Z",
      }),
    },
    not_collected: {
      summary: "Nobody collected it, and the shop has answered: the money can go back, and nothing else",
      value: preview(
        "prv_oublie",
        [
          {
            decision: "given_back",
            refund_xof: 3_000,
            shop_loses_xof: 3_000,
            shop_owes_xof: 0,
            waits_for_payout: false,
            still_held_by: [],
          },
        ],
        { expires_at: "2026-12-12T10:05:00Z", server_time: "2026-12-12T09:55:00Z" },
      ),
    },
  },
  decideStudioCase: {
    not_collected: { summary: "Nobody came for it: the money goes back", value: givenBack },
  },
  getBranchCase: {
    not_collected: { summary: "Nobody came to collect it: Mon Bro asks", value: sidePage },
    not_collected_handed_over: { summary: "Collected after all: it ended by itself", value: sideCollected },
    not_collected_given_back: { summary: "Nobody came: the customer's money goes back", value: sideGivenBack },
  },
  listBranchCases: {
    not_collected: {
      summary: "A purchase nobody came to collect",
      value: { items: [side], server_time: "2026-12-12T09:00:00Z" },
    },
  },
} satisfies Record<string, Examples>;

/** The same as `getStudioSupportCase` answers them, checked with the other cases about money (../shop-money.test.ts). */
export const PURCHASE_CASES = {
  not_collected: waiting,
  not_collected_answered: answered,
  not_collected_given_back: givenBack,
  not_collected_handed_over: collected,
  not_supplied: notSupplied,
  not_supplied_closed: notSuppliedClosed,
};
