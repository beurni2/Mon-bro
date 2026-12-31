// The counter's words (slice 8b; docs/plans/stage-2-app-counter.md): where a purchase stands
// as of the server's time (T1), what each card and M17's handover say, the code and the receipt
// number as typed, and F35's receipt. The fixtures are the Lab's (fixtures/lab.ts `labCounter`).
import { formatAmount } from "@monbro/domain/format";

import { labCounter } from "../fixtures/lab.ts";
import type { CounterPurchase } from "../src/api/purchases.ts";
import { tp } from "../src/copy/index.ts";
import { shownReference, spokenReference } from "../src/ui/reference.ts";
import {
  boardStateAt,
  cannotOf,
  codeOf,
  handoverOf,
  isLate,
  lastTryOf,
  orderOf,
  overOf,
  planCardsOf,
  purchaseCardOf,
  RECEIPT_LENGTH,
  receiptNumberOf,
  receiptOf,
  tooManyOf,
} from "../src/pro/counterWords.ts";

const NBSP = String.fromCharCode(0xa0);
const now = Date.parse(labCounter.now);
const [ready, collected, held] = labCounter.board as unknown as [
  (typeof labCounter.board)[number],
  (typeof labCounter.board)[number],
  (typeof labCounter.board)[number],
];

test("a purchase's place is the server's time's: past its deadline unheld it has ended, a case keeps it held (T1)", () => {
  expect(boardStateAt(ready, now)).toBe("ready");
  expect(boardStateAt(collected, now)).toBe("collected");
  expect(boardStateAt(held, now)).toBe("held");
  // At the deadline's instant it has ended: the window is open before it, never at it.
  const deadline = Date.parse(ready.deadline);
  expect(boardStateAt(ready, deadline - 1)).toBe("ready");
  expect(boardStateAt(ready, deadline)).toBe("ended");
  // A case holds it past its deadline: the case decides, it stays.
  expect(boardStateAt(held, Date.parse(held.deadline) + 3_600_000)).toBe("held");
  expect(boardStateAt({ ...ready, state: "cancelled" }, now)).toBe("ended");
  expect(boardStateAt({ ...collected, deadline: "2026-11-01T00:00:00.000Z" }, now)).toBe("collected");
});

test("a plan's cards: those to hand over in the server's order, then what a case holds; one ended or handed over isn't there", () => {
  const lapsed = { ...ready, id: "pur_lapsed", deadline: "2026-12-02T14:59:59.000Z" };
  const second = { ...ready, id: "pur_second", deadline: "2026-12-03T16:00:00.000Z" };
  const cards = planCardsOf([held, ready, second, lapsed, collected], now);
  expect(cards.map((card) => card.id)).toEqual([ready.id, second.id, held.id]);
  expect(planCardsOf([], now)).toEqual([]);
});

test("a card to hand over names the amount to collect and its deadline; a handed-over one when, and opens its receipt", () => {
  const toHand = purchaseCardOf(ready, now);
  expect(toHand.title).toBe(ready.title);
  expect(toHand.photo).toBeNull();
  expect(toHand.line).toBe(`Taille M · coton · Neuf · quantité${NBSP}1`);
  expect(toHand.amount?.text).toBe(`${formatAmount(2_500)} à encaisser`);
  expect(toHand.time?.text).toBe(`Retrait avant le 3${NBSP}décembre à 14${NBSP}h`);
  // Nothing left to pay is said in words, never « 0 F CFA à encaisser ».
  expect(purchaseCardOf({ ...ready, amountDue: 0 }, now).amount?.text).toBe(tp("sales.nothingDue"));
  expect(toHand.opens).toBe(tp("reservations.open"));
  expect(toHand.held).toBeNull();

  const done = purchaseCardOf(collected, now);
  expect([toHand.status, done.status]).toEqual([null, tp("reservations.badges.collected")]);
  expect(done.amount).toBeNull();
  expect(done.time?.text).toBe(`Remis le 2${NBSP}décembre à 14:10`);
  expect(done.time?.spoken).toBe("Remis le mercredi 2\u00a0décembre\u00a02026 à 14:10");
  expect(done.opens).toBe(tp("counter.openReceipt"));
  // Handed over without its time in the answer: no line rather than a guessed one.
  expect(purchaseCardOf({ ...collected, handedOverAt: null }, now).time).toBeNull();
});

