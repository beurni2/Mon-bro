// Mes économies (getMySavings; B27; spec §20; ux §15; T1, T2, T7, T45, T54, T59, T72; FQ109; A13's first half;
// docs/plans/stage-3-savings.md section 5): what a purchase is measured against, kept as the buyer reserves; what it
// saved, recorded once at the handover; and the page and its total, whatever the shops say next.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, DAY_MS, HOUR_MS } from "../pro/daily-prices.ts";
import { addBranch } from "../pro/shops.ts";
import { Inquiries } from "../requests/inquiries.ts";
import { Counter, idOf, keyed, made, refusalOf, type Person, type Seller, type Who } from "./counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const inquiries = new Inquiries(counter);

beforeAll(async () => {
  await daily.setUp();
  await daily.follow(idOf(counter.hisense));
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

type Shop = Seller & { readonly zoneId: string };

const savings = async (who: Person, query = ""): Promise<Json> => {
  const answer = await call(kit, "GET", `/v1/me/savings${query}`, who.access);
  if (answer.statusCode !== 200) throw new Error(`savings: the read answered ${answer.body}`);
  return answer.json<Json>();
};
const itemsOf = (page: Json) => page["items"] as Json[];
/** Their one purchase collected, as Mes économies says it. */
async function saved(who: Person): Promise<Json> {
  const [one, ...others] = itemsOf(await savings(who));
  if (one === undefined || others.length > 0) throw new Error("savings: expected one purchase");
  return one;
}

/** A shop of `zoneId`, or of a fresh zone, that sells `pack` at `amount` and counts `stock` units (none at 0). */
async function selling(pack: string, amount: number, zoneId?: string, stock = 0): Promise<Shop> {
  const at = await daily.shop(pack === idOf(counter.hisense) ? [] : [pack], zoneId);
  if (stock > 0) made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: stock }));
  await daily.confirm(at, pack, amount);
  return at;
}
/** Reserves `quantity` of the pack at the shop's price of the day, `more` in what it names. */
async function reserveAt(
  who: Who,
  pack: string,
  at: Shop,
  amount: number,
  quantity = 1,
  more: Json = {},
): Promise<Json> {
  const [price] = await kit.sql<{ id: string; version: number }[]>`
    SELECT id, version FROM app.retail_quote WHERE branch_id = ${at.branchId} AND variant_id = ${pack}`;
  return made(
    await call(kit, "POST", "/v1/reservations", who?.access, {
      payload: {
        source: { type: "daily_price", price_id: price?.id, price_version: price?.version, ...more },
        variant_id: pack,
        quantity,
        accepted_total_xof: amount * quantity,
      },
      headers: keyed(randomUUID()),
    }),
  );
}
function redeem(at: Shop, purchaseId: string, code: string, due: number, key = randomUUID()) {
  return call(kit, "POST", `/v1/purchases/${purchaseId}/redeem`, at.owner.access, {
    payload: { branch_id: at.branchId, code, expected_balance_xof: due, counter_receipt_reference: "Reçu 0007" },
    headers: keyed(key),
  });
}
/** The reservation collected; its purchase's id. */
async function collected(who: Person, at: Shop, reservation: Json): Promise<string> {
  const purchaseId = reservation["purchase_id"] as string;
  const code = await counter.codeOf(who, reservation);
  made(await redeem(at, purchaseId, code, reservation["total_xof"] as number));
  return purchaseId;
}
/** A purchase of the pack at the shop's price, collected. */
const bought = async (who: Person, pack: string, at: Shop, amount: number, quantity = 1): Promise<string> =>
  collected(who, at, await reserveAt(who, pack, at, amount, quantity));
