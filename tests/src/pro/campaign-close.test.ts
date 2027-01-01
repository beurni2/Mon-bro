// The close of a Plan d'offre with its buyers (the worker's `campaign.close`, `campaign.units` and `campaign.place`; B20,
// B21, M14; spec §12, §13; F07, F08, F10, F15; T1, T3, T22, T24, T34 to T37, T39, T55; docs/plans/stage-6-close.md): its
// list, the last payments' check, and one decision whose price nothing changes. Over the routes, the partner's page, its
// messages and the worker. What the database refuses by itself is ../db/campaign-close.test.ts's.
import { randomUUID } from "node:crypto";
import { fakeEmbedding, jobDue, PAYERS_AT_ONCE, runWorker, type PartnerAdapter } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { unkept } from "../accounts.ts";
import { Counter, made, type Person } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { confirmPlace, plantPlace } from "./campaign-rows.ts";
import { Joining } from "./joining.ts";
import { Paying, tokenOf } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, type Taken, Taking } from "./taking.ts";

/** The specification's own example (spec §10.1, §12), without its price for fewer buyers than it needs (ADR-085). */
const THIRTY: Json = {
  places: 30,
  minimum: 10,
  tiers: [
    { from: 1, unit_xof: 13_500 },
    { from: 20, unit_xof: 12_000 },
    { from: 30, unit_xof: 10_000 },
  ],
};
/** Three places: the price falls with the second buyer, and again with the third. */
const THREE: Json = {
  places: 3,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
    { from: 3, unit_xof: 10_000 },
  ],
};
const FULL: Json = { upfront: "full", deposit_xof: undefined };
/** Two buyers at least, so 15 000 is the most anyone pays; 12 000 with the third. */
const PAIR: Json = {
  places: 3,
  minimum: 2,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 3, unit_xof: 12_000 },
  ],
};
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const { theirs, plays } = paying;
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let buyers: readonly Person[] = [];
const buyer = (index: number): Person => {
  const person = buyers[index];
  if (person === undefined) throw new Error("campaign-close: too few buyers");
  return person;
};
const [awa, moussa, binta] = [() => buyer(0), () => buyer(1), () => buyer(2)];

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  buyers = [
    await counter.shopper([planning.zone]),
    await counter.shopper([planning.zone]),
    await counter.shopper([planning.zone]),
  ];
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

const nowMs = () => Number(kit.clock.peek().epochMicroseconds / 1000n);
const until = (ms: number): void => {
  kit.clock.advance(ms - nowMs());
};
const shopPage = async (planId: string) => answered(await planning.page(at, planId));
const page = async (planId: string) => answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
/** Everyone signs in again: a session lasts a quarter of an hour. */
async function again(): Promise<void> {
  buyers = [await counter.again(awa()), await counter.again(moussa()), await counter.again(binta())];
  at = { ...at, owner: await counter.again(at.owner) };
}
/** The plan's close, ten minutes from now, with everyone just signed in again. */
async function lastMinutes(planId: string): Promise<number> {
  const closes = Date.parse(String((await page(planId))["closes_at"]));
  until(closes - 10 * MINUTE);
  await again();
  return closes;
}
/** The place, read by its buyer signed in since they took it. */
const placeOf = (its: Taken) => taking.placeOf({ ...its, who: buyers.find(({ id }) => id === its.who.id) ?? its.who });
const close = (planId: string) => paying.works("campaign.close", planId);
/** What the plan's page says of its numbers and its price, once it has closed. */
async function says(planId: string): Promise<unknown[]> {
  const { state, confirmed, final_xof: final } = await page(planId);
  return [state, confirmed, final ?? null];
}
/** What was decided of each place, by its buyer. */
async function rollOf(planId: string): Promise<Record<string, string | null>> {
  const rows = await kit.sql<{ who: string; because: string | null }[]>`
    SELECT r.user_id AS who, w.because FROM app.campaign_roll w JOIN app.participation r ON r.id = w.participation_id
    WHERE w.campaign_id = ${planId} AND w.listed`;
  return Object.fromEntries(rows.map(({ who, because }) => [who, because]));
}
/** A place whose payment the partner says nothing of, before it's asked. */
async function silent(planId: string, who: Person, how: "no_message" | "late_success" = "no_message"): Promise<Taken> {
  const its = await taking.takes(planId, who);
  await plays.play("collection", its.reference, how);
  return its;
}
const GONE = ["provisional_xof", "next", "balance", "back_xof", "if_cancelled"];
const said = (its: Json) => Object.keys(its).filter((field) => GONE.includes(field));

