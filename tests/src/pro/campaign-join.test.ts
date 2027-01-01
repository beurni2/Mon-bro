// Joining a Plan d'offre (createCampaignQuote, joinCampaign, and what a buyer reads of their place; B17, B20; spec §11,
// §13; F01, F02, A11; T1, T3, T7, T9, T10, T18, T32 to T35, T37, T44, T54; FQ25, FQ143; docs/plans/stage-6-join.md). The
// partner is never called here: what becomes of a payment is its own word's (../money). Who reads each in each state is
// ../privacy/matrix.ts's.
import { randomUUID } from "node:crypto";
import { fakeEmbedding, lockSwitches, type PartnerAdapter, workOnce } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Counter, idOf, items, keyed, made, type Person } from "../counter/counter.ts";
import { call, Places, uid } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { confirmPlace, givePlace, payPlace, plantEnd } from "./campaign-rows.ts";
import { ahead, Joining, joined, place } from "./joining.ts";
import { answered, FOUNDERS, Planning, said, SIMULATED, type Ready } from "./planning.ts";
import { verify } from "./shops.ts";

/** The server's partner, whose networks and kind a test may change for itself. */
const partner: { -readonly [Field in keyof PartnerAdapter]: PartnerAdapter[Field] } = { ...SIMULATED };
const kit = makeKit({ partner });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);

const MINUTE = 60_000;
/** Two places, and the price falls with the second. */
const PAIR: Json = {
  places: 2,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
  ],
};
let at: Ready;
let buyers: Person[] = [];
const buyer = (index: number) => (): Person => {
  const person = buyers[index];
  if (person === undefined) throw new Error("campaign-join: too few buyers");
  return person;
};
const [awa, moussa, binta] = [buyer(0), buyer(1), buyer(2)];

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
beforeEach(async () => {
  // Three buyers of the test's own, and the shop's owner in a session that lasts it: a number gets five codes an hour.
  kit.clock.advance(20 * MINUTE);
  buyers = [];
  for (let index = 0; index < 3; index += 1) buyers.push(await counter.shopper([planning.zone]));
  at = { ...at, owner: await counter.again(at.owner) };
});
afterEach(() => void Object.assign(partner, SIMULATED));
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const page = async (planId: string): Promise<Json> =>
  answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
const shopPage = async (planId: string, of = at): Promise<Json> => answered(await planning.page(of, planId));
/** Confirmed, being paid, free, as the plan's shop reads them (T37). */
const numbers = async (planId: string) => {
  const { confirmed, being_paid: paying, free } = await shopPage(planId);
  return [confirmed, paying, free];
};
/** How many places, orders and payments there are for the plan. */
const written = async (planId: string) => {
  const [row] = await kit.sql<{ places: number; orders: number; payments: number }[]>`
    SELECT count(DISTINCT r.id)::int AS places, count(DISTINCT o.id)::int AS orders, count(p.id)::int AS payments
    FROM app.participation r LEFT JOIN app.paid_order o ON o.id = r.order_id LEFT JOIN app.payment p ON p.order_id = o.id
    WHERE r.campaign_id = ${planId}`;
  return [row?.places, row?.orders, row?.payments];
};
/** Everyone signed in again: a session lasts fifteen minutes. */
async function signed(): Promise<void> {
  at = { ...at, owner: await counter.again(at.owner) };
  const back: Person[] = [];
  for (const person of buyers) back.push(await counter.again(person));
  buyers = back;
}
/** The clock moves to `instant`, `before` it by that many milliseconds, with everyone signed in again on the way. */
async function until(instant: unknown, before = 0): Promise<void> {
  const to = Date.parse(String(instant)) - before;
  const left = () => to - Date.parse(planning.now());
  kit.clock.advance(left() - 8 * MINUTE);
  await signed();
  kit.clock.advance(left());
}
/** The page of a shop's plans is no longer public: its file waits for more information. */
const unpublished = (of: Ready) => verify(kit, of.merchantId, "needs_information");
/** What a phone sends of a quote it no longer has: someone who has their place gets it whatever this says. */
const LOST: Json = {
  quote_id: uid("cqt"),
  terms_hash: "0".repeat(64),
  network_id: "reseau_a",
  accepts_maximum_xof: 1,
  accepts_terms: true,
};
/** « Annuler le plan », by its owner. */
const cancelled = (planId: string, of = at) =>
  call(kit, "POST", `/v1/branches/${of.branchId}/campaigns/${planId}/cancellation`, of.owner.access, {
    headers: keyed(randomUUID()),
  });
/** Holds the plan's row, which « Payer » and each of its ends take. */
const theRow = (planId: string) => (tx: TransactionSql) =>
  tx`SELECT 1 FROM app.campaign WHERE id = ${planId} FOR NO KEY UPDATE`;
/** The worker takes the plan's close before any other job: what it did, as its log line says. */
async function closes(planId: string): Promise<unknown> {
  const taken = await kit.sql`
    UPDATE app.job SET run_at = '2020-01-01T00:00:00Z'
    WHERE kind = 'campaign.close' AND subject_id = ${planId} AND state = 'queued'`;
  if (taken.count !== 1) throw new Error("campaign-join: no close is queued");
  const lines: string[] = [];
  const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };
  await workOnce(deps, { log: { write: (line) => void lines.push(line) } });
  const line = JSON.parse(lines[0] ?? "{}") as Json;
  if (line["kind"] !== "campaign.close")
    throw new Error(`campaign-join: the worker did something else, ${lines.join("")}`);
  return line["outcome"];
}

