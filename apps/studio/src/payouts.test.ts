// S11's payouts (src/payouts.ts): the fields the lists, one payout, a sending and the sales not payable yet pick from
// the contract's own examples, nothing else (T9); an answer Studio can't read whole is refused, never half shown;
// every state, trouble, refusal and reason the contract names has its words, so one it adds fails here first;
// "Réglé" with the partner's confirmation alone (T34); no sum worked out (T38); the four lists, whose queries leave
// no payout out; and an account said by its network and its last two digits (T13).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { STRINGS as strings, t } from "./page-strings.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";
import { EVENT_KINDS, HOLD_REASONS, type Step } from "./payments.ts";
import {
  accountLines,
  headWords,
  HELD_STATES,
  heldHref,
  heldOf,
  heldQuery,
  HOLDERS,
  holdWords,
  LEFT_OUT,
  listOf,
  listValue,
  PAYOUT_LISTS,
  PAYOUT_REFUSALS,
  PAYOUT_STATES,
  PAYOUT_TROUBLES,
  payoutHref,
  payoutsHref,
  payoutsQuery,
  payoutStepWords,
  payoutWords,
  pickAskedPayout,
  pickHeldPage,
  pickPayout,
  pickPayoutPage,
  pickSending,
  pickSendingPreview,
  refusalInDoubt,
  refusedOften,
  sendingHref,
  standsAs,
  totalWords,
  type Hold,
} from "./payouts.ts";

const NBSP = "\u00a0";
const NNBSP = "\u202f";
type Body = Readonly<Record<string, unknown>>;
const example = (operation: string, name: string) => structuredClone(contractExample(operation, name));
const payout = (name: string, more: object = {}) => pickPayout({ ...example("getStudioPayout", name), ...more });
const without = (value: Body, field: string): Body =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== field));

interface Schema {
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, Schema>>;
  readonly items?: Schema;
  readonly $ref?: string;
}
const doc = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve("@monbro/contracts/openapi.json"), "utf8"),
) as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } };
const named = (name: string): readonly string[] => [...(doc.components.schemas[name]?.enum ?? [])].sort();

describe("the contract's words", () => {
  it("are Studio's, value for value, each with its own", () => {
    for (const [name, values, words] of [
      ["PayoutState", PAYOUT_STATES, strings.payouts.state],
      ["PayoutTrouble", PAYOUT_TROUBLES, strings.payouts.trouble],
      ["PayoutRefusal", PAYOUT_REFUSALS, strings.payouts.refusal],
    ] as const) {
      expect(named(name), name).toEqual([...values].sort());
      expect(Object.keys(words).sort(), name).toEqual([...values].sort());
    }
    expect(named("HoldReason")).toEqual([...HOLD_REASONS].sort());
    expect(Object.keys(strings.payouts.meaning).sort()).toEqual([...PAYOUT_TROUBLES, ...PAYOUT_REFUSALS].sort());
    expect(Object.keys(strings.payouts.holder).sort()).toEqual([...HOLDERS].sort());
    for (const why of LEFT_OUT) expect(strings.payouts.send[why]).toMatch(/\p{L}/u);
    for (const state of HELD_STATES) expect(strings.payouts.held[state]).toMatch(/\p{L}/u);
    for (const kind of EVENT_KINDS) {
      expect(payoutStepWords({ kind, said: null } as Step), kind).not.toMatch(/paiement|remboursement/iu);
    }
  });

  it("say « réglé » of one the partner confirmed, and of no other (T34)", () => {
    const paid = PAYOUT_STATES.flatMap((state) =>
      [null, ...PAYOUT_TROUBLES].flatMap((trouble) =>
        [null, ...PAYOUT_REFUSALS].map((refusal) => ({ state, trouble, refusal, noTrace: false })),
      ),
    ).filter((one) => /réglé|versé|reçu|payé/iu.test(headWords(one)));
    expect(paid).toEqual([{ state: "paid", trouble: null, refusal: null, noTrace: false }]);
    for (const kind of EVENT_KINDS.filter((one) => one !== "confirmed")) {
      expect(payoutStepWords({ kind, said: null } as Step), kind).not.toMatch(/réglé|versé(?!\p{L})|reçu/iu);
    }
  });
});

