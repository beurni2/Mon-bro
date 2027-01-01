// A buyer's place in a Plan d'offre holds the shape db/migrations/0083_participation.sql gives it, whatever the API sends
// (spec §11, §13; F01, F02, A11; T32 to T35, T37, T44): taken while the plan is open, by a quote of its own buyer's that
// still holds, beside an order at the same terms; one for each buyer; never more than the plan has, counted under its
// lock; confirmed once its order is paid, and ended once. A plan's order comes with its place, and is paid with the money
// its plan said it takes. Each test writes its own rows, in a transaction that is rolled back.
import {
  endOrder,
  lockOrder,
  openOrder,
  recordDebit,
  startPayment,
  type OrderTerms,
  type ServerNow,
} from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { taken } from "../money/orders.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { plantEnd } from "../pro/campaign-rows.ts";
import { randomId as id } from "../random.ts";
import { day, PLACES, published, stand, type Stand } from "./campaign-stand.ts";
import { AT } from "./pack-rows.ts";

const sql = appSql(3);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const CHECK = "23514";
const FOREIGN = "23503";
const TWICE = "23505";
const REFUSED = "23000";
const TAKEN = "none";
const MINUTE = 60_000;
type Row = Readonly<Record<string, unknown>>;

/** `ms` milliseconds into the plan, which opens at `AT`: as text, and as the server's clock says it. */
const after = (ms: number) => day(0, ms);
const clock = (at: string) => ({ epochMicroseconds: BigInt(Date.parse(at)) * 1000n }) as ServerNow;

interface Plan extends Stand {
  readonly planId: string;
}
async function planned(tx: TransactionSql, change: Row = {}): Promise<Plan> {
  const [at, planId] = [await stand(tx), id("pl")];
  await published(tx, at, { simulated: true, ...change }, planId);
  return { ...at, planId };
}
async function buyer(tx: TransactionSql): Promise<string> {
  const userId = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${userId}, 1, ${AT}, ${AT})`;
  return userId;
}

/** What `userId` read before « Payer », at `made`: the plan's own terms, for ten minutes, but for `change`. */
async function quoted(tx: TransactionSql, plan: Plan, userId: string, made: string, change: Row = {}): Promise<string> {
  const row = {
    id: id("cqt"),
    campaign_id: plan.planId,
    user_id: userId,
    terms_hash: "d".repeat(64),
    maximum_xof: 15_000,
    due_now_xof: 3_000,
    buyer_fees_xof: 0,
    provisional_xof: 15_000,
    networks: ["reseau_a"],
    outside_zones: false,
    made_at: made,
    expires_at: new Date(Date.parse(made) + 10 * MINUTE).toISOString(),
    ...change,
  };
  await tx`INSERT INTO app.campaign_quote ${tx(row)}`;
  return row.id;
}
/** The order a place's payment is for, opened `at`, but for `change`. */
const ordered = (tx: TransactionSql, plan: Plan, userId: string, at: string, change: Partial<OrderTerms> = {}) =>
  openOrder(
    tx,
    {
      ...{ source: "campaign", buyerId: userId, branchId: plan.brn, variantId: plan.vrt, catalogVersion: 1 },
      ...{ condition: "new", paymentModel: "deposit", maximumXof: 15_000, dueNowXof: 3_000, buyerFeesXof: 0 },
      ...change,
    },
    clock(at),
  );
/** A place as `userId` takes it `at`, with a quote and an order of its own unless `row` names others: its id. */
async function takes(
  tx: TransactionSql,
  plan: Plan,
  userId: string,
  at = after(0),
  change: { readonly quote?: Row; readonly order?: Partial<OrderTerms>; readonly row?: Row } = {},
): Promise<string> {
  const row = {
    id: id("ptc"),
    campaign_id: plan.planId,
    user_id: userId,
    quote_id: change.row?.["quote_id"] ?? (await quoted(tx, plan, userId, at, change.quote)),
    network: "reseau_a",
    order_id: change.row?.["order_id"] ?? (await ordered(tx, plan, userId, at, change.order)),
    taken_at: at,
    held_until: new Date(Date.parse(at) + 5 * MINUTE).toISOString(),
    version: 1,
    updated_at: at,
    ...change.row,
  };
  await tx`INSERT INTO app.participation ${tx(row)}`;
  return row.id;
}
/** Its order is paid as it was asked, `at`; the place isn't confirmed by that. */
async function pays(tx: TransactionSql, placeId: string, at: string): Promise<void> {
  const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.participation WHERE id = ${placeId}`;
  const order = await lockOrder(tx, its?.order_id ?? "");
  const paid = await recordDebit(tx, order, taken(clock(at), 3_000), clock(at));
  if (paid.outcome !== "pays") throw new Error(`participations: the payment ${paid.outcome}`);
}
const confirms = (tx: TransactionSql, placeId: string, at: string) => tx`
  UPDATE app.participation SET confirmed_at = ${at}, updated_at = ${at}, version = version + 1 WHERE id = ${placeId}`;
