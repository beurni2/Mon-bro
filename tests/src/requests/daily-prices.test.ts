// Le Prix du Jour as buyers and guests read it (listDailyProducts, compareDailyPrices and a storefront's prices;
// B04, B10, B11, B31, W03; spec §6, §18; cat §9.1; A06, CAT-07, UX03; T1, T2, T4, T6, T7, T9, T19, T64; FQ51;
// docs/plans/stage-3-compare.md): the prices that count in the zones named, their count, range and order; a
// price leaving at its instant; whatever takes a shop's or a pack's prices off; the list and its pages; a shop's
// own page; and a price confirmed while the page is being read. Which prices count is the rule's own test
// (../authz/prices.test.ts).
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Catalog, word } from "../catalog/published.ts";
import { Counter, idOf, type Seller } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { approvedImage, nextVersion } from "../pro/campaign-rows.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { addBranch, checkApproved } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
let admin: { access: string; id: string };
let catalog: Catalog;
let family: string;

beforeAll(async () => {
  await daily.setUp();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  family = idOf(await catalog.family(await catalog.category(`Rayon ${word("r")}`), `Famille ${word("f")}`));
});
// The clock moves by hours below, past a session.
beforeEach(async () => {
  admin = await operator(kit, "admin");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const listOf = (answer: Json, field: string) => answer[field] as Json[];
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};

/** A public read, as a guest unless `token` says otherwise. */
const asked = (path: string, zones: readonly string[], more: Json = {}, token?: string) => {
  const query = new URLSearchParams(zones.map((zone) => ["zone_id", zone]));
  for (const [name, value] of Object.entries(more)) query.set(name, String(value));
  return call(kit, "GET", `/v1/daily-prices${path}?${query.toString()}`, token);
};
async function read(path: string, zones: readonly string[], more: Json = {}): Promise<Json> {
  const answer = await asked(path, zones, more);
  if (answer.statusCode !== 200) throw new Error(`daily-prices: the read answered ${answer.body}`);
  return answer.json<Json>();
}
const compare = (pack: string, ...zones: string[]) => read(`/${pack}`, zones);
const page = async (at: Seller): Promise<Json> => {
  const answer = await call(kit, "GET", `/v1/storefronts/${await publicIdOf(at.branchId)}`, undefined);
  if (answer.statusCode !== 200) throw new Error(`daily-prices: the storefront answered ${answer.body}`);
  return answer.json<Json>();
};

async function publicIdOf(branchId: string): Promise<string> {
  const [row] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${branchId}`;
  if (row === undefined) throw new Error("daily-prices: no such branch");
  return row.public_id;
}

/** What a price should read as, from what the database holds of the shop: its page's id, its name, its zone. */
async function priceOf(at: Seller, pack: string, amount: number, confirmedAt: string): Promise<Json> {
  const [row] = await kit.sql<Record<string, string>[]>`
    SELECT q.id, b.public_id, b.name, z.id AS zone_id, z.name AS zone_name
    FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id JOIN app.zone z ON z.id = b.zone_id
    WHERE q.branch_id = ${at.branchId} AND q.variant_id = ${pack}`;
  return {
    id: row?.["id"],
    version: 1,
    shop: {
      public_id: row?.["public_id"],
      name: row?.["name"],
      zone: { id: row?.["zone_id"], name: row?.["zone_name"] },
    },
    amount_xof: amount,
    confirmed_at: confirmedAt,
    expires_at: new Date(Date.parse(confirmedAt) + 24 * HOUR_MS).toISOString(),
    reservable: false,
  };
}

const cardOf = async (pack: string): Promise<Json> => {
  const entry = (await call(kit, "GET", `/v1/catalog/entries/${pack}`, undefined)).json<Json>();
  const fields = ["id", "title", "attributes", "image", "brand", "model", "grade", "generic", "pack"];
  return Object.fromEntries(Object.entries(entry).filter(([name]) => fields.includes(name)));
};

/**
 * `count` more shops in the zone, each with a price of the pack, as the first shop's rows copied: their amounts
 * go up from `amount`, one franc at a time, each confirmed a second before the last, so the dearest ends first.
 */
async function crowd(at: Seller, zoneId: string, pack: string, count: number, amount: number): Promise<void> {
  const tag = word("c").toLowerCase();
  await kit.sql.begin(async (tx) => {
    const copied = async (table: string, where: string, change: string) => {
      await tx.unsafe(
        `INSERT INTO app.${table}
         SELECT (pg_catalog.jsonb_populate_record(r, ${change})).* FROM app.${table} r, generate_series(1, ${String(count)}) i
         WHERE ${where}`,
      );
    };
    const id = (kind: string) => `'${kind}_${tag}_' || i`;
    await copied("merchant", `r.id = '${at.merchantId}'`, `jsonb_build_object('id', ${id("mch")})`);
    await copied(
      "verification",
      `r.merchant_id = '${at.merchantId}'`,
      `jsonb_build_object('id', ${id("ver")}, 'merchant_id', ${id("mch")})`,
    );
    await copied(
      "branch",
      `r.id = '${at.branchId}'`,
      `jsonb_build_object('id', ${id("bra")}, 'public_id', ${id("pub")}, 'merchant_id', ${id("mch")}, 'zone_id', '${zoneId}')`,
    );
    await copied(
      "branch_product",
      `r.branch_id = '${at.branchId}' AND r.variant_id = '${pack}'`,
      `jsonb_build_object('id', ${id("bpr")}, 'branch_id', ${id("bra")})`,
    );
    await tx`
      INSERT INTO app.retail_quote (id, branch_id, variant_id, version, availability, amount_xof, amount_version,
                                    catalog_version, confirmed_at)
      SELECT 'prc_' || ${tag} || '_' || i, 'bra_' || ${tag} || '_' || i, q.variant_id, 1, 'in_stock',
             ${amount}::int8 + i, 1, q.catalog_version, q.confirmed_at - i * interval '1 second'
      FROM app.retail_quote q, generate_series(1, ${count}::int4) i
      WHERE q.branch_id = ${at.branchId} AND q.variant_id = ${pack}`;
    await tx`
      INSERT INTO app.retail_quote_version (quote_id, version, availability, amount_xof, amount_version,
                                            catalog_version, confirmed_at, person_id, request_id)
      SELECT n.id, 1, 'in_stock', n.amount_xof, 1, n.catalog_version, n.confirmed_at, s.person_id, s.request_id
      FROM app.retail_quote n, app.retail_quote_version s JOIN app.retail_quote q ON q.id = s.quote_id
      WHERE n.id LIKE 'prc_' || ${tag} || '_%' AND q.branch_id = ${at.branchId} AND q.variant_id = ${pack}
        AND s.version = 1`;
  });
}

/**
 * `count` more packs, followed, that the shop sells at a price, as its rows of `pack` copied: their amounts go up
 * from `amount`, one franc at a time, each confirmed a second before the last, so the dearest ends first.
 */
async function manyPacks(at: Seller, pack: string, count: number, amount: number): Promise<void> {
  const tag = word("s").toLowerCase();
  await kit.sql.begin(async (tx) => {
    const id = (kind: string) => tx`${`${kind}_${tag}_`} || i`;
    const each = tx`generate_series(1, ${count}::int4) i`;
    await tx`
      INSERT INTO app.catalog_entry
      SELECT (jsonb_populate_record(e, jsonb_build_object('id', ${id("var")}))).*
      FROM app.catalog_entry e, ${each} WHERE e.id = ${pack}`;
    await tx`
      INSERT INTO app.variant
      SELECT (jsonb_populate_record(v, jsonb_build_object('id', ${id("var")}, 'label', v.label || ' ' || i,
                                                          'equivalence_key', v.equivalence_key || ' ' || i))).*
      FROM app.variant v, ${each} WHERE v.id = ${pack}`;
    await tx`
      INSERT INTO app.catalog_version
      SELECT (jsonb_populate_record(v, jsonb_build_object('entry_id', ${id("var")}, 'title', v.title || ' ' || i, 'state', 'draft',
                                                          'published_at', NULL, 'published_by', NULL))).*
      FROM app.catalog_version v, ${each} WHERE v.entry_id = ${pack}`;
    await tx`
      UPDATE app.catalog_version SET state = 'published', published_at = saved_at, published_by = saved_by
      WHERE entry_id LIKE ${`var_${tag}_%`}`;
    await tx`
      INSERT INTO app.daily_pack_change
      SELECT (jsonb_populate_record(c, jsonb_build_object('id', ${id("dpc")}, 'variant_id', ${id("var")}))).*
      FROM app.daily_pack_change c, ${each} WHERE c.variant_id = ${pack}`;
    await tx`
      INSERT INTO app.daily_pack
      SELECT (jsonb_populate_record(d, jsonb_build_object('variant_id', ${id("var")}, 'change_id', ${id("dpc")}))).*
      FROM app.daily_pack d, ${each} WHERE d.variant_id = ${pack}`;
    await tx`
      INSERT INTO app.branch_product
      SELECT (jsonb_populate_record(p, jsonb_build_object('id', ${id("bpr")}, 'variant_id', ${id("var")}))).*
      FROM app.branch_product p, ${each} WHERE p.branch_id = ${at.branchId} AND p.variant_id = ${pack}`;
    const said = tx`jsonb_build_object('amount_xof', ${amount}::int8 + i, 'confirmed_at', q.confirmed_at - i * interval '1 second')`;
    await tx`
      INSERT INTO app.retail_quote
      SELECT (jsonb_populate_record(q, ${said} || jsonb_build_object('id', ${id("prc")}, 'variant_id', ${id("var")}))).*
      FROM app.retail_quote q, ${each} WHERE q.branch_id = ${at.branchId} AND q.variant_id = ${pack}`;
    await tx`
      INSERT INTO app.retail_quote_version
      SELECT (jsonb_populate_record(s, ${said} || jsonb_build_object('quote_id', ${id("prc")}))).*
      FROM app.retail_quote_version s JOIN app.retail_quote q ON q.id = s.quote_id, ${each}
      WHERE q.branch_id = ${at.branchId} AND q.variant_id = ${pack}`;
  });
}

describe("one pack's prices in the zones named (compareDailyPrices; B11)", () => {
  it("compares the exact pack alone: another brand's beside it is another comparison (CAT-07)", async () => {
    const title = `Huile ${word("h")}`;
    const [oil, other] = [
      await daily.pack({ title: `${title} Savor`, brand: `Savor ${word("s")}` }),
      await daily.pack({ title: `${title} Dinor`, brand: `Dinor ${word("d")}` }),
    ];
    const [near, far] = [await counter.area(), await counter.area()];
    const first = await daily.shop([oil, other], near.id);
    const second = await daily.shop([oil], far.id);
    const elsewhere = await daily.shop([oil]);
    await daily.confirm(first, oil, 8_250);
    await daily.confirm(first, other, 7_000);
    const early = instant();
    kit.clock.advance(HOUR_MS / 6);
    await daily.confirm(second, oil, 7_900);
    await daily.confirm(elsewhere, oil, 5_000);
    const late = instant();
    kit.clock.advance(1_000);
    // The whole answer: the shops by their public page, never the branch's own id.
    expect(await compare(oil, near.id, far.id)).toEqual({
      variant: await cardOf(oil),
      variant_version: 1,
      followed: true,
      shops: 2,
      range: { lowest_xof: 7_900, highest_xof: 8_250 },
      prices: [await priceOf(second, oil, 7_900, late), await priceOf(first, oil, 8_250, early)],
      // The dearer one was confirmed first, so it ends first.
      counted_until: new Date(Date.parse(early) + 24 * HOUR_MS).toISOString(),
      server_time: instant(),
    });
    expect(await compare(other, near.id, far.id)).toMatchObject({ shops: 1, range: { lowest_xof: 7_000 } });
    expect(await compare(oil, far.id)).toMatchObject({ shops: 1, range: { lowest_xof: 7_900, highest_xof: 7_900 } });
  });

  it("shows every photograph of the pack, and its first alone on the list's card (ADR-084)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, 2_000);
    expect(await compare(pack, at.zoneId)).not.toHaveProperty("images");
    const AT = "2026-12-02T08:45:00Z";
    const photos = await kit.sql.begin(async (tx) => {
      const made = [await approvedImage(tx, admin.id, AT), await approvedImage(tx, admin.id, AT)] as const;
      await nextVersion(tx, pack, { by: admin.id, at: AT, imageId: made[0], moreImageIds: [made[1]] });
      return made;
    });
    const shown = await compare(pack, at.zoneId);
    expect(listOf(shown, "images").map(idOf)).toEqual(photos);
    expect(listOf(shown, "images")[0]).toEqual((shown["variant"] as Json)["image"]);
    const [listed] = listOf(await read("", [at.zoneId]), "items");
    expect(idOf((listed?.["variant"] as Json)["image"] as Json)).toBe(photos[0]);
    expect(JSON.stringify(listed)).not.toContain(photos[1]);
  });

  it("orders equal amounts by the latest confirmation, then by id", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const shop = () => daily.shop([pack], zone.id);
    const [a, b, c] = [await shop(), await shop(), await shop()];
    await daily.confirm(a, pack, 2_000);
    kit.clock.advance(1_000);
    await daily.confirm(b, pack, 2_000);
    await daily.confirm(c, pack, 2_000);
    const ids = (
      await kit.sql<{ id: string }[]>`
      SELECT id FROM app.retail_quote WHERE variant_id = ${pack} ORDER BY confirmed_at DESC, id COLLATE "C"`
    ).map(({ id }) => id);
    const prices = listOf(await compare(pack, zone.id), "prices");
    expect(prices.map((price) => price["id"])).toEqual(ids);
    expect(ids).toHaveLength(3);
    // The list names the comparison's first price as its lowest (FQ51).
    const [listed] = listOf(await read("", [zone.id]), "items");
    expect(listed).toMatchObject({ variant: { id: pack }, shops: 3, lowest: prices[0] });
  });

  it("drops a price at its instant, and the count and the range with it (UX03; A06)", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const [cheap, dear] = [await daily.shop([pack], zone.id), await daily.shop([pack], zone.id)];
    await daily.confirm(cheap, pack, 13_500);
    kit.clock.advance(HOUR_MS);
    await daily.confirm({ ...dear, owner: await counter.again(dear.owner) }, pack, 14_200);
    const both = await compare(pack, zone.id);
    expect(both).toMatchObject({ shops: 2, range: { lowest_xof: 13_500, highest_xof: 14_200 } });
    expect(both["counted_until"]).toBe(instant(23 * HOUR_MS));
    kit.clock.advance(23 * HOUR_MS - 1);
    expect(await compare(pack, zone.id)).toMatchObject({ shops: 2 });
    kit.clock.advance(1);
    const left = await compare(pack, zone.id);
    expect(left).toMatchObject({
      shops: 1,
      range: { lowest_xof: 14_200, highest_xof: 14_200 },
      counted_until: instant(HOUR_MS),
    });
    expect(listOf(left, "prices")).toHaveLength(1);
    kit.clock.advance(HOUR_MS);
    // None: no range, no count's end, and nothing says there was one.
    expect(await compare(pack, zone.id)).toEqual({
      variant: await cardOf(pack),
      variant_version: 1,
      followed: true,
      shops: 0,
      prices: [],
      server_time: instant(),
    });
  });

  it("leaves out a shop said unavailable, switched off, suspended, or in a zone since closed", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const at = await daily.shop([pack], zone.id);
    await daily.confirm(at, pack, 9_000);
    const shops = async () => (await compare(pack, zone.id))["shops"];
    expect(await shops()).toBe(1);
    await counter.switched("daily_prices", "branch", at.branchId, false);
    expect(await shops()).toBe(0);
    await counter.switched("daily_prices", "branch", at.branchId, true);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    expect(await shops()).toBe(0);
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zone.id}`;
    expect(await shops()).toBe(1);
    // A suspension is every feature switched off there (S14).
    const features = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
    for (const key of features) await counter.switched(key, "branch", at.branchId, false);
    expect(await shops()).toBe(0);
    for (const key of features) await counter.switched(key, "branch", at.branchId, true);
    expect(await shops()).toBe(1);
    await daily.say(at, { variant_id: pack, expected_version: 1 });
    expect(await compare(pack, zone.id)).toMatchObject({ followed: true, shops: 0, prices: [] });
  });

  it("leaves out a branch added since its shop's file was sent, in the comparison and the list, until Studio approves it (FQ88, FQ146)", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const at = await daily.shop([pack], zone.id);
    await daily.confirm(at, pack, 9_000);
    kit.clock.advance(1_000);
    const annexe = { ...at, branchId: await addBranch(kit, at, zone.id, "Maison Awa, annexe") };
    await daily.register(annexe, [pack]);
    // Its owner can't confirm there yet, so the price is written beside the rule, as one from before it would be.
    await kit.sql.begin(async (tx) => {
      const [made] = await tx<{ id: string }[]>`
        INSERT INTO app.retail_quote (id, branch_id, variant_id, version, availability, amount_xof, amount_version,
                                      catalog_version, confirmed_at)
        SELECT ${`prc_${word("a").toLowerCase()}`}, ${annexe.branchId}, variant_id, 1, availability, 8000, 1, catalog_version,
               confirmed_at
        FROM app.retail_quote WHERE branch_id = ${at.branchId} AND variant_id = ${pack}
        RETURNING id`;
      await tx`
        INSERT INTO app.retail_quote_version (quote_id, version, availability, amount_xof, amount_version,
                                              catalog_version, confirmed_at, person_id, request_id)
        SELECT id, version, availability, amount_xof, amount_version, catalog_version, confirmed_at, ${at.owner.id},
               'req_annexe'
        FROM app.retail_quote WHERE id = ${made?.id ?? ""}`;
    });
    expect(await compare(pack, zone.id)).toMatchObject({ shops: 1, range: { lowest_xof: 9_000, highest_xof: 9_000 } });
    expect(listOf(await read("", [zone.id]), "items")[0]).toMatchObject({ shops: 1, lowest: { amount_xof: 9_000 } });
    // Studio approves the branch's own check (FQ146): it's compared.
    await checkApproved(kit, annexe.branchId);
    expect(await compare(pack, zone.id)).toMatchObject({ shops: 2, range: { lowest_xof: 8_000, highest_xof: 9_000 } });
  });

  it("answers for a pack it no longer compares, without a price, and names the one it was merged into", async () => {
    const zone = await counter.area();
    const [stopped, archived, duplicate, kept] = [
      await daily.pack(),
      await daily.pack(),
      await daily.pack(),
      await daily.pack(),
    ];
    const at = await daily.shop([stopped, archived, duplicate, kept], zone.id);
    for (const pack of [stopped, archived, duplicate]) await daily.confirm(at, pack, 4_000);
    await daily.stop(stopped);
    await catalog.archive(archived);
    await daily.merged(duplicate, kept);
    for (const pack of [stopped, archived, idOf(await counter.variant())]) {
      const answer = await compare(pack, zone.id);
      expect(answer).toMatchObject({ followed: false, shops: 0, prices: [] });
      expect(answer).not.toHaveProperty("range");
      expect(answer).not.toHaveProperty("merged_into");
    }
    const card = await cardOf(kept);
    expect(await compare(duplicate, zone.id)).toMatchObject({
      followed: false,
      shops: 0,
      prices: [],
      merged_into: { id: kept, title: card["title"] },
    });
    // Nobody confirmed that amount for the pack kept (T64).
    expect(await compare(kept, zone.id)).toMatchObject({ followed: true, shops: 0 });
    // Merged in its turn, the pack the first one reads as now is the last of the chain, as its own page says.
    const last = await daily.pack();
    await daily.merged(kept, last);
    const named = { id: last, title: (await cardOf(last))["title"] };
    for (const pack of [duplicate, kept]) {
      expect((await compare(pack, zone.id))["merged_into"], pack).toEqual(named);
      const entry = await call(kit, "GET", `/v1/catalog/entries/${pack}`, undefined);
      expect(entry.json<Json>()["merged_into"], pack).toEqual(named);
    }
  });

  it("counts every price, and lists the first hundred", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const at = await daily.shop([pack], zone.id);
    await daily.confirm(at, pack, 1_000);
    const first = instant();
    await crowd(at, zone.id, pack, 101, 1_000);
    const answer = await compare(pack, zone.id);
    expect(answer).toMatchObject({ shops: 102, range: { lowest_xof: 1_000, highest_xof: 1_101 } });
    const amounts = listOf(answer, "prices").map((price) => price["amount_xof"]);
    expect(amounts).toEqual(Array.from({ length: 100 }, (_, index) => 1_000 + index));
    // The first to end is the dearest, past the hundredth.
    expect(answer["counted_until"]).toBe(new Date(Date.parse(first) + 24 * HOUR_MS - 101_000).toISOString());
    // Trouve-moi ça counts them all too, and lists the first fifty (./listed-products.test.ts; ADR-094).
    const search = await call(kit, "POST", "/v1/listed-product-searches", undefined, {
      payload: { what: { type: "entry", entry_id: pack }, quantity: 1, max_total_xof: 1_090, zone_ids: [zone.id] },
    });
    const listed = search.json<Json>();
    expect(listed).toMatchObject({
      count: 91,
      above: { count: 11, lowest_total_xof: 1_091 },
      counted_until: answer["counted_until"],
    });
    expect(listOf(listed, "items").map((item) => item["price"])).toEqual(listOf(answer, "prices").slice(0, 50));
  });

  it("is anyone's, the same for each, and judges what's asked", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const at = await daily.shop([pack], zone.id);
    await daily.confirm(at, pack, 3_000);
    const buyer = await counter.shopper([(await counter.area()).id]);
    const guest = await asked(`/${pack}`, [zone.id]);
    expect(guest.headers["cache-control"]).toBe("private, no-store");
    for (const token of [buyer.access, at.owner.access, admin.access]) {
      expect((await asked(`/${pack}`, [zone.id], {}, token)).json()).toEqual(guest.json());
    }
    // A zone that isn't there has no price, and changes nothing beside another.
    expect(await compare(pack, "zon_nowhere")).toMatchObject({ shops: 0 });
    expect(await compare(pack, "zon_nowhere", zone.id)).toMatchObject({ shops: 1 });
    // The buyer's own zones aren't read, nor changed (T17).
    const [chosen] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int4 AS n FROM app.buyer_zone WHERE user_id = ${buyer.id} AND zone_id = ${zone.id}`;
    expect(chosen?.n).toBe(0);
    for (const missing of [family, "var_nobody", idOf(await catalog.variantDraft(family, `Brouillon ${word("d")}`))]) {
      expect(codeOf(await asked(`/${missing}`, [zone.id])), missing).toEqual([404, "NOT_FOUND"]);
    }
    const many = Array.from({ length: 101 }, (_, index) => `zon_${String(index)}`);
    for (const zones of [[], [zone.id, zone.id], many, ["not an id"]]) {
      expect((await asked(`/${pack}`, zones)).statusCode, String(zones.length)).toBe(422);
    }
    expect((await asked(`/${pack}`, many.slice(1))).statusCode).toBe(200);
  });
});

describe("the packs compared (listDailyProducts; B10, B04)", () => {
  /** A category of its own, and packs in it under French titles, so a read sees only this test's. */
  async function shelf(): Promise<{ category: string; pack: (title: string, more?: Json) => Promise<string> }> {
    const category = await catalog.category(`Rayon ${word("r")}`);
    const family = idOf(await catalog.family(category, `Famille ${word("f")}`));
    return {
      category,
      pack: async (title, more = {}) => {
        const id = idOf(await catalog.variant(family, title, more));
        await daily.follow(id);
        return id;
      },
    };
  }
  const idsOf = (list: Json) => listOf(list, "items").map((item) => (item["variant"] as Json)["id"]);

  it("lists those with a price first, then by French title, each with its lowest, its count and its end", async () => {
    const { category, pack } = await shelf();
    const [zebra, eclair, eau, unpriced] = [
      await pack("Zébu séché"),
      await pack("Éclair"),
      await pack("Eau 1,5 L"),
      await pack("Abricot"),
    ];
    const zone = await counter.area();
    const [a, b] = [await daily.shop([zebra, eclair, unpriced], zone.id), await daily.shop([zebra], zone.id)];
    await daily.confirm(a, zebra, 900);
    const early = instant();
    kit.clock.advance(60_000);
    await daily.confirm(b, zebra, 750);
    await daily.confirm(a, eclair, 300);
    const late = instant();
    const list = await read("", [zone.id], { category_id: category });
    expect(list).toEqual({
      items: [
        {
          variant: await cardOf(eclair),
          shops: 1,
          lowest: await priceOf(a, eclair, 300, late),
          counted_until: new Date(Date.parse(late) + 24 * HOUR_MS).toISOString(),
        },
        {
          variant: await cardOf(zebra),
          shops: 2,
          lowest: await priceOf(b, zebra, 750, late),
          counted_until: new Date(Date.parse(early) + 24 * HOUR_MS).toISOString(),
        },
        { variant: await cardOf(unpriced), shops: 0 },
        { variant: await cardOf(eau), shops: 0 },
      ],
      // The platform's own, whatever another file turned on (price-guidance.test.ts).
      words_served: expect.any(Boolean) as boolean,
      voice_served: expect.any(Boolean) as boolean,
      server_time: instant(),
    });
    // The same price as the comparison's own first (FQ51).
    expect(listOf(list, "items")[1]?.["lowest"]).toEqual(listOf(await compare(zebra, zone.id), "prices")[0]);
    // Nothing of a zone not named.
    const elsewhere = await read("", [(await counter.area()).id], { category_id: category });
    expect(idsOf(elsewhere)).toEqual([unpriced, eau, eclair, zebra]);
    expect(listOf(elsewhere, "items").every((item) => item["shops"] === 0 && !("lowest" in item))).toBe(true);
  });

  it("goes page by page across the packs without a price, a title changed since left where it was", async () => {
    const { category, pack } = await shelf();
    const zone = await counter.area();
    const made = [await pack("Un"), await pack("Deux"), await pack("Trois"), await pack("Quatre"), await pack("Cinq")];
    const [un, deux, trois, quatre, cinq] = made as [string, string, string, string, string];
    const at = await daily.shop([un, deux], zone.id);
    await daily.confirm(at, un, 100);
    await daily.confirm(at, deux, 100);
    const pages: unknown[][] = [];
    let cursor: string | undefined;
    do {
      const list = await read("", [zone.id], {
        category_id: category,
        limit: 1,
        ...(cursor === undefined ? {} : { cursor }),
      });
      pages.push(idsOf(list));
      cursor = list["next_cursor"] as string | undefined;
      // The next page starts after the title the last one showed, whatever Studio renamed since.
      if (pages.length === 3) await daily.nextVersion(cinq, { title: "Zéro" });
    } while (cursor !== undefined && pages.length < 9);
    expect(pages).toEqual([[deux], [un], [cinq], [quatre], [trois], [cinq]]);
  });

  it("shows two packs of one title each once, whatever page ends between them", async () => {
    const { category, pack } = await shelf();
    const twins = [await pack("Savon"), await pack("Savon bis")].sort();
    for (const twin of twins) await daily.nextVersion(twin, { title: "Savon" });
    const zone = await counter.area();
    const first = await read("", [zone.id], { category_id: category, limit: 1 });
    const second = await read("", [zone.id], { category_id: category, limit: 1, cursor: first["next_cursor"] });
    expect([...idsOf(first), ...idsOf(second)]).toEqual(twins);
    expect(second).not.toHaveProperty("next_cursor");
  });

  it("finds a pack by its family's words too, which its title needn't hold, and by both together", async () => {
    const category = await catalog.category(`Rayon ${word("r")}`);
    const [tag, other] = [word("tele"), word("poste")];
    const screens = idOf(await catalog.family(category, `Grand écran ${tag}`));
    const follow = async (family: string, title: string) => {
      const id = idOf(await catalog.variant(family, title));
      await daily.follow(id);
      return id;
    };
    const [hisense, samsung] = [await follow(screens, `Hisense ${tag}`), await follow(screens, "Samsung 43 pouces")];
    const radio = await follow(idOf(await catalog.family(category, `Radio ${other}`)), "Hisense de salon");
    const zone = (await counter.area()).id;
    const found = async (q: string) => idsOf(await read("", [zone], { q, category_id: category }));
    expect(await found(`écran ${tag}`)).toEqual([hisense, samsung]);
    // A word of the family's with one of the title's; and another family's stays out.
    expect(await found("ecran samsung")).toEqual([samsung]);
    expect(await found("hisense")).toEqual([radio, hisense]);
    expect(await found(`radio ${other} hisense`)).toEqual([radio]);
  });

  it("finds by words and by category as the catalog's search does, and hides a category no longer offered", async () => {
    const { category, pack } = await shelf();
    const brand = word("Marque");
    const [riz, ble] = [await pack("Riz parfumé 5 kg", { brand }), await pack("Farine de blé")];
    const zone = (await counter.area()).id;
    const found = async (more: Json) => idsOf(await read("", [zone], more));
    expect(await found({ category_id: category, q: "parfume" })).toEqual([riz]);
    expect(await found({ q: brand })).toEqual([riz]);
    expect(await found({ category_id: category, q: "farine" })).toEqual([ble]);
    expect(await found({ category_id: category, q: "ordinateur" })).toEqual([]);
    expect(await found({ category_id: category, q: "!!" })).toEqual([]);
    // One in the catalog that Studio doesn't follow, and one stopped, aren't listed.
    await daily.stop(ble);
    expect(await found({ category_id: category })).toEqual([riz]);
    await kit.sql`UPDATE app.category SET active = false WHERE id = ${category}`;
    expect(await found({ category_id: category })).toEqual([]);
    expect(await found({ q: brand })).toEqual([]);
    // The comparison still answers for it, as the entry's own page does.
    expect(await compare(riz, zone)).toMatchObject({ followed: true, shops: 0 });
    await kit.sql`UPDATE app.category SET active = true WHERE id = ${category}`;
  });

  it("refuses a cursor that isn't one", async () => {
    const zone = (await counter.area()).id;
    const pack = await daily.pack();
    const draft = await catalog.variantDraft(family, `Brouillon ${word("d")}`);
    for (const cursor of [
      "",
      "x",
      `2:${pack}:1`,
      `0:${pack}`,
      `0:${pack}:1:1`,
      `0:${pack}:9`,
      "0:var_nobody:1",
      `0:${idOf(draft)}:1`,
      `0:${family}:1`,
    ]) {
      expect(codeOf(await asked("", [zone], { cursor })), cursor).toEqual([422, "INVALID_REQUEST", "cursor"]);
    }
    expect((await asked("", [zone], { cursor: `1:${pack}:1` })).statusCode).toBe(200);
    expect((await asked("", [], {})).statusCode).toBe(422);
  });
});

describe("a shop's own page (getPublicStorefront; B31, W03)", () => {
  it("has its prices that count, the latest first, with the comparison's own ids, and nothing else it sells", async () => {
    const [old, rice, oil, unpriced] = [await daily.pack(), await daily.pack(), await daily.pack(), await daily.pack()];
    const zone = await counter.area();
    const at = await daily.shop([old, rice, oil, unpriced], zone.id);
    expect(await page(at)).toMatchObject({ prices: [], price_count: 0 });
    await daily.confirm(at, old, 500);
    const oldest = instant();
    kit.clock.advance(23 * HOUR_MS);
    const later = { ...at, owner: await counter.again(at.owner) };
    await daily.confirm(later, rice, 13_900);
    const early = instant();
    kit.clock.advance(HOUR_MS / 60);
    await daily.confirm(later, oil, 8_250);
    const late = instant();
    const shown = await page(at);
    const priced = async (pack: string, amount: number, confirmedAt: string) => {
      const { id, amount_xof, confirmed_at, expires_at } = await priceOf(at, pack, amount, confirmedAt);
      return { id, variant: await cardOf(pack), amount_xof, confirmed_at, expires_at };
    };
    expect(listOf(shown, "prices").slice(0, 2)).toEqual([
      await priced(oil, 8_250, late),
      await priced(rice, 13_900, early),
    ]);
    expect(shown).toMatchObject({ price_count: 3, server_time: instant() });
    expect(shown["counted_until"]).toBe(new Date(Date.parse(oldest) + 24 * HOUR_MS).toISOString());
    kit.clock.advance(HOUR_MS);
    expect(await page(at)).toMatchObject({
      price_count: 2,
      counted_until: new Date(Date.parse(early) + 24 * HOUR_MS).toISOString(),
    });
    // Closed, its page stays, without a price.
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    const closed = await page(at);
    expect(closed).toMatchObject({ storefront: { standing: "closed" }, prices: [], price_count: 0 });
    expect(closed).not.toHaveProperty("counted_until");
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zone.id}`;
  });

  it("counts every price, and lists the hundred confirmed last", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, 1_000);
    const last = instant();
    await manyPacks(at, pack, 100, 1_000);
    const shown = await page(at);
    expect(shown["price_count"]).toBe(101);
    const amounts = listOf(shown, "prices").map((price) => price["amount_xof"]);
    expect(amounts).toEqual(Array.from({ length: 100 }, (_, index) => 1_000 + index));
    // The first to end is the one past the hundredth.
    expect(shown["counted_until"]).toBe(new Date(Date.parse(last) + 24 * HOUR_MS - 100_000).toISOString());
    // And its products: all of them counted, the hundred first listed (ADR-099).
    expect(shown["product_count"]).toBe(101);
    expect(listOf(shown, "products")).toHaveLength(100);
  });

  it("orders prices confirmed together by French title, then id", async () => {
    const titles = ["Zinc", "Éponge", "Eau", "Savon", "Savon"];
    const packs: string[] = [];
    for (const title of titles) {
      const pack = await daily.pack();
      await daily.nextVersion(pack, { title: title });
      packs.push(pack);
    }
    const at = await daily.shop(packs);
    await daily.say(at, ...packs.map((variant_id) => ({ variant_id, expected_version: 0, amount_xof: 1_000 })));
    const prices = listOf(await page(at), "prices");
    expect(prices.map((price) => (price["variant"] as Json)["title"])).toEqual([
      "Eau",
      "Éponge",
      "Savon",
      "Savon",
      "Zinc",
    ]);
    const same = prices.slice(2, 4).map((price) => price["id"] as string);
    expect(same).toEqual([...same].sort((x, y) => (x < y ? -1 : 1)));
  });
});

