// Each buyer's money once a Plan d'offre has ended (the worker's `campaign.place`; B20, B21, B28; spec §12, §13; F09, F11;
// T22, T36, T39, T41, T54; docs/plans/stage-6-close-money.md): a buyer who counted has the one final price, and what they
// collect, in the same transaction; what's above that price goes back once, by the partner. Over the routes, with the
// simulated partner and the worker's own jobs.
import { finishPlace, type PartnerAdapter } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, made, type Person } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, type Taken, Taking } from "./taking.ts";

/** Three places: 15 000 alone, 12 000 at two, 10 000 at three; 3 000 to join, the rest at the shop. */
const DEPOSIT: Json = {
  places: 3,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
    { from: 3, unit_xof: 10_000 },
  ],
};
/** The same, all of the highest price paid in advance. */
const FULL: Json = { ...DEPOSIT, upfront: "full", deposit_xof: undefined };
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let buyers: Person[];
const fan = () => idOf(planning.fan);

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  buyers = [];
  while (buyers.length < 3) buyers.push(await counter.shopper([planning.zone]));
  at = { ...at, owner: await counter.again(at.owner) };
});
afterEach(() => {
  paying.reset();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

/** The plan's close, decided by the worker, and everyone signed in again: a session lasts a quarter of an hour. */
async function closes(planId: string, taken: readonly Taken[]): Promise<Taken[]> {
  const plan = answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
  kit.clock.advance(Date.parse(String(plan["closes_at"])) - Number(kit.clock.peek().epochMicroseconds / 1000n));
  at = { ...at, owner: await counter.again(at.owner) };
  expect(await paying.works("campaign.close", planId)).toBe("successful");
  const back: Taken[] = [];
  for (const its of taken) back.push({ ...its, who: await counter.again(its.who) });
  return back;
}
/** A plan with the first `paid` of the buyers in it, decided. */
async function decided(terms: Json, paid = 3): Promise<Taken[]> {
  const planId = await joining.plan(at, terms);
  const taken: Taken[] = [];
  for (const who of buyers.slice(0, paid)) taken.push(await taking.joinsAndPays(planId, who));
  return closes(planId, taken);
}
/** One of the places just decided. */
const one = (taken: readonly Taken[], n = 0): Taken => {
  const its = taken[n];
  if (its === undefined) throw new Error("campaign-money: no such place");
  return its;
};
const payment = async ({ paymentId, who }: Taken) =>
  answered(await call(kit, "GET", `/v1/payment-attempts/${paymentId}`, who.access));
const purchaseOf = async ({ who }: Taken) =>
  answered(await call(kit, "GET", "/v1/me/purchases", who.access))["items"] as Json[];
const picked = (from: Json, fields: readonly string[]) => fields.map((field) => from[field]);
/** What the buyer reads of their money in their place. */
const MONEY = ["state", "pickup_balance_xof", "refund_owed_xof", "refunded_xof", "refund_state"];
const money = async (its: Taken) => picked(await taking.placeOf(its), MONEY);
/** What the journal holds of the debit that pays for it, account by account. */
async function held({ placeId }: Taken): Promise<Record<string, number>> {
  const rows = await kit.sql<{ account: string; sum: number }[]>`
    SELECT l.account, SUM(CASE l.side WHEN 'credit' THEN l.amount_xof ELSE -l.amount_xof END)::int AS sum
    FROM app.participation p JOIN app.paid_order o ON o.id = p.order_id
    JOIN app.journal_entry e ON e.debit_id = o.paid_by JOIN app.journal_line l ON l.entry_id = e.id
    WHERE p.id = ${placeId} GROUP BY l.account`;
  return Object.fromEntries(rows.filter(({ sum }) => sum !== 0).map(({ account, sum }) => [account, sum]));
}
/** The shop's line of the fan: on hand, free, reserved, set aside. */
const units = async () => {
  const [row] = await kit.sql<{ on_hand: number; free: number; reserved: number; pooled: number }[]>`
    SELECT on_hand, free, reserved, pooled FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${fan()} AND condition = 'new'`;
  return row === undefined ? [] : [row.on_hand, row.free, row.reserved, row.pooled];
};
/** What Studio's finance reads of the shop's sales whose money isn't its own yet (S11; T42): the one its payment paid. */
async function waits({ paymentId }: Taken): Promise<Json[]> {
  const finance = await operator(kit, "finance");
  const page = await call(kit, "GET", `/v1/studio/held-sales?branch_id=${at.branchId}`, finance.access);
  return (answered(page)["items"] as Json[]).filter((sale) => sale["payment_id"] === paymentId);
}

describe("the final price for each buyer (F09; T36, T39)", () => {
  it("leaves the rest of it to pay at the shop after a deposit, and gives nothing back", async () => {
    const its = one(await decided(DEPOSIT));
    const read = ["counted", 7_000, 0, 0, undefined];
    // Read from the decision, before the worker comes, and the same after.
    expect(await money(its)).toEqual(read);
    expect(await payment(its)).not.toHaveProperty("final_price_xof");
    expect(await waits(its)).toEqual([]);
    expect(await paying.works("campaign.place", its.placeId)).toBe("sold");
    expect(await money(its)).toEqual(read);
    expect(await payment(its)).toMatchObject({
      final_price_xof: 10_000,
      pickup_balance_xof: 7_000,
      refund_owed_xof: 0,
    });
    expect(await taking.booked(its)).toEqual(["successful", null, []]);
    expect(await purchaseOf(its)).toMatchObject([{ state: "ready", campaign: { final_xof: 10_000 } }]);
    // The shop's share is the deposit, all that was paid online. It waits for the pickup, as any sale's does (T42).
    expect(await held(its)).toEqual({ partner_clearing: -3_000, conditional_merchant_payable: 3_000 });
    expect(await waits(its)).toMatchObject([{ state: "waiting", amount_xof: 3_000 }]);
  });

  it("gives back what was paid above it, once, and nothing is left to pay (T41)", async () => {
    const its = one(await decided(FULL));
    expect(await money(its)).toEqual(["counted", 0, 5_000, 0, "due"]);
    expect(await paying.works("campaign.place", its.placeId)).toBe("sold");
    expect(await money(its)).toEqual(["counted", 0, 5_000, 0, "due"]);
    expect(await taking.booked(its)).toEqual(["successful", null, ["5000 price_difference"]]);
    const share = { partner_clearing: -15_000, conditional_merchant_payable: 10_000 };
    expect(await held(its)).toEqual({ ...share, buyer_refund_payable: 5_000 });
    // It's « Remboursé » once the partner says so, and only then.
    const [refund] = await kit.sql<{ id: string }[]>`
      SELECT f.id FROM app.refund f JOIN app.debit d ON d.id = f.debit_id
      JOIN app.participation p ON p.order_id = d.order_id WHERE p.id = ${its.placeId}`;
    await paying.works("refund.follow", refund?.id ?? "");
    expect((await money(its)).slice(2)).toEqual([5_000, 0, "in_progress"]);
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    expect((await money(its)).slice(2)).toEqual([0, 5_000, "confirmed"]);
    expect(await held(its)).toEqual({ partner_clearing: -10_000, conditional_merchant_payable: 10_000 });
    expect(await purchaseOf(its)).toMatchObject([{ campaign: { final_xof: 10_000, paid_online_xof: 10_000 } }]);
  });

  it("goes back once though the partner never had the first request, or is silent for a quarter of an hour (F16)", async () => {
    const taken = await decided(FULL);
    const outcomes = ["never_received", "silent_then_success"] as const;
    for (const [n, outcome] of outcomes.entries()) await paying.plays.play("refund", one(taken, n).reference, outcome);
    for (let wait = 0; wait < 8; wait += 1) {
      await paying.heard();
      kit.clock.advance(15 * MINUTE);
    }
    for (const its of taken) {
      expect((await money({ ...its, who: await counter.again(its.who) })).slice(1)).toEqual([0, 0, 5_000, "confirmed"]);
      expect(await held(its)).toEqual({ partner_clearing: -10_000, conditional_merchant_payable: 10_000 });
      // One instruction, and one movement of the partner's for it.
      const back = await kit.sql<{ amount: number }[]>`
        SELECT m.amount_xof::int AS amount FROM app.participation p JOIN app.debit d ON d.order_id = p.order_id
        JOIN app.refund f ON f.debit_id = d.id LEFT JOIN app.simulated_movement m ON m.reference = f.reference
        WHERE p.id = ${its.placeId}`;
      expect(back).toEqual([{ amount: 5_000 }]);
    }
  });

  it("is the same for all, whoever's job comes first, and before or after the units go back (T22)", async () => {
    const planId = await joining.plan(at, { ...FULL, places: 5 });
    const paid: Taken[] = [];
    for (const who of buyers) paid.push(await taking.joinsAndPays(planId, who));
    const taken = await closes(planId, paid);
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = await units();
    expect(await paying.works("campaign.place", one(taken, 2).placeId)).toBe("sold");
    expect(await units()).toEqual([onHand, free, reserved + 1, pooled - 1]);
    expect(await paying.works("campaign.units", planId)).toBe("returned");
    expect(await units()).toEqual([onHand, free + 2, reserved + 1, pooled - 3]);
    for (const n of [0, 1]) expect(await paying.works("campaign.place", one(taken, n).placeId)).toBe("sold");
    expect(await units()).toEqual([onHand, free + 2, reserved + 3, pooled - 5]);
    for (const its of taken) expect(await payment(its)).toMatchObject({ final_price_xof: 10_000 });
  });
});

describe("a worker that stops (F11; T54)", () => {
  it("leaves nothing half done, and another picks up each buyer left, once", async () => {
    const taken = await decided(FULL);
    const [first, second] = [one(taken, 0), one(taken, 1)];
    const job = { id: "job_stopped", kind: "campaign.place", claim: 1, attempt: 1, crashes: 0 } as const;
    // It stops at the last step, as it seals the pickup code: the price, what goes back, the unit and the purchase are
    // written by then, and nothing of them stays.
    const before = await units();
    const { worker } = paying;
    const { digest } = worker.pickupKeys;
    const stopped = { ...worker, pickupKeys: { digest, seal: Buffer.alloc(0) } };
    await expect(finishPlace(stopped, { ...job, subjectId: first.placeId })).rejects.toThrow("Invalid key length");
    expect(await taking.booked(first)).toEqual(["open", null, []]);
    expect([await units(), await purchaseOf(first)]).toEqual([before, []]);
    expect(await money(first)).toEqual(["counted", 0, 5_000, 0, "due"]);
    for (const its of [first, second]) expect(await paying.works("campaign.place", its.placeId)).toBe("sold");
    // The last one's still waits for its worker; and a job done twice changes nothing.
    expect(await taking.booked(one(taken, 2))).toEqual(["open", null, []]);
    await finishPlace(paying.worker, { ...job, subjectId: first.placeId });
    expect(await taking.booked(first)).toEqual(["successful", null, ["5000 price_difference"]]);
    expect(await purchaseOf(first)).toHaveLength(1);
    await paying.heard();
    for (const its of taken) expect(await taking.booked(its)).toEqual(["successful", null, ["5000 price_difference"]]);
  });
});

describe("a buyer whose money goes another way before their job (T36, T39)", () => {
  it("ends with it: nothing to collect, and all of it back once when a case gives it back (F14)", async () => {
    const taken = await decided(FULL);
    const its = one(taken);
    // This plan's three units are among those set aside.
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = await units();
    made(await (await taking.deciding(at, its))());
    expect(await taking.booked(its)).toEqual(["cancelled", "dispute", ["15000 dispute"]]);
    expect(await paying.works("campaign.place", its.placeId)).toBe("settled");
    expect(await taking.booked(its)).toEqual(["cancelled", "dispute", ["15000 dispute"]]);
    expect(await purchaseOf(its)).toEqual([]);
    await paying.heard();
    // The two others have their price, which it counted for, and their units; the third's is free again.
    for (const n of [1, 2]) expect(await payment(one(taken, n))).toMatchObject({ final_price_xof: 10_000 });
    expect(await units()).toEqual([onHand, free + 1, reserved + 2, pooled - 3]);
  });

  it("whichever comes first when the partner takes it back at that very moment (T1, T24)", async () => {
    for (const first of ["word", "job"] as const) {
      const its = one(await decided(DEPOSIT, 1));
      await taking.takesBack(its);
      const job = { id: "job_race", kind: "campaign.place", subjectId: its.placeId, claim: 1 } as const;
      const done = () => finishPlace(paying.worker, { ...job, attempt: 1, crashes: 0 });
      const word = () => paying.hearsFirst();
      const itsOrder = (tx: TransactionSql) => tx`
        SELECT 1 FROM app.paid_order WHERE id = (SELECT order_id FROM app.participation WHERE id = ${its.placeId})
        FOR UPDATE`;
      let then = "";
      const later = () => {
        kit.clock.advance(MINUTE);
        then = planning.now();
        return word();
      };
      await (first === "word" ? counter.inTurn(itsOrder, word, done) : counter.inTurn(itsOrder, done, later));
      expect(await taking.booked(its), first).toEqual(["cancelled", "payment_taken_back", []]);
      const bought = await kit.sql<{ created_at: string }[]>`
        SELECT created_at FROM app.reservation WHERE participation_id = ${its.placeId}`;
      // What it had already bought is ended with its money by api/st6-purchase-ends.
      expect(bought.length, first).toBe(first === "word" ? 0 : 1);
      // The job waited for the order: its clock is read after that.
      for (const { created_at } of bought) expect(Date.parse(created_at)).toBeGreaterThanOrEqual(Date.parse(then));
      kit.clock.advance(20 * MINUTE);
      at = { ...at, owner: await counter.again(at.owner) };
      buyers = await Promise.all(buyers.map((who) => counter.again(who)));
    }
  }, 60_000);
});
