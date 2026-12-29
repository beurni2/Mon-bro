// « Je ne peux pas fournir » (reportPurchaseNotSupplied; M16; spec §12, §13; F12; T1, T7, T9, T20, T22, T24, T25, T34, T36,
// T39, T54; FQ140; docs/plans/stage-6-not-supplied.md): a buyer who paid gets back all that's left of it, once, and their
// purchase ends with their place; the others keep theirs, at the same price. Over the routes, with the simulated partner
// and the worker's own jobs.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { verify } from "./shops.ts";
import { MINUTE, type Taken, Taking } from "./taking.ts";

/** Three places: 15 000 alone, 12 000 at two, 10 000 at three; 3 000 to join, the rest at the shop. */
const THREE: Json = {
  places: 3,
  minimum: 2,
  tiers: [
    { from: 1, unit_xof: 12_000 },
    { from: 3, unit_xof: 10_000 },
  ],
};
/** One buyer is enough, at 15 000, all of it paid in advance; the same prices from two. */
const FULL: Json = {
  ...THREE,
  ...{ minimum: 1, upfront: "full", deposit_xof: undefined },
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
    { from: 3, unit_xof: 10_000 },
  ],
};
const REASON = "Le dernier ventilateur est tombé, son pied est cassé.";
const kit = makeKit({ partner: SIMULATED });
const paying = new Paying(kit, SIMULATED);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let desk: Person;
let awa: Person;
let moussa: Person;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  // A shop of its own for each, so what its boards and its money count is that test's.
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
  const hers = await taking.joinsAndPays(planId, awa);
  const his = await taking.joinsAndPays(planId, moussa);
  until((await reads(`/v1/campaigns/${planId}`, undefined))["closes_at"]);
  expect(await paying.works("campaign.close", planId)).toBe("successful");
  for (const { placeId } of [hers, his]) expect(await paying.works("campaign.place", placeId)).toBe("sold");
  await again();
  const { reservation_id: reservationId, purchase_id: purchaseId } = await taking.placeOf({ ...hers, who: awa });
  return {
    ...{ planId, hers: { ...hers, who: awa }, his: { ...his, who: moussa } },
    ...{ reservationId: String(reservationId), purchaseId: String(purchaseId) },
  };
}
/** « Je ne peux pas fournir », by the owner unless `who` says otherwise. */
const says = (
  purchaseId: string,
  {
    key = randomUUID(),
    who = at.owner,
    branchId = at.branchId,
    reason = REASON,
  }: { key?: string | null; who?: Person; branchId?: string; reason?: string } = {},
) =>
  call(kit, "POST", `/v1/branches/${branchId}/purchases/${purchaseId}/not-supplied`, who.access, {
    ...{ payload: { reason }, headers: keyed(key) },
  });
const refusal = (answer: LightMyRequestResponse): unknown[] => {
  const { code, param } = answer.json<{ code?: string; param?: string }>();
  return [answer.statusCode, code, ...(param === undefined ? [] : [param])];
};
const ENDED = [409, "STATE_CONFLICT"];
const line = async () => {
  const [row] = await kit.sql<{ on_hand: number; free: number; reserved: number; pooled: number }[]>`
    SELECT on_hand, free, reserved, pooled FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(planning.fan)} AND condition = 'new'`;
  return row === undefined ? [] : [row.on_hand, row.free, row.reserved, row.pooled];
};
/** What the shop is owed for the plan's sales, wherever it waits at the partner. */
const share = async ({ planId }: Bought) => {
  const [row] = await kit.sql<{ xof: string | null }[]>`
    SELECT sum(CASE l.side WHEN 'credit' THEN l.amount_xof ELSE -l.amount_xof END)::text AS xof
    FROM app.journal_line l JOIN app.journal_entry e ON e.id = l.entry_id JOIN app.debit d ON d.id = e.debit_id
    JOIN app.participation p ON p.order_id = d.order_id
    WHERE p.campaign_id = ${planId} AND l.account IN ('conditional_merchant_payable', 'merchant_eligible')`;
  return Number(row?.xof ?? 0);
};
/** How many buyers are still to serve, how many purchases ended, and what the counter has left to collect (M15). */
const result = async ({ planId }: Bought): Promise<unknown[]> => {
  const its = (await reads(`/v1/branches/${at.branchId}/campaigns/${planId}`, at.owner))["result"] as Json;
  return [its["final_xof"], its["to_hand_over"], its["handed_over"], its["ended"], its["left_to_collect_xof"]];
};
const theOrder = (its: Bought) => (tx: TransactionSql) => tx`
  SELECT 1 FROM app.paid_order o JOIN app.participation p ON p.order_id = o.id WHERE p.id = ${its.hers.placeId}
  FOR UPDATE OF o`;
