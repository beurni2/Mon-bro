// S07's two sides of a case about a payment (src/case-money.ts, src/cases.ts): the fields read from the
// contract's own cases and nothing more (T9, T14); every sum the API's (T38); what a case then allows (FQ71,
// FQ128); and words for every value the contract names, so that one it adds fails here.
import {
  PaymentProblem,
  StudioCaseKind,
  StudioCaseMoney,
  StudioCaseProduct,
  StudioCaseShop,
  StudioSupportEventKind,
} from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import { ENDS, PROBLEMS, reportsTheShop, saleSaid } from "./case-money.ts";
import {
  actionBody,
  allowedFor,
  appealChanged,
  decidedLater,
  endKey,
  CASE_ACTIONS,
  CASE_KINDS,
  EVENT_KINDS,
  eventWords,
  offers,
  pickCase,
  pickSummary,
  PRODUCT_ENDS,
  holdsTheShare,
  leftToSettle,
  readerOf,
  saysTheEnd,
  shopAnswer,
  simulatedCase,
  shows,
  type SupportCase,
  type Typed,
  waitingDecision,
  waitsForSomeone,
} from "./cases.ts";
import { contractExample as example } from "./contract-examples.ts";
import { SHARE_STATES, type Sale, type ShareState } from "./payments.ts";
import { PAYOUT_STATES, payoutWords } from "./payouts.ts";
import { t } from "./page-strings.ts";
import { caseKindWords } from "./support.ts";

type Case = Readonly<Record<string, unknown>>;
const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";
const READ = "2026-12-07T09:05:00Z";
const TYPED: Typed = { text: "", message: "", reason: "", outcome: null, question: true, look: null };

const asked = () => example("writeToStudioCaseShop", "asked") as Case;
const promised = () => example("promiseStudioCaseNews", "promised") as Case;
const owing = () => example("decideStudioCase", "shop_owes") as Case;
const attached = () => example("addStudioCaseProofs", "attached") as Case;
const contested = () => example("answerStudioShopAppeal", "answered") as Case;
const waiting = () => example("decideStudioCase", "waiting") as Case;
const agreed = () => example("decideStudioCase", "as_agreed") as Case;
const upheld = () => example("decideStudioCase", "appeal_upheld") as Case;
const picked = (value: unknown): SupportCase => {
  const c = pickCase(value);
  if (c === null) throw new Error("the example should be read");
  return c;
};
const without = (value: Case, ...names: readonly string[]): Case =>
  Object.fromEntries(Object.entries(value).filter(([name]) => !names.includes(name)));
const steps = (value: Case) => value["history"] as readonly Case[];

/** Money to get back, which the server opened: no account, no statement. */
const recovery = (): Case => ({
  ...without(owing(), "account", "statement", "resolution"),
  kind: "money_recovery",
  state: "in_review",
  opened_by: "studio",
  can_ask_shop: true,
});
/** Decided for the shop, then contested by the buyer before its payout. */
const buyerContests = (): Case => ({
  ...without(upheld(), "appeal"),
  state: "appealed",
  money: { ...(agreed()["money"] as Case) },
  resolution: agreed()["resolution"],
  appeal: without(upheld()["appeal"] as Case, "answer", "answered_at"),
  can_ask_shop: true,
  can_decide: true,
});
/** A shop's own question. */
const shopQuestion = (): Case => ({
  ...without(asked(), "account", "money", "can_decide"),
  kind: "shop_sale",
  can_ask_shop: true,
  opened_by: "shop",
  state: "open",
});

/** The last day to collect has passed, and nobody came (FQ135): the server's, with the shop's side, and nothing its
 * buyer wrote. */
const uncollected = (): Case => {
  const base = without(asked(), "statement");
  const money = without(base["money"] as Case, "problem");
  return {
    ...base,
    kind: "purchase_not_collected",
    state: "in_review",
    opened_by: "studio",
    money: { ...money, order: without(money["order"] as Case, "collected_at") },
    can_ask_shop: false,
    can_decide: true,
  };
};
/** The same, its shop having answered what it was asked. */
const answeredOne = (): Case => {
  const shop = uncollected()["shop"] as Case;
  const question = { ...(shop["question"] as Case), waits: false, late: false, answered_at: "2026-12-06T08:00:00Z" };
  return { ...uncollected(), can_ask_shop: true, shop: { ...shop, question } };
};
const SAID = { reason: "Le dernier est cassé.", said_by: "Issa", said_at: "2026-12-07T08:00:00Z" };
/** Its shop said that it can't supply it (FQ140). */
const unsupplied = (): Case => ({
  ...without(uncollected(), "shop", "can_ask_shop", "can_decide"),
  kind: "purchase_not_supplied",
  not_supplied: SAID,
});
/** How each ends: nothing is written to its buyer. */
const ended = (value: Case, more: Case): Case => ({
  ...without(value, "can_ask_shop", "can_decide"),
  state: "resolved",
  resolution: {
    outcome: "closed",
    reason: "Vu avec la boutique.",
    by: { user_id: "usr_founder" },
    decided_at: "2026-12-07T09:10:00Z",
    ...more,
  },
});

