// Shop types through the API (listStudioShopTypes, createShopType, updateShopType, previewShopType,
// listShopTypes, and searchCatalog's `shop_type_id`; cat §2.1, §3.1, §5.1, §5.2; S02; M07; T6, T7,
// T54, T65; docs/plans/stage-2-catalog.md section 4): Studio's admin alone writes them; a type shows
// categories with the categories under them and families with their variants, never a grant; the
// public reads leave out what isn't offered or published.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { Catalog, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
let admin: { access: string; id: string };
let support: { access: string; id: string };
let shopper: { access: string };
let catalog: Catalog;
let tag: string;
let screens: string;
let smart: string;
let radios: string;
let closed: string;
let tv: Json;
let tvVariant: Json;
let smartFamily: Json;
let radio: Json;
let radioVariant: Json;
let draftFamily: Json;
let shut: Json;

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  shopper = await buyer(kit);
  catalog = new Catalog(kit, places, () => admin);
  screens = await catalog.category(`Écrans ${tag}`);
  smart = await catalog.category(`Écrans connectés ${tag}`, screens);
  radios = await catalog.category(`Radios ${tag}`);
  closed = await catalog.category(`Rayon fermé ${tag}`, undefined, false);
  tv = await catalog.family(screens, `Téléviseur ${word("t")} ${tag}`);
  tvVariant = await catalog.variant(tv["id"] as string, `Écranor ${word("t")} ${tag}`);
  smartFamily = await catalog.family(smart, `Smart TV ${word("t")} ${tag}`);
  radio = await catalog.family(radios, `Radio ${word("r")} ${tag}`);
  radioVariant = await catalog.variant(radio["id"] as string, `Poste ${word("r")} ${tag}`, { brand: "Ondes" });
  draftFamily = await catalog.familyDraft(radios, `Radio réveil ${word("r")} ${tag}`);
  shut = await catalog.family(closed, `Ancien poste ${word("r")} ${tag}`);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const idOf = (entry: Json) => entry["id"] as string;
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];

/** A name no other type has. */
const fresh = (start = "Électronique") => `${start} ${word("n")}`;

function create(body: Json, key: string = randomUUID(), token = admin.access) {
  kit.clock.advance(1_000);
  return call(kit, "POST", "/v1/studio/shop-types", token, { payload: body, headers: { "idempotency-key": key } });
}

function update(id: string, body: Json, version: number | null, token = admin.access) {
  kit.clock.advance(1_000);
  return call(kit, "PATCH", `/v1/studio/shop-types/${id}`, token, {
    payload: body,
    headers: version === null ? {} : { "if-match": `"${String(version)}"` },
  });
}

async function made(body: Json): Promise<Json> {
  const answer = await create(body);
  if (answer.statusCode !== 201) throw new Error(`shop-types: creation answered ${answer.body}`);
  return answer.json<Json>();
}

const studioList = async () =>
  (await call(kit, "GET", "/v1/studio/shop-types", admin.access)).json<{ items: Json[] }>().items;
const publicList = async () =>
  (await kit.app.inject({ method: "GET", url: "/v1/shop-types" })).json<{ items: Json[] }>().items;
const preview = (id: string, token = admin.access) => call(kit, "GET", `/v1/studio/shop-types/${id}/preview`, token);

async function searchIds(query: Record<string, string>): Promise<{ ids: string[]; total: number }> {
  const page = (await kit.app.inject({ method: "GET", url: "/v1/catalog/entries", query })).json<{
    items: Json[];
    total: number;
  }>();
  return { ids: page.items.map((item) => item["id"] as string), total: page.total };
}

