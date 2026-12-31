// « Mon audience » (recordStorefrontVisit, getShopAudience; ADR-099, FQ163; T1, T4, T6, T7, T9, T16, T20, T24;
// docs/plans/stage-6-boutiques.md section "The rules of the audience"): what counts as one more opening and what doesn't,
// the month's totals as the owner or a manager there reads them, and that nothing of anyone is kept.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, keyed, made, type Seller, type Who } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DAY_MS, HOUR_MS } from "./daily-prices.ts";
import { addBranch, staff, verify } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
beforeAll(() => counter.setUp());
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const instant = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
const shop = async (zoneId?: string): Promise<Seller> => counter.seller(zoneId ?? (await counter.area()).id, 0);
const publicIdOf = async (at: Seller): Promise<string> => {
  const [row] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${at.branchId}`;
  if (row === undefined) throw new Error("shop-audience: no such branch");
  return row.public_id;
};
const visit = async (at: Seller, opened: string, who?: Who): Promise<LightMyRequestResponse> =>
  call(kit, "POST", `/v1/storefronts/${await publicIdOf(at)}/visits`, who?.access, { payload: { opened } });
const visited = async (at: Seller, opened: string, who?: Who): Promise<void> => {
  const answer = await visit(at, opened, who);
  if (answer.statusCode !== 204 || answer.body !== "")
    throw new Error(`shop-audience: a visit answered ${answer.body}`);
};
const asked = (at: Seller, who: Who) => call(kit, "GET", `/v1/branches/${at.branchId}/audience`, who?.access);
const audience = async (at: Seller, who: Who = at.owner): Promise<Json> => {
  const answer = await asked(at, who);
  if (answer.statusCode !== 200) throw new Error(`shop-audience: answered ${answer.body}`);
  return answer.json<Json>();
};
const follow = async (at: Seller, who: NonNullable<Who>): Promise<string> => {
  const saved = await call(kit, "POST", "/v1/me/favourites", who.access, {
    payload: { type: "shop", public_id: await publicIdOf(at) },
    headers: keyed(randomUUID()),
  });
  return (made(saved)["favourite"] as Json)["id"] as string;
};

describe("a visit (recordStorefrontVisit; T7, T9, T16)", () => {
  it("adds one to the day's total, a guest's and a buyer's alike, and keeps nothing else", async () => {
    const zone = await counter.area();
    const at = await shop(zone.id);
    const buyer = await counter.shopper([]);
    await visited(at, "page");
    await visited(at, "page", buyer);
    await visited(at, "page", buyer);
    await visited(at, "product");
    expect(await audience(at)).toEqual({
      ...{ followers: 0, new_followers: 0, visits: 3, product_views: 1 },
      ...{ since: "2026-12-01T00:00:00.000Z", server_time: instant() },
    });
    const rows = await kit.sql`SELECT * FROM app.storefront_day WHERE branch_id = ${at.branchId}`;
    expect([...rows]).toEqual([{ branch_id: at.branchId, day: new Date("2026-12-02"), visits: 3, product_views: 1 }]);
    // Reading the page, the list or the news counts nothing.
    for (const path of [`/v1/storefronts/${await publicIdOf(at)}`, `/v1/storefronts?zone_id=${zone.id}`])
      expect((await call(kit, "GET", path, undefined)).statusCode).toBe(200);
    expect(await audience(at)).toMatchObject({ visits: 3, product_views: 1 });
  });

  it("answers the shop's own people the same, and doesn't count them", async () => {
    const [at, other] = [await shop(), await shop()];
    const [clerk, gone] = [
      await counter.clerk(at),
      await staff(kit, at.merchantId, at.branchId, "cashier", { revokedAt: "2026-12-01T09:00:00Z" }),
    ];
    for (const who of [at.owner, clerk]) await visited(at, "page", who);
    expect(await audience(at)).toMatchObject({ visits: 0 });
    // Elsewhere they're visitors, and so is one who no longer works there.
    await visited(other, "page", at.owner);
    await visited(at, "page", gone);
    expect([(await audience(at))["visits"], (await audience(other))["visits"]]).toEqual([1, 1]);
  });

  it("isn't taken for a guest's when its session has lapsed: it's told so, and counts once renewed", async () => {
    const at = await shop();
    const buyer = await counter.shopper([]);
    kit.clock.advance(HOUR_MS);
    for (const who of [at.owner, buyer]) {
      const lapsed = await visit(at, "page", who);
      expect([lapsed.statusCode, lapsed.json<Json>()["code"]]).toEqual([401, "UNAUTHENTICATED"]);
    }
    const [owner, back] = [await counter.again(at.owner), await counter.again(buyer)];
    await visited(at, "page", owner);
    await visited(at, "page", back);
    expect(await audience(at, owner)).toMatchObject({ visits: 1 });
  });

  it("counts every one of those that arrive together (T24)", async () => {
    const at = await shop();
    await Promise.all(Array.from({ length: 12 }, (_, index) => visited(at, index % 3 === 0 ? "product" : "page")));
    expect(await audience(at)).toMatchObject({ visits: 8, product_views: 4 });
  });

  it("is refused for a shop that isn't there or isn't published, alike, and for anything but the two words", async () => {
    const [at, waiting] = [await shop(), await shop()];
    await verify(kit, waiting.merchantId, "submitted");
    const missing = await call(kit, "POST", `/v1/storefronts/bq_${"x".repeat(22)}/visits`, undefined, {
      payload: { opened: "page" },
    });
    const unpublished = await visit(waiting, "page");
    for (const answer of [missing, unpublished])
      expect([answer.statusCode, answer.json<Json>()["code"]]).toEqual([404, "NOT_FOUND"]);
    for (const payload of [{ opened: "shop" }, {}, { opened: "page", variant_id: "var_1" }])
      expect(
        (await call(kit, "POST", `/v1/storefronts/${await publicIdOf(at)}/visits`, undefined, { payload })).statusCode,
      ).toBe(422);
    expect(await audience(at)).toMatchObject({ visits: 0 });
  });
});

describe("« Mon audience » (getShopAudience; T4, T6, T9, T20)", () => {
  it("counts who follows it now, and those since the month started, to the second", async () => {
    const at = await shop();
    const [first, second, third] = [await counter.shopper([]), await counter.shopper([]), await counter.shopper([])];
    const kept = await follow(at, first);
    await follow(at, second);
    await visited(at, "page");
    expect(await audience(at)).toMatchObject({ followers: 2, new_followers: 2, visits: 1 });
    // The month's last second, then the next month's first.
    const midnight = Date.parse("2027-01-01T00:00:00Z") - Date.parse(instant());
    kit.clock.advance(midnight - 1_000);
    let owner = await counter.again(at.owner);
    await visited(at, "product");
    expect(await audience(at, owner)).toMatchObject({ new_followers: 2, visits: 1, product_views: 1 });
    kit.clock.advance(1_000);
    expect(await audience(at, owner)).toEqual({
      ...{ followers: 2, new_followers: 0, visits: 0, product_views: 0 },
      ...{ since: "2027-01-01T00:00:00.000Z", server_time: instant() },
    });
    await follow(at, await counter.again(third));
    await visited(at, "page");
    expect(await audience(at, owner)).toMatchObject({ followers: 3, new_followers: 1, visits: 1 });
    kit.clock.advance(DAY_MS);
    owner = await counter.again(at.owner);
    await visited(at, "page");
    expect(await audience(at, owner)).toMatchObject({ visits: 2 });
    const left = await call(kit, "DELETE", `/v1/me/favourites/${kept}`, (await counter.again(first)).access);
    expect(left.statusCode).toBe(204);
    expect(await audience(at, owner)).toMatchObject({ followers: 2, new_followers: 1 });
  });

  it("is each of a merchant's branches' own, whose people are the whole merchant's (T17, T20)", async () => {
    const [zone, at] = [await counter.area(), await shop()];
    const second = { ...at, branchId: await addBranch(kit, at, zone.id, "Deuxième boutique") };
    const [one, both, clerk] = [await counter.shopper([]), await counter.shopper([]), await counter.clerk(second)];
    for (const [there, who] of [
      [at, one],
      [at, both],
      [second, both],
    ] as const)
      await follow(there, who);
    await visited(at, "page", one);
    await visited(second, "product", both);
    await visited(at, "page", clerk);
    expect(await audience(at)).toMatchObject({ followers: 2, new_followers: 2, visits: 1, product_views: 0 });
    expect(await audience(second)).toMatchObject({ followers: 1, new_followers: 1, visits: 0, product_views: 1 });
  });

  it("is the owner's and a manager's there alone", async () => {
    const [at, other] = [await shop(), await shop()];
    kit.clock.advance(HOUR_MS);
    const owner = await counter.again(at.owner);
    expect(await audience(at, await counter.manager(at))).toEqual(await audience(at, owner));
    const refusals: Json[] = [];
    for (const who of [await counter.clerk(at), await counter.again(other.owner), await counter.shopper([])]) {
      const answer = await asked(at, who);
      expect([403, 404]).toContain(answer.statusCode);
      refusals.push(answer.json<Json>());
    }
    expect((await asked(at, undefined)).statusCode).toBe(401);
    expect(JSON.stringify(refusals)).not.toMatch(/followers|visits/u);
  });
});