const valuesOf = (schema: unknown): readonly string[] => (schema as { readonly enum: readonly string[] }).enum;

describe("the contract's values", () => {
  it("are all read, and each has its words", () => {
    // A Plan d'offre's two are known before the contract has them (FQ135, FQ140).
    const kinds = new Set([...valuesOf(StudioCaseKind), "purchase_not_collected", "purchase_not_supplied"]);
    expect([...CASE_KINDS].sort()).toEqual([...kinds].sort());
    expect([...EVENT_KINDS].sort()).toEqual([...valuesOf(StudioSupportEventKind)].sort());
    expect([...PROBLEMS].sort()).toEqual([...valuesOf(PaymentProblem)].sort());
    expect([...ENDS].sort()).toEqual([...valuesOf(StudioCaseMoney.properties.decision)].sort());
    expect([...PRODUCT_ENDS].sort()).toEqual([...valuesOf(StudioCaseProduct)].sort());
    expect([...PAYOUT_STATES].sort()).toEqual([...valuesOf(StudioCaseShop.properties.payout.properties.state)].sort());
    for (const words of [
      ...CASE_KINDS.map(caseKindWords),
      ...EVENT_KINDS.map(eventWords),
      ...PROBLEMS.map((problem) => t(`cases.problem.${problem}`)),
      ...PAYOUT_STATES.map((state) => payoutWords(state)),
      ...ENDS.map((end) => t(`cases.end.${end}`)),
      ...PRODUCT_ENDS.map((end) => t(`cases.handed.${end}`)),
    ]) {
      expect(words).toMatch(/\p{L}/u);
      expect(words).not.toMatch(/^(cases|support)\./u);
    }
  });
});

