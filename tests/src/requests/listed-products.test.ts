// What shops already list, before any request (searchListedProducts; B05; ADR-094; T1, T2, T4, T8, T9, T64, T66; FQ94,
// FQ108; docs/plans/stage-6-listed-first.md): by the buyer's words or the entry they name; at their price or below, for
// the quantity; of the rest, a count and an amount alone; and a price leaving at its instant. Which prices count is the
// rule's own test (../authz/prices.test.ts), and their order past the fiftieth ./daily-prices.test.ts's.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog, size, word } from "../catalog/published.ts";
import { Counter, idOf, keyed, made } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);

beforeAll(async () => {
  await daily.setUp();
});
afterAll(async () => {
  await kit.app.settled();
  await places.remove();
  await kit.close();
});

const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const words = (text: string) => ({ type: "words", words: text });
const entry = (id: string, requirements?: readonly Json[]) => ({
  type: "entry",
  entry_id: id,
  ...(requirements === undefined ? {} : { requirements }),
});
const required = (attribute: Json, importance = "required") => ({ ...attribute, importance, source: "explicit" });

/** A search, as a guest unless `token` says otherwise. */
const asked = (
  what: Json,
  zones: readonly string[],
  more: Json = {},
  token?: string,
): Promise<LightMyRequestResponse> =>
  call(kit, "POST", "/v1/listed-product-searches", token, {
    payload: { what, quantity: 1, zone_ids: zones, ...more },
  });
async function found(what: Json, zones: readonly string[], more: Json = {}, token?: string): Promise<Json> {
  const answer = await asked(what, zones, more, token);
  if (answer.statusCode !== 200) throw new Error(`listed-products: the search answered ${answer.body}`);
  return answer.json<Json>();
}
const items = (answer: Json) => answer["items"] as Json[];
/** What a search lists, in its order: each product with its total. */
const lines = (answer: Json) =>
  items(answer).map((item) => [idOf(item["variant"] as Json), item["total_xof"]] as const);
/** The catalog's own card of an entry, as its search gives it: with its main image alone, and a family's without its variants. */
async function cardOf(id: string): Promise<Json> {
  const card = (await call(kit, "GET", `/v1/catalog/entries/${id}`, undefined)).json<Json>();
  return Object.fromEntries(Object.entries(card).filter(([name]) => name !== "variants" && name !== "images"));
}
const compared = async (pack: string, zone: string): Promise<Json[]> =>
  (await call(kit, "GET", `/v1/daily-prices/${pack}?zone_id=${zone}`, undefined)).json<Json>()["prices"] as Json[];