describe("one the partner never had (T41)", () => {
  const closed = { state: "refused", trouble: null, refusal: "other" } as const;
  it("is never said to have been refused, in the list, on its page and in its history", () => {
    const [refused, never] = (["failed", "not_received"] as const).map((status) => ({
      ...{ ...closed, noTrace: status === "not_received" },
      history: [
        { kind: "sent", said: null },
        { kind: "answered", said: status },
        { kind: "failed", said: null },
      ] as Step[],
    }));
    if (refused === undefined || never === undefined) throw new Error("two payouts");
    const said = (payout: typeof refused) => [
      headWords(payout),
      standsAs(payout),
      ...payout.history.slice(-1).map((step) => payoutStepWords(step, payout.history)),
    ];
    expect(said(refused)).toEqual([
      "Refusé par le partenaire",
      "Refusé par le partenaire",
      "Versement refusé par le partenaire",
    ]);
    expect(said(never)).toEqual([
      "Aucune trace chez le partenaire",
      "Aucune trace chez le partenaire",
      "Fermé\u00a0: aucune trace chez le partenaire",
    ]);
    // One that the partner had told us of is still open, and isn't said to be another than was asked.
    const lost = { ...never, state: "to_verify", trouble: "mismatch", refusal: null } as const;
    expect([headWords(lost), standsAs(lost)]).toEqual(["Aucune trace chez le partenaire", "À vérifier"]);
    expect(headWords({ ...lost, noTrace: false })).toBe("Réponse qui ne correspond pas au versement");
    // Where the reason isn't known, none is given; and an account to look at is.
    expect(payoutWords("refused")).toBe("Non effectué");
    expect(headWords({ ...refused, refusal: "account" })).toBe(strings.payouts.refusal.account);
    // How it ended is the API's to say, never the partner's last word.
    expect(pickPayout({ ...example("getStudioPayout", "refused"), no_trace: true })).toMatchObject({
      noTrace: true,
      partner: { status: "failed" },
    });
  });

  it("is said to leave again, to be kept here with every reason, or to leave no more, as the API says it", () => {
    const late = example("getStudioPayout", "to_verify");
    const read = (more: object) => {
      const picked = pickPayout({ ...late, ...more });
      return picked && { next: picked.next, keptBy: picked.keptBy };
    };
    const case_ = { id: "cas_x", reference: "C7JY-4RTP" };
    const holds = [
      { reason: "dispute", since: "2026-12-08T09:30:00Z", followed_in: case_ },
      { reason: "account_not_verified", since: "2026-12-08T09:40:00Z", until: "2026-12-11T09:40:00Z" },
    ];
    expect(read({ next_sending: "again", kept_by: [] })).toEqual({ next: "again", keptBy: [] });
    expect(read({ next_sending: "none", kept_by: [] })).toEqual({ next: "none", keptBy: [] });
    expect(read({ next_sending: "kept", kept_by: holds })).toEqual({
      next: "kept",
      keptBy: [
        { reason: "dispute", until: null, followedIn: case_ },
        { reason: "account_not_verified", until: "2026-12-11T09:40:00Z", followedIn: null },
      ],
    });
    // Any other says nothing of it.
    expect(read({})).toEqual({ next: null, keptBy: [] });
    for (const more of [{ next_sending: "twice" }, { next_sending: "kept", kept_by: [{ reason: "guessed" }] }]) {
      expect(pickPayout({ ...late, ...more }), JSON.stringify(more)).toBeNull();
    }
  });
});

