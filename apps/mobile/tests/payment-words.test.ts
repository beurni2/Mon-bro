// What the payments' pages say (src/payments/paymentWords.ts; Stage 4, slice 2): each state its own words and no
// other's (T34, T41), each sum on a line of its own (T38), the same for every reader (T4).
import { labPayments } from "../fixtures/lab.ts";
import type { PaymentLine, RefundReason, RefundState, TheirPayment, TheirRefund } from "../src/api/payments.ts";
import { tb } from "../src/copy/index.ts";
import { keptCardOf, paymentCardOf, paymentLineOf, paymentViewOf } from "../src/payments/paymentWords.ts";

const plain = (text: string | null | undefined) => text?.replace(/\u2060/gu, "").replace(/\s+/gu, " ");
const pages: Record<string, TheirPayment> = {
  checking: labPayments.checking,
  failed: labPayments.failed,
  deposit: labPayments.deposit,
  full: labPayments.full,
  noPlace: labPayments.noPlace,
  due: labPayments.due,
  partial: labPayments.partial,
  returned: labPayments.returned,
  late: labPayments.late,
  reversed: labPayments.reversed,
  waits: labPayments.waits,
  otherSum: labPayments.otherSum,
};
const view = (one: TheirPayment) => paymentViewOf(one, one.serverTime);
const page = (name: string) => {
  const one = pages[name];
  if (!one) throw new Error(name);
  return view(one);
};
/** All a page says, in its order. */
const said = (one: TheirPayment) => {
  const is = view(one);
  return [
    is.title,
    is.amount.text,
    is.when?.text,
    is.reasonFirst ? is.reason : null,
    is.body,
    ...is.sums.map((row) => `${row.label} ${row.value}`),
    is.reasonFirst ? null : is.reason,
    is.product,
    is.detail,
    is.shop,
    is.kind,
    is.startedAt.text,
    ...is.facts.map((row) => `${row.label} ${row.value}`),
  ]
    .filter(Boolean)
    .map((text) => plain(text));
};
const refund = labPayments.partial.refunds[0];
if (!refund) throw new Error("the fan's refund");

test("each page says where the money is, as handoff 7 draws it (F03 to F07)", () => {
  expect(said(labPayments.checking)).toEqual([
    "Paiement en vérification",
    "3 000 F CFA",
    "Ne paie pas une deuxième fois. Tu peux quitter cette page.",
    "Riz parfumé · Marque du Marché · sac de 25 kg",
    "Alimentation Wend · Pissy",
    "Acompte",
    "Aujourd’hui à 09:50",
    "Moyen de paiement Réseau A",
    "Référence P7QM-4TXD",
  ]);
  expect(said(labPayments.deposit)).toEqual([
    "Acompte confirmé",
    "1 000 F CFA",
    "Prix final 2 500 F CFA",
    "À payer au retrait 1 500 F CFA",
    "Polo en coton · taille M",
    "Maison Awa · Gounghin",
    "2 décembre à 16:20",
    "Moyen de paiement Réseau A",
    "Référence H2VN-8LRS",
  ]);
  expect(said(labPayments.partial).slice(0, 6)).toEqual([
    "Remboursement en cours",
    "5 000 F CFA",
    "Différence à te rembourser sur ton moyen de paiement.",
    "Paiement intégral 15 000 F CFA",
    "Prix final 10 000 F CFA",
    "À payer au retrait 0 F CFA",
  ]);
  expect(said(labPayments.returned).slice(0, 6)).toEqual([
    "Remboursement confirmé",
    "5 000 F CFA remboursés",
    "Aujourd’hui à 14:30",
    "Paiement intégral 15 000 F CFA",
    "Prix final 10 000 F CFA",
    "À payer au retrait 0 F CFA",
  ]);
  expect(said(labPayments.late).slice(0, 5)).toEqual([
    "Remboursement à vérifier",
    "6 000 F CFA",
    "Ce remboursement est en retard. Mon Bro vérifie avec le prestataire.",
    "Paiement intégral 6 000 F CFA",
    "Minimum non atteint",
  ]);
  expect([page("partial").icon, page("returned").icon, page("late").icon, page("checking").icon]).toEqual([
    "clock",
    "check",
    null,
    null,
  ]);
});

