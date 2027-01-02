// A sale crossed by Studio's catalog changes (docs/plans/stage-4-kept-sales.md; cat §2.3, §5.3, §11.1; T22, T24,
// T27, T64, T65, T72; FQ78): a product archived, or merged into another, between a shop's offer, its
// reservation and its handover. What's reserved is handed over; an offer made for a product merged since is
// reserved as it stands, its unit taken from the line of the one kept; both sides read the same; and Studio's
// previews count what each touches. The
// prices of the day and the private answers are in ./price-reservations.test.ts.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog, word } from "../catalog/published.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices } from "../pro/daily-prices.ts";
import { Counter, idOf, items, keyed, made, TOTAL, type Person, type Seller, type Who } from "./counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);

beforeAll(async () => {
  await counter.setUp();
}, 60_000);
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const read = async (path: string, who: Who): Promise<Json> => {
  const answer = await call(kit, "GET", path, who?.access);
  if (answer.statusCode !== 200) throw new Error(`catalog-changes: ${path} answered ${answer.body}`);
  return answer.json<Json>();
};
const codeOf = (answer: LightMyRequestResponse) => {
  const { code, param } = answer.json<Json>();
  return [answer.statusCode, code, ...(param === undefined ? [] : [param])];
};

/** A shop of `zoneId` selling `variant` new, `stock` units of it on its shelf, from the registration its offers name. */
async function sellerOf(variant: Json, zoneId: string, stock = 3): Promise<Seller> {
  const at = await counter.seller(zoneId, 0);
  const registered = made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
      payload: {
        selections: [{ variant_id: idOf(variant), condition: "new", availability: "available" }],
        confirmed: true,
      },
      headers: keyed(randomUUID()),
    }),
  );
  const seller = { ...at, registration: ((registered["results"] as Json[])[0] as Json)["registration"] as Json };
  made(await counter.recorded(seller, { variant_id: idOf(variant), reason: "received", quantity: stock }));
  return seller;
}
/** A fresh product, a shop selling it, a buyer's request there and the shop's offer on it. */
async function offered(stock = 3) {
  const product = await counter.variant();
  const zone = await counter.area();
  const at = await sellerOf(product, zone.id, stock);
  const awa = await counter.shopper([zone.id]);
  const intent = await counter.published(awa);
  return { product, zone, at, awa, intent, offer: await counter.offered(intent, at) };
}
type Offered = Awaited<ReturnType<typeof offered>>;

const terms = (one: Offered, overrides: Json = {}): Json => ({
  source: { type: "offer", offer_id: idOf(one.offer), offer_version: one.offer["version"] },
  branch_id: one.at.branchId,
  variant_id: idOf(one.product),
  quantity: 1,
  accepted_total_xof: TOTAL,
  ...overrides,
});
const review = (one: Offered, overrides: Json = {}) =>
  call(kit, "POST", "/v1/reservation-previews", one.awa.access, { payload: terms(one, overrides) });
const reserve = (one: Offered, overrides: Json = {}) =>
  call(kit, "POST", "/v1/reservations", one.awa.access, {
    payload: terms(one, overrides),
    headers: keyed(randomUUID()),
  });
const buyerReads = (one: Offered) => read(`/v1/offers/${idOf(one.offer)}`, one.awa);
const shopReads = (one: Offered) => read(`/v1/branches/${one.at.branchId}/offers/${idOf(one.offer)}`, one.at.owner);
const requestOf = (one: Offered) => read(`/v1/intents/${idOf(one.intent)}`, one.awa);
const states = async (one: Offered) => [(await buyerReads(one))["state"], (await shopReads(one))["state"]];

