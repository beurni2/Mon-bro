// S04's support cases (src/cases.ts): the fields the queue and a case pick from the contract's
// answers and nothing more (T8, T9, T13, T14), what a case and a role allow (FQ71), the outcomes a
// hold allows (spec §14), who opened a case, each action's body, and whether a case read again shows
// an action sent. The answers are the contract's own examples (packages/contracts
// src/fixtures/support.ts), so a change there shows here.
import { describe, expect, it } from "vitest";

import {
  aboutMoney,
  actionBody,
  allowedFor,
  CASE_KINDS,
  caseKindOf,
  eventWords,
  freesTheShare,
  holdsTheShare,
  kindsFor,
  newsDue,
  openedByServer,
  outcomesFor,
  outcomeWords,
  pickCase,
  pickCasePage,
  pickSummary,
  purchaseWords,
  readerOf,
  reservationWords,
  shows,
  takesProofs,
  textOf,
  TEXT_MAX,
  type SupportCase,
  type Typed,
} from "./cases.ts";
import { caseKindWords } from "./support.ts";
import { contractExample as example } from "./contract-examples.ts";
import { SHARE_STATES, type ShareState } from "./payments.ts";

const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";
const TYPED: Typed = { text: "", message: "", reason: "", outcome: null, question: true, look: null };
const READ = "2026-12-03T11:30:00Z";

const inReview = () => example("getStudioSupportCase", "in_review");
const resolved = () => example("resolveStudioSupportCase", "resolved");
const picked = (value: unknown): SupportCase => {
  const c = pickCase(value);
  if (c === null) throw new Error("the example should be read");
  return c;
};

describe("the queue", () => {
  it("reads the contract's queue: the held case, its account masked, who took it", () => {
    const page = pickCasePage(example("listStudioSupportCases", "queue"));
    expect(page).toEqual({
      items: [
        {
          id: "cas_debby_a",
          reference: "C2XL-9PDF",
          kind: "pickup_problem",
          state: "in_review",
          openedBy: "buyer",
          account: { reference: "A8HV-2NZE", suffix: "02" },
          problem: null,
          subjectTitle: "Écranor 43EX1 · 43 pouces",
          onHold: true,
          assignee: { name: null },
          openedAt: "2026-12-03T11:10:00Z",
          place: null,
          simulated: false,
          waitsForShop: false,
          correctionWaits: false,
          nextNewsAt: null,
        },
      ],
      next: null,
      serverTime: "2026-12-03T11:30:00Z",
    });
    expect(pickCasePage(example("listStudioSupportCases", "empty"))?.items).toEqual([]);
  });

  it("says what a buyer reported about a payment, never one Studio has no words for", () => {
    const money = example("listStudioSupportCases", "money") as { items: Record<string, unknown>[] };
    expect(pickCasePage(money)?.items.map((item) => [item.kind, item.problem])).toEqual([
      ["payment_problem", "defective"],
    ]);
    const [item] = money.items;
    expect(pickSummary({ ...item, problem: undefined })?.problem).toBeNull();
    expect(pickSummary({ ...item, problem: "stolen" })).toBeNull();
  });

  it("reads a Plan d'offre's cases, each with its words", () => {
    const money = example("listStudioSupportCases", "money") as { items: Record<string, unknown>[] };
    const read = (kind: string) => {
      const c = pickSummary({ ...money.items[0], kind, opened_by: "studio", problem: undefined });
      return c === null ? null : caseKindWords(c.kind);
    };
    expect(read("purchase_not_collected")).toBe("Achat non retiré à temps");
    expect(read("purchase_not_supplied")).toBe("Produit non fourni par la boutique");
    expect(read("purchase_lost")).toBeNull();
  });

  it("keeps the next page's cursor, and a case about the account has no title", () => {
    const queue = example("listStudioSupportCases", "queue");
    const item = (queue["items"] as Record<string, unknown>[])[0] ?? {};
    const account = Object.fromEntries(
      Object.entries(item).filter(([key]) => key !== "subject_title" && key !== "assignee"),
    );
    const page = pickCasePage({ ...queue, items: [account], next_cursor: "c2" });
    expect(page?.next).toBe("c2");
    expect(page?.items[0]?.subjectTitle).toBeNull();
    expect(page?.items[0]?.assignee).toBeNull();
  });

  it("picks the fields the queue shows, never a planted one (T9), a whole number (T13) or a budget (T8)", () => {
    const queue = example("listStudioSupportCases", "queue");
    const items = queue["items"] as Record<string, unknown>[];
    const planted = {
      ...queue,
      planted: SENTINEL,
      items: items.map((item) => ({
        ...item,
        phone: SENTINEL,
        budget_xof: 150_000,
        account: { ...(item["account"] as object), phone: SENTINEL },
      })),
    };
    const text = JSON.stringify(pickCasePage(planted));
    expect(text).not.toContain(SENTINEL);
    expect(text).not.toContain("150000");
  });

  it("keeps the date promised to a buyer until their case is resolved", () => {
    const nextNewsAt = "2026-12-09T16:00:00.000Z";
    for (const state of ["open", "in_review", "appealed"] as const)
      expect(newsDue({ state, nextNewsAt })).toBe(nextNewsAt);
    expect(newsDue({ state: "resolved", nextNewsAt })).toBeNull();
  });

  it("reads a buyer's case whose account the API leaves out, and its queue with it", () => {
    const queue = example("listStudioSupportCases", "queue");
    const items = queue["items"] as Record<string, unknown>[];
    const item = { ...items[0], opened_by: "buyer", account: undefined };
    expect(pickSummary(item)).toMatchObject({ openedBy: "buyer", account: null });
    expect(pickCasePage({ ...queue, items: [item, ...items.slice(1)] })?.items).toHaveLength(items.length);
    expect(pickCase({ ...inReview(), account: undefined })).toMatchObject({ account: null });
  });

  it("refuses a queue with a case it can't read, rather than leave one out", () => {
    const queue = example("listStudioSupportCases", "queue");
    const item = (queue["items"] as Record<string, unknown>[])[0] ?? {};
    for (const broken of [
      { ...item, kind: "refund" },
      { ...item, state: "closed" },
      { ...item, account: { ...(item["account"] as object), phone_suffix: "4527" } },
      { ...item, on_hold: "yes" },
      { ...item, opened_by: undefined },
      { ...item, opened_by: "seller" },
      { ...item, waits_for_shop: "yes" },
      { ...item, correction_waits: "yes" },
      { ...item, next_news_at: "bientôt" },
      { ...item, assignee: { display_name: 5 } },
      { ...item, opened_at: "hier" },
      { ...item, reference: "c2xl-9pdf" },
    ]) {
      expect(pickSummary(broken)).toBeNull();
      expect(pickCasePage({ ...queue, items: [broken] })).toBeNull();
    }
    expect(pickCasePage({ ...queue, next_cursor: "" })).toBeNull();
    expect(pickCasePage({ ...queue, server_time: undefined })).toBeNull();
  });
});