describe("the final price (F07, F08; T28, T36)", () => {
  it("is that of the last price reached by those who paid, or none below the minimum (F07)", async () => {
    const people = [...buyers];
    while (people.length < 30) people.push(await counter.shopper([planning.zone]));
    const cases = [7, 10, 17, 19, 20, 24, 30].map((paid) => ({ paid, planId: "" }));
    const planted: string[] = [];
    for (const one of cases) {
      one.planId = await joining.plan(at, THIRTY);
      for (const { id: userId } of people.slice(0, one.paid)) {
        await kit.sql.begin(async (tx) => {
          const now = await kit.clock.sample(tx);
          const { id, paymentId } = await plantPlace(tx, { campaignId: one.planId, userId, partner }, now);
          await confirmPlace(tx, id, now);
          planted.push(id, paymentId);
        });
      }
    }
    // The one published last closes last, if they don't close together.
    until(await lastMinutes(cases.at(-1)?.planId ?? ""));
    const prices: Record<number, unknown> = {};
    for (const { paid, planId } of cases) {
      const outcome = await close(planId);
      const its = await page(planId);
      expect(its["confirmed"]).toBe(paid);
      expect(said(its)).toEqual([]);
      expect(its["decided_at"]).toBe(its["server_time"]);
      const current = (its["tiers"] as Json[])
        .filter((tier) => tier["current"] === true)
        .map((tier) => tier["unit_xof"]);
      expect(current).toEqual(its["final_xof"] === undefined ? [] : [its["final_xof"]]);
      prices[paid] = its["final_xof"] ?? outcome;
      expect(its["state"]).toBe(outcome);
    }
    expect(prices).toEqual({
      7: "unsuccessful",
      10: 13_500,
      17: 13_500,
      19: 13_500,
      20: 12_000,
      24: 12_000,
      30: 10_000,
    });
    // Each keeps a piece for each buyer who counted, and gives the others back, once (T22).
    const kept = async (planId: string) => {
      const [row] = await kit.sql<{ units: number }[]>`
        SELECT sum(pooled_delta)::int AS units FROM app.stock_move WHERE campaign_id = ${planId}`;
      return row?.units;
    };
    for (const { paid, planId } of cases) {
      expect(await paying.works("campaign.units", planId)).toBe("returned");
      expect(await kept(planId), String(paid)).toBe(paid === 7 ? 0 : paid);
    }
    // The partner never heard of these payments, so it has nothing to say of them, nor to give back.
    await kit.sql`DELETE FROM app.job WHERE subject_id = ANY (${planted})`;
  }, 90_000);

  it("follows who's there at the close: one who left before it, not replaced, puts it back up (F08; T37)", async () => {
    const planId = await joining.plan(at, THREE);
    await taking.joinsAndPays(planId, awa());
    await taking.joinsAndPays(planId, moussa());
    const hers = await taking.joinsAndPays(planId, binta());
    expect(await page(planId)).toMatchObject({ full_for_now: true, provisional_xof: 10_000 });
    const closes = await lastMinutes(planId);
    await taking.leaves({ ...hers, who: binta() });
    until(closes);
    expect(await close(planId)).toBe("successful");
    expect(await says(planId)).toEqual(["successful", 2, 12_000]);
    expect(Object.values(await rollOf(planId))).toEqual([null, null]);
    expect(await placeOf(hers)).toMatchObject({ ended_because: "buyer_cancelled" });
  });

  it("leaves the rest of a deposit to pay at the shop, and gives back what a full payment has above it (F09; T39)", async () => {
    const [deposit, full] = [await joining.plan(at, THREE), await joining.plan(at, { ...THREE, ...FULL })];
    const mine: Taken[] = [];
    for (const planId of [deposit, full]) {
      mine.push(await taking.joinsAndPays(planId, awa()));
      await taking.joinsAndPays(planId, moussa());
    }
    until(await lastMinutes(full));
    for (const planId of [deposit, full]) expect(await close(planId)).toBe("successful");
    const [first, second] = await Promise.all(mine.map(placeOf));
    const counted = { state: "counted", can_cancel: false };
    expect(first).toMatchObject({ ...counted, paid_xof: 3_000, pickup_balance_xof: 9_000, refund_owed_xof: 0 });
    expect(first?.["refund_state"]).toBeUndefined();
    expect(second).toMatchObject({ ...counted, paid_xof: 15_000, pickup_balance_xof: 0, refund_owed_xof: 3_000 });
    expect(second?.["refund_state"]).toBe("due");
    expect(await shopPage(deposit)).toMatchObject({ state: "successful", final_xof: 12_000, confirmed: 2, free: 0 });
    expect(said(await shopPage(deposit))).toEqual([]);
  });

  it("gives back nothing of a full payment at its highest price, and the difference at the next (ADR-085; T39)", async () => {
    const [two, three] = [await joining.plan(at, { ...PAIR, ...FULL }), await joining.plan(at, { ...PAIR, ...FULL })];
    expect(await joining.quoted(two, awa())).toMatchObject({ maximum_xof: 15_000, provisional_xof: 15_000 });
    const mine: Taken[] = [];
    for (const planId of [two, three]) {
      mine.push(await taking.joinsAndPays(planId, awa()));
      await taking.joinsAndPays(planId, moussa());
    }
    await taking.joinsAndPays(three, binta());
    until(await lastMinutes(three));
    for (const planId of [two, three]) expect(await close(planId)).toBe("successful");
    expect([await says(two), await says(three)]).toEqual([
      ["successful", 2, 15_000],
      ["successful", 3, 12_000],
    ]);
    await paying.heard();
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    expect(await Promise.all(mine.map((its) => taking.booked(its)))).toEqual([
      ["successful", null, []],
      ["successful", null, ["3000 price_difference"]],
    ]);
    const [first, second] = await Promise.all(mine.map(placeOf));
    expect(first).toMatchObject({ paid_xof: 15_000, pickup_balance_xof: 0, refund_owed_xof: 0, refunded_xof: 0 });
    expect(second).toMatchObject({ paid_xof: 15_000, pickup_balance_xof: 0, refunded_xof: 3_000 });
  });

  it("closes a plan paid in full from before ADR-085 at its own terms: its first price paid, the rest given back (T31)", async () => {
    const steps = [
      [1, 15_000],
      [2, 12_000],
      [3, 10_000],
    ] as const;
    const planId = await planning.older(at, { places: 3, minimum: 2, steps, full: true });
    const hers = await taking.joinsAndPays(planId, awa());
    await taking.joinsAndPays(planId, moussa());
    expect(await placeOf(hers)).toMatchObject({ paid_xof: 15_000 });
    const closes = await lastMinutes(planId);
    until(closes);
    // Planted, so nothing had its close queued.
    await kit.sql.begin(async (tx) =>
      jobDue(tx, "campaign.close", planId, `job_${randomUUID().replaceAll("-", "")}`, await kit.clock.sample(tx)),
    );
    expect(await close(planId)).toBe("successful");
    expect(await says(planId)).toEqual(["successful", 2, 12_000]);
    await paying.heard();
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    expect(await taking.booked(hers)).toEqual(["successful", null, ["3000 price_difference"]]);
    expect(await placeOf(hers)).toMatchObject({ paid_xof: 15_000, pickup_balance_xof: 0, refunded_xof: 3_000 });
  });
});