describe("creating a shop type", () => {
  it("makes it with its categories and families, its families named by Studio's current title", async () => {
    const name = fresh();
    const answer = await create({
      name,
      category_ids: [screens],
      family_ids: [idOf(radio), idOf(draftFamily)],
      reason: "Pour les boutiques d'électronique",
    });
    expect(answer.statusCode).toBe(201);
    const body = answer.json<Json>();
    expect(body).toEqual({
      id: expect.stringMatching(/^sht_/u) as string,
      name,
      category_ids: [screens],
      families: [
        { id: idOf(radio), title: (radio["published"] as Json)["title"] },
        { id: idOf(draftFamily), title: (draftFamily["draft"] as Json)["title"] },
      ].sort((a, b) => String(a.title).localeCompare(String(b.title), "fr")),
      version: 1,
      updated_at: expect.any(String) as string,
    });
    const [audited] = await kit.sql<{ action: string; actor_id: string; reason: string }[]>`
      SELECT action, actor_id, reason FROM app.audit_event WHERE target_type = 'shop_type' AND target_id = ${body["id"] as string}`;
    expect(audited).toEqual({
      action: "shop_type.create",
      actor_id: admin.id,
      reason: "Pour les boutiques d'électronique",
    });
    expect((await studioList()).find((item) => item["id"] === body["id"])).toEqual(body);
  });

  it("answers a replay as it answered, and refuses the same key with another body", async () => {
    const key = randomUUID();
    const body = { name: fresh(), category_ids: [radios], family_ids: [] };
    const first = await create(body, key);
    const again = await create(body, key);
    expect(again.statusCode).toBe(201);
    expect(again.json<Json>()).toEqual(first.json<Json>());
    const other = await create({ ...body, name: fresh() }, key);
    expect(other.statusCode).toBe(409);
    expect(codeOf(other)).toBe("IDEMPOTENCY_MISMATCH");
    const rows = await kit.sql`SELECT 1 FROM app.shop_type WHERE app.fold(name) = app.fold(${body.name})`;
    expect(rows).toHaveLength(1);
  });

  it("refuses a name another type has as written alike, or one with nothing to fold", async () => {
    const name = fresh("Électroménager");
    await made({ name, category_ids: [], family_ids: [] });
    const alike = await create({ name: name.toUpperCase().replace("É", "E"), category_ids: [], family_ids: [] });
    expect(alike.statusCode).toBe(422);
    expect(paramOf(alike)).toBe("name");
    const empty = await create({ name: "— —", category_ids: [], family_ids: [] });
    expect(empty.statusCode).toBe(422);
    expect(paramOf(empty)).toBe("name");
  });

  it("refuses an id that isn't a category, a variant or an archived family as a family", async () => {
    const category = await create({ name: fresh(), category_ids: ["cat_nothing_here"], family_ids: [] });
    expect([category.statusCode, codeOf(category), paramOf(category)]).toEqual([
      422,
      "INVALID_REQUEST",
      "category_ids",
    ]);
    const variant = await create({ name: fresh(), category_ids: [], family_ids: [idOf(tvVariant)] });
    expect([variant.statusCode, paramOf(variant)]).toEqual([422, "family_ids"]);
    const missing = await create({ name: fresh(), category_ids: [], family_ids: ["prd_nothing_here"] });
    expect([missing.statusCode, paramOf(missing)]).toEqual([422, "family_ids"]);
    const archived = await catalog.family(radios, `Radio archivée ${word("r")} ${tag}`);
    await catalog.archive(idOf(archived));
    const refused = await create({ name: fresh(), category_ids: [], family_ids: [idOf(archived)] });
    expect([refused.statusCode, paramOf(refused)]).toEqual([422, "family_ids"]);
  });

  it("lets one of two operators at once have a name", async () => {
    const name = fresh("Quincaillerie");
    const other = await operator(kit, "admin");
    const answers = await Promise.all([
      create({ name, category_ids: [], family_ids: [] }),
      create({ name: name.toLowerCase(), category_ids: [], family_ids: [] }, randomUUID(), other.access),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 422]);
  });

  it("is Studio's admin's alone", async () => {
    const body = { name: fresh(), category_ids: [], family_ids: [] };
    const bySupport = await create(body, randomUUID(), support.access);
    expect([bySupport.statusCode, codeOf(bySupport)]).toEqual([403, "FORBIDDEN"]);
    const byBuyer = await create(body, randomUUID(), shopper.access);
    expect([byBuyer.statusCode, codeOf(byBuyer)]).toEqual([403, "FORBIDDEN"]);
    const byGuest = await call(kit, "POST", "/v1/studio/shop-types", undefined, {
      payload: body,
      headers: { "idempotency-key": randomUUID() },
    });
    expect(byGuest.statusCode).toBe(401);
    expect((await call(kit, "GET", "/v1/studio/shop-types", support.access)).statusCode).toBe(403);
    const rows = await kit.sql`SELECT 1 FROM app.shop_type WHERE name = ${body.name}`;
    expect(rows).toHaveLength(0);
  });
});