describe("one case", () => {
  it("reads the contract's case: its subject, evidence, history with who acted, and version", () => {
    const c = picked(inReview());
    expect(c).toMatchObject({
      reference: "C2XL-9PDF",
      state: "in_review",
      onHold: true,
      account: { reference: "A8HV-2NZE", suffix: "02" },
      subject: {
        type: "reservation",
        reference: "W4RT-6MHC",
        title: "Écranor 43EX1 · 43 pouces",
        branch: "Wend Électronique · Pissy",
        reservationState: "reserved",
        purchaseState: "ready",
        totalXof: 160_000,
        dueXof: 160_000,
        deadline: "2026-12-03T17:00:00Z",
      },
      version: 5,
      resolution: null,
      appeal: null,
    });
    expect(c.evidence).toHaveLength(1);
    expect(c.evidence[0]?.url.startsWith("https://")).toBe(true);
    expect(c.history.map((event) => event.kind)).toEqual([
      "opened",
      "evidence_added",
      "taken",
      "support_message",
      "note",
    ]);
    expect(c.history[0]?.by).toBeNull();
    expect(c.history[2]?.by).toEqual({ name: null });
  });

  it("reads a resolution with its internal reason and money", () => {
    const c = picked(resolved());
    expect(c.state).toBe("resolved");
    expect(c.resolution).toMatchObject({
      outcome: "reservation_cancelled",
      reason: "Photo et déclaration concordantes ; la boutique confirme un autre modèle en rayon.",
      money: { paidOnlineXof: 0, paidAtCounterXof: 0, refundDueXof: 0 },
      newDeadline: null,
    });
    expect(c.subject?.reservationState).toBe("resolved");
  });

  it("picks the fields a case shows, never a planted one, a code, a whole number or a budget", () => {
    const value = inReview();
    const planted = {
      ...value,
      planted: SENTINEL,
      pickup_code: SENTINEL,
      account: { ...(value["account"] as object), phone: SENTINEL },
      subject: { ...(value["subject"] as object), code: SENTINEL, budget_xof: 150_001 },
      history: (value["history"] as object[]).map((event) => ({ ...event, ip: SENTINEL })),
      evidence: (value["evidence"] as object[]).map((photo) => ({ ...photo, path: SENTINEL })),
    };
    const text = JSON.stringify(pickCase(planted));
    expect(text).not.toContain(SENTINEL);
    expect(text).not.toContain("150001");
  });

  it("refuses a case it can't read: a link that isn't https, an unknown step, a version, an amount", () => {
    const value = inReview();
    const evidence = (value["evidence"] as Record<string, unknown>[])[0] ?? {};
    const subject = value["subject"] as Record<string, unknown>;
    for (const broken of [
      { ...value, evidence: [{ ...evidence, url: "http://storage.example.invalid/x" }] },
      { ...value, evidence: [{ ...evidence, url: "javascript:alert(1)" }] },
      { ...value, history: [{ kind: "deleted", at: "2026-12-03T11:10:00Z" }] },
      { ...value, version: 0 },
      { ...value, version: "5" },
      { ...value, subject: { ...subject, total_xof: 1.5 } },
      { ...value, subject: { ...subject, reservation_state: "lost" } },
      { ...value, statement: "" },
      { ...value, resolution: { outcome: "refunded" } },
    ]) {
      expect(pickCase(broken)).toBeNull();
    }
  });

  it("tells a case Studio opened from one the buyer opened, as the API says", () => {
    const c = picked(inReview());
    expect(c.openedBy).toBe("buyer");
    expect(readerOf(c)).toBe("buyer");
    const recovery = picked({ ...inReview(), kind: "account_recovery", opened_by: "studio" });
    expect(readerOf(recovery)).toBe("team");
    // The API's word, never a guess from the kind or the steps.
    expect(readerOf(picked({ ...inReview(), opened_by: "studio" }))).toBe("team");
    expect(readerOf(picked({ ...inReview(), kind: "account_recovery", opened_by: "buyer" }))).toBe("buyer");
    const history = (inReview() as { history: Record<string, unknown>[] }).history;
    const operatorOpened = history.map((event) =>
      event["kind"] === "opened" ? { ...event, by: { user_id: "usr_founder", display_name: "Ben" } } : event,
    );
    expect(history.some((event) => event["kind"] === "opened")).toBe(true);
    expect(readerOf(picked({ ...inReview(), history: operatorOpened, opened_by: "buyer" }))).toBe("buyer");
    expect(pickCase({ ...inReview(), opened_by: undefined })).toBeNull();
  });
});

