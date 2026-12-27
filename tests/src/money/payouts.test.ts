// Payouts to shops, from the sale handed over to the money received (spec §12, §16, §19, §27, §30, §32; S11; T1, T24, T34,
// T38, T40 to T43, T54 to T56; F14, F16; FQ124 to FQ126, FQ129; ADR-077; docs/plans/stage-4-settlements.md): prepared each
// day, previewed and sent by a person, followed until the partner says how each ended. After each test the whole
// database's books are read again (./orders.ts, `wrongInTheBooks`), and compared with what the partner holds.
// ./shares.test.ts says what holds a sale; ./payout-reads.test.ts, what Studio reads.
import {
  ensurePayouts,
  fakeEmbedding,
  handOver,
  lockOrder,
  openOrder,
  OUTCOME_NAMES,
  PartnerUnreachable,
  recordDebit,
  setFinalPrice,
  workOnce,
  type FakeClock,
  type OutcomeName,
} from "@monbro/api/testing";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, appSql } from "../database.ts";
import { staff, suspended } from "../support/money-cases.ts";
import { ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { removeOrders, taken, terms, wrongInTheBooks } from "./orders.ts";
import { DAY, HOUR, MINUTE, paid, paymentWorld, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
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
  type PaidShop,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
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

/** A shop whose one sale of 15 000 is ready to be paid, in a payout that waits to be sent. */
async function ready(world: PaymentWorld) {
  const finance = await someone(world, "finance");
  const shop = await paidShop(world);
  const sale = await sold(world, shop);
  await world.pass(HELD_FOR);
  await prepare(world);
  const payout = await onlyPayout(world, shop);
  return { finance, shop, sale, payout, look: () => onlyPayout(world, shop) };
}
/** The same, sent, of which the partner says nothing yet. */
async function sent(world: PaymentWorld) {
  const its = await ready(world);
  world.script.payout = new PartnerUnreachable("a test that says nothing yet");
  await sendNow(world, its.finance, [its.payout.id]);
  await world.work();
  const payout = await its.look();
  expect(payout).toMatchObject({ state: "submitted", amount: 15_000 });
  return { ...its, payout, say: (over = {}) => payoutMovement(world, payout, its.shop.merchant, over) };
}
/** What the partner holds of a sale's money. */
const money = async (world: PaymentWorld, { order }: { readonly order: string }) =>
  world.money(await world.payment(order));

/** The preparation, due now, while `sampled` is told of each reading of the clock it makes, the first being 1. */
async function prepareWhile(world: PaymentWorld, sampled: (reading: number) => void): Promise<void> {
  let readings = 0;
  const clock: FakeClock = {
    ...world.clock,
    sample: async (tx) => {
      const [running] = await tx`SELECT 1 FROM app.job WHERE kind = 'payouts.prepare' AND state = 'running'`;
      if (running !== undefined) sampled((readings += 1));
      return world.clock.sample(tx);
    },
  };
  await workOnce(
    { sql: world.sql, clock, storage: world.storage, embedding: fakeEmbedding() },
    { log: { write: () => undefined } },
  );
  expect(readings).toBeGreaterThan(1);
}
/** When the next preparation is due. */
const nextPreparation = async (world: PaymentWorld) =>
  (
    await world.sql<{ at: Date }[]>`
      SELECT run_at AS at FROM app.job WHERE kind = 'payouts.prepare' AND state = 'queued'`
  )[0]?.at.getTime();
const clockOf = (world: PaymentWorld) => Number(world.now().epochMicroseconds / 1000n);

describe("prepared once a day (FQ124)", () => {
  it(
    "puts each branch's payable sales in one payout, at six in the morning, the first collected first",
    trial(async (world) => {
      const shop = await paidShop(world);
      const other = await paidShop(world, { of: shop });
      // Paid before the first, and collected after it.
      const second = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      await second.price(9_000);
      const first = await sold(world, shop);
      world.clock.advance(MINUTE);
      await second.handOver();
      const elsewhere = await sold(world, other, 4_000);
      await prepare(world);
      expect(await payoutsOf(world)).toEqual([]);
      // The two days are over at about eight on the third day: it's the next morning's.
      await world.pass(2 * DAY + 21 * HOUR);
      expect(await payoutsOf(world)).toEqual([]);
      await world.pass(2 * HOUR);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { state: "preparing", amount: null, pays: [first.order, second.order] },
      ]);
      expect(await payoutsOf(world, other)).toMatchObject([{ state: "preparing", pays: [elsewhere.order] }]);
      const [mine] = await payoutsOf(world, shop);
      expect(await payoutSteps(world, mine?.id ?? "")).toEqual(["created"]);
      const path = `/v1/studio/payouts/${mine?.id ?? ""}`;
      const read = readAs("getStudioPayout", await ask(world, await someone(world, "finance"), "GET", path));
      expect((read["lines"] as Json[]).map((line) => line["sale_id"])).toEqual([first.order, second.order]);
      // Nothing has moved, and nothing was asked of the partner.
      expect(await money(world, first)).toEqual({ partner_clearing: 15_000, conditional_merchant_payable: 15_000 });
      expect(world.askedOut).toEqual([]);
    }),
  );
  it(
    "keeps one payout for a branch nobody pays for days: new sales join it, and those held leave it",
    trial(async (world) => {
      const { shop, sale, payout, look } = await ready(world);
      const later = await sold(world, shop, 6_000);
      await world.pass(3 * DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([{ id: payout.id, pays: [sale.order, later.order] }]);
      // The first is taken back by the partner: it's held.
      await world.plays.takeBack(sale.payment.theirs ?? "");
      await world.pass(DAY);
      expect(await look()).toMatchObject({ id: payout.id, state: "preparing", pays: [later.order] });
    }),
  );
  it.each<[string, (world: PaymentWorld, shop: PaidShop, on: boolean) => Promise<unknown>]>([
    [
      "its shop is restricted",
      (world, { merchant }, on) =>
        world.sql`UPDATE app.verification SET status = ${on ? "restricted" : "approved"} WHERE merchant_id = ${merchant}`,
    ],
    ["its branch is suspended", async (world, shop, on) => suspended(world, shop, await someone(world, "admin"), on)],
  ])("drops one whose every sale is held while %s, and makes another once one can be paid", (_, holds) =>
    trial(async (world) => {
      const { shop, sale, payout, look } = await ready(world);
      await holds(world, shop, true);
      await world.pass(DAY);
      expect(await look()).toMatchObject({ id: payout.id, state: "dropped", pays: [] });
      await holds(world, shop, false);
      await world.pass(DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { state: "dropped", pays: [] },
        { state: "preparing", pays: [sale.order] },
      ]);
    })(),
  );
  it(
    "does it once it's back when it was stopped at that hour, and twice changes nothing",
    trial(async (world) => {
      const { shop, payout } = await ready(world);
      const { version } = payout;
      await prepare(world);
      await prepare(world);
      expect(await payoutsOf(world, shop)).toEqual([{ ...payout, version }]);
      const [job] = await world.sql<{ at: Date }[]>`
        SELECT run_at AS at FROM app.job WHERE kind = 'payouts.prepare' AND state = 'queued'`;
      expect(job?.at.toISOString().slice(11, 16)).toBe("06:00");
    }),
  );
  it(
    "prepares nothing for a shop without an account, or whose account has no answer or was given less than 72 hours ago",
    trial(async (world) => {
      const without = await paidShop(world, { account: false });
      await sold(world, without);
      // Given as the world starts: its hours end a day after the sale's own.
      const recent = await paidShop(world, { givenAt: "2027-01-04T08:00:00Z" });
      const sale = await sold(world, recent);
      await world.pass(HELD_FOR);
      await prepare(world);
      expect(await payoutsOf(world)).toEqual([]);
      await world.pass(DAY);
      await prepare(world);
      expect(await payoutsOf(world)).toMatchObject([{ branch: recent.branch, pays: [sale.order] }]);
    }),
  );
});

