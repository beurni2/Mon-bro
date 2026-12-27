// A refund or a payout that the partner says it never had (spec §15 to §17; S10, S11; T24, T34, T41, T42; F13, F14, F16;
// FQ126, FQ128; docs/plans/stage-4-never-had.md): the very same one goes again by itself once, if nothing holds it by then;
// two days after it last left, still never had, it's closed as one that failed. A payout's sales are then free, a decision that
// waited for it is applied, and a refund is finance's to have made again. After each test, our books add up; and unless it
// speaks for the partner, they're the simulated partner's too (./payment-world.ts).
import { randomUUID } from "node:crypto";
import { PartnerUnreachable, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import {
  answerShop,
  deciding,
  operator,
  previewed,
  report,
  SHOPS_WORDS,
  staff,
  studioStep,
  suspended,
} from "../support/money-cases.ts";
import { answered, ask, people, readAs, someone, type Json } from "./asks.ts";
import { lineFor } from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, paid, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { verifiedAccount } from "./payout-rows.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  payoutSteps,
  prepare,
  recordPayout,
  sendNow,
  sendsOf,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, differencesOf, nextDay, today } from "./statement-world.ts";

const sql = appSql(8);
beforeAll(() => removeOrders(sql, []));
// A statement is of a whole day's books: each test has its own.
beforeEach(() => newBooks(sql));
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** Not two days yet; then past them, and past the next question about it, which come every six hours by then. */
const TWO_DAYS = 46 * HOUR;
const AND_SOME = 10 * HOUR;

/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

/** A payment of 15 000 with 5 000 of it to give back, whose instruction left, and of which the partner knows nothing. */
async function refundLost(world: PaymentWorld) {
  const sale = await paid(world);
  await sale.price(10_000);
  world.recordRefund();
  await world.work();
  const all = () => world.refunds(sale.payment.debit ?? "");
  const [refund, ...others] = await all();
  if (refund === undefined || others.length > 0) throw new Error("not one refund");
  const look = async () => (await all()).find(({ id }) => id === refund.id);
  const sends = () => world.askedBack.filter((call) => call === `send ${refund.reference}`).length;
  return { ...sale, refund, all, look, sends };
}
/**
 * A shop's sales, handed over and past their time, in a payout that an operator sent, and of which the partner knows
 * nothing.
 */
async function payoutLost(world: PaymentWorld, sums: readonly number[] = [15_000]) {
  const admin = await operator(world, "admin");
  const shop = await paidShop(world);
  const sales = [];
  for (const sum of sums) sales.push(await sold(world, shop, sum));
  const [sale] = sales;
  if (sale === undefined) throw new Error("no sale");
  await world.pass(HELD_FOR);
  await prepare(world);
  recordPayout(world);
  await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
  await world.work();
  const payout = await onlyPayout(world, shop);
  expect(payout).toMatchObject({ state: "submitted", sends: false });
  const look = async () => (await payoutsOf(world, shop)).find(({ id }) => id === payout.id);
  return { admin, shop, sale, sales, payout, look, sends: () => sendsOf(world, payout) };
}
/** What a sale's money reads for its shop, as Studio's list of what's held says it. */
async function heldBy(world: PaymentWorld, who: string, orderId: string): Promise<unknown> {
  const list = await answered(world, who, "listStudioHeldSales", "/v1/studio/held-sales?limit=50");
  const sale = (list["items"] as Json[]).find((each) => each["sale_id"] === orderId);
  return sale === undefined ? null : (sale["holds"] as Json[]).map((hold) => hold["reason"]);
}

