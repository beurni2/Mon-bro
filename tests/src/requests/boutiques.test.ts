// Les boutiques and what a shop's page says it has (listStorefronts, getPublicStorefront's `products`; ADR-099, FQ163;
// T1, T2, T6, T7, T9, T10, T16, T17, T68, T73; docs/plans/stage-6-boutiques.md): the shops of the zones asked, in one
// order for everybody, page by page, each with what it sells; and one shop's products, new and there now, with the price
// that counts and never an old one. A shop's photo is ../counter/storefront-photos.test.ts's, its plans
// ../pro/campaign-reads.test.ts's, and following one ./favourites.test.ts's.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Seller, type Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, DAY_MS, HOUR_MS } from "../pro/daily-prices.ts";
import { addLater, checkApproved, verify } from "../pro/shops.ts";
import { word } from "../catalog/published.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);

beforeAll(() => daily.setUp());
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** All of Studio's switches, which off together at a branch suspend it (0013). */
const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const listOf = (value: Json, field: string) => value[field] as Json[];
const names = (page: Json) => listOf(page, "items").map((shop) => shop["name"]);

const asked = (zones: readonly string[], more: Json = {}, who?: Who): Promise<LightMyRequestResponse> => {
  const query = new URLSearchParams(zones.map((zone) => ["zone_id", zone]));
  for (const [name, value] of Object.entries(more)) query.append(name, String(value));
  return call(kit, "GET", `/v1/storefronts?${query.toString()}`, who?.access);
};
const listed = async (zones: readonly string[], more: Json = {}, who?: Who): Promise<Json> => {
  const answer = await asked(zones, more, who);
  if (answer.statusCode !== 200) throw new Error(`boutiques: the list answered ${answer.body}`);
  return answer.json<Json>();
};
const publicIdOf = async (branchId: string): Promise<string> => {
  const [row] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${branchId}`;
  if (row === undefined) throw new Error("boutiques: no such branch");
  return row.public_id;
};
const pageOf = async (branchId: string): Promise<Json> => {
  const answer = await call(kit, "GET", `/v1/storefronts/${await publicIdOf(branchId)}`, undefined);
  if (answer.statusCode !== 200) throw new Error(`boutiques: the page answered ${answer.body}`);
  return answer.json<Json>();
};
const named = (branchId: string, name: string) =>
  kit.sql`UPDATE app.branch SET name = ${name}, version = version + 1 WHERE id = ${branchId}`;
/** A shop in the zone, by this name, that says it has `packs`. */
async function shopNamed(name: string, zoneId: string, packs: readonly string[] = []): Promise<Seller> {
  const at = await daily.shop(packs, zoneId);
  await named(at.branchId, name);
  return at;
}
const has = (at: Seller, pack: string, availability = "available") =>
  daily.change(at, pack, "set_availability", { availability });
const versionOf = async (at: Seller, pack: string): Promise<number> => {
  const [row] = await kit.sql<{ version: number }[]>`
    SELECT version FROM app.branch_product WHERE branch_id = ${at.branchId} AND variant_id = ${pack} AND state <> 'removed'`;
  return row?.version ?? 0;
};
/** A category Studio offers. */
const category = (name: string) => places.category(true, undefined, `${name} ${word("r")}`);
const sells = (at: Seller, ...ids: readonly string[]) => kit.sql`
  INSERT INTO app.merchant_category (merchant_id, category_id) SELECT ${at.merchantId}, unnest(${ids as string[]}::text[])`;

describe("the shops of the zones asked (listStorefronts)", () => {
  it("lists those whose page guests can open and that take buyers, each as its page says it, and nothing more (T9, T16)", async () => {
    const [zone, other] = [await counter.area(), await counter.area()];
    const at = await shopNamed("Maison Awa", zone.id);
    await shopNamed("Chez Moussa", other.id);
    const suspended = await shopNamed("Boutique suspendue", zone.id);
    for (const feature of FEATURES) await counter.switched(feature, "branch", suspended.branchId, false);
    const waiting = await shopNamed("Boutique en attente", zone.id);
    await verify(kit, waiting.merchantId, "submitted");
    const limited = await shopNamed("Boutique restreinte", zone.id);
    await verify(kit, limited.merchantId, "restricted", ["answer_requests"]);

    const page = await listed([zone.id]);
    expect(names(page)).toEqual(["Boutique restreinte", "Maison Awa"]);
    const view = (await pageOf(at.branchId))["storefront"] as Json;
    expect(listOf(page, "items")[1]).toEqual({
      public_id: view["public_id"],
      name: "Maison Awa",
      zone: { id: zone.id, name: zone.name },
      standing: "verified",
      categories: view["categories"],
    });
    expect(listOf(page, "items")[0]).toMatchObject({ standing: "restricted" });
    expect(Object.keys(page).sort()).toEqual(["items", "server_time"]);
    expect(page["server_time"]).toBe(instant());
    // The names its page gives its categories are those of its `category_ids`, in their order.
    expect(listOf(view, "categories").map(idOf)).toEqual(view["category_ids"]);
    // And one Studio offers no longer isn't among them.
    const [rice, tools] = [await category("Riz"), await category("Outils")];
    await sells(at, rice.id, tools.id);
    const sold = async () => listOf(listOf(await listed([zone.id]), "items")[1] ?? {}, "categories").map(idOf);
    expect(await sold()).toEqual(expect.arrayContaining([rice.id, tools.id]));
    expect(await sold()).toEqual(listOf((await pageOf(at.branchId))["storefront"] as Json, "categories").map(idOf));
    await kit.sql`UPDATE app.category SET active = false WHERE id = ${tools.id}`;
    expect(await sold()).not.toContain(tools.id);
    expect(await sold()).toContain(rice.id);
    const now = await listed([zone.id]);

    // The same for anyone, signed in or not, its own people included.
    const guest = { ...now, server_time: "" };
    const signedIn = [at.owner, await counter.shopper([zone.id]), await operator(kit, "admin")];
    for (const who of signedIn) expect({ ...(await listed([zone.id], {}, who)), server_time: "" }).toEqual(guest);
    // Several zones at once; one that isn't there, or that has closed, has no shop (T17).
    expect(names(await listed([zone.id, other.id, randomId("zon")]))).toEqual([
      "Boutique restreinte",
      "Chez Moussa",
      "Maison Awa",
    ]);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    expect(await listed([zone.id])).toEqual({ items: [], server_time: instant() });
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zone.id}`;
    // An address added since is there once Studio has approved it (FQ146).
    const later = await addLater(kit, at, zone.id, "Annexe Awa");
    expect(names(await listed([zone.id]))).not.toContain("Annexe Awa");
    await checkApproved(kit, later);
    expect(names(await listed([zone.id]))).toContain("Annexe Awa");
  });

  it("puts those with a price that counts first, then goes by French name, page by page, whoever follows them (T2, T73)", async () => {
    const zone = await counter.area();
    const pack = await daily.pack();
    const [zinc, eau, , , same] = [
      await shopNamed("Zinc et Fer", zone.id, [pack]),
      await shopNamed("Eau Vive", zone.id, [pack]),
      await shopNamed("Épicerie du Coin", zone.id),
      await shopNamed("Étoile", zone.id),
      await shopNamed("Étoile", zone.id),
    ];
    // Many follow the last one: nobody's order changes.
    for (let n = 0; n < 3; n += 1)
      made(
        await call(kit, "POST", "/v1/me/favourites", (await counter.shopper([])).access, {
          payload: { type: "shop", public_id: await publicIdOf(same.branchId) },
          headers: keyed(randomUUID()),
        }),
      );
    await daily.confirm(zinc, pack, 9_000);
    const order = ["Zinc et Fer", "Eau Vive", "Épicerie du Coin", "Étoile", "Étoile"];
    const whole = await listed([zone.id]);
    expect(names(whole)).toEqual(order);
    const twins = listOf(whole, "items")
      .slice(3)
      .map((shop) => shop["public_id"] as string);
    expect(twins).toEqual([...twins].sort());

    const walked: unknown[] = [];
    let cursor: Json = {};
    for (let n = 0; n < order.length; n += 1) {
      const page = await listed([zone.id], { limit: 1, ...cursor });
      walked.push(...listOf(page, "items"));
      expect("next_cursor" in page).toBe(n < order.length - 1);
      cursor = { cursor: page["next_cursor"] };
    }
    expect(walked).toEqual(whole["items"]);
    // A shop whose name changes between two pages takes nobody's place.
    const first = await listed([zone.id], { limit: 2 });
    await named(eau.branchId, "Zèbre");
    expect(names(await listed([zone.id], { cursor: first["next_cursor"] }))).toEqual([...order.slice(2), "Zèbre"]);

    // To its price's last second, and no more.
    kit.clock.advance(DAY_MS - 1_000);
    expect(names(await listed([zone.id]))[0]).toBe("Zinc et Fer");
    kit.clock.advance(1_000);
    expect(names(await listed([zone.id]))).toEqual(["Épicerie du Coin", "Étoile", "Étoile", "Zèbre", "Zinc et Fer"]);
    for (const wrong of ["pas une place", "2.WmluYw.bq_x", `0.${Buffer.from("a\u0000").toString("base64url")}.bq_x`]) {
      const refused = await asked([zone.id], { cursor: wrong });
      expect([refused.statusCode, refused.json<Json>()["param"]], wrong).toEqual([422, "cursor"]);
    }
    expect((await asked([])).statusCode).toBe(422);
  });
});

