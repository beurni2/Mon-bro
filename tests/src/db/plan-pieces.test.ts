// How many pieces of a Plan d'offre a buyer takes is held by db/migrations/0110_plan_pieces.sql, whatever the API sends
// (the founder, 30 December 2026; ADR-095, FQ160; T22, T24, T31 to T33, T36, T37; docs/plans/stage-6-plan-pieces.md): never
// more than the shop allowed when it published, nor all together more than the plan has; a quote, a place and a purchase
// say the same number; and the plan's count, its price and its shop's units go by pieces. A place of one piece is held by
// ./participations.test.ts, ./campaign-close.test.ts and ./plan-purchases.test.ts. Each test writes its own rows, in a
// transaction that is rolled back.
import { randomBytes } from "node:crypto";
import { drainPool, fakeClock, lockLine, makePurchase, pickupKeys } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { confirmPlace } from "../pro/campaign-rows.ts";
import { randomId as id } from "../random.ts";
import {
  clock,
  close,
  decided,
  ends,
  MINUTE,
  placed,
  PLACES,
  type Plan,
  planned,
  setAside,
  wholly,
} from "./campaign-stand.ts";

const sql = appSql(3);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const REFUSED = "23000";
const CHECK = "23514";
const TAKEN = "none";
const KEYS = pickupKeys(randomBytes(32));
/** When the purchases are made. */
const THEN = close(2 * MINUTE);
type Row = Readonly<Record<string, unknown>>;

/** Four pieces, three at most for each buyer: 15 000, 12 000 from two. */
const several = (tx: TransactionSql, change: Row = {}) => planned(tx, { max_each: 3, ...change });
const paid = (tx: TransactionSql, plan: Plan, pieces: number) =>
  placed(tx, plan, close(-9 * MINUTE), close(-8 * MINUTE), pieces);
/** Tried, and undone when it's taken. */
const tried = (tx: TransactionSql, run: (sp: TransactionSql) => Promise<unknown>) =>
  sqlState(tx, async (sp) => {
    await run(sp);
    throw Object.assign(new Error("undone"), { code: TAKEN });
  });

describe("how many pieces a buyer may take (app.campaign, app.campaign_quote; T31, T33)", () => {
  it("is the plan's own term: one unless it says more, never more than it has, and never changed", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx);
      const [row] = await tx`SELECT max_each FROM app.campaign WHERE id = ${plan.planId}`;
      expect(row).toEqual({ max_each: 1 });
      expect(await tried(tx, (sp) => sp`UPDATE app.campaign SET max_each = 2 WHERE id = ${plan.planId}`)).toBe(REFUSED);
    });
    for (const [most, answer] of [
      [0, CHECK],
      [1, TAKEN],
      [PLACES, TAKEN],
      [PLACES + 1, CHECK],
    ] as const)
      await rolledBack(sql, async (tx) => {
        expect(await tried(tx, (sp) => planned(sp, { max_each: most })), String(most)).toBe(answer);
      });
  });

  it("holds what they read: every amount is for their pieces, and never for more of them", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await several(tx);
      const first = await placed(tx, plan, close(-20 * MINUTE), undefined, 3);
      const [read] = await tx<Record<string, unknown>[]>`
        SELECT q.* FROM app.campaign_quote q JOIN app.participation p ON p.quote_id = q.id WHERE p.id = ${first}`;
      expect(read).toMatchObject({ quantity: 3, due_now_xof: "9000", maximum_xof: "45000" });
      const says = (change: Row) =>
        tried(tx, (sp) => sp`INSERT INTO app.campaign_quote ${sp({ ...read, id: id("cqt"), ...change })}`);
      expect(await says({})).toBe(TAKEN);
      expect(await says({ provisional_xof: 36_000 })).toBe(TAKEN);
      for (const [name, change] of Object.entries({
        "another number of pieces": { quantity: 2 },
        "one more than it allows": {
          ...{ quantity: 4, due_now_xof: 12_000, maximum_xof: 60_000, provisional_xof: 60_000 },
        },
        "one piece's deposit": { due_now_xof: 3_000 },
        "one piece's highest price": { maximum_xof: 15_000, provisional_xof: 15_000 },
        "less than its lowest price for as many": { provisional_xof: 35_999 },
      }))
        expect(await says(change), name).toBe(REFUSED);
      expect(await says({ quantity: 0 })).not.toBe(TAKEN);
    });
  });
});