it("a plan below its minimum gives everything back, once, and its pieces with it (F07; T22, T39, T55)", async () => {
  const planId = await joining.plan(at, PAIR);
  const inFull = await joining.plan(at, { ...PAIR, ...FULL });
  const hers = await taking.joinsAndPays(planId, awa());
  const whole = await taking.joinsAndPays(inFull, awa());
  // Moussa looked at what joining would cost, and didn't.
  await joining.quoted(planId, moussa());
  const quotes = async () => {
    const rows = await kit.sql<{ who: string }[]>`
      SELECT user_id AS who FROM app.campaign_quote WHERE campaign_id = ${planId}`;
    return rows.map(({ who }) => who).sort();
  };
  expect(await quotes()).toEqual([awa().id, moussa().id].sort());
  /** The shop's line of each plan's product: each sells its own (FQ175). */
  const units = async () => {
    const lines = await kit.sql<{ on_hand: number; free: number; pooled: number }[]>`
      SELECT s.on_hand, s.free, s.pooled FROM app.campaign c JOIN app.branch_stock s USING (branch_id, variant_id, condition)
      WHERE c.id IN ${kit.sql([planId, inFull])} ORDER BY c.id`;
    return lines.map((line) => [line.on_hand, line.free, line.pooled]);
  };
  const before = await units();
  until(await lastMinutes(planId));
  expect([await close(planId), await close(inFull)]).toEqual(["unsuccessful", "unsuccessful"]);
  // Everyone reads it from the decision, before the worker has done the rest.
  const back = { ended_because: "minimum_not_met", paid_xof: 3_000, refund_owed_xof: 3_000, refund_state: "due" };
  expect(await placeOf(hers)).toMatchObject({ state: "ended", ...back });
  expect(await shopPage(planId)).toMatchObject({ state: "unsuccessful", confirmed: 1, back_xof: 3_000 });
  expect(await taking.booked(hers)).toEqual(["open", null, []]);
  await paying.heard();
  kit.clock.advance(20 * SECOND);
  await paying.heard();
  expect(await taking.booked(hers)).toEqual(["failed", "minimum_not_met", ["3000 minimum_not_met"]]);
  expect(await taking.booked(whole)).toEqual(["failed", "minimum_not_met", ["15000 minimum_not_met"]]);
  expect(await placeOf(whole)).toMatchObject({ paid_xof: 15_000, refund_owed_xof: 0, refunded_xof: 15_000 });
  expect(await placeOf(hers)).toMatchObject({
    ...{ ended_because: "minimum_not_met", refund_owed_xof: 0, refunded_xof: 3_000 },
  });
  expect((await taking.events(hers)).at(-1)).toBe("participation.ended");
  // Three pieces of each plan, on its own product's line.
  expect(before).toHaveLength(2);
  expect(await units()).toEqual(before.map(([hand = 0, free = 0, pooled = 0]) => [hand, free + 3, pooled - 3]));
  expect(await quotes()).toEqual([awa().id]);
  expect(await says(planId)).toEqual(["unsuccessful", 1, null]);
});