describe("what a case and a role allow", () => {
  it("knows whether the shop's money is held by this case or by another beside it (FQ130)", () => {
    const report = picked(example("promiseStudioCaseNews", "promised"));
    expect(holdsTheShare(report)).toBe(true);
    expect(holdsTheShare({ ...report, state: "appealed" })).toBe(true);
    expect(holdsTheShare({ ...report, state: "resolved" })).toBe(false);
    if (report.money === null) throw new Error("the example has its money");
    for (const problem of ["other", "refund_missing", "not_confirmed"] as const) {
      expect(holdsTheShare({ ...report, money: { ...report.money, problem } }), problem).toBe(false);
    }
    expect(holdsTheShare({ ...report, kind: "money_recovery" })).toBe(false);
  });

  it("knows a sale reported again, which holds nothing until its shop is asked about it (FQ145)", () => {
    const again = picked(example("updateStudioSupportCase", "taken_again"));
    expect([holdsTheShare(again), freesTheShare(again)]).toEqual([false, true]);
    const asked = picked(example("writeToStudioCaseShop", "asked_again"));
    expect([holdsTheShare(asked), freesTheShare(asked)]).toEqual([true, false]);
    const { money } = again;
    if (money?.sale == null) throw new Error("the example has its sale");
    const { sale } = money;
    const at = (state: ShareState) =>
      freesTheShare({ money: { ...money, sale: { ...sale, share: { ...sale.share, state } } } });
    // Once a payout took that money, or when none is left, a question holds nothing of it either (F14).
    expect(SHARE_STATES.filter(at)).toEqual(["waiting", "held", "payable"]);
    // Of an API that doesn't say, it's held, as every report was.
    expect(holdsTheShare({ ...again, money: { ...money, holdsShare: null } })).toBe(true);
    expect(freesTheShare({ money: { ...money, holdsShare: null } })).toBe(false);
  });

  it("asks for every kind, but for finance alone: the ones of its work (FQ71)", () => {
    const plans = ["purchase_not_collected", "purchase_not_supplied"];
    const money = [...plans, "payment_problem", "money_recovery", "shop_sale", "shop_payout"];
    expect(kindsFor(["finance"])).toEqual(money);
    for (const roles of [["admin"], ["support"], ["finance", "support"], ["finance", "admin"], [], null] as const) {
      expect(kindsFor(roles), String(roles)).toEqual(CASE_KINDS);
    }
    // The same kinds take proofs; a shop's question about its restriction doesn't, though it names no account.
    expect(CASE_KINDS.filter((kind) => takesProofs({ kind }))).toEqual(money);
    expect(CASE_KINDS.filter((kind) => aboutMoney({ kind }))).toEqual([...money, "shop_restriction"]);
    // An address may name any of them, and no other word.
    expect([...CASE_KINDS, "purchase"].filter((kind) => caseKindOf(kind) !== null)).toEqual(CASE_KINDS);
    // The server opens a Plan d'offre's by itself, as it does money to get back.
    expect(CASE_KINDS.filter((kind) => openedByServer({ kind }))).toEqual([...plans, "money_recovery"]);
  });

  it("lets support take, note and write, never decide (FQ71)", () => {
    const c = picked(inReview());
    expect(allowedFor({ ...c, state: "open" }, ["support"])).toEqual({
      take: true,
      note: true,
      message: true,
      shop: false,
      shopQuestion: false,
      news: false,
      resolve: [],
      answerAppeal: false,
      answerShop: false,
      decide: false,
      decideAfter: null,
      forAdmin: "decision",
      endsAlone: null,
    });
  });

  it("lets an admin resolve an open or in-review case with the outcomes its hold allows", () => {
    const c = picked(inReview());
    expect(allowedFor(c, ["admin"])).toMatchObject({
      take: false,
      resolve: ["hold_lifted", "reservation_cancelled"],
      answerAppeal: false,
      forAdmin: null,
    });
    expect(allowedFor({ ...c, onHold: false }, ["admin", "support"]).resolve).toEqual(["closed"]);
    expect(outcomesFor(true)).toEqual(["hold_lifted", "reservation_cancelled"]);
    expect(outcomesFor(false)).toEqual(["closed"]);
  });

  it("offers the decision while the roles are unknown, never said to be an admin's (T6)", () => {
    const c = picked(inReview());
    expect(allowedFor(c, null)).toEqual(allowedFor(c, ["admin"]));
    expect(allowedFor({ ...c, state: "appealed" }, null)).toMatchObject({
      answerAppeal: true,
      forAdmin: null,
    });
  });

  it("offers the appeal's answer on an appealed case, and only a note once resolved", () => {
    const c = picked(resolved());
    expect(allowedFor({ ...c, state: "appealed" }, ["admin"])).toMatchObject({
      take: true,
      message: true,
      resolve: [],
      answerAppeal: true,
    });
    expect(allowedFor(c, ["admin"])).toEqual({
      take: false,
      note: true,
      message: false,
      shop: false,
      shopQuestion: false,
      news: false,
      resolve: [],
      answerAppeal: false,
      answerShop: false,
      decide: false,
      decideAfter: null,
      forAdmin: null,
      endsAlone: null,
    });
    expect(allowedFor(c, ["support"]).forAdmin).toBeNull();
  });

  it("never writes to the buyer of a case Studio opened: they never read it", () => {
    const c = picked(inReview());
    expect(allowedFor({ ...c, openedBy: "studio", state: "open" }, ["admin"]).message).toBe(false);
    expect(allowedFor({ ...c, openedBy: "buyer", state: "open" }, ["admin"]).message).toBe(true);
  });
});

