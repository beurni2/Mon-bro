// What a buyer collects from a Plan d'offre that succeeded is held by db/migrations/0090_plan_purchase.sql, and to the
// final price of their order by 0091_place_sold.sql (docs/plans/stage-6-close-money.md), and ends with their money by
// 0092_purchase_ended.sql (docs/plans/stage-6-purchase-ends.md), or is handed over by 0093_plan_handover.sql
// (docs/plans/stage-6-counter.md), or is said not to be supplied by 0095_not_supplied.sql
// (docs/plans/stage-6-not-supplied.md), whatever the API sends (spec §9, §13, §14; ADR-078; T22, T23, T36, T39;
// docs/plans/stage-6-purchase.md): one reservation for a place that counted, at the plan's terms and its final price; its
// unit from the plan's pool, moved once; what's left to pay; and no deadline that ends it. Each test writes its own rows,
// in a transaction that is rolled back.
import { randomBytes, randomUUID } from "node:crypto";
import {
  drainPool,
  fakeClock,
  lockLine,
  lockOrder,
  makePurchase,
  pickupKeys,
  setFinalPrice,
} from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { plantEnd } from "../pro/campaign-rows.ts";
import { randomId as id } from "../random.ts";
import {
  clock,
  close,
  ends,
  MINUTE,
  placed,
  planned,
  published,
  setAside,
  wholly,
  type Plan,
} from "./campaign-stand.ts";

const sql = appSql(3);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const TWICE = "23505";
const REFUSED = "23000";
const CHECK = "23514";
const TAKEN = "none";
const KEYS = pickupKeys(randomBytes(32));
const KEY = "00000000-0000-4000-8000-000000000000";
type Json = Readonly<Record<string, unknown>>;
/** When the purchases are made. */
const THEN = close(2 * MINUTE);

const lineOf = (tx: TransactionSql, { brn, vrt }: Plan) =>
  lockLine(tx, { branchId: brn, variantId: vrt, condition: "new" });
/** The line's units: on hand, free, reserved, set aside, short. */
async function units(tx: TransactionSql, plan: Plan): Promise<number[]> {
  const line = await lineOf(tx, plan);
  return [line.on_hand, line.free, line.reserved, line.pooled, line.uncovered];
}
/** The plan gives back what nobody will collect. */
const drains = async (tx: TransactionSql, plan: Plan) =>
  drainPool(tx, await lineOf(tx, plan), plan.planId, clock(THEN));
/** The purchase of a place, as the server makes it. */
const buys = async (tx: TransactionSql, plan: Plan, placeId: string) =>
  makePurchase(tx, await lineOf(tx, plan), placeId, { keys: KEYS, clock: fakeClock(THEN), now: clock(THEN) });

interface Move {
  readonly reason?: string;
  /** On hand, free, reserved, set aside, short. */
  readonly delta?: readonly [number, number, number, number, number];
  readonly reservation?: string | null;
  readonly campaign?: string | null;
  readonly source?: string;
  readonly by?: string;
  readonly key?: string | null;
  readonly at?: string;
}
/** A movement of the plan's line by hand, and the line after it: one unit of its pool to `reservation` unless it says. */
const moves = (plan: Plan, move: Move) => async (sp: TransactionSql) => {
  const { reason = "allot", delta = [0, 0, 1, -1, 0], reservation = null, campaign = plan.planId } = move;
  const { source = "campaign", by = "usr_awa", key = null, at = THEN } = move;
  const [dh, df, dr, dp, du] = delta;
  // The movement is written first, and the line only after it (T22).
  await sp`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta, reserved_delta,
                                pooled_delta, uncovered_delta, on_hand_after, free_after, reserved_after, pooled_after,
                                uncovered_after, version_after, source, recorder_id, grant_id, campaign_id,
                                reservation_id, note, idempotency_key, request_id, recorded_at)
    SELECT ${id("smv")}, branch_id, variant_id, condition, ${reason}, ${dh}, ${df}, ${dr}, ${dp}, ${du}, on_hand + ${dh},
           free + ${df}, reserved + ${dr}, pooled + ${dp}, uncovered + ${du}, version + 1, ${source}, ${by},
           ${source === "branch" ? "grt_x" : null}, ${campaign}, ${reservation},
           ${reason === "discrepancy" ? "Pales cassées" : null}, ${key}, ${`req_${"c".repeat(22)}`}, ${at}
    FROM app.branch_stock WHERE branch_id = ${plan.brn} AND variant_id = ${plan.vrt}`;
  await sp`
    UPDATE app.branch_stock SET on_hand = on_hand + ${dh}, free = free + ${df}, reserved = reserved + ${dr},
                                pooled = pooled + ${dp}, uncovered = uncovered + ${du}, version = version + 1,
                                updated_at = ${at}
    WHERE branch_id = ${plan.brn} AND variant_id = ${plan.vrt}`;
};