describe("what holds a sale, or keeps a payout here (T42)", () => {
  const when = (at: string) => `<${at}>`;
  const followedIn = { id: "x", reference: "C7JY-4RTP" };
  const words = (reason: Hold["reason"], of: "sale" | "payout", more: Partial<Hold> = {}) =>
    holdWords({ reason, until: null, followedIn: null, ...more }, of, when);
  it("is said of one sale as its payment's page says it", () => {
    for (const reason of HOLD_REASONS) expect(words(reason, "sale")).toBe(strings.payments.hold[reason]);
  });
  it("is said of a payout without naming one sale as the only one", () => {
    const said = HOLD_REASONS.map((reason) => words(reason, "payout"));
    expect(new Set(said).size).toBe(HOLD_REASONS.length);
    for (const line of said) expect(line).not.toMatch(/cet achat/iu);
  });
  it("says until when an account waits, and that a difference has its record", () => {
    for (const of of ["sale", "payout"] as const) {
      expect(words("account_not_verified", of, { until: "2026-12-11T09:40:00Z" })).toContain("<2026-12-11T09:40:00Z>");
      expect(words("partner_difference", of, { followedIn })).toBe(strings.payouts.held.difference);
      expect(words("partner_difference", of)).toBe(strings.payments.hold.partner_difference);
    }
  });
});

describe("money the partner refused before (S11; T34, T41)", () => {
  it("is said from the second time, of a payout to send, in the list, on its page and at the last look", () => {
    expect([0, 1, 2, 7].map((refusedBefore) => refusedOften({ refusedBefore }))).toEqual([false, false, true, true]);
    expect(pickPayoutPage(example("listStudioPayouts", "refused_before"))?.items.map(refusedOften)).toEqual([
      false,
      true,
    ]);
    expect(payout("refused_before")).toMatchObject({ state: "preparing", refusedBefore: 2 });
    expect(pickSendingPreview(example("previewStudioPayouts", "refused_before"))?.payouts.map(refusedOften)).toEqual([
      false,
      true,
    ]);
    for (const state of ["sent", "to_verify", "paid", "refused"]) expect(payout(state)?.refusedBefore, state).toBe(0);
  });
  it("names the last payout refused, on its own page", () => {
    expect(payout("refused_before")?.lastRefused).toEqual({ id: "pyo_issa_1207", reference: "M3KC-7PWX" });
    for (const state of ["preparing", "sent", "refused"]) expect(payout(state)?.lastRefused, state).toBeNull();
  });
  it("is said of none by an API older than Studio, and one that can't be read is refused", () => {
    const body = example("getStudioPayout", "refused_before");
    expect(pickPayout(without(body, "refused_before"))?.refusedBefore).toBe(0);
    expect(pickPayout(without(body, "last_refused"))).toMatchObject({ refusedBefore: 2, lastRefused: null });
    for (const count of [-1, 1.5, "2", null])
      expect(payout("refused_before", { refused_before: count }), String(count)).toBeNull();
    for (const last of [null, "M3KC-7PWX", { id: "pyo_issa_1207" }, { reference: "M3KC-7PWX" }])
      expect(payout("refused_before", { last_refused: last }), JSON.stringify(last)).toBeNull();
  });
});

describe("a refusal in doubt", () => {
  const doubt = (canCheck: boolean, ...said: readonly (Step["said"] | "refusal")[]) =>
    refusalInDoubt({
      canCheck,
      history: said.map(
        (word) => (word === "refusal" ? { kind: "failed", said: null } : { kind: "answered", said: word }) as Step,
      ),
    });
  it("is one the partner has said otherwise of since, while it's still to say which is right (F13)", () => {
    expect(doubt(true, "pending", "failed", "refusal")).toBe(false);
    expect(doubt(true, "failed", "refusal", "confirmed")).toBe(true);
    // Its record repeats the refusal too soon to be sure; then it's sure.
    expect(doubt(true, "failed", "refusal", "confirmed", "failed")).toBe(true);
    expect(doubt(false, "failed", "refusal", "confirmed", "failed")).toBe(false);
    expect(doubt(true, "failed", "refusal", "failed", "not_received")).toBe(false);
  });
});

