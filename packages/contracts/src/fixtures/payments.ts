// A buyer's payments as the mock serves them (B28; design handoff 7's brief): Saturday 5 December 2026,
// Debby's four. The rice's deposit has no answer yet; the fan, paid 15 000 in full, closed at 10 000 on
// 4 December at 18:00, so 5 000 are going back; the polo's deposit is confirmed; too few joined for the
// oil by 3 December at 18:00, so its 6 000 are owed back, and late since the day after (FQ126). All of it
// is the simulated partner's money (T44), and everything is synthetic (T60).
import type { Examples } from "./examples.ts";
import { huileCard, rizCard } from "./prices.ts";
import { branches } from "./world.ts";

export const NETWORK = "Réseau A";
export const day5 = (time: string) => `2026-12-05T${time}:00Z`;
const READ = day5("10:00");

const ventilateurCard = {
  id: "var_ventilateur_sur_pied",
  title: "Ventilateur sur pied 16 pouces",
  generic: true,
  pack: { count: 1 },
  attributes: [],
};
const poloCard = {
  id: "var_polo_coton_m",
  title: "Polo en coton · taille M",
  generic: true,
  pack: { count: 1 },
  attributes: [],
};

/** The same answer without these fields: an absent field is absent, never empty. */
export const without = <T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key as K))) as Omit<T, K>;

const accepted = (variant: { id: string; title: string }, branch: object) => ({
  variant,
  catalog_version: 1,
  condition: "new",
  quantity: 1,
  branch,
});

export const products = {
  riz: accepted(rizCard, branches.alimentationWendPissy),
  ventilateur: accepted(ventilateurCard, branches.boutiqueAGounghin),
  polo: accepted(poloCard, branches.maisonAwaGounghin),
  huile: accepted(huileCard, branches.boutiqueAGounghin),
};

const base = {
  simulated: true,
  currency: "XOF",
  network: NETWORK,
  fees_xof: 0,
  refunded_xof: 0,
  refund_owed_xof: 0,
  has_place: true,
};

/** The Plan d'offre of the fan at Boutique A, which ./campaigns.ts describes. */
export const FAN_PLAN = "pl_ventilateur_boutique_a";
/** Its deposit of 3 000, as joining the plan starts it. */
export const fanDeposit = {
  ...base,
  id: "pay_debby_ventilateur_acompte",
  reference: "T8VC-3HNA",
  kind: "deposit",
  state: "pending",
  has_place: false,
  for: products.ventilateur,
  amount_xof: 3_000,
  started_at: "2026-12-03T10:01:00Z",
};
/** The rice's deposit: 3 000, no answer from the partner. */
export const riz = {
  ...base,
  id: "pay_debby_riz",
  reference: "P7QM-4TXD",
  kind: "deposit",
  state: "to_verify",
  has_place: false,
  for: products.riz,
  amount_xof: 3_000,
  started_at: day5("09:50"),
};
/** The fan: 15 000 in full, a final price of 10 000, 5 000 on their way back. */
export const ventilateur = {
  ...base,
  id: "pay_debby_ventilateur",
  reference: "B3KT-7WQE",
  kind: "full",
  state: "confirmed",
  for: products.ventilateur,
  amount_xof: 15_000,
  started_at: "2026-12-03T10:12:00Z",
  confirmed_at: "2026-12-03T10:13:00Z",
  refund_owed_xof: 5_000,
};
/** The polo: a deposit of 1 000 on a final price of 2 500. */
export const polo = {
  ...base,
  id: "pay_debby_polo",
  reference: "H2VN-8LRS",
  kind: "deposit",
  state: "confirmed",
  for: products.polo,
  amount_xof: 1_000,
  started_at: "2026-12-02T16:20:00Z",
  confirmed_at: "2026-12-02T16:21:00Z",
};
/** The oil: 6 000 in full, the minimum not met, 6 000 owed back and late. */
export const huile = {
  ...base,
  id: "pay_debby_huile",
  reference: "D9CW-3ZFA",
  kind: "full",
  state: "confirmed",
  for: products.huile,
  amount_xof: 6_000,
  started_at: "2026-12-01T11:05:00Z",
  confirmed_at: "2026-12-01T11:06:00Z",
  refund_owed_xof: 6_000,
};

