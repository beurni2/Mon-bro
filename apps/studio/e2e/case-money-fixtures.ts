// S07's cases for Studio's smoke tests (e2e/fixtures.ts says how the test front serves them, and
// e2e/geography.spec.ts checks each against the contract). The stories are the contract's own (packages/contracts
// src/fixtures/studio-cases.ts), read here from the examples of the operations that answer a case, so a sum or a
// time changed there changes here. On the simulated partner (T44):
// - Ben's fan D4VS-7NKE: he reports a broken grille before the shop is paid, and its money waits. Mon Bro asks
//   the shop, promises Ben news, reads the shop's answer, and decides for him; the shop contests. Decided for
//   the shop instead, Ben contests, and it's decided for him after all;
// - the same fan, P8TM-4XRC: decided for the shop, he reports it again instead. It holds nothing until the shop is asked;
// - Debby's fan R2WM-8QXF: the shop had already been paid, so it owes that money, which V6JM-2QTS follows; had
//   its payout still been on its way, the decision would wait for the partner's word on it;
// - Debby's oil C7JY-4RTP: her refund never came, and the partner's written answer is attached;
// - a shop's own questions, about a payout and about a sale; and a deposit the partner took back.
import { messageOf, type ErrorCodeName } from "@monbro/contracts";

import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";
import { STORAGE } from "./photo-fixtures.ts";

type Case = Readonly<Record<string, unknown>>;

const CASES = "/v1/studio/support-cases";
const list = { operation: "listStudioSupportCases", method: "GET", path: CASES, status: 200 } as const;
const one = `${CASES}/{case_id}`;
const read = { operation: "getStudioSupportCase", method: "GET", path: one, status: 200 } as const;
const toShop = { operation: "writeToStudioCaseShop", method: "POST", path: `${one}/shop-messages` } as const;
const preview = {
  operation: "previewStudioCaseDecision",
  method: "POST",
  path: `${one}/decision-previews`,
  status: 200,
} as const;
const decide = { operation: "decideStudioCase", method: "POST", path: `${one}/decision` } as const;
const toAppeal = { operation: "resolveStudioSupportCase", method: "POST", path: `${one}/resolution` } as const;
const toShopAppeal = {
  operation: "answerStudioShopAppeal",
  method: "POST",
  path: `${one}/shop-appeal-answers`,
} as const;
const toDecision = {
  operation: "decideStudioCorrection",
  method: "POST",
  path: "/v1/studio/corrections/{correction_id}/decision",
} as const;
const news = { operation: "promiseStudioCaseNews", method: "POST", path: `${one}/next-news` } as const;

const error = (code: ErrorCodeName, request_id: string, param?: string) => ({
  code,
  message: messageOf(code),
  request_id,
  ...(param === undefined ? {} : { param }),
});
const without = (value: Case, ...fields: readonly string[]): Case =>
  Object.fromEntries(Object.entries(value).filter(([name]) => !fields.includes(name)));

/** The contract's operators have no name; Ben is this Studio's founder (e2e/case-fixtures.ts). */
const named = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(named)
    : typeof value !== "object" || value === null
      ? value
      : "user_id" in value && value.user_id === "usr_founder"
        ? { ...value, display_name: "Ben" }
        : Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, named(inner)]));
const example = (operation: string, name: string) => named(contractExample(operation, name)) as Case;
const steps = (c: Case) => c["history"] as readonly Case[];
const stepOf = (c: Case, kind: string): Case => {
  const found = steps(c).find((step) => step["kind"] === kind);
  if (found === undefined) throw new Error(`no ${kind} in ${String(c["id"])}`);
  return found;
};
/** A case as it stood at `at`: its steps up to then. */
const until = (c: Case, at: string, version: number): Case => ({
  ...c,
  history: steps(c).filter((step) => String(step["at"]) <= at),
  version,
  updated_at: at,
  server_time: at,
});

