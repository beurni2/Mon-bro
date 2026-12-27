// Two things at once around a payout (spec §13, §16, §19; T1, T24, T34, T42, T54; F14; FQ124; ADR-077;
// docs/plans/stage-4-settlements.md sections 3 to 5), on connections of their own: whatever would hold a sale, a second
// sending or the daily preparation, against a sending, or against one that goes again since the partner never had it
// (docs/plans/stage-4-never-had.md); and a message against a question. Whichever comes first, the partner is never told to
// pay a sale that something held, and never twice.
import { lockOrder, lockSwitches, makePayout, PartnerUnreachable, type Heard } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
import { reporting, reportPath, send as write, suspended } from "../support/money-cases.ts";
import { answered, ask, people, someone } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, inTurn, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { verifiedAccount } from "./payout-rows.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  payoutSteps,
  prepare,
  preview,
  recordPayout,
  send,
  sendNow,
  sendsOf,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(12);
beforeAll(async () => {
  await removeOrders(sql, []);
  await newBooks(sql);
});
// The preparation reads every shop, and each test starts its clock again: the next one finds no other's sales.
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);
const at = (world: PaymentWorld) => new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();

/** A shop with a sale of `xof` in a payout previewed, that waits to be sent. */
async function previewed(world: PaymentWorld, xof = 15_000) {
  const finance = await someone(world, "finance");
  const shop = await paidShop(world);
  const sale = await sold(world, shop, xof);
  // Its buyer has a phone, as every account does.
  await world.sql`INSERT INTO app.user_phone (user_id, phone_e164, verified_at)
                  VALUES (${sale.buyer}, ${`+22670${String(Math.floor(Math.random() * 900_000) + 100_000)}`}, '2027-01-04T08:00:00Z')`;
  await world.pass(2 * DAY);
  await prepare(world);
  const payout = await onlyPayout(world, shop);
  const read = await preview(world, finance, [payout.id]);
  const its = { finance, shop, sale, payout, previewId: read["preview_id"] };
  /** The status the sending came to, once it did. */
  const sent: { code?: number } = {};
  const sending = async () => {
    const { statusCode } = await send(world, finance, its.previewId);
    sent.code = statusCode;
  };
  return { ...its, sent, sending };
}
type Its = Awaited<ReturnType<typeof previewed>>;