describe("a case about a payment", () => {
  it("reads whether it holds the sale's money, or null when the API doesn't say (FQ145)", () => {
    const again = example("updateStudioSupportCase", "taken_again") as Case;
    const holds = (value: Case) => picked(value).money?.holdsShare;
    expect([holds(asked()), holds(waiting()), holds(again), holds(agreed())]).toEqual([true, true, false, null]);
    expect(pickCase({ ...again, money: { ...(again["money"] as Case), holds_share: "non" } })).toBeNull();
  });

  it("reads its money, each sum the API's, and the shop's side", () => {
    const c = picked(asked());
    expect(c.money).toMatchObject({
      paymentReference: "Q6XC-3FHT",
      paymentState: "confirmed",
      simulated: true,
      problem: "defective",
      receivedXof: 15_000,
      takenBackXof: null,
      backXof: 5_000,
      owedXof: 0,
      // The one it has is confirmed.
      open: [],
      atCounterXof: null,
      decisionWaits: false,
      debt: null,
    });
    expect(c.money?.sale).toMatchObject({ finalXof: 10_000, share: { amountXof: 10_000, state: "held" } });
    expect(c.shop).toMatchObject({ place: { shop: "Boutique A", zone: "Gounghin" }, photos: [], appeal: null });
    expect(c.shop?.question).toMatchObject({ waits: true, late: false, answeredAt: null });
    expect(c).toMatchObject({ canAskShop: false, canDecide: true });
    expect(c.nextNewsAt).toBeNull();
    expect(picked(promised()).nextNewsAt).toBe("2026-12-09T16:00:00Z");
  });

  it("reads what the shop owes, a proof, an appeal, and what each side was told", () => {
    expect(picked(owing()).money).toMatchObject({
      open: [{ state: "due", awaitingRecovery: true }],
      owedXof: 10_000,
      debt: { owedXof: 10_000, leftXof: 10_000, returnedAt: null, caseId: "cas_recovery_ventilateur" },
    });
    expect(picked(attached()).proofs).toEqual([
      {
        id: "upl_proof_1",
        file: {
          id: "upl_proof_1",
          url: "https://storage.example.invalid/object/sign/private/proofs/upl_proof_1?token=mock",
          expiresAt: "2026-12-05T12:00:00Z",
        },
        pdf: true,
        addedAt: "2026-12-05T11:00:00Z",
        by: "",
      },
    ]);
    const c = picked(contested());
    expect(c.shop?.appeal?.answeredAt).not.toBeNull();
    expect(c.resolution?.shopMessage).not.toBe(c.resolution?.message);
    expect(c.resolution?.decision).toBe("given_back");
    expect(c.resolution?.product).toBe("returned");
  });

  it("reads a decision that waits for a payout, one changed after an appeal, and a payment taken back", () => {
    const c = picked(waiting());
    expect(c).toMatchObject({ state: "in_review", resolution: null, canDecide: false });
    expect(c.money).toMatchObject({ decisionWaits: true, open: [], debt: null });
    expect(c.history.at(-1)?.kind).toBe("decision_recorded");
    expect(waitingDecision(c)).toBe("given_back");
    expect(appealChanged(picked(upheld()))).toBe(true);
    const money = asked()["money"] as Case;
    expect(
      picked({ ...asked(), money: { ...money, payment_state: "reversed", taken_back_xof: 15_000 } }).money,
    ).toMatchObject({ paymentState: "reversed", takenBackXof: 15_000 });
  });

  it("says that an appeal changed the decision only when it was made again after it (FQ72, FQ128)", () => {
    const value = upheld();
    const resolution = value["resolution"] as Case;
    // Refused with the first decision's own words: they're the same, and nothing changed.
    const before = (agreed()["resolution"] as Case)["decided_at"];
    expect(appealChanged(picked({ ...value, resolution: { ...resolution, decided_at: before } }))).toBe(false);
    expect(appealChanged(picked(buyerContests()))).toBe(false);
    expect(appealChanged(picked(agreed()))).toBe(false);
  });

  it("names a case's own decision, never another's of the same payment", () => {
    expect(picked(owing()).resolution?.decision).toBe("given_back");
    expect(picked(agreed()).resolution?.decision).toBe("supplied_as_agreed");
    // A later case of the same payment was decided otherwise: this one keeps its own end.
    const money = { ...(agreed()["money"] as Case), decision: "given_back" };
    expect(picked({ ...agreed(), money }).resolution?.decision).toBe("supplied_as_agreed");
    const none = without(agreed()["resolution"] as Case, "decision");
    expect(picked({ ...agreed(), resolution: none }).resolution?.decision).toBeNull();
    expect(pickCase({ ...agreed(), resolution: { ...none, decision: "kept" } })).toBeNull();
  });

  it("says that a decision waits only in the case it was made in, which keeps the state it had (ADR-077)", () => {
    const money = owing()["money"] as Case;
    const other = { ...money, problem: "refund_missing", decision_waiting: "given_back" };
    expect(waitingDecision(picked({ ...owing(), state: "in_review", money: other }))).toBeNull();
    const later = { ...(agreed()["money"] as Case), decision_waiting: "given_back" };
    expect(waitingDecision(picked({ ...agreed(), money: later }))).toBeNull();
  });

  it("says that a shop's own case is simulated, by the shop's side (T44)", () => {
    const own = shopQuestion();
    expect(simulatedCase(picked(own))).toBe(true);
    expect(simulatedCase(picked({ ...own, shop: { ...(own["shop"] as Case), simulated: false } }))).toBe(false);
  });

  it("shows the answer to the last question, never an older one's or a later word", () => {
    const c = picked(owing());
    if (c.shop === null || c.shop.question === null) throw new Error("the case should hold a question");
    const answer = shopAnswer(c.shop, c.history);
    expect(answer?.at).toBe(c.shop.question.answeredAt);
    const later = {
      kind: "shop_answered",
      text: "Merci.",
      photos: null,
      proofs: null,
      nextNewsAt: null,
      by: null,
    } as const;
    expect(shopAnswer(c.shop, [...c.history, { ...later, at: "2026-12-10T09:00:00Z" }])).toBe(answer);
    const again = { ...c.shop, question: { ...c.shop.question, answeredAt: "2026-12-10T09:00:00Z" } };
    // Answered with photos alone: its step has no text, and the older answer's words aren't its own.
    expect(shopAnswer(again, [...c.history, { ...later, text: null, at: "2026-12-10T09:00:00Z" }])?.text).toBeNull();
    expect(shopAnswer({ ...again, question: { ...again.question, answeredAt: null } }, c.history)).toBeNull();
  });

  it("reads for support that a proof is there, without its file (T14)", () => {
    const [proof] = attached()["proofs"] as readonly Case[];
    const forSupport = without(proof ?? {}, "url", "url_expires_at");
    expect(picked({ ...attached(), proofs: [forSupport] }).proofs).toMatchObject([{ id: "upl_proof_1", file: null }]);
    // Half a link isn't one.
    expect(pickCase({ ...attached(), proofs: [without(proof ?? {}, "url_expires_at")] })).toBeNull();
  });

  it("reads the sale a shop asks about, as it sold it", () => {
    const sale = (example("createBranchCase", "sale") as Case)["sale"] as Case;
    const c = picked({ ...shopQuestion(), shop: { ...(asked()["shop"] as Case), sale } });
    expect(c.shop?.sale).toEqual({
      reference: sale["reference"],
      product: sale["product_title"],
      finalXof: sale["final_price_xof"] ?? null,
      shareXof: sale["share_xof"] ?? null,
      atCounterXof: sale["at_counter_xof"] ?? null,
      collectedAt: sale["collected_at"] ?? null,
    });
  });

  it("is read whole or not at all", () => {
    const value = asked();
    const money = value["money"] as Case;
    const shop = value["shop"] as Case;
    for (const broken of [
      { ...value, money: { ...money, received_xof: 1.5 } },
      { ...value, money: { ...money, problem: "stolen" } },
      { ...value, money: { ...money, refunds: undefined } },
      { ...value, money: { ...money, decision_waiting: "supplied_as_agreed" } },
      { ...value, can_decide: "oui" },
      { ...value, evidence: [{ id: "p" }] },
      { ...value, money: { ...money, debt: { reference: "R6YB-2KVN" } } },
      { ...value, shop: { ...shop, reference: undefined } },
      { ...value, shop: { ...shop, evidence: [{ id: "p", url: "http://x.invalid/", url_expires_at: READ }] } },
      { ...value, proofs: [{ id: "p" }] },
      { ...value, next_news_at: "bientôt" },
      // Only the server opens a case without a word, and only a buyer's case has an account.
      without(value, "statement"),
      without(value, "account"),
    ]) {
      expect(pickCase(broken)).toBeNull();
    }
    // As many photos as a buyer adds, one message after another.
    const photo = { id: "p", url: "https://storage.example.invalid/x", url_expires_at: READ };
    expect(picked({ ...value, evidence: Array.from({ length: 45 }, () => photo) }).evidence).toHaveLength(45);
    expect(picked(recovery())).toMatchObject({ account: null, statement: null });
    expect(picked(shopQuestion())).toMatchObject({ account: null, money: null });
  });

  it("keeps nothing it doesn't show (T9): neither the partner's reference, nor an id, nor a planted field", () => {
    const value = asked();
    const money = value["money"] as Case;
    const shop = value["shop"] as Case;
    const text = JSON.stringify(
      picked({
        ...value,
        planted: SENTINEL,
        money: { ...money, partner_reference: SENTINEL, buyer: SENTINEL },
        shop: { ...shop, phone: SENTINEL, question: { ...(shop["question"] as Case), by: SENTINEL } },
        proofs: [
          {
            id: "upl_1",
            content_type: "image/jpeg",
            url: "https://storage.example.invalid/x",
            url_expires_at: READ,
            added_at: READ,
            by: { user_id: SENTINEL, display_name: "Ben" },
            note: SENTINEL,
          },
        ],
      }),
    );
    expect(text).not.toContain(SENTINEL);
    expect(text).not.toMatch(/br_|zone_|var_|ord_/u);
  });
});