describe("what joining commits to (createCampaignQuote; B17; T33)", () => {
  it("says the plan's own terms, ten minutes, and holds nothing", async () => {
    const planId = await joining.plan(at);
    const own = await page(planId);
    const quote = await joining.quoted(planId, awa());
    const { terms_hash: hash } = (
      await kit.sql<{ terms_hash: string }[]>`SELECT terms_hash FROM app.campaign WHERE id = ${planId}`
    )[0] ?? { terms_hash: "" };
    expect(quote).toEqual({
      id: quote["id"],
      campaign_id: planId,
      shop: own["shop"],
      terms_hash: hash,
      simulated: true,
      currency: "XOF",
      quantity: 1,
      kind: "deposit",
      due_now_xof: 3_000,
      fees_now_xof: 0,
      total_now_xof: 3_000,
      provisional_xof: 13_000,
      maximum_xof: 13_000,
      balance: { now_xof: 10_000, most_xof: 10_000 },
      networks: [{ id: "reseau_a", name: "Réseau A" }],
      pickup: own["pickup"],
      outside_my_zones: false,
      cancel_before: own["cancel_before"],
      expires_at: planning.now(10 * MINUTE),
      server_time: planning.now(),
    });
    expect(await numbers(planId)).toEqual([0, 0, 30]);
    expect(await written(planId)).toEqual([0, 0, 0]);
    // The whole price is paid online: nothing's left at pickup, whatever the final price (T32).
    const full = await joining.quoted(await joining.plan(at, { upfront: "full", deposit_xof: undefined }), awa());
    expect(full).toMatchObject({ kind: "full", total_now_xof: 13_000, balance: { now_xof: 0, most_xof: 0 } });
  });

  it("lasts until the close when that's sooner, and is dropped a minute after it's over", async () => {
    const planId = await joining.plan(at, ahead(planning, 2));
    const first = await joining.quoted(planId, awa());
    await until((await page(planId))["closes_at"], 4 * MINUTE);
    const last = await joining.quoted(planId, awa());
    expect(last["expires_at"]).toBe((await page(planId))["closes_at"]);
    const kept = await kit.sql<{ id: string }[]>`SELECT id FROM app.campaign_quote WHERE campaign_id = ${planId}`;
    expect(kept.map(({ id }) => id)).toEqual([last["id"]]);
    expect(idOf(first)).not.toBe(idOf(last));
    // One that ended less than a minute ago may still be read by a « Payer » on its way.
    const other = await joining.plan(at);
    const [one, two] = [await joining.quoted(other, awa()), await joining.quoted(other, moussa())];
    await until(one["expires_at"], -59_999);
    for (const who of [awa(), moussa()]) await joining.quoted(other, who);
    kit.clock.advance(1);
    await joining.quoted(other, awa());
    const left = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.campaign_quote WHERE id = ANY(${[idOf(one), idOf(two)]})`;
    expect(left.map(({ id }) => id)).toEqual([idOf(two)]);
  });

  it("waits for nobody who is paying, nor for a payment being confirmed", async () => {
    const own = await planning.ready(30);
    const planId = await joining.plan(own);
    const quote = await joining.quoted(planId, awa());
    let paying: ReturnType<typeof joining.pay> | undefined;
    await kit.sql.begin(async (tx) => {
      // « Payer » has the plan's row, and waits for its shop's file.
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT 1 FROM app.verification WHERE merchant_id = ${own.merchantId} FOR NO KEY UPDATE`;
      paying = joining.pay(planId, awa(), joining.accepts(quote));
      await counter.waitingOn([me?.pid ?? 0], 1);
      expect((await joining.quote(planId, moussa())).statusCode).toBe(201);
    });
    if (paying === undefined) throw new Error("campaign-join: nobody paid");
    const placeId = idOf(place(joined(await paying)));
    await kit.sql.begin(async (tx) => {
      await confirmPlace(tx, placeId, await kit.clock.sample(tx));
      expect((await joining.quote(planId, binta())).statusCode).toBe(201);
    });
  });

  it("is refused by a plan that takes nobody, whatever the reason, and says no more (A14)", async () => {
    const planId = await joining.plan(at);
    const refused = async () => said(await joining.quote(planId, awa()));
    for (const key of ["offer_plans", "paid_joins"]) {
      await counter.switched(key, "zone", planning.zone, false);
      expect(await refused(), key).toEqual([409, "STATE_CONFLICT"]);
      await counter.switched(key, "zone", planning.zone, true);
    }
    const opens = planning.now(3_600_000);
    const later = await joining.plan(at, { opens_at: opens });
    await until(opens, 1);
    expect(said(await joining.quote(later, awa()))).toEqual([409, "STATE_CONFLICT"]);
    kit.clock.advance(1);
    expect((await joining.quote(later, awa())).statusCode).toBe(201);
    await until((await page(planId))["closes_at"]);
    expect(await refused()).toEqual([409, "STATE_CONFLICT"]);
  });

  it("nor by one whose shop lacks a unit or is restricted, or that its shop cancelled: and « Payer » says the same", async () => {
    const [own, ended] = [await planning.ready(30), await joining.plan(at)];
    const planId = await joining.plan(own);
    const [before, other] = [await joining.quoted(planId, awa()), await joining.quoted(ended, awa())];
    const refused = async (of: string, quote: Json, why: string) => {
      expect(said(await joining.quote(of, awa())), why).toEqual([409, "STATE_CONFLICT"]);
      expect(said(await joining.pay(of, awa(), joining.accepts(quote))), why).toEqual([409, "STATE_CONFLICT"]);
    };
    expect((await cancelled(ended)).statusCode).toBe(201);
    await refused(ended, other, "cancelled");
    await verify(kit, own.merchantId, "restricted", []);
    await refused(planId, before, "restricted");
    await verify(kit, own.merchantId, "approved", ["offer_plans"]);
    await planning.move(own, planning.fan, { reason: "discrepancy", quantity: 1, note: "Carton mouillé" });
    await refused(planId, before, "a unit missing");
    await planning.move(own, planning.fan, { reason: "received", quantity: 1 });
    expect(joined(await joining.pay(planId, awa(), joining.accepts(before)))["resumed"]).toBe(false);
  });

  it("takes no made-up money for a real plan, nor real money for a made-up one (T44)", async () => {
    const madeUp = await joining.plan(at);
    const quote = await joining.quoted(madeUp, awa());
    partner.simulated = false;
    const real = await joining.plan(at);
    const own = await joining.quoted(real, awa());
    expect(own["simulated"]).toBe(false);
    const refused = async (planId: string, its: Json) => {
      expect(said(await joining.quote(planId, awa()))).toEqual([409, "STATE_CONFLICT"]);
      expect(said(await joining.pay(planId, awa(), joining.accepts(its)))).toEqual([409, "STATE_CONFLICT"]);
    };
    await refused(madeUp, quote);
    partner.simulated = true;
    await refused(real, own);
    expect([await written(madeUp), await written(real)]).toEqual([
      [0, 0, 0],
      [0, 0, 0],
    ]);
  });

  it("answers a plan that isn't there, or whose shop isn't public, alike, and a guest first (T7)", async () => {
    const planId = await joining.plan(at);
    const quote = await joining.quoted(planId, awa());
    expect(said(await joining.quote(planId, undefined))).toEqual([401, "UNAUTHENTICATED"]);
    expect(said(await joining.pay(planId, undefined, joining.accepts(quote)))).toEqual([401, "UNAUTHENTICATED"]);
    const none = uid("pl");
    for (const answer of [
      await joining.quote(none, awa()),
      await joining.quote(none, awa(), null),
      await joining.pay(none, awa(), joining.accepts(quote)),
    ])
      expect(said(answer)).toEqual([404, "NOT_FOUND"]);
    expect(said(await joining.quote(planId, awa(), null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    // A shop whose page isn't public has no plan for a buyer without a place in it.
    const own = await planning.ready(40);
    const hidden = await joining.plan(own);
    const held = await joining.quoted(hidden, awa());
    await unpublished(own);
    for (const answer of [
      await joining.quote(hidden, awa()),
      await joining.pay(hidden, awa(), joining.accepts(held)),
      await call(kit, "GET", `/v1/campaigns/${hidden}`, undefined),
      await call(kit, "GET", `/v1/me/campaigns/${hidden}`, awa().access),
    ])
      expect(said(answer)).toEqual([404, "NOT_FOUND"]);
  });
});

describe("« Payer » (joinCampaign; B17; T32 to T34)", () => {
  it("holds a place for five minutes with one payment, and confirms nothing (F01, A11)", async () => {
    const planId = await joining.plan(at);
    const quote = await joining.quoted(planId, awa());
    const answer = joined(await joining.pay(planId, awa(), joining.accepts(quote)));
    const own = place(answer);
    expect(answer).toEqual({
      participation: {
        id: own["id"],
        campaign_id: planId,
        quantity: 1,
        state: "paying",
        held_until: planning.now(5 * MINUTE),
        payment_id: own["payment_id"],
        payment_state: "pending",
        paid_xof: 0,
        fees_xof: 0,
        can_cancel: true,
        refund_owed_xof: 0,
        refunded_xof: 0,
      },
      resumed: false,
      server_time: planning.now(),
    });
    expect(await numbers(planId)).toEqual([0, 1, 29]);
    // Everyone else reads the confirmed ones and nothing of those being paid (T10).
    expect(await page(planId)).toMatchObject({ confirmed: 0, full_for_now: false, provisional_xof: 13_000 });
    expect(Object.keys(await page(planId))).not.toContain("being_paid");

    // The order keeps what they accepted (T59, T72), and its payment is the partner's to be asked for.
    const [order] = await kit.sql<Json[]>`
      SELECT o.source, o.state, o.user_id, o.branch_id, o.variant_id = c.variant_id AS its_product, o.payment_model, o.maximum_xof::int, o.due_now_xof::int,
             o.buyer_fees_xof::int, r.quote_id, r.network
      FROM app.participation r JOIN app.paid_order o ON o.id = r.order_id JOIN app.campaign c ON c.id = r.campaign_id
      WHERE r.id = ${idOf(own)}`;
    expect(order).toEqual({
      source: "campaign",
      state: "open",
      user_id: awa().id,
      branch_id: at.branchId,
      its_product: true,
      payment_model: "deposit",
      maximum_xof: 13_000,
      due_now_xof: 3_000,
      buyer_fees_xof: 0,
      quote_id: idOf(quote),
      network: "reseau_a",
    });
    const jobs = await kit.sql`
      SELECT 1 FROM app.job WHERE kind = 'payment.follow' AND subject_id = ${String(own["payment_id"])}`;
    expect(jobs).toHaveLength(1);
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ANY(${[idOf(own), String(own["payment_id"])]})
      ORDER BY event_type`;
    expect(events.map(({ event_type: type, payload }) => [type, payload])).toEqual([
      ["participation.held", { campaign_id: planId }],
      ["payment.started", { payment_id: own["payment_id"] }],
    ]);

    // Their payment names the plan; their plan, and the plans they're in, their place.
    const payment = answered(await call(kit, "GET", `/v1/payment-attempts/${String(own["payment_id"])}`, awa().access));
    expect(payment).toMatchObject({ campaign_id: planId, state: "pending", amount_xof: 3_000, has_place: false });
    expect((await joining.mine(planId, awa()))["participation"]).toEqual(own);
    const listed = items(await joining.running(awa()));
    expect(listed.map((line) => [idOf(line["campaign"] as Json), place(line)])).toContainEqual([planId, own]);
    // Nobody else's place is ever theirs to read (T9).
    expect(await joining.mine(planId, moussa())).not.toHaveProperty("participation");
    expect(items(await joining.running(moussa())).map((line) => idOf(line["campaign"] as Json))).not.toContain(planId);
  });

  it("gives back the same place and the same payment, whatever presses again (F01, T54)", async () => {
    const planId = await joining.plan(at);
    const [quote, other] = [await joining.quoted(planId, awa()), await joining.quoted(planId, awa())];
    const key = randomUUID();
    const first = await joining.pay(planId, awa(), joining.accepts(quote), key);
    const own = place(joined(first));
    // The same command again is answered as it was.
    kit.clock.advance(1_000);
    expect(joined(await joining.pay(planId, awa(), joining.accepts(quote), key))).toEqual(first.json());
    expect(said(await joining.pay(planId, awa(), joining.accepts(other), key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    // From another phone, whatever it sends: a quote of its own, one already used, or one that's nobody's.
    for (const body of [
      joining.accepts(other),
      joining.accepts(quote),
      joining.accepts(quote, { quote_id: uid("cqt") }),
    ])
      expect(joined(await joining.pay(planId, awa(), body))).toEqual({
        participation: own,
        resumed: true,
        server_time: planning.now(),
      });
    expect(said(await joining.quote(planId, awa()))).toEqual([409, "STATE_CONFLICT"]);
    expect(await written(planId)).toEqual([1, 1, 1]);
  });

  it("makes one place and one payment of two presses at the same instant (F01)", async () => {
    const planId = await joining.plan(at);
    const [one, two] = [await joining.quoted(planId, awa()), await joining.quoted(planId, awa())];
    const answers = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.campaign WHERE id = ${planId} FOR NO KEY UPDATE`,
      async () => joined(await joining.pay(planId, awa(), joining.accepts(one))),
      async () => joined(await joining.pay(planId, awa(), joining.accepts(two))),
    );
    expect(answers.map((answer) => answer["resumed"])).toEqual([false, true]);
    expect(place(answers[1])).toEqual(place(answers[0]));
    expect(await written(planId)).toEqual([1, 1, 1]);
  });

  it("gives the last place to one buyer, and never says that to whoever has one (F02, T37)", async () => {
    const planId = await joining.plan(at, PAIR);
    await joining.confirmed(idOf(place(await joining.joins(planId, binta()))));
    // Two hundred times (F02); what each of them then reads, the first ten.
    for (let round = 0; round < 200; round += 1) {
      // An account takes so many turns in ten minutes (./read-limits.ts), and a session lasts fifteen.
      if (round % 20 === 19) {
        kit.clock.advance(15 * MINUTE);
        await signed();
      }
      const [one, two] = await Promise.all([joining.quoted(planId, awa()), joining.quoted(planId, moussa())]);
      const answers = await Promise.all([
        joining.pay(planId, awa(), joining.accepts(one)),
        joining.pay(planId, moussa(), joining.accepts(two)),
      ]);
      expect(answers.map(({ statusCode }) => statusCode).sort(), String(round)).toEqual([202, 409]);
      const [first, second] = answers;
      const [has, hasNot] = first.statusCode === 202 ? [first, second] : [second, first];
      expect(said(hasNot)).toEqual([409, "CAMPAIGN_FULL"]);
      if (round < 10) {
        expect(await numbers(planId)).toEqual([1, 1, 0]);
        expect(await page(planId)).toMatchObject({ full_for_now: true });
        const [winner, loser] = has === first ? [awa(), moussa()] : [moussa(), awa()];
        expect(said(await joining.quote(planId, loser))).toEqual([409, "CAMPAIGN_FULL"]);
        expect(said(await joining.quote(planId, winner))).toEqual([409, "STATE_CONFLICT"]);
      }
      // As when their money came too late and went back: it isn't a try (FQ174).
      await joining.ended(idOf(place(joined(has))), "no_place");
    }
    expect(await numbers(planId)).toEqual([1, 0, 1]);
    expect(await written(planId)).toEqual([201, 201, 201]);
    // And with the two there at once for certain, whichever comes first.
    for (const [first, second] of [
      [awa(), moussa()],
      [moussa(), awa()],
    ] as const) {
      const [one, two] = [await joining.quoted(planId, first), await joining.quoted(planId, second)];
      const [won, lost] = await counter.inTurn(
        theRow(planId),
        () => joining.pay(planId, first, joining.accepts(one)),
        () => joining.pay(planId, second, joining.accepts(two)),
      );
      expect([won.statusCode, said(lost)]).toEqual([202, [409, "CAMPAIGN_FULL"]]);
      await joining.ended(idOf(place(joined(won))), "payment_failed");
    }
  }, 90_000);

  it("and its cancellation by the shop: a place taken just before ends with the plan, and none is after", async () => {
    const [first, second] = [await joining.plan(at), await joining.plan(at)];
    const [one, two] = [await joining.quoted(first, awa()), await joining.quoted(second, awa())];
    const [paid, kept] = await counter.inTurn(
      theRow(first),
      () => joining.pay(first, awa(), joining.accepts(one)),
      () => cancelled(first),
    );
    expect([paid.statusCode, kept.statusCode]).toEqual([202, 201]);
    expect(place(await joining.mine(first, awa()))).toMatchObject({ state: "ended", ended_because: "plan_cancelled" });
    const [gone, late] = await counter.inTurn(
      theRow(second),
      () => cancelled(second),
      () => joining.pay(second, awa(), joining.accepts(two)),
    );
    expect([gone.statusCode, said(late)]).toEqual([201, [409, "STATE_CONFLICT"]]);
    expect([await written(first), await written(second)]).toEqual([
      [1, 1, 1],
      [0, 0, 0],
    ]);
  });

  it("and its close: one pressed just before it, whose turn comes at it, takes no place (T1, T3)", async () => {
    const own = await planning.ready(30);
    const planId = await joining.plan(own);
    await until((await page(planId))["closes_at"], 1);
    const quote = await joining.quoted(planId, awa());
    const [late, outcome] = await counter.inTurn(
      theRow(planId),
      () => joining.pay(planId, awa(), joining.accepts(quote)),
      () => {
        kit.clock.advance(1);
        return closes(planId);
      },
    );
    expect([said(late), outcome]).toEqual([[409, "STATE_CONFLICT"], "unsuccessful"]);
    expect(await written(planId)).toEqual([0, 0, 0]);
  });

  it("and what its shop loses meanwhile: a unit, its permission, or its place in the buyer's zone (T18)", async () => {
    const far = (await counter.area()).id;
    const losses: readonly (readonly [string, (own: Ready) => Promise<unknown>, string])[] = [
      [
        "branch_stock",
        (own) => planning.move(own, planning.fan, { reason: "discrepancy", quantity: 1, note: "Carton mouillé" }),
        "STATE_CONFLICT",
      ],
      ["verification", (own) => verify(kit, own.merchantId, "restricted", []), "STATE_CONFLICT"],
      [
        "branch",
        async (own) => {
          await kit.sql`UPDATE app.branch SET zone_id = ${far} WHERE id = ${own.branchId}`;
        },
        "QUOTE_STALE",
      ],
    ];
    for (const [table, loses, code] of losses) {
      const own = await planning.ready(30);
      const planId = await joining.plan(own);
      const quote = await joining.quoted(planId, awa());
      const theirs = {
        branch_stock: (tx: TransactionSql) => tx`branch_id = ${own.branchId}`,
        verification: (tx: TransactionSql) => tx`merchant_id = ${own.merchantId}`,
        branch: (tx: TransactionSql) => tx`id = ${own.branchId}`,
      }[table];
      if (theirs === undefined) throw new Error(`campaign-join: nothing of ${table}`);
      const [, late] = await counter.inTurn(
        (tx) => tx`SELECT 1 FROM ${tx(`app.${table}`)} WHERE ${theirs(tx)} FOR UPDATE`,
        () => loses(own),
        () => joining.pay(planId, awa(), joining.accepts(quote)),
      );
      expect(said(late), table).toEqual([409, code]);
      expect(await written(planId), table).toEqual([0, 0, 0]);
    }
  });

  it("and « Paid joins » turned off by Studio: whichever comes first is whole before the other", async () => {
    const [first, second] = [await joining.plan(at), await joining.plan(at)];
    const [one, two] = [await joining.quoted(first, awa()), await joining.quoted(second, awa())];
    const off = () => counter.switched("paid_joins", "zone", planning.zone, false);
    const [paid] = await counter.inTurn(theRow(first), () => joining.pay(first, awa(), joining.accepts(one)), off);
    expect(joined(paid)["resumed"]).toBe(false);
    await counter.switched("paid_joins", "zone", planning.zone, true);
    const [, late] = await counter.inTurn(
      (tx) => lockSwitches(tx, "shared"),
      off,
      () => joining.pay(second, awa(), joining.accepts(two)),
    );
    expect(said(late)).toEqual([409, "STATE_CONFLICT"]);
    expect(await written(second)).toEqual([0, 0, 0]);
    await counter.switched("paid_joins", "zone", planning.zone, true);
  });

  it("holds nothing for an acceptance that isn't the quote's, and names it (T18, A11)", async () => {
    const far = (await counter.area()).id;
    const stranger = await counter.shopper([far]);
    const planId = await joining.plan(at);
    const quote = await joining.quoted(planId, stranger);
    expect(quote["outside_my_zones"]).toBe(true);
    const cases: readonly (readonly [Json, string])[] = [
      [{ accepts_maximum_xof: 12_000 }, "accepts_maximum_xof"],
      [{ accepts_maximum_xof: 13_001 }, "accepts_maximum_xof"],
      [{ network_id: "reseau_b" }, "network_id"],
      [{ accepts_pickup_outside_my_zones: undefined }, "accepts_pickup_outside_my_zones"],
      [{ accepts_terms: undefined }, "accepts_terms"],
      [{ accepts_terms: false }, "accepts_terms"],
    ];
    for (const [change, param] of cases)
      expect(said(await joining.pay(planId, stranger, joining.accepts(quote, change))), param).toEqual([
        422,
        "INVALID_REQUEST",
        param,
      ]);
    expect(await written(planId)).toEqual([0, 0, 0]);
    // The quote still holds, and the acceptance is for this plan alone.
    expect(joined(await joining.pay(planId, stranger, joining.accepts(quote)))["resumed"]).toBe(false);
    const zones = await kit.sql<{ zone_id: string }[]>`
      SELECT zone_id FROM app.buyer_zone WHERE user_id = ${stranger.id}`;
    expect(zones.map((zone) => zone.zone_id)).toEqual([far]);
  });

  it("orders at the highest price the buyer accepted, whatever a quote says since (ADR-085, T33)", async () => {
    const planId = await planning.older(at, FOUNDERS);
    const quote = await joining.quoted(planId, awa());
    expect(quote).toMatchObject({ maximum_xof: 14_000, provisional_xof: 14_000 });
    // Read a moment before the highest price became the one at the minimum: it named the first.
    const older = uid("cqt");
    await kit.sql`
      INSERT INTO app.campaign_quote (id, campaign_id, user_id, terms_hash, maximum_xof, due_now_xof, buyer_fees_xof,
                                      provisional_xof, networks, outside_zones, made_at, expires_at)
      SELECT ${older}, campaign_id, user_id, terms_hash, 15000, due_now_xof, buyer_fees_xof,
             15000, networks, outside_zones, made_at, expires_at
      FROM app.campaign_quote WHERE id = ${idOf(quote)}`;
    const refused = await joining.pay(planId, awa(), joining.accepts(quote, { quote_id: older }));
    expect(said(refused)).toEqual([422, "INVALID_REQUEST", "accepts_maximum_xof"]);
    const accepted = joining.accepts(quote, { quote_id: older, accepts_maximum_xof: 15_000 });
    const own = place(joined(await joining.pay(planId, awa(), accepted)));
    const [order] = await kit.sql`
      SELECT o.maximum_xof::int, o.due_now_xof::int FROM app.participation r JOIN app.paid_order o ON o.id = r.order_id
      WHERE r.id = ${idOf(own)}`;
    expect(order).toEqual({ maximum_xof: 15_000, due_now_xof: 3_000 });
  });

  it("asks for another quote when this one isn't theirs, isn't the plan's, was used, is over or is no longer true", async () => {
    const [planId, another] = [await joining.plan(at), await joining.plan(at)];
    const stale = async (who: Person, body: Json, of = planId) => {
      expect(said(await joining.pay(of, who, body))).toEqual([409, "QUOTE_STALE"]);
    };
    const quote = await joining.quoted(planId, awa());
    await stale(moussa(), joining.accepts(quote));
    await stale(awa(), joining.accepts(quote), another);
    await stale(awa(), joining.accepts(quote, { quote_id: uid("cqt") }));
    await stale(awa(), joining.accepts(quote, { terms_hash: "0".repeat(64) }));
    // Used by a place that has ended since.
    await joining.ended(
      idOf(place(joined(await joining.pay(planId, awa(), joining.accepts(quote))))),
      "payment_failed",
    );
    await stale(awa(), joining.accepts(quote));
    // At its last moment, then at its end (T3).
    const next = await joining.quoted(planId, awa());
    await until(next["expires_at"]);
    await stale(awa(), joining.accepts(next));
    const last = await joining.quoted(planId, awa());
    await until(last["expires_at"], 1);
    expect(joined(await joining.pay(planId, awa(), joining.accepts(last)))["resumed"]).toBe(false);
    // They left the shop's zone since: nobody asked them to accept that pickup.
    const moving = await counter.shopper([planning.zone]);
    const before = await joining.quoted(planId, moving);
    await kit.sql`DELETE FROM app.buyer_zone WHERE user_id = ${moving.id}`;
    await counter.choosing(moving, [(await counter.area()).id]);
    await stale(moving, joining.accepts(before));
    // The partner no longer takes payments from the network they chose.
    const [from] = [await joining.quoted(planId, moussa())];
    partner.collectionNetworks = [{ id: "reseau_b", name: "Réseau B" }];
    await stale(moussa(), joining.accepts(from));
    expect((await joining.quoted(planId, moussa()))["networks"]).toEqual([{ id: "reseau_b", name: "Réseau B" }]);
    expect(await written(another)).toEqual([0, 0, 0]);
  });

  it("is refused by a plan that takes nobody any more, after the quote", async () => {
    const planId = await joining.plan(at);
    const quote = await joining.quoted(planId, awa());
    await counter.switched("paid_joins", "zone", planning.zone, false);
    expect(said(await joining.pay(planId, awa(), joining.accepts(quote)))).toEqual([409, "STATE_CONFLICT"]);
    await counter.switched("paid_joins", "zone", planning.zone, true);
    // The last moment before the close, and the close (T3).
    await until((await page(planId))["closes_at"], 1);
    const [one, two] = [await joining.quoted(planId, awa()), await joining.quoted(planId, moussa())];
    expect(joined(await joining.pay(planId, awa(), joining.accepts(one)))["resumed"]).toBe(false);
    kit.clock.advance(1);
    expect(said(await joining.pay(planId, moussa(), joining.accepts(two)))).toEqual([409, "STATE_CONFLICT"]);
  });
});

