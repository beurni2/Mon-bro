// The shops' side of a Plan d'achat, and the offers that answer it (listBranchBuyingPlans, getBranchBuyingPlan,
// proposeBranchCampaign, publishBranchCampaign's `buying_plan_id`, listBuyingPlanProposals and
// listMyBuyingPlanProposals; M23, B33, B34, W04; spec §7, §8, §13; P02, P06, P07; T1, T6, T7, T9, T10, T12, T18, T20, T24,
// T31, T34, T54, T65, T73; ADR-111, ADR-112; FQ175, FQ181, FQ183, FQ185; docs/plans/stage-7-api.md sections 3 to 7, 10).
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { size } from "../catalog/published.ts";
import { Counter, idOf, keyed, made, type Person, type Seller, type Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { ahead, Joining, place } from "../pro/joining.ts";
import { answered, Planning, SIMULATED, type Ready } from "../pro/planning.ts";
import { addBranch, checkApproved, patchBranch, verify } from "../pro/shops.ts";
import { Buying, DAY_MS, planOf, refused } from "./buying.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const buying = new Buying(counter);
/** Zones no other test's plan is in. */
let zones: string[];
let ben: Person;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  await buying.setUp(true);
});
beforeEach(async () => {
  zones = [(await counter.area()).id, (await counter.area()).id, (await counter.area()).id];
  ben = await buying.person();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const zone = (at = 0): string => zones[at] ?? "";
const items = (page: Json) => page["items"] as Json[];
/** A plan of Ben's in the three zones, `change` what's sent: its id. */
const plan = async (change: Json = {}, who = ben): Promise<string> =>
  idOf(planOf(await buying.started(who, { zone_ids: zones, ...change })));
/** A shop that lacks nothing, selling the screen in the zone, or `on`. */
async function shopIn(where = zone(), on: Json = buying.screen): Promise<Ready> {
  const before = planning.zone;
  planning.zone = where;
  try {
    return await planning.ready(200, on);
  } finally {
    planning.zone = before;
  }
}

const list = (at: Seller, query = "", who: Who = at.owner): Promise<LightMyRequestResponse> =>
  call(kit, "GET", `/v1/branches/${at.branchId}/buying-plans${query}`, who.access);
const open = (at: Seller, id: string, who: Who = at.owner): Promise<LightMyRequestResponse> =>
  call(kit, "GET", `/v1/branches/${at.branchId}/buying-plans/${id}`, who.access);
const page = async (at: Seller, id: string): Promise<Json> => answered(await open(at, id));
const propose = (at: Seller, id: string, campaignId: string, who: Who = at.owner, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/branches/${at.branchId}/buying-plans/${id}/proposals`, who.access, {
    payload: { campaign_id: campaignId },
    headers: keyed(key),
  });
/** The shop's running offer answers the plan: the offer's id. */
async function answers(at: Ready, id: string): Promise<string> {
  const own = await joining.plan(at);
  made(await propose(at, id, own));
  return own;
}
const offers = (id: string, query = ""): Promise<LightMyRequestResponse> =>
  call(kit, "GET", `/v1/buying-plans/${id}/proposals${query}`, undefined);
const offersFor = (id: string, who: Who, query = ""): Promise<LightMyRequestResponse> =>
  call(kit, "GET", `/v1/me/buying-plans/${id}/proposals${query}`, who?.access);
/** `who` takes a place in the offer: its id. */
const takes = async (campaignId: string, who: Person): Promise<string> =>
  idOf(place(await joining.joins(campaignId, who)));
async function buys(campaignId: string, who: Person): Promise<string> {
  const own = await takes(campaignId, who);
  await joining.confirmed(own);
  return own;
}
/** The shop cancels its offer. */
const cancelled = async (at: Seller, campaignId: string): Promise<Json> =>
  made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${campaignId}/cancellation`, at.owner.access, {
      headers: keyed(randomUUID()),
    }),
  );
/** Studio closes the zone. */
const closes = (id: string) => kit.sql`UPDATE app.zone SET active = false WHERE id = ${id}`;
/** The branch's count, everyone's, and each zone's in the plan's order. */
const figures = (of: Json) => [
  of["interested_here"],
  of["interested"],
  ...(of["zones"] as Json[]).map((one) => one["interested"]),
];
const NOT_THERE = [404, "NOT_FOUND"];

describe("the plans a shop could answer (listBranchBuyingPlans, getBranchBuyingPlan; M23; T65)", () => {
  it("say what people want, how many can go to its zone and to each other, and which of its products fits", async () => {
    const at = await shopIn();
    const id = await plan();
    for (const [name, where] of [
      ["Awa", [0, 1]],
      ["Koffi", [0]],
      ["Mariam", [2]],
    ] as const)
      await buying.joined(
        id,
        await buying.person(name),
        where.map((one) => zone(one)),
      );
    const everyone = await buying.page(id);
    const own = await page(at, id);
    const names = everyone["zones"] as Json[];
    expect(own).toEqual({
      ...Object.fromEntries(
        ["id", "product", "details", "condition", "desired_xof", "creator_name", "ends_at", "images"].map((field) => [
          field,
          everyone[field],
        ]),
      ),
      zone: names[0],
      // Ben everywhere, Awa in two zones and Koffi in one: « Le même acheteur peut compter dans plusieurs zones. »
      interested_here: 3,
      interested: 4,
      zones: [3, 2, 2].map((people, index) => ({ zone: names[index], interested: people })),
      matches: [{ registration_id: at.sells, condition: "new", variant: expect.anything() as unknown }],
      server_time: buying.now(),
    });
    const [line, ...others] = items(answered(await list(at)));
    expect(others).toEqual([]);
    const { images, interested, zones: every, matches, server_time: time, ...shared } = own;
    expect([images, interested, every, matches, time]).not.toContain(undefined);
    expect(line).toEqual({ ...shared, answered: false });
  });

  it("are the newest first, by page, and none that ended or was removed", async () => {
    const at = await shopIn();
    const ids: string[] = [];
    for (let each = 0; each < 5; each += 1) {
      kit.clock.advance(1_000);
      ids.unshift(await plan({}, await buying.person()));
    }
    const first = answered(await list(at, "?limit=2"));
    expect(items(first).map(idOf)).toEqual(ids.slice(0, 2));
    await buying.removed(ids[1] ?? "");
    const second = answered(await list(at, `?limit=2&cursor=${String(first["next_cursor"])}`));
    expect(items(second).map(idOf)).toEqual(ids.slice(2, 4));
    expect(items(answered(await list(at, `?cursor=${String(second["next_cursor"])}`))).map(idOf)).toEqual(ids.slice(4));
    expect(refused(await list(at, "?cursor=ailleurs"))).toEqual([422, "INVALID_REQUEST", { param: "cursor" }]);
    const gone = ids[1] ?? "";
    for (const id of [gone, "pa_personne"]) expect(refused(await open(at, id))).toEqual(NOT_THERE);
    // To its last moment, and not at the next, with nobody at work (T1).
    const last = Date.parse((await buying.page(ids[4] ?? ""))["ends_at"] as string);
    kit.clock.advance(last - Number(kit.clock.peek().epochMicroseconds / 1000n) - 1);
    const owner = await counter.again(at.owner);
    expect((await open(at, ids[4] ?? "", owner)).statusCode).toBe(200);
    kit.clock.advance(1);
    expect(refused(await open(at, ids[4] ?? "", owner))).toEqual(NOT_THERE);
    expect(items(answered(await list(at, "", owner))).map(idOf)).not.toContain(ids[4]);
  });

  it("are those the predicate admits it to, and no other's shop knows one is there (P02, T7)", async () => {
    const id = await plan();
    const family = idOf(planOf(made(await buying.start(ben, buying.forFamily({ zone_ids: zones })))));
    const seen = async (at: Seller): Promise<string[]> => items(answered(await list(at))).map(idOf);
    const own = await joining.plan(await shopIn());
    /** The plan isn't in its list, nor there by its id, nor to answer, either way. */
    const never = async (at: Ready, which = id) => {
      expect(await seen(at)).not.toContain(which);
      for (const answer of [await open(at, which), await propose(at, which, own)])
        expect(refused(answer)).toEqual(NOT_THERE);
      const draft = await planning.read(at, ahead(planning, 4));
      expect(refused(await planning.publish(at, { ...draft, buying_plan_id: which }))).toEqual([
        ...NOT_THERE,
        { param: "buying_plan_id" },
      ]);
    };
    // Another zone; a product of the same category; the screen another address of the same shop has.
    await never(await shopIn(buying.zones[0]));
    await never(await shopIn(zone(), await buying.product()));
    const at = await shopIn();
    expect(await seen(at)).toEqual([id]);
    const second = await addBranch(kit, at, zone(), "Annexe");
    await checkApproved(kit, second);
    const there = { ...at, branchId: second };
    await planning.supplied(there, 200, await buying.product());
    expect(await seen(there)).toEqual([]);
    expect(refused(await open(there, id))).toEqual(NOT_THERE);
    // Another size than the one asked for; then the right one.
    const small = await counter.variant({ attributes: [size(32)] }, idOf(buying.family));
    const right = await counter.variant({ attributes: [size(43)] }, idOf(buying.family));
    expect(await seen(await shopIn(zone(), small))).not.toContain(family);
    expect(await seen(await shopIn(zone(), right))).toContain(family);
    // Paused; suspended; not allowed to offer plans, which a request doesn't ask; its feature closed at its address.
    await kit.sql`UPDATE app.branch_product SET state = 'paused', version = version + 1 WHERE id = ${at.sells}`;
    expect(await seen(at)).toEqual([]);
    await kit.sql`UPDATE app.branch_product SET state = 'active', version = version + 1 WHERE id = ${at.sells}`;
    expect(await seen(at)).toEqual([id]);
    await verify(kit, at.merchantId, "approved", ["answer_requests", "confirm_daily_prices"]);
    expect(refused(await open(at, id))).toEqual(NOT_THERE);
    await verify(kit, at.merchantId, "approved", ["offer_plans"]);
    expect(await seen(at)).toEqual([id]);
    await counter.switched("buying_plans", "branch", at.branchId, false);
    expect(refused(await open(at, id))).toEqual(NOT_THERE);
    // What anyone reads is still anyone's.
    expect((await buying.read(id)).statusCode).toBe(200);
  });

  it("are for the staff who answer requests or publish offers, and nobody else's to read (T20)", async () => {
    const at = await shopIn();
    const id = await plan();
    for (const who of [await counter.manager(at), await counter.clerk(at)]) {
      expect(items(answered(await list(at, "", who))).map(idOf)).toEqual([id]);
      expect((await open(at, id, who)).statusCode).toBe(200);
    }
    for (const who of [await counter.cashier(at), await counter.finance(at)])
      for (const answer of [await list(at, "", who), await open(at, id, who)])
        expect(refused(answer)).toEqual([403, "FORBIDDEN"]);
    const elsewhere = (await shopIn()).owner;
    for (const who of [elsewhere, ben])
      for (const answer of [await list(at, "", who), await open(at, id, who)])
        expect(refused(answer)).toEqual(NOT_THERE);
    // A sales clerk reads it, and doesn't answer: that's a Plan d'offre's publication (M23).
    const own = await joining.plan(at);
    expect(refused(await propose(at, id, own, await counter.clerk(at)))).toEqual([403, "FORBIDDEN"]);
    expect((await propose(at, id, own, await counter.manager(at))).statusCode).toBe(201);
  });
});

describe("how many still want it (ADR-112; T10, T12)", () => {
  it("leaves out who has paid for an offer that answers the plan, until they have it no more", async () => {
    const [at, rival] = [await shopIn(), await shopIn(zone(1))];
    const id = await plan();
    const [awa, koffi] = [await buying.person("Awa"), await buying.person("Koffi")];
    await buying.joined(id, awa, [zone(), zone(1)]);
    await buying.joined(id, koffi, [zone()]);
    const before = [3, 3, 3, 2, 1];
    expect(figures(await page(at, id))).toEqual(before);
    // An offer that answers no plan is its buyers' own business.
    const other = await joining.plan(await shopIn(zone(1)));
    await buys(other, awa);
    expect(figures(await page(at, id))).toEqual(before);
    const offer = await answers(rival, id);
    // Nor that another shop answered (T10).
    const seen = await open(at, id);
    expect(answered(seen)).not.toHaveProperty("answer");
    expect(seen.body).not.toContain(offer);
    expect(items(answered(await list(at)))).toMatchObject([{ id, answered: false }]);
    const taken = await takes(offer, awa);
    // Being paid is between them and that shop: no figure says so (T10).
    expect(figures(await page(at, id))).toEqual(before);
    await joining.confirmed(taken);
    expect(figures(await page(at, id))).toEqual([2, 2, 2, 1, 1]);
    expect(items(answered(await list(at))).map((line) => line["interested_here"])).toEqual([2]);
    // Everyone still reads who's in the plan: Awa is (spec §8).
    expect(await buying.page(id)).toMatchObject({ interested: 3, proposals: 1 });
    made(
      await call(kit, "POST", `/v1/participations/${taken}/cancellation`, awa.access, { headers: keyed(randomUUID()) }),
    );
    expect(figures(await page(at, id))).toEqual(before);
    // Paid again, then the shop cancels the offer: they want it again from that decision, whatever the worker has done.
    await buys(offer, awa);
    expect(figures(await page(at, id))).toEqual([2, 2, 2, 1, 1]);
    await cancelled(rival, offer);
    expect(figures(await page(at, id))).toEqual(before);
    await buying.leave(id, koffi);
    expect(figures(await page(at, id))).toEqual([2, 2, 2, 2, 1]);
  });

  it("says nothing of its creator having bought, in any answer a shop reads (T9)", async () => {
    const [at, rival] = [await shopIn(), await shopIn(zone(1))];
    const id = await plan();
    await buying.joined(id, await buying.person("Awa"), [zone()]);
    const offer = await answers(rival, id);
    const read = async () => {
      const { server_time: one, ...own } = await page(at, id);
      const { server_time: two, ...lines } = answered(await list(at));
      expect([one, two]).not.toContain(undefined);
      return { own, lines, theirs: figures(await page(rival, id)) };
    };
    const before = await read();
    await buys(offer, ben);
    expect(await read()).toEqual(before);
  });

  it("leaves out a zone that closed, in the count as in the list", async () => {
    const at = await shopIn();
    const id = await plan();
    await buying.joined(id, await buying.person("Awa"), [zone(2)]);
    expect(figures(await page(at, id))).toEqual([1, 2, 1, 1, 2]);
    await closes(zone(2));
    expect(figures(await page(at, id))).toEqual([1, 1, 1, 1]);
    await closes(zone());
    expect(refused(await open(at, id))).toEqual(NOT_THERE);
  });
});

describe("answering with an offer that runs (proposeBranchCampaign; FQ185; ADR-111)", () => {
  it("lists it among the plan's offers from then, changes nothing of it, and is given once at a time", async () => {
    const at = await shopIn();
    const id = await plan();
    const own = await joining.plan(at);
    const terms = async () => {
      const { server_time: time, ...kept } = answered(await planning.page(at, own));
      expect(time).toBeDefined();
      return kept;
    };
    const before = await terms();
    expect((await page(at, id))["matches"]).toMatchObject([{ campaign: { id: own, can_answer: true } }]);
    const key = randomUUID();
    const answer = await propose(at, id, own, at.owner, key);
    expect(made(answer)).toMatchObject({
      id,
      answer: { campaign_id: own, answered_at: buying.now() },
      matches: [{ campaign: { id: own, can_answer: false } }],
    });
    expect(await terms()).toEqual(before);
    expect(items(answered(await list(at)))).toMatchObject([{ id, answered: true }]);
    expect(await buying.page(id)).toMatchObject({ proposals: 1 });
    expect(items(answered(await offers(id))).map(idOf)).toEqual([own]);
    // The same key answers what it answered; another asks again, and the address has one already (T54).
    expect(made(await propose(at, id, own, at.owner, key))).toEqual(answer.json());
    expect(refused(await propose(at, id, own))).toEqual([409, "STATE_CONFLICT"]);
    // Under that key a plan that isn't there is still missing (T7), and another that is, another command's (T54).
    expect(refused(await propose(at, "pa_personne", own, at.owner, key))).toEqual(NOT_THERE);
    const more = await plan({ creator_name: "Koffi" }, await buying.person("Koffi"));
    expect(refused(await propose(at, more, own, at.owner, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const another = await joining.plan({
      ...at,
      sells: (await planning.supplied(at, 200, await buying.product())).sells,
    });
    expect(refused(await propose(at, id, another, at.owner, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(
      await kit.sql`
        SELECT payload FROM app.outbox_event WHERE event_type = 'buying_plan.answered' AND aggregate_id = ${id}`,
    ).toEqual([{ payload: { buying_plan_id: id, campaign_id: own, branch_id: at.branchId } }]);
    // Once it has ended another may come.
    await cancelled(at, own);
    expect(await page(at, id)).not.toHaveProperty("answer");
    const next = await answers(at, id);
    expect(items(answered(await offers(id))).map(idOf)).toEqual([next]);
  });

  it("refuses an offer of something else, a stopped one, one that closed, and one that isn't the branch's", async () => {
    const at = await shopIn();
    const id = await plan();
    const named = { param: "campaign_id" };
    const rival = await joining.plan(await shopIn());
    for (const campaignId of [rival, "pl_personne"])
      expect(refused(await propose(at, id, campaignId))).toEqual([...NOT_THERE, named]);
    const other = await planning.supplied(at, 200, await buying.product());
    const something = await joining.plan(other);
    expect(refused(await propose(at, id, something))).toEqual([409, "STATE_CONFLICT", named]);
    const own = await joining.plan(at);
    const admin = await operator(kit, "admin");
    const decide = (decision: string) =>
      call(kit, "POST", `/v1/studio/campaigns/${own}/decisions`, admin.access, {
        payload: { decision, reason: "Photo à vérifier" },
        headers: keyed(randomUUID()),
      });
    made(await decide("stop"));
    expect((await page(at, id))["matches"]).toMatchObject([{ campaign: { id: own, can_answer: false } }]);
    expect(refused(await propose(at, id, own))).toEqual([409, "STATE_CONFLICT", named]);
    made(await decide("resume"));
    const keyless = await propose(at, id, own, at.owner, null);
    expect(refused(keyless)).toEqual([422, "INVALID_REQUEST", { param: "Idempotency-Key" }]);
    await cancelled(at, own);
    expect(refused(await propose(at, id, own))).toEqual([409, "STATE_CONFLICT", named]);
    expect((await page(at, id))["matches"]).toEqual([
      { registration_id: at.sells, condition: "new", variant: expect.anything() as unknown },
    ]);
  });

  it("waits for a shop that moved, or that Mon Bro holds back, until its offer takes buyers again", async () => {
    const at = await shopIn();
    const id = await plan();
    const own = await joining.plan(at);
    /** Whether the page offers it, and it's refused when it doesn't. */
    const may = async (): Promise<unknown> => {
      const [match] = (await page(at, id))["matches"] as Json[];
      const { can_answer: can } = match?.["campaign"] as Json;
      if (can === false)
        expect(refused(await propose(at, id, own))).toEqual([409, "STATE_CONFLICT", { param: "campaign_id" }]);
      return can;
    };
    expect(await may()).toBe(true);
    await verify(kit, at.merchantId, "restricted", ["offer_plans"]);
    expect(await may()).toBe(false);
    await verify(kit, at.merchantId, "approved", ["offer_plans"]);
    expect(await may()).toBe(true);
    await counter.switched("offer_plans", "branch", at.branchId, false);
    expect(await may()).toBe(false);
    await counter.switched("offer_plans", "branch", at.branchId, true);
    expect(await may()).toBe(true);
    const address = "Rue de la Chance";
    expect((await patchBranch(kit, at.owner.access, at.branchId, { address })).statusCode).toBe(200);
    expect(await may()).toBe(false);
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${own}/address`, at.owner.access, {
        payload: { address },
        headers: keyed(randomUUID()),
      }),
    );
    expect((await propose(at, id, own)).statusCode).toBe(201);
  });

  it("is refused once the plan closed, and the offers given before go on (P06)", async () => {
    const [at, late] = [await shopIn(), await shopIn(zone(1))];
    const id = await plan();
    const own = await joining.plan(at);
    const key = randomUUID();
    const answer = await propose(at, id, own, at.owner, key);
    const other = await joining.plan(late);
    made(await buying.close(id, ben));
    expect(refused(await propose(late, id, other))).toEqual(NOT_THERE);
    // Its own answer, sent again after the connection dropped, is the one it got (T54).
    expect(made(await propose(at, id, own, at.owner, key))).toEqual(made(answer));
    expect(refused(await open(at, id))).toEqual(NOT_THERE);
    expect(items(answered(await offers(id))).map(idOf)).toEqual([own]);
    await buys(own, await buying.person("Awa"));
    expect(await buying.page(id)).toMatchObject({ state: "closed", proposals: 1 });
  });
});

describe("answering with a new offer (publishBranchCampaign)", () => {
  it("publishes it and lists it among the plan's offers, together", async () => {
    const at = await shopIn();
    const id = await plan();
    const draft = await planning.read(at, ahead(planning, 4));
    const key = randomUUID();
    const answer = await planning.publish(at, { ...draft, buying_plan_id: id }, key);
    const own = idOf(made(answer));
    expect(items(answered(await offers(id))).map(idOf)).toEqual([own]);
    expect(await page(at, id)).toMatchObject({ answer: { campaign_id: own, answered_at: buying.now() } });
    expect(made(await planning.publish(at, { ...draft, buying_plan_id: id }, key))).toEqual(answer.json());
    expect(answered(await offers(id))["total"]).toBe(1);
  });

  it("says what stops the answer before what stops the offer, and writes neither", async () => {
    const at = await shopIn();
    const id = await plan();
    const named = { param: "buying_plan_id" };
    await answers(at, id);
    const published = async () => (await kit.sql`SELECT 1 FROM app.campaign WHERE branch_id = ${at.branchId}`).length;
    const before = await published();
    // Its other product is no answer, and the one it has answered already: both before its own offer of it (FQ175).
    const draft = await planning.read(at, ahead(planning, 4));
    expect(refused(await planning.publish(at, { ...draft, buying_plan_id: id }))).toEqual([...NOT_THERE, named]);
    expect(refused(await planning.publish(at, { ...draft, registration_id: at.sells, buying_plan_id: id }))).toEqual([
      409,
      "STATE_CONFLICT",
      named,
    ]);
    // Before its address may not publish either, which another refusal says.
    await counter.switched("offer_plans", "branch", at.branchId, false);
    const again = { ...draft, registration_id: at.sells };
    expect(refused(await planning.publish(at, again))).toEqual([409, "STATE_CONFLICT"]);
    expect(refused(await planning.publish(at, { ...again, buying_plan_id: id }))).toEqual([
      409,
      "STATE_CONFLICT",
      named,
    ]);
    // And before the units another shop lacks. That one may answer: terms it hasn't read write neither.
    const next = await shopIn();
    const read = await planning.read(next, ahead(planning, 4));
    const lacking = { ...read, terms: { ...(read["terms"] as Json), places: 201 } };
    expect(refused(await planning.publish(next, { ...lacking, buying_plan_id: id }))).toEqual([
      409,
      "STOCK_CONFLICT",
      { available: 200 },
    ]);
    expect(refused(await planning.publish(next, { ...lacking, buying_plan_id: "pa_personne" }))).toEqual([
      ...NOT_THERE,
      named,
    ]);
    expect(refused(await planning.publish(next, { ...read, terms_hash: "0".repeat(64), buying_plan_id: id }))).toEqual([
      409,
      "PREVIEW_STALE",
    ]);
    expect(await published()).toBe(before);
    expect(answered(await offers(id))["total"]).toBe(1);
  });
});

describe("the offers that answer a plan (listBuyingPlanProposals, listMyBuyingPlanProposals; B33, B34, W04; T73)", () => {
  it("are in the order the shops answered, by page, with how many there are", async () => {
    const id = await plan();
    const given: string[] = [];
    for (const where of [0, 2, 1]) {
      kit.clock.advance(1_000);
      given.push(await answers(await shopIn(zone(where)), id));
    }
    const first = answered(await offers(id, "?limit=2"));
    expect([items(first).map(idOf), first["total"]]).toEqual([given.slice(0, 2), 3]);
    const second = answered(await offers(id, `?limit=2&cursor=${String(first["next_cursor"])}`));
    expect([items(second).map(idOf), second["total"]]).toEqual([given.slice(2), 3]);
    expect(second).not.toHaveProperty("next_cursor");
    // Each as « Bons plans » shows it.
    const everywhere = answered(
      await call(kit, "GET", `/v1/campaigns?${zones.map((one) => `zone_id=${one}`).join("&")}`, undefined),
    );
    const byId = new Map(items(everywhere).map((line) => [idOf(line), line]));
    for (const line of [...items(first), ...items(second)]) expect(line).toEqual(byId.get(idOf(line)));
    for (const wrong of ["?cursor=ailleurs", "?cursor=1.", `?cursor=${"9".repeat(18)}.pl_x`])
      for (const answer of [await offers(id, wrong), await offersFor(id, ben, wrong)])
        expect(refused(answer)).toEqual([422, "INVALID_REQUEST", { param: "cursor" }]);
    // The plan first, whatever the page asked for (T7).
    for (const query of ["", "?cursor=ailleurs"])
      for (const answer of [await offers("pa_personne", query), await offersFor("pa_personne", ben, query)])
        expect(refused(answer)).toEqual(NOT_THERE);
  });

  it("say to each whether the shop is in their zones, and where their own place stands (T9, T18)", async () => {
    const id = await plan();
    const awa = await buying.person("Awa");
    await buying.joined(id, awa, [zone()]);
    const near = await answers(await shopIn(), id);
    kit.clock.advance(1_000);
    const far = await answers(await shopIn(zone(1)), id);
    const read = async (who: Person) =>
      items(answered(await offersFor(id, who))).map(({ campaign, ...own }) => [idOf(campaign as Json), own]);
    expect(await read(awa)).toEqual([
      [near, { in_my_zones: true }],
      [far, { in_my_zones: false }],
    ]);
    expect(await read(ben)).toEqual([near, far].map((offer) => [offer, { in_my_zones: true }]));
    const koffi = await buying.person("Koffi");
    expect(await read(koffi)).toEqual([near, far].map((offer) => [offer, {}]));
    const own = await takes(far, awa);
    expect((await read(awa))[1]).toEqual([far, { in_my_zones: false, participation_state: "paying" }]);
    await joining.confirmed(own);
    expect((await read(awa))[1]).toEqual([far, { in_my_zones: false, participation_state: "confirmed" }]);
    expect(await read(koffi)).toEqual([near, far].map((offer) => [offer, {}]));
    made(
      await call(kit, "POST", `/v1/participations/${own}/cancellation`, awa.access, { headers: keyed(randomUUID()) }),
    );
    expect((await read(awa))[1]).toEqual([far, { in_my_zones: false }]);
    // The lines are everyone's.
    expect(items(answered(await offersFor(id, awa))).map((line) => line["campaign"])).toEqual(
      items(answered(await offers(id))),
    );
  });

  it("go on once the plan is removed, for whoever is in it alone (T7)", async () => {
    const id = await plan();
    const awa = await buying.person("Awa");
    await buying.joined(id, awa, [zone()]);
    const own = await answers(await shopIn(), id);
    await buying.removed(id);
    for (const answer of [await offers(id), await offersFor(id, await buying.person("Koffi"))])
      expect(refused(answer)).toEqual(NOT_THERE);
    for (const who of [ben, awa])
      expect(items(answered(await offersFor(id, who))).map((line) => idOf(line["campaign"] as Json))).toEqual([own]);
    expect((await call(kit, "GET", `/v1/campaigns/${own}`, undefined)).statusCode).toBe(200);
  });

  it("leave out one whose shop's page isn't public any more", async () => {
    const id = await plan();
    const at = await shopIn();
    await answers(at, id);
    await verify(kit, at.merchantId, "rejected", []);
    expect(answered(await offers(id))).toMatchObject({ items: [], total: 0 });
    expect(await buying.page(id)).toMatchObject({ proposals: 0 });
  });
});

describe("what the answers change of a plan for those in it (FQ183; B15, Accueil)", () => {
  const mine = async (who: Person): Promise<Json[]> =>
    items(answered(await call(kit, "GET", "/v1/me/buying-plans", who.access)));

  it("is when the last shop they can go to answered", async () => {
    const id = await plan();
    const awa = await buying.person("Awa");
    await buying.joined(id, awa, [zone()]);
    expect((await mine(awa))[0]).not.toHaveProperty("last_proposal_at");
    await answers(await shopIn(zone(1)), id);
    expect((await mine(awa))[0]).not.toHaveProperty("last_proposal_at");
    expect((await mine(ben))[0]).toMatchObject({ last_proposal_at: buying.now() });
    kit.clock.advance(60_000);
    const at = await shopIn();
    await answers(at, id);
    const when = buying.now();
    for (const who of [awa, ben])
      expect((await mine(who))[0]).toMatchObject({ last_proposal_at: when, plan: { proposals: 2 } });
  });

  it("is that an ended plan stays among theirs, named, while one of its offers is open", async () => {
    const id = await plan();
    const at = await shopIn();
    // Open for twelve days: past the seven an ended plan keeps its name without it.
    const own = await joining.plan(at, ahead(planning, 12));
    made(await propose(at, id, own));
    made(await buying.close(id, ben));
    kit.clock.advance(8 * DAY_MS);
    ben = await counter.again(ben);
    expect(await mine(ben)).toMatchObject([{ plan: { id, state: "closed", creator_name: "Ben", proposals: 1 } }]);
    await cancelled({ ...at, owner: await counter.again(at.owner) }, own);
    expect(await mine(ben)).toEqual([]);
    expect(await buying.page(id)).not.toHaveProperty("creator_name");
  });
});

describe("two at once (T24)", () => {
  const held = (id: string) => (tx: TransactionSql) => tx`SELECT 1 FROM app.buying_plan WHERE id = ${id} FOR UPDATE`;

  it("gives a plan one answer of an address, whoever of its staff comes first", async () => {
    const id = idOf(planOf(made(await buying.start(ben, buying.forFamily({ zone_ids: zones })))));
    const [one, two] = [
      await counter.variant({ attributes: [size(43)], ...(await buying.photo()) }, idOf(buying.family)),
      await counter.variant({ attributes: [size(43)], ...(await buying.photo()) }, idOf(buying.family)),
    ];
    const at = await shopIn(zone(), one);
    const own = await joining.plan(at);
    const draft = await planning.read(await planning.supplied(at, 200, two), ahead(planning, 4));
    expect((await page(at, id))["matches"]).toHaveLength(2);
    const [proposed, published] = await counter.inTurn(
      held(id),
      () => propose(at, id, own),
      () => planning.publish(at, { ...draft, buying_plan_id: id }),
    );
    expect([proposed.statusCode, published.statusCode].sort()).toEqual([201, 409]);
    expect(answered(await offers(id))["total"]).toBe(1);
    const [count] = await kit.sql<{ offers: number }[]>`
      SELECT count(*)::int AS offers FROM app.campaign WHERE branch_id = ${at.branchId}`;
    expect(count?.offers).toBe(published.statusCode === 201 ? 2 : 1);
  });

  it("answers nothing once the plan's last moment went by while the answer waited (T1)", async () => {
    const id = await plan();
    const end = Date.parse((await buying.page(id))["ends_at"] as string);
    kit.clock.advance(end - Number(kit.clock.peek().epochMicroseconds / 1000n) - 10 * 60_000);
    const [at, late] = [await shopIn(), await shopIn(zone(1))];
    const own = await joining.plan(at);
    const draft = await planning.read(late, ahead(planning, 4));
    expect(kit.clock.peek().epochMicroseconds / 1000n).toBeLessThan(BigInt(end));
    const [proposed, published] = await counter.inTurn(
      held(id),
      () => propose(at, id, own),
      () => planning.publish(late, { ...draft, buying_plan_id: id }),
      () => {
        kit.clock.set(new Date(end).toISOString());
      },
    );
    expect(refused(proposed)).toEqual(NOT_THERE);
    expect(refused(published)).toEqual([...NOT_THERE, { param: "buying_plan_id" }]);
    expect(answered(await offers(id))["total"]).toBe(0);
  });

  it("lets an offer be cancelled and proposed in one order or the other, never listed once it ended", async () => {
    const at = await shopIn();
    const id = await plan();
    const own = await joining.plan(at);
    const [ended, proposed] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.campaign WHERE id = ${own} FOR UPDATE`,
      () => cancelled(at, own),
      () => propose(at, id, own),
    );
    expect(ended).toMatchObject({ state: "cancelled" });
    if (proposed.statusCode !== 201)
      expect(refused(proposed)).toEqual([409, "STATE_CONFLICT", { param: "campaign_id" }]);
    expect(answered(await offers(id))["total"]).toBe(0);
  });

  it("lets a plan close and a shop answer in one order or the other, never both as if it were open", async () => {
    const at = await shopIn();
    const id = await plan();
    const own = await joining.plan(at);
    const [closed, proposed] = await counter.inTurn(
      held(id),
      () => buying.close(id, ben),
      () => propose(at, id, own),
    );
    expect(closed.statusCode).toBe(201);
    expect([201, 404]).toContain(proposed.statusCode);
    expect(answered(await offers(id))["total"]).toBe(proposed.statusCode === 201 ? 1 : 0);
    expect(await buying.page(id)).toMatchObject({ state: "closed" });
  });
});