describe("a sale while nobody knows whether its shop was paid", () => {
  it("isn't said to be paid, and says anything else as it is (T34)", () => {
    const { sale } = picked(waiting()).money ?? {};
    if (sale === undefined || sale === null) throw new Error("the case should have a sale");
    const at = (state: ShareState): Sale => ({ ...sale, share: { ...sale.share, state } });
    expect(saleSaid(at("paid"), true)).toEqual(at("in_payout"));
    expect(saleSaid(at("paid"), false)).toEqual(at("paid"));
    for (const state of SHARE_STATES.filter((one) => one !== "paid")) {
      expect(saleSaid(at(state), true)).toEqual(at(state));
    }
    expect(saleSaid(null, true)).toBeNull();
  });
});

describe("the queue's line", () => {
  it("names the shop of a case without a buyer, a question that waits and a date promised", () => {
    const base = {
      id: "cas_1",
      reference: "D4VS-7NKE",
      kind: "payment_problem",
      state: "in_review",
      on_hold: false,
      opened_at: READ,
      updated_at: READ,
      branch: (asked()["shop"] as Case)["branch"],
      simulated: true,
    };
    expect(pickSummary({ ...base, opened_by: "shop", kind: "shop_payout" })).toMatchObject({
      account: null,
      place: { shop: "Boutique A", zone: "Gounghin" },
      simulated: true,
      waitsForShop: false,
      correctionWaits: false,
      nextNewsAt: null,
    });
    const account = asked()["account"];
    expect(
      pickSummary({ ...base, opened_by: "buyer", account, waits_for_shop: true, next_news_at: READ }),
    ).toMatchObject({ waitsForShop: true, nextNewsAt: READ });
    expect(pickSummary({ ...base, opened_by: "studio", correction_waits: true })).toMatchObject({
      waitsForShop: false,
      correctionWaits: true,
    });
    expect(pickSummary({ ...base, opened_by: "buyer" })).toBeNull();
  });
});

