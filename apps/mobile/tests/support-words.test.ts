// B30's words (src/requests/supportWords.ts; docs/plans/stage-2-app-support.md), from the Lab's case
// in each state (fixtures/lab.ts `labSupport`): the hold said only while it holds, the history in
// order, the money as answered (T35), references and dates heard in full (T4), and what the buyer may
// still do.
import { labPaymentCases, labPayments, labPickup, labReceipt, labSupport } from "../fixtures/lab.ts";
import { PAYMENT_PROBLEMS } from "../src/api/shapes.ts";
import { caseAbout, standingCase, type CaseSummary, type OwnCase } from "../src/api/support.ts";
import { tb } from "../src/copy/index.ts";
import {
  caseLineOf,
  caseListOf,
  caseViewOf,
  intentAbout,
  openedOnOf,
  paymentAbout,
  problemChoices,
  purchaseAbout,
  reservationAbout,
} from "../src/requests/supportWords.ts";

/** Word joiners out, no-break spaces as spaces: what's read, not how it breaks. */
const plain = (words: string | undefined | null) =>
  (words ?? "").replace(/\u2060/gu, "").replace(/[\u00A0\u202F]/gu, " ");
const viewOf = (one: OwnCase) => caseViewOf(one, Date.parse(one.serverTime));

test("what it's about, before it's sent: the reservation's amount due, or what the counter took", () => {
  const pickup = reservationAbout(labPickup.reservation);
  expect(plain(pickup.reference.text)).toBe("Réservation R3K8-4TXD");
  expect(pickup.reference.spoken).not.toContain("R3K8");
  expect(plain(pickup.line)).toBe("Hisense 43″ Smart TV Wi-Fi · Wend Électronique · Pissy");
  expect(pickup.money.map((row) => [row.label, plain(row.value)])).toEqual([["À payer au retrait", "125 000 F CFA"]]);
  expect(pickup.note).toBe(tb("support.noOnline"));
  const purchase = purchaseAbout(labReceipt.purchase);
  expect(purchase?.money.map((row) => row.label)).toEqual(["Payé au comptoir"]);
  expect(purchase?.note).toBe(tb("support.noOnline"));
  expect(plain(purchase?.reference.text)).toBe("Achat R3K8-4TXD");
  expect(purchaseAbout({ ...labReceipt.purchase, receipt: null })).toBeNull();
  // What was paid online, once a payment exists, is a labelled row like the other, never a bare amount.
  const { receipt } = labReceipt.purchase;
  const online = purchaseAbout({ ...labReceipt.purchase, receipt: { ...receipt, paidOnline: 5000 } });
  expect(online?.money.map((row) => [row.label, plain(row.value)]).at(-1)).toEqual(["Payé en ligne", "5 000 F CFA"]);
  expect(online?.note).toBeNull();
});

test("just sent, then in review: the hold is said while the case holds the pickup, and not after", () => {
  const sent = viewOf(labSupport.opened);
  expect(sent.badge).toBe("Dossier envoyé");
  expect(sent.status).toMatchObject({ title: "Ton dossier est enregistré", body: tb("support.holdBody") });
  expect(plain(sent.status?.line?.text)).toBe("Ouvert le 3 décembre à 11:10");
  expect(plain(openedOnOf(labSupport.opened, Date.parse(labSupport.opened.serverTime)).spoken)).toContain(
    "jeudi 3 décembre 2026",
  );
  const review = viewOf(labSupport.review);
  expect(review.badge).toBe("Pris en charge");
  expect(review.status).toMatchObject({ title: "L’assistance examine ton dossier", body: tb("support.holdBody") });
  for (const one of [labSupport.opened, labSupport.review])
    expect(viewOf({ ...one, onHold: false }).status?.body).toBeNull();
  expect([review.mayAdd, review.mayContest]).toEqual([true, false]);
  expect(plain(review.title.text)).toBe("Ton dossier C2XL-9PDF");
  expect(review.title.spoken).not.toContain("C2XL");
  expect(review.about.map((line) => plain(line.text))).toEqual([
    "Réservation R3K8-4TXD · Hisense 43″ Smart TV Wi-Fi",
    "Wend Électronique · Pissy",
  ]);
});

