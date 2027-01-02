// Plans d'achat (createBuyingPlan, getBuyingPlan, getMyBuyingPlan, setBuyingPlanMembership, leaveBuyingPlan and
// closeBuyingPlan; B32, B33, W04; spec §7, §8; P01, P04, P05; T1, T7, T9, T12, T18, T24, T29, T54, T55, T64;
// ADR-112; FQ178 to FQ183; docs/plans/stage-7-api.md section 10).
import { randomUUID } from "node:crypto";
import fc from "fast-check";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { size } from "../catalog/published.ts";
import { Counter, idOf, made, type Person } from "../counter/counter.ts";
import { Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices } from "../pro/daily-prices.ts";
import { Buying, DAY_MS, member, planOf, PRICE, refused, zonesOf } from "./buying.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const buying = new Buying(counter);
let ben: Person;
let awa: Person;

beforeAll(() => buying.setUp());
beforeEach(async () => {
  ben = await buying.person();
  awa = await buying.person("Awa");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const openZone = (id: string, active: boolean) => kit.sql`UPDATE app.zone SET active = ${active} WHERE id = ${id}`;
/** Moves the clock to `us`, to the microsecond. */
const to = (us: bigint) => {
  kit.clock.set(
    new Date(Number(us / 1000n)).toISOString().replace("Z", `${(us % 1000n).toString().padStart(3, "0")}Z`),
  );
};
const [THREE, FIVE] = [3, 5];

describe("starting one (B32; P01, P05)", () => {
  it("is read by everyone at once, its creator the first who wants it, in all its zones, for thirty days", async () => {
    const before = await kit.sql`SELECT count(*)::int AS rows FROM app.stock_move`;
    const mine = await buying.started(ben, { ...buying.forFamily(), condition: "either" });
    const plan = planOf(mine);
    expect(mine).toEqual({ plan, role: "creator", zones: plan["zones"], version: 2 });
    expect(plan).toEqual({
      state: "open",
      id: expect.stringMatching(/^pa_[A-Za-z0-9_-]{22}$/u) as string,
      product: {
        kind: "family",
        entry_id: idOf(buying.family),
        version: 1,
        title: (buying.family["published"] as Json)["title"],
        image: expect.objectContaining({ alt_text: "Un ventilateur, vu de face" }) as Json,
      },
      details: [
        {
          type: "number",
          key: "ecran_pouces",
          label: "Écran",
          display: "43 pouces",
          value: 43,
          comparison: "at_least",
        },
      ],
      condition: "either",
      desired_xof: PRICE,
      creator_name: "Ben",
      interested: 1,
      proposals: 0,
      takes_members: true,
      ends_at: buying.now(30 * DAY_MS),
      images: [(plan["product"] as Json)["image"]],
      zones: buying.zones.map((id) => ({ id, name: expect.any(String) as string })),
      server_time: buying.now(),
    });
    const everyone = await buying.read(idOf(plan));
    expect(everyone.json()).toEqual(plan);
    expect(everyone.body).not.toContain(ben.id);
    expect(await buying.of(idOf(plan), awa)).toEqual({ plan, version: 1 });
    // Free, and nothing of a shop's moves (T29).
    expect(await kit.sql`SELECT count(*)::int AS rows FROM app.stock_move`).toEqual(before);
    expect(
      await kit.sql`SELECT event_type, aggregate_version AS version, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(plan)}`,
    ).toEqual([{ event_type: "buying_plan.started", version: 1, payload: { buying_plan_id: idOf(plan) } }]);
  });

  it("says of an exact product what it states itself, and takes nothing more", async () => {
    const product = planOf(await buying.started(ben));
    expect(product["product"]).toMatchObject({ kind: "variant", brand: "Écranor", pack: { count: 1 } });
    expect((product["details"] as Json[]).map((one) => [one["label"], one["display"], one["comparison"]])).toEqual([
      ["Écran", "43 pouces", "at_least"],
      ["Wi-Fi", "Oui", undefined],
    ]);
    expect(refused(await buying.start(awa, buying.body({ details: [size(43)], creator_name: "Awa" })))).toEqual([
      422,
      "INVALID_REQUEST",
      { param: "details" },
    ]);
  });

  it("names the product published, at the version read, with a photo Studio approved, and what a family must be (FQ67)", async () => {
    const bare = await counter.variant();
    const gone = await buying.product();
    await buying.archived(gone);
    const invalid = (param: string) => [422, "INVALID_REQUEST", { param }];
    const missing = [404, "NOT_FOUND", { param: "entry_id" }];
    const named = buying.named(buying.screen);
    for (const [body, answer] of [
      [buying.body({ product: { ...named, entry_id: "ent_unknown" } }), missing],
      [buying.body({ product: buying.named(gone) }), missing],
      [buying.body({ product: { ...named, version: 2 } }), invalid("version")],
      [buying.body({ product: buying.named(bare) }), [409, "STATE_CONFLICT", { param: "product" }]],
      [buying.forFamily({ details: [] }), invalid("details")],
      [buying.forFamily({ details: [size(43), { type: "number", key: "poids", value: 3 }] }), invalid("details")],
      [buying.forFamily({ details: [size(43), size(50)] }), invalid("details")],
      [buying.forFamily({ details: [{ type: "boolean", key: "ecran_pouces", value: true }] }), invalid("details")],
      // Everyone reads them, so none may be somebody's number (T13).
      [buying.forFamily({ details: [size(70_123_456)] }), invalid("details")],
      [buying.forFamily({ details: [size(0.70123456)] }), invalid("details")],
      [buying.forFamily({ details: [size(1e300)] }), invalid("details")],
    ] as const)
      expect(refused(await buying.start(ben, body))).toEqual(answer);
  });

  it("shows their account's name, unless it could reach them (T12, T13)", async () => {
    const wrong = [422, "INVALID_REQUEST", { param: "creator_name" }];
    expect(refused(await buying.start(ben, buying.body({ creator_name: "Benjamin" })))).toEqual(wrong);
    for (const name of ["Ben 70 12 34 56", "ben@exemple.bf", "wa.me/22670123456", "ben.com/tele"]) {
      const who = await buying.person(name);
      expect(refused(await buying.start(who, buying.body({ creator_name: name })))).toEqual(wrong);
    }
    const nameless = await counter.shopper([]);
    expect(refused(await buying.start(nameless, buying.body()))).toEqual(wrong);
  });

  it("is for open zones of their city, where Plans d'achat are open (T18)", async () => {
    const elsewhere = await places.zone((await places.locality(true)).id, true);
    const closed = await places.zone(counter.cityId(), false);
    const notActive = [422, "ZONE_NOT_ACTIVE", { param: "zone_ids" }];
    const near = buying.zones.slice(0, 1);
    for (const zone of [elsewhere.id, closed.id, "zon_unknown"])
      expect(refused(await buying.start(ben, buying.body({ zone_ids: [...near, zone] })))).toEqual(notActive);
    await kit.sql`UPDATE app.app_user SET locality_id = NULL WHERE id = ${awa.id}`;
    expect(refused(await buying.start(awa, buying.body({ creator_name: "Awa" })))).toEqual(notActive);
    await counter.switched("buying_plans", "locality", counter.cityId(), false);
    expect(refused(await buying.start(ben))).toEqual([409, "STATE_CONFLICT"]);
    await counter.switched("buying_plans", "locality", counter.cityId(), true);
    expect(zonesOf(await buying.started(ben, { zone_ids: near }))).toEqual(near);
  });

  it("starts once for a key, and again the same answer; for a guest, nothing (T54)", async () => {
    const key = randomUUID();
    const first = made(await buying.start(ben, buying.body(), key));
    await buying.joined(idOf(planOf(first)), awa);
    kit.clock.advance(1_000);
    expect(made(await buying.start(ben, buying.body(), key))).toEqual(first);
    expect(refused(await buying.start(ben, buying.body({ desired_xof: PRICE + 1 }), key))).toEqual([
      409,
      "IDEMPOTENCY_MISMATCH",
    ]);
    expect(refused(await buying.start(ben, buying.body(), null))).toEqual([
      422,
      "INVALID_REQUEST",
      { param: "Idempotency-Key" },
    ]);
    expect(refused(await buying.start(undefined))).toEqual([401, "UNAUTHENTICATED"]);
    const [kept] = await kit.sql`SELECT count(*)::int AS plans FROM app.buying_plan WHERE creator_id = ${ben.id}`;
    expect(kept).toEqual({ plans: 1 });
  });
});

describe("what one person may start (FQ179)", () => {
  const limit = (facts?: Json) => [409, "BUYING_PLAN_LIMIT", ...(facts === undefined ? [] : [facts])];

  it("is one open plan for a product, whoever else has one; its family is another", async () => {
    const first = idOf(planOf(await buying.started(ben)));
    expect(refused(await buying.start(ben))).toEqual(limit({ buying_plan_id: first }));
    await buying.started(awa, { creator_name: "Awa" });
    await buying.started(ben, buying.forFamily());
    made(await buying.close(first, ben));
    expect(planOf(await buying.started(ben))["state"]).toBe("open");
  });

  it("is three in twenty-four hours, closed ones too, and says when the next may start", async () => {
    const products = [buying.screen, await buying.product(), await buying.product(), await buying.product()];
    const bodies = products.map((one) => buying.body({ product: buying.named(one) }));
    ben = await counter.again(ben);
    const began = kit.clock.peek().epochMicroseconds;
    for (const body of bodies.slice(0, THREE)) {
      made(await buying.close(idOf(planOf(made(await buying.start(ben, body)))), ben));
      kit.clock.advance(60_000);
    }
    const since = Number((kit.clock.peek().epochMicroseconds - began) / 1_000_000n);
    expect(refused(await buying.start(ben, bodies[3]))).toEqual(limit({ retry_after_seconds: 86_400 - since }));
    kit.clock.advance(DAY_MS - since * 1_000);
    ben = await counter.again(ben);
    made(await buying.start(ben, bodies[3]));
  });

  it("is five open at once, said before the day's three, and after the same product", async () => {
    const TWO = 2;
    let product: Json = {};
    for (let more = 0; more < FIVE; more += 1) {
      product = buying.named(await buying.product());
      // Two the first day, three the second.
      if (more === TWO) kit.clock.advance(2 * DAY_MS);
      ben = await counter.again(ben);
      made(await buying.start(ben, buying.body({ product })));
    }
    const ids = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.buying_plan WHERE creator_id = ${ben.id} ORDER BY started_at`;
    expect(refused(await buying.start(ben, buying.body()))).toEqual(limit());
    expect(refused(await buying.start(ben, buying.body({ product })))).toEqual(
      limit({ buying_plan_id: ids.at(-1)?.id }),
    );
    made(await buying.close(ids[0]?.id ?? "", ben));
    expect(refused(await buying.start(ben, buying.body()))).toEqual(
      limit({ retry_after_seconds: expect.any(Number) as number }),
    );
    kit.clock.advance(DAY_MS);
    ben = await counter.again(ben);
    made(await buying.start(ben, buying.body()));
  });

  it("counts two started at the same time one after the other (T24)", async () => {
    const atOnce = async (one: Json, other: Json) => {
      const answers = await counter.inTurn(
        (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${ben.id} FOR NO KEY UPDATE`,
        () => buying.start(ben, one),
        () => buying.start(ben, other),
      );
      // Whichever the database lets go first.
      return answers.sort((some, more) => some.statusCode - more.statusCode);
    };
    // The same product from two phones, then two others when one more may start.
    const [same, again] = await atOnce(buying.body(), buying.body());
    expect(refused(again)).toEqual(limit({ buying_plan_id: idOf(planOf(made(same))) }));
    await buying.started(ben, buying.forFamily());
    const products = [await buying.product(), await buying.product()];
    ben = await counter.again(ben);
    const [third, fourth] = await atOnce(
      buying.body({ product: buying.named(products[0] ?? {}) }),
      buying.body({ product: buying.named(products[1] ?? {}) }),
    );
    expect(third.statusCode).toBe(201);
    expect(refused(fourth)).toEqual(limit({ retry_after_seconds: expect.any(Number) as number }));
  });
});

