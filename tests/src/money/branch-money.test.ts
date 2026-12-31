// What a shop reads of its money (M18; spec §16, §18; T1, T7, T9, T13, T20, T32, T34, T42, T44, T55; F14; FQ71, FQ125, FQ129;
// docs/plans/stage-4-shop-finances.md): the branch's sums, its blocked sales and its payouts, each answer checked against
// the contract, and against the pages the sums are made of. ./payout-reads.test.ts has Studio's; ./payout-random.test.ts
// adds them up at each step of made-up runs; ../support/payout-cases.test.ts has the shop's questions about a payout.
import { buildApp } from "@monbro/api";
import { fakeEmbedding, fakeLanguage, fakeSpeech, PartnerUnreachable, type PartnerAdapter } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import {
  onlyCase,
  report,
  resolution,
  send as write,
  shopsCases,
  silentAbout,
  staff,
  studioStep,
  suspended,
} from "../support/money-cases.ts";
import { ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  recordPayout,
  sendNow,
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
const at = (world: PaymentWorld, ms = 0) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();

const pathOf = ({ branch }: Pick<PaidShop, "branch">, page: string) => `/v1/branches/${branch}/${page}`;
const read =
  (operation: string, page: string) =>
  async (world: PaymentWorld, who: string, shop: PaidShop, more = "") =>
    readAs(operation, await ask(world, who, "GET", `${pathOf(shop, page)}${more}`));
const finances = read("getBranchFinances", "finances");
const blocked = read("listBranchBlockedSales", "blocked-sales");
const payouts = read("listBranchPayouts", "payouts");
const payout = read("getBranchPayout", "payouts/");
const items = (page: Json) => page["items"] as Json[];
const total = (page: Json) => items(page).reduce((sum, item) => sum + (item["amount_xof"] as number), 0);

const NOTHING = {
  ...{ at_partner_xof: 0, ready_xof: 0, on_its_way_xof: 0, waiting_xof: 0, blocked_xof: 0, blocked_for_all: [] },
  ...{ paid_out_xof: 0, undecided_xof: 0, to_give_back_xof: 0, to_return_xof: 0, debts: [] },
};
/** The branch's money at `now`, once it adds up, and its pages with it. */
async function money(world: PaymentWorld, who: string, shop: PaidShop): Promise<Json> {
  const its = await finances(world, who, shop);
  const [ready = 0, leaving = 0, waiting = 0, held = 0] = ["ready", "on_its_way", "waiting", "blocked"].map(
    (name) => its[`${name}_xof`] as number,
  );
  expect(its["at_partner_xof"]).toBe(ready + leaving + waiting + held);
  expect(total(await blocked(world, who, shop, "?limit=100"))).toBe(held);
  expect(total(await payouts(world, who, shop, "?limit=100&state=paid"))).toBe(its["paid_out_xof"]);
  expect(total(await payouts(world, who, shop, "?limit=100&state=preparing"))).toBeLessThanOrEqual(ready);
  return its;
}
/** What `money` says beside its branch and its time. */
const sums = async (world: PaymentWorld, who: string, shop: PaidShop): Promise<Json> => {
  const its = await money(world, who, shop);
  for (const name of ["branch", "simulated", "currency", "server_time"]) Reflect.deleteProperty(its, name);
  return its;
};
/** A shop, and who owns it. */
async function owned(world: PaymentWorld, over: Parameters<typeof paidShop>[1] = {}) {
  const shop = await paidShop(world, over);
  return { shop, owner: await staff(world, shop, "owner") };
}

describe("the branch's sums (getBranchFinances; M18)", () => {
  it(
    "follows a sale from its deposit to the shop's account: in one sum at a time, never two",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      expect(await finances(world, owner, shop)).toEqual({
        branch: expect.objectContaining({ id: shop.branch, merchant_id: shop.merchant }) as unknown,
        ...{ simulated: true, currency: "XOF", ...NOTHING, server_time: at(world) },
      });

      const sale = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, undecided_xof: 15_000 });
      await sale.price(9_000);
      const apart = { ...NOTHING, at_partner_xof: 9_000, to_give_back_xof: 6_000 };
      // The refund isn't settled, so the sale is blocked; once it is, it waits for its pickup.
      expect(await sums(world, owner, shop)).toEqual({ ...apart, blocked_xof: 9_000 });
      await world.pass(MINUTE);
      const share = { ...NOTHING, at_partner_xof: 9_000 };
      expect(await sums(world, owner, shop)).toEqual({ ...share, waiting_xof: 9_000 });
      await sale.handOver();
      world.clock.advance(2 * DAY - 1);
      expect(await sums(world, owner, shop)).toEqual({ ...share, waiting_xof: 9_000 });
      world.clock.advance(1);
      const ready = { ...share, ready_xof: 9_000 };
      expect(await sums(world, owner, shop)).toEqual(ready);
      await prepare(world);
      expect(await sums(world, owner, shop)).toEqual(ready);

      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      const { id } = await onlyPayout(world, shop);
      await sendNow(world, await someone(world, "finance"), [id]);
      expect(await sums(world, owner, shop)).toEqual({ ...share, on_its_way_xof: 9_000 });
      // Without an answer it reads « à vérifier », and is on its way still.
      await world.pass(DAY);
      expect(items(await payouts(world, owner, shop))).toMatchObject([{ id, state: "to_verify" }]);
      expect(await sums(world, owner, shop)).toEqual({ ...share, on_its_way_xof: 9_000 });
      world.script.payout = null;
      await world.pass(DAY);
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, paid_out_xof: 9_000 });
    }),
  );
  it(
    "is this branch's alone, though one account receives them all (T20)",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const second = await paidShop(world, { of: shop });
      const other = await owned(world);
      const here = [
        { where: shop, sale: 15_000, open: 8_000, back: 6_000 },
        { where: second, sale: 7_000, open: 5_000, back: 3_000 },
        { where: other.shop, sale: 4_000, open: 2_000, back: 1_000 },
      ];
      for (const { where, sale } of here) await sold(world, where, sale);
      await world.pass(HELD_FOR);
      // A sale without its price yet and a refund the partner says nothing of, at each.
      for (const { where, open, back } of here) {
        const at = { branchId: where.branch, variantId: where.variant };
        await paid(world, { ...at, maximumXof: open, dueNowXof: open });
        const ended = await paid(world, { ...at, maximumXof: back, dueNowXof: back });
        world.holdRefunds();
        await ended.end("seller_cancelled");
        await world.pass(0);
      }
      const read = async (who: string, where: PaidShop) => {
        const { at_partner_xof: all, ready_xof: ready, ...its } = await sums(world, who, where);
        expect(all).toBe(ready);
        return { where, sale: ready, open: its["undecided_xof"], back: its["to_give_back_xof"] };
      };
      expect([await read(owner, shop), await read(owner, second), await read(other.owner, other.shop)]).toEqual(here);
      world.script.refund = null;
      await world.pass(HOUR);
      expect(await sums(world, owner, shop)).toEqual({
        ...{ ...NOTHING, at_partner_xof: 15_000, ready_xof: 15_000, undecided_xof: 8_000 },
      });
      await prepare(world);
      for (const where of [shop, second]) {
        const [only, ...more] = items(await payouts(world, owner, where));
        expect(more).toEqual([]);
        // The other branch's payout, by its own id, isn't there from here.
        const elsewhere = where === shop ? second : shop;
        expect(await refusal(ask(world, owner, "GET", pathOf(elsewhere, `payouts/${String(only?.["id"])}`)))).toEqual([
          404,
          "NOT_FOUND",
        ]);
      }
      await sendNow(world, await someone(world, "finance"), [(await onlyPayout(world, second)).id]);
      await world.pass(HOUR);
      expect(await sums(world, owner, shop)).toMatchObject({ ready_xof: 15_000, paid_out_xof: 0 });
      expect(await sums(world, owner, second)).toMatchObject({ ready_xof: 0, paid_out_xof: 7_000 });
    }),
  );
  it(
    "says what holds every sale, with none to hold and before any is ready (T42; FQ129)",
    trial(async (world) => {
      const { shop, owner } = await owned(world, { account: false });
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, blocked_for_all: ["account_not_verified"] });
      const sale = await sold(world, shop);
      const share = { ...NOTHING, at_partner_xof: 15_000 };
      const waiting = { ...share, waiting_xof: 15_000 };
      expect(await sums(world, owner, shop)).toEqual({ ...waiting, blocked_for_all: ["account_not_verified"] });
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      const both = ["account_not_verified", "shop_restricted"];
      expect(await sums(world, owner, shop)).toEqual({ ...waiting, blocked_for_all: both });
      await world.pass(2 * DAY);
      expect(await sums(world, owner, shop)).toEqual({ ...share, blocked_xof: 15_000, blocked_for_all: both });
      expect(items(await blocked(world, owner, shop))).toMatchObject([{ sale_id: sale.order, reasons: both }]);

      const checked = await owned(world);
      expect(await sums(world, checked.owner, checked.shop)).toEqual(NOTHING);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${checked.shop.merchant}`;
      expect(await sums(world, checked.owner, checked.shop)).toEqual({
        ...NOTHING,
        blocked_for_all: ["shop_restricted"],
      });
    }),
  );
  it(
    "holds a branch suspended from S14, and no other of the shop, whose people read it all the same (T42; A14)",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const second = await paidShop(world, { of: shop });
      const [here] = [await sold(world, shop), await sold(world, second, 9_000)];
      await world.pass(HELD_FOR);
      const admin = await someone(world, "admin");
      await suspended(world, shop, admin);
      const since = at(world);
      await world.pass(HOUR);
      const held = { at_partner_xof: 15_000, blocked_xof: 15_000, blocked_for_all: ["shop_restricted"] };
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, ...held });
      expect(items(await blocked(world, owner, shop))).toMatchObject([
        { sale_id: here.order, reasons: ["shop_restricted"], blocked_since: since },
      ]);
      expect(await sums(world, owner, second)).toEqual({ ...NOTHING, at_partner_xof: 9_000, ready_xof: 9_000 });
      await suspended(world, shop, admin, false);
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, at_partner_xof: 15_000, ready_xof: 15_000 });
    }),
  );
  it(
    "says the restriction alone where there's no partner yet, since no account can be checked (T44)",
    trial(async (world) => {
      const { shop, owner } = await owned(world, { account: false });
      const { sql: db, clock, auth, sms, storage } = world;
      const none = { language: fakeLanguage(), embedding: fakeEmbedding(), speech: fakeSpeech() };
      const app = buildApp(
        { sql: db, healthSql: db, clock, auth, sms, environment: "dev", storage, ...none },
        { logStream: { write: () => undefined } },
      );
      const without = { ...world, app, partner: undefined as unknown as PartnerAdapter };
      expect(await finances(without, owner, shop)).toMatchObject({ ...NOTHING, simulated: false });
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      expect(await finances(without, owner, shop)).toMatchObject({ ...NOTHING, blocked_for_all: ["shop_restricted"] });

      // Money taken while there was one keeps its own word, here and in Studio.
      await sold(world, shop, 15_000);
      expect(await finances(without, owner, shop)).toMatchObject({ at_partner_xof: 15_000, simulated: true });
      const page = await ask(
        without,
        await someone(world, "admin"),
        "GET",
        `/v1/studio/held-sales?branch_id=${shop.branch}`,
      );
      const its = readAs("listStudioHeldSales", page)["branch_money"];
      expect(its).toMatchObject({ at_partner_xof: 15_000, simulated: true });
    }),
  );
  it(
    "says what customers are owed, a second debit too, until the partner says it's done: not while it's silent or refuses (T34, T39)",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const order = await world.order({ branchId: shop.branch, variantId: shop.variant });
      await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "debited_twice");
      world.holdRefunds();
      await world.pass(MINUTE);
      // The first pays for the order, whose price isn't set; the second goes back whole.
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, undecided_xof: 15_000, to_give_back_xof: 15_000 });
      await world.pass(DAY);
      expect(await sums(world, owner, shop)).toMatchObject({ to_give_back_xof: 15_000 });
      world.script.refund = { movements: [], declined: "NOT_ACCEPTED", raw: "a test's answer" };
      await world.pass(DAY);
      const [second] = (await world.payments(order)).filter(({ pays }) => !pays);
      expect(await world.refunds(second?.debit ?? "")).toMatchObject([{ state: "exception", trouble: "refused" }]);
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, undecided_xof: 15_000, to_give_back_xof: 15_000 });
    }),
  );
  it(
    "owes a customer nothing more once the partner took back a payment whose refund hadn't left (T41)",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const gone = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      await gone.end("seller_cancelled");
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, to_give_back_xof: 15_000 });
      await world.sql`UPDATE app.job SET run_at = run_at + interval '1 hour' WHERE kind LIKE 'refund%' AND state = 'queued'`;
      await world.plays.takeBack(gone.payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await world.refunds(gone.payment.debit ?? "")).toMatchObject([{ state: "cancelled" }]);
      expect(await sums(world, owner, shop)).toEqual(NOTHING);
    }),
  );
  it(
    "counts nowhere a payment whose sum isn't the one asked, until Mon Bro has looked into it (T34)",
    scripted(async (world) => {
      const { shop, owner } = await owned(world);
      const its = await asked(world, { branchId: shop.branch, variantId: shop.variant });
      world.record(its.say({ amount: 14_000 }));
      await world.pass(HOUR);
      expect(await world.payment(its.order)).toMatchObject({ state: "to_verify", trouble: "wrong_amount" });
      expect(await sums(world, owner, shop)).toEqual(NOTHING);
    }),
  );
  it(
    "blocks the sales of a payout the partner refused, then says it paid: they're on no payout's way (T41, T42)",
    scripted(async (world) => {
      const { shop, owner } = await owned(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const its = await onlyPayout(world, shop);
      const movement = (over = {}) => payoutMovement(world, { ...its, amount: 15_000 }, shop.merchant, over);
      recordPayout(world, movement({ status: "failed", code: "REFUSED", effectiveAt: null }));
      await sendNow(world, await someone(world, "finance"), [its.id]);
      await world.work();
      const share = { ...NOTHING, at_partner_xof: 15_000 };
      expect(await sums(world, owner, shop)).toEqual({ ...share, ready_xof: 15_000 });
      recordPayout(world, movement());
      await world.tell(movement());
      await world.pass(HOUR);
      expect(items(await payouts(world, owner, shop, "?state=to_verify"))).toMatchObject([{ id: its.id }]);
      expect(await sums(world, owner, shop)).toEqual({ ...share, blocked_xof: 15_000 });
      expect(items(await blocked(world, owner, shop))).toMatchObject([
        { sale_id: sale.order, reasons: ["partner_difference"] },
      ]);
    }),
  );
  it(
    "counts nothing of what the partner took back, nor of what a customer was given back whole",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const [gone, back] = [
        await sold(world, shop, 15_000),
        await paid(world, { branchId: shop.branch, variantId: shop.variant }),
      ];
      await back.end("seller_cancelled");
      expect(await sums(world, owner, shop)).toEqual({
        ...{ ...NOTHING, at_partner_xof: 15_000, waiting_xof: 15_000, to_give_back_xof: 15_000 },
      });
      await world.pass(MINUTE);
      await world.plays.takeBack(gone.payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await sums(world, owner, shop)).toEqual(NOTHING);
      expect(items(await blocked(world, owner, shop))).toEqual([]);
      // The shop reads why in its case.
      expect(await onlyCase(world, owner, shop)).toMatchObject({ kind: "payment_taken_back" });
    }),
  );
  it(
    "puts a payout received, then contradicted by the partner, back on its way, here and in Studio (T34)",
    scripted(async (world) => {
      const { shop, owner } = await owned(world);
      const admin = await someone(world, "admin");
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const its = await onlyPayout(world, shop);
      const movement = (over = {}) => payoutMovement(world, { ...its, amount: 15_000 }, shop.merchant, over);
      recordPayout(world, movement());
      await sendNow(world, admin, [its.id]);
      await world.work();
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, paid_out_xof: 15_000 });
      const share = async () => {
        const page = await ask(world, admin, "GET", `/v1/studio/payments/${sale.payment.id}`);
        return (readAs("getStudioPayment", page)["order"] as Json)["share"];
      };
      expect(await share()).toMatchObject({ state: "paid" });

      const denied = movement({ status: "reversed", reversedAt: world.now().epochMicroseconds });
      recordPayout(world, denied);
      await world.tell(denied);
      await world.pass(HOUR);
      expect(items(await payouts(world, owner, shop))).toMatchObject([{ id: its.id, state: "to_verify" }]);
      expect(await sums(world, owner, shop)).toEqual({ ...NOTHING, at_partner_xof: 15_000, on_its_way_xof: 15_000 });
      expect(await share()).toMatchObject({ state: "in_payout", amount_xof: 15_000 });
      const theirs = readAs("getStudioPayout", await ask(world, admin, "GET", `/v1/studio/payouts/${its.id}`));
      expect(theirs["branch_money"]).toMatchObject({ at_partner_xof: 15_000, on_its_way_xof: 15_000 });
    }),
  );
});

describe("what's blocked (listBranchBlockedSales; M18; T42)", () => {
  it(
    "is each sale with every reason since the oldest, and its case for whoever may open it (FQ71)",
    trial(async (world) => {
      const { shop, owner } = await owned(world, { account: false });
      const finance = await staff(world, shop, "finance");
      const first = await sold(world, shop, 9_000);
      const sinceFirst = at(world);
      await world.pass(HOUR);
      const second = await sold(world, shop, 15_000);
      const since = at(world);
      const waits = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      await waits.price(15_000);
      const its = await report(world, second.buyer, second.payment.id, "not_supplied");
      const side = await onlyCase(world, owner, shop);
      // The first isn't ready yet, and nothing of its own holds it: it isn't there.
      const disputed = {
        ...{ sale_id: second.order, simulated: true, amount_xof: 15_000, collected_at: since, blocked_since: since },
        reasons: ["dispute", "account_not_verified"],
      };
      expect(items(await blocked(world, owner, shop))).toMatchObject([{ ...disputed, case_id: side["id"] }]);
      await world.pass(2 * DAY - HOUR);
      const page = await blocked(world, owner, shop);
      expect(items(page)).toMatchObject([
        { sale_id: first.order, reasons: ["account_not_verified"], blocked_since: sinceFirst, amount_xof: 9_000 },
        disputed,
      ]);
      expect(items(page)[0]).not.toHaveProperty("case_id");
      silentAbout(
        page,
        its["id"] as string,
        its["reference"] as string,
        second.buyer,
        second.payment.id,
        second.payment.reference,
      );

      const theirs = items(await blocked(world, finance, shop));
      expect(theirs).toMatchObject([{ sale_id: first.order }, disputed]);
      for (const sale of theirs) expect(sale).not.toHaveProperty("case_id");

      // A case it opened itself about the other sale is there too, and once resolved it isn't.
      const about = { type: "sale", sale_id: first.order };
      const made = readAs(
        "createBranchCase",
        await write(world, owner, pathOf(shop, "support-cases"), { about, statement: "Pourquoi est-ce bloqué ?" }),
      );
      expect(items(await blocked(world, owner, shop))).toMatchObject([
        { sale_id: first.order, case_id: made["id"] },
        { sale_id: second.order, case_id: side["id"] },
      ]);
    }),
  );
  it(
    "goes page by page, the oldest blocked first, without skipping or repeating one",
    trial(async (world) => {
      const { shop, owner } = await owned(world, { account: false });
      const made: Awaited<ReturnType<typeof paid>>[] = [];
      for (let sale = 0; sale < 3; sale += 1)
        made.push(await paid(world, { branchId: shop.branch, variantId: shop.variant }));
      const [last, ...together] = made;
      for (const sale of together) {
        await sale.price(15_000);
        await sale.handOver();
      }
      world.clock.advance(HOUR);
      await last?.price(15_000);
      await last?.handOver();
      await world.pass(HELD_FOR);
      const seen: Json[] = [];
      let next = "";
      do {
        const page = await blocked(world, owner, shop, `?limit=1${next}`);
        expect(items(page)).toHaveLength(1);
        seen.push(...items(page));
        next = page["next_cursor"] === undefined ? "" : `&cursor=${page["next_cursor"] as string}`;
      } while (next !== "");
      const same = together.map(({ order }) => order).toSorted((a, b) => (a < b ? -1 : 1));
      expect(seen.map((sale) => sale["sale_id"])).toEqual([...same, last?.order]);
      for (const page of ["blocked-sales", "payouts"])
        expect(await refusal(ask(world, owner, "GET", `${pathOf(shop, page)}?cursor=nothing`))).toEqual([
          422,
          "INVALID_REQUEST",
        ]);
    }),
  );
});

describe("the cases beside what's blocked (M18, M19)", () => {
  it(
    "are the customer's report before the shop's own question, and never one that's resolved",
    trial(async (world) => {
      const { shop, owner } = await owned(world, { account: false });
      const admin = await someone(world, "admin");
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      const about = { about: { type: "sale", sale_id: sale.order }, statement: "Pourquoi est-ce bloqué ?" };
      const asks = async () =>
        readAs("createBranchCase", await write(world, owner, pathOf(shop, "support-cases"), about))["id"] as string;
      const its = async () => (items(await blocked(world, owner, shop))[0] ?? {})["case_id"];
      const first = await asks();
      expect(await its()).toBe(first);
      const [{ id }] = await world.sql<[{ id: string }]>`
        SELECT case_id AS id FROM app.branch_case WHERE id = ${first}`;
      await studioStep(world, admin, id, "resolution", resolution("Le compte n'est pas encore vérifié."));
      expect(await its()).toBeUndefined();
      const again = await asks();
      expect(await its()).toBe(again);
      world.clock.advance(MINUTE);
      await report(world, sale.buyer, sale.payment.id, "defective");
      const cases = (await shopsCases(world, owner, shop))["items"] as Json[];
      expect(cases).toHaveLength(3);
      expect(await its()).toBe(cases.find(({ kind }) => kind === "dispute")?.["id"]);
    }),
  );
  it(
    "say what they block until a payout has left with the sale, and nothing after (F14)",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const operator = await someone(world, "finance");
      const [first, second] = [await sold(world, shop, 15_000), await sold(world, shop, 9_000)];
      const early = await sold(world, shop, 7_000);
      await report(world, early.buyer, early.payment.id, "defective");
      await world.pass(HELD_FOR);
      await prepare(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      const its = await onlyPayout(world, shop);
      await sendNow(world, operator, [its.id]);
      await report(world, first.buyer, first.payment.id, "defective");
      await world.plays.takeBack(second.payment.theirs ?? "");
      await world.pass(MINUTE);
      const share = { ...NOTHING, at_partner_xof: 31_000, on_its_way_xof: 24_000, blocked_xof: 7_000 };
      expect(await sums(world, owner, shop)).toEqual(share);
      const cases = (await shopsCases(world, owner, shop))["items"] as Json[];
      const held = cases.map((one) => [(one["sale"] as Json)["sale_id"], one["kind"], one["held_xof"]]);
      expect(new Set(held.map((one) => JSON.stringify(one)))).toEqual(
        new Set(
          [
            [early.order, "dispute", 7_000],
            [first.order, "dispute", undefined],
            [second.order, "payment_taken_back", undefined],
          ].map((one) => JSON.stringify(one)),
        ),
      );
    }),
  );
});

describe("the branch's payouts (listBranchPayouts, getBranchPayout; M18)", () => {
  it(
    "are the last prepared first, by state, each with its sales; nothing of the customer, the partner or who sent it",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const [finance, operator] = [await staff(world, shop, "finance"), await someone(world, "finance")];
      const [first, second] = [await sold(world, shop, 15_000), await sold(world, shop, 9_000)];
      await world.pass(HELD_FOR);
      await prepare(world);
      const made = await onlyPayout(world, shop);
      const facts = {
        ...{ id: made.id, reference: made.reference, simulated: true, amount_xof: 24_000, fees_xof: 0, sales: 2 },
        ...{ network: "Réseau A", number_suffix: "12" },
      };
      const preparing = await payout(world, finance, shop, made.id);
      expect(preparing).toEqual({
        ...{ ...facts, state: "preparing", currency: "XOF", server_time: at(world) },
        prepared_at: expect.any(String) as unknown,
        lines: [first, second].map((sale) => ({
          ...{ sale_id: sale.order, amount_xof: sale.xof, reference: expect.any(String) as unknown },
          ...{ product_title: expect.any(String) as unknown, quantity: 1, collected_at: expect.any(String) as unknown },
        })),
      });
      await sendNow(world, operator, [made.id]);
      const sentAt = at(world);
      await world.pass(HOUR);
      const done = await payout(world, owner, shop, made.id);
      expect(done).toMatchObject({ ...facts, state: "paid", sent_at: sentAt });
      expect(done["paid_at"]).toBeDefined();
      const third = await sold(world, shop, 5_000);
      await world.pass(HELD_FOR);
      await prepare(world);
      const next = (await payoutsOf(world, shop)).find(({ id }) => id !== made.id);

      const all = await payouts(world, owner, shop);
      expect(items(all)).toMatchObject([
        { id: next?.id, state: "preparing", amount_xof: 5_000 },
        { ...facts, state: "paid" },
      ]);
      expect(items(all)[0]).not.toHaveProperty("lines");
      const [newest] = items(await payouts(world, owner, shop, "?limit=1"));
      expect(newest).toMatchObject({ id: next?.id });
      const { next_cursor: cursor } = await payouts(world, owner, shop, "?limit=1");
      expect(items(await payouts(world, owner, shop, `?limit=1&cursor=${String(cursor)}`))).toMatchObject([facts]);
      expect(items(await payouts(world, owner, shop, "?state=paid"))).toMatchObject([facts]);
      expect(items(await payouts(world, owner, shop, "?state=sent&state=refused"))).toEqual([]);
      // Its last sale held, the one being prepared isn't there any more (T55).
      await report(world, third.buyer, third.payment.id, "defective");
      expect(items(await payouts(world, owner, shop))).toMatchObject([facts]);
      const path = pathOf(shop, `payouts/${next?.id ?? ""}`);
      expect(await refusal(ask(world, owner, "GET", path))).toEqual([404, "NOT_FOUND"]);

      const [sent] = await payoutsOf(world, shop);
      silentAbout(
        [all, done, preparing],
        ...[operator, sent?.theirs ?? "none", shop.account ?? "none", "partner", "history", "payment_id"],
        ...[first, second].flatMap((sale) => [sale.buyer, sale.payment.id, sale.payment.reference]),
      );
    }),
  );
  it(
    "stay still while one is read, whose time is read after (T1)",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const { id } = await onlyPayout(world, shop);
      const seen: Json[] = [];
      await inTurn(
        world,
        (tx) => tx`SELECT 1 FROM app.payout WHERE id = ${id} FOR UPDATE`,
        [async () => seen.push(await payout(world, owner, shop, id))],
        () => {
          world.clock.advance(MINUTE);
        },
      );
      expect(seen).toMatchObject([{ id, server_time: at(world) }]);
    }),
  );
  it(
    "say one the partner refused, whose sales a later one pays, and never why",
    scripted(async (world) => {
      const { shop, owner } = await owned(world);
      await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const its = await onlyPayout(world, shop);
      const failed = { status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null } as const;
      recordPayout(world, payoutMovement(world, { ...its, amount: 15_000 }, shop.merchant, failed));
      await sendNow(world, await someone(world, "finance"), [its.id]);
      await world.work();
      const refused = await payout(world, owner, shop, its.id);
      expect(refused).toMatchObject({ state: "refused", amount_xof: 15_000, sales: 1, sent_at: at(world) });
      for (const never of ["paid_at", "refusal", "trouble"]) expect(refused).not.toHaveProperty(never);
      // The account couldn't be paid: it's what holds every sale now (FQ129).
      expect(await sums(world, owner, shop)).toEqual({
        ...{ ...NOTHING, at_partner_xof: 15_000, blocked_xof: 15_000, blocked_for_all: ["account_not_verified"] },
      });
    }),
  );
});

describe("who may read it (T7, T20)", () => {
  it(
    "is the owner and the finance role at that branch: its other staff are refused, and to anyone else it isn't there",
    trial(async (world) => {
      const { shop, owner } = await owned(world);
      const second = await paidShop(world, { of: shop });
      const other = await owned(world);
      await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const { id } = await onlyPayout(world, shop);
      const pages = ["finances", "blocked-sales", "payouts", `payouts/${id}`];
      const seen = async (who: string, at: PaidShop = shop) =>
        Promise.all(pages.map(async (page) => (await ask(world, who, "GET", pathOf(at, page))).statusCode));
      for (const who of [owner, await staff(world, shop, "finance")])
        expect(await seen(who)).toEqual([200, 200, 200, 200]);
      for (const role of ["manager", "sales_clerk", "cashier"] as const)
        expect(await seen(await staff(world, shop, role))).toEqual([403, 403, 403, 403]);
      // A finance role is one branch's, like any other.
      const elsewhere = await staff(world, second, "finance");
      for (const who of [other.owner, elsewhere, await someone(world), await someone(world, "admin")])
        expect(await seen(who)).toEqual([404, 404, 404, 404]);
      expect(await seen(owner, { ...shop, branch: "brn_none" })).toEqual([404, 404, 404, 404]);
      expect(await seen(owner, second)).toEqual([200, 200, 200, 404]);
    }),
  );
});