async function lineOf(at: Seller, variant: Json): Promise<Json | undefined> {
  const [line] = await kit.sql<Json[]>`
    SELECT on_hand, free, reserved, uncovered FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(variant)} AND condition = 'new'`;
  return line;
}
async function archived(variant: Json): Promise<void> {
  const admin = await operator(kit, "admin");
  await new Catalog(kit, places, () => admin).archive(idOf(variant));
}
/** Studio's preview of an archive, or of a merge, by a fresh administrator: what it says it touches. */
async function archivePreview(variant: Json) {
  const admin = await operator(kit, "admin");
  const answer = await call(kit, "POST", "/v1/studio/catalog-archive-previews", admin.access, {
    payload: { entry_id: idOf(variant) },
  });
  if (answer.statusCode !== 200) throw new Error(`catalog-changes: the preview answered ${answer.body}`);
  const preview = answer.json<Json>();
  const apply = () =>
    call(kit, "POST", "/v1/studio/catalog-archives", admin.access, {
      payload: { preview_id: preview["preview_id"], reason: "Retiré du catalogue" },
      headers: keyed(randomUUID()),
    });
  return { affected: preview["affected"] as Json, apply };
}
async function mergeCounts(duplicate: Json, kept: Json): Promise<Json> {
  const admin = await operator(kit, "admin");
  const answer = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
    payload: { source_variant_id: idOf(duplicate), target_variant_id: idOf(kept) },
  });
  if (answer.statusCode !== 200) throw new Error(`catalog-changes: the preview answered ${answer.body}`);
  return answer.json<Json>()["affected"] as Json;
}
const merged = (duplicate: Json, kept: Json) => daily.merged(idOf(duplicate), idOf(kept));
const variantOf = (holder: Json) => (holder["product"] as Json)["variant"] as Json;

