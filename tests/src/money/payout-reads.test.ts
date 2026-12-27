// What Studio reads of payouts to shops (S11, S01; spec §16, §19, §30; T1, T7, T9, T13, T38, T42, T55, T56; F14, F16;
// FQ124, FQ126; docs/plans/stage-4-settlements.md sections 2, 3 and 7): the list, one payout, the sales that can't be paid
// yet, the branch's money, « Vérifier le statut », who may, and what the audit trail keeps. Each answer is checked against
// the contract. ./payouts.test.ts has the preview and the sending themselves.
import { PartnerUnreachable } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { report } from "../support/money-cases.ts";
import { answered, ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import {
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  preview,
  recordPayout,
  send,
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

const PAYOUTS = "/v1/studio/payouts";
const HELD = "/v1/studio/held-sales";
const list = async (world: PaymentWorld, who: string, query = "") =>
  readAs("listStudioPayouts", await ask(world, who, "GET", `${PAYOUTS}${query}`));
const one = async (world: PaymentWorld, who: string, id: string) =>
  readAs("getStudioPayout", await ask(world, who, "GET", `${PAYOUTS}/${id}`));
const heldSales = async (world: PaymentWorld, who: string, query = "") =>
  readAs("listStudioHeldSales", await ask(world, who, "GET", `${HELD}${query}`));
const check = (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "reconcileStudioPayout", `${PAYOUTS}/${id}/reconcile`, { reason: "La boutique demande." });
const items = (page: Json) => page["items"] as Json[];
const sale = async (world: PaymentWorld, who: string, id: string) =>
  items(await heldSales(world, who)).find((each) => each["sale_id"] === id);

/** Every page of a list, one item each, from the first; `between` runs after the first page. */
async function paged(page: (query: string) => Promise<Json>, between?: () => Promise<void>): Promise<Json[]> {
  const seen: Json[] = [];
  let next = "";
  for (let pages = 0; pages < 9; pages += 1) {
    const answer = await page(`?limit=1${next}`);
    seen.push(...items(answer));
    if (answer["next_cursor"] === undefined) return seen;
    next = `&cursor=${answer["next_cursor"] as string}`;
    if (pages === 0) await between?.();
  }
  throw new Error("the pages never end");
}

/** A shop with a sale of 15 000 ready to be paid, prepared. */
async function ready(world: PaymentWorld, xof = 15_000) {
  const finance = await someone(world, "finance");
  const shop = await paidShop(world);
  const its = await sold(world, shop, xof);
  await world.pass(2 * DAY);
  await prepare(world);
  return { finance, shop, sale: its, payout: await onlyPayout(world, shop) };
}

describe("one payout (getStudioPayout; S11)", () => {
  it(
    "reads as it's prepared, sent and paid, with each sale, its account, the branch's money and who did what",
    trial(async (world) => {
      const { finance, shop, sale: first, payout } = await ready(world);
      const second = await sold(world, shop, 6_000);
      // What its buyer had paid too much goes back first.
      await world.pass(MINUTE);
      const waiting = { waiting_xof: 6_000, blocked_xof: 0 };
      const prepared = await one(world, finance, payout.id);
      expect(prepared).toMatchObject({
        ...{ id: payout.id, reference: payout.reference, simulated: true, state: "preparing" },
        ...{ amount_xof: 15_000, fees_xof: 0, sales: 1, currency: "XOF" },
        ...{ network: "Réseau A", number_suffix: "12", holder: "shop" },
        ...{ can_send: true, can_check: false },
        branch: { id: shop.branch, merchant_id: shop.merchant },
        branch_money: { simulated: true, at_partner_xof: 21_000, ready_xof: 15_000, on_its_way_xof: 0, ...waiting },
        lines: [{ sale_id: first.order, payment_id: first.payment.id, amount_xof: 15_000 }],
      });
      for (const none of ["sent_at", "paid_at", "trouble", "refusal", "provider_reference", "partner"])
        expect(prepared).not.toHaveProperty(none);
      expect(prepared["history"]).toEqual([{ kind: "created", at: prepared["prepared_at"] }]);

      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, finance, [payout.id]);
      const sentAt = at(world);
      // The partner knows nothing of it yet.
      expect(await one(world, finance, payout.id)).toMatchObject({ state: "sent", can_check: false });
      expect(await check(world, finance, payout.id)).toMatchObject({ reply: "nothing_to_ask" });
      await world.work();
      const sent = await one(world, finance, payout.id);
      expect(sent).toMatchObject({
        ...{ state: "sent", sent_at: sentAt, amount_xof: 15_000, can_send: false, can_check: true },
        branch_money: { at_partner_xof: 21_000, ready_xof: 0, on_its_way_xof: 15_000, ...waiting },
      });
      expect((sent["history"] as Json[]).slice(1)).toMatchObject([
        { kind: "sent", by: { user_id: finance } },
        { kind: "no_answer" },
      ]);
      // It never had the first: the same one leaves again, an hour after.
      world.script.payout = null;
      await world.pass(2 * HOUR);
      const done = await one(world, finance, payout.id);
      expect(done).toMatchObject({
        ...{ state: "paid", can_send: false, can_check: false, partner: { status: "confirmed" } },
        branch_money: { at_partner_xof: 6_000, ready_xof: 0, on_its_way_xof: 0, ...waiting },
      });
      expect(done["paid_at"]).toBeDefined();
      expect(done["provider_reference"]).toMatch(/^SIM-/u);
      // Nothing the shop's account could be found by, nor what the partner wrote (T13, T56).
      const text = JSON.stringify(done);
      for (const never of [shop.account ?? "", "number_sealed", "raw", second.order, second.buyer, first.buyer])
        expect(text).not.toContain(never);
    }),
  );
  it(
    "reads as to be verified once twenty-four hours went by without an answer, whatever the worker did (FQ126; T1)",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, finance, [payout.id]);
      world.clock.advance(DAY - 1);
      // The worker hasn't told the partner of it: there's nothing to ask.
      expect(await one(world, finance, payout.id)).toMatchObject({ state: "sent", can_check: false });
      expect(items(await list(world, finance, "?state=to_verify"))).toEqual([]);
      world.clock.advance(1);
      const late = { state: "to_verify", trouble: "no_answer" };
      expect(await one(world, finance, payout.id)).toMatchObject({ ...late, can_check: false });
      expect(items(await list(world, finance, "?state=to_verify"))).toMatchObject([{ id: payout.id, ...late }]);
      expect(items(await list(world, finance, "?state=sent"))).toEqual([]);
    }),
  );
  it(
    "reads the difference the partner's answer makes, and why it refused one",
    scripted(async (world) => {
      const { finance, shop, sale: its, payout } = await ready(world);
      const movement = (over = {}) => payoutMovement(world, { ...payout, amount: 15_000 }, shop.merchant, over);
      recordPayout(world, movement({ amount: 14_000 }));
      await sendNow(world, finance, [payout.id]);
      await world.pass(DAY);
      expect(await one(world, finance, payout.id)).toMatchObject({ state: "to_verify", trouble: "mismatch", sales: 1 });
      const next = await sold(world, shop, 5_000);
      await world.pass(2 * DAY);
      await prepare(world);
      const second = (await payoutsOf(world, shop)).find(({ id }) => id !== payout.id);
      const failed = payoutMovement(world, { reference: second?.reference ?? "", amount: 5_000 }, shop.merchant, {
        ...{ status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null },
      });
      recordPayout(world, failed);
      await sendNow(world, finance, [second?.id ?? ""]);
      await world.work();
      const refused = await one(world, finance, second?.id ?? "");
      expect(refused).toMatchObject({
        ...{ state: "refused", refusal: "account", amount_xof: 5_000, sales: 1, can_send: false, can_check: false },
        lines: [{ sale_id: next.order, amount_xof: 5_000 }],
        branch_money: { at_partner_xof: 20_000, on_its_way_xof: 15_000, ready_xof: 0, blocked_xof: 5_000 },
      });
      expect(refused).not.toHaveProperty("trouble");
      expect(await sale(world, finance, its.order)).toBeUndefined();
      expect(await sale(world, finance, next.order)).toMatchObject({
        ...{ state: "held", amount_xof: 5_000, holds: [{ reason: "account_not_verified" }] },
      });
    }),
  );
  it(
    "isn't there once nothing of it can be paid, nor when it was dropped (T55)",
    trial(async (world) => {
      const { finance, shop, payout } = await ready(world);
      await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
      const path = `${PAYOUTS}/${payout.id}`;
      const gone = async () => {
        expect(items(await list(world, finance))).toEqual([]);
        expect(await refusal(ask(world, finance, "GET", path))).toEqual([404, "NOT_FOUND"]);
        const body = { reason: "Pour voir." };
        expect(await refusal(ask(world, finance, "POST", `${path}/reconcile`, body))).toEqual([404, "NOT_FOUND"]);
      };
      await gone();
      await prepare(world);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "dropped" });
      await gone();
      expect(await refusal(ask(world, finance, "GET", `${PAYOUTS}/pyo_none`))).toEqual([404, "NOT_FOUND"]);
    }),
  );
});