/** What « Payer » or a quote is refused with, and how long to wait when it says. */
const refusedWith = (answer: LightMyRequestResponse): unknown[] => {
  const { code, retry_after_seconds: wait } = answer.json<Json>();
  return wait === undefined ? [answer.statusCode, code] : [answer.statusCode, code, wait];
};

describe("places taken and not paid (FQ174)", () => {
  const tries = async (planId: string, who: () => Person, because: "payment_failed" | "buyer_cancelled") =>
    joining.ended(idOf(place(await joining.joins(planId, who()))), because);

  it("are three in a plan, then none for an hour, which the answer counts", async () => {
    const [planId, other] = [await joining.plan(at, PAIR), await joining.plan(at, PAIR)];
    const spare = await joining.quoted(planId, awa());
    await tries(planId, awa, "payment_failed");
    await tries(planId, awa, "buyer_cancelled");
    kit.clock.advance(4 * MINUTE);
    await tries(planId, awa, "payment_failed");
    // The same for a quote and for « Payer », and nothing was written.
    expect(refusedWith(await joining.quote(planId, awa()))).toEqual([409, "PLACE_LIMIT", 3_600]);
    expect(refusedWith(await joining.pay(planId, awa(), joining.accepts(spare)))).toEqual([409, "PLACE_LIMIT", 3_600]);
    expect(await written(planId)).toEqual([3, 3, 3]);
    // Theirs alone, and this plan's alone.
    await joining.joins(planId, moussa());
    await joining.joins(other, awa());
    kit.clock.advance(50 * MINUTE);
    await signed();
    kit.clock.advance(10 * MINUTE - 1);
    expect(refusedWith(await joining.quote(planId, awa()))).toEqual([409, "PLACE_LIMIT", 1]);
    kit.clock.advance(1);
    // From then on, three more.
    for (let count = 0; count < 3; count += 1) await tries(planId, awa, "payment_failed");
    expect(refusedWith(await joining.quote(planId, awa()))).toEqual([409, "PLACE_LIMIT", 3_600]);
  });

  it("aren't those an hour apart, those that were paid, nor those whose money came too late", async () => {
    const planId = await joining.plan(at);
    for (let count = 0; count < 4; count += 1) {
      await tries(planId, awa, "payment_failed");
      kit.clock.advance(60 * MINUTE);
      await signed();
    }
    await joining.quoted(planId, awa());
    for (let count = 0; count < 4; count += 1)
      await joining.ended(idOf(place(await joining.joins(planId, moussa()))), "no_place");
    for (let count = 0; count < 4; count += 1) {
      const placeId = idOf(place(await joining.joins(planId, binta())));
      await joining.confirmed(placeId);
      made(
        await call(kit, "POST", `/v1/participations/${placeId}/cancellation`, binta().access, {
          headers: keyed(randomUUID()),
        }),
      );
    }
    await joining.joins(planId, moussa());
    await joining.joins(planId, binta());
  });

  it("are two at once, whatever their plans: one paid, given back or past its five minutes makes room", async () => {
    const plans = [
      await joining.plan(at),
      await joining.plan(at),
      await joining.plan(at),
      await joining.plan(at),
      await joining.plan(at),
      await joining.plan(at),
    ] as const;
    const [one, two, three, four, five, six] = plans;
    const first = idOf(place(await joining.joins(one, awa())));
    const second = idOf(place(await joining.joins(two, awa())));
    expect(refusedWith(await joining.quote(three, awa()))).toEqual([409, "PLACE_LIMIT"]);
    // Their own are read back as ever (F01).
    expect(await joining.joins(three, moussa())).toMatchObject({ resumed: false });
    expect(refusedWith(await joining.quote(one, awa()))).toEqual([409, "STATE_CONFLICT"]);
    await joining.confirmed(first);
    await joining.joins(three, awa());
    expect(refusedWith(await joining.quote(four, awa()))).toEqual([409, "PLACE_LIMIT"]);
    await joining.ended(second, "buyer_cancelled");
    await joining.joins(four, awa());
    expect(refusedWith(await joining.quote(five, awa()))).toEqual([409, "PLACE_LIMIT"]);
    kit.clock.advance(5 * MINUTE);
    // Still looked into, and holding nobody up any more (T35).
    await joining.joins(five, awa());
    await joining.joins(six, awa());
  });

  it("aren't those of a plan that has ended since, which nobody pays for any more", async () => {
    const [one, two, three] = [await joining.plan(at), await joining.plan(at), await joining.plan(at)];
    await joining.joins(one, awa());
    await joining.joins(two, awa());
    expect(refusedWith(await joining.quote(three, awa()))).toEqual([409, "PLACE_LIMIT"]);
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${two}/cancellation`, at.owner.access, {
        headers: keyed(randomUUID()),
      }),
    );
    await joining.joins(three, awa());
  });

  it("are counted one after the other, from two phones at once (T24)", async () => {
    const plans = [await joining.plan(at), await joining.plan(at), await joining.plan(at)] as const;
    await joining.joins(plans[0], awa());
    const quotes = [await joining.quoted(plans[1], awa()), await joining.quoted(plans[2], awa())] as const;
    const answers = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${awa().id} FOR NO KEY UPDATE`,
      () => joining.pay(plans[1], awa(), joining.accepts(quotes[0])),
      () => joining.pay(plans[2], awa(), joining.accepts(quotes[1])),
    );
    // Whichever the database lets go first.
    const [won, lost] = answers.sort((one, other) => one.statusCode - other.statusCode);
    expect([won.statusCode, refusedWith(lost)]).toEqual([202, [409, "PLACE_LIMIT"]]);
  });

  it("nor asked about without end: sixty turns in ten minutes, and an answer already given takes none", async () => {
    const planId = await joining.plan(at);
    const key = randomUUID();
    const first = made(await joining.quote(planId, awa(), key));
    const paid = joining.accepts(first);
    for (let count = 1; count < 59; count += 1) await joining.quoted(planId, awa());
    const pressed = randomUUID();
    const own = joined(await joining.pay(planId, awa(), paid, pressed));
    expect(refusedWith(await joining.quote(planId, awa()))).toEqual([429, "RATE_LIMITED", 600]);
    expect(refusedWith(await joining.pay(planId, awa(), paid))).toEqual([429, "RATE_LIMITED", 600]);
    expect(made(await joining.quote(planId, awa(), key))).toEqual(first);
    expect(joined(await joining.pay(planId, awa(), paid, pressed))).toEqual(own);
    await joining.quoted(planId, moussa());
    kit.clock.advance(10 * MINUTE);
    expect(refusedWith(await joining.quote(planId, awa()))).toEqual([409, "STATE_CONFLICT"]);
  }, 30_000);
});