describe("the last payments (F15; T3, T35, T36)", () => {
  it("are asked about at once, and the price is set as soon as the last has its answer (FQ142)", async () => {
    const planId = await joining.plan(at, THREE);
    const closes = await lastMinutes(planId);
    await taking.joinsAndPays(planId, awa());
    until(closes - MINUTE);
    const [his, hers] = [await silent(planId, moussa()), await taking.takes(planId, binta())];
    await paying.answers(his.paymentId, moussa());
    await paying.answers(hers.paymentId, binta());
    // Left to itself, the worker would ask about his half an hour later.
    await kit.sql`
      UPDATE app.job SET run_at = ${new Date(closes + 30 * MINUTE).toISOString()}
      WHERE kind = 'payment.follow' AND subject_id = ${his.paymentId}`;
    until(closes);
    expect(await page(planId)).toMatchObject({ state: "verifying", confirmed: 1, provisional_xof: 15_000 });
    expect(await shopPage(planId)).toMatchObject({ being_paid: 2, free: 0, if_cancelled: { buyers: 1 } });
    expect(await taking.placeOf(his)).toMatchObject({ state: "checking", can_cancel: false });
    expect(await close(planId)).toBe("checking");
    const due = await kit.sql`
      SELECT 1 FROM app.job WHERE kind = 'payment.follow' AND state = 'queued'
        AND subject_id = ${his.paymentId} AND run_at <= ${new Date(closes).toISOString()}`;
    expect(due.length).toBe(1);
    // One answers the question it's asked at once, the other by the partner's message.
    expect(await paying.worked(his.paymentId)).toBe("answered");
    expect(await says(planId)).toEqual(["verifying", 2, null]);
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    expect(await says(planId)).toEqual(["successful", 3, 10_000]);
    expect(Date.parse(String((await page(planId))["decided_at"]))).toBe(closes + 20 * SECOND);
    expect(await taking.placeOf(his)).toMatchObject({ state: "counted", pickup_balance_xof: 7_000 });
  });

  it("have ten minutes from the first question, however late it's asked, and none after them (F15; T35)", async () => {
    const planId = await joining.plan(at, THREE);
    const closes = await lastMinutes(planId);
    await taking.joinsAndPays(planId, awa());
    until(closes - 2 * MINUTE);
    const [his, hers] = [await silent(planId, moussa(), "late_success"), await silent(planId, binta(), "late_success")];
    await paying.answers(his.paymentId, moussa());
    // Nobody was looking for a quarter of an hour.
    until(closes + 15 * MINUTE);
    await again();
    expect(await close(planId)).toBe("checking");
    kit.clock.advance(10 * MINUTE - 1);
    expect(await close(planId)).toBe("checking");
    expect(await says(planId)).toEqual(["verifying", 1, null]);
    // Their five minutes are long over, and the price waits for them still.
    expect(await shopPage(planId)).toMatchObject({ confirmed: 1, being_paid: 2 });
    kit.clock.advance(1);
    expect(await close(planId)).toBe("successful");
    expect(await says(planId)).toEqual(["successful", 1, 15_000]);
    const roll = await rollOf(planId);
    expect(roll).toEqual({ [awa().id]: null, [moussa().id]: "not_confirmed", [binta().id]: "not_confirmed" });
    expect(await placeOf(his)).toMatchObject({ state: "ended", ended_because: "not_confirmed", paid_xof: 0 });
    await paying.heard();
    expect(await taking.booked(his)).toEqual(["cancelled", "no_place", []]);
    // An hour later the partner took his money after all: it goes back whole, and nobody's price moves.
    kit.clock.advance(60 * MINUTE);
    await paying.heard();
    expect(await taking.booked(his)).toEqual(["cancelled", "no_place", ["3000 no_place"]]);
    expect(await says(planId)).toEqual(["successful", 1, 15_000]);
    await again();
    expect(await placeOf(his)).toMatchObject({ ended_because: "not_confirmed" });
    expect((await taking.booked(hers))[2]).toEqual([]);
  });

  it("aren't those whose five minutes were over by the close: nobody waits for them, and they end with it", async () => {
    const planId = await joining.plan(at, THREE);
    const closes = await lastMinutes(planId);
    await taking.joinsAndPays(planId, awa());
    until(closes - 5 * MINUTE);
    const his = await silent(planId, moussa(), "late_success");
    await paying.answers(his.paymentId, moussa());
    until(closes);
    expect(await shopPage(planId)).toMatchObject({ confirmed: 1, being_paid: 0 });
    expect(await close(planId)).toBe("successful");
    expect(await rollOf(planId)).toEqual({ [awa().id]: null });
    expect(await taking.placeOf(his)).toMatchObject({ ended_because: "not_confirmed" });
    await paying.heard();
    expect((await taking.booked(his)).slice(0, 2)).toEqual(["cancelled", "no_place"]);
  });

  it("don't count when nothing was taken, or taken from the close on, or it's another sum (F13, F15; T3)", async () => {
    const planId = await joining.plan(at, THREE);
    const closes = await lastMinutes(planId);
    until(closes - MINUTE);
    const [refused, late, wrong] = [
      await taking.takes(planId, awa()),
      await taking.takes(planId, moussa()),
      await silent(planId, binta()),
    ];
    await paying.answers(refused.paymentId, awa(), "refused");
    await paying.answers(wrong.paymentId, binta());
    // Moussa presses ten seconds before the close: the money moves ten seconds after it.
    await paying.worked(late.paymentId);
    const token = tokenOf((await paying.payment(late.paymentId, moussa()))["pay_url"]);
    until(closes - 10 * SECOND);
    expect(await theirs.decide(token, "paid")).toMatchObject({ state: "paid" });
    until(closes);
    expect(await close(planId)).toBe("checking");
    const lookup = paying.adapter.lookupCollection.bind(paying.adapter);
    partner.lookupCollection = async (reference) => {
      const heard = await lookup(reference);
      if (reference !== wrong.reference) return heard;
      return { ...heard, movements: heard.movements.map((each) => ({ ...each, amount: 5_000 })) };
    };
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    kit.clock.advance(3 * MINUTE);
    await paying.heard();
    // The third is looked at by a person: its ten minutes run.
    expect(await shopPage(planId)).toMatchObject({ state: "verifying", confirmed: 0, being_paid: 1 });
    until(closes + 10 * MINUTE);
    await again();
    await paying.heard();
    expect(await says(planId)).toEqual(["unsuccessful", 0, null]);
    expect(await rollOf(planId)).toEqual({
      ...{ [awa().id]: "payment_failed", [moussa().id]: "no_place", [binta().id]: "amount_mismatch" },
    });
    expect(await placeOf(wrong)).toMatchObject({ ended_because: "amount_mismatch", payment_state: "to_verify" });
    expect(await taking.booked(late)).toEqual(["cancelled", "no_place", ["3000 no_place"]]);
  });
});