export const difference = {
  id: "ref_debby_ventilateur",
  reference: "T4HL-9NPC",
  amount_xof: 5_000,
  reason: "price_difference",
  state: "in_progress",
  late: false,
  awaiting_recovery: false,
  owed_since: "2026-12-04T18:00:00Z",
  sent_at: day5("08:30"),
};
export const late = {
  id: "ref_debby_huile",
  reference: "K6RM-2XBT",
  amount_xof: 6_000,
  reason: "minimum_not_met",
  state: "to_verify",
  late: true,
  awaiting_recovery: false,
  owed_since: "2026-12-03T18:00:00Z",
  sent_at: "2026-12-03T18:01:00Z",
};

const page = { refunds: [] as unknown[], problems: [] as string[], can_check: false };
const about = ["not_supplied", "asked_more", "defective", "different", "other"];

const rizPage = {
  ...riz,
  ...page,
  problems: ["not_confirmed", "other"],
  can_check: true,
  server_time: READ,
};
const ventilateurPage = {
  ...ventilateur,
  ...page,
  received_xof: 15_000,
  final_price_xof: 10_000,
  pickup_balance_xof: 0,
  refunds: [difference],
  problems: ["refund_missing", ...about],
  server_time: READ,
};
const poloPage = {
  ...polo,
  ...page,
  received_xof: 1_000,
  final_price_xof: 2_500,
  pickup_balance_xof: 1_500,
  problems: about,
  server_time: READ,
};
export const PAYMENT_CASE = "cas_debby_huile";
const DECIDED_CASE = "cas_debby_ventilateur";
const huilePage = {
  ...huile,
  ...page,
  received_xof: 6_000,
  refunds: [late],
  case_id: PAYMENT_CASE,
  server_time: READ,
};
const rizConfirmed = {
  ...rizPage,
  state: "confirmed",
  confirmed_at: day5("09:51"),
  received_xof: 3_000,
  has_place: true,
  // Its plan's pickup days haven't begun: nobody has seen the product.
  problems: ["not_supplied", "asked_more", "other"],
  can_check: false,
  server_time: day5("10:02"),
};

/** The partner took the polo's deposit twice: the second debit is a payment of its own, and goes back (T35; F12). */
export const twice = {
  ...polo,
  id: "pay_debby_polo_2",
  reference: "W9JC-5TBN",
  has_place: false,
  started_at: "2026-12-02T16:24:00Z",
  confirmed_at: "2026-12-02T16:24:00Z",
  refund_owed_xof: 1_000,
};
export const second = {
  id: "ref_debby_polo_2",
  reference: "Y2QK-8DVM",
  amount_xof: 1_000,
  reason: "no_place",
  state: "in_progress",
  late: false,
  awaiting_recovery: false,
  owed_since: "2026-12-02T16:24:00Z",
  sent_at: "2026-12-02T16:25:00Z",
};
const twicePage = {
  ...twice,
  ...page,
  received_xof: 1_000,
  refunds: [second],
  problems: ["refund_missing", "other"],
  server_time: "2026-12-02T17:00:00Z",
};