/** A plan of four places with `paid` buyers who paid, and one whose payment never came. */
async function closing(tx: TransactionSql, paid = 2, change: Readonly<Record<string, unknown>> = {}) {
  const plan = await planned(tx, change);
  await setAside(tx, plan, plan.planId);
  const counted: string[] = [];
  for (let n = 0; n < paid; n++) counted.push(await placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE)));
  const unpaid = await placed(tx, plan, close(-6 * MINUTE));
  return { plan, counted, unpaid };
}
/** The same plan, decided at 12 000 with two who paid. */
async function succeeded(tx: TransactionSql, change: Readonly<Record<string, unknown>> = {}) {
  const its = await closing(tx, 2, change);
  await wholly(tx, its.plan, close(), 2, 12_000);
  const [first = "", second = ""] = its.counted;
  return { ...its, first, second };
}
/** A place's reservation as the plan says it, but for `change`: inserted alone. */
const row =
  (placeId: string, change: Readonly<Record<string, unknown>> = {}) =>
  async (sp: TransactionSql) => {
    const [its] = await sp<Record<string, unknown>[]>`
    SELECT r.user_id, c.branch_id, c.registration_id, c.variant_id, c.catalog_version, c.condition,
           c.pickup_until AS deadline, c.pickup_address, c.pickup_landmark
    FROM app.participation r JOIN app.campaign c ON c.id = r.campaign_id WHERE r.id = ${placeId}`;
    await sp`INSERT INTO app.reservation ${sp({
      ...{ id: id("rsv"), source: "campaign", participation_id: placeId, ...its, pickup_hours: sp.json([]) },
      ...{ alternative: false, quantity: 1, unit_price_xof: 12_000, fees: sp.json([]), total_xof: 12_000 },
      ...{ state: "reserved", on_hold: false, version: 1, created_at: THEN, updated_at: THEN },
      ...change,
    })}`;
  };
/** Tried, and undone when it's taken. */
const tried = (tx: TransactionSql, run: (sp: TransactionSql) => Promise<unknown>) =>
  sqlState(tx, async (sp) => {
    await run(sp);
    throw Object.assign(new Error("undone"), { code: TAKEN });
  });

