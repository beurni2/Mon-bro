// Espace Pro's merchants and branches (the contract's getMyPro, createMerchant, getMerchant,
// updateMerchant, createBranch, getBranch and updateBranch; spec §2, §18, §26, §32; M01 to M03,
// M20; T6, T7, T13, T17, T20, T54): registration in one command, reads and changes as each role,
// the grants as the database holds them at the server's time, and no phone number in published text.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, whileLocked } from "../geography/places.ts";
import { logText } from "../logs.ts";
import { addBranch, register, registration, shop, staff, type Person, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
const ALL = [
  "answer_requests",
  "confirm_prices",
  "publish_offers",
  "adjust_stock",
  "confirm_pickups",
  "view_settlements",
  "manage_branches",
  "manage_staff",
];
let city: { id: string; name: string };
let closedCity: { id: string; name: string };
let zone: { id: string; name: string };
let second: { id: string; name: string };
let archived: { id: string; name: string };
let closedTown: { id: string; name: string };
let riz: { id: string; name: string };
let huile: { id: string; name: string };
let closedCategory: { id: string; name: string };

beforeAll(async () => {
  const tag = label();
  city = await places.locality(true);
  closedCity = await places.locality(false);
  zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  second = await places.zone(city.id, true, `Dapoya ${tag}`);
  archived = await places.zone(city.id, false);
  closedTown = await places.zone(closedCity.id, true);
  riz = await places.category(true, undefined, `Riz ${tag}`);
  huile = await places.category(true, undefined, `Huile ${tag}`);
  closedCategory = await places.category(false);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const merchantsOf = async (userId: string) =>
  (
    await kit.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM app.staff_grant WHERE user_id = ${userId} AND role = 'owner'`
  )[0]?.count;

describe("the tests' own names", () => {
  it("tag them with letters only, so a tag in a shop's published text never reads as a phone number (T13)", () => {
    for (let draw = 0; draw < 2000; draw += 1) expect(label()).toMatch(/^[a-p]{8}$/u);
  });
});

describe("registering a merchant (createMerchant; M01; spec §18)", () => {
  it("makes the merchant, its first branch, the owner's grant and a draft verification, in one command", async () => {
    const owner = await buyer(kit);
    const answer = await register(kit, owner.access, registration(zone.id, [riz.id, huile.id]));
    expect(answer.statusCode).toBe(201);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const merchant = answer.json<Json>();
    const branchId = (merchant["branches"] as Json[])[0]?.["id"] as string;
    const verificationId = (merchant["verification"] as Json)["id"];
    expect(merchant["id"]).toMatch(/^mer_/u);
    expect(verificationId).toMatch(/^ver_/u);
    expect(merchant).toEqual({
      id: merchant["id"],
      business_name: "Maison Awa",
      business_phone_suffix: "56",
      // In French order: Huile before Riz.
      category_ids: [huile.id, riz.id],
      branches: [
        { id: branchId, merchant_id: merchant["id"], name: "Maison Awa", zone: { id: zone.id, name: zone.name } },
      ],
      branch_checks: [],
      verification: {
        id: verificationId,
        status: "draft",
        permitted_activities: [],
        requested_items: [],
        version: 1,
      },
      campaign_eligibility: {
        status: "pending",
        missing: ["settlement_identity", "operational_readiness", "paid_feature"],
      },
      version: 1,
      created_at: "2026-12-02T08:40:00.000Z",
    });
    expect(answer.body).not.toContain("70123456");
    const [grant] = await kit.sql<Json[]>`
      SELECT role, branch_id, merchant_id, starts_at::text AS starts, ends_at, revoked_at
      FROM app.staff_grant WHERE user_id = ${owner.id}`;
    expect(grant).toEqual({
      role: "owner",
      branch_id: null,
      merchant_id: merchant["id"],
      starts: "2026-12-02 08:40:00+00",
      ends_at: null,
      revoked_at: null,
    });
    const branch = (await call(kit, "GET", `/v1/branches/${branchId}`, owner.access)).json<Json>();
    expect(branch).toEqual({
      id: branchId,
      merchant_id: merchant["id"],
      name: "Maison Awa",
      locality: { id: city.id, name: city.name },
      zone: { id: zone.id, name: zone.name },
      address: "Avenue Kwame Nkrumah, porte 12",
      landmark: "Face à la pharmacie",
      // In week order.
      hours: [
        { day: "monday", opens: "08:00", closes: "19:00" },
        { day: "saturday", opens: "09:00", closes: "13:00" },
      ],
      photos: [],
      version: 1,
    });
  });

  it("answers a retry with the same key byte for byte, and a changed body IDEMPOTENCY_MISMATCH, making one merchant", async () => {
    const owner = await buyer(kit);
    const key = randomUUID();
    const first = await register(kit, owner.access, registration(zone.id, [riz.id]), key);
    kit.clock.advance(5_000);
    const again = await register(kit, owner.access, registration(zone.id, [riz.id]), key);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(first.body);
    const changed = await register(kit, owner.access, registration(zone.id, [huile.id]), key);
    expect(changed.statusCode).toBe(409);
    expect(changed.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    const bare = await call(kit, "POST", "/v1/merchants", owner.access, { payload: registration(zone.id, [riz.id]) });
    expect(bare.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "Idempotency-Key" });
    expect(await merchantsOf(owner.id)).toBe(1);
  });

  it("refuses a zone that isn't open ZONE_NOT_ACTIVE, and a category not offered NOT_FOUND, writing nothing", async () => {
    const owner = await buyer(kit);
    for (const [zoneId, categoryIds, code, param] of [
      [archived.id, [riz.id], "ZONE_NOT_ACTIVE", "first_branch.zone_id"],
      [closedTown.id, [riz.id], "ZONE_NOT_ACTIVE", "first_branch.zone_id"],
      ["zon_inconnue", [riz.id], "ZONE_NOT_ACTIVE", "first_branch.zone_id"],
      [zone.id, [riz.id, closedCategory.id], "NOT_FOUND", "category_ids"],
      [zone.id, ["cat_inconnue"], "NOT_FOUND", "category_ids"],
    ] as const) {
      const answer = await register(kit, owner.access, registration(zoneId, categoryIds));
      expect(answer.json<Json>(), `${zoneId} ${categoryIds.join()}`).toMatchObject({ code, param });
      expect(answer.body).not.toContain("inconnue");
    }
    expect(await merchantsOf(owner.id)).toBe(0);
    expect((await call(kit, "GET", "/v1/me/pro", owner.access)).json<Json>()).toEqual({
      merchants: [],
      branches: [],
      invitations: [],
    });
  });

  it("holds the geography's lock shared: a zone Studio archives while it waits is refused", async () => {
    const owner = await buyer(kit);
    const closing = await places.zone(city.id, true);
    const answer = await whileLocked(
      kit,
      () => register(kit, owner.access, registration(closing.id, [riz.id])),
      async (tx) => {
        await tx`UPDATE app.zone SET active = false WHERE id = ${closing.id}`;
      },
    );
    expect(answer.json<Json>()).toMatchObject({ code: "ZONE_NOT_ACTIVE" });
    expect(await merchantsOf(owner.id)).toBe(0);
  });

  it("refuses a phone number in any published field, naming it, and the number reaches no answer or log (T13)", async () => {
    const owner = await buyer(kit);
    const logged = kit.logs.length;
    const branch = registration(zone.id, [riz.id])["first_branch"] as Json;
    for (const [payload, param] of [
      [registration(zone.id, [riz.id], { business_name: "Awa 70 99 88 77" }), "business_name"],
      [
        registration(zone.id, [riz.id], { first_branch: { ...branch, name: "Awa +226 70.99.88.77" } }),
        "first_branch.name",
      ],
      [
        registration(zone.id, [riz.id], { first_branch: { ...branch, address: "Rue 12, 70998877" } }),
        "first_branch.address",
      ],
      [
        registration(zone.id, [riz.id], { first_branch: { ...branch, landmark: "Appelez le 70-99-88-77" } }),
        "first_branch.landmark",
      ],
    ] as const) {
      const answer = await register(kit, owner.access, payload);
      expect(answer.statusCode, param).toBe(422);
      expect(answer.json<Json>(), param).toMatchObject({ code: "INVALID_REQUEST", param });
      expect(answer.body).not.toMatch(/99\D?88\D?77/u);
    }
    expect(logText(kit.logs.slice(logged))).not.toMatch(/99\D?88\D?77/u);
    expect(await merchantsOf(owner.id)).toBe(0);
  });

  it("refuses hours that close before they open, overlap or hold three periods a day, naming them", async () => {
    const owner = await buyer(kit);
    const branch = registration(zone.id, [riz.id])["first_branch"] as Json;
    for (const hours of [
      [{ day: "monday", opens: "19:00", closes: "08:00" }],
      [
        { day: "monday", opens: "08:00", closes: "13:00" },
        { day: "monday", opens: "12:00", closes: "19:00" },
      ],
      [
        { day: "monday", opens: "07:00", closes: "08:00" },
        { day: "monday", opens: "09:00", closes: "10:00" },
        { day: "monday", opens: "11:00", closes: "12:00" },
      ],
    ]) {
      const answer = await register(
        kit,
        owner.access,
        registration(zone.id, [riz.id], { first_branch: { ...branch, hours } }),
      );
      expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "first_branch.hours" });
    }
    expect(await merchantsOf(owner.id)).toBe(0);
  });
});

describe("a merchant's people (spec §18, §32; T7, T20)", () => {
  let at: Shop;
  let b2: string;
  let manager: Person;
  let clerk: Person;
  let cashier: Person;
  let finance: Person;
  let otherCashier: Person;
  let rival: Shop;
  let stranger: Person;
  let revoked: Person;
  let ended: Person;
  let early: Person;

  beforeAll(async () => {
    at = await shop(kit, zone.id, [riz.id]);
    b2 = await addBranch(kit, at, second.id, "Maison Awa Dapoya");
    manager = await staff(kit, at.merchantId, at.branchId, "manager");
    clerk = await staff(kit, at.merchantId, at.branchId, "sales_clerk");
    cashier = await staff(kit, at.merchantId, at.branchId, "cashier");
    finance = await staff(kit, at.merchantId, at.branchId, "finance");
    otherCashier = await staff(kit, at.merchantId, b2, "cashier");
    rival = await shop(kit, zone.id, [riz.id], { business_name: "Comptoir Issa" });
    stranger = await buyer(kit);
    revoked = await staff(kit, at.merchantId, at.branchId, "manager", { revokedAt: "2026-12-02T08:00:00Z" });
    ended = await staff(kit, at.merchantId, at.branchId, "manager", { endsAt: "2026-12-02T08:00:00Z" });
    early = await staff(kit, at.merchantId, at.branchId, "manager", { startsAt: "2026-12-31T08:00:00Z" });
  });

  const status = async (method: "GET" | "PATCH" | "POST", url: string, who: Person, payload?: Json, headers = {}) =>
    (await call(kit, method, url, who.access, { ...(payload ? { payload } : {}), headers })).statusCode;

  it("opens Espace Pro on each branch the caller works at, with their roles and capabilities there (getMyPro; M03)", async () => {
    const pro = (who: Person) => call(kit, "GET", "/v1/me/pro", who.access).then((answer) => answer.json<Json>());
    const owner = await pro(at.owner);
    expect(owner["merchants"]).toEqual([{ id: at.merchantId, business_name: "Maison Awa" }]);
    expect(owner["branches"]).toEqual([
      {
        branch: {
          id: at.branchId,
          merchant_id: at.merchantId,
          name: "Maison Awa",
          zone: { id: zone.id, name: zone.name },
        },
        roles: ["owner"],
        capabilities: ALL,
      },
      {
        branch: {
          id: b2,
          merchant_id: at.merchantId,
          name: "Maison Awa Dapoya",
          zone: { id: second.id, name: second.name },
        },
        roles: ["owner"],
        capabilities: ALL,
      },
    ]);
    const roles = async (who: Person) =>
      ((await pro(who))["branches"] as Json[]).map((access) => [
        (access["branch"] as Json)["id"],
        access["roles"],
        access["capabilities"],
      ]);
    expect(await roles(manager)).toEqual([
      [
        at.branchId,
        ["manager"],
        ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"],
      ],
    ]);
    expect(await roles(clerk)).toEqual([[at.branchId, ["sales_clerk"], ["answer_requests", "confirm_prices"]]]);
    expect(await roles(cashier)).toEqual([[at.branchId, ["cashier"], ["confirm_pickups"]]]);
    expect(await roles(finance)).toEqual([[at.branchId, ["finance"], ["view_settlements"]]]);
    expect(await roles(otherCashier)).toEqual([[b2, ["cashier"], ["confirm_pickups"]]]);
    for (const who of [stranger, revoked, ended, early]) {
      expect(await pro(who)).toEqual({ merchants: [], branches: [], invitations: [] });
    }
    expect(JSON.stringify(await pro(rival.owner))).not.toContain(at.merchantId);
  });

  it("shows the merchant's record to its owner alone: its staff FORBIDDEN, anyone else NOT_FOUND (getMerchant)", async () => {
    const url = `/v1/merchants/${at.merchantId}`;
    expect(await status("GET", url, at.owner)).toBe(200);
    for (const who of [manager, clerk, cashier, finance, otherCashier]) expect(await status("GET", url, who)).toBe(403);
    for (const who of [rival.owner, stranger, revoked, ended, early]) expect(await status("GET", url, who)).toBe(404);
    expect(await status("GET", "/v1/merchants/mer_inconnu", at.owner)).toBe(404);
  });

  it("shows a branch to the owner and its own staff; another branch's staff and everyone else NOT_FOUND (getBranch)", async () => {
    const url = `/v1/branches/${at.branchId}`;
    for (const who of [at.owner, manager, clerk, cashier, finance]) expect(await status("GET", url, who)).toBe(200);
    for (const who of [otherCashier, rival.owner, stranger, revoked, ended, early]) {
      expect(await status("GET", url, who)).toBe(404);
    }
    expect(await status("GET", `/v1/branches/${b2}`, otherCashier)).toBe(200);
    expect(await status("GET", `/v1/branches/${b2}`, manager)).toBe(404);
  });

  it("lets the owner or a manager there change a branch; its other staff FORBIDDEN, anyone else NOT_FOUND (updateBranch)", async () => {
    const url = `/v1/branches/${at.branchId}`;
    const version = async () => (await call(kit, "GET", url, at.owner.access)).json<Json>()["version"] as number;
    for (const who of [clerk, cashier, finance]) {
      expect(
        await status("PATCH", url, who, { name: "Chez Awa" }, { "if-match": `"${String(await version())}"` }),
      ).toBe(403);
    }
    for (const who of [otherCashier, rival.owner, stranger, revoked, ended, early]) {
      // Refused as missing before its If-Match is even read (T7).
      expect(await status("PATCH", url, who, { name: "Chez Awa" })).toBe(404);
    }
    for (const who of [at.owner, manager]) {
      const before = await version();
      const answer = await call(kit, "PATCH", url, who.access, {
        payload: { landmark: `Près du marché ${label()}` },
        headers: { "if-match": `"${String(before)}"` },
      });
      expect(answer.statusCode).toBe(200);
      expect(answer.json<Json>()["version"]).toBe(before + 1);
    }
  });

  it("lets the owner alone change the merchant or add a branch: staff FORBIDDEN, anyone else NOT_FOUND", async () => {
    const url = `/v1/merchants/${at.merchantId}`;
    const add = (who: Person) =>
      status(
        "POST",
        `${url}/branches`,
        who,
        { name: "Maison Awa Nord", address: "Rue 9", hours: [], zone_id: zone.id },
        { "idempotency-key": randomUUID() },
      );
    for (const who of [manager, clerk, cashier, finance, otherCashier]) {
      expect(await status("PATCH", url, who, { business_name: "Awa et fils" }, { "if-match": '"1"' })).toBe(403);
      expect(await add(who)).toBe(403);
    }
    for (const who of [rival.owner, stranger, revoked, ended, early]) {
      expect(await status("PATCH", url, who, { business_name: "Awa et fils" })).toBe(404);
      expect(await add(who)).toBe(404);
    }
    expect(await add(at.owner)).toBe(201);
    // A number in the text, or no Idempotency-Key, is judged after the policy: nothing about what was
    // sent reaches a caller who can't see the merchant (T7).
    const keyless = (who: Person) =>
      status("POST", `${url}/branches`, who, { name: "Awa", address: "Rue 9", hours: [], zone_id: zone.id });
    const numbered = (who: Person) =>
      status("PATCH", url, who, { business_name: "Awa 70 99 88 77" }, { "if-match": '"1"' });
    for (const [who, expected] of [
      [at.owner, 422],
      [manager, 403],
      [rival.owner, 404],
      [stranger, 404],
    ] as const) {
      expect(await keyless(who), "keyless").toBe(expected);
      expect(await numbered(who), "numbered").toBe(expected);
    }
  });

  it("stops a grant at its end, by the server's clock, for reads and commands alike (T1, T20)", async () => {
    const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
    const endsAt = new Date(now + 60_000).toISOString();
    const ending = await staff(kit, at.merchantId, at.branchId, "manager", { endsAt });
    const url = `/v1/branches/${at.branchId}`;
    expect(await status("GET", url, ending)).toBe(200);
    kit.clock.advance(60_000);
    expect(await status("GET", url, ending)).toBe(404);
    expect(await status("PATCH", url, ending, { name: "Chez Awa" }, { "if-match": '"1"' })).toBe(404);
    expect(((await call(kit, "GET", "/v1/me/pro", ending.access)).json<Json>()["branches"] as Json[]).length).toBe(0);
  });

  it("makes a write wait for a revocation under way, then finds the grant revoked: it gets nothing (T20)", async () => {
    const leaving = await staff(kit, at.merchantId, at.branchId, "manager");
    const url = `/v1/branches/${at.branchId}`;
    const version = (await call(kit, "GET", url, at.owner.access)).json<Json>()["version"] as number;
    const started: Promise<number>[] = [];
    await kit.sql.begin(async (tx) => {
      // The revocation's transaction holds the grant's row, as slice 7's will; the write must wait.
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT id FROM app.staff_grant WHERE user_id = ${leaving.id} FOR UPDATE`;
      started.push(
        status("PATCH", url, leaving, { landmark: "Face au marché" }, { "if-match": `"${String(version)}"` }),
      );
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
        if ((row?.waiting ?? 0) > 0) break;
        if (look === 250) throw new Error("merchants: the write never waited on the grant");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
      await tx`UPDATE app.staff_grant SET revoked_at = ${now}, updated_at = ${now} WHERE user_id = ${leaving.id}`;
    });
    expect(await started[0]).toBe(404);
    expect((await call(kit, "GET", url, at.owner.access)).json<Json>()["version"]).toBe(version);
  });
});

