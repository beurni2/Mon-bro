// The shop's money in words (src/pro/moneyWords.ts; M18; Stage 4, slice 4): each sum as sent, the parts at 0 left out,
// why a sale is blocked, and what's said once for all of them (T34, T38, T42, T43).
import { labMoney } from "../fixtures/lab.ts";
import type { HoldReason, ShopMoney } from "../src/api/shopMoney.ts";
import * as words from "../src/pro/moneyWords.ts";
import type { MoneyRow } from "../src/pro/moneyWords.ts";

const { now } = labMoney;
const moneyViewOf = (read: Parameters<typeof words.moneyViewOf>[0], at = now) => words.moneyViewOf(read, at);
const blockedViewOf = (read: Parameters<typeof words.blockedViewOf>[0], at = now) => words.blockedViewOf(read, at);

const plain = (text: string) => text.replace(/\u2060/gu, "").replace(/\s+/gu, " ");
const lines = (rows: readonly (MoneyRow | null)[]) =>
  rows.flatMap((one) => (one ? [`${plain(one.label)} · ${plain(one.value)}`] : []));
const money = (sums: Partial<ShopMoney["sums"]>, more: Partial<ShopMoney> = {}): ShopMoney => ({
  ...labMoney.drawn,
  ...more,
  sums: { ...labMoney.drawn.sums, ...sums },
});

test("the two totals over what they're made of, then what isn't the shop's (F08)", () => {
  const view = moneyViewOf(labMoney.drawn);
  expect(plain(view.atPartner.text)).toBe("180 000 F CFA");
  expect(lines([...view.parts, view.blocked])).toEqual([
    "Prêt à verser · 40 000 F CFA",
    "En attente · 120 000 F CFA",
    "Bloqué · 20 000 F CFA",
  ]);
  expect(plain(view.wait ?? "")).toBe("Peut être versé 48 heures après le retrait.");
  expect(plain(view.paidOut.text)).toBe("165 000 F CFA");
  expect(lines(view.payouts)).toEqual(["7 décembre · 120 000 F CFA", "24 novembre · 45 000 F CFA"]);
  expect(lines(view.apart)).toEqual(["Plans d’offre en cours · 9 000 F CFA", "À rembourser aux clients · 6 000 F CFA"]);
  expect([view.simulated, view.none, view.wide]).toEqual([true, false, []]);
});

test("a payout of the day says « Aujourd’hui », and one on its way has its line", () => {
  const view = moneyViewOf(
    money({ onItsWay: 25_000 }, { payouts: [{ id: "p", amount: 1_000, paidAt: "2026-12-08T09:00:00.000Z" }] }),
  );
  expect(lines(view.payouts)).toEqual(["Aujourd’hui · 1 000 F CFA"]);
  expect(lines(view.parts)).toContain("En cours de versement · 25 000 F CFA");
});

test("« Aujourd’hui » is the server's day now, not the day of the last answer (T1, T52)", () => {
  const read = money({}, { payouts: [{ id: "p", amount: 1_000, paidAt: "2026-12-08T23:10:00.000Z" }] });
  expect(lines(moneyViewOf(read, "2026-12-08T23:30:00.000Z").payouts)).toEqual(["Aujourd’hui · 1 000 F CFA"]);
  expect(lines(moneyViewOf(read, "2026-12-09T02:30:00.000Z").payouts)).toEqual(["8 décembre · 1 000 F CFA"]);
  const sales = [{ ...labMoney.blocked.sales[0], collectedAt: "2026-12-08T23:10:00.000Z" }] as never;
  const collected = (at: string) =>
    plain(blockedViewOf({ ...labMoney.blocked, sales }, at).sales[0]?.collected.text ?? "");
  expect(collected("2026-12-08T23:30:00.000Z")).toBe("Retiré aujourd’hui à 23:10");
  expect(collected("2026-12-09T02:30:00.000Z")).toBe("Retiré le 8 décembre à 23:10");
});

test("while something holds every payout, nothing says when one will leave (T42)", () => {
  const view = moneyViewOf(labMoney.held);
  expect(view.wide).toEqual(["Les versements attendent que votre compte de versement soit prêt."]);
  expect(lines(view.parts)).toContain("En attente · 120 000 F CFA");
  expect(view.wait).toBeNull();
});

test("the sums are shown as sent, whatever they add up to (T38)", () => {
  const view = moneyViewOf(money({ atPartner: 7, ready: 40_000, paidOut: 3 }));
  expect([view.atPartner.text, view.paidOut.text].map(plain)).toEqual(["7 F CFA", "3 F CFA"]);
  expect(lines(view.parts)[0]).toBe("Prêt à verser · 40 000 F CFA");
});

test("a part at 0 isn't drawn, nor the 48 hours when nothing waits; both totals stay", () => {
  const view = moneyViewOf(money({ atPartner: 0, ready: 0, waiting: 0, blocked: 0, undecided: 0, toGiveBack: 0 }));
  expect([view.parts, view.wait, view.blocked, view.apart]).toEqual([[], null, null, []]);
  expect(plain(view.atPartner.text)).toBe("0 F CFA");
  expect(view.none).toBe(false);
});

