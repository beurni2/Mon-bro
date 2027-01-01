// Whether a price counts (app.prices_counted, asked only through services/api/src/authz/prices.ts; spec §6, §9;
// T1, T2, T6, T64; FQ88, FQ108; A06; docs/plans/stage-3-confirm-prices.md section 1): 24 hours from the
// confirmation and not an instant more; each term of the shop's side and of the line's turned off alone, in the
// contract's order; the stock as a read finds it; and what isn't there never counting.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, idOf, made } from "../counter/counter.ts";
import { Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { addBranch, checkApproved, verify, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const ALL = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
let rice: string;

beforeAll(async () => {
  await daily.setUp();
  rice = await daily.pack();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const reasonOf = async (at: Shop, pack = rice) => (await daily.line(at, pack))?.["not_current_reason"];
const hiddenOf = async (at: Shop) => (await daily.list(at))["hidden_reason"];

/** A shop whose price of the rice counts. */
async function priced(): Promise<Shop & { zoneId: string }> {
  const zone = await counter.area();
  const at = await daily.shop([rice], zone.id);
  await daily.confirm(at, rice, 13_900);
  expect(await daily.counts(at.branchId, rice)).toBe(true);
  return { ...at, zoneId: zone.id };
}

describe("the 24 hours (T2; A06)", () => {
  it("counts from the confirmation until 24 hours after, that instant excluded", async () => {
    const at = await priced();
    const [row] = await kit.sql<{ inside: boolean[]; words: string[] }[]>`
      SELECT pg_catalog.array_agg(EXISTS (
               SELECT FROM app.prices_counted(ARRAY[q.branch_id], ARRAY[q.variant_id], q.confirmed_at + t.after)
             ) ORDER BY t.n) AS inside,
             pg_catalog.array_agg((
               SELECT standing FROM app.price_lines(ARRAY[q.branch_id], ARRAY[q.variant_id], q.confirmed_at + t.after)
             ) ORDER BY t.n) AS words
      FROM app.retail_quote q,
           (VALUES (1, interval '-1 microsecond'), (2, interval '0'), (3, interval '23:59:59.999999'),
                   (4, interval '24 hours'), (5, interval '3 days')) AS t (n, after)
      WHERE q.branch_id = ${at.branchId}`;
    expect(row?.inside).toEqual([false, true, true, false, false]);
    expect(row?.words).toEqual(["expired", "current", "current", "expired", "expired"]);
  });
});

describe("a branch's prices reach buyers (app.prices_shown), each term turned off alone", () => {
  it("needs a verification that permits daily prices", async () => {
    const at = await priced();
    for (const [status, activities, hidden] of [
      ["approved", ["answer_requests"], "not_permitted"],
      ["restricted", ["confirm_daily_prices"], undefined],
      ["restricted", ["answer_requests"], "not_permitted"],
      ["draft", [], "not_permitted"],
      ["submitted", [], "not_permitted"],
      ["needs_information", [], "not_permitted"],
      ["rejected", [], "not_permitted"],
      ["approved", ALL, undefined],
    ] as const) {
      await verify(kit, at.merchantId, status, activities);
      expect(await hiddenOf(at), `${status} ${activities.join()}`).toBe(hidden);
      expect(await daily.counts(at.branchId, rice), `${status} ${activities.join()}`).toBe(hidden === undefined);
    }
  });

  it("needs its zone and its locality open", async () => {
    const at = await priced();
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
    expect(await hiddenOf(at)).toBe("zone_closed");
    expect(await daily.counts(at.branchId, rice)).toBe(false);
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${at.zoneId}`;
    await kit.sql`UPDATE app.locality SET active = false WHERE id = ${counter.cityId()}`;
    expect(await hiddenOf(at)).toBe("zone_closed");
    expect(await daily.counts(at.branchId, rice)).toBe(false);
    await kit.sql`UPDATE app.locality SET active = true WHERE id = ${counter.cityId()}`;
    expect(await daily.counts(at.branchId, rice)).toBe(true);
  });

  it("needs Le Prix du Jour on there: off at its zone, its merchant or itself closes it", async () => {
    const at = await priced();
    for (const [scope, id] of [
      ["zone", at.zoneId],
      ["merchant", at.merchantId],
      ["branch", at.branchId],
    ] as const) {
      await counter.switched("daily_prices", scope, id, false);
      expect(await hiddenOf(at), scope).toBe("prices_off");
      expect(await daily.counts(at.branchId, rice), scope).toBe(false);
      await counter.switched("daily_prices", scope, id, true);
      expect(await daily.counts(at.branchId, rice), scope).toBe(true);
    }
    // Requests off there say nothing of prices (T66).
    await counter.switched("requests", "branch", at.branchId, false);
    expect(await daily.counts(at.branchId, rice)).toBe(true);
  });

  it("isn't suspended", async () => {
    const at = await priced();
    for (const key of FEATURES) await counter.switched(key, "branch", at.branchId, false);
    expect(await hiddenOf(at)).toBe("branch_suspended");
    expect(await daily.counts(at.branchId, rice)).toBe(false);
  });

  it("needs a branch added since its shop's file was sent to have its own check approved (FQ88, FQ146)", async () => {
    const at = await priced();
    kit.clock.advance(1_000);
    const branchId = await addBranch(kit, at, at.zoneId, "Maison Awa, annexe");
    const annexe = { ...at, branchId };
    await daily.register(annexe, [rice]);
    expect(await hiddenOf(annexe)).toBe("branch_not_published");
    // Nor may its shop confirm one there.
    const line = { variant_id: rice, expected_version: 0, amount_xof: 13_900 };
    const refused = await daily.send(branchId, at.owner, [line]);
    expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
    // Studio deciding the file again changes nothing of it: its own check does.
    await verify(kit, at.merchantId, "restricted", ["confirm_daily_prices"]);
    expect(await hiddenOf(annexe)).toBe("branch_not_published");
    await checkApproved(kit, branchId);
    expect(await hiddenOf(annexe)).toBeUndefined();
    await daily.confirm(annexe, rice, 13_900);
    expect(await daily.counts(branchId, rice)).toBe(true);
  });

  it("says the first that applies, in the contract's order", async () => {
    const at = await priced();
    kit.clock.advance(1_000);
    const branchId = await addBranch(kit, at, at.zoneId, "Maison Awa, annexe");
    const annexe = { ...at, branchId };
    expect(await hiddenOf(annexe)).toBe("branch_not_published");
    await counter.switched("daily_prices", "branch", branchId, false);
    expect(await hiddenOf(annexe)).toBe("prices_off");
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
    expect(await hiddenOf(annexe)).toBe("zone_closed");
    await verify(kit, at.merchantId, "approved", ["answer_requests"]);
    expect(await hiddenOf(annexe)).toBe("not_permitted");
    for (const key of FEATURES.filter((one) => one !== "daily_prices"))
      await counter.switched(key, "branch", branchId, false);
    expect(await hiddenOf(annexe)).toBe("branch_suspended");
  });
});

describe("a line's price (app.price_lines), each term turned off alone", () => {
  it("needs the pack followed, still sold new, and an active registration of it, new", async () => {
    const pack = await daily.pack({ conditions: ["new", "used"] });
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, 9_000);
    const gone = async (what: string) => {
      expect(await daily.line(at, pack), what).toBeUndefined();
      expect(await daily.counts(at.branchId, pack), what).toBe(false);
    };
    await daily.change(at, pack, "pause");
    await gone("paused");
    await daily.change(at, pack, "resume");
    expect(await daily.counts(at.branchId, pack)).toBe(true);
    await daily.stop(pack);
    await gone("stopped");
    // Followed again within its 24 hours, the price the shop confirmed still counts: it's still what it said.
    await daily.follow(pack);
    expect(await daily.line(at, pack)).toMatchObject({ current: true, version: 1, amount_xof: 9_000 });
    await daily.change(at, pack, "remove");
    await gone("removed");
    await daily.register(at, [pack], "used");
    await gone("used only");
    await daily.register(at, [pack]);
    expect(await daily.counts(at.branchId, pack)).toBe(true);
    await daily.nextVersion(pack, { conditions: ["used"] });
    await gone("sold used alone");
    // Nor is it confirmed again.
    const [refused] = await daily.say(at, { variant_id: pack, expected_version: 1, amount_xof: 13_900 });
    expect(refused).toEqual({ outcome: "refused", variant_id: pack, reason: "not_followed" });
  });

  it("isn't current while Mes produits says the product is out of stock, whatever was confirmed here", async () => {
    const at = await priced();
    await daily.change(at, rice, "set_availability", { availability: "unavailable" });
    expect(await reasonOf(at)).toBe("product_unavailable");
    expect(await daily.counts(at.branchId, rice)).toBe(false);
    await daily.change(at, rice, "set_availability", { availability: "unknown" });
    expect(await daily.counts(at.branchId, rice)).toBe(true);
  });

  it("isn't current before a first price, once said unavailable, nor once its 24 hours pass", async () => {
    const at = await daily.shop([rice]);
    expect(await reasonOf(at)).toBe("never_priced");
    await daily.confirm(at, rice, 13_900);
    await daily.say(at, { variant_id: rice, expected_version: 1 });
    expect(await reasonOf(at)).toBe("unavailable");
    expect(await daily.counts(at.branchId, rice)).toBe(false);
    kit.clock.advance(24 * HOUR_MS);
    const later = { ...at, owner: await counter.again(at.owner) };
    expect(await reasonOf(later)).toBe("expired");
  });

  it("needs a free unit where the branch counts its stock, and asks nothing of one that never did", async () => {
    const at = await priced();
    const moved = (reason: string, quantity: number) =>
      counter.recorded({ ...at, owner: at.owner, registration: {} }, { variant_id: rice, reason, quantity });
    // Never counted: the shop's word stands. Counted, one unit, then none.
    made(await moved("received", 1));
    expect(await daily.counts(at.branchId, rice)).toBe(true);
    made(await moved("shelf_sale", 1));
    expect(await reasonOf(at)).toBe("no_free_unit");
    expect(await daily.counts(at.branchId, rice)).toBe(false);
    made(await moved("received", 2));
    expect(await reasonOf(at)).toBeUndefined();
  });

  it("looks at the new units alone, where the shop sells the pack used too", async () => {
    const pack = await daily.pack({ conditions: ["new", "used"] });
    const at = await daily.shop([pack]);
    await daily.register(at, [pack], "used");
    await daily.confirm(at, pack, 13_900);
    const moved = (condition: string, reason: string) =>
      counter.recorded(
        { ...at, owner: at.owner, registration: {} },
        { variant_id: pack, condition, reason, quantity: 1 },
      );
    made(await moved("used", "received"));
    made(await moved("used", "shelf_sale"));
    expect(await reasonOf(at, pack)).toBeUndefined();
    made(await moved("new", "received"));
    expect((await daily.list(at))["items"]).toMatchObject([{ variant: { id: pack }, current: true }]);
    made(await moved("new", "shelf_sale"));
    made(await moved("used", "received"));
    expect(await reasonOf(at, pack)).toBe("no_free_unit");
  });

  it("gives back the units of a reservation past its deadline, before any job has", async () => {
    const pack = idOf(counter.hisense);
    await daily.follow(pack);
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 1);
    await counter.bought(at, zone.id);
    await daily.confirm(at, pack, 150_000);
    expect(await reasonOf(at, pack)).toBe("no_free_unit");
    kit.clock.advance(24 * HOUR_MS);
    const later = { ...at, owner: await counter.again(at.owner) };
    expect(await reasonOf(later, pack)).toBe("expired");
    const price = await daily.confirm(later, pack, 150_000);
    expect(price).toMatchObject({ current: true });
    const [held] = await kit.sql<{ state: string }[]>`
      SELECT state FROM app.reservation WHERE branch_id = ${at.branchId}`;
    expect(held?.state).toBe("reserved");
  });

  it("covers the units a count didn't find before it gives any back (spec §9)", async () => {
    const pack = idOf(counter.hisense);
    const zone = await counter.area();
    for (const [found, reason] of [
      [1, undefined],
      [0, "no_free_unit"],
    ] as const) {
      // Two units, each reserved; then the count finds fewer than were promised.
      const at = await counter.seller(zone.id, 2);
      await counter.bought(at, zone.id);
      await counter.bought(at, zone.id);
      made(await counter.recorded(at, { reason: "count", counted_on_hand: found, expected_version: 3 }));
      kit.clock.advance(24 * HOUR_MS);
      const later = { ...at, owner: await counter.again(at.owner) };
      // A count of none also marks the product unavailable (ADR-090), said back here: the free unit alone decides.
      if (found === 0) await daily.change(later, pack, "set_availability", { availability: "available" });
      await daily.confirm(later, pack, 150_000);
      expect(await reasonOf(later, pack), String(found)).toBe(reason);
    }
  });

  it("says the first that applies, in the contract's order", async () => {
    const at = await daily.shop([rice]);
    await daily.change(at, rice, "set_availability", { availability: "unavailable" });
    expect(await reasonOf(at)).toBe("product_unavailable");
    await daily.change(at, rice, "set_availability", { availability: "unknown" });
    made(await counter.recorded({ ...at, registration: {} }, { variant_id: rice, reason: "received", quantity: 1 }));
    made(await counter.recorded({ ...at, registration: {} }, { variant_id: rice, reason: "shelf_sale", quantity: 1 }));
    expect(await reasonOf(at)).toBe("never_priced");
    await daily.confirm(at, rice, 13_900);
    expect(await reasonOf(at)).toBe("no_free_unit");
    await daily.say(at, { variant_id: rice, expected_version: 1 });
    expect(await reasonOf(at)).toBe("unavailable");
    kit.clock.advance(24 * HOUR_MS);
    expect(await reasonOf({ ...at, owner: await counter.again(at.owner) })).toBe("expired");
  });
});

describe("several branches and packs asked at once", () => {
  it("answers each line for itself, once, whatever the others say and however often it's named", async () => {
    const zone = await counter.area();
    const packs = [await daily.pack(), await daily.pack(), await daily.pack()] as const;
    const [flour, sugar, salt] = packs;
    const before = await daily.shop(packs, zone.id);
    const other = await daily.shop([flour, sugar], zone.id);
    const hidden = await daily.shop([flour], zone.id);
    await daily.confirm(before, sugar, 700);
    kit.clock.advance(24 * HOUR_MS);
    const at = { ...before, owner: await counter.again(before.owner) };
    await daily.confirm(at, flour, 500);
    await daily.confirm(at, salt, 300);
    await daily.say(at, { variant_id: salt, expected_version: 1 });
    await daily.confirm({ ...other, owner: await counter.again(other.owner) }, sugar, 650);
    await daily.confirm({ ...hidden, owner: await counter.again(hidden.owner) }, flour, 450);
    await counter.switched("daily_prices", "branch", hidden.branchId, false);
    const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
    const branches = [at.branchId, other.branchId, at.branchId, hidden.branchId];
    const twice = [...packs, flour];
    const [row] = await kit.sql<{ counted: unknown[]; whole: unknown[]; lines: unknown[]; every: unknown[] }[]>`
      SELECT (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(branch_id, variant_id, amount_xof) ORDER BY amount_xof)
              FROM app.prices_counted(${branches}::text[]::app.id[], ${twice}::text[]::app.id[], ${now})) AS counted,
             (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(branch_id, variant_id, amount_xof) ORDER BY amount_xof)
              FROM app.prices_counted(${branches}::text[]::app.id[], NULL, ${now})) AS whole,
             (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(branch_id, variant_id, standing))
              FROM app.price_lines(${branches}::text[]::app.id[], ${twice}::text[]::app.id[], ${now})) AS lines,
             (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(branch_id, variant_id, standing))
              FROM app.price_lines(${branches}::text[]::app.id[], NULL, ${now})
              WHERE variant_id = ANY (${twice}::text[])) AS every`;
    const counted = [
      [at.branchId, flour, 500],
      [other.branchId, sugar, 650],
    ];
    expect(row?.counted).toEqual(counted);
    expect(row?.whole).toEqual(counted);
    const lines = [
      [at.branchId, flour, "current"],
      [at.branchId, sugar, "expired"],
      [at.branchId, salt, "unavailable"],
      [other.branchId, flour, "never_priced"],
      [other.branchId, sugar, "current"],
      [hidden.branchId, flour, "current"],
    ];
    // The shops' lists read by pack, and whole (each has the counter's own product too): the same lines, each once.
    for (const read of [row?.lines, row?.every]) {
      expect(read).toHaveLength(lines.length);
      expect(read).toEqual(expect.arrayContaining(lines));
    }
  });
});

describe("what isn't there", () => {
  it("never counts: a branch, a pack, a price nobody confirmed, nothing asked", async () => {
    const at = await daily.shop([rice]);
    const [row] = await kit.sql<Record<string, unknown>[]>`
      SELECT ARRAY(SELECT shown FROM app.prices_shown(ARRAY['bra_nobody']::app.id[])) AS shown,
             ARRAY(SELECT standing FROM app.price_lines(ARRAY['bra_nobody']::app.id[], ARRAY[${rice}]::app.id[], now()))
               AS branch,
             ARRAY(SELECT standing FROM app.price_lines(ARRAY[${at.branchId}]::app.id[], ARRAY['var_nobody']::app.id[], now()))
               AS pack,
             ARRAY(SELECT standing FROM app.price_lines(ARRAY[${at.branchId}]::app.id[], ARRAY[${rice}]::app.id[], now()))
               AS unpriced,
             ARRAY(SELECT standing FROM app.price_lines(NULL, NULL, now())) AS nothing,
             ARRAY(SELECT id::text FROM app.prices_counted(ARRAY['bra_nobody', ${at.branchId}]::app.id[], NULL, now()))
               AS counted,
             ARRAY(SELECT id::text FROM app.prices_counted(NULL, NULL, now())) AS counted_of_nothing`;
    expect(row).toEqual({
      shown: [],
      branch: [],
      pack: [],
      unpriced: ["never_priced"],
      nothing: [],
      counted: [],
      counted_of_nothing: [],
    } satisfies Json);
  });
});