describe("the shop's own people (FQ174)", () => {
  it("take no place in its plan, whatever their work there, and may in any other shop's", async () => {
    const other = await planning.ready(50);
    const [planId, theirs] = [await joining.plan(at), await joining.plan(other)];
    const before = await joining.quoted(planId, awa());
    const grant = async (ends: string | null) => {
      const now = planning.now();
      await kit.sql`
        INSERT INTO app.staff_grant ${kit.sql({
          ...{ id: uid("stg"), merchant_id: at.merchantId, branch_id: at.branchId, user_id: awa().id, role: "cashier" },
          ...{ starts_at: now, ends_at: ends, created_at: now, updated_at: now },
        })}`;
    };
    await grant(planning.now(4 * MINUTE));
    for (const who of [at.owner, awa()])
      expect(refusedWith(await joining.quote(planId, who))).toEqual([403, "FORBIDDEN"]);
    expect(refusedWith(await joining.pay(planId, awa(), joining.accepts(before)))).toEqual([403, "FORBIDDEN"]);
    expect(await written(planId)).toEqual([0, 0, 0]);
    await joining.joins(theirs, at.owner);
    await joining.joins(theirs, awa());
    // Once they've left it, they're a buyer like any other; and whoever has a place keeps it if they're hired since.
    kit.clock.advance(4 * MINUTE);
    const own = place(await joining.joins(planId, awa()));
    await grant(null);
    expect((await joining.mine(planId, awa()))["participation"]).toEqual(own);
    expect(joined(await joining.pay(planId, awa(), LOST))).toMatchObject({ resumed: true });
    expect(refusedWith(await joining.quote(planId, awa()))).toEqual([409, "STATE_CONFLICT"]);
  });
});