/** « Confirmer la remise », of Awa's, by the cashier. */
async function handing(its: Bought): Promise<() => Promise<LightMyRequestResponse>> {
  const code = await counter.codeOf(awa, { id: its.reservationId });
  const payload = { branch_id: at.branchId, code, expected_balance_xof: 9_000, counter_receipt_reference: "RECU-77" };
  return () =>
    call(kit, "POST", `/v1/purchases/${its.purchaseId}/redeem`, desk.access, { payload, headers: keyed(randomUUID()) });
}

describe("a piece its shop can't supply (F12; T34, T36, T39)", () => {
  it("ends its buyer's purchase and place at once, owes them what they paid, and moves nobody else's (T9)", async () => {
    const its = await bought();
    const [before, theirs] = [await line(), await taking.placeOf(its.his)];
    expect([await share(its), await result(its)]).toEqual([6_000, [12_000, 2, 0, 0, 18_000]]);
    const key = randomUUID();
    const answer = await says(its.purchaseId, { key });
    const campaign = {
      ...{ campaign_id: its.planId, final_xof: 12_000, paid_online_xof: 3_000, simulated: true, late: false },
      ended_because: "not_supplied",
    };
    const ended = { state: "cancelled", amount_due_xof: 0, on_hold: false, campaign };
    expect(made(answer)).toMatchObject({ id: its.purchaseId, ...ended });

    // Everyone reads it from that instant, a cashier too: the shop itself said it. No job has run.
    const shops = `/v1/branches/${at.branchId}/purchases`;
    for (const who of [at.owner, desk])
      expect(await reads(`${shops}/${its.purchaseId}`, who)).toMatchObject({ ...ended, id: its.purchaseId });
    expect((await reads(`${shops}?view=ready`, desk))["items"]).toHaveLength(1);
    expect(await reads(`/v1/purchases/${its.purchaseId}`, awa)).toMatchObject({ state: "cancelled", campaign });
    expect(await reads(`/v1/reservations/${its.reservationId}`, awa)).toMatchObject({ state: "resolved", campaign });
    const code = await call(kit, "GET", `/v1/reservations/${its.reservationId}/pickup-code`, awa.access);
    expect(refusal(code)).toEqual(ENDED);
    expect(await taking.placeOf(its.hers)).toMatchObject({
      ...{ state: "ended", ended_because: "not_supplied", paid_xof: 3_000 },
      ...{ refund_owed_xof: 3_000, refunded_xof: 0 },
    });
    expect(await taking.booked(its.hers)).toEqual(["cancelled", "not_supplied", ["3000 not_supplied"]]);
    expect(await taking.events(its.hers)).toEqual([
      ...["participation.held", "participation.confirmed", "participation.ended"],
    ]);
    expect([await share(its), await result(its)]).toEqual([3_000, [12_000, 1, 0, 1, 9_000]]);
    // Moussa's price doesn't move, nor does his purchase (T36).
    expect(await taking.placeOf(its.his)).toEqual(theirs);
    expect((await taking.booked(its.his))[0]).toBe("successful");

    // Its unit goes back once, by its job; the same press again answers the same, and another finds it ended (T22, T54).
    expect(await line()).toEqual(before);
    expect(await paying.works("campaign.purchase", its.reservationId)).toBe("ended");
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = before;
    expect(await line()).toEqual([onHand, free + 1, reserved - 1, pooled]);
    expect((await says(its.purchaseId, { key })).body).toBe(answer.body);
    expect(refusal(await says(its.purchaseId))).toEqual(ENDED);
    expect(await line()).toEqual([onHand, free + 1, reserved - 1, pooled]);
  });

  it("gives back all that was paid in advance, once, though part of it was already on its way (T39)", async () => {
    const its = await bought(FULL);
    // 15 000 paid, for a price of 12 000: the partner was asked to give 3 000 back, and hasn't said that it has.
    const [difference] = await kit.sql<{ id: string }[]>`
      SELECT f.id FROM app.refund f JOIN app.debit d ON d.id = f.debit_id JOIN app.participation p ON p.order_id = d.order_id
      WHERE p.id = ${its.hers.placeId}`;
    await paying.works("refund.follow", difference?.id ?? "");
    expect(await taking.booked(its.hers)).toEqual(["successful", null, ["3000 price_difference"]]);
    expect(await taking.placeOf(its.hers)).toMatchObject({ refund_owed_xof: 3_000, refund_state: "in_progress" });
    made(await says(its.purchaseId));
    const owed = async () => {
      const [state, because, refunds] = await taking.booked(its.hers);
      return [state, because, new Set(refunds as string[]), (refunds as string[]).length];
    };
    const both = ["cancelled", "not_supplied", new Set(["3000 price_difference", "12000 not_supplied"]), 2];
    expect(await owed()).toEqual(both);
    expect(await share(its)).toBe(12_000);
    expect(await taking.placeOf(its.hers)).toMatchObject({ paid_xof: 15_000, refund_owed_xof: 15_000 });
    await paying.heard();
    kit.clock.advance(20 * MINUTE);
    await paying.heard();
    await again();
    const settled = await taking.placeOf({ ...its.hers, who: awa });
    expect(settled).toMatchObject({ ended_because: "not_supplied", refund_owed_xof: 0, refunded_xof: 15_000 });
    expect(await owed()).toEqual(both);
  });

  it("may still be said after the last day, and by a shop that may publish no more (FQ135)", async () => {
    const its = await bought();
    const { pickup } = (await reads(`/v1/campaigns/${its.planId}`, undefined)) as { pickup: Json };
    until(pickup["until"]);
    await again();
    await verify(kit, at.merchantId, "restricted", []);
    await counter.switched("offer_plans", "branch", at.branchId, false);
    const campaign = { late: false, ended_because: "not_supplied" };
    expect(made(await says(its.purchaseId))).toMatchObject({ state: "cancelled", campaign });
  });

  it("keeps why, by whom and when, and gives the reason to nobody (T9)", async () => {
    const its = await bought();
    const answer = await says(its.purchaseId);
    made(answer);
    const [kept] = await kit.sql`
      SELECT n.reason, n.said_by, n.said_at = p.ended_at AS as_it_ended
      FROM app.not_supplied n JOIN app.participation p ON p.id = n.participation_id WHERE n.purchase_id = ${its.purchaseId}`;
    expect(kept).toEqual({ reason: REASON, said_by: at.owner.id, as_it_ended: true });
    const shops = `/v1/branches/${at.branchId}`;
    const pages = [
      ...[`${shops}/purchases/${its.purchaseId}`, `${shops}/purchases`, `${shops}/campaigns/${its.planId}`].map(
        (path) => [path, at.owner] as const,
      ),
      ...[
        ...[`/v1/purchases/${its.purchaseId}`, "/v1/me/purchases", `/v1/reservations/${its.reservationId}`],
        ...["/v1/me/reservations", `/v1/me/campaigns/${its.planId}`, "/v1/me/participations"],
      ].map((path) => [path, awa] as const),
    ];
    const bodies = [answer.body];
    for (const [path, who] of pages) bodies.push(JSON.stringify(await reads(path, who)));
    for (const body of bodies) expect(body).not.toContain("pied est cassé");
    const events =
      await kit.sql`SELECT payload::text AS payload FROM app.outbox_event WHERE aggregate_id = ${its.hers.placeId}`;
    expect(JSON.stringify(events)).not.toContain("cassé");
  });
});