describe("goes again by itself once, the very same (T41)", () => {
  it(
    "a refund, then it's closed as one that failed two days after it last left, for finance to have made again",
    scripted(async (world) => {
      const { order, refund, all, look, sends } = await refundLost(world);
      await world.pass(110 * SECOND);
      expect([sends(), await look()]).toMatchObject([1, { state: "submitted", sends: false, said: "not_received" }]);
      await world.pass(3 * HOUR);
      expect([sends(), await look()]).toMatchObject([2, { state: "submitted", sends: false, said: "not_received" }]);
      await world.pass(TWO_DAYS - 3 * HOUR);
      expect([sends(), await look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
      await world.pass(AND_SOME);
      expect([sends(), await look()]).toMatchObject([2, { state: "exception", trouble: "refused", asks: false }]);
      expect(await world.refundSteps(refund.id)).toEqual([
        "created",
        "sent",
        "answered not_received",
        "sent",
        "failed",
      ]);
      // Another in its place, that the partner takes.
      const finance = await someone(world, "finance");
      const seen = await look();
      const again = await ask(
        world,
        finance,
        "POST",
        `/v1/studio/refunds/${refund.id}/relaunches`,
        { reason: "Le partenaire dit n'avoir jamais reçu la demande." },
        { "idempotency-key": randomUUID(), "if-match": `"${String(seen?.version)}"` },
      );
      expect(again.statusCode).toBe(201);
      const made = (await all()).find(({ replaces }) => replaces === refund.id);
      if (made === undefined) throw new Error("none made again");
      world.recordRefund(world.refundMovement(made, await world.merchantOf(order)));
      await world.pass(MINUTE);
      expect((await all()).map(({ state }) => state)).toEqual(["resolved_unpaid", "confirmed"]);
    }),
  );
  it(
    "a payout, then it's closed as one that failed two days after it last left, and its sales join another",
    scripted(async (world) => {
      const { admin, shop, sale, payout, look, sends } = await payoutLost(world);
      await world.pass(3 * HOUR);
      expect([sends(), await look()]).toMatchObject([2, { state: "submitted", sends: false, pays: [sale.order] }]);
      await world.pass(TWO_DAYS - 3 * HOUR);
      expect([sends(), await look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
      await world.pass(AND_SOME);
      expect([sends(), await look()]).toMatchObject([2, { state: "refused", refusal: "other", asks: false, pays: [] }]);
      expect(await payoutSteps(world, payout.id)).toEqual([
        "created",
        "sent by an operator",
        "answered not_received",
        "sent",
        "failed",
      ]);
      await world.pass(DAY);
      const [, next] = await payoutsOf(world, shop);
      expect(next).toMatchObject({ state: "preparing", pays: [sale.order] });
      if (next === undefined) throw new Error("no other payout");
      recordPayout(world, payoutMovement(world, { ...next, amount: 15_000 }, shop.merchant));
      await sendNow(world, admin, [next.id]);
      await world.work();
      expect(await payoutsOf(world, shop)).toMatchObject([{ state: "refused" }, { state: "confirmed" }]);
      expect(await world.money(await world.payment(sale.order))).toEqual({});
    }),
  );
  it.each(["refund", "payout"] as const)(
    "so where the partner moves the money of a %s each time, and its record is ten minutes behind, it goes twice and no more",
    (kind) =>
      scripted(async (world) => {
        const made: { readonly at: bigint; readonly movement: Movement }[] = [];
        const now = () => world.now().epochMicroseconds;
        const moves = (movement: Movement) => {
          made.push({
            at: now(),
            movement: { ...movement, providerReference: `${movement.providerReference}-${String(made.length)}` },
          });
          return Promise.reject(new PartnerUnreachable("the answer was lost"));
        };
        const record = (reference: string) =>
          Promise.resolve({
            movements: made
              .filter(({ at, movement }) => movement.reference === reference && now() - at > 600_000_000n)
              .map(({ movement }) => movement),
            declined: null,
            raw: "a late record",
          });
        const { partner } = world;
        partner.lookupRefund = record;
        partner.lookupPayout = record;
        partner.requestRefund = ({ merchant, ...its }) => moves(world.refundMovement(its, merchant ?? ""));
        partner.submitPayout = ({ merchant, ...its }) => moves(payoutMovement(world, its, merchant));
        if (kind === "refund") {
          await (await paid(world)).price(10_000);
          await world.pass(DAY);
        } else {
          const admin = await operator(world, "admin");
          const shop = await paidShop(world);
          await sold(world, shop);
          await world.pass(HELD_FOR);
          await prepare(world);
          await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
          await world.pass(DAY);
          expect(await payoutsOf(world, shop)).toMatchObject([{ state: "confirmed" }]);
        }
        expect(made).toHaveLength(2);
      })(),
  );
});

describe("a payout that never left is held as any sale is, before it goes again (T42; F14)", () => {
  type Lost = Awaited<ReturnType<typeof payoutLost>>;
  const restricted = (world: PaymentWorld, { shop }: Lost, on = true) =>
    world.sql`UPDATE app.verification SET status = ${on ? "restricted" : "approved"} WHERE merchant_id = ${shop.merchant}`;
  const HOLDS: Readonly<
    Record<string, readonly [reason: string, (world: PaymentWorld, its: Lost) => Promise<unknown>]>
  > = {
    "its buyer reports a problem": [
      "dispute",
      (world, { sale }) => report(world, sale.buyer, sale.payment.id, "defective"),
    ],
    "its shop is restricted": ["shop_restricted", restricted],
    "its branch is suspended": ["shop_restricted", (world, { shop, admin }) => suspended(world, shop, admin)],
    "its shop is paid on another account": [
      "account_not_verified",
      async (world, { shop }) => {
        const at = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
        await world.sql.begin(async (tx) => {
          await tx`UPDATE app.payout_account SET replaced_at = ${at}, version = version + 1 WHERE id = ${shop.account}`;
          await verifiedAccount(tx, shop.merchant, at);
        });
      },
    ],
  };
  it.each(Object.entries(HOLDS))(
    "%s: it never goes again, and its sale is held once it's closed",
    (_, [reason, holds]) =>
      scripted(async (world) => {
        const lost = await payoutLost(world);
        const { admin, shop, sale, look, sends } = lost;
        await world.pass(MINUTE);
        await holds(world, lost);
        await world.pass(TWO_DAYS);
        // Asked about all along, and still what an operator sent.
        expect([sends(), await look()]).toMatchObject([1, { state: "submitted", sends: false, pays: [sale.order] }]);
        await world.pass(AND_SOME);
        expect([sends(), await look()]).toMatchObject([1, { state: "refused", refusal: "other", pays: [] }]);
        expect(await heldBy(world, admin, sale.order)).toEqual([reason]);
        expect(await payoutsOf(world, shop)).toHaveLength(1);
        expect(await world.money(await world.payment(sale.order))).toEqual({
          ...{ partner_clearing: 15_000, merchant_eligible: 15_000 },
        });
      })(),
  );
  it(
    "goes again once what held it has ended",
    scripted(async (world) => {
      const lost = await payoutLost(world);
      const { shop, payout, look, sends } = lost;
      await world.pass(MINUTE);
      await restricted(world, lost);
      await world.pass(2 * HOUR);
      expect([sends(), await look()]).toMatchObject([1, { state: "submitted", sends: false }]);
      await restricted(world, lost, false);
      await world.pass(HOUR);
      expect(sends()).toBe(2);
      recordPayout(world, payoutMovement(world, payout, shop.merchant));
      await world.pass(HOUR);
      expect([sends(), await look()]).toMatchObject([2, { state: "confirmed" }]);
    }),
  );
  it(
    "is looked at again as it leaves: a report that came since the partner said so keeps it here",
    scripted(async (world) => {
      const { admin, sale, payout, look, sends } = await payoutLost(world);
      world.clock.advance(3 * MINUTE);
      const asked = await ask(world, admin, "POST", `/v1/studio/payouts/${payout.id}/reconcile`, {
        reason: "La boutique attend toujours cet argent.",
      });
      expect(readAs("reconcileStudioPayout", asked)["reply"]).toBe("answered");
      // It's the worker's turn, and it would leave.
      expect(await look()).toMatchObject({ state: "submitted", sends: true });
      await report(world, sale.buyer, sale.payment.id, "defective");
      await world.pass(HOUR);
      expect([sends(), await look()]).toMatchObject([1, { state: "submitted", sends: false }]);
    }),
  );
  it(
    "with several sales, one that's held keeps the others here two days; then the next payout has them, without it",
    scripted(async (world) => {
      const { shop, sales, look, sends } = await payoutLost(world, [15_000, 9_000, 6_000]);
      const [first, second, third] = sales;
      if (first === undefined || second === undefined || third === undefined) throw new Error("three sales");
      await world.pass(MINUTE);
      await report(world, second.buyer, second.payment.id, "different");
      await world.pass(3 * DAY);
      expect([sends(), await look()]).toMatchObject([1, { state: "refused", pays: [] }]);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { state: "refused" },
        { state: "preparing", pays: [first.order, third.order] },
      ]);
    }),
  );
});

describe("Studio says whether it goes once more (S10, S11; T41)", () => {
  /** « Vérifier le statut », pressed once the partner's record has had its time, and what the page reads after it. */
  async function pressed(world: PaymentWorld, kind: "refund" | "payout", id: string): Promise<unknown> {
    world.clock.advance(3 * MINUTE);
    const finance = await someone(world, "finance");
    const [path, name] = [`/v1/studio/${kind}s/${id}`, kind === "refund" ? "StudioRefund" : "StudioPayout"];
    const asked = await answered(world, finance, `reconcile${name}`, `${path}/reconcile`, {
      reason: "Cet argent est toujours attendu.",
    });
    const read = await answered(world, finance, `get${name}`, path);
    expect([asked["reply"], (read["partner"] as Json)["status"]]).toEqual(["answered", "not_received"]);
    expect((asked[kind] as Json)["goes_again"]).toBe(read["goes_again"]);
    return read["goes_again"];
  }
  it.each(["refund", "payout"] as const)("yes of a %s, until it left a second time", (kind) =>
    scripted(async (world) => {
      const { id, sends } =
        kind === "refund"
          ? await refundLost(world).then(({ refund, sends }) => ({ id: refund.id, sends }))
          : await payoutLost(world).then(({ payout, sends }) => ({ id: payout.id, sends }));
      expect([await pressed(world, kind, id), sends()]).toEqual([true, 1]);
      await world.work();
      expect([await pressed(world, kind, id), sends()]).toEqual([false, 2]);
    })(),
  );
  it(
    "yes of a refund whose payment is in doubt: it goes once that's settled",
    scripted(async (world) => {
      const { payment, refund, sends } = await refundLost(world);
      world.script.answer = new PartnerUnreachable("a silence");
      await world.hint(payment);
      await world.work();
      expect(await pressed(world, "refund", refund.id)).toBe(true);
      await world.pass(HOUR);
      expect(sends()).toBe(1);
      world.script.answer = null;
      await world.pass(DAY);
      expect(sends()).toBe(2);
    }),
  );
  it(
    "no of a payout with a sale whose buyer reports a problem",
    scripted(async (world) => {
      const { sale, payout } = await payoutLost(world);
      await report(world, sale.buyer, sale.payment.id, "defective");
      expect(await pressed(world, "payout", payout.id)).toBe(false);
    }),
  );
});

describe("made after all, once it was closed (T41, F16)", () => {
  it.each([
    ["a message", (world: PaymentWorld, movement: Movement) => world.tell(movement)],
    [
      "the statement of the day",
      async (world: PaymentWorld, movement: Movement) => {
        amend(world, today(world), (lines) => [...lines, lineFor(movement)]);
        await nextDay(world);
      },
    ],
  ])("as %s says: its sale is held, so no other pays it", (_, says) =>
    scripted(async (world) => {
      const { admin, shop, sale, payout, look, sends } = await payoutLost(world);
      await world.pass(3 * DAY);
      expect([sends(), await look()]).toMatchObject([2, { state: "refused", pays: [] }]);
      const [, next] = await payoutsOf(world, shop);
      expect(next).toMatchObject({ state: "preparing", pays: [sale.order] });
      await says(world, payoutMovement(world, payout, shop.merchant));
      await world.work();
      expect(await heldBy(world, admin, sale.order)).toEqual(["partner_difference"]);
      await world.pass(DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { state: "refused", trouble: "mismatch" },
        { state: "dropped" },
      ]);
      expect(await differencesOf(world)).toMatchObject([{ movement: "payout", kind: "partner_only", settled: false }]);
    })(),
  );
});

describe("a decision that waits to know where a shop's money is (FQ128)", () => {
  it(
    "is applied once the payout is closed: the buyer has the money from the partner, and the shop owes nothing",
    trial(async (world) => {
      const admin = await operator(world, "admin");
      const shop = await paidShop(world);
      const owner = await staff(world, shop, "owner");
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const { id } = await onlyPayout(world, shop);
      // The partner is down as the operator sends, and an hour later still.
      world.script.payout = new PartnerUnreachable("it's down");
      await sendNow(world, admin, [id]);
      await world.pass(HOUR);
      const caseId = (await report(world, sale.buyer, sale.payment.id, "defective"))["id"] as string;
      await studioStep(world, admin, caseId, "shop-messages", { text: "Que s'est-il passé ?", question: true });
      const [{ id: side }] = await world.sql<
        [{ id: string }]
      >`SELECT id FROM app.branch_case WHERE case_id = ${caseId}`;
      world.clock.advance(MINUTE);
      await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
      world.clock.advance(MINUTE);
      const back = deciding(await previewed(world, admin, caseId), "given_back", { product: "returned" });
      await studioStep(world, admin, caseId, "decision", back);
      // It's back, and never had that payout.
      world.script.payout = null;
      await world.pass(TWO_DAYS + AND_SOME);
      const mine = () => answered(world, sale.buyer, "getPaymentAttempt", `/v1/payment-attempts/${sale.payment.id}`);
      expect(await payoutsOf(world, shop)).toMatchObject([{ id, state: "refused", pays: [] }]);
      expect(sendsOf(world, await onlyPayout(world, shop))).toBe(1);
      await world.pass(HOUR);
      expect(await mine()).toMatchObject({ refunded_xof: 15_000 });
      const money = readAs("getBranchFinances", await ask(world, owner, "GET", `/v1/branches/${shop.branch}/finances`));
      expect(money).toMatchObject({ paid_out_xof: 0, to_return_xof: 0 });
      expect(await world.money(await world.payment(sale.order))).toEqual({});
    }),
  );
});

describe("the statement of the day it left (F13)", () => {
  it.each([
    ["has it: it's paid, whatever the partner's record says", 15_000, "confirmed"],
    ["has it for another sum: a person looks at both", 14_000, "exception"],
  ] as const)("%s, and no other pays it", (_, amount, state) =>
    scripted(async (world) => {
      const { shop, sale, payout, look } = await payoutLost(world);
      const movement = payoutMovement(world, payout, shop.merchant, { amount });
      amend(world, today(world), (lines) => [...lines, lineFor(movement)]);
      await nextDay(world);
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject({ state, pays: [sale.order] });
      expect(await payoutsOf(world, shop)).toHaveLength(1);
    })(),
  );
});