const asked = example("writeToStudioCaseShop", "asked");
const promised = example("promiseStudioCaseNews", "promised");
/** Ben's case about something else, on the same payment: the one about the shop holds its money (FQ130). */
const beside: Case = {
  ...without(promised, "shop", "evidence", "can_ask_shop", "next_news_at"),
  id: "cas_ben_recu",
  reference: "N4TX-8KJP",
  statement: "Je voudrais un reçu à mon nom.",
  evidence: [],
  can_decide: false,
  money: { ...without(promised["money"] as Case, "holds_share"), problem: "other" },
  history: steps(promised)
    .filter((step) => ["opened", "taken"].includes(String(step["kind"])))
    .map((step) => ({ ...step, evidence: [] })),
};
const decided = example("decideStudioCase", "given_back");
const owing = example("decideStudioCase", "shop_owes");
const attached = example("addStudioCaseProofs", "attached");
const contested = example("answerStudioShopAppeal", "answered");
const waiting = example("decideStudioCase", "waiting");
/** Its payout was confirmed, then the partner said otherwise: the share reads paid until its record is asked. */
const waitingMoney = waiting["money"] as Case;
const waitingSale = waitingMoney["order"] as Case;
const waitingDoubted: Case = {
  ...waiting,
  money: {
    ...waitingMoney,
    order: { ...waitingSale, share: { ...(waitingSale["share"] as Case), state: "paid" } },
  },
};
const changed = example("decideStudioCase", "appeal_upheld");
/** Reported again once it was decided for the shop, then the shop is asked about it (FQ145). */
const again = example("updateStudioSupportCase", "taken_again");
const againAsked = example("writeToStudioCaseShop", "asked_again");
/** The same while Ben contests the first decision too, which holds the money. */
const againBeside: Case = {
  ...again,
  money: {
    ...(again["money"] as Case),
    order: {
      ...((again["money"] as Case)["order"] as Case),
      share: ((asked["money"] as Case)["order"] as Case)["share"],
    },
  },
};
/** Decided for the shop too, and Ben contests that one: it still holds nothing. */
const againAppealed: Case = {
  ...again,
  state: "appealed",
  resolution: {
    ...(example("decideStudioCase", "as_agreed")["resolution"] as Case),
    decided_at: "2026-12-11T09:20:00Z",
  },
  appeal: { statement: "Il ne marche toujours pas.", sent_at: "2026-12-11T10:00:00Z" },
  history: [
    ...steps(again),
    { kind: "resolved", at: "2026-12-11T09:20:00Z", by: { user_id: "usr_founder", display_name: "Ben" } },
    { kind: "appealed", at: "2026-12-11T10:00:00Z", text: "Il ne marche toujours pas." },
  ],
  version: 4,
  updated_at: "2026-12-11T10:00:00Z",
  server_time: "2026-12-11T10:00:00Z",
};

/** Decided for the shop, and Ben contests it before its payout. */
const agreed = example("decideStudioCase", "as_agreed");
const appealed: Case = {
  ...changed,
  state: "appealed",
  money: { ...(asked["money"] as Case), decision: "supplied_as_agreed" },
  resolution: agreed["resolution"],
  appeal: without(changed["appeal"] as Case, "answer", "answered_at"),
  history: steps(changed).filter((step) => step["kind"] !== "appeal_answered"),
  can_ask_shop: true,
  can_decide: true,
  version: 7,
  updated_at: "2026-12-10T15:00:00Z",
  server_time: "2026-12-10T15:00:00Z",
};
/** The same, its shop never asked; and asked, but decided before it answered. */
const appealedShop = appealed["shop"] as Case;
const stepsBut = (...kinds: readonly string[]) =>
  steps(appealed).filter((step) => !kinds.includes(String(step["kind"])));
const unasked: Case = {
  ...appealed,
  shop: without(appealedShop, "question"),
  history: stepsBut("shop_asked", "shop_answered"),
};
const unanswered: Case = {
  ...appealed,
  shop: { ...appealedShop, question: without(appealedShop["question"] as Case, "answered_at") },
  history: stepsBut("shop_answered"),
};
/** Given back after all, while a payout with this sale is on its way: the first decision stands until then. */
const appealWaiting: Case = {
  ...appealed,
  money: { ...(appealed["money"] as Case), decision_waiting: "given_back" },
  can_decide: false,
  version: 8,
};
/** Decided for Ben, and the shop contests it. */
const shopAppealed: Case = {
  ...contested,
  state: "appealed",
  shop: {
    ...(contested["shop"] as Case),
    appeal: without((contested["shop"] as Case)["appeal"] as Case, "answer", "answered_at"),
  },
  history: steps(contested).filter((step) => step["kind"] !== "shop_appeal_answered"),
  can_ask_shop: true,
  version: 8,
};

const takenAt = String(stepOf(asked, "taken")["at"]);
const shop = asked["shop"] as Case;
const taken: Case = { ...until(asked, takenAt, 2), shop: without(shop, "question"), can_ask_shop: true };
/** The shop's two days passed without an answer (FQ128); the page is read on the 10th. */
const late: Case = {
  ...promised,
  shop: { ...shop, question: { ...(shop["question"] as Case), late: true } },
  server_time: "2026-12-10T08:00:00Z",
};
const answeredAt = String(stepOf(decided, "shop_answered")["at"]);
const answered: Case = {
  ...without(until(decided, answeredAt, 5), "resolution"),
  state: "in_review",
  money: asked["money"],
  next_news_at: promised["next_news_at"],
  can_ask_shop: true,
  can_decide: true,
};
/** A message once the shop has answered. */
const messaged: Case = {
  ...answered,
  history: [
    ...steps(answered),
    {
      kind: "shop_message",
      at: "2026-12-08T10:20:00Z",
      text: "Merci. Reprenez le ventilateur si le client le rapporte.",
      by: { user_id: "usr_founder", display_name: "Ben" },
    },
  ],
  version: 6,
  updated_at: "2026-12-08T10:20:00Z",
  server_time: "2026-12-08T10:20:00Z",
};

