// What each buyer collects from a Plan d'offre that succeeded (spec §13, §14; ADR-078; B23, B24, M12, M16; T7, T9, T22, T36,
// T39, T43; docs/plans/stage-6-purchase.md): a reservation and a purchase among their others and on the shop's boards, at
// the final price, beside what was paid online. Over the routes, once the plan has closed with the worker's own jobs.
// The money beside is ./campaign-money.test.ts's; what the database refuses, ../db/plan-purchases.test.ts's.
import { randomUUID } from "node:crypto";
import { finishPlace, type PartnerAdapter } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, type Person, type Who } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining, place } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { patchBranch } from "./shops.ts";
import { MINUTE, type Taken, Taking } from "./taking.ts";

/** Three places: 15 000 alone, 12 000 at two, 10 000 at three. */
const THREE: Json = {
  places: 3,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
    { from: 3, unit_xof: 10_000 },
  ],
};
const FULL: Json = { ...THREE, upfront: "full", deposit_xof: undefined };
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let awa: Person;
let moussa: Person;
const fan = () => idOf(planning.fan);

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  awa = await counter.shopper([planning.zone]);
  moussa = await counter.shopper([planning.zone]);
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

const reads = async (path: string, who: Who): Promise<Json> => answered(await call(kit, "GET", path, who?.access));
const listed = async (path: string, who: Who) => (await reads(path, who))["items"] as Json[];
const until = (time: unknown): void => {
  kit.clock.advance(Date.parse(String(time)) - Number(kit.clock.peek().epochMicroseconds / 1000n));
};
/** Everyone signs in again: a session lasts a quarter of an hour. */
async function again(): Promise<void> {
  awa = await counter.again(awa);
  moussa = await counter.again(moussa);
  at = { ...at, owner: await counter.again(at.owner) };
}
/** What the worker makes for each buyer who counted, in the order of their places: their reservations' ids. */
async function gives(planId: string): Promise<string[]> {
  const counted = await kit.sql<{ id: string }[]>`
    SELECT p.id FROM app.campaign_roll w JOIN app.participation p ON p.id = w.participation_id
    WHERE w.campaign_id = ${planId} AND w.counted AND p.ended_at IS NULL ORDER BY p.taken_at`;
  const made: string[] = [];
  for (const { id } of counted) {
    expect(await paying.works("campaign.place", id)).toBe("sold");
    const [its] = await kit.sql<{ id: string }[]>`SELECT id FROM app.reservation WHERE participation_id = ${id}`;
    made.push(its?.id ?? "");
  }
  return made;
}
/** The plan's close, and what the worker does then: its price, and the units nobody will collect. */
async function closes(planId: string): Promise<void> {
  until((await reads(`/v1/campaigns/${planId}`, undefined))["closes_at"]);
  await again();
  expect(await paying.works("campaign.close", planId)).toBe("successful");
  expect(await paying.works("campaign.units", planId)).toBe("returned");
}
/** A plan Awa and Moussa paid for, closed at 12 000 with the both of them, everyone just signed in again. */
async function closed(terms: Json = THREE) {
  const planId = await joining.plan(at, terms);
  const hers = await taking.joinsAndPays(planId, awa);
  const his = await taking.joinsAndPays(planId, moussa);
  await closes(planId);
  return { planId, hers, his };
}
/** The same, with the purchases made: Awa's reservation and her purchase. */
async function bought(terms: Json = THREE) {
  const its = await closed(terms);
  const [reservationId = ""] = await gives(its.planId);
  const purchaseId = String((await reads(`/v1/reservations/${reservationId}`, awa))["purchase_id"]);
  return { ...its, reservationId, purchaseId };
}
const line = async () => {
  const [row] = await kit.sql<{ on_hand: number; free: number; reserved: number; pooled: number }[]>`
    SELECT on_hand, free, reserved, pooled FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${fan()} AND condition = 'new'`;
  return row === undefined ? [] : [row.on_hand, row.free, row.reserved, row.pooled];
};
const refusal = (answer: LightMyRequestResponse) => {
  const { code, param } = answer.json<Json>();
  return [answer.statusCode, code, ...(param === undefined ? [] : [param])];
};

