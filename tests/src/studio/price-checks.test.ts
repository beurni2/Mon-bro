// Studio's checks of the day's prices (the worker's `price_checks.draw`; listStudioPriceChecks, getStudioPriceCheck,
// recordStudioPriceCheck; S05; spec §19, §35; T1, T2, T6, T7, T24, T46, T54, T55, T72; FQ118 to FQ121;
// docs/plans/stage-3-price-checks.md): the day's draw; who reads it and until when; what each result does to the price,
// to buyers, to the shop and to what was reserved; and the races on real connections. What the database refuses is
// ../db/price-checks.test.ts.
import { randomUUID } from "node:crypto";
import {
  CHECKS_A_DAY,
  DRAW_HOUR,
  drawPriceChecks,
  ensurePriceChecks,
  fakeEmbedding,
  runWorker,
  workOnce,
  type ClaimedJob,
} from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, idOf, items, keyed, made, refusalOf, type Seller, type Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, DAY_MS, HOUR_MS } from "../pro/daily-prices.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };

const forget = () => kit.sql`DELETE FROM app.job WHERE kind = 'price_checks.draw'`;
beforeAll(() => daily.setUp());
afterAll(async () => {
  await forget();
  await places.remove();
  await kit.close();
});

type Shop = Seller & { readonly zoneId: string };
const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
const AMOUNT = 14_500;

const now = () => kit.clock.peek().epochMicroseconds / 1000n;
const instant = (ms = 0) => new Date(Number(now()) + ms).toISOString();
/** Moves the clock to the next `hour` in Ouagadougou, `ms` from it. */
function until(hour: number, ms = 0): void {
  const to = BigInt(hour) * BigInt(HOUR_MS) + BigInt(ms);
  const left = to - (now() % BigInt(DAY_MS));
  kit.clock.advance(Number(left > 0n ? left : left + BigInt(DAY_MS)));
}

/** The draw's job, run as the worker claims it; what it said, and when it's due again. */
async function draw(): Promise<{ readonly said: string; readonly due: string | undefined }> {
  await ensurePriceChecks(deps);
  const [row] = await kit.sql<{ id: string; subject_id: string; claims: number }[]>`
    UPDATE app.job SET state = 'running', claims = claims + 1, lease_until = '9999-12-31T00:00:00Z'
    WHERE kind = 'price_checks.draw' AND state = 'queued' RETURNING id, subject_id, claims`;
  if (row === undefined) throw new Error("price-checks: no draw to claim");
  const job: ClaimedJob = {
    ...{ id: row.id, kind: "price_checks.draw", subjectId: row.subject_id },
    ...{ claim: row.claims, attempt: 1, crashes: 0 },
  };
  const said = await drawPriceChecks(deps, job);
  const [next] = await kit.sql<{ due: Date }[]>`
    SELECT run_at AS due FROM app.job WHERE kind = 'price_checks.draw' AND state = 'queued'`;
  return { said, due: next?.due.toISOString() };
}
/** The next morning's draw. */
async function drawnTomorrow(): Promise<void> {
  until(DRAW_HOUR);
  expect((await draw()).said).toBe("drawn");
}

interface Drawn {
  readonly id: string;
  readonly branch_id: string;
  readonly variant_id: string;
}
/** What was drawn on the clock's day at these shops, by place. */
const drawnAt = (shops: readonly Seller[]) => kit.sql<Drawn[]>`
  SELECT c.id, c.branch_id, q.variant_id FROM app.price_check c JOIN app.retail_quote q ON q.id = c.price_id
  WHERE c.branch_id = ANY(${shops.map((shop) => shop.branchId)}) AND c.day = ${instant().slice(0, 10)} ORDER BY c.place`;

const again = async (at: Shop): Promise<Shop> => ({ ...at, owner: await counter.again(at.owner) });

/** A price of a fresh pack, confirmed just before a morning's draw, which takes it: every earlier one has ended. */
async function toCheck(stock = 0): Promise<{ readonly at: Shop; readonly pack: string; readonly check: string }> {
  kit.clock.advance(DAY_MS);
  until(DRAW_HOUR, -30 * 60_000);
  const pack = await daily.pack();
  const at = await daily.shop([pack]);
  if (stock > 0) made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: stock }));
  await daily.confirm(at, pack, AMOUNT);
  await forget();
  await drawnTomorrow();
  const [drawn] = await drawnAt([at]);
  if (drawn === undefined) throw new Error("price-checks: the price wasn't drawn");
  return { at: await again(at), pack, check: drawn.id };
}

