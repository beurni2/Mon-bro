// Paid orders and the journal, as the server writes them (spec §13, §16; T24, T34 to T36, T38 to T41; F05, F09, F12 and
// F13's money; ADR-076, ADR-077; docs/plans/stage-4-journal.md). After each test, the whole database's books are read
// again (./orders.ts, `wrongInTheBooks`).
import {
  coverTakenBack,
  type DebitEvent,
  type EndedBecause,
  endOrder,
  fakeClock,
  handOver,
  lockOrder,
  openOrder,
  type PaidOrder,
  post,
  recordDebit,
  type ServerNow,
  setFinalPrice,
} from "@monbro/api/testing";
import fc from "fast-check";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql, onceWaiting, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";
import {
  commitChecks,
  entriesOf,
  giveBack,
  holds,
  OPENED,
  paidOrder,
  removeOrders,
  taken,
  terms,
  wrongInTheBooks,
} from "./orders.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  expect(await wrongInTheBooks(sql)).toEqual([]);
  await removeOrders(sql);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const UNIQUE = "23505";
const CHECK = "23514";
const REFUSED = "23000";

const ENDS: readonly EndedBecause[] = [
  "minimum_not_met",
  "seller_cancelled",
  "buyer_cancelled",
  "no_place",
  "not_supplied",
];

/** Runs `body` in a transaction that's rolled back, with a clock a test moves, then checks what a commit would. */
const trial = (body: (tx: TransactionSql, clock: ReturnType<typeof ticking>) => Promise<void>) => () =>
  rolledBack(sql, async (tx) => {
    await body(tx, ticking());
    await commitChecks(tx);
    expect(await wrongInTheBooks(tx)).toEqual([]);
  });
/** A clock that goes a second further each time it's read, so entries keep their order. */
function ticking() {
  const clock = fakeClock(OPENED);
  return (): ServerNow => {
    clock.advance(1_000);
    return clock.peek();
  };
}
/** A payout's line or a decision: each its own record once its slice comes, an id of its own here. */
const source = (prefix: string, now: ServerNow) => ({ id: randomId(prefix), happenedAt: now.epochMicroseconds });
/** A decision that owes the buyer something, for a dispute, unless `because` says otherwise. */
const decision = (now: ServerNow, because: "dispute" | "not_asked" = "dispute") => ({ ...source("dec", now), because });

describe("the spec's worked example, franc for franc (spec §16; F09)", () => {
  it(
    "is a fan fully prepaid: 15 000 taken, 5 000 given back, 10 000 paid to the shop",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now());
      expect(await setFinalPrice(tx, order, 10_000, now())).toBe(true);
      await giveBack(tx, debit, now());
      expect(await handOver(tx, await lockOrder(tx, order.id), now())).toBe(true);
      await post(tx, debit, { kind: "share_payable" }, { id: order.id, happenedAt: now().epochMicroseconds }, now());
      const sent = { kind: "payout_confirmed", amount: 10_000, merchantFees: 0 } as const;
      await post(tx, debit, sent, source("pyl", now()), now());
      expect(await entriesOf(tx, debit)).toEqual([
        {
          kind: "payment_confirmed",
          debit: { partner_clearing: 15_000 },
          credit: { customer_funds_pending: 15_000 },
        },
        {
          kind: "order_succeeded",
          debit: { customer_funds_pending: 15_000 },
          credit: { buyer_refund_payable: 5_000, conditional_merchant_payable: 10_000 },
        },
        { kind: "refund_confirmed", debit: { buyer_refund_payable: 5_000 }, credit: { partner_clearing: 5_000 } },
        {
          kind: "share_payable",
          debit: { conditional_merchant_payable: 10_000 },
          credit: { merchant_eligible: 10_000 },
        },
        { kind: "payout_confirmed", debit: { merchant_eligible: 10_000 }, credit: { partner_clearing: 10_000 } },
      ]);
      expect(await holds(tx, debit)).toEqual({});
    }),
  );

  it(
    "is a deposit of 3 000: nothing goes back, and the 7 000 paid at the counter are in no line",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now(), { paymentModel: "deposit" });
      await setFinalPrice(tx, order, 10_000, now());
      expect(await holds(tx, debit)).toEqual({ partner_clearing: 3_000, conditional_merchant_payable: 3_000 });
      const [sum] = await tx`SELECT max(l.amount_xof)::int AS most FROM app.journal_line l
                             JOIN app.journal_entry j ON j.id = l.entry_id WHERE j.debit_id = ${debit}`;
      expect(sum?.["most"]).toBe(3_000);
    }),
  );

  it.each([
    ["full", 15_000],
    ["deposit", 3_000],
  ] as const)("gives back all that's left when the shop then can't supply, paid by %s", (paymentModel, whole) =>
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now(), { paymentModel });
      await setFinalPrice(tx, order, 10_000, now());
      if (whole === 15_000) {
        await giveBack(tx, debit, now());
      }
      expect(await endOrder(tx, await lockOrder(tx, order.id), "not_supplied", now())).toBe(true);
      const left = whole === 15_000 ? 10_000 : 3_000;
      expect(await holds(tx, debit)).toEqual({ partner_clearing: left, buyer_refund_payable: left });
      const [kept] = await tx`SELECT state, final_price_xof::int AS price FROM app.paid_order WHERE id = ${order.id}`;
      expect(kept).toEqual({ state: "cancelled", price: 10_000 });
    })(),
  );
});