describe("what a plan's buyer collects (B23, B24; T36, T39)", () => {
  it("is led to from their place in the plan and from its payment, once it's made (B21, B28; T9)", async () => {
    const { planId, hers } = await closed();
    const links = async () => {
      const its = await taking.placeOf({ ...hers, who: awa });
      const payment = await reads(`/v1/payment-attempts/${hers.paymentId}`, awa);
      return [its["state"], its["reservation_id"], its["purchase_id"], payment["purchase_id"]];
    };
    expect(await links()).toEqual(["counted", undefined, undefined, undefined]);
    const [reservationId = ""] = await gives(planId);
    const { purchase_id: purchaseId } = await reads(`/v1/reservations/${reservationId}`, awa);
    expect(await links()).toEqual(["counted", reservationId, purchaseId, purchaseId]);
    // Someone who had no place there reads the plan, and nothing of theirs.
    const other = await counter.shopper([planning.zone]);
    expect(await joining.mine(planId, other)).not.toHaveProperty("participation");
  });

  it("is collected where the shop had said when each of them joined (FQ176; T31, T72)", async () => {
    const moves = async (address: string) => {
      expect((await patchBranch(kit, at.owner.access, at.branchId, { address })).statusCode).toBe(200);
    };
    const planId = await joining.plan(at, THREE);
    const { place: published } = (await reads(`/v1/campaigns/${planId}`, undefined))["pickup"] as { place: Json };
    const first = published["address"];
    await taking.joinsAndPays(planId, awa);
    await moves("Avenue de la Liberté");
    const said = await call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${planId}/address`, at.owner.access, {
      ...{ payload: { address: "Avenue de la Liberté" }, headers: keyed(randomUUID()) },
    });
    expect(said.statusCode).toBe(201);
    kit.clock.advance(1_000);
    await taking.joinsAndPays(planId, moussa);
    await closes(planId);
    const made = await gives(planId);
    const collect = async (index: number, who: Who) => {
      const { pickup } = await reads(`/v1/reservations/${made[index] ?? ""}`, who);
      const { address, moved_to } = pickup as Json;
      return [address, (moved_to as Json | undefined)?.["address"]];
    };
    expect([await collect(0, awa), await collect(1, moussa)]).toEqual([
      [first, "Avenue de la Liberté"],
      ["Avenue de la Liberté", undefined],
    ]);
    await moves(String(first));
    expect([await collect(0, awa), await collect(1, moussa)]).toEqual([
      [first, undefined],
      ["Avenue de la Liberté", first],
    ]);
  });

  it("is among their reservations at the final price, with what they paid online and what's left to pay", async () => {
    const before = await line();
    const { planId, hers, reservationId, purchaseId } = await bought();
    const campaign = { campaign_id: planId, final_xof: 12_000, paid_online_xof: 3_000, simulated: true, late: false };
    const [plan] = await kit.sql<
      { until: Date }[]
    >`SELECT pickup_until AS until FROM app.campaign WHERE id = ${planId}`;
    const lastDay = plan?.until.getTime();
    const one = await reads(`/v1/reservations/${reservationId}`, awa);
    expect(one).toMatchObject({
      ...{ state: "reserved", quantity: 1, unit_price_xof: 12_000, total_xof: 12_000, on_hold: false },
      ...{ purchase_id: purchaseId, payment_id: hers.paymentId },
      campaign,
    });
    expect(Object.keys(one).filter((field) => field.startsWith("offer") || field.startsWith("intent"))).toEqual([]);
    const purchase = await reads(`/v1/purchases/${purchaseId}`, awa);
    expect(purchase).toMatchObject({ state: "ready", amount_due_xof: 9_000, payment_id: hers.paymentId, campaign });
    expect([one["deadline"], purchase["deadline"]].map((end) => Date.parse(String(end)))).toEqual([lastDay, lastDay]);
    const [mine] = await listed("/v1/me/reservations", awa);
    expect(mine).toMatchObject({ id: reservationId, state: "reserved", campaign });
    expect(mine).not.toHaveProperty("payment_id");
    const [theirs] = await listed("/v1/me/purchases", awa);
    expect(theirs).toMatchObject({ id: purchaseId, state: "ready", campaign });
    // Moussa has his own, and neither reads the other's (T7).
    expect(
      (await listed("/v1/me/reservations", moussa)).map(({ campaign: its }) => (its as Json)["campaign_id"]),
    ).toEqual([planId]);
    for (const path of [`/v1/reservations/${reservationId}`, `/v1/purchases/${purchaseId}`]) {
      const refused = await call(kit, "GET", path, moussa.access);
      expect(refusal(refused)).toEqual([404, "NOT_FOUND"]);
    }
    // Two units held for the two of them, of the three set aside: the third is back.
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = before;
    expect(await line()).toEqual([onHand, free - 2, reserved + 2, pooled]);
  });

  it("leaves nothing to pay when all was paid online, and never says that more was (T39)", async () => {
    const { reservationId, purchaseId } = await bought(FULL);
    expect(await reads(`/v1/purchases/${purchaseId}`, awa)).toMatchObject({
      amount_due_xof: 0,
      campaign: { final_xof: 12_000, paid_online_xof: 12_000 },
    });
    expect((await reads(`/v1/reservations/${reservationId}`, awa))["campaign"]).toMatchObject({
      paid_online_xof: 12_000,
    });
  });

  it("is one, with the payment that was asked for, when the partner took their money twice (T35)", async () => {
    const planId = await joining.plan(at, THREE);
    const its = await taking.takes(planId, awa);
    await paying.plays.play("collection", its.reference, "debited_twice");
    await taking.pays(its);
    kit.clock.advance(3 * MINUTE);
    await paying.heard();
    const [debits] = await kit.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM app.payment p JOIN app.participation r ON r.order_id = p.order_id
      WHERE r.id = ${its.placeId}`;
    expect(debits?.count).toBe(2);
    await closes(planId);
    const [reservationId] = await gives(planId);
    const mine = await listed("/v1/me/reservations", awa);
    expect(mine.map(({ id }) => id)).toEqual([reservationId]);
    expect(await reads(`/v1/reservations/${reservationId ?? ""}`, awa)).toMatchObject({ payment_id: its.paymentId });
    expect(await listed(`/v1/branches/${at.branchId}/purchases?campaign_id=${planId}`, at.owner)).toHaveLength(1);
  });

  it("still waits for them past its last day, its code too, and frees no unit (T43; FQ135)", async () => {
    const { planId, reservationId, purchaseId } = await bought();
    const held = await line();
    const { deadline } = await reads(`/v1/reservations/${reservationId}`, awa);
    until(deadline);
    kit.clock.advance(-1);
    await again();
    const late = async () =>
      [
        ...(await Promise.all([
          reads(`/v1/reservations/${reservationId}`, awa),
          reads(`/v1/purchases/${purchaseId}`, awa),
          reads(`/v1/branches/${at.branchId}/purchases/${purchaseId}`, at.owner),
        ])),
        ...(await listed("/v1/me/reservations", awa)),
        ...(await listed(`/v1/branches/${at.branchId}/purchases?campaign_id=${planId}`, at.owner)),
      ].map((its) => [its["state"], (its["campaign"] as Json)["late"]]);
    const says = (it: boolean) => [
      ["reserved", it],
      ["ready", it],
      ["ready", it],
      ["reserved", it],
      ["ready", it],
      ["ready", it],
    ];
    expect(await late()).toEqual(says(false));
    kit.clock.advance(1);
    expect(await late()).toEqual(says(true));
    expect(await counter.codeOf(awa, { id: reservationId })).toMatch(/^\d{6}$/u);
    // Someone else's purchase at the line looks for what has lapsed there, and finds none of it.
    await counter.recorded(at, { reason: "received", variant_id: fan(), quantity: 1 });
    const [onHand = 0, free = 0, reserved, pooled] = held;
    expect(await line()).toEqual([onHand + 1, free + 1, reserved, pooled]);
  });

  it("can't be cancelled, and its case is its payment's", async () => {
    const { reservationId, purchaseId } = await bought();
    const cancelled = await call(kit, "POST", `/v1/reservations/${reservationId}/cancellation`, awa.access, {
      payload: {},
      headers: { ...keyed(randomUUID()), "if-match": '"1"' },
    });
    expect(refusal(cancelled)).toEqual([409, "STATE_CONFLICT"]);
    for (const [kind, type, id] of [
      ["pickup_problem", "reservation", reservationId],
      ["purchase_problem", "purchase", purchaseId],
    ] as const) {
      const opened = await call(kit, "POST", "/v1/support-cases", awa.access, {
        payload: { kind, subject: { type, id }, statement: "Le vendeur ne retrouve pas mon ventilateur." },
        headers: keyed(randomUUID()),
      });
      expect(refusal(opened), kind).toEqual([422, "INVALID_REQUEST", "subject"]);
    }
    expect(await reads(`/v1/reservations/${reservationId}`, awa)).toMatchObject({ state: "reserved", version: 1 });
  });
});