test("no sum anywhere is said in one sentence; any one of the five is enough not to", () => {
  expect(moneyViewOf(labMoney.none).none).toBe(true);
  // A new shop has no payout account yet: nothing is held, so nothing says so.
  const held = { ...labMoney.none.sums, wide: ["account_not_verified" as const] };
  expect(moneyViewOf({ ...labMoney.none, sums: held })).toMatchObject({ none: true, wide: [] });
  for (const sum of ["atPartner", "paidOut", "undecided", "toGiveBack", "toReturn"] as const)
    expect([sum, moneyViewOf({ ...labMoney.none, sums: { ...labMoney.none.sums, [sum]: 1 } }).none]).toEqual([
      sum,
      false,
    ]);
});

test("what the shop has to give back: its sum as sent, and each debt with the reference to give (FQ128)", () => {
  expect(moneyViewOf(labMoney.drawn).owes).toBeNull();
  const one = moneyViewOf(labMoney.owes).owes;
  expect(plain(one?.amount.text ?? "")).toBe("10 000 F CFA");
  // One alone isn't said twice.
  expect(one?.debts.map(({ sale, amount, reference }) => [plain(sale.text), amount, plain(reference.text)])).toEqual([
    ["Vente V5KD-8HWN", null, "Référence à donner : R6YB-2KVN"],
  ]);
  expect(one?.debts[0]?.reference.spoken).toContain("R 6 Y B");
  const debts = [
    { reference: "R6YB-2KVN", sale: "V5KD-8HWN", amount: 10_000 },
    { reference: "K8PM-4TCX", sale: "H6WN-2PQD", amount: 2_500 },
  ];
  const two = moneyViewOf(money({ toReturn: 9, debts })).owes;
  expect(plain(two?.amount.text ?? "")).toBe("9 F CFA");
  expect(two?.debts.map(({ amount }) => plain(amount?.text ?? ""))).toEqual(["10 000 F CFA", "2 500 F CFA"]);
});

test("each sale's reason, and that the others are paid as usual (F09, T42)", () => {
  const view = blockedViewOf(labMoney.blocked);
  expect(view.said).toEqual(["Vos autres ventes sont versées normalement."]);
  expect(
    view.sales.map((one) => [one.title, one.amount.text, one.collected.text, one.reference.text].map(plain)),
  ).toEqual([
    ["Ventilateur sur pied 16 pouces", "10 000 F CFA", "Retiré le 5 décembre à 11 h", "Vente V5KD-8HWN"],
    ["Ventilateur sur pied 16 pouces", "10 000 F CFA", "Retiré le 5 décembre à 15:20", "Vente H6WN-2PQD"],
  ]);
  expect(view.sales.map(({ reasons }) => reasons)).toEqual([
    ["Un client a signalé un problème."],
    ["Le prestataire indique un autre montant. Mon Bro vérifie."],
  ]);
  expect(plain(view.sales[0]?.collected.spoken ?? "")).toBe("Retiré le samedi 5 décembre 2026 à 11 h");
  expect(view.sales[0]?.reference.spoken).toContain("V 5 K D");
});

test("what blocks every sale is said once, in place of the others being paid, and each keeps its own reason", () => {
  const view = blockedViewOf(labMoney.blockedAll);
  expect(view.said).toEqual(["Les versements attendent la fin de la restriction de votre boutique."]);
  expect(view.sales.map(({ reasons }) => reasons)).toEqual([
    ["Un remboursement n’est pas encore terminé sur cette vente."],
    [],
  ]);
  expect(view.sales[1]?.collected.text).toBe("Pas encore retiré");
  // The page of the sums says it too, and no page says the other sales are paid.
  expect(moneyViewOf({ ...labMoney.drawn, sums: labMoney.blockedAll.sums }).wide).toEqual(view.said);
});

test("every reason has its words, one of a later version included; none says that money left or came back (T34, T41)", () => {
  const of = (reasons: HoldReason[], wide: ShopMoney["sums"]["wide"] = []) =>
    blockedViewOf({
      ...labMoney.blocked,
      sums: { ...labMoney.blocked.sums, wide },
      sales: labMoney.blocked.sales.map((one) => ({ ...one, reasons })),
    });
  const all: HoldReason[] = [
    "dispute",
    "partner_difference",
    "account_not_verified",
    "shop_restricted",
    "refund_open",
    null,
  ];
  const said = all.map((reason) => of([reason]).sales[0]?.reasons);
  expect(new Set(said.flat()).size).toBe(all.length);
  expect(said.at(-1)).toEqual(["Mon Bro vérifie cette vente."]);
  expect(of([null], [null]).said).toEqual(["Mon Bro vérifie vos versements."]);
  for (const words of said.flat()) expect(words).not.toMatch(/remboursé|réglé|en cours|versé\b/u);
  // The same reason twice is said once.
  expect(of([null, null]).sales[0]?.reasons).toHaveLength(1);
});

test("nothing blocked any more: neither a sum nor a promise about the others", () => {
  expect(blockedViewOf(labMoney.blockedNone)).toMatchObject({ none: true, said: [], sales: [] });
  // Every payout held, but no sale waits yet: the first page says why.
  const held = blockedViewOf({
    ...labMoney.blockedNone,
    sums: { ...labMoney.blockedNone.sums, wide: ["shop_restricted"] },
  });
  expect(held).toMatchObject({ none: true, said: [] });
});