describe("what a case about a payment allows", () => {
  it("writes to its shop while the API says so, never while a question waits", () => {
    const c = picked(asked());
    expect(allowedFor(c, ["support"])).toMatchObject({ shop: false, news: true, message: true });
    const open = { ...c, canAskShop: true };
    expect(allowedFor(open, ["finance"]).shop).toBe(true);
    expect(allowedFor({ ...open, state: "resolved" }, ["admin"])).toMatchObject({ shop: false, news: false });
    // A refund that never came has no shop's side.
    expect(allowedFor(picked(attached()), ["admin"])).toMatchObject({ shop: false, news: true });
  });

  it("is resolved for its buyer while its shop alone contests, and open to the buyer who does", () => {
    const side = contested()["shop"] as Case;
    const shop = picked({
      ...contested(),
      state: "appealed",
      shop: { ...side, appeal: without(side["appeal"] as Case, "answer", "answered_at") },
      can_ask_shop: true,
    });
    expect(allowedFor(shop, ["admin"])).toMatchObject({ take: true, message: false, news: false, answerAppeal: false });
    expect(allowedFor(shop, ["admin"])).toMatchObject({ shop: true, answerShop: true, decide: false });
    expect(CASE_ACTIONS.filter((action) => offers(allowedFor(shop, ["admin"]), action))).toEqual([
      "take",
      "note",
      "shop",
      "answer_shop",
    ]);
    // Answering a shop is an administrator's too (FQ71): support reads whose it is.
    expect(allowedFor(shop, ["support"])).toMatchObject({ answerShop: false, forAdmin: "shopAnswer" });
    const buyer = picked(buyerContests());
    // Answering alone would keep « Remis comme convenu » and let the shop's money go: a decision, on its own page.
    expect(allowedFor(buyer, ["admin"])).toMatchObject({ message: true, news: true, answerAppeal: false });
    expect(allowedFor(buyer, ["admin"])).toMatchObject({ decide: true, answerShop: false, resolve: [] });
    // Given back after all, but not applied yet: the appeal has its answer.
    const money = buyer.money;
    if (money === null) throw new Error("the case should hold money");
    expect(allowedFor({ ...buyer, canDecide: false }, ["admin"]).answerAppeal).toBe(true);
    const recorded = { ...buyer, canDecide: false, money: { ...money, decisionWaits: true } };
    expect(allowedFor(recorded, ["admin"])).toMatchObject({ answerAppeal: false, decide: false });
    expect(allowedFor(recorded, ["support"]).forAdmin).toBeNull();
  });

  it("says whether it waits for somebody, for whoever has a part in it (FQ150)", () => {
    const yours = (value: Case) => {
      const c = picked({ ...value, your_part: "shop" });
      return [waitsForSomeone(c), allowedFor(c, ["admin"]).endsAlone];
    };
    for (const value of [asked(), buyerContests(), shopQuestion(), uncollected()])
      expect(yours(value)).toEqual([true, null]);
    // Decided, or decided once a payout has its answer.
    for (const value of [owing(), waiting()]) expect(yours(value)).toEqual([false, null]);
    // Money to get back ends by itself, and waits for somebody only while who bears it is to settle.
    expect(yours(recovery())).toEqual([false, "money"]);
    const proposed = example("proposeStudioCaseCorrection", "proposed") as Case;
    expect(yours(proposed)).toEqual([true, null]);
    const money = { ...(proposed["money"] as Case), correction_options: [], corrections: [] };
    expect(yours({ ...proposed, money })).toEqual([false, "money"]);
  });

  it("offers nothing to whoever has a part in it, not even to take it (FQ150)", () => {
    for (const part of ["buyer", "shop"] as const) {
      for (const value of [asked(), contested(), shopQuestion()]) {
        const yours = picked({ ...value, your_part: part });
        expect(yours.yourPart).toBe(part);
        for (const roles of [["admin"], ["finance"], ["support"], null] as const) {
          const allowed = allowedFor(yours, roles);
          expect(CASE_ACTIONS.filter((action) => offers(allowed, action))).toEqual([]);
          expect(allowed).toMatchObject({ decide: false, shopQuestion: false, forAdmin: null });
        }
      }
    }
    expect(picked(asked()).yourPart).toBeNull();
    expect(pickCase({ ...asked(), your_part: "both" })).toBeNull();
  });

  it("isn't closed while the shop's money waits for a decision (FQ128), whoever reads it", () => {
    const c = picked(asked());
    const held = c.money;
    if (held === null) throw new Error("the case should hold money");
    expect(reportsTheShop(held)).toBe(true);
    expect(allowedFor(c, ["admin"])).toMatchObject({ decide: true, resolve: [], forAdmin: null });
    expect(allowedFor(c, null)).toMatchObject({ decide: true, resolve: [] });
    expect(allowedFor(c, ["support"])).toMatchObject({ decide: false, resolve: [], forAdmin: "decision" });
    for (const problem of ["not_confirmed", "refund_missing", "other"] as const) {
      expect(reportsTheShop({ ...held, problem })).toBe(false);
    }
    expect(reportsTheShop(null)).toBe(false);
    // Decided and waiting for a payout, or holding no money: still never simply closed. Its shop may be written to,
    // but asked nothing: the decision may apply before its two days end.
    expect(allowedFor({ ...picked(waiting()), canAskShop: true }, ["admin"])).toMatchObject({
      decide: false,
      resolve: [],
      shop: true,
      shopQuestion: false,
    });
    expect(allowedFor({ ...c, canAskShop: true }, ["admin"])).toMatchObject({ shop: true, shopQuestion: true });
    // The others end as any case does, but money to get back, which ends by itself.
    expect(allowedFor(picked(attached()), ["admin"])).toMatchObject({ decide: false, resolve: ["closed"] });
    expect(allowedFor(picked(shopQuestion()), ["admin"])).toMatchObject({ decide: false, resolve: ["closed"] });
    for (const role of ["admin", "support"] as const) {
      expect(allowedFor(picked(recovery()), [role])).toMatchObject({
        decide: false,
        resolve: [],
        endsAlone: "money",
        forAdmin: null,
      });
    }
  });

  it("says what's left of a payment taken back, when it may be decided, and who bore what (FQ127)", () => {
    const proposed = example("proposeStudioCaseCorrection", "proposed") as Case;
    const held = without(proposed["money"] as Case, "correction_options", "corrections");
    const read = (money: Case, over: Case = {}) => picked({ ...proposed, ...over, money: { ...held, ...money } });
    const [correction] = (proposed["money"] as Case)["corrections"] as readonly [Case];
    const whole = correction["effect"] as Case;
    const option = (xof: number) => ({
      kind: "loss",
      effect: { ...whole, amount_xof: xof, shop_loses_xof: 0, lost_xof: xof },
      needs_proof: false,
    });
    const took = (proposed["money"] as Case)["taken_back_xof"] as number;
    // All of it is what the page says already; a part is said beside it, the server's own sum (T38).
    expect(leftToSettle(read({ correction_options: [option(took)] }))).toBeNull();
    expect(leftToSettle(read({ correction_options: [option(took - 1)] }))).toBe(took - 1);
    const waiting = { ...correction, effect: { ...whole, amount_xof: took - 2 } };
    expect(leftToSettle(read({ correction_options: [], corrections: [waiting] }))).toBe(took - 2);
    // Nobody may decide the rest now: what the last one approved left is still said, and none once it left nothing.
    const bore = {
      ...(example("decideStudioCorrection", "case_approved") as Case),
      effect: { ...whole, left_xof: 500 },
    };
    const rest = { ...bore, id: "cor_reste", kind: "loss", effect: { ...whole, left_xof: 0 } };
    const refused = { ...rest, state: "refused" };
    expect(leftToSettle(read({ correction_options: [], corrections: [refused, bore] }))).toBe(500);
    expect(leftToSettle(read({ correction_options: [], corrections: [rest, bore] }))).toBeNull();
    // Nor once it ended, by itself too, when no resolution says so.
    const ended = { history: [{ kind: "resolved", at: READ }] };
    expect(
      leftToSettle(read({ correction_options: [], corrections: [bore] }, { ...ended, state: "resolved" })),
    ).toBeNull();
    // What support reads has neither (T9).
    expect(leftToSettle(read({}))).toBeNull();

    const nothing = { correction_options: [], corrections: [] };
    expect(decidedLater(read(nothing))).toBe(true);
    expect(decidedLater(read({}))).toBe(false);
    expect(decidedLater(read({ ...nothing, correction_options: [option(took)] }))).toBe(false);
    expect(decidedLater(read({ ...nothing, corrections: [correction] }))).toBe(false);
    const wait = { kind: "payout", id: "pyo_1", reference: "F2KV-8TNB" };
    expect(decidedLater(read({ ...nothing, options_wait_for: wait }))).toBe(false);
    // Its shop contests a part of it, or what ended it.
    expect(decidedLater(read(nothing, { state: "appealed" }))).toBe(true);
    for (const state of ["resolved", "appealed"]) {
      expect(decidedLater(read(nothing, { ...ended, state })), state).toBe(false);
    }

    // The decision says that its shop bore only a part; a value that isn't one leaves the case unread.
    const { resolution } = agreed();
    const decided = (over: Case) => read({}, { resolution: { ...(resolution as Case), ...over } }).resolution;
    expect(decided({ decision: "loss_to_shop", rest_lost: true })?.restLost).toBe(true);
    expect(decided({ decision: "loss_to_shop" })?.restLost).toBe(false);
    expect(() => decided({ decision: "loss_to_shop", rest_lost: "true" })).toThrow();
  });

  it("writes to a buyer who has one only, and says who reads the decision", () => {
    expect(readerOf(picked(asked()))).toBe("buyer");
    expect(readerOf(picked(shopQuestion()))).toBe("shop");
    expect(readerOf(picked(recovery()))).toBe("shop");
    for (const c of [picked(shopQuestion()), picked(recovery())]) {
      expect(allowedFor(c, ["admin"])).toMatchObject({ message: false, news: false });
    }
  });
});