/** What the buyer adds while the case is being decided. */
const added: Case = {
  ...answered,
  history: [
    ...steps(answered),
    { kind: "buyer_message", at: "2026-12-08T10:12:00Z", text: "La boutique me l’a échangé ce matin.", photos: 1 },
  ],
  version: 6,
  updated_at: "2026-12-08T10:12:00Z",
  server_time: "2026-12-08T10:15:00Z",
};

const toProofs = { operation: "addStudioCaseProofs", method: "POST", path: `${one}/proofs` } as const;
const proofDoor = { operation: "createStudioProofUpload", method: "POST", path: "/v1/studio/proof-uploads" } as const;
const proofRead = {
  operation: "getStudioProofUpload",
  method: "GET",
  path: "/v1/studio/proof-uploads/{upload_id}",
  status: 200,
} as const;
/** Where the browser puts a proof, at the project's storage. */
export const PROOF_PUT = `${STORAGE}/storage/v1/object/upload/sign/monbro-private/pending/upl_proof_1?token=web-proof`;

/** Debby's fan before its decision: its shop had already been paid. */
const paidCase: Case = {
  ...without(waiting, "assignee"),
  assignee: owing["assignee"],
  money: {
    ...without(waiting["money"] as Case, "decision_waiting"),
    order: {
      ...((waiting["money"] as Case)["order"] as Case),
      share: { amount_xof: 10_000, state: "paid", reasons: [] },
    },
  },
  history: steps(waiting).filter((step) => step["kind"] !== "decision_recorded"),
  can_decide: true,
  version: 5,
};
/** The same while that payout is on its way. */
const payingCase: Case = { ...paidCase, money: without(waiting["money"] as Case, "decision_waiting") };
/** The buyer's appeal answered, the first decision kept. */
const kept: Case = {
  ...appealed,
  state: "resolved",
  appeal: {
    ...(appealed["appeal"] as Case),
    answer: "La décision est maintenue.",
    answered_at: "2026-12-10T15:06:00Z",
  },
  can_ask_shop: false,
  can_decide: false,
  version: 8,
};

const TEN_MINUTES = 600_000;
/** What each end would move for `c`, asked when the case is read. */
const previewed = (c: Case, name: string, more: Case = {}): Case => {
  const now = String(c["server_time"]);
  return {
    ...(contractExample("previewStudioCaseDecision", name) as Case),
    case_id: c["id"],
    server_time: now,
    expires_at: new Date(Date.parse(now) + TEN_MINUTES).toISOString(),
    ...more,
  };
};

const owed = owing["money"] as Case;
const debt = owed["debt"] as Case;
const recovery: Case = {
  ...without(owing, "account", "statement", "resolution"),
  id: "cas_recovery_ventilateur",
  reference: "V6JM-2QTS",
  kind: "money_recovery",
  state: "in_review",
  opened_by: "studio",
  money: { ...owed, debt: without(debt, "case_id") },
  shop: without(owing["shop"] as Case, "question"),
  can_ask_shop: true,
  history: [
    { kind: "opened", at: "2026-12-10T11:00:00Z" },
    { kind: "taken", at: "2026-12-10T11:30:00Z", by: { user_id: "usr_founder", display_name: "Ben" } },
  ],
  version: 2,
  opened_at: "2026-12-10T11:00:00Z",
  updated_at: "2026-12-10T11:30:00Z",
  server_time: "2026-12-10T11:30:00Z",
};
/** Some of it came back: the refund waits for the rest. */
const partBack: Case = {
  ...recovery,
  money: { ...owed, debt: { ...without(debt, "case_id"), left_xof: 4_000 } },
  version: 3,
};
/** The partner confirmed that the shop's money came back (T34). */
const recovered: Case = {
  ...recovery,
  money: {
    ...owed,
    refunds: (owed["refunds"] as readonly Case[]).map((refund) => ({ ...refund, awaiting_recovery: false })),
    debt: { ...without(debt, "case_id"), left_xof: 0, returned_at: "2026-12-11T09:00:00Z" },
  },
  history: [...steps(recovery), { kind: "money_returned", at: "2026-12-11T09:00:00Z" }],
  version: 3,
  updated_at: "2026-12-11T09:00:00Z",
  server_time: "2026-12-11T09:30:00Z",
};
/** A shop's own question (./shop-money.ts in the contract), as Studio reads it. */
const question = (id: string, kind: string, about: Case, what: "payout" | "sale" | null): Case => ({
  id,
  reference: about["reference"],
  kind,
  state: "open",
  opened_by: "shop",
  shop: {
    branch: about["branch"],
    simulated: true,
    reference: about["reference"],
    ...(what === null ? {} : { [what]: about[what] }),
    evidence: [],
  },
  statement: about["statement"],
  evidence: [],
  can_ask_shop: true,
  on_hold: false,
  history: about["history"],
  version: 1,
  opened_at: about["opened_at"],
  updated_at: about["updated_at"],
  server_time: about["server_time"],
});
const ofShop = (name: string) => contractExample("createBranchCase", name) as Case;
/** About a payout the partner says nothing of, about a sale whose money is blocked, and about its restriction. */
const payout = question("cas_studio_shop_payout", "shop_payout", ofShop("payout"), "payout");
const sale = question("cas_studio_shop_sale", "shop_sale", ofShop("sale"), "sale");
const restriction = question("cas_studio_shop_restriction", "shop_restriction", ofShop("restriction"), null);