const ends = (tx: TransactionSql, placeId: string, at: string, because = "payment_failed") => tx`
  UPDATE app.participation SET ended_at = ${at}, ended_because = ${because}, updated_at = ${at}, version = version + 1
  WHERE id = ${placeId}`;

describe("what a buyer read before paying (app.campaign_quote; T33)", () => {
  it("says its plan's own terms while it's open, for ten minutes at most", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, userId] = [await planned(tx), await buyer(tx)];
      const says = (change: Row, made = after(0)) => sqlState(tx, (sp) => quoted(sp, plan, userId, made, change));
      const wrong: Record<string, [Row, string?]> = {
        "another plan": [{ campaign_id: id("pl") }],
        "other terms": [{ terms_hash: "e".repeat(64) }],
        "another highest price": [{ maximum_xof: 14_000 }],
        "another deposit": [{ due_now_xof: 2_999 }],
        "a price above the highest": [{ provisional_xof: 15_001 }],
        "a price below the lowest": [{ provisional_xof: 11_999 }],
        "a plan that hasn't opened": [{}, after(-1)],
        "one that lasts past the close": [{}, day(5, -10 * MINUTE + 1)],
      };
      const said: Record<string, string> = {};
      for (const [name, [change, made]] of Object.entries(wrong)) said[name] = await says(change, made);
      expect(said).toEqual(Object.fromEntries(Object.keys(wrong).map((name) => [name, REFUSED])));
      for (const change of [
        { expires_at: after(10 * MINUTE + 1) },
        { expires_at: after(0) },
        { networks: [] },
        { buyer_fees_xof: -1 },
      ])
        expect(await says(change), JSON.stringify(change)).toBe(CHECK);
      expect(await says({ user_id: id("usr") })).toBe(FOREIGN);
      expect(await says({ provisional_xof: 12_000, buyer_fees_xof: 45 })).toBe(TAKEN);
      expect(await says({}, day(5, -10 * MINUTE))).toBe(TAKEN);
    });
  });

  it("names the price at the plan's minimum of buyers as its highest, or the first as before (ADR-085, T59)", async () => {
    await rolledBack(sql, async (tx) => {
      const steps = [
        [1, 15_000],
        [2, 13_000],
        [3, 12_000],
      ].map(([threshold, price]) => ({ threshold, price }));
      const terms = { places: 3, minimum: 2, tiers: tx.json(steps) };
      const [deposit, userId] = [await planned(tx, terms), await buyer(tx)];
      const full = await planned(tx, { ...terms, upfront: "full", upfront_xof: 15_000 });
      const says = (plan: Plan, maximum_xof: number, provisional_xof: number, due_now_xof = 3_000) =>
        sqlState(tx, (sp) => quoted(sp, plan, userId, after(0), { maximum_xof, provisional_xof, due_now_xof }));
      expect(await says(deposit, 13_000, 13_000)).toBe(TAKEN);
      expect(await says(deposit, 13_000, 12_000)).toBe(TAKEN);
      expect(await says(deposit, 15_000, 15_000)).toBe(TAKEN);
      // Never a price above the highest it names, nor a highest that's neither.
      expect(await says(deposit, 13_000, 15_000)).toBe(REFUSED);
      expect(await says(deposit, 12_000, 12_000)).toBe(REFUSED);
      // Paid in full, the highest is what it collects: its first price.
      expect(await says(full, 15_000, 13_000, 15_000)).toBe(TAKEN);
      expect(await says(full, 13_000, 13_000, 15_000)).toBe(REFUSED);
    });
  });

  it("is emptied by nobody, nor are the places taken with it", async () => {
    // In a transaction of its own: a row written before it in the same one would answer first.
    await rolledBack(sql, async (tx) => {
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.campaign_quote CASCADE`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.participation CASCADE`)).toBe(REFUSED);
    });
  });

  it("is never changed, dropped only while no place was taken with it", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, userId] = [await planned(tx), await buyer(tx)];
      const [unused, used] = [await quoted(tx, plan, userId, after(0)), await quoted(tx, plan, userId, after(0))];
      await takes(tx, plan, userId, after(0), { row: { quote_id: used } });
      expect(await sqlState(tx, (sp) => sp`UPDATE app.campaign_quote SET outside_zones = true`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.campaign_quote WHERE id = ${used}`)).toBe(FOREIGN);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.campaign_quote WHERE id = ${unused}`)).toBe(TAKEN);
    });
  });
});

