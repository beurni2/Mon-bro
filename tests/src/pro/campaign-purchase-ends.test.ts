// What ends a purchase made from a Plan d'offre (the worker's `campaign.purchase`; B22 to B24, M12, M15, M16; spec §12, §13,
// §17; F10, F14; T1, T7, T9, T13, T22, T25, T34, T42; docs/plans/stage-6-purchase-ends.md): its buyer's money goes back, by
// the partner's own word or by a case. Every page reads it at once, the shop's plan too; then a job gives its unit back,
// once. And while the case is open, the counter waits. Over the routes, with the simulated partner and the worker's own jobs.
import { randomUUID } from "node:crypto";
import { endPurchase, type PartnerAdapter } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, type Taken, Taking } from "./taking.ts";

/** Three places: 15 000 alone, 12 000 at two, 10 000 at three; 3 000 to join, the rest at the shop. */
const THREE: Json = {
  places: 3,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
    { from: 3, unit_xof: 10_000 },
  ],
};
/** The same, all of the highest price paid in advance. */
const FULL: Json = { ...THREE, upfront: "full", deposit_xof: undefined };
/** How long a plan's end waits for the partner's word on a payment (spec §12). */
const CHECKS = 10 * MINUTE;
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let desk: Person;
let awa: Person;
let moussa: Person;
const fan = () => idOf(planning.fan);

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  // A shop of its own for each, so what its boards count is that test's.
  at = await planning.ready(100);
  desk = await counter.cashier(at);
  awa = await counter.shopper([planning.zone]);
  moussa = await counter.shopper([planning.zone]);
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
  [awa, moussa, desk] = [await counter.again(awa), await counter.again(moussa), await counter.again(desk)];
  at = { ...at, owner: await counter.again(at.owner) };
}

interface Bought {
  readonly planId: string;
  readonly hers: Taken;
  readonly his: Taken;
  readonly reservationId: string;
  readonly purchaseId: string;
}
/** A plan Awa and Moussa paid for, closed at 12 000 with the both of them, and what each collects made: Awa's here. */
async function bought(terms: Json = THREE): Promise<Bought> {
  const planId = await joining.plan(at, terms);
  const [hers, his] = [await taking.joinsAndPays(planId, awa), await taking.joinsAndPays(planId, moussa)];
  until((await reads(`/v1/campaigns/${planId}`, undefined))["closes_at"]);
  expect(await paying.works("campaign.close", planId)).toBe("successful");
  expect(await paying.works("campaign.units", planId)).toBe("returned");
  for (const { placeId } of [hers, his]) expect(await paying.works("campaign.place", placeId)).toBe("sold");
  await again();
  const { reservation_id: reservationId, purchase_id: purchaseId } = await taking.placeOf({ ...hers, who: awa });
  return {
    ...{ planId, reservationId: String(reservationId), purchaseId: String(purchaseId) },
    ...{ hers: { ...hers, who: awa }, his: { ...his, who: moussa } },
  };
}
/** The partner takes Awa's payment back, and the worker hears it: nothing else is done yet. */
async function takenBack({ hers }: Bought): Promise<void> {
  await taking.takesBack(hers);
  await paying.hearsFirst();
}