describe("a place, as time passes (T35; FQ25)", () => {
  it("is free for others at the end of its five minutes, and still being checked for its buyer", async () => {
    const planId = await joining.plan(at, PAIR);
    await joining.joins(planId, binta());
    const own = place(await joining.joins(planId, awa()));
    kit.clock.advance(5 * MINUTE - 1);
    expect([(await joining.mine(planId, awa()))["participation"], await numbers(planId)]).toEqual([own, [0, 2, 0]]);
    kit.clock.advance(1);
    const checking: Json = { ...own, state: "checking" };
    delete checking["held_until"];
    expect([(await joining.mine(planId, awa()))["participation"], await numbers(planId)]).toEqual([
      checking,
      [0, 0, 2],
    ]);
    // They may have paid: no second payment starts, and nothing says that nothing was taken.
    expect(said(await joining.quote(planId, awa()))).toEqual([409, "STATE_CONFLICT"]);
    const others = [moussa(), await counter.shopper([planning.zone])];
    for (const other of others) await joining.joins(planId, other);
    expect(await numbers(planId)).toEqual([0, 2, 0]);
    const again = joined(await joining.pay(planId, awa(), LOST));
    expect([again["resumed"], place(again)["state"]]).toEqual([true, "checking"]);
    // Ten minutes after it started, its payment reads as to be checked.
    kit.clock.advance(5 * MINUTE);
    expect((await joining.mine(planId, awa()))["participation"]).toMatchObject({ payment_state: "to_verify" });
  });

  it("may be left until the instant the plan says, which can come before its close (T3)", async () => {
    const planId = await joining.plan(at, { ...ahead(planning, 2), cancel_before: planning.now(3_600_000) });
    const before = (await page(planId))["cancel_before"];
    await until(before, 1);
    const [paying, paid] = [place(await joining.joins(planId, awa())), place(await joining.joins(planId, moussa()))];
    await joining.confirmed(idOf(paid));
    const may = async (who: Person) => {
      const its = place(await joining.mine(planId, who));
      return [its["state"], its["can_cancel"], its["back_if_cancelled_xof"]];
    };
    expect([paying["can_cancel"], await may(moussa())]).toEqual([true, ["confirmed", true, 3_000]]);
    kit.clock.advance(1);
    expect([await may(awa()), await may(moussa())]).toEqual([
      ["paying", false, undefined],
      ["confirmed", false, undefined],
    ]);
    expect(await page(planId)).toMatchObject({ state: "open", confirmed: 1 });
  });

  it("stays its buyer's whatever becomes of the plan's shop, and of the plan for others (FQ143)", async () => {
    const own = await planning.ready(40);
    const planId = await joining.plan(own);
    await joining.joins(planId, awa());
    const closesAt = (await page(planId))["closes_at"];
    await unpublished(own);
    expect(said(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined))).toEqual([404, "NOT_FOUND"]);
    expect(said(await call(kit, "GET", `/v1/me/campaigns/${planId}`, moussa().access))).toEqual([404, "NOT_FOUND"]);
    expect(await joining.mine(planId, awa())).toMatchObject({
      campaign: { suspended: true, confirmed: 0 },
      participation: { state: "paying" },
    });
    expect(joined(await joining.pay(planId, awa(), LOST))["resumed"]).toBe(true);
    // From the close, what the partner did isn't known; nobody leaves any more.
    await until(closesAt);
    expect(await joining.mine(planId, awa())).toMatchObject({
      campaign: { state: "verifying" },
      participation: { state: "checking", can_cancel: false },
    });
    expect(joined(await joining.pay(planId, awa(), LOST))["resumed"]).toBe(true);
  });

  it("waits for a payment that isn't settled, though its place has ended, then takes a new quote (T35)", async () => {
    const planId = await joining.plan(at);
    const own = place(await joining.joins(planId, awa()));
    await joining.ended(idOf(own), "buyer_cancelled", true);
    expect((await joining.mine(planId, awa()))["participation"]).toMatchObject({
      state: "ended",
      ended_because: "buyer_cancelled",
      payment_state: "pending",
      can_cancel: false,
    });
    expect(await numbers(planId)).toEqual([0, 0, 30]);
    expect(said(await joining.quote(planId, awa()))).toEqual([409, "STATE_CONFLICT"]);
    const [spare] = [joining.accepts(await joining.quoted(planId, moussa()))];
    expect(said(await joining.pay(planId, awa(), spare))).toEqual([409, "STATE_CONFLICT"]);
    await kit.sql`
      UPDATE app.payment SET state = 'failed', settled_at = ${planning.now()}, updated_at = ${planning.now()},
                             version = version + 1 WHERE id = ${String(own["payment_id"])}`;
    const next = await joining.joins(planId, awa());
    expect([next["resumed"], place(next)["id"] === own["id"]]).toEqual([false, false]);
    expect(await written(planId)).toEqual([2, 2, 2]);
    // The plans they're in say it once, with the place they have.
    const lines = items(await joining.running(awa())).filter((line) => idOf(line["campaign"] as Json) === planId);
    expect(lines.map((line) => place(line)["id"])).toEqual([place(next)["id"]]);
  });
});

