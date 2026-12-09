// The caller's own profile (the contract's getMe and updateMe; spec §2; B03, B29; T6, T7, T13, T54):
// the name, the city and Mes zones, the number only as its last two digits; changes under If-Match,
// one at a time; an interest naming no category refused (tests/src/geography/zones.test.ts tests the
// interests with categories); only the account's own session.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "./kit.ts";

const kit = makeKit();
const AT = "2026-12-02T08:00:00Z";
const ids = {
  locality: `loc_${randomUUID().replaceAll("-", "")}`,
  zones: [`zon_${randomUUID().replaceAll("-", "")}`, `zon_${randomUUID().replaceAll("-", "")}`],
};
const names = { locality: `Ville ${randomUUID().slice(0, 8)}`, zones: ["Zone B", "Zone A"] };

beforeAll(async () => {
  await kit.sql`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
                VALUES (${ids.locality}, ${names.locality}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  for (const [index, zone] of ids.zones.entries()) {
    await kit.sql`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
                  VALUES (${zone}, ${ids.locality}, ${`${names.zones[index] ?? ""} ${randomUUID().slice(0, 8)}`}, true, ${AT}, ${AT})`;
  }
});
afterAll(async () => {
  await kit.sql`DELETE FROM app.buyer_zone WHERE locality_id = ${ids.locality}`;
  await kit.sql`UPDATE app.app_user SET locality_id = NULL WHERE locality_id = ${ids.locality}`;
  await kit.sql`DELETE FROM app.zone WHERE locality_id = ${ids.locality}`;
  await kit.sql`DELETE FROM app.locality WHERE id = ${ids.locality}`;
  await kit.close();
});

function patch(token: string | undefined, payload: Json, ifMatch?: string) {
  return kit.app.inject({
    method: "PATCH",
    url: "/v1/me",
    payload,
    headers: {
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      ...(ifMatch === undefined ? {} : { "if-match": ifMatch }),
    },
  });
}

async function signedIn(): Promise<{ phone: string; access: string; id: string }> {
  const phone = kit.number();
  const { access } = await kit.signIn(phone, kit.installation());
  const id = (await kit.get("/v1/me", access)).json<Json>()["id"] as string;
  return { phone, access, id };
}

describe("reading my profile", () => {
  it("answers the account's own profile with Mes zones, and the number only by its last two digits", async () => {
    const me = await signedIn();
    const fresh = (await kit.get("/v1/me", me.access)).json<Json>();
    expect(Object.keys(fresh).sort()).toEqual([
      "archived_zones",
      "created_at",
      "id",
      "interest_category_ids",
      "phone_suffix",
      "profile_complete",
      "version",
      "zones",
    ]);
    expect(fresh).toMatchObject({
      phone_suffix: me.phone.slice(-2),
      profile_complete: false,
      zones: [],
      archived_zones: [],
      version: 1,
    });

    await kit.sql`UPDATE app.app_user SET display_name = 'Awa', locality_id = ${ids.locality} WHERE id = ${me.id}`;
    for (const zone of ids.zones) {
      await kit.sql`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
                    VALUES (${me.id}, ${zone}, ${ids.locality}, ${AT})`;
    }
    const answer = await kit.get("/v1/me", me.access);
    expect(answer.statusCode).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const body = answer.json<Json>();
    expect(body).toMatchObject({
      id: me.id,
      display_name: "Awa",
      locality: { id: ids.locality, name: names.locality },
      profile_complete: true,
      interest_category_ids: [],
    });
    const zones = body["zones"] as Json[];
    expect(zones.map((zone) => zone["id"])).toEqual([ids.zones[1], ids.zones[0]]);
    expect(body["archived_zones"]).toEqual([]);
    expect(answer.body).not.toContain(me.phone.slice(4, -2));
  });

  it("answers a zone Studio archived, or one whose locality closed, apart from Mes zones, and no longer complete without an open one (spec §2, A14)", async () => {
    const town = `loc_${randomUUID().replaceAll("-", "")}`;
    const [north, south] = [`zon_${randomUUID().replaceAll("-", "")}`, `zon_${randomUUID().replaceAll("-", "")}`];
    const label = randomUUID().slice(0, 8);
    await kit.sql`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
                  VALUES (${town}, ${`Bourg ${label}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await kit.sql`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
                  VALUES (${north}, ${town}, ${`Nord ${label}`}, true, ${AT}, ${AT}),
                         (${south}, ${town}, ${`Sud ${label}`}, true, ${AT}, ${AT})`;
    try {
      const me = await signedIn();
      await kit.sql`UPDATE app.app_user SET display_name = 'Awa', locality_id = ${town} WHERE id = ${me.id}`;
      await kit.sql`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
                    VALUES (${me.id}, ${north}, ${town}, ${AT}), (${me.id}, ${south}, ${town}, ${AT})`;
      const ids = (list: unknown) => (list as Json[]).map((zone) => zone["id"]);

      await kit.sql`UPDATE app.zone SET active = false WHERE id = ${south}`;
      const one = (await kit.get("/v1/me", me.access)).json<Json>();
      expect(ids(one["zones"])).toEqual([north]);
      expect(one["archived_zones"]).toEqual([{ id: south, name: `Sud ${label}` }]);
      expect(one["profile_complete"]).toBe(true);

      await kit.sql`UPDATE app.zone SET active = true WHERE id = ${south}`;
      await kit.sql`UPDATE app.locality SET active = false WHERE id = ${town}`;
      const closed = (await kit.get("/v1/me", me.access)).json<Json>();
      expect(closed["zones"]).toEqual([]);
      expect(ids(closed["archived_zones"])).toEqual([north, south]);
      expect(closed["profile_complete"]).toBe(false);
      expect(closed["locality"]).toEqual({ id: town, name: `Bourg ${label}` });
    } finally {
      await kit.sql`DELETE FROM app.buyer_zone WHERE locality_id = ${town}`;
      await kit.sql`UPDATE app.app_user SET locality_id = NULL WHERE locality_id = ${town}`;
      await kit.sql`DELETE FROM app.zone WHERE locality_id = ${town}`;
      await kit.sql`DELETE FROM app.locality WHERE id = ${town}`;
    }
  });

  it("answers each account its own, and nothing of another's", async () => {
    const one = await signedIn();
    const two = await signedIn();
    await kit.sql`UPDATE app.app_user SET display_name = 'Mariam' WHERE id = ${two.id}`;
    const answer = await kit.get("/v1/me", one.access);
    expect(answer.json<Json>()["id"]).toBe(one.id);
    expect(answer.body).not.toContain(two.id);
    expect(answer.body).not.toContain("Mariam");
  });
});

describe("changing my profile (T54)", () => {
  it("changes the name under If-Match, and an older version answers VERSION_CONFLICT, writing nothing", async () => {
    const me = await signedIn();
    const changed = await patch(me.access, { display_name: "Awa Ouédraogo" }, '"1"');
    expect(changed.statusCode).toBe(200);
    expect(changed.json<Json>()).toMatchObject({ display_name: "Awa Ouédraogo", version: 2 });
    const stale = await patch(me.access, { display_name: "Autre" }, '"1"');
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    expect((await kit.get("/v1/me", me.access)).json<Json>()).toMatchObject({
      display_name: "Awa Ouédraogo",
      version: 2,
    });
  });

  it("lets one of two changes at the same version through, and answers the other VERSION_CONFLICT", async () => {
    const me = await signedIn();
    const answers = await Promise.all([
      patch(me.access, { display_name: "Un" }, '"1"'),
      patch(me.access, { display_name: "Deux" }, '"1"'),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    expect((await kit.get("/v1/me", me.access)).json<Json>()["version"]).toBe(2);
  });

  it("answers a missing or malformed If-Match INVALID_REQUEST, naming the header", async () => {
    const me = await signedIn();
    for (const header of [undefined, "1", 'W/"1"', '"0"', '"abc"', '"1", "2"', `"${"9".repeat(11)}"`]) {
      const answer = await patch(me.access, { display_name: "Awa" }, header);
      expect(answer.statusCode, String(header)).toBe(422);
      expect(answer.json<Json>(), String(header)).toMatchObject({ code: "INVALID_REQUEST", param: "If-Match" });
    }
    expect((await kit.get("/v1/me", me.access)).json<Json>()["version"]).toBe(1);
  });

  it("finds no interest in a category that doesn't exist, and an empty list clears them", async () => {
    const me = await signedIn();
    const missing = await patch(me.access, { interest_category_ids: ["cat_riz"] }, '"1"');
    expect(missing.statusCode).toBe(404);
    expect(missing.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "interest_category_ids" });
    expect(missing.body).not.toContain("cat_riz");
    const cleared = await patch(me.access, { interest_category_ids: [] }, '"1"');
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json<Json>()).toMatchObject({ interest_category_ids: [], version: 2 });
  });

  it("refuses a name the contract doesn't take, without echoing it", async () => {
    const me = await signedIn();
    const answer = await patch(me.access, { display_name: " Awa" }, '"1"');
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "display_name" });
    expect(answer.body).not.toContain("Awa");
  });

  it("answers a guest and a Studio session UNAUTHENTICATED", async () => {
    expect((await patch(undefined, { display_name: "Awa" }, '"1"')).statusCode).toBe(401);
    const staff = kit.number();
    const secret = await kit.enrolledStaff(staff);
    const installation = kit.installation();
    const { token } = await kit.studioToken(staff, installation);
    const verified = await kit.post("/v1/auth/second-factor/verify", {
      second_factor_token: token,
      totp_code: kit.totp(secret),
      installation_id: installation,
    });
    const access = verified.json<{ session: Json }>().session["access_token"] as string;
    const answer = await patch(access, { display_name: "Awa" }, '"1"');
    expect(answer.statusCode).toBe(401);
    expect(answer.json<Json>()["code"]).toBe("UNAUTHENTICATED");
  });
});