describe("an action's body", () => {
  it("takes with nothing else, and a note or a message with the text trimmed", () => {
    expect(actionBody("take", TYPED, 500, READ)).toEqual({
      ok: true,
      value: { operation: "updateStudioSupportCase", body: { action: "take" } },
    });
    expect(actionBody("note", { ...TYPED, text: "  Boutique appelée.  " }, 500, READ)).toEqual({
      ok: true,
      value: { operation: "updateStudioSupportCase", body: { action: "note", text: "Boutique appelée." } },
    });
    expect(actionBody("message", { ...TYPED, text: " " }, 500, READ)).toEqual({ ok: false, missing: ["text"] });
    expect(actionBody("note", { ...TYPED, text: "x".repeat(TEXT_MAX + 1) }, 500, READ)).toEqual({
      ok: false,
      missing: ["text"],
    });
  });

  it("resolves with the outcome, what the buyer reads and the internal reason, each required", () => {
    expect(actionBody("resolve", TYPED, 500, READ)).toEqual({ ok: false, missing: ["outcome", "message", "reason"] });
    expect(
      actionBody("resolve", { ...TYPED, outcome: "closed", message: " Réponse. ", reason: " Motif. " }, 500, READ),
    ).toEqual({
      ok: true,
      value: {
        operation: "resolveStudioSupportCase",
        body: { action: "resolve", outcome: "closed", message: "Réponse.", reason: "Motif." },
      },
    });
    expect(
      actionBody("resolve", { ...TYPED, outcome: "closed", message: "R", reason: "x".repeat(501) }, 500, READ),
    ).toEqual({
      ok: false,
      missing: ["reason"],
    });
  });

  it("answers an appeal with what the buyer reads and the reason, no outcome", () => {
    expect(
      actionBody("answer_appeal", { ...TYPED, outcome: "closed", message: "Maintenue.", reason: "Revu." }, 500, READ),
    ).toEqual({
      ok: true,
      value: {
        operation: "resolveStudioSupportCase",
        body: { action: "answer_appeal", message: "Maintenue.", reason: "Revu." },
      },
    });
    expect(actionBody("answer_appeal", TYPED, 500, READ)).toEqual({ ok: false, missing: ["message", "reason"] });
  });

  it("trims a text, refusing an empty one or one too long", () => {
    expect(textOf("  a  ")).toBe("a");
    expect(textOf("   ")).toBeNull();
    expect(textOf("x".repeat(TEXT_MAX))).toHaveLength(TEXT_MAX);
    expect(textOf("x".repeat(11), 10)).toBeNull();
  });
});