describe("what a debit does to its order (T34, T35; F05, F13)", () => {
  it(
    "pays it once: a second debit is recorded, and owed back whole",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now());
      const second = await recordDebit(tx, order, taken(now(), 15_000), now());
      expect(second.outcome).toBe("owed_back");
      expect(await holds(tx, second.debitId)).toEqual({
        partner_clearing: 15_000,
        buyer_refund_payable: 15_000,
      });
      expect(await holds(tx, debit)).toEqual({ partner_clearing: 15_000, customer_funds_pending: 15_000 });
      expect(await lockOrder(tx, order.id)).toEqual(order);
    }),
  );

  it.each(["minimum_not_met", "seller_cancelled", "buyer_cancelled", "no_place"] as const)(
    "is owed back whole when it comes after the order ended (%s)",
    (because) =>
      trial(async (tx, now) => {
        const id = await openOrder(tx, await terms(tx), now());
        expect(await endOrder(tx, await lockOrder(tx, id), because, now())).toBe(true);
        const late = await recordDebit(tx, await lockOrder(tx, id), taken(now(), 15_000), now());
        expect(late.outcome).toBe("owed_back");
        expect(await holds(tx, late.debitId)).toEqual({
          partner_clearing: 15_000,
          buyer_refund_payable: 15_000,
        });
        expect((await lockOrder(tx, id)).paidBy).toBeNull();
      })(),
  );

  it.each([14_999, 15_001, 1])("pays nothing with another sum than asked: %i F wait to be explained", (amount) =>
    trial(async (tx, now) => {
      const id = await openOrder(tx, await terms(tx), now());
      const other = await recordDebit(tx, await lockOrder(tx, id), taken(now(), amount), now());
      expect(other.outcome).toBe("unexplained");
      expect(await holds(tx, other.debitId)).toEqual({ partner_clearing: amount, unexplained_funds: amount });
      const order = await lockOrder(tx, id);
      expect(order).toMatchObject({ state: "open", paidBy: null });
      expect((await recordDebit(tx, order, taken(now(), 15_000), now())).outcome).toBe("pays");
    })(),
  );

  it(
    "waits to be explained when nobody asked for it",
    trial(async (tx, now) => {
      const unasked = await recordDebit(tx, null, taken(now(), 9_000), now());
      expect(unasked.outcome).toBe("unexplained");
      expect(await holds(tx, unasked.debitId)).toEqual({ partner_clearing: 9_000, unexplained_funds: 9_000 });
    }),
  );

  it(
    "is recorded once, however often the partner says it, and a second sum or order for it is a contradiction",
    trial(async (tx, now) => {
      const order = await lockOrder(tx, await openOrder(tx, await terms(tx), now()));
      const said = taken(now(), 15_000);
      const { debitId } = await recordDebit(tx, order, said, now());
      const paid = await lockOrder(tx, order.id);
      const { order: other } = await paidOrder(tx, now());
      expect(await recordDebit(tx, paid, said, now())).toEqual({ debitId, outcome: "known" });
      for (const [asked, amountXof] of [
        [paid, 14_000],
        [other, 15_000],
        [null, 15_000],
      ] as const) {
        expect(await recordDebit(tx, asked, { ...said, amountXof }, now())).toEqual({
          debitId,
          outcome: "contradicts",
        });
      }
      expect(await entriesOf(tx, debitId)).toHaveLength(1);
      const elsewhere = await recordDebit(tx, paid, { ...said, environment: "sandbox" }, now());
      expect(elsewhere.outcome).toBe("owed_back");
    }),
  );

  it(
    "is posted at the partner's own moment, and written down at ours",
    trial(async (tx, now) => {
      const order = await lockOrder(tx, await openOrder(tx, await terms(tx), now()));
      const at = now();
      const said = taken(at, 15_000);
      const { debitId } = await recordDebit(tx, order, said, at);
      const micros = (column: string) => tx`(extract(epoch FROM ${tx(column)}) * 1000000)::bigint::text`;
      const [row] = await tx`
        SELECT ${micros("d.taken_at")} AS taken, ${micros("j.happened_at")} AS happened, ${micros("j.posted_at")} AS posted,
               ${micros("d.recorded_at")} AS recorded
        FROM app.debit d JOIN app.journal_entry j ON j.debit_id = d.id WHERE d.id = ${debitId}`;
      const [theirs, ours] = [said.takenAt.toString(), at.epochMicroseconds.toString()];
      expect(row).toEqual({ taken: theirs, happened: theirs, posted: ours, recorded: ours });
    }),
  );

  it(
    "keeps the buyer's fees apart from the product's price (T38)",
    trial(async (tx, now) => {
      const { debit } = await paidOrder(tx, now(), { buyerFeesXof: 150 });
      expect(await holds(tx, debit)).toEqual({
        partner_clearing: 15_150,
        customer_funds_pending: 15_000,
        buyer_fees: 150,
      });
    }),
  );

  it(
    "is owed back with its fees when it pays for nothing",
    trial(async (tx, now) => {
      const { order } = await paidOrder(tx, now(), { buyerFeesXof: 150 });
      const second = await recordDebit(tx, order, taken(now(), 15_150), now());
      expect(second.outcome).toBe("owed_back");
      expect(await holds(tx, second.debitId)).toEqual({ partner_clearing: 15_150, buyer_refund_payable: 15_150 });
    }),
  );
});