const line = async () => {
  const [row] = await kit.sql<{ on_hand: number; free: number; reserved: number; pooled: number }[]>`
    SELECT on_hand, free, reserved, pooled FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${fan()} AND condition = 'new'`;
  return row === undefined ? [] : [row.on_hand, row.free, row.reserved, row.pooled];
};
const PURCHASES = () => `/v1/branches/${at.branchId}/purchases`;
/** A purchase or a reservation as it's read: its state, what's due, whether a case holds it, and why it ended. */
const said = ({ state, amount_due_xof: due, on_hold: held, campaign }: Json) => [
  ...[state, due, held],
  (campaign as Json)["ended_because"],
];
const found = (items: readonly Json[], id: string): Json => items.find((its) => its["id"] === id) ?? {};
/** Awa's purchase in every page of hers, each once. */
const toHer = async ({ reservationId, purchaseId }: Bought) => {
  const [reservation, purchase] = [
    await reads(`/v1/reservations/${reservationId}`, awa),
    await reads(`/v1/purchases/${purchaseId}`, awa),
  ];
  const mine = found(await listed("/v1/me/reservations", awa), reservationId);
  const summary = found(await listed("/v1/me/purchases", awa), purchaseId);
  return { reservations: [said(reservation), said(mine)], purchases: [said(purchase), said(summary)] };
};
/** The same on the shop's boards, for one of its people. */
const toShop = async ({ reservationId, purchaseId }: Bought, who: Who) => {
  const reservation = found(await listed(`/v1/branches/${at.branchId}/reservations`, who), reservationId);
  const [purchase, summary] = [
    await reads(`${PURCHASES()}/${purchaseId}`, who),
    found(await listed(PURCHASES(), who), purchaseId),
  ];
  return { reservations: [said(reservation)], purchases: [said(purchase), said(summary)] };
};
/** The code at the counter, and a new one: how each answers. */
const code = async ({ reservationId }: Bought) => {
  const path = `/v1/reservations/${reservationId}/pickup-code`;
  const shown = await call(kit, "GET", path, awa.access);
  const reissued = await call(kit, "POST", `${path}-reissues`, awa.access, { headers: keyed(randomUUID()) });
  return [shown.statusCode, reissued.statusCode];
};
/** The plan's result as its shop reads it (M15), in the contract's order. */
const result = async ({ planId }: Bought): Promise<unknown[]> => {
  const page = await reads(`/v1/branches/${at.branchId}/campaigns/${planId}`, at.owner);
  const its = page["result"] as Json;
  const xof = ["final_xof", "online_xof", "counter_xof", "left_to_collect_xof"].map((field) => its[field]);
  const purchases = ["buyers", "to_hand_over", "handed_over", "late", "on_hold", "ended"].map((field) => its[field]);
  return [xof, purchases];
};
const views = async () => {
  const counts = async (view: string) => (await listed(`${PURCHASES()}?view=${view}`, desk)).length;
  const { pickups_due: due, on_hold: held } = await reads(`/v1/branches/${at.branchId}/dashboard`, desk);
  return { boards: [await counts("ready"), await counts("on_hold"), await counts("cancelled")], home: [due, held] };
};