describe("the places that are paid (T28, T37)", () => {
  it("bring the price down for everyone, and each buyer reads what they paid", async () => {
    const planId = await joining.plan(at, { ...PAIR, places: 3 });
    const own = place(await joining.joins(planId, awa()));
    await joining.confirmed(idOf(own));
    expect(await numbers(planId)).toEqual([1, 0, 2]);
    expect(await page(planId)).toMatchObject({
      confirmed: 1,
      provisional_xof: 15_000,
      next: { missing: 1, unit_xof: 12_000 },
      balance: { now_xof: 12_000, most_xof: 12_000 },
    });
    const second = place(await joining.joins(planId, moussa()));
    // One that's only being paid moves no price.
    expect(await page(planId)).toMatchObject({ confirmed: 1, provisional_xof: 15_000 });
    await joining.confirmed(idOf(second));
    expect(await page(planId)).toMatchObject({
      confirmed: 2,
      provisional_xof: 12_000,
      balance: { now_xof: 9_000, most_xof: 12_000 },
    });
    expect(await page(planId)).not.toHaveProperty("next");
    expect((await joining.quoted(planId, binta()))["provisional_xof"]).toBe(12_000);
    expect((await joining.mine(planId, awa()))["participation"]).toEqual({
      ...{ id: own["id"], campaign_id: planId, quantity: 1, state: "confirmed", payment_id: own["payment_id"] },
      ...{ payment_state: "confirmed", paid_xof: 3_000, fees_xof: 0, can_cancel: true, back_if_cancelled_xof: 3_000 },
      ...{ refund_owed_xof: 0, refunded_xof: 0 },
    });
    expect((await shopPage(planId))["if_cancelled"]).toEqual({ buyers: 2, pieces: 2, back_xof: 6_000 });
    // A paid place never lapses.
    kit.clock.advance(6 * MINUTE);
    expect(await numbers(planId)).toEqual([2, 0, 1]);
  });

  it("are read as they stood at the answer's own time, never more than the plan has (T1, T37)", async () => {
    const [planId, other] = [await joining.plan(at, PAIR), await joining.plan(at, PAIR)];
    for (const who of [awa(), moussa()]) await joining.joins(planId, who);
    kit.clock.advance(5 * MINUTE);
    const now = await kit.sql.begin((tx) => kit.clock.sample(tx));
    for (const who of [binta(), await counter.shopper([planning.zone])])
      await joining.confirmed(idOf(place(await joining.joins(planId, who))));
    /** The numbers read a millisecond before `now`, of what's there now. */
    const justBefore = async (of: string) => {
      const spy = vi.spyOn(kit.clock, "sample");
      spy.mockResolvedValue({ ...now, epochMicroseconds: now.epochMicroseconds - 1_000n });
      return numbers(of).finally(() => {
        spy.mockRestore();
      });
    };
    // Their two five minutes had ended; just before, they had the places, and nobody else did yet.
    expect([await justBefore(planId), await numbers(planId)]).toEqual([
      [0, 2, 0],
      [2, 0, 0],
    ]);
    // One that was being paid then, and is confirmed since.
    kit.clock.advance(-1);
    const own = place(await joining.joins(other, awa()));
    kit.clock.advance(1);
    await joining.confirmed(idOf(own));
    expect([await justBefore(other), await numbers(other)]).toEqual([
      [0, 1, 1],
      [1, 0, 1],
    ]);
  });

  it("are counted by the database itself, one after the other, whoever forgets the plan's row (T35, T37)", async () => {
    const planId = await joining.plan(at, PAIR);
    await joining.confirmed(idOf(place(await joining.joins(planId, binta()))));
    // Two buyers whose five minutes ended, and who paid: one place is left.
    const late: string[] = [];
    for (const who of [awa(), moussa()]) {
      late.push(idOf(place(await joining.joins(planId, who))));
      kit.clock.advance(5 * MINUTE);
    }
    const now = await kit.sql.begin((tx) => kit.clock.sample(tx));
    const given = async (tx: TransactionSql, placeId = "") => {
      await payPlace(tx, placeId, now, true);
      await givePlace(tx, placeId, now);
    };
    let second: Promise<unknown> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await given(tx, late[0]);
      const other = kit.sql.begin((also) => given(also, late[1]));
      second = other.then(
        () => "given",
        (error: unknown) => (error as { code?: string }).code,
      );
      await counter.waitingOn([me?.pid ?? 0], 1);
    });
    expect([await second, await numbers(planId)]).toEqual(["23000", [2, 0, 0]]);
  });

  it("aren't taken in a plan that's ending, whoever forgot to hold its row (T36)", async () => {
    const planId = await joining.plan(at);
    const quote = await joining.quoted(planId, awa());
    let paying: ReturnType<typeof joining.pay> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await plantEnd(tx, { campaignId: planId, at: planning.now(), by: at.owner.id });
      paying = joining.pay(planId, awa(), joining.accepts(quote));
      await counter.waitingOn([me?.pid ?? 0], 1);
    });
    if (paying === undefined) throw new Error("campaign-join: nobody paid");
    expect(said(await paying)).toEqual([409, "STATE_CONFLICT"]);
    expect(await written(planId)).toEqual([0, 0, 0]);
  });
});