const list = (who: Who, query = "") => call(kit, "GET", `/v1/studio/price-checks${query}`, who?.access);
const get = (who: Who, check: string) => call(kit, "GET", `/v1/studio/price-checks/${check}`, who?.access);
const record = (who: Who, check: string, found: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/price-checks/${check}/result`, who?.access, { payload: found, headers: keyed(key) });
const read = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 200) throw new Error(`price-checks: the read answered ${answer.body}`);
  return answer.json<Json>();
};
/** The day's checks at these shops, as an operator lists them. */
const listed = async (who: Who, shops: readonly Seller[], query = "?limit=100") =>
  items(await list(who, query)).filter((item) =>
    shops.some((shop) => shop.branchId === (item["shop"] as Json)["branch_id"]),
  );
/** What the shop's page says it has, each by what's said of it. */
async function onItsPage(at: Shop): Promise<string[][]> {
  const [branch] = await kit.sql`SELECT public_id FROM app.branch WHERE id = ${at.branchId}`;
  const page = read(await call(kit, "GET", `/v1/storefronts/${String(branch?.["public_id"])}`, undefined));
  return (page["products"] as Json[]).map((product) => Object.keys(product));
}
const compare = async (pack: string, at: Shop): Promise<Json> =>
  read(await call(kit, "GET", `/v1/daily-prices/${pack}?zone_id=${at.zoneId}`, undefined));
const shops = async (pack: string, at: Shop) => (await compare(pack, at))["shops"];
/** The events of prices taken down at the shop (T55). */
const withdrawals = (at: Seller) => kit.sql<{ aggregate_id: string; aggregate_version: number; payload: Json }[]>`
  SELECT o.aggregate_id, o.aggregate_version, o.payload
  FROM app.outbox_event o JOIN app.retail_quote q ON q.id = o.aggregate_id
  WHERE q.branch_id = ${at.branchId} AND o.event_type = 'price.withdrawn'`;

describe("the day's draw (FQ118)", () => {
  it("takes five prices at most that count then, one a shop, once a day, at ten in Ouagadougou", async () => {
    until(DRAW_HOUR - 1);
    const packs = [await daily.pack(), await daily.pack()];
    const zone = await counter.area();
    const all: Shop[] = [];
    for (let i = 0; i < CHECKS_A_DAY + 2; i += 1) {
      const at = await daily.shop(packs, zone.id);
      for (const pack of packs) await daily.confirm(at, pack, AMOUNT + i * 500);
      all.push(at);
    }
    await forget();
    const early = await draw();
    expect(early.said).toBe("early");
    expect(await drawnAt(all)).toHaveLength(0);
    // Due again a millisecond past ten, and again tomorrow after that, whatever the worker asks meanwhile.
    until(DRAW_HOUR);
    expect(early.due).toBe(instant(1));
    const first = await draw();
    expect(first).toEqual({ said: "drawn", due: instant(DAY_MS + 1) });
    const drawn = await drawnAt(all);
    expect(drawn).toHaveLength(CHECKS_A_DAY);
    expect(new Set(drawn.map((row) => row.branch_id)).size).toBe(CHECKS_A_DAY);
    kit.clock.advance(HOUR_MS);
    expect((await draw()).said).toBe("nothing");
    expect(await drawnAt(all)).toEqual(drawn);
  });

  it("takes them at random, whatever the day, and as many in another locality", async () => {
    until(DRAW_HOUR - 1);
    const packs = [await daily.pack(), await daily.pack()];
    const zone = await counter.area();
    let all: Shop[] = [];
    for (let i = 0; i < CHECKS_A_DAY + 2; i += 1) all.push(await daily.shop(packs, zone.id));
    const elsewhere = await daily.shop(packs);
    const city = await places.locality(true);
    const there = await places.zone(city.id, true);
    await counter.switched("daily_prices", "locality", city.id, true);
    await kit.sql`UPDATE app.branch SET locality_id = ${city.id}, zone_id = ${there.id}, version = version + 1
                  WHERE id = ${elsewhere.branchId}`;
    const days: string[] = [];
    for (let day = 0; day < 3; day += 1) {
      if (day > 0) {
        until(DRAW_HOUR - 1);
        all = await Promise.all(all.map(again));
      }
      const { access } = day > 0 ? (await again(elsewhere)).owner : elsewhere.owner;
      for (const at of [...all, { ...elsewhere, owner: { ...elsewhere.owner, access } }]) {
        const lines = packs.map((pack) => ({ variant_id: pack, expected_version: day, amount_xof: AMOUNT }));
        made(await daily.send(at.branchId, at.owner, lines));
      }
      await forget();
      await drawnTomorrow();
      const drawn = await drawnAt(all);
      expect(drawn).toHaveLength(CHECKS_A_DAY);
      expect(await drawnAt([elsewhere])).toHaveLength(1);
      days.push(drawn.map((row) => `${row.branch_id} ${row.variant_id}`).join());
    }
    // Five of seven shops, each by one of its two packs, in some order: the same three days running, never by chance.
    expect(new Set(days).size).toBeGreaterThan(1);
  });

  it("takes no price that doesn't count then (spec §6; T2)", async () => {
    until(DRAW_HOUR - 2);
    const pack = await daily.pack();
    const zone = await counter.area();
    const shop = async () => {
      const at = await daily.shop([pack], zone.id);
      await daily.confirm(at, pack, AMOUNT);
      return at;
    };
    const late = await shop();
    until(DRAW_HOUR);
    until(DRAW_HOUR - 1);
    const [good, down, none, off] = [await shop(), await shop(), await shop(), await shop()];
    made(await counter.recorded(none, { variant_id: pack, reason: "received", quantity: 1 }));
    made(await counter.recorded(none, { variant_id: pack, reason: "shelf_sale", quantity: 1 }));
    await daily.say(down, { variant_id: pack, expected_version: 1 });
    for (const key of FEATURES) await counter.switched(key, "branch", off.branchId, false);
    await forget();
    await drawnTomorrow();
    expect((await drawnAt([late, good, down, none, off])).map((row) => row.branch_id)).toEqual([good.branchId]);
  });

  it("is made again when it's gone, one open at a time, and is the worker's own", async () => {
    // Other files' jobs share the database: the worker's runs here meet only this file's own.
    await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
    await forget();
    await Promise.all([ensurePriceChecks(deps), ensurePriceChecks(deps)]);
    expect(await kit.sql`SELECT 1 FROM app.job WHERE kind = 'price_checks.draw'`).toHaveLength(1);
    const lines: string[] = [];
    const log = { write: (line: string) => void lines.push(line) };
    for (let left = 200; left > 0 && !lines.join("").includes("price_checks.draw"); left -= 1) {
      if ((await workOnce(deps, { log })) === "idle") break;
    }
    const line = lines.find((one) => one.includes("price_checks.draw"));
    expect(JSON.parse(line ?? "{}")).toMatchObject({ msg: "done", kind: "price_checks.draw" });
    await forget();
    // The worker makes it at its start, whatever else it has to do.
    const stop = new AbortController();
    const working = runWorker(deps, stop.signal, { log: { write: () => undefined }, idleMs: 10 });
    try {
      await expect
        .poll(() => kit.sql`SELECT 1 FROM app.job WHERE kind = 'price_checks.draw'`, { timeout: 10_000 })
        .toHaveLength(1);
    } finally {
      stop.abort();
      await working;
    }
    await forget();
  });
});

describe("the prices to check (S05)", () => {
  it("are the same for whoever reads them, with where to go, until their 24 hours end (T2)", async () => {
    const { at, pack, check } = await toCheck();
    const [admin, support] = [await operator(kit, "admin"), await operator(kit, "support")];
    const [mine] = await listed(admin, [at]);
    expect(await listed(support, [at])).toEqual([mine]);
    const line = await daily.line(at, pack);
    expect(mine).toEqual({
      id: check,
      variant: line?.["variant"],
      shop: {
        branch_id: at.branchId,
        name: expect.any(String) as string,
        zone: expect.objectContaining({ id: at.zoneId }) as Json,
      },
      amount_xof: AMOUNT,
      confirmed_at: line?.["confirmed_at"],
      expires_at: line?.["expires_at"],
    });
    const whole = read(await get(support, check));
    expect(whole).toEqual({
      ...mine,
      place: {
        address: expect.any(String) as string,
        landmark: expect.any(String) as string,
        hours: expect.any(Array) as Json[],
      },
      current: true,
      server_time: instant(),
    });
    kit.clock.advance(Date.parse(String(line?.["expires_at"])) - Number(now()) - 1);
    const later = await operator(kit, "admin");
    kit.clock.advance(-61_000);
    expect(await listed(later, [at])).toHaveLength(1);
    kit.clock.advance(61_000);
    expect(await listed(later, [at])).toHaveLength(0);
    expect(await listed(later, [at], "?state=checked&limit=100")).toHaveLength(0);
    expect(read(await get(later, check))["current"]).toBe(false);
  });

  it("stay for a day while the shop confirms the same amount again, and leave once it says another (T2)", async () => {
    const same = await toCheck();
    const drawnAtMs = Number(now());
    kit.clock.advance(HOUR_MS);
    await daily.confirm(await again(same.at), same.pack, AMOUNT);
    // The price drawn ended half an hour before; the one confirmed since stands for an hour more.
    kit.clock.advance(drawnAtMs + DAY_MS - 2 * 60_000 - Number(now()));
    let admin = await operator(kit, "admin");
    expect(await listed(admin, [same.at])).toMatchObject([{ id: same.check, amount_xof: AMOUNT }]);
    expect(read(await get(admin, same.check))["current"]).toBe(true);
    kit.clock.advance(60_000);
    expect(await listed(admin, [same.at])).toHaveLength(0);
    expect(read(await get(admin, same.check))["current"]).toBe(true);
    kit.clock.advance(HOUR_MS);
    expect(read(await get(await operator(kit, "admin"), same.check))["current"]).toBe(false);
    const moved = await toCheck();
    const end = Date.parse(String((await daily.line(moved.at, moved.pack))?.["expires_at"]));
    kit.clock.advance(HOUR_MS);
    await daily.confirm(await again(moved.at), moved.pack, AMOUNT + 500);
    kit.clock.advance(end - Number(now()) - 62_000);
    admin = await operator(kit, "admin");
    expect(await listed(admin, [moved.at])).toHaveLength(1);
    kit.clock.advance(1_000);
    expect(await listed(admin, [moved.at])).toHaveLength(0);
  });

  it("are for support and administrators, one that isn't there NOT_FOUND (T7; FQ121)", async () => {
    const { at, check } = await toCheck();
    const admin = await operator(kit, "admin");
    for (const who of [undefined, at.owner, await operator(kit, "finance")]) {
      const status = who === undefined ? 401 : 403;
      expect((await list(who)).statusCode).toBe(status);
      const refused = [await get(who, check), await get(who, "pck_none")];
      expect(refused.map((answer) => answer.statusCode)).toEqual([status, status]);
      expect(refusalOf(refused[0] as LightMyRequestResponse)).toBe(refusalOf(refused[1] as LightMyRequestResponse));
      expect((await record(who, check, { outcome: "honoured" })).statusCode).toBe(status);
    }
    expect((await record(await operator(kit, "support"), check, { outcome: "honoured" })).statusCode).toBe(403);
    expect((await get(admin, "pck_none")).statusCode).toBe(404);
    expect((await record(admin, "pck_none", { outcome: "honoured" })).statusCode).toBe(404);
    expect((await record(admin, "pck_none", { outcome: "honoured" }, null)).statusCode).toBe(404);
    const keyless = await record(admin, check, { outcome: "honoured" }, null);
    expect([keyless.statusCode, keyless.json<Json>()["param"]]).toEqual([422, "Idempotency-Key"]);
    for (const query of ["?cursor=pck_none", `?state=checked&cursor=${check}`]) {
      const answer = await list(admin, query);
      expect([answer.statusCode, answer.json<Json>()["param"]], query).toEqual([422, "cursor"]);
    }
  });

  it("go by zone, shop and pack, then by the last recorded once checked, page by page", async () => {
    until(DRAW_HOUR - 1);
    const pack = await daily.pack();
    const zones = [await counter.area(), await counter.area()];
    const all: Shop[] = [];
    for (const zone of [zones[1], zones[0], zones[1], zones[0]]) all.push(await daily.shop([pack], zone?.id));
    for (const at of all) await daily.confirm(at, pack, AMOUNT);
    await forget();
    await drawnTomorrow();
    const admin = await operator(kit, "admin");
    /** Every page of the list, a check at a time; the shops' own, in order. */
    const paged = async (state: string): Promise<Json[]> => {
      const found: Json[] = [];
      let cursor: string | undefined;
      do {
        const page = read(
          await list(admin, `?state=${state}&limit=1${cursor === undefined ? "" : `&cursor=${cursor}`}`),
        );
        // A page a cursor names always holds something: the last one names no next.
        expect((page["items"] as Json[]).length).toBeLessThanOrEqual(1);
        if (cursor !== undefined) expect(page["items"]).toHaveLength(1);
        found.push(...(page["items"] as Json[]));
        cursor = page["next_cursor"] as string | undefined;
      } while (cursor !== undefined);
      return found.filter((item) => all.some((at) => at.branchId === (item["shop"] as Json)["branch_id"]));
    };
    const toDo = await paged("to_check");
    const place = (item: Json) => {
      const shop = item["shop"] as Json;
      return [(shop["zone"] as Json)["name"], shop["name"]] as [string, string];
    };
    const french = new Intl.Collator("fr");
    const sorted = toDo.map(place).sort((a, b) => french.compare(a[0], b[0]) || french.compare(a[1], b[1]));
    expect(toDo.map(place)).toEqual(sorted);
    expect(toDo).toHaveLength(4);
    const order = [2, 0, 3, 1].map((index) => idOf(toDo[index] as Json));
    for (const [index, check] of order.entries()) {
      // The last two at the same instant: by id, then.
      if (index < 3) kit.clock.advance(1_000);
      made(await record(admin, check, { outcome: "honoured" }));
    }
    const done = await paged("checked");
    const together = order.slice(2).sort();
    expect(done.map(idOf)).toEqual([...together, order[1], order[0]]);
    expect(done.every((item) => item["outcome"] === "honoured")).toBe(true);
    expect(await paged("to_check")).toHaveLength(0);
  });
});

describe("what a check found (recordStudioPriceCheck)", () => {
  const figure = async (who: Who) => {
    const { honoured, different_amount: different, unavailable } = read(await list(who));
    return [honoured, different, unavailable] as number[];
  };
  /** Studio's trail of the check (spec §32). */
  const trail = (check: string) =>
    kit.sql`SELECT actor_id, action, reason FROM app.audit_event WHERE target_type = 'price_check' AND target_id = ${check}`;

  it("honoured, leaves the price as it was, and counts for 30 days (spec §35)", async () => {
    const { at, pack, check } = await toCheck();
    const admin = await operator(kit, "admin");
    const [honoured = 0, different = 0, unavailable = 0] = await figure(admin);
    const answer = await record(admin, check, { outcome: "honoured", note: "Étiquette et caisse d’accord" });
    expect(made(answer)).toMatchObject({
      current: true,
      result: {
        outcome: "honoured",
        note: "Étiquette et caisse d’accord",
        price_withdrawn: false,
        by: { user_id: admin.id },
        recorded_at: instant(),
      },
    });
    expect(await shops(pack, at)).toBe(1);
    expect(await daily.line(at, pack)).toMatchObject({ version: 1, current: true });
    expect(await withdrawals(at)).toEqual([]);
    expect(await figure(admin)).toEqual([honoured + 1, different, unavailable]);
    expect(await trail(check)).toEqual([
      { actor_id: admin.id, action: "price_check.record", reason: "Étiquette et caisse d’accord" },
    ]);
    expect((await listed(admin, [at], "?state=checked&limit=100"))[0]).toMatchObject({
      outcome: "honoured",
      recorded_at: instant(),
    });
    kit.clock.advance(30 * DAY_MS - 62_000);
    const later = await operator(kit, "admin");
    const before = await figure(later);
    kit.clock.advance(1_000);
    expect(await figure(later)).toEqual([(before[0] ?? 0) - 1, before[1], before[2]]);
  });

  it.each(["different_amount", "unavailable"] as const)(
    "%s, takes the price down at once, says why to the shop, and lets it confirm again (FQ120)",
    async (outcome) => {
      const { at, pack, check } = await toCheck(2);
      const buyer = await counter.shopper([at.zoneId]);
      const [price] = (await compare(pack, at))["prices"] as Json[];
      const terms = {
        source: { type: "daily_price", price_id: price?.["id"], price_version: price?.["version"] },
        ...{ variant_id: pack, quantity: 1, accepted_total_xof: AMOUNT },
      };
      const reserve = () =>
        call(kit, "POST", "/v1/reservations", buyer.access, { payload: terms, headers: keyed(randomUUID()) });
      const reservation = made(await reserve());
      const before = await daily.line(at, pack);
      const admin = await operator(kit, "admin");
      const [honoured, different = 0, unavailable = 0] = await figure(admin);
      const answer = await record(admin, check, { outcome, note: "Vu à la caisse" });
      const other = outcome === "unavailable";
      expect(await figure(admin)).toEqual([honoured, different + (other ? 0 : 1), unavailable + (other ? 1 : 0)]);
      expect(made(answer)).toMatchObject({ current: false, result: { outcome, price_withdrawn: true } });
      // Buyers don't read it any more, and what one reserved keeps its price (T72).
      expect(await compare(pack, at)).toMatchObject({ shops: 0, prices: [] });
      // One that wasn't there leaves the shop's page too, whatever its list says, till its next price; one at another
      // amount stays, without a price (ADR-099).
      expect(await onItsPage(at)).toEqual(other ? [] : [["variant"]]);
      const kept = read(await call(kit, "GET", `/v1/reservations/${idOf(reservation)}`, buyer.access));
      expect(kept).toMatchObject({ state: "reserved", total_xof: AMOUNT });
      // The shop reads why, its own words and their time as they were, and never the note.
      const owner = await again(at);
      const line = await daily.line(owner, pack);
      expect(line).toEqual({
        ...before,
        version: 2,
        current: false,
        not_current_reason: "withdrawn",
        withdrawal: { reason: outcome, withdrawn_at: instant() },
      });
      const today = read(await call(kit, "GET", `/v1/branches/${at.branchId}/dashboard`, owner.owner.access));
      expect(today["prices_to_confirm"]).toBe(1);
      expect(await withdrawals(at)).toEqual([
        {
          ...{ aggregate_id: price?.["id"], aggregate_version: 2 },
          payload: { quote_id: price?.["id"], branch_id: at.branchId, variant_id: pack },
        },
      ]);
      // A list read before is out of date; the line as it is now is confirmed at once, and buyers read it.
      const [late] = await daily.say(owner, { variant_id: pack, expected_version: 1, amount_xof: AMOUNT });
      expect(late).toMatchObject({ outcome: "refused", reason: "version_conflict", price: { version: 2 } });
      const [said] = await daily.say(owner, { variant_id: pack, expected_version: 2, amount_xof: AMOUNT });
      expect(said).toMatchObject({ outcome: "confirmed", price: { version: 3, current: true } });
      expect(said?.["price"]).not.toHaveProperty("withdrawal");
      expect(await shops(pack, at)).toBe(1);
      expect(await onItsPage(at)).toEqual([["variant", "price"]]);
      expect(read(await get(admin, check))).toMatchObject({ current: true, result: { price_withdrawn: true } });
    },
  );

  it("says why to the shop past the price's 24 hours, until it says something of it (FQ120)", async () => {
    const { at, pack, check } = await toCheck();
    made(await record(await operator(kit, "admin"), check, { outcome: "unavailable" }));
    kit.clock.advance(DAY_MS);
    const owner = await again(at);
    expect(await daily.line(owner, pack)).toMatchObject({
      not_current_reason: "expired",
      withdrawal: { reason: "unavailable" },
    });
    const [said] = await daily.say(owner, { variant_id: pack, expected_version: 2 });
    expect(said).toMatchObject({ outcome: "confirmed", price: { not_current_reason: "unavailable" } });
    expect(said?.["price"]).not.toHaveProperty("withdrawal");
  });

  it("is kept on what was drawn, with nothing to take down once the shop changed it or its time ended", async () => {
    const moved = await toCheck();
    await daily.confirm(moved.at, moved.pack, AMOUNT + 500);
    const admin = await operator(kit, "admin");
    expect(read(await get(admin, moved.check))).toMatchObject({ current: false, amount_xof: AMOUNT });
    expect(made(await record(admin, moved.check, { outcome: "different_amount" }))).toMatchObject({
      ...{ amount_xof: AMOUNT, current: false },
      result: { price_withdrawn: false },
    });
    expect(await daily.line(moved.at, moved.pack)).toMatchObject({ version: 2, current: true });
    const gone = await toCheck();
    await daily.say(gone.at, { variant_id: gone.pack, expected_version: 1 });
    expect(made(await record(await operator(kit, "admin"), gone.check, { outcome: "unavailable" }))).toMatchObject({
      result: { price_withdrawn: false },
    });
    // Not there, though its price had ended by itself: it leaves the shop's page all the same (ADR-099).
    const late = await toCheck(2);
    kit.clock.advance(DAY_MS);
    expect(await onItsPage(late.at)).toEqual([["variant"]]);
    expect(made(await record(await operator(kit, "admin"), late.check, { outcome: "unavailable" }))).toMatchObject({
      result: { price_withdrawn: false },
    });
    expect(await onItsPage(late.at)).toEqual([]);
    const ended = await toCheck();
    kit.clock.advance(DAY_MS);
    expect(
      made(await record(await operator(kit, "admin"), ended.check, { outcome: "different_amount" })),
    ).toMatchObject({ result: { price_withdrawn: false } });
    expect(await daily.line(await again(ended.at), ended.pack)).toMatchObject({
      version: 1,
      not_current_reason: "expired",
    });
    expect(await trail(ended.check)).toMatchObject([{ reason: null }]);
  });

  it("takes down the same amount confirmed again since, and one no unit is left for", async () => {
    const same = await toCheck();
    kit.clock.advance(2 * HOUR_MS);
    await daily.confirm(await again(same.at), same.pack, AMOUNT);
    kit.clock.advance(22 * HOUR_MS);
    expect(made(await record(await operator(kit, "admin"), same.check, { outcome: "different_amount" }))).toMatchObject(
      {
        result: { price_withdrawn: true },
      },
    );
    expect(await shops(same.pack, same.at)).toBe(0);
    const out = await toCheck(1);
    made(await counter.recorded(out.at, { variant_id: out.pack, reason: "shelf_sale", quantity: 1 }));
    expect(await shops(out.pack, out.at)).toBe(0);
    expect(made(await record(await operator(kit, "admin"), out.check, { outcome: "different_amount" }))).toMatchObject({
      result: { price_withdrawn: true },
    });
    const owner = await again(out.at);
    expect(await daily.line(owner, out.pack)).toMatchObject({ not_current_reason: "withdrawn" });
    // The next unit doesn't bring it back.
    made(await counter.recorded(owner, { variant_id: out.pack, reason: "received", quantity: 1 }));
    expect(await shops(out.pack, out.at)).toBe(0);
  });

  it("takes down one buyers don't read for the shop's reasons or Studio's, which then doesn't come back", async () => {
    const shelf = await toCheck();
    await daily.change(shelf.at, shelf.pack, "set_availability", { availability: "unavailable" });
    expect(await shops(shelf.pack, shelf.at)).toBe(0);
    let admin = await operator(kit, "admin");
    expect(read(await get(admin, shelf.check))["current"]).toBe(true);
    const found = made(await record(admin, shelf.check, { outcome: "unavailable" }));
    expect(found).toMatchObject({ current: false, result: { price_withdrawn: true } });
    await daily.change(await again(shelf.at), shelf.pack, "set_availability", { availability: "available" });
    expect(await shops(shelf.pack, shelf.at)).toBe(0);
    const off = await toCheck();
    await counter.switched("daily_prices", "branch", off.at.branchId, false);
    expect(await shops(off.pack, off.at)).toBe(0);
    admin = await operator(kit, "admin");
    expect(made(await record(admin, off.check, { outcome: "different_amount" }))).toMatchObject({
      result: { price_withdrawn: true },
    });
    await counter.switched("daily_prices", "branch", off.at.branchId, true);
    expect(await shops(off.pack, off.at)).toBe(0);
    expect(await daily.line(await again(off.at), off.pack)).toMatchObject({ not_current_reason: "withdrawn" });
  });

  it("is recorded once, whatever is sent again (T54)", async () => {
    const { at, pack, check } = await toCheck();
    const admin = await operator(kit, "admin");
    const key = randomUUID();
    const first = await record(admin, check, { outcome: "different_amount" }, key);
    kit.clock.advance(1_000);
    const second = await record(admin, check, { outcome: "different_amount" }, key);
    expect([second.statusCode, second.body]).toEqual([201, first.body]);
    expect((await record(admin, check, { outcome: "honoured" }, key)).statusCode).toBe(409);
    const other = await record(await operator(kit, "admin"), check, { outcome: "honoured" });
    expect([other.statusCode, other.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
    expect(read(await get(admin, check))["result"]).toMatchObject({ outcome: "different_amount" });
    expect(await daily.line(await again(at), pack)).toMatchObject({ version: 2 });
  });
});

describe("a result against the shop and the buyers (T24)", () => {
  const priceOf = (at: Seller, pack: string) => (tx: Parameters<Parameters<Counter["inTurn"]>[0]>[0]) =>
    tx`SELECT 1 FROM app.retail_quote WHERE branch_id = ${at.branchId} AND variant_id = ${pack} FOR UPDATE`;

  it("two administrators at once: one result, the other told", async () => {
    const { check } = await toCheck();
    const [one, two] = [await operator(kit, "admin"), await operator(kit, "admin")];
    const answers = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.price_check WHERE id = ${check} FOR UPDATE`,
      () => record(one, check, { outcome: "different_amount" }),
      () => record(two, check, { outcome: "honoured" }),
    );
    expect(answers.map((answer) => answer.statusCode)).toEqual([201, 409]);
  });

  it("the shop's new amount before it stays; one from before it is told", async () => {
    const first = await toCheck();
    let admin = await operator(kit, "admin");
    const say = (one: { at: Shop; pack: string }) => () =>
      daily.send(one.at.branchId, one.at.owner, [{ variant_id: one.pack, expected_version: 1, amount_xof: 9_000 }]);
    const [, kept] = await counter.inTurn(priceOf(first.at, first.pack), say(first), () =>
      record(admin, first.check, { outcome: "different_amount" }),
    );
    expect(made(kept)).toMatchObject({ result: { price_withdrawn: false } });
    expect(await shops(first.pack, first.at)).toBe(1);
    const second = await toCheck();
    admin = await operator(kit, "admin");
    const [down, told] = await counter.inTurn(
      priceOf(second.at, second.pack),
      () => record(admin, second.check, { outcome: "different_amount" }),
      say(second),
    );
    expect(made(down)).toMatchObject({ result: { price_withdrawn: true } });
    expect((made(told)["results"] as Json[])[0]).toMatchObject({ outcome: "refused", reason: "version_conflict" });
    expect(await shops(second.pack, second.at)).toBe(0);
  });

  it("is timed once it has the price: one whose 24 hours end while it waits has nothing left to take down (T1)", async () => {
    const { at, pack, check } = await toCheck();
    const end = Date.parse(String((await daily.line(at, pack))?.["expires_at"]));
    kit.clock.advance(end - Number(now()) - 1_000);
    const admin = await operator(kit, "admin");
    kit.clock.advance(-61_000);
    const [, answer] = await counter.inTurn(
      priceOf(at, pack),
      () =>
        kit.sql.begin(async (tx) => {
          await priceOf(at, pack)(tx);
          kit.clock.advance(62_000);
        }),
      () => record(admin, check, { outcome: "different_amount" }),
    );
    expect(made(answer)).toMatchObject({ current: false, result: { price_withdrawn: false } });
  });

  it("a buyer reserving behind it doesn't get the price taken down (T27)", async () => {
    const { at, pack, check } = await toCheck(1);
    const buyer = await counter.shopper([at.zoneId]);
    const [price] = (await compare(pack, at))["prices"] as Json[];
    const admin = await operator(kit, "admin");
    const terms = {
      source: { type: "daily_price", price_id: price?.["id"], price_version: price?.["version"] },
      ...{ variant_id: pack, quantity: 1, accepted_total_xof: AMOUNT },
    };
    const [down, refused] = await counter.inTurn(
      priceOf(at, pack),
      () => record(admin, check, { outcome: "different_amount" }),
      () => call(kit, "POST", "/v1/reservations", buyer.access, { payload: terms, headers: keyed(randomUUID()) }),
    );
    expect(down.statusCode).toBe(201);
    expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([409, "PRICE_STALE"]);
  });
});
