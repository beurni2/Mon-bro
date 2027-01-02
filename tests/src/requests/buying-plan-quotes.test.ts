// Paying for a shop's offer from a Plan d'achat (createCampaignQuote's `buying_plan_id`, then joinCampaign; B34, B17; UX13;
// spec §8, §11, §13; P03, P04; T1, T7, T9, T10, T18, T24, T29, T33, T54; ADR-111, ADR-112; FQ181;
// docs/plans/stage-7-api.md sections 4, 6, 7 and 10). Where somebody can collect is what they said in the plan they come
// from, for that plan alone, and nothing else of the two plans meets.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining, place } from "../pro/joining.ts";
import { answered, Planning, SIMULATED, type Ready } from "../pro/planning.ts";
import { Buying, planOf, refused } from "./buying.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const buying = new Buying(counter);
/** Three zones no other test's plan is in, with Ben's plan in them, and Awa in it for the first alone. */
let zones: string[];
let id: string;
let ben: Person;
let awa: Person;
/** A shop in the first zone and one in the second, whose offers answer the plan. */
let near: string;
let far: string;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  await buying.setUp(true);
});
beforeEach(async () => {
  zones = [(await counter.area()).id, (await counter.area()).id, (await counter.area()).id];
  ben = await buying.person();
  id = idOf(planOf(await buying.started(ben, { zone_ids: zones })));
  awa = await buying.person("Awa");
  await buying.joined(id, awa, [zone()]);
  near = await answers(await shopIn(zone()));
  far = await answers(await shopIn(zone(1)));
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const zone = (at = 0): string => zones[at] ?? "";
async function shopIn(where: string): Promise<Ready> {
  const before = planning.zone;
  planning.zone = where;
  try {
    return await planning.ready(200, buying.screen);
  } finally {
    planning.zone = before;
  }
}
/** The shop's running offer answers the plan: the offer's id. */
async function answers(at: Ready): Promise<string> {
  const own = await joining.plan(at);
  made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/buying-plans/${id}/proposals`, at.owner.access, {
      payload: { campaign_id: own },
      headers: keyed(randomUUID()),
    }),
  );
  return own;
}
/** « Participer » at the offer, from the plan `from`. */
const quote = (
  campaignId: string,
  who = awa,
  from: string | null = id,
  key = randomUUID(),
  more: Json = {},
): Promise<LightMyRequestResponse> =>
  call(kit, "POST", `/v1/campaigns/${campaignId}/quotes`, who.access, {
    payload: { ...(from === null ? {} : { buying_plan_id: from }), ...more },
    headers: keyed(key),
  });
const pays = (campaignId: string, quoted: Json, who = awa, change: Json = {}) =>
  joining.pay(campaignId, who, joining.accepts(quoted, change));
/** What a quote says, without what each has of its own. */
const said = (answer: LightMyRequestResponse): Json => {
  const { id: one, ...rest } = made(answer);
  expect(one).toMatch(/^cqt_/u);
  return rest;
};
/** The offer's shop is in another zone. */
const moves = (campaignId: string, zoneId: string) => kit.sql`
  UPDATE app.branch SET zone_id = ${zoneId}, version = version + 1
  WHERE id = (SELECT branch_id FROM app.campaign WHERE id = ${campaignId})`;
const name = async (zoneId: string) =>
  (await kit.sql<{ name: string }[]>`SELECT name FROM app.zone WHERE id = ${zoneId}`)[0]?.name;
/** The quotes kept of `who`, by the plan each relies on. */
const kept = async (who = awa) =>
  (
    await kit.sql<{ plan: string | null }[]>`
    SELECT buying_plan_id AS plan FROM app.campaign_quote WHERE user_id = ${who.id} ORDER BY made_at, id`
  ).map((row) => row.plan);
/** Awa's zones for the plan; and Mes zones. */
const there = async () => ((await buying.of(id, awa))["zones"] as Json[]).map(idOf);
const own = () => kit.sql`SELECT zone_id FROM app.buyer_zone WHERE user_id = ${awa.id} ORDER BY zone_id`;

describe("a quote from a Plan d'achat (createCampaignQuote; T18; UX13)", () => {
  it("asks nothing more about a zone they accepted there, which « Payer » relies on", async () => {
    // Mes zones holds none of them: without the plan, Awa is asked.
    const alone = made(await quote(near, awa, null));
    expect(alone).toMatchObject({ outside_my_zones: true });
    expect(refused(await pays(near, alone, awa, { accepts_pickup_outside_my_zones: undefined }))).toEqual([
      422,
      "INVALID_REQUEST",
      { param: "accepts_pickup_outside_my_zones" },
    ]);
    const from = made(await quote(near));
    const { id: one, outside_my_zones: asked, ...rest } = alone;
    expect([one, asked]).not.toContain(undefined);
    expect(from).toEqual({ ...rest, id: from["id"], outside_my_zones: false });
    const joined = await pays(near, from);
    expect(joined.statusCode).toBe(202);
    expect(joined.body).not.toContain(id);
    // What was accepted stays with the place.
    expect(
      await kit.sql`
        SELECT q.buying_plan_id AS plan, q.outside_zones AS outside FROM app.participation r
        JOIN app.campaign_quote q ON q.id = r.quote_id WHERE r.id = ${idOf(place(joined.json<Json>()))}`,
    ).toEqual([{ plan: id, outside: false }]);
  });

  it("names the plan's zone they didn't accept, holds nothing, and is given once they add it", async () => {
    const before = [await own(), await there()];
    expect(before).toEqual([[], [zone()]]);
    const wanted = [409, "ZONE_NOT_ACCEPTED", { zone: { id: zone(1), name: await name(zone(1)) } }];
    const key = randomUUID();
    expect(refused(await quote(far, awa, id, key))).toEqual(wanted);
    // Backing out changes nothing: neither Mes zones, nor the plan's, nor a place.
    expect([await own(), await there()]).toEqual(before);
    expect(await kept()).toEqual([]);
    // One of Mes zones says nothing of this plan.
    await counter.choosing(awa, [zone(1)]);
    expect(refused(await quote(far))).toEqual(wanted);
    // « Ajouter … à ce plan ? », then the same press again.
    await buying.joined(id, awa, [zone(), zone(1)]);
    const quoted = made(await quote(far, awa, id, key));
    expect(quoted).toMatchObject({ outside_my_zones: false });
    expect((await pays(far, quoted)).statusCode).toBe(202);
    // Its creator's zones are all of the plan's, for good.
    expect(made(await quote(far, ben))).toMatchObject({ outside_my_zones: false });
    expect(await buying.counted(id)).toEqual({ all: 2, zones: [2, 2, 1] });
  });

  it("is the one they'd have without it whenever the plan says nothing of that offer to them (T7)", async () => {
    const koffi = await buying.person("Koffi");
    const moussa = await buying.person("Moussa");
    await buying.joined(id, moussa, [zone()]);
    await buying.leave(id, moussa);
    const other = await joining.plan(await shopIn(zone()));
    const removed = idOf(planOf(await buying.started(await buying.person(), { zone_ids: zones })));
    await buying.joined(removed, awa, [zone()]);
    await buying.removed(removed);
    const elsewhere = idOf(planOf(await buying.started(await buying.person(), { zone_ids: zones })));
    await buying.joined(elsewhere, awa, [zone()]);
    for (const [campaignId, who, from] of [
      [near, koffi, id], // Somebody who isn't in it,
      [far, koffi, id], // whatever the zone,
      [near, moussa, id], // or has left;
      [other, awa, id], // an offer that answers no plan;
      [far, awa, elsewhere], // one that answers another than theirs, whose zone they didn't accept;
      [near, awa, removed], // a plan Mon Bro removed;
      [near, awa, "pa_personne"], // and one that isn't there.
    ] as const) {
      expect(said(await quote(campaignId, who, from))).toEqual(said(await quote(campaignId, who, null)));
      expect((await kept(who)).slice(-2)).toEqual([null, null]);
    }
    // Somebody whose zone it would ask for, once Mon Bro removed that plan.
    expect(refused(await quote(far)).slice(0, 2)).toEqual([409, "ZONE_NOT_ACCEPTED"]);
    await buying.removed(id);
    expect(said(await quote(far))).toEqual(said(await quote(far, awa, null)));
  });

  it("is the one without it once the shop has left the plan's zones", async () => {
    await moves(near, buying.zones[0] ?? "");
    expect(said(await quote(near))).toEqual(said(await quote(near, awa, null)));
  });

  it("says what they have there, and that none is left, before it says a zone", async () => {
    const full = await joining.plan(await shopIn(zone(2)), {
      places: 2,
      minimum: 1,
      tiers: [
        { from: 1, unit_xof: 13_000 },
        { from: 2, unit_xof: 12_000 },
      ],
      max_each: 2,
    });
    await kit.sql`
      INSERT INTO app.buying_plan_proposal (buying_plan_id, campaign_id, answered_by, answered_at)
      SELECT ${id}, ${full}, creator_id, ${buying.now()} FROM app.buying_plan WHERE id = ${id}`;
    expect(refused(await quote(full)).slice(0, 2)).toEqual([409, "ZONE_NOT_ACCEPTED"]);
    await joining.joins(full, await buying.person("Koffi"), 2);
    expect(refused(await quote(full))).toEqual([409, "CAMPAIGN_FULL"]);
    await joining.joins(far, awa);
    expect(refused(await quote(far))).toEqual([409, "STATE_CONFLICT"]);
  });

  it("belongs to its key with the plan it names (T54)", async () => {
    const key = randomUUID();
    const first = made(await quote(near, awa, id, key));
    expect(made(await quote(near, awa, id, key))).toEqual(first);
    expect(refused(await quote(near, awa, null, key, { quantity: 1 }))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
  });
});

describe("« Payer » reads the plan again (joinCampaign; T18, T33)", () => {
  it("asks for another quote once that zone isn't theirs for the plan any more, whatever their own zones say", async () => {
    await counter.choosing(awa, [zone()]);
    for (const undo of [
      () => buying.joined(id, awa, [zone(1)]),
      () => buying.leave(id, awa),
      () => buying.removed(id),
    ]) {
      await buying.joined(id, awa, [zone(), zone(2)]);
      const quoted = made(await quote(near));
      await undo();
      expect(refused(await pays(near, quoted))).toEqual([409, "QUOTE_STALE"]);
    }
    expect(await kit.sql`SELECT 1 FROM app.participation WHERE user_id = ${awa.id}`).toHaveLength(0);
    // The next one is asked without the plan, which is gone: Mes zones answer.
    const next = made(await quote(near));
    expect(next).toMatchObject({ outside_my_zones: false });
    expect((await pays(near, next)).statusCode).toBe(202);
  });

  it("goes on once the plan closed: its offers do (P06)", async () => {
    const quoted = made(await quote(near));
    await kit.sql`UPDATE app.buying_plan SET state = 'closed', ended_at = ${buying.now()} WHERE id = ${id}`;
    expect((await pays(near, quoted)).statusCode).toBe(202);
    const koffi = await buying.person("Koffi");
    expect(made(await quote(near, koffi))).toMatchObject({ outside_my_zones: true });
  });

  it("asks for another too when the shop moved to a zone of the plan they didn't accept", async () => {
    const quoted = made(await quote(near));
    await moves(near, zone(1));
    expect(refused(await pays(near, quoted))).toEqual([409, "QUOTE_STALE"]);
    expect(refused(await quote(near)).slice(0, 2)).toEqual([409, "ZONE_NOT_ACCEPTED"]);
  });

  it("sees a zone taken out while it waited for it", async () => {
    const quoted = made(await quote(near));
    let paying: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      // As « Modifier » writes it, whose transaction is still open.
      const theirs = tx`buying_plan_id = ${id} AND user_id = ${awa.id}`;
      await tx`UPDATE app.buying_plan_member SET version = version + 1, changed_at = ${buying.now()} WHERE ${theirs}`;
      await tx`DELETE FROM app.buying_plan_member_zone WHERE ${theirs}`;
      await tx`INSERT INTO app.buying_plan_member_zone (buying_plan_id, user_id, zone_id)
               VALUES (${id}, ${awa.id}, ${zone(1)})`;
      paying = pays(near, quoted);
      await counter.waitingOn([me?.pid ?? 0], 1);
    });
    expect(refused(await (paying ?? Promise.reject(new Error("nobody paid"))))).toEqual([409, "QUOTE_STALE"]);
  });

  it("and a zone taken out meanwhile come one after the other (T24)", async () => {
    const quoted = made(await quote(near));
    const { version } = (await buying.of(id, awa)) as { version: number };
    const [changed, paid] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.buying_plan_member WHERE buying_plan_id = ${id} AND user_id = ${awa.id} FOR UPDATE`,
      () => buying.join(id, awa, [zone(1)], version),
      () => pays(near, quoted),
    );
    expect(changed.statusCode).toBe(200);
    if (paid.statusCode !== 202) expect(refused(paid)).toEqual([409, "QUOTE_STALE"]);
    expect(await there()).toEqual([zone(1)]);
  });
});