describe("a list of payouts", () => {
  it("keeps the shop, its account without its number, the sum and what's wrong, and nothing else (T9, T13)", () => {
    const page = pickPayoutPage(example("listStudioPayouts", "trouble"));
    expect(page?.items[0]).toEqual({
      id: "pyo_a_1209",
      reference: "Z3HK-9QLD",
      simulated: true,
      state: "to_verify",
      place: { shop: "Boutique A", zone: "Gounghin" },
      amountXof: 40_000,
      account: { network: "Réseau A", suffix: "42", holder: "shop", verifiedAt: "2026-11-20T09:02:00Z" },
      trouble: "no_answer",
      refusal: null,
      noTrace: false,
      refusedBefore: 0,
      preparedAt: "2026-12-08T06:00:00Z",
      sentAt: "2026-12-08T09:00:00Z",
      endedAt: null,
      partner: { status: "pending", at: "2026-12-08T09:00:00Z" },
    });
    const planted = { phone: "+22670000042", owner: "Awa Kaboré", raw: { msisdn: "22670000042" } };
    const first = example("listStudioPayouts", "all");
    first["items"] = (first["items"] as object[]).map((item) => ({ ...item, ...planted }));
    const text = JSON.stringify(pickPayoutPage(first));
    for (const secret of ["70000042", "Kaboré", "br_", "mer_", "zone_"]) expect(text, secret).not.toContain(secret);
  });

  it("counts the shops they're for: one may have several", () => {
    const [first, second] = example("listStudioPayouts", "to_send")["items"] as { branch: object }[];
    const shops = (...items: object[]) => pickPayoutPage({ ...example("listStudioPayouts", "to_send"), items })?.shops;
    expect(shops({ ...first }, { ...second })).toBe(2);
    expect(shops({ ...first }, { ...second, branch: first?.branch }, { ...second })).toBe(2);
    expect(shops({ ...first }, { ...second, branch: first?.branch })).toBe(1);
    expect(shops()).toBe(0);
  });

  it("is refused whole when one can't be read", () => {
    const first = (more: object) => {
      const page = example("listStudioPayouts", "trouble");
      const [item, ...others] = page["items"] as object[];
      return pickPayoutPage({ ...page, items: [{ ...item, ...more }, ...others] });
    };
    expect(first({})).not.toBeNull();
    for (const more of [
      { state: "lost" },
      { trouble: "late" },
      { refusal: "unknown" },
      { amount_xof: 40_000.5 },
      { number_suffix: "+22670000042" },
      { number_suffix: 42 },
      { holder: "cousin" },
      { network: undefined },
      { account_verified_at: "hier" },
      { prepared_at: undefined },
      { reference: "+22670000042" },
      { branch: { name: "Boutique A" } },
    ]) {
      expect(first(more), JSON.stringify(more)).toBeNull();
    }
    expect(pickPayoutPage(example("listStudioPayouts", "none"))?.items).toEqual([]);
  });

  it("dates a finished one by when the partner says it was paid, or that it was refused", () => {
    expect(payout("paid")?.endedAt).toBe("2026-12-07T08:00:00Z");
    expect(payout("refused")?.endedAt).toBe("2026-12-08T09:10:00Z");
    for (const name of ["preparing", "sent", "to_verify"]) expect(payout(name)?.endedAt, name).toBeNull();
  });

  it("is one of four, and every state is in one of them", () => {
    expect(PAYOUT_LISTS.map((list) => listOf({ etat: listValue(list) }))).toEqual([...PAYOUT_LISTS]);
    for (const etat of [undefined, "", "tous", ["envoyes", "termines"]]) expect(listOf({ etat })).toBe("to_send");
    const asked = PAYOUT_LISTS.flatMap((list) => new URLSearchParams(payoutsQuery(list, null)).getAll("state"));
    expect(asked.sort()).toEqual([...PAYOUT_STATES].sort());
    // As many as one sending takes, so the page shows what its button sends.
    expect(payoutsQuery("to_send", null)).toBe("state=preparing&limit=100");
    expect(payoutsQuery("over", "c1")).toBe("state=paid&state=refused&cursor=c1");
  });

  it("keeps its list and its page in every address", () => {
    expect(payoutsHref()).toBe("/finances/versements");
    expect(payoutsHref("to_check", "c1")).toBe("/finances/versements?etat=a-verifier&curseur=c1");
    expect(payoutHref("pyo_a_1209", "to_check", "c1")).toBe(
      "/finances/versements/pyo_a_1209?etat=a-verifier&curseur=c1",
    );
    expect(sendingHref()).toBe("/finances/versements/envoi");
    expect(sendingHref("pyo_a_1208")).toBe("/finances/versements/pyo_a_1208/envoi");
  });
});