/** A deposit the partner took back once the polo was handed over: nobody bears it yet (spec §17). */
const takenBack = contractExample("getBranchCase", "taken_back") as Case;
const sold = takenBack["sale"] as Case;
const order = (asked["money"] as Case)["order"] as Case;
const polo: Case = {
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
    at_counter_xof: sold["at_counter_xof"],
    order: {
      ...order,
      id: sold["sale_id"],
      reference: sold["reference"],
      for: {
        ...(order["for"] as Case),
        variant: { ...((order["for"] as Case)["variant"] as Case), title: sold["product_title"] },
        branch: takenBack["branch"],
      },
      maximum_price_xof: 3_000,
      final_price_xof: sold["final_price_xof"],
      collected_at: sold["collected_at"],
      share: { amount_xof: sold["share_xof"], state: "held", reasons: ["payment_reversed"] },
    },
  },
  shop: { branch: takenBack["branch"], simulated: true, reference: takenBack["reference"], evidence: [] },
  evidence: [],
  can_ask_shop: true,
  can_decide: false,
  on_hold: false,
  history: [{ kind: "opened", at: takenBack["opened_at"] }],
  version: 1,
  opened_at: takenBack["opened_at"],
  updated_at: takenBack["updated_at"],
  server_time: takenBack["server_time"],
};
/** A second debit, given back and then taken back: it paid for no sale, so no shop has a side of it, and the sale's own
 * money is as the first payment left it. */
