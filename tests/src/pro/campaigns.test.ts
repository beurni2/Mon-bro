// A Plan d'offre published and followed by its shop, over the API's routes (publishBranchCampaign, getBranchCampaign,
// listBranchCampaigns; M13, M14, M18; spec §10, §18, §30; T1, T3, T7, T9, T20, T22 to T24, T31, T32, T54, T55, T64, T65,
// T71, T72; A09, CAT-08; docs/plans/stage-6-publish.md). Who reads and publishes in each state is
// ../privacy/matrix.ts's; what a term may be, ./campaign-drafts.test.ts's. Races on real connections.
import { randomUUID } from "node:crypto";
import { lockSwitches } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { word } from "../catalog/published.ts";
import { Counter, idOf, keyed, made, refusalOf, type Seller } from "../counter/counter.ts";
import { call, operator, Places, uid } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { plantedWithUnits } from "./campaign-rows.ts";
import { DAY_MS, HOUR_MS } from "./daily-prices.ts";
import { answered, FAN, Planning, said, SIMULATED } from "./planning.ts";
import { addLater, checkApproved, patchBranch, verify } from "./shops.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const now = (ms = 0) => planning.now(ms);
/** Two prices, for a plan of a few places. */
const FEW = [
  { from: 1, unit_xof: 15_000 },
  { from: 2, unit_xof: 13_000 },
];

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const read = planning.read.bind(planning);
const publish = planning.publish.bind(planning);
const published = planning.published.bind(planning);
const page = planning.page.bind(planning);
const line = planning.list.bind(planning);
const units = planning.units.bind(planning);
const plansOf = async (at: Seller): Promise<number> =>
  (await kit.sql`SELECT 1 FROM app.campaign WHERE branch_id = ${at.branchId}`).length;
/** The owner takes back what `personId` may do at the shop (M20). */
const leaves = async (at: Seller, personId: string): Promise<void> => {
  const [grant] = await kit.sql<{ id: string }[]>`
    SELECT id FROM app.staff_grant WHERE user_id = ${personId} AND branch_id = ${at.branchId}`;
  const answer = await call(kit, "POST", `/v1/staff-grants/${grant?.id ?? ""}/revocation`, at.owner.access);
  if (answer.statusCode >= 300) throw new Error(`campaigns: the revocation answered ${answer.body}`);
};
/** Mon Bro takes the photo down, with none in its place (T71). */
const takenDown = async (photo: string, by: string): Promise<number> => {
  const done = await kit.sql`
    UPDATE app.catalog_image
    SET decision = 'revoked', reason = 'Droits retirés', decided_by = ${by}, decided_at = ${now()},
        version = version + 1, updated_at = ${now()}
    WHERE id = ${photo}`;
  return done.count;
};