describe("being in one (B33; P01, P04; T18, T29)", () => {
  let plan: string;
  beforeEach(async () => {
    plan = idOf(planOf(await buying.started(ben)));
  });
  const interested = async () => (await buying.page(plan))["interested"];

  it("is Ben and forty-six others, twenty of them able to go to one zone; a second press changes nothing (P01; spec §8)", async () => {
    const [OTHERS, THERE] = [46, 19];
    const people = await Promise.all(Array.from({ length: OTHERS }, (_, at) => buying.person(`Membre ${String(at)}`)));
    const [near, far] = buying.zones as [string, string];
    const zonesOfTheirs = (at: number) => (at < THERE ? [near, far] : [near]);
    await Promise.all(people.map((who, at) => buying.joined(plan, who, zonesOfTheirs(at))));
    expect(await interested()).toBe(47);
    expect(await buying.counted(plan)).toEqual({ all: 47, zones: [47, 20, 1, 1] });
    await Promise.all(people.map((who, at) => buying.join(plan, who, zonesOfTheirs(at), 1)));
    expect(await interested()).toBe(47);
    expect((await buying.leave(plan, people[0])).statusCode).toBe(204);
    expect(await buying.counted(plan)).toEqual({ all: 46, zones: [46, 19, 1, 1] });
  });

  it("counts a person once, with their own zones, which nobody else reads (T12)", async () => {
    const chosen = buying.zones.slice(1, 3);
    const mine = await buying.joined(plan, awa, [...chosen].reverse());
    expect(mine).toMatchObject({ role: "member", version: 2 });
    expect(zonesOf(mine)).toEqual(chosen);
    expect(planOf(mine)["interested"]).toBe(2);
    // A retry, the other phone with an older version: the same answer, and the same count (P01).
    for (const version of [1, 2, 9]) expect(member(await buying.join(plan, awa, chosen, version))).toEqual(mine);
    expect(await buying.counted(plan)).toEqual({ all: 2, zones: [1, 2, 2, 1] });
    const everyone = await buying.read(plan);
    expect(everyone.json()).toEqual(planOf(mine));
    expect(await buying.of(plan, ben)).toMatchObject({ role: "creator", version: 2 });
    for (const answer of [everyone, await buying.mine(plan, ben)]) {
      expect(answer.body).not.toContain(awa.id);
      expect(answer.body).not.toContain("Awa");
    }
    expect(await kit.sql`SELECT 1 FROM app.outbox_event WHERE payload::text LIKE ${`%${awa.id}%`}`).toEqual([]);
  });

  it("changes their zones, one version at a time, among the plan's that are open", async () => {
    await buying.joined(plan, awa);
    const [first, second, third] = buying.zones as [string, string, string];
    const moved = await buying.joined(plan, awa, [second, third]);
    expect([zonesOf(moved), moved["version"]]).toEqual([[second, third], 3]);
    expect(refused(await buying.join(plan, awa, [first], 2))).toEqual([
      409,
      "VERSION_CONFLICT",
      { current_version: 3 },
    ]);
    const stranger = await counter.area();
    for (const zone of [stranger.id, "zon_unknown"])
      expect(refused(await buying.join(plan, awa, [first, zone]))).toEqual([
        422,
        "INVALID_REQUEST",
        { param: "zone_ids" },
      ]);
    expect(await buying.counted(plan)).toEqual({ all: 2, zones: [1, 2, 2, 1] });
  });

  it("loses a zone that closes, and has it again with the choices made once it opens", async () => {
    const [first, second, third] = buying.zones as [string, string, string];
    const mine = await buying.joined(plan, awa, [first, second]);
    await openZone(second, false);
    const fewer = await buying.of(plan, awa);
    expect([zonesOf(planOf(fewer)), zonesOf(fewer)]).toEqual([buying.zones.filter((zone) => zone !== second), [first]]);
    // What they sent before, or what they read, sent again from before, changes nothing.
    expect(member(await buying.join(plan, awa, [first], 1))).toEqual(fewer);
    expect(member(await buying.join(plan, awa, [first, second], 1))).toEqual(fewer);
    expect(member(await buying.join(plan, awa, [first, second], 2))).toEqual(fewer);
    const closed = [422, "ZONE_NOT_ACTIVE", { param: "zone_ids" }];
    expect(refused(await buying.join(plan, awa, [second, third]))).toEqual(closed);
    await openZone(second, true);
    expect(await buying.of(plan, awa)).toEqual(mine);
    // « Modifier » while it's closed is a choice without it: it doesn't come back to them (T18).
    await openZone(second, false);
    const chosen = await buying.joined(plan, awa, [first]);
    expect([zonesOf(chosen), chosen["version"]]).toEqual([[first], 3]);
    expect(member(await buying.join(plan, awa, [first], 2))).toEqual(chosen);
    await openZone(second, true);
    expect([zonesOf(await buying.of(plan, awa)), await buying.counted(plan)]).toEqual([
      [first],
      { all: 2, zones: [2, 1, 1, 1] },
    ]);
    for (const zone of buying.zones) await openZone(zone, false);
    expect(await buying.page(plan)).toMatchObject({ state: "open", zones: [], takes_members: false, interested: 2 });
    const koffi = await buying.person("Koffi");
    expect(refused(await buying.join(plan, koffi, [first]))).toEqual([409, "STATE_CONFLICT"]);
    for (const zone of buying.zones) await openZone(zone, true);
  });

  it("leaves at any time, and comes back: one person less, then one more (P04)", async () => {
    await buying.joined(plan, awa, buying.zones.slice(0, 2));
    expect(await interested()).toBe(2);
    expect(refused(await buying.leave(plan, awa, 1))).toEqual([409, "VERSION_CONFLICT", { current_version: 2 }]);
    const left = await buying.leave(plan, awa, 2);
    expect([left.statusCode, left.body]).toEqual([204, ""]);
    expect(await buying.of(plan, awa)).toEqual({ plan: await buying.page(plan), version: 3 });
    expect([await interested(), await buying.counted(plan)]).toEqual([1, { all: 1, zones: [1, 1, 1, 1] }]);
    // Again, and someone who never joined: nothing changes, whatever the version.
    for (const who of [awa, await buying.person("Koffi")])
      for (const version of [1, 8]) expect((await buying.leave(plan, who, version)).statusCode).toBe(204);
    expect(await buying.joined(plan, awa)).toMatchObject({ role: "member", version: 4 });
    expect(await interested()).toBe(2);
  });

  it("is for good for its creator, whose zones are the plan's (ADR-112)", async () => {
    const conflict = [409, "STATE_CONFLICT"];
    expect(refused(await buying.join(plan, ben, buying.zones))).toEqual(conflict);
    expect(refused(await buying.leave(plan, ben))).toEqual(conflict);
    expect(await buying.of(plan, ben)).toMatchObject({ role: "creator", version: 2 });
  });

  it("takes nobody new once it ended, its product left the catalog or the switch is off; who's in it stays (FQ183)", async () => {
    await buying.joined(plan, awa);
    const koffi = await buying.person("Koffi");
    const conflict = [409, "STATE_CONFLICT"];
    const takesNobody = async (state: string) => {
      expect(await buying.page(plan)).toMatchObject({ state, takes_members: false, interested: 2 });
      expect(refused(await buying.join(plan, koffi))).toEqual(conflict);
      // Their zones may still move, for the offers that go on.
      const was = zonesOf(await buying.of(plan, awa)) ?? [];
      await buying.joined(plan, awa, was.length > 1 ? was.slice(1) : buying.zones.slice(0, 2));
    };
    await counter.switched("buying_plans", "locality", counter.cityId(), false);
    await takesNobody("open");
    await counter.switched("buying_plans", "locality", counter.cityId(), true);
    awa = await counter.again(awa);
    ben = await counter.again(ben);
    await buying.archived(buying.screen);
    await takesNobody("open");
    buying.screen = await buying.product();
    awa = await counter.again(awa);
    ben = await counter.again(ben);
    made(await buying.close(plan, ben));
    await takesNobody("closed");
    expect((await buying.leave(plan, awa)).statusCode).toBe(204);
  });

  it("is there for those who are in it alone once Mon Bro removed it, and answers the others as if it never was (T7)", async () => {
    await buying.joined(plan, awa);
    const koffi = await buying.person("Koffi");
    await buying.removed(plan);
    const missing = [404, "NOT_FOUND"];
    for (const answer of [
      await buying.read(plan),
      await buying.mine(plan, koffi),
      await buying.join(plan, koffi, undefined, 1),
      await buying.leave(plan, koffi, 1),
      await buying.close(plan, koffi),
      await buying.join("pa_unknown", koffi, undefined, 1),
      await buying.leave("pa_unknown", koffi, 1),
      await buying.close("pa_unknown", koffi),
    ])
      expect(refused(answer)).toEqual(missing);
    for (const who of [ben, awa]) {
      const { plan: read } = await buying.of(plan, who);
      expect(read).toMatchObject({ state: "removed", takes_members: false, ended_at: expect.any(String) as string });
      expect(read).not.toHaveProperty("creator_name");
    }
    expect(refused(await buying.join(plan, awa, buying.zones.slice(0, 2)))).toEqual([409, "STATE_CONFLICT"]);
    expect(refused(await buying.close(plan, ben))).toEqual([409, "STATE_CONFLICT"]);
    expect(refused(await buying.close(plan, awa))).toEqual([403, "FORBIDDEN"]);
    expect((await buying.leave(plan, awa)).statusCode).toBe(204);
    expect(refused(await buying.mine(plan, awa))).toEqual(missing);
  });

  it("is asked for sixty times in ten minutes at most, counted before anything is looked up", async () => {
    const limited = async () => refused(await buying.join("pa_unknown", awa, undefined, 1));
    for (let more = 0; more < 20; more += 1) {
      expect(await limited()).toEqual([404, "NOT_FOUND"]);
      await buying.join(plan, awa, buying.zones.slice(0, 1 + (more % 2)), 1);
      await buying.leave(plan, awa, 1);
    }
    expect(await limited()).toEqual([429, "RATE_LIMITED", { retry_after_seconds: 600 }]);
    expect(refused(await buying.leave(plan, awa, 1))).toEqual([429, "RATE_LIMITED", { retry_after_seconds: 600 }]);
    kit.clock.advance(600_000);
    expect(await limited()).toEqual([404, "NOT_FOUND"]);
  });

  it("is a session's, and asks for a version", async () => {
    for (const answer of [await buying.join(plan, undefined, undefined, 1), await buying.leave(plan, undefined, 1)])
      expect(refused(answer)).toEqual([401, "UNAUTHENTICATED"]);
    expect(refused(await buying.mine(plan, undefined))).toEqual([401, "UNAUTHENTICATED"]);
  });
});