describe("a place for several pieces (app.participation; T24, T37)", () => {
  it("is for those of its quote, for good", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await several(tx);
      const its = await placed(tx, plan, close(-20 * MINUTE), undefined, 2);
      const changes = (quantity: number) =>
        tried(
          tx,
          (sp) => sp`UPDATE app.participation SET quantity = ${quantity}, version = version + 1 WHERE id = ${its}`,
        );
      expect([await changes(1), await changes(3)]).toEqual([REFUSED, REFUSED]);
      // The same place for another number than its quote's: the quote, the order and all else are its own.
      const [row] = await tx<Record<string, unknown>[]>`SELECT * FROM app.participation WHERE id = ${its}`;
      await ends(tx, its, close(-20 * MINUTE), "payment_failed");
      const again = (quantity: number) =>
        sqlState(tx, (sp) => sp`INSERT INTO app.participation ${sp({ ...row, id: id("par"), quantity })}`);
      // The right number gets as far as the quote, which was used once already.
      expect([await again(1), await again(3), await again(2)]).toEqual([REFUSED, REFUSED, "23505"]);
    });
  });

  it("takes all of its pieces or none: those held and those paid count for as many as they are", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await several(tx);
      const [from, over] = [close(-20 * MINUTE), close(-15 * MINUTE)];
      const comes = (pieces: number, at = from) => tried(tx, (sp) => placed(sp, plan, at, undefined, pieces));
      await placed(tx, plan, from, close(-19 * MINUTE), 1);
      expect([await comes(3), await comes(2)]).toEqual([TAKEN, TAKEN]);
      const held = await placed(tx, plan, from, undefined, 2);
      expect([await comes(3), await comes(2), await comes(1)]).toEqual([REFUSED, REFUSED, TAKEN]);
      // Once its five minutes are over, its two are free again.
      expect(await comes(3, over)).toBe(TAKEN);
      await placed(tx, plan, over, undefined, 2);
      // Its buyer paid after all: one piece is left, and theirs are two (T35).
      const late = close(-14 * MINUTE);
      expect(await tried(tx, (sp) => confirmPlace(sp, held, clock(late)))).toBe(REFUSED);
    });
  });
});

describe("what the server of before ADR-095 writes, while the new one starts (T59)", () => {
  it("is a quote and a place of one piece, though it names no number", async () => {
    const unsaid = (row: Row = {}): Row =>
      Object.fromEntries(Object.entries(row).filter(([column]) => column !== "quantity"));
    for (const [pieces, answer] of [
      // As far as the quote, which was used once already: all the rest is right.
      [1, "23505"],
      [2, REFUSED],
    ] as const)
      await rolledBack(sql, async (tx) => {
        const its = await placed(tx, await several(tx), close(-20 * MINUTE), undefined, pieces);
        const [quote] = await tx<Row[]>`
          SELECT q.* FROM app.campaign_quote q JOIN app.participation p ON p.quote_id = q.id WHERE p.id = ${its}`;
        const [place] = await tx<Row[]>`SELECT * FROM app.participation WHERE id = ${its}`;
        await ends(tx, its, close(-20 * MINUTE), "payment_failed");
        const reads = (row: Row) => tried(tx, (sp) => sp`INSERT INTO app.campaign_quote ${sp(row)}`);
        expect(await reads({ ...unsaid(quote), id: id("cqt") })).toBe(pieces === 1 ? TAKEN : REFUSED);
        const takes = { ...unsaid(place), id: id("par") };
        expect(await sqlState(tx, (sp) => sp`INSERT INTO app.participation ${sp(takes)}`)).toBe(answer);
      });
  });
});

describe("what a plan ends with (app.campaign_end; T36)", () => {
  it("counts the pieces, and its price is the one for as many", async () => {
    await rolledBack(sql, async (tx) => {
      const steps = [
        [1, 15_000],
        [3, 13_000],
        [4, 12_000],
      ].map(([threshold, price]) => ({ threshold, price }));
      const plan = await several(tx, { tiers: tx.json(steps) });
      for (const pieces of [2, 1]) await paid(tx, plan, pieces);
      for (const [confirmed, price] of [
        [2, 15_000],
        [2, 13_000],
        [3, 15_000],
        [3, 12_000],
        [4, 12_000],
        [3, null],
      ] as const)
        expect(await sqlState(tx, (sp) => decided(sp, plan, close(), confirmed, price)), String(price)).toBe(REFUSED);
      await wholly(tx, plan, close(), 3, 13_000);
    });
  });

  it("meets its minimum by the pieces, and not by the buyers (T31)", async () => {
    await rolledBack(sql, async (tx) => {
      const [alone, few] = [await several(tx, { minimum: 3 }), await several(tx, { minimum: 3 })];
      await paid(tx, alone, 3);
      await wholly(tx, alone, close(), 3, 12_000);
      for (const pieces of [1, 1]) await paid(tx, few, pieces);
      expect(await sqlState(tx, (sp) => decided(sp, few, close(), 2, 12_000))).toBe(REFUSED);
      await wholly(tx, few, close(), 2, null);
    });
  });
});

