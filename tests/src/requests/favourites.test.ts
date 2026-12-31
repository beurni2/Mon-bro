// Favoris (listMyFavourites, saveFavourite, removeFavourite; B26; spec §20; A12; T1, T2, T7, T16, T17, T54, T64;
// docs/plans/stage-3-favourites.md section 5): what's kept, once, and what each is now; each refusal; a pack stopped or
// merged since; a shop closed, suspended or whose page guests no longer read; and the pages of a long list.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, type Person, type Who } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, DAY_MS } from "../pro/daily-prices.ts";
import { addLater, checkApproved, verify } from "../pro/shops.ts";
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

/** All of Studio's switches, which off together at a branch suspend it (0013). */
const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
/** Between two shops' confirmations: less than their owners' sessions last. */
const BETWEEN = 5 * 60_000;
const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const save = (who: Who, payload: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/me/favourites", who?.access, { payload, headers: keyed(key) });
const packOf = (variant_id: string): Json => ({ type: "pack", variant_id });
const shopOf = (public_id: string): Json => ({ type: "shop", public_id });
const kept = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 201) throw new Error(`favourites: answered ${answer.body}`);
  return answer.json<Json>()["favourite"] as Json;
};
const remove = (who: Who, id: string) => call(kit, "DELETE", `/v1/me/favourites/${id}`, who?.access);
const list = (who: Who, query = "") => call(kit, "GET", `/v1/me/favourites${query}`, who?.access);
const pageOf = async (who: Who, query = ""): Promise<Json> => {
  const answer = await list(who, query);
  if (answer.statusCode !== 200) throw new Error(`favourites: the list answered ${answer.body}`);
  return answer.json<Json>();
};
const itemsOf = async (who: Who, query = "") => (await pageOf(who, query))["items"] as Json[];
const idsOf = async (who: Who, query = "") => (await itemsOf(who, query)).map(idOf);
async function publicIdOf(branchId: string): Promise<string> {
  const [row] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${branchId}`;
  if (row === undefined) throw new Error("favourites: no such branch");
  return row.public_id;
}
/** How many units, jobs, events and questions there are: what keeping something must leave as it is (A12). */
const world = async () =>
  (
    await kit.sql<Json[]>`
      SELECT (SELECT count(*)::int FROM app.stock_move) AS moves, (SELECT count(*)::int FROM app.job) AS jobs,
             (SELECT count(*)::int FROM app.outbox_event) AS events, (SELECT count(*)::int FROM app.price_inquiry) AS questions`
  )[0];

describe("keeping a pack (B26)", () => {
  it("shows its lowest price that counts in Mes zones, how many shops there have one, and until when (T2, T17)", async () => {
    const pack = await daily.pack();
    const [near, dearer, far] = [await daily.shop([pack]), await daily.shop([pack]), await daily.shop([pack])];
    const ben = await counter.shopper([near.zoneId, dearer.zoneId]);
    // In its zones too, but no price of theirs reaches buyers.
    const [suspended, refused] = [await daily.shop([pack], near.zoneId), await daily.shop([pack], near.zoneId)];
    for (const hidden of [suspended, refused]) await daily.confirm(hidden, pack, 8_000);
    for (const feature of FEATURES) await counter.switched(feature, "branch", suspended.branchId, false);
    await verify(kit, refused.merchantId, "restricted", ["answer_requests"]);
    await daily.confirm(near, pack, 14_000);
    kit.clock.advance(BETWEEN);
    await daily.confirm(dearer, pack, 15_000);
    await daily.confirm(far, pack, 9_000);
    const before = await world();
    const favourite = kept(await save(ben, packOf(pack)));
    expect(favourite).toEqual({
      type: "pack",
      id: favourite["id"],
      saved_at: instant(),
      variant: expect.objectContaining({ id: pack }) as unknown,
      followed: true,
      shops: 2,
      lowest: expect.objectContaining({ amount_xof: 14_000, reservable: false }) as unknown,
      counted_until: instant(DAY_MS - BETWEEN),
    });
    expect(await world()).toEqual(before);
    expect(await itemsOf(ben)).toEqual([favourite]);
    // A buyer with no zone keeps it as well, with no price to show.
    const plain = kept(await save(debby, packOf(pack)));
    expect(plain).toMatchObject({ followed: true, shops: 0 });
    for (const key of ["lowest", "counted_until"]) expect(plain).not.toHaveProperty(key);
    // At the end of its 24 hours, a price is gone from it (T2).
    kit.clock.advance(DAY_MS - BETWEEN);
    const later = await counter.again(ben);
    expect((await itemsOf(later))[0]).toMatchObject({ shops: 1, lowest: { amount_xof: 15_000 } });
    kit.clock.advance(BETWEEN);
    const [gone] = await itemsOf(later);
    expect(gone).toMatchObject({ followed: true, shops: 0 });
    expect(gone).not.toHaveProperty("lowest");
  });

  it("keeps one, whatever the key, and by two saves at once too (T54)", async () => {
    const pack = await daily.pack();
    const key = randomUUID();
    const first = kept(await save(debby, packOf(pack), key));
    expect(kept(await save(debby, packOf(pack), key))).toEqual(first);
    kit.clock.advance(1_000);
    expect(kept(await save(debby, packOf(pack)))).toEqual(first);
    expect(codeOf(await save(debby, packOf(randomId("var")), key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const ben = await counter.shopper([]);
    const answers = await daily.behind(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${ben.id} FOR NO KEY UPDATE`,
      [() => save(ben, packOf(pack)), () => save(ben, packOf(pack))],
    );
    const [one, two] = answers.map(kept);
    expect(one).toEqual(two);
    expect(await idsOf(ben)).toEqual([idOf(one ?? {})]);
  });

  it("is removed and kept again, one after the other at once too, and a key answers what it answered first (T54)", async () => {
    const pack = await daily.pack();
    const key = randomUUID();
    const first = kept(await save(debby, packOf(pack), key));
    expect((await remove(debby, idOf(first))).statusCode).toBe(204);
    const second = kept(await save(debby, packOf(pack)));
    expect(idOf(second)).not.toBe(idOf(first));
    // Both at once: each waits for the account, the removal included. Either goes first (the save already shares the
    // account's row, which its receipt names, so Postgres wakes them in no order): removed, then kept anew; or found
    // still kept, then removed.
    const account = (tx: TransactionSql) => tx`SELECT 1 FROM app.app_user WHERE id = ${debby.id} FOR NO KEY UPDATE`;
    const [gone, again] = await daily.behind(account, [
      () => remove(debby, idOf(second)),
      () => save(debby, packOf(pack)),
    ]);
    expect(gone?.statusCode).toBe(204);
    if (again === undefined) throw new Error("favourites: a save went unanswered");
    const last = idOf(kept(again));
    const left = await idsOf(debby);
    expect(left).toEqual(last === idOf(second) ? [] : [last]);
    for (const id of left) expect((await remove(debby, id)).statusCode).toBe(204);
    expect(kept(await save(debby, packOf(pack), key))).toEqual(first);
    expect(await itemsOf(debby)).toEqual([]);
  });

  it("is refused on a pack Le Prix du Jour doesn't follow, one never published, and without a key", async () => {
    const plain = idOf(await counter.variant());
    for (const pack of [plain, randomId("var")]) {
      expect(codeOf(await save(debby, packOf(pack)))).toEqual([409, "NOT_FOLLOWED"]);
    }
    expect(codeOf(await save(debby, packOf(plain), null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    expect((await save(undefined, packOf(plain))).statusCode).toBe(401);
    expect(await itemsOf(debby)).toEqual([]);
  });

  it("stays when Studio stops following it, without a price, and is still the one kept (T64)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, 14_000);
    const ben = await counter.shopper([at.zoneId]);
    const favourite = kept(await save(ben, packOf(pack)));
    await daily.stop(pack);
    const [stopped] = await itemsOf(ben);
    expect(stopped).toMatchObject({ id: idOf(favourite), followed: false, shops: 0 });
    expect(stopped).not.toHaveProperty("lowest");
    expect(kept(await save(ben, packOf(pack)))).toEqual(stopped);
    expect(codeOf(await save(debby, packOf(pack)))).toEqual([409, "NOT_FOLLOWED"]);
  });

  it("reads once as the pack kept when Studio merges two, and goes with both (T64)", async () => {
    const [duplicate, survivor, other] = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await daily.shop([survivor]);
    await daily.confirm(at, survivor, 14_000);
    let ben = await counter.shopper([at.zoneId]);
    kept(await save(ben, packOf(survivor)));
    kit.clock.advance(1_000);
    kept(await save(ben, packOf(other)));
    kit.clock.advance(1_000);
    const last = kept(await save(ben, packOf(duplicate)));
    kept(await save(debby, packOf(duplicate)));
    await daily.merged(duplicate, survivor);
    ben = await counter.again(ben);
    const one = { id: idOf(last), variant: { id: survivor }, followed: true, lowest: { amount_xof: 14_000 } };
    for (const query of [`?variant_id=${survivor}`, `?variant_id=${duplicate}`]) {
      expect(await itemsOf(ben, query)).toMatchObject([one]);
    }
    // Once on the pages too, though the two were kept before and after another.
    const first = await pageOf(ben, "?limit=1");
    const then = await pageOf(ben, `?limit=1&cursor=${String(first["next_cursor"])}`);
    expect([first["items"], then["items"]]).toMatchObject([[one], [{ variant: { id: other } }]]);
    expect(then).not.toHaveProperty("next_cursor");
    expect(kept(await save(ben, packOf(survivor)))).toMatchObject(one);
    expect((await remove(ben, idOf(last))).statusCode).toBe(204);
    expect(await itemsOf(ben)).toMatchObject([{ variant: { id: other } }]);
    expect(await itemsOf(ben, `?variant_id=${survivor}`)).toEqual([]);
    // The other buyer's is their own.
    debby = await counter.again(debby);
    expect(await itemsOf(debby)).toMatchObject([{ variant: { id: survivor } }]);
  });
});

