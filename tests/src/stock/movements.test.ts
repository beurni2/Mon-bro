// A branch's stock (listBranchStock, recordStockMovement, listStockMovements; spec §9, §18; M11; T7,
// T20, T22, T23, T24, T54; docs/plans/stage-1-stock.md section 2): who reads and who moves it, each
// reason's deltas, the count's version and the queued movement's, free stock never below zero, the
// replay, and races with real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, Places } from "../geography/places.ts";
import { addBranch, comparable, shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { plantVariant, type Planted } from "../catalog/variants.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let rival: Shop;
let annexe: string;
let manager: Person;
let clerk: Person;
let cashier: Person;
let finance: Person;
let annexeManager: Person;
let category: string;
let zoneId: string;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  zoneId = zone.id;
  category = (await places.category(true, undefined, `Riz ${tag}`)).id;
  boutique = await shop(kit, zone.id, [category]);
  rival = await shop(kit, zone.id, [category], { business_name: "Wend Électronique" });
  annexe = await addBranch(kit, boutique, zone.id, `Annexe ${tag}`);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  clerk = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
  cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
  finance = await staff(kit, boutique.merchantId, boutique.branchId, "finance");
  annexeManager = await staff(kit, boutique.merchantId, annexe, "manager");
  await kit.sql`UPDATE app.app_user SET display_name = 'Awa Ouédraogo' WHERE id = ${manager.id}`;
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** A fresh variant of this file's category. */
async function article(name = `Riz ${label()}`): Promise<Planted> {
  return plantVariant(kit, category, {
    productName: name,
    brand: "Marque du Marché",
    pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
    specs: [],
  });
}

function record(
  token: string | undefined,
  branchId: string,
  payload: Json,
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/branches/${branchId}/stock-movements`, token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

const received = (variantId: string, quantity: number, extra: Json = {}): Json => ({
  reason: "received",
  variant_id: variantId,
  quantity,
  ...extra,
});

/** The line of `variantId` at the branch, as the database has it. */
async function lineOf(branchId: string, variantId: string) {
  const [row] = await kit.sql<{ on_hand: number; free: number; version: number }[]>`
    SELECT on_hand, free, version FROM app.branch_stock WHERE branch_id = ${branchId} AND variant_id = ${variantId}`;
  return row;
}

const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];

async function ownerGrant(): Promise<string> {
  const [row] = await kit.sql<{ id: string }[]>`
    SELECT id FROM app.staff_grant WHERE merchant_id = ${boutique.merchantId} AND role = 'owner'`;
  return row?.id ?? "";
}

describe("recording a movement (recordStockMovement)", () => {
  it("records a receipt: free and on hand rise together, the line made at version 1", async () => {
    const rice = await article();
    const answer = await record(boutique.owner.access, boutique.branchId, received(rice.id, 12, { note: "Livraison" }));
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()).toEqual({
      id: expect.stringMatching(/^smv_/u) as string,
      branch_id: boutique.branchId,
      variant: { id: rice.id, label: rice.label },
      condition: "new",
      reason: "received",
      on_hand_delta: 12,
      free_delta: 12,
      reserved_delta: 0,
      pooled_delta: 0,
      counts_after: { on_hand: 12, free: 12, reserved: 0, pooled: 0 },
      version_after: 1,
      note: "Livraison",
      recorded_by: { source: "branch", grant_id: await ownerGrant() },
      recorded_at: "2026-12-02T08:40:00.000Z",
    });
    expect(await lineOf(boutique.branchId, rice.id)).toEqual({ on_hand: 12, free: 12, version: 1 });
  });

  it("comes from the owner at any branch and a manager at theirs, under the grant that allows it", async () => {
    const rice = await article();
    expect((await record(boutique.owner.access, annexe, received(rice.id, 1))).statusCode).toBe(201);
    expect((await record(annexeManager.access, annexe, received(rice.id, 1))).statusCode).toBe(201);
    const byManager = await record(manager.access, boutique.branchId, received(rice.id, 1));
    expect(byManager.statusCode).toBe(201);
    const [grant] = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.staff_grant WHERE user_id = ${manager.id} AND role = 'manager'`;
    expect(byManager.json<Json>()["recorded_by"]).toEqual({
      source: "branch",
      grant_id: grant?.id,
      display_name: "Awa Ouédraogo",
    });
  });

  it("is refused to the branch's other staff, and hidden from anyone else (T7, T20)", async () => {
    const rice = await article();
    for (const person of [clerk, cashier, finance]) {
      const answer = await record(person.access, boutique.branchId, received(rice.id, 1));
      expect(answer.statusCode).toBe(403);
      expect(codeOf(answer)).toBe("FORBIDDEN");
    }
    const missing = await record(rival.owner.access, "brn_nothing_here", received(rice.id, 1));
    expect(missing.statusCode).toBe(404);
    for (const person of [annexeManager, rival.owner, await buyer(kit)]) {
      expect(comparable(await record(person.access, boutique.branchId, received(rice.id, 1)))).toEqual(
        comparable(missing),
      );
    }
    // A variant that isn't there, to someone who can't see the branch, says nothing more.
    expect(comparable(await record(rival.owner.access, boutique.branchId, received("var_nothing", 1)))).toEqual(
      comparable(missing),
    );
    expect((await record(undefined, boutique.branchId, received(rice.id, 1))).statusCode).toBe(401);
    // Without a key: the policy first.
    expect(comparable(await record(rival.owner.access, boutique.branchId, received(rice.id, 1), null))).toEqual(
      comparable(missing),
    );
    const keyless = await record(manager.access, boutique.branchId, received(rice.id, 1), null);
    expect(keyless.statusCode).toBe(422);
    expect(keyless.json<Json>()["param"]).toBe("Idempotency-Key");
    expect(await lineOf(boutique.branchId, rice.id)).toBeUndefined();
  });

  it("lowers free and on hand together for a shelf sale and a discrepancy, from free stock only (T23)", async () => {
    const rice = await article();
    await record(manager.access, boutique.branchId, received(rice.id, 10));
    const sale = await record(manager.access, boutique.branchId, {
      reason: "shelf_sale",
      variant_id: rice.id,
      quantity: 3,
    });
    expect(sale.statusCode).toBe(201);
    expect(sale.json<Json>()).toMatchObject({
      on_hand_delta: -3,
      free_delta: -3,
      counts_after: { on_hand: 7, free: 7, reserved: 0, pooled: 0 },
      version_after: 2,
    });
    const broken = await record(manager.access, boutique.branchId, {
      reason: "discrepancy",
      variant_id: rice.id,
      quantity: 2,
      note: "Deux sacs percés",
    });
    expect(broken.statusCode).toBe(201);
    expect(broken.json<Json>()).toMatchObject({ on_hand_delta: -2, counts_after: { on_hand: 5, free: 5 } });
    const short = await record(manager.access, boutique.branchId, {
      reason: "shelf_sale",
      variant_id: rice.id,
      quantity: 6,
    });
    expect(short.statusCode).toBe(409);
    expect(short.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 5 });
    const nothing = await record(manager.access, "brn_x", { reason: "shelf_sale", variant_id: rice.id, quantity: 1 });
    expect(nothing.statusCode).toBe(404);
    // Nothing on hand at all: free is 0.
    const empty = await article();
    const none = await record(manager.access, boutique.branchId, {
      reason: "shelf_sale",
      variant_id: empty.id,
      quantity: 1,
    });
    expect(none.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 0 });
    expect(await lineOf(boutique.branchId, empty.id)).toBeUndefined();
    expect(await lineOf(boutique.branchId, rice.id)).toEqual({ on_hand: 5, free: 5, version: 3 });
  });

  it("counts from the line's version: on hand becomes the number counted, free by the same difference", async () => {
    const rice = await article();
    // A line that doesn't exist yet is version 0.
    const first = await record(manager.access, boutique.branchId, {
      reason: "count",
      variant_id: rice.id,
      counted_on_hand: 8,
      expected_version: 0,
    });
    expect(first.statusCode).toBe(201);
    expect(first.json<Json>()).toMatchObject({ on_hand_delta: 8, free_delta: 8, version_after: 1 });
    await record(manager.access, boutique.branchId, received(rice.id, 2));
    // From version 1, after the receipt: refused, with the version now, and nothing changes.
    const stale = await record(manager.access, boutique.branchId, {
      reason: "count",
      variant_id: rice.id,
      counted_on_hand: 4,
      expected_version: 1,
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    const counted = await record(manager.access, boutique.branchId, {
      reason: "count",
      variant_id: rice.id,
      counted_on_hand: 4,
      expected_version: 2,
      note: "Inventaire du soir",
    });
    expect(counted.json<Json>()).toMatchObject({
      on_hand_delta: -6,
      free_delta: -6,
      counts_after: { on_hand: 4, free: 4 },
      version_after: 3,
    });
    // A count that finds what's on hand is recorded too: the line says when it was checked.
    const same = await record(manager.access, boutique.branchId, {
      reason: "count",
      variant_id: rice.id,
      counted_on_hand: 4,
      expected_version: 3,
    });
    expect(same.json<Json>()).toMatchObject({ on_hand_delta: 0, free_delta: 0, version_after: 4 });
    // A version guessed for a line that doesn't exist: refused, with no version to give.
    const ghost = await article();
    const guessed = await record(manager.access, boutique.branchId, {
      reason: "count",
      variant_id: ghost.id,
      counted_on_hand: 1,
      expected_version: 3,
    });
    expect(guessed.statusCode).toBe(409);
    expect(guessed.json<Json>()["code"]).toBe("VERSION_CONFLICT");
    expect(guessed.json<Json>()).not.toHaveProperty("current_version");
    expect(await lineOf(boutique.branchId, ghost.id)).toBeUndefined();
  });

  it("applies a queued movement after another, never behind a count it didn't see", async () => {
    const rice = await article();
    await record(manager.access, boutique.branchId, received(rice.id, 10));
    await record(manager.access, boutique.branchId, received(rice.id, 1));
    // Queued at version 1, after another receipt: deltas compose.
    const queued = await record(manager.access, boutique.branchId, received(rice.id, 3, { expected_version: 1 }));
    expect(queued.statusCode).toBe(201);
    expect(queued.json<Json>()).toMatchObject({ counts_after: { on_hand: 14 }, version_after: 3 });
    await record(manager.access, boutique.branchId, {
      reason: "count",
      variant_id: rice.id,
      counted_on_hand: 12,
      expected_version: 3,
    });
    for (const behind of [
      received(rice.id, 1, { expected_version: 3 }),
      { reason: "shelf_sale", variant_id: rice.id, quantity: 1, expected_version: 2 },
      { reason: "discrepancy", variant_id: rice.id, quantity: 1, expected_version: 1, note: "Volé" },
    ]) {
      const answer = await record(manager.access, boutique.branchId, behind);
      expect(answer.statusCode).toBe(409);
      expect(answer.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 4 });
    }
    // Recorded at the count's own version or later: applied. A version from the future: refused.
    expect(
      (await record(manager.access, boutique.branchId, received(rice.id, 1, { expected_version: 4 }))).statusCode,
    ).toBe(201);
    const future = await record(manager.access, boutique.branchId, received(rice.id, 1, { expected_version: 9 }));
    expect(future.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 5 });
    expect(await lineOf(boutique.branchId, rice.id)).toEqual({ on_hand: 13, free: 13, version: 5 });
  });

  it("refuses a receipt past 1 000 000 000 units on hand", async () => {
    const rice = await article();
    await record(manager.access, boutique.branchId, {
      reason: "count",
      variant_id: rice.id,
      counted_on_hand: 1_000_000,
      expected_version: 0,
    });
    // Brought near the limit as the ledger would: a movement, then its line.
    const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    await kit.sql.begin(async (tx) => {
      await tx`
        INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                    reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after, pooled_after,
                                    version_after, source, recorder_id, grant_id, idempotency_key, request_id,
                                    recorded_at)
        VALUES (${`smv_${label()}`}, ${boutique.branchId}, ${rice.id}, 'new', 'count', 998999999, 998999999, 0, 0, 999999999,
                999999999, 0, 0, 2, 'branch', ${manager.id}, 'grt_x', ${randomUUID()}, ${`req_${"a".repeat(22)}`},
                ${now})`;
      await tx`
        UPDATE app.branch_stock SET on_hand = 999999999, free = 999999999, version = 2, updated_at = ${now}
        WHERE branch_id = ${boutique.branchId} AND variant_id = ${rice.id}`;
    });
    const over = await record(manager.access, boutique.branchId, received(rice.id, 2));
    expect(over.statusCode).toBe(422);
    expect(over.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "quantity" });
    expect((await record(manager.access, boutique.branchId, received(rice.id, 1))).statusCode).toBe(201);
  });

  it("refuses a variant that isn't there, and one merged or archived, writing nothing", async () => {
    const missing = await record(manager.access, boutique.branchId, received("var_nothing_here", 1));
    expect(missing.statusCode).toBe(404);
    expect(missing.json<Json>()["param"]).toBe("variant_id");
    const target = await article();
    const merged = await plantVariant(
      kit,
      category,
      { productName: `Riz ${label()}`, pack: { count: 1 }, specs: [] },
      { status: "merged", mergedInto: target.id },
    );
    const archived = await plantVariant(
      kit,
      category,
      { productName: `Riz ${label()}`, pack: { count: 1 }, specs: [] },
      { status: "archived" },
    );
    for (const variant of [merged, archived]) {
      const answer = await record(manager.access, boutique.branchId, received(variant.id, 1));
      expect(answer.statusCode).toBe(409);
      expect(codeOf(answer)).toBe("STATE_CONFLICT");
      expect(await lineOf(boutique.branchId, variant.id)).toBeUndefined();
    }
  });

  it("answers a retry with the first answer, and a changed body with IDEMPOTENCY_MISMATCH (T54)", async () => {
    const rice = await article();
    const key = randomUUID();
    const first = await record(manager.access, boutique.branchId, received(rice.id, 4), key);
    kit.clock.advance(60_000);
    const again = await record(manager.access, boutique.branchId, received(rice.id, 4), key);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(first.body);
    const changed = await record(manager.access, boutique.branchId, received(rice.id, 5), key);
    expect(changed.statusCode).toBe(409);
    expect(codeOf(changed)).toBe("IDEMPOTENCY_MISMATCH");
    expect(await lineOf(boutique.branchId, rice.id)).toEqual({ on_hand: 4, free: 4, version: 1 });
  });

  it("answers a key reused where the caller can't move stock as a fresh key there, and a replay after the grant ends with the refusal (T7)", async () => {
    const rice = await article();
    const leaving = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
    const key = randomUUID();
    const first = await record(leaving.access, boutique.branchId, received(rice.id, 2), key);
    expect(first.statusCode).toBe(201);
    // At a branch that isn't there, another merchant's, and the merchant's branch where the grant isn't.
    const missing = await record(leaving.access, "brn_nothing_here", received(rice.id, 2));
    expect(missing.statusCode).toBe(404);
    for (const branchId of ["brn_nothing_here", rival.branchId, annexe]) {
      expect(comparable(await record(leaving.access, branchId, received(rice.id, 2), key))).toEqual(
        comparable(missing),
      );
    }
    // The grant revoked, the same key and body: the refusal, never the stored answer.
    const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    await kit.sql`UPDATE app.staff_grant SET revoked_at = ${now}, updated_at = ${now} WHERE user_id = ${leaving.id}`;
    kit.clock.advance(1_000);
    const replay = await record(leaving.access, boutique.branchId, received(rice.id, 2), key);
    expect(comparable(replay)).toEqual(
      comparable(await record(leaving.access, "brn_nothing_here", received(rice.id, 2))),
    );
    expect(await lineOf(boutique.branchId, rice.id)).toEqual({ on_hand: 2, free: 2, version: 1 });
  });
});