test("the states no frame draws, in the same shape", () => {
  expect(said(labPayments.failed).slice(0, 3)).toEqual([
    "Le paiement a échoué",
    "3 000 F CFA",
    "Ta participation n’est pas confirmée.",
  ]);
  expect(said(labPayments.full).slice(0, 3)).toEqual([
    "Paiement confirmé",
    "15 000 F CFA",
    "Ventilateur sur pied 16 pouces",
  ]);
  // Taken too late to have a place: all of it goes back, and why is said once (T35).
  expect(said(labPayments.noPlace).slice(0, 4)).toEqual([
    "Remboursement à venir",
    "3 000 F CFA",
    "Paiement reçu, aucune place disponible",
    "Acompte 3 000 F CFA",
  ]);
  expect(page("noPlace").reason).toBeNull();
  // Before its refund is made, it's never said to be confirmed.
  expect(said({ ...labPayments.noPlace, refunds: [] }).slice(0, 2)).toEqual([
    "Paiement reçu, aucune place disponible",
    "3 000 F CFA",
  ]);
  expect(said(labPayments.reversed).slice(0, 3)).toEqual([
    "Annulé par ton opérateur",
    "1 000 F CFA",
    "Prix final 2 500 F CFA",
  ]);
  // Two refunds: the one to follow is the title's, the other has a line of its own, and they're never one sum (T38).
  // Why is said with the refund it explains, above the other one's line: under it, it read as that one's reason.
  expect(said(labPayments.waits).slice(0, 8)).toEqual([
    "Remboursement à venir",
    "10 000 F CFA",
    "Décision de Mon Bro en ta faveur",
    "Il partira quand la boutique aura rendu l’argent.",
    "Paiement intégral 15 000 F CFA",
    "Prix final 10 000 F CFA",
    "Remboursement confirmé 5 000 F CFA",
    "Ventilateur sur pied 16 pouces",
  ]);
  // Both back: the decision's reason is the 10 000's, and the difference is a line.
  expect(said(labPayments.bothBack).slice(0, 7)).toEqual([
    "Remboursement confirmé",
    "10 000 F CFA remboursés",
    "Aujourd’hui à 09:10",
    "Décision de Mon Bro en ta faveur",
    "Paiement intégral 15 000 F CFA",
    "Prix final 10 000 F CFA",
    "Remboursement confirmé 5 000 F CFA",
  ]);
  // Another sum than asked, and fees: each on its line (T38).
  expect(said(labPayments.otherSum).slice(3, 5)).toEqual(["Frais 100 F CFA", "Montant débité 2 500 F CFA"]);
  expect(page("otherSum").title).toBe("Paiement en vérification");
  // What the partner took is said only when it isn't what was asked.
  expect(page("full").sums).toEqual([]);
  expect(view({ ...labPayments.full, fees: 100, taken: 15_100 }).sums.map((row) => row.label)).toEqual(["Frais"]);
});