/** The price a reservation will be measured against, by its shop's branch and its amount; undefined for none. */
async function referenceOf(reservation: Json): Promise<{ branch_id: string; amount_xof: number } | undefined> {
  const [row] = await kit.sql<{ branch_id: string; amount_xof: number }[]>`
    SELECT q.branch_id, v.amount_xof::int4 AS amount_xof FROM app.price_reference f
    JOIN app.retail_quote q ON q.id = f.price_id
    JOIN app.retail_quote_version v ON v.quote_id = f.price_id AND v.version = f.price_version
    WHERE f.reservation_id = ${idOf(reservation)}`;
  return row;
}
const publicPage = async (branchId: string): Promise<{ public_id: string; name: string; zone: Json }> => {
  const [row] = await kit.sql<{ public_id: string; name: string; zone_id: string; zone_name: string }[]>`
    SELECT b.public_id, b.name, z.id AS zone_id, z.name AS zone_name
    FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${branchId}`;
  if (row === undefined) throw new Error("savings: no such shop");
  return { public_id: row.public_id, name: row.name, zone: { id: row.zone_id, name: row.zone_name } };
};
/** The shop's price said again: the next version. */
const saidAgain = (at: Shop, pack: string, amount: number) => daily.confirm(at, pack, amount);

describe("what a purchase saved (T45; spec §20; A13)", () => {
  it("is the lowest price elsewhere as they reserved, less what was paid with its fees: 4 800 F CFA of the spec's example", async () => {
    const { id: zoneId } = await counter.area();
    const pack = idOf(counter.hisense);
    const at = { ...(await counter.seller(zoneId, 1)), zoneId };
    const reference = await selling(pack, 15_000, zoneId);
    await selling(pack, 15_500, zoneId);
    const awa = await counter.shopper([zoneId]);
    const intent = await counter.published(awa);
    const offer = made(
      await call(kit, "POST", `/v1/intents/${idOf(intent)}/offers`, at.owner.access, {
        payload: {
          branch_id: at.branchId,
          registration_id: idOf(at.registration),
          intent_revision: intent["revision"],
          quantity: 1,
          unit_price_xof: 10_000,
          fees: [{ label: "Emballage", amount_xof: 200 }],
          valid_until: intent["expires_at"],
          warranty_months: 0,
        },
        headers: keyed(randomUUID()),
      }),
    );
    const reservation = await counter.reserved(awa, offer);
    // Nothing before the handover.
    expect(await savings(awa)).toMatchObject({ total_xof: 0, items: [] });
    const confirmed = (await daily.line(reference, pack))?.["confirmed_at"];
    kit.clock.advance(HOUR_MS / 6);
    const purchaseId = await collected(awa, at, reservation);
    const purchase = (await call(kit, "GET", `/v1/purchases/${purchaseId}`, awa.access)).json<Json>();
    const receipt = purchase["receipt"] as Json;
    const page = await savings(awa);
    expect(page["total_xof"]).toBe(4_800);
    expect(page).not.toHaveProperty("next_cursor");
    expect(itemsOf(page)).toEqual([
      {
        purchase_id: purchaseId,
        product: receipt["product"],
        quantity: 1,
        branch: receipt["branch"],
        paid_xof: 10_200,
        collected_at: receipt["handed_over_at"],
        reference: {
          shop: await publicPage(reference.branchId),
          amount_xof: 15_000,
          total_xof: 15_000,
          confirmed_at: confirmed,
        },
        saved_xof: 4_800,
      },
    ]);
  });

  it("counts every unit collected, whichever price it was reserved at: of the day, or a private answer", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 5);
    await selling(pack, 14_300, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    await bought(debby, pack, at, 14_000, 3);
    expect(await saved(debby)).toMatchObject({
      quantity: 3,
      paid_xof: 42_000,
      reference: { amount_xof: 14_300, total_xof: 42_900 },
      saved_xof: 900,
    });
    // Nobody had a price as they asked; another shop has one as they reserve.
    const other = await daily.pack();
    const answering = await daily.shop([other]);
    made(await counter.recorded(answering, { variant_id: other, reason: "received", quantity: 1 }));
    const awa = await counter.shopper([answering.zoneId]);
    const asked = await inquiries.asked(awa, other, answering.zoneId);
    await selling(other, 14_300, answering.zoneId);
    const answer = await inquiries.answered(answering, idOf(asked), 13_500);
    const reservation = made(
      await call(kit, "POST", "/v1/reservations", awa.access, {
        payload: {
          source: { type: "price_answer", answer_id: idOf(answer), answer_version: answer["version"] },
          variant_id: other,
          quantity: 1,
          accepted_total_xof: 13_500,
        },
        headers: keyed(randomUUID()),
      }),
    );
    await collected(awa, answering, reservation);
    expect(await saved(awa)).toMatchObject({ paid_xof: 13_500, reference: { amount_xof: 14_300 }, saved_xof: 800 });
  });

  it("is 0 when nobody else was dearer, never negative, and stays listed with its evidence", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_500, undefined, 3);
    const other = await selling(pack, 14_300, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    await bought(debby, pack, at, 14_500);
    expect(await saved(debby)).toMatchObject({ reference: { amount_xof: 14_300 }, saved_xof: 0 });
    await saidAgain(other, pack, 14_500);
    await bought(debby, pack, at, 14_500);
    const page = await savings(debby);
    expect(page["total_xof"]).toBe(0);
    expect(itemsOf(page).map((one) => one["saved_xof"])).toEqual([0, 0]);
  });

  it("keeps what counted then, whatever that shop or the buyer's shop says after (A13, T45, T59)", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 3);
    const other = await selling(pack, 14_300, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    const reservation = await reserveAt(debby, pack, at, 14_000);
    const shop = await publicPage(other.branchId);
    await saidAgain(other, pack, 12_000);
    await saidAgain(at, pack, 13_000);
    const purchaseId = await collected(debby, at, reservation);
    const first = await saved(debby);
    expect(first).toMatchObject({
      purchase_id: purchaseId,
      paid_xof: 14_000,
      reference: { shop, amount_xof: 14_300 },
      saved_xof: 300,
    });
    // Renamed, its price taken down, a day gone, then the shop suspended: said as it was.
    await kit.sql`UPDATE app.branch SET name = 'Nouveau nom', version = version + 1 WHERE id = ${other.branchId}`;
    const version = (await daily.line(other, pack))?.["version"] as number;
    await daily.say(other, { variant_id: pack, expected_version: version });
    kit.clock.advance(2 * DAY_MS);
    for (const key of ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"])
      await counter.switched(key, "branch", other.branchId, false);
    expect(await saved(await counter.again(debby))).toEqual(first);
  });

  it("is recorded once however often the handover is sent (A13, T54)", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 3);
    await selling(pack, 14_300, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    const reservation = await reserveAt(debby, pack, at, 14_000);
    const purchaseId = reservation["purchase_id"] as string;
    const code = await counter.codeOf(debby, reservation);
    const key = randomUUID();
    const once = () => redeem(at, purchaseId, code, 14_000, key);
    // Two at once with one key, then one more; and another key after, which finds it handed over.
    const lock = (tx: TransactionSql) => tx`SELECT 1 FROM app.reservation WHERE id = ${idOf(reservation)} FOR UPDATE`;
    const twice = await counter.inTurn(lock, once, once);
    const answers: LightMyRequestResponse[] = [...twice, await once()];
    expect(answers.map((answer) => answer.statusCode)).toEqual([201, 201, 201]);
    expect((await redeem(at, purchaseId, code, 14_000)).statusCode).toBe(409);
    expect((await savings(debby))["total_xof"]).toBe(300);
    const [row] = await kit.sql<{ n: number }[]>`
      SELECT pg_catalog.count(*)::int4 AS n FROM app.saving WHERE purchase_id = ${purchaseId}`;
    expect(row?.n).toBe(1);
  });

  it("isn't said of a purchase that isn't collected: cancelled, or past its deadline", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 3);
    await selling(pack, 14_300, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    const reservation = await reserveAt(debby, pack, at, 14_000);
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, debby.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    await reserveAt(debby, pack, at, 14_000);
    kit.clock.advance(DAY_MS + HOUR_MS);
    expect(await savings(await counter.again(debby))).toMatchObject({ total_xof: 0, items: [] });
  });
});