describe("the list (listStudioPayouts; S11)", () => {
  it(
    "is the last prepared first, by state and by branch, a page at a time without skipping or repeating one",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      const shops: PaidShop[] = [];
      while (shops.length < 3) shops.push(await paidShop(world));
      for (const shop of shops) await sold(world, shop, 4_000);
      await world.pass(2 * DAY + HOUR);
      await prepare(world);
      const newest = await Promise.all(shops.map(async (shop) => (await onlyPayout(world, shop)).id));
      // The three were prepared at one instant: then their ids say.
      const order = [...newest.toSorted((a, b) => (a < b ? -1 : 1)), payout.id];
      const whole = await list(world, finance);
      expect(items(whole).map(({ id }) => id)).toEqual(order);
      expect(whole).not.toHaveProperty("next_cursor");
      expect(items(whole)[0]).not.toHaveProperty("lines");

      // One that's settled meanwhile keeps its place.
      const seen = await paged(
        (query) => list(world, finance, query),
        () => sendNow(world, finance, [order[1] ?? ""]),
      );
      expect(seen.map(({ id }) => id)).toEqual(order);
      await world.pass(MINUTE);
      expect(items(await list(world, finance, "?state=paid"))).toMatchObject([{ id: order[1], state: "paid" }]);
      expect(items(await list(world, finance, "?state=preparing&state=paid"))).toHaveLength(4);
      expect(items(await list(world, finance, `?branch_id=${shops[0]?.branch ?? ""}`))).toMatchObject([
        { id: newest[0] },
      ]);
      expect(items(await list(world, finance, "?branch_id=brn_none"))).toEqual([]);
      for (const path of [`${PAYOUTS}?cursor=nothing`, `${HELD}?cursor=nothing`])
        expect(await refusal(ask(world, finance, "GET", path))).toEqual([422, "INVALID_REQUEST"]);
    }),
  );
});