describe("the plans they're in (listMyParticipations; B04)", () => {
  it("come the soonest to close first, page by page, and only while they have a place and the plan runs", async () => {
    const who = await counter.shopper([(await counter.area()).id]);
    const far = await joining.plan(at, ahead(planning, 6));
    const [near, twin] = [
      await joining.plan(at, ahead(planning, 3)),
      await joining.plan(at, ahead(planning, 3)),
    ].sort();
    // Two at once that aren't paid, at most (FQ174).
    await joining.confirmed(idOf(place(await joining.joins(far, who))));
    for (const planId of [near, twin]) await joining.joins(String(planId), who);
    const ids = (answer: Awaited<ReturnType<Joining["running"]>>) =>
      items(answer).map((line) => idOf(line["campaign"] as Json));
    expect(ids(await joining.running(who))).toEqual([near, twin, far]);
    const first = await joining.running(who, "?limit=1");
    const { next_cursor: cursor } = answered(first);
    expect([ids(first), cursor]).toEqual([[near], near]);
    const second = await joining.running(who, `?limit=1&cursor=${String(cursor)}`);
    expect(ids(second)).toEqual([twin]);
    const third = await joining.running(who, `?limit=1&cursor=${String(twin)}`);
    expect([ids(third), answered(third)["next_cursor"]]).toEqual([[far], undefined]);
    // Someone else's cursor names nothing of theirs (T7).
    for (const other of [uid("pl"), "x.y"])
      expect(said(await joining.running(who, `?cursor=${other}`))).toEqual([422, "INVALID_REQUEST", "cursor"]);
    expect(said(await joining.running(moussa(), `?cursor=${String(near)}`))).toEqual([
      422,
      "INVALID_REQUEST",
      "cursor",
    ]);
    // One whose place ended is no longer there, though its cursor still finds its turn.
    const [mine] = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.participation WHERE campaign_id = ${String(near)} AND user_id = ${who.id}`;
    await joining.ended(mine?.id ?? "", "payment_failed");
    expect(ids(await joining.running(who))).toEqual([twin, far]);
    expect(ids(await joining.running(who, `?cursor=${String(near)}`))).toEqual([twin, far]);
  });
});