test("nothing is « confirmé » or « remboursé » but what the partner confirmed; « en cours », only what it has (T34, T41)", () => {
  const states: RefundState[] = ["to_verify", "due", "in_progress", "confirmed"];
  const reasons: RefundReason[] = [
    "price_difference",
    "minimum_not_met",
    "seller_cancelled",
    "plan_cancelled",
    "buyer_cancelled",
    "not_supplied",
    "no_place",
    "amount_mismatch",
    "not_asked",
    "dispute",
  ];
  const base = { ...labPayments.full, finalPrice: 10_000, balance: 0 };
  const seen = new Set<string>();
  for (const state of states)
    for (const reason of reasons)
      for (const late of [true, false])
        for (const waits of state === "due" ? [true, false] : [false]) {
          const back: TheirRefund = {
            ...refund,
            state,
            reason,
            late,
            waits,
            confirmedAt: state === "confirmed" ? "2026-12-05T09:30:00.000Z" : null,
          };
          const words = said({ ...base, refunds: [back] }).join(" | ");
          seen.add(words);
          expect([words, /remboursés|Remboursement confirmé/u.test(words)]).toEqual([words, state === "confirmed"]);
          expect([words, /en cours/u.test(words)]).toEqual([words, state === "in_progress"]);
          expect([words, /en retard/u.test(words)]).toEqual([words, state === "to_verify" && late]);
          expect([words, /Il partira quand/u.test(words)]).toEqual([words, waits]);
          // Once it's back, nothing says it's still to come (« Différence à te rembourser »).
          expect([words, state === "confirmed" && /à te rembourser/u.test(words)]).toEqual([words, false]);
          expect(words).not.toMatch(/undefined|null|perdu|\{/u);
        }
  expect(seen.size).toBeGreaterThan(20);
  // Being checked, failed or taken back: never confirmed, whatever else came with it.
  const titles = {
    pending: "Paiement en vérification",
    to_verify: "Paiement en vérification",
    failed: "Le paiement a échoué",
    reversed: "Annulé par ton opérateur",
  };
  for (const state of ["pending", "to_verify", "failed", "reversed"] as const) {
    const words = said({ ...labPayments.partial, state }).join(" | ");
    expect([state, /Paiement confirmé|Acompte confirmé/u.test(words)]).toEqual([state, false]);
    expect(view({ ...labPayments.partial, state }).title).toBe(titles[state]);
  }
});

test("the refund to follow is the least settled, and the latest of them", () => {
  const back = (id: string, state: RefundState, amount: number) => ({ ...refund, id, state, amount });
  const title = (...refunds: TheirRefund[]) => {
    const { title: is, amount } = view({ ...labPayments.partial, refunds });
    return `${is} ${plain(amount.text) ?? ""}`;
  };
  const [given, sent, due, unsure] = [
    back("a", "confirmed", 1_000),
    back("b", "in_progress", 2_000),
    back("c", "due", 3_000),
    back("d", "to_verify", 4_000),
  ];
  expect(title(given, sent, due, unsure)).toBe("Remboursement à vérifier 4 000 F CFA");
  expect(title(due, sent, given)).toBe("Remboursement à venir 3 000 F CFA");
  expect(title(given, sent)).toBe("Remboursement en cours 2 000 F CFA");
  expect(title(given, back("e", "confirmed", 5_000))).toBe("Remboursement confirmé 5 000 F CFA remboursés");
});

test("the reason is the top refund's own, said once beside it, whatever the others are", () => {
  const at = "2026-12-05T09:30:00.000Z";
  const back = (id: string, reason: RefundReason, state: RefundState): TheirRefund => ({
    ...refund,
    id,
    reason,
    state,
    confirmedAt: state === "confirmed" ? at : null,
  });
  const why = (...refunds: TheirRefund[]) => {
    const { reason, reasonFirst } = view({ ...labPayments.partial, refunds });
    return { reason, reasonFirst };
  };
  const decided = "Décision de Mon Bro en ta faveur";
  // The difference at the top: the decision's reason isn't its own.
  expect(why(back("a", "price_difference", "to_verify"), back("b", "dispute", "confirmed")).reason).toBeNull();
  // The other one still under way, and two others.
  expect(why(back("a", "price_difference", "in_progress"), back("b", "dispute", "to_verify"))).toEqual({
    reason: decided,
    reasonFirst: true,
  });
  const three = [
    back("a", "price_difference", "confirmed"),
    back("b", "not_supplied", "confirmed"),
    back("c", "dispute", "confirmed"),
  ];
  expect(why(...three)).toEqual({ reason: decided, reasonFirst: true });
  expect(said({ ...labPayments.partial, refunds: three }).filter((words) => words === decided)).toHaveLength(1);
  // Alone, it stays under the sums (F07).
  expect(why(back("b", "dispute", "confirmed"))).toEqual({ reason: decided, reasonFirst: false });
  // Who ended the plan: the shop, or Mon Bro.
  expect(why(back("b", "seller_cancelled", "confirmed")).reason).toBe("La boutique a annulé ce Plan d’offre.");
  const byMonBro = "Mon Bro a annulé ce Plan d’offre.";
  expect(why(back("b", "plan_cancelled", "confirmed")).reason).toBe(byMonBro);
  // Under a refund's own title, in every state: once, and never as if the refund were what's cancelled.
  for (const state of ["due", "in_progress", "to_verify", "confirmed"] as const)
    expect(
      said({ ...labPayments.partial, refunds: [back("b", "plan_cancelled", state)] }).filter((one) =>
        /annul/iu.test(one ?? ""),
      ),
    ).toEqual([byMonBro]);
});

test("a line of Mes paiements: its type, amount, day and state; the one being checked stands out (F02)", () => {
  const line = (one: PaymentLine, now = labPayments.now) => {
    const is = paymentLineOf(one, now);
    return [is.title, is.shop, is.paid.text, is.state.text, is.stands].map((it) =>
      typeof it === "string" ? plain(it) : it,
    );
  };
  expect(labPayments.items.map((one) => line(one))).toEqual([
    [
      "Riz parfumé · Marque du Marché · sac de 25 kg",
      "Alimentation Wend · Pissy",
      "Acompte · 3 000 F CFA · aujourd’hui",
      "Paiement en vérification",
      true,
    ],
    [
      "Ventilateur sur pied 16 pouces",
      "Boutique A · Gounghin",
      "Paiement intégral · 15 000 F CFA · 3 décembre",
      "Remboursement en cours · 5 000 F CFA",
      false,
    ],
    [
      "Polo en coton · taille M",
      "Maison Awa · Gounghin",
      "Acompte · 1 000 F CFA · 2 décembre",
      "Acompte confirmé",
      false,
    ],
    [
      "Huile végétale · Marque du Marché · bidon de 5 L",
      "Boutique A · Gounghin",
      "Paiement intégral · 6 000 F CFA · 1er décembre",
      "Remboursement à vérifier · 6 000 F CFA",
      true,
    ],
  ]);
  const [rice, fan] = labPayments.items;
  if (!rice || !fan) throw new Error("the Lab's payments");
  // The next day, and the next year.
  expect(line(rice, "2026-12-06T00:00:00.000Z")[2]).toBe("Acompte · 3 000 F CFA · 5 décembre");
  expect(line(rice, "2027-01-02T09:00:00.000Z")[2]).toBe("Acompte · 3 000 F CFA · 5 décembre 2026");
  // A refund says nothing of a payment being checked, or taken back since.
  expect(line({ ...fan, state: "to_verify" })[3]).toBe("Paiement en vérification");
  expect(line({ ...fan, state: "reversed" })[3]).toBe("Annulé par ton opérateur");
  expect(line({ ...fan, refund: { state: "confirmed", amount: 5_000 } })[3]).toBe(
    "Remboursement confirmé · 5 000 F CFA",
  );
  expect(plain(paymentLineOf(rice, labPayments.now).paid.spoken)).toBe(
    "Acompte · 3000 francs CFA · samedi 5 décembre 2026 à 09:50",
  );
});

test("Accueil's card says the amount, or, without a connection, only the reference, letter by letter for a screen reader", () => {
  expect(plain(paymentCardOf(labPayments.checking).line.text)).toBe("Acompte · 3 000 F CFA");
  const kept = keptCardOf(labPayments.kept);
  expect([plain(kept.line.text), kept.line.spoken, kept.simulated]).toEqual([
    "Référence · P7QM-4TXD",
    "Référence · P 7 Q M, 4 T X D",
    true,
  ]);
  expect(page("checking").facts.at(-1)?.spoken).toBe("P 7 Q M, 4 T X D");
  expect(tb("payments.simulated")).toBe("Simulation — aucun argent réel");
});

test("taken back once the plan had its final price: the payment says no more than that, its plan's page the rest (T34, T36)", () => {
  const taken = labPayments.reversed;
  expect(view({ ...taken, finalPrice: null }).body).toBe(tb("payments.notIn"));
  expect(view({ ...taken, finalPrice: 10_000 }).body).toBeNull();
});