describe("a product archived while it's reserved (cat §2.3, §5.3; T72; FQ78)", () => {
  it("is still handed over, once, with its receipt and its review; another buyer still cancels; nothing else moves", async () => {
    const one = await offered();
    const reservation = made(await reserve(one));
    const purchaseId = reservation["purchase_id"] as string;
    const code = await counter.codeOf(one.awa, reservation);
    const ben = await counter.shopper([one.zone.id]);
    const other = await counter.reserved(ben, await counter.offered(await counter.published(ben), one.at));
    await archived(one.product);
    // Both sides still read it as reserved, its code as given.
    expect(await read(`/v1/reservations/${idOf(reservation)}`, one.awa)).toMatchObject({ state: "reserved" });
    expect(await counter.codeOf(one.awa, reservation)).toBe(code);
    expect(await counter.handedOver(one.at, purchaseId, code)).toMatchObject({ state: "collected" });
    expect(await lineOf(one.at, one.product)).toEqual({ on_hand: 2, free: 1, reserved: 1, uncovered: 0 });
    expect(await read(`/v1/purchases/${purchaseId}`, one.awa)).toMatchObject({
      state: "collected",
      receipt: { paid_at_counter_xof: TOTAL },
    });
    const reviewed = await call(kit, "POST", `/v1/purchases/${purchaseId}/review`, one.awa.access, {
      payload: { price_compliance: 5, accuracy: 4, availability: 5, service: 5, collection: 5 },
      headers: keyed(randomUUID()),
    });
    expect(reviewed.statusCode).toBe(201);
    const cancelled = await call(kit, "POST", `/v1/reservations/${idOf(other)}/cancellation`, ben.access, {
      payload: {},
      headers: { ...keyed(randomUUID()), "if-match": `"${String(other["version"])}"` },
    });
    expect(cancelled.statusCode).toBe(201);
    expect(await lineOf(one.at, one.product)).toEqual({ on_hand: 2, free: 2, reserved: 0, uncovered: 0 });
    // What the shop still has of it stays counted, and nothing else moves it (FQ78).
    for (const movement of [
      { reason: "received", quantity: 1 },
      { reason: "shelf_sale", quantity: 1 },
      { reason: "discrepancy", quantity: 1, note: "Écran cassé" },
    ]) {
      expect(codeOf(await counter.recorded(one.at, { variant_id: idOf(one.product), ...movement }))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
    }
  });

  it("ends the offers nobody reserved, for both sides, and its requests read so", async () => {
    const one = await offered();
    const named = await counter.published(one.awa, {
      product: { entry_id: idOf(one.product), version: 1 },
      requirements: [],
    });
    expect((await read(`/v1/intents/${idOf(named)}`, one.awa))["product"]).toMatchObject({ archived: false });
    await archived(one.product);
    expect(await states(one)).toEqual(["withdrawn", "ended"]);
    expect(codeOf(await reserve(one))).toEqual([409, "STATE_CONFLICT"]);
    const after = await read(`/v1/intents/${idOf(named)}`, one.awa);
    expect(after).toMatchObject({ product: { archived: true }, eligible_branches: 0 });
  });

  it("counts before it what's reserved and on the shelves; a reservation made since makes its preview stale, a sale doesn't", async () => {
    const one = await offered();
    const nothing = { variants: 0, registrations: 1, open_requests: 0, open_buying_plans: 0, campaigns: 0 };
    const before = await archivePreview(one.product);
    expect(before.affected).toEqual({ ...nothing, open_offers: 1, reservations: 0, units: 3 });
    const reservation = made(await reserve(one));
    expect(codeOf(await before.apply())).toEqual([409, "PREVIEW_STALE"]);
    const seen = await archivePreview(one.product);
    // Reserved, the offer isn't open any more: the reservation is what's left of it.
    expect(seen.affected).toEqual({ ...nothing, open_offers: 0, reservations: 1, units: 3 });
    made(await counter.recorded(one.at, { variant_id: idOf(one.product), reason: "shelf_sale", quantity: 1 }));
    made(await seen.apply());
    const code = await counter.codeOf(one.awa, reservation);
    expect(await counter.handedOver(one.at, reservation["purchase_id"] as string, code)).toMatchObject({
      state: "collected",
    });
  });

  it("counts a reservation past its deadline as over, and one a case holds as held (T1)", async () => {
    const one = await offered();
    const reservation = made(await reserve(one));
    const ben = await counter.shopper([one.zone.id]);
    await counter.reserved(ben, await counter.offered(await counter.published(ben), one.at));
    await counter.held(one.awa, idOf(reservation));
    expect((await archivePreview(one.product)).affected).toMatchObject({ reservations: 2 });
    kit.clock.advance(25 * 3_600_000);
    expect((await archivePreview(one.product)).affected).toMatchObject({ reservations: 1 });
  });
});

describe("a family archived (cat §2.3; T65)", () => {
  it("ends the offers on the requests that name it, which its preview counts, and leaves its variants' other sales", async () => {
    const admin = await operator(kit, "admin");
    const family = await new Catalog(kit, places, () => admin).family(counter.screens, `Gamme ${word("g")}`, {
      attributes: [],
    });
    const product = await counter.variant({}, idOf(family));
    const zone = await counter.area();
    const at = await sellerOf(product, zone.id);
    const [awa, ben] = [await counter.shopper([zone.id]), await counter.shopper([zone.id])];
    const onFamily = await counter.published(awa, { product: { entry_id: idOf(family), version: 1 } });
    const onProduct = await counter.published(ben, {
      product: { entry_id: idOf(product), version: 1 },
      requirements: [],
    });
    const one: Offered = { product, zone, at, awa, intent: onFamily, offer: await counter.offered(onFamily, at) };
    const two: Offered = { ...one, awa: ben, intent: onProduct, offer: await counter.offered(onProduct, at) };
    expect((await archivePreview(family)).affected).toEqual({
      variants: 1,
      registrations: 0,
      open_requests: 1,
      open_buying_plans: 0,
      open_offers: 1,
      reservations: 0,
      units: 0,
      campaigns: 0,
    });
    await archived(family);
    expect(await states(one)).toEqual(["withdrawn", "ended"]);
    expect(codeOf(await reserve(one))).toEqual([409, "STATE_CONFLICT"]);
    expect(await states(two)).toEqual(["active", "sent"]);
    made(await reserve(two));
  });
});

describe("an offer whose product Studio merged since (T27, T64, T72)", () => {
  it("is reserved and handed over as it stands: its own product, version and terms on both sides, its unit off the line of the one kept", async () => {
    const one = await offered();
    const twin = await counter.variant();
    await daily.nextVersion(idOf(twin), { title: "Écran gardé 43 pouces" });
    expect(await mergeCounts(one.product, twin)).toEqual({
      branches: 1,
      stock_lines: 1,
      units: 3,
      registrations: 1,
      registrations_doubled: 0,
      registrations_ended: 0,
      open_requests: 0,
      open_buying_plans: 0,
      open_offers: 1,
    });
    const agreed = (await buyerReads(one))["product"];
    await merged(one.product, twin);
    // The offer keeps what it agreed, and both sides read it as open, which it is.
    expect(await states(one)).toEqual(["active", "sent"]);
    expect((await buyerReads(one))["product"]).toEqual(agreed);
    const shown = await review(one);
    expect(shown.statusCode).toBe(200);
    // Every page from the review to the receipt names what the buyer read, never the one it became (T72).
    const kept = { variant: (agreed as Json)["variant"], catalog_version: 1, condition: "new" };
    expect(kept.variant).toMatchObject({ id: idOf(one.product) });
    expect(shown.json<Json>()).toMatchObject({ product: kept, quantity: 1, total_xof: TOTAL, amount_due_xof: TOTAL });
    // Named as the offer names it: the one kept isn't the offer's.
    expect(codeOf(await reserve(one, { variant_id: idOf(twin) }))).toEqual([422, "INVALID_REQUEST", "variant_id"]);
    const reservation = made(await reserve(one));
    expect(reservation).toMatchObject({
      state: "reserved",
      product: kept,
      offer_id: idOf(one.offer),
      total_xof: TOTAL,
      fees: one.offer["fees"],
    });
    expect(await lineOf(one.at, twin)).toEqual({ on_hand: 3, free: 2, reserved: 1, uncovered: 0 });
    expect(await lineOf(one.at, one.product)).toEqual({ on_hand: 0, free: 0, reserved: 0, uncovered: 0 });
    expect(await states(one)).toEqual(["reserved", "reserved"]);
    expect(await read(`/v1/reservations/${idOf(reservation)}`, one.awa)).toMatchObject({ product: kept });
    const [listed] = items(await call(kit, "GET", `/v1/branches/${one.at.branchId}/reservations`, one.at.owner.access));
    expect(listed).toMatchObject({ product: kept });
    const purchaseId = reservation["purchase_id"] as string;
    const code = await counter.codeOf(one.awa, reservation);
    expect(await counter.handedOver(one.at, purchaseId, code)).toMatchObject({ state: "collected", product: kept });
    expect(await read(`/v1/purchases/${purchaseId}`, one.awa)).toMatchObject({ state: "collected", product: kept });
    expect(await lineOf(one.at, twin)).toEqual({ on_hand: 2, free: 2, reserved: 0, uncovered: 0 });
    expect(await requestOf(one)).toMatchObject({ state: "fulfilled" });
  });

  it("follows every merge since, and ends with the one kept: archived, no longer reserved; short of units, STOCK_CONFLICT", async () => {
    const one = await offered(1);
    const [second, last] = [await counter.variant(), await counter.variant()];
    await merged(one.product, second);
    await merged(second, last);
    expect((await review(one)).json<Json>()).toMatchObject({ product: { variant: { id: idOf(one.product) } } });
    made(await counter.recorded(one.at, { variant_id: idOf(last), reason: "shelf_sale", quantity: 1 }));
    expect(await states(one)).toEqual(["withdrawn", "withdrawn"]);
    expect(codeOf(await reserve(one))).toEqual([409, "STOCK_CONFLICT"]);
    made(await counter.recorded(one.at, { variant_id: idOf(last), reason: "received", quantity: 1 }));
    expect(await states(one)).toEqual(["active", "sent"]);
    await archived(last);
    expect(await states(one)).toEqual(["withdrawn", "ended"]);
    for (const answer of [await review(one), await reserve(one)])
      expect(codeOf(answer)).toEqual([409, "STATE_CONFLICT"]);
  });

  it("ends for both sides where the merge removes its registration, which Studio's preview counts apart: the shop sells the one kept already, or it isn't sold in that condition", async () => {
    const one = await offered();
    const twin = await counter.variant();
    await daily.register(one.at, [idOf(twin)]);
    const two = await offered();
    const usedOnly = await counter.variant({ conditions: ["used"] });
    // Its units sold first: units in a condition the one kept doesn't take refuse the merge.
    made(await counter.recorded(two.at, { variant_id: idOf(two.product), reason: "shelf_sale", quantity: 3 }));
    for (const [each, kept, removed] of [
      [one, twin, { registrations_doubled: 1, registrations_ended: 0 }],
      [two, usedOnly, { registrations_doubled: 0, registrations_ended: 1 }],
    ] as const) {
      expect(await mergeCounts(each.product, kept)).toMatchObject({
        registrations: 1,
        ...removed,
        open_offers: 1,
      });
      await merged(each.product, kept);
      expect(await states(each)).toEqual(["withdrawn", "withdrawn"]);
      expect(codeOf(await review(each))).toEqual([409, "STATE_CONFLICT"]);
      expect(codeOf(await reserve(each))).toEqual([409, "STATE_CONFLICT"]);
    }
  });

  it("goes on when the merge comes between its review and « Réserver », for the product reviewed; its units let go, cancelled", async () => {
    const one = await offered();
    const twin = await counter.variant();
    const shown = (await review(one)).json<Json>();
    await merged(one.product, twin);
    const reservation = made(await reserve(one));
    expect(reservation["product"]).toEqual(shown["product"]);
    expect(await lineOf(one.at, twin)).toMatchObject({ free: 2, reserved: 1 });
    // A case about it names it as its buyer reads it.
    const held = await counter.held(one.awa, idOf(reservation));
    expect((held["subject"] as Json)["title"]).toBe(variantOf(reservation)["title"]);
    const current = await read(`/v1/reservations/${idOf(reservation)}`, one.awa);
    const cancelled = await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, one.awa.access, {
      payload: {},
      headers: { ...keyed(randomUUID()), "if-match": `"${String(current["version"])}"` },
    });
    expect([cancelled.statusCode, cancelled.json<Json>()]).toMatchObject([201, { product: shown["product"] }]);
    expect(await lineOf(one.at, twin)).toMatchObject({ free: 3, reserved: 0 });
  });

  it("is tried again when the merge commits while its reservation waits: OFFER_STALE, then reserved (T24)", async () => {
    const one = await offered();
    const twin = await counter.variant();
    const [, late] = await counter.inTurn(
      // The merge takes the two variants, then waits for the shop's registrations: the reservation waits for the merge.
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${one.at.branchId} FOR UPDATE`,
      () => merged(one.product, twin),
      () => reserve(one),
    );
    expect(codeOf(late)).toEqual([409, "OFFER_STALE"]);
    expect(made(await reserve(one))).toMatchObject({ product: { variant: { id: idOf(one.product) } } });
    expect(await lineOf(one.at, twin)).toMatchObject({ reserved: 1 });
  });

  it("refuses the merge while a unit is reserved, so what's reserved is never left on the duplicate (T22)", async () => {
    const one = await offered();
    made(await reserve(one));
    const admin = await operator(kit, "admin");
    const twin = await counter.variant();
    const answer = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: idOf(one.product), target_variant_id: idOf(twin) },
    });
    expect(codeOf(answer)).toEqual([409, "UNITS_COMMITTED"]);
  });

  it("ends where the one kept doesn't answer its request: another family's (T65)", async () => {
    const one = await offered();
    const admin = await operator(kit, "admin");
    const catalog = new Catalog(kit, places, () => admin);
    const other = await catalog.family(counter.screens, `Autre gamme ${word("g")}`, { attributes: [] });
    const twin = await counter.variant({}, idOf(other));
    expect(await mergeCounts(one.product, twin)).toMatchObject({
      registrations_doubled: 0,
      registrations_ended: 0,
      open_offers: 1,
    });
    await merged(one.product, twin);
    expect(await states(one)).toEqual(["withdrawn", "ended"]);
    for (const answer of [await review(one), await reserve(one)])
      expect(codeOf(answer)).toEqual([409, "STATE_CONFLICT"]);
  });

  it("lets its shop send it again, for the one kept, which the buyer then reads and reserves", async () => {
    const one = await offered();
    const twin = await counter.variant();
    await merged(one.product, twin);
    const clerk = await counter.clerk(one.at);
    const lead = await read(`/v1/branches/${one.at.branchId}/leads/${idOf(one.intent)}`, clerk);
    const sent = made(
      await call(kit, "POST", `/v1/branches/${one.at.branchId}/offers/${idOf(one.offer)}/revisions`, clerk.access, {
        payload: {
          intent_revision: 1,
          quantity: 1,
          unit_price_xof: 140_000,
          fees: [],
          valid_until: one.intent["expires_at"],
          warranty_months: 12,
        },
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    expect(lead).toMatchObject({ product: { archived: false } });
    expect(variantOf(sent)["id"]).toBe(idOf(twin));
    const now = { ...one, offer: sent };
    expect(codeOf(await reserve(now, { accepted_total_xof: 140_000 }))).toEqual([422, "INVALID_REQUEST", "variant_id"]);
    const reservation = made(await reserve(now, { variant_id: idOf(twin), accepted_total_xof: 140_000 }));
    expect(variantOf(reservation)["id"]).toBe(idOf(twin));
  });
});

describe("a request that names a product Studio merged since (T64, T65; docs/plans/stage-2-api.md section 5)", () => {
  /** A request naming `product` itself. */
  const naming = (who: Person, product: Json) =>
    counter.published(who, { product: { entry_id: idOf(product), version: 1 }, requirements: [] });

  it("goes on as the one kept's: never called archived, reaching the shops that start selling it, counted before the merge and before an archive", async () => {
    const [product, twin] = [await counter.variant(), await counter.variant()];
    const zone = await counter.area();
    const first = await sellerOf(product, zone.id);
    const awa = await counter.shopper([zone.id]);
    const intent = await naming(awa, product);
    const mine = () => read(`/v1/intents/${idOf(intent)}`, awa);
    expect(await mergeCounts(product, twin)).toMatchObject({ open_requests: 1, open_offers: 0 });
    await merged(product, twin);
    expect(await mine()).toMatchObject({ state: "active", product: { archived: false }, eligible_branches: 1 });
    const second = await sellerOf(twin, zone.id);
    expect(await mine()).toMatchObject({ eligible_branches: 2 });
    for (const at of [first, second]) {
      const leads = await call(kit, "GET", `/v1/branches/${at.branchId}/leads`, at.owner.access);
      expect(items(leads).map((lead) => lead["id"])).toEqual([idOf(intent)]);
    }
    // Studio reads the request with the one kept, since the merge.
    const seen = await archivePreview(twin);
    expect(seen.affected).toMatchObject({ open_requests: 1 });
    made(await seen.apply());
    expect(await mine()).toMatchObject({ product: { archived: true }, eligible_branches: 0 });
  });
});