describe("the preparation, when something goes wrong", () => {
  it(
    "prepares the other branches' though one fails, then that one's when it's tried again",
    trial(async (world) => {
      const shops = [await paidShop(world), await paidShop(world)];
      for (const shop of shops) await sold(world, shop);
      await world.pass(2 * DAY + 2 * HOUR);
      expect(await payoutsOf(world)).toEqual([]);
      await world.sql`UPDATE app.job SET run_at = created_at WHERE kind = 'payouts.prepare'`;
      await ensurePayouts(world);
      // The first reading says whether it's due; the second is the first branch's.
      await prepareWhile(world, (reading) => {
        if (reading === 2) throw new Error("a test's failure");
      });
      const [only, ...others] = await payoutsOf(world);
      expect([only, others]).toMatchObject([{ state: "preparing" }, []]);
      await world.pass(HOUR);
      const all = await payoutsOf(world);
      expect(new Set(all.map(({ branch }) => branch))).toEqual(new Set(shops.map(({ branch }) => branch)));
      expect(all).toHaveLength(2);
    }),
  );
  it(
    "comes back at once when it came just before its hour, and to the next morning once it's done",
    trial(async (world) => {
      await ready(world);
      const day = DAY;
      const six = Math.ceil((clockOf(world) - 6 * HOUR) / day) * day + 6 * HOUR;
      world.clock.advance(six - clockOf(world) - 1);
      await world.sql`UPDATE app.job SET run_at = created_at WHERE kind = 'payouts.prepare'`;
      await prepareWhile(world, (reading) => {
        if (reading === 2) world.clock.advance(2);
      });
      expect(await nextPreparation(world)).toBeLessThan(six + SECOND);
      await world.pass(SECOND);
      expect(await nextPreparation(world)).toBeGreaterThanOrEqual(six + day);
      expect(await nextPreparation(world)).toBeLessThan(six + day + SECOND);
    }),
  );
  // Its tables grow from nothing in seconds, faster than the database counts them again, which it does once a minute: told
  // that they hold nothing, it compares each sale with every other, and this took from 2 to 24 seconds. So here they're
  // read by their indexes, and counted once they hold a few sales, as they are long before a shop has two hundred.
  const indexed = appSql(8, { enable_seqscan: "off", jit: "off" });
  const admin = postgres(adminUrl(), { max: 1 });
  afterAll(() => Promise.all([indexed.end({ timeout: 5 }), admin.end({ timeout: 5 })]));
  it("puts two hundred sales in one payout, the first collected, and the next in another", async () => {
    const world = await paymentWorld(indexed);
    const { finance, shop, sale, payout } = await ready(world);
    const orders = [sale.order];
    // Written straight in our books, without their payments, which would take the partner half a minute.
    const sell = (sales: number) =>
      indexed.begin(async (tx) => {
        const of = await terms(tx, { branchId: shop.branch, variantId: shop.variant });
        for (let count = 0; count < sales; count += 1) {
          world.clock.advance(1);
          const now = world.now();
          const id = await openOrder(tx, of, now);
          await recordDebit(tx, await lockOrder(tx, id), taken(now, 15_000), now);
          await setFinalPrice(tx, await lockOrder(tx, id), 15_000, now);
          await handOver(tx, await lockOrder(tx, id), now);
          orders.push(id);
        }
      });
    await sell(20);
    await admin`ANALYZE app.paid_order, app.debit, app.journal_entry, app.journal_line, app.payout, app.payout_line`;
    await sell(180);
    await world.pass(HELD_FOR);
    await prepare(world);
    const [first, second, ...others] = await payoutsOf(world, shop);
    expect(others).toEqual([]);
    expect(first).toMatchObject({ id: payout.id, pays: orders.slice(0, 200) });
    expect(second).toMatchObject({ state: "preparing", pays: orders.slice(200) });
    const read = await preview(world, finance, [payout.id, second?.id ?? ""]);
    expect(read["total_xof"]).toBe(201 * 15_000);
    expect((await send(world, finance, read["preview_id"])).statusCode).toBe(201);
    await world.pass(MINUTE);
    expect(await payoutsOf(world, shop)).toMatchObject([
      { state: "confirmed", amount: 200 * 15_000 },
      { state: "confirmed", amount: 15_000 },
    ]);
    expect(await wrongInTheBooks(sql)).toEqual([]);
  });
});