describe("an order's steps (T36, T39)", () => {
  it(
    "sets one final price, for an order that's paid and still open",
    trial(async (tx, now) => {
      const unpaid = await lockOrder(tx, await openOrder(tx, await terms(tx), now()));
      expect(await setFinalPrice(tx, unpaid, 10_000, now())).toBe(false);
      const { order } = await paidOrder(tx, now());
      expect(await setFinalPrice(tx, order, 10_000, now())).toBe(true);
      const priced = await lockOrder(tx, order.id);
      expect(priced).toMatchObject({ state: "successful", finalPriceXof: 10_000 });
      expect(await setFinalPrice(tx, priced, 9_000, now())).toBe(false);
      expect(await lockOrder(tx, order.id)).toEqual(priced);
    }),
  );

  it.each([
    ["full", 15_001],
    ["full", 0],
    ["deposit", 2_999],
    ["deposit", 15_001],
  ] as const)("takes no final price outside the terms: paid by %s, %i F", (paymentModel, price) =>
    trial(async (tx, now) => {
      const { order } = await paidOrder(tx, now(), { paymentModel });
      expect(await sqlState(tx, (sp) => setFinalPrice(sp, order, price, now()))).toBe(CHECK);
    })(),
  );

  it.each([
    ["full", 15_000, 0],
    ["full", 1, 14_999],
    ["deposit", 3_000, 0],
    ["deposit", 15_000, 0],
  ] as const)("shares a payment by %s at %i F, with %i F going back", (paymentModel, price, back) =>
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now(), { paymentModel });
      await setFinalPrice(tx, order, price, now());
      const paid = order.dueNowXof;
      expect(await holds(tx, debit)).toEqual({
        partner_clearing: paid,
        conditional_merchant_payable: paid - back,
        ...(back > 0 ? { buyer_refund_payable: back } : {}),
      });
    })(),
  );

  it.each([
    ["minimum_not_met", "failed"],
    ["seller_cancelled", "cancelled"],
    ["buyer_cancelled", "cancelled"],
  ] as const)("owes the buyer everything when it ends before its price (%s)", (because, state) =>
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now(), { paymentModel: "deposit" });
      expect(await endOrder(tx, order, because, now())).toBe(true);
      expect(await holds(tx, debit)).toEqual({ partner_clearing: 3_000, buyer_refund_payable: 3_000 });
      const ended = await lockOrder(tx, order.id);
      expect(ended.state).toBe(state);
      expect(await endOrder(tx, ended, because, now())).toBe(false);
      expect(await setFinalPrice(tx, ended, 10_000, now())).toBe(false);
      expect(await handOver(tx, ended, now())).toBe(false);
    })(),
  );

  it(
    "ends an order nobody paid without moving money",
    trial(async (tx, now) => {
      const order = await lockOrder(tx, await openOrder(tx, await terms(tx), now()));
      expect(await endOrder(tx, order, "not_supplied", now())).toBe(false);
      expect(await endOrder(tx, order, "no_place", now())).toBe(true);
      const [found] = await tx`SELECT count(*)::int AS n FROM app.journal_entry WHERE source_id = ${order.id}`;
      expect(found?.["n"]).toBe(0);
      const { order: paid } = await paidOrder(tx, now());
      expect(await endOrder(tx, paid, "no_place", now())).toBe(false);
    }),
  );

  it(
    "is handed over once, and then the shop can't say it couldn't supply it",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now());
      expect(await handOver(tx, order, now())).toBe(false);
      await setFinalPrice(tx, order, 10_000, now());
      expect(await handOver(tx, await lockOrder(tx, order.id), now())).toBe(true);
      const handed = await lockOrder(tx, order.id);
      expect(handed.handedOver).toBe(true);
      expect(await handOver(tx, handed, now())).toBe(false);
      for (const because of ENDS) {
        expect(await endOrder(tx, handed, because, now())).toBe(false);
      }
      expect(await holds(tx, debit)).toMatchObject({ conditional_merchant_payable: 10_000 });
    }),
  );

  it(
    "takes no step on an order read before it moved",
    trial(async (tx, now) => {
      const { order } = await paidOrder(tx, now());
      await setFinalPrice(tx, order, 10_000, now());
      await expect(tx.savepoint((sp) => endOrder(sp, order, "buyer_cancelled", now()))).rejects.toThrow(/moved since/u);
    }),
  );
});