export const PAYMENT_EXAMPLES: Record<string, Examples> = {
  listMyPayments: {
    mine: {
      summary: "Four payments, the last first: one being checked, two with money to come back, one confirmed",
      value: {
        items: [riz, { ...ventilateur, refund_state: "in_progress" }, polo, { ...huile, refund_state: "to_verify" }],
        server_time: READ,
      },
    },
    to_verify: {
      summary: "Only those being checked: what Accueil asks",
      value: { items: [riz], server_time: READ },
    },
    none: { summary: "No payment yet", value: { items: [], server_time: READ } },
  },
  getPaymentAttempt: {
    to_verify: { summary: "No answer after ten minutes: being checked", value: rizPage },
    pending: {
      summary: "Just started: the partner hasn't answered yet",
      value: { ...rizPage, state: "pending", problems: ["other"], server_time: day5("09:52") },
    },
    to_pay: {
      summary: "For a Plan d'offre, just joined: the partner's page is ready to open (T34)",
      value: {
        ...without(fanDeposit, "network"),
        refunds: [],
        problems: ["other"],
        campaign_id: FAN_PLAN,
        pay_url: "https://paiement.example.invalid/simulation/9f3kQ7wZr2Lx8TnV",
        can_check: true,
        server_time: "2026-12-03T10:01:05Z",
      },
    },
    left_the_plan: {
      summary:
        "She left the plan before the partner answered: no page to pay on any more, and it may still be checked (T35)",
      value: {
        ...without(fanDeposit, "network"),
        refunds: [],
        problems: ["other"],
        campaign_id: FAN_PLAN,
        can_check: true,
        server_time: "2026-12-03T10:03:00Z",
      },
    },
    plan_other_sum: {
      summary:
        "The partner took 2 900 instead of 3 000: Mon Bro looks at it, and nobody is sent to pay again (F13, T35)",
      value: {
        ...without(fanDeposit, "network"),
        state: "to_verify",
        received_xof: 2_900,
        refunds: [],
        problems: ["not_confirmed", "other"],
        campaign_id: FAN_PLAN,
        can_check: false,
        server_time: "2026-12-03T10:04:00Z",
      },
    },
    confirmed: { summary: "A deposit confirmed, the rest to pay at pickup", value: poloPage },
    before_the_price: {
      summary: "Confirmed, before the final price is known",
      value: rizConfirmed,
    },
    refund_in_progress: { summary: "The difference is on its way back", value: ventilateurPage },
    refund_due: {
      summary: "The final price is known; the difference isn't sent yet",
      value: {
        ...ventilateurPage,
        refunds: [{ ...without(difference, "sent_at"), state: "due" }],
        server_time: "2026-12-04T18:05:00Z",
      },
    },
    refund_confirmed: {
      summary: "The partner confirms the difference went back",
      value: {
        ...ventilateurPage,
        refunded_xof: 5_000,
        refund_owed_xof: 0,
        refunds: [{ ...difference, state: "confirmed", confirmed_at: day5("14:30") }],
        problems: about,
        server_time: day5("14:31"),
      },
    },
    refund_late: { summary: "A refund past its 24 hours, with a case open", value: huilePage },
    awaiting_recovery: {
      summary: "Decided for the buyer after the shop was paid: the refund waits for the shop's money",
      value: {
        ...without(ventilateurPage, "pickup_balance_xof"),
        refunded_xof: 5_000,
        refund_owed_xof: 10_000,
        refunds: [
          { ...difference, state: "confirmed", confirmed_at: day5("14:30") },
          {
            id: "ref_debby_ventilateur_2",
            reference: "N5GD-1VKY",
            amount_xof: 10_000,
            reason: "dispute",
            state: "due",
            late: false,
            awaiting_recovery: true,
            owed_since: "2026-12-10T11:00:00Z",
          },
        ],
        problems: [],
        case_id: DECIDED_CASE,
        server_time: "2026-12-10T11:30:00Z",
      },
    },
    failed: {
      summary: "Refused, with no money taken",
      value: {
        ...rizPage,
        state: "failed",
        problems: ["not_confirmed", "other"],
        can_check: false,
        server_time: day5("10:02"),
      },
    },
    no_place: {
      summary: "Taken too late to have a place: all of it goes back",
      value: {
        ...rizConfirmed,
        has_place: false,
        refund_owed_xof: 3_000,
        refunds: [
          {
            id: "ref_debby_riz",
            reference: "Q8FZ-6JWM",
            amount_xof: 3_000,
            reason: "no_place",
            state: "due",
            late: false,
            awaiting_recovery: false,
            owed_since: day5("10:02"),
          },
        ],
        problems: ["refund_missing", "other"],
      },
    },
    twice: {
      summary: "A second debit for one payment: its own reference, and all of it goes back",
      value: twicePage,
    },
    wrong_amount: {
      summary: "The partner took another sum than asked: being checked",
      value: { ...rizPage, received_xof: 2_500, can_check: false, server_time: day5("10:02") },
    },
    reversed: {
      summary: "The partner took a confirmed payment back",
      value: {
        ...without(poloPage, "pickup_balance_xof"),
        state: "reversed",
        has_place: false,
        problems: ["other"],
      },
    },
  },
  checkPaymentAttempt: {
    confirmed: {
      summary: "The partner answers: the money was taken",
      value: { reply: "answered", payment: rizConfirmed },
    },
    still_waiting: {
      summary: "The partner answers that it's still under way",
      value: { reply: "answered", payment: { ...rizPage, server_time: day5("10:02") } },
    },
    unreachable: {
      summary: "The partner doesn't answer: nothing changes",
      value: { reply: "unreachable", payment: { ...rizPage, server_time: day5("10:02") } },
    },
    asked_recently: {
      summary: "Asked less than 15 seconds ago",
      value: { reply: "asked_recently", payment: { ...rizPage, server_time: day5("10:02") } },
    },
  },
};