describe("the sales that can't be paid yet (listStudioHeldSales; S11; T42)", () => {
  it(
    "are the oldest first, each with every reason and where it's followed; those a payout has aren't there",
    trial(async (world) => {
      const { finance, shop } = await ready(world);
      const none = await paidShop(world, { account: false });
      const held = await sold(world, none, 9_000);
      world.clock.advance(1);
      const its = await report(world, held.buyer, held.payment.id, "defective");
      const waits = await sold(world, shop, 7_000);
      await world.pass(MINUTE);
      const priced = await paid(world, { branchId: shop.branch, variantId: shop.variant });
      await priced.price(15_000);
      const page = await heldSales(world, finance);
      expect(items(page)).toMatchObject([
        {
          ...{ sale_id: held.order, state: "held", amount_xof: 9_000, payment_id: held.payment.id, simulated: true },
          branch: { id: none.branch },
          // The oldest reason first.
          holds: [
            { reason: "account_not_verified" },
            { reason: "dispute", followed_in: { id: its["id"], reference: its["reference"] } },
          ],
        },
        { sale_id: waits.order, state: "waiting", amount_xof: 7_000 },
        { sale_id: priced.order, state: "waiting", amount_xof: 15_000, holds: [] },
      ]);
      expect(page).not.toHaveProperty("branch_money");
      const [, second, third] = items(page);
      // One collected says until when it waits; one that isn't collected has no time.
      expect(new Date(String(second?.["payable_from"])).getTime()).toBe(
        new Date(String(second?.["collected_at"])).getTime() + 2 * DAY,
      );
      for (const name of ["payable_from", "collected_at"]) expect(third).not.toHaveProperty(name);
      expect(items(page).map(({ since }) => since)).toEqual(
        items(page)
          .map(({ since }) => since)
          .toSorted(),
      );

      expect(items(await heldSales(world, finance, "?state=held")).map((each) => each["sale_id"])).toEqual([
        held.order,
      ]);
      expect(items(await heldSales(world, finance, "?state=waiting"))).toHaveLength(2);
      const mine = await heldSales(world, finance, `?branch_id=${shop.branch}`);
      expect(items(mine).map((each) => each["sale_id"])).toEqual([waits.order, priced.order]);
      expect(mine["branch_money"]).toEqual({
        simulated: true,
        ...{ at_partner_xof: 37_000, ready_xof: 15_000, on_its_way_xof: 0, waiting_xof: 22_000, blocked_xof: 0 },
      });
      expect(await heldSales(world, finance, "?branch_id=brn_none")).not.toHaveProperty("branch_money");

      const seen = await paged((query) => heldSales(world, finance, query));
      expect(seen.map((each) => each["sale_id"])).toEqual([held.order, waits.order, priced.order]);
    }),
  );
  it(
    "name the refund that isn't settled, and when an account's seventy-two hours end (FQ129)",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const givenAt = "2027-01-04T07:00:00.000Z";
      const shop = await paidShop(world, { givenAt });
      const its = await sold(world, shop, 9_000);
      const [refund] = await world.refunds(its.payment.debit ?? "");
      const until = new Date(new Date(givenAt).getTime() + 3 * DAY).toISOString();
      // Each since the final price was known: nothing was the shop's before.
      const since = at(world);
      const hours = { reason: "account_not_verified", since, until };
      const followed = { id: refund?.id, reference: refund?.reference };
      const only = async () => {
        const [first, ...others] = items(await heldSales(world, finance));
        expect(others).toEqual([]);
        expect(first).toMatchObject({ sale_id: its.order, state: "held" });
        return first?.["holds"];
      };
      expect(await only()).toEqual([{ reason: "refund_open", since, followed_in: followed }, hours]);
      // The refund came back, and the sale's two days are over before the account's three.
      await world.pass(2 * DAY);
      expect(await only()).toEqual([hours]);
    }),
  );
  it(
    "says what the partner took back is no longer there, whoever bears it",
    trial(async (world) => {
      const { finance, shop, sale: its } = await ready(world);
      const since = at(world);
      await world.plays.takeBack(its.payment.theirs ?? "");
      await world.pass(MINUTE);
      const page = await heldSales(world, finance, `?branch_id=${shop.branch}`);
      expect(items(page)).toMatchObject([
        {
          sale_id: its.order,
          state: "held",
          since,
          amount_xof: 15_000,
          holds: [{ reason: "payment_reversed", since }],
        },
      ]);
      // The partner holds nothing any more, and these sums still say that they're made up (T44).
      expect(page["branch_money"]).toMatchObject({ simulated: true, at_partner_xof: 0, blocked_xof: 0, ready_xof: 0 });
    }),
  );
});