describe("races on one line (T24)", () => {
  it("gives the last units once: ten sales of one against five free", async () => {
    const rice = await article();
    await record(manager.access, boutique.branchId, received(rice.id, 5));
    const answers = await Promise.all(
      Array.from({ length: 10 }, () =>
        record(manager.access, boutique.branchId, { reason: "shelf_sale", variant_id: rice.id, quantity: 1 }),
      ),
    );
    const statuses = answers.map((answer) => answer.statusCode).sort();
    expect(statuses).toEqual([201, 201, 201, 201, 201, 409, 409, 409, 409, 409]);
    for (const answer of answers.filter((one) => one.statusCode === 409)) {
      expect(answer.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 0 });
    }
    expect(await lineOf(boutique.branchId, rice.id)).toEqual({ on_hand: 0, free: 0, version: 6 });
  });

  it("makes a new line once when two first receipts arrive together", async () => {
    const rice = await article();
    const answers = await Promise.all([
      record(manager.access, boutique.branchId, received(rice.id, 3)),
      record(boutique.owner.access, boutique.branchId, received(rice.id, 4)),
    ]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([201, 201]);
    expect(answers.map((answer) => answer.json<Json>()["version_after"]).sort()).toEqual([1, 2]);
    expect(await lineOf(boutique.branchId, rice.id)).toEqual({ on_hand: 7, free: 7, version: 2 });
  });

  it("lets one of two counts from the same version through", async () => {
    const rice = await article();
    await record(manager.access, boutique.branchId, received(rice.id, 5));
    const answers = await Promise.all(
      [3, 4].map((counted) =>
        record(manager.access, boutique.branchId, {
          reason: "count",
          variant_id: rice.id,
          counted_on_hand: counted,
          expected_version: 1,
        }),
      ),
    );
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect((await lineOf(boutique.branchId, rice.id))?.version).toBe(2);
  });
});

