// The prices cut by more than half (listStudioPriceDrops, showStudioPriceDrop, and Studio's overview's count; ADR-099,
// FQ163; T1, T2, T6, T7, T24, T54; docs/plans/stage-6-boutiques.md section "The rules of the price drops Studio looks at"):
// no follower reads one until an administrator shows it, that amount alone; and it leaves the list by itself.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TransactionSql } from "postgres";
import { Counter, idOf, keyed, made, type Seller } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DAY_MS, DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { verify } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);

beforeAll(async () => {
  await daily.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const NOT_THERE = "prc_AAAAAAAAAAAAAAAAAAAAAA";
/** The kit's clock, in milliseconds. */
const nowMs = () => Number(kit.clock.peek().epochMicroseconds / 1000n);
const items = (page: Json) => page["items"] as Json[];
const versionOf = (drop: Json) => drop["version"] as number;
const problem = (answer: { json: () => unknown }) => (answer.json() as Json)["code"];

type Staff = Awaited<ReturnType<typeof operator>>;
const asked = (who: Staff | undefined, query = "") => call(kit, "GET", `/v1/studio/price-drops${query}`, who?.access);
const show = (who: Staff | undefined, price: string, version: number | undefined, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/price-drops/${price}/publication`, who?.access, {
    headers: { ...keyed(key), ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }) },
  });
/** The drops of these shops in Studio's list, one page after the other, as other tests' may be there too. */
async function toLookAt(...shops: readonly Seller[]): Promise<Json[]> {
  const who = await operator(kit, "support");
  const found: Json[] = [];
  for (let cursor = ""; ;) {
    const page = (await asked(who, `?limit=1${cursor}`)).json<Json>();
    found.push(...items(page));
    if (page["next_cursor"] === undefined) break;
    cursor = `&cursor=${encodeURIComponent(page["next_cursor"] as string)}`;
  }
  return found.filter((drop) => shops.some((at) => at.branchId === (drop["shop"] as Json)["branch_id"]));
}
const one = async (at: Seller): Promise<Json> => {
  const [drop, ...others] = await toLookAt(at);
  if (drop === undefined || others.length > 0) throw new Error("price-drops: not one drop to look at");
  return drop;
};

/** A shop that asked `before` for `pack` for six hours and more, then `after`; and a buyer who follows it. */
async function lowered(pack: string, before: number, after: number) {
  const at = { ...(await daily.shop([pack])) };
  let buyer = await counter.shopper([]);
  const [branch] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${at.branchId}`;
  made(
    await call(kit, "POST", "/v1/me/favourites", buyer.access, {
      payload: { type: "shop", public_id: branch?.public_id },
      headers: keyed(randomUUID()),
    }),
  );
  await daily.confirm(at, pack, before);
  const wait = async (ms: number) => {
    kit.clock.advance(ms);
    at.owner = await counter.again(at.owner);
    buyer = await counter.again(buyer);
  };
  await wait(7 * HOUR_MS);
  const price = await daily.confirm(at, pack, after);
  const news = async () =>
    items((await call(kit, "GET", "/v1/me/shop-news", buyer.access)).json<Json>()).filter(
      (told) => told["type"] === "price_drop",
    );
  return { at, price, wait, news };
}

describe("a price cut by more than half (ADR-099, FQ163)", () => {
  it("is for Studio to look at, and its followers read it once an administrator showed it, as any other", async () => {
    const pack = await daily.pack();
    const { at, price, news } = await lowered(pack, 20_000, 9_999);
    expect(await news()).toEqual([]);
    const drop = await one(at);
    const [branch] = await kit.sql<{ name: string; zone_id: string; zone: string }[]>`
      SELECT b.name, z.id AS zone_id, z.name AS zone FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
      WHERE b.id = ${at.branchId}`;
    expect(drop).toEqual({
      id: expect.stringMatching(/^prc_/u) as string,
      version: 2,
      variant: expect.objectContaining({ id: pack }) as object,
      shop: { branch_id: at.branchId, name: branch?.name, zone: { id: branch?.zone_id, name: branch?.zone } },
      before_xof: 20_000,
      amount_xof: 9_999,
      lowered_at: price["confirmed_at"],
      expires_at: price["expires_at"],
    });
    const admin = await operator(kit, "admin");
    const key = randomUUID();
    const answer = await show(admin, idOf(drop), versionOf(drop), key);
    expect(made(answer)).toEqual(drop);
    expect(await news()).toMatchObject([
      { at: price["confirmed_at"], variant: { id: pack }, before_xof: 20_000, price: { amount_xof: 9_999 } },
    ]);
    expect(await toLookAt(at)).toEqual([]);
    // Sent again with its key, the same answer; asked again, there's nothing left to show (T54).
    expect((await show(admin, idOf(drop), versionOf(drop), key)).body).toBe(answer.body);
    const again = await show(admin, idOf(drop), versionOf(drop));
    expect([again.statusCode, problem(again)]).toEqual([409, "STATE_CONFLICT"]);
    // That key was for that amount.
    expect(problem(await show(admin, idOf(drop), 3, key))).toBe("IDEMPOTENCY_MISMATCH");
    const kept = await kit.sql`
      SELECT amount_version, shown_by FROM app.price_drop_shown WHERE price_id = ${idOf(drop)}`;
    expect(kept).toEqual([{ amount_version: 2, shown_by: admin.id }]);
    const trail = await kit.sql`
      SELECT actor_id, action, reason FROM app.audit_event WHERE target_type = 'price_drop' AND target_id = ${idOf(drop)}`;
    expect(trail).toEqual([{ actor_id: admin.id, action: "price_drop.show", reason: null }]);
  });

  it("isn't one when it's cut by half or less: there's nothing to look at, nor to show", async () => {
    const pack = await daily.pack();
    const { at, news } = await lowered(pack, 20_000, 10_000);
    expect(await news()).toHaveLength(1);
    expect(await toLookAt(at)).toEqual([]);
    const [price] = await kit.sql<{ id: string }[]>`SELECT id FROM app.retail_quote WHERE branch_id = ${at.branchId}`;
    expect(problem(await show(await operator(kit, "admin"), price?.id ?? "", 2))).toBe("STATE_CONFLICT");
  });

  it("is the same one while the shop confirms that amount again, shown or not, and another one at another amount", async () => {
    const pack = await daily.pack();
    const { at, wait, news } = await lowered(pack, 20_000, 9_000);
    const first = await one(at);
    await wait(2 * HOUR_MS);
    const again = await daily.confirm(at, pack, 9_000);
    const drop = await one(at);
    expect(drop).toEqual({ ...first, expires_at: again["expires_at"] });
    // The one first read is still the one to show; and shown, it stays so when it's confirmed once more.
    made(await show(await operator(kit, "admin"), idOf(first), versionOf(first)));
    await wait(HOUR_MS);
    await daily.confirm(at, pack, 9_000);
    expect(await news()).toMatchObject([{ at: first["lowered_at"], before_xof: 20_000 }]);
    expect(await toLookAt(at)).toEqual([]);
    // Another amount is another drop, for Studio to look at in its turn.
    await daily.confirm(at, pack, 900);
    expect(await news()).toEqual([]);
    const next = await one(at);
    expect(next).toMatchObject({ id: first["id"], amount_xof: 900 });
    const stale = await show(await operator(kit, "admin"), idOf(first), versionOf(first));
    expect([stale.statusCode, problem(stale)]).toEqual([409, "VERSION_CONFLICT"]);
    made(await show(await operator(kit, "admin"), idOf(next), versionOf(next)));
    expect(await news()).toMatchObject([{ price: { amount_xof: 900 } }]);
  });

  it("leaves the list by itself once the shop has it no more, corrects it, or lets it end (T2)", async () => {
    const [pack, mended, kept] = [await daily.pack(), await daily.pack(), await daily.pack()];
    const { at, wait } = await lowered(pack, 20_000, 2_000);
    const gone = await one(at);
    const version = (await daily.line(at, pack))?.["version"] as number;
    await daily.say(at, { variant_id: pack, expected_version: version });
    expect(await toLookAt(at)).toEqual([]);
    expect(problem(await show(await operator(kit, "admin"), idOf(gone), versionOf(gone)))).toBe("STATE_CONFLICT");
    const [typo, last] = [await lowered(mended, 20_000, 2_000), await lowered(kept, 20_000, 2_000)];
    expect(await toLookAt(typo.at, last.at)).toHaveLength(2);
    typo.at.owner = await counter.again(typo.at.owner);
    await daily.confirm(typo.at, mended, 20_000);
    const drop = await one(last.at);
    expect(await toLookAt(typo.at)).toEqual([]);
    // Its 24 hours, by the server's clock alone.
    await wait(24 * HOUR_MS);
    expect(await toLookAt(last.at)).toEqual([]);
    expect(problem(await show(await operator(kit, "admin"), idOf(drop), versionOf(drop)))).toBe("STATE_CONFLICT");
  });

  it("leaves the list when a check takes its price down, while its shop is suspended, and after fourteen days", async () => {
    const [found, stopped] = [await daily.pack(), await daily.pack()];
    const [untrue, suspended] = [await lowered(found, 20_000, 2_000), await lowered(stopped, 20_000, 2_000)];
    expect(await toLookAt(untrue.at, suspended.at)).toHaveLength(2);
    const check = `pck_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
    const instant = new Date(nowMs()).toISOString();
    await kit.sql`
      INSERT INTO app.price_check (id, locality_id, day, place, branch_id, price_id, price_version, drawn_at)
      SELECT ${check}, b.locality_id, ${instant.slice(0, 10)}, 1, b.id, q.id, q.version, ${instant}
      FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id WHERE q.branch_id = ${untrue.at.branchId}`;
    made(
      await call(kit, "POST", `/v1/studio/price-checks/${check}/result`, (await operator(kit, "admin")).access, {
        payload: { outcome: "different_amount" },
        headers: keyed(randomUUID()),
      }),
    );
    expect(await toLookAt(untrue.at)).toEqual([]);
    const drop = await one(suspended.at);
    await verify(kit, suspended.at.merchantId, "restricted");
    expect(await toLookAt(suspended.at)).toEqual([]);
    expect(problem(await show(await operator(kit, "admin"), idOf(drop), versionOf(drop)))).toBe("STATE_CONFLICT");
    await verify(kit, suspended.at.merchantId, "approved", ACTIVITIES);
    expect(await one(suspended.at)).toEqual(drop);
    // The same amount, said again on its fourteenth day: still that day's drop, then too old to be news.
    await suspended.wait(14 * DAY_MS - HOUR_MS);
    await daily.confirm(suspended.at, stopped, 2_000);
    expect(await one(suspended.at)).toMatchObject({ lowered_at: drop["lowered_at"] });
    await suspended.wait(2 * HOUR_MS);
    expect(await daily.counts(suspended.at.branchId, stopped)).toBe(true);
    expect(await toLookAt(suspended.at)).toEqual([]);
  });

  it("is listed once each, page after page, two lowered at the same instant included", async () => {
    const packs = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await daily.shop(packs);
    const say = async (amount_xof: number, expected_version: number) =>
      daily.say(at, ...packs.map((variant_id) => ({ variant_id, expected_version, amount_xof })));
    await say(20_000, 0);
    kit.clock.advance(7 * HOUR_MS);
    at.owner = await counter.again(at.owner);
    await say(3_000, 1);
    const drops = await toLookAt(at);
    expect(new Set(drops.map((drop) => drop["lowered_at"])).size).toBe(1);
    expect(drops.map(idOf)).toEqual(
      (
        await kit.sql<{ id: string }[]>`
          SELECT id FROM app.retail_quote WHERE branch_id = ${at.branchId} ORDER BY id COLLATE "C"`
      ).map((row) => row.id),
    );
    expect(new Set(drops.map((drop) => idOf(drop["variant"] as Json)))).toEqual(new Set(packs));
  });

  it("is listed the last lowered first, and counted on the overview, for support and administrators alone (T6)", async () => {
    const [first, second] = [
      await lowered(await daily.pack(), 20_000, 5_000),
      await lowered(await daily.pack(), 20_000, 5_000),
    ];
    expect((await toLookAt(first.at, second.at)).map((drop) => (drop["shop"] as Json)["branch_id"])).toEqual([
      second.at.branchId,
      first.at.branchId,
    ]);
    const count = async (who: Staff) =>
      (await call(kit, "GET", "/v1/studio/overview", who.access)).json<Json>()["price_drops"];
    const admin = await operator(kit, "admin");
    const before = (await count(admin)) as number;
    expect(before).toBeGreaterThanOrEqual(2);
    const drop = await one(second.at);
    const support = await operator(kit, "support");
    expect(problem(await show(support, idOf(drop), versionOf(drop)))).toBe("FORBIDDEN");
    const fresh = await operator(kit, "admin");
    made(await show(fresh, idOf(drop), versionOf(drop)));
    expect(await count(fresh)).toBe(before - 1);
    expect(await count(await operator(kit, "support"))).toBe(before - 1);
    const finance = await operator(kit, "finance");
    expect(await count(finance)).toBeUndefined();
    expect((await asked(finance)).statusCode).toBe(403);
    expect((await asked(undefined)).statusCode).toBe(401);
  });

  it("takes its version and a key, and says nothing of a price that isn't there (T7, T54)", async () => {
    const { at } = await lowered(await daily.pack(), 20_000, 5_000);
    const drop = await one(at);
    const admin = await operator(kit, "admin");
    const refused = async (answer: ReturnType<typeof show>) => {
      const { code, param } = (await answer).json<{ code: string; param?: string }>();
      return [code, param];
    };
    expect(await refused(show(admin, idOf(drop), undefined))).toEqual(["INVALID_REQUEST", "If-Match"]);
    expect(await refused(show(admin, idOf(drop), versionOf(drop), null))).toEqual([
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    expect(await refused(show(admin, NOT_THERE, 2))).toEqual(["NOT_FOUND", undefined]);
    const lost = await asked(admin, "?cursor=x");
    expect(problem(lost)).toBe("INVALID_REQUEST");
  });
});

describe("showing it while something else happens (T1, T24)", () => {
  const priceOf = (price: string) => (tx: TransactionSql) =>
    tx`SELECT 1 FROM app.retail_quote WHERE id = ${price} FOR UPDATE`;

  it("two administrators at once: one shows it, the other is told", async () => {
    const { at, news } = await lowered(await daily.pack(), 20_000, 5_000);
    const drop = await one(at);
    const [first, second] = [await operator(kit, "admin"), await operator(kit, "admin")];
    const [shown, told] = await counter.inTurn(
      priceOf(idOf(drop)),
      () => show(first, idOf(drop), versionOf(drop)),
      () => show(second, idOf(drop), versionOf(drop)),
    );
    expect(made(shown)).toEqual(drop);
    expect([told.statusCode, problem(told)]).toEqual([409, "STATE_CONFLICT"]);
    expect(await news()).toHaveLength(1);
  });

  it("the shop's next amount before it: that one isn't shown", async () => {
    const pack = await daily.pack();
    const { at, news } = await lowered(pack, 20_000, 5_000);
    const drop = await one(at);
    const admin = await operator(kit, "admin");
    const [said, told] = await counter.inTurn(
      priceOf(idOf(drop)),
      () =>
        daily.send(at.branchId, at.owner, [{ variant_id: pack, expected_version: versionOf(drop), amount_xof: 4_000 }]),
      () => show(admin, idOf(drop), versionOf(drop)),
    );
    expect((made(said)["results"] as Json[])[0]).toMatchObject({ outcome: "confirmed" });
    expect([told.statusCode, problem(told)]).toEqual([409, "VERSION_CONFLICT"]);
    expect(await news()).toEqual([]);
    expect(await one(at)).toMatchObject({ amount_xof: 4_000 });
  });

  it("is timed once it has the price: one whose 24 hours end while it waits isn't shown (T1)", async () => {
    const { at, price } = await lowered(await daily.pack(), 20_000, 5_000);
    const drop = await one(at);
    const left = () => Date.parse(String(price["expires_at"])) - nowMs();
    kit.clock.advance(left() - 3 * 60_000);
    const [first, second] = [await operator(kit, "admin"), await operator(kit, "admin")];
    expect(left()).toBeGreaterThan(0);
    const answers = await counter.inTurn(
      priceOf(idOf(drop)),
      () => show(first, idOf(drop), versionOf(drop)),
      () => show(second, idOf(drop), versionOf(drop)),
      () => {
        kit.clock.advance(left());
      },
    );
    expect(answers.map(problem)).toEqual(["STATE_CONFLICT", "STATE_CONFLICT"]);
    expect(await kit.sql`SELECT 1 FROM app.price_drop_shown WHERE price_id = ${idOf(drop)}`).toHaveLength(0);
  });
});