/** What would hold its sale, each as the server does it: under the lock it takes first. */
const HOLDS: readonly (readonly [string, string, (world: PaymentWorld, its: Its) => Promise<unknown>])[] = [
  [
    "its buyer opens a dispute",
    "paid_order",
    async (world, { sale }) => {
      const answer = await write(world, sale.buyer, reportPath, reporting(sale.payment.id, "defective"));
      expect(answer.statusCode).toBe(201);
    },
  ],
  [
    "the partner takes the payment back",
    "paid_order",
    async (world, { sale }) => {
      await world.plays.takeBack(sale.payment.theirs ?? "");
      await world.pass(0);
    },
  ],
  [
    "its shop is restricted",
    "verification",
    async (world, { shop }) => {
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
    },
  ],
  [
    "its branch is suspended",
    "switches",
    async (world, { shop }) => suspended(world, shop, await someone(world, "admin")),
  ],
  [
    "its shop's name is corrected",
    "verification",
    (world, { shop }) =>
      world.sql.begin(async (tx) => {
        await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${shop.merchant} FOR UPDATE`;
        await tx`INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
                 VALUES (${randomId("vnm")}, ${shop.merchant}, 'shop', 'Maison Awa et fils', ${at(world)})`;
      }),
  ],
  [
    "its shop gives another account",
    "payout_account",
    (world, { shop }) =>
      world.sql.begin(async (tx) => {
        await tx`UPDATE app.payout_account SET replaced_at = ${at(world)}, version = version + 1 WHERE id = ${shop.account}`;
        await verifiedAccount(tx, shop.merchant, at(world));
      }),
  ],
];
/** Locks what both wait for: the row of `table`, or the switches. */
const row =
  (table: string, { shop, sale }: Its) =>
  (tx: TransactionSql): Promise<unknown> =>
    table === "switches"
      ? lockSwitches(tx, "whole")
      : table === "paid_order"
        ? tx`SELECT 1 FROM app.paid_order WHERE id = ${sale.order} FOR UPDATE`
        : table === "verification"
          ? tx`SELECT 1 FROM app.verification WHERE merchant_id = ${shop.merchant} FOR UPDATE`
          : // Weaker, so that nothing waits for it by a foreign key alone.
            tx`SELECT 1 FROM app.payout_account WHERE id = ${shop.account} FOR NO KEY UPDATE`;

describe("whatever would hold a sale, against a sending (F14)", () => {
  it.each(HOLDS)("%s first: nothing leaves", (_, table, holds) =>
    trial(async (world) => {
      const its = await previewed(world);
      await inTurn(world, row(table, its), [() => holds(world, its), its.sending]);
      expect(its.sent.code).toBe(409);
      expect(await onlyPayout(world, its.shop)).toMatchObject({ id: its.payout.id, state: "preparing" });
      await world.pass(MINUTE);
      expect(sendsOf(world, its.payout)).toBe(0);
    })(),
  );
  it.each(HOLDS)("the sending first, then %s: the sale has left, and is paid once", (_, table, holds) =>
    trial(async (world) => {
      const its = await previewed(world);
      await inTurn(world, row(table, its), [its.sending, () => holds(world, its)]);
      expect(its.sent.code).toBe(201);
      await world.pass(HOUR);
      expect(await payoutsOf(world, its.shop)).toMatchObject([
        { id: its.payout.id, state: "confirmed", amount: 15_000 },
      ]);
      expect(sendsOf(world, its.payout)).toBe(1);
    })(),
  );
});

describe("whatever would hold a sale, against a payout about to go again, since the partner never had it (T41, T42)", () => {
  // What the partner takes back is heard by the worker, which would send it as well.
  const holding = HOLDS.filter(([what]) => !what.startsWith("the partner"));
  /** Sent, and never had: the worker's next turn sends it again. */
  const due = async (world: PaymentWorld): Promise<Its> => {
    const its = await previewed(world);
    recordPayout(world);
    await its.sending();
    await world.work();
    world.clock.advance(HOUR);
    const path = `/v1/studio/payouts/${its.payout.id}/reconcile`;
    await answered(world, its.finance, "reconcileStudioPayout", path, { reason: "Cet argent est attendu." });
    expect([sendsOf(world, its.payout), await onlyPayout(world, its.shop)]).toMatchObject([1, { sends: true }]);
    return its;
  };
  it.each(holding)("%s first: it doesn't leave again", (_, table, holds) =>
    scripted(async (world) => {
      const its = await due(world);
      await inTurn(world, row(table, its), [() => holds(world, its), () => world.work()]);
      await world.pass(HOUR);
      expect([sendsOf(world, its.payout), await onlyPayout(world, its.shop)]).toMatchObject([
        1,
        { state: "submitted", sends: false },
      ]);
    })(),
  );
  it.each(holding)("it leaves first, then %s: the sale has left, and is paid once", (_, table, holds) =>
    scripted(async (world) => {
      const its = await due(world);
      await inTurn(world, row(table, its), [() => world.work(), () => holds(world, its)]);
      expect(sendsOf(world, its.payout)).toBe(2);
      recordPayout(world, payoutMovement(world, { ...its.payout, amount: 15_000 }, its.shop.merchant));
      await world.pass(HOUR);
      expect(sendsOf(world, its.payout)).toBe(2);
      expect(await payoutsOf(world, its.shop)).toMatchObject([
        { id: its.payout.id, state: "confirmed", trouble: null },
      ]);
    })(),
  );
});

describe("a refund of the same payment that the partner contradicts, against a sending (F14, T42)", () => {
  it.each(["first", "second"])("%s: the sale leaves only if nothing was said of it yet", (when) =>
    trial(async (world) => {
      const its = await previewed(world, 10_000);
      const [refund] = await world.refunds(its.sale.payment.debit ?? "");
      expect(refund).toMatchObject({ amount: 5_000, state: "confirmed" });
      if (refund === undefined) throw new Error("nothing was given back");
      const over = { status: "failed", effectiveAt: null, providerReference: refund.theirs ?? "" } as const;
      await world.tell(world.refundMovement(refund, its.shop.merchant, over));
      const doubting = () => world.work();
      await inTurn(world, its.sale.order, when === "first" ? [doubting, its.sending] : [its.sending, doubting]);
      expect(its.sent.code).toBe(when === "first" ? 409 : 201);
      // Its record says that the refund went through, as we had it.
      await world.pass(HOUR);
      expect((await world.refunds(its.sale.payment.debit ?? ""))[0]).toMatchObject({ asks: false, trouble: null });
      expect(await onlyPayout(world, its.shop)).toMatchObject({ state: when === "first" ? "preparing" : "confirmed" });
      expect(sendsOf(world, its.payout)).toBe(when === "first" ? 0 : 1);
    })(),
  );
});

describe("the clock is read once nothing is waited for any more (T1)", () => {
  it(
    "a preview whose ten minutes end while its sending waits is stale",
    trial(async (world) => {
      const its = await previewed(world);
      world.clock.advance(9 * MINUTE);
      await inTurn(world, its.sale.order, [its.sending], () => {
        world.clock.advance(MINUTE);
      });
      expect(its.sent.code).toBe(409);
      expect(await onlyPayout(world, its.shop)).toMatchObject({ state: "preparing" });
    }),
  );
  it(
    "what the partner says is dated from when it's written",
    scripted(async (world) => {
      const its = await previewed(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await its.sending();
      await world.work();
      const done = payoutMovement(world, { ...its.payout, amount: 15_000 }, its.shop.merchant);
      await world.tell(done);
      await inTurn(world, its.sale.order, [() => world.work()], () => {
        world.clock.advance(5 * MINUTE);
      });
      const [row] = await world.sql<{ at: Date; heard: Date }[]>`
        SELECT max(e.at) AS at, min(e.at) FILTER (WHERE e.kind = 'heard') AS heard
        FROM app.payout_event e WHERE e.payout_id = ${its.payout.id}`;
      expect([row?.at.toISOString(), row?.heard.toISOString()]).toEqual([at(world), at(world)]);
    }),
  );
  it(
    "the preparation takes a sale whose time comes while it waits",
    trial(async (world) => {
      const its = await previewed(world);
      const more = await sold(world, its.shop);
      await world.pass(2 * DAY - MINUTE);
      expect((await onlyPayout(world, its.shop)).pays).toEqual([its.sale.order]);
      await inTurn(world, its.sale.order, [() => prepare(world)], () => {
        world.clock.advance(2 * MINUTE);
      });
      expect((await onlyPayout(world, its.shop)).pays).toEqual([its.sale.order, more.order]);
    }),
  );
});

describe("two sendings, and the daily preparation", () => {
  it(
    "two operators who previewed the same payout send it once",
    trial(async (world) => {
      const its = await previewed(world);
      const other = await someone(world, "admin");
      const theirs = (await preview(world, other, [its.payout.id]))["preview_id"];
      const codes: number[] = [];
      const second = async () => {
        codes.push((await send(world, other, theirs)).statusCode);
      };
      await inTurn(world, its.sale.order, [its.sending, second]);
      expect([its.sent.code, ...codes]).toEqual([201, 409]);
      await world.pass(MINUTE);
      expect(sendsOf(world, its.payout)).toBe(1);
      expect(await payoutSteps(world, its.payout.id)).toEqual([
        ...["created", "sent by an operator", "answered pending", "heard confirmed", "confirmed"],
      ]);
    }),
  );
  it(
    "the same sending twice at once, under one key, leaves once and answers the same (T54)",
    trial(async (world) => {
      const its = await previewed(world);
      const key = "0c1f7a52-3f0c-4a55-9d36-0b8f3d8e6a11";
      const bodies: string[] = [];
      const once = async () => {
        const answer = await send(world, its.finance, its.previewId, key);
        expect(answer.statusCode).toBe(201);
        bodies.push(answer.body);
      };
      const all: Promise<void>[] = [once(), once(), once()];
      await Promise.all(all);
      expect(new Set(bodies).size).toBe(1);
      await world.pass(MINUTE);
      expect(sendsOf(world, its.payout)).toBe(1);
    }),
  );
  it.each(["first", "second"])("the preparation, %s, never puts in it a sale nobody previewed", (when) =>
    trial(async (world) => {
      const its = await previewed(world);
      // A second sale can be paid since then, and the worker is about to prepare it.
      const more = await sold(world, its.shop, 15_000);
      await world.pass(DAY + 20 * HOUR);
      world.clock.advance(4 * HOUR);
      const read = await preview(world, its.finance, [its.payout.id]);
      const codes: number[] = [];
      const sending = async () => {
        codes.push((await send(world, its.finance, read["preview_id"])).statusCode);
      };
      const preparing = () => prepare(world);
      await inTurn(world, its.sale.order, when === "first" ? [preparing, sending] : [sending, preparing]);
      const payouts = await payoutsOf(world, its.shop);
      expect(codes).toEqual([when === "first" ? 409 : 201]);
      expect(payouts).toMatchObject(
        when === "first"
          ? [{ state: "preparing", pays: [its.sale.order, more.order] }]
          : [
              { amount: 15_000, pays: [its.sale.order] },
              { state: "preparing", pays: [more.order] },
            ],
      );
    })(),
  );
  it(
    "the preparation leaves a sale in the payout that another worker's, at once, has just put it in",
    trial(async (world) => {
      const shop = await paidShop(world);
      const { order } = await sold(world, shop, 15_000);
      await world.pass(HELD_FOR);
      const { provider, environment } = world.partner;
      const of = { branch_id: shop.branch, merchant_id: shop.merchant, provider, environment };
      // This one had found no payout that waits when it came to wait for the sale.
      const other = async (tx: TransactionSql) => {
        await lockOrder(tx, order);
        await makePayout(tx, of, [order], await world.clock.sample(tx));
      };
      await inTurn(world, other, [() => prepare(world)]);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "preparing", pays: [order] });
    }),
  );
});

describe("the preparation that cuts one above what the partner pays at once, and its sending (FQ124)", () => {
  it.each(["first", "second"])("cut %s, its sales are never in two payouts that leave", (when) =>
    trial(async (world) => {
      const its = await previewed(world);
      const more = await sold(world, its.shop, 15_000);
      await world.pass(DAY + 20 * HOUR);
      world.clock.advance(4 * HOUR);
      await prepare(world);
      expect(await onlyPayout(world, its.shop)).toMatchObject({ pays: [its.sale.order, more.order] });
      const read = await preview(world, its.finance, [its.payout.id]);
      const payoutNetworks = world.partner.payoutNetworks.map((network) => ({ ...network, mostXof: 20_000 }));
      Object.assign(world.partner, { payoutNetworks });
      const codes: number[] = [];
      const sending = async () => {
        codes.push((await send(world, its.finance, read["preview_id"])).statusCode);
      };
      const cutting = () => prepare(world);
      await inTurn(world, its.sale.order, when === "first" ? [cutting, sending] : [sending, cutting]);
      expect(codes).toEqual([when === "first" ? 409 : 201]);
      expect(await payoutsOf(world, its.shop)).toMatchObject(
        when === "first"
          ? [
              { state: "preparing", amount: null, pays: [its.sale.order] },
              { state: "preparing", amount: null, pays: [more.order] },
            ]
          : [{ amount: 30_000, pays: [its.sale.order, more.order] }],
      );
    })(),
  );
});

describe("the partner's word, from two sides at once (T34)", () => {
  it.each(["message", "question"])("the %s first: it's paid once, and each says so", (first) =>
    scripted(async (world) => {
      const its = await previewed(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, its.finance, [its.payout.id]);
      await world.work();
      await world.pass(MINUTE);
      const done = payoutMovement(world, { ...its.payout, amount: 15_000 }, its.shop.merchant);
      recordPayout(world, done);
      await world.sql`DELETE FROM app.job WHERE kind = 'payout.follow'`;
      await world.tell(done);
      const message = () => world.work();
      const question = async () => {
        const body = { reason: "Pour voir." };
        await answered(
          world,
          its.finance,
          "reconcileStudioPayout",
          `/v1/studio/payouts/${its.payout.id}/reconcile`,
          body,
        );
      };
      // Asked before the lock is held, so that both hold the partner's word as they wait.
      await inTurn(world, its.sale.order, first === "message" ? [message, question] : [question, message]);
      expect(await onlyPayout(world, its.shop)).toMatchObject({ state: "confirmed", trouble: null });
      const steps = await payoutSteps(world, its.payout.id);
      expect(steps.filter((step) => step === "confirmed")).toHaveLength(1);
      expect(sendsOf(world, its.payout)).toBe(1);
    })(),
  );
  it(
    "refused while a sending on the same account waits: that one doesn't leave on an account the partner can't pay",
    scripted(async (world) => {
      const its = await previewed(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await its.sending();
      await world.work();
      const other = await paidShop(world, { of: its.shop });
      const sale = await sold(world, other);
      await world.pass(2 * DAY);
      await prepare(world);
      const next = await onlyPayout(world, other);
      const read = await preview(world, its.finance, [next.id]);
      const failed = payoutMovement(world, { ...its.payout, amount: 15_000 }, its.shop.merchant, {
        ...{ status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null },
      });
      // It's asked, and answers only once the account is locked: both then wait for it.
      const answer = Promise.withResolvers<Heard>();
      world.script.payout = answer.promise;
      const lookups = world.askedOut.length;
      const path = `/v1/studio/payouts/${its.payout.id}/reconcile`;
      const asking = ask(world, its.finance, "POST", path, { reason: "Pour voir." });
      await expect.poll(() => world.askedOut.length).toBeGreaterThan(lookups);
      const refuse = () => {
        answer.resolve({ movements: [failed], declined: null, raw: "a test's answer" });
        return asking;
      };
      const codes: number[] = [];
      const sending = async () => {
        codes.push((await send(world, its.finance, read["preview_id"])).statusCode);
      };
      await inTurn(world, row("payout_account", its), [refuse, sending]);
      expect(codes).toEqual([409]);
      expect(await onlyPayout(world, its.shop)).toMatchObject({ state: "refused", refusal: "account" });
      expect(await onlyPayout(world, other)).toMatchObject({ state: "preparing", pays: [sale.order] });
    }),
  );
});
