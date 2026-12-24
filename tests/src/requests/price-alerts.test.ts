// Mes alertes (listMyPriceAlerts, createPriceAlert, updatePriceAlert, deletePriceAlert; B25; spec §6, §20; A12; T1,
// T2, T7, T8, T24, T46, T54, T64; FQ112, FQ113; docs/plans/stage-3-alerts.md section 6): what's kept; what reaches an
// alert, and when it stops; each refusal; a change, a pause, a renewal, a deletion; what a merge or a stop leaves; and
// the worker's hits, each once, the races on real connections included.
import { randomUUID } from "node:crypto";
import {
  fakeEmbedding,
  jobDue,
  matchBranchPrices,
  matchPriceAlert,
  matchStockMove,
  workOnce,
  type ClaimedJob,
} from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Person, type Who } from "../counter/counter.ts";
import { call, Places, whileLocked } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, DAY_MS, HOUR_MS } from "../pro/daily-prices.ts";
import { randomId } from "../random.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
let debby: Person;

beforeAll(() => daily.setUp());
beforeEach(async () => {
  debby = await counter.shopper([]);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const TARGET = 15_000;
const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const same = (a: unknown, b: string) => {
  expect(Date.parse(String(a))).toBe(Date.parse(b));
};
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
async function later(ms: number): Promise<void> {
  kit.clock.advance(ms);
  debby = await counter.again(debby);
}

const create = (who: Who, pack: string, zones: readonly string[], target = TARGET, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/me/price-alerts", who?.access, {
    payload: { variant_id: pack, target_xof: target, zone_ids: zones },
    headers: keyed(key),
  });
const alertOf = (answer: LightMyRequestResponse, status = 201): Json => {
  if (answer.statusCode !== status) throw new Error(`price-alerts: answered ${answer.body}`);
  return answer.json<Json>()["alert"] as Json;
};
const change = (who: Who, alert: Json, payload: Json, version = alert["version"] as number | null) =>
  call(kit, "PATCH", `/v1/me/price-alerts/${idOf(alert)}`, who?.access, {
    payload,
    headers: version === null ? {} : { "if-match": `"${String(version)}"` },
  });
const remove = (who: Who, alert: Json) => call(kit, "DELETE", `/v1/me/price-alerts/${idOf(alert)}`, who?.access);
const list = async (who: Who): Promise<Json> => {
  const answer = await call(kit, "GET", "/v1/me/price-alerts", who?.access);
  if (answer.statusCode !== 200) throw new Error(`price-alerts: the list answered ${answer.body}`);
  return answer.json<Json>();
};
const itemsOf = async (who: Who) => (await list(who))["items"] as Json[];
const only = async (who: Who): Promise<Json> => {
  const [first, ...rest] = await itemsOf(who);
  if (first === undefined || rest.length > 0) throw new Error("price-alerts: not one alert");
  return first;
};
const amountOf = (alert: Json) => (alert["reached"] as Json | undefined)?.["amount_xof"];

const HANDLERS = {
  "price_alert.match": matchPriceAlert,
  "branch_prices.match": matchBranchPrices,
  "stock_move.match": matchStockMove,
} as const;
const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };

