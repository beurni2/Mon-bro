// No payout above what the partner pays at once where the shop's account is (spec §16, §40; S11; T38, T40, T42, T43, T54;
// FQ21, FQ124; docs/plans/stage-4-payout-ceilings.md): it would refuse it whole, day after day, a larger one each time. The
// preparation shares a branch's sales out between as many as it takes, one that waits already included, and Studio reads
// how often their money was refused. services/api/src/money/payout-parts.test.ts has the sharing out alone.
import type { PayoutNetwork } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { AT } from "../db/pack-rows.ts";
import { ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { verifiedAccount } from "./payout-rows.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutsOf,
  prepare,
  preview,
  send,
  sendNow,
  sold,
  type PaidShop,
  type SeenPayout,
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

/** What the partner's contract says it pays at once, network by network. */
const names = (world: PaymentWorld, ceilings: Readonly<Record<string, number | null>>): void => {
  const payoutNetworks: PayoutNetwork[] = Object.entries(ceilings).map(([id, mostXof]) => ({ id, name: id, mostXof }));
  Object.assign(world.partner, { payoutNetworks });
};
/** It turns down a payout above that, whether its contract told us or not. */
function turnsDownAbove(world: PaymentWorld, most: number): void {
  const partner = { ...world.partner };
  world.partner.submitPayout = (instruction) =>
    instruction.amount > most
      ? Promise.resolve({ movements: [], declined: "ABOVE_THE_CEILING", raw: "a test's refusal" })
      : partner.submitPayout(instruction);
}

/** Sales of `shop` at these sums, collected in this order. */
async function sells(world: PaymentWorld, shop: PaidShop, sums: readonly number[]) {
  const sales = [];
  for (const xof of sums) {
    sales.push(await sold(world, shop, xof));
    world.clock.advance(MINUTE);
  }
  return sales;
}
type Sales = Awaited<ReturnType<typeof sells>>;
/** The payouts of `shop` in one state, each by its sales' sums. */
const shared = async (world: PaymentWorld, shop: PaidShop, sales: Sales, state = "preparing"): Promise<number[][]> =>
  (await payoutsOf(world, shop))
    .filter((payout) => payout.state === state)
    .map(({ pays }) => pays.map((order) => sales.find((sale) => sale.order === order)?.xof ?? 0));
const waiting = async (world: PaymentWorld, shop: PaidShop) =>
  (await payoutsOf(world, shop)).filter(({ state }) => state === "preparing");
const ids = (payouts: readonly SeenPayout[]) => payouts.map(({ id }) => id);
/** What Studio reads of each payout there is to send, in its list. */
const toSend = async (world: PaymentWorld, finance: string, shop: PaidShop): Promise<Json[]> =>
  readAs(
    "listStudioPayouts",
    await ask(world, finance, "GET", `/v1/studio/payouts?state=preparing&branch_id=${shop.branch}`),
  )["items"] as Json[];
const page = async (world: PaymentWorld, finance: string, id: string): Promise<Json> =>
  readAs("getStudioPayout", await ask(world, finance, "GET", `/v1/studio/payouts/${id}`));

describe("a branch's sales, under what the partner pays at once", () => {
  it(
    "go in as many payouts as it takes, one above it alone, and every one is paid",
    trial(async (world) => {
      names(world, { reseau_a: 12_000 });
      turnsDownAbove(world, 15_000);
      const finance = await someone(world, "finance");
      const shop = await paidShop(world);
      const sales = await sells(world, shop, [9_000, 15_000, 2_000, 7_000, 4_000]);
      await world.pass(HELD_FOR);
      await prepare(world);
      expect(await shared(world, shop, sales)).toEqual([[9_000, 2_000], [15_000], [7_000, 4_000]]);
      // Twice changes nothing.
      const before = await payoutsOf(world, shop);
      await prepare(world);
      expect(await payoutsOf(world, shop)).toEqual(before);
      const read = await preview(world, finance, ids(before));
      expect(read).toMatchObject({ left_out: [], total_xof: 37_000 });
      expect((await send(world, finance, read["preview_id"])).statusCode).toBe(201);
      await world.pass(MINUTE);
      expect((await payoutsOf(world, shop)).map(({ state, amount }) => [state, amount]).sort()).toEqual([
        ["confirmed", 11_000],
        ["confirmed", 11_000],
        ["confirmed", 15_000],
      ]);
    }),
  );

  it(
    "are cut the next morning when one waits above it, those that fit staying where they are",
    trial(async (world) => {
      names(world, { reseau_a: null });
      const finance = await someone(world, "finance");
      const shop = await paidShop(world);
      const sales = await sells(world, shop, [15_000, 9_000, 4_000]);
      await world.pass(HELD_FOR);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      expect(await shared(world, shop, sales)).toEqual([[15_000, 9_000, 4_000]]);
      // The partner names its ceiling, or lowers it.
      names(world, { reseau_a: 20_000 });
      const read = await preview(world, finance, [payout.id]);
      await prepare(world);
      expect(await shared(world, shop, sales)).toEqual([[15_000, 4_000], [9_000]]);
      const [first] = await waiting(world, shop);
      expect(first).toMatchObject({ id: payout.id, reference: payout.reference });
      // What was read before leaves no more: exactly what's read leaves, or nothing (FQ124).
      expect(await refusal(send(world, finance, read["preview_id"]))).toEqual([409, "PREVIEW_STALE"]);
      expect(world.askedOut).toEqual([]);
      // A new sale goes where there's room for it.
      const more = [...sales, ...(await sells(world, shop, [10_000]))];
      await world.pass(HELD_FOR);
      await prepare(world);
      expect(await shared(world, shop, more)).toEqual([
        [15_000, 4_000],
        [9_000, 10_000],
      ]);
      await sendNow(world, finance, ids(await waiting(world, shop)));
      await world.pass(MINUTE);
      expect(await shared(world, shop, more, "confirmed")).toEqual([
        [15_000, 4_000],
        [9_000, 10_000],
      ]);
    }),
  );

  it(
    "have the ceiling of the network the shop's account is on now, and none when the partner names none",
    trial(async (world) => {
      names(world, { reseau_a: 12_000, reseau_b: null, reseau_c: 24_000 });
      const on = async (network: string) => {
        const shop = await paidShop(world, { account: false });
        await world.sql.begin((tx) => verifiedAccount(tx, shop.merchant, AT, network));
        return shop;
      };
      const shops = [await on("reseau_a"), await on("reseau_b"), await on("reseau_c"), await on("reseau_d")] as const;
      const all: Sales[] = [];
      for (const shop of shops) all.push(await sells(world, shop, [9_000, 9_000, 9_000]));
      await world.pass(HELD_FOR);
      await prepare(world);
      expect(await Promise.all(shops.map((shop, at) => shared(world, shop, all[at] ?? [])))).toEqual([
        [[9_000], [9_000], [9_000]],
        [[9_000, 9_000, 9_000]],
        [[9_000, 9_000], [9_000]],
        // One its contract no longer names: nothing is known of it.
        [[9_000, 9_000, 9_000]],
      ]);
      // The first gives an account on another network: once its 72 hours have passed, that network's ceiling is the one.
      const [first] = shops;
      const given = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
      await world.sql.begin(async (tx) => {
        await tx`UPDATE app.payout_account SET replaced_at = ${given}, version = version + 1
                 WHERE merchant_id = ${first.merchant} AND replaced_at IS NULL`;
        await verifiedAccount(tx, first.merchant, given, "reseau_b");
      });
      await world.pass(3 * DAY + HOUR);
      await prepare(world);
      expect(await shared(world, first, all[0] ?? [])).toEqual([[9_000, 9_000, 9_000]]);
    }),
  );

  it(
    "aren't cut by another partner's ceiling, nor while this server speaks to none",
    trial(async (world) => {
      names(world, { reseau_a: 9_000 });
      const shop = await paidShop(world);
      const sales = await sells(world, shop, [9_000, 9_000]);
      await world.pass(HELD_FOR);
      for (const knows of [
        {},
        { partner: { ...world.partner, provider: "another" } },
        { partner: { ...world.partner, environment: "another" } },
      ]) {
        await prepare(world, knows);
        expect(await shared(world, shop, sales)).toEqual([[9_000, 9_000]]);
      }
      await prepare(world);
      expect(await shared(world, shop, sales)).toEqual([[9_000], [9_000]]);
    }),
  );
});

describe("money the partner refused before (S11; T34, T41)", () => {
  it(
    "is said while its next payout is prepared, and is paid once the ceiling is known",
    trial(async (world) => {
      names(world, { reseau_a: null });
      turnsDownAbove(world, 20_000);
      const finance = await someone(world, "finance");
      const shop = await paidShop(world);
      const sales = await sells(world, shop, [15_000, 15_000]);
      await world.pass(HELD_FOR);
      // Refused for its sum: its sales are in the next morning's, day after day.
      for (const before of [0, 1]) {
        await prepare(world);
        const [payout, ...others] = await waiting(world, shop);
        expect(others).toEqual([]);
        expect(await toSend(world, finance, shop)).toMatchObject([{ id: payout?.id, refused_before: before }]);
        expect(await page(world, finance, payout?.id ?? "")).toMatchObject({ refused_before: before });
        expect((await preview(world, finance, [payout?.id ?? ""]))["payouts"]).toMatchObject([
          { id: payout?.id, refused_before: before },
        ]);
        await sendNow(world, finance, [payout?.id ?? ""]);
        // On its way, then refused, it's no longer said: its own state is.
        expect(await page(world, finance, payout?.id ?? "")).not.toHaveProperty("refused_before");
        await world.pass(HOUR);
        const refused = await page(world, finance, payout?.id ?? "");
        expect(refused).toMatchObject({ state: "refused", refusal: "other", amount_xof: 30_000 });
        expect(refused).not.toHaveProperty("refused_before");
      }
      names(world, { reseau_a: 20_000 });
      const more = [...sales, ...(await sells(world, shop, [5_000]))];
      await world.pass(HELD_FOR);
      await prepare(world);
      expect(await shared(world, shop, more)).toEqual([[15_000, 5_000], [15_000]]);
      // The sale that met the most of them says it for its payout: the third was refused nothing.
      expect((await toSend(world, finance, shop)).map((row) => row["refused_before"])).toEqual([2, 2]);
      await sendNow(world, finance, ids(await waiting(world, shop)));
      await world.pass(MINUTE);
      expect(await shared(world, shop, more, "confirmed")).toEqual([[15_000, 5_000], [15_000]]);
    }),
  );
});