describe("on the shop's boards (M12, M16; T9)", () => {
  it("is each buyer's of the plan, by the plan, and says nothing of their payment", async () => {
    const { planId, reservationId, purchaseId } = await bought();
    const other = await bought();
    const board = (query: string) => listed(`/v1/branches/${at.branchId}/purchases${query}`, at.owner);
    const ofThis = await board(`?campaign_id=${planId}`);
    expect(ofThis).toHaveLength(2);
    expect(ofThis.map(({ campaign }) => (campaign as Json)["campaign_id"])).toEqual([planId, planId]);
    expect(ofThis.map(({ id }) => id)).toContain(purchaseId);
    expect((await board("")).map(({ id }) => id)).toEqual(expect.arrayContaining([purchaseId, other.purchaseId]));
    const held = (await listed(`/v1/branches/${at.branchId}/reservations`, at.owner)).find(
      ({ id }) => id === reservationId,
    );
    expect(held).toMatchObject({ campaign: { campaign_id: planId, paid_online_xof: 3_000, late: false } });
    const one = await reads(`/v1/branches/${at.branchId}/purchases/${purchaseId}`, at.owner);
    expect(one).toMatchObject({ amount_due_xof: 9_000, campaign: { campaign_id: planId, final_xof: 12_000 } });
    for (const its of [...ofThis, held ?? {}, one]) expect(its).not.toHaveProperty("payment_id");
    // Another shop, which has a plan's purchases of its own, reads nothing of it, by the plan or by the purchase (T7).
    const first = at;
    try {
      at = await planning.ready(100);
      await bought();
      expect(await board("")).toHaveLength(2);
      expect(await board(`?campaign_id=${planId}`)).toEqual([]);
      const theirs = await call(kit, "GET", `/v1/branches/${at.branchId}/purchases/${purchaseId}`, at.owner.access);
      expect(refusal(theirs)).toEqual([404, "NOT_FOUND"]);
    } finally {
      at = first;
    }
  });

  it("moves one unit from the plan's to them, and says which plan in the stock's history", async () => {
    const { planId } = await bought();
    const moves = await listed(`/v1/branches/${at.branchId}/stock-movements?limit=4`, at.owner);
    const its = moves.map((move) => [
      move["reason"],
      move["pooled_delta"],
      move["reserved_delta"],
      move["campaign_id"],
    ]);
    expect(its).toEqual([
      ["allot", -1, 1, planId],
      ["allot", -1, 1, planId],
      ["unpool", -1, 0, planId],
      ["pool", 3, 0, planId],
    ]);
    // Whoever published it isn't named, nor the buyer (T9).
    expect(moves.map((move) => move["recorded_by"])).toEqual(moves.map(() => ({ source: "campaign" })));
  });

  it("is still counted by its shop once Studio has archived the product (spec §9; FQ78)", async () => {
    const { reservationId } = await bought();
    await kit.sql`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${fan()}`;
    const records = async (body: Json) => {
      const answer = await counter.recorded(at, { variant_id: fan(), ...body });
      return [answer.statusCode, answer.json<Json>()["code"]];
    };
    expect(await records({ reason: "discrepancy", quantity: 1, note: "Pales cassées" })).toEqual([201, undefined]);
    expect(await records({ reason: "received", quantity: 1 })).toEqual([409, "STATE_CONFLICT"]);
    await kit.sql`UPDATE app.variant SET status = 'active', version = version + 1 WHERE id = ${fan()}`;
    expect(await reads(`/v1/reservations/${reservationId}`, awa)).toMatchObject({ state: "reserved" });
  });
});