describe("one payout", () => {
  it("is read in every state the contract shows", () => {
    for (const [name, value] of Object.entries(contractExamples("getStudioPayout"))) {
      expect(pickPayout(value), name).not.toBeNull();
    }
  });

  it("keeps each sum as the API gives it, and works none out (T38)", () => {
    const one = payout("refused", { fees_xof: 7, branch_money: { ...branchMoney("refused"), ready_xof: 1 } });
    expect(one).toMatchObject({
      amountXof: 40_000,
      feesXof: 7,
      branchMoney: {
        simulated: true,
        atPartnerXof: 220_000,
        readyXof: 1,
        onItsWayXof: 0,
        waitingXof: 120_000,
        blockedXof: 20_000,
      },
    });
  });

  it("offers what the API allows, whatever its state (T34, T41)", () => {
    expect(payout("preparing")).toMatchObject({ canSend: true, canCheck: false });
    expect(payout("to_verify")).toMatchObject({ canSend: false, canCheck: true });
    expect(payout("refused")).toMatchObject({ canSend: false, canCheck: false });
    expect(payout("preparing", { can_send: false })?.canSend).toBe(false);
  });

  it("says that the operator works in its shop, for another person to send it (FQ150)", () => {
    expect(payout("preparing")?.yourPart).toBeNull();
    expect(payout("yours")).toMatchObject({ yourPart: "shop", canSend: true });
    expect(payout("yours", { your_part: "" })).toBeNull();
    const preview = pickSendingPreview(example("previewStudioPayouts", "your_shop"));
    expect(preview?.payouts.map(({ reference }) => reference)).toEqual(["G7VM-5RPS"]);
    expect(preview?.leftOut.map(({ reference, why }) => [reference, why])).toEqual([["L6RC-9WKB", "your_shop"]]);
    expect(t("payouts.send.your_shop")).toMatch(/^Vous travaillez dans cette boutique\s: une autre personne doit/u);
  });

  it("leads to the shop's case and to the difference about it, when there are any", () => {
    const about = { id: "cas_x", reference: "C7JY-4RTP", resolved: false };
    expect(payout("sent")).toMatchObject({ case: null, difference: null });
    expect(payout("to_verify", { case: about, difference: { ...about, id: "dif_x" } })).toMatchObject({
      case: about,
      difference: { ...about, id: "dif_x" },
    });
  });

  it("is refused whole when a field isn't one Studio reads", () => {
    const body = example("getStudioPayout", "to_verify");
    for (const field of ["fees_xof", "lines", "branch_money", "history", "can_send", "can_check", "server_time"]) {
      expect(pickPayout(without(body, field)), field).toBeNull();
    }
    expect(pickPayout({ ...body, history: [{ kind: "guessed", at: "2026-12-08T06:00:00Z" }] })).toBeNull();
    for (const field of ["blocked_xof", "simulated"]) {
      expect(pickPayout({ ...body, branch_money: without(branchMoney("to_verify"), field) }), field).toBeNull();
    }
  });

  it("reads an API older than Studio, which doesn't say how one the partner never had stands", () => {
    const older = (state: string) => without(without(example("getStudioPayout", state), "no_trace"), "kept_by");
    for (const state of ["refused", "to_verify"])
      expect(pickPayout(older(state)), state).toMatchObject({ noTrace: false, next: null, keptBy: [] });
  });

  it("keeps the reply to a question and what the partner said, apart from where the payout stands (T34)", () => {
    expect(pickAskedPayout(example("reconcileStudioPayout", "paid"))).toEqual({
      reply: "answered",
      said: "confirmed",
      state: "paid",
    });
    const elsewhere = { ...example("getStudioPayout", "paid"), state: "to_verify", trouble: "mismatch" };
    expect(pickAskedPayout({ reply: "answered", payout: elsewhere })).toMatchObject({
      said: "confirmed",
      state: "to_verify",
    });
    expect(pickAskedPayout({ reply: "sent", payout: elsewhere })).toBeNull();
    expect(pickAskedPayout({ reply: "answered" })).toBeNull();
  });
});