describe("keeping a shop (B26; T16)", () => {
  it("shows it as its public page names it, once, whatever happens to its prices", async () => {
    const at = await daily.shop([]);
    const publicId = await publicIdOf(at.branchId);
    const favourite = kept(await save(debby, shopOf(publicId)));
    const [zone] = await kit.sql<Json[]>`SELECT id, name FROM app.zone WHERE id = ${at.zoneId}`;
    const [branch] = await kit.sql<Json[]>`SELECT name FROM app.branch WHERE id = ${at.branchId}`;
    expect(favourite).toEqual({
      type: "shop",
      id: favourite["id"],
      saved_at: instant(),
      shop: { public_id: publicId, name: branch?.["name"], zone: { id: zone?.["id"], name: zone?.["name"] } },
      standing: "verified",
      categories: [{ id: counter.screens, name: expect.any(String) as unknown }],
    });
    kit.clock.advance(1_000);
    expect(kept(await save(debby, shopOf(publicId)))).toEqual(favourite);
    expect(await itemsOf(debby)).toEqual([favourite]);
    expect(await itemsOf(debby, `?public_id=${publicId}`)).toEqual([favourite]);
    // A pack and a shop asked for together name nothing.
    const pack = await daily.pack();
    kept(await save(debby, packOf(pack)));
    expect(await itemsOf(debby, `?variant_id=${pack}`)).toHaveLength(1);
    expect(await itemsOf(debby, `?variant_id=${pack}&public_id=${publicId}`)).toEqual([]);
    // « Mes boutiques » lists the shops alone, and « Favoris » the packs alone (ADR-099).
    expect(await itemsOf(debby, "?type=shop")).toEqual([favourite]);
    expect(await itemsOf(debby, "?type=pack")).toMatchObject([{ type: "pack", variant: { id: pack } }]);
    expect(await itemsOf(debby, `?type=pack&public_id=${publicId}`)).toEqual([]);
    expect(await itemsOf(debby, `?type=shop&variant_id=${pack}`)).toEqual([]);
    expect(await itemsOf(debby)).toHaveLength(2);
    expect((await list(debby, "?type=plan")).statusCode).toBe(422);
  });

  it("says a shop is closed for now or restricted, and leaves out one whose page guests no longer read, until they do (T7)", async () => {
    const at = await daily.shop([]);
    const publicId = await publicIdOf(at.branchId);
    const key = randomUUID();
    const favourite = kept(await save(debby, shopOf(publicId), key));
    const standing = async () => (await itemsOf(debby)).map((item) => item["standing"]);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
    expect(await standing()).toEqual(["closed"]);
    // Its page still says so, so it can be kept.
    expect(kept(await save(await counter.shopper([]), shopOf(publicId)))).toMatchObject({ standing: "closed" });
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${at.zoneId}`;
    await verify(kit, at.merchantId, "restricted", ["confirm_daily_prices"]);
    expect(await standing()).toEqual(["restricted"]);
    for (const feature of FEATURES) await counter.switched(feature, "branch", at.branchId, false);
    expect(await standing()).toEqual(["closed"]);
    for (const feature of FEATURES) await counter.switched(feature, "branch", at.branchId, true);
    await verify(kit, at.merchantId, "approved", ["confirm_daily_prices"]);
    expect(await standing()).toEqual(["verified"]);
    // One whose shop's file Studio takes up again isn't published until it has decided (FQ88).
    await verify(kit, at.merchantId, "submitted");
    expect(await standing()).toEqual([]);
    expect(await itemsOf(debby, `?public_id=${publicId}`)).toEqual([]);
    // Nor does the answer already given name it.
    for (const sent of [randomUUID(), key]) {
      expect(codeOf(await save(debby, shopOf(publicId), sent))).toEqual([404, "NOT_FOUND", "public_id"]);
    }
    await verify(kit, at.merchantId, "approved", ["confirm_daily_prices"]);
    expect(await standing()).toEqual(["verified"]);
    expect(kept(await save(debby, shopOf(publicId), key))).toEqual(favourite);
    // An address added since is kept only once Studio has approved it (FQ146).
    const later = await addLater(kit, at, at.zoneId, "Annexe");
    const itsPage = shopOf(await publicIdOf(later));
    expect(codeOf(await save(debby, itsPage))).toEqual([404, "NOT_FOUND", "public_id"]);
    await checkApproved(kit, later);
    expect(kept(await save(debby, itsPage))).toMatchObject({ standing: "verified" });
  });

  it("is refused for one that isn't there, and never by a branch's own id (T7, T16)", async () => {
    const at = await daily.shop([]);
    for (const id of [randomId("bq"), at.branchId]) {
      expect(codeOf(await save(debby, shopOf(id)))).toEqual([404, "NOT_FOUND", "public_id"]);
    }
  });
});

describe("the list and what leaves it (T7)", () => {
  it("is each buyer's own: another's and a missing one are removed alike, not found", async () => {
    const pack = await daily.pack();
    const favourite = kept(await save(debby, packOf(pack)));
    const ben = await counter.shopper([]);
    expect(await itemsOf(ben, `?variant_id=${pack}`)).toEqual([]);
    const theirs = await remove(ben, idOf(favourite));
    const missing = await remove(ben, randomId("fav"));
    expect(codeOf(theirs)).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(missing)).toEqual([404, "NOT_FOUND"]);
    expect((await remove(undefined, idOf(favourite))).statusCode).toBe(401);
    expect((await list(undefined)).statusCode).toBe(401);
    expect(await idsOf(debby)).toEqual([idOf(favourite)]);
    expect((await remove(debby, idOf(favourite))).statusCode).toBe(204);
    expect(codeOf(await remove(debby, idOf(favourite)))).toEqual([404, "NOT_FOUND"]);
    expect(await itemsOf(debby)).toEqual([]);
    // Kept again, it's a new one.
    expect(idOf(kept(await save(debby, packOf(pack))))).not.toBe(idOf(favourite));
  });

  it("gives the last kept first, a page at a time, each once, those kept at one instant by id", async () => {
    const packs: string[] = [];
    for (let i = 0; i < 4; i += 1) packs.push(await daily.pack());
    const at = await daily.shop([]);
    debby = await counter.again(debby);
    const first = idOf(kept(await save(debby, shopOf(await publicIdOf(at.branchId)))));
    kit.clock.advance(1_000);
    const together = [];
    for (const pack of packs.slice(0, 3)) together.push(idOf(kept(await save(debby, packOf(pack)))));
    kit.clock.advance(1_000);
    const last = idOf(kept(await save(debby, packOf(packs[3] ?? ""))));
    const all = [last, ...together.sort(), first];
    expect(await idsOf(debby)).toEqual(all);
    const read: string[] = [];
    let query = "?limit=2";
    for (let pages = 0; pages < 3; pages += 1) {
      const page = await pageOf(debby, query);
      read.push(...(page["items"] as Json[]).map(idOf));
      query = `?limit=2&cursor=${String(page["next_cursor"])}`;
      if (pages === 2) expect(page).not.toHaveProperty("next_cursor");
    }
    expect(read).toEqual(all);
    // The one a page ended on may be removed before the next is read.
    const page = await pageOf(debby, "?limit=2");
    expect((await remove(debby, all[1] ?? "")).statusCode).toBe(204);
    expect(await idsOf(debby, `?cursor=${String(page["next_cursor"])}`)).toEqual(all.slice(2));
    // Any time a cursor can say is one the database reads.
    expect(await idsOf(debby, `?cursor=${"9".repeat(17)}:x`)).toHaveLength(4);
    for (const cursor of [all[0], "0", `x:${all[0] ?? ""}`, "1:", `${"9".repeat(18)}:x`]) {
      expect(codeOf(await list(debby, `?cursor=${cursor ?? ""}`)), cursor).toEqual([422, "INVALID_REQUEST", "cursor"]);
    }
  });
});