describe("a place (app.participation; T32 to T35)", () => {
  it("is taken by a quote of theirs that holds, beside an order at its terms, while the plan is open", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, other] = [await planned(tx), await planned(tx)];
      const [userId, someone] = [await buyer(tx), await buyer(tx)];
      const late = await quoted(tx, plan, userId, after(0));
      const theirs = await quoted(tx, plan, someone, after(0));
      const elsewhere = await quoted(tx, other, userId, after(0));
      const twoNetworks = { networks: ["reseau_a", "reseau_b"] };
      const last = await quoted(tx, plan, userId, day(5, -10 * MINUTE));
      const wrong: Record<string, [string, string, Parameters<typeof takes>[4]?]> = {
        "a quote that's over": [REFUSED, after(10 * MINUTE), { row: { quote_id: late } }],
        "a quote not made yet": [REFUSED, after(-1), { row: { quote_id: late } }],
        "someone else's quote": [FOREIGN, after(0), { row: { quote_id: theirs } }],
        "another plan's quote": [FOREIGN, after(0), { row: { quote_id: elsewhere } }],
        "a network nobody offered": [REFUSED, after(0), { row: { network: "reseau_b" } }],
        "the close": [REFUSED, day(5), { row: { quote_id: last } }],
        "an order of another highest price": [REFUSED, after(0), { order: { maximumXof: 14_999 } }],
        "an order of another deposit": [REFUSED, after(0), { order: { dueNowXof: 3_001 } }],
        "an order with fees nobody read": [REFUSED, after(0), { order: { buyerFeesXof: 1 } }],
        "an order paid in full": [REFUSED, after(0), { order: { paymentModel: "full", dueNowXof: 15_000 } }],
        "a used piece's order": [REFUSED, after(0), { order: { condition: "used" } }],
        "an order that's no plan's": [REFUSED, after(0), { order: { source: "simulation" } }],
        "someone else's order": [REFUSED, after(0), { order: { buyerId: someone } }],
        "another branch's order": [REFUSED, after(0), { order: { branchId: other.brn } }],
        "another product's order": [REFUSED, after(0), { order: { variantId: other.vrt } }],
        "an order opened at another instant": [
          REFUSED,
          after(1),
          { row: { quote_id: late, order_id: await ordered(tx, plan, userId, after(0)) } },
        ],
        "one already confirmed": [REFUSED, after(0), { row: { confirmed_at: after(0) } }],
        "one already ended": [REFUSED, after(0), { row: { ended_at: after(0), ended_because: "no_place" } }],
        "a second version": [REFUSED, after(0), { row: { version: 2 } }],
        "six minutes": [CHECK, after(0), { row: { held_until: after(6 * MINUTE) } }],
      };
      const said: Record<string, string> = {};
      for (const [name, [, at, change]] of Object.entries(wrong))
        said[name] = await sqlState(tx, (sp) => takes(sp, plan, userId, at, change));
      expect(said).toEqual(Object.fromEntries(Object.entries(wrong).map(([name, [code]]) => [name, code])));
      expect(
        await sqlState(tx, (sp) =>
          takes(sp, plan, someone, after(0), {
            quote: { ...twoNetworks, buyer_fees_xof: 45 },
            order: { buyerFeesXof: 45 },
            row: { network: "reseau_b" },
          }),
        ),
      ).toBe(TAKEN);
      // The last moment of the plan, by a quote that ends with it.
      expect(await sqlState(tx, (sp) => takes(sp, plan, userId, day(5, -1), { row: { quote_id: last } }))).toBe(TAKEN);
    });
  });

  it("is one for each buyer, each quote and each order, until it has ended", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, userId] = [await planned(tx), await buyer(tx)];
      const quoteId = await quoted(tx, plan, userId, after(0));
      const first = await takes(tx, plan, userId, after(0), { row: { quote_id: quoteId } });
      expect(await sqlState(tx, (sp) => takes(sp, plan, userId))).toBe(TWICE);
      // Even once its five minutes are over: they may have paid for it (T35).
      expect(await sqlState(tx, (sp) => takes(sp, plan, userId, after(6 * MINUTE)))).toBe(TWICE);
      await ends(tx, first, after(MINUTE));
      expect(
        await sqlState(tx, (sp) => takes(sp, plan, userId, after(2 * MINUTE), { row: { quote_id: quoteId } })),
      ).toBe(TWICE);
      expect(await sqlState(tx, (sp) => takes(sp, plan, userId, after(2 * MINUTE)))).toBe(TAKEN);
    });
  });

  it("is never one more than the plan has: those held and those confirmed count, the others don't (F02, T37)", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, buyers] = [await planned(tx), [] as string[]];
      for (let index = 0; index <= PLACES; index += 1) buyers.push(await buyer(tx));
      const [last = "", ...others] = buyers;
      const placeIds: string[] = [];
      for (const userId of others) placeIds.push(await takes(tx, plan, userId));
      const [first = "", second = "", third = ""] = placeIds;
      const tries = (at: string) => sqlState(tx, (sp) => takes(sp, plan, last, at));
      expect(await tries(after(0))).toBe(REFUSED);
      expect(await tries(after(5 * MINUTE - 1))).toBe(REFUSED);
      // One confirmed never lapses; one that ended, or whose five minutes are over, is free.
      await pays(tx, first, after(MINUTE));
      await confirms(tx, first, after(MINUTE));
      await ends(tx, second, after(MINUTE));
      const taker = await takes(tx, plan, last, after(5 * MINUTE - 1));
      const more = [await buyer(tx), await buyer(tx), await buyer(tx)];
      for (const userId of more.slice(0, 2)) await takes(tx, plan, userId, after(5 * MINUTE));
      expect(await sqlState(tx, (sp) => takes(sp, plan, more[2] ?? "", after(5 * MINUTE)))).toBe(REFUSED);
      // Its buyer paid after all, once its place was someone else's: not confirmed (T35).
      await pays(tx, third, after(6 * MINUTE));
      expect(await sqlState(tx, (sp) => confirms(sp, third, after(6 * MINUTE)))).toBe(REFUSED);
      await ends(tx, taker, after(7 * MINUTE));
      expect(await sqlState(tx, (sp) => confirms(sp, third, after(7 * MINUTE)))).toBe(TAKEN);
    });
  });

  it("is confirmed after the close only when the close came within its five minutes (F15, T36)", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx, { places: 3 });
      const [first, second, late] = [await buyer(tx), await buyer(tx), await buyer(tx)];
      const ending = { quote: { expires_at: day(5) } };
      // Its five minutes end with the plan; the two others' go on after it.
      const early = await takes(tx, plan, late, day(5, -5 * MINUTE), ending);
      const next = await takes(tx, plan, first, day(5, -5 * MINUTE + 1), ending);
      const last = await takes(tx, plan, second, day(5, -1), ending);
      for (const placeId of [early, next, last]) await pays(tx, placeId, day(5, -1));
      const confirmed = (placeId: string, at: string) => sqlState(tx, (sp) => confirms(sp, placeId, at));
      const late10 = day(5, 10 * MINUTE);
      expect([await confirmed(next, late10), await confirmed(last, late10)]).toEqual([TAKEN, TAKEN]);
      // There's room for it, and it may only be given while the plan is open.
      expect(await confirmed(early, late10)).toBe(REFUSED);
      expect(await confirmed(early, day(5))).toBe(REFUSED);
      expect(await confirmed(early, day(5, -1))).toBe(TAKEN);
    });
  });

  it("is confirmed after the close too by a message that reached us in its five minutes, and by no other word (ADR-109)", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx, { places: 2 });
      const buyers = [await buyer(tx), await buyer(tx), await buyer(tx)];
      const ending = { quote: { expires_at: day(5) } };
      const taken10 = day(5, -10 * MINUTE);
      const [told, silent] = [
        await takes(tx, plan, buyers[0] ?? "", taken10, ending),
        await takes(tx, plan, buyers[1] ?? "", taken10, ending),
      ];
      const heard = day(5, -6 * MINUTE);
      const payment = { provider: "simulated", environment: "dev", simulated: true };
      for (const placeId of [told, silent]) {
        const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.participation WHERE id = ${placeId}`;
        await startPayment(tx, await lockOrder(tx, its?.order_id ?? ""), payment, clock(taken10));
      }
      const message = (placeId: string, status: string, received: string) => tx`
        INSERT INTO app.partner_message (id, provider, environment, event_id, raw, said, about_kind, about_reference, received_at)
        SELECT ${id("msg")}, p.provider, p.environment, ${id("evt")}, 'x',
               ${tx.json({ kind: "collection", status, reference: "ours" })}, 'collection', p.reference, ${received}
        FROM app.participation r JOIN app.payment p ON p.order_id = r.order_id WHERE r.id = ${placeId}`;
      // A word that it's still on its way proves nothing, nor does one that came once the place was over.
      await message(told, "confirmed", heard);
      await message(silent, "pending", heard);
      await message(silent, "confirmed", day(5, -5 * MINUTE));
      const listed = async (planId: string) =>
        (
          await tx<{ id: string; listed: boolean }[]>`
            SELECT participation_id AS id, listed FROM app.places_at_close(${planId})`
        )
          .filter((row) => row.listed)
          .map((row) => row.id);
      expect(await listed(plan.planId)).toEqual([told]);
      // Its pieces are its buyer's until it's heard; the other's may be taken.
      const later = day(5, -4 * MINUTE);
      await takes(tx, plan, buyers[2] ?? "", later, ending);
      const fourth = await buyer(tx);
      expect(await sqlState(tx, (sp) => takes(sp, plan, fourth, later, ending))).toBe(REFUSED);
      for (const placeId of [told, silent]) await pays(tx, placeId, day(5, -1));
      const at = day(5, 20 * MINUTE);
      const proven = (placeId: string, since: string | null) =>
        sqlState(
          tx,
          (
            sp,
          ) => sp`UPDATE app.participation SET confirmed_at = ${at}, proven_at = ${since}, updated_at = ${at}, version = 2
                     WHERE id = ${placeId}`,
        );
      expect([
        await proven(told, null),
        await proven(told, day(5, -7 * MINUTE)),
        await proven(silent, heard),
        await proven(silent, day(5, -5 * MINUTE)),
      ]).toEqual([REFUSED, REFUSED, REFUSED, REFUSED]);
      // Nor is one that ends said to be proven by a word that never came.
      const ends = (sp: TransactionSql) => sp`
        UPDATE app.participation SET ended_at = ${at}, ended_because = 'no_place', proven_at = ${heard}, updated_at = ${at},
               version = 2
        WHERE id = ${silent}`;
      expect(await sqlState(tx, ends)).toBe(REFUSED);
      expect(await proven(told, heard)).toBe(TAKEN);
      await tx`UPDATE app.partner_message SET handled_at = ${at}, outcome = 'applied' WHERE received_at = ${heard}`;
      expect(await listed(plan.planId)).toEqual([told]);
    });
  });

  it("is confirmed once its order is paid, then ended, once each, and keeps what was accepted (T34)", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, userId] = [await planned(tx), await buyer(tx)];
      const placeId = await takes(tx, plan, userId);
      expect(await sqlState(tx, (sp) => confirms(sp, placeId, after(MINUTE)))).toBe(REFUSED);
      await pays(tx, placeId, after(MINUTE));
      for (const change of [
        { network: "reseau_b" },
        { held_until: after(9 * MINUTE) },
        { user_id: "usr_awa" },
        { version: 3 },
        { updated_at: after(-1) },
      ])
        expect(
          await sqlState(
            tx,
            (sp) => sp`UPDATE app.participation SET ${sp({ version: 2, ...change })} WHERE id = ${placeId}`,
          ),
          JSON.stringify(change),
        ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => confirms(sp, placeId, after(-1)))).toBe(REFUSED);
      await confirms(tx, placeId, after(MINUTE));
      expect(await sqlState(tx, (sp) => confirms(sp, placeId, after(2 * MINUTE)))).toBe(REFUSED);
      // A place that's paid doesn't end as one that never was; nor by a word the contract doesn't have.
      for (const because of ["payment_failed", "no_place", "amount_mismatch", "bored"])
        expect(await sqlState(tx, (sp) => ends(sp, placeId, after(2 * MINUTE), because)), because).toBe(CHECK);
      // That's what a plan's end alone says (./campaign-close.test.ts).
      expect(await sqlState(tx, (sp) => ends(sp, placeId, after(2 * MINUTE), "not_confirmed"))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => ends(sp, placeId, after(0), "buyer_cancelled"))).toBe(REFUSED);
      await ends(tx, placeId, after(2 * MINUTE), "buyer_cancelled");
      expect(await sqlState(tx, (sp) => ends(sp, placeId, after(3 * MINUTE), "buyer_cancelled"))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.participation WHERE id = ${placeId}`)).toBe(REFUSED);
    });
  });

  it("isn't confirmed once its order has ended, though that was paid", async () => {
    await rolledBack(sql, async (tx) => {
      const placeId = await takes(tx, await planned(tx), await buyer(tx));
      await pays(tx, placeId, after(MINUTE));
      const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.participation WHERE id = ${placeId}`;
      const order = await lockOrder(tx, its?.order_id ?? "");
      expect(await endOrder(tx, order, "buyer_cancelled", clock(after(2 * MINUTE)))).toBe(true);
      expect(await sqlState(tx, (sp) => confirms(sp, placeId, after(2 * MINUTE)))).toBe(REFUSED);
    });
  });

  it("isn't taken in a plan that has ended, nor confirmed there", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, userId, other] = [await planned(tx), await buyer(tx), await buyer(tx)];
      const placeId = await takes(tx, plan, userId);
      const at = after(2 * MINUTE);
      expect(await sqlState(tx, (sp) => plantEnd(sp, { campaignId: plan.planId, at, by: "usr_awa" }))).toBe(TAKEN);
      expect(await sqlState(tx, (sp) => takes(sp, plan, other, after(3 * MINUTE)))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => confirms(sp, placeId, after(3 * MINUTE)))).toBe(REFUSED);
    });
  });
});

describe("a plan's end with people in it (app.campaign_end; T36, T37)", () => {
  it("counts those who had paid, and ends everyone in it (its close: ./campaign-close.test.ts)", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx, { minimum: 2 });
      const [one, two, gone] = [
        await takes(tx, plan, await buyer(tx)),
        await takes(tx, plan, await buyer(tx)),
        await takes(tx, plan, await buyer(tx)),
      ];
      for (const placeId of [one, gone]) {
        await pays(tx, placeId, after(MINUTE));
        await confirms(tx, placeId, after(MINUTE));
      }
      await ends(tx, gone, after(2 * MINUTE), "payment_taken_back");
      const at = after(3 * MINUTE);
      const ending = (confirmed: number) =>
        sqlState(tx, (sp) => plantEnd(sp, { campaignId: plan.planId, at, by: "usr_awa", change: { confirmed } }));
      for (const wrong of [0, 2, 3]) expect(await ending(wrong), String(wrong)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => ends(sp, two, at, "plan_cancelled"))).toBe(REFUSED);
      expect(await ending(1)).toBe(TAKEN);
      for (const because of ["payment_failed", "no_place"])
        expect(await sqlState(tx, (sp) => ends(sp, two, at, because)), because).toBe(REFUSED);
      // Each then ends by that alone, whatever came since, and whoever had left stays as they were.
      for (const because of ["payment_failed", "no_place", "dispute", "payment_taken_back", "buyer_cancelled"])
        expect(await sqlState(tx, (sp) => ends(sp, one, at, because)), because).not.toBe(TAKEN);
      for (const placeId of [one, two])
        expect(await sqlState(tx, (sp) => ends(sp, placeId, at, "plan_cancelled"))).toBe(TAKEN);
    });
  });

  it("comes before or after a buyer leaves, who leaves before the hour the plan gave for it (T3)", async () => {
    await rolledBack(sql, async (tx) => {
      const plan = await planned(tx, { cancel_before: after(10 * MINUTE) });
      const [one, two] = [await takes(tx, plan, await buyer(tx)), await takes(tx, plan, await buyer(tx))];
      const leaves = (placeId: string, at: string) => sqlState(tx, (sp) => ends(sp, placeId, at, "buyer_cancelled"));
      expect(await leaves(one, after(10 * MINUTE))).toBe(REFUSED);
      expect(await leaves(one, after(10 * MINUTE - 1))).toBe(TAKEN);
      await plantEnd(tx, { campaignId: plan.planId, at: after(MINUTE), by: "usr_awa" });
      expect(await leaves(two, after(2 * MINUTE))).toBe(REFUSED);
    });
  });
});

describe("a plan's order (app.paid_order; T44)", () => {
  it("is committed with its place", async () => {
    await rolledBack(sql, async (tx) => {
      const [plan, userId] = [await planned(tx), await buyer(tx)];
      const alone = async (sp: TransactionSql) => {
        await ordered(sp, plan, userId, after(0));
        await sp`SET CONSTRAINTS app.paid_order_has_its_place IMMEDIATE`;
      };
      expect(await sqlState(tx, alone)).toBe(REFUSED);
      await takes(tx, plan, userId);
      expect(await sqlState(tx, (sp) => sp`SET CONSTRAINTS app.paid_order_has_its_place IMMEDIATE`)).toBe(TAKEN);
    });
  });

  it("is paid with made-up money when its plan is a simulation, and with real money when it isn't", async () => {
    await rolledBack(sql, async (tx) => {
      const debits = async (simulated: boolean) => {
        const plan = await planned(tx, { simulated });
        const placeId = await takes(tx, plan, await buyer(tx));
        const [its] = await tx<{ order_id: string }[]>`SELECT order_id FROM app.participation WHERE id = ${placeId}`;
        const debit =
          (made: Row, orderId = its?.order_id) =>
          (sp: TransactionSql) => {
            const row = {
              ...{ id: id("deb"), provider_reference: id("SIM"), order_id: orderId, taken_xof: 3_000 },
              ...{ currency: "XOF", taken_at: AT, recorded_at: AT },
              ...made,
            };
            return sp`INSERT INTO app.debit ${sp(row)}`;
          };
        const madeUp = { provider: "simulated", environment: "simulation", simulated: true };
        // One whose place isn't there yet takes no made-up money, whatever its plan says.
        const alone = await ordered(tx, plan, await buyer(tx), after(0));
        expect(await sqlState(tx, debit(madeUp, alone))).toBe(REFUSED);
        return [
          await sqlState(tx, debit(madeUp)),
          await sqlState(tx, debit({ provider: "orange", environment: "live", simulated: false })),
        ];
      };
      expect(await debits(true)).toEqual([TAKEN, REFUSED]);
      expect(await debits(false)).toEqual([REFUSED, TAKEN]);
    });
  });
});
