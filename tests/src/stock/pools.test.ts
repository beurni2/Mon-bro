// The units a Plan d'offre sets aside in a branch's stock (services/api/src/campaign-pool.ts, db/migrations/0079; spec §9,
// §10.3; A09; T22, T23, T24; docs/plans/stage-6-api.md sections 4 and 6), with the branch's own movements around
// them: from free stock only, once; nobody else can have them; a count that finds fewer keeps the promise; and they go
// back once, covering what's missing first. Races on real connections.
import { randomUUID } from "node:crypto";
import { drainPool, fillPool, lockLine, lockVariants, type Line } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { plantVariant } from "../catalog/variants.ts";
import { call, label, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { approvedImage, plantCampaign, plantEnd } from "../pro/campaign-rows.ts";
import { shop, type Shop } from "../pro/shops.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let category: string;
let photo: string;

const now = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  category = (await places.category(true, undefined, `Ventilateurs ${tag}`)).id;
  boutique = await shop(kit, zone.id, [category]);
  photo = await approvedImage(kit.sql, (await operator(kit, "admin")).id, now());
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

async function record(payload: Json): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/branches/${boutique.branchId}/stock-movements`, boutique.owner.access, {
    payload,
    headers: { "idempotency-key": randomUUID() },
  });
}

/** A fresh product with `units` of it in the branch. */
async function article(units: number): Promise<string> {
  const planted = await plantVariant(kit, category, {
    productName: `Ventilateur ${label()}`,
    brand: "Marque du Marché",
    pack: { count: 1 },
    specs: [],
  });
  const answer = await record({ reason: "received", variant_id: planted.id, quantity: units });
  if (answer.statusCode !== 201) throw new Error(`pools: the receipt answered ${answer.body}`);
  return planted.id;
}

/** `act` on the line of `variantId`, locked as anything that moves stock locks it, at the clock after the locks. */
function onLine<T>(variantId: string, act: (tx: TransactionSql, line: Line) => Promise<T>): Promise<T> {
  return kit.sql.begin(async (tx) => {
    await lockVariants(tx, [variantId], "share");
    return act(tx, await lockLine(tx, { branchId: boutique.branchId, variantId, condition: "new" }));
  });
}

/** Publishes a plan of `units` places, as far as the stock goes: its id, and what the ledger answered. */
async function plan(variantId: string, units: number) {
  const { branchId, owner } = boutique;
  const campaignId = randomId("pl");
  const filled = await onLine(variantId, async (tx, line) => {
    const set = await fillPool(
      tx,
      line,
      { campaignId, personId: owner.id, units },
      { key: randomUUID(), requestId: `req_${"p".repeat(22)}`, now: kit.clock.peek() },
    );
    if ("refusal" in set) return set;
    const [imageId, personId, at] = [photo, owner.id, now()];
    await plantCampaign(tx, { id: campaignId, branchId, variantId, imageId, personId, places: units, at });
    return set;
  });
  return { campaignId, filled };
}
/** The plan's units go back, once it has ended: cancelled by its shop, unless it was already. */
const ends = (variantId: string, campaignId: string) =>
  onLine(variantId, async (tx, line) => {
    const [ended] = await tx`SELECT 1 FROM app.campaign_end WHERE campaign_id = ${campaignId}`;
    if (ended === undefined) await plantEnd(tx, { campaignId, at: now(), by: boutique.owner.id });
    return drainPool(tx, line, campaignId, kit.clock.peek());
  });

/**
 * Runs `first` then `second`, each of which locks the line of `variantId`, in that order: the line is held until both
 * wait for it, `first` before `second`, then given to them.
 */
async function inTurn<A, B>(variantId: string, first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  // Looked at from another connection: a transaction sees the activity as it was at its first look.
  const waiting = async (n: number) => {
    for (let look = 0; look < 250; look += 1) {
      const [row] = await kit.sql<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM pg_catalog.pg_stat_activity
        WHERE pg_catalog.cardinality(pg_catalog.pg_blocking_pids(pid)) > 0 AND datname = pg_catalog.current_database()`;
      if ((row?.n ?? 0) >= n) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("pools: a command never waited on the line");
  };
  const started = await kit.sql.begin(async (tx) => {
    await lockLine(tx, { branchId: boutique.branchId, variantId, condition: "new" });
    const one = first();
    await waiting(1);
    const two = second();
    await waiting(2);
    return { one, two };
  });
  return Promise.all([started.one, started.two]);
}