describe("a sending", () => {
  it("shows who receives how much, and what stays, as the API said it (T38)", () => {
    const preview = pickSendingPreview(example("previewStudioPayouts", "one_left_out"));
    expect(preview).toMatchObject({ id: "prv_payouts_2", simulated: true, totalXof: 68_500, seconds: 600 });
    expect(preview?.payouts.map(({ reference, amountXof }) => [reference, amountXof])).toEqual([
      ["G7VM-5RPS", 40_000],
      ["L6RC-9WKB", 28_500],
    ]);
    expect(preview?.leftOut).toEqual([
      {
        id: "pyo_issa_1208",
        reference: "D8JT-4QMV",
        branchId: "br_comptoir_issa_patte_doie",
        place: { shop: "Comptoir Issa", zone: "Patte d’Oie" },
        why: "nothing_left",
      },
    ]);
    // Two payouts of one shop are for one shop.
    const [first, second] = example("previewStudioPayouts", "two")["payouts"] as { branch: object }[];
    const shops = (...payouts: object[]) =>
      pickSendingPreview({ ...example("previewStudioPayouts", "two"), payouts })?.shops;
    expect(shops({ ...first }, { ...second })).toBe(2);
    expect(shops({ ...first }, { ...second, branch: first?.branch }, { ...second })).toBe(2);
    expect(shops({ ...first }, { ...second, branch: first?.branch })).toBe(1);
    // Nothing added up here: the total is the API's, even one that wouldn't match.
    expect(pickSendingPreview({ ...example("previewStudioPayouts", "two"), total_xof: 1 })?.totalXof).toBe(1);
    expect(pickSendingPreview(example("previewStudioPayouts", "nothing"))?.payouts).toEqual([]);
  });

  it("counts its time on the API's clock (T1), and is refused whole when a field can't be read", () => {
    const body = example("previewStudioPayouts", "two");
    expect(pickSendingPreview({ ...body, expires_at: body["server_time"] })?.seconds).toBe(0);
    for (const field of ["preview_id", "payouts", "left_out", "total_xof", "expires_at", "server_time"]) {
      expect(pickSendingPreview(without(body, field)), field).toBeNull();
    }
    const [left] = example("previewStudioPayouts", "one_left_out")["left_out"] as object[];
    expect(pickSendingPreview({ ...body, left_out: [{ ...left, why: "too_poor" }] })).toBeNull();
  });

  it("is counted from the receipt, or isn't one", () => {
    expect(pickSending(example("sendStudioPayouts", "sent"))).toEqual({ payouts: 2, simulated: true });
    for (const body of [
      {},
      { payouts: [] },
      { payouts: [{ id: "pyo_a_1208" }] },
      without(example("sendStudioPayouts", "sent"), "simulated"),
    ])
      expect(pickSending(body)).toBeNull();
  });
});

