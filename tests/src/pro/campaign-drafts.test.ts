// A Plan d'offre before it's published, over the API's routes (getBranchCampaignReadiness, previewBranchCampaign, and
// the shop's standing in its own file and Studio's; M13, S03; spec §10.1, §10.2, §18; T6, T7, T9, T20, T31, T42, T44,
// T64, T65, T71; FQ67, FQ129, FQ131 to FQ133, FQ141, FQ143, FQ146; docs/plans/stage-6-api.md section 4). What each term
// may be is ../../../services/api/src/campaign-terms.test.ts's: here, what the server knows beside them.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { word } from "../catalog/published.ts";
import { Counter, idOf, keyed, type Seller, type Who } from "../counter/counter.ts";
import { buyer, call, operator, Places, uid } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { DAY_MS } from "./daily-prices.ts";
import { ahead } from "./joining.ts";
import { answered, FAN, HOURS, Planning, SIMULATED, type Ready } from "./planning.ts";
import { addLater, checkApproved, shop, verify } from "./shops.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const { daily } = planning;
const EVERY = ["settlement_identity", "operational_readiness", "paid_feature"];
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
let zone: string;
let fan: Json;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  ({ zone, fan } = planning);
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const now = (ms = 0) => planning.now(ms);
const account = (merchantId: string) => planning.account(merchantId);
const move = (at: Seller, on: Json, body: Json) => planning.move(at, on, body);
const ready = (units?: number, on?: Json) => planning.ready(units, on);
const previewed = (at: Ready, change?: Json) => planning.previewed(at, change);
const preview = (...asked: Parameters<Planning["preview"]>) => planning.preview(...asked);
const readiness = (branchId: string, who: Who) =>
  call(kit, "GET", `/v1/branches/${branchId}/campaign-readiness`, who?.access);
const refused = (answer: LightMyRequestResponse) => {
  const { code, param } = answer.json<Json>();
  return [answer.statusCode, code, ...(param === undefined ? [] : [param])];
};
/** Mon Bro takes the product out of the catalogue. */
const archived = (entry: Json) => kit.sql`
  UPDATE app.catalog_entry SET archived_at = ${now()}, version = version + 1, updated_at = ${now()}
  WHERE id = ${idOf(entry)}`;
/** What the shop lacks at `branchId`; whether it may publish there always follows from it, and from the address's check. */
const lacks = async (at: { branchId: string; owner: { access: string } }, branchId = at.branchId) => {
  const said = answered(await readiness(branchId, at.owner));
  const checked = said["check_state"] === undefined || said["check_state"] === "approved";
  expect(said["can_publish"]).toBe((said["eligibility"] as Json)["status"] === "eligible" && checked);
  return said["eligibility"];
};