describe("the purchase of a place that counted (T36, T39)", () => {
  it("holds a unit of the plan's pool at its final price, to pay what wasn't paid online, until the plan's last day", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first, second } = await succeeded(tx);
      await drains(tx, plan);
      expect(await units(tx, plan)).toEqual([6, 4, 0, 2, 0]);
      const made = [await buys(tx, plan, first), await buys(tx, plan, second)];
      expect(await units(tx, plan)).toEqual([6, 4, 2, 0, 0]);
      const rows = await tx`
        SELECT r.id, r.participation_id AS place, r.source, r.quantity, r.unit_price_xof::int AS unit, r.total_xof::int AS total,
               r.deadline = c.pickup_until AS until_its_last_day, p.amount_due_xof::int AS due, r.state, m.recorder_id AS by,
               m.campaign_id = c.id AS its_own
        FROM app.reservation r JOIN app.purchase p ON p.reservation_id = r.id
        JOIN app.stock_move m ON m.reservation_id = r.id AND m.reason = 'allot'
        JOIN app.campaign c ON c.id = ${plan.planId}
        WHERE r.branch_id = ${plan.brn}`;
      const its = { source: "campaign", quantity: 1, unit: 12_000, total: 12_000, until_its_last_day: true };
      expect(new Map(rows.map((one) => [one["id"], { ...one }]))).toEqual(
        new Map(
          [first, second].map((place, n) => [
            made[n],
            { id: made[n], place, ...its, due: 9_000, state: "reserved", by: "usr_awa", its_own: true },
          ]),
        ),
      );
      // Whole: its unit, its purchase, a code that works, held by no case.
      for (const one of made) await tx`SELECT app.check_reservation_whole(${one})`;
    });
  });

  it("leaves nothing to pay when more than the final price was paid online, and says so exactly", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first } = await succeeded(tx, { upfront: "full", upfront_xof: 15_000 });
      const made = await buys(tx, plan, first);
      const [its] = await tx<{ due: number }[]>`
        SELECT amount_due_xof::int AS due FROM app.purchase WHERE reservation_id = ${made}`;
      expect(its?.due).toBe(0);
      expect(await sqlState(tx, (sp) => sp`SELECT app.check_reservation_whole(${made})`)).toBe(TAKEN);
    });
  });

  it("is whole only with its own unit, what's left to pay and a code that works", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first } = await succeeded(tx);
      const bought = (leave: string, due = 9_000, another = false) =>
        tried(tx, async (sp) => {
          const reservation = id("rsv");
          await row(first, { id: reservation })(sp);
          if (leave === "a free one" || another) {
            const [its] = await sp<{ user_id: string }[]>`SELECT user_id FROM app.participation WHERE id = ${first}`;
            const as = { source: "reservation", by: its?.user_id ?? "", campaign: null, key: KEY };
            await moves(plan, { reason: "reserve", delta: [0, -1, 1, 0, 0], reservation, ...as })(sp);
          }
          if (leave !== "unit" && leave !== "a free one") await moves(plan, { reservation })(sp);
          if (leave !== "purchase")
            await sp`INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
                     VALUES (${id("pur")}, ${reservation}, 'PXN7-K4TX', ${due}, 'pending', ${THEN})`;
          if (leave !== "code")
            await sp`INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at)
                     VALUES (${id("pkc")}, ${reservation}, ${Buffer.alloc(32, 7)}, ${Buffer.alloc(34, 9)}, 'usr_awa',
                             ${`req_${"c".repeat(22)}`}, ${THEN})`;
          await sp`SELECT app.check_reservation_whole(${reservation})`;
        });
      expect(await bought("nothing")).toBe(TAKEN);
      // Nor a second unit, from free stock, beside the plan's.
      expect(await bought("nothing", 9_000, true)).toBe(REFUSED);
      for (const part of ["unit", "a free one", "purchase", "code"]) expect(await bought(part), part).toBe(REFUSED);
      for (const due of [12_000, 9_001, 0]) expect(await bought("nothing", due), String(due)).toBe(REFUSED);
    });
  });

  it("is made of nobody else's place: one that didn't count, one that has ended, or one that has its own", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first, second, unpaid } = await succeeded(tx);
      expect(await tried(tx, row(first))).toBe(TAKEN);
      expect(await tried(tx, row(unpaid))).toBe(REFUSED);
      await buys(tx, plan, first);
      expect(await tried(tx, row(first))).toBe(TWICE);
      // Their money went back before it was made.
      await ends(tx, second, THEN, "payment_taken_back");
      expect(await tried(tx, row(second))).toBe(REFUSED);
    });
  });

  it("needs a plan that succeeded, and is made from its decision on, however late the worker comes", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, counted } = await closing(tx, 2, { minimum: 3 });
      const [first = ""] = counted;
      expect(await tried(tx, row(first)), "while it runs").toBe(REFUSED);
      expect(
        await tried(tx, async (sp) => {
          await plantEnd(sp, { campaignId: plan.planId, at: close(MINUTE), by: "usr_awa", change: { confirmed: 2 } });
          await row(first)(sp);
        }),
        "cancelled",
      ).toBe(REFUSED);
      await wholly(tx, plan, close(), 2, null);
      expect(await tried(tx, row(first)), "too few").toBe(REFUSED);
      const other = await succeeded(tx);
      const before = { created_at: close(-1), updated_at: close(-1) };
      expect(await tried(tx, row(other.first, before)), "before it").toBe(REFUSED);
      // Its last day of collection has passed: it's still theirs (T43).
      const late = close(60 * 1_440 * MINUTE);
      for (const at of [close(), late])
        expect(await tried(tx, row(other.first, { created_at: at, updated_at: at })), at).toBe(TAKEN);
    });
  });

  it("has the plan's terms as published, one unit of them, and nobody else's", async () => {
    await rolledBack(sql, async (tx) => {
      const { first } = await succeeded(tx);
      const other = await succeeded(tx);
      const [theirs] = await tx<{ registration_id: string; user_id: string }[]>`
        SELECT c.registration_id, r.user_id FROM app.participation r JOIN app.campaign c ON c.id = r.campaign_id
        WHERE r.id = ${other.first}`;
      for (const [change, answer] of [
        [{ user_id: theirs?.user_id }, REFUSED],
        [{ branch_id: other.plan.brn, registration_id: theirs?.registration_id }, REFUSED],
        [{ unit_price_xof: 15_000, total_xof: 15_000 }, REFUSED],
        [{ unit_price_xof: 11_999, total_xof: 11_999 }, REFUSED],
        [{ deadline: close(8 * 1_440 * MINUTE) }, REFUSED],
        [{ pickup_address: "Rue 13" }, REFUSED],
        [{ pickup_landmark: "Face à la pharmacie" }, REFUSED],
        [{ quantity: 2, unit_price_xof: 6_000 }, REFUSED],
        [{ alternative: true }, CHECK],
        [{ fees: tx.json([{ label: "Livraison", amount_xof: 1_000 }]), unit_price_xof: 11_000 }, REFUSED],
        [{ participation_id: null }, REFUSED],
        [{ participation_id: other.first }, REFUSED],
        [{ version: 2 }, REFUSED],
      ] as const)
        expect(await tried(tx, row(first, change)), JSON.stringify(change)).toBe(answer);
      expect(await tried(tx, row(first))).toBe(TAKEN);
    });
  });

  it("waits for its buyer: nothing cancels it, ends it, holds it or gives it another day", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first } = await succeeded(tx);
      const made = await buys(tx, plan, first);
      const later = close(30 * 1_440 * MINUTE);
      const [one] = await tx<{ lapsed: number }[]>`
        SELECT app.lapsed_units(${plan.brn}, ${plan.vrt}, 'new', ${later}) AS lapsed`;
      expect(one?.lapsed).toBe(0);
      const change = (to: Readonly<Record<string, unknown>>) =>
        tried(
          tx,
          (sp) => sp`UPDATE app.reservation SET ${sp({ version: 2, updated_at: later, ...to })} WHERE id = ${made}`,
        );
      for (const to of [
        { state: "cancelled", ended_at: later },
        { state: "expired", ended_at: later },
        { on_hold: true },
        { deadline: later },
        { participation_id: null },
      ])
        expect(await change(to), JSON.stringify(to)).toBe(REFUSED);
      expect(await change({ state: "collected", ended_at: THEN })).toBe(TAKEN);
    });
  });
});

