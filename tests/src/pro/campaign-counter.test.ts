// The counter and a purchase made from a Plan d'offre (redeemPurchase, "Confirmer la remise"; M17, B24; spec §13, §14; A10;
// T1, T7, T9, T13, T22, T25, T36, T39, T42, T54; FQ125, FQ135; docs/plans/stage-6-counter.md): what's collected there, or
// nothing; the receipt that adds both payments up; the last day passed; a case or a payment taken back meanwhile; and what
// the shop's money hears of it. Over the routes, with the simulated partner and the worker's own jobs.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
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
const HOUR = 60 * MINUTE;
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
  readonly reservationId: string;
  readonly purchaseId: string;
  readonly code: string;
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
    ...{ planId, hers: { ...hers, who: awa }, reservationId: String(reservationId), purchaseId: String(purchaseId) },
    code: await counter.codeOf(awa, { id: reservationId }),
  };
}
const RECEIPT = "RECU-77";
/** « Confirmer la remise », by the cashier unless `who` says otherwise. */
const hands = (its: Bought, given: Json = {}, key: string = randomUUID(), who: Person = desk) =>
  call(kit, "POST", `/v1/purchases/${its.purchaseId}/redeem`, who.access, {
    payload: {
      ...{ branch_id: at.branchId, code: its.code, expected_balance_xof: 9_000, counter_receipt_reference: RECEIPT },
      ...given,
    },
    headers: keyed(key),
  });
const refusal = (answer: Awaited<ReturnType<typeof hands>>): unknown[] => {
  const { code, param } = answer.json<{ code?: string; param?: string }>();
  return [answer.statusCode, code, ...(param === undefined ? [] : [param])];
};
/** A code that isn't its own. */
const another = (its: Bought) => String((Number(its.code) + 1) % 1_000_000).padStart(6, "0");
const line = async () => {
  const [row] = await kit.sql<{ on_hand: number; free: number; reserved: number; pooled: number }[]>`
    SELECT on_hand, free, reserved, pooled FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(planning.fan)} AND condition = 'new'`;
  return row === undefined ? [] : [row.on_hand, row.free, row.reserved, row.pooled];
};
/** The sale's order: whether it was handed over, and how it ended. */
const order = async ({ hers }: Bought) => {
  const [row] = await kit.sql<{ state: string; because: string | null; handed: boolean }[]>`
    SELECT o.state, o.ended_because AS because, o.handed_over_at IS NOT NULL AS handed
    FROM app.participation p JOIN app.paid_order o ON o.id = p.order_id WHERE p.id = ${hers.placeId}`;
  return [row?.state, row?.because, row?.handed];
};
/** What the plan brought, as its shop reads it (M15). */
const result = async ({ planId }: Bought) =>
  (await reads(`/v1/branches/${at.branchId}/campaigns/${planId}`, at.owner))["result"];