/** The open job of `kind` for the subject, as the worker claims it. Undefined when none is open. */
async function claim(kind: keyof typeof HANDLERS, subject: unknown): Promise<ClaimedJob | undefined> {
  const [row] = await kit.sql<{ id: string; claims: number; attempts: number }[]>`
    UPDATE app.job SET state = 'running', claims = claims + 1, attempts = attempts + 1,
                       lease_until = '9999-12-31T00:00:00Z'
    WHERE kind = ${kind} AND subject_id = ${String(subject)} AND state IN ('queued', 'running')
    RETURNING id, claims, attempts`;
  if (row === undefined) return undefined;
  return { id: row.id, kind, subjectId: String(subject), claim: row.claims, attempt: row.attempts, crashes: 0 };
}
/** The worker handling the open job of `kind` for the subject; what it said. Undefined when none is open. */
async function worked(kind: keyof typeof HANDLERS, subject: unknown): Promise<string | undefined> {
  const job = await claim(kind, subject);
  return job === undefined ? undefined : HANDLERS[kind](deps, job);
}
/** The branch's prices looked at again, as after a confirmation. */
async function looked(branchId: string): Promise<string | undefined> {
  await kit.sql.begin((tx) => jobDue(tx, "branch_prices.match", branchId, randomId("job"), kit.clock.peek()));
  return worked("branch_prices.match", branchId);
}
/** The movements that brought units back to the shop's line of the pack and have a look queued, handled. */
async function restocked(branchId: string): Promise<number> {
  const moves = await kit.sql<{ id: string }[]>`
    SELECT m.id FROM app.stock_move m JOIN app.job j ON j.kind = 'stock_move.match' AND j.subject_id = m.id
    WHERE m.branch_id = ${branchId} AND j.state = 'queued'`;
  for (const { id } of moves) expect(await worked("stock_move.match", id)).toBe("matched");
  return moves.length;
}
/** The amounts that reached the alert, as the database keeps them, in the order they were found. */
const hits = async (alert: Json) =>
  (
    await kit.sql<{ amount: number }[]>`
      SELECT v.amount_xof::int4 AS amount FROM app.price_alert_hit h
      JOIN app.retail_quote_version v ON v.quote_id = h.price_id AND v.version = h.amount_version
      WHERE h.alert_id = ${idOf(alert)} ORDER BY h.found_at, v.amount_xof`
  ).map((row) => row.amount);