describe("a price confirmed while the page is being read (T1, T2)", () => {
  it("doesn't leave the shop out: the page is read again, at a time that has reached it", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const at = await daily.shop([pack], zone.id);
    await daily.confirm(at, pack, 2_000);
    let version = 1;
    // Just after the clock is read for the prices, the shop confirms again, a second later.
    const during = async (reading: number, read: () => Promise<Json>): Promise<Json> => {
      const sample = kit.clock.sample.bind(kit.clock);
      let readings = 0;
      const watched: typeof sample = async (tx) => {
        const now = await sample(tx);
        readings += 1;
        if (readings === reading) {
          kit.clock.sample = sample;
          kit.clock.advance(1_000);
          await daily.say(at, { variant_id: pack, expected_version: version, amount_xof: 2_000 + version });
          version += 1;
          kit.clock.sample = watched;
        }
        return now;
      };
      kit.clock.sample = watched;
      try {
        return await read();
      } finally {
        kit.clock.sample = sample;
      }
    };
    expect(await during(1, () => compare(pack, zone.id))).toMatchObject({
      shops: 1,
      prices: [{ version: 2, amount_xof: 2_001, confirmed_at: instant() }],
      server_time: instant(),
    });
    const listed = await during(1, () => read("", [zone.id]));
    expect(listOf(listed, "items")[0]).toMatchObject({ shops: 1, lowest: { version: 3, confirmed_at: instant() } });
    expect(listed["server_time"]).toBe(instant());
    // The storefront reads the clock once for the page itself, then for its prices.
    expect(await during(2, () => page(at))).toMatchObject({
      price_count: 1,
      prices: [{ amount_xof: 2_003, confirmed_at: instant() }],
      server_time: instant(),
    });
  });
});