describe("a plan's purchase handed over at the counter (M17, B24; A10; T25)", () => {
  it("collects what a deposit left to pay, and its receipt adds both up to the final price (T36, T39)", async () => {
    const its = await bought();
    const before = await line();
    const key = randomUUID();
    const answer = made(await hands(its, {}, key));
    const receipt = {
      ...{ quantity: 1, total_xof: 12_000, paid_at_counter_xof: 9_000, paid_online_xof: 3_000, outstanding_xof: 0 },
      ...{ counter_receipt_reference: RECEIPT, warranty_months: 12, fees: [] },
    };
    const campaign = {
      campaign_id: its.planId,
      final_xof: 12_000,
      paid_online_xof: 3_000,
      simulated: true,
      late: false,
    };
    expect(answer).toMatchObject({ state: "collected", amount_due_xof: 0, on_hold: false, receipt, campaign });
    expect(answer["handed_over_by"]).toBe("cashier");
    const [onHand = 0, free = 0, reserved = 0, pooled = 0] = before;
    expect(await line()).toEqual([onHand - 1, free, reserved - 1, pooled]);
    // The same confirmation again answers the same receipt; another finds it handed over. Neither gives a second one.
    expect(made(await hands(its, {}, key))["receipt"]).toEqual(answer["receipt"]);
    expect(refusal(await hands(its))).toEqual([409, "STATE_CONFLICT"]);
    expect(await line()).toEqual([onHand - 1, free, reserved - 1, pooled]);

    // Its buyer reads the same, everywhere, and their code is over.
    const purchase = await reads(`/v1/purchases/${its.purchaseId}`, awa);
    expect(purchase).toMatchObject({ state: "collected", receipt: answer["receipt"], campaign, reviewable: true });
    const reservation = await reads(`/v1/reservations/${its.reservationId}`, awa);
    expect(reservation).toMatchObject({ state: "collected", amount_due_xof: 0, campaign });
    const place = await taking.placeOf(its.hers);
    expect(place).toMatchObject({ state: "counted", purchase_id: its.purchaseId });
    expect(place).not.toHaveProperty("pickup_balance_xof");
    const shown = await call(kit, "GET", `/v1/reservations/${its.reservationId}/pickup-code`, awa.access);
    expect(refusal(shown)).toEqual([409, "STATE_CONFLICT"]);
    expect(await result(its)).toEqual({
      ...{ final_xof: 12_000, buyers: 2, pieces: 2, online_xof: 6_000, counter_xof: 18_000 },
      ...{ left_to_collect_xof: 9_000 },
      ...{ to_hand_over: 1, handed_over: 1, late: 0, on_hold: 0, ended: 0 },
    });
  });

  it("collects nothing when all was paid online, and asks for no receipt number (T39)", async () => {
    const its = await bought(FULL);
    expect(refusal(await hands(its, { expected_balance_xof: 3_000 }))).toEqual([409, "BALANCE_CHANGED"]);
    const free = { expected_balance_xof: 0, counter_receipt_reference: undefined };
    const { receipt } = made(await hands(its, free)) as { receipt: Json };
    expect(receipt).toMatchObject({ total_xof: 12_000, paid_at_counter_xof: 0, paid_online_xof: 12_000 });
    expect(receipt).not.toHaveProperty("counter_receipt_reference");
    expect(await result(its)).toMatchObject({
      counter_xof: 0,
      left_to_collect_xof: 0,
      to_hand_over: 1,
      handed_over: 1,
    });
  });

  it("is still handed over after its last day (FQ135; T43)", async () => {
    const its = await bought();
    until((await reads(`/v1/purchases/${its.purchaseId}`, awa))["deadline"]);
    kit.clock.advance(24 * HOUR);
    await again();
    expect((await reads(`/v1/purchases/${its.purchaseId}`, awa))["campaign"]).toMatchObject({ late: true });
    expect(made(await hands(its))).toMatchObject({ state: "collected", campaign: { late: false } });
    expect(await result(its)).toMatchObject({ to_hand_over: 1, handed_over: 1, late: 1 });
  });

  it("refuses another code, another amount, and money without the shop's receipt number, and keeps nothing", async () => {
    const its = await bought();
    const before = await line();
    expect(refusal(await hands(its, { expected_balance_xof: 12_000 }))).toEqual([409, "BALANCE_CHANGED"]);
    expect(refusal(await hands(its, { counter_receipt_reference: undefined }))).toEqual([
      ...[422, "INVALID_REQUEST", "counter_receipt_reference"],
    ]);
    expect(refusal(await hands(its, { code: another(its) }))).toEqual([422, "PICKUP_CODE_REFUSED"]);
    expect(await order(its)).toEqual(["successful", null, false]);
    expect(await line()).toEqual(before);
    expect(await reads(`/v1/purchases/${its.purchaseId}`, awa)).toMatchObject({
      state: "ready",
      amount_due_xof: 9_000,
    });
  });

  it("is listed with what its buyer saved, which isn't known here, and says its money was made up (B27; T44)", async () => {
    const its = await bought();
    made(await hands(its));
    const savings = await reads("/v1/me/savings", awa);
    expect(savings).toMatchObject({
      total_xof: 0,
      items: [{ purchase_id: its.purchaseId, paid_xof: 12_000, simulated: true }],
    });
    expect((savings["items"] as Json[])[0]).not.toHaveProperty("saved_xof");
  });
});

describe("the shop's money, once it's handed over (T42; FQ125)", () => {
  it("waits 48 hours from the handover, then may be paid out", async () => {
    const its = await bought();
    const finances = async () => reads(`/v1/branches/${at.branchId}/finances`, at.owner);
    const before = await finances();
    made(await hands(its));
    // Moussa's share waits for his pickup, all along.
    const both = { at_partner_xof: 6_000, blocked_xof: 0, undecided_xof: 0 };
    for (const read of [before, await finances()])
      expect(read).toMatchObject({ ...both, waiting_xof: 6_000, ready_xof: 0 });
    kit.clock.advance(48 * HOUR - 1);
    await again();
    expect(await finances()).toMatchObject({ ...both, waiting_xof: 6_000, ready_xof: 0 });
    kit.clock.advance(1);
    expect(await finances()).toMatchObject({ ...both, waiting_xof: 3_000, ready_xof: 3_000 });
  });
});