describe("beside what they reserve at the shop's own price (FQ115, FQ117)", () => {
  it("is another reservation: the same pack there, that day, and it counts for none of those they may hold", async () => {
    await planning.daily.follow(fan());
    await counter.switched("daily_prices", "locality", counter.cityId(), true);
    const { reservationId } = await bought();
    const shop = { ...at, zoneId: planning.zone };
    await planning.daily.confirm(shop, fan(), 15_000);
    const [price] = (await reads(`/v1/daily-prices/${fan()}?zone_id=${planning.zone}`, awa))["prices"] as Json[];
    const reserves = () =>
      call(kit, "POST", "/v1/reservations", awa.access, {
        payload: {
          source: { type: "daily_price", price_id: price?.["id"], price_version: price?.["version"] },
          ...{ variant_id: fan(), quantity: 1, accepted_total_xof: 15_000 },
        },
        headers: keyed(randomUUID()),
      });
    const theirs = await reserves();
    expect(theirs.statusCode, theirs.body).toBe(201);
    const mine = await listed("/v1/me/reservations", awa);
    expect(new Set(mine.map(({ id }) => id))).toEqual(new Set([reservationId, idOf(theirs.json<Json>())]));
    // One at a time at the shop's price, as before.
    expect((await reserves()).statusCode).toBe(409);
    // Given back, so no later test waits for its day.
    const cancelled = await call(
      kit,
      "POST",
      `/v1/reservations/${idOf(theirs.json<Json>())}/cancellation`,
      awa.access,
      {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      },
    );
    expect(cancelled.statusCode, cancelled.body).toBe(201);
  });
});

