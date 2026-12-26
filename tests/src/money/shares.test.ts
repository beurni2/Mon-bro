// Where the money of each sale is (spec §13, §16; T1, T36, T40, T42, T43, T59; F14; FQ125, FQ129;
// docs/plans/stage-4-settlements.md section 2): each state, each reason that holds it with its date and where it's
// followed, the bounds of its two times, and the same answer whether one sale is asked about or many.
// ./payment-reads.test.ts has what finance reads of it beside a payment.
import { saleMoney, salesMoney, shareOf, type Hold, type SaleMoney } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
import {
  deciding,
  onlyCase,
  previewed,
  report,
  send,
  staff,
  studioStep,
  suspended,
  switched,
} from "../support/money-cases.ts";
import { people, someone } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { acts, asked, DAY, HOUR, lost, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import { verifiedAccount } from "./payout-rows.ts";
import { onlyPayout, paidShop, payoutMovement, prepare, recordPayout, sendNow, sold } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

const HOUR_US = 3_600_000_000n;
/** An instant of the world's, as an answer writes it. */
const instant = (us: bigint | string) => new Date(Number(BigInt(us) / 1000n)).toISOString();
const nowUs = (world: PaymentWorld) => world.now().epochMicroseconds;
/** A sale's share as it reads now, or `later` microseconds later. */
const share = (world: PaymentWorld, order: string, later = 0n) =>
  world.sql.begin((tx) => shareOf(tx, order, { ...world.now(), epochMicroseconds: nowUs(world) + later }));
/** What holds it, whatever its time. */
const holds = async (world: PaymentWorld, order: string): Promise<readonly Hold[]> => {
  const { own_holds: own, shop_holds: shops } = await world.sql.begin((tx) => saleMoney(tx, order, world.now()));
  return [...own, ...shops];
};
const instantOfRow = async (world: PaymentWorld, query: (world: PaymentWorld) => Promise<readonly { at: Date }[]>) =>
  (await query(world))[0]?.at.toISOString();

describe("a sale's money, from its price to its shop's account", () => {
  it(
    "waits for its price, its pickup and forty-eight hours, to the microsecond; is payable; leaves; and is paid",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const shop = await paidShop(world);
      const { order, ...its } = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      expect(await share(world, order)).toEqual({ amount_xof: 0, state: "undecided", reasons: [] });
      expect(await holds(world, order)).toEqual([]);
      await its.price(9_000);
      await world.pass(MINUTE);
      const mine = { amount_xof: 9_000, reasons: [] };
      expect(await share(world, order)).toEqual({ ...mine, state: "waiting" });
      // Never handed over, it waits for ever: its time hasn't started.
      expect(await share(world, order, 1000n * HOUR_US)).toEqual({ ...mine, state: "waiting" });
      await its.handOver();
      const until = instant(nowUs(world) + 48n * HOUR_US);
      const waits = { ...mine, state: "waiting", payable_from: until };
      expect(await share(world, order)).toEqual(waits);
      expect(await share(world, order, 48n * HOUR_US - 1n)).toEqual(waits);
      expect(await share(world, order, 48n * HOUR_US)).toEqual({ ...mine, state: "payable" });
      await world.pass(48 * HOUR);
      await prepare(world);
      // Put aside in a payout nobody sent, it's still payable: nothing has left.
      const payout = await onlyPayout(world, shop);
      expect(await share(world, order)).toEqual({ ...mine, state: "payable" });
      await sendNow(world, finance, [payout.id]);
      expect(await share(world, order)).toEqual({ ...mine, state: "in_payout" });
      await world.pass(MINUTE);
      expect(await share(world, order)).toEqual({ ...mine, state: "paid" });
      expect(await share(world, order, 1000n * HOUR_US)).toEqual({ ...mine, state: "paid" });
    }),
  );
  it(
    "is none once everything goes back to the buyer, and nothing of it is held",
    trial(async (world) => {
      const shop = await paidShop(world);
      const { order, ...its } = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      await its.price(10_000);
      await its.end("not_supplied");
      expect(await share(world, order)).toEqual({ amount_xof: 0, state: "none", reasons: [] });
      expect(await holds(world, order)).toEqual([]);
    }),
  );
  it(
    "waits as long as its own terms say, whatever an order made now says (T59)",
    trial(async (world) => {
      const shop = await paidShop(world);
      const model = await world.order({ branchId: shop.branch, variantId: shop.variant });
      const order = randomId("pdo");
      await world.sql`
        INSERT INTO app.paid_order
        SELECT (jsonb_populate_record(o, ${world.sql.json({ id: order, reference: "ZWTP-HQ22", share_waits_hours: 72 })})).*
        FROM app.paid_order o WHERE o.id = ${model}`;
      await world.start(order);
      await world.pass(MINUTE);
      await acts(world, order).price(15_000);
      await acts(world, order).handOver();
      expect(await share(world, order, 72n * HOUR_US - 1n)).toMatchObject({ state: "waiting" });
      expect(await share(world, order, 72n * HOUR_US)).toMatchObject({ state: "payable" });
      const other = world.sql`UPDATE app.paid_order SET share_waits_hours = 0, version = version + 1 WHERE id = ${order}`;
      await expect(other).rejects.toMatchObject({ code: "23000" });
    }),
  );
});