describe("reading a branch's stock (listBranchStock)", () => {
  it("lists the lines by label for the branch's staff, with a cursor and a filter", async () => {
    const tag = label();
    const names = [`Zébu ${tag}`, `Arachide ${tag}`, `Mil ${tag}`];
    const planted = [];
    for (const name of names) planted.push(await article(name));
    // A branch of its own, so its lines are this test's alone.
    const kiosk = await addBranch(kit, boutique, zoneId, `Kiosque ${tag}`);
    const keeper = await staff(kit, boutique.merchantId, kiosk, "manager");
    for (const variant of planted) await record(keeper.access, kiosk, received(variant.id, 2));
    await record(annexeManager.access, annexe, received((await article()).id, 2));
    // The branch's lines alone, in French order; anyone at the branch reads them, the owner too.
    const read = (token: string, query = "") => call(kit, "GET", `/v1/branches/${kiosk}/stock${query}`, token);
    for (const token of [boutique.owner.access, keeper.access]) {
      const page = (await read(token, "?limit=2")).json<Json>();
      const items = page["items"] as Json[];
      expect(items.map((item) => (item["variant"] as Json)["id"])).toEqual([planted[1]?.id, planted[2]?.id]);
      expect(items[0]).toEqual({
        variant: { id: planted[1]?.id, label: planted[1]?.label },
        condition: "new",
        counts: { on_hand: 2, free: 2, reserved: 0, pooled: 0 },
        version: 1,
        updated_at: expect.any(String) as string,
      });
      const next = (await read(token, `?limit=2&cursor=${page["next_cursor"] as string}`)).json<Json>();
      expect((next["items"] as Json[]).map((item) => (item["variant"] as Json)["id"])).toEqual([planted[0]?.id]);
      expect(next).not.toHaveProperty("next_cursor");
    }
    const one = (await read(keeper.access, `?variant_id=${planted[2]?.id ?? ""}`)).json<Json>();
    expect((one["items"] as Json[]).map((item) => (item["variant"] as Json)["id"])).toEqual([planted[2]?.id]);
    const elsewhere = (await read(keeper.access, `?variant_id=${(await article()).id}`)).json<Json>();
    expect(elsewhere["items"]).toEqual([]);
    expect((await read(keeper.access, "?cursor=var_nothing")).statusCode).toBe(422);
  });

  it("is read by the branch's cashier and finance too, and hidden from anyone else", async () => {
    const read = (token: string | undefined, branchId = boutique.branchId) =>
      call(kit, "GET", `/v1/branches/${branchId}/stock`, token);
    for (const person of [manager, clerk, cashier, finance]) expect((await read(person.access)).statusCode).toBe(200);
    const missing = await read(rival.owner.access, "brn_nothing_here");
    expect(missing.statusCode).toBe(404);
    for (const person of [annexeManager, rival.owner, await buyer(kit)]) {
      expect(comparable(await read(person.access))).toEqual(comparable(missing));
    }
    expect((await read(undefined)).statusCode).toBe(401);
  });
});