/** The worker's job for the place `id`, by a worker whose claim another took: what it does stands or falls by itself. */
const another = (id: string) =>
  finishPlace(paying.worker, {
    ...{ id: "job_another", kind: "campaign.place", subjectId: id },
    ...{ claim: 1, attempt: 1, crashes: 0 },
  });

describe("the unit kept for a buyer whose money goes back before it's made (T22, T39)", () => {
  it("is given back by the worker, whose purchase of the other changes nothing", async () => {
    const { planId, hers, his } = await closed();
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = await line();
    await taking.takesBack(hers);
    await paying.hearsFirst();
    expect(place(await joining.mine(planId, awa))).toMatchObject({ ended_because: "payment_taken_back" });
    expect(await line()).toEqual([onHand, free, reserved, pooled]);
    expect(await paying.works("campaign.units", planId)).toBe("returned");
    expect(await line()).toEqual([onHand, free + 1, reserved, pooled - 1]);
    expect(await paying.works("campaign.place", hers.placeId)).toBe("settled");
    expect(await listed("/v1/me/reservations", awa)).toEqual([]);
    expect(await paying.works("campaign.place", his.placeId)).toBe("sold");
    expect(await line()).toEqual([onHand, free + 1, reserved + 1, pooled - 2]);
  });
});

describe("once each (T22, T54)", () => {
  it("whichever worker makes them, together or again", async () => {
    const { planId, hers, his } = await closed();
    const five = [hers, hers, his, hers, his].map(({ placeId }: Taken) => another(placeId));
    expect(await Promise.all(five)).toEqual(five.map(() => "superseded"));
    for (const { placeId } of [hers, his]) expect(await paying.works("campaign.place", placeId)).toBe("settled");
    const rows = await kit.sql<{ place: string }[]>`
      SELECT r.participation_id AS place FROM app.reservation r JOIN app.participation p ON p.id = r.participation_id
      WHERE p.campaign_id = ${planId}`;
    expect(rows.map(({ place }) => place).sort()).toEqual([hers, his].map(({ placeId }: Taken) => placeId).sort());
  });
});