const secondTakenBack: Case = {
  ...without(polo, "shop", "can_ask_shop"),
  money: {
    ...without(polo["money"] as Case, "at_counter_xof"),
    payment_id: "pay_ben_polo_2",
    payment_reference: "T8NC-4WQH",
    confirmed_back_xof: 1_000,
    refunds: [
      {
        id: "ref_ben_polo_2",
        reference: "M4QS-7YKD",
        amount_xof: 1_000,
        reason: "no_place",
        late: false,
        awaiting_recovery: false,
        state: "confirmed",
        no_trace: false,
        owed_since: "2026-12-04T10:00:00Z",
        sent_at: "2026-12-04T10:05:00Z",
        confirmed_at: "2026-12-04T10:20:00Z",
      },
    ],
    order: {
      ...((polo["money"] as Case)["order"] as Case),
      share: { amount_xof: 1_000, state: "waiting", reasons: [], payable_from: "2026-12-06T17:30:00Z" },
    },
  },
};
/** Ended by itself: what the sale still held covered all of it. */
const covered: Case = {
  ...polo,
  state: "resolved",
  can_ask_shop: false,
  money: {
    ...without(polo["money"] as Case, "at_counter_xof"),
    // Nothing was ever to decide, for finance either.
    correction_options: [],
    corrections: [],
    order: {
      ...without((polo["money"] as Case)["order"] as Case, "final_price_xof", "collected_at"),
      state: "cancelled",
      share: { amount_xof: 0, state: "none", reasons: [] },
    },
  },
  history: [...steps(polo), { kind: "resolved", at: takenBack["opened_at"] }],
  version: 2,
};
/** The same payment: who bears it, by the contract's own correction of it (FQ127). */
const poloProposed = example("proposeStudioCaseCorrection", "proposed");
const poloMoney = poloProposed["money"] as Case;
const [poloCorrection] = poloMoney["corrections"] as readonly [Case];
const poloOrder = poloMoney["order"] as Case;
const poloSale = {
  sale_id: poloOrder["id"],
  reference: poloOrder["reference"],
  branch: (poloProposed["shop"] as Case)["branch"],
  share_xof: (poloOrder["share"] as Case)["amount_xof"],
  still_held_by: [],
};
const shopBears = poloCorrection["effect"] as Case;
const poloOpen: Case = {
  ...polo,
  money: {
    ...(polo["money"] as Case),
    correction_options: [
      { kind: "shop_bears", effect: shopBears, needs_proof: false },
      {
        kind: "loss",
        effect: { ...shopBears, shop_loses_xof: 0, lost_xof: shopBears["amount_xof"], frees: [poloSale] },
        needs_proof: false,
      },
    ],
    corrections: [],
  },
};
/** Before the partner's statement has it: nobody may say yet who bears it. */
const poloSoon: Case = {
  ...polo,
  money: { ...(polo["money"] as Case), correction_options: [], corrections: [] },
};
const poloApproved = example("decideStudioCorrection", "case_approved");
const decidedStep = (kind: string, { shop_message: text, decided_at: at, decided_by: by }: Case): Case => ({
  kind,
  at,
  text,
  by,
  evidence: [],
});
/** Of 3 000 taken back, the shop bore its 2 500: 500 stay to settle, and it was told so. */
const partBorne: Case = {
  ...poloApproved,
  effect: { ...shopBears, amount_xof: 3_000, shop_loses_xof: 2_500, left_xof: 500 },
};
const poloPart: Case = {
  ...polo,
  state: "in_review",
  assignee: poloProposed["assignee"],
  can_ask_shop: false,
  money: {
    ...without(polo["money"] as Case, "at_counter_xof"),
    received_xof: 3_000,
    taken_back_xof: 3_000,
    // Its buyer had the 500 back before, when its price came down.
    confirmed_back_xof: 500,
    refunds: [
      {
        id: "ref_ben_polo_prix",
        reference: "V7DN-3KRC",
        amount_xof: 500,
        reason: "price_difference",
        late: false,
        awaiting_recovery: false,
        state: "confirmed",
        no_trace: false,
        owed_since: "2026-12-04T17:30:00Z",
        sent_at: "2026-12-04T17:35:00Z",
        confirmed_at: "2026-12-04T17:50:00Z",
      },
    ],
    order: { ...poloOrder, share: { amount_xof: 0, state: "none", reasons: [] } },
    decision: "loss_to_shop",
    correction_options: [
      {
        kind: "loss",
        effect: { ...shopBears, amount_xof: 500, shop_loses_xof: 0, lost_xof: 500 },
        needs_proof: false,
      },
    ],
    corrections: [partBorne],
  },
  history: [...steps(poloProposed), decidedStep("shop_message", poloApproved)],
  updated_at: poloApproved["decided_at"],
  version: 4,
  server_time: poloApproved["decided_at"],
};
/** Then Mon Bro bore the 500, which ended the case: its shop read each in turn. */
const restLost: Case = {
  ...poloApproved,
  id: "cor_polo_reste",
  reference: "W4ND-9RKC",
  kind: "loss",
  effect: { ...shopBears, amount_xof: 500, shop_loses_xof: 0, lost_xof: 500 },
  reason: "Déjà rendu à l’acheteur avant la reprise.",
  shop_message: "Le reste du paiement repris n’est pas à la charge de la boutique.",
  proposed_at: "2026-12-09T14:30:00.000Z",
  decided_at: "2026-12-09T15:00:00.000Z",
};
/** The rest, proposed by one person and read by another. */
const poloRestToDecide: Case = {
  ...poloPart,
  money: {
    ...(poloPart["money"] as Case),
    correction_options: [],
    corrections: [
      {
        ...without(restLost, "decided_by", "decided_at", "decision_note"),
        state: "proposed",
        can_approve: true,
        version: 1,
      },
      partBorne,
    ],
  },
  version: 5,
  server_time: restLost["proposed_at"],
};
const endedBy = (correction: Case, decision: string): Case => ({
  outcome: "closed",
  decision,
  message: correction["shop_message"],
  reason: correction["reference"],
  by: correction["decided_by"],
  decided_at: correction["decided_at"],
});
const poloPartLost: Case = {
  ...poloPart,
  state: "resolved",
  money: { ...(poloPart["money"] as Case), correction_options: [], corrections: [restLost, partBorne] },
  resolution: { ...endedBy(restLost, "loss_to_shop"), rest_lost: true },
  history: [...steps(poloPart), decidedStep("resolved", restLost)],
  updated_at: restLost["decided_at"],
  version: 6,
  server_time: restLost["decided_at"],
};
/** The same, while its shop contests its part. */
const poloPartContested: Case = {
  ...poloPartLost,
  state: "appealed",
  shop: {
    ...(poloPartLost["shop"] as Case),
    appeal: { statement: "Le client est parti avec le polo.", sent_at: "2026-12-09T14:10:00Z" },
  },
  can_ask_shop: true,
};
/** The second debit, which no shop had anything of: Mon Bro alone can bear it, and nobody but the team reads why. */
const secondLoss = { ...shopBears, amount_xof: 1_000, shop_loses_xof: 0, lost_xof: 1_000 };
const secondOpen: Case = {
  ...secondTakenBack,
  money: {
    ...(secondTakenBack["money"] as Case),
    correction_options: [{ kind: "loss", effect: secondLoss, needs_proof: false }],
    corrections: [],
  },
};
const secondLost: Case = {
  ...poloApproved,
  id: "cor_polo_double",
  reference: "Q3TB-8LWH",
  kind: "loss",
  effect: secondLoss,
  reason: "Payé deux fois, remboursé, puis repris.",
  shop_message: "Paiement fait en double : la perte est pour Mon Bro.",
};
const secondToDecide: Case = {
  ...secondOpen,
  money: {
    ...(secondOpen["money"] as Case),
    correction_options: [],
    corrections: [
      {
        ...without(secondLost, "decided_by", "decided_at", "decision_note"),
        state: "proposed",
        can_approve: true,
        version: 1,
      },
    ],
  },
  version: 2,
  server_time: poloProposed["server_time"],
};
const secondSettled: Case = {
  ...secondOpen,
  state: "resolved",
  money: { ...(secondOpen["money"] as Case), correction_options: [], corrections: [secondLost] },
  resolution: endedBy(secondLost, "loss_not_to_shop"),
  history: [...steps(secondOpen), decidedStep("resolved", secondLost)],
  updated_at: secondLost["decided_at"],
  version: 3,
  server_time: secondLost["decided_at"],
};
/** Its payout is on its way: the partner answers about it first (ADR-077). */
const poloWaits: Case = {
  ...polo,
  money: {
    ...(polo["money"] as Case),
    correction_options: [],
    options_wait_for: { kind: "payout", id: "pyo_awa_1207", reference: "F2KV-8TNB" },
    corrections: [],
  },
};
/** Proposed by Ben, read by Ben, then by somebody else. */
const poloBy = (over: Case): Case => ({
  ...poloProposed,
  money: { ...poloMoney, corrections: [{ ...poloCorrection, ...over }] },
});
const poloOwn = poloBy({ by: { ...(poloCorrection["by"] as Case), display_name: "Ben" } });
const poloToDecide = poloBy({ can_approve: true });
/** The partner is asked about the taking back again: that comes before anything about it. */
const askedAgain = {
  options_wait_for: {
    kind: "payment",
    id: (polo["money"] as Case)["payment_id"],
    reference: (polo["money"] as Case)["payment_reference"],
  },
};
/** Proposed by Fatou meanwhile, and nobody may approve it. */
const poloByFatou = poloBy({ by: { user_id: "usr_finance", display_name: "Fatou" } });
const poloAskedAgain: Case = { ...poloByFatou, money: { ...(poloByFatou["money"] as Case), ...askedAgain } };
/** A part borne by its shop, and the partner asked again about the rest. */
const poloPartAskedAgain: Case = {
  ...poloPart,
  money: { ...(poloPart["money"] as Case), correction_options: [], ...askedAgain },
};
/** Approved: the shop bears it, and the case ended with the words it reads. */
const poloSettled: Case = {
  ...poloProposed,
  state: "resolved",
  money: {
    ...poloMoney,
    order: { ...poloOrder, share: { amount_xof: 0, state: "none", reasons: [] } },
    decision: "loss_to_shop",
    corrections: [poloApproved],
  },
  resolution: endedBy(poloApproved, "loss_to_shop"),
  can_ask_shop: false,
  history: [...steps(poloProposed), decidedStep("resolved", poloApproved)],
  updated_at: poloApproved["decided_at"],
  version: Number(poloProposed["version"]) + 1,
  server_time: poloApproved["decided_at"],
};
/** A photo beside the partner's written answer, attached with it. */
const [writtenAnswer] = attached["proofs"] as readonly [Case];
const twoProofs: Case = {
  ...attached,
  proofs: [
    writtenAnswer,
    {
      ...writtenAnswer,
      id: "upl_proof_2",
      content_type: "image/jpeg",
      url: "https://storage.example.invalid/object/sign/private/proofs/upl_proof_2?token=mock",
    },
  ],
  history: steps(attached).map((step) => (step["proofs"] === 1 ? { ...step, proofs: 2 } : step)),
};
/** The same proof as support reads it: that it's there, never the file (T14). */
const closed: Case = {
  ...attached,
  proofs: (attached["proofs"] as readonly Case[]).map((proof) => without(proof, "url", "url_expires_at")),
};