describe("a payment the partner takes back after the purchase is made (F10; T34, T43)", () => {
  it("ends the purchase at once on every page, before any job; the counter reads that it ended, never why (T9)", async () => {
    const its = await bought();
    const before = await line();
    expect(await toHer(its)).toEqual({
      reservations: [1, 2].map(() => ["reserved", 9_000, false, undefined]),
      // Mes achats says no amount due.
      purchases: [
        ["ready", 9_000, false, undefined],
        ["ready", undefined, false, undefined],
      ],
    });
    expect(await code(its)).toEqual([200, 201]);
    await takenBack(its);
    const over = (because?: string) => ({
      reservations: [["resolved", 0, false, because]],
      purchases: [1, 2].map(() => ["cancelled", 0, false, because]),
    });
    const ended = async () => {
      const hers = await toHer(its);
      expect(hers.reservations).toEqual([1, 2].map(() => ["resolved", 0, false, "payment_taken_back"]));
      expect(hers.purchases).toEqual([
        ["cancelled", 0, false, "payment_taken_back"],
        ["cancelled", undefined, false, "payment_taken_back"],
      ]);
      expect(await toShop(its, at.owner)).toEqual(over("payment_taken_back"));
      expect(await toShop(its, desk)).toEqual(over());
      expect(await code(its)).toEqual([409, 409]);
      expect(await views()).toEqual({ boards: [1, 0, 1], home: [1, 0] });
      // When it ended is when her place did, before and after its unit is given back.
      const mine = found(await listed("/v1/me/reservations?state=resolved", awa), its.reservationId);
      const [left] = await kit.sql<{ at: Date }[]>`
        SELECT ended_at AS at FROM app.participation WHERE id = ${its.hers.placeId}`;
      return [mine["state"], Date.parse(String(mine["ended_at"])) === left?.at.getTime()];
    };
    expect(await ended()).toEqual(["resolved", true]);
    expect(await line()).toEqual(before);
    kit.clock.advance(MINUTE);
    expect(await paying.works("campaign.purchase", its.reservationId)).toBe("ended");
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = before;
    expect(await line()).toEqual([onHand, free + 1, reserved - 1, pooled]);
    expect(await ended()).toEqual(["resolved", true]);
    // Moussa's is as it was; past the last day it's late, and hers, which ended, never is (FQ135).
    const theirs = String((await taking.placeOf(its.his))["purchase_id"]);
    until((await reads(`/v1/purchases/${theirs}`, moussa))["deadline"]);
    await again();
    expect(await reads(`/v1/purchases/${theirs}`, moussa)).toMatchObject({ state: "ready", campaign: { late: true } });
    expect(await reads(`/v1/purchases/${its.purchaseId}`, awa)).toMatchObject({ campaign: { late: false } });
  });

  it("gives its unit back once, whichever worker does it, and tells the rest with ids alone (T22, T46)", async () => {
    const its = await bought();
    await takenBack(its);
    expect(await paying.works("campaign.purchase", its.reservationId)).toBe("ended");
    const after = await line();
    const job = (n: number, subjectId = its.reservationId) =>
      endPurchase(paying.worker, {
        ...{ id: `job_none_${String(n)}`, kind: "campaign.purchase", subjectId },
        ...{ claim: 1, attempt: 1, crashes: 0 },
      });
    // No such job is theirs any more, so each changes nothing.
    expect(await Promise.all([job(1), job(2), job(3, "rsv_nobody")])).toEqual([
      "superseded",
      "superseded",
      "superseded",
    ]);
    expect(await line()).toEqual(after);
    const [{ voided, events } = {}] = await kit.sql<{ voided: boolean; events: Json[] }[]>`
      SELECT bool_and(c.voided_at IS NOT NULL) AS voided,
             ARRAY(SELECT e.payload FROM app.outbox_event e
                   WHERE e.aggregate_id = ${its.reservationId} AND e.event_type = 'reservation.resolved') AS events
      FROM app.pickup_credential c WHERE c.reservation_id = ${its.reservationId}`;
    expect([voided, events]).toEqual([true, [{ reservation_id: its.reservationId, branch_id: at.branchId }]]);
    // A job for hers again, or for Moussa's, which goes on, finds nothing to do.
    const { reservation_id: his } = await taking.placeOf(its.his);
    for (const subject of [its.reservationId, String(his), "rsv_nobody"]) {
      await kit.sql`
        INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
        SELECT ${`job_again_${subject}`}, 'campaign.purchase', ${subject}, 'queued', 0, 0, 0, created_at, created_at, created_at
        FROM app.job WHERE kind = 'campaign.close' AND subject_id = ${its.planId}`;
      const nobody = subject === "rsv_nobody";
      expect(await paying.works("campaign.purchase", subject)).toBe(nobody ? "gone" : "over");
    }
    expect(await line()).toEqual(after);
    expect(await reads(`/v1/reservations/${String(his)}`, moussa)).toMatchObject({ state: "reserved", version: 1 });
  });

  it("gives it back once though two workers have it in hand at the same moment (T22, T55)", async () => {
    const its = await bought();
    await takenBack(its);
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = await line();
    // Both have read the purchase, and wait for the shop's line: one's claim ran out, and another took the job.
    const late = { id: "job_none_late", kind: "campaign.purchase", subjectId: its.reservationId } as const;
    const did = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${fan()} FOR UPDATE`,
      () => endPurchase(paying.worker, { ...late, claim: 1, attempt: 1, crashes: 0 }),
      () => paying.works("campaign.purchase", its.reservationId),
    );
    expect(did).toEqual(["superseded", "over"]);
    expect(await line()).toEqual([onHand, free + 1, reserved - 1, pooled]);
  });

  it("covers first what the shop is short of (spec §9), and is given back once the product is archived (FQ78)", async () => {
    const its = await bought();
    const [onHand = 0] = await line();
    // Everything but one unit is gone: one of the two waiting is short.
    const lost = await counter.recorded(at, {
      ...{ reason: "discrepancy", variant_id: fan(), quantity: onHand - 1, note: "Cartons mouillés" },
    });
    expect(lost.statusCode).toBe(201);
    const short = async () =>
      (await listed(`/v1/branches/${at.branchId}/reservations`, desk)).map((its_) => its_["stock_exception"]).sort();
    expect(await short()).toEqual([true, true]);
    await takenBack(its);
    expect(await short()).toEqual([false, true]);
    await kit.sql`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${fan()}`;
    try {
      expect(await paying.works("campaign.purchase", its.reservationId)).toBe("ended");
    } finally {
      await kit.sql`UPDATE app.variant SET status = 'active', version = version + 1 WHERE id = ${fan()}`;
    }
    expect(await line()).toEqual([1, 0, 1, 0]);
    expect(await short()).toEqual([false, false]);
  });
});

describe("a case about a sale not handed over yet (F14; spec §17; T25, T42)", () => {
  it("keeps the counter waiting until it's decided, then ends the purchase for its buyer", async () => {
    const its = await bought();
    // Another case, opened before hers, which holds nothing.
    const other = { kind: "other", statement: "Je ne retrouve pas mes favoris." };
    const older = await call(kit, "POST", "/v1/support-cases", moussa.access, {
      ...{ payload: other, headers: keyed(randomUUID()) },
    });
    expect(older.statusCode, older.body).toBe(201);
    kit.clock.advance(1_000);
    const decide = await taking.deciding(at, its.hers);
    const held = (due?: number) => ["ready", due, true, undefined];
    expect(await toHer(its)).toEqual({
      reservations: [1, 2].map(() => ["reserved", 9_000, true, undefined]),
      purchases: [held(9_000), held()],
    });
    for (const who of [at.owner, desk])
      expect(await toShop(its, who)).toEqual({
        reservations: [["reserved", 9_000, true, undefined]],
        purchases: [held(9_000), held(9_000)],
      });
    expect(await views()).toEqual({ boards: [1, 1, 0], home: [1, 1] });
    // The case says so itself, to its buyer and to Studio, which reads it among the first.
    const [mine] = await listed("/v1/me/support-cases", awa);
    expect(mine).toMatchObject({ kind: "payment_problem", on_hold: true });
    const admin = await operator(kit, "admin");
    const first = await reads("/v1/studio/support-cases?limit=1", admin);
    expect(first["items"]).toMatchObject([{ id: mine?.["id"], on_hold: true }]);
    // After it, those that hold nothing: Moussa's, and what earlier tests left uncollected (FQ135).
    const next = await reads(`/v1/studio/support-cases?limit=50&cursor=${String(first["next_cursor"])}`, admin);
    const rest = next["items"] as Json[];
    expect(rest.map((one) => one["on_hold"])).toEqual(rest.map(() => false));
    expect(rest.map((one) => one["id"])).toContain(idOf(older.json<Json>()));
    expect(await result(its)).toEqual([
      [12_000, 6_000, 18_000, 18_000],
      [2, 2, 0, 0, 1, 0],
    ]);

    made(await decide());
    expect((await toHer(its)).purchases[0]).toEqual(["cancelled", 0, false, "dispute"]);
    expect((await toShop(its, at.owner)).purchases[0]).toEqual(["cancelled", 0, false, "dispute"]);
    expect((await toShop(its, desk)).purchases[0]).toEqual(["cancelled", 0, false, undefined]);
    expect(await views()).toEqual({ boards: [1, 0, 1], home: [1, 0] });
    expect((await listed("/v1/me/support-cases", awa))[0]).toMatchObject({ on_hold: false });
    expect(await code(its)).toEqual([409, 409]);
    const [, free = 0] = await line();
    expect(await paying.works("campaign.purchase", its.reservationId)).toBe("ended");
    expect((await line())[1]).toBe(free + 1);
    expect(await result(its)).toEqual([
      [12_000, 3_000, 9_000, 9_000],
      [2, 1, 0, 0, 0, 1],
    ]);
  });

  it("lets it be handed over once it's decided for the shop, and waits again for its buyer's appeal (T25, FQ128)", async () => {
    const its = await bought();
    const decide = await taking.deciding(at, its.hers, "supplied_as_agreed");
    const stands = async () => [
      (await toHer(its)).purchases[0],
      (await toShop(its, desk)).purchases[0],
      await views(),
      (await result(its))[1],
    ];
    const says = (held: boolean) => [
      ...["hers", "theirs"].map(() => ["ready", 9_000, held, undefined]),
      { boards: held ? [1, 1, 0] : [2, 0, 0], home: held ? [1, 1] : [2, 0] },
      [2, 2, 0, 0, held ? 1 : 0, 0],
    ];
    expect(await stands()).toEqual(says(true));
    made(await decide());
    expect(await stands()).toEqual(says(false));
    expect(await code(its)).toEqual([200, 201]);

    const mine = async () => (await listed("/v1/me/support-cases", awa))[0] ?? {};
    expect(await mine()).toMatchObject({ state: "resolved", on_hold: false });
    const caseId = idOf(await mine());
    const statement = "Le vendeur me demande encore 2 000 F CFA de plus.";
    made(
      await call(kit, "POST", `/v1/support-cases/${caseId}/appeal`, awa.access, {
        ...{ payload: { statement }, headers: keyed(randomUUID()) },
      }),
    );
    expect(await stands()).toEqual(says(true));
    const admin = await operator(kit, "admin");
    const path = `/v1/studio/support-cases/${caseId}`;
    const { version } = await reads(path, admin);
    const answer = { action: "answer_appeal", message: "La décision reste la même.", reason: "Accord relu." };
    made(
      await call(kit, "POST", `${path}/resolution`, admin.access, {
        ...{ payload: answer, headers: { ...keyed(randomUUID()), "if-match": `"${String(version)}"` } },
      }),
    );
    expect(await stands()).toEqual(says(false));
  });

  it("is counted before the purchase is made, for a plan its buyer had reported on already (M15)", async () => {
    const planId = await joining.plan(at, THREE);
    const hers = await taking.joinsAndPays(planId, awa);
    until((await reads(`/v1/campaigns/${planId}`, undefined))["closes_at"]);
    kit.clock.advance(-MINUTE);
    await again();
    await taking.deciding(at, { ...hers, who: awa });
    kit.clock.advance(MINUTE);
    expect(await paying.works("campaign.close", planId)).toBe("successful");
    const its = { planId, hers, his: hers, reservationId: "", purchaseId: "" };
    expect((await result(its))[1]).toEqual([1, 1, 0, 0, 1, 0]);
    expect(await paying.works("campaign.place", hers.placeId)).toBe("sold");
    expect((await result(its))[1]).toEqual([1, 1, 0, 0, 1, 0]);
  });

  it("holds nothing any more once the partner takes the payment back meanwhile (F10)", async () => {
    const its = await bought();
    await taking.deciding(at, its.hers);
    expect(await views()).toEqual({ boards: [1, 1, 0], home: [1, 1] });
    await takenBack(its);
    expect(await views()).toEqual({ boards: [1, 0, 1], home: [1, 0] });
    expect((await toHer(its)).purchases[0]).toEqual(["cancelled", 0, false, "payment_taken_back"]);
    expect((await listed("/v1/me/support-cases", awa))[0]).toMatchObject({ on_hold: false });
    expect((await result(its))[1]).toEqual([2, 1, 0, 0, 0, 1]);
  });
});

describe("what a plan that succeeded brings its shop (M15; T1, T32, T36)", () => {
  it("adds up to its buyers from the decision on, whatever is made, taken back or late", async () => {
    const planId = await joining.plan(at, THREE);
    const hers = await taking.joinsAndPays(planId, awa);
    await taking.joinsAndPays(planId, moussa);
    const plan = await reads(`/v1/campaigns/${planId}`, undefined);
    expect(await reads(`/v1/branches/${at.branchId}/campaigns/${planId}`, at.owner)).not.toHaveProperty("result");
    until(plan["closes_at"]);
    expect(await paying.works("campaign.close", planId)).toBe("successful");
    await again();
    const its = { ...{ planId, hers, his: hers }, ...{ reservationId: "", purchaseId: "" } };
    const both = [
      [12_000, 6_000, 18_000, 18_000],
      [2, 2, 0, 0, 0, 0],
    ];
    // Nothing is made yet.
    expect(await result(its)).toEqual(both);
    const one = [
      [12_000, 3_000, 9_000, 9_000],
      [2, 1, 0, 0, 0, 1],
    ];
    await takenBack(its);
    expect(await result(its)).toEqual(one);
    await paying.heard();
    expect(await result(its)).toEqual(one);
    const pickup = plan["pickup"] as Json;
    until(pickup["until"]);
    kit.clock.advance(-1);
    await again();
    expect((await result(its))[1]).toEqual([2, 1, 0, 0, 0, 1]);
    kit.clock.advance(1);
    expect((await result(its))[1]).toEqual([2, 1, 0, 1, 0, 1]);
    // Its line says none of it, nor does anyone else's page.
    for (const page of [await reads(`/v1/campaigns/${planId}`, undefined), ...(await lines())])
      expect(page).not.toHaveProperty("result");
  });
  const lines = () => listed(`/v1/branches/${at.branchId}/campaigns`, at.owner);

  it("counts what was paid online up to the final price alone, when all was paid in advance (T39)", async () => {
    const its = await bought(FULL);
    expect(await result(its)).toEqual([
      [12_000, 24_000, 0, 0],
      [2, 2, 0, 0, 0, 0],
    ]);
  });

  it("is nobody's who was still being checked when it was decided, whatever the partner says since (T34, T36)", async () => {
    const planId = await joining.plan(at, THREE);
    const hers = await taking.joinsAndPays(planId, awa);
    const closes = (await reads(`/v1/campaigns/${planId}`, undefined))["closes_at"];
    until(closes);
    kit.clock.advance(-2 * MINUTE);
    await again();
    const his = await taking.takes(planId, moussa);
    await paying.plays.play("collection", his.reference, "no_message");
    await paying.answers(his.paymentId, moussa);
    until(closes);
    expect(await paying.works("campaign.close", planId)).toBe("checking");
    kit.clock.advance(CHECKS);
    expect(await paying.works("campaign.close", planId)).toBe("successful");
    await again();
    const its = { planId, hers, his, reservationId: "", purchaseId: "" };
    const alone = [
      [15_000, 3_000, 12_000, 12_000],
      [1, 1, 0, 0, 0, 0],
    ];
    expect(await result(its)).toEqual(alone);
    await paying.heard();
    expect((await taking.booked(his))[2]).toEqual(["3000 no_place"]);
    expect(await result(its)).toEqual(alone);
  });
});
