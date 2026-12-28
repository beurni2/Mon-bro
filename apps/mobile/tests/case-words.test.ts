// A shop's cases in words (src/pro/caseWords.ts; M19; Stage 4, slice 6a): who may read which, what's reported in our own
// sentences, each sum as the server says it, and the time to answer by the server's clock (T1, T9, T20, T34, T38).
import { labShopCases } from "../fixtures/lab.ts";
import type { ShopCase, ShopCaseSummary } from "../src/api/shopCases.ts";
import * as words from "../src/pro/caseWords.ts";

import { EMPTY, joined } from "../src/pro/writing.ts";

const plain = (text: string) => text.replace(/\u2060/gu, "").replace(/\s+/gu, " ");
const viewOf = (one: ShopCase, now = one.serverTime) => words.shopCaseViewOf(one, now);
const OWNER = ["manage_branches", "view_settlements"];
const listOf = (cases: readonly ShopCaseSummary[], capabilities = OWNER, now: string = labShopCases.now) =>
  words.caseListOf(cases, capabilities, now);
const { asked, late, answered, givenBack, agreed, owes, owesLess, returned, again, takenBack, list } = labShopCases;

test("who reads which: a payout's for whoever follows the money, any other for whoever manages the branch (T20)", () => {
  const read = (capabilities: string[]) =>
    (["dispute", "payment_taken_back", "not_collected", "sale", "restriction", "payout"] as const).filter((kind) =>
      words.mayReadCase(kind, capabilities),
    );
  expect(read(OWNER)).toHaveLength(6);
  expect(read(["manage_branches"])).toEqual(["dispute", "payment_taken_back", "not_collected", "sale", "restriction"]);
  expect(read(["view_settlements"])).toEqual(["payout"]);
  expect(read(["answer_requests", "confirm_pickups", "adjust_stock", "confirm_prices"])).toEqual([]);
  expect([["manage_branches"], ["view_settlements"], ["confirm_pickups"], []].map(words.mayReadCases)).toEqual([
    true,
    true,
    false,
    false,
  ]);
  // A copy kept from before the role changed shows no more than the role allows.
  expect(listOf(list, ["view_settlements"]).rows.map(({ id }) => id)).toEqual(["cas_shop_payout"]);
  expect(listOf(list, ["manage_branches"]).rows.map(({ id }) => id)).not.toContain("cas_shop_payout");
  expect(listOf(list, []).rows).toEqual([]);
});

test("« Assistance » says what each case is about and what it waits for, in the server's order", () => {
  const { rows, simulated } = listOf(list);
  expect(simulated).toBe(true);
  expect(rows.map((row) => [row.title, row.line, row.status].map((one) => plain(one ?? "")))).toEqual([
    ["Ventilateur sur pied 16 pouces", "Vente V5KD-8HWN", "Répondez avant le 9 décembre à 9 h."],
    ["Versement de 25 000 F CFA", "Versement T7HK-3WPB", "Mon Bro va examiner ce dossier."],
    ["Ventilateur sur pied 16 pouces", "Vente H6WN-2PQD", "10 000 F CFA à rendre au prestataire"],
    ["Ventilateur sur pied 16 pouces", "Vente V5KD-8HWN", "Terminé"],
  ]);
  expect(rows.map(({ waits }) => waits)).toEqual([true, false, false, false]);
  // Letter by letter, the amount whole, the day in full.
  expect(plain(rows[0]?.spoken ?? "")).toContain("mercredi 9 décembre");
  expect(plain(rows[1]?.spoken ?? "")).toContain("Versement de 25000 francs CFA");
  expect(rows[0]?.spoken).not.toContain("V5KD-8HWN");
  // Once the partner has that money, nothing is left to give back; past the time to answer, the line says so.
  const row = (one: ShopCaseSummary, now?: string) => plain(listOf([one], OWNER, now).rows[0]?.status ?? "");
  expect(row(returned)).toBe("Terminé");
  expect(row(asked, asked.question.answerBy)).toBe("Délai de réponse passé");
  expect(row({ ...asked, state: "appealed", question: null })).toBe("Mon Bro relit votre recours.");
  // Neither a sale, a payout nor a restriction, from a later version: its own title, and no label of a simulation.
  const other = listOf([{ ...asked, kind: null, sale: null, question: null, simulated: false }]);
  expect([other.simulated, other.rows[0]?.title, other.rows[0]?.line]).toEqual([
    false,
    "Votre dossier avec Mon Bro",
    null,
  ]);
});

test("a question that waits: what's reported, what's blocked, and until when (F11)", () => {
  const view = viewOf(asked);
  expect(view.title).toBe("Un client a signalé un problème");
  expect(plain(view.reference.text)).toBe("Dossier W4RT-6MHC");
  expect([view.about?.title.text, view.about?.line?.text].map((one) => plain(one ?? ""))).toEqual([
    "Ventilateur sur pied 16 pouces",
    "Vente V5KD-8HWN",
  ]);
  expect(view.money.map(({ text }) => plain(text))).toEqual(["10 000 F CFA bloqués pendant l’examen"]);
  expect(view.reason).toBe("L’article reçu est abîmé.");
  expect(view.question?.text).toBe(asked.question.text);
  expect(plain(view.question?.by.text ?? "")).toBe("Répondez avant le 9 décembre à 9 h.");
  // The question isn't said twice, nor where the case stands while it waits for the shop.
  expect([view.written, view.status, view.decision, view.toReturn, view.mayAdd]).toEqual([[], null, null, null, true]);
});