/** The line's counts, as its shop reads them. */
async function counts(variantId: string): Promise<Json> {
  const answer = await call(
    kit,
    "GET",
    `/v1/branches/${boutique.branchId}/stock?variant_id=${variantId}`,
    boutique.owner.access,
  );
  const [line] = answer.json<{ items: { counts: Json }[] }>().items;
  return line?.counts ?? {};
}

/** The movements that name the plan, oldest first. */
const movesOf = (campaignId: string) => kit.sql<{ reason: string; pooled: number; free: number; recorder: string }[]>`
  SELECT reason, pooled_delta AS pooled, free_delta AS free, recorder_id AS recorder FROM app.stock_move
  WHERE campaign_id = ${campaignId} ORDER BY seq`;

const openExceptions = async (variantId: string): Promise<number> => {
  const [row] = await kit.sql<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM app.stock_exception WHERE variant_id = ${variantId} AND closed_at IS NULL`;
  return row?.n ?? 0;
};

describe("setting a plan's units aside (A09)", () => {
  it("takes them from free stock, moving nothing on hand, and nobody else can have them", async () => {
    const fan = await article(10);
    const { campaignId } = await plan(fan, 8);
    expect(await counts(fan)).toEqual({ on_hand: 10, free: 2, reserved: 0, pooled: 8 });
    expect([...(await movesOf(campaignId))]).toEqual([
      { reason: "pool", pooled: 8, free: -8, recorder: boutique.owner.id },
    ]);
    // A sale outside the plan finds what's free alone (spec §9).
    const sold = await record({ reason: "shelf_sale", variant_id: fan, quantity: 3 });
    expect([sold.statusCode, sold.json<Json>()]).toEqual([
      409,
      expect.objectContaining({ code: "STOCK_CONFLICT", available: 2 }),
    ]);
    // So does a second plan, and it moves nothing.
    const second = await plan(fan, 3);
    expect(second.filled).toEqual({ refusal: "STOCK_CONFLICT", facts: { available: 2 } });
    expect([...(await movesOf(second.campaignId))]).toEqual([]);
    expect(await counts(fan)).toEqual({ on_hand: 10, free: 2, reserved: 0, pooled: 8 });
  });

  it("gives the last units to one of two plans published together (T24)", async () => {
    const fan = await article(10);
    const both = await Promise.all([plan(fan, 6), plan(fan, 6)]);
    const refused = both.filter(({ filled }) => "refusal" in filled);
    expect(refused.map(({ filled }) => filled)).toEqual([{ refusal: "STOCK_CONFLICT", facts: { available: 4 } }]);
    expect(await counts(fan)).toEqual({ on_hand: 10, free: 4, reserved: 0, pooled: 6 });
  });

  it("gives them to the plan or to the sale, whichever comes first, never to both (T24)", async () => {
    const sale = (fan: string) => () => record({ reason: "shelf_sale", variant_id: fan, quantity: 1 });
    const [sold, late] = [await article(6), await article(6)];
    const [won, lost] = await inTurn(sold, sale(sold), () => plan(sold, 6));
    expect([won.statusCode, lost.filled]).toEqual([201, { refusal: "STOCK_CONFLICT", facts: { available: 5 } }]);
    expect(await counts(sold)).toEqual({ on_hand: 5, free: 5, reserved: 0, pooled: 0 });
    const [, refused] = await inTurn(late, () => plan(late, 6), sale(late));
    expect(refused.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 0 });
    expect(await counts(late)).toEqual({ on_hand: 6, free: 0, reserved: 0, pooled: 6 });
  });

  it("leaves a count started before it, or before they go back, standing: what's on the shelf hasn't moved", async () => {
    const fan = await article(10);
    const counting = (counted: number, version: number) =>
      record({ reason: "count", variant_id: fan, counted_on_hand: counted, expected_version: version });
    const { campaignId } = await plan(fan, 8);
    expect((await counting(9, 1)).statusCode).toBe(201);
    expect(await counts(fan)).toEqual({ on_hand: 9, free: 1, reserved: 0, pooled: 8 });
    await ends(fan, campaignId);
    expect((await counting(8, 3)).statusCode).toBe(201);
    expect(await counts(fan)).toEqual({ on_hand: 8, free: 8, reserved: 0, pooled: 0 });
  });
});

describe("giving a plan's units back", () => {
  it("frees all it holds, once: two workers of one job, or one that runs again, move nothing twice", async () => {
    const fan = await article(10);
    const { campaignId } = await plan(fan, 8);
    await inTurn(
      fan,
      () => ends(fan, campaignId),
      () => ends(fan, campaignId),
    );
    expect(await counts(fan)).toEqual({ on_hand: 10, free: 10, reserved: 0, pooled: 0 });
    await ends(fan, campaignId);
    expect([...(await movesOf(campaignId))]).toEqual([
      { reason: "pool", pooled: 8, free: -8, recorder: boutique.owner.id },
      { reason: "unpool", pooled: -8, free: 8, recorder: boutique.owner.id },
    ]);
  });

  it("gives back its own units alone, on their own line", async () => {
    const [fan, lamp] = [await article(10), await article(5)];
    const [mine] = [await plan(fan, 4), await plan(fan, 5), await plan(lamp, 5)];
    await expect(ends(lamp, mine.campaignId)).rejects.toThrow("the units of its own pool");
    const nobodys = onLine(fan, (tx, line) => drainPool(tx, line, randomId("pl"), kit.clock.peek()));
    await expect(nobodys).rejects.toThrow("no units set aside");
    await ends(fan, mine.campaignId);
    expect(await counts(fan)).toEqual({ on_hand: 10, free: 5, reserved: 0, pooled: 5 });
    expect(await counts(lamp)).toEqual({ on_hand: 5, free: 0, reserved: 0, pooled: 5 });
  });
});

describe("a unit of a plan found missing (spec §9)", () => {
  it("stays promised and uncovered, stops anything new, and is covered first when the plan gives its units back", async () => {
    const fan = await article(10);
    const { campaignId } = await plan(fan, 8);
    // Three are found broken: the two free ones, then one of the plan's.
    const broken = await record({ reason: "discrepancy", variant_id: fan, quantity: 3, note: "Pales cassées" });
    expect(broken.statusCode).toBe(201);
    expect(await counts(fan)).toEqual({ on_hand: 7, free: 0, reserved: 0, pooled: 8, uncovered: 1 });
    expect(await openExceptions(fan)).toBe(1);
    expect((await plan(fan, 2)).filled).toEqual({ refusal: "STOCK_CONFLICT", facts: { available: 0 } });
    // The plan ends without a buyer: seven come back, for the eighth isn't there.
    await ends(fan, campaignId);
    expect(await counts(fan)).toEqual({ on_hand: 7, free: 7, reserved: 0, pooled: 0 });
    expect(await openExceptions(fan)).toBe(0);
  });

  it("is covered as far as the units of the first plan to end go, and the exception waits for the rest", async () => {
    const fan = await article(10);
    const [four, six] = [await plan(fan, 4), await plan(fan, 6)];
    await record({ reason: "discrepancy", variant_id: fan, quantity: 6, note: "Pales cassées" });
    expect(await counts(fan)).toEqual({ on_hand: 4, free: 0, reserved: 0, pooled: 10, uncovered: 6 });
    await ends(fan, four.campaignId);
    expect(await counts(fan)).toEqual({ on_hand: 4, free: 0, reserved: 0, pooled: 6, uncovered: 2 });
    expect(await openExceptions(fan)).toBe(1);
    await ends(fan, six.campaignId);
    expect(await counts(fan)).toEqual({ on_hand: 4, free: 4, reserved: 0, pooled: 0 });
    expect(await openExceptions(fan)).toBe(0);
  });

  it("is made good by units received, the plan's pool as it was", async () => {
    const fan = await article(4);
    await plan(fan, 4);
    await record({ reason: "count", variant_id: fan, counted_on_hand: 2, expected_version: 2 });
    expect(await counts(fan)).toEqual({ on_hand: 2, free: 0, reserved: 0, pooled: 4, uncovered: 2 });
    await record({ reason: "received", variant_id: fan, quantity: 3 });
    expect(await counts(fan)).toEqual({ on_hand: 5, free: 1, reserved: 0, pooled: 4 });
    expect(await openExceptions(fan)).toBe(0);
  });
});

describe("a product archived while a plan holds units of it (FQ78)", () => {
  it("still takes a count or a loss, and nothing else, until the plan has given them back", async () => {
    const fan = await article(6);
    const { campaignId } = await plan(fan, 4);
    await kit.sql`UPDATE app.variant SET status = 'archived', version = version + 1 WHERE id = ${fan}`;
    const answered = async (body: Json) => {
      const answer = await record({ variant_id: fan, ...body });
      return [answer.statusCode, answer.json<Json>()["code"]];
    };
    const [taken, refused] = [
      [201, undefined],
      [409, "STATE_CONFLICT"],
    ];
    expect(await answered({ reason: "discrepancy", quantity: 3, note: "Pales cassées" })).toEqual(taken);
    expect(await counts(fan)).toEqual({ on_hand: 3, free: 0, reserved: 0, pooled: 4, uncovered: 1 });
    expect(await answered({ reason: "count", counted_on_hand: 4, expected_version: 3 })).toEqual(taken);
    expect(await answered({ reason: "received", quantity: 1 })).toEqual(refused);
    expect(await answered({ reason: "shelf_sale", quantity: 1 })).toEqual(refused);
    // None left: what the branch registered of it stays as it was, since an archived product's only waits to go (0018).
    const registered = () => kit.sql`
      SELECT availability, version FROM app.branch_product WHERE branch_id = ${boutique.branchId} AND variant_id = ${fan}`;
    const before = await registered();
    const line = async () =>
      (
        await kit.sql<{ version: number }[]>`
        SELECT version FROM app.branch_stock WHERE branch_id = ${boutique.branchId} AND variant_id = ${fan}`
      )[0]?.version;
    expect(await answered({ reason: "count", counted_on_hand: 0, expected_version: await line() })).toEqual(taken);
    expect(await answered({ reason: "count", counted_on_hand: 4, expected_version: await line() })).toEqual(taken);
    expect(await registered()).toEqual(before);
    // Its used ones, which no plan has, have no line and get none.
    expect((await answered({ reason: "discrepancy", condition: "used", quantity: 1, note: "Cassé" }))[0]).not.toBe(201);
    // The loss waits for the line while the plan ends: there's nothing left to say it of.
    const [, late] = await inTurn(
      fan,
      () => ends(fan, campaignId),
      () => record({ reason: "discrepancy", variant_id: fan, quantity: 1, note: "Cassé" }),
    );
    expect(late.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await counts(fan)).toEqual({ on_hand: 4, free: 4, reserved: 0, pooled: 0 });
  });
});

describe("a duplicate product whose units a plan holds", () => {
  it("isn't merged until the plan has given them back (T22)", async () => {
    const [duplicate, target] = [await article(5), await article(1)];
    const { campaignId } = await plan(duplicate, 5);
    const admin = await operator(kit, "admin");
    const preview = () =>
      call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
        payload: { source_variant_id: duplicate, target_variant_id: target },
      });
    expect((await preview()).json<Json>()).toMatchObject({ code: "UNITS_COMMITTED" });
    await ends(duplicate, campaignId);
    // Previewed while no plan holds any, then published on it: the merge itself refuses, and merges nothing.
    const read = await preview();
    expect(read.statusCode).toBe(200);
    const again = await plan(duplicate, 5);
    const merge = (from: LightMyRequestResponse) =>
      call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
        payload: { preview_id: from.json<Json>()["preview_id"], reason: "Le même produit" },
        headers: { "idempotency-key": randomUUID() },
      });
    expect((await merge(read)).json<Json>()).toMatchObject({ code: "UNITS_COMMITTED" });
    expect(await counts(duplicate)).toEqual({ on_hand: 5, free: 0, reserved: 0, pooled: 5 });
    await ends(duplicate, again.campaignId);
    expect((await merge(await preview())).statusCode).toBe(201);
    expect(await counts(target)).toEqual({ on_hand: 6, free: 6, reserved: 0, pooled: 0 });
  });
});