describe("« Vérifier le statut » (reconcileStudioPayout; F16; T41)", () => {
  it(
    "asks the partner about this very payout, keeps the reason, and sends nothing",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      // Nothing was asked of the partner yet.
      expect(await check(world, finance, payout.id)).toMatchObject({
        ...{ reply: "nothing_to_ask", payout: { id: payout.id, state: "preparing" } },
      });
      expect(world.askedOut).toEqual([]);
      world.script.payout = new PartnerUnreachable("the line is cut");
      await sendNow(world, finance, [payout.id]);
      await world.work();
      world.clock.advance(20_000);
      expect(await check(world, finance, payout.id)).toMatchObject({ reply: "unreachable", payout: { state: "sent" } });
      world.script.payout = null;
      // Fifteen seconds at least between two questions.
      expect((await check(world, finance, payout.id))["reply"]).toBe("asked_recently");
      world.clock.advance(20_000);
      const sends = world.askedOut.filter((call) => call.startsWith("send ")).length;
      const said = await check(world, finance, payout.id);
      expect(said).toMatchObject({ payout: { id: payout.id, state: "sent" } });
      expect(world.askedOut.filter((call) => call.startsWith("send "))).toHaveLength(sends);
      const steps = (said["payout"] as Json)["history"] as Json[];
      const by = { user_id: finance };
      expect(steps.filter((step) => "by" in step)).toMatchObject([
        { kind: "sent", by },
        { kind: "asked", by, note: "La boutique demande." },
        { kind: "asked", by, note: "La boutique demande." },
      ]);
      await world.pass(HOUR);
      expect(await one(world, finance, payout.id)).toMatchObject({ state: "paid" });
      expect(await check(world, finance, payout.id)).toMatchObject({
        reply: "nothing_to_ask",
        payout: { state: "paid" },
      });
    }),
  );
});