test("the time to answer is the server's now, not the last answer's (T1)", () => {
  const by = (now: string) => plain(viewOf(asked, now).question?.by.text ?? "");
  expect(by("2026-12-09T08:59:59.999Z")).toBe("Répondez avant le 9 décembre à 9 h.");
  expect(by("2026-12-09T09:00:00.000Z")).toBe(
    "Le délai est passé. Vous pouvez encore répondre tant que Mon Bro n’a pas décidé.",
  );
  expect(viewOf(late).question?.late).toBe(true);
});

test("answered: the question and the answer in their order, a photo as a count, and who has the case now", () => {
  const view = viewOf(answered);
  expect(view.written.map(({ who, text, photos }) => [plain(who.text), text, photos && plain(photos)])).toEqual([
    ["Question de Mon Bro · 7 décembre à 9 h", asked.question.text, null],
    ["Votre réponse · 8 décembre à 10:05", labShopCases.answer, "1 photo jointe"],
  ]);
  expect([view.question, view.status]).toEqual([null, "Mon Bro examine ce dossier."]);
  const step = answered.history[2];
  if (!step) throw new Error("no answer");
  const two = viewOf({ ...answered, history: [{ ...step, text: null, photos: 2 }] });
  expect(two.written.map(({ text, photos }) => [text, photos && plain(photos)])).toEqual([[null, "2 photos jointes"]]);
});

test("each end in its own words, with its sum as the server says it (F12, T34, T38, FQ128)", () => {
  const said = (one: ShopCase) => {
    const view = viewOf(one);
    return [view.title, ...view.money.map(({ text }) => plain(text))];
  };
  expect(said(givenBack)).toEqual([
    "L’argent sera rendu au client",
    "10 000 F CFA ne seront pas versés à la boutique.",
  ]);
  expect(said(agreed)).toEqual(["La vente est conforme", "Ce dossier ne bloque pas l’argent de cette vente."]);
  expect(said(owes)).toEqual(["L’argent sera rendu au client", "10 000 F CFA à rendre au prestataire"]);
  // A part of it is back: what's left, here and in the list.
  expect(said(owesLess)).toEqual([
    "L’argent sera rendu au client",
    "Encore 6 000 F CFA à rendre au prestataire, sur 10 000 F CFA",
  ]);
  expect(listOf([owesLess]).rows.map(({ status }) => plain(status))).toEqual(["6 000 F CFA à rendre au prestataire"]);
  expect(said(returned)).toEqual([
    "L’argent sera rendu au client",
    "10 000 F CFA rendus au prestataire le 11 décembre à 15 h",
  ]);
  const ends = (["loss_to_shop", "loss_not_to_shop", "closed", null] as const).map(
    (outcome) => said({ ...givenBack, decision: { ...givenBack.decision, outcome, notPaid: null } })[0],
  );
  expect(ends).toEqual([
    "Ce paiement reste à votre charge",
    "Ce paiement n’est pas à votre charge",
    "Dossier terminé",
    "Dossier terminé",
  ]);
  // « closed » decided nothing about the money, and nothing says it did.
  const closed = viewOf({ ...givenBack, decision: { ...givenBack.decision, outcome: "closed", notPaid: null } });
  expect(plain(closed.decision?.on.text ?? "")).toBe("Terminé le 10 décembre à 11 h");
  expect(JSON.stringify(closed)).not.toMatch(/[Dd]écision (?:du|prise|précédente)/u);
  const view = viewOf(givenBack);
  expect(plain(view.decision?.on.text ?? "")).toBe("Décision du 10 décembre à 11 h");
  expect(view.decision?.message).toBe("L’article a été remis avec une grille cassée.");
  // What was reported and written gives way to what was decided.
  expect([view.reason, view.written, view.status, view.question]).toEqual([null, [], null, null]);
  // The reference goes with the money owed, and leaves with it.
  expect(plain(viewOf(owes).toReturn?.reference.text ?? "")).toContain("R6YB-2KVN");
  expect(viewOf(returned).toReturn).toBeNull();
});

test("a question about money to give back waits on the decided case, under its decision (FQ128)", () => {
  const text = "Avez-vous rendu cet argent ?";
  const view = viewOf({
    ...owes,
    question: { text, answerBy: "2026-12-12T09:00:00.000Z", waits: true },
    history: [
      ...owes.history,
      { kind: "answer", at: "2026-12-10T11:30:00.000Z", text: "Nous le rendons demain.", photos: 0 },
      { kind: "question", at: "2026-12-10T11:40:00.000Z", text, photos: 0 },
    ],
  });
  expect([view.question?.text, plain(view.question?.by.text ?? ""), view.decision !== null, view.mayAdd]).toEqual([
    text,
    "Répondez avant le 12 décembre à 9 h.",
    true,
    true,
  ]);
  // Said once, over the field; what the shop added on its own isn't called an answer.
  expect(view.written.map(({ who }) => plain(who.text))).toEqual(["Votre message · 10 décembre à 11:30"]);
});