describe("reading a branch's history (listStockMovements)", () => {
  it("lists the branch's movements newest first, with who recorded each, a filter and a cursor", async () => {
    const [rice, oil] = [await article(), await article()];
    const ids: string[] = [];
    for (const [token, payload] of [
      [manager.access, received(rice.id, 5)],
      [boutique.owner.access, received(oil.id, 2)],
      [manager.access, { reason: "shelf_sale", variant_id: rice.id, quantity: 1, note: "Client du matin" }],
    ] as const) {
      ids.push((await record(token, boutique.branchId, payload)).json<Json>()["id"] as string);
      kit.clock.advance(1_000);
    }
    const read = (query = "") =>
      call(kit, "GET", `/v1/branches/${boutique.branchId}/stock-movements${query}`, cashier.access);
    const page = (await read("?limit=2")).json<Json>();
    const items = page["items"] as Json[];
    expect(items.map((item) => item["id"])).toEqual([ids[2], ids[1]]);
    expect(items[0]).toMatchObject({
      reason: "shelf_sale",
      note: "Client du matin",
      recorded_by: { source: "branch", display_name: "Awa Ouédraogo" },
    });
    expect(items[1]?.["recorded_by"]).toEqual({ source: "branch", grant_id: await ownerGrant() });
    const next = (await read(`?limit=2&cursor=${page["next_cursor"] as string}`)).json<Json>();
    expect((next["items"] as Json[])[0]?.["id"]).toBe(ids[0]);
    const rices = (await read(`?variant_id=${rice.id}`)).json<Json>();
    expect((rices["items"] as Json[]).map((item) => item["id"])).toEqual([ids[2], ids[0]]);
    // Another branch's movement is no cursor here.
    const there = (await record(annexeManager.access, annexe, received(rice.id, 1))).json<Json>()["id"] as string;
    expect((await read(`?cursor=${there}`)).statusCode).toBe(422);
    const hidden = await call(kit, "GET", `/v1/branches/${boutique.branchId}/stock-movements`, rival.owner.access);
    expect(hidden.statusCode).toBe(404);
  });
});