describe("what holds it (T42), since when, and where it's followed", () => {
  it(
    "a dispute, until it's decided; the sale then waits forty-eight hours more; and again while it's contested (FQ128)",
    trial(async (world) => {
      const admin = await someone(world, "admin");
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(40 * HOUR);
      const its = await report(world, sale.buyer, sale.payment.id, "defective");
      const dispute = {
        ...{ reason: "dispute", until_us: null },
        ...{ id: its["id"], reference: its["reference"], since_us: String(nowUs(world)) },
      };
      // At once, and long after its forty-eight hours too.
      expect(await share(world, sale.order)).toEqual({ amount_xof: 15_000, state: "held", reasons: ["dispute"] });
      expect(await holds(world, sale.order)).toEqual([dispute]);
      await world.pass(30 * HOUR);
      expect(await share(world, sale.order)).toMatchObject({ state: "held", reasons: ["dispute"] });
      // The shop answers, and Mon Bro finds it supplied what was agreed.
      const owner = await staff(world, shop, "owner");
      const side = await onlyCase(world, owner, shop);
      await studioStep(world, admin, String(its["id"]), "actions", { action: "take", reason: "Je m'en occupe." });
      const path = `/v1/branches/${shop.branch}/support-cases/${String(side["id"])}/messages`;
      await send(world, owner, path, { body: "Le modèle est conforme.", photo_upload_ids: [] });
      const preview = await previewed(world, admin, String(its["id"]));
      const decided = await studioStep(
        world,
        admin,
        String(its["id"]),
        "decision",
        deciding(preview, "supplied_as_agreed"),
      );
      expect(decided).toHaveProperty("id", its["id"]);
      const from = instant(nowUs(world) + 48n * HOUR_US);
      expect(await share(world, sale.order)).toEqual({
        ...{ amount_xof: 15_000, state: "waiting", reasons: [], payable_from: from },
      });
      await world.pass(HOUR);
      const statement = { statement: "Il ne marche toujours pas." };
      const appeal = await send(world, sale.buyer, `/v1/support-cases/${String(its["id"])}/appeal`, statement);
      expect(appeal.statusCode).toBe(201);
      expect(await holds(world, sale.order)).toEqual([{ ...dispute, since_us: String(nowUs(world)) }]);
      expect(await share(world, sale.order, 100n * HOUR_US)).toMatchObject({ state: "held", reasons: ["dispute"] });
    }),
  );
  it(
    "money still to go back to the same buyer, and a difference with the partner about it",
    trial(async (world) => {
      const shop = await paidShop(world);
      const { order, payment, ...its } = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      await its.price(10_000);
      const [refund] = await world.refunds(payment.debit ?? "");
      const [owed] = await world.sql<{ id: string; at: Date }[]>`
        SELECT id, owed_since AS at FROM app.refund WHERE debit_id = ${payment.debit}`;
      expect(await share(world, order)).toEqual({ amount_xof: 10_000, state: "held", reasons: ["refund_open"] });
      const [hold, ...others] = await holds(world, order);
      expect(others).toEqual([]);
      expect(hold).toMatchObject({ reason: "refund_open", id: owed?.id, reference: refund?.reference, until_us: null });
      expect(instant(hold?.since_us ?? "0")).toBe(owed?.at.toISOString());
      await world.pass(HOUR);
      expect(await holds(world, order)).toEqual([]);
      expect(await share(world, order)).toMatchObject({ state: "waiting", reasons: [] });
    }),
  );
  it(
    "a refund the partner paid, then says it didn't: a difference, since it was found",
    scripted(async (world) => {
      const shop = await paidShop(world);
      const { order, say } = await asked(world, { branchId: shop.branch, variantId: shop.variant });
      world.holdRefunds();
      await world.tell(say());
      await world.work();
      await acts(world, order).price(10_000);
      await world.work();
      const { debit } = await world.payment(order);
      const [refund] = await world.refunds(debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      await world.tell(world.refundMovement(refund, shop.merchant));
      await world.work();
      expect(await share(world, order)).toMatchObject({ state: "waiting" });
      const undone = world.refundMovement(refund, shop.merchant, { status: "failed", effectiveAt: null });
      world.script.refund = { movements: [undone], declined: null, raw: "a test's answer" };
      await world.tell(undone);
      await world.pass(HOUR);
      const at = await instantOfRow(
        world,
        ({ sql: own }) => own<{ at: Date }[]>`SELECT trouble_since AS at FROM app.refund WHERE debit_id = ${debit}`,
      );
      expect(await share(world, order)).toEqual({ amount_xof: 10_000, state: "held", reasons: ["partner_difference"] });
      const [hold] = await holds(world, order);
      expect(hold).toMatchObject({ reason: "partner_difference", id: null, reference: null, until_us: null });
      expect(instant(hold?.since_us ?? "0")).toBe(at);
    }),
  );
  it(
    "a payment the partner took back, followed in its case, until it's settled who bears it",
    trial(async (world) => {
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.plays.takeBack(sale.payment.theirs ?? "");
      await world.pass(MINUTE);
      const [recovery] = await world.sql<{ id: string; reference: string }[]>`
        SELECT id, reference FROM app.support_case WHERE payment_id = ${sale.payment.id} AND kind = 'money_recovery'`;
      expect(recovery).toBeDefined();
      expect(await holds(world, sale.order)).toMatchObject([{ reason: "payment_reversed", ...recovery }]);
      expect(await share(world, sale.order)).toMatchObject({ state: "held", reasons: ["payment_reversed"] });
      await lost(world, sale.payment.debit);
      expect(await share(world, sale.order)).toMatchObject({ state: "waiting", reasons: [] });
    }),
  );
  it(
    "a payout it refused, then says it paid: at once, and not a sale that another payout has",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(2 * DAY);
      await prepare(world);
      const { id, reference, amount } = { ...(await onlyPayout(world, shop)), amount: 15_000 };
      const failed = payoutMovement(world, { reference, amount }, shop.merchant, {
        status: "failed",
        effectiveAt: null,
      });
      recordPayout(world, failed);
      await sendNow(world, finance, [id]);
      await world.work();
      expect(await share(world, sale.order)).toMatchObject({ state: "payable" });
      await world.tell({ ...failed, status: "confirmed", effectiveAt: nowUs(world) });
      await world.work();
      expect(await holds(world, sale.order)).toMatchObject([
        { reason: "partner_difference", since_us: String(nowUs(world)), id: null, reference: null },
      ]);
      expect(await share(world, sale.order)).toMatchObject({ state: "held", reasons: ["partner_difference"] });
    }),
  );
  it(
    "its shop's account: none, one being checked, its seventy-two hours, its corrected name, and one of another partner",
    trial(async (world) => {
      const none = await paidShop(world, { account: false });
      const sale = await sold(world, none);
      const day = 48n * HOUR_US;
      const priced = await instantOfRow(
        world,
        ({ sql: own }) => own<{ at: Date }[]>`SELECT priced_at AS at FROM app.paid_order WHERE id = ${sale.order}`,
      );
      const held = { amount_xof: 15_000, state: "held", reasons: ["account_not_verified"] };
      // The sale's own time first: nothing is said to be held by the shop before it.
      expect(await share(world, sale.order, day - 1n)).toMatchObject({ state: "waiting", reasons: [] });
      expect(await share(world, sale.order, day)).toEqual(held);
      const [first] = await holds(world, sale.order);
      expect(first).toMatchObject({ reason: "account_not_verified", until_us: null, id: null, reference: null });
      expect(instant(first?.since_us ?? "0")).toBe(priced);

      // Given an hour later, and verified at once: payable after seventy-two hours, to the microsecond (FQ129).
      await world.pass(HOUR);
      const given = nowUs(world);
      await world.sql.begin((tx) => verifiedAccount(tx, none.merchant, instant(given)));
      const until = given + 72n * HOUR_US;
      const waits = { reason: "account_not_verified", since_us: String(given), until_us: String(until) };
      expect(await holds(world, sale.order)).toMatchObject([waits]);
      expect(await share(world, sale.order, 72n * HOUR_US - 1n)).toEqual(held);
      expect(await share(world, sale.order, 72n * HOUR_US)).toMatchObject({ state: "payable", reasons: [] });

      // Its holder's name is corrected four days later: it's held from then on, for good.
      await world.pass(4 * DAY);
      await world.sql`
        INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
        VALUES (${randomId("vnm")}, ${none.merchant}, 'shop', 'Maison Awa et fils', ${instant(nowUs(world))})`;
      const corrected = { reason: "account_not_verified", since_us: String(nowUs(world)), until_us: null };
      expect(await holds(world, sale.order)).toMatchObject([corrected]);
      expect(await share(world, sale.order, 1000n * HOUR_US)).toEqual(held);
    }),
  );
  it(
    "its shop's restriction, beside its own reasons, each said once and in the same order",
    trial(async (world) => {
      const shop = await paidShop(world, { account: false });
      const { order, payment, buyer, ...its } = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      await its.price(10_000);
      await its.handOver();
      await report(world, buyer, payment.id, "defective");
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      const own = ["dispute", "refund_open"];
      expect(await share(world, order)).toMatchObject({ state: "held", reasons: own });
      // Those of the whole shop count once the sale's own time has come.
      const all = [...own, "account_not_verified", "shop_restricted"];
      expect(await share(world, order, 48n * HOUR_US)).toMatchObject({ state: "held", reasons: all });
      expect((await holds(world, order)).map(({ reason }) => reason).toSorted()).toEqual(all.toSorted());
    }),
  );
  it.each(["submitted", "needs_information", "rejected"])(
    "its shop's dossier, %s: Studio hasn't approved it",
    (status) =>
      trial(async (world) => {
        const shop = await paidShop(world);
        const { order } = await sold(world, shop);
        const asks = status === "needs_information" ? [{ item: "other", note: "Une pièce." }] : [];
        await world.sql`
        UPDATE app.verification SET status = ${status}, requested_items = ${world.sql.json(asks)}
        WHERE merchant_id = ${shop.merchant}`;
        expect(await share(world, order, 48n * HOUR_US)).toMatchObject({ state: "held", reasons: ["shop_restricted"] });
      })(),
  );
  it(
    "its branch's suspension from S14, since it began, and no other branch's; with a restriction, the reason once (T42)",
    trial(async (world) => {
      const admin = await someone(world, "admin");
      const shop = await paidShop(world);
      const beside = await paidShop(world, { of: shop });
      const [here, there] = [await sold(world, shop), await sold(world, beside)];
      await world.pass(HOUR);
      await suspended(world, shop, admin);
      const early = await holds(world, here.order);
      // One of the five on again: it's no longer suspended; off once more, it is, since then.
      await switched(world, shop, admin, true, ["requests"]);
      expect(await holds(world, here.order)).toEqual([]);
      await world.pass(HOUR);
      const since = String(nowUs(world));
      await switched(world, shop, admin, false, ["requests"]);
      const hold = { reason: "shop_restricted", since_us: since, until_us: null, id: null, reference: null };
      expect(early).toEqual([{ ...hold, since_us: String(BigInt(since) - HOUR_US) }]);
      expect(await share(world, here.order)).toMatchObject({ state: "waiting", reasons: [] });
      expect(await share(world, here.order, 48n * HOUR_US)).toMatchObject({ state: "held", reasons: [hold.reason] });
      expect(await holds(world, here.order)).toEqual([hold]);
      expect(await holds(world, there.order)).toEqual([]);
      await world.pass(HOUR);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      for (const { order } of [here, there]) expect(await holds(world, order)).toMatchObject([{ reason: hold.reason }]);
      await suspended(world, shop, admin, false);
      await world.sql`UPDATE app.verification SET status = 'approved' WHERE merchant_id = ${shop.merchant}`;
      expect(await share(world, here.order, 48n * HOUR_US)).toMatchObject({ state: "payable", reasons: [] });
    }),
  );
  it(
    "its suspension with its shop's switches and its own: since the last of the five went off, and its shop's other branch once they're all off there (T42)",
    trial(async (world) => {
      const admin = await someone(world, "admin");
      const shop = await paidShop(world);
      const beside = await paidShop(world, { of: shop });
      const [here, there] = [await sold(world, shop), await sold(world, beside)];
      const start = nowUs(world);
      const since = (hours: bigint) => [{ reason: "shop_restricted", since_us: String(start + hours * HOUR_US) }];
      await switched(world, shop, admin, false, ["requests", "daily_prices"], "merchant");
      await world.pass(HOUR);
      await switched(world, shop, admin, false, ["buying_plans", "offer_plans"]);
      expect(await holds(world, here.order)).toEqual([]);
      await world.pass(HOUR);
      // Off at the branch, then at its shop too: the fifth went off the first time.
      await switched(world, shop, admin, false, ["paid_joins"]);
      await world.pass(HOUR);
      await switched(world, shop, admin, false, ["paid_joins"], "merchant");
      expect(await holds(world, here.order)).toMatchObject(since(2n));
      expect(await holds(world, there.order)).toEqual([]);
      await world.pass(HOUR);
      await switched(world, shop, admin, false, ["buying_plans", "offer_plans"], "merchant");
      expect(await holds(world, here.order)).toMatchObject(since(2n));
      expect(await holds(world, there.order)).toMatchObject(since(4n));
    }),
  );
  it(
    "nothing at all once a payout has left with it (F14)",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(2 * DAY);
      await prepare(world);
      await sendNow(world, finance, [(await onlyPayout(world, shop)).id]);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      expect(await holds(world, sale.order)).toEqual([]);
      expect(await share(world, sale.order)).toMatchObject({ state: "in_payout", reasons: [] });
    }),
  );
});