describe("a price past any real one (T32)", () => {
  it("never stops a handover: too much for the units, it proves nothing; two within bounds still add up", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 5);
    const slip = await selling(pack, 600_000_000, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    const reservation = await reserveAt(debby, pack, at, 14_000, 2);
    expect(await referenceOf(reservation)).toEqual({ branch_id: slip.branchId, amount_xof: 600_000_000 });
    await collected(debby, at, reservation);
    const alone = await saved(debby);
    expect(alone["paid_xof"]).toBe(28_000);
    for (const absent of ["reference", "saved_xof"]) expect(alone).not.toHaveProperty(absent);
    for (let n = 0; n < 2; n += 1) await bought(debby, pack, at, 14_000);
    const answer = await call(kit, "GET", "/v1/me/savings", debby.access);
    expect(answer.json<Json>()["total_xof"]).toBe(2 * (600_000_000 - 14_000));
  });
});

describe("the price it's measured against (FQ109; T2, T64)", () => {
  it("is another merchant's, the lowest, the latest confirmed of two alike; without one, the purchase stays out of the total", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 5);
    const debby = await counter.shopper([at.zoneId]);
    // Their own merchant's other shop, dearer here, is no evidence: alone, there's none.
    const sister = await addBranch(kit, at, at.zoneId, "Deuxième boutique");
    await daily.register({ ...at, branchId: sister }, [pack]);
    await daily.confirm({ ...at, branchId: sister }, pack, 14_900);
    await bought(debby, pack, at, 14_000);
    const alone = await saved(debby);
    expect(alone["paid_xof"]).toBe(14_000);
    for (const absent of ["reference", "saved_xof"]) expect(alone).not.toHaveProperty(absent);
    await selling(pack, 14_600, at.zoneId);
    const earlier = await selling(pack, 14_300, at.zoneId);
    kit.clock.advance(1_000);
    const later = await selling(pack, 14_300, at.zoneId);
    const second = await reserveAt(debby, pack, at, 14_000);
    expect(await referenceOf(second)).toEqual({ branch_id: later.branchId, amount_xof: 14_300 });
    expect(earlier.branchId).not.toBe(later.branchId);
    await collected(debby, at, second);
    const page = await savings(debby);
    expect(page["total_xof"]).toBe(300);
    expect(itemsOf(page).map((one) => one["saved_xof"])).toEqual([300, undefined]);
  });

  it("counts as they reserve: not a price taken down, on a shelf without a free unit, hidden, or 24 hours old (T2)", async () => {
    const pack = await daily.pack();
    const old = await selling(pack, 13_000);
    kit.clock.advance(DAY_MS - HOUR_MS);
    const { zoneId } = old;
    const at = await selling(pack, 14_000, zoneId, 5);
    const down = await selling(pack, 13_100, zoneId);
    await daily.say(down, {
      variant_id: pack,
      expected_version: (await daily.line(down, pack))?.["version"] as number,
    });
    const empty = await selling(pack, 13_200, zoneId, 1);
    made(await counter.recorded(empty, { variant_id: pack, reason: "shelf_sale", quantity: 1 }));
    const off = await selling(pack, 13_300, zoneId);
    await counter.switched("daily_prices", "branch", off.branchId, false);
    await selling(pack, 14_300, zoneId);
    /** What another buyer's reservation is measured against now: its amount. */
    const reserving = async (): Promise<number | undefined> => {
      const who = await counter.shopper([zoneId]);
      return (await referenceOf(await reserveAt(who, pack, at, 14_000)))?.amount_xof;
    };
    expect(await reserving()).toBe(13_000);
    kit.clock.advance(HOUR_MS);
    expect(await reserving()).toBe(14_300);
    await daily.confirm({ ...old, owner: await counter.again(old.owner) }, pack, 13_000);
    expect(await reserving()).toBe(13_000);
  });

  it("is looked for where the buyer would have gone: Mes zones and the shop's own, or their request's zones", async () => {
    const pack = idOf(counter.hisense);
    const [home, far, away] = [await counter.area(), await counter.area(), await counter.area()];
    const at = { ...(await counter.seller(far.id, 5)), zoneId: far.id };
    await daily.confirm(at, pack, 150_000);
    const mine = await selling(pack, 160_000, home.id);
    await selling(pack, 151_000, away.id);
    const debby = await counter.shopper([home.id]);
    // The shop's zone, outside theirs, is one they accept for this reservation.
    const accepted = { accepted_zone_id: far.id };
    const first = await reserveAt(debby, pack, at, 150_000, 1, accepted);
    expect(await referenceOf(first)).toEqual({ branch_id: mine.branchId, amount_xof: 160_000 });
    await collected(debby, at, first);
    const near = await selling(pack, 155_000, far.id);
    const second = await reserveAt(debby, pack, at, 150_000, 1, accepted);
    expect(await referenceOf(second)).toEqual({ branch_id: near.branchId, amount_xof: 155_000 });
    // A request's zones are its own, whatever Mes zones become: here the shop's zone alone, not the cheaper one's.
    const awa = await counter.shopper([far.id]);
    const intent = await counter.published(awa);
    await counter.choosing(awa, [home.id, away.id]);
    const reservation = await counter.reserved(awa, await counter.offered(intent, at));
    expect(await referenceOf(reservation)).toMatchObject({ branch_id: near.branchId });
  });

  it("is for new goods alone, of the very pack: a used one, or another pack, has none (FQ108)", async () => {
    const { id: zoneId } = await counter.area();
    const at = await counter.seller(zoneId, 1);
    await selling(await daily.pack(), 90_000, zoneId);
    const { awa, reservation } = await counter.bought(at, zoneId);
    expect(await referenceOf(reservation)).toBeUndefined();
    await collected(awa, { ...at, zoneId }, reservation);
    expect(await saved(awa)).not.toHaveProperty("reference");
    // The pack's price new, beside one sold used.
    const sealed = await selling(idOf(counter.hisense), 200_000, zoneId);
    const selection = { variant_id: idOf(counter.hisense), condition: "used", availability: "available" };
    const registered = made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
        payload: { selections: [selection], confirmed: true },
        headers: keyed(randomUUID()),
      }),
    );
    const used = (registered["results"] as Json[])[0]?.["registration"] as Json;
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
        payload: { variant_id: idOf(counter.hisense), condition: "used", reason: "received", quantity: 1 },
        headers: keyed(randomUUID()),
      }),
    );
    const ben = await counter.shopper([zoneId]);
    const intent = await counter.published(ben, { condition: "used" });
    const reserved = await counter.reserved(ben, await counter.offered(intent, { ...at, registration: used }));
    expect(await referenceOf(reserved)).toBeUndefined();
    // The database refuses it too (0055).
    const kept = kit.sql`
      INSERT INTO app.price_reference (reservation_id, price_id, price_version, shop_name, zone_id, zone_name)
      SELECT ${idOf(reserved)}, q.id, q.version, b.name, z.id, z.name
      FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id JOIN app.zone z ON z.id = b.zone_id
      WHERE q.branch_id = ${sealed.branchId} AND q.variant_id = ${idOf(counter.hisense)}`;
    await expect(kept).rejects.toMatchObject({ code: "23000" });
  });

  it("is the price that replaced one as they reserved, not a dearer shop's (T1)", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 3);
    const other = await selling(pack, 14_300, at.zoneId);
    await selling(pack, 19_000, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    /** The reservation has its time, and waits `ms` to write its purchase; the other shop confirms meanwhile. */
    const confirmedMeanwhile = async (who: Person, amount: number, ms: number): Promise<Json> => {
      let reserving: Promise<Json> | undefined;
      await kit.sql.begin(async (tx) => {
        const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
        await tx`LOCK TABLE app.purchase IN SHARE ROW EXCLUSIVE MODE`;
        reserving = reserveAt(who, pack, at, 14_000);
        await counter.waitingOn([me?.pid ?? 0], 1);
        kit.clock.advance(ms);
        await saidAgain(other, pack, amount);
      });
      if (reserving === undefined) throw new Error("savings: the reservation didn't start");
      return reserving;
    };
    const kept = await confirmedMeanwhile(debby, 14_200, 1_000);
    expect(await referenceOf(kept)).toEqual({ branch_id: other.branchId, amount_xof: 14_200 });
    // Held up a minute, it's made all the same, with nothing to measure it against.
    const late = await confirmedMeanwhile(await counter.shopper([at.zoneId]), 14_100, 60_000);
    expect(late["state"]).toBe("reserved");
    expect(await referenceOf(late)).toBeUndefined();
  });
});

