// A buyer who takes several pieces of a Plan d'offre (the founder, 30 December 2026; ADR-095, FQ160; A02, B17, B20, M13,
// M15, M17, S06; spec §10 to §13; F02, F05, F06, F09, F12; T10, T22, T24, T31 to T33, T36, T37, T39;
// docs/plans/stage-6-plan-pieces.md): the shop says how many one buyer may take and no minimum, a quote, a place, a
// payment and a purchase are for all of a buyer's pieces, and the plan's count and its one final price follow the pieces.
// Over the routes, with the simulated partner and the worker's own jobs. What a buyer of one piece meets is the other
// files', which say the same as before it.
import { randomUUID } from "node:crypto";
import { ensurePayouts, type PartnerAdapter } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining, joined, place } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, said, SIMULATED } from "./planning.ts";
import { MINUTE, type Taken, Taking } from "./taking.ts";

/** Ten pieces, three at most for each buyer and no minimum: 15 000, 14 000 from four, 12 000 from eight; 3 000 online. */
const SEVERAL: Json = {
  places: 10,
  max_each: 3,
  minimum: undefined,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 4, unit_xof: 14_000 },
    { from: 8, unit_xof: 12_000 },
  ],
};
/** The same, the first price paid online for each. */
const FULL: Json = { ...SEVERAL, upfront: "full", deposit_xof: undefined };
/** The prices of a plan that needs several pieces: its first is the one it has from there (ADR-085). */
const FROM_FOUR: Json[] = [
  { from: 1, unit_xof: 14_000 },
  { from: 8, unit_xof: 12_000 },
];
const partner: PartnerAdapter = { ...SIMULATED };
const kit = makeKit({ partner });
const paying = new Paying(kit, partner);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let buyers: Person[];
const buyer = (n: number): Person => {
  const who = buyers[n];
  if (who === undefined) throw new Error("campaign-pieces: no such buyer");
  return who;
};

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("paid_joins", "locality", counter.cityId(), true);
  at = await planning.ready(2_000);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  buyers = [];
  while (buyers.length < 4) buyers.push(await counter.shopper([planning.zone]));
  at = { ...at, owner: await counter.again(at.owner) };
});
afterEach(() => {
  paying.reset();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const publicPage = async (planId: string) => answered(await call(kit, "GET", `/v1/campaigns/${planId}`, undefined));
const shopPage = async (planId: string) => answered(await planning.page(at, planId));
const studioPage = async (planId: string) => {
  const admin = await operator(kit, "admin");
  return answered(await call(kit, "GET", `/v1/studio/campaigns/${planId}`, admin.access));
};
const picked = (from: Json, ...fields: string[]) => fields.map((field) => from[field]);
/** The shop's line of the plan's product, each plan selling its own (FQ175): on hand, free, reserved, set aside. */
const line = async (planId: string): Promise<[number, number, number, number]> => {
  const [row] = await kit.sql<{ on_hand: number; free: number; reserved: number; pooled: number }[]>`
    SELECT s.on_hand, s.free, s.reserved, s.pooled
    FROM app.campaign c JOIN app.branch_stock s USING (branch_id, variant_id, condition) WHERE c.id = ${planId}`;
  if (row === undefined) throw new Error("campaign-pieces: the shop has no line of the plan's product");
  return [row.on_hand, row.free, row.reserved, row.pooled];
};
/** The plan's close, decided by the worker as `outcome`, with everyone signed in again: a session lasts a quarter of an hour. */
async function closes(planId: string, taken: readonly Taken[], outcome = "successful"): Promise<Taken[]> {
  const until = Date.parse(String((await publicPage(planId))["closes_at"]));
  kit.clock.advance(until - Number(kit.clock.peek().epochMicroseconds / 1000n));
  at = { ...at, owner: await counter.again(at.owner) };
  expect(await paying.works("campaign.close", planId)).toBe(outcome);
  const back: Taken[] = [];
  for (const its of taken) back.push({ ...its, who: await counter.again(its.who) });
  return back;
}
/** A plan where the buyers take `pieces` each, all paid, decided: their places. */
async function decided(terms: Json, pieces: readonly number[]): Promise<{ planId: string; taken: Taken[] }> {
  const planId = await joining.plan(at, terms);
  const taken: Taken[] = [];
  for (const [n, many] of pieces.entries()) taken.push(await taking.joinsAndPays(planId, buyer(n), many));
  return { planId, taken: await closes(planId, taken) };
}
const one = (taken: readonly Taken[], n: number): Taken => {
  const its = taken[n];
  if (its === undefined) throw new Error("campaign-pieces: no such place");
  return its;
};
/** What the buyer's own place says of their money. */
const money = async (its: Taken) =>
  picked(
    await taking.placeOf(its),
    ...["state", "quantity", "paid_xof", "pickup_balance_xof", "refund_owed_xof", "refunded_xof"],
  );

describe("the shop's terms (M13; T31; FQ160)", () => {
  it("say how many pieces one buyer may take, and ask for no minimum: every page reads both", async () => {
    const { terms_hash: hash, will_say: will, problems } = await planning.previewed(at, SEVERAL);
    expect([problems, picked(will as Json, "places", "max_each", "minimum")]).toEqual([[], [10, 3, 1]]);
    // It's a term as any other: another number is another plan than the one read (T33).
    expect((await planning.previewed(at, { ...SEVERAL, max_each: 2 }))["terms_hash"]).not.toBe(hash);
    const planId = await joining.plan(at, SEVERAL);
    for (const page of [await publicPage(planId), await shopPage(planId), await studioPage(planId)])
      expect(picked(page, "places", "max_each", "minimum", "confirmed")).toEqual([10, 3, 1, 0]);
  });

  it("say one each when the shop says nothing, as an app of before asks", async () => {
    const planId = await joining.plan(at, { ...SEVERAL, max_each: undefined });
    expect(await publicPage(planId)).toMatchObject({ max_each: 1 });
    expect(said(await joining.quote(planId, buyer(0), randomUUID(), 2))).toEqual([422, "INVALID_REQUEST", "quantity"]);
  });
});

describe("how many one buyer may take, by what the partner pays a shop at once (FQ21, FQ124)", () => {
  it("is no more than the smallest of its networks pays for one sale", async () => {
    const before = partner.payoutNetworks;
    const networks = [
      { id: "reseau_a", name: "Réseau A", mostXof: null },
      { id: "reseau_b", name: "Réseau B", mostXof: 40_000 },
    ];
    Object.assign(partner, { payoutNetworks: networks });
    const shop = await planning.ready();
    try {
      const problems = async (terms: Json) => (await planning.previewed(shop, terms))["problems"];
      // Three at 15 000 online come to more than 40 000; three deposits of 3 000 don't.
      expect(await problems(FULL)).toEqual([{ field: "max_each", problem: "too_high", most: 2 }]);
      expect(await problems({ ...FULL, max_each: 2 })).toEqual([]);
      expect(await problems(SEVERAL)).toEqual([]);
    } finally {
      Object.assign(partner, { payoutNetworks: before });
    }
    expect((await planning.previewed(shop, FULL))["problems"]).toEqual([]);
  });
});

describe("what joining commits to, for several pieces (createCampaignQuote; B17; T33)", () => {
  it("is every amount times the pieces, on one payment", async () => {
    const planId = await joining.plan(at, SEVERAL);
    await taking.joinsAndPays(planId, buyer(0), 3);
    await taking.joinsAndPays(planId, buyer(1), 1);
    // Four pieces are paid: 14 000 each as things stand, 15 000 at most.
    expect(await joining.quoted(planId, buyer(2), 3)).toMatchObject({
      ...{ quantity: 3, due_now_xof: 9_000, fees_now_xof: 0, total_now_xof: 9_000 },
      ...{ provisional_xof: 42_000, maximum_xof: 45_000, balance: { now_xof: 33_000, most_xof: 36_000 } },
    });
    const full = await joining.plan(at, FULL);
    expect(await joining.quoted(full, buyer(2), 2)).toMatchObject({
      ...{ quantity: 2, due_now_xof: 30_000, maximum_xof: 30_000, balance: { now_xof: 0, most_xof: 0 } },
    });
  });

  it("is one piece without a number; no body and an empty one are the same request (T54)", async () => {
    const planId = await joining.plan(at, SEVERAL);
    const key = randomUUID();
    const first = made(await joining.quote(planId, buyer(0), key));
    expect(first).toMatchObject({ quantity: 1, due_now_xof: 3_000, maximum_xof: 15_000 });
    const path = `/v1/campaigns/${planId}/quotes`;
    const again = (payload: Json) => call(kit, "POST", path, buyer(0).access, { payload, headers: keyed(key) });
    expect(made(await again({}))).toEqual(first);
    expect(said(await again({ quantity: 2 }))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
  });

  it("reads how many in one way alone: a whole number, in an object that says nothing else (T9)", async () => {
    const planId = await joining.plan(at, SEVERAL);
    const sent = async (payload: unknown, headers: Record<string, string> = {}) => {
      const answer = await kit.app.inject({
        ...{ method: "POST", url: `/v1/campaigns/${planId}/quotes`, payload: payload as string },
        headers: {
          ...{ authorization: `Bearer ${buyer(0).access}`, "content-type": "application/json" },
          ...{ ...keyed(randomUUID()), ...headers },
        },
      });
      return answer.statusCode;
    };
    for (const body of [
      "null",
      "2",
      "[]",
      '"2"',
      '{"quantity":"2"}',
      '{"quantity":1.5}',
      '{"quantity":2,"price":1}',
      "{",
    ])
      expect([body, await sent(body)]).toEqual([body, 422]);
    expect(await sent('{"quantity":2}', { "content-type": "text/plain" })).toBe(422);
    expect(await sent('{"quantity":2}')).toBe(201);
    // Only this one may come without a body: joining still says which quote it accepts.
    const bare = await call(kit, "POST", `/v1/campaigns/${planId}/participations`, buyer(0).access, {
      headers: keyed(randomUUID()),
    });
    expect(said(bare).slice(0, 2)).toEqual([422, "INVALID_REQUEST"]);
  });

  it("is refused past what one buyer may take, and past what's left, saying how many they could take", async () => {
    const planId = await joining.plan(at, {
      ...SEVERAL,
      places: 4,
      tiers: [(SEVERAL["tiers"] as Json[])[0], { from: 4, unit_xof: 14_000 }],
    });
    const asks = async (who: Person, pieces: number) => {
      const answer = await joining.quote(planId, who, randomUUID(), pieces);
      return answer.statusCode === 201 ? 201 : said(answer);
    };
    expect(await asks(buyer(0), 4)).toEqual([422, "INVALID_REQUEST", "quantity"]);
    expect(await asks(buyer(0), 0)).toEqual([422, "INVALID_REQUEST", "quantity"]);
    await taking.joinsAndPays(planId, buyer(0), 2);
    expect([await asks(buyer(1), 3), await asks(buyer(1), 2)]).toEqual([[409, "STOCK_CONFLICT", 2], 201]);
    await taking.takes(planId, buyer(1), 1);
    expect([await asks(buyer(2), 2), await asks(buyer(2), 1)]).toEqual([[409, "STOCK_CONFLICT", 1], 201]);
    expect(await publicPage(planId)).toMatchObject({ full_for_now: false });
    await taking.takes(planId, buyer(2), 1);
    expect(await asks(buyer(3), 1)).toEqual([409, "CAMPAIGN_FULL"]);
    expect(await publicPage(planId)).toMatchObject({ full_for_now: true });
  });
});

describe("a place for several pieces (joinCampaign; T24, T32, T37)", () => {
  it("counts for all of them, in the plan's numbers and its price, for one buyer", async () => {
    const planId = await joining.plan(at, SEVERAL);
    const hers = await taking.takes(planId, buyer(0), 3);
    expect(await taking.numbers(at, planId)).toEqual([0, 3, 7, 15_000]);
    await taking.pays(hers);
    const his = await taking.joinsAndPays(planId, buyer(1), 2);
    expect(await taking.numbers(at, planId)).toEqual([5, 0, 5, 14_000]);
    expect(await publicPage(planId)).toMatchObject({ confirmed: 5, next: { missing: 3, unit_xof: 12_000 } });
    // One place each, whoever took more: the same, asked again with another number (F01).
    const again = joined(
      await joining.pay(planId, buyer(1), {
        ...joining.accepts({ networks: [{ id: "reseau_a" }] }),
        quote_id: `cqt_${"a".repeat(22)}`,
        terms_hash: "0".repeat(64),
        accepts_maximum_xof: 1,
      }),
    );
    expect([again["resumed"], place(again)["id"], place(again)["quantity"]]).toEqual([true, his.placeId, 2]);
    expect(await money(hers)).toEqual(["confirmed", 3, 9_000, undefined, 0, 0]);
    expect(await taking.placeOf(hers)).toMatchObject({ back_if_cancelled_xof: 9_000 });
    // The shop and Mon Bro read people and pieces apart; what would go back is each piece's.
    const back = { if_cancelled: { buyers: 2, pieces: 5, back_xof: 15_000 } };
    expect(await shopPage(planId)).toMatchObject(back);
    expect(await studioPage(planId)).toMatchObject(back);
  });

  it("is left whole, with all it paid; its buyer may then join again for another number (F06)", async () => {
    const planId = await joining.plan(at, SEVERAL);
    const its = await taking.joinsAndPays(planId, buyer(0), 3);
    expect(await taking.leaves(its)).toMatchObject({ state: "ended", quantity: 3, refund_owed_xof: 9_000 });
    expect(await taking.numbers(at, planId)).toEqual([0, 0, 10, 15_000]);
    expect(await taking.booked(its)).toEqual(["cancelled", "buyer_cancelled", ["9000 buyer_cancelled"]]);
    const next = await taking.joinsAndPays(planId, buyer(0), 1);
    expect(await money(next)).toEqual(["confirmed", 1, 3_000, undefined, 0, 0]);
    expect(await taking.numbers(at, planId)).toEqual([1, 0, 9, 15_000]);
  });

  it("takes the last pieces for one of two who come at once, all or none (F02; T24)", async () => {
    const planId = await joining.plan(at, SEVERAL);
    for (const n of [0, 1]) await taking.joinsAndPays(planId, buyer(n), 3);
    // Four are left: each asks for three.
    const row = (tx: TransactionSql) => tx`SELECT 1 FROM app.campaign WHERE id = ${planId} FOR UPDATE`;
    for (const [first, second] of [
      [buyer(2), buyer(3)],
      [buyer(3), buyer(2)],
    ] as const) {
      const [his, hers] = [await joining.quoted(planId, first, 3), await joining.quoted(planId, second, 3)];
      const [won, lost] = await counter.inTurn(
        row,
        () => joining.pay(planId, first, joining.accepts(his)),
        () => joining.pay(planId, second, joining.accepts(hers)),
      );
      expect([won.statusCode, said(lost)]).toEqual([202, [409, "STOCK_CONFLICT", 1]]);
      expect(await taking.numbers(at, planId)).toEqual([6, 3, 1, 14_000]);
      // Nothing was taken of the one who lost: they may ask for the one that's left.
      const theirs = (await joining.mine(planId, second))["participation"] as Json | undefined;
      expect(theirs?.["state"]).toBe(first === buyer(2) ? undefined : "ended");
      await joining.ended(idOf(place(joined(won))), "payment_failed");
      kit.clock.advance(11 * MINUTE);
      buyers = await Promise.all(buyers.map((who) => counter.again(who)));
      at = { ...at, owner: await counter.again(at.owner) };
      if (first === buyer(2)) expect(await taking.numbers(at, planId)).toEqual([6, 0, 4, 14_000]);
    }
  });
});

describe("a payment that comes once its five minutes are over (F05; T35)", () => {
  async function late(planId: string, pieces: number): Promise<Taken> {
    const its = await taking.takes(planId, buyer(0), pieces);
    await paying.plays.play("collection", its.reference, "no_message");
    await paying.answers(its.paymentId, its.who);
    kit.clock.advance(5 * MINUTE);
    expect(await taking.placeOf(its)).toMatchObject({ state: "checking", paid_xof: 0 });
    return its;
  }
  const PAIR: Json = {
    ...SEVERAL,
    places: 3,
    tiers: [
      { from: 1, unit_xof: 15_000 },
      { from: 3, unit_xof: 14_000 },
    ],
  };

  it("has its place again while all of its pieces are free", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await late(planId, 2);
    await taking.takes(planId, buyer(1), 1);
    await paying.worked(its.paymentId);
    expect(await money(its)).toEqual(["confirmed", 2, 6_000, undefined, 0, 0]);
    expect(await taking.numbers(at, planId)).toEqual([2, 1, 0, 15_000]);
  });

  it("goes back whole when fewer are, and never for a part of them", async () => {
    const planId = await joining.plan(at, PAIR);
    const its = await late(planId, 2);
    await taking.takes(planId, buyer(1), 2);
    await paying.worked(its.paymentId);
    expect(await taking.placeOf(its)).toMatchObject({
      state: "ended",
      ended_because: "no_place",
      refund_owed_xof: 6_000,
    });
    expect(await taking.booked(its)).toEqual(["cancelled", "no_place", ["6000 no_place"]]);
    expect(await taking.numbers(at, planId)).toEqual([0, 2, 1, 15_000]);
  });

  it("never shares a piece with someone who joins at that moment: one of the two has them all (T24)", async () => {
    for (const first of ["payment", "join"]) {
      const planId = await joining.plan(at, PAIR);
      const quote = await joining.quoted(planId, buyer(1), 2);
      const its = await late(planId, 2);
      const pays = () => paying.worked(its.paymentId);
      const joins = () => joining.pay(planId, buyer(1), joining.accepts(quote));
      const row = (tx: TransactionSql) => tx`SELECT 1 FROM app.campaign WHERE id = ${planId} FOR UPDATE`;
      const answer =
        first === "payment" ? (await counter.inTurn(row, pays, joins))[1] : (await counter.inTurn(row, joins, pays))[0];
      if (answer.statusCode === 202) {
        expect(await taking.booked(its)).toEqual(["cancelled", "no_place", ["6000 no_place"]]);
        expect(await taking.numbers(at, planId)).toEqual([0, 2, 1, 15_000]);
      } else {
        expect(said(answer)).toEqual([409, "STOCK_CONFLICT", 1]);
        expect(await money(its)).toEqual(["confirmed", 2, 6_000, undefined, 0, 0]);
        expect(await taking.numbers(at, planId)).toEqual([2, 0, 1, 15_000]);
      }
      kit.clock.advance(MINUTE);
      buyers = await Promise.all(buyers.map((who) => counter.again(who)));
      at = { ...at, owner: await counter.again(at.owner) };
    }
  });
});

describe("the close (T36, T39; ADR-095)", () => {
  it("sets one price by the pieces, and leaves each buyer the rest of theirs to pay at the shop", async () => {
    // Eight pieces for three people.
    const { planId, taken } = await decided(SEVERAL, [3, 3, 2]);
    const [onHand, free, reserved, pooled] = await line(planId);
    for (const [n, pieces] of [3, 3, 2].entries()) {
      const read = ["counted", pieces, pieces * 3_000, pieces * 9_000, 0, 0];
      // Read from the decision, before the worker comes, and the same after.
      expect(await money(one(taken, n))).toEqual(read);
      expect(await paying.works("campaign.place", one(taken, n).placeId)).toBe("sold");
      expect(await money(one(taken, n))).toEqual(read);
      expect(await taking.booked(one(taken, n))).toEqual(["successful", null, []]);
    }
    expect(await line(planId)).toEqual([onHand, free, reserved + 8, pooled - 8]);
    // The two nobody bought go back, and no more (T22).
    expect(await paying.works("campaign.units", planId)).toBe("returned");
    expect(await line(planId)).toEqual([onHand, free + 2, reserved + 8, pooled - 10]);
    expect(await publicPage(planId)).toMatchObject({ state: "successful", confirmed: 8, final_xof: 12_000 });
    const { access } = one(taken, 0).who;
    const all = { campaign: { final_xof: 36_000, paid_online_xof: 9_000 } };
    const [listed] = answered(await call(kit, "GET", "/v1/me/purchases", access))["items"] as Json[];
    expect(listed).toMatchObject({ total_xof: 36_000, ...all });
    expect(answered(await call(kit, "GET", `/v1/purchases/${String(listed?.["id"])}`, access))).toMatchObject({
      ...{ quantity: 3, amount_due_xof: 27_000, ...all },
    });
    const { reservation_id: hers } = await taking.placeOf(one(taken, 0));
    expect(answered(await call(kit, "GET", `/v1/reservations/${String(hers)}`, access))).toMatchObject({
      ...{ quantity: 3, unit_price_xof: 12_000, total_xof: 36_000, amount_due_xof: 27_000, ...all },
    });
    const brought = {
      ...{ final_xof: 12_000, buyers: 3, pieces: 8, online_xof: 24_000, counter_xof: 72_000 },
      ...{ left_to_collect_xof: 72_000, to_hand_over: 3, handed_over: 0, ended: 0 },
    };
    expect((await shopPage(planId))["result"]).toMatchObject(brought);
    expect(await studioPage(planId)).toMatchObject({
      confirmed: 8,
      close: { listed: 8, to_check: 0, not_counted: [] },
      pickups: { to_hand_over: 3, handed_over: 0, not_supplied: 0, ended: 0 },
      stock: { kept: 0, sold: 8, given_back: 2 },
      unsettled: 0,
    });
  });

  it("gives back what each piece was paid above it, once, and nothing is left to pay (T41)", async () => {
    const { taken } = await decided(FULL, [3, 1]);
    const [hers, his] = [one(taken, 0), one(taken, 1)];
    for (const [its, pieces] of [
      [hers, 3],
      [his, 1],
    ] as const) {
      expect(await money(its)).toEqual(["counted", pieces, pieces * 15_000, 0, pieces * 1_000, 0]);
      expect(await paying.works("campaign.place", its.placeId)).toBe("sold");
      expect(await taking.booked(its)).toEqual(["successful", null, [`${String(pieces * 1_000)} price_difference`]]);
    }
    await paying.heard();
    kit.clock.advance(MINUTE);
    await paying.heard();
    expect((await money(hers)).slice(3)).toEqual([0, 0, 3_000]);
  });

  it("succeeds from the first piece, since the shop asks for no minimum, and with none it doesn't", async () => {
    const { planId, taken } = await decided(SEVERAL, [1]);
    expect(await publicPage(planId)).toMatchObject({ state: "successful", confirmed: 1, final_xof: 15_000 });
    expect(await money(one(taken, 0))).toEqual(["counted", 1, 3_000, 12_000, 0, 0]);
    const empty = await joining.plan(at, SEVERAL);
    await closes(empty, [], "unsuccessful");
    expect(await publicPage(empty)).toMatchObject({ state: "unsuccessful", confirmed: 0 });
    expect(await shopPage(empty)).toMatchObject({ back_xof: 0 });
  });

  it("counts the pieces against the minimum of a plan published with one (T31)", async () => {
    // Four pieces at least: one buyer of three isn't enough, two of two are.
    const older = { ...SEVERAL, minimum: 4, tiers: FROM_FOUR };
    const three = await joining.plan(at, older);
    const alone = await taking.joinsAndPays(three, buyer(0), 3);
    const [back] = await closes(three, [alone], "unsuccessful");
    expect(await money(back ?? alone)).toEqual(["ended", 3, 9_000, undefined, 9_000, 0]);
    expect(await shopPage(three)).toMatchObject({ confirmed: 3, back_xof: 9_000 });
    buyers = [];
    while (buyers.length < 4) buyers.push(await counter.shopper([planning.zone]));
    const { planId } = await decided(older, [2, 2]);
    expect(await publicPage(planId)).toMatchObject({ state: "successful", confirmed: 4, final_xof: 14_000 });
  });
});

describe("a plan that ends without a sale (T39)", () => {
  /** Each of its pages for its shop and for Mon Bro. */
  const pages = async (planId: string) => [await shopPage(planId), await studioPage(planId)];

  it("says how many pieces' money goes back and to how many buyers, from its cancellation on", async () => {
    const planId = await joining.plan(at, SEVERAL);
    const taken = [await taking.joinsAndPays(planId, buyer(0), 3), await taking.joinsAndPays(planId, buyer(1), 1)];
    // One who left before, whose next payment the partner took back, and one still paying: it goes back to neither.
    await taking.leaves(await taking.joinsAndPays(planId, buyer(2), 2));
    await taking.takesBack(await taking.joinsAndPays(planId, buyer(2), 1));
    await paying.hearsFirst();
    await taking.takes(planId, buyer(3), 2);
    for (const page of await pages(planId))
      expect(page).toMatchObject({ being_paid: 2, if_cancelled: { buyers: 2, pieces: 4, back_xof: 12_000 } });
    made(await taking.cancels(at, planId));
    const back = { state: "cancelled", confirmed: 4, back_xof: 12_000, back_buyers: 2 };
    for (const page of await pages(planId)) expect(page).toMatchObject(back);
    expect((await studioPage(planId))["unsettled"]).toBe(3);
    await paying.heard();
    for (const page of await pages(planId)) expect(page).toMatchObject(back);
    expect((await studioPage(planId))["unsettled"]).toBe(0);
    expect(await money(one(taken, 0))).toEqual(["ended", 3, 9_000, undefined, 9_000, 0]);
    expect(await taking.booked(one(taken, 0))).toEqual(["cancelled", "seller_cancelled", ["9000 seller_cancelled"]]);
  });

  it("counts pieces, not buyers, while the last payments are checked, and once they are (S06; T36)", async () => {
    const planId = await joining.plan(at, { ...SEVERAL, minimum: 6, tiers: FROM_FOUR });
    const hers = await taking.joinsAndPays(planId, buyer(0), 3);
    const theirs = await taking.joinsAndPays(planId, buyer(2), 1);
    const until = Date.parse(String((await publicPage(planId))["closes_at"]));
    kit.clock.advance(until - 2 * MINUTE - Number(kit.clock.peek().epochMicroseconds / 1000n));
    buyers = await Promise.all(buyers.map((who) => counter.again(who)));
    at = { ...at, owner: await counter.again(at.owner) };
    const his = await taking.takes(planId, buyer(1), 2);
    await paying.plays.play("collection", his.reference, "no_message");
    await paying.answers(his.paymentId, his.who);
    kit.clock.advance(2 * MINUTE);
    expect(await paying.works("campaign.close", planId)).toBe("checking");
    expect(await studioPage(planId)).toMatchObject({
      ...{ state: "verifying", confirmed: 4, being_paid: 2, close: { listed: 6, to_check: 2, not_counted: [] } },
      if_cancelled: { buyers: 2, pieces: 4, back_xof: 12_000 },
    });
    // The partner takes one's money back meanwhile: they count (F10), and cancelling it would give them nothing more.
    await taking.takesBack(theirs);
    await paying.hearsFirst();
    expect(await studioPage(planId)).toMatchObject({
      ...{ confirmed: 4, if_cancelled: { buyers: 1, pieces: 3, back_xof: 9_000 } },
    });
    kit.clock.advance(10 * MINUTE);
    // Four of the six pieces it needs: it brings nothing.
    expect(await paying.works("campaign.close", planId)).toBe("unsuccessful");
    at = { ...at, owner: await counter.again(at.owner) };
    const read = { state: "unsuccessful", confirmed: 4, being_paid: 0, back_xof: 12_000, back_buyers: 2 };
    for (const page of await pages(planId)) expect(page).toMatchObject(read);
    const close = (await studioPage(planId))["close"] as Json;
    expect(close).toMatchObject({ listed: 6, to_check: 0, not_counted: [{ reason: "not_confirmed", places: 2 }] });
    expect(await taking.placeOf({ ...hers, who: await counter.again(hers.who) })).toMatchObject({
      ...{ state: "ended", ended_because: "minimum_not_met", refund_owed_xof: 9_000 },
    });
  });
});

describe("a purchase of several pieces (T22, T25; F12)", () => {
  async function bought(terms: Json, pieces: readonly number[]) {
    const { planId, taken } = await decided(terms, pieces);
    for (const its of taken) expect(await paying.works("campaign.place", its.placeId)).toBe("sold");
    expect(await paying.works("campaign.units", planId)).toBe("returned");
    const its = one(taken, 0);
    const { reservation_id: reservationId, purchase_id: purchaseId } = await taking.placeOf(its);
    return { planId, its, reservationId: String(reservationId), purchaseId: String(purchaseId) };
  }
  const result = async (planId: string) => (await shopPage(planId))["result"];
  const shopReads = async (path: string) =>
    answered(await call(kit, "GET", `/v1/branches/${at.branchId}/${path}`, at.owner.access));

  it("ends whole when the partner takes the money back: its units are free again, once (F10; T43)", async () => {
    const { planId, its, reservationId } = await bought(SEVERAL, [3, 1]);
    const [onHand, free, reserved, pooled] = await line(planId);
    await taking.takesBack(its);
    await paying.hearsFirst();
    // Read from the partner's word, before the units are.
    const read = {
      ...{ final_xof: 14_000, buyers: 2, pieces: 4, online_xof: 3_000, counter_xof: 11_000 },
      ...{ left_to_collect_xof: 11_000, to_hand_over: 1, handed_over: 0, ended: 1 },
    };
    expect(await result(planId)).toMatchObject(read);
    expect(await paying.works("campaign.purchase", reservationId)).toBe("ended");
    expect(await line(planId)).toEqual([onHand, free + 3, reserved - 3, pooled]);
    expect(await result(planId)).toMatchObject(read);
    expect(await taking.booked(its)).toEqual(["cancelled", "payment_taken_back", []]);
  });

  it("is given back whole by a case; the buyer, the shop and Mon Bro read how many it's of (T9, T43)", async () => {
    const { planId, its, reservationId } = await bought(SEVERAL, [2, 1]);
    const [onHand, free, reserved, pooled] = await line(planId);
    const decide = await taking.deciding(at, its);
    const [side] = (await shopReads("support-cases"))["items"] as Json[];
    expect(await shopReads(`support-cases/${idOf(side ?? {})}`)).toMatchObject({
      sale: { quantity: 2, final_price_xof: 30_000, share_xof: 6_000 },
    });
    const admin = await operator(kit, "admin");
    const toMonBro = answered(await call(kit, "GET", `/v1/studio/payments/${its.paymentId}`, admin.access));
    for (const page of [await paying.payment(its.paymentId, its.who), toMonBro["order"]])
      expect(page).toMatchObject({ for: { quantity: 2 }, final_price_xof: 30_000 });
    // Its money is blocked meanwhile: the shop and Mon Bro read it as one sale of two pieces.
    const held = answered(await call(kit, "GET", "/v1/studio/held-sales?state=held&limit=100", admin.access));
    const both = { quantity: 2, amount_xof: 6_000 };
    expect(held["items"]).toContainEqual(expect.objectContaining({ ...both, payment_id: its.paymentId }));
    const blocked = (await shopReads("blocked-sales?limit=100"))["items"];
    expect(blocked).toContainEqual(expect.objectContaining({ ...both, reasons: ["dispute"] }));
    made(await decide());
    expect(await paying.works("campaign.purchase", reservationId)).toBe("ended");
    expect(await line(planId)).toEqual([onHand, free + 2, reserved - 2, pooled]);
    expect(await taking.booked(its)).toEqual(["cancelled", "dispute", ["6000 dispute"]]);
    // One refund for both: Mon Bro's list, its page and a payment found by its reference say so.
    const list = answered(await call(kit, "GET", "/v1/studio/refunds?limit=100", admin.access));
    const refund = (list["items"] as Json[]).find((one_) => one_["payment_id"] === its.paymentId) ?? {};
    const page = answered(await call(kit, "GET", `/v1/studio/refunds/${idOf(refund)}`, admin.access));
    expect([refund, page]).toMatchObject([both, { ...both, final_price_xof: 30_000 }]);
    const sought = { payload: { reference: refund["payment_reference"] } };
    const found = answered(await call(kit, "POST", "/v1/studio/payment-searches", admin.access, sought));
    expect(found["items"]).toMatchObject([{ ...both, id: its.paymentId }]);
  });

  it("frees all its units for the others waiting, at a shop short of them (spec §9)", async () => {
    const elsewhere = at;
    at = await planning.ready(20);
    try {
      const { planId, its, reservationId } = await bought(SEVERAL, [3, 1]);
      expect(await line(planId)).toEqual([20, 16, 4, 0]);
      const lost = { reason: "discrepancy", variant_id: idOf(planning.fan), quantity: 18, note: "Cartons mouillés" };
      expect((await counter.recorded(at, lost)).statusCode).toBe(201);
      const short = async () =>
        ((await shopReads("reservations"))["items"] as Json[]).map((one_) => [
          one_["quantity"],
          one_["stock_exception"],
        ]);
      expect((await short()).sort()).toEqual([
        [1, true],
        [3, true],
      ]);
      await taking.takesBack(its);
      await paying.hearsFirst();
      expect(await paying.works("campaign.purchase", reservationId)).toBe("ended");
      expect(await line(planId)).toEqual([2, 1, 1, 0]);
      expect((await short()).sort()).toEqual([
        [1, false],
        [3, false],
      ]);
    } finally {
      at = elsewhere;
    }
  });

  it("is handed over whole against one code, for all that's left to pay", async () => {
    const { planId, its, reservationId, purchaseId } = await bought(SEVERAL, [2, 1]);
    const [onHand, free, reserved] = await line(planId);
    const hands = async (due: number) =>
      call(kit, "POST", `/v1/purchases/${purchaseId}/redeem`, at.owner.access, {
        payload: {
          ...{ branch_id: at.branchId, code: await counter.codeOf(its.who, { id: reservationId }) },
          ...{ expected_balance_xof: due, counter_receipt_reference: "RECU-77" },
        },
        headers: keyed(randomUUID()),
      });
    // One piece's balance isn't what they owe.
    expect(said(await hands(12_000))).toEqual([409, "BALANCE_CHANGED"]);
    expect(made(await hands(24_000))).toMatchObject({
      receipt: { quantity: 2, total_xof: 30_000, paid_at_counter_xof: 24_000, paid_online_xof: 6_000 },
    });
    expect(await line(planId)).toEqual([onHand - 2, free, reserved - 2, expect.any(Number)]);
    const mine = answered(await call(kit, "GET", "/v1/me/purchases", its.who.access));
    expect(mine["items"]).toMatchObject([{ id: purchaseId, quantity: 2, total_xof: 30_000 }]);
    // The shop's share is what both pieces were paid online, two days later (T42; FQ125).
    const { waiting_xof: waited, ready_xof: ready } = await shopReads("finances");
    kit.clock.advance(48 * 60 * MINUTE);
    at = { ...at, owner: await counter.again(at.owner) };
    expect(await shopReads("finances")).toMatchObject({
      ...{ waiting_xof: Number(waited) - 6_000, ready_xof: Number(ready) + 6_000 },
    });
    // The payout that carries it says it's of two pieces, to the shop and to Mon Bro.
    await ensurePayouts(paying.worker);
    await paying.works("payouts.prepare", "daily");
    const [payout] = (await shopReads("payouts?state=preparing"))["items"] as Json[];
    const admin = await operator(kit, "admin");
    const path = `/v1/studio/payouts/${idOf(payout ?? {})}`;
    for (const page of [
      await shopReads(`payouts/${idOf(payout ?? {})}`),
      answered(await call(kit, "GET", path, admin.access)),
    ])
      expect(page["lines"]).toContainEqual(expect.objectContaining({ quantity: 2, amount_xof: 6_000 }));
    expect(await result(planId)).toMatchObject({
      ...{ buyers: 2, pieces: 3, online_xof: 9_000, counter_xof: 36_000, left_to_collect_xof: 12_000 },
      ...{ to_hand_over: 1, handed_over: 1, ended: 0 },
    });
  });

  it("is given up whole by a shop that can't supply it: all the money and all the units go back", async () => {
    const { planId, its, purchaseId } = await bought(FULL, [3, 1]);
    const [onHand, free, reserved] = await line(planId);
    const path = `/v1/branches/${at.branchId}/purchases/${purchaseId}/not-supplied`;
    made(
      await call(kit, "POST", path, at.owner.access, {
        ...{ payload: { reason: "Le carton est vide." }, headers: keyed(randomUUID()) },
      }),
    );
    await paying.heard();
    const [state, because, back] = await taking.booked(its);
    // Both owed at one instant of the kit's clock, so in either order.
    const both = new Set(["3000 price_difference", "42000 not_supplied"]);
    expect([state, because, new Set(back as string[])]).toEqual(["cancelled", "not_supplied", both]);
    expect(await line(planId)).toEqual([onHand, free + 3, reserved - 3, expect.any(Number)]);
    // The price was set by the four of them, for good (T36).
    expect(await result(planId)).toMatchObject({
      ...{ final_xof: 14_000, buyers: 2, pieces: 4, online_xof: 14_000, counter_xof: 0, left_to_collect_xof: 0 },
      ...{ to_hand_over: 1, handed_over: 0, ended: 1 },
    });
  });
});