describe("a Plan d'offre's purchase (FQ135, FQ140)", () => {
  it("reads why its shop can't supply it, in the shop's words, and whoever said it", () => {
    expect(picked(unsupplied()).notSupplied).toEqual({ reason: SAID.reason, by: "Issa", at: SAID.said_at });
    const unnamed = { ...unsupplied(), not_supplied: without(SAID, "said_by") };
    expect(picked(unnamed).notSupplied).toMatchObject({ by: null });
    expect(picked(uncollected()).notSupplied).toBeNull();
    for (const not_supplied of [
      null,
      {},
      without(SAID, "reason"),
      { ...SAID, said_at: "hier" },
      { ...SAID, said_by: 3 },
    ]) {
      expect(pickCase({ ...unsupplied(), not_supplied })).toBeNull();
    }
    const planted = { ...unsupplied(), not_supplied: { ...SAID, member_id: SENTINEL } };
    expect(JSON.stringify(picked(planted))).not.toContain(SENTINEL);
  });

  it("names its account and its money, and nobody reads it but its shop, when it has a side of it (T9)", () => {
    const [one, other] = [picked(uncollected()), picked(unsupplied())];
    for (const c of [one, other]) {
      expect(c.statement).toBeNull();
      expect(c.account).not.toBeNull();
      expect(c.money).not.toBeNull();
      expect(saysTheEnd(c)).toBe(false);
    }
    expect([readerOf(one), readerOf(other)]).toEqual(["shop", "team"]);
  });

  it("closes one its shop can't supply, with the internal reason alone", () => {
    const c = picked(unsupplied());
    expect(allowedFor(c, ["admin"])).toMatchObject({
      resolve: ["closed"],
      decide: false,
      message: false,
      shop: false,
      news: false,
      endsAlone: null,
    });
    expect(allowedFor(c, ["finance"])).toMatchObject({ resolve: [], forAdmin: "decision" });
    const typed = { ...TYPED, message: null, outcome: "closed", reason: " Vu avec la boutique. " } as const;
    const body = { action: "resolve", outcome: "closed", reason: "Vu avec la boutique." } as const;
    const value = { operation: "resolveStudioSupportCase", body } as const;
    expect(actionBody("resolve", typed, 500, READ)).toEqual({ ok: true, value });
    expect(actionBody("resolve", { ...typed, reason: " ", outcome: null }, 500, READ)).toEqual({
      ok: false,
      missing: ["outcome", "reason"],
    });
    // Its other words are still asked for: an appeal's answer is read by someone.
    expect(actionBody("answer_shop", typed, 500, READ)).toEqual({ ok: false, missing: ["message"] });
    // Read again, the case shows it by its reason: another's isn't the operator's own.
    const closed = picked(ended(unsupplied(), {}));
    expect(shows(closed, value, READ)).toBe(true);
    expect(shows(closed, { ...value, body: { ...body, reason: "Un autre motif." } }, READ)).toBe(false);
    expect(shows(closed, { ...value, body: { ...body, message: "Clos." } }, READ)).toBe(false);
  });

  it("decides one nobody collected on its own page, and never closes it by hand", () => {
    const c = picked(answeredOne());
    expect(allowedFor(c, ["admin"])).toMatchObject({
      resolve: [],
      decide: true,
      decideAfter: null,
      message: false,
      endsAlone: "purchase",
    });
    expect(allowedFor(c, ["support"])).toMatchObject({ decide: false, forAdmin: "decision", endsAlone: "purchase" });
    expect(holdsTheShare(c)).toBe(true);
    // Its buyer's own case comes first, or it was handed over: nobody has anything to decide here.
    const waits = picked({ ...uncollected(), can_decide: false });
    expect(allowedFor(waits, ["admin"])).toMatchObject({ resolve: [], decide: false, endsAlone: "purchase_over" });
    expect(allowedFor(waits, ["support"])).toMatchObject({ forAdmin: null, endsAlone: "purchase_over" });
    // What keeps the shop's money then is that other case.
    expect(holdsTheShare(waits)).toBe(false);
    // While a decision waits for a payout, that's said instead.
    const money = { ...(uncollected()["money"] as Case), decision_waiting: "given_back" };
    const waiting = picked({ ...uncollected(), can_decide: false, money });
    expect([waitingDecision(waiting), allowedFor(waiting, ["admin"]).endsAlone]).toEqual(["given_back", null]);
    expect(holdsTheShare(waiting)).toBe(true);
    // Once over, nothing is said to be coming.
    const over = picked(without({ ...uncollected(), state: "resolved" }, "can_ask_shop", "can_decide"));
    expect(over.resolution).toBeNull();
    expect(allowedFor(over, ["admin"])).toMatchObject({ resolve: [], decide: false, endsAlone: null });
  });

  it("offers no decision about one nobody collected before its shop was asked, and answered or let its days pass", () => {
    const shop = uncollected()["shop"] as Case;
    const unasked = picked({ ...uncollected(), can_ask_shop: true, shop: without(shop, "question") });
    for (const role of ["admin", "support"] as const) {
      expect(allowedFor(unasked, [role]), role).toMatchObject({
        shop: true,
        shopQuestion: true,
        decide: false,
        decideAfter: "question",
        forAdmin: null,
      });
    }
    // Asked, and within its two days: the answer is waited for.
    expect(allowedFor(picked(uncollected()), ["admin"])).toMatchObject({ decide: false, decideAfter: "answer" });
    const question = { ...(shop["question"] as Case), late: true };
    const late = picked({ ...uncollected(), shop: { ...shop, question } });
    expect(allowedFor(late, ["admin"])).toMatchObject({ decide: true, decideAfter: null });
    // Its buyer's own report is decided whatever its shop said: other decisions can be right without it.
    const report = picked({ ...asked(), can_decide: true, shop: without(shop, "question") });
    expect(allowedFor(report, ["admin"])).toMatchObject({ decide: true, decideAfter: null });
  });

  it("says that its money goes back, never that it was supplied otherwise than agreed", () => {
    const c = picked(ended(uncollected(), { decision: "given_back", shop_message: "Nous rendons son argent." }));
    expect(c.resolution).toMatchObject({
      decision: "given_back",
      message: null,
      shopMessage: "Nous rendons son argent.",
    });
    expect(t(endKey(c.kind, "given_back"))).toBe("Rendre l’argent à l’acheteur");
    expect(t(endKey("payment_problem", "given_back"))).toBe("Pas fourni comme convenu");
    for (const end of [...ENDS, "shared"] as const) expect(t(endKey("payment_problem", end))).not.toBe("");
    // Its shop may contest it, as any other decision about its money.
    const appeal = { statement: "Il est passé ce matin.", sent_at: "2026-12-07T09:20:00Z" };
    const contests = picked({
      ...ended(uncollected(), {}),
      state: "appealed",
      shop: { ...(uncollected()["shop"] as Case), appeal },
    });
    expect(allowedFor(contests, ["admin"])).toMatchObject({ answerShop: true, answerAppeal: false });
  });

  it("lets no other case end without the words its reader is owed", () => {
    const resolution = without(agreed()["resolution"] as Case, "message");
    expect(pickCase(agreed())).not.toBeNull();
    expect(pickCase({ ...agreed(), resolution })).toBeNull();
    expect(pickCase({ ...ended(unsupplied(), { message: 3 }) })).toBeNull();
  });
});