test("what the shop writes is its answer to a question, or a message of its own", () => {
  const step = (kind: "question" | "answer", minute: number) => ({
    kind,
    at: `2026-12-08T11:${String(minute)}:00.000Z`,
    text: "…",
    photos: 0,
  });
  const view = viewOf({
    ...answered,
    history: [...answered.history, step("answer", 10), step("question", 20), step("answer", 30), step("answer", 40)],
  });
  expect(view.written.map(({ who }) => plain(who.text).split(" · ")[0])).toEqual([
    "Question de Mon Bro",
    "Votre réponse",
    "Votre message",
    "Question de Mon Bro",
    "Votre réponse",
    "Votre message",
  ]);
});

test("looked at again: its money blocked again, the decision before it kept, and nothing says who asked (T9)", () => {
  const view = viewOf(again);
  expect(view.title).toBe("Un client a signalé un problème");
  expect(view.money.map(({ text }) => plain(text))).toEqual(["10 000 F CFA bloqués pendant l’examen"]);
  expect(view.written.map(({ who }) => plain(who.text))).toEqual([
    "Question de Mon Bro · 7 décembre à 9 h",
    "Votre réponse · 8 décembre à 10:05",
    "Réponse précédente de Mon Bro · 10 décembre à 11 h",
  ]);
  expect(view.status).toBe("Mon Bro examine de nouveau ce dossier.");
  // Decided again: only what came after the last decision stands under it.
  const kept = viewOf({
    ...agreed,
    history: [...again.history, { kind: "decided", at: "2026-12-11T10:00:00.000Z", text: "Maintenue.", photos: 0 }],
  });
  expect(kept.written).toEqual([]);
});

test("a payment taken back, a payout, a restriction: each its own title, with what the shop said (spec §17)", () => {
  expect(viewOf(takenBack)).toMatchObject({
    title: "Le prestataire a repris un paiement",
    reason: null,
    money: [],
    question: null,
    status: "Mon Bro va examiner ce dossier.",
    mayAdd: true,
  });
  const mine = {
    ...takenBack,
    sale: null,
    history: [{ kind: "opened" as const, at: takenBack.serverTime, text: "Le versement manque.", photos: 0 }],
  };
  const payout = viewOf({ ...mine, kind: "payout", payout: { reference: "T7HK-3WPB", amount: 25_000 } });
  expect([payout.title, plain(payout.about?.title.text ?? ""), plain(payout.about?.line?.text ?? "")]).toEqual([
    "Votre question sur un versement",
    "Versement de 25 000 F CFA",
    "Versement T7HK-3WPB",
  ]);
  expect(payout.written.map(({ who, text }) => [plain(who.text), text])).toEqual([
    ["Votre message · 5 décembre à 10 h", "Le versement manque."],
  ]);
  const restriction = viewOf({ ...mine, kind: "restriction" });
  expect([restriction.title, restriction.about?.title.text, restriction.about?.line]).toEqual([
    "Votre question sur la restriction",
    "Restriction de la boutique",
    null,
  ]);
  expect(viewOf({ ...mine, kind: "sale", sale: takenBack.sale }).title).toBe("Votre question sur une vente");
  // The server opens this one: a plan's buyer didn't come by the last day (FQ135).
  expect(viewOf({ ...mine, kind: "not_collected", sale: takenBack.sale }).title).toBe(
    "Un produit n’a pas été retiré à temps",
  );
  expect(viewOf({ ...mine, kind: null }).title).toBe("Votre dossier avec Mon Bro");
});

test("each problem has its own sentence; for one a later version adds, the title says it alone", () => {
  const said = (["not_supplied", "asked_more", "defective", "different", null] as const).map(
    (problem) => viewOf({ ...asked, problem }).reason,
  );
  expect(new Set(said).size).toBe(5);
  expect(said[4]).toBeNull();
});

test("words brought to what's already written go under it, or stay where they were typed", () => {
  const there = (more: object) => ({ ...EMPTY, ...more });
  const brought = { text: "Bonjour", photoId: "upl_2" };
  expect(joined(EMPTY, brought)).toEqual({ text: "Bonjour", uploadId: "upl_2", lost: null });
  expect(joined(there({ text: " Déjà là \n" }), brought)?.text).toBe("Déjà là\n\nBonjour");
  expect(joined(there({ uploadId: "upl_1" }), { ...brought, photoId: null })?.uploadId).toBe("upl_1");
  // Never two photos, nor more than the contract takes, nor over a try whose answer isn't known.
  expect(joined(there({ uploadId: "upl_1" }), brought)).toBeNull();
  expect(joined(there({ text: "a".repeat(1000 - 9) }), brought)?.text).toHaveLength(1000);
  expect(joined(there({ text: "a".repeat(1000 - 8) }), brought)).toBeNull();
  expect(joined(there({ lost: { text: "Parti", photoId: null, key: "k" } }), brought)).toBeNull();
});
