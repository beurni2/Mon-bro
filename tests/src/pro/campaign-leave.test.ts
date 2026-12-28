// Leaving a Plan d'offre, and a plan its shop cancels while people are in it (cancelParticipation, cancelBranchCampaign and
// the worker's `campaign.place`; B20, M14; spec §11 to §13; F06; T3, T7, T24, T34 to T37, T39, T54, T55;
// docs/plans/stage-6-leave.md): over the routes, with the simulated partner and the worker. The place is free at once,
// everyone reads what comes back from the decision itself, and each franc paid goes back once, whatever the partner says
// and whenever. Who may ask is ../privacy/matrix.ts's.
import { randomUUID } from "node:crypto";
import type { PartnerAdapter } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, made, type Person, refusalOf } from "../counter/counter.ts";
import { call, Places, uid } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { ahead, Joining, place } from "./joining.ts";
import { Paying, tokenOf } from "./paying.ts";
import { answered, Planning, type Ready, said, SIMULATED } from "./planning.ts";
import { MINUTE, SECOND, type Taken, Taking } from "./taking.ts";

/** Two places: the price falls with the second buyer. */
const PAIR: Json = {
  places: 2,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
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
  if (person === undefined) throw new Error("campaign-leave: too few buyers");
  return person;
};
const [awa, moussa, binta] = [() => buyer(0), () => buyer(1), () => buyer(2)];

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
/** Twenty minutes later, three new buyers and the shop's owner, signed in again. */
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

const CONFLICT = [409, "STATE_CONFLICT"];
const page = async (planId: string) => answered(await planning.page(at, planId));
/** « Annuler le plan » (M14). */
const cancel = (planId: string, key?: string) => taking.cancels(at, planId, key);
const cancelled = async (planId: string): Promise<Json> => made(await cancel(planId));
const theRow = (planId: string) => (tx: { (strings: TemplateStringsArray, ...values: string[]): Promise<unknown> }) =>
  tx`SELECT 1 FROM app.campaign WHERE id = ${planId} FOR UPDATE`;
const until = (ms: number): void => {
  kit.clock.advance(ms - Number(kit.clock.peek().epochMicroseconds / 1000n));
};
/** What's due goes to the partner, which has the time to do it and to say so. */
async function settled(): Promise<void> {
  await paying.heard();
  kit.clock.advance(20 * SECOND);
  await paying.heard();
}
/** The worker leaves these places for an hour, so what else is due comes first. */
const placesLater = (planId: string) => kit.sql`
  UPDATE app.job SET run_at = run_at + interval '1 hour'
  WHERE kind = 'campaign.place' AND subject_id IN (SELECT id FROM app.participation WHERE campaign_id = ${planId})`;
/** And has them due now. */
const placesNow = (planId: string) => kit.sql`
  UPDATE app.job SET run_at = '2020-01-01T00:00:00Z', state = 'queued', lease_until = NULL
  WHERE kind = 'campaign.place' AND subject_id IN (SELECT id FROM app.participation WHERE campaign_id = ${planId})`;
/** What a place no longer says once it has ended. */
const GONE = ["held_until", "back_if_cancelled_xof"];
const says = (its: Json) => Object.keys(its).filter((field) => GONE.includes(field));