describe("who may say it, and of what (T7, T20)", () => {
  it("is whoever may publish the branch's plans, with a reason, on a purchase of that branch", async () => {
    const its = await bought();
    for (const who of [desk, await counter.finance(at), await counter.clerk(at)])
      expect(refusal(await says(its.purchaseId, { who }))).toEqual([403, "FORBIDDEN"]);
    expect(refusal(await says(its.purchaseId, { key: null }))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    for (const reason of ["", "   ", "a".repeat(301)])
      expect(refusal(await says(its.purchaseId, { reason }))).toEqual([422, "INVALID_REQUEST", "reason"]);
    const rival = await planning.ready();
    const gone = [404, "NOT_FOUND"];
    for (const key of [randomUUID(), null]) {
      // Named at another branch, by another shop's owner at this one, or by its own buyer: it isn't there.
      expect(refusal(await says(its.purchaseId, { key, who: rival.owner, branchId: rival.branchId }))).toEqual(gone);
      for (const who of [rival.owner, awa]) expect(refusal(await says(its.purchaseId, { key, who }))).toEqual(gone);
      expect(refusal(await says(`pur_${"x".repeat(22)}`, { key }))).toEqual(gone);
    }
    const guest = await call(
      kit,
      "POST",
      `/v1/branches/${at.branchId}/purchases/${its.purchaseId}/not-supplied`,
      undefined,
      {
        ...{ payload: { reason: REASON }, headers: keyed(randomUUID()) },
      },
    );
    expect(refusal(guest)).toEqual([401, "UNAUTHENTICATED"]);
    expect(await taking.booked(its.hers)).toEqual(["successful", null, []]);
    // A manager, who finds it among those the plan made (M15).
    const manager = await counter.manager(at);
    const board = `/v1/branches/${at.branchId}/purchases`;
    const listed = async (query: string) => (await reads(`${board}${query}`, manager))["items"] as Json[];
    expect((await listed(`?campaign_id=${its.planId}&view=ready`)).map(idOf)).toContain(its.purchaseId);
    expect(await listed("")).toHaveLength(2);
    expect(await reads(`${board}/${its.purchaseId}`, manager)).toMatchObject({ id: its.purchaseId, state: "ready" });
    expect(made(await says(its.purchaseId, { who: manager }))["state"]).toBe("cancelled");
    const after = { state: "cancelled", campaign: { ended_because: "not_supplied" } };
    expect(await reads(`${board}/${its.purchaseId}`, manager)).toMatchObject(after);
  });

  it("isn't a purchase no plan made: that one is a pickup its buyer reports", async () => {
    const { at: shop, purchaseId } = await counter.world();
    expect(refusal(await says(purchaseId, { who: shop.owner, branchId: shop.branchId }))).toEqual(ENDED);
  });

  it("isn't one handed over, nor one that ended", async () => {
    const its = await bought();
    made(await (await handing(its))());
    expect(refusal(await says(its.purchaseId))).toEqual(ENDED);
    expect(await taking.booked(its.hers)).toEqual(["successful", null, []]);
    const his = String((await taking.placeOf(its.his))["purchase_id"]);
    await taking.takesBack(its.his);
    await paying.hearsFirst();
    expect(refusal(await says(his))).toEqual(ENDED);
    expect(await taking.booked(its.his)).toEqual(["cancelled", "payment_taken_back", []]);
    expect(
      await kit.sql`SELECT 1 FROM app.not_supplied n WHERE n.purchase_id IN (${its.purchaseId}, ${his})`,
    ).toHaveLength(0);
  });
});

describe("said while something else happens to it (T24, T25, T54)", () => {
  it("is said or handed over, never both, when both come at the same moment", async () => {
    for (const first of ["counter", "word"]) {
      const its = await bought();
      const [hands, word] = [await handing(its), () => says(its.purchaseId)];
      if (first === "counter") {
        const [handed, said] = await counter.inTurn(theOrder(its), hands, word);
        expect([handed.statusCode, refusal(said)]).toEqual([201, ENDED]);
        expect(await taking.booked(its.hers)).toEqual(["successful", null, []]);
      } else {
        const [said, handed] = await counter.inTurn(theOrder(its), word, hands);
        expect([said.statusCode, refusal(handed)]).toEqual([201, ENDED]);
        expect(await taking.booked(its.hers)).toEqual(["cancelled", "not_supplied", ["3000 not_supplied"]]);
      }
      kit.clock.advance(20 * MINUTE);
      await again();
    }
  });

  it("is said at the instant nothing holds the sale any more, not when the shop pressed (T1)", async () => {
    const its = await bought();
    let saying: ReturnType<typeof says> | undefined;
    const waited = await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await theOrder(its)(tx);
      saying = says(its.purchaseId);
      await counter.waitingOn([me?.pid ?? 0], 1);
      kit.clock.advance(MINUTE);
      return Number(kit.clock.peek().epochMicroseconds / 1000n);
    });
    if (saying === undefined) throw new Error("campaign-not-supplied: the shop's word didn't start");
    made(await saying);
    const [kept] = await kit.sql<{ said_ms: number }[]>`
      SELECT (EXTRACT(EPOCH FROM said_at) * 1000)::float8 AS said_ms FROM app.not_supplied
      WHERE purchase_id = ${its.purchaseId}`;
    expect(kept?.said_ms).toBeGreaterThanOrEqual(waited);
  });

  it("is written once, though two at the shop say it at the same moment, or one twice", async () => {
    const its = await bought();
    const manager = await counter.manager(at);
    const [first, second] = await counter.inTurn(
      theOrder(its),
      () => says(its.purchaseId),
      () => says(its.purchaseId, { who: manager }),
    );
    expect([first.statusCode, refusal(second)]).toEqual([201, ENDED]);
    const his = String((await taking.placeOf(its.his))["purchase_id"]);
    const key = randomUUID();
    const [one, two] = await counter.inTurn(
      theOrder({ ...its, hers: its.his }),
      () => says(his, { key }),
      () => says(his, { key }),
    );
    expect([one.statusCode, two.statusCode, two.body]).toEqual([201, 201, one.body]);
    for (const place of [its.hers, its.his])
      expect(await taking.booked(place)).toEqual(["cancelled", "not_supplied", ["3000 not_supplied"]]);
  });

  it("owes nothing of a payment the partner took back at the same moment, whichever comes first (F10)", async () => {
    for (const first of ["partner", "word"]) {
      const its = await bought();
      await taking.takesBack(its.hers);
      const [hears, word] = [() => paying.hearsFirst(), () => says(its.purchaseId)];
      if (first === "partner") {
        const [, said] = await counter.inTurn(theOrder(its), hears, word);
        expect(refusal(said)).toEqual(ENDED);
        expect(await taking.booked(its.hers)).toEqual(["cancelled", "payment_taken_back", []]);
      } else {
        const [said] = await counter.inTurn(theOrder(its), word, hears);
        expect(said.statusCode).toBe(201);
        // What it owed them the instant before is theirs already: nothing leaves, now or later (T39).
        const none = { ended_because: "not_supplied", paid_xof: 0, refund_owed_xof: 0, refunded_xof: 0 };
        expect(await taking.placeOf(its.hers)).toMatchObject(none);
        await paying.heard();
        expect(await taking.placeOf(its.hers)).toMatchObject(none);
      }
      expect(await share(its)).toBe(3_000);
      kit.clock.advance(20 * MINUTE);
      await again();
    }
  });

  /** Studio's own steps on Awa's case. */
  async function deciding() {
    const admin = await operator(kit, "admin");
    const mine = async () => ((await reads("/v1/me/support-cases", awa))["items"] as Json[])[0] ?? {};
    const path = `/v1/studio/support-cases/${idOf(await mine())}`;
    const post = async (rest: string, payload?: Json) =>
      call(kit, "POST", `${path}/${rest}`, admin.access, {
        ...(payload === undefined ? {} : { payload }),
        headers: { ...keyed(randomUUID()), "if-match": `"${String((await reads(path, admin))["version"])}"` },
      });
    const words = { message: "La boutique ne peut pas fournir.", shop_message: "Le dossier est clos.", reason: "Lu." };
    return {
      mine,
      reads: async () => answered(await post("decision-previews")),
      decides: (preview: Json, decision: string) =>
        post("decision", { preview_id: preview["preview_id"], decision, ...words }),
    };
  }
  const DONE = ["cancelled", "not_supplied", ["3000 not_supplied"]];

  it("isn't stopped by its buyer's open case, which holds nothing any more, and which Studio closes (FQ140)", async () => {
    const its = await bought();
    const decide = await taking.deciding(at, its.hers);
    const studio = await deciding();
    const before = await studio.reads();
    expect((before["ends"] as Json[]).map((end) => end["decision"])).toEqual(["supplied_as_agreed", "given_back"]);
    expect(await reads(`/v1/purchases/${its.purchaseId}`, awa)).toMatchObject({ on_hold: true });
    made(await says(its.purchaseId));
    const campaign = { ended_because: "not_supplied" };
    expect(await reads(`/v1/purchases/${its.purchaseId}`, awa)).toMatchObject({ on_hold: false, campaign });
    expect(await studio.mine()).toMatchObject({ on_hold: false });
    // What Studio had read before no longer stands, and nobody may say any more that it was supplied.
    expect(refusal(await decide())).toEqual([409, "PREVIEW_STALE"]);
    expect(refusal(await studio.decides(before, "given_back"))).toEqual([409, "PREVIEW_STALE"]);
    expect(refusal(await studio.decides(before, "supplied_as_agreed"))).toEqual(ENDED);
    expect(await taking.booked(its.hers)).toEqual(DONE);
    // Read again, one end is left, and it moves nothing.
    const after = await studio.reads();
    const nothing = { refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0 };
    expect(after["ends"]).toMatchObject([{ decision: "given_back", ...nothing }]);
    made(await studio.decides(after, "given_back"));
    expect(await studio.mine()).toMatchObject({ state: "resolved", on_hold: false });
    expect(await taking.booked(its.hers)).toEqual(DONE);
  });

  it("leaves nothing to ask the shop, which said it itself: its buyer's case closes at once (FQ128, FQ140)", async () => {
    const its = await bought();
    const report = { kind: "payment_problem", payment: { payment_id: its.hers.paymentId, problem: "not_supplied" } };
    const opened = await call(kit, "POST", "/v1/support-cases", awa.access, {
      payload: { ...report, statement: "La boutique n’a plus mon ventilateur." },
      headers: keyed(randomUUID()),
    });
    expect(opened.statusCode, opened.body).toBe(201);
    const studio = await deciding();
    expect(await studio.reads()).toMatchObject({ given_back_waits_for: "shop_question" });
    made(await says(its.purchaseId));
    const preview = await studio.reads();
    expect(preview).not.toHaveProperty("given_back_waits_for");
    expect((preview["ends"] as Json[]).map((end) => end["decision"])).toEqual(["given_back"]);
    made(await studio.decides(preview, "given_back"));
    expect(await studio.mine()).toMatchObject({ state: "resolved" });
    expect(await taking.booked(its.hers)).toEqual(DONE);
  });
});