describe("a buyer's final price and their purchase (0092; F09, F11)", () => {
  /** Their order's price is written. */
  const priced = async (tx: TransactionSql, placeId: string, amount: number) => {
    const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.participation WHERE id = ${placeId}`;
    await setFinalPrice(tx, await lockOrder(tx, its?.order_id ?? ""), amount, clock(THEN));
  };
  /** What a commit would say of `run`. */
  const committed = (tx: TransactionSql, run: (sp: TransactionSql) => Promise<unknown>) =>
    tried(tx, async (sp) => {
      await run(sp);
      await sp`SET CONSTRAINTS app.paid_order_place_sold, app.reservation_place_sold IMMEDIATE`;
    });

  it("are committed together, at one price, whichever is written first", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first, second } = await succeeded(tx);
      await drains(tx, plan);
      const pricedFirst = async (sp: TransactionSql) => {
        await priced(sp, first, 12_000);
        await buys(sp, plan, first);
      };
      expect(await committed(tx, pricedFirst)).toBe(TAKEN);
      const boughtFirst = async (sp: TransactionSql) => {
        await buys(sp, plan, first);
        await priced(sp, first, 12_000);
      };
      expect(await committed(tx, boughtFirst)).toBe(TAKEN);

      expect(await committed(tx, (sp) => priced(sp, first, 12_000)), "a price and no purchase").toBe(REFUSED);
      expect(await committed(tx, (sp) => buys(sp, plan, first)), "a purchase and no price").toBe(REFUSED);
      const apart = async (sp: TransactionSql) => {
        await priced(sp, first, 12_000);
        await buys(sp, plan, second);
      };
      expect(await committed(tx, apart), "each to another buyer").toBe(REFUSED);
      const dearer = async (sp: TransactionSql) => {
        await priced(sp, first, 15_000);
        await buys(sp, plan, first);
      };
      expect(await committed(tx, dearer), "at another price").toBe(REFUSED);
    });
  });
});

describe("a purchase that ends with its buyer's money (0093; F10, F14; T22)", () => {
  it("ends once their place has, whole: its unit given back and its code void", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first } = await succeeded(tx);
      const reservation = await buys(tx, plan, first);
      const [its] = await tx<{ user_id: string }[]>`SELECT user_id FROM app.participation WHERE id = ${first}`;
      const [onHand = 0, free = 0, reserved = 0, pooled = 0] = await units(tx, plan);
      const over = (leave: string) =>
        tried(tx, async (sp) => {
          if (leave !== "place") await ends(sp, first, THEN, "payment_taken_back");
          if (leave !== "unit") {
            const as = { source: "reservation", by: its?.user_id ?? "", campaign: null };
            await moves(plan, { reason: "release", delta: [0, 1, -1, 0, 0], reservation, ...as })(sp);
          }
          if (leave !== "code")
            await sp`UPDATE app.pickup_credential SET voided_at = ${THEN} WHERE reservation_id = ${reservation}`;
          if (leave !== "reservation")
            await sp`UPDATE app.reservation SET state = 'resolved', version = 2, updated_at = ${THEN}, ended_at = ${THEN}
                     WHERE id = ${reservation}`;
          await sp`SELECT app.check_reservation_whole(${reservation})`;
          if (leave === "nothing") expect(await units(sp, plan)).toEqual([onHand, free + 1, reserved - 1, pooled, 0]);
        });
      expect(await over("nothing")).toBe(TAKEN);
      for (const part of ["place", "unit", "code", "reservation"]) expect(await over(part), part).toBe(REFUSED);
      // Until the worker comes, it still holds its unit: its place alone has ended.
      const waits = tried(tx, async (sp) => {
        await ends(sp, first, THEN, "dispute");
        await sp`SELECT app.check_reservation_whole(${reservation})`;
      });
      expect(await waits).toBe(TAKEN);
    });
  });
});

describe("a plan's purchase handed over at the counter (0095; M17; T25, T39, T42)", () => {
  /** What a handover writes, but for what's left out or changed. */
  interface Handover {
    readonly at?: string;
    readonly online?: number;
    readonly counter?: number;
    readonly owing?: number;
    /** The money doesn't hear of it, or hears another time; or it alone does. */
    readonly money?: "never" | "later" | "alone";
    /** Its buyer's place ended before it, or after. */
    readonly ended?: string;
    /** Its buyer's report about it, as it stands. */
    readonly report?: "open" | "in_review";
  }
  const LATER = close(3 * MINUTE);

  /** A plan of two, whose first buyer paid 3 000 online of 12 000, and what they collect made with its price. */
  async function sold(tx: TransactionSql) {
    const { plan, first } = await succeeded(tx);
    const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.participation WHERE id = ${first}`;
    const orderId = its?.order_id ?? "";
    await setFinalPrice(tx, await lockOrder(tx, orderId), 12_000, clock(THEN));
    const reservation = await buys(tx, plan, first);
    // The seller of `moves`, who confirms it.
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES ('usr_awa', 1, ${THEN}, ${THEN})
             ON CONFLICT DO NOTHING`;
    await tx`INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
             SELECT 'grt_x', merchant_id, NULL, 'usr_awa', 'owner', ${THEN}, ${THEN}, ${THEN} FROM app.branch WHERE id = ${plan.brn}`;
    const [row] = await tx<
      { due: string }[]
    >`SELECT deadline::text AS due FROM app.reservation WHERE id = ${reservation}`;
    return { plan, first, orderId, reservation, lastDay: row?.due ?? "" };
  }
  /** Its buyer reports that it was never given to them, and Studio looks at it. */
  const reports = async (sp: TransactionSql, orderId: string, state: "open" | "in_review") => {
    const [caseId, side] = [id("cas"), id("bca")];
    const opened = { state: "open", version: 1, opened_at: THEN, updated_at: THEN };
    const [its] = await sp<{ payment_id: string; user_id: string }[]>`
      SELECT p.id AS payment_id, o.user_id FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id WHERE o.id = ${orderId}`;
    const about = { opened_by: "buyer", kind: "payment_problem", problem: "not_supplied", statement: "Rien reçu." };
    await sp`
      INSERT INTO app.support_case ${sp({ id: caseId, reference: "R5JB-7TQS", ...its, ...about, ...opened })}`;
    await sp`
      INSERT INTO app.branch_case (id, reference, case_id, merchant_id, branch_id, kind, order_id, state, version, opened_at, updated_at)
      SELECT ${side}, 'D9PL-2KXM', ${caseId}, b.merchant_id, b.id, 'dispute', o.id, 'open', 1, ${THEN}, ${THEN}
      FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${orderId}`;
    if (state === "in_review") await sp`UPDATE app.branch_case SET state = 'in_review', version = 2 WHERE id = ${side}`;
  };
  const handed =
    ({ plan, first, orderId, reservation }: Awaited<ReturnType<typeof sold>>, change: Handover = {}) =>
    async (sp: TransactionSql) => {
      const { at = THEN, online = 3_000, counter = 9_000, owing = 0, money } = change;
      if (change.ended !== undefined) await ends(sp, first, change.ended, "dispute");
      if (change.report !== undefined) await reports(sp, orderId, change.report);
      if (money !== "never")
        await sp`UPDATE app.paid_order SET handed_over_at = ${money === "later" ? LATER : at}, version = version + 1,
                                           updated_at = ${money === "later" ? LATER : at}
                 WHERE id = ${orderId}`;
      if (money !== "alone") {
        const as = { source: "branch", campaign: null, at };
        await moves(plan, { reason: "handover", delta: [-1, 0, -1, 0, 0], reservation, key: randomUUID(), ...as })(sp);
        await sp`UPDATE app.pickup_credential SET voided_at = ${at} WHERE reservation_id = ${reservation}`;
        await sp`UPDATE app.reservation SET state = 'collected', version = 2, updated_at = ${at}, ended_at = ${at}
                 WHERE id = ${reservation}`;
        await sp`
          INSERT INTO app.redemption (id, purchase_id, reservation_id, branch_id, branch_name, zone_id, zone_name, grant_id,
                                      role, paid_at_counter_xof, paid_online_xof, outstanding_xof,
                                      counter_receipt_reference, request_id, handed_over_at)
          SELECT ${id("rdm")}, p.id, ${reservation}, b.id, b.name, z.id, z.name, 'grt_x', 'owner', ${counter}, ${online},
                 ${owing}, ${counter === 0 ? null : "RECU-77"}, ${`req_${"d".repeat(22)}`}, ${at}
          FROM app.purchase p, app.branch b JOIN app.zone z ON z.id = b.zone_id
          WHERE p.reservation_id = ${reservation} AND b.id = ${plan.brn}`;
      }
      await sp`SELECT app.check_reservation_whole(${reservation})`;
      await sp`SET CONSTRAINTS app.redemption_whole, app.paid_order_place_handed IMMEDIATE`;
    };

  it("says what was paid online and at the counter, and is told to its money, both or neither", async () => {
    await rolledBack(sql, async (tx) => {
      const its = await sold(tx);
      const says = (change: Handover = {}) => tried(tx, handed(its, change));
      expect(await says()).toBe(TAKEN);
      expect(await says({ online: 0 }), "nothing paid online").toBe(REFUSED);
      expect(await says({ online: 12_000, counter: 0 }), "nothing at the counter").toBe(REFUSED);
      expect(await says({ online: 2_000, owing: 1_000 }), "something owing").toBe(REFUSED);
      expect(await says({ money: "never" }), "its money not told").toBe(REFUSED);
      expect(await says({ money: "later" }), "its money told of another time").toBe(REFUSED);
      expect(await says({ money: "alone" }), "its money alone").toBe(REFUSED);
      expect(await says({ report: "open" }), "its buyer reported on it").toBe(REFUSED);
      expect(await says({ report: "in_review" }), "Studio looks at the report").toBe(REFUSED);
    });
  });

  it("is taken after its last day, and never once its buyer's money went back (FQ135; F10)", async () => {
    await rolledBack(sql, async (tx) => {
      const its = await sold(tx);
      const [day] = await tx<
        { after: string }[]
      >`SELECT (${its.lastDay}::timestamptz + interval '1 day')::text AS after`;
      expect(await tried(tx, handed(its, { at: day?.after ?? "" }))).toBe(TAKEN);
      expect(await tried(tx, handed(its, { ended: close(MINUTE) })), "ended before").toBe(REFUSED);
      expect(await tried(tx, handed(its, { ended: THEN })), "ended at that instant").toBe(REFUSED);
      expect(await tried(tx, handed(its, { ended: LATER })), "ended since").toBe(TAKEN);
    });
  });
});

describe("a piece its shop can't supply (0096; F12; FQ140)", () => {
  it("is said once, with why, of the place that ends so and of its own purchase, and is kept", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first, second } = await succeeded(tx);
      const [mine, theirs] = [await buys(tx, plan, first), await buys(tx, plan, second)];
      const says = (change: Json = {}, { reservation = mine, because = "not_supplied" } = {}) =>
        tried(tx, async (sp) => {
          if (because !== "goes on") await ends(sp, first, THEN, because);
          const [purchase] = await sp<{ purchase_id: string }[]>`
            SELECT id AS purchase_id FROM app.purchase WHERE reservation_id = ${reservation}`;
          const word = {
            ...{
              ...purchase,
              participation_id: first,
              reason: "Cassé",
              said_by: "usr_awa",
              request_id: `req_${"e".repeat(22)}`,
            },
            ...{ said_at: THEN, ...change },
          };
          if (change["reason"] !== null) await sp`INSERT INTO app.not_supplied ${sp(word)}`;
          await sp`SET CONSTRAINTS app.participation_unsupplied IMMEDIATE`;
        });
      expect(await says()).toBe(TAKEN);
      expect(await says({ reason: null }), "without a word").toBe(REFUSED);
      expect(await says({ reason: null }, { because: "dispute" }), "ended otherwise").toBe(TAKEN);
      expect(await says({}, { because: "dispute" }), "ended otherwise, and said").toBe(REFUSED);
      expect(await says({}, { because: "goes on" }), "a place that goes on").toBe(REFUSED);
      expect(await says({}, { reservation: theirs }), "another's purchase").toBe(REFUSED);
      expect(await says({ participation_id: second }, { reservation: theirs }), "another's place").toBe(REFUSED);
      expect(await says({ said_at: close(MINUTE) }), "said at another time").toBe(REFUSED);
      for (const reason of ["", " Cassé", "a".repeat(301)]) expect(await says({ reason }), reason).toBe(CHECK);
      expect(await says({ request_id: "x" })).toBe(CHECK);

      await ends(tx, first, THEN, "not_supplied");
      await tx`INSERT INTO app.not_supplied (participation_id, purchase_id, reason, said_by, request_id, said_at)
               SELECT ${first}, id, 'Cassé', 'usr_awa', ${`req_${"e".repeat(22)}`}, ${THEN}
               FROM app.purchase WHERE reservation_id = ${mine}`;
      expect(await tried(tx, (sp) => sp`UPDATE app.not_supplied SET reason = 'Perdu'`)).toBe(REFUSED);
      expect(await tried(tx, (sp) => sp`DELETE FROM app.not_supplied`)).toBe(REFUSED);
      expect(await tried(tx, (sp) => sp`TRUNCATE app.not_supplied`)).toBe(REFUSED);
    });
  });
});

describe("the units a plan keeps for its buyers (T22)", () => {
  const kept = async (tx: TransactionSql, plan: Plan) => {
    const [one] = await tx<{ units: number | null }[]>`SELECT app.units_kept(${plan.planId}) AS units`;
    return one?.units;
  };

  it("are one for each who counted, until their purchase holds it or their money goes back", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, counted } = await closing(tx, 3);
      expect(await kept(tx, plan)).toBeNull();
      await wholly(tx, plan, close(), 3, 12_000);
      const [first = "", second = "", third = ""] = counted;
      expect(await kept(tx, plan)).toBe(3);
      await buys(tx, plan, first);
      expect(await kept(tx, plan)).toBe(2);
      await ends(tx, second, THEN, "payment_taken_back");
      expect(await kept(tx, plan)).toBe(1);
      // Two of the three left are nobody's now: the one never taken, and the second buyer's.
      await drains(tx, plan);
      expect(await units(tx, plan)).toEqual([6, 4, 1, 1, 0]);
      await drains(tx, plan);
      expect(await units(tx, plan)).toEqual([6, 4, 1, 1, 0]);
      await buys(tx, plan, third);
      expect([await kept(tx, plan), await units(tx, plan)]).toEqual([0, [6, 4, 2, 0, 0]]);
    });
  });

  it("are none for a plan that had too few, nor for one its shop cancelled", async () => {
    await rolledBack(sql, async (tx) => {
      const few = await closing(tx, 1, { minimum: 2 });
      await wholly(tx, few.plan, close(), 1, null);
      const cancelled = await closing(tx, 1);
      await plantEnd(tx, {
        campaignId: cancelled.plan.planId,
        at: close(-MINUTE),
        by: "usr_awa",
        change: { confirmed: 1 },
      });
      for (const { plan } of [few, cancelled]) {
        expect(await kept(tx, plan)).toBe(0);
        await drains(tx, plan);
        expect(await units(tx, plan)).toEqual([6, 6, 0, 0, 0]);
      }
    });
  });

  it("go to a purchase of this plan alone, one by one, by whoever published it", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first } = await succeeded(tx);
      const other = await succeeded(tx);
      const [mine, theirs] = [id("rsv"), id("rsv")];
      await row(first, { id: mine })(tx);
      await row(other.first, { id: theirs })(tx);
      const allots = (move: Move) => tried(tx, moves(plan, { reservation: mine, ...move }));
      expect(await allots({})).toBe(TAKEN);
      for (const [move, answer] of [
        // Another plan's purchase, or this one's from another plan's pool.
        [{ reservation: theirs }, REFUSED],
        [{ campaign: other.plan.planId }, REFUSED],
        [{ by: "usr_moussa" }, REFUSED],
        // Any other shape of it.
        [{ delta: [0, 0, 2, -2, 0] }, REFUSED],
        [{ delta: [0, 1, 0, -1, 0] }, REFUSED],
        [{ delta: [1, 1, 1, -1, 0] }, CHECK],
        [{ delta: [-1, -1, 1, -1, 0] }, CHECK],
        [{ delta: [-1, 0, 1, -1, 1] }, CHECK],
        [{ delta: [0, -1, 1, 0, 0] }, CHECK],
        [{ reservation: null }, CHECK],
        [{ campaign: null }, REFUSED],
        [{ source: "reservation" }, CHECK],
        [{ source: "branch" }, CHECK],
      ] as const satisfies readonly (readonly [Move, string])[])
        expect(await allots(move), JSON.stringify(move)).toBe(answer);
      // Once each, while the plan still has units.
      await moves(plan, { reservation: mine })(tx);
      expect(await allots({})).toBe(TWICE);
    });
  });

  it("aren't those of its shop's other plan of the same product", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first } = await succeeded(tx);
      const planId = id("pl");
      await published(tx, plan, { simulated: true }, planId);
      const other = { ...plan, planId };
      await moves(other, { reason: "pool", delta: [0, -2, 0, 2, 0], reservation: null, key: KEY })(tx);
      const [mine, theirs] = [
        await placed(tx, other, close(-9 * MINUTE), close(-8 * MINUTE)),
        await placed(tx, other, close(-9 * MINUTE), close(-8 * MINUTE)),
      ];
      await wholly(tx, other, close(), 2, 12_000);
      const reservation = id("rsv");
      await row(mine, { id: reservation })(tx);
      expect(await tried(tx, moves(plan, { reservation }))).toBe(REFUSED);
      expect(await tried(tx, moves(other, { reservation }))).toBe(TAKEN);
      expect(theirs).not.toBe(first);
    });
  });

  it("aren't given back while a buyer who counted has none yet, and none is taken beyond them", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first } = await succeeded(tx);
      const back = (count: number) =>
        tried(tx, moves(plan, { reason: "unpool", delta: [0, count, 0, -count, 0], reservation: null }));
      expect([await back(1), await back(2), await back(3)]).toEqual([REFUSED, TAKEN, REFUSED]);
      await buys(tx, plan, first);
      expect([await back(1), await back(2), await back(3)]).toEqual([REFUSED, TAKEN, REFUSED]);
    });
  });
});

describe("a purchase whose shop is short of its product (spec §9)", () => {
  const settled = (tx: TransactionSql, plan: Plan) =>
    sqlState(tx, (sp) => sp`SELECT app.check_stock_exceptions(${plan.brn}, ${plan.vrt}, 'new')`);
  const opened = async (tx: TransactionSql, plan: Plan, reservations: readonly string[]) => {
    const exception = id("sex");
    const [move] = await tx<{ id: string }[]>`
      SELECT id FROM app.stock_move WHERE branch_id = ${plan.brn} ORDER BY version_after DESC LIMIT 1`;
    await tx`INSERT INTO app.stock_exception (id, branch_id, variant_id, condition, opened_by, opened_at)
             VALUES (${exception}, ${plan.brn}, ${plan.vrt}, 'new', ${move?.id ?? ""}, ${THEN})`;
    for (const reservation of reservations)
      await tx`INSERT INTO app.stock_exception_reservation (exception_id, reservation_id)
               VALUES (${exception}, ${reservation})`;
  };
  /** The shop counts one unit, when it has promised two. */
  const lost: Move = { reason: "count", delta: [-5, -4, 0, 0, 1], campaign: null, source: "branch", key: KEY };

  it("is made all the same, and named by the exceptions opened once it was held", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first, second } = await succeeded(tx);
      await drains(tx, plan);
      const held = await buys(tx, plan, first);
      await moves(plan, lost)(tx);
      expect(await settled(tx, plan)).toBe(REFUSED);
      expect(
        await tried(tx, async (sp) => {
          await opened(sp, plan, []);
          await sp`SELECT app.check_stock_exceptions(${plan.brn}, ${plan.vrt}, 'new')`;
        }),
        "without the one it held",
      ).toBe(REFUSED);
      await opened(tx, plan, [held]);
      expect(await settled(tx, plan)).toBe(TAKEN);
      const after = await buys(tx, plan, second);
      expect(await units(tx, plan)).toEqual([1, 0, 2, 0, 1]);
      expect(await settled(tx, plan)).toBe(TAKEN);
      await tx`SELECT app.check_reservation_whole(${after})`;
    });
  });

  it("still lets the shop count a product Studio has since archived, while a buyer waits for one", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, first, second } = await succeeded(tx);
      await drains(tx, plan);
      for (const place of [first, second]) await buys(tx, plan, place);
      expect(await units(tx, plan)).toEqual([6, 4, 2, 0, 0]);
      await tx`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${plan.vrt}`;
      const said = (reason: string, delta: Move["delta"] & {}) =>
        tried(tx, moves(plan, { reason, delta, campaign: null, source: "branch", key: KEY }));
      expect(await said("count", [-1, -1, 0, 0, 0])).toBe(TAKEN);
      expect(await said("discrepancy", [-1, -1, 0, 0, 0])).toBe(TAKEN);
      expect(await said("received", [1, 1, 0, 0, 0])).toBe(REFUSED);
      expect(await said("shelf_sale", [-1, -1, 0, 0, 0])).toBe(REFUSED);
    });
  });
});