describe("an alert (A12; FQ112, FQ113)", () => {
  it("keeps one pack, its price and its zones for 30 days, asks no shop and holds nothing", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: 2 }));
    const other = await counter.area();
    const told = async () => (await kit.sql`SELECT 1 FROM app.outbox_event`).length;
    const before = await told();
    const answer = await create(debby, pack, [at.zoneId, other.id]);
    const alert = alertOf(answer);
    expect(alert).toMatchObject({ version: 1, state: "active", target_xof: TARGET, variant: { id: pack } });
    expect(new Set((alert["zones"] as Json[]).map(idOf))).toEqual(new Set([at.zoneId, other.id]));
    same(alert["expires_at"], instant(30 * DAY_MS));
    expect(alert).not.toHaveProperty("reached");
    expect(await list(debby)).toMatchObject({ items: [alert], limit: 10 });
    // Nothing of it leaves: no event, no question, no reservation, and the shop's stock as it was.
    expect(await told()).toBe(before);
    expect(await kit.sql`SELECT 1 FROM app.price_inquiry WHERE user_id = ${debby.id}`).toHaveLength(0);
    expect(await kit.sql`SELECT 1 FROM app.reservation WHERE user_id = ${debby.id}`).toHaveLength(0);
    const [line] = await kit.sql`SELECT on_hand, free FROM app.branch_stock WHERE branch_id = ${at.branchId}
                                 AND variant_id = ${pack}`;
    expect(line).toEqual({ on_hand: 2, free: 2 });
  });

  it("is reached by the lowest price that counts in its zones, at its target or under it, until that price ends (T2)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const near = await daily.shop([pack], at.zoneId);
    const away = await daily.shop([pack]);
    await daily.confirm(away, pack, 10_000);
    await daily.confirm(at, pack, TARGET + 1);
    alertOf(await create(debby, pack, [at.zoneId]));
    expect(amountOf(await only(debby))).toBeUndefined();
    await daily.confirm(at, pack, TARGET);
    const reached = (await only(debby))["reached"] as Json;
    expect(reached).toMatchObject({ amount_xof: TARGET, shop: { zone: { id: at.zoneId } } });
    same(reached["confirmed_at"], instant());
    kit.clock.advance(1);
    await daily.confirm(near, pack, TARGET - 500);
    expect(amountOf(await only(debby))).toBe(TARGET - 500);
    // The other shop says it has none left: the first one's price is the lowest again, until its 24th hour.
    await daily.change(near, pack, "set_availability", { availability: "unavailable" });
    expect(amountOf(await only(debby))).toBe(TARGET);
    await later(DAY_MS - 2);
    expect(amountOf(await only(debby))).toBe(TARGET);
    kit.clock.advance(1);
    expect(amountOf(await only(debby))).toBeUndefined();
  });

  it("says at once when a price reaches it as it's made (B25)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, TARGET);
    expect(amountOf(alertOf(await create(debby, pack, [at.zoneId])))).toBe(TARGET);
  });

  it("is refused on a pack not followed, a zone not open, one that has an alert, and past ten (FQ113)", async () => {
    const zone = await counter.area();
    const packs: string[] = [];
    while (packs.length < 11) packs.push(await daily.pack());
    const unfollowed = idOf(await counter.variant());
    debby = await counter.again(debby);
    const [first = "", ...others] = packs;
    expect(codeOf(await create(debby, unfollowed, [zone.id]))).toEqual([409, "NOT_FOLLOWED"]);
    expect(codeOf(await create(debby, randomId("var"), [zone.id]))).toEqual([409, "NOT_FOLLOWED"]);
    expect(codeOf(await create(debby, first, [zone.id, randomId("zon")]))).toEqual([
      422,
      "ZONE_NOT_ACTIVE",
      "zone_ids",
    ]);
    expect(codeOf(await create(debby, first, [zone.id], TARGET, null))).toEqual([
      422,
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    const kept = alertOf(await create(debby, first, [zone.id]));
    expect(codeOf(await create(debby, first, [zone.id], TARGET - 1))).toEqual([409, "STATE_CONFLICT"]);
    for (const pack of others.slice(0, 8)) alertOf(await create(debby, pack, [zone.id]));
    // One paused still counts. The tenth and an eleventh at once: one is kept.
    alertOf(await change(debby, kept, { paused: true }), 200);
    const last = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${debby.id} FOR NO KEY UPDATE`,
      () => create(debby, others[8] ?? "", [zone.id]),
      () => create(debby, others[9] ?? "", [zone.id]),
    );
    expect(last.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(await itemsOf(debby)).toHaveLength(10);
    expect((await remove(debby, kept)).statusCode).toBe(204);
    alertOf(await create(debby, first, [zone.id]));
  });

  it("waits for a zone being closed, and is refused once it is (T24)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const kept = alertOf(await create(debby, await daily.pack(), [(await counter.area()).id]));
    for (const sent of [() => create(debby, pack, [at.zoneId]), () => change(debby, kept, { zone_ids: [at.zoneId] })]) {
      const refused = await whileLocked(kit, sent, async (tx) => {
        await tx`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
      });
      expect(codeOf(refused)).toEqual([422, "ZONE_NOT_ACTIVE", "zone_ids"]);
      await kit.sql`UPDATE app.zone SET active = true WHERE id = ${at.zoneId}`;
    }
  });

  it("made twice by one key is one, and by two keys at once too (T54)", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const key = randomUUID();
    const once = await create(debby, pack, [zone.id], TARGET, key);
    const again = await create(debby, pack, [zone.id], TARGET, key);
    expect([again.statusCode, again.body]).toEqual([once.statusCode, once.body]);
    expect(codeOf(await create(debby, pack, [zone.id], TARGET + 1, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const other = await daily.pack();
    const both = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${debby.id} FOR NO KEY UPDATE`,
      () => create(debby, other, [zone.id]),
      () => create(debby, other, [zone.id]),
    );
    expect(both.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(await itemsOf(debby)).toHaveLength(2);
  });

  it("is its buyer's alone: another's and a missing one answer alike, to every command (T7)", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const alert = alertOf(await create(debby, pack, [zone.id]));
    const ben = await counter.shopper([]);
    expect(await itemsOf(ben)).toEqual([]);
    for (const one of [alert, { id: randomId("pal"), version: 1 }]) {
      expect(codeOf(await change(ben, one, { paused: true }))).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await change(ben, one, { paused: true }, null))).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await change(ben, one, { paused: true }, 7))).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await remove(ben, one))).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await change(undefined, one, { paused: true }))).toEqual([401, "UNAUTHENTICATED"]);
      expect(codeOf(await remove(undefined, one))).toEqual([401, "UNAUTHENTICATED"]);
    }
    expect(codeOf(await create(undefined, pack, [zone.id]))).toEqual([401, "UNAUTHENTICATED"]);
    expect(await only(debby)).toEqual(alert);
  });

  it("lists those reached first, then the last made", async () => {
    const at = await daily.shop([]);
    const packs = [await daily.pack(), await daily.pack(), await daily.pack()];
    for (const pack of packs) {
      alertOf(await create(debby, pack, [at.zoneId]));
      kit.clock.advance(1_000);
    }
    const [first = "", second = "", third = ""] = packs;
    const order = async () => (await itemsOf(debby)).map((alert) => (alert["variant"] as Json)["id"]);
    expect(await order()).toEqual([third, second, first]);
    await daily.register(at, [first]);
    await daily.confirm(at, first, TARGET);
    expect(await order()).toEqual([first, third, second]);
    // A price in the zone of another alert alone reaches neither.
    const elsewhere = await daily.shop([second]);
    await daily.confirm(elsewhere, second, TARGET);
    const extra = await daily.pack();
    alertOf(await create(debby, extra, [elsewhere.zoneId]));
    expect((await itemsOf(debby)).filter((alert) => "reached" in alert)).toHaveLength(1);
  });
});

describe("changing one", () => {
  it("replaces what's sent and nothing else, from the version read (T54)", async () => {
    const pack = await daily.pack();
    const [here, there] = [await daily.shop([pack]), await daily.shop([pack])];
    await daily.confirm(here, pack, TARGET);
    await daily.confirm(there, pack, TARGET + 2_000);
    const alert = alertOf(await create(debby, pack, [here.zoneId], TARGET - 1));
    expect(codeOf(await change(debby, alert, { target_xof: 1 }, null))).toEqual([422, "INVALID_REQUEST", "If-Match"]);
    kit.clock.advance(1_000);
    const raised = alertOf(await change(debby, alert, { target_xof: TARGET }), 200);
    expect(raised).toMatchObject({ version: 2, target_xof: TARGET, zones: alert["zones"], state: "active" });
    expect(raised["expires_at"]).toBe(alert["expires_at"]);
    expect(amountOf(raised)).toBe(TARGET);
    const late = await change(debby, alert, { paused: true });
    expect([...codeOf(late), late.json<Json>()["current_version"]]).toEqual([409, "VERSION_CONFLICT", 2]);
    const moved = alertOf(await change(debby, raised, { zone_ids: [there.zoneId] }), 200);
    expect(moved).toMatchObject({ version: 3, target_xof: TARGET, zones: [{ id: there.zoneId }] });
    expect(moved).not.toHaveProperty("reached");
    expect(codeOf(await change(debby, moved, { zone_ids: [randomId("zon")] }))).toEqual([
      422,
      "ZONE_NOT_ACTIVE",
      "zone_ids",
    ]);
    expect(await only(debby)).toEqual(moved);
  });

  it("paused finds nothing, its days going on; watching again, or renewed, it's found (FQ113)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    const paused = alertOf(await change(debby, alert, { paused: true }), 200);
    expect(paused).toMatchObject({ state: "paused", expires_at: alert["expires_at"] });
    await daily.confirm(at, pack, TARGET);
    expect(await only(debby)).toEqual(paused);
    const again = alertOf(await change(debby, paused, { paused: false }), 200);
    expect(again).toMatchObject({ state: "active", expires_at: alert["expires_at"] });
    expect(amountOf(again)).toBe(TARGET);
    await later(HOUR_MS);
    const still = alertOf(await change(debby, again, { renew: true, paused: true }), 200);
    expect(still["state"]).toBe("paused");
    same(still["expires_at"], instant(30 * DAY_MS));
    kit.clock.advance(1_000);
    const renewed = alertOf(await change(debby, still, { renew: true }), 200);
    expect(renewed["state"]).toBe("active");
    same(renewed["expires_at"], instant(30 * DAY_MS));
  });

  it("watches until its last instant excluded, then only a renewal starts it again (T1)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    await later(30 * DAY_MS - 1);
    const owner = await counter.again(at.owner);
    await daily.confirm({ ...at, owner }, pack, TARGET);
    expect(await only(debby)).toMatchObject({ state: "active", reached: { amount_xof: TARGET } });
    kit.clock.advance(1);
    const ended = await only(debby);
    expect(ended).toMatchObject({ state: "expired" });
    expect(ended).not.toHaveProperty("reached");
    // Watching again doesn't bring its days back.
    const unpaused = alertOf(await change(debby, alert, { paused: false }), 200);
    expect(unpaused["state"]).toBe("expired");
    expect(alertOf(await change(debby, unpaused, { renew: true }), 200)).toMatchObject({
      state: "active",
      reached: { amount_xof: TARGET },
    });
  });

  it("deleted, it's gone with its zones and its hits; sent again, nothing more (T7)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    expect(await worked("price_alert.match", idOf(alert))).toBe("matched");
    expect(await hits(alert)).toEqual([TARGET]);
    expect((await remove(debby, alert)).statusCode).toBe(204);
    expect(codeOf(await remove(debby, alert))).toEqual([404, "NOT_FOUND"]);
    expect(await itemsOf(debby)).toEqual([]);
    const id = idOf(alert);
    expect(await kit.sql`SELECT 1 FROM app.price_alert_zone WHERE alert_id = ${id}`).toHaveLength(0);
    expect(await kit.sql`SELECT 1 FROM app.price_alert_hit WHERE alert_id = ${id}`).toHaveLength(0);
  });
});

describe("a pack stopped or merged since (T64)", () => {
  it("says it's no longer followed, and doesn't watch again until it is; Studio counts what stops with it", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    const ben = await counter.shopper([]);
    const paused = alertOf(await create(ben, pack, [at.zoneId]));
    const affected = async () => (await daily.stopPreview(pack)).preview["affected"];
    expect(await affected()).toMatchObject({ price_alerts: 2 });
    alertOf(await change(ben, paused, { paused: true }), 200);
    expect(await affected()).toMatchObject({ price_alerts: 1 });
    await daily.stop(pack);
    const stopped = await only(debby);
    expect(stopped).toMatchObject({ state: "not_followed", expires_at: alert["expires_at"] });
    expect(stopped).not.toHaveProperty("reached");
    for (const again of [{ renew: true }, { paused: false }]) {
      expect(codeOf(await change(debby, stopped, again))).toEqual([409, "NOT_FOLLOWED"]);
    }
    const lowered = alertOf(await change(debby, stopped, { target_xof: TARGET - 1 }), 200);
    expect(lowered).toMatchObject({ state: "not_followed", target_xof: TARGET - 1, version: 2 });
    await daily.follow(pack);
    expect(await only(debby)).toMatchObject({ state: "active" });
    expect(await affected()).toMatchObject({ price_alerts: 1 });
    // Sold used alone since, it isn't compared, though Studio still follows it.
    await daily.nextVersion(pack, { conditions: ["used"] });
    expect(await only(debby)).toMatchObject({ state: "not_followed" });
    expect(await affected()).toMatchObject({ price_alerts: 0 });
  });

  it("reads as the pack kept: reached by its prices, and no second one is made on it", async () => {
    const [duplicate, kept] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([kept]);
    await daily.confirm(at, kept, TARGET);
    const alert = alertOf(await create(debby, duplicate, [at.zoneId]));
    const other = await counter.shopper([]);
    alertOf(await create(other, kept, [at.zoneId]));
    alertOf(await create(other, duplicate, [at.zoneId], TARGET - 1));
    await daily.merged(duplicate, kept);
    expect(await only(debby)).toMatchObject({
      id: idOf(alert),
      variant: { id: kept },
      reached: { amount_xof: TARGET },
    });
    expect(codeOf(await create(debby, kept, [at.zoneId]))).toEqual([409, "STATE_CONFLICT"]);
    expect(codeOf(await create(debby, duplicate, [at.zoneId]))).toEqual([409, "NOT_FOLLOWED"]);
    // Two made before it, each with its own target, stay.
    expect((await itemsOf(other)).map(amountOf)).toEqual([TARGET, undefined]);
    await worked("branch_prices.match", at.branchId);
    expect(await hits(alert)).toEqual([TARGET]);
    expect((await daily.stopPreview(kept)).preview["affected"]).toMatchObject({ price_alerts: 3 });
  });
});

describe("what reached it, once (T46; spec §31)", () => {
  it("records each amount once, however often it's confirmed; another, or the first again after it, is new", async () => {
    const pack = await daily.pack();
    let at = await daily.shop([pack]);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    expect(await worked("price_alert.match", idOf(alert))).toBe("matched");
    expect(await hits(alert)).toEqual([]);
    const said = async (amount: number) => {
      kit.clock.advance(1_000);
      await daily.confirm(at, pack, amount);
      expect(await worked("branch_prices.match", at.branchId)).toBe("matched");
    };
    await said(TARGET + 1);
    expect(await hits(alert)).toEqual([]);
    await said(TARGET);
    await said(TARGET);
    kit.clock.advance(20 * HOUR_MS);
    at = { ...at, owner: await counter.again(at.owner) };
    await said(TARGET);
    expect(await hits(alert)).toEqual([TARGET]);
    await said(TARGET - 500);
    expect(await hits(alert)).toEqual([TARGET, TARGET - 500]);
    await said(TARGET);
    expect(await hits(alert)).toEqual([TARGET, TARGET - 500, TARGET]);
  });

  it("leaves out what doesn't count or isn't watched: a pause, the end, another zone, a price gone before the look", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    const ben = await counter.shopper([]);
    const paused = alertOf(await create(ben, pack, [at.zoneId]));
    alertOf(await change(ben, paused, { paused: true }), 200);
    const elsewhere = alertOf(await create(await counter.shopper([]), pack, [(await counter.area()).id]));
    const lower = alertOf(await create(await counter.shopper([]), pack, [at.zoneId], TARGET - 1));
    await daily.confirm(at, pack, TARGET);
    await daily.change(at, pack, "pause");
    expect(await worked("branch_prices.match", at.branchId)).toBe("matched");
    expect(await hits(alert)).toEqual([]);
    await daily.change(at, pack, "resume");
    await worked("branch_prices.match", at.branchId);
    expect(await hits(alert)).toEqual([TARGET]);
    // Looked at one by one, they're left out too.
    for (const none of [paused, elsewhere, lower]) {
      expect(await hits(none)).toEqual([]);
      expect(await worked("price_alert.match", idOf(none))).toBe("matched");
      expect(await hits(none)).toEqual([]);
    }
    // Changed, it's looked at again; ended, it isn't, nor counted by Studio.
    alertOf(await change(ben, { ...paused, version: 2 }, { paused: false }), 200);
    expect(await worked("price_alert.match", idOf(paused))).toBe("matched");
    expect(await hits(paused)).toEqual([TARGET]);
    kit.clock.advance(30 * DAY_MS);
    const owner = await counter.again(at.owner);
    await daily.confirm({ ...at, owner }, pack, TARGET - 1);
    await worked("branch_prices.match", at.branchId);
    expect(await hits(alert)).toEqual([TARGET]);
    expect((await daily.stopPreview(pack)).preview["affected"]).toMatchObject({ price_alerts: 0 });
  });

  it("is found when the alert is made as the price is confirmed, whichever is kept first (T24)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await worked("branch_prices.match", at.branchId);
    // The confirmation has written its price and waits to end; the alert is made and matched before it's kept.
    let alert: Json = {};
    let confirmed: Promise<unknown> = Promise.resolve();
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
               VALUES (${randomId("job")}, 'branch_prices.match', ${at.branchId}, 'queued', 0, 0, 0, ${instant()},
                       ${instant()}, ${instant()})`;
      confirmed = daily.confirm(at, pack, TARGET);
      await counter.waitingOn([me?.pid ?? 0], 1);
      alert = alertOf(await create(debby, pack, [at.zoneId]));
      expect(await worked("price_alert.match", idOf(alert))).toBe("matched");
      expect(await hits(alert)).toEqual([]);
    });
    await confirmed;
    expect(await worked("branch_prices.match", at.branchId)).toBe("matched");
    expect(await hits(alert)).toEqual([TARGET]);
  });

  it("two people confirming at one shop at once queue one look, and neither waits for a failure (T55)", async () => {
    const packs = [await daily.pack(), await daily.pack()];
    const at = await daily.shop(packs);
    const alerts = [
      alertOf(await create(debby, packs[0] ?? "", [at.zoneId])),
      alertOf(await create(debby, packs[1] ?? "", [at.zoneId])),
    ];
    await Promise.all(packs.map((pack) => daily.confirm(at, pack, TARGET)));
    expect(
      await kit.sql`SELECT 1 FROM app.job WHERE kind = 'branch_prices.match' AND subject_id = ${at.branchId}`,
    ).toHaveLength(1);
    await worked("branch_prices.match", at.branchId);
    for (const alert of alerts) expect(await hits(alert)).toEqual([TARGET]);
  });

  it("is found when a product is sold again: available again, or registered again (spec §31)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    const foundAfter = async (away: () => Promise<unknown>, back: () => Promise<unknown>) => {
      await away();
      expect(await looked(at.branchId)).toBe("matched");
      expect(await hits(alert)).toEqual([]);
      await back();
      expect(await worked("branch_prices.match", at.branchId)).toBe("matched");
      expect(await hits(alert)).toEqual([TARGET]);
      await kit.sql`DELETE FROM app.price_alert_hit WHERE alert_id = ${idOf(alert)}`;
    };
    await foundAfter(
      () => daily.change(at, pack, "set_availability", { availability: "unavailable" }),
      () => daily.change(at, pack, "set_availability", { availability: "available" }),
    );
    await foundAfter(
      () => daily.change(at, pack, "remove"),
      () => daily.register(at, [pack]),
    );
  });

  it("is found when units come back to a line sold out: received, or given up by a reservation (spec §31)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const moved = async (reason: string, quantity: number) =>
      made(await counter.recorded(at, { variant_id: pack, reason, quantity }));
    await moved("received", 1);
    // Not priced yet, as this movement reads it: a price may be being confirmed at this instant.
    expect(await restocked(at.branchId)).toBe(1);
    // A pack Le Prix du Jour doesn't follow has nothing to look for.
    const unfollowed = idOf(await counter.variant());
    await daily.register(at, [unfollowed]);
    made(await counter.recorded(at, { variant_id: unfollowed, reason: "received", quantity: 1 }));
    expect(await restocked(at.branchId)).toBe(0);
    await moved("shelf_sale", 1);
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    await worked("branch_prices.match", at.branchId);
    await worked("price_alert.match", idOf(alert));
    expect(await hits(alert)).toEqual([]);
    await moved("received", 2);
    expect(await restocked(at.branchId)).toBe(1);
    expect(await hits(alert)).toEqual([TARGET]);
    // More units on a line that has some change nothing.
    await moved("received", 1);
    expect(await restocked(at.branchId)).toBe(0);
    // The last one reserved, then given up.
    await moved("shelf_sale", 2);
    const quote = (await only(debby))["reached"] as Json;
    const ben = await counter.shopper([at.zoneId]);
    const reservation = made(
      await call(kit, "POST", "/v1/reservations", ben.access, {
        payload: {
          source: { type: "daily_price", price_id: quote["id"], price_version: quote["version"] },
          variant_id: pack,
          quantity: 1,
          accepted_total_xof: TARGET,
        },
        headers: keyed(randomUUID()),
      }),
    );
    expect(await only(debby)).not.toHaveProperty("reached");
    await kit.sql`DELETE FROM app.price_alert_hit WHERE alert_id = ${idOf(alert)}`;
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, ben.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": `"${String(reservation["version"])}"` },
      }),
    );
    expect(await restocked(at.branchId)).toBe(1);
    expect(await hits(alert)).toEqual([TARGET]);
  });

  it("leaves out a price switched off, in a zone since closed, or without a free unit, as the page does (T2)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: 1 }));
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    const nothing = async (what: string) => {
      expect(await only(debby), what).not.toHaveProperty("reached");
      await kit.sql`DELETE FROM app.price_alert_hit WHERE alert_id = ${idOf(alert)}`;
      expect(await looked(at.branchId), what).toBe("matched");
      expect(await hits(alert), what).toEqual([]);
    };
    expect(amountOf(await only(debby))).toBe(TARGET);
    await counter.switched("daily_prices", "branch", at.branchId, false);
    await nothing("switched off");
    await counter.switched("daily_prices", "branch", at.branchId, true);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
    await nothing("the zone closed");
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${at.zoneId}`;
    made(await counter.recorded(at, { variant_id: pack, reason: "shelf_sale", quantity: 1 }));
    await nothing("no free unit");
    made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: 1 }));
    expect(amountOf(await only(debby))).toBe(TARGET);
  });

  it("reads an alert as its change leaves it: its new target never with its old zones (T24)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const other = await counter.area();
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId], TARGET));
    const [changed, matched] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.price_alert WHERE id = ${idOf(alert)} FOR UPDATE`,
      () => change(debby, alert, { zone_ids: [other.id], target_xof: TARGET + 5_000 }),
      () => worked("branch_prices.match", at.branchId),
    );
    expect([changed.statusCode, matched]).toEqual([200, "matched"]);
    await worked("price_alert.match", idOf(alert));
    expect(await hits(alert)).toEqual([]);
  });

  it("counts a price at the time it holds the alerts, not when it began to wait (T1, T2)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    let look: Promise<string | undefined> = Promise.resolve(undefined);
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT 1 FROM app.price_alert WHERE id = ${idOf(alert)} FOR UPDATE`;
      look = worked("branch_prices.match", at.branchId);
      await counter.waitingOn([me?.pid ?? 0], 1);
      kit.clock.advance(DAY_MS);
    });
    expect(await look).toBe("matched");
    expect(await hits(alert)).toEqual([]);
  });

  it("the worker's own loop takes each look, and its log names no alert, shop or amount (T8, T55)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: 1 }));
    made(await counter.recorded(at, { variant_id: pack, reason: "shelf_sale", quantity: 1 }));
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: 1 }));
    const logs: string[] = [];
    const open = async () =>
      (
        await kit.sql`
          SELECT 1 FROM app.job WHERE state IN ('queued', 'running') AND kind = ANY(${Object.keys(HANDLERS)})`
      ).length;
    expect(await open()).toBeGreaterThanOrEqual(3);
    while ((await open()) > 0) {
      expect(await workOnce(deps, { log: { write: (line) => void logs.push(line) } })).toBe("worked");
    }
    expect(await hits(alert)).toEqual([TARGET]);
    const said = logs.filter((line) => line.includes(".match"));
    for (const kind of Object.keys(HANDLERS)) expect(said.some((line) => line.includes(kind))).toBe(true);
    for (const line of said) {
      expect(line).toContain('"outcome":"matched"');
      for (const secret of [idOf(alert), debby.id, at.branchId, pack, String(TARGET)]) {
        expect(line).not.toContain(secret);
      }
    }
  });

  it("an alert deleted while its prices are matched is waited for, then left out (T24)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, TARGET);
    const alert = alertOf(await create(debby, pack, [at.zoneId]));
    const [gone, matched] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.price_alert WHERE id = ${idOf(alert)} FOR UPDATE`,
      () => remove(debby, alert),
      () => worked("branch_prices.match", at.branchId),
    );
    expect([gone.statusCode, matched]).toEqual([204, "matched"]);
    expect(await hits(alert)).toEqual([]);
  });
});
