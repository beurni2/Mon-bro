// A shop lists a product on one page, with its price and how many it has (getBranchProduct, saveBranchProduct, and what
// listBranchProducts and recordStockMovement say with them; M07, M11; cat §5.1, §9.2; spec §6, §9; ADR-090; T1, T2, T6,
// T7, T9, T20, T22, T24, T46, T54, T64, T65; docs/plans/stage-6-list-with-price.md, "Tests first"): the page in each
// state and for each role; one save of all of it, or of nothing; every refusal; the first price of a pack nobody
// followed; what a count says of the product; the requests that reach the shop after it; and the races on real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Seller, type Who } from "../counter/counter.ts";
import { buyer, call, operator, Places, uid } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { verify } from "../pro/shops.ts";
import { Catalog } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);

beforeAll(async () => {
  await daily.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...["param", "current_version"].flatMap((name) => body[name] ?? [])];
};
const again = async <At extends Seller>(at: At): Promise<At> => ({ ...at, owner: await counter.again(at.owner) });
/** A generic product without its size: not exact enough for two shops' prices to be of the same thing (cat §9.1). */
const LOOSE = { brand: undefined, model: undefined, generic: true, pack: { count: 30, container: "plaquette" } };
/** A published pack nobody follows yet. */
const pack = async (overrides: Json = {}) => idOf(await counter.variant(overrides));

const page = (branchId: string, variantId: string, who: Who) =>
  call(kit, "GET", `/v1/branches/${branchId}/products/${variantId}`, who?.access);
async function sheet(at: Seller, variantId: string, who: Who = at.owner): Promise<Json> {
  const answer = await page(at.branchId, variantId, who);
  if (answer.statusCode !== 200) throw new Error(`product-page: the page answered ${answer.body}`);
  return answer.json<Json>();
}
/** The page's line of the condition. */
const line = async (at: Seller, variantId: string, condition = "new", who: Who = at.owner) =>
  ((await sheet(at, variantId, who))["lines"] as Json[]).find((each) => each["condition"] === condition);

function save(
  at: Seller,
  body: Json,
  { who = at.owner, key = randomUUID() }: { readonly who?: { access: string }; readonly key?: string | null } = {},
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, who.access, {
    payload: { condition: "new", expected_version: 0, ...body },
    headers: keyed(key),
  });
}
const saved = async (at: Seller, body: Json) => made(await save(at, body))["product"] as Json;
const price = (amount: number, version = 0) => ({ amount_xof: amount, expected_version: version });
const count = (units: number, version = 0) => ({ counted_on_hand: units, expected_version: version });