describe("asked of many sales at once", () => {
  it(
    "each reads exactly as it does alone",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const [good, none] = [await paidShop(world), await paidShop(world, { account: false })];
      const orders = [await sold(world, good), await sold(world, none, 9_000)].map(({ order }) => order);
      await world.pass(2 * DAY);
      await prepare(world);
      orders.push((await sold(world, good, 7_000)).order);
      const open = await paid(world, { branchId: good.branch, variantId: good.variant });
      const back = await paid(world, { branchId: good.branch, variantId: good.variant });
      await back.price(10_000);
      await back.end("not_supplied");
      const disputed = await sold(world, good, 8_000);
      await report(world, disputed.buyer, disputed.payment.id, "different");
      orders.push(open.order, back.order, disputed.order);
      await sendNow(world, finance, [(await onlyPayout(world, good)).id]);
      const many = await world.sql.begin(
        (tx) => tx<SaleMoney[]>`
          SELECT s.order_id, s.amount_xof, s.state,
                 (extract(epoch FROM s.payable_from) * 1000000)::int8::text AS payable_from_us, s.own_holds, s.shop_holds
          FROM (${salesMoney(tx, tx`o.id = ANY (${orders})`, world.now())}) s`,
      );
      expect(new Set(many.map(({ state }) => state))).toEqual(
        new Set(["in_payout", "held", "waiting", "undecided", "none"]),
      );
      for (const order of orders)
        expect(many.find((sale) => sale.order_id === order)).toEqual(
          await world.sql.begin((tx) => saleMoney(tx, order, world.now())),
        );
      expect(many).toHaveLength(orders.length);
    }),
  );
});