// Debby's case about the oil's late refund, and one decided about the fan (B30).
const statement = "Je n’ai toujours pas reçu mes 6 000 F.";
const huileCase = {
  id: PAYMENT_CASE,
  reference: "C7JY-4RTP",
  kind: "payment_problem",
  state: "open",
  payment: {
    payment_id: huile.id,
    reference: huile.reference,
    problem: "refund_missing",
    product_title: huileCard.title,
    branch: branches.boutiqueAGounghin,
    simulated: true,
    awaiting_recovery: false,
  },
  on_hold: false,
  opened_at: day5("09:20"),
  updated_at: day5("09:20"),
};
const huileCasePage = {
  ...huileCase,
  statement,
  evidence: [],
  history: [{ kind: "opened", at: day5("09:20"), text: statement }],
};
const broken = "La grille du ventilateur est cassée.";
const decision = "L’article a été remis avec une grille cassée. La décision est en ta faveur.";
const ventilateurCase = {
  id: DECIDED_CASE,
  reference: "R2WM-8QXF",
  kind: "payment_problem",
  state: "resolved",
  payment: {
    payment_id: ventilateur.id,
    reference: ventilateur.reference,
    problem: "defective",
    product_title: ventilateurCard.title,
    branch: branches.boutiqueAGounghin,
    simulated: true,
    decision: "given_back",
    awaiting_recovery: true,
  },
  on_hold: false,
  opened_at: "2026-12-07T09:00:00Z",
  updated_at: "2026-12-10T11:00:00Z",
  statement: broken,
  evidence: [],
  history: [
    { kind: "opened", at: "2026-12-07T09:00:00Z", text: broken },
    { kind: "taken", at: "2026-12-07T09:30:00Z" },
    { kind: "resolved", at: "2026-12-10T11:00:00Z", text: decision },
  ],
  resolution: {
    outcome: "closed",
    message: decision,
    decided_at: "2026-12-10T11:00:00Z",
    money: { paid_online_xof: 15_000, paid_at_counter_xof: 0, refund_due_xof: 10_000 },
  },
};

/**
 * Her two cases about a payment, which the mock serves with her others (./support.ts), and which ../payments.test.ts
 * holds to the payments they're about.
 */
export const PAYMENT_CASES = {
  opened: { ...huileCasePage, server_time: day5("09:20") },
  open: { ...huileCasePage, server_time: READ },
  waiting: { ...ventilateurCase, server_time: "2026-12-10T11:30:00Z" },
  summary: huileCase,
};