describe("interested in one, paid in the other (P03, P04; T29)", () => {
  const offer = async () => answered(await call(kit, "GET", `/v1/campaigns/${near}`, undefined));
  const mine = () => joining.mine(near, awa);

  it("counts for the shop's price once the partner confirmed the payment, and never by reading the terms", async () => {
    const interested = async () => (await buying.page(id))["interested"];
    const quoted = made(await quote(near));
    expect([(await offer())["confirmed"], await interested()]).toEqual([0, 2]);
    const taken = idOf(place((await pays(near, quoted)).json<Json>()));
    expect((await offer())["confirmed"]).toBe(0);
    await joining.confirmed(taken);
    // Awa is still in the plan, which counts who's interested, and one of the offer's buyers.
    expect([(await offer())["confirmed"], await interested()]).toEqual([1, 2]);
    expect(await there()).toEqual([zone()]);
  });

  it("keeps the place, and what was paid, when its buyer leaves the plan", async () => {
    const taken = idOf(place((await pays(near, made(await quote(near)))).json<Json>()));
    await joining.confirmed(taken);
    const before = await mine();
    expect((await buying.leave(id, awa)).statusCode).toBe(204);
    expect(await mine()).toEqual(before);
    expect((await buying.page(id))["interested"]).toBe(1);
    expect((await offer())["confirmed"]).toBe(1);
    expect(before["participation"]).toMatchObject({ state: "confirmed" });
  });
});
