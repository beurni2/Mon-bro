// Mes zones and the interests (the contract's replaceMyZones and updateMe; spec §2, §28; B03, B29;
// T6, T7, T17, T54): the city and the zones replaced together under If-Match, every zone open and
// in the city; nothing else written; the interests from the open categories.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, whileLocked } from "./places.ts";

const kit = makeKit();
const places = new Places(kit);
let city: { id: string; name: string };
let other: { id: string; name: string };
let closedCity: { id: string; name: string };
const z: Record<"a" | "b" | "c" | "archived" | "elsewhere" | "closedTown", { id: string; name: string }> = {} as never;

beforeAll(async () => {
  const tag = label();
  city = await places.locality(true);
  other = await places.locality(true);
  closedCity = await places.locality(false);
  z.a = await places.zone(city.id, true, `A ${tag}`);
  z.b = await places.zone(city.id, true, `B ${tag}`);
  z.c = await places.zone(city.id, true, `C ${tag}`);
  z.archived = await places.zone(city.id, false, `D ${tag}`);
  z.elsewhere = await places.zone(other.id, true);
  z.closedTown = await places.zone(closedCity.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

function put(token: string | undefined, payload: Json, ifMatch?: string) {
  return call(kit, "PUT", "/v1/me/zones", token, {
    payload,
    headers: ifMatch === undefined ? {} : { "if-match": ifMatch },
  });
}

const idsOf = (list: unknown) => (list as Json[]).map((zone) => zone["id"]);

describe("saving the city and Mes zones (spec §2, §28)", () => {
  it("replaces them together at the current version, and the profile is complete with a name", async () => {
    const me = await buyer(kit);
    await call(kit, "PATCH", "/v1/me", me.access, { payload: { display_name: "Ben" }, headers: { "if-match": '"1"' } });
    const answer = await put(me.access, { locality_id: city.id, zone_ids: [z.b.id, z.a.id] }, '"2"');
    expect(answer.statusCode).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    expect(answer.json<Json>()).toMatchObject({
      locality: { id: city.id, name: city.name },
      zones: [
        { id: z.a.id, name: z.a.name },
        { id: z.b.id, name: z.b.name },
      ],
      archived_zones: [],
      profile_complete: true,
      version: 3,
    });
    const again = await put(me.access, { locality_id: other.id, zone_ids: [z.elsewhere.id] }, '"3"');
    expect(again.statusCode).toBe(200);
    expect(again.json<Json>()).toMatchObject({ locality: { id: other.id }, version: 4 });
    expect(idsOf(again.json<Json>()["zones"])).toEqual([z.elsewhere.id]);
  });

  it("drops the zones Studio archived since, and Mes zones then hold only what was saved (A14)", async () => {
    const me = await buyer(kit);
    await places.choose(me.id, city.id, [z.a.id, z.archived.id]);
    const before = (await call(kit, "GET", "/v1/me", me.access)).json<Json>();
    expect(idsOf(before["archived_zones"])).toEqual([z.archived.id]);
    const answer = await put(me.access, { locality_id: city.id, zone_ids: [z.a.id, z.c.id] }, '"1"');
    expect(answer.statusCode).toBe(200);
    expect(idsOf(answer.json<Json>()["zones"])).toEqual([z.a.id, z.c.id]);
    expect(answer.json<Json>()["archived_zones"]).toEqual([]);
  });

  it("writes the city, Mes zones and the version, and nothing else (T17)", async () => {
    const me = await buyer(kit);
    const interest = await places.category(true);
    await call(kit, "PATCH", "/v1/me", me.access, {
      payload: { display_name: "Debby", interest_category_ids: [interest.id] },
      headers: { "if-match": '"1"' },
    });
    const row = async () =>
      (
        await kit.sql<Json[]>`
          SELECT u.display_name, u.locality_id, u.version, u.created_at,
                 (SELECT array_agg(category_id) FROM app.buyer_interest WHERE user_id = u.id) AS interests,
                 (SELECT array_agg(zone_id ORDER BY zone_id) FROM app.buyer_zone WHERE user_id = u.id) AS zones,
                 (SELECT count(*)::int FROM app.session WHERE user_id = u.id) AS sessions
          FROM app.app_user u WHERE u.id = ${me.id}`
      )[0];
    const before = await row();
    kit.clock.advance(1_000);
    expect((await put(me.access, { locality_id: city.id, zone_ids: [z.c.id] }, '"2"')).statusCode).toBe(200);
    const after = await row();
    expect(after).toEqual({ ...before, locality_id: city.id, version: 3, zones: [z.c.id] });
  });

  it("refuses a closed or unknown city LOCALITY_NOT_ACTIVE, and a zone closed, unknown or of another city ZONE_NOT_ACTIVE, writing nothing", async () => {
    const me = await buyer(kit);
    const cases: [Json, string, string][] = [
      [{ locality_id: closedCity.id, zone_ids: [z.closedTown.id] }, "LOCALITY_NOT_ACTIVE", "locality_id"],
      [{ locality_id: "loc_inconnue", zone_ids: [z.a.id] }, "LOCALITY_NOT_ACTIVE", "locality_id"],
      [{ locality_id: city.id, zone_ids: [z.a.id, z.archived.id] }, "ZONE_NOT_ACTIVE", "zone_ids"],
      [{ locality_id: city.id, zone_ids: [z.a.id, "zon_inconnue"] }, "ZONE_NOT_ACTIVE", "zone_ids"],
      [{ locality_id: city.id, zone_ids: [z.elsewhere.id] }, "ZONE_NOT_ACTIVE", "zone_ids"],
    ];
    for (const [payload, code, param] of cases) {
      const answer = await put(me.access, payload, '"1"');
      expect(answer.statusCode, JSON.stringify(payload)).toBe(422);
      expect(answer.json<Json>(), JSON.stringify(payload)).toMatchObject({ code, param });
      expect(answer.body).not.toContain("inconnue");
    }
    const now = (await call(kit, "GET", "/v1/me", me.access)).json<Json>();
    expect(now).toMatchObject({ zones: [], version: 1 });
    expect(now["locality"]).toBeUndefined();
  });

  it("answers an older version VERSION_CONFLICT, and a missing If-Match INVALID_REQUEST, writing nothing", async () => {
    const me = await buyer(kit);
    expect((await put(me.access, { locality_id: city.id, zone_ids: [z.a.id] }, '"1"')).statusCode).toBe(200);
    const stale = await put(me.access, { locality_id: city.id, zone_ids: [z.b.id] }, '"1"');
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    const bare = await put(me.access, { locality_id: city.id, zone_ids: [z.b.id] });
    expect(bare.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "If-Match" });
    expect(idsOf((await call(kit, "GET", "/v1/me", me.access)).json<Json>()["zones"])).toEqual([z.a.id]);
  });

  it("lets one of two saves at the same version through", async () => {
    const me = await buyer(kit);
    const answers = await Promise.all([
      put(me.access, { locality_id: city.id, zone_ids: [z.a.id] }, '"1"'),
      put(me.access, { locality_id: city.id, zone_ids: [z.b.id] }, '"1"'),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    const [won] = answers.filter((answer) => answer.statusCode === 200);
    const saved = (await call(kit, "GET", "/v1/me", me.access)).json<Json>();
    expect(saved["zones"]).toEqual(won?.json<Json>()["zones"]);
    expect(saved["version"]).toBe(2);
  });

  it("waits for a geography change committing, then refuses the zone it archived, writing nothing (the geography's lock)", async () => {
    const me = await buyer(kit);
    const zone = await places.zone(city.id, true);
    const answer = await whileLocked(
      kit,
      () => put(me.access, { locality_id: city.id, zone_ids: [zone.id] }, '"1"'),
      async (tx) => {
        await tx`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
      },
    );
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()).toMatchObject({ code: "ZONE_NOT_ACTIVE", param: "zone_ids" });
    const saved = (await call(kit, "GET", "/v1/me", me.access)).json<Json>();
    expect(saved["zones"]).toEqual([]);
    expect(saved["version"]).toBe(1);
  });

  it("refuses a body the contract doesn't take: no zone, a zone twice, a field it doesn't name", async () => {
    const me = await buyer(kit);
    for (const [payload, param] of [
      [{ locality_id: city.id, zone_ids: [] }, "zone_ids"],
      [{ locality_id: city.id, zone_ids: [z.a.id, z.a.id] }, "zone_ids"],
    ] as const) {
      const answer = await put(me.access, payload, '"1"');
      expect(answer.json<Json>(), JSON.stringify(payload)).toMatchObject({ code: "INVALID_REQUEST", param });
    }
    const extra = await put(me.access, { locality_id: city.id, zone_ids: [z.a.id], budget: 5000 }, '"1"');
    expect(extra.statusCode).toBe(422);
    expect(extra.body).not.toContain("budget");
  });

  it("answers a guest and a Studio session UNAUTHENTICATED (T6)", async () => {
    expect((await put(undefined, { locality_id: city.id, zone_ids: [z.a.id] }, '"1"')).statusCode).toBe(401);
    const staff = await operator(kit);
    const answer = await put(staff.access, { locality_id: city.id, zone_ids: [z.a.id] }, '"1"');
    expect(answer.statusCode).toBe(401);
    expect(answer.json<Json>()["code"]).toBe("UNAUTHENTICATED");
  });
});

describe("the interests (spec §2)", () => {
  it("sets them from the open categories, reads them back by name, keeps them when left out, and clears them with an empty list", async () => {
    const me = await buyer(kit);
    const tag = label();
    const second = await places.category(true, undefined, `Zzb ${tag}`);
    const first = await places.category(true, undefined, `Zza ${tag}`);
    const patch = (payload: Json, version: number) =>
      call(kit, "PATCH", "/v1/me", me.access, { payload, headers: { "if-match": `"${String(version)}"` } });
    const set = await patch({ interest_category_ids: [second.id, first.id] }, 1);
    expect(set.statusCode).toBe(200);
    expect(set.json<Json>()).toMatchObject({ interest_category_ids: [first.id, second.id], version: 2 });
    const named = await patch({ display_name: "Awa" }, 2);
    expect(named.json<Json>()).toMatchObject({ interest_category_ids: [first.id, second.id], version: 3 });
    const cleared = await patch({ interest_category_ids: [] }, 3);
    expect(cleared.json<Json>()).toMatchObject({ interest_category_ids: [], version: 4 });
  });

  it("refuses a closed category, one under a closed parent, or an unknown one NOT_FOUND, writing nothing", async () => {
    const me = await buyer(kit);
    const open = await places.category(true);
    const closed = await places.category(false);
    const closedParent = await places.category(false);
    const orphan = await places.category(true, closedParent.id);
    for (const id of [closed.id, orphan.id, "cat_inconnue"]) {
      const answer = await call(kit, "PATCH", "/v1/me", me.access, {
        payload: { interest_category_ids: [open.id, id] },
        headers: { "if-match": '"1"' },
      });
      expect(answer.statusCode, id).toBe(404);
      expect(answer.json<Json>(), id).toMatchObject({ code: "NOT_FOUND", param: "interest_category_ids" });
      expect(answer.body).not.toContain(id);
    }
    expect((await call(kit, "GET", "/v1/me", me.access)).json<Json>()).toMatchObject({
      interest_category_ids: [],
      version: 1,
    });
  });

  it("stops showing an interest whose category Studio closed, without forgetting it", async () => {
    const me = await buyer(kit);
    const category = await places.category(true);
    await call(kit, "PATCH", "/v1/me", me.access, {
      payload: { interest_category_ids: [category.id] },
      headers: { "if-match": '"1"' },
    });
    await kit.sql`UPDATE app.category SET active = false WHERE id = ${category.id}`;
    expect((await call(kit, "GET", "/v1/me", me.access)).json<Json>()["interest_category_ids"]).toEqual([]);
    await kit.sql`UPDATE app.category SET active = true WHERE id = ${category.id}`;
    expect((await call(kit, "GET", "/v1/me", me.access)).json<Json>()["interest_category_ids"]).toEqual([category.id]);
  });
});