describe("« Vérifier le statut », when it can't be asked", () => {
  it(
    "asks about one the partner never had, that goes again: it doesn't send it (T41)",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      world.script.payout = new PartnerUnreachable("the line is cut");
      await sendNow(world, finance, [payout.id]);
      await world.work();
      world.clock.advance(HOUR);
      recordPayout(world);
      expect((await check(world, finance, payout.id))["reply"]).toBe("answered");
      expect(await onlyPayout(world)).toMatchObject({ state: "submitted", sends: true });
      world.clock.advance(20_000);
      expect((await check(world, finance, payout.id))["reply"]).toBe("answered");
      expect(world.askedOut.map((call) => call.split(" ")[0])).toEqual(["send", "lookup", "lookup"]);
      world.script.payout = null;
      await world.pass(HOUR);
      expect(await onlyPayout(world)).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "asks no other partner than the payout's own (T34)",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      world.script.payout = new PartnerUnreachable("the line is cut");
      await sendNow(world, finance, [payout.id]);
      await world.work();
      const asked = world.askedOut.length;
      world.clock.advance(MINUTE);
      const { provider, environment } = world.partner;
      for (const other of [{ environment: "prod" }, { provider: "another" }]) {
        Object.assign(world.partner, { provider, environment }, other);
        expect(await check(world, finance, payout.id)).toMatchObject({
          reply: "unreachable",
          payout: { state: "sent" },
        });
      }
      Object.assign(world.partner, { provider, environment });
      expect(world.askedOut).toHaveLength(asked);
      world.script.payout = null;
      await world.pass(HOUR);
      expect(await onlyPayout(world)).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "says it's gone when its last sale is held while it's looked at",
    trial(async (world) => {
      const { finance, shop, payout } = await ready(world);
      const sample = world.clock.sample.bind(world.clock);
      let held = 0;
      // Between what's kept of the question and the answer's own reading.
      world.clock.sample = async (tx) => {
        const [kept] =
          await world.sql`SELECT 1 FROM app.audit_event WHERE action = 'payout.check' AND target_id = ${payout.id}`;
        if (kept !== undefined && (held += 1) === 1)
          await world.sql`UPDATE app.verification SET status = 'restricted' WHERE merchant_id = ${shop.merchant}`;
        return sample(tx);
      };
      const asking = ask(world, finance, "POST", `${PAYOUTS}/${payout.id}/reconcile`, { reason: "Pour voir." });
      expect(await refusal(asking)).toEqual([404, "NOT_FOUND"]);
      expect(held).toBeGreaterThan(0);
      world.clock.sample = sample;
    }),
  );
});