describe("the money not payable yet", () => {
  it("names each reason, when it ends, and the record it's followed in", () => {
    const { items = [], branchMoney = null } = pickHeldPage(example("listStudioHeldSales", "branch")) ?? {};
    expect(branchMoney?.simulated).toBe(true);
    const body = example("listStudioHeldSales", "branch");
    const real = { ...(body["branch_money"] as Body), simulated: false };
    expect(pickHeldPage({ ...body, branch_money: real })?.branchMoney?.simulated).toBe(false);
    expect(branchMoney?.atPartnerXof).toEqual(expect.any(Number));
    const disputed = items.find(({ holds }) => holds.some(({ reason }) => reason === "dispute"));
    expect(disputed).toEqual({
      reference: "J5RX-9KTC",
      simulated: true,
      paymentId: "pay_ben_ventilateur",
      place: { shop: "Boutique A", zone: "Gounghin" },
      product: "Ventilateur sur pied 16 pouces",
      amountXof: 10_000,
      state: "held",
      since: "2026-12-07T08:40:00Z",
      payableFrom: "2026-12-07T11:00:00Z",
      holds: [{ reason: "dispute", until: null, followedIn: { id: "cas_ben_ventilateur", reference: "D4VS-7NKE" } }],
    });
    // Of every shop, no shop's money is said.
    expect(pickHeldPage(example("listStudioHeldSales", "all"))?.branchMoney).toBeNull();
    for (const [name, value] of Object.entries(contractExamples("listStudioHeldSales"))) {
      expect(pickHeldPage(value), name).not.toBeNull();
    }
  });

  it("is refused whole for a reason Studio has no words for", () => {
    const page = example("listStudioHeldSales", "held");
    const [item, ...others] = page["items"] as Body[];
    const holds = [{ reason: "bad_mood", since: "2026-12-07T08:40:00Z" }];
    expect(pickHeldPage({ ...page, items: [{ ...item, holds }, ...others] })).toBeNull();
  });

  it("keeps the shop and the state in its address, and asks the API for them", () => {
    expect(heldHref()).toBe("/finances/versements/bloques");
    const one = { state: "waiting", branch: "br_boutique_a_gounghin" } as const;
    expect(heldHref(one, "c1")).toBe(
      "/finances/versements/bloques?boutique=br_boutique_a_gounghin&etat=en-attente&curseur=c1",
    );
    expect(heldOf({ etat: "en-attente", boutique: "br_boutique_a_gounghin" })).toEqual(one);
    expect(heldOf({ etat: "x", boutique: "../x" })).toEqual({ state: "held", branch: null });
    expect(heldQuery(one, null)).toBe("state=waiting&branch_id=br_boutique_a_gounghin");
    expect(heldQuery({ state: "held", branch: null }, "c1")).toBe("state=held&cursor=c1");
  });
});

describe("the words", () => {
  it("say an account by its network, its last two digits and whose name it's in (T13, FQ129)", () => {
    const account = payout("preparing")?.account;
    if (account === undefined) throw new Error("the example should be read");
    const [number, holder] = accountLines(account);
    expect(number).toMatch(/^Réseau A · \+226\s••\s••\s••\s42$/u);
    expect(holder).toBe("Au nom de la boutique");
  });

  it("say how much for how many shops", () => {
    expect(totalWords({ totalXof: 40_000, shops: 1 })).toBe(`40${NNBSP}000${NBSP}F${NBSP}CFA pour 1 boutique`);
    expect(totalWords({ totalXof: 68_500, shops: 2 })).toBe(`68${NNBSP}500${NBSP}F${NBSP}CFA pour 2 boutiques`);
  });
});

function branchMoney(name: string): Body {
  return example("getStudioPayout", name)["branch_money"] as Body;
}