test("a card has its product's catalog photo, when it has one", () => {
  const image = { kind: "exact" as const, alt: "Polo en coton", url: "https://images.example/polo.jpg" };
  expect(purchaseCardOf({ ...ready, image }, now).photo).toEqual(image);
});

test("a held card says not to hand it over, once, and no deadline (F32)", () => {
  const card = purchaseCardOf(held, now);
  expect(card.held).toBe(tp("sales.held"));
  expect(card.time).toBeNull();
  expect(card.line).toBe(`Taille S · coton · Neuf · quantité${NBSP}1`);
  for (const words of [held.title, tp("sales.held")]) expect(card.spoken.split(words)).toHaveLength(2);
});

test("one that ended says it's over, with nothing to collect", () => {
  const card = purchaseCardOf({ ...ready, state: "cancelled" }, now);
  expect([card.status, card.amount, card.time]).toEqual([tp("reservations.badges.over"), null, null]);
  // Its own time passed while it was on screen: that much is known.
  expect(purchaseCardOf(ready, Date.parse(ready.deadline) + 1).status).toBe(tp("reservations.badges.expired"));
});

test("the code is the six digits typed or pasted, whatever else comes with them", () => {
  expect(codeOf("58 31 04")).toBe("583104");
  expect(codeOf("583-104")).toBe("583104");
  expect(codeOf("5831049")).toBe("583104");
  expect(codeOf("abc")).toBe("");
  // Only the digits 0 to 9: a full-width digit isn't one the server would read.
  expect(codeOf("５８３１０４")).toBe("");
});

test("the shop's receipt number is sent trimmed, at most the contract's 40 signs", () => {
  expect(receiptNumberOf("  A-3218 ")).toBe("A-3218");
  expect(receiptNumberOf("   ")).toBe("");
  expect(receiptNumberOf("x".repeat(RECEIPT_LENGTH + 5))).toHaveLength(40);
});

test("M17's handover names what to collect, what was paid online, and asks the receipt number only when money is due", () => {
  const view = handoverOf(labCounter.ready, now);
  expect(view.head.text).toBe(
    tp("counter.handover.head", {
      reference: shownReference("R3K8-4TXD"),
      title: labCounter.ready.title,
      line: `Taille M · coton · Neuf · quantité${NBSP}1`,
    }),
  );
  expect(view.due.text).toBe(formatAmount(2_500));
  expect(view.paidOnline.text).toBe(formatAmount(0));
  expect(view.needsReceipt).toBe(true);
  expect(view.ack.text).toBe(`J’ai encaissé ${formatAmount(2_500)} et je remets le produit au client.`);
  const nothingDue = handoverOf({ ...labCounter.ready, amountDue: 0 }, now);
  expect(nothingDue.needsReceipt).toBe(false);
});