describe("the two steps a payment's case adds", () => {
  it("writes to the shop what was typed, as a question or not", () => {
    expect(actionBody("shop", { ...TYPED, text: "  Avez-vous le bon ?  " }, 500, READ)).toEqual({
      ok: true,
      value: { operation: "writeToStudioCaseShop", body: { text: "Avez-vous le bon ?", question: true } },
    });
    expect(actionBody("shop", { ...TYPED, text: "Merci.", question: false }, 500, READ)).toMatchObject({
      value: { body: { question: false } },
    });
    expect(actionBody("shop", TYPED, 500, READ)).toEqual({ ok: false, missing: ["text"] });
  });

  it("counts the date for news from the page's read, by the API's clock (T1)", () => {
    expect(actionBody("news", { ...TYPED, look: "two_days" }, 500, READ)).toEqual({
      ok: true,
      value: { operation: "promiseStudioCaseNews", body: { next_news_at: "2026-12-09T09:00:00.000Z" } },
    });
    expect(actionBody("news", TYPED, 500, READ)).toEqual({ ok: false, missing: ["look"] });
  });

  it("knows its own step again in the case, by its kind, its words or its date, and its time", () => {
    const text = String(steps(asked()).find((step) => step["kind"] === "shop_asked")?.["text"]);
    const sent = (question: boolean) => ({ operation: "writeToStudioCaseShop", body: { text, question } }) as const;
    const before = "2026-12-07T08:50:00Z";
    expect(shows(picked(asked()), sent(true), before)).toBe(true);
    expect(shows(picked(asked()), sent(false), before)).toBe(false);
    expect(shows(picked(asked()), sent(true), "2026-12-07T09:01:00Z")).toBe(false);
    const news = (at: string) => ({ operation: "promiseStudioCaseNews", body: { next_news_at: at } }) as const;
    expect(shows(picked(promised()), news("2026-12-09T16:00:00.000Z"), before)).toBe(true);
    expect(shows(picked(promised()), news("2026-12-10T16:00:00.000Z"), before)).toBe(false);
  });
});