describe("whether a shop may publish (getBranchCampaignReadiness; spec §18)", () => {
  it("names each thing it lacks, and the limits a plan has now", async () => {
    const at = await shop(kit, zone, [counter.screens], { business_name: `Boutique ${word("b")}` });
    expect(await lacks(at)).toEqual({ status: "pending", missing: EVERY.slice(0, 2) });
    await verify(kit, at.merchantId, "approved", ACTIVITIES.slice(0, 2));
    expect(await lacks(at)).toEqual({ status: "pending", missing: EVERY.slice(0, 2) });
    await verify(kit, at.merchantId, "approved", ACTIVITIES);
    expect(await lacks(at)).toEqual({ status: "pending", missing: ["settlement_identity"] });
    await account(at.merchantId);
    expect(answered(await readiness(at.branchId, at.owner))).toEqual({
      can_publish: true,
      eligibility: { status: "eligible", missing: [] },
      limits: {
        places_min: 2,
        places_max: 1_000,
        max_each: 50,
        tiers_min: 2,
        tiers_max: 4,
        opens_within_days: 14,
        runs_days_min: 1,
        runs_days_max: 14,
        pickup_within_days: 7,
        pickup_days_min: 3,
        pickup_days_max: 14,
        pickup_days_usual: 7,
      },
      server_time: now(),
    });
  });

  it("counts an account only while its partner has checked it, in the verified name, for this partner (FQ129)", async () => {
    const at = await counter.seller(zone, 0);
    const lacking = { status: "pending", missing: ["settlement_identity"] };
    const id = await account(at.merchantId);
    expect(await lacks(at)).toMatchObject({ status: "eligible" });
    await kit.sql`
      INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
      VALUES (${uid("vnm")}, ${at.merchantId}, 'shop', 'Un autre nom', '2026-12-02T08:40:00Z')`;
    expect(await lacks(at)).toEqual(lacking);
    await kit.sql`UPDATE app.payout_account SET replaced_at = settled_at, version = version + 1 WHERE id = ${id}`;
    expect(await lacks(at)).toEqual(lacking);
  });

  it("waits for Studio's check of an address added later (FQ146), whatever the shop's first one has", async () => {
    const at = await ready(0);
    const later = await addLater(kit, at, zone, "Un deuxième comptoir");
    const there = async (branchId: string) => {
      const { can_publish, eligibility, check_state } = answered(await readiness(branchId, at.owner));
      return [can_publish, eligibility, check_state];
    };
    const eligible = { status: "eligible", missing: [] };
    // The shop lacks nothing: it's the address's check that's said, and an address judged with the file has none.
    expect(await there(at.branchId)).toEqual([true, eligible, undefined]);
    expect(await there(later)).toEqual([false, eligible, "to_send"]);
    await checkApproved(kit, later);
    expect(await there(later)).toEqual([true, eligible, "approved"]);
  });

  it("follows the switch « Plans d’offre » at each of its places, and a zone that closed", async () => {
    const at = await ready(0);
    const closed = { status: "pending", missing: ["paid_feature"] };
    for (const [scope, id] of [
      ["branch", at.branchId],
      ["merchant", at.merchantId],
    ] as const) {
      await counter.switched("offer_plans", scope, id, false);
      expect(await lacks(at), scope).toEqual(closed);
      await counter.switched("offer_plans", scope, id, true);
      expect(await lacks(at), scope).toMatchObject({ status: "eligible" });
    }
    const elsewhere = (await counter.area()).id;
    const there = await counter.seller(elsewhere, 0);
    await account(there.merchantId);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${elsewhere}`;
    expect(await lacks(there)).toEqual(closed);
  });

  it("is suspended, whatever it has, once Studio restricts the shop or switches everything off (FQ143, A14)", async () => {
    const restricted = await ready(0);
    await verify(kit, restricted.merchantId, "restricted", ["offer_plans"]);
    expect(await lacks(restricted)).toEqual({ status: "suspended", missing: ["operational_readiness"] });
    const off = await ready(0);
    for (const key of ["requests", "daily_prices", "buying_plans", "offer_plans"])
      await counter.switched(key, "branch", off.branchId, false);
    expect(await lacks(off)).toEqual({ status: "pending", missing: ["paid_feature"] });
    await counter.switched("paid_joins", "branch", off.branchId, false);
    expect(await lacks(off)).toEqual({ status: "suspended", missing: ["paid_feature"] });
  });

  it("says the same in the shop's own file and in Studio's, for any of its addresses", async () => {
    const at = await ready(0);
    await addLater(kit, at, zone, "Un comptoir pas encore vu");
    const support = await operator(kit, "support");
    const told = async () => {
      const file = answered(await call(kit, "GET", `/v1/merchants/${at.merchantId}`, at.owner.access));
      const id = (file["verification"] as Json)["id"] as string;
      const dossier = answered(await call(kit, "GET", `/v1/studio/verifications/${id}`, support.access));
      const page = answered(await call(kit, "GET", `/v1/studio/shops/${at.merchantId}`, support.access));
      return [file, dossier, page["verification"] as Json].map((read) => read["campaign_eligibility"]);
    };
    const eligible = { status: "eligible", missing: [] };
    expect(await told()).toEqual([eligible, eligible, eligible]);
    // The address that waits for its check is open, the checked one closed: none can publish.
    await counter.switched("offer_plans", "branch", at.branchId, false);
    const closed = { status: "pending", missing: ["paid_feature"] };
    expect(await told()).toEqual([closed, closed, closed]);
    // Everything off at the checked one, the only one that could.
    for (const key of ["requests", "daily_prices", "buying_plans", "paid_joins"])
      await counter.switched(key, "branch", at.branchId, false);
    const suspended = { status: "suspended", missing: ["paid_feature"] };
    expect(await told()).toEqual([suspended, suspended, suspended]);
  });
});

describe("who may (T7, T20)", () => {
  it("the owner and a manager there; its other staff are refused, and nobody else learns there's a branch", async () => {
    const at = await ready();
    const unknown = uid("br");
    const [manager, cashier, clerk, finance] = [
      await counter.manager(at),
      await counter.cashier(at),
      await counter.clerk(at),
      await counter.finance(at),
    ];
    const both = async (branchId: string, who: Who) => [
      await readiness(branchId, who),
      await preview(branchId, who, at.sells, FAN),
    ];
    for (const answer of await both(at.branchId, manager)) expect(answer.statusCode).toBe(200);
    for (const who of [cashier, clerk, finance])
      for (const answer of await both(at.branchId, who)) expect(refused(answer)).toEqual([403, "FORBIDDEN"]);
    const rival = await counter.seller(zone, 0);
    for (const who of [await buyer(kit), rival.owner]) {
      const [here, nowhere] = [await both(at.branchId, who), await both(unknown, who)];
      for (const answer of [...here, ...nowhere]) expect(refused(answer)).toEqual([404, "NOT_FOUND"]);
    }
    for (const answer of await both(at.branchId, undefined)) expect(refused(answer)).toEqual([401, "UNAUTHENTICATED"]);
  });
});

describe("a draft checked (previewBranchCampaign; M13)", () => {
  it("says what a buyer will read, what each piece brings, and keeps nothing", async () => {
    const at = await ready();
    const kept = () => kit.sql`
      SELECT (SELECT count(*)::int FROM app.outbox_event) AS events, (SELECT count(*)::int FROM app.audit_event) AS audits,
             (SELECT count(*)::int FROM app.idempotency_record) AS receipts, s.free, s.version
      FROM app.branch_stock s WHERE s.branch_id = ${at.branchId} AND s.variant_id = ${idOf(fan)}`;
    const before = await kept();
    const said = await previewed(at);
    expect([...(await kept())]).toEqual([...before]);
    // From its ten buyers: it brings nothing with fewer, so its first price starts there (ADR-085).
    const [first, ...others] = FAN["tiers"] as { from: number; unit_xof: number }[];
    const steps = [{ ...first, from: 10 }, ...others] as { from: number; unit_xof: number }[];
    expect(said).toEqual({
      product: {
        variant: said["product"] && (said["product"] as Json)["variant"],
        catalog_version: 1,
        condition: "new",
      },
      simulated: true,
      currency: "XOF",
      free_units: 38,
      problems: [],
      deposit: { least_xof: 2_000, most_xof: 3_000, step_xof: 500 },
      yields: steps.map((step) => ({ ...step, online_xof: 3_000, counter_xof: step.unit_xof - 3_000 })),
      will_say: {
        places: 30,
        max_each: 1,
        minimum: 10,
        warranty_months: 12,
        tiers: steps.map((step, i) => ({ ...step, to: [19, 29, 30][i], current: i === 0 })),
        upfront: { kind: "deposit", amount_xof: 3_000, fees_xof: 0, total_xof: 3_000 },
        closes_at: "2026-12-05T18:00:00.000Z",
        cancel_before: "2026-12-05T18:00:00.000Z",
        pickup: {
          place: { address: "Avenue Kwame Nkrumah, porte 12", landmark: "Face à la pharmacie", hours: HOURS },
          from: "2026-12-07T08:00:00.000Z",
          until: "2026-12-12T18:00:00.000Z",
        },
      },
      terms_hash: expect.stringMatching(/^[0-9a-f]{64}$/u) as string,
      server_time: now(),
    });
    expect((said["product"] as Json)["variant"]).toMatchObject({ id: idOf(fan), image: { kind: "representative" } });
  });

  it("names what was read: the hash moves with each word of it, and with nothing else", async () => {
    const at = await ready();
    const hash = async (change: Json = {}) => (await previewed(at, change))["terms_hash"];
    const first = await hash();
    expect(await hash({ cancel_before: FAN["closes_at"] })).toBe(first);
    await move(at, fan, { reason: "received", quantity: 5 });
    expect(await hash()).toBe(first);
    const tiers = FAN["tiers"] as Json[];
    const others = [];
    for (const change of [
      { places: 31 },
      { max_each: 3 },
      { minimum: 11 },
      { warranty_months: 0 },
      { tiers: tiers.slice(0, 2).concat({ from: 29, unit_xof: 10_000 }) },
      { tiers: tiers.slice(0, 2).concat({ from: 30, unit_xof: 10_500 }) },
      { deposit_xof: 2_500 },
      { opens_at: "2026-12-03T08:00:00Z" },
      { closes_at: "2026-12-05T17:00:00Z" },
      { cancel_before: "2026-12-04T18:00:00Z" },
      { pickup_from: "2026-12-08" },
      { pickup_until: "2026-12-14" },
    ])
      others.push(await hash(change));
    // The same draft, once the place has changed: its address, its landmark, then its lunch break alone.
    const lunch = HOURS.map((period) => (period.closes === "12:00" ? { ...period, closes: "12:30" } : period));
    for (const change of [
      kit.sql`address = 'Avenue Kwame Nkrumah, porte 14'`,
      kit.sql`landmark = 'Près du marché'`,
      kit.sql`hours = ${kit.sql.json(lunch)}`,
    ]) {
      await kit.sql`UPDATE app.branch SET ${change}, version = version + 1 WHERE id = ${at.branchId}`;
      others.push(await hash());
    }
    expect(others.every((other) => typeof other === "string")).toBe(true);
    expect(new Set([first, ...others]).size).toBe(others.length + 1);
  });

  it("takes a starting price from an app that still asks for one, and leaves it out (ADR-107)", async () => {
    const at = await ready();
    const plain = await previewed(at);
    // Even one that was refused: its app reads the plan as buyers will, with the hash of the terms alone.
    for (const starting_xof of [13_000, 15_000, 150_000])
      expect(await previewed(at, { starting_xof })).toEqual({ ...plain, server_time: expect.any(String) as string });
  });

  it("moves with the product's photo and its version, which the shop didn't read", async () => {
    const [photo, admin] = [await planning.photo(), await operator(kit, "admin")];
    const own = await counter.variant({ image: { source: "library", image_id: photo } });
    const at = await ready(38, own);
    const hashes = [(await previewed(at))["terms_hash"]];
    await planning.republish(idOf(own), admin.id);
    const second = await previewed(at);
    expect(second["product"]).toMatchObject({ catalog_version: 2 });
    hashes.push(second["terms_hash"]);
    // Mon Bro takes the photo down for another: the same version shows the other.
    await kit.sql`
      UPDATE app.catalog_image
      SET decision = 'revoked', reason = 'Droits retirés', replacement_id = ${await planning.photo()},
          decided_by = ${admin.id}, decided_at = ${now()}, version = version + 1, updated_at = ${now()}
      WHERE id = ${photo}`;
    hashes.push((await previewed(at))["terms_hash"]);
    expect(hashes.every((hash) => typeof hash === "string")).toBe(true);
    expect(new Set(hashes).size).toBe(3);
  });

  it("asks for no more pieces than the branch has free (A09)", async () => {
    const at = await ready(29);
    expect(await previewed(at)).toMatchObject({
      free_units: 29,
      problems: [{ field: "places", problem: "not_enough_stock", most: 29 }],
    });
    const none = await ready(0);
    const said = await previewed(none);
    expect(said).toMatchObject({
      free_units: 0,
      problems: [{ field: "places", problem: "not_enough_stock", most: 0 }],
    });
    expect(said).not.toHaveProperty("will_say");
    expect(said).not.toHaveProperty("terms_hash");
    // What each piece would bring is said all the same: only its prices, its minimum and its payment decide it.
    expect(said["yields"]).toHaveLength(3);
  });

  it("counts a used piece apart from the new ones of the same product (T22)", async () => {
    const both = await counter.variant({
      image: { source: "library", image_id: await planning.photo() },
      conditions: ["new", "used"],
    });
    const at = await ready(38, both);
    const [used] = await daily.register(at, [idOf(both)], "used");
    const second = { ...at, sells: idOf(used ?? {}) };
    await move(at, both, { condition: "used", reason: "received", quantity: 4 });
    expect(await previewed(second)).toMatchObject({ product: { condition: "used" }, free_units: 4 });
    expect(await previewed(at)).toMatchObject({ product: { condition: "new" }, free_units: 38 });
  });

  it("says a product the branch doesn't sell now, and one without an approved photo (FQ67)", async () => {
    const photo = { image: { source: "library", image_id: await planning.photo() } };
    const own = await counter.variant(photo);
    const at = await ready(38, own);
    const problems = async (on = at) => (await previewed(on))["problems"];
    const not = (problem: string) => [{ field: "product", problem }];
    expect(await problems()).toEqual([]);
    await daily.change(at, idOf(own), "pause");
    expect(await problems()).toEqual(not("not_sold"));
    await daily.change(at, idOf(own), "resume");
    expect(await problems()).toEqual([]);
    await kit.sql`
      UPDATE app.branch_product SET availability = 'unavailable', version = version + 1 WHERE id = ${at.sells}`;
    expect(await problems()).toEqual(not("not_sold"));
    await kit.sql`
      UPDATE app.branch_product SET availability = 'available', version = version + 1 WHERE id = ${at.sells}`;
    expect(await problems()).toEqual([]);
    const bare = await counter.variant();
    expect(await problems(await ready(38, bare))).toEqual(not("no_photo"));
    await daily.change(at, idOf(own), "remove");
    expect(await problems()).toEqual(not("not_sold"));
    const gone = await counter.variant(photo);
    const other = await ready(38, gone);
    expect(await problems(other)).toEqual([]);
    await archived(gone);
    expect(await problems(other)).toEqual(not("not_sold"));
    // What nobody can sell now is said before its missing photo.
    const plain = await counter.variant();
    const last = await ready(38, plain);
    await archived(plain);
    expect(await problems(last)).toEqual(not("not_sold"));
  });

  it("sells only in a condition the catalogue still allows, and not a product joined to another (T64, T65)", async () => {
    const both = await counter.variant({
      image: { source: "library", image_id: await planning.photo() },
      conditions: ["new", "used"],
    });
    const at = await ready(38, both);
    const [used] = await daily.register(at, [idOf(both)], "used");
    const second = { ...at, sells: idOf(used ?? {}) };
    await move(at, both, { condition: "used", reason: "received", quantity: 38 });
    const problems = async (on: Ready) => (await previewed(on))["problems"];
    const not = [{ field: "product", problem: "not_sold" }];
    expect([await problems(at), await problems(second)]).toEqual([[], []]);
    await daily.nextVersion(idOf(both), { conditions: ["new"] });
    expect([await problems(at), await problems(second)]).toEqual([[], not]);

    // Joined to the product Mon Bro kept, the registration and its pieces are that one's.
    const twin = await planning.photographed();
    const there = await ready(38, twin);
    await (
      await daily.merging(idOf(twin), idOf(fan))
    )();
    expect(await previewed(there)).toMatchObject({
      product: { variant: { id: idOf(fan) } },
      free_units: 38,
      problems: [],
    });
  });

  it("says every problem of an empty draft, and each bound as an instant or a number", async () => {
    const at = await ready();
    const empty = answered(await preview(at.branchId, at.owner, at.sells, {}));
    expect((empty["problems"] as Json[]).map((found) => found["field"])).toEqual([
      "places",
      "warranty_months",
      "tiers",
      "upfront",
      "closes_at",
      "pickup_from",
      "pickup_until",
    ]);
    expect(empty).toMatchObject({ yields: [] });
    const said = await previewed(at, { places: 1, closes_at: "2026-12-02T18:00:00Z", pickup_from: "2026-12-02" });
    // A day from now, up to the next whole minute.
    const earliest = new Date(Math.ceil(Date.parse(now(DAY_MS)) / 60_000) * 60_000).toISOString();
    expect(said["problems"]).toEqual([
      { field: "places", problem: "too_low", least: 2 },
      { field: "minimum", problem: "too_high", most: 1 },
      ...[2, 3].map((row) => ({ field: "tiers", row, problem: "too_high", most: 2 })),
      { field: "closes_at", problem: "too_early", earliest },
      { field: "pickup_from", problem: "too_early", earliest: "2026-12-04T00:00:00.000Z" },
    ]);
  });

  it("refuses a product of another branch or of none, a date that doesn't exist, and two ways to pay (T32)", async () => {
    const [at, rival] = [await ready(), await ready()];
    for (const registration of [rival.sells, uid("bpr")])
      expect(refused(await preview(at.branchId, at.owner, registration, FAN))).toEqual([
        422,
        "INVALID_REQUEST",
        "registration_id",
      ]);
    for (const [change, param] of [
      [{ closes_at: "2026-02-30T18:00:00Z" }, "terms.closes_at"],
      [{ pickup_until: "2026-11-31" }, "terms.pickup_until"],
      [{ upfront: "full" }, "terms.deposit_xof"],
    ] as const)
      expect(refused(await preview(at.branchId, at.owner, at.sells, { ...FAN, ...change }))).toEqual([
        422,
        "INVALID_REQUEST",
        param,
      ]);
  });
});

// Last: it moves the clock a day on, past the dates the drafts above are written for.
describe("what the same address says of the product elsewhere (FQ175)", () => {
  it("says a plan of that address already sells the product, until it closes or is cancelled (FQ175)", async () => {
    const both = await counter.variant({
      image: { source: "library", image_id: await planning.photo() },
      conditions: ["new", "used"],
    });
    let at = await ready(90, both);
    const problems = async (on = at) => (await previewed(on, ahead(planning, 3)))["problems"];
    const planned = [{ field: "product", problem: "already_planned" }];
    const first = await planning.published(at, { ...ahead(planning, 3), opens_at: now(DAY_MS) });
    // Before it opens too: its pieces are set aside, and its shop has said its prices.
    expect(await problems()).toEqual(planned);
    // Another address, another condition and another product each have their own.
    expect(await problems(await ready(38, both))).toEqual([]);
    const [used] = await daily.register(at, [idOf(both)], "used");
    await move(at, both, { condition: "used", reason: "received", quantity: 38 });
    expect(await problems({ ...at, sells: idOf(used ?? {}) })).toEqual([]);
    const cancelled = await call(
      kit,
      "POST",
      `/v1/branches/${at.branchId}/campaigns/${idOf(first)}/cancellation`,
      at.owner.access,
      { headers: keyed(randomUUID()) },
    );
    expect(cancelled.statusCode, cancelled.body).toBe(201);
    expect(await problems()).toEqual([]);
    await planning.published(at, ahead(planning, 2));
    expect(await problems()).toEqual(planned);
    // At its close, decided or not: its result changes nothing to what the shop may sell next (T3).
    kit.clock.advance(3 * DAY_MS);
    at = { ...at, owner: await counter.again(at.owner) };
    expect(await problems()).toEqual([]);
  });

  it("takes no first price above the shop's own price of the day, while that price counts (FQ175; T2)", async () => {
    const own = await planning.photographed();
    await daily.follow(idOf(own));
    await counter.switched("daily_prices", "locality", counter.cityId(), true);
    let at = await ready(38, own);
    const first = async () => {
      const said = (await previewed(at, ahead(planning, 3)))["problems"] as Json[];
      return said.filter(({ field }) => field === "tiers").map(({ row, problem, most }) => [row, problem, most]);
    };
    const above = (most: number) => [[1, "above_day_price", most]];
    expect(await first()).toEqual([]);
    await daily.confirm(at, idOf(own), 12_500);
    expect(await first()).toEqual(above(12_500));
    await daily.confirm(at, idOf(own), 13_000);
    expect(await first()).toEqual([]);
    await daily.confirm(at, idOf(own), 11_000);
    expect(await first()).toEqual(above(11_000));
    // Once the shop says it's out of it, it asks nothing.
    const version = (await daily.line(at, idOf(own)))?.["version"] as number;
    await daily.say(at, { variant_id: idOf(own), expected_version: version });
    expect(await first()).toEqual([]);
    await daily.confirm(at, idOf(own), 11_000);
    expect(await first()).toEqual(above(11_000));
    // A day later, it isn't the day's price any more.
    kit.clock.advance(DAY_MS);
    at = { ...at, owner: await counter.again(at.owner) };
    expect(await first()).toEqual([]);
    // With every piece set aside by a plan that has closed and isn't decided yet, a price said since is still its own.
    await planning.published(at, { ...ahead(planning, 2), places: 38 });
    kit.clock.advance(3 * DAY_MS);
    at = { ...at, owner: await counter.again(at.owner) };
    expect([(await planning.units(at, own))?.[1], await first()]).toEqual([0, []]);
    await daily.confirm(at, idOf(own), 11_000);
    expect(await first()).toEqual(above(11_000));
  });
});

describe("the free pieces a day later", () => {
  it("counts no reserved piece, but one whose reservation is past its deadline, released or not (T1, A05)", async () => {
    const at = await counter.seller(zone, 3);
    const sells = idOf(at.registration);
    const free = async (owner = at.owner) => (await previewed({ ...at, owner, sells }))["free_units"];
    expect(await free()).toBe(3);
    await counter.bought(at, zone);
    expect(await free()).toBe(2);
    // The seller has no hours, so it holds 24 hours; the worker isn't running here.
    kit.clock.advance(DAY_MS);
    expect(await free(await counter.again(at.owner))).toBe(3);
  });
});
