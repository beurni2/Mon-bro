// What a Plan d'offre saved its buyer, and what that says once money went back (getMySavings; B27; spec §20; A13; T34, T36,
// T45, T59; FQ109; docs/plans/stage-6-savings.md): measured as any other purchase, against the lowest price elsewhere as
// the plan's one price became theirs; a price difference never counted; and each refund the partner confirms, once. Over
// the routes, with the simulated partner and the worker's own jobs.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { type Json, makeKit } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { Joining } from "./joining.ts";
import { Paying } from "./paying.ts";
import { answered, Planning, type Ready, SIMULATED } from "./planning.ts";
import { MINUTE, type Taken, Taking } from "./taking.ts";

/** Two places: 15 000 alone, 12 000 at two; 3 000 to join, the rest at the shop. */
const TWO: Json = {
  places: 2,
  minimum: 1,
  tiers: [
    { from: 1, unit_xof: 15_000 },
    { from: 2, unit_xof: 12_000 },
  ],
};
/** The same, all of the highest price paid in advance. */
const FULL: Json = { ...TWO, upfront: "full", deposit_xof: undefined };
const kit = makeKit({ partner: SIMULATED });
const paying = new Paying(kit, SIMULATED);
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const joining = new Joining(planning);
const taking = new Taking(joining, paying);