describe("publishing a plan (publishBranchCampaign; M13)", () => {
  it("writes the terms the shop read, sets a piece aside for each place, and answers its page (A09, T72)", async () => {
    const at = await planning.ready();
    const will = (await planning.previewed(at))["will_say"] as Json;
    const asked = await read(at);
    const key = randomUUID();
    const answer = await publish(at, asked, key);
    const plan = made(answer);
    const { variant } = plan["product"] as Json;
    expect(plan).toEqual({
      id: expect.stringMatching(/^pl_[\w-]{22}$/u) as string,
      state: "open",
      simulated: true,
      currency: "XOF",
      product: { variant, catalog_version: 1, condition: "new" },
      ...{ confirmed: 0, being_paid: 0, free: 30, places: 30, max_each: 1, minimum: 10 },
      // From its ten buyers: it brings nothing with fewer (ADR-085).
      ...{ provisional_xof: 13_000, maximum_xof: 13_000, warranty_months: 12 },
      ...{ registration_id: at.sells, opens_at: now(), closes_at: "2026-12-05T18:00:00.000Z" },
      tiers: [
        { from: 10, to: 19, unit_xof: 13_000, current: true },
        { from: 20, to: 29, unit_xof: 12_000, current: false },
        { from: 30, to: 30, unit_xof: 10_000, current: false },
      ],
      upfront: { kind: "deposit", amount_xof: 3_000, fees_xof: 0, total_xof: 3_000 },
      cancel_before: plan["cancel_before"],
      pickup: plan["pickup"],
      next: { missing: 20, unit_xof: 12_000 },
      result_expected_at: "2026-12-05T18:10:00.000Z",
      stops: [],
      if_cancelled: { buyers: 0, pieces: 0, back_xof: 0 },
      server_time: now(),
    });
    // The dates and the place are the check's own words.
    expect([plan["cancel_before"], plan["pickup"]]).toEqual([will["cancel_before"], will["pickup"]]);
    expect(variant).toMatchObject({ id: idOf(planning.fan), image: { kind: "representative" } });
    expect(await units(at)).toEqual([38, 8, 30]);
    const [move] = await kit.sql`
      SELECT reason, pooled_delta, recorder_id, idempotency_key FROM app.stock_move WHERE campaign_id = ${idOf(plan)}`;
    expect(move).toEqual({ reason: "pool", pooled_delta: 30, recorder_id: at.owner.id, idempotency_key: key });
    // The shop's stock history says a plan did it, and names nobody (M11).
    const history = await call(
      kit,
      "GET",
      `/v1/branches/${at.branchId}/stock-movements?variant_id=${idOf(planning.fan)}`,
      at.owner.access,
    );
    const [last] = answered(history)["items"] as Json[];
    expect([last?.["reason"], last?.["recorded_by"]]).toEqual(["pool", { source: "campaign" }]);
    expect([
      ...(await kit.sql`SELECT event_type, aggregate_type, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(plan)}`),
    ]).toEqual([{ event_type: "campaign.published", aggregate_type: "campaign", payload: { branch_id: at.branchId } }]);

    // Asked again under its key, it's the same plan (T54); with another body, refused; and nothing moved twice.
    const again = await publish(at, asked, key);
    expect([again.statusCode, again.json<Json>()]).toEqual([201, plan]);
    expect(said(await publish(at, { ...asked, terms_hash: "0".repeat(64) }, key))).toEqual([
      409,
      "IDEMPOTENCY_MISMATCH",
    ]);
    expect(said(await publish(at, asked, null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    // Under another key it's a second plan of the same product (FQ175), even with fewer pieces left than it asks for.
    expect(said(await publish(at, asked))).toEqual([409, "PREVIEW_STALE"]);
    expect([await plansOf(at), await units(at)]).toEqual([1, [38, 8, 30]]);
    expect(answered(await page(at, idOf(plan)))).toEqual({ ...plan, server_time: now() });
  });

  it("waits for the instant the shop chose to open it (T1, T3)", async () => {
    const at = await planning.ready();
    const later = await published(at, { opens_at: "2026-12-03T08:00:00Z" });
    expect(later).toMatchObject({ state: "scheduled", opens_at: "2026-12-03T08:00:00.000Z", free: 30, stops: [] });
  });

  it("asks the whole of the highest price at once, when the shop chose it (T32)", async () => {
    const at = await planning.ready();
    const plan = await published(at, { upfront: "full", deposit_xof: undefined });
    expect(plan["upfront"]).toEqual({ kind: "full", amount_xof: 13_000, fees_xof: 0, total_xof: 13_000 });
    const [kept] = await kit.sql`SELECT upfront, upfront_xof::int4 FROM app.campaign WHERE id = ${idOf(plan)}`;
    expect(kept).toEqual({ upfront: "full", upfront_xof: 13_000 });
  });

  it("answers a manager's own press again, but not once they've left the shop (T6, T54)", async () => {
    const at = await planning.ready();
    const [manager, asked, key] = [await counter.manager(at), await read(at), randomUUID()];
    const plan = made(await publish(at, asked, key, manager));
    expect(made(await publish(at, asked, key, manager))).toEqual(plan);
    await leaves(at, manager.id);
    expect(said(await publish(at, asked, key, manager))).toEqual([404, "NOT_FOUND"]);
    expect(await plansOf(at)).toBe(1);
  });

  it("refuses a shop that lacks something, whatever it read before (T42, FQ129, FQ143)", async () => {
    const at = await planning.ready();
    const asked = await read(at);
    await counter.switched("offer_plans", "branch", at.branchId, false);
    expect(said(await publish(at, asked))).toEqual([409, "STATE_CONFLICT"]);
    await counter.switched("offer_plans", "branch", at.branchId, true);
    await kit.sql`
      UPDATE app.payout_account SET replaced_at = settled_at, version = version + 1 WHERE merchant_id = ${at.merchantId}`;
    expect(said(await publish(at, asked))).toEqual([409, "STATE_CONFLICT"]);
    await planning.account(at.merchantId);
    await verify(kit, at.merchantId, "restricted", ["offer_plans"]);
    expect(said(await publish(at, asked))).toEqual([409, "STATE_CONFLICT"]);
    await verify(kit, at.merchantId, "approved", ["offer_plans"]);
    expect([await plansOf(at), await units(at)]).toEqual([0, [38, 38, 0]]);
    expect((await publish(at, asked)).statusCode).toBe(201);
  });

  it("waits for Mon Bro's check of an address added later, though the shop lacks nothing (FQ146)", async () => {
    const at = await planning.ready();
    const there = await planning.supplied({ ...at, branchId: await addLater(kit, at, planning.zone, "Dapoya") });
    const asked = await read(there);
    expect(said(await publish(there, asked))).toEqual([409, "STATE_CONFLICT"]);
    expect(await plansOf(there)).toBe(0);
    await checkApproved(kit, there.branchId);
    expect((await publish(there, asked)).statusCode).toBe(201);
  });

  it("refuses more places than free pieces, and says how many there are (A09)", async () => {
    const at = await planning.ready(30);
    const asked = await read(at);
    await planning.move(at, planning.fan, { reason: "shelf_sale", quantity: 1 });
    expect(said(await publish(at, asked))).toEqual([409, "STOCK_CONFLICT", 29]);
    expect([await plansOf(at), await units(at)]).toEqual([0, [29, 29, 0]]);
    // What the shop may not do comes before what it hasn't got.
    await verify(kit, at.merchantId, "restricted", ["offer_plans"]);
    expect(said(await publish(at, asked))).toEqual([409, "STATE_CONFLICT"]);
  });

  it("refuses what the shop hasn't read as it is now: the terms, the product, the place (T64, T72)", async () => {
    const own = await planning.photographed();
    const at = await planning.ready(38, own);
    const asked = await read(at);
    const stale = [409, "PREVIEW_STALE"];
    // Terms of its own under the hash of others; then terms with a problem, which have no hash.
    expect(said(await publish(at, { ...asked, terms: { ...FAN, warranty_months: 6 } }))).toEqual(stale);
    expect(said(await publish(at, { ...asked, terms: { ...FAN, minimum: 31 } }))).toEqual(stale);
    await planning.republish(idOf(own), (await operator(kit, "admin")).id);
    expect(said(await publish(at, asked))).toEqual(stale);
    const second = await read(at);
    await kit.sql`UPDATE app.branch SET address = 'Rue 14', version = version + 1 WHERE id = ${at.branchId}`;
    expect(said(await publish(at, second))).toEqual(stale);
    const third = await read(at);
    await planning.daily.change(at, idOf(own), "pause");
    expect(said(await publish(at, third))).toEqual(stale);
    await planning.daily.change(at, idOf(own), "resume");
    expect(await plansOf(at)).toBe(0);
    expect((await publish(at, third)).statusCode).toBe(201);
  });

  it("refuses a first price above the shop's own, lowered since it read its draft (FQ175; T2, T31)", async () => {
    const own = await planning.photographed();
    await planning.daily.follow(idOf(own));
    await counter.switched("daily_prices", "locality", counter.cityId(), true);
    const at = await planning.ready(38, own);
    await planning.daily.confirm(at, idOf(own), 13_000);
    const asked = await read(at);
    await planning.daily.confirm(at, idOf(own), 12_900);
    expect(said(await publish(at, asked))).toEqual([409, "PREVIEW_STALE"]);
    expect([await plansOf(at), await units(at, own)]).toEqual([0, [38, 38, 0]]);
    await planning.daily.confirm(at, idOf(own), 13_000);
    expect((await publish(at, asked)).statusCode).toBe(201);
  });

  it("refuses a product that isn't this branch's, and dates that don't exist, before anything else", async () => {
    const [at, rival] = [await planning.ready(), await planning.ready()];
    const asked = await read(at);
    for (const registration of [rival.sells, uid("bpr")])
      expect(said(await publish(at, { ...asked, registration_id: registration }))).toEqual([
        422,
        "INVALID_REQUEST",
        "registration_id",
      ]);
    expect(said(await publish(at, { ...asked, terms: { ...FAN, closes_at: "2026-02-30T18:00:00Z" } }))).toEqual([
      422,
      "INVALID_REQUEST",
      "terms.closes_at",
    ]);
  });

  it("publishes nothing in answer to a Plan d'achat this branch can't answer, and its own once the shop says so (T7)", async () => {
    const at = await planning.ready();
    const asked = await read(at);
    expect(said(await publish(at, { ...asked, buying_plan_id: uid("pa") }))).toEqual([
      404,
      "NOT_FOUND",
      "buying_plan_id",
    ]);
    expect([await plansOf(at), await units(at)]).toEqual([0, [38, 38, 0]]);
    expect((await publish(at, asked)).statusCode).toBe(201);
  });
});

describe("two at once, and one that waits (T24)", () => {
  it("publishes one of two plans of the same product, though there are pieces for both (FQ175)", async () => {
    const at = await planning.ready(80);
    const [one, two] = [await read(at), await read(at, { minimum: 9 })];
    const both = await Promise.all([publish(at, one), publish(at, two)]);
    expect(both.map(said).filter(([status]) => status !== 201)).toEqual([[409, "PREVIEW_STALE"]]);
    expect([await plansOf(at), await units(at)]).toEqual([1, [80, 50, 30]]);
  });

  it("gives the last piece to a buyer or to a plan, never to both (T23)", async () => {
    const own = await planning.photographed();
    const ready = await planning.ready(2, own);
    const at = { ...ready, registration: { id: ready.sells } };
    await kit.sql`
      UPDATE app.branch_product SET availability = 'available', version = version + 1 WHERE id = ${ready.sells}`;
    const awa = await counter.shopper([planning.zone]);
    const offer = await counter.offered(await counter.published(awa), at);
    const change = { places: 2, minimum: 1, tiers: FEW };
    const asked = await read(at, change);
    const [reserved, plan] = await Promise.all([counter.reserving(awa, offer), publish(at, asked)]);
    const won = [reserved, plan].filter((answer) => answer.statusCode === 201);
    expect(won).toHaveLength(1);
    expect(await units(at, own)).toEqual(plan.statusCode === 201 ? [2, 0, 2] : [2, 1, 0]);
    if (plan.statusCode !== 201) expect(said(plan)).toEqual([409, "STOCK_CONFLICT", 1]);
    else expect(said(reserved).slice(0, 2)).toEqual([409, "STOCK_CONFLICT"]);
  });

  it("makes one plan of two presses under one key", async () => {
    const at = await planning.ready(60);
    const [asked, key] = [await read(at), randomUUID()];
    const both = await Promise.all([publish(at, asked, key), publish(at, asked, key)]);
    expect(both.map((answer) => answer.statusCode)).toEqual([201, 201]);
    expect(both[0].json<Json>()).toEqual(both[1].json<Json>());
    expect([await plansOf(at), await units(at)]).toEqual([1, [60, 30, 30]]);
  });

  it("sees what changed while it waited: a shop suspended, or its product joined to another (T64)", async () => {
    const at = await planning.ready();
    const asked = await read(at);
    const verification = (tx: Parameters<Parameters<typeof counter.inTurn>[0]>[0]) =>
      tx`SELECT 1 FROM app.verification WHERE merchant_id = ${at.merchantId} FOR UPDATE`;
    const [, waited] = await counter.inTurn(
      verification,
      () => verify(kit, at.merchantId, "restricted", ["offer_plans"]),
      () => publish(at, asked),
    );
    expect(said(waited)).toEqual([409, "STATE_CONFLICT"]);

    const own = await planning.photographed();
    const there = await planning.ready(38, own);
    const about = await read(there);
    const merge = await planning.daily.merging(idOf(own), idOf(planning.fan));
    const [, late] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.variant WHERE id = ${idOf(own)} FOR UPDATE`,
      merge,
      () => publish(there, about),
    );
    expect(said(late)).toEqual([409, "PREVIEW_STALE"]);

    // A shop that sold both: its registration of the one joined ends where it is, and its units are on the other's line.
    const twin = await planning.photographed();
    const both = await planning.ready(38, twin);
    await planning.daily.register(both, [idOf(planning.fan)]);
    const read2 = await read(both);
    await planning.daily.merged(idOf(twin), idOf(planning.fan));
    expect(said(await publish(both, read2))).toEqual([409, "PREVIEW_STALE"]);
    expect([await plansOf(at), await plansOf(there), await plansOf(both)]).toEqual([0, 0, 0]);
  });

  /** The row, or the switches, each change below takes, so the publication comes right behind it. */
  const row = (table: string, id: string) => (tx: TransactionSql) =>
    tx`SELECT 1 FROM app.${tx(table)} WHERE id = ${id} FOR UPDATE`;
  const STALE = [409, "PREVIEW_STALE"];

  it("sees a plan's switch turned off, and an address that has moved, behind the change itself (T44, T72)", async () => {
    const off = await planning.ready();
    const [asked, admin] = [await read(off), await operator(kit, "admin")];
    const change = { key: "offer_plans", scope: "branch", scope_id: off.branchId, enabled: false };
    const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, { payload: change });
    const [, late] = await counter.inTurn(
      (tx) => lockSwitches(tx, "whole"),
      () =>
        call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
          payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
          headers: keyed(randomUUID()),
        }),
      () => publish(off, asked),
    );
    expect(said(late)).toEqual([409, "STATE_CONFLICT"]);

    const moving = await planning.ready();
    const about = await read(moving);
    const [moved, waited] = await counter.inTurn(
      row("branch", moving.branchId),
      () => patchBranch(kit, moving.owner.access, moving.branchId, { address: "Rue 14" }),
      () => publish(moving, about),
    );
    expect([moved.statusCode, said(waited)]).toEqual([200, STALE]);
    expect([await plansOf(off), await plansOf(moving)]).toEqual([0, 0]);
  });

  it("sees its product paused, archived, or without its photo (T64, T65, T71)", async () => {
    const admin = await operator(kit, "admin");
    const photo = await planning.photo();
    const own = await counter.variant({ image: { source: "library", image_id: photo } });
    const at = await planning.ready(38, own);
    const asked = await read(at);
    const [, paused] = await counter.inTurn(
      row("branch_product", at.sells),
      () => planning.daily.change(at, idOf(own), "pause"),
      () => publish(at, asked),
    );
    expect(said(paused)).toEqual(STALE);
    await planning.daily.change(at, idOf(own), "resume");

    const [down, bare] = await counter.inTurn(
      row("catalog_image", photo),
      () => takenDown(photo, admin.id),
      () => publish(at, asked),
    );
    expect([down, said(bare)]).toEqual([1, STALE]);

    const gone = await planning.photographed();
    const there = await planning.ready(38, gone);
    const about = await read(there);
    const preview = await call(kit, "POST", "/v1/studio/catalog-archive-previews", admin.access, {
      payload: { entry_id: idOf(gone) },
    });
    const [, late] = await counter.inTurn(
      row("variant", idOf(gone)),
      () =>
        call(kit, "POST", "/v1/studio/catalog-archives", admin.access, {
          payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Plus vendu" },
          headers: keyed(randomUUID()),
        }),
      () => publish(there, about),
    );
    expect(said(late)).toEqual(STALE);
    expect([await plansOf(at), await plansOf(there)]).toEqual([0, 0]);
  });

  it("sees who presses leave the shop, and the clock at the end of its wait (T1, T6)", async () => {
    const at = await planning.ready();
    const manager = await counter.manager(at);
    const asked = await read(at);
    const [grant] = await kit.sql<{ id: string }[]>`SELECT id FROM app.staff_grant WHERE user_id = ${manager.id}`;
    const [, left] = await counter.inTurn(
      row("staff_grant", grant?.id ?? ""),
      () => leaves(at, manager.id),
      () => publish(at, asked, randomUUID(), manager),
    );
    expect(said(left)).toEqual([404, "NOT_FOUND"]);

    // It closes as soon as it may, a day from now to the minute; two minutes later that's too soon.
    const soonest = new Date(Math.ceil(Date.parse(now(DAY_MS)) / 60_000) * 60_000).toISOString();
    const about = await read(at, { closes_at: soonest });
    let late: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await row("branch", at.branchId)(tx);
      late = publish(at, about);
      await counter.waitingOn([me?.pid ?? 0], 1);
      kit.clock.advance(2 * 60_000);
    });
    if (late === undefined) throw new Error("campaigns: the publication didn't start");
    expect(said(await late)).toEqual(STALE);
    expect([await plansOf(at), await units(at)]).toEqual([0, [38, 38, 0]]);
  });
});

describe("a published plan (getBranchCampaign; M14)", () => {
  it("keeps the product, the place and the hours it was published with (CAT-08, FQ133)", async () => {
    const own = await planning.photographed();
    const at = await planning.ready(38, own);
    const plan = await published(at);
    const admin = await operator(kit, "admin");
    await planning.republish(idOf(own), admin.id, `Un autre nom ${word("n")}`);
    await kit.sql`UPDATE app.branch SET address = 'Rue 14', hours = ${kit.sql.json([])}, version = version + 1
                  WHERE id = ${at.branchId}`;
    await planning.daily.change(at, idOf(own), "pause");
    // Its shop's address since stands beside the published one, and is to confirm (FQ176).
    const pickup = plan["pickup"] as { place: Json };
    const { landmark } = pickup.place;
    expect(answered(await page(at, idOf(plan)))).toEqual({
      ...plan,
      pickup: { ...pickup, place: { ...pickup.place, moved_to: { address: "Rue 14", landmark } } },
      stops: ["address_changed"],
      server_time: now(),
    });
  });

  it("shows its photo no more once Mon Bro has taken it down (T71)", async () => {
    const admin = await operator(kit, "admin");
    const photo = await planning.photo();
    const at = await planning.ready(38, await counter.variant({ image: { source: "library", image_id: photo } }));
    const plan = await published(at);
    const shown = (view: Json) => ((view["product"] as Json)["variant"] as Json)["image"];
    expect(shown(plan)).toMatchObject({ id: photo });
    expect(await takenDown(photo, admin.id)).toBe(1);
    const after = answered(await page(at, idOf(plan)));
    expect([after["state"], shown(after)]).toEqual(["open", undefined]);
    expect(shown((answered(await line(at))["items"] as Json[])[0] ?? {})).toBeUndefined();
  });

  it("says each reason it takes nobody new, and none once it's over (T44, FQ143)", async () => {
    const at = await planning.ready();
    const plan = await published(at);
    const stops = async () => answered(await page(at, idOf(plan)))["stops"];
    const city = counter.cityId();
    expect(await stops()).toEqual([]);
    for (const [key, scope, id, stop] of [
      ["offer_plans", "branch", at.branchId, "shop_restricted"],
      ["paid_joins", "merchant", at.merchantId, "shop_restricted"],
      ["paid_joins", "locality", city, "not_open"],
      ["offer_plans", "locality", city, "not_open"],
    ] as const) {
      await counter.switched(key, scope, id, false);
      expect(await stops(), `${key} at ${scope}`).toEqual([stop]);
      await counter.switched(key, scope, id, true);
    }
    for (const table of ["zone", "locality"]) {
      const id = table === "zone" ? planning.zone : city;
      await kit.sql`UPDATE app.${kit.sql(table)} SET active = false WHERE id = ${id}`;
      expect(await stops(), table).toEqual(["not_open"]);
      await kit.sql`UPDATE app.${kit.sql(table)} SET active = true WHERE id = ${id}`;
    }
    // A plan at an address Mon Bro hasn't checked, which no publication makes.
    const later = await planning.supplied({ ...at, branchId: await addLater(kit, at, planning.zone, "Tampouy") });
    const [image] = await kit.sql<{ id: string }[]>`SELECT image_id AS id FROM app.campaign WHERE id = ${idOf(plan)}`;
    const unseen = await plantedWithUnits(
      kit.sql,
      {
        branchId: later.branchId,
        variantId: idOf(planning.fan),
        imageId: image?.id ?? "",
        personId: at.owner.id,
        places: 2,
      },
      kit.clock.peek(),
    );
    expect(answered(await page(later, unseen))["stops"]).toEqual(["shop_restricted"]);
    // Ten of the 38 are found missing: the eight free ones, then two of the plan's.
    await planning.move(at, planning.fan, { reason: "discrepancy", quantity: 10, note: "Cartons mouillés" });
    expect(await stops()).toEqual(["units_missing"]);
    await verify(kit, at.merchantId, "restricted", ["offer_plans"]);
    expect(await stops()).toEqual(["units_missing", "shop_restricted"]);
    await verify(kit, at.merchantId, "approved", ["answer_requests"]);
    expect(await stops()).toEqual(["units_missing", "shop_restricted"]);
  });

  it("is its branch's alone: another's, or none, answers as one that isn't there (T7, T9)", async () => {
    const [at, rival] = [await planning.ready(), await planning.ready()];
    const plan = await published(at);
    const finance = await counter.finance(at);
    expect(answered(await page(at, idOf(plan), finance))["id"]).toBe(idOf(plan));
    expect(said(await page(at, idOf(plan), await counter.cashier(at)))).toEqual([403, "FORBIDDEN"]);
    const missing = refusalOf(await page(rival, uid("pl")));
    expect(refusalOf(await page(rival, idOf(plan)))).toBe(missing);
    expect(said(await page(at, idOf(plan), rival.owner))).toEqual([404, "NOT_FOUND"]);
  });
});

describe("the shop's plans (listBranchCampaigns; M14, M18)", () => {
  it("come by their close, then page by page, and those of another branch never (T7)", async () => {
    const at = await planning.ready(100);
    const plans: string[] = [];
    // The third closes at the same instant as the second.
    for (const day of ["2026-12-06", "2026-12-04", "2026-12-04"]) {
      const plan = await published(at, { closes_at: `${day}T18:00:00Z`, pickup_from: "2026-12-08" });
      plans.push(idOf(plan));
    }
    // Between two that close together, their ids decide, byte by byte: `sort` as the database's "C".
    const order = [...plans.slice(1).sort(), plans[0]];
    const idsOf = (body: Json) => (body["items"] as Json[]).map(idOf);
    const whole = answered(await line(at));
    expect([idsOf(whole), whole["next_cursor"], whole["server_time"]]).toEqual([order, undefined, now()]);
    const first = answered(await line(at, "?limit=1"));
    expect(idsOf(first)).toEqual(order.slice(0, 1));
    const cursor = first["next_cursor"] as string;
    const rest = answered(await line(at, `?limit=2&cursor=${cursor}`));
    expect([idsOf(rest), rest["next_cursor"]]).toEqual([order.slice(1), undefined]);
    expect(idsOf(answered(await line(at, "?view=running")))).toEqual(order);
    expect(idsOf(answered(await line(at, "?view=ended")))).toEqual([]);

    const rival = await planning.ready(0);
    expect(idsOf(answered(await line(rival)))).toEqual([]);
    for (const wrong of [cursor, uid("pl"), "%27"])
      expect(said(await line(rival, `?cursor=${wrong}`))).toEqual([422, "INVALID_REQUEST", "cursor"]);
    // A line says no more than its card: never the terms, nor what a cancellation would give back.
    const [card] = whole["items"] as Json[];
    expect(Object.keys(card ?? {}).sort()).toEqual(
      [
        ...["id", "state", "simulated", "currency", "product", "confirmed", "being_paid", "free", "places", "minimum"],
        ...["max_each", "provisional_xof", "maximum_xof", "opens_at", "stops", "closes_at"],
      ].sort(),
    );
  });
});

// Last: it moves the clock on, past the dates the plans above are written for.
describe("a plan as its days pass (T1, T3)", () => {
  it("opens and closes at its instants, and takes nobody once it has closed", async () => {
    const at = await planning.ready(60);
    const opens = Math.ceil(Date.parse(now(HOUR_MS)) / HOUR_MS) * HOUR_MS;
    const closes = opens + 2 * DAY_MS;
    const day = (ahead: number) => new Date(closes + ahead * DAY_MS).toISOString().slice(0, 10);
    const plan = await published(at, {
      opens_at: new Date(opens).toISOString(),
      closes_at: new Date(closes).toISOString(),
      ...{ pickup_from: day(3), pickup_until: day(8) },
    });
    await counter.switched("offer_plans", "branch", at.branchId, false);
    /** The plan as its shop reads it a millisecond before `instant`, then at it; the owner signed in just before. */
    const around = async (instant: number) => {
      const to = (ms: number) => {
        kit.clock.advance(ms - Number(kit.clock.peek().epochMicroseconds / 1000n));
      };
      to(instant - 5 * 60_000);
      const owner = await counter.again(at.owner);
      const seen: Json[] = [];
      for (const ms of [instant - 1, instant]) {
        to(ms);
        seen.push(answered(await page(at, idOf(plan), owner)));
      }
      return { owner, seen };
    };
    expect(plan["state"]).toBe("scheduled");
    expect((await around(opens)).seen).toEqual([
      expect.objectContaining({ state: "scheduled", free: 30, stops: ["shop_restricted"] }),
      expect.objectContaining({ state: "open", free: 30, stops: ["shop_restricted"] }),
    ]);
    const { owner, seen } = await around(closes);
    expect(seen[0]).toMatchObject({ state: "open", free: 30, next: { missing: 20, unit_xof: 12_000 } });
    expect(seen[1]).toMatchObject({ state: "verifying", free: 0, confirmed: 0, provisional_xof: 13_000, stops: [] });
    expect(seen[1]?.["next"]).toBeUndefined();
    const [card] = answered(await line(at, "", owner))["items"] as Json[];
    expect(card).toMatchObject({ id: idOf(plan), state: "verifying", free: 0 });
  });

  /** A shop with three pieces, one of them reserved for a day; what it sells. */
  const oneReserved = async () => {
    const at = await counter.seller(planning.zone, 0);
    await planning.account(at.merchantId);
    const own = await counter.variant({ image: { source: "library", image_id: await planning.photo() } });
    const [registered] = await planning.daily.register(at, [idOf(own)]);
    await kit.sql`
      UPDATE app.branch_product SET availability = 'available', version = version + 1 WHERE id = ${idOf(registered ?? {})}`;
    await planning.move(at, own, { reason: "received", quantity: 3 });
    const sold = { ...at, registration: registered ?? {} };
    await counter.bought(sold, planning.zone);
    // It had no hours when the buyer reserved, so it holds 24 hours; the worker isn't running here.
    await planning.hours(at.branchId);
    return { at: { ...sold, sells: idOf(registered ?? {}) }, own };
  };
  /** A plan of `count` places from now, collected on days the shop opens. */
  const terms = (count: number): Json => {
    const open = (ahead: number) => {
      const day = new Date(Date.parse(now()) + ahead * DAY_MS);
      return new Date(day.getTime() + (day.getUTCDay() === 0 ? DAY_MS : 0)).toISOString().slice(0, 10);
    };
    return {
      ...{ places: count, minimum: 1, tiers: FEW, closes_at: `${open(4)}T18:00:00Z` },
      ...{ pickup_from: open(6), pickup_until: open(12) },
    };
  };

  it("takes the piece of a reservation past its deadline, released or not (T1, A05)", async () => {
    const { at, own } = await oneReserved();
    kit.clock.advance(DAY_MS);
    const plan = await published({ ...at, owner: await counter.again(at.owner) }, terms(3));
    expect([plan["places"], await units(at, own)]).toEqual([3, [3, 0, 3]]);
  });

  it("isn't short of a piece that a reservation past its deadline gives back (spec §9; T1, A05)", async () => {
    const { at, own } = await oneReserved();
    const owner = await counter.again(at.owner);
    const plan = await published({ ...at, owner }, terms(2));
    await planning.move({ ...at, owner }, own, { reason: "discrepancy", quantity: 1, note: "Carton mouillé" });
    const stops = async (who: { access: string }) => answered(await page(at, idOf(plan), who))["stops"];
    expect(await stops(owner)).toEqual(["units_missing"]);
    kit.clock.advance(DAY_MS);
    expect(await stops(await counter.again(at.owner))).toEqual([]);
  });
});