test("the history is in order, the latest step under way until the case is resolved (F53, F54)", () => {
  const steps = viewOf(labSupport.review).steps;
  expect(steps.map((step) => [plain(step.when.text), step.title, step.done])).toEqual([
    ["3 décembre à 11:10", "Dossier envoyé", true],
    ["3 décembre à 11:15", "Preuve reçue", true],
    ["3 décembre à 11:30", "Pris en charge", true],
    ["3 décembre à 11:32", "Message de l’assistance", false],
  ]);
  expect(steps[0]?.lines).toEqual([labSupport.text]);
  expect(steps[1]?.lines).toEqual(["Photo jointe au dossier."]);
  expect(viewOf(labSupport.resolved).steps.every((step) => step.done)).toBe(true);
  expect(viewOf(labSupport.resolved).steps.at(-1)?.title).toBe("Décision enregistrée");
  const two = {
    ...labSupport.opened,
    history: [{ kind: "opened" as const, at: "2026-12-03T11:10:00.000Z", text: "Vu.", photos: 2 }],
  };
  expect(viewOf(two).steps[0]?.lines).toEqual(["Vu.", "2 photos jointes au dossier."]);
});

test("resolved: what was decided, when, the money as the server answered it, and the code's end (F54)", () => {
  const view = viewOf(labSupport.resolved);
  expect(view.badge).toBe("Résolu");
  expect(view.status).toMatchObject({
    title: "Ta réservation a été annulée",
    body: "Le produit ne correspondait pas à l’offre. L’achat n’a pas été remis.",
  });
  expect(plain(view.status?.line?.text)).toBe("Décision du 3 décembre à 12:30");
  expect(view.consequences?.rows.map((row) => [row.label, plain(row.value)])).toEqual([
    ["Payé en ligne", "0 F CFA"],
    ["Payé au comptoir", "0 F CFA"],
    ["Remboursement dû", "0 F CFA"],
  ]);
  expect(view.consequences?.lines.map((line) => line.text)).toEqual([tb("support.codeOver")]);
  expect([view.mayAdd, view.mayContest]).toEqual([false, true]);
});

test("a pickup allowed again names its new deadline alone, during an appeal too, and only while it's to collect (FQ72, FQ73)", () => {
  // The server answers the amounts of every reservation: none of them is what this decision changed.
  expect(labSupport.lifted.resolution.money).not.toBeNull();
  const view = viewOf(labSupport.lifted);
  expect(view.status?.title).toBe("Ton retrait peut reprendre");
  expect(view.consequences?.rows).toEqual([]);
  expect(view.consequences?.lines.map((line) => plain(line.text))).toEqual(["À retirer avant le 5 décembre à 18 h"]);
  const contested = viewOf({ ...labSupport.appealed, resolution: labSupport.lifted.resolution });
  expect(contested.status?.title).toBe("Recours reçu");
  expect(contested.consequences).toEqual(view.consequences);
  expect(caseViewOf(labSupport.lifted, Date.parse(labSupport.lifted.serverTime), false).consequences).toBeNull();
});

test("a case only closed shows amounts where there are some, as the server answered them (T35)", () => {
  const closed = (money: { paidOnline: number; paidAtCounter: number; refundDue: number } | null) =>
    viewOf({
      ...labSupport.lifted,
      resolution: { ...labSupport.lifted.resolution, outcome: "closed", newDeadline: null, money },
    });
  expect(closed(null).status?.title).toBe("Ton dossier est clos");
  expect(closed(null).consequences).toBeNull();
  expect(closed({ paidOnline: 0, paidAtCounter: 0, refundDue: 0 }).consequences).toBeNull();
  const counter = closed({ paidOnline: 0, paidAtCounter: 125000, refundDue: 0 }).consequences;
  expect(counter?.rows.map((row) => plain(row.value))).toEqual(["0 F CFA", "125 000 F CFA", "0 F CFA"]);
});

test("the appeal: the decision contested, the appeal, « Recours reçu »; once answered, the answer, and no second one (F55, FQ72)", () => {
  const view = viewOf(labSupport.appealed);
  expect(view.badge).toBe("Recours en cours");
  expect(view.appeal?.contested.title).toBe("Ta réservation a été annulée");
  expect(view.appeal?.statement).toBe(labSupport.appealText);
  expect(plain(view.appeal?.sent.text)).toBe("Envoyé le 3 décembre à 13 h");
  expect(view.status).toMatchObject({ title: "Recours reçu", body: tb("support.appealBodyCancelled") });
  expect(view.consequences).toBeNull();
  expect(view.steps.at(-1)).toMatchObject({ title: "Recours envoyé", lines: [tb("support.appealKept")], done: false });
  expect([view.mayAdd, view.mayContest]).toEqual([true, false]);
  const other = viewOf({
    ...labSupport.appealed,
    resolution: { ...labSupport.lifted.resolution },
  });
  expect(other.status?.body).toBe(tb("support.appealBody"));
  const answered = viewOf(labSupport.answered);
  expect(answered.status).toBeNull();
  expect(answered.appeal?.answer?.text).toMatch(/^Nous avons réexaminé/u);
  expect(plain(answered.appeal?.answer?.line?.text)).toBe("Réponse du 3 décembre à 16 h");
  expect(answered.consequences?.rows).toHaveLength(3);
  expect([answered.mayAdd, answered.mayContest]).toEqual([false, false]);
});