describe("its end (FQ178, FQ183; T1, T55)", () => {
  it("is its creator's to choose, once, for good; the others may not (B33; P06)", async () => {
    const plan = idOf(planOf(await buying.started(ben)));
    await buying.joined(plan, awa);
    expect(refused(await buying.close(plan, awa))).toEqual([403, "FORBIDDEN"]);
    expect(refused(await buying.close(plan, undefined))).toEqual([401, "UNAUTHENTICATED"]);
    const key = randomUUID();
    kit.clock.advance(5_000);
    const at = buying.now();
    const closed = made(await buying.close(plan, ben, key));
    expect(closed).toMatchObject({
      role: "creator",
      version: 2,
      plan: { state: "closed", ended_at: at, interested: 2 },
    });
    kit.clock.advance(5_000);
    expect(made(await buying.close(plan, ben, key))).toEqual(closed);
    expect(refused(await buying.close(plan, ben))).toEqual([409, "STATE_CONFLICT"]);
    expect(
      await kit.sql`SELECT event_type, aggregate_version AS version FROM app.outbox_event WHERE aggregate_id = ${plan} ORDER BY 2`,
    ).toEqual([
      { event_type: "buying_plan.started", version: 1 },
      { event_type: "buying_plan.closed", version: 2 },
    ]);
  });

  it("is the thirtieth day's own instant, with nobody at work, and its creator's name goes seven days after", async () => {
    let koffi = await buying.person("Koffi");
    const mine = planOf(await buying.started(ben));
    const plan = idOf(mine);
    const instant = (text: string) => BigInt(Date.parse(text)) * 1000n;
    /** The clock at `us`, with sessions of a minute before. */
    const until = async (us: bigint) => {
      kit.clock.set(new Date(Number(us / 1000n) - 300_000).toISOString());
      [ben, awa, koffi] = [await counter.again(ben), await counter.again(awa), await counter.again(koffi)];
      to(us);
    };
    const ends = String(mine["ends_at"]);
    await until(instant(ends) - 1n);
    await buying.joined(plan, awa);
    expect(await buying.page(plan)).toMatchObject({ state: "open", takes_members: true, interested: 2 });
    to(instant(ends));
    expect(await buying.page(plan)).toMatchObject({ state: "closed", ended_at: ends, ends_at: ends, interested: 2 });
    expect(refused(await buying.join(plan, koffi))).toEqual([409, "STATE_CONFLICT"]);
    to(instant(ends) + 1n);
    expect(refused(await buying.join(plan, koffi))).toEqual([409, "STATE_CONFLICT"]);
    expect(refused(await buying.close(plan, ben))).toEqual([409, "STATE_CONFLICT"]);
    const gone = instant(ends) + BigInt(7 * DAY_MS) * 1000n;
    await until(gone - 1n);
    expect(await buying.page(plan)).toMatchObject({ creator_name: "Ben" });
    to(gone);
    expect(await buying.page(plan)).not.toHaveProperty("creator_name");
  });
});