describe("a search lists what shops sell at the buyer's price or below (B05; ADR-094)", () => {
  it("in words: each product with its shop, cheapest first, and of the dearer ones a count and an amount", async () => {
    const name = word("t").toLowerCase();
    const zone = await counter.area();
    const [small, large] = [
      await daily.pack({ title: `Télé ${name} petite` }),
      await daily.pack({ title: `Télé ${name} grande` }),
    ];
    const cheap = await daily.shop([small, large], zone.id);
    const dear = await daily.shop([small], zone.id);
    const elsewhere = await daily.shop([small]);
    await daily.confirm(dear, small, 90_000);
    kit.clock.advance(1_000);
    await daily.confirm(cheap, large, 120_000);
    await daily.confirm(cheap, small, 85_000);
    await daily.confirm(elsewhere, small, 10_000);
    const [first, second] = await compared(small, zone.id);
    const [large_] = await compared(large, zone.id);
    const card = (await call(kit, "GET", `/v1/daily-prices/${small}?zone_id=${zone.id}`, undefined)).json<Json>()[
      "variant"
    ];
    // The whole answer: the comparison's own prices, under their own ids, and nothing of the shop above.
    const answer = await asked(words(`télé ${name}`), [zone.id], { max_total_xof: 90_000 });
    expect(answer.json<Json>()).toEqual({
      items: [
        { variant: card, price: first, total_xof: 85_000 },
        { variant: card, price: second, total_xof: 90_000 },
      ],
      count: 2,
      above: { count: 1, lowest_total_xof: 120_000 },
      in_catalog: true,
      matches: [],
      counted_until: second?.["expires_at"],
      server_time: instant(),
    });
    expect(answer.body).not.toContain(large_?.["id"]);
    // Without a price, all of them; a franc less than the dearer, one.
    expect(lines(await found(words(`télé ${name}`), [zone.id]))).toEqual([
      [small, 85_000],
      [small, 90_000],
      [large, 120_000],
    ]);
    const less = await found(words(`télé ${name}`), [zone.id], { max_total_xof: 89_999 });
    expect(less).toMatchObject({ count: 1, above: { count: 2, lowest_total_xof: 90_000 } });
    // A signed-in buyer reads the same.
    const buyer = await counter.shopper([zone.id]);
    expect(await found(words(`télé ${name}`), [zone.id], { max_total_xof: 90_000 }, buyer.access)).toEqual(
      answer.json<Json>(),
    );
  });

  it("for the quantity asked: the total is compared, and one too large to pay is left out", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, 7_500);
    const three = (max: number) => found(entry(pack), [at.zoneId], { quantity: 3, max_total_xof: max });
    expect(await three(22_500)).toMatchObject({
      count: 1,
      items: [{ total_xof: 22_500, price: { amount_xof: 7_500 } }],
    });
    expect(await three(22_499)).toEqual({
      items: [],
      count: 0,
      above: { count: 1, lowest_total_xof: 22_500 },
      in_catalog: true,
      matches: [await cardOf(pack)],
      counted_until: instant(24 * HOUR_MS),
      server_time: instant(),
    });
    await daily.confirm(at, pack, 2_000_000);
    expect(await found(entry(pack), [at.zoneId], { quantity: 500 })).toMatchObject({ count: 1 });
    const none = await found(entry(pack), [at.zoneId], { quantity: 501 });
    expect(none).toEqual({
      items: [],
      count: 0,
      in_catalog: true,
      matches: [await cardOf(pack)],
      server_time: instant(),
    });
  });

  it("by its family, among the products that meet what's required (T64)", async () => {
    const zone = await counter.area();
    const [wide, narrow] = [
      await daily.pack(),
      await daily.pack({ attributes: [size(32), { type: "boolean", key: "wifi", value: true }] }),
    ];
    const family = idOf((await cardOf(wide))["family"] as Json);
    const at = await daily.shop([wide, narrow], zone.id);
    await daily.confirm(at, wide, 95_000);
    await daily.confirm(at, narrow, 60_000);
    expect(lines(await found(entry(family), [zone.id]))).toEqual([
      [narrow, 60_000],
      [wide, 95_000],
    ]);
    expect(lines(await found(entry(family, [required(size(43))]), [zone.id]))).toEqual([[wide, 95_000]]);
    expect(lines(await found(entry(family, [required(size(43), "preferred")]), [zone.id]))).toHaveLength(2);
    // The exact product too: one that doesn't meet it isn't what's asked for, nor what a request could be for.
    expect(await found(entry(narrow, [required(size(43))]), [zone.id])).toEqual({
      items: [],
      count: 0,
      in_catalog: false,
      matches: [],
      server_time: instant(),
    });
    // The family may be asked for, though no product of it is like that yet.
    const larger = await found(entry(family, [required(size(98))]), [zone.id]);
    expect([larger["count"], larger["in_catalog"], larger["matches"]]).toEqual([0, true, [await cardOf(family)]]);
    const wrong = await asked(entry(family, [required({ type: "boolean", key: "etanche", value: true })]), [zone.id]);
    expect([wrong.statusCode, wrong.json<Json>()["param"]]).toEqual([422, "requirements"]);
  });

  it("by a product since merged into another, as the one it became", async () => {
    const [kept, duplicate] = [await daily.pack(), idOf(await counter.variant())];
    const at = await daily.shop([kept]);
    await daily.confirm(at, kept, 5_000);
    await daily.merged(duplicate, kept);
    expect(lines(await found(entry(duplicate), [at.zoneId]))).toEqual([[kept, 5_000]]);
  });

  it("with what its shop says of it (ADR-092)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([]);
    const save = await call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, at.owner.access, {
      payload: {
        variant_id: pack,
        condition: "new",
        expected_version: 0,
        price: { amount_xof: 5_000, expected_version: 0 },
        details: { note: "Garantie de la boutique" },
      },
      headers: keyed(randomUUID()),
    });
    const said = made(save)["details"] as Json;
    const [listed] = items(await found(entry(pack), [at.zoneId]));
    expect((listed?.["price"] as Json)["details"]).toEqual({ id: said["id"], note: "Garantie de la boutique" });
  });
});