describe("changing a merchant and its branches (updateMerchant, createBranch, updateBranch; M20)", () => {
  it("changes the merchant's details at its version: the number shown by its last two digits, categories replaced", async () => {
    const at = await shop(kit, zone.id, [riz.id]);
    const url = `/v1/merchants/${at.merchantId}`;
    const answer = await call(kit, "PATCH", url, at.owner.access, {
      payload: { business_name: "Awa et fils", business_phone: "+22676543210", category_ids: [huile.id] },
      headers: { "if-match": '"1"' },
    });
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toMatchObject({
      business_name: "Awa et fils",
      business_phone_suffix: "10",
      category_ids: [huile.id],
      version: 2,
    });
    expect(answer.body).not.toContain("76543210");
    const stale = await call(kit, "PATCH", url, at.owner.access, {
      payload: { business_name: "Awa" },
      headers: { "if-match": '"1"' },
    });
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    const bare = await call(kit, "PATCH", url, at.owner.access, { payload: { business_name: "Awa" } });
    expect(bare.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "If-Match" });
    const closed = await call(kit, "PATCH", url, at.owner.access, {
      payload: { category_ids: [closedCategory.id] },
      headers: { "if-match": '"2"' },
    });
    expect(closed.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "category_ids" });
    const phone = await call(kit, "PATCH", url, at.owner.access, {
      payload: { business_name: "Awa 70 99 88 77" },
      headers: { "if-match": '"2"' },
    });
    expect(phone.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "business_name" });
    expect((await call(kit, "GET", url, at.owner.access)).json<Json>()).toMatchObject({
      business_name: "Awa et fils",
      version: 2,
    });
  });

  it("adds a branch in an open zone, listed with the merchant's in French order; a closed zone or a photo refused", async () => {
    const at = await shop(kit, zone.id, [riz.id]);
    const url = `/v1/merchants/${at.merchantId}/branches`;
    const add = (payload: Json, key = randomUUID()) =>
      call(kit, "POST", url, at.owner.access, { payload, headers: { "idempotency-key": key } });
    const body = { name: "Awa Dapoya", address: "Rue 4", hours: [], zone_id: second.id };
    const key = randomUUID();
    const added = await add(body, key);
    expect(added.statusCode).toBe(201);
    expect(added.json<Json>()).toMatchObject({
      merchant_id: at.merchantId,
      name: "Awa Dapoya",
      zone: { id: second.id },
      version: 1,
    });
    expect((await add(body, key)).body).toBe(added.body);
    expect((await add({ ...body, zone_id: archived.id })).json<Json>()).toMatchObject({
      code: "ZONE_NOT_ACTIVE",
      param: "zone_id",
    });
    expect((await add({ ...body, photo_upload_ids: ["upl_x"] })).json<Json>()).toMatchObject({
      code: "NOT_FOUND",
      param: "photo_upload_ids",
    });
    expect((await add({ ...body, address: "70 99 88 77" })).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "address",
    });
    const merchant = (await call(kit, "GET", `/v1/merchants/${at.merchantId}`, at.owner.access)).json<Json>();
    expect((merchant["branches"] as Json[]).map((branch) => branch["name"])).toEqual(["Awa Dapoya", "Maison Awa"]);
  });

  it("changes a branch's details at its version and keeps its zone; a number or bad hours refused, naming the field", async () => {
    const at = await shop(kit, zone.id, [riz.id]);
    const url = `/v1/branches/${at.branchId}`;
    const patch = (payload: Json, version = 1) =>
      call(kit, "PATCH", url, at.owner.access, { payload, headers: { "if-match": `"${String(version)}"` } });
    for (const [payload, param] of [
      [{ name: "Awa 70998877" }, "name"],
      [{ address: "Tél. 70 99 88 77" }, "address"],
      [{ landmark: "(70) 99/88/77" }, "landmark"],
      [{ hours: [{ day: "sunday", opens: "10:00", closes: "09:00" }] }, "hours"],
    ] as const) {
      expect((await patch(payload)).json<Json>(), param).toMatchObject({ code: "INVALID_REQUEST", param });
    }
    expect((await patch({ photo_upload_ids: ["upl_x"] })).json<Json>()).toMatchObject({
      code: "NOT_FOUND",
      param: "photo_upload_ids",
    });
    const changed = await patch({ name: "Chez Awa", hours: [{ day: "sunday", opens: "10:00", closes: "12:00" }] });
    expect(changed.statusCode).toBe(200);
    expect(changed.json<Json>()).toMatchObject({
      name: "Chez Awa",
      zone: { id: zone.id },
      address: "Avenue Kwame Nkrumah, porte 12",
      landmark: "Face à la pharmacie",
      hours: [{ day: "sunday", opens: "10:00", closes: "12:00" }],
      version: 2,
    });
    expect((await patch({ name: "Awa" })).json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
  });
});