describe("changing a shop type", () => {
  it("replaces what it's given, under its version, and raises it", async () => {
    const type = await made({ name: fresh(), category_ids: [screens], family_ids: [idOf(radio)] });
    const id = idOf(type);
    const renamed = await update(id, { name: fresh("Multimédia"), reason: "Plus clair" }, 1);
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<Json>()).toMatchObject({
      version: 2,
      category_ids: [screens],
      families: [{ id: idOf(radio) }],
    });
    const moved = await update(id, { category_ids: [radios, smart], family_ids: [] }, 2);
    expect(moved.json<Json>()).toMatchObject({ version: 3, families: [] });
    expect((moved.json<Json>()["category_ids"] as string[]).sort()).toEqual([radios, smart].sort());
    const audited = await kit.sql<{ action: string; reason: string | null }[]>`
      SELECT action, reason FROM app.audit_event WHERE target_id = ${id} ORDER BY occurred_at, id`;
    expect(audited.map((row) => row.action)).toEqual(["shop_type.create", "shop_type.update", "shop_type.update"]);
    expect(audited[1]?.reason).toBe("Plus clair");
  });

  it("refuses a stale or missing If-Match, a type that isn't there, and a reason alone", async () => {
    const type = await made({ name: fresh(), category_ids: [], family_ids: [] });
    const stale = await update(idOf(type), { name: fresh() }, 7);
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      1,
    ]);
    const missing = await update(idOf(type), { name: fresh() }, null);
    expect([missing.statusCode, paramOf(missing)]).toEqual([422, "If-Match"]);
    const nothing = await update("sht_nothing_here", { name: fresh() }, 1);
    expect([nothing.statusCode, codeOf(nothing)]).toEqual([404, "NOT_FOUND"]);
    const reasonAlone = await update(idOf(type), { reason: "Rien" }, 1);
    expect([reasonAlone.statusCode, codeOf(reasonAlone)]).toEqual([422, "INVALID_REQUEST"]);
    const taken = await made({ name: fresh(), category_ids: [], family_ids: [] });
    const clash = await update(idOf(type), { name: taken["name"] }, 1);
    expect([clash.statusCode, paramOf(clash)]).toEqual([422, "name"]);
    expect((await studioList()).find((item) => item["id"] === idOf(type))?.["version"]).toBe(1);
  });

  it("takes two changes under one version one at a time: one goes through, the other is stale", async () => {
    const type = await made({ name: fresh(), category_ids: [], family_ids: [] });
    const answers = await Promise.all([
      update(idOf(type), { name: fresh("Maison") }, 1),
      update(idOf(type), { category_ids: [radios] }, 1),
    ]);
    expect(answers.map((answer) => [answer.statusCode, codeOf(answer)]).sort()).toEqual([
      [200, undefined],
      [409, "VERSION_CONFLICT"],
    ]);
    expect((await studioList()).find((item) => item["id"] === idOf(type))?.["version"]).toBe(2);
  });

  it("takes every write one at a time, so two types taking each other's name are both refused, never deadlocked", async () => {
    const one = await made({ name: fresh("Alimentation"), category_ids: [], family_ids: [] });
    const two = await made({ name: fresh("Boissons"), category_ids: [], family_ids: [] });
    // Shop types' lock (services/api/src/command.ts `lockShopTypes`: the bytes of "monbro:t"), held
    // here while the two renames and a creation start, each then waiting for it.
    const [high, low] = [0x6d6f6e62, 0x726f3a74];
    const writes: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      await tx`SELECT pg_catalog.pg_advisory_xact_lock(${String((BigInt(high) << 32n) | BigInt(low))}::pg_catalog.int8)`;
      writes.push(
        update(idOf(one), { name: two["name"] }, 1),
        update(idOf(two), { name: one["name"] }, 1),
        create({ name: fresh("Épicerie"), category_ids: [], family_ids: [] }),
      );
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_locks
          WHERE locktype = 'advisory' AND NOT granted AND classid = ${high} AND objid = ${low} AND objsubid = 1`;
        if ((row?.waiting ?? 0) === 3) break;
        if (look === 250) throw new Error("shop-types: the three writes never waited for the lock");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    const answers = await Promise.all(writes);
    expect(answers.map((answer) => [answer.statusCode, paramOf(answer)])).toEqual([
      [422, "name"],
      [422, "name"],
      [201, undefined],
    ]);
  });

  it("keeps a family archived since it was added, and refuses one added once archived", async () => {
    const family = await catalog.family(radios, `Radio portable ${word("r")} ${tag}`);
    const portable = word("r");
    const set = await catalog.variant(idOf(family), `Poste portable ${portable} ${tag}`, { brand: "Ondes" });
    const later = await catalog.family(radios, `Radio de poche ${word("r")} ${tag}`);
    const type = await made({ name: fresh(), category_ids: [], family_ids: [idOf(family)] });
    expect((await searchIds({ shop_type_id: idOf(type) })).ids.sort()).toEqual([idOf(family), idOf(set)].sort());
    await catalog.archive(idOf(family));
    // Out of the public reads at once: the type lists it no more, and shows neither it nor its variant,
    // which stays published.
    expect((await publicList()).find((item) => item["id"] === idOf(type))?.["family_ids"]).toEqual([]);
    expect((await searchIds({ shop_type_id: idOf(type) })).ids).toEqual([]);
    expect((await searchIds({ q: portable })).ids).toEqual([idOf(set)]);
    await catalog.archive(idOf(later));
    const kept = await update(idOf(type), { family_ids: [idOf(family)], name: fresh() }, 1);
    expect(kept.statusCode).toBe(200);
    const added = await update(idOf(type), { family_ids: [idOf(family), idOf(later)] }, 2);
    expect([added.statusCode, paramOf(added)]).toEqual([422, "family_ids"]);
  });
});

describe("what a shop type shows", () => {
  let type: Json;
  beforeAll(async () => {
    type = await made({
      name: fresh("Électronique et radio"),
      category_ids: [screens, closed],
      family_ids: [idOf(radio), idOf(draftFamily), idOf(shut)],
    });
  });

  it("finds its categories with those under them, and its families with their variants", async () => {
    const found = await searchIds({ shop_type_id: idOf(type), limit: "100" });
    expect(found.ids.sort()).toEqual(
      [idOf(tv), idOf(tvVariant), idOf(smartFamily), idOf(radio), idOf(radioVariant)].sort(),
    );
    expect(found.total).toBe(5);
  });

  it("lists to everyone its offered categories and published families only", async () => {
    const listed = (await publicList()).find((item) => item["id"] === idOf(type));
    expect(listed).toEqual({
      id: idOf(type),
      name: type["name"],
      category_ids: [screens],
      family_ids: [idOf(radio)],
    });
    const asStudio = (await studioList()).find((item) => item["id"] === idOf(type));
    expect(asStudio?.["category_ids"]).toHaveLength(2);
    expect(asStudio?.["families"]).toHaveLength(3);
  });

  it("previews for Studio what a merchant would browse, counted as search counts it", async () => {
    const answer = await preview(idOf(type));
    expect(answer.statusCode).toBe(200);
    const body = answer.json<Json>();
    expect(body).toMatchObject({
      shop_type: { id: idOf(type), version: 1 },
      categories: [{ id: screens, name: `Écrans ${tag}` }],
      families: (await searchIds({ shop_type_id: idOf(type), kind: "family" })).total,
      variants: (await searchIds({ shop_type_id: idOf(type), kind: "variant" })).total,
      server_time: expect.any(String) as string,
    });
    expect([body["families"], body["variants"]]).toEqual([3, 2]);
    expect((await preview("sht_nothing_here")).statusCode).toBe(404);
    expect((await preview(idOf(type), support.access)).statusCode).toBe(403);
  });
});
