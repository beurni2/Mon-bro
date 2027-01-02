// The lists of Plans d'achat (listBuyingPlans, listMyBuyingPlans; B15, B32, Accueil; spec §7, §8; P04, P06; T1, T7, T9,
// T12, T17, T19, T64, T73; FQ182, FQ183; docs/plans/stage-7-api.md sections 5 and 10).
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { size } from "../catalog/published.ts";
import { Counter, idOf, made, type Person, type Who } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices } from "../pro/daily-prices.ts";
import { answered } from "../pro/planning.ts";
import { Buying, DAY_MS, planOf, refused } from "./buying.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const buying = new Buying(counter);
/** A zone no other test's plan is in, and another. */
let zone: string;
let other: string;
let ben: Person;
let awa: Person;

beforeAll(() => buying.setUp());
beforeEach(async () => {
  [zone, other] = [(await counter.area()).id, (await counter.area()).id];
  [ben, awa] = [await buying.person(), await buying.person("Awa")];
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

interface Asked {
  readonly zones?: readonly string[];
  readonly entry?: string;
  readonly cursor?: string;
  readonly limit?: number;
}
const asked = ({ zones = [], entry, cursor, limit }: Asked): string =>
  new URLSearchParams([
    ...zones.map((id) => ["zone_id", id]),
    ...(entry === undefined ? [] : [["entry_id", entry]]),
    ...(cursor === undefined ? [] : [["cursor", cursor]]),
    ...(limit === undefined ? [] : [["limit", limit.toString()]]),
  ]).toString();
const list = (what: Asked = {}, who?: Who): Promise<LightMyRequestResponse> =>
  call(kit, "GET", `/v1/buying-plans?${asked({ zones: [zone], ...what })}`, who?.access);
const listMine = (who: Who, what: Asked = {}): Promise<LightMyRequestResponse> =>
  call(kit, "GET", `/v1/me/buying-plans?${asked(what)}`, who?.access);
const items = (answer: LightMyRequestResponse) => answered(answer)["items"] as Json[];
const shown = async (what?: Asked) => items(await list(what)).map(idOf);
const mine = async (who: Who, what?: Asked) => items(await listMine(who, what)).map((item) => idOf(planOf(item)));

/** A plan of somebody new, in `zone` unless `change` says otherwise, `later` than the last. */
async function plan(change: Json = {}, who?: Person, later = 1_000): Promise<string> {
  kit.clock.advance(later);
  return idOf(planOf(await buying.started(who ?? (await buying.person()), { zone_ids: [zone], ...change })));
}
/** As Awa's account says it. */
const AS_AWA = { creator_name: "Awa" };
/** Every page of `read`, `limit` lines each, as their ids. */
async function pages(read: (at: Asked) => Promise<LightMyRequestResponse>, limit: number): Promise<string[][]> {
  const all: string[][] = [];
  for (let cursor: string | undefined, more = true; more; more = cursor !== undefined) {
    const page = answered(await read({ limit, ...(cursor === undefined ? {} : { cursor }) }));
    all.push((page["items"] as Json[]).map((item) => idOf("plan" in item ? planOf(item) : item)));
    cursor = page["next_cursor"] as string | undefined;
  }
  return all;
}

describe("the open plans of some zones (B15)", () => {
  it("are read by anyone, the newest first, each on the line its page starts with (T9, T19, T73)", async () => {
    const [first, second] = [await plan({}, ben), await plan({ zone_ids: [other, zone], desired_xof: 95_000 })];
    await buying.joined(first, awa, [zone]);
    const answer = await list();
    expect(await shown()).toEqual([second, first]);
    // The same for who started one and who joined it: nothing says it (T9).
    for (const who of [ben, awa]) expect(answered(await list({}, who))).toEqual(answered(answer));
    for (const line of items(answer)) {
      const { zones, images, server_time: time, ...page } = await buying.page(idOf(line));
      expect(line).toEqual(page);
      expect([zones, images, time].every((one) => one !== undefined)).toBe(true);
    }
    // A plan of two zones asked for is there once.
    expect(await shown({ zones: [zone, other] })).toEqual([second, first]);
    expect(await shown({ zones: [other] })).toEqual([second]);
  });

  it("are open ones, in a zone that is: none once it ended, nor where its zone closed (P06, T17)", async () => {
    const [closed, removed, ended] = [await plan({}, ben), await plan(), await plan()];
    const open = await plan({ zone_ids: [zone, other] });
    made(await buying.close(closed, ben));
    await buying.removed(removed);
    await kit.sql`UPDATE app.buying_plan SET state = 'closed', ended_at = ${buying.now()} WHERE id = ${ended}`;
    expect(await shown()).toEqual([open]);
    const turned = (active: boolean) => kit.sql`UPDATE app.zone SET active = ${active} WHERE id = ${zone}`;
    await turned(false);
    expect([await shown(), await shown({ zones: [zone, other] })]).toEqual([[], [open]]);
    await turned(true);
    const city = (active: boolean) =>
      kit.sql`UPDATE app.locality SET active = ${active} WHERE id = ${counter.cityId()}`;
    await city(false);
    try {
      expect(await shown({ zones: [zone, other] })).toEqual([]);
    } finally {
      await city(true);
    }
    kit.clock.advance(30 * DAY_MS - 1);
    expect(await shown()).toEqual([open]);
    kit.clock.advance(1);
    expect(await shown()).toEqual([]);
    expect(await shown({ zones: ["zon_nowhere"] })).toEqual([]);
  });

  it("keep one that takes nobody for now, which says so", async () => {
    const product = await buying.product();
    const id = await plan({ product: buying.named(product) });
    await buying.archived(product);
    expect(items(await list())).toMatchObject([{ id, takes_members: false }]);
  });

  it("are read at their answer's own time, though one was started or ended as it was read (T1)", async () => {
    /** The next `times` the server asks, its clock says a second before now. */
    const behind = async (times: number): Promise<void> => {
      const now = await kit.sql.begin((tx) => kit.clock.sample(tx));
      const before = { ...now, epochMicroseconds: now.epochMicroseconds - 1_000_000n };
      const clock = vi.spyOn(kit.clock, "sample");
      for (let time = 0; time < times; time += 1) clock.mockImplementationOnce(() => Promise.resolve(before));
    };
    try {
      const id = await plan({}, ben);
      await behind(1);
      expect(answered(await list())).toMatchObject({ items: [{ id }], server_time: buying.now() });
      kit.clock.advance(2_000);
      made(await buying.close(id, ben));
      // Their sign-in is checked by the clock first.
      await behind(2);
      expect(answered(await listMine(ben))).toMatchObject({
        items: [{ plan: { id, state: "closed" } }],
        server_time: buying.now(),
      });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("have one order for everyone when they were started at the same instant, whatever the page (T73)", async () => {
    const all = [await plan(), await plan({}, undefined, 0), await plan({}, undefined, 0)];
    for (const id of all) await buying.joined(id, awa, [zone]);
    const inOrder = [...all].sort();
    expect(await pages((at) => list(at), 1)).toEqual(inOrder.map((id) => [id]));
    expect(await pages((at) => listMine(awa, at), 1)).toEqual(inOrder.map((id) => [id]));
  });

  it("come by pages that miss nobody when one of them ends between two", async () => {
    const all: string[] = [];
    const [FIVE, TWO] = [5, 2];
    for (let more = 0; more < FIVE; more += 1) all.unshift(await plan());
    expect(await pages((at) => list(at), TWO)).toEqual([all.slice(0, 2), all.slice(2, 4), all.slice(4)]);
    const first = answered(await list({ limit: TWO }));
    for (const id of all.slice(0, 2)) await buying.removed(id);
    expect(await shown({ limit: TWO, cursor: first["next_cursor"] as string })).toEqual(all.slice(2, 4));
    for (const cursor of ["open", "12", ".", "1.", "x.pa_1", `${"9".repeat(18)}.pa_1`])
      expect(refused(await list({ cursor })), cursor).toEqual([422, "INVALID_REQUEST", { param: "cursor" }]);
    // A place nobody gave is one all the same, before every plan or after them all.
    expect(await shown({ cursor: `${"9".repeat(17)}.pa_1` })).toEqual(all.slice(2));
    expect(await shown({ cursor: "0.pa_1" })).toEqual([]);
  });
});

describe("those for one product (B32; T64)", () => {
  it("are for it, its family or a variant of it, as they read now, and never for its family's other one", async () => {
    const daily = new DailyPrices(counter);
    const [family, elsewhere] = [await buying.ofFamily({ attributes: [] }), await buying.ofFamily({ attributes: [] })];
    const of = { family_id: idOf(family) };
    const [exact, sibling, duplicate] = [
      await buying.product(of),
      await buying.product({ ...of, model: "Autre" }),
      await buying.product({ family_id: idOf(elsewhere), model: "Double" }),
    ];
    const any = await plan({ product: buying.named(family), details: [size(43)] });
    const [one, another] = [
      await plan({ product: buying.named(exact) }),
      await plan({ product: buying.named(sibling) }),
    ];
    const twice = await plan({ product: buying.named(duplicate) });
    await plan();
    const named = (entry: Json) => shown({ entry: idOf(entry) });
    expect(await named(exact)).toEqual([one, any]);
    expect(await named(sibling)).toEqual([another, any]);
    expect(await named(family)).toEqual([another, one, any]);
    for (const entry of [duplicate, elsewhere]) expect(await named(entry)).toEqual([twice]);
    await daily.merged(idOf(duplicate), idOf(exact));
    // What the duplicate became, by either of its names, in its new family and no longer in the old.
    for (const entry of [exact, duplicate]) expect(await named(entry)).toEqual([twice, one, any]);
    expect([await named(family), await named(elsewhere)]).toEqual([[twice, another, one, any], []]);
    expect(await shown({ entry: "var_nothing" })).toEqual([]);
    // One Studio hasn't published isn't there either, whatever its family has (T7).
    expect(await named(await buying.draft(family))).toEqual([]);
  });
});

describe("those somebody is in (Accueil; T12)", () => {
  it("are theirs alone, open ones first, then the last started or joined, with what they are in each (P04)", async () => {
    const [started, joined, left] = [await plan(AS_AWA, awa), await plan(), await plan()];
    for (const id of [left, joined]) {
      kit.clock.advance(1_000);
      await buying.joined(id, awa, [zone]);
    }
    expect((await buying.leave(left, awa)).statusCode).toBe(204);
    expect(items(await listMine(awa))).toEqual([
      { plan: items(await list()).find((line) => idOf(line) === joined), role: "member" },
      { plan: items(await list()).find((line) => idOf(line) === started), role: "creator" },
    ]);
    expect(await mine(ben)).toEqual([]);
    made(await buying.close(started, awa));
    await plan({ ...AS_AWA, product: buying.named(await buying.product()) }, awa);
    const now = await mine(awa);
    expect([now.length, now.slice(1)]).toEqual([3, [joined, started]]);
    expect(refused(await call(kit, "GET", "/v1/me/buying-plans", undefined))).toEqual([401, "UNAUTHENTICATED"]);
  });

  it("stay seven days after their end, a plan Mon Bro removed too, whatever zones close (FQ183)", async () => {
    const [closed, removed] = [await plan(AS_AWA, awa), await plan()];
    await buying.joined(removed, awa, [zone]);
    made(await buying.close(closed, awa));
    await buying.removed(removed);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone}`;
    expect(items(await listMine(awa))).toMatchObject([
      { plan: { id: removed, state: "removed" }, role: "member" },
      { plan: { id: closed, state: "closed", creator_name: "Awa" }, role: "creator" },
    ]);
    kit.clock.advance(7 * DAY_MS - 1);
    awa = await counter.again(awa);
    expect(await mine(awa)).toEqual([removed, closed]);
    kit.clock.advance(1);
    expect(await mine(awa)).toEqual([]);
  });

  it("say one is closed from its last moment, with nobody at work, and keep it seven days from then (T1, T55)", async () => {
    const [joined, later] = [await plan(), await plan()];
    await buying.joined(joined, awa, [zone]);
    kit.clock.advance(1_000);
    await buying.joined(later, awa, [zone]);
    const ends = Date.parse(String((await buying.page(joined))["ends_at"]));
    const state = async () =>
      items(await listMine(awa)).map((item) => [idOf(planOf(item)), planOf(item)["state"]] as const);
    kit.clock.set(new Date(ends - 1).toISOString());
    awa = await counter.again(awa);
    kit.clock.set(new Date(ends - 1).toISOString());
    expect(await state()).toEqual([
      [later, "open"],
      [joined, "open"],
    ]);
    kit.clock.advance(1);
    expect(await state()).toEqual([
      [later, "open"],
      [joined, "closed"],
    ]);
    kit.clock.advance(7 * DAY_MS - 1);
    awa = await counter.again(awa);
    expect(await state()).toEqual([
      [later, "closed"],
      [joined, "closed"],
    ]);
    kit.clock.advance(1);
    expect(await state()).toEqual([[later, "closed"]]);
  });

  it("come by pages over both halves", async () => {
    const all: string[] = [];
    const [SIX, TWO] = [6, 2];
    for (let more = 0; more < SIX; more += 1) {
      all.unshift(await plan());
      await buying.joined(all[0] ?? "", awa, [zone]);
    }
    const ended = [all[1] ?? "", all[4] ?? "", all[5] ?? ""];
    for (const id of ended) await buying.removed(id);
    const open = all.filter((id) => !ended.includes(id));
    expect(await pages((at) => listMine(awa, at), TWO)).toEqual([
      open.slice(0, 2),
      [...open.slice(2), ...ended.slice(0, 1)],
      ended.slice(1),
    ]);
    // One that ends between two pages is there again, among those that ended.
    const first = answered(await listMine(awa, { limit: TWO }));
    await buying.removed(open[1] ?? "");
    const cursor = first["next_cursor"] as string;
    expect(await mine(awa, { cursor })).toEqual([open[2], ended[0], open[1], ...ended.slice(1)]);
    for (const cursor of ["open", "open.12", "other.1.pa_1", "1.pa_1"])
      expect(refused(await listMine(awa, { cursor })), cursor).toEqual([422, "INVALID_REQUEST", { param: "cursor" }]);
  });
});