describe("what the plan brought its shop, once money went back after the pickup (M15; T34, T40)", () => {
  const moved = async (its: Bought) => {
    const { at_partner_xof: atPartner, paid_out_xof: paidOut } = await reads(
      `/v1/branches/${at.branchId}/finances`,
      at.owner,
    );
    return [await result(its), [atPartner, paidOut ?? 0]];
  };
  /** Awa's collected, Moussa's to collect: `online` paid on the two, whatever the counter took. */
  const brought = (online: number, counterXof: number, left: number) => ({
    ...{ final_xof: 12_000, buyers: 2, pieces: 2, online_xof: online, counter_xof: counterXof },
    ...{ left_to_collect_xof: left, to_hand_over: 1, handed_over: 1, late: 0, on_hold: 0, ended: 0 },
  });

  it.each([
    ["a deposit", THREE, 9_000, 3_000, 18_000],
    ["all of it", FULL, 0, 12_000, 0],
  ] as const)(
    "no longer says %s is paid online when a case gave it back: the product was still handed over",
    async (_, terms, due, each, counterXof) => {
      const its = await bought(terms);
      made(
        await hands(its, {
          expected_balance_xof: due,
          ...(due === 0 ? { counter_receipt_reference: undefined } : {}),
        }),
      );
      expect(await moved(its)).toEqual([brought(2 * each, counterXof, due), [2 * each, 0]]);
      made(await (await taking.deciding(at, its.hers, "given_back", "returned"))());
      const after = [brought(each, counterXof, due), [each, 0]];
      expect(await moved(its)).toEqual(after);
      // Nor once the refund is done.
      await paying.heard();
      kit.clock.advance(MINUTE);
      await paying.heard();
      expect(await moved(its)).toEqual(after);
    },
  );

  // Once two people say who bears it, ../support/case-corrections.test.ts follows what the shop keeps.
  it("nor what the partner took back, from its word on (F10)", async () => {
    const its = await bought();
    made(await hands(its));
    await taking.takesBack(its.hers);
    await paying.hearsFirst();
    expect((await moved(its))[0]).toEqual(brought(3_000, 18_000, 9_000));
  });
});