describe("what a shop has now, on its page (getPublicStorefront `products`)", () => {
  const products = async (at: Seller) => {
    const page = await pageOf(at.branchId);
    const shown = listOf(page, "products");
    expect(page["product_count"]).toBe(shown.length);
    return shown;
  };
  const ids = (shown: readonly Json[]) => shown.map((product) => idOf(product["variant"] as Json));

  it("lists what it says it has, with the price that counts and never an old one, the priced first, then by title (T2)", async () => {
    const [soap, rice, oil, water] = [await daily.pack(), await daily.pack(), await daily.pack(), await daily.pack()];
    for (const [pack, title] of [
      [soap, "Savon"],
      [rice, "Riz brisé"],
      [oil, "Huile de maïs"],
      [water, "Eau"],
    ] as const)
      await daily.nextVersion(pack, { title });
    const at = await daily.shop([soap, rice, oil, water]);
    // Registered without a word on whether it has them: nothing to say (`unknown`).
    expect(await products(at)).toEqual([]);
    for (const pack of [soap, rice, water]) await has(at, pack);
    await daily.confirm(at, soap, 500);
    kit.clock.advance(HOUR_MS);
    // Confirming a price says the shop has it, whatever its list says.
    await daily.confirm({ ...at, owner: await counter.again(at.owner) }, oil, 8_250);
    const shown = await products(at);
    expect(ids(shown)).toEqual([oil, soap, water, rice]);
    // The price Le Prix du Jour compares, under its id; and the card, as its own page has it.
    const compared = await call(kit, "GET", `/v1/daily-prices/${oil}?zone_id=${at.zoneId}`, undefined);
    const [price] = listOf(compared.json<Json>(), "prices");
    expect(shown[0]).toEqual({
      variant: expect.objectContaining({ id: oil, title: "Huile de maïs" }) as unknown,
      price: {
        id: price?.["id"],
        amount_xof: 8_250,
        confirmed_at: instant(),
        expires_at: instant(DAY_MS),
      },
    });
    expect(Object.keys(shown[2] ?? {})).toEqual(["variant"]);

    // Its last second, then the next: a price ends, and what the shop said it has stays, without one.
    kit.clock.advance(DAY_MS - HOUR_MS - 1_000);
    expect(ids(await products(at))).toEqual([oil, soap, water, rice]);
    kit.clock.advance(1_000);
    const after = await products(at);
    expect(ids(after)).toEqual([oil, water, rice, soap]);
    expect(after[3]).not.toHaveProperty("price");
    kit.clock.advance(HOUR_MS);
    const last = await products(at);
    expect(ids(last)).toEqual([water, oil, rice, soap]);
    for (const product of last) expect(Object.keys(product)).toEqual(["variant"]);
  });

  it("leaves out what ran out, what it took out, used goods, and what nobody could read or ask a price for (T10, T64)", async () => {
    const [kept, paused, removed, off, sold, stopped] = [
      await daily.pack(),
      await daily.pack(),
      await daily.pack(),
      await daily.pack(),
      await daily.pack(),
      await daily.pack(),
    ];
    // Published, never followed by Studio nor priced by a shop.
    const unfollowed = idOf(await counter.variant());
    const used = await daily.pack({ conditions: ["new", "used"] });
    const at = await daily.shop([kept, paused, removed, off, sold, stopped, unfollowed]);
    await daily.register(at, [used], "used");
    for (const pack of [kept, paused, removed, off, sold, stopped, unfollowed]) await has(at, pack);
    await kit.sql`UPDATE app.branch_product SET availability = 'available', version = version + 1
                  WHERE branch_id = ${at.branchId} AND variant_id = ${used}`;
    expect(new Set(ids(await products(at)))).toEqual(new Set([kept, paused, removed, off, sold, stopped]));

    await daily.change(at, paused, "pause");
    await daily.change(at, removed, "remove");
    await has(at, off, "unavailable");
    // Said unavailable among its prices, though its list still says it has it: the last word is the one that counts.
    await daily.confirm(at, sold, 3_000);
    await daily.say(at, { variant_id: sold, expected_version: 1 });
    await daily.stop(stopped);
    expect(ids(await products(at))).toEqual([kept]);
    kit.clock.advance(1_000);
    const later = { ...at, owner: await counter.again(at.owner) };
    await daily.say(later, { variant_id: sold, expected_version: 2, amount_xof: 3_100 });
    expect(new Set(ids(await products(at)))).toEqual(new Set([kept, sold]));

    // Its last one is kept for somebody: it isn't there, and nothing says why or how many there are.
    made(await counter.recorded(later, { variant_id: kept, reason: "received", quantity: 1 }));
    await daily.confirm(later, kept, 2_000);
    const both = await products(at);
    expect(new Set(ids(both))).toEqual(new Set([kept, sold]));
    const price = both.find((product) => idOf(product["variant"] as Json) === kept);
    const buyer = await counter.shopper([at.zoneId]);
    made(
      await call(kit, "POST", "/v1/reservations", buyer.access, {
        payload: {
          source: { type: "daily_price", price_id: (price?.["price"] as Json)["id"], price_version: 1 },
          variant_id: kept,
          quantity: 1,
          accepted_total_xof: 2_000,
        },
        headers: keyed(randomUUID()),
      }),
    );
    expect(ids(await products(at))).toEqual([sold]);
    // From the instant its time to collect ends, whatever the worker has done (T1); its price has ended too.
    kit.clock.advance(DAY_MS);
    expect(await products(at)).toEqual(
      expect.arrayContaining([{ variant: expect.objectContaining({ id: kept }) as unknown }]),
    );
  });

  it("believes what the shop said last: « Indisponible » among its prices holds its day, then until it says otherwise", async () => {
    const [stated, counted] = [await daily.pack(), await daily.pack()];
    let at = await daily.shop([stated, counted]);
    const again = async () => {
      at = { ...at, owner: await counter.again(at.owner) };
      return at;
    };
    await has(at, stated);
    // Some received, with no word on whether it has it: its count says so.
    made(await counter.recorded(at, { variant_id: counted, reason: "received", quantity: 3 }));
    expect(new Set(ids(await products(at)))).toEqual(new Set([stated, counted]));
    for (const pack of [stated, counted]) {
      await daily.confirm(at, pack, 1_000);
      await daily.say(at, { variant_id: pack, expected_version: 1 });
    }
    expect(await products(at)).toEqual([]);
    // Its own words saved alone change nothing; nor do the next days by themselves, with its older « disponible ».
    const saved = async () =>
      made(
        await call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, (await again()).owner.access, {
          payload: {
            ...{ variant_id: stated, condition: "new", expected_version: await versionOf(at, stated) },
            details: { note: "Livré dans son carton." },
          },
          headers: keyed(randomUUID()),
        }),
      );
    kit.clock.advance(HOUR_MS);
    await saved();
    expect(await products(at)).toEqual([]);
    kit.clock.advance(3 * DAY_MS);
    expect(await products(at)).toEqual([]);
    // Then the shop says it has it: in its list, or by what it receives of one its list said it had none of.
    await has(await again(), stated, "unavailable");
    expect(await products(at)).toEqual([]);
    await has(at, stated);
    expect(ids(await products(at))).toEqual([stated]);
    await has(at, counted, "unavailable");
    made(await counter.recorded(at, { variant_id: counted, reason: "received", quantity: 2 }));
    expect(new Set(ids(await products(at)))).toEqual(new Set([stated, counted]));
  });

  it("follows a product Studio merged into another, once", async () => {
    const [duplicate, kept] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([duplicate]);
    await has(at, duplicate);
    expect(ids(await products(at))).toEqual([duplicate]);
    await daily.merged(duplicate, kept);
    expect(ids(await products(at))).toEqual([kept]);
  });

  it("has nothing to come for while the shop takes no buyers, and all of it again after (FQ42)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await has(at, pack);
    await daily.confirm(at, pack, 2_000);
    expect(ids(await products(at))).toEqual([pack]);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
    expect(await pageOf(at.branchId)).toMatchObject({
      storefront: { standing: "closed" },
      products: [],
      product_count: 0,
      prices: [],
    });
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${at.zoneId}`;
    // Le Prix du Jour off for it alone: the product stays, and its price says nothing (S14).
    await counter.switched("daily_prices", "branch", at.branchId, false);
    const [shown] = await products(at);
    expect(shown).toEqual({ variant: expect.objectContaining({ id: pack }) as unknown });
  });
});
