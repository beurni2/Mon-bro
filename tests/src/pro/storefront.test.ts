// A branch's storefront as guests will see it (the contract's getStorefrontPreview; M20, Aperçu
// public; W03; spec §18, §21, §32; T9, T13, T16): exactly the public storefront's fields, whether
// it's published, and its standing in each state, for the owner or a manager there.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, Places } from "../geography/places.ts";
import { shop, staff, verify, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let city: { id: string; name: string };
let riz: { id: string; name: string };
let huile: { id: string; name: string };
let closing: { id: string; name: string };

beforeAll(async () => {
  const tag = label();
  city = await places.locality(true);
  riz = await places.category(true, undefined, `Riz ${tag}`);
  huile = await places.category(true, undefined, `Huile ${tag}`);
  closing = await places.category(true, undefined, `Savon ${tag}`);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const PUBLIC_FIELDS = [
  "address",
  "business_name",
  "categories",
  "category_ids",
  "hours",
  "landmark",
  "locality",
  "name",
  "photos",
  "public_id",
  "standing",
  "zone",
];

async function preview(at: Shop, token = at.owner.access): Promise<Json> {
  const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/storefront-preview`, token);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Json>();
}

describe("the storefront's preview (getStorefrontPreview; W03)", () => {
  it("carries the public storefront's fields and nothing else: no id of the shop's, no number, no staff", async () => {
    const zone = await places.zone(city.id, true);
    const at = await shop(kit, zone.id, [riz.id, huile.id]);
    const manager = await staff(kit, at.merchantId, at.branchId, "manager");
    const answer = await preview(at);
    expect(Object.keys(answer).sort()).toEqual(["published", "server_time", "storefront"]);
    const storefront = answer["storefront"] as Json;
    expect(Object.keys(storefront).sort()).toEqual(PUBLIC_FIELDS);
    expect(storefront["public_id"]).toMatch(/^bq_/u);
    expect(storefront).toEqual({
      public_id: storefront["public_id"],
      business_name: "Maison Awa",
      name: "Maison Awa",
      locality: { id: city.id, name: city.name },
      zone: { id: zone.id, name: zone.name },
      address: "Avenue Kwame Nkrumah, porte 12",
      landmark: "Face à la pharmacie",
      hours: [
        { day: "monday", opens: "08:00", closes: "19:00" },
        { day: "saturday", opens: "09:00", closes: "13:00" },
      ],
      photos: [],
      category_ids: [huile.id, riz.id],
      // Each by its id and the name buyers read, in the same order (ADR-099).
      categories: [
        { id: huile.id, name: huile.name },
        { id: riz.id, name: riz.name },
      ],
      standing: "verified",
    });
    expect(answer["server_time"]).toBe(new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString());
    const text = JSON.stringify(answer);
    for (const hidden of [at.merchantId, at.branchId, at.owner.id, manager.id, "70123456", "+226"]) {
      expect(text).not.toContain(hidden);
    }
    expect(await preview(at, manager.access)).toEqual(answer);
  });

  it("is for the owner or a manager there: its other staff FORBIDDEN, anyone else NOT_FOUND", async () => {
    const zone = await places.zone(city.id, true);
    const at = await shop(kit, zone.id, [riz.id]);
    const url = `/v1/branches/${at.branchId}/storefront-preview`;
    for (const role of ["sales_clerk", "cashier", "finance"] as const) {
      const person = await staff(kit, at.merchantId, at.branchId, role);
      expect((await call(kit, "GET", url, person.access)).statusCode, role).toBe(403);
    }
    const rival = await shop(kit, zone.id, [riz.id]);
    for (const token of [rival.owner.access, (await buyer(kit)).access]) {
      expect((await call(kit, "GET", url, token)).statusCode).toBe(404);
    }
    expect((await call(kit, "GET", url, undefined)).statusCode).toBe(401);
  });

  it("is published once the verification is approved, restricted included; verified or restricted as it is", async () => {
    const zone = await places.zone(city.id, true);
    const at = await shop(kit, zone.id, [riz.id]);
    const states: [string, string[], boolean, string][] = [
      ["draft", [], false, "verified"],
      ["submitted", [], false, "verified"],
      ["needs_information", [], false, "verified"],
      ["approved", ["answer_requests", "confirm_daily_prices", "offer_plans"], true, "verified"],
      ["restricted", ["answer_requests"], true, "restricted"],
      ["rejected", [], false, "verified"],
    ];
    for (const [status, activities, published, standing] of states) {
      await verify(kit, at.merchantId, status, activities);
      const answer = await preview(at);
      expect([answer["published"], (answer["storefront"] as Json)["standing"]], status).toEqual([published, standing]);
    }
  });

  it("reads closed when its zone or locality closes, and still published; a category Studio closes leaves it", async () => {
    const town = await places.locality(true);
    const zone = await places.zone(town.id, true);
    const at = await shop(kit, zone.id, [riz.id, closing.id]);
    await verify(kit, at.merchantId, "approved", ["answer_requests"]);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    expect(await preview(at)).toMatchObject({ published: true, storefront: { standing: "closed" } });
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zone.id}`;
    await kit.sql`UPDATE app.locality SET active = false WHERE id = ${town.id}`;
    expect(await preview(at)).toMatchObject({ published: true, storefront: { standing: "closed" } });
    await kit.sql`UPDATE app.locality SET active = true WHERE id = ${town.id}`;
    await kit.sql`UPDATE app.category SET active = false WHERE id = ${closing.id}`;
    expect(await preview(at)).toMatchObject({ storefront: { standing: "verified", category_ids: [riz.id] } });
  });
});