describe("a purchase its buyer's money left, or that a case holds (F10, F14; T25)", () => {
  it("isn't handed over once the partner took the payment back, before its unit is given back or after", async () => {
    const its = await bought();
    await taking.takesBack(its.hers);
    await paying.hearsFirst();
    // As often as it's asked: none of these counts as an attempt at the code (T13).
    for (let time = 0; time < 7; time += 1) expect(refusal(await hands(its))).toEqual([409, "STATE_CONFLICT"]);
    expect(await paying.works("campaign.purchase", its.reservationId)).toBe("ended");
    expect(refusal(await hands(its))).toEqual([409, "STATE_CONFLICT"]);
    expect(await order(its)).toEqual(["cancelled", "payment_taken_back", false]);
  });

  it.each([
    ["is handed over once it's decided for the shop", false],
    ["waits again for their appeal", true],
  ])("waits while its buyer's case is open, then %s", async (_, appeals) => {
    const its = await bought();
    const decide = await taking.deciding(at, its.hers, "supplied_as_agreed");
    for (let time = 0; time < 7; time += 1) expect(refusal(await hands(its))).toEqual([409, "PURCHASE_ON_HOLD"]);
    made(await decide());
    if (appeals) {
      const [mine] = (await reads("/v1/me/support-cases", awa))["items"] as Json[];
      const statement = "Le vendeur me demande encore 2 000 F CFA de plus.";
      made(
        await call(kit, "POST", `/v1/support-cases/${idOf(mine ?? {})}/appeal`, awa.access, {
          ...{ payload: { statement }, headers: keyed(randomUUID()) },
        }),
      );
      expect(refusal(await hands(its))).toEqual([409, "PURCHASE_ON_HOLD"]);
    } else expect(made(await hands(its))).toMatchObject({ state: "collected" });
  });

  const theOrder = (its: Bought) => (tx: TransactionSql) => tx`
    SELECT 1 FROM app.paid_order o JOIN app.participation p ON p.order_id = o.id WHERE p.id = ${its.hers.placeId}
    FOR UPDATE OF o`;

  it("is handed over or ended, never both, when the partner's word comes at the same moment", async () => {
    for (const first of ["counter", "partner", "partner, and another code"]) {
      const its = await bought();
      const given = first === "partner" ? {} : { code: another(its) };
      await taking.takesBack(its.hers);
      const hearing = () => paying.hearsFirst();
      if (first === "counter") {
        const [did] = await counter.inTurn(theOrder(its), () => hands(its), hearing);
        // The product is gone with its buyer, and the money with the partner: a person at Mon Bro sees to it (F10; T43).
        expect([did.statusCode, await order(its)]).toEqual([201, ["successful", null, true]]);
        expect(await reads(`/v1/purchases/${its.purchaseId}`, awa)).toMatchObject({ state: "collected" });
        const place = { state: "counted", payment_state: "reversed", paid_xof: 0, purchase_id: its.purchaseId };
        expect(await taking.placeOf(its.hers)).toMatchObject(place);
        expect(await result(its)).toMatchObject({ handed_over: 1, ended: 0 });
      } else {
        // It has ended, whichever code is given.
        const [, did] = await counter.inTurn(theOrder(its), hearing, () => hands(its, given));
        expect(refusal(did)).toEqual([409, "STATE_CONFLICT"]);
        expect(await order(its)).toEqual(["cancelled", "payment_taken_back", false]);
      }
      kit.clock.advance(20 * MINUTE);
      await again();
    }
  });

  it("is handed over at the instant nothing holds its money any more, not when the counter first asked (T1)", async () => {
    const its = await bought();
    let handing: ReturnType<typeof hands> | undefined;
    const waited = await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await theOrder(its)(tx);
      handing = hands(its);
      await counter.waitingOn([me?.pid ?? 0], 1);
      kit.clock.advance(MINUTE);
      return Number(kit.clock.peek().epochMicroseconds / 1000n);
    });
    if (handing === undefined) throw new Error("campaign-counter: the handover didn't start");
    const { receipt } = made(await handing) as { receipt: { handed_over_at: string } };
    expect(Date.parse(receipt.handed_over_at)).toBeGreaterThanOrEqual(waited);
  });

  it("is handed over or held, never both, when its buyer reports on it at the same moment", async () => {
    for (const first of ["counter", "buyer"] as const) {
      const its = await bought();
      const report = { kind: "payment_problem", payment: { payment_id: its.hers.paymentId, problem: "asked_more" } };
      const reporting = async () =>
        (
          await call(kit, "POST", "/v1/support-cases", awa.access, {
            payload: { ...report, statement: "On me demande plus." },
            headers: keyed(randomUUID()),
          })
        ).statusCode;
      const handing = async () => hands(its);
      if (first === "counter") {
        const [handed, reported] = await counter.inTurn(theOrder(its), handing, reporting);
        expect([handed.statusCode, reported]).toEqual([201, 201]);
      } else {
        const [reported, handed] = await counter.inTurn(theOrder(its), reporting, handing);
        expect([reported, refusal(handed)]).toEqual([201, [409, "PURCHASE_ON_HOLD"]]);
      }
      kit.clock.advance(20 * MINUTE);
      await again();
    }
  });

  it("answers its receipt to the same confirmation sent again while the first still waits (T25, T54)", async () => {
    const its = await bought();
    const key = randomUUID();
    const [one, two] = await counter.inTurn(
      theOrder(its),
      () => hands(its, {}, key),
      () => hands(its, {}, key),
    );
    expect(made(two)["receipt"]).toEqual(made(one)["receipt"]);
  });

  it("is handed over once, though two at the shop confirm it at the same moment (T24, T54)", async () => {
    const its = await bought();
    const answers = await Promise.all([hands(its), hands(its, {}, randomUUID(), at.owner)]);
    expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    const [{ moves } = { moves: 0 }] = await kit.sql<{ moves: number }[]>`
      SELECT count(*)::int AS moves FROM app.stock_move WHERE reservation_id = ${its.reservationId} AND reason = 'handover'`;
    expect(moves).toBe(1);
  });
});