describe("a case read again", () => {
  const READ = "2026-12-03T11:20:00Z";
  it("shows a note or a message sent since the page read it, with the same words", () => {
    const c = picked(inReview());
    const note = {
      operation: "updateStudioSupportCase",
      body: { action: "note", text: "Boutique appelée : le modèle offert n’est plus en rayon." },
    } as const;
    expect(shows(c, note, READ)).toBe(true);
    expect(shows(c, note, "2026-12-03T11:31:00Z")).toBe(false);
    expect(shows(c, { ...note, body: { ...note.body, text: "Autre note." } }, READ)).toBe(false);
    const message = {
      operation: "updateStudioSupportCase",
      body: {
        action: "message",
        text: "Nous avons demandé des précisions à la boutique. La remise reste suspendue pendant l’examen.",
      },
    } as const;
    expect(shows(c, message, READ)).toBe(true);
    expect(shows(c, { operation: "updateStudioSupportCase", body: { action: "take" } }, READ)).toBe(true);
    expect(shows(c, { operation: "updateStudioSupportCase", body: { action: "take" } }, "2026-12-03T12:00:00Z")).toBe(
      false,
    );
  });

  it("shows a resolution with the same outcome and words, decided since", () => {
    const c = picked(resolved());
    const message = c.resolution?.message ?? "";
    const resolve = (outcome: "reservation_cancelled" | "hold_lifted") =>
      ({
        operation: "resolveStudioSupportCase",
        body: { action: "resolve", outcome, message, reason: "Autre motif." },
      }) as const;
    expect(shows(c, resolve("reservation_cancelled"), READ)).toBe(true);
    expect(shows(c, resolve("hold_lifted"), READ)).toBe(false);
    expect(shows(c, resolve("reservation_cancelled"), "2026-12-03T13:00:00Z")).toBe(false);
    const answer = {
      operation: "resolveStudioSupportCase",
      body: { action: "answer_appeal", message, reason: "R" },
    } as const;
    expect(shows(c, answer, READ)).toBe(false);
    expect(
      shows(
        {
          ...c,
          state: "resolved",
          appeal: { statement: "S", sentAt: READ, answer: message, answeredAt: "2026-12-03T16:00:00Z" },
        },
        answer,
        READ,
      ),
    ).toBe(true);
  });
});

describe("the words", () => {
  it("names each outcome, state and step", () => {
    expect(outcomeWords("reservation_cancelled")).toBe("Réservation annulée");
    expect(reservationWords("reserved")).toBe("À retirer");
    expect(purchaseWords("ready")).toBe("À remettre");
    expect(eventWords("note")).toBe("Note interne");
  });
});