/** The same before it, and once it's attached. */
const toProve: Case = {
  ...attached,
  proofs: [],
  history: steps(attached).filter((step) => step["proofs"] === undefined),
  version: Number(attached["version"]) - 1,
};
const proofTicket = contractExample("createStudioProofUpload", "issued") as Case;
const proofUpload = (name: string) => contractExample("getStudioProofUpload", name) as Case;
const PROOF_ERRORS = {
  taken: { status: 409, body: error("VERSION_CONFLICT", "req_web_proof_changed") },
  gone: { status: 404, body: error("NOT_FOUND", "req_web_proof_file_gone", "proof_upload_ids") },
  notReady: { status: 409, body: error("MEDIA_NOT_READY", "req_web_proof_not_ready") },
} as const;

/** A case's line in the queue. */
const line = (c: Case, title?: string): Case => ({
  id: c["id"],
  reference: c["reference"],
  kind: c["kind"],
  state: c["state"],
  opened_by: c["opened_by"],
  ...(c["account"] === undefined ? {} : { account: c["account"] }),
  ...(title === undefined ? {} : { subject_title: title }),
  ...(c["shop"] === undefined ? {} : { branch: (c["shop"] as Case)["branch"] }),
  ...(c["money"] === undefined ? {} : { simulated: true }),
  ...(c["kind"] === "payment_problem" ? { problem: (c["money"] as Case)["problem"] } : {}),
  on_hold: false,
  ...(c["assignee"] === undefined ? {} : { assignee: c["assignee"] }),
  opened_at: c["opened_at"],
  updated_at: c["updated_at"],
});
const FAN = "Ventilateur sur pied Sahel 16 pouces";
const queue = {
  items: [
    line(attached),
    { ...line(promised, FAN), waits_for_shop: true, next_news_at: promised["next_news_at"] },
    line(payout),
    line(recovery, FAN),
  ],
  server_time: "2026-12-10T11:30:00Z",
};