describe("its product (T64)", () => {
  const daily = new DailyPrices(counter);

  it("stays as it was when the plan was published, whatever Studio publishes since", async () => {
    const [screen, family] = [await buying.product(), await buying.ofFamily({ attributes: [] })];
    ben = await counter.again(ben);
    const exact = planOf(await buying.started(ben, { product: buying.named(screen) }));
    const any = planOf(await buying.started(ben, buying.forFamily({ product: buying.named(family) })));
    for (const entry of [screen, family]) await buying.renamed(entry, "Un autre titre");
    for (const plan of [exact, any]) {
      const { product, details, takes_members: takes } = await buying.page(idOf(plan));
      expect([product, details, takes]).toEqual([plan["product"], plan["details"], true]);
    }
    // Somebody who starts one now reads, and names, the new one.
    awa = await counter.again(awa);
    const named = { entry_id: idOf(screen), version: 2 };
    const later = planOf(await buying.started(awa, { product: named, creator_name: "Awa" }));
    expect(later["product"]).toMatchObject({ ...named, title: "Un autre titre" });
  });

  it("is what it became once Studio merged it, which is then its creator's one plan for it", async () => {
    const [duplicate, kept] = [
      await buying.product(),
      await buying.product({ model: "Gardé", attributes: [size(50), { type: "boolean", key: "wifi", value: true }] }),
    ];
    ben = await counter.again(ben);
    const plan = idOf(planOf(await buying.started(ben, { product: buying.named(duplicate) })));
    await daily.merged(idOf(duplicate), idOf(kept));
    expect(await buying.page(plan)).toMatchObject({
      product: { entry_id: idOf(kept), model: "Gardé", version: 1 },
      details: [
        { key: "ecran_pouces", display: "50 pouces" },
        { key: "wifi", display: "Oui" },
      ],
      takes_members: true,
    });
    ben = await counter.again(ben);
    expect(refused(await buying.start(ben, buying.body({ product: buying.named(kept) })))).toEqual([
      409,
      "BUYING_PLAN_LIMIT",
      { buying_plan_id: plan },
    ]);
  });
});