it("the worker asks about several last payments at once, and goes on with its other jobs meanwhile (FQ25)", async () => {
  const planId = await joining.plan(at, THIRTY);
  const closes = await lastMinutes(planId);
  until(closes - MINUTE);
  const planted: string[] = [];
  await kit.sql.begin(async (tx) => {
    const now = await kit.clock.sample(tx);
    for (let each = 0; each < PAYERS_AT_ONCE + 4; each += 1) {
      const userId = `usr_${randomUUID().replaceAll("-", "")}`;
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${userId}, 1, now(), now())`;
      const read = { ...now, epochMicroseconds: now.epochMicroseconds - BigInt(9 * MINUTE) * 1000n };
      const { id, paymentId } = await plantPlace(tx, { campaignId: planId, userId, partner, read }, now);
      planted.push(id, paymentId);
    }
    const asked = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
    await tx`
      UPDATE app.payment SET sent_at = ${asked}, asked_at = ${asked}, updated_at = ${asked}, version = version + 1
      WHERE id = ANY (${planted})`;
  });
  until(closes);
  expect(await close(planId)).toBe("checking");

  // The partner says nothing for a while.
  const [several, quiet, other] = [
    Promise.withResolvers<undefined>(),
    Promise.withResolvers<undefined>(),
    Promise.withResolvers<undefined>(),
  ];
  let [waiting, most] = [0, 0];
  partner.lookupCollection = async () => {
    waiting += 1;
    most = Math.max(most, waiting);
    if (waiting === PAYERS_AT_ONCE) several.resolve(undefined);
    await quiet.promise;
    waiting -= 1;
    throw new Error("the partner is silent");
  };
  const before = (await kit.sql<{ id: string }[]>`SELECT id FROM app.job`).map(({ id }) => id);
  const placeJob = `job_${randomUUID().replaceAll("-", "")}`;
  const stop = new AbortController();
  const deps = { ...{ sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() }, partner };
  const write = (line: string) => {
    if (line.includes(placeJob)) other.resolve(undefined);
  };
  const working = runWorker(deps, stop.signal, { log: { write }, idleMs: 10 });
  await several.promise;
  // A job of another kind comes while eight answers are waited for.
  await kit.sql`
    INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
    SELECT ${placeJob}, 'campaign.place', 'par_nobody', 'queued', 0, 0, 0, created_at, created_at, created_at
    FROM app.job WHERE kind = 'campaign.close' AND subject_id = ${planId}`;
  await other.promise;
  expect(waiting).toBe(PAYERS_AT_ONCE);
  stop.abort();
  quiet.resolve(undefined);
  await working;
  expect([waiting, most]).toEqual([0, PAYERS_AT_ONCE]);
  await kit.sql`DELETE FROM app.job WHERE id <> ALL (${before}) OR subject_id = ANY (${[...planted, planId]})`;
  // A worker that starts also asks for the statement of each day gone by. A payment of the files that come next, on one of
  // those days, would be missing from it, and its refund would wait for finance (F13).
  await kit.sql.begin((tx) =>
    unkept(tx, ["statement_line", "partner_statement"], async () => {
      const left = tx`SELECT id FROM app.partner_statement WHERE compared_at IS NULL`;
      await tx`DELETE FROM app.statement_line WHERE statement_id IN (${left})`;
      await tx`DELETE FROM app.partner_statement WHERE id IN (${left})`;
    }),
  );
});

describe("money the partner takes back (F10; T36, T39)", () => {
  /** Two paid. A third did a minute before the close, and the partner says nothing of it: the decision waits for it. */
  async function paidTwo(planId: string): Promise<[Taken, Taken, Taken, number]> {
    const closes = await lastMinutes(planId);
    const [hers, his] = [await taking.joinsAndPays(planId, awa()), await taking.joinsAndPays(planId, moussa())];
    until(closes - MINUTE);
    const waited = await silent(planId, binta(), "late_success");
    await paying.answers(waited.paymentId, binta());
    return [hers, his, waited, closes];
  }

  it("before the close, and known by the decision, takes the place away; from the close on, nobody's price moves", async () => {
    const planId = await joining.plan(at, THREE);
    const [hers, his, , closes] = await paidTwo(planId);
    until(closes - 30 * SECOND);
    await taking.takesBack(hers);
    until(closes + 1);
    await taking.takesBack(his);
    expect(await close(planId)).toBe("checking");
    expect(await says(planId)).toEqual(["verifying", 2, null]);
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    // His place ended too, and still counts for the others.
    expect(await says(planId)).toEqual(["verifying", 1, null]);
    for (const its of [hers, his])
      expect(await placeOf(its)).toMatchObject({ ended_because: "payment_taken_back", refund_owed_xof: 0 });
    // Cancelling the plan would give him nothing back: he has his money.
    expect(await shopPage(planId)).toMatchObject({
      confirmed: 1,
      being_paid: 1,
      if_cancelled: { buyers: 0, back_xof: 0 },
    });
    until(closes + 11 * MINUTE);
    await paying.heard();
    expect(await says(planId)).toEqual(["successful", 1, 15_000]);
    const roll = await rollOf(planId);
    expect([roll[hers.who.id], roll[his.who.id]]).toEqual(["payment_taken_back", null]);
  });

  it("isn't given back again when the shop cancels after the close (T39)", async () => {
    const planId = await joining.plan(at, THREE);
    const [, his, , closes] = await paidTwo(planId);
    until(closes + 1);
    await taking.takesBack(his);
    expect(await close(planId)).toBe("checking");
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    const cancelled = { state: "cancelled", confirmed: 1, back_xof: 3_000 };
    expect(made(await taking.cancels(at, planId))).toMatchObject(cancelled);
    expect(await placeOf(his)).toMatchObject({ ended_because: "payment_taken_back", refund_owed_xof: 0 });
  });

  it("is known by the partner's own times, though it's the first thing heard of the payment", async () => {
    const [planId, other] = [await joining.plan(at, THREE), await joining.plan(at, THREE)];
    const closes = await lastMinutes(planId);
    until(closes - 3 * MINUTE);
    // Another sum than asked, taken before the close and back after it.
    const wrong = await silent(other, awa());
    await paying.answers(wrong.paymentId, awa());
    // Taken and taken back before the close; taken before it and back after; and both after it.
    const [before, across, after] = [
      await silent(planId, awa()),
      await silent(planId, moussa()),
      await silent(planId, binta()),
    ];
    await paying.answers(before.paymentId, awa());
    await paying.answers(across.paymentId, moussa());
    await paying.worked(after.paymentId);
    const token = tokenOf((await paying.payment(after.paymentId, binta()))["pay_url"]);
    until(closes - MINUTE);
    await taking.takesBack(before);
    until(closes - 10 * SECOND);
    expect(await theirs.decide(token, "paid")).toMatchObject({ state: "paid" });
    until(closes);
    for (const each of [planId, other]) expect(await close(each)).toBe("checking");
    const lookup = paying.adapter.lookupCollection.bind(paying.adapter);
    partner.lookupCollection = async (reference) => {
      const heard = await lookup(reference);
      if (reference !== wrong.reference) return heard;
      return { ...heard, movements: heard.movements.map((each) => ({ ...each, amount: 5_000 })) };
    };
    until(closes + 30 * SECOND);
    for (const its of [across, after, wrong]) await taking.takesBack(its);
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    for (const its of [before, across, after, wrong])
      expect(await placeOf(its)).toMatchObject({ state: "ended", ended_because: "payment_taken_back", paid_xof: 0 });
    expect(await says(planId)).toEqual(["successful", 1, 15_000]);
    expect(await says(other)).toEqual(["unsuccessful", 0, null]);
    const back = "payment_taken_back";
    expect(await rollOf(planId)).toEqual({ [awa().id]: back, [moussa().id]: null, [binta().id]: back });
  });

  it("after the decision changes neither who counted nor the price (T36)", async () => {
    const planId = await joining.plan(at, THREE);
    const [hers, , , closes] = await paidTwo(planId);
    until(closes);
    await close(planId);
    until(closes + 10 * MINUTE);
    await again();
    expect(await close(planId)).toBe("successful");
    await taking.takesBack(hers);
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    expect(await says(planId)).toEqual(["successful", 2, 12_000]);
    expect(await placeOf(hers)).toMatchObject({ state: "ended", ended_because: "payment_taken_back" });
    expect((await rollOf(planId))[hers.who.id]).toBeNull();
  });
});

describe("one decision (T24, T36, T55)", () => {
  const theRow = (planId: string) => (tx: { (strings: TemplateStringsArray, ...values: string[]): Promise<unknown> }) =>
    tx`SELECT 1 FROM app.campaign WHERE id = ${planId} FOR UPDATE`;
  const ends = (planId: string) => kit.sql<{ outcome: string; confirmed: number }[]>`
    SELECT outcome, confirmed FROM app.campaign_end WHERE campaign_id = ${planId}`;

  it("by the close or by its shop, whichever comes first, with its buyers", async () => {
    for (const first of ["close", "shop"] as const) {
      const planId = await joining.plan(at, THREE);
      const hers = await taking.joinsAndPays(planId, awa());
      until(await lastMinutes(planId));
      const [closing, shop] = [() => close(planId), () => taking.cancels(at, planId)];
      if (first === "close") {
        const [did, answer] = await counter.inTurn(theRow(planId), closing, shop);
        expect([did, answer.statusCode]).toEqual(["successful", 409]);
      } else {
        const [answer, did] = await counter.inTurn(theRow(planId), shop, closing);
        expect([made(answer)["state"], did]).toEqual(["cancelled", "ended"]);
      }
      expect(await ends(planId)).toEqual([{ outcome: first === "close" ? "successful" : "cancelled", confirmed: 1 }]);
      const because = (await placeOf(hers))["ended_because"];
      expect(because).toBe(first === "close" ? undefined : "plan_cancelled");
      kit.clock.advance(20 * MINUTE);
      await again();
    }
  }, 60_000);

  it("with the partner's word at the last instant: counted then, or given back", async () => {
    for (const first of ["word", "close"] as const) {
      const planId = await joining.plan(at, THREE);
      const closes = await lastMinutes(planId);
      await taking.joinsAndPays(planId, awa());
      until(closes - MINUTE);
      const his = await silent(planId, moussa());
      await paying.answers(his.paymentId, moussa());
      until(closes);
      expect(await close(planId)).toBe("checking");
      until(closes + 10 * MINUTE);
      // The worker has the partner's answer in hand, and waits for the plan with it.
      const lookup = paying.adapter.lookupCollection.bind(paying.adapter);
      const [asked, heardIt] = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()];
      partner.lookupCollection = async (reference) => {
        const heard = await lookup(reference);
        asked.resolve(undefined);
        await heardIt.promise;
        return heard;
      };
      const worked = paying.worked(his.paymentId);
      await asked.promise;
      const word = () => {
        heardIt.resolve(undefined);
        return worked;
      };
      const closing = () => close(planId);
      await (first === "word"
        ? counter.inTurn(theRow(planId), word, closing)
        : counter.inTurn(theRow(planId), closing, word));
      paying.reset();
      const counted = first === "word" ? 2 : 1;
      expect(await says(planId), first).toEqual(["successful", counted, counted === 2 ? 12_000 : 15_000]);
      await paying.heard();
      const [state, , owed] = await taking.booked(his);
      expect([state, owed], first).toEqual(first === "word" ? ["successful", []] : ["cancelled", ["3000 no_place"]]);
      kit.clock.advance(20 * MINUTE);
      await again();
    }
  }, 60_000);

  it("once, though two workers do it at the same moment", async () => {
    const planId = await joining.plan(at, THREE);
    await taking.joinsAndPays(planId, awa());
    until(await lastMinutes(planId));
    // The second takes it from the first, which waits for the plan with it in hand.
    const second = async () => {
      await kit.sql`
        UPDATE app.job SET state = 'queued', lease_until = NULL, claims = claims + 1
        WHERE kind = 'campaign.close' AND subject_id = ${planId}`;
      return close(planId);
    };
    const did = await counter.inTurn(theRow(planId), () => close(planId), second);
    expect(did).toEqual(["superseded", "ended"]);
    expect((await ends(planId)).length).toBe(1);
    const events = await kit.sql`
      SELECT event_type FROM app.outbox_event WHERE aggregate_id = ${planId} AND event_type = 'campaign.decided'`;
    expect(events.length).toBe(1);
  });
});