test("F35's receipt: the shop's number as its title, else the reference; the role only when the answer names it", () => {
  expect(receiptOf(labCounter.ready, now)).toBeNull();
  const receipt = receiptOf(labCounter.collected, now);
  expect(receipt?.title.text).toBe("Reçu A-3218");
  expect(receipt?.rows.map((row) => row.testID)).toEqual([
    "handover-receipt-reservation",
    "handover-receipt-counter",
    "handover-receipt-online",
    "handover-receipt-at",
    "handover-receipt-by",
    "handover-receipt-branch",
  ]);
  expect(receipt?.rows.find((row) => row.testID === "handover-receipt-by")?.value).toBe(tp("roles.cashier"));
  // The reference is heard letter by letter; the branch takes the wide side of its row, to keep one line.
  expect(receipt?.rows[0]).toMatchObject({
    value: shownReference("A3K2-8QXF"),
    spoken: spokenReference("A3K2-8QXF"),
  });
  expect(receipt?.rows.at(-1)).toMatchObject({ value: "Maison Awa · Gounghin", long: "value" });
  expect(receipt?.meta.text).toBe(
    tp("counter.receipt.meta", { date: `2${NBSP}décembre à 14:10`, role: tp("roles.cashier") }),
  );

  const plain = receiptOf(
    {
      ...labCounter.collected,
      handedOverBy: null,
      receipt: { ...labCounter.collected.receipt, counterReceiptReference: null },
    },
    now,
  );
  expect(plain?.title.text).toBe(tp("reservations.reference", { reference: shownReference("A3K2-8QXF") }));
  expect(plain?.rows.some((row) => row.testID === "handover-receipt-by")).toBe(false);
  // The reference is the title then, not a row too.
  expect(plain?.rows.some((row) => row.testID === "handover-receipt-reservation")).toBe(false);
  expect(plain?.meta.text).toBe(`2${NBSP}décembre à 14:10`);
});

test("the last try and too many tries are said in the branch's time and the wait the server gave", () => {
  expect(lastTryOf(Date.parse(labCounter.lastTry)).text).toBe(`Dernier essai · 2${NBSP}décembre à 14:10`);
  expect(tooManyOf(null)).toBe(tp("counter.handover.rateLimitedLater"));
  expect(tooManyOf(120)).not.toBe(tp("counter.handover.rateLimitedLater"));
});