describe("two changes at once (T54)", () => {
  it("let one of two changes at the same version through, and answer the other VERSION_CONFLICT", async () => {
    const at = await shop(kit, zone.id, [riz.id]);
    const twice = (url: string, payloads: readonly Json[]) =>
      Promise.all(
        payloads.map((payload) =>
          call(kit, "PATCH", url, at.owner.access, { payload, headers: { "if-match": '"1"' } }),
        ),
      );
    for (const [url, payloads] of [
      [`/v1/merchants/${at.merchantId}`, [{ business_name: "Awa un" }, { business_name: "Awa deux" }]],
      [`/v1/branches/${at.branchId}`, [{ name: "Chez Awa un" }, { name: "Chez Awa deux" }]],
    ] as const) {
      const answers = await twice(url, payloads);
      expect(answers.map((answer) => answer.statusCode).sort(), url).toEqual([200, 409]);
      expect((await call(kit, "GET", url, at.owner.access)).json<Json>()["version"], url).toBe(2);
    }
  });
});

describe("Studio sees the branches (S01; spec §19)", () => {
  it("counts them by zone, in an open zone on the overview, and in a change's preview with the first by name", async () => {
    const admin = await operator(kit);
    const town = await places.locality(true);
    const market = await places.zone(town.id, true);
    const overview = async () =>
      (await call(kit, "GET", "/v1/studio/overview", admin.access)).json<Json>()["active_branches"] as number;
    const before = await overview();
    const a = await shop(kit, market.id, [riz.id], { business_name: "Boutique B" });
    await addBranch(kit, a, market.id, "Awa Marché");
    expect(await overview()).toBe(before + 2);
    const localities = (await call(kit, "GET", "/v1/studio/localities", admin.access)).json<Json>();
    const listed = (localities["items"] as Json[]).find((item) => item["id"] === town.id);
    expect(listed?.["zones"]).toEqual([{ id: market.id, name: market.name, active: true, branch_count: 2 }]);
    const preview = await call(kit, "POST", "/v1/studio/geography-previews", admin.access, {
      payload: { action: "archive_zone", target_id: market.id },
    });
    expect(preview.json<Json>()).toMatchObject({
      impact: { branches: 2, buyers: 0, open_requests: 0, open_buying_plans: 0 },
      affected_branches: [
        { merchant_id: a.merchantId, name: "Awa Marché", zone: { id: market.id, name: market.name } },
        { id: a.branchId, merchant_id: a.merchantId, name: "Maison Awa", zone: { id: market.id, name: market.name } },
      ],
    });
    expect(preview.body).not.toContain("70123456");
  });
});