describe("the journal's refusals (T40, T41)", () => {
  it(
    "posts a thing once, and nothing the debit doesn't hold",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now());
      await setFinalPrice(tx, order, 10_000, now());
      await post(tx, debit, { kind: "share_payable" }, source("evt", now()), now());
      await post(tx, debit, { kind: "payout_confirmed", amount: 10_000, merchantFees: 0 }, source("pyl", now()), now());
      await post(tx, debit, { kind: "paid_share_owed_back", kept: 10_000 }, decision(now()), now());
      const came = source("ret", now());
      const back = { kind: "debt_returned", amount: 2_000 } as const;
      await post(tx, debit, back, came, now());
      expect(await sqlState(tx, (sp) => post(sp, debit, back, came, now()))).toBe(UNIQUE);
      const more = { kind: "debt_returned", amount: 8_001 } as const;
      await expect(post(tx, debit, more, source("ret", now()), now())).rejects.toThrow(RangeError);
      await expect(post(tx, randomId("deb"), back, source("ret", now()), now())).rejects.toThrow(/no such debit/u);
      expect(await holds(tx, debit)).toMatchObject({ merchant_receivable: 8_000 });
    }),
  );

  it(
    "owes a buyer nothing that doesn't say why, and makes its refund with it",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now());
      const back = { kind: "pending_owed_back" } as const;
      await expect(tx.savepoint((sp) => post(sp, debit, back, source("evt", now()), now()))).rejects.toThrow(
        /nothing says why/u,
      );
      expect(await endOrder(tx, order, "seller_cancelled", now())).toBe(true);
      const refunds = await tx`SELECT amount_xof::int AS amount, reason, state, to_send FROM app.refund
                               WHERE debit_id = ${debit}`;
      expect([...refunds]).toEqual([{ amount: 15_000, reason: "seller_cancelled", state: "due", to_send: true }]);
    }),
  );

  it(
    "never owes back twice what a shop was paid, even when it's asked with what the shop no longer has",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now());
      const does = async (event: DebitEvent) => post(tx, debit, event, decision(now()), now());
      await setFinalPrice(tx, order, 10_000, now());
      await giveBack(tx, debit, now());
      await does({ kind: "share_payable" });
      await does({ kind: "payout_confirmed", amount: 10_000, merchantFees: 0 });
      await does({ kind: "paid_share_owed_back", kept: 10_000 });
      await does({ kind: "debt_returned", amount: 10_000 });
      await giveBack(tx, debit, now());
      // Its buyer has their 15 000 back, so no refund can be made of it. The database's own refusal is
      // ../db/journal.test.ts's.
      await expect(
        tx.savepoint((sp) => post(sp, debit, { kind: "paid_share_owed_back", kept: 10_000 }, decision(now()), now())),
      ).rejects.toThrow(/still refundable/u);
    }),
  );

  it(
    "nor after the partner took the payment back, though that settled a part of what was owed",
    trial(async (tx, now) => {
      const { order, debit } = await paidOrder(tx, now());
      const does = async (sp: TransactionSql, event: DebitEvent) => post(sp, debit, event, decision(now()), now());
      await setFinalPrice(tx, order, 10_000, now());
      await does(tx, { kind: "share_payable" });
      await does(tx, { kind: "payout_confirmed", amount: 10_000, merchantFees: 0 });
      await does(tx, { kind: "payment_taken_back", amount: 15_000 });
      expect(await coverTakenBack(tx, debit, true, source("evt", now()), now())).toBe(10_000);
      expect(await holds(tx, debit)).toEqual({ partner_clearing: -10_000, reversals_to_allocate: 10_000 });
      await does(tx, { kind: "taken_back_lost" });
      await does(tx, { kind: "paid_share_owed_back", kept: 10_000 });
      await does(tx, { kind: "debt_returned", amount: 10_000 });
      // The partner gave the buyer everything back: no refund was made, and none can be.
      expect(await tx`SELECT state FROM app.refund WHERE debit_id = ${debit}`).toMatchObject([{ state: "cancelled" }]);
      const again = tx.savepoint((sp) => does(sp, { kind: "paid_share_owed_back", kept: 10_000 }));
      await expect(again).rejects.toThrow(/still refundable/u);
    }),
  );

  it(
    "never makes an order's payment of a debit nobody asked for",
    trial(async (tx, now) => {
      const { debitId } = await recordDebit(tx, null, taken(now(), 15_000), now());
      const matched = sqlState(tx, async (sp) => {
        const event = { kind: "unexplained_matched", principal: 15_000, buyerFees: 0 } as const;
        await post(sp, debitId, event, source("dif", now()), now());
        await commitChecks(sp);
      });
      expect(await matched).toBe(REFUSED);
      await post(tx, debitId, { kind: "unexplained_owed_back" }, decision(now(), "not_asked"), now());
      expect(await holds(tx, debitId)).toEqual({ partner_clearing: 15_000, buyer_refund_payable: 15_000 });
    }),
  );
});