describe("one a Plan d'offre made (Stage 6, slice 9)", () => {
  const plan = { id: "cmp_1", finalPrice: 10_000, paidOnline: 3_000, late: false, simulated: false, ended: null };
  const sale = (more: Partial<CounterPurchase> = {}): CounterPurchase => ({
    ...labCounter.ready,
    amountDue: 7_000,
    plan,
    ...more,
  });
  const last = Date.parse(labCounter.ready.deadline);

  test("no deadline ends it: past its last day it's still to hand over, and says so (T43, FQ135)", () => {
    const line = { ...ready, plan: { late: false, simulated: false } };
    const passed = Date.parse(ready.deadline);
    expect(boardStateAt(line, passed - 1)).toBe("ready");
    expect(boardStateAt(line, passed)).toBe("ready");
    expect(isLate(line, passed - 1)).toBe(false);
    expect(isLate(line, passed)).toBe(true);
    // The server's own word, whatever the phone has counted since.
    expect(isLate({ ...line, plan: { late: true, simulated: false } }, passed - 1)).toBe(true);
    // An ordinary reservation is never late: it has ended.
    expect(isLate(ready, passed + 1)).toBe(false);
    const card = purchaseCardOf(line, passed);
    expect(card.time?.text).toBe(`Dernier jour passé le 3${NBSP}décembre à 14${NBSP}h`);
    expect(card.time?.spoken).toContain("Dernier jour passé le jeudi 3");
    expect(purchaseCardOf(line, passed - 1).time?.text).toBe(`Retrait avant le 3${NBSP}décembre à 14${NBSP}h`);
    // Those still expected come first, or one nobody came for would stand before the day's own for good.
    const next = { ...ready, id: "pur_next", deadline: "2026-12-04T14:00:00.000Z" };
    expect(planCardsOf([line, next], passed).map((one) => one.id)).toEqual([next.id, line.id]);
    // A case holds it, a handover or an end closes it, as for any other.
    expect(boardStateAt({ ...line, onHold: true }, passed)).toBe("held");
    expect(boardStateAt({ ...line, state: "collected" }, passed)).toBe("collected");
    expect(boardStateAt({ ...line, state: "cancelled" }, passed)).toBe("ended");
  });

  test("the final price is said with the two parts it's made of, 0 F CFA included", () => {
    const view = handoverOf(sale(), last - 1);
    expect(view.final).toMatchObject({ label: tp("plans.own.price.final"), text: formatAmount(10_000) });
    expect(view.paidOnline.text).toBe(formatAmount(3_000));
    expect(view.due.text).toBe(formatAmount(7_000));
    expect(view.needsReceipt).toBe(true);
    expect(view.late).toBeNull();
    expect(handoverOf(sale(), last).late).toBe(tp("counter.handover.late"));
    const full = handoverOf(sale({ amountDue: 0, plan: { ...plan, paidOnline: 10_000 } }), last - 1);
    expect(full.due.text).toBe(formatAmount(0));
    expect(full.needsReceipt).toBe(false);
    // Nothing was collected: the tick never says it was.
    expect(full.ack.text).toBe(tp("counter.handover.ackNothing"));
    expect(full.ack.text).not.toContain("encaissé");
    // One no plan made has no final price, and paid nothing online.
    expect(handoverOf(labCounter.ready, last - 1)).toMatchObject({
      final: null,
      late: null,
      paidOnline: { text: formatAmount(0) },
    });
    expect(orderOf(sale())).toMatchObject({
      final: { text: formatAmount(10_000) },
      paidOnline: { text: formatAmount(3_000) },
    });
  });

  test("the simulated partner's money is known wherever the sale shows, and never another's (T44)", () => {
    const pretend = { ...plan, simulated: true };
    const ended = labCounter.ready.deadline;
    const receipt = { paidAtCounter: 7_000, paidOnline: 3_000, handedOverAt: ended, counterReceiptReference: null };
    const said = (of: CounterPurchase["plan"]) => {
      const bare = { ...labCounter.ready, amountDue: 7_000 };
      const one = of ? { ...bare, plan: of } : bare;
      const line = of ? { ...ready, plan: { late: false, simulated: of.simulated } } : ready;
      const over = { ...one, state: "cancelled" as const, amountDue: 0 };
      return [
        handoverOf(one, last - 1).simulated,
        orderOf(one).simulated,
        receiptOf({ ...one, state: "collected", receipt }, last)?.simulated,
        purchaseCardOf(line, last - 1).simulated,
        purchaseCardOf({ ...line, onHold: true }, last - 1).simulated,
        ...(of ? [overOf(over)?.simulated, cannotOf(one)?.simulated] : []),
      ];
    };
    expect(new Set(said(pretend))).toEqual(new Set([true]));
    expect(new Set(said(plan))).toEqual(new Set([false]));
    expect(new Set(said(undefined))).toEqual(new Set([false]));
  });

  test("why it's over is said as far as the answer says it, and never as a refund done (T9, T34)", () => {
    const over = (ended: NonNullable<CounterPurchase["plan"]>["ended"]) =>
      overOf(sale({ state: "cancelled", amountDue: 0, plan: { ...plan, ended } }))?.why.text;
    expect(over("not_supplied")).toBe(tp("counter.over.notSupplied", { amount: formatAmount(3_000) }));
    expect(over("dispute")).toBe(tp("counter.over.dispute"));
    expect(over("payment_taken_back")).toBe(tp("counter.over.takenBack"));
    expect(over(null)).toBe(tp("counter.over.unsaid"));
    // Still to hand over, handed over, or never a plan's: no such page.
    expect(overOf(sale())).toBeNull();
    expect(overOf(sale({ state: "collected" }))).toBeNull();
    expect(overOf({ ...labCounter.ready, state: "cancelled" })).toBeNull();
  });

  test("« Je ne peux pas fournir ce produit » says what goes back, only for one still to hand over (F12)", () => {
    expect(cannotOf(sale())?.back.text).toContain(`${formatAmount(3_000)} reviennent au client`);
    expect(cannotOf(sale({ state: "collected" }))).toBeNull();
    expect(cannotOf(sale({ state: "cancelled" }))).toBeNull();
    expect(cannotOf(labCounter.ready)).toBeNull();
  });
});