export const CASE_MONEY_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // The queue: Debby's oil, Ben's fan, a shop's question, and money to get back.
  "web-money-cases": { ...list, body: queue },
  // The same, read before the day of the news promised to Ben.
  "web-money-cases-before": { ...list, body: { ...queue, server_time: "2026-12-08T09:00:00.000Z" } },
  // Ben's fan, taken; then the shop is asked.
  "web-money-case": { ...read, body: taken, inTurn: [taken, asked] },
  // The question waits, then the date promised to Ben shows.
  "web-money-case-asked": { ...read, body: asked, inTurn: [asked, promised] },
  "web-money-case-promised": { ...read, body: promised },
  "web-money-case-beside": { ...read, body: beside },
  "web-money-case-late": { ...read, body: late },
  // Reported again: it holds nothing, then the shop is asked.
  "web-money-case-again": { ...read, body: again, inTurn: [again, againAsked] },
  "web-money-case-again-appealed": { ...read, body: againAppealed },
  "web-money-asked-again": { ...toShop, status: 201, body: againAsked },
  // The shop has answered; then a message to it shows.
  "web-money-case-answered": { ...read, body: answered, inTurn: [answered, messaged] },
  // Read by somebody who works in its shop (FQ150).
  "web-money-case-yours": { ...read, body: { ...answered, your_part: "shop" } },
  // The same once it's decided, a payment taken back whose loss is to share, and one that ends by itself.
  "web-money-case-yours-decided": { ...read, body: { ...decided, your_part: "shop" } },
  "web-correct-case-yours": { ...read, body: { ...poloOpen, your_part: "buyer" } },
  "web-money-recovery-yours": { ...read, body: { ...recovery, your_part: "shop" } },
  "web-money-case-waiting": { ...read, body: waiting },
  "web-money-case-waiting-doubted": { ...read, body: waitingDoubted },
  "web-money-case-changed": { ...read, body: changed },
  "web-money-case-appealed": { ...read, body: appealed },
  "web-money-case-appealed-unasked": { ...read, body: unasked },
  "web-money-case-appealed-unanswered": { ...read, body: unanswered },
  "web-money-case-appeal-waiting": { ...read, body: appealWaiting },
  "web-money-case-shop-appealed": { ...read, body: shopAppealed },
  "web-money-case-decided": { ...read, body: decided },
  "web-money-case-contested": { ...read, body: contested },
  "web-money-case-owing": { ...read, body: owing },
  "web-money-part-back": { ...read, body: partBack },
  "web-money-case-refund": { ...read, body: attached },
  "web-money-case-two-proofs": { ...read, body: twoProofs },
  // Joining a proof: the case before it, where to put the file, its check, then the proof.
  "web-proof-case": { ...read, body: toProve },
  "web-proof-case-newer": { ...read, body: { ...toProve, version: Number(toProve["version"]) + 1 } },
  "web-proof-case-changed": {
    ...read,
    body: { ...toProve, version: Number(toProve["version"]) + 1 },
    inTurn: [toProve, { ...toProve, version: Number(toProve["version"]) + 1 }],
  },
  "web-proof-ticket": { ...proofDoor, status: 201, body: { ...proofTicket, upload_url: PROOF_PUT } },
  "web-proof-ticket-arrived": { ...proofDoor, status: 409, body: error("STATE_CONFLICT", "req_web_proof_arrived") },
  "web-proof-file": {
    ...proofRead,
    body: proofUpload("ready"),
    inTurn: [proofUpload("checking"), proofUpload("ready")],
  },
  "web-proof-file-ready": { ...proofRead, body: proofUpload("ready") },
  "web-proof-file-checking": { ...proofRead, body: proofUpload("checking") },
  "web-proof-file-refused": { ...proofRead, body: { ...proofUpload("refused"), rejection: "unreadable" } },
  "web-proof-attached": { ...toProofs, status: 201, body: attached },
  "web-proof-changed": { ...toProofs, ...PROOF_ERRORS.taken },
  "web-proof-not-ready": { ...toProofs, ...PROOF_ERRORS.notReady },
  "web-proof-file-gone": { ...toProofs, ...PROOF_ERRORS.gone },
  "web-money-recovery": { ...read, body: recovery },
  "web-money-recovered": { ...read, body: recovered },
  "web-money-taken-back": { ...read, body: polo },
  "web-money-taken-back-second": { ...read, body: secondTakenBack },
  "web-money-taken-back-covered": { ...read, body: covered },
  // Its line in the queue, while a correction waits for somebody else.
  "web-correct-cases": {
    ...list,
    body: {
      items: [{ ...line(poloProposed, "Polo en coton · taille M"), correction_waits: true }],
      server_time: poloProposed["server_time"],
    },
  },
  "web-correct-case": { ...read, body: poloOpen },
  "web-correct-case-soon": { ...read, body: poloSoon },
  "web-correct-case-part": { ...read, body: poloPart },
  "web-correct-case-rest-to-decide": { ...read, body: poloRestToDecide },
  "web-correct-case-part-lost": { ...read, body: poloPartLost },
  "web-correct-case-part-contested": { ...read, body: poloPartContested },
  "web-correct-second": { ...read, body: secondOpen },
  "web-correct-second-to-decide": { ...read, body: secondToDecide },
  "web-correct-second-settled": { ...read, body: secondSettled },
  "web-correct-rest-approved": { ...toDecision, status: 201, body: restLost },
  "web-correct-second-approved": { ...toDecision, status: 201, body: secondLost },
  "web-correct-case-waits": { ...read, body: poloWaits },
  "web-correct-case-own": { ...read, body: poloOwn },
  "web-correct-case-asked-again": { ...read, body: poloAskedAgain },
  "web-correct-case-part-asked-again": { ...read, body: poloPartAskedAgain },
  "web-correct-case-to-decide": { ...read, body: poloToDecide },
  "web-correct-case-settled": { ...read, body: poloSettled },
  "web-money-proof-closed": { ...read, body: closed },
  "web-money-payout": { ...read, body: payout },
  "web-money-sale": { ...read, body: sale },
  "web-money-restriction": { ...read, body: restriction },
  "web-money-asked": { ...toShop, status: 201, body: asked },
  "web-money-messaged": { ...toShop, status: 201, body: messaged },
  "web-money-ask-state": { ...toShop, status: 409, body: error("STATE_CONFLICT", "req_web_money_ask") },
  "web-money-ask-version": { ...toShop, status: 409, body: error("VERSION_CONFLICT", "req_web_money_ask_version") },
  "web-money-news": { ...news, status: 201, body: promised },
  // Deciding: the case read, what each end would move, then the decision.
  "web-decide-case": { ...read, body: answered },
  "web-decide-paid-case": { ...read, body: paidCase },
  "web-decide-paying-case": { ...read, body: payingCase },
  // Someone else decides between two reads.
  "web-decide-case-taken": { ...read, body: decided, inTurn: [answered, decided] },
  "web-decide-appeal-taken": { ...read, body: decided, inTurn: [appealed, decided] },
  // The buyer writes between two reads.
  "web-decide-case-added": { ...read, body: added, inTurn: [answered, added] },
  "web-decide-case-moved": { ...read, body: added },
  "web-decide": { ...preview, body: previewed(answered, "before_payout") },
  "web-decide-held": {
    ...preview,
    body: previewed(answered, "before_payout", {
      ends: (previewed(answered, "before_payout")["ends"] as readonly Case[]).map((end) =>
        end["decision"] === "supplied_as_agreed" ? { ...end, still_held_by: ["account_not_verified"] } : end,
      ),
    }),
  },
  // The shop is paid between two previews.
  "web-decide-moved": {
    ...preview,
    body: previewed(answered, "after_payout"),
    inTurn: [previewed(answered, "before_payout"), previewed(answered, "after_payout")],
  },
  "web-decide-paid": { ...preview, body: previewed(paidCase, "after_payout") },
  "web-decide-case-again": { ...read, body: again },
  "web-decide-again": { ...preview, body: previewed(again, "reported_again") },
  "web-decide-case-again-beside": { ...read, body: againBeside },
  "web-decide-again-beside": {
    ...preview,
    body: previewed(againBeside, "reported_again", {
      ends: (previewed(again, "reported_again")["ends"] as readonly Case[]).map((end) => ({
        ...end,
        still_held_by: ["dispute"],
      })),
    }),
  },
  "web-decide-again-appeal": { ...preview, body: previewed(againAppealed, "appeal_shop_not_asked") },
  "web-decide-paying": { ...preview, body: previewed(payingCase, "payout_on_its_way") },
  "web-decide-early": { ...preview, body: previewed(promised, "too_early") },
  "web-decide-appeal": { ...preview, body: previewed(appealed, "appeal") },
  "web-decide-appeal-early": { ...preview, body: previewed(appealed, "appeal_shop_not_asked") },
  "web-decide-closed": { ...preview, status: 409, body: error("STATE_CONFLICT", "req_web_decide_closed") },
  "web-decided-back": { ...decide, status: 201, body: decided },
  "web-decided-agreed": { ...decide, status: 201, body: agreed },
  "web-decided-owing": { ...decide, status: 201, body: owing },
  "web-decided-waiting": { ...decide, status: 201, body: waiting },
  "web-decided-stale": { ...decide, status: 409, body: error("PREVIEW_STALE", "req_web_decided_stale") },
  "web-decided-changed": { ...decide, status: 409, body: error("VERSION_CONFLICT", "req_web_decided_changed") },
  "web-decided-kept": { ...toAppeal, status: 201, body: kept },
  "web-shop-appeal-case": { ...read, body: shopAppealed, inTurn: [shopAppealed, contested] },
  "web-shop-appeal-answered": { ...toShopAppeal, status: 201, body: contested },
  // Someone else answered between the two reads.
  "web-shop-appeal-taken": { ...toShopAppeal, status: 409, body: error("STATE_CONFLICT", "req_web_shop_appeal") },
  "web-money-news-past": {
    ...news,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_money_news", "next_news_at"),
  },
};