// Each of these commits: two connections can't race inside one transaction.
describe("on two connections at once (T24)", () => {
  afterEach(async () => {
    expect(await wrongInTheBooks(sql)).toEqual([]);
  });
  const at = fakeClock(OPENED).peek();
  const paying = () => sql.begin((tx) => paidOrder(tx, at));
  const locked = <T>(id: string, step: (tx: TransactionSql, order: PaidOrder) => Promise<T>) =>
    sql.begin(async (tx) => step(tx, await lockOrder(tx, id))) as Promise<T>;

  /** Both steps on one order, the second begun before the first commits and proven to wait for it; what each answers. */
  const inTurn = async <T>(
    id: string,
    first: (tx: TransactionSql, order: PaidOrder) => Promise<T>,
    second: (tx: TransactionSql, order: PaidOrder) => Promise<T>,
  ): Promise<T[]> => {
    const answers: T[] = [];
    const step = (of: typeof first) => async (tx: TransactionSql) => {
      answers.push(await of(tx, await lockOrder(tx, id)));
    };
    expect(await onceWaiting(sql, step(first), step(second))).toBe("done");
    return answers;
  };

  it("one of several debits pays the order, and the others are owed back", async () => {
    const opened = () => sql.begin(async (tx) => openOrder(tx, await terms(tx), at));
    const pay = (tx: TransactionSql, order: PaidOrder) => recordDebit(tx, order, taken(at, 15_000), at);
    const two = await opened();
    const [first, second] = await inTurn(two, pay, pay);
    expect([first?.outcome, second?.outcome]).toEqual(["pays", "owed_back"]);
    expect((await sql.begin((tx) => lockOrder(tx, two))).paidBy).toBe(first?.debitId);
    const four = await opened();
    const all = await Promise.all(Array.from({ length: 4 }, () => locked(four, pay)));
    expect(all.map((one) => one.outcome).sort()).toEqual(["owed_back", "owed_back", "owed_back", "pays"]);
    const pays = all.find((one) => one.outcome === "pays");
    expect((await sql.begin((tx) => lockOrder(tx, four))).paidBy).toBe(pays?.debitId);
  });

  it("one debit told several times at once is recorded once", async () => {
    const twice = taken(at, 9_000);
    const answers: string[] = [];
    const tell = async (tx: TransactionSql) => {
      answers.push((await recordDebit(tx, null, twice, at)).outcome);
    };
    expect(await onceWaiting(sql, tell, tell)).toBe("done");
    expect(answers).toEqual(["unexplained", "known"]);
    const said = taken(at, 9_000);
    const all = await Promise.all(Array.from({ length: 4 }, () => sql.begin((tx) => recordDebit(tx, null, said, at))));
    expect(all.map((one) => one.outcome).sort()).toEqual(["known", "known", "known", "unexplained"]);
  });

  it("a final price and a cancellation: the first of them alone, whole", async () => {
    const price = (tx: TransactionSql, now: PaidOrder) => setFinalPrice(tx, now, 10_000, at);
    const cancel = (tx: TransactionSql, now: PaidOrder) => endOrder(tx, now, "buyer_cancelled", at);
    const priced = await paying();
    expect(await inTurn(priced.order.id, price, cancel)).toEqual([true, false]);
    expect(await sql.begin((tx) => holds(tx, priced.debit))).toEqual({
      partner_clearing: 15_000,
      buyer_refund_payable: 5_000,
      conditional_merchant_payable: 10_000,
    });
    const cancelled = await paying();
    expect(await inTurn(cancelled.order.id, cancel, price)).toEqual([true, false]);
    expect(await sql.begin((tx) => holds(tx, cancelled.debit))).toEqual({
      partner_clearing: 15_000,
      buyer_refund_payable: 15_000,
    });
  });

  it("a handover and « can't supply »: the first of them alone", async () => {
    const hand = (tx: TransactionSql, now: PaidOrder) => handOver(tx, now, at);
    const refuse = (tx: TransactionSql, now: PaidOrder) => endOrder(tx, now, "not_supplied", at);
    for (const [first, second] of [
      [hand, refuse],
      [refuse, hand],
    ] as const) {
      const { order } = await paying();
      await locked(order.id, (tx, now) => setFinalPrice(tx, now, 10_000, at));
      expect(await inTurn(order.id, first, second)).toEqual([true, false]);
    }
  });

  it("what a debit holds is read once nobody else is moving it, though its caller locked nothing", async () => {
    const { order, debit } = await paying();
    await locked(order.id, (tx, now) => setFinalPrice(tx, now, 10_000, at));
    await sql.begin((tx) => post(tx, debit, { kind: "share_payable" }, source("evt", at), at));
    const payout = (tx: TransactionSql) =>
      post(tx, debit, { kind: "payout_confirmed", amount: 10_000, merchantFees: 0 }, source("pyl", at), at);
    // The first pays the shop its 10 000. The second waits for its order, then finds nothing left and refuses by the
    // domain's own rule, before the database has anything to refuse.
    expect(await onceWaiting(sql, payout, payout)).toBeInstanceOf(RangeError);
    // The same of a debit that has no order, which is locked itself.
    const { debitId } = await sql.begin((tx) => recordDebit(tx, null, taken(at, 9_000), at));
    const returned = (tx: TransactionSql) =>
      post(tx, debitId, { kind: "unexplained_owed_back" }, decision(at, "not_asked"), at);
    expect(await onceWaiting(sql, returned, returned)).toBeInstanceOf(RangeError);
    expect(await sql.begin((tx) => holds(tx, debit))).toEqual({ partner_clearing: 5_000, buyer_refund_payable: 5_000 });
  });

  it("four returns of the same money: one is posted", async () => {
    const { order, debit } = await paying();
    await locked(order.id, (tx, now) => setFinalPrice(tx, now, 10_000, at));
    await sql.begin(async (tx) => {
      await post(tx, debit, { kind: "share_payable" }, source("evt", at), at);
      await post(tx, debit, { kind: "payout_confirmed", amount: 10_000, merchantFees: 0 }, source("pyl", at), at);
      await post(tx, debit, { kind: "paid_share_owed_back", kept: 10_000 }, decision(at), at);
    });
    const came = source("ret", at);
    const all = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        sql.begin((tx) => post(tx, debit, { kind: "debt_returned", amount: 1_000 }, came, at)),
      ),
    );
    expect(all.filter((one) => one.status === "fulfilled")).toHaveLength(1);
  });
});