describe("Mes économies (getMySavings; B27)", () => {
  it("pages the last collected first, ties by id, each once, under one total of them all", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 10);
    const debby = await counter.shopper([at.zoneId]);
    const none = await bought(debby, pack, at, 14_000);
    kit.clock.advance(1_000);
    await selling(pack, 14_300, at.zoneId);
    // Collected at one instant, as at two counters.
    const tied: string[] = [];
    for (let n = 0; n < 3; n += 1) tied.push(await bought(debby, pack, at, 14_000));
    kit.clock.advance(1_000);
    const last = await bought(debby, pack, at, 14_000, 2);
    const order = [last, ...tied.sort(), none];
    const times = itemsOf(await savings(debby)).map((one) => one["collected_at"]);
    expect(new Set(times.slice(1, 4)).size).toBe(1);
    for (const limit of [1, 2, 3, 5]) {
      const seen: unknown[] = [];
      let cursor: string | undefined;
      do {
        const page = await savings(debby, `?limit=${String(limit)}${cursor === undefined ? "" : `&cursor=${cursor}`}`);
        expect(page["total_xof"]).toBe(5 * 300);
        expect(itemsOf(page).length).toBeLessThanOrEqual(limit);
        seen.push(...itemsOf(page).map((one) => one["purchase_id"]));
        cursor = page["next_cursor"] as string | undefined;
      } while (cursor !== undefined);
      expect(seen).toEqual(order);
    }
  });

  it("is its buyer's alone, a guest UNAUTHENTICATED; a cursor that isn't one INVALID_REQUEST (T7)", async () => {
    const pack = await daily.pack();
    const at = await selling(pack, 14_000, undefined, 3);
    await selling(pack, 14_300, at.zoneId);
    const debby = await counter.shopper([at.zoneId]);
    await bought(debby, pack, at, 14_000);
    for (const other of [await counter.shopper([at.zoneId]), at.owner])
      expect(await savings(other)).toMatchObject({ total_xof: 0, items: [] });
    expect((await call(kit, "GET", "/v1/me/savings", undefined)).statusCode).toBe(401);
    // Another buyer's purchase, one of theirs not collected yet, one that isn't there and no id at all: the same.
    const ready = (await reserveAt(debby, pack, at, 14_000))["purchase_id"] as string;
    const others = await bought(await counter.shopper([at.zoneId]), pack, at, 14_000);
    const refused = [];
    for (const cursor of [others, ready, "pur_a", "%00", "a%20b"]) {
      const answer = await call(kit, "GET", `/v1/me/savings?cursor=${cursor}`, debby.access);
      expect([answer.statusCode, answer.json<Json>()["param"]], cursor).toEqual([422, "cursor"]);
      refused.push(refusalOf(answer));
    }
    expect(new Set(refused).size).toBe(1);
  });
});