describe("the purchase of several pieces (T22, T36)", () => {
  /** A plan whose four pieces are set aside, decided at 12 000 with a buyer of two and one of one. */
  async function succeeded(tx: TransactionSql) {
    const plan = await several(tx);
    await setAside(tx, plan, plan.planId);
    const [two, one] = [await paid(tx, plan, 2), await paid(tx, plan, 1)];
    await wholly(tx, plan, close(), 3, 12_000);
    return { plan, two, one };
  }
  const lineOf = (tx: TransactionSql, { brn, vrt }: Plan) =>
    lockLine(tx, { branchId: brn, variantId: vrt, condition: "new" });
  const units = async (tx: TransactionSql, plan: Plan) => {
    const line = await lineOf(tx, plan);
    return [line.on_hand, line.free, line.reserved, line.pooled];
  };
  const buys = async (tx: TransactionSql, plan: Plan, placeId: string) =>
    makePurchase(tx, await lineOf(tx, plan), placeId, { keys: KEYS, clock: fakeClock(THEN), now: clock(THEN) });
  const kept = async (tx: TransactionSql, plan: Plan) => {
    const [row] = await tx<{ units: number }[]>`SELECT app.units_kept(${plan.planId}) AS units`;
    return row?.units;
  };

  it("holds as many units of the plan's pool, at its price for each, with the rest of their money to pay", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, two, one } = await succeeded(tx);
      expect([await kept(tx, plan), await units(tx, plan)]).toEqual([3, [6, 2, 0, 4]]);
      await drainPool(tx, await lineOf(tx, plan), plan.planId, clock(THEN));
      expect(await units(tx, plan)).toEqual([6, 3, 0, 3]);
      const made = await buys(tx, plan, two);
      expect([await kept(tx, plan), await units(tx, plan)]).toEqual([1, [6, 3, 2, 1]]);
      const [its] = await tx`
        SELECT r.quantity, r.unit_price_xof::int AS each, r.total_xof::int AS total, p.amount_due_xof::int AS due
        FROM app.reservation r JOIN app.purchase p ON p.reservation_id = r.id WHERE r.id = ${made}`;
      expect(its).toEqual({ quantity: 2, each: 12_000, total: 24_000, due: 18_000 });
      expect(await sqlState(tx, (sp) => sp`SELECT app.check_reservation_whole(${made})`)).toBe(TAKEN);
      await buys(tx, plan, one);
      expect([await kept(tx, plan), await units(tx, plan)]).toEqual([0, [6, 3, 3, 0]]);
    });
  });

  it("is for all of their pieces, never more nor fewer, and the plan gives back none it still keeps", async () => {
    await rolledBack(sql, async (tx) => {
      const { plan, two } = await succeeded(tx);
      const [terms] = await tx<Record<string, unknown>[]>`
        SELECT r.user_id, c.branch_id, c.registration_id, c.variant_id, c.catalog_version, c.condition,
               c.pickup_until AS deadline, c.pickup_address, c.pickup_landmark
        FROM app.participation r JOIN app.campaign c ON c.id = r.campaign_id WHERE r.id = ${two}`;
      const reserves = (quantity: number, total = quantity * 12_000, reservation = id("rsv")) =>
        tried(tx, (sp) => insert(sp, quantity, total, reservation));
      const insert = (sp: TransactionSql, quantity: number, total: number, reservation: string) =>
        sp`INSERT INTO app.reservation ${sp({
          ...{ id: reservation, source: "campaign", participation_id: two, ...terms, pickup_hours: sp.json([]) },
          ...{ alternative: false, quantity, unit_price_xof: 12_000, fees: sp.json([]), total_xof: total },
          ...{ state: "reserved", on_hold: false, version: 1, created_at: THEN, updated_at: THEN },
        })}`;
      expect([await reserves(1), await reserves(3), await reserves(2)]).toEqual([REFUSED, REFUSED, TAKEN]);
      expect(await reserves(2, 12_000)).not.toBe(TAKEN);
      const reservation = id("rsv");
      await insert(tx, 2, 24_000, reservation);
      /** What moves from the plan's pool to it, or back to free stock. */
      const moves = (reason: "allot" | "unpool", many: number) =>
        tried(tx, async (sp) => {
          const [free, reserved] = reason === "allot" ? [0, many] : [many, 0];
          await sp`
            INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                        reserved_delta, pooled_delta, uncovered_delta, on_hand_after, free_after,
                                        reserved_after, pooled_after, uncovered_after, version_after, source,
                                        recorder_id, campaign_id, reservation_id, request_id, recorded_at)
            SELECT ${id("smv")}, branch_id, variant_id, condition, ${reason}, 0, ${free}, ${reserved}, ${-many}, 0,
                   on_hand, free + ${free}, reserved + ${reserved}, pooled - ${many}, uncovered, version + 1, 'campaign',
                   'usr_awa', ${plan.planId}, ${reason === "allot" ? reservation : null}, ${`req_${"c".repeat(22)}`},
                   ${THEN}
            FROM app.branch_stock WHERE branch_id = ${plan.brn} AND variant_id = ${plan.vrt}`;
        });
      expect([await moves("allot", 1), await moves("allot", 3), await moves("allot", 2)]).toEqual([
        ...[REFUSED, REFUSED, TAKEN],
      ]);
      // Four set aside, two of them this reservation's and one the other buyer's: one is nobody's, beside theirs.
      expect([await moves("unpool", 4), await moves("unpool", 3)]).toEqual([REFUSED, TAKEN]);
    });
  });
});