test("a case about nothing in particular has no subject line", () => {
  expect(viewOf({ ...labSupport.opened, subject: null }).about).toEqual([]);
});

test("a request, by its reference and product alone (T8), and Moi's list: open, then decided, in the server's order", () => {
  const about = intentAbout(labSupport.request);
  expect(plain(about.reference.text)).toBe(`Recherche ${labSupport.request.reference}`);
  expect(about).toMatchObject({ line: labSupport.request.title, money: [], note: null });

  const { open, decided } = caseListOf(labSupport.list, Date.parse(labSupport.listAt));
  expect(open.map((one) => one.id)).toEqual(["cas_tv43_wend", "cas_retiree"]);
  expect(decided.map((one) => one.id)).toEqual(["cas_ventilo", "cas_question"]);
  const [pickup, request] = open;
  expect(plain(pickup?.title.text)).toBe("Dossier C2XL-9PDF");
  expect(pickup?.badge).toBe("Pris en charge");
  expect(pickup?.held).toBe("Retrait suspendu");
  expect(pickup?.about.map((line) => plain(line.text))).toEqual([
    "Réservation R3K8-4TXD · Hisense 43″ Smart TV Wi-Fi",
    "Wend Électronique · Pissy",
  ]);
  expect(plain(pickup?.opened.text)).toBe("Ouvert le 3 décembre à 11:10");
  // Heard as one: the state, the hold, the reference letter by letter, what it's about, the full date.
  expect(plain(pickup?.spoken)).toMatch(
    /^Pris en charge\. Retrait suspendu\. Dossier C 2 X L, .*Hisense.*Pissy\. Ouvert le /u,
  );
  // A request has no branch, and holds nothing.
  expect(request?.about).toHaveLength(1);
  expect(request?.held).toBeNull();
  // About nothing in particular: its reference and its date.
  expect(decided[1]?.about).toEqual([]);
  // An appeal under examination is still open.
  const [first] = labSupport.list;
  if (!first) throw new Error("the list has cases");
  const appealed = caseListOf([{ ...first, state: "appealed", onHold: false }], Date.parse(labSupport.listAt));
  expect([appealed.open.length, appealed.decided.length]).toEqual([1, 0]);
});

test("the case behind a reservation: the one that holds it, else one standing, else the latest decided", () => {
  const one = (id: string, more: Partial<CaseSummary>): CaseSummary => ({
    id,
    reference: "C2XL-9PDF",
    kind: "pickup_problem",
    state: "open",
    subject: { type: "reservation", id: "res_1", reference: null, title: "Polo", branch: null },
    payment: null,
    onHold: false,
    openedAt: "2026-12-03T11:10:00.000Z",
    ...more,
  });
  const elsewhere = one("cas_0", {
    subject: { type: "reservation", id: "res_2", reference: null, title: "Polo", branch: null },
  });
  const standing = one("cas_1", { state: "appealed" });
  const holding = one("cas_2", { onHold: true });
  const old = one("cas_3", { state: "resolved", openedAt: "2026-12-01T11:10:00.000Z" });
  const recent = one("cas_4", { state: "resolved", openedAt: "2026-12-02T11:10:00.000Z" });
  expect(standingCase([elsewhere, standing, holding, old], "res_1")?.id).toBe("cas_2");
  expect(standingCase([elsewhere, standing, old], "res_1")?.id).toBe("cas_1");
  expect(standingCase([elsewhere, old, recent], "res_1")).toBeNull();
  expect(caseAbout([elsewhere, old, recent], "res_1")?.id).toBe("cas_4");
  expect(caseAbout([elsewhere], "res_1")).toBeNull();
  // One a plan made is helped through its payment: the case that holds it, else the one that gave the money back, before
  // any other about the same payment (FQ130).
  const about = (id: string, more: Partial<CaseSummary>, givenBack = false) =>
    one(id, {
      subject: null,
      payment: {
        id: "pay_1",
        reference: "P7QM-4TXD",
        problem: "not_supplied",
        title: "Polo",
        branch: { name: "Maison Awa", zone: "Gounghin" },
        simulated: true,
        givenBack,
        waits: false,
      },
      ...more,
    });
  const refund = about("cas_5", { openedAt: "2026-12-04T11:10:00.000Z" });
  const shop = about("cas_6", { onHold: true });
  const decided = about("cas_7", { state: "resolved" }, true);
  expect(caseAbout([refund, shop, decided], "pay_1")?.id).toBe("cas_6");
  expect(caseAbout([refund, decided], "pay_1")?.id).toBe("cas_7");
  expect(caseAbout([elsewhere, refund], "pay_1")?.id).toBe("cas_5");
  expect(caseAbout([refund, shop], "res_1")).toBeNull();
  expect(plain(caseLineOf(holding, Date.parse("2026-12-03T12:00:00.000Z")).text)).toBe(
    "Dossier C2XL-9PDF · ouvert le 3 décembre à 11:10",
  );
});