/** Mes produits' line of the variant, whatever its state, as `who` reads it. */
async function listed(
  at: Seller,
  variantId: string,
  who: { access: string } = at.owner,
  query = "",
): Promise<Json | undefined> {
  const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/products?limit=100${query}`, who.access);
  if (answer.statusCode !== 200) throw new Error(`product-page: the list answered ${answer.body}`);
  return (answer.json<Json>()["items"] as Json[]).find((item) => (item["variant"] as Json)["id"] === variantId);
}

/** All that the branch has written of the variant, to see that a refusal wrote nothing. */
async function written(branchId: string, variantId: string) {
  const [row] = await kit.sql<Json[]>`
    SELECT (SELECT json_agg(p ORDER BY p.id) FROM app.branch_product p
            WHERE p.branch_id = ${branchId} AND p.variant_id = ${variantId}) AS products,
           (SELECT json_agg(q) FROM app.retail_quote q
            WHERE q.branch_id = ${branchId} AND q.variant_id = ${variantId}) AS prices,
           (SELECT json_agg(s ORDER BY s.condition) FROM app.branch_stock s
            WHERE s.branch_id = ${branchId} AND s.variant_id = ${variantId} AND s.version > 0) AS stock,
           (SELECT count(*)::int4 FROM app.daily_pack_change c WHERE c.variant_id = ${variantId}) AS followed,
           (SELECT count(*)::int4 FROM app.outbox_event) AS events`;
  return row;
}
const followings = (variantId: string) =>
  kit.sql<Json[]>`
    SELECT number, change, branch_id, operator_id, reason FROM app.daily_pack_change
    WHERE variant_id = ${variantId} ORDER BY number`;
const compared = (variantId: string, zoneId: string) =>
  call(kit, "GET", `/v1/daily-prices/${variantId}?zone_id=${zoneId}`, undefined);
const amounts = async (variantId: string, zoneId: string) =>
  (((await compared(variantId, zoneId)).json<Json>()["prices"] ?? []) as Json[]).map((each) => each["amount_xof"]);

/** The product's entry as Studio reads it (S02). */
const studioRead = async (variantId: string): Promise<Json> => {
  const admin = await operator(kit, "admin");
  return (await call(kit, "GET", `/v1/studio/catalog-entries/${variantId}`, admin.access)).json<Json>();
};

describe("one save lists a product with its price and its count (saveBranchProduct; M07)", () => {
  it("is on sale at its price at once, for a pack nobody followed, and the page says it all", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    expect(await sheet(at, rice)).toEqual({
      branch: expect.objectContaining({ id: at.branchId }) as unknown,
      variant: (await call(kit, "GET", `/v1/catalog/entries/${rice}`, undefined)).json<Json>(),
      lines: [{ condition: "new", price: { version: 0, current: false } }],
      server_time: instant(),
    });
    expect(await amounts(rice, at.zoneId)).toEqual([]);
    const before = await studioRead(rice);
    expect(before["daily_pack"]).toEqual({ followed: false, gaps: [] });

    const answer = made(await save(at, { variant_id: rice, price: price(15_000), count: count(4) }));
    const at0 = instant();
    const said = {
      price: {
        version: 1,
        amount_xof: 15_000,
        availability: "in_stock",
        confirmed_at: at0,
        expires_at: instant(24 * HOUR_MS),
        current: true,
      },
      stock: { version: 1, counts: expect.objectContaining({ on_hand: 4, free: 4 }) as unknown },
    };
    const product = answer["product"] as Json;
    expect(answer).toEqual({ product, server_time: at0 });
    expect(product).toMatchObject({
      variant: { id: rice },
      condition: "new",
      state: "active",
      availability: "available",
      version: 1,
      ...said,
    });
    expect(await listed(at, rice)).toEqual(product);
    expect((await sheet(at, rice))["lines"]).toEqual([
      {
        condition: "new",
        registration: { id: product["id"], version: 1, state: "active", availability: "available" },
        price: product["price"],
        stock: product["stock"],
      },
    ]);
    // Buyers compare it from now on, and Studio reads which shop's price began it.
    expect(await amounts(rice, at.zoneId)).toEqual([15_000]);
    expect(await followings(rice)).toEqual([
      { number: 1, change: "followed", branch_id: at.branchId, operator_id: null, reason: null },
    ]);
    const entry = await studioRead(rice);
    // Its version is Studio's own: an operator editing it isn't told that it changed.
    expect(entry).toMatchObject({
      version: before["version"],
      daily_pack: { followed: true, followed_since: at0, followed_by: "shop", gaps: [] },
    });
    expect(JSON.stringify(entry)).not.toContain(at.branchId);
  });

  it("answers a retry as first sent, writing nothing more, and refuses the key for another body", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    const key = randomUUID();
    const body = { variant_id: rice, price: price(9_500), count: count(2) };
    const first = await save(at, body, { key });
    expect(first.statusCode).toBe(201);
    const before = await written(at.branchId, rice);
    expect((await save(at, body, { key })).body).toBe(first.body);
    expect(codeOf(await save(at, { ...body, price: price(9_600) }, { key }))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await written(at.branchId, rice)).toEqual(before);
    expect(codeOf(await save(at, body, { key: null }))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
  });

  it("changes a price, a count or the availability alone, each from the version read", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(15_000), count: count(4) });
    kit.clock.advance(60_000);
    expect(await saved(at, { variant_id: rice, expected_version: 1, price: price(14_500, 1) })).toMatchObject({
      version: 2,
      availability: "available",
      price: { version: 2, amount_xof: 14_500, confirmed_at: instant(), current: true },
      stock: { version: 1, counts: { on_hand: 4 } },
    });
    expect(await saved(at, { variant_id: rice, expected_version: 2, count: count(7, 1) })).toMatchObject({
      version: 3,
      price: { version: 2, amount_xof: 14_500 },
      stock: { version: 2, counts: { on_hand: 7 } },
    });
    // Out of stock: its price stays, and counts for nobody.
    expect(await saved(at, { variant_id: rice, expected_version: 3, availability: "unavailable" })).toMatchObject({
      version: 4,
      availability: "unavailable",
      price: { version: 2, current: false, not_current_reason: "product_unavailable" },
      stock: { version: 2, counts: { on_hand: 7 } },
    });
    expect(await amounts(rice, at.zoneId)).toEqual([]);
    // Nothing but the product: it's confirmed, and stays as it was.
    expect(await saved(at, { variant_id: rice, expected_version: 4 })).toMatchObject({
      version: 5,
      availability: "unavailable",
    });
    expect((await followings(rice)).length).toBe(1);
  });

  it("counts a price for 24 hours, to the instant, wherever the shop reads it", async () => {
    let at = await daily.shop([]);
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(15_000) });
    kit.clock.advance(24 * HOUR_MS - 1);
    at = await again(at);
    for (const read of [await line(at, rice), await listed(at, rice)])
      expect(read).toMatchObject({ price: { current: true } });
    expect(await amounts(rice, at.zoneId)).toEqual([15_000]);
    kit.clock.advance(1);
    for (const read of [await line(at, rice), await listed(at, rice)])
      expect(read).toMatchObject({ price: { current: false, not_current_reason: "expired", amount_xof: 15_000 } });
    expect(await amounts(rice, at.zoneId)).toEqual([]);
  });

  it("puts the availability right: what's counted, then what's said, then what the price means", async () => {
    const at = await daily.shop([]);
    const cases: [Json, string][] = [
      [{}, "unknown"],
      [{ price: price(5_000) }, "available"],
      [{ count: count(3) }, "available"],
      [{ count: count(0) }, "unavailable"],
      [{ availability: "available" }, "available"],
      [{ availability: "unavailable" }, "unavailable"],
      [{ price: price(5_000), availability: "available" }, "available"],
    ];
    for (const [body, availability] of cases)
      expect([body, (await saved(at, { variant_id: await pack(), ...body }))["availability"]]).toEqual([
        body,
        availability,
      ]);
    // A price alone, of one counted out of stock: the count stands. Before it, nobody having priced it, it isn't its
    // first price that's awaited, but units.
    const rice = await pack();
    expect(await saved(at, { variant_id: rice, count: count(0) })).toMatchObject({
      price: { version: 0, current: false, not_current_reason: "product_unavailable" },
    });
    expect(await saved(at, { variant_id: rice, expected_version: 1, price: price(5_000) })).toMatchObject({
      availability: "unavailable",
      price: { version: 1, current: false, not_current_reason: "product_unavailable" },
    });
    // As are its units, once more arrive.
    made(await counter.recorded(at, { variant_id: rice, reason: "received", quantity: 2 }));
    expect(await listed(at, rice)).toMatchObject({ availability: "available", price: { current: true } });
  });
});

describe("what a save refuses, writing nothing", () => {
  it("names the part that contradicts another, or the condition the product isn't sold in", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    const before = await written(at.branchId, rice);
    const refused: [Json, unknown[]][] = [
      [{ count: count(2), availability: "available" }, [422, "INVALID_REQUEST", "availability"]],
      [{ count: count(0), price: price(5_000) }, [422, "INVALID_REQUEST", "price"]],
      [{ availability: "unavailable", price: price(5_000) }, [422, "INVALID_REQUEST", "price"]],
      [{ condition: "used" }, [422, "INVALID_REQUEST", "condition"]],
      // Its own words, until the server keeps them: refused rather than dropped (ADR-092).
      [{ details: { note: "Livré avec sa télécommande." } }, [422, "INVALID_REQUEST", "details"]],
      [{ price: price(0) }, [422, "INVALID_REQUEST"]],
      [{ expected_version: 1 }, [409, "VERSION_CONFLICT", "expected_version"]],
      [{ price: price(5_000, 1) }, [409, "VERSION_CONFLICT", "price"]],
      [{ price: price(5_000), count: count(2, 1) }, [409, "VERSION_CONFLICT", "count"]],
    ];
    for (const [body, answer] of refused)
      expect([body, codeOf(await save(at, { variant_id: rice, ...body })).slice(0, answer.length)]).toEqual([
        body,
        answer,
      ]);
    expect(await written(at.branchId, rice)).toEqual(before);
  });

  it("says which version moved, and where it is now", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(15_000), count: count(4) });
    const before = await written(at.branchId, rice);
    const whole = { variant_id: rice, expected_version: 1, price: price(14_000, 1), count: count(3, 1) };
    for (const [change, param] of [
      [{ expected_version: 0 }, "expected_version"],
      [{ price: price(14_000, 0) }, "price"],
      [{ count: count(3, 0) }, "count"],
    ] as const)
      expect(codeOf(await save(at, { ...whole, ...change }))).toEqual([409, "VERSION_CONFLICT", param, 1]);
    expect(await written(at.branchId, rice)).toEqual(before);
    // Removed meanwhile: it has no version any more, and the page to list it again keeps its price's and its count's.
    await daily.change(at, rice, "remove");
    expect(codeOf(await save(at, whole))).toEqual([409, "VERSION_CONFLICT", "expected_version"]);
    expect(await line(at, rice)).toEqual({
      condition: "new",
      price: expect.objectContaining({ version: 1, amount_xof: 15_000, current: false }) as unknown,
      stock: { version: 1, counts: expect.objectContaining({ on_hand: 4 }) as unknown },
    });
    expect((await line(at, rice))?.["price"]).not.toHaveProperty("not_current_reason");
    const gone = await listed(at, rice, at.owner, "&state=removed");
    expect(gone).toMatchObject({ state: "removed" });
    for (const field of ["price", "stock"]) expect(gone).not.toHaveProperty(field);
    expect(await saved(at, { ...whole, expected_version: 0 })).toMatchObject({
      version: 1,
      price: { version: 2, amount_xof: 14_000, current: true },
      stock: { version: 2, counts: { on_hand: 3 } },
    });
  });

  it("gives no price where buyers could read none, and the page says why", async () => {
    const at = await daily.shop([]);
    const eggs = await pack(LOOSE);
    const both = await pack({ conditions: ["new", "used"] });
    const stopped = await pack();
    await daily.follow(stopped);
    await daily.stop(stopped);
    const cases: [string, string, string][] = [
      [eggs, "new", "not_exact"],
      [both, "used", "used"],
      [stopped, "new", "stopped"],
    ];
    for (const [id, condition, reason] of cases) {
      expect(await line(at, id, condition)).toEqual({ condition, no_price_reason: reason });
      const before = await written(at.branchId, id);
      expect(codeOf(await save(at, { variant_id: id, condition, price: price(5_000) }))).toEqual([
        409,
        "STATE_CONFLICT",
        "price",
      ]);
      expect(await written(at.branchId, id)).toEqual(before);
      // It's listed and counted all the same.
      const product = await saved(at, { variant_id: id, condition, count: count(1) });
      expect(product).toMatchObject({ condition, availability: "available", stock: { counts: { on_hand: 1 } } });
      expect(product).not.toHaveProperty("price");
    }
    expect(((await sheet(at, both))["lines"] as Json[]).map((each) => each["condition"])).toEqual(["new", "used"]);
    // Paused: its price waits until it's sold again.
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(5_000) });
    await daily.change(at, rice, "pause");
    expect(await line(at, rice)).toEqual({
      condition: "new",
      registration: expect.objectContaining({ version: 2, state: "paused" }) as unknown,
    });
    expect(await listed(at, rice)).not.toHaveProperty("price");
    expect(codeOf(await save(at, { variant_id: rice, expected_version: 2, price: price(4_000, 1) }))).toEqual([
      409,
      "STATE_CONFLICT",
      "price",
    ]);
    expect(await saved(at, { variant_id: rice, expected_version: 2, count: count(2) })).toMatchObject({
      state: "paused",
      stock: { counts: { on_hand: 2 } },
    });
  });

  it("gives none while the branch's prices reach nobody, and says so once", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(5_000) });
    await verify(kit, at.merchantId, "restricted");
    const shown = await sheet(at, rice);
    expect(shown).toMatchObject({ prices_hidden_reason: "not_permitted" });
    expect((shown["lines"] as Json[])[0]).not.toHaveProperty("price");
    const list = await call(kit, "GET", `/v1/branches/${at.branchId}/products`, at.owner.access);
    expect(list.json<Json>()).toMatchObject({ prices_hidden_reason: "not_permitted" });
    expect(list.body).not.toContain('"price"');
    // It's told to those who give prices, not to their colleagues (T20).
    for (const who of [await counter.cashier(at), await counter.finance(at)]) {
      expect(await sheet(at, rice, who)).not.toHaveProperty("prices_hidden_reason");
      const theirs = await call(kit, "GET", `/v1/branches/${at.branchId}/products`, who.access);
      expect(theirs.json<Json>()).not.toHaveProperty("prices_hidden_reason");
    }
    expect(codeOf(await save(at, { variant_id: rice, expected_version: 1, price: price(4_000, 1) }))).toEqual([
      409,
      "STATE_CONFLICT",
      "price",
    ]);
    const other = await pack();
    expect(codeOf(await save(at, { variant_id: other, price: price(4_000) }))).toEqual([
      409,
      "STATE_CONFLICT",
      "price",
    ]);
    expect(await followings(other)).toEqual([]);
    expect(made(await save(at, { variant_id: other, count: count(2) }))).toMatchObject({
      prices_hidden_reason: "not_permitted",
    });
  });

  it("knows only published variants, and no longer lists one Studio archived", async () => {
    const at = await daily.shop([]);
    const family = ((await counter.variant())["family"] as Json)["id"] as string;
    for (const id of [uid("var"), family]) {
      expect(codeOf(await page(at.branchId, id, at.owner)).slice(0, 2)).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await save(at, { variant_id: id }))).toEqual([404, "NOT_FOUND", "variant_id"]);
    }
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(5_000), count: count(3) });
    const admin = await operator(kit, "admin");
    await new Catalog(kit, places, () => admin).archive(rice);
    expect((await sheet(at, rice))["lines"]).toEqual([
      {
        condition: "new",
        registration: expect.objectContaining({ version: 1, state: "active" }) as unknown,
        stock: expect.objectContaining({ version: 1 }) as unknown,
      },
    ]);
    expect(await listed(at, rice)).not.toHaveProperty("price");
    expect(codeOf(await save(at, { variant_id: rice, expected_version: 1 }))).toEqual([
      409,
      "STATE_CONFLICT",
      "variant_id",
    ]);
  });
});

describe("who reads and saves (T6, T7, T20)", () => {
  it("shows a price to those who may give one, a count to all the staff, and nothing to others", async () => {
    const at = await daily.shop([]);
    const rival = await daily.shop([]);
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(15_000), count: count(4) });
    const [manager, clerk, cashier, finance] = [
      await counter.manager(at),
      await counter.clerk(at),
      await counter.cashier(at),
      await counter.finance(at),
    ];
    const shopper = await buyer(kit);
    const whole = await line(at, rice);
    for (const who of [manager, clerk]) {
      expect(await line(at, rice, "new", who)).toEqual(whole);
      expect(await listed(at, rice, who)).toEqual(await listed(at, rice));
    }
    for (const who of [cashier, finance]) {
      const seen = await sheet(at, rice, who);
      expect(seen["lines"]).toEqual([
        { condition: "new", registration: whole?.["registration"], stock: whole?.["stock"] },
      ]);
      expect(await listed(at, rice, who)).not.toHaveProperty("price");
    }
    // Why there's no price isn't told to those who give none.
    await daily.stop(rice);
    expect(await line(at, rice, "new", clerk)).toMatchObject({ no_price_reason: "stopped" });
    expect(await line(at, rice, "new", cashier)).not.toHaveProperty("no_price_reason");
    for (const who of [rival.owner, shopper])
      expect(codeOf(await page(at.branchId, rice, who)).slice(0, 2)).toEqual([404, "NOT_FOUND"]);
    expect((await page(at.branchId, rice, undefined)).statusCode).toBe(401);
  });

  it("asks the policy for each part sent, and names none when it refuses", async () => {
    const at = await daily.shop([]);
    const rival = await daily.shop([]);
    const [manager, clerk, cashier, finance] = [
      await counter.manager(at),
      await counter.clerk(at),
      await counter.cashier(at),
      await counter.finance(at),
    ];
    const rice = await pack();
    const before = await written(at.branchId, rice);
    const whole = { variant_id: rice, price: price(15_000), count: count(4) };
    // A sales clerk gives prices, and counts nothing.
    expect(codeOf(await save(at, whole, { who: clerk }))).toEqual([403, "FORBIDDEN"]);
    for (const who of [cashier, finance])
      expect(codeOf(await save(at, { variant_id: rice }, { who }))).toEqual([403, "FORBIDDEN"]);
    const shopper = await buyer(kit);
    for (const who of [rival.owner, shopper])
      for (const key of [randomUUID(), null])
        expect(codeOf(await save(at, whole, { who, key })).slice(0, 2)).toEqual([404, "NOT_FOUND"]);
    const guest = await call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, undefined, {
      payload: { ...whole, condition: "new", expected_version: 0 },
      headers: keyed(randomUUID()),
    });
    expect(guest.statusCode).toBe(401);
    expect(await written(at.branchId, rice)).toEqual(before);
    made(await save(at, { variant_id: rice, price: price(15_000) }, { who: clerk }));
    made(await save(at, { ...whole, expected_version: 1, price: price(14_000, 1) }, { who: manager }));
  });

  it("asks it again before it answers a retry, for the parts that save sent", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    const manager = await counter.manager(at);
    const key = randomUUID();
    const body = { variant_id: rice, count: count(4) };
    expect((await save(at, body, { who: manager, key })).statusCode).toBe(201);
    // Their grant ends and another begins, a sales clerk's, who counts nothing.
    await kit.sql`UPDATE app.staff_grant SET revoked_at = ${instant()}, updated_at = ${instant()} WHERE user_id = ${manager.id}`;
    await kit.sql`
      INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
      VALUES (${uid("grt")}, ${at.merchantId}, ${at.branchId}, ${manager.id}, 'sales_clerk', ${instant()}, ${instant()},
              ${instant()})`;
    expect(codeOf(await save(at, body, { who: manager, key }))).toEqual([403, "FORBIDDEN"]);
  });
});

describe("what a count says of the product (recordStockMovement; M11)", () => {
  it("takes it out of stock at 0, and back with the units that arrive or are found", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    await saved(at, { variant_id: rice, price: price(5_000), count: count(2) });
    const move = async (body: Json) => {
      made(await counter.recorded(at, { variant_id: rice, ...body }));
      const { availability, version } = (await listed(at, rice)) as Json;
      return [availability, version];
    };
    expect(await move({ reason: "count", counted_on_hand: 0, expected_version: 1 })).toEqual(["unavailable", 2]);
    expect(await amounts(rice, at.zoneId)).toEqual([]);
    expect(await move({ reason: "received", quantity: 3 })).toEqual(["available", 3]);
    expect(await amounts(rice, at.zoneId)).toEqual([5_000]);
    // Nothing changes: neither does the registration.
    expect(await move({ reason: "received", quantity: 1 })).toEqual(["available", 3]);
    expect(await move({ reason: "count", counted_on_hand: 0, expected_version: 4 })).toEqual(["unavailable", 4]);
    expect(await move({ reason: "count", counted_on_hand: 1, expected_version: 5 })).toEqual(["available", 5]);
    // The shop said nothing of its stock: units that arrive don't say it for it, a count of 0 does.
    const oil = await pack();
    await saved(at, { variant_id: oil });
    made(await counter.recorded(at, { variant_id: oil, reason: "received", quantity: 3 }));
    expect(await listed(at, oil)).toMatchObject({ availability: "unknown", version: 1 });
  });
});

describe("the requests that reach the shop after a save (T46, T65)", () => {
  /** A request for the counter's 43-inch screen, and whether the shop was told of it. */
  async function asked(at: Seller & { readonly zoneId: string }): Promise<() => Promise<number>> {
    // Another shop there sells it: a request goes to someone (NO_ELIGIBLE_BRANCH otherwise).
    await counter.seller(at.zoneId, 0);
    const intent = await counter.published(await counter.shopper([at.zoneId]));
    return async () => {
      const [row] = await kit.sql<{ told: number }[]>`
        SELECT count(*)::int4 AS told FROM app.intent_dispatch
        WHERE intent_id = ${idOf(intent)} AND branch_id = ${at.branchId}`;
      return row?.told ?? 0;
    };
  }

  it("come with the product, once, and not with one that's out of stock", async () => {
    const at = await daily.shop([]);
    const screen = idOf(counter.hisense);
    await daily.change(at, screen, "remove");
    const told = await asked(at);
    expect(await told()).toBe(0);
    expect(await saved(at, { variant_id: screen, count: count(0) })).toMatchObject({ availability: "unavailable" });
    expect(await told()).toBe(0);
    await saved(at, { variant_id: screen, expected_version: 1, count: count(2, 1) });
    expect(await told()).toBe(1);
    await saved(at, { variant_id: screen, expected_version: 2, price: price(150_000) });
    expect(await told()).toBe(1);
  });

  it("come with the units that arrive", async () => {
    const at = await daily.shop([]);
    const screen = idOf(counter.hisense);
    await saved(at, { variant_id: screen, expected_version: 1, count: count(0) });
    const told = await asked(at);
    expect(await told()).toBe(0);
    made(await counter.recorded(at, { reason: "received", quantity: 1 }));
    expect(await told()).toBe(1);
  });
});

describe("two at once, on real connections (T24, T54)", () => {
  const variantRow = (variantId: string) => (tx: TransactionSql) =>
    tx`SELECT 1 FROM app.variant WHERE id = ${variantId} FOR UPDATE`;

  it("one of two people listing the same product wins, and the other is told it's listed", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    const answers = await daily.behind(variantRow(rice), [
      () => save(at, { variant_id: rice, price: price(5_000), count: count(2) }),
      () => save(at, { variant_id: rice, price: price(6_000) }),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(codeOf(answers.find((answer) => answer.statusCode === 409) as LightMyRequestResponse)).toEqual([
      409,
      "VERSION_CONFLICT",
      "expected_version",
      1,
    ]);
    expect((await followings(rice)).length).toBe(1);
  });

  it("two shops' first prices follow a pack once, and both count", async () => {
    const at = await daily.shop([]);
    const other = await daily.shop([], at.zoneId);
    const rice = await pack();
    const answers = await daily.behind(variantRow(rice), [
      () => save(at, { variant_id: rice, price: price(5_000) }),
      () => save(other, { variant_id: rice, price: price(6_000) }),
    ]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([201, 201]);
    expect((await followings(rice)).length).toBe(1);
    expect(await amounts(rice, at.zoneId)).toEqual([5_000, 6_000]);
  });

  it("a price or a count someone else said meanwhile is never written over", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    const product = await saved(at, { variant_id: rice, price: price(5_000), count: count(2) });
    // Each takes the registration whole, so the first to ask for it is the first to have it.
    const registration = (tx: TransactionSql) =>
      tx`SELECT 1 FROM app.branch_product WHERE id = ${idOf(product)} FOR UPDATE`;
    const confirming = (amount: number, version: number) => () =>
      daily.send(at.branchId, at.owner, [{ variant_id: rice, expected_version: version, amount_xof: amount }]);
    const [, late] = await daily.behind(registration, [
      confirming(5_500, 1),
      () => save(at, { variant_id: rice, expected_version: 1, price: price(6_000, 1) }),
    ]);
    expect(codeOf(late as LightMyRequestResponse)).toEqual([409, "VERSION_CONFLICT", "price", 2]);
    expect(await line(at, rice)).toMatchObject({ registration: { version: 1 }, price: { amount_xof: 5_500 } });
    const [first, second] = await daily.behind(registration, [
      () => save(at, { variant_id: rice, expected_version: 1, price: price(6_000, 2) }),
      confirming(5_800, 2),
    ]);
    expect([first?.statusCode, second?.json<Json>()["results"]]).toMatchObject([201, [{ outcome: "refused" }]]);
    expect(await line(at, rice)).toMatchObject({ price: { version: 3, amount_xof: 6_000 } });
    const [moved, counted] = await daily.behind(registration, [
      () => counter.recorded(at, { variant_id: rice, reason: "received", quantity: 5 }),
      () => save(at, { variant_id: rice, expected_version: 2, count: count(9, 1) }),
    ]);
    expect(moved?.statusCode).toBe(201);
    expect(codeOf(counted as LightMyRequestResponse)).toEqual([409, "VERSION_CONFLICT", "count", 2]);
    expect(await line(at, rice)).toMatchObject({ registration: { version: 2 }, stock: { counts: { on_hand: 7 } } });
  });

  it("a count or a delivery beside the first listing is seen, whichever comes first", async () => {
    const at = await daily.shop([]);
    // Counted before it was listed, and followed already, so that the price opens nothing.
    const rice = await pack();
    await daily.follow(rice);
    made(await counter.recorded(at, { variant_id: rice, reason: "received", quantity: 4 }));
    const [none, listing] = await daily.behind(variantRow(rice), [
      () => counter.recorded(at, { variant_id: rice, reason: "count", counted_on_hand: 0, expected_version: 1 }),
      () => save(at, { variant_id: rice, price: price(5_000) }),
    ]);
    expect([none?.statusCode, listing?.statusCode]).toEqual([201, 201]);
    expect(await listed(at, rice)).toMatchObject({ availability: "unavailable", stock: { counts: { on_hand: 0 } } });
    const oil = await pack();
    const [first, delivered] = await daily.behind(variantRow(oil), [
      () => save(at, { variant_id: oil, count: count(0) }),
      () => counter.recorded(at, { variant_id: oil, reason: "received", quantity: 3 }),
    ]);
    expect([first?.statusCode, delivered?.statusCode]).toEqual([201, 201]);
    expect(await listed(at, oil)).toMatchObject({ availability: "available", stock: { counts: { on_hand: 3 } } });
  });

  it("two products of one family listed at once reach the same request without stopping each other", async () => {
    const at = await daily.shop([]);
    await daily.change(at, idOf(counter.hisense), "remove");
    await counter.seller(at.zoneId, 0);
    const intent = await counter.published(await counter.shopper([at.zoneId]));
    const [one, two] = [await pack(), await pack()];
    // Held: the look at the prices asked of the shop, which each of the two asks for after telling it of the request.
    const looks = (tx: TransactionSql) =>
      tx`SELECT 1 FROM app.job WHERE kind = 'branch_prices.match' AND subject_id = ${at.branchId} FOR UPDATE`;
    const answers = await daily.behind(looks, [
      () => save(at, { variant_id: one, price: price(150_000) }),
      () =>
        call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
          payload: { selections: [{ variant_id: two, condition: "new", availability: "available" }], confirmed: true },
          headers: keyed(randomUUID()),
        }),
    ]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([201, 201]);
    const [told] = await kit.sql`
      SELECT count(*)::int4 AS times FROM app.intent_dispatch
      WHERE intent_id = ${idOf(intent)} AND branch_id = ${at.branchId}`;
    expect(told).toEqual({ times: 1 });
  });

  it("a pack Studio stops meanwhile takes no price", async () => {
    const at = await daily.shop([]);
    const rice = await pack();
    await daily.follow(rice);
    const { admin, preview } = await daily.stopPreview(rice);
    const [stopped, late] = await daily.behind(variantRow(rice), [
      () => daily.applyStop(admin, preview["preview_id"] as string),
      () => save(at, { variant_id: rice, price: price(5_000) }),
    ]);
    expect(stopped?.statusCode).toBe(201);
    expect(codeOf(late as LightMyRequestResponse)).toEqual([409, "STATE_CONFLICT", "price"]);
    expect(await listed(at, rice)).toBeUndefined();
  });
});

describe("Mes produits, with prices and counts (listBranchProducts; M07)", () => {
  it("says each product's, one never priced awaiting its first", async () => {
    const at = await daily.shop([]);
    const [rice, oil, eggs] = [
      await pack(),
      await pack(),
      await pack({ ...LOOSE, pack: { count: 12, container: "plaquette" } }),
    ];
    await daily.register(at, [rice, oil, eggs]);
    await saved(at, { variant_id: rice, expected_version: 1, price: price(5_000), count: count(2) });
    expect(await listed(at, rice)).toMatchObject({
      price: { version: 1, amount_xof: 5_000, current: true },
      stock: { version: 1, counts: { on_hand: 2 } },
    });
    const awaited = await listed(at, oil);
    expect(awaited?.["price"]).toEqual({ version: 0, current: false, not_current_reason: "never_priced" });
    expect(awaited).not.toHaveProperty("stock");
    expect(await listed(at, eggs)).not.toHaveProperty("price");
    const list = await call(kit, "GET", `/v1/branches/${at.branchId}/products`, at.owner.access);
    expect(list.json<Json>()).toMatchObject({ server_time: instant() });
    expect(list.json<Json>()).not.toHaveProperty("prices_hidden_reason");
  });
});