let at: Ready;
let awa: Person;
let moussa: Person;
let fan: string;

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  for (const feature of ["paid_joins", "daily_prices"] as const)
    await counter.switched(feature, "locality", counter.cityId(), true);
});
beforeEach(async () => {
  kit.clock.advance(20 * MINUTE);
  // A fan of its own for each, so nobody else's price is ever measured against.
  const pack = await planning.photographed();
  fan = idOf(pack);
  await planning.daily.follow(fan);
  at = await planning.ready(10, pack);
  awa = await counter.shopper([planning.zone]);
  moussa = await counter.shopper([planning.zone]);
});
afterEach(() => {
  paying.reset();
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const reads = async (path: string, who: Who): Promise<Json> => answered(await call(kit, "GET", path, who?.access));
const savings = () => reads("/v1/me/savings", awa);
/** Awa's one purchase, as « Mes économies » lists it, with the total. */
async function saved(): Promise<Json> {
  const { total_xof: total, items } = await savings();
  const [one, ...others] = items as Json[];
  if (one === undefined || others.length > 0) throw new Error("campaign-savings: expected one purchase");
  return { ...one, total };
}
/** Another shop of the zone says what the fan costs there. */
async function elsewhere(amount: number) {
  const shop = await planning.daily.shop([fan], planning.zone);
  await planning.daily.confirm(shop, fan, amount);
  return shop;
}
/** A plan Awa and Moussa paid for, closed at 12 000 with the both of them; `meanwhile` happens while it runs. */
async function closed(terms: Json, meanwhile: () => Promise<unknown> = () => Promise.resolve()): Promise<Taken> {
  const planId = await joining.plan(at, terms);
  const hers = await taking.joinsAndPays(planId, awa);
  const his = await taking.joinsAndPays(planId, moussa);
  const { closes_at: closes } = await reads(`/v1/campaigns/${planId}`, undefined);
  const left = Date.parse(String(closes)) - Number(kit.clock.peek().epochMicroseconds / 1000n);
  kit.clock.advance(left - MINUTE);
  at = { ...at, owner: await counter.again(at.owner) };
  await meanwhile();
  kit.clock.advance(MINUTE);
  expect(await paying.works("campaign.close", planId)).toBe("successful");
  for (const { placeId } of [hers, his]) expect(await paying.works("campaign.place", placeId)).toBe("sold");
  [awa, moussa] = [await counter.again(awa), await counter.again(moussa)];
  return { ...hers, who: awa };
}
/** Awa collects hers: `due` at the counter. */
async function collects(its: Taken, due: number): Promise<void> {
  const { reservation_id: reservationId, purchase_id: purchaseId } = await taking.placeOf(its);
  await handedOver(reservationId, purchaseId, due);
}
async function handedOver(reservationId: unknown, purchaseId: unknown, due: number): Promise<void> {
  made(
    await call(kit, "POST", `/v1/purchases/${String(purchaseId)}/redeem`, at.owner.access, {
      payload: {
        ...{
          branch_id: at.branchId,
          code: await counter.codeOf(awa, { id: reservationId }),
          expected_balance_xof: due,
        },
        ...(due === 0 ? {} : { counter_receipt_reference: "RECU-77" }),
      },
      headers: keyed(randomUUID()),
    }),
  );
}
/** A case decided for Awa, who brought it back: what she paid through the partner is owed to her. */
async function givesBack(its: Taken): Promise<void> {
  made(await (await taking.deciding(at, its, "given_back", "returned"))());
}
/** Every refund owed is sent, then the partner says it's done. */
async function confirmed(): Promise<void> {
  await paying.heard();
  kit.clock.advance(MINUTE);
  await paying.heard();
}

describe("what a plan saved its buyer (B27; T45; FQ109)", () => {
  it("is the lowest price elsewhere as the plan's price became theirs, less that price: not as they joined", async () => {
    await elsewhere(15_500);
    const its = await closed(TWO, () => elsewhere(14_000));
    // Nothing before it's collected.
    expect(await savings()).toMatchObject({ total_xof: 0, items: [] });
    await collects(its, 9_000);
    expect(await saved()).toMatchObject({
      ...{ paid_xof: 12_000, saved_xof: 2_000, simulated: true },
      reference: { amount_xof: 14_000, total_xof: 14_000 },
    });
  });

  it("is out of the total while its money is made up: a purchase paid at a counter alone is in it (T44)", async () => {
    await collects(await closed(TWO, () => elsewhere(14_000)), 9_000);
    expect(await saved()).toMatchObject({ total: 0, saved_xof: 2_000 });
    kit.clock.advance(MINUTE);
    await planning.daily.confirm(at, fan, 13_000);
    const [price] = await kit.sql<{ id: string; version: number }[]>`
      SELECT id, version FROM app.retail_quote WHERE branch_id = ${at.branchId} AND variant_id = ${fan}`;
    const reserved = made(
      await call(kit, "POST", "/v1/reservations", awa.access, {
        payload: {
          source: { type: "daily_price", price_id: price?.id, price_version: price?.version },
          ...{ variant_id: fan, quantity: 1, accepted_total_xof: 13_000 },
        },
        headers: keyed(randomUUID()),
      }),
    );
    await handedOver(reserved["id"], reserved["purchase_id"], 13_000);
    const { total_xof: total, items } = await savings();
    expect(total).toBe(1_000);
    expect(items).toMatchObject([{ saved_xof: 1_000 }, { saved_xof: 2_000, simulated: true }]);
    expect((items as Json[])[0]).not.toHaveProperty("simulated");
  });

  it("is never measured against its own shop's price, nor a price whose day is over", async () => {
    await elsewhere(15_500);
    const its = await closed(TWO, () => planning.daily.confirm(at, fan, 14_000));
    await collects(its, 9_000);
    const one = await saved();
    expect(one).toMatchObject({ total: 0, paid_xof: 12_000 });
    expect(one).not.toHaveProperty("reference");
    expect(one).not.toHaveProperty("saved_xof");
  });

  it.each(["before it's collected", "after"])("counts no price difference given back %s", async (when) => {
    const its = await closed(FULL, () => elsewhere(14_000));
    expect(await taking.booked(its)).toEqual(["successful", null, ["3000 price_difference"]]);
    if (when !== "after") await confirmed();
    await collects(its, 0);
    const before = await saved();
    expect(before).toMatchObject({ paid_xof: 12_000, saved_xof: 2_000 });
    if (when === "after") await confirmed();
    expect(await taking.placeOf(its)).toMatchObject({ refunded_xof: 3_000 });
    expect(await saved()).toEqual(before);
    expect(before).not.toHaveProperty("refunded_xof");
  });
});

describe("once money went back (A13; T34, T45)", () => {
  it("says what came back once the partner confirmed it, and saved nothing: a part of it is enough", async () => {
    const its = await closed(TWO, () => elsewhere(14_000));
    await collects(its, 9_000);
    const before = await saved();
    expect(before).toMatchObject({ saved_xof: 2_000 });
    await givesBack(its);
    // The partner will say it twice.
    await paying.plays.play("refund", its.reference, "message_twice");
    // Decided, and not back yet (T34).
    expect(await saved()).toEqual(before);
    await confirmed();
    const [refund] = await kit.sql<{ at: Date }[]>`
      SELECT f.confirmed_at AS at FROM app.refund f JOIN app.debit d ON d.id = f.debit_id
      JOIN app.participation p ON p.order_id = d.order_id WHERE p.id = ${its.placeId}`;
    const { corrected_at: corrected, ...after } = await saved();
    expect(after).toEqual({ ...before, saved_xof: 0, refunded_xof: 3_000 });
    expect(Date.parse(String(corrected))).toBe(refund?.at.getTime());
    // Heard again later, it's the same, once.
    kit.clock.advance(MINUTE);
    await paying.heard();
    expect(await saved()).toEqual({ ...after, corrected_at: corrected });
  });

  it("saved nothing once all that was paid came back, and what was paid stays as it was", async () => {
    const its = await closed(FULL, () => elsewhere(14_000));
    await collects(its, 0);
    const before = await saved();
    await givesBack(its);
    await confirmed();
    expect(await saved()).toMatchObject({ ...before, saved_xof: 0, refunded_xof: 12_000 });
    // The other buyer of that plan reads nothing of it (T9).
    const others = await reads("/v1/me/savings", moussa);
    expect(others).toMatchObject({ total_xof: 0, items: [] });
  });

  it("saved nothing once it's decided for its buyer whose payment the partner had taken back: no refund will say so", async () => {
    const its = await closed(FULL, () => elsewhere(14_000));
    await collects(its, 0);
    const before = await saved();
    expect(before).toMatchObject({ saved_xof: 2_000 });
    const decide = await taking.deciding(at, its, "given_back", "returned", async () => {
      await taking.takesBack(its);
      await confirmed();
    });
    // Taken back, and nobody has decided yet: as it was recorded.
    expect(await saved()).toEqual(before);
    made(await decide());
    await confirmed();
    expect(await saved()).toEqual({ ...before, saved_xof: 0 });
  });

  it("saved nothing either once the partner takes back a payment decided for its buyer before its refund could leave", async () => {
    const its = await closed(FULL, () => elsewhere(14_000));
    await collects(its, 0);
    const before = await saved();
    await givesBack(its);
    await taking.takesBack(its);
    await paying.hearsFirst();
    await confirmed();
    const [refund] = await kit.sql<{ state: string }[]>`
      SELECT f.state FROM app.refund f JOIN app.payment p ON p.debit_id = f.debit_id
      WHERE p.id = ${its.paymentId} AND f.reason = 'dispute'`;
    expect(refund?.state).toBe("cancelled");
    expect(await saved()).toEqual({ ...before, saved_xof: 0 });
  });

  it("changes that purchase alone, on every page", async () => {
    const returned = await closed(TWO, () => elsewhere(14_000));
    await collects(returned, 9_000);
    kit.clock.advance(MINUTE);
    at = { ...at, owner: await counter.again(at.owner) };
    [awa, moussa] = [await counter.again(awa), await counter.again(moussa)];
    const kept = await closed(TWO, () => elsewhere(13_000));
    await collects(kept, 9_000);
    expect(await savings()).toMatchObject({ items: [{ saved_xof: 1_000 }, { saved_xof: 2_000 }] });
    await givesBack({ ...returned, who: awa });
    await confirmed();
    awa = await counter.again(awa);
    const first = await reads("/v1/me/savings?limit=1", awa);
    expect(first).toMatchObject({ items: [{ saved_xof: 1_000 }] });
    const next = await reads(`/v1/me/savings?limit=1&cursor=${String(first["next_cursor"])}`, awa);
    expect(next).toMatchObject({ items: [{ saved_xof: 0, refunded_xof: 3_000 }] });
  });

  it("is said of a purchase that nothing measures, too", async () => {
    const its = await closed(TWO);
    await collects(its, 9_000);
    await givesBack(its);
    await confirmed();
    const one = await saved();
    expect(one).toMatchObject({ total: 0, paid_xof: 12_000, refunded_xof: 3_000 });
    expect(one).not.toHaveProperty("saved_xof");
  });
});