describe("at the same time (T24; ADR-112)", () => {
  it("one person joins once from two phones, whichever zones they send", async () => {
    const plan = idOf(planOf(await buying.started(ben)));
    const [one, other] = [buying.zones.slice(0, 1), buying.zones.slice(1, 3)];
    for (const [who, second, after] of [
      [awa, one, 200],
      [await buying.person("Koffi"), other, 409],
    ] as const) {
      const both = await Promise.all([buying.join(plan, who, one, 1), buying.join(plan, who, second, 1)]);
      expect(both.map((answer) => answer.statusCode).sort()).toEqual([200, after]);
      expect(await buying.of(plan, who)).toMatchObject({ version: 2 });
    }
    expect((await buying.counted(plan)).all).toBe(3);
  });

  it("one person's two first presses meet on their one row, and the second is judged again", async () => {
    const plan = idOf(planOf(await buying.started(ben)));
    const near = buying.zones[0] ?? "";
    let pressed: ReturnType<typeof buying.join> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      const mine = { buying_plan_id: plan, user_id: awa.id };
      await tx`INSERT INTO app.buying_plan_member
               ${tx({ ...mine, joined_at: buying.now(), version: 2, changed_at: buying.now() })}`;
      await tx`INSERT INTO app.buying_plan_member_zone ${tx({ ...mine, zone_id: near })}`;
      pressed = buying.join(plan, awa, [near], 1);
      await counter.waitingOn([me?.pid ?? 0], 1);
    });
    expect(member((await pressed) as Awaited<ReturnType<typeof buying.join>>)).toMatchObject({ version: 2 });
    expect((await buying.counted(plan)).all).toBe(2);
  });

  it("a join and a closure come one after the other, each judged at its own turn", async () => {
    const held = (id: string) => (tx: TransactionSql) => tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR UPDATE`;
    const plan = idOf(planOf(await buying.started(ben)));
    const [closed, late] = await counter.inTurn(
      held(plan),
      () => buying.close(plan, ben),
      () => buying.join(plan, awa, undefined, 1),
    );
    // Whichever the database lets go first: whoever joined was there before the end, or isn't in it.
    expect(closed.statusCode).toBe(201);
    if (late.statusCode !== 200) expect(refused(late)).toEqual([409, "STATE_CONFLICT"]);
    expect((await buying.page(plan))["interested"]).toBe(late.statusCode === 200 ? 2 : 1);
  });

  it("the clock is read once the plan is theirs: what waited past the last moment is late (T1, T55)", async () => {
    for (const act of ["join", "close"] as const) {
      const mine = planOf(await buying.started(ben, act === "join" ? {} : buying.forFamily()));
      const plan = idOf(mine);
      kit.clock.set(new Date(Date.parse(String(mine["ends_at"])) - 120_000).toISOString());
      [ben, awa] = [await counter.again(ben), await counter.again(awa)];
      kit.clock.set(new Date(Date.parse(String(mine["ends_at"])) - 1_000).toISOString());
      let answer: Promise<LightMyRequestResponse> | undefined;
      await kit.sql.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
        await tx`SELECT 1 FROM app.buying_plan WHERE id = ${plan} FOR UPDATE`;
        answer = act === "join" ? buying.join(plan, awa, undefined, 1) : buying.close(plan, ben);
        await counter.waitingOn([me?.pid ?? 0], 1);
        kit.clock.advance(1_000);
      });
      expect(refused((await answer) as LightMyRequestResponse), act).toEqual([409, "STATE_CONFLICT"]);
    }
  });

  it("somebody who may not close it makes nobody wait, and waits for nobody", async () => {
    const plan = idOf(planOf(await buying.started(ben)));
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.buying_plan WHERE id = ${plan} FOR UPDATE`;
      expect(refused(await buying.close(plan, awa))).toEqual([403, "FORBIDDEN"]);
    });
  });

  it("whoever of two hundred joined before its closure is in it, and nobody after", async () => {
    const MANY = 200;
    const plan = idOf(planOf(await buying.started(ben)));
    const people = await Promise.all(Array.from({ length: MANY }, (_, at) => buying.person(`Membre ${String(at)}`)));
    const joins = people.map((who) => buying.join(plan, who, undefined, 1));
    const closed = await buying.close(plan, ben);
    const answers = await Promise.all(joins);
    expect(closed.statusCode).toBe(201);
    const late = answers.filter((answer) => answer.statusCode !== 200);
    for (const answer of late) expect(refused(answer)).toEqual([409, "STATE_CONFLICT"]);
    const all = 1 + MANY - late.length;
    expect(await buying.page(plan)).toMatchObject({ state: "closed", interested: all });
    expect((await buying.counted(plan)).all).toBe(all);
  });
});