it("holds its books together whatever happens, in any order", async () => {
  const step = fc.oneof(
    fc.record({ do: fc.constant("take" as const), amount: fc.constantFrom(null, 1, 3_000, 15_000, 20_000) }),
    fc.record({ do: fc.constant("price" as const), price: fc.integer({ min: 3_000, max: 15_000 }) }),
    fc.record({ do: fc.constant("end" as const), because: fc.constantFrom(...ENDS) }),
    fc.record({ do: fc.constant("hand" as const) }),
  );
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom("deposit" as const, "full" as const),
      fc.constantFrom(0, 150),
      fc.array(step, { minLength: 1, maxLength: 8 }),
      async (paymentModel, buyerFeesXof, steps) =>
        trial(async (tx, now) => {
          const id = await openOrder(tx, await terms(tx, { paymentModel, buyerFeesXof }), now());
          for (const next of steps) {
            const order = await lockOrder(tx, id);
            const at = now();
            if (next.do === "take") {
              const amount = next.amount ?? order.dueNowXof + order.buyerFeesXof;
              await recordDebit(tx, order, taken(at, amount), at);
            } else if (next.do === "price") await setFinalPrice(tx, order, next.price, at);
            else if (next.do === "end") await endOrder(tx, order, next.because, at);
            else await handOver(tx, order, at);
          }
        })(),
    ),
    { numRuns: 60 },
  );
});
