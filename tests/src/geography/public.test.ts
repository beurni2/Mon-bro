// The public reads (the contract's listLocalities, listZones and listCategories; spec §2, §28;
// ux §04; B03; T17, T19): the same for a guest and an account, about no one, with the geography's
// version beside the zones.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, Places, versionNow } from "./places.ts";

const kit = makeKit();
const places = new Places(kit);
let open: { id: string; name: string };
let closed: { id: string; name: string };
let zones: { a: { id: string; name: string }; b: { id: string; name: string }; archived: { id: string; name: string } };

beforeAll(async () => {
  const tag = label();
  open = await places.locality(true, `Aaa ${tag}`);
  closed = await places.locality(false, `Aab ${tag}`);
  zones = {
    b: await places.zone(open.id, true, `Zone B ${tag}`),
    a: await places.zone(open.id, true, `Zone A ${tag}`),
    archived: await places.zone(open.id, false, `Zone C ${tag}`),
  };
  await places.zone(closed.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("the localities", () => {
  it("lists every locality, open ones first, then by name, with the country and branch time", async () => {
    const answer = await call(kit, "GET", "/v1/localities", undefined);
    expect(answer.statusCode).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const items = answer.json<{ items: Json[] }>().items;
    const mine = items.filter((item) => item["id"] === open.id || item["id"] === closed.id);
    expect(mine).toEqual([
      { id: open.id, name: open.name, country_code: "BF", time_zone: "Africa/Ouagadougou", active: true },
      { id: closed.id, name: closed.name, country_code: "BF", time_zone: "Africa/Ouagadougou", active: false },
    ]);
    const firstClosed = items.findIndex((item) => item["active"] === false);
    expect(items.slice(firstClosed).every((item) => item["active"] === false)).toBe(true);
  });

  it("answers an account exactly as a guest", async () => {
    const me = await buyer(kit);
    const guest = await call(kit, "GET", "/v1/localities", undefined);
    const signedIn = await call(kit, "GET", "/v1/localities", me.access);
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.body).toBe(guest.body);
  });
});

describe("a locality's zones", () => {
  it("lists an open locality's open zones by name, with the geography's version (spec §28)", async () => {
    const answer = await call(kit, "GET", `/v1/zones?locality_id=${open.id}`, undefined);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toEqual({
      locality_id: open.id,
      geography_version: await versionNow(kit),
      items: [
        { id: zones.a.id, locality_id: open.id, name: zones.a.name },
        { id: zones.b.id, locality_id: open.id, name: zones.b.name },
      ],
    });
  });

  it("answers a closed or unknown locality LOCALITY_NOT_ACTIVE, naming the field, and lists none of its zones", async () => {
    for (const id of [closed.id, "loc_inconnue"]) {
      const answer = await call(kit, "GET", `/v1/zones?locality_id=${id}`, undefined);
      expect(answer.statusCode, id).toBe(422);
      expect(answer.json<Json>(), id).toMatchObject({ code: "LOCALITY_NOT_ACTIVE", param: "locality_id" });
      expect(answer.body).not.toContain(id);
    }
  });

  it("answers a missing or malformed locality INVALID_REQUEST", async () => {
    for (const url of ["/v1/zones", "/v1/zones?locality_id=", "/v1/zones?locality_id=a%20b"]) {
      const answer = await call(kit, "GET", url, undefined);
      expect(answer.statusCode, url).toBe(422);
      expect(answer.json<Json>(), url).toMatchObject({ code: "INVALID_REQUEST", param: "locality_id" });
    }
  });

  it("lists an open locality with no open zone as empty", async () => {
    const bare = await places.locality(true);
    await places.zone(bare.id, false);
    const answer = await call(kit, "GET", `/v1/zones?locality_id=${bare.id}`, undefined);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()["items"]).toEqual([]);
  });
});

describe("the categories", () => {
  it("lists the open categories, parents before their children, then by name; none under a closed parent", async () => {
    const tag = label();
    const parent = await places.category(true, undefined, `Aaa ${tag}`);
    const child = await places.category(true, parent.id, `Aab ${tag}`);
    const closedParent = await places.category(false, undefined, `Aac ${tag}`);
    const orphan = await places.category(true, closedParent.id, `Aad ${tag}`);
    const closedChild = await places.category(false, parent.id, `Aae ${tag}`);
    const answer = await call(kit, "GET", "/v1/categories", undefined);
    expect(answer.statusCode).toBe(200);
    const items = answer.json<{ items: Json[] }>().items;
    const ids = items.map((item) => item["id"]);
    expect(items).toContainEqual({ id: parent.id, name: parent.name });
    expect(items).toContainEqual({ id: child.id, name: child.name, parent_id: parent.id });
    for (const hidden of [closedParent, orphan, closedChild]) expect(ids).not.toContain(hidden.id);
    const firstChild = items.findIndex((item) => item["parent_id"] !== undefined);
    expect(items.slice(firstChild).every((item) => item["parent_id"] !== undefined)).toBe(true);
  });
});