it("counts each person once in all, and once in each of their zones, whatever they do in whatever order (spec §8)", async () => {
  const people = [awa, await buying.person("Koffi"), await buying.person("Mariam")];
  const step = fc.record({
    who: fc.nat({ max: people.length - 1 }),
    zones: fc.subarray([0, 1, 2, 3]),
  });
  await fc.assert(
    fc.asyncProperty(fc.array(step, { maxLength: 8 }), async (steps) => {
      await kit.sql`DELETE FROM app.read_limit WHERE user_id = ANY(${people.map((one) => one.id)})`;
      const creator = await buying.person();
      const plan = idOf(planOf(await buying.started(creator)));
      const inIt = new Map<number, readonly number[]>();
      for (const { who, zones } of steps) {
        const person = people[who];
        if (zones.length === 0) {
          expect((await buying.leave(plan, person)).statusCode).toBe(204);
          inIt.delete(who);
        } else {
          await buying.joined(
            plan,
            person,
            zones.map((at) => String(buying.zones[at])),
          );
          inIt.set(who, zones);
        }
        const chosen = [...inIt.values()];
        expect(await buying.counted(plan)).toEqual({
          all: 1 + inIt.size,
          zones: [0, 1, 2, 3].map((at) => 1 + chosen.filter((some) => some.includes(at)).length),
        });
        expect((await buying.page(plan))["interested"]).toBe(1 + inIt.size);
      }
    }),
    { numRuns: 12 },
  );
});