describe("who may, and what's kept of it (T7, T9, T38)", () => {
  it(
    "is finance's and administration's alone; support is refused before anything is looked up",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      const [admin, support, buyer] = [
        await someone(world, "admin"),
        await someone(world, "support"),
        await someone(world),
      ];
      const read = await preview(world, finance, [payout.id]);
      const all: readonly (readonly ["GET" | "POST", string, Json?])[] = [
        ["GET", PAYOUTS],
        ["GET", `${PAYOUTS}/${payout.id}`],
        ["GET", `${PAYOUTS}/pyo_none`],
        ["GET", HELD],
        ["POST", "/v1/studio/payout-sending-previews", { payout_ids: [payout.id] }],
        ["POST", `${PAYOUTS}/${payout.id}/reconcile`, { reason: "Pour voir." }],
        ["POST", `${PAYOUTS}/pyo_none/reconcile`, { reason: "Pour voir." }],
      ];
      for (const who of [support, buyer]) {
        for (const [method, path, body] of all)
          expect(await refusal(ask(world, who, method, path, body))).toEqual([403, "FORBIDDEN"]);
        expect(await refusal(send(world, who, read["preview_id"]))).toEqual([403, "FORBIDDEN"]);
        expect(await refusal(send(world, who, "psp_none"))).toEqual([403, "FORBIDDEN"]);
      }
      const missing = ask(world, finance, "POST", "/v1/studio/payout-sending-previews", {
        payout_ids: [payout.id, "pyo_none"],
      });
      expect(await refusal(missing)).toEqual([404, "NOT_FOUND"]);
      expect(items(await list(world, admin))).toHaveLength(1);
      expect((await send(world, finance, read["preview_id"])).statusCode).toBe(201);
    }),
  );
  it(
    "is in the audit trail: who, what, which payout, and why when they said it",
    trial(async (world) => {
      const { finance, payout } = await ready(world);
      await list(world, finance);
      await one(world, finance, payout.id);
      await heldSales(world, finance);
      await sendNow(world, finance, [payout.id]);
      await check(world, finance, payout.id);
      const rows = await world.sql`
        SELECT action, target_type AS type, target_id AS id, reason FROM app.audit_event
        WHERE actor_id = ${finance} ORDER BY action`;
      const its = { type: "payout", id: payout.id, reason: null };
      expect(rows).toEqual([
        { action: "held_sale.list", type: null, id: null, reason: null },
        { action: "payout.check", ...its, reason: "La boutique demande." },
        { action: "payout.list", type: null, id: null, reason: null },
        { action: "payout.preview", ...its },
        { action: "payout.read", ...its },
        { action: "payout.send", ...its },
      ]);
    }),
  );
  it(
    "is counted in « Finances »: the payouts to send, and those to check",
    trial(async (world) => {
      const { finance, shop, payout } = await ready(world);
      const work = async () => {
        const answer = await ask(world, finance, "GET", "/v1/studio/overview");
        return readAs("getStudioOverview", answer)["finance"];
      };
      expect(await work()).toMatchObject({ payouts_to_send: 1, payouts_to_check: 0 });
      // One with nothing left to pay isn't, though it's dropped only the next morning.
      const restrict = (status: string) =>
        world.sql`UPDATE app.verification SET status = ${status} WHERE merchant_id = ${shop.merchant}`;
      await restrict("restricted");
      expect(await work()).toMatchObject({ payouts_to_send: 0, payouts_to_check: 0 });
      await restrict("approved");
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, finance, [payout.id]);
      expect(await work()).toMatchObject({ payouts_to_send: 0, payouts_to_check: 0 });
      world.clock.advance(DAY);
      expect(await work()).toMatchObject({ payouts_to_send: 0, payouts_to_check: 1 });
    }),
  );
});