describe("leaving a plan (cancelParticipation; F06)", () => {
  it("frees the place and owes back all that was paid, at once and once", async () => {
    const planId = await joining.plan(at, PAIR);
    const [hers, his] = [await taking.joinsAndPays(planId, awa()), await taking.joinsAndPays(planId, moussa())];
    expect(await taking.numbers(at, planId)).toEqual([2, 0, 0, 12_000]);
    expect(await taking.placeOf(hers)).toMatchObject({ can_cancel: true, back_if_cancelled_xof: 3_000 });

    const key = randomUUID();
    const answer = await taking.leave(hers.placeId, awa(), key);
    const left = made(answer)["participation"] as Json;
    expect(left).toMatchObject({
      ...{ id: hers.placeId, state: "ended", ended_because: "buyer_cancelled", can_cancel: false },
      ...{ paid_xof: 3_000, refund_owed_xof: 3_000, refunded_xof: 0, refund_state: "due" },
    });
    expect(says(left)).toEqual([]);
    // The price goes back up for the other, and the place is anyone's.
    expect(await taking.numbers(at, planId)).toEqual([1, 0, 1, 15_000]);
    expect(await taking.placeOf(his)).toMatchObject({ state: "confirmed" });
    expect(await taking.booked(hers)).toEqual(["cancelled", "buyer_cancelled", ["3000 buyer_cancelled"]]);
    expect(await taking.events(hers)).toEqual(["participation.held", "participation.confirmed", "participation.ended"]);
    const [ended] = await kit.sql<{ request: string }[]>`
      SELECT correlation_id AS request FROM app.outbox_event
      WHERE aggregate_id = ${hers.placeId} AND event_type = 'participation.ended'`;
    expect(ended?.request).toBe(answer.headers["x-request-id"]);
    // The same press again answers the same; another finds the place ended (T54).
    expect([answer.statusCode, (await taking.leave(hers.placeId, awa(), key)).body]).toEqual([201, answer.body]);
    expect(said(await taking.leave(hers.placeId, awa()))).toEqual(CONFLICT);
    expect(await taking.booked(hers)).toEqual(["cancelled", "buyer_cancelled", ["3000 buyer_cancelled"]]);

    // The money leaves as any refund does, and the place says so (T34, T41).
    await settled();
    expect(await taking.placeOf(hers)).toMatchObject({
      ...{ state: "ended", ended_because: "buyer_cancelled", paid_xof: 3_000 },
      ...{ refund_owed_xof: 0, refunded_xof: 3_000, refund_state: "confirmed" },
    });
    // She may come back, with another quote and another payment (T32).
    const again = await taking.joinsAndPays(planId, awa());
    expect(again.placeId).not.toBe(hers.placeId);
    expect(await taking.numbers(at, planId)).toEqual([2, 0, 0, 12_000]);
  });

  it("while the partner is still asked: the page is no longer offered, and money that comes goes back whole (T35)", async () => {
    const planId = await joining.plan(at, PAIR);
    await taking.joinsAndPays(planId, moussa());
    const hers = await taking.takes(planId, awa());
    await paying.worked(hers.paymentId);
    const token = tokenOf((await paying.payment(hers.paymentId, awa()))["pay_url"]);
    expect(token).not.toBe("");
    const left = await taking.leaves(hers);
    expect(left).toMatchObject({
      ...{ state: "ended", ended_because: "buyer_cancelled", payment_state: "pending", can_cancel: false },
      ...{ paid_xof: 0, refund_owed_xof: 0, refunded_xof: 0 },
    });
    expect([...says(left), ...Object.keys(left).filter((field) => field === "refund_state")]).toEqual([]);
    expect(await paying.payment(hers.paymentId, awa())).not.toHaveProperty("pay_url");
    // Others may have it at once; she can't start a second payment while the first isn't settled.
    expect(said(await joining.quote(planId, awa()))).toEqual(CONFLICT);
    await taking.joinsAndPays(planId, binta());
    expect(await taking.numbers(at, planId)).toEqual([2, 0, 0, 12_000]);

    // She pays all the same, on the page she had kept.
    expect((await theirs.decide(token, "paid"))?.state).toBe("paid");
    await settled();
    expect(await taking.numbers(at, planId)).toEqual([2, 0, 0, 12_000]);
    expect(await taking.booked(hers)).toEqual(["cancelled", "buyer_cancelled", ["3000 no_place"]]);
    await settled();
    expect(await taking.placeOf(hers)).toMatchObject({
      ...{ state: "ended", ended_because: "buyer_cancelled", paid_xof: 0, refund_owed_xof: 0, refunded_xof: 3_000 },
    });
    expect(await taking.events(hers)).toEqual(["participation.held", "participation.ended"]);
  });

  it("before the partner was asked: nobody is asked to pay any more, and nothing was taken", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.takes(planId, awa());
    await taking.leaves(hers);
    await settled();
    expect(await paying.payment(hers.paymentId, awa())).toMatchObject({ state: "failed" });
    const [asked] = await kit.sql`SELECT sent_at, state FROM app.payment WHERE id = ${hers.paymentId}`;
    expect(asked).toEqual({ sent_at: null, state: "failed" });
    await joining.quoted(planId, awa());
  });

  it("until the hour the plan gave for it, and not from it on (T1, T3)", async () => {
    const [soon, close] = [
      await joining.plan(at, { ...ahead(planning, 4), cancel_before: planning.now(8 * MINUTE) }),
      await joining.plan(at, PAIR),
    ];
    const cutoff = Date.parse(String((await page(soon))["cancel_before"]));
    const [hers, his] = [await taking.joinsAndPays(soon, awa()), await taking.joinsAndPays(soon, moussa())];
    until(cutoff - 1);
    expect(await taking.placeOf(hers)).toMatchObject({ can_cancel: true });
    expect(await taking.leaves(hers)).toMatchObject({ state: "ended" });
    until(cutoff);
    const kept = await taking.placeOf(his);
    expect([kept["state"], kept["can_cancel"], says(kept)]).toEqual(["confirmed", false, []]);
    expect(said(await taking.leave(his.placeId, moussa()))).toEqual(CONFLICT);
    expect(await taking.booked(his)).toEqual(["open", null, []]);

    // Without one, until the close.
    const [last, late] = [await taking.joinsAndPays(close, awa()), await taking.joinsAndPays(close, moussa())];
    const closes = Date.parse(String((await page(close))["closes_at"]));
    until(closes - 10 * MINUTE);
    const [first, second] = [await counter.again(awa()), await counter.again(moussa())];
    until(closes - 1);
    expect((await taking.leave(last.placeId, first)).statusCode).toBe(201);
    until(closes);
    expect(said(await taking.leave(late.placeId, second))).toEqual(CONFLICT);
  });

  it("is its buyer's alone: another's place answers as one that isn't there (T7)", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.takes(planId, awa());
    const missing = refusalOf(await taking.leave(uid("par"), moussa()));
    expect(said(await taking.leave(uid("par"), moussa()))).toEqual([404, "NOT_FOUND"]);
    const [used, his] = [randomUUID(), await taking.takes(planId, moussa())];
    made(await taking.leave(his.placeId, moussa(), used));
    for (const key of [randomUUID(), used, null])
      expect(refusalOf(await taking.leave(hers.placeId, moussa(), key))).toBe(missing);
    expect(refusalOf(await taking.leave(hers.placeId, at.owner))).toBe(missing);
    expect(said(await taking.leave(hers.placeId, undefined))).toEqual([401, "UNAUTHENTICATED"]);
    expect(said(await taking.leave(hers.placeId, awa(), null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    expect(await taking.placeOf(hers)).toMatchObject({ state: "paying", can_cancel: true });
  });

  it("and the partner's word at once: the place ends either way, and all she paid goes back once (T24, T35)", async () => {
    for (const [first, owed] of [
      ["word", "3000 buyer_cancelled"],
      ["leaving", "3000 no_place"],
    ] as const) {
      const planId = await joining.plan(at, PAIR);
      const hers = await taking.takes(planId, awa());
      await paying.answers(hers.paymentId, awa());
      kit.clock.advance(20 * SECOND);
      // Its message is what the worker hears of it first.
      await kit.sql`
        UPDATE app.job SET run_at = run_at + interval '1 hour'
        WHERE kind = 'payment.follow' AND subject_id = ${hers.paymentId} AND state = 'queued'`;
      const [word, leaving] = [() => paying.heard(), () => taking.leave(hers.placeId, awa())];
      await (first === "word"
        ? counter.inTurn(theRow(planId), word, leaving)
        : counter.inTurn(theRow(planId), leaving, word));
      expect(await taking.booked(hers), first).toEqual(["cancelled", "buyer_cancelled", [owed]]);
      await settled();
      await settled();
      expect(await taking.placeOf(hers), first).toMatchObject({ refund_owed_xof: 0, refunded_xof: 3_000 });
      expect(await taking.numbers(at, planId), first).toEqual([0, 0, 2, 15_000]);
    }
  }, 60_000);

  it("and « Payer » for the last place at once: it's free for whoever comes after (F02; T24)", async () => {
    const planId = await joining.plan(at, PAIR);
    await taking.joinsAndPays(planId, moussa());
    const hers = await taking.joinsAndPays(planId, awa());
    // Quoted by a plan with room, then full.
    const plan = await page(planId);
    expect(plan["free"]).toBe(0);
    expect(said(await joining.quote(planId, binta()))).toEqual([409, "CAMPAIGN_FULL"]);
    await taking.leaves(hers);
    const fourth = await counter.shopper([planning.zone]);
    const [quote, another] = [await joining.quoted(planId, binta()), await joining.quoted(planId, fourth)];
    const his = await taking.takes(planId, awa());
    const [left, taken] = await counter.inTurn(
      theRow(planId),
      () => taking.leave(his.placeId, awa()),
      () => joining.pay(planId, binta(), joining.accepts(quote)),
    );
    expect([left.statusCode, taken.statusCode]).toEqual([201, 202]);
    expect(await taking.numbers(at, planId)).toEqual([1, 1, 0, 15_000]);

    // « Payer » first: the place is still the other's, and free a moment later.
    const [full, gone] = await counter.inTurn(
      theRow(planId),
      () => joining.pay(planId, fourth, joining.accepts(another)),
      () => taking.leave(idOf(place(taken.json<Json>())), binta()),
    );
    expect([said(full), gone.statusCode]).toEqual([[409, "CAMPAIGN_FULL"], 201]);
    expect(await taking.numbers(at, planId)).toEqual([1, 0, 1, 15_000]);
  });

  it("once the five minutes are over and the partner still hasn't said (T35)", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.takes(planId, awa());
    await plays.play("collection", hers.reference, "no_message");
    await paying.answers(hers.paymentId, awa());
    kit.clock.advance(6 * MINUTE);
    expect(await taking.placeOf(hers)).toMatchObject({ state: "checking", can_cancel: true });
    expect(await taking.leaves(hers)).toMatchObject({ ended_because: "buyer_cancelled", refund_owed_xof: 0 });
    await paying.worked(hers.paymentId);
    expect(await taking.booked(hers)).toEqual(["cancelled", "buyer_cancelled", ["3000 no_place"]]);
    expect(await taking.placeOf(hers)).toMatchObject({ ended_because: "buyer_cancelled", refund_owed_xof: 3_000 });
  });

  it("leaves a plan that everyone left to end at its close, for nobody (T36)", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.joinsAndPays(planId, awa());
    await taking.leaves(hers);
    until(Date.parse(String((await page(planId))["closes_at"])));
    at = { ...at, owner: await counter.again(at.owner) };
    await paying.heard();
    expect(await page(planId)).toMatchObject({ state: "unsuccessful", confirmed: 0, being_paid: 0 });
    const again = { ...hers, who: await counter.again(awa()) };
    expect(await taking.placeOf(again)).toMatchObject({ ended_because: "buyer_cancelled" });
  });

  it("and its shop's cancellation at once: one of the two ends it (T24, T36)", async () => {
    const [one, two] = [await joining.plan(at, PAIR), await joining.plan(at, PAIR)];
    const [hers, his] = [await taking.joinsAndPays(one, awa()), await taking.joinsAndPays(two, awa())];
    const [gone, ended] = await counter.inTurn(
      theRow(one),
      () => taking.leave(hers.placeId, awa()),
      () => cancel(one),
    );
    expect([gone.statusCode, made(ended)["confirmed"], made(ended)["back_xof"]]).toEqual([201, 0, 0]);
    expect(await taking.placeOf(hers)).toMatchObject({ ended_because: "buyer_cancelled", refund_owed_xof: 3_000 });
    const [stopped, late] = await counter.inTurn(
      theRow(two),
      () => cancel(two),
      () => taking.leave(his.placeId, awa()),
    );
    expect([made(stopped)["confirmed"], said(late)]).toEqual([1, CONFLICT]);
    expect(await taking.placeOf(his)).toMatchObject({ ended_because: "plan_cancelled", refund_owed_xof: 3_000 });
  });
});