describe("what isn't listed (T1, T2, T64)", () => {
  it("drops a price at its instant, above the buyer's or not", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, 5_000);
    const until = instant(24 * HOUR_MS);
    kit.clock.advance(24 * HOUR_MS - 1);
    expect(await found(entry(pack), [at.zoneId])).toMatchObject({ count: 1, counted_until: until });
    expect(await found(entry(pack), [at.zoneId], { max_total_xof: 1 })).toMatchObject({
      count: 0,
      above: { count: 1 },
      counted_until: until,
    });
    kit.clock.advance(1);
    const matches = [await cardOf(pack)];
    const none = { items: [], count: 0, in_catalog: true, matches, server_time: instant() };
    expect(await found(entry(pack), [at.zoneId])).toEqual(none);
    expect(await found(entry(pack), [at.zoneId], { max_total_xof: 1 })).toEqual(none);
  });

  it("says whether the catalog knows it: a product nobody prices, a family without a product, or nothing", async () => {
    const zone = await counter.area();
    const name = word("n").toLowerCase();
    const pack = idOf(await counter.variant({ title: `Moulin ${name}` }));
    const nothing = (matches: readonly Json[]) => ({
      items: [],
      count: 0,
      in_catalog: matches.length > 0,
      matches,
      server_time: instant(),
    });
    const known = nothing([await cardOf(pack)]);
    expect(await found(words(`moulin ${name}`), [zone.id])).toEqual(known);
    expect(await found(entry(pack), [zone.id])).toEqual(known);
    const admin = await operator(kit, "admin");
    const catalog = new Catalog(kit, places, () => admin);
    const bare = idOf(await catalog.family(counter.screens, `Pressoir ${name}`, { attributes: [] }));
    expect(await found(words(`pressoir ${name}`), [zone.id])).toEqual(nothing([await cardOf(bare)]));
    expect(await found(entry(bare), [zone.id])).toEqual(nothing([await cardOf(bare)]));
    expect(await found(words(`moulin ${word("x").toLowerCase()}`), [zone.id])).toEqual(nothing([]));
    expect(await found(words("?!"), [zone.id])).toEqual(nothing([]));
    // One that isn't there, or that isn't published, is known the same way: not at all (T7).
    expect(await found(entry("var_absente"), [zone.id])).toEqual(nothing([]));
    const draft = idOf(await catalog.variantDraft(bare, `Brouillon ${name}`));
    expect(await found(entry(draft), [zone.id])).toEqual(nothing([]));
    expect(await found(words(`brouillon ${name}`), [zone.id])).toEqual(nothing([]));
  });

  it("names first what the shops list above the buyer's price, after its family when the words name it", async () => {
    const zone = await counter.area();
    const [name, brand] = [word("s").toLowerCase(), word("b").toLowerCase()];
    let admin = await operator(kit, "admin");
    const catalog = new Catalog(kit, places, () => admin);
    const phones = idOf(await catalog.family(counter.screens, `Smartphone ${name}`, { attributes: [] }));
    const cases = idOf(await catalog.family(counter.screens, `Étui ${name}`, { attributes: [] }));
    // Six cases whose own names say all the words, and one telephone found by its family's name with its own.
    const sold: string[] = [];
    for (const letter of ["A", "B", "C", "D", "E", "F"]) {
      admin = await operator(kit, "admin");
      sold.push(idOf(await catalog.variant(cases, `Coque ${letter} smartphone ${name} ${brand}`)));
    }
    admin = await operator(kit, "admin");
    const phone = idOf(await catalog.variant(phones, `${brand} Z9 ${name}`));
    const last = sold.at(-1) ?? "";
    for (const pack of [phone, last]) await daily.follow(pack);
    const at = await daily.shop([phone, last], zone.id);
    await daily.confirm(at, phone, 60_000);
    await daily.confirm(at, last, 80_000);
    const named = async (text: string, max: number) => {
      const answer = await found(words(text), [zone.id], { max_total_xof: max });
      return [answer["count"], (answer["matches"] as Json[]).map((card) => idOf(card))];
    };
    // Both words: the two listed, by price, then the first of the rest by title; five in all.
    expect(await named(`smartphone ${brand}`, 50_000)).toEqual([0, [phone, last, ...sold.slice(0, 3)]]);
    // The family's own name: before its product, which the words found through it.
    expect(await named(`smartphone ${name}`, 50_000)).toEqual([0, [phones, phone, last, ...sold.slice(0, 2)]]);
    // One at the buyer's price, and a request has nothing to name.
    expect(await named(`smartphone ${brand}`, 60_000)).toEqual([1, []]);
    // With no price left, what the words find: the catalog's own list, then its family's products.
    kit.clock.advance(24 * HOUR_MS);
    expect(await named(`smartphone ${brand}`, 50_000)).toEqual([0, sold.slice(0, 5)]);
    expect(await named(`z9 smartphone ${brand}`, 50_000)).toEqual([0, [phone]]);
    // Archived, it's found by nobody.
    admin = await operator(kit, "admin");
    await catalog.archive(phone);
    expect(await named(`z9 smartphone ${brand}`, 50_000)).toEqual([0, []]);
    expect(await found(entry(phone), [zone.id])).toMatchObject({ in_catalog: false, matches: [] });
  });

  it("counts for Studio the words a buyer searched that the catalog doesn't know, and no guest's (FQ94)", async () => {
    const zone = await counter.area();
    const searches = async () => {
      await kit.app.settled();
      const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.unmet_search`;
      return row?.n ?? 0;
    };
    const before = await searches();
    const unknown = words(`zorglub ${word("z").toLowerCase()}`);
    await found(unknown, [zone.id]);
    expect(await searches()).toBe(before);
    const buyer = await counter.shopper([zone.id]);
    await found(unknown, [zone.id], { max_total_xof: 5_000 }, buyer.access);
    expect(await searches()).toBe(before + 1);
    // One the catalog knows isn't counted, though no shop lists it.
    const name = word("k").toLowerCase();
    await counter.variant({ title: `Kettle ${name}` });
    await found(words(`kettle ${name}`), [zone.id], {}, buyer.access);
    expect(await searches()).toBe(before + 1);
  });
});