describe("a case about a payment (Stage 4, slice 3)", () => {
  const { open, decided } = labPaymentCases;

  test("what the form shows: our reference, the product and its shop, what was paid; and each problem in words", () => {
    const about = paymentAbout(labPayments.partial);
    expect(plain(about.reference.text)).toBe("Paiement B3KT-7WQE");
    expect(plain(about.line)).toBe("Ventilateur sur pied 16 pouces · Boutique A · Gounghin");
    expect(about.money.map(({ label, value }) => [label, plain(value)])).toEqual([
      ["Paiement intégral", "15 000 F CFA"],
    ]);
    expect(about).toMatchObject({ note: null, simulated: true });
    expect(paymentAbout({ ...labPayments.partial, simulated: false }).simulated).toBe(false);
    const said = problemChoices(PAYMENT_PROBLEMS).map(({ label }) => label);
    expect(new Set(said).size).toBe(PAYMENT_PROBLEMS.length);
  });

  test("the case: its payment, the shop, the problem, and no word of a pickup", () => {
    const view = viewOf(open);
    expect(view.about.map(({ text }) => plain(text))).toEqual([
      "Paiement D9CW-3ZFA · Huile végétale · Marque du Marché · bidon de 5 L",
      "Boutique A · Gounghin",
      "Je n’ai pas reçu mon remboursement",
    ]);
    expect(view).toMatchObject({ simulated: true, consequences: null, mayAdd: true, mayContest: false });
    expect(view.status?.body).toBeNull();
    // One this version doesn't know isn't said.
    expect(viewOf({ ...open, payment: { ...open.payment, problem: null } }).about).toHaveLength(2);
  });

  test("a decision: for the buyer, what goes back and what it waits for; for the shop, no sum at all", () => {
    const rows = (one: OwnCase) => viewOf(one).consequences?.rows.map(({ label, value }) => [label, plain(value)]);
    const lines = (one: OwnCase) => viewOf(one).consequences?.lines.map(({ text }) => text);
    const waits = "Il partira quand la boutique aura rendu l’argent.";
    expect(viewOf(decided).status?.title).toBe("Décision de Mon Bro en ta faveur");
    expect(rows(decided)).toEqual([
      ["Payé en ligne", "15 000 F CFA"],
      ["Payé au comptoir", "0 F CFA"],
      ["Remboursement décidé", "10 000 F CFA"],
    ]);
    expect(lines(decided)).toEqual([waits]);
    expect(lines({ ...decided, payment: { ...decided.payment, waits: false } })).toEqual([]);

    const supplied: OwnCase = {
      ...decided,
      payment: { ...decided.payment, givenBack: false, waits: false },
      resolution: { ...decided.resolution, money: { ...decided.resolution.money, refundDue: 0 } },
    };
    expect(viewOf(supplied).status?.title).toBe("Ton dossier est clos");
    // Nothing goes back by this decision, whatever else the payment is still owed: its page alone says that (T34).
    expect(viewOf(supplied).consequences).toBeNull();
    expect(
      viewOf({ ...supplied, resolution: { ...supplied.resolution, money: null } as never }).consequences,
    ).toBeNull();
    // Contested: the decision keeps its words.
    const appeal = { statement: "…", sentAt: decided.serverTime, answer: null, answeredAt: null };
    expect(viewOf({ ...decided, state: "appealed", appeal }).appeal?.contested.title).toBe(
      "Décision de Mon Bro en ta faveur",
    );
  });

  test("Moi's list names the payment, its shop and the problem, and says once that the money is simulated", () => {
    const list = caseListOf(labPaymentCases.list, Date.parse(decided.serverTime));
    expect(list.simulated).toBe(true);
    expect(list.open[0]?.about.map(({ text }) => plain(text))).toEqual([
      "Paiement D9CW-3ZFA · Huile végétale · Marque du Marché · bidon de 5 L",
      "Boutique A · Gounghin",
      "Je n’ai pas reçu mon remboursement",
    ]);
    expect(list.open[0]?.spoken).toContain("Je n’ai pas reçu mon remboursement");
    expect(caseListOf(labSupport.list, Date.parse(labSupport.listAt)).simulated).toBe(false);
  });
});