describe("a plan its shop cancels with buyers in it (cancelBranchCampaign; M14; spec §12)", () => {
  /** One who paid, one who's paying, and one whose five minutes are over: she paid too, and it takes the partner an hour. */
  async function threeIn(planId: string): Promise<[Taken, Taken, Taken]> {
    const lapsed = await taking.takes(planId, binta());
    await plays.play("collection", lapsed.reference, "late_success");
    await paying.answers(lapsed.paymentId, binta());
    kit.clock.advance(6 * MINUTE);
    const paid = await taking.joinsAndPays(planId, awa());
    const held = await taking.takes(planId, moussa());
    await paying.worked(held.paymentId);
    return [paid, held, lapsed];
  }

  it("ends for all of them at once, says what comes back, and owes each franc once", async () => {
    const planId = await joining.plan(at);
    const [paid, held, lapsed] = await threeIn(planId);
    expect(await page(planId)).toMatchObject({
      ...{ state: "open", confirmed: 1, being_paid: 1, free: 28 },
      if_cancelled: { buyers: 1, back_xof: 3_000 },
    });
    const key = randomUUID();
    const answer = await cancel(planId, key);
    const ended = { state: "cancelled", confirmed: 1, being_paid: 0, free: 0, back_xof: 3_000 };
    expect(made(answer)).toMatchObject(ended);
    expect((await cancel(planId, key)).body).toBe(answer.body);
    expect(said(await cancel(planId))).toEqual(CONFLICT);

    // Before the worker has done anything, each reads it from the decision (T34: « à venir », never « remboursé »).
    const none = { paid_xof: 0, refund_owed_xof: 0, refunded_xof: 0 };
    const over = { state: "ended", ended_because: "plan_cancelled", can_cancel: false };
    const owed = { ...over, paid_xof: 3_000, refund_owed_xof: 3_000, refunded_xof: 0, refund_state: "due" };
    const theirsNow = async () => [
      await taking.placeOf(paid),
      await taking.placeOf(held),
      await taking.placeOf(lapsed),
    ];
    const before = await theirsNow();
    expect(before).toMatchObject([owed, { ...over, ...none }, { ...over, ...none }]);
    expect(before.flatMap(says)).toEqual([]);
    expect(before.slice(1).filter((its) => "refund_state" in its)).toEqual([]);
    expect(await taking.booked(paid)).toEqual(["open", null, []]);
    for (const { paymentId, who } of [held, lapsed]) {
      const payment = await paying.payment(paymentId, who);
      expect([payment["state"], "pay_url" in payment]).toEqual(["pending", false]);
      expect(answered(await joining.running(who))["items"]).toEqual([]);
      expect(said(await joining.quote(planId, who))).toEqual(CONFLICT);
      expect(said(await taking.leave(paymentId, who))).toEqual([404, "NOT_FOUND"]);
    }
    expect(said(await taking.leave(paid.placeId, awa()))).toEqual(CONFLICT);

    // Then each place ends with its order, and its units are back once.
    await placesNow(planId);
    await paying.heard();
    expect([await taking.booked(paid), await taking.booked(held), await taking.booked(lapsed)]).toEqual([
      ["cancelled", "seller_cancelled", ["3000 seller_cancelled"]],
      ["cancelled", "seller_cancelled", []],
      ["cancelled", "seller_cancelled", []],
    ]);
    kit.clock.advance(20 * SECOND);
    await paying.heard();
    expect(await theirsNow()).toMatchObject([
      { ...over, paid_xof: 3_000, refund_owed_xof: 0, refunded_xof: 3_000, refund_state: "confirmed" },
      { ...over, ...none },
      { ...over, ...none },
    ]);
    const moves = await kit.sql`
      SELECT reason, free_delta, pooled_delta FROM app.stock_move WHERE campaign_id = ${planId} ORDER BY recorded_at, id`;
    expect(moves).toEqual([
      { reason: "pool", free_delta: -30, pooled_delta: 30 },
      { reason: "unpool", free_delta: 30, pooled_delta: -30 },
    ]);
    // What the plan says of its end never moves again (T36).
    expect(await page(planId)).toMatchObject(ended);
    expect(answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined))).toMatchObject({
      ...{ state: "cancelled", confirmed: 1 },
    });
    for (const its of [paid, held, lapsed]) expect((await taking.events(its)).at(-1)).toBe("participation.ended");
  });

  it("gives back money that comes after, before or after the worker ended the place (T35, F05)", async () => {
    for (const late of [false, true]) {
      const planId = await joining.plan(at);
      const [, held, lapsed] = await threeIn(planId);
      const open = tokenOf((await paying.payment(held.paymentId, held.who))["pay_url"]);
      await cancelled(planId);
      if (late) await paying.heard();
      else await placesLater(planId);
      expect((await theirs.decide(open, "paid"))?.state).toBe("paid");
      await settled();
      const came = ["cancelled", "seller_cancelled", ["3000 no_place"]];
      expect(await taking.booked(held), String(late)).toEqual(came);
      expect(await taking.placeOf(held)).toMatchObject({ ended_because: "plan_cancelled", paid_xof: 0 });
      // Hers comes an hour later, as the partner said nothing until then.
      kit.clock.advance(55 * MINUTE);
      const [first, second] = [await counter.again(held.who), await counter.again(lapsed.who)];
      buyers = [await counter.again(awa()), first, second];
      at = { ...at, owner: await counter.again(at.owner) };
      expect(await taking.placeOf({ ...lapsed, who: second })).toMatchObject({
        payment_state: "to_verify",
        paid_xof: 0,
      });
      kit.clock.advance(5 * MINUTE);
      await paying.heard();
      expect(await taking.booked(lapsed), String(late)).toEqual(came);
      await placesNow(planId);
      await settled();
      await settled();
      for (const its of [
        { ...held, who: first },
        { ...lapsed, who: second },
      ]) {
        const back = { paid_xof: 0, refund_owed_xof: 0, refunded_xof: 3_000 };
        expect(await taking.placeOf(its), String(late)).toMatchObject({ ended_because: "plan_cancelled", ...back });
        expect((await taking.events(its)).filter((type) => type === "participation.ended").length).toBe(1);
      }
      expect(await page(planId)).toMatchObject({ confirmed: 1, back_xof: 3_000 });
    }
  }, 60_000);

  it("asks nobody to pay for it any more, though the worker hasn't ended their place yet (T35)", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.takes(planId, awa());
    await cancelled(planId);
    await placesLater(planId);
    await paying.heard();
    const [asked] = await kit.sql`SELECT sent_at, state FROM app.payment WHERE id = ${hers.paymentId}`;
    expect(asked).toEqual({ sent_at: null, state: "failed" });
    expect(await taking.placeOf(hers)).toMatchObject({ ended_because: "plan_cancelled", payment_state: "failed" });
    expect(await taking.booked(hers)).toEqual(["cancelled", "seller_cancelled", []]);
  });

  it("and the partner's word at once: counted then and given back, or given back uncounted (T24, T36)", async () => {
    for (const [first, counted, owed] of [
      ["word", 1, "3000 seller_cancelled"],
      ["shop", 0, "3000 no_place"],
    ] as const) {
      const planId = await joining.plan(at, PAIR);
      const hers = await taking.takes(planId, awa());
      await paying.answers(hers.paymentId, awa());
      kit.clock.advance(20 * SECOND);
      await kit.sql`
        UPDATE app.job SET run_at = run_at + interval '1 hour'
        WHERE kind = 'payment.follow' AND subject_id = ${hers.paymentId} AND state = 'queued'`;
      const [word, shop] = [() => paying.heard(), () => cancel(planId)];
      const answer =
        first === "word"
          ? (await counter.inTurn(theRow(planId), word, shop))[1]
          : (await counter.inTurn(theRow(planId), shop, word))[0];
      expect(made(answer), first).toMatchObject({ confirmed: counted, back_xof: counted * 3_000 });
      await settled();
      expect(await taking.booked(hers), first).toEqual(["cancelled", "seller_cancelled", [owed]]);
      await settled();
      expect(await taking.placeOf(hers), first).toMatchObject({
        ...{ ended_because: "plan_cancelled", paid_xof: counted * 3_000, refund_owed_xof: 0, refunded_xof: 3_000 },
      });
      expect(await page(planId), first).toMatchObject({ confirmed: counted, back_xof: counted * 3_000 });
    }
  }, 60_000);

  it("owes nothing of what the partner takes back meanwhile, and still says why the place ended (T39; F10)", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.joinsAndPays(planId, awa());
    await cancelled(planId);
    await placesLater(planId);
    expect(await taking.placeOf(hers)).toMatchObject({ refund_owed_xof: 3_000 });
    const [movement] = await kit.sql<{ theirs: string }[]>`
      SELECT provider_reference AS theirs FROM app.simulated_movement WHERE reference = ${hers.reference}`;
    await plays.takeBack(movement?.theirs ?? "");
    await settled();
    expect(await taking.booked(hers)).toEqual(["cancelled", "payment_taken_back", []]);
    expect(await taking.placeOf(hers)).toMatchObject({
      ...{ state: "ended", ended_because: "plan_cancelled", payment_state: "reversed" },
      ...{ paid_xof: 0, refund_owed_xof: 0, refunded_xof: 0 },
    });
    // The worker finds the place ended.
    await placesNow(planId);
    await settled();
    expect((await taking.events(hers)).filter((type) => type === "participation.ended").length).toBe(1);
  });

  it("once it has closed too, and whoever was still being paid for then (T3, T36)", async () => {
    const planId = await joining.plan(at, PAIR);
    const closes = Date.parse(String((await page(planId))["closes_at"]));
    until(closes - 10 * MINUTE);
    const [first, second] = [await counter.again(awa()), await counter.again(moussa())];
    at = { ...at, owner: await counter.again(at.owner) };
    const paid = await taking.joinsAndPays(planId, first);
    until(closes - MINUTE);
    const held = await taking.takes(planId, second);
    await paying.answers(held.paymentId, second);
    until(closes);
    expect(await page(planId)).toMatchObject({ state: "verifying", confirmed: 1, being_paid: 1 });
    expect(await cancelled(planId)).toMatchObject({ state: "cancelled", confirmed: 1, being_paid: 0, back_xof: 3_000 });
    await settled();
    await settled();
    for (const its of [paid, held])
      expect(await taking.placeOf(its)).toMatchObject({ ended_because: "plan_cancelled", refunded_xof: 3_000 });
  });

  it("ends one place at a time: a stop between two loses nothing, and two workers do each once (T55)", async () => {
    const stopped = await joining.plan(at, PAIR);
    const [hers, his] = [await taking.joinsAndPays(stopped, awa()), await taking.joinsAndPays(stopped, moussa())];
    await cancelled(stopped);
    await placesLater(stopped);
    await kit.sql`
      UPDATE app.job SET run_at = '2020-01-01T00:00:00Z' WHERE kind = 'campaign.place' AND subject_id = ${hers.placeId}`;
    await paying.heard();
    const back = ["cancelled", "seller_cancelled", ["3000 seller_cancelled"]];
    expect([await taking.booked(hers), await taking.booked(his)]).toEqual([back, ["open", null, []]]);
    for (const its of [hers, his])
      expect(await taking.placeOf(its)).toMatchObject({ ended_because: "plan_cancelled", paid_xof: 3_000 });
    await placesNow(stopped);
    await paying.heard();
    expect(await taking.booked(his)).toEqual(back);

    const planId = await joining.plan(at, PAIR);
    const both = [await taking.joinsAndPays(planId, awa()), await taking.joinsAndPays(planId, moussa())];
    await cancelled(planId);
    await placesNow(planId);
    await Promise.all([paying.heard(), paying.heard()]);
    await settled();
    for (const its of both) {
      expect(await taking.booked(its)).toEqual(back);
      expect((await taking.events(its)).filter((type) => type === "participation.ended").length).toBe(1);
      expect(await taking.placeOf(its)).toMatchObject({ refund_owed_xof: 0, refunded_xof: 3_000 });
    }
  });

  it("and the partner taking it back as the worker ends the place: owed once at most, and one reason (T24, T39)", async () => {
    for (const first of ["worker", "partner"] as const) {
      const planId = await joining.plan(at, PAIR);
      const hers = await taking.joinsAndPays(planId, awa());
      await cancelled(planId);
      await placesLater(planId);
      const [movement] = await kit.sql<{ theirs: string }[]>`
        SELECT provider_reference AS theirs FROM app.simulated_movement WHERE reference = ${hers.reference}`;
      await plays.takeBack(movement?.theirs ?? "");
      // One turn for its place, and one for what the partner says, each on its own connection.
      const placeTurn = async () => {
        await placesNow(planId);
        return paying.heard();
      };
      const moves = first === "worker" ? [placeTurn, () => paying.heard()] : [() => paying.heard(), placeTurn];
      await Promise.all(moves.map((move) => move()));
      await settled();
      const [state, , owed] = await taking.booked(hers);
      expect([state, (owed as string[]).length <= 1], first).toEqual(["cancelled", true]);
      const now = await taking.placeOf(hers);
      expect(now, first).toMatchObject({ ended_because: "plan_cancelled", refund_owed_xof: 0 });
      expect((await taking.events(hers)).filter((type) => type === "participation.ended").length).toBe(1);
    }
  }, 60_000);

  it("never says what comes back twice, though the worker ends the place while its buyer reads it (T34, T38)", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.joinsAndPays(planId, awa());
    await cancelled(planId);
    await placesLater(planId);
    let reading: ReturnType<typeof taking.placeOf> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      // Only the second of its two reads looks here: its place is read, its money isn't yet.
      await tx`LOCK TABLE app.support_case IN ACCESS EXCLUSIVE MODE`;
      reading = taking.placeOf(hers);
      await counter.waitingOn([me?.pid ?? 0], 1);
      await placesNow(planId);
      await paying.heard();
    });
    expect(await taking.booked(hers)).toEqual(["cancelled", "seller_cancelled", ["3000 seller_cancelled"]]);
    expect(await reading).toMatchObject({ ended_because: "plan_cancelled", refund_owed_xof: 3_000 });
  });

  it("is ended for each buyer once, though its job runs again (T55)", async () => {
    const planId = await joining.plan(at, PAIR);
    const hers = await taking.joinsAndPays(planId, awa());
    await cancelled(planId);
    await paying.heard();
    const [job] = await kit.sql<{ state: string; jobs: number }[]>`
      SELECT max(state) AS state, count(*)::int AS jobs FROM app.job
      WHERE kind = 'campaign.place' AND subject_id = ${hers.placeId}`;
    expect(job).toEqual({ state: "done", jobs: 1 });
    await placesNow(planId);
    await settled();
    await settled();
    expect(await taking.booked(hers)).toEqual(["cancelled", "seller_cancelled", ["3000 seller_cancelled"]]);
    expect(await taking.placeOf(hers)).toMatchObject({ refund_owed_xof: 0, refunded_xof: 3_000 });
  });

  it("gives back the whole price when that's what they paid (T32, T39)", async () => {
    const planId = await joining.plan(at, { ...PAIR, upfront: "full", deposit_xof: undefined });
    const hers = await taking.joinsAndPays(planId, awa());
    expect(await cancelled(planId)).toMatchObject({ confirmed: 1, back_xof: 15_000 });
    expect(await taking.placeOf(hers)).toMatchObject({ paid_xof: 15_000, refund_owed_xof: 15_000 });
    await settled();
    await settled();
    expect(await taking.placeOf(hers)).toMatchObject({ refund_owed_xof: 0, refunded_xof: 15_000 });
  });
});