describe("sent by a person, exactly as previewed (FQ124; F14)", () => {
  it(
    "leaves once, on the account the partner verified, and pays the shop its whole shares",
    trial(async (world) => {
      const { finance, shop, sale, payout, look } = await ready(world);
      const read = await preview(world, finance, [payout.id]);
      expect(read).toMatchObject({ total_xof: 15_000, left_out: [], payouts: [{ id: payout.id, amount_xof: 15_000 }] });
      const answer = await send(world, finance, read["preview_id"]);
      expect(answer.statusCode).toBe(201);
      expect(answer.json()).toMatchObject({ total_xof: 15_000, payouts: [{ id: payout.id, state: "sent" }] });
      expect(await look()).toMatchObject({ state: "submitted", amount: 15_000, sends: true });
      // The partner hasn't been called: the worker does, and says first that the share is ready to be paid (T24, T40).
      expect(world.askedOut).toEqual([]);
      expect(await money(world, sale)).toMatchObject({ conditional_merchant_payable: 15_000 });
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null, amount: 15_000 });
      expect(sendsOf(world, payout)).toBe(1);
      const asked = { reference: payout.reference, amount: 15_000, merchant: shop.merchant, account: shop.account };
      expect(world.sentOut).toEqual([asked]);
      expect(await money(world, sale)).toEqual({});
      expect(await payoutSteps(world, payout.id)).toEqual([
        "created",
        "sent by an operator",
        "answered pending",
        "heard confirmed",
        "confirmed",
      ]);
      const [row] = await world.sql`
        SELECT account_id, approved_by, approved_at < confirmed_at AS after FROM app.payout WHERE id = ${payout.id}`;
      expect(row).toEqual({ account_id: shop.account, approved_by: finance, after: true });
    }),
  );
  it(
    "leaves with others, each to its shop, and one that can't leave is left out",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      const shops = [await paidShop(world), await paidShop(world)] as const;
      const [mine, theirs] = [await sold(world, shops[0], 7_000), await sold(world, shops[1], 8_000)];
      await world.pass(HELD_FOR + DAY);
      const [second, third] = [await onlyPayout(world, shops[0]), await onlyPayout(world, shops[1])];
      expect([second.pays, third.pays]).toEqual([[mine.order], [theirs.order]]);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shops[1].merchant}`;
      await sendNow(world, finance, [payout.id]);
      const read = await preview(world, finance, [third.id, payout.id, second.id]);
      expect(read).toMatchObject({
        total_xof: 7_000,
        payouts: [{ id: second.id }],
        left_out: [
          { payout_id: third.id, reference: third.reference, why: "nothing_left" },
          { payout_id: payout.id, reference: payout.reference, why: "already_sent" },
        ],
      });
      expect((await send(world, finance, read["preview_id"])).statusCode).toBe(201);
      expect(new Map((await payoutsOf(world)).map(({ id, state }) => [id, state]))).toEqual(
        new Map([
          [payout.id, "submitted"],
          [second.id, "submitted"],
          [third.id, "preparing"],
        ]),
      );
    }),
  );
  it.each<[string, (world: PaymentWorld, its: Awaited<ReturnType<typeof ready>>) => Promise<unknown>]>([
    [
      "ten minutes went by",
      (world) => {
        world.clock.advance(10 * MINUTE);
        return Promise.resolve();
      },
    ],
    [
      "someone sent it meanwhile",
      async (world, { payout }) => sendNow(world, await someone(world, "admin"), [payout.id]),
    ],
    [
      "the shop was restricted",
      (world, { shop }) =>
        world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`,
    ],
    ["the branch was suspended", async (world, { shop }) => suspended(world, shop, await someone(world, "admin"))],
    [
      "the partner took the payment back",
      async (world, { sale }) => {
        await world.plays.takeBack(sale.payment.theirs ?? "");
        await world.pass(0);
      },
    ],
    [
      "another account was given",
      (world, { shop }) =>
        world.sql.begin(async (tx) => {
          await tx`UPDATE app.payout_account SET replaced_at = given_at, version = version + 1 WHERE id = ${shop.account}`;
          await verifiedAccount(tx, shop.merchant);
        }),
    ],
    [
      "the name the account is in was corrected",
      (world, { shop }) => world.sql`
        INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
        VALUES (${`vnm_${shop.merchant.slice(4)}`}, ${shop.merchant}, 'shop', 'Maison Awa et fils', '2027-01-05T08:00:00Z')`,
    ],
  ])("sends nothing once %s: the preview is stale", (_, meanwhile) =>
    trial(async (world) => {
      const its = await ready(world);
      const read = await preview(world, its.finance, [its.payout.id]);
      await meanwhile(world, its);
      const before = await its.look();
      expect(await refusal(send(world, its.finance, read["preview_id"]))).toEqual([409, "PREVIEW_STALE"]);
      expect(await its.look()).toEqual(before);
    })(),
  );
  it(
    "sends nothing once a sale joined the payout, though what was previewed could still leave",
    trial(async (world) => {
      const { finance, shop, payout, look } = await ready(world);
      const more = await sold(world, shop, 6_000);
      await world.pass(HELD_FOR);
      const read = await preview(world, finance, [payout.id]);
      expect(read["total_xof"]).toBe(15_000);
      await prepare(world);
      expect((await look()).pays).toHaveLength(2);
      expect(await refusal(send(world, finance, read["preview_id"]))).toEqual([409, "PREVIEW_STALE"]);
      const again = await preview(world, finance, [payout.id]);
      expect(again["total_xof"]).toBe(21_000);
      expect((await send(world, finance, again["preview_id"])).statusCode).toBe(201);
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed", amount: 21_000 });
      expect(await money(world, more)).toEqual({});
    }),
  );
  it(
    "leaves without a sale held since it was prepared, which waits for the next",
    trial(async (world) => {
      const { finance, shop, sale, payout, look } = await ready(world);
      const second = await sold(world, shop, 6_000);
      await world.pass(HELD_FOR + DAY);
      await world.plays.takeBack(sale.payment.theirs ?? "");
      await world.pass(0);
      expect((await look()).pays).toEqual([sale.order, second.order]);
      await sendNow(world, finance, [payout.id]);
      expect(await look()).toMatchObject({ state: "submitted", amount: 6_000, pays: [second.order] });
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "is the operator's own preview, and there must be something to send",
    trial(async (world) => {
      const { finance, shop, payout, look } = await ready(world);
      const other = await someone(world, "finance");
      const read = await preview(world, finance, [payout.id]);
      expect(await refusal(send(world, other, read["preview_id"]))).toEqual([404, "NOT_FOUND"]);
      expect(await refusal(send(world, finance, "psp_none"))).toEqual([404, "NOT_FOUND"]);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      const empty = await preview(world, finance, [payout.id]);
      expect(empty).toMatchObject({ payouts: [], total_xof: 0, left_out: [{ why: "nothing_left" }] });
      expect(await refusal(send(world, finance, empty["preview_id"]))).toEqual([409, "STATE_CONFLICT"]);
      expect(await look()).toMatchObject({ state: "preparing" });
    }),
  );
  it(
    "answers the same again to the same key, and refuses it with another preview (T54)",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      const [read, second] = [await preview(world, finance, [payout.id]), await preview(world, finance, [payout.id])];
      const key = "5d0c4f0e-6d5f-4b0a-9d3c-7a2b1c0d9e8f";
      const first = await send(world, finance, read["preview_id"], key);
      expect(first.statusCode).toBe(201);
      await world.pass(MINUTE);
      const again = await send(world, finance, read["preview_id"], key);
      expect([again.statusCode, again.body]).toEqual([201, first.body]);
      expect(await refusal(send(world, finance, second["preview_id"], key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
      expect(await refusal(send(world, finance, second["preview_id"]))).toEqual([409, "PREVIEW_STALE"]);
      expect(sendsOf(world, payout)).toBe(1);
      // Someone who's no longer of finance reads nothing of it again, whatever their key had answered (T6).
      await world.sql`UPDATE app.studio_role SET revoked_at = granted_at WHERE user_id = ${finance}`;
      expect(await refusal(send(world, finance, read["preview_id"], key))).toEqual([403, "FORBIDDEN"]);
    }),
  );
});

describe("followed until its outcome is known (T34, T41, T55; F16)", () => {
  type End = readonly [state: string, detail: string | null, sends: number];
  /** How each way the partner can answer ends, three days later, and how often the instruction left. */
  const ENDS: Partial<Record<OutcomeName, End>> = {
    success: ["confirmed", null, 1],
    refused: ["refused", "other", 1],
    declined: ["refused", "other", 1],
    account_closed: ["refused", "account", 1],
    silent_then_success: ["confirmed", null, 1],
    silent_then_refused: ["refused", "other", 1],
    late_success: ["confirmed", null, 1],
    two_days: ["confirmed", null, 1],
    never_received: ["confirmed", null, 2],
    message_twice: ["confirmed", null, 1],
    messages_out_of_order: ["confirmed", null, 1],
    messages_disagree: ["confirmed", null, 1],
    bare_message: ["confirmed", null, 1],
    no_message: ["confirmed", null, 1],
    wrong_amount: ["exception", "mismatch", 1],
    unmapped_code: ["exception", "unknown_status", 1],
  };
  it("covers every way a payout can go", () => {
    expect(Object.keys(ENDS).toSorted()).toEqual(OUTCOME_NAMES.filter((name) => name !== "debited_twice").toSorted());
  });
  it.each(Object.entries(ENDS))("%s", (outcome, [state, detail, sends]) =>
    trial(
      async (world) => {
        const { finance, shop, sale, payout } = await ready(world);
        await world.plays.play("payout", payout.reference, outcome as OutcomeName);
        await sendNow(world, finance, [payout.id]);
        // Not the next morning's: it would make another of the sale the partner refused.
        await world.sql`DELETE FROM app.job WHERE kind = 'payouts.prepare'`;
        await world.pass(3 * DAY);
        const [its, ...others] = await payoutsOf(world, shop);
        expect(others).toEqual([]);
        expect(its).toMatchObject({ state, amount: 15_000, asks: false, sends: false });
        expect(its?.trouble ?? its?.refusal ?? null).toBe(detail);
        expect(sendsOf(world, payout)).toBe(sends);
        expect(await money(world, sale)).toEqual(
          state === "confirmed" ? {} : { partner_clearing: 15_000, merchant_eligible: 15_000 },
        );
        expect(its?.pays).toEqual(state === "refused" ? [] : [sale.order]);
      },
      undefined,
      outcome !== "wrong_amount",
    )(),
  );
  it.each(["its messages alone", "its answers alone"])("is paid by %s", (which) =>
    trial(
      async (world) => {
        const { finance, sale, payout, look } = await ready(world);
        await sendNow(world, finance, [payout.id]);
        await world.pass(HOUR);
        expect(await look()).toMatchObject({ state: "confirmed" });
        expect(await money(world, sale)).toEqual({});
      },
      { messages: which.startsWith("its messages"), answers: which.startsWith("its answers") },
    )(),
  );
  it(
    "refused, its sales are paid by the next one, and once for all",
    trial(async (world) => {
      const { finance, shop, sale, payout } = await ready(world);
      await world.plays.play("payout", payout.reference, "refused");
      await sendNow(world, finance, [payout.id]);
      await world.pass(DAY);
      const [first, next] = await payoutsOf(world, shop);
      expect(first).toMatchObject({ id: payout.id, state: "refused", refusal: "other", pays: [], amount: 15_000 });
      expect(next).toMatchObject({ state: "preparing", pays: [sale.order] });
      await sendNow(world, finance, [next?.id ?? ""]);
      await world.pass(MINUTE);
      expect(await payoutsOf(world, shop)).toMatchObject([{ state: "refused" }, { state: "confirmed" }]);
      expect(await money(world, sale)).toEqual({});
    }),
  );
  it(
    "refused because of the account, nothing of the shop's is paid on it again: its owner gives one, and 72 hours go by",
    trial(async (world) => {
      const { finance, shop, sale, payout } = await ready(world);
      const branch = await paidShop(world, { of: shop });
      const other = await sold(world, branch, 7_000);
      await world.plays.play("payout", payout.reference, "account_closed");
      await sendNow(world, finance, [payout.id]);
      await world.pass(HELD_FOR + DAY);
      expect(await payoutsOf(world)).toMatchObject([{ id: payout.id, state: "refused", refusal: "account" }]);
      const owner = await staff(world, shop, "owner");
      const account = async () =>
        readAs("getPayoutAccount", await ask(world, owner, "GET", `/v1/merchants/${shop.merchant}/payout-account`))[
          "account"
        ];
      expect(await account()).toMatchObject({ state: "refused", number_suffix: "12" });
      const at = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
      await world.sql.begin(async (tx) => {
        await tx`UPDATE app.payout_account SET replaced_at = ${at}, version = version + 1 WHERE id = ${shop.account}`;
        await verifiedAccount(tx, shop.merchant, at);
      });
      expect(await account()).toMatchObject({ state: "verified", number_suffix: "12" });
      await world.pass(2 * DAY);
      expect(await payoutsOf(world)).toHaveLength(1);
      await world.pass(2 * DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([{ state: "refused" }, { pays: [sale.order] }]);
      expect(await payoutsOf(world, branch)).toMatchObject([{ state: "preparing", pays: [other.order] }]);
    }),
  );
  it.each([
    ["less than asked", { amount: 14_999 }],
    ["more than asked", { amount: 15_001 }],
    ["another currency", { currency: "EUR" }],
    ["another shop", { merchant: "mrc_another" }],
    ["no shop", { merchant: null }],
  ] as const)("posts nothing for %s, whoever says so, and frees no sale", (_, change) =>
    scripted(async (world) => {
      const { sale, payout, look, say } = await sent(world);
      await world.tell(say(change));
      await world.work();
      expect(await look()).toMatchObject({ state: "submitted", asks: true });
      recordPayout(world, say(change));
      await world.pass(DAY);
      expect(await look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: false, pays: [sale.order] });
      expect(await money(world, sale)).toEqual({ partner_clearing: 15_000, merchant_eligible: 15_000 });
      expect(sendsOf(world, payout)).toBe(1);
    })(),
  );
  it(
    "isn't refused by a message alone: its record is asked, and nothing is freed until it says so (F16)",
    scripted(async (world) => {
      const { sale, look, say } = await sent(world);
      await world.tell(say({ status: "failed", code: "REFUSED", effectiveAt: null }));
      await world.work();
      expect(await look()).toMatchObject({ state: "submitted", asks: true, pays: [sale.order], said: "failed" });
      recordPayout(world, say());
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null, pays: [sale.order] });
    }),
  );
  it(
    "paid after all once it was refused: its sale is held at once, whoever says so, so it isn't paid twice",
    scripted(async (world) => {
      const { finance, shop, sale, payout, say } = await sent(world);
      recordPayout(world, say({ status: "failed", code: "REFUSED", effectiveAt: null }));
      await world.pass(DAY);
      const [, next] = await payoutsOf(world, shop);
      expect(next).toMatchObject({ state: "preparing", pays: [sale.order] });
      const read = await preview(world, finance, [next?.id ?? ""]);
      expect(read["total_xof"]).toBe(15_000);
      await world.tell(say());
      await world.work();
      expect(await payoutsOf(world, shop)).toMatchObject([{ id: payout.id, state: "refused", asks: true }, {}]);
      expect(await refusal(send(world, finance, read["preview_id"]))).toEqual([409, "PREVIEW_STALE"]);
      expect((await preview(world, finance, [next?.id ?? ""]))["left_out"]).toMatchObject([{ why: "nothing_left" }]);
      recordPayout(world, say());
      await world.pass(DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { id: payout.id, state: "refused", trouble: "mismatch", asks: false },
        { state: "dropped" },
      ]);
      expect(await money(world, sale)).toEqual({ partner_clearing: 15_000, merchant_eligible: 15_000 });
    }),
  );
  it(
    "that says otherwise once it's paid changes no money",
    scripted(async (world) => {
      const { sale, look, say } = await sent(world);
      recordPayout(world, say());
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
      for (const said of [
        { status: "failed", effectiveAt: null },
        { status: "reversed", reversedAt: 1_799_000_000_000_000n },
      ] as const) {
        recordPayout(world, say(said));
        await world.tell(say(said));
        await world.pass(HOUR);
        expect(await look()).toMatchObject({ state: "confirmed", trouble: "mismatch", pays: [sale.order] });
        expect(await money(world, sale)).toEqual({});
      }
    }),
  );
  it(
    "that never had it gets the very same again, and a call that's lost is asked about (T41)",
    trial(async (world) => {
      const { finance, payout, look } = await ready(world);
      world.script.payout = new PartnerUnreachable("the line is cut");
      await sendNow(world, finance, [payout.id]);
      await world.pass(10 * MINUTE);
      expect(await look()).toMatchObject({ state: "submitted", sends: false });
      expect(sendsOf(world, payout)).toBe(1);
      world.script.payout = null;
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "confirmed" });
      expect(sendsOf(world, payout)).toBe(2);
      expect(await payoutSteps(world, payout.id)).toEqual([
        "created",
        "sent by an operator",
        "no_answer",
        "answered not_received",
        "sent",
        "answered pending",
        "heard confirmed",
        "confirmed",
      ]);
    }),
  );
  it(
    "is told by a message that only says something changed, or names the movement alone",
    scripted(async (world) => {
      const { payout, look, say } = await sent(world);
      recordPayout(world, say({ status: "pending", effectiveAt: null }));
      await world.hint(payout, "payout");
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "submitted", said: "pending" });
      await world.tell(say({ reference: null }));
      await world.work();
      // Without our reference it isn't what we asked: the record settles it.
      expect(await look()).toMatchObject({ state: "submitted", asks: true });
      recordPayout(world, say());
      await world.pass(MINUTE + 20 * SECOND);
      expect(await look()).toMatchObject({ state: "confirmed" });
    }),
  );
});
