// Actualités: what the shops a buyer follows did lately (listMyShopNews; ADR-099, FQ163; T1, T2, T7, T9, T10, T16, T28,
// T46, T66; docs/plans/stage-6-boutiques.md section "The rules of the news"): a price lowered, a product never there
// before, one back after six hours, a new Plan d'offre, over fourteen days, three of a kind a day; each as it is now, read
// again from the histories, so nothing here waits for a worker.
import { randomUUID } from "node:crypto";
import { fakeEmbedding, workOnce } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, idOf, keyed, made, type Seller } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { DailyPrices, DAY_MS, HOUR_MS } from "../pro/daily-prices.ts";
import { Planning, SIMULATED } from "../pro/planning.ts";
import { verify } from "../pro/shops.ts";

const kit = makeKit({ partner: SIMULATED });
const places = new Places(kit);
const counter = new Counter(kit, places);
const planning = new Planning(counter);
const daily = new DailyPrices(counter);
const deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() };

beforeAll(async () => {
  await newBooks(kit.sql);
  await planning.setUp();
  await counter.switched("daily_prices", "locality", counter.cityId(), true);
});
afterAll(async () => {
  await places.remove();
  await dropBooks(kit.sql);
  await kit.close();
});

const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
const instant = (ms = 0) => planning.now(ms);
const PRICE = expect.stringMatching(/^prc_/u) as string;
const items = (page: Json) => page["items"] as Json[];
const kinds = (page: Json) => items(page).map((news) => news["type"]);

type Person = Awaited<ReturnType<typeof counter.shopper>>;

/** A buyer, whose zones are elsewhere: following a shop doesn't ask for its zone. */
class Follower {
  private who: Person;
  private readonly kept = new Map<string, string>();

  private constructor(who: Person) {
    this.who = who;
  }

  static async of(...shops: readonly Seller[]): Promise<Follower> {
    const buyer = new Follower(await counter.shopper([]));
    for (const at of shops) await buyer.follow(at);
    return buyer;
  }

  async follow(at: Seller): Promise<void> {
    const [branch] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${at.branchId}`;
    const saved = await call(kit, "POST", "/v1/me/favourites", this.who.access, {
      payload: { type: "shop", public_id: branch?.public_id },
      headers: keyed(randomUUID()),
    });
    this.kept.set(at.branchId, idOf(made(saved)["favourite"] as Json));
  }

  async leave(at: Seller): Promise<void> {
    const answer = await call(kit, "DELETE", `/v1/me/favourites/${this.kept.get(at.branchId) ?? ""}`, this.who.access);
    if (answer.statusCode !== 204) throw new Error(`shop-news: leaving answered ${answer.body}`);
  }

  /** Signed in again, once the clock went past their session. */
  async again(): Promise<void> {
    this.who = await counter.again(this.who);
  }

  asked = (query = "") => call(kit, "GET", `/v1/me/shop-news${query}`, this.who.access);

  async page(query = ""): Promise<Json> {
    const answer = await this.asked(query);
    if (answer.statusCode !== 200) throw new Error(`shop-news: answered ${answer.body}`);
    return answer.json<Json>();
  }

  async news(type: string): Promise<Json[]> {
    return items(await this.page("?limit=100")).filter((one) => one["type"] === type);
  }
}

/** The clock `ms` later, with these people signed in again. */
async function later(ms: number, ...who: { again?: () => Promise<void>; owner?: Seller["owner"] }[]): Promise<void> {
  kit.clock.advance(ms);
  for (const one of who) {
    if (one.again !== undefined) await one.again();
    if (one.owner !== undefined) one.owner = await counter.again(one.owner);
  }
}
/** A verified shop that lists `packs`, new; what it says of them is its own to change. */
const shopOf = async (...packs: readonly string[]) => ({ ...(await daily.shop(packs)) });
const says = (at: Seller, pack: string, availability: string) =>
  daily.change(at, pack, "set_availability", { availability });
/** The shop marks its price of the pack « Indisponible ». */
const priceOut = async (at: Seller, pack: string): Promise<void> => {
  const version = (await daily.line(at, pack))?.["version"] as number;
  await daily.say(at, { variant_id: pack, expected_version: version });
};
const unit = (at: Seller, pack: string, reason: string, quantity: number, more: Json = {}) =>
  planning.move(at, { id: pack }, { reason, quantity, ...more });
const variantOf = (news: Json) => (news["variant"] as Json)["id"];
/** Studio's check of the shop's price as it is now, drawn (S05): what records what was found at the counter. */
async function drawn(at: Seller, pack: string): Promise<(outcome: string) => Promise<void>> {
  const check = `pck_${randomUUID().replaceAll("-", "").slice(0, 22)}`;
  await kit.sql`
    INSERT INTO app.price_check (id, locality_id, day, place, branch_id, price_id, price_version, drawn_at)
    SELECT ${check}, b.locality_id, ${instant().slice(0, 10)},
           1 + (SELECT count(*) FROM app.price_check c WHERE c.locality_id = b.locality_id AND c.day = ${instant().slice(0, 10)}),
           b.id, q.id, q.version, ${instant()}
    FROM app.retail_quote q JOIN app.branch b ON b.id = q.branch_id
    WHERE q.branch_id = ${at.branchId} AND q.variant_id = ${pack}`;
  return async (outcome) => {
    const { access } = await operator(kit, "admin");
    const found = await call(kit, "POST", `/v1/studio/price-checks/${check}/result`, access, {
      payload: { outcome },
      headers: keyed(randomUUID()),
    });
    if (found.statusCode >= 300) throw new Error(`shop-news: the check answered ${found.body}`);
  };
}
const checked = async (at: Seller, pack: string, outcome = "different_amount") => (await drawn(at, pack))(outcome);

// First, while the clock is on the day the plans of ../pro/planning.ts are written for.
describe("a new Plan d'offre (new_plan; T36, A14)", () => {
  it("that ends gives the shop its pieces back: its product isn't one that came back", async () => {
    await daily.follow(idOf(planning.fan));
    const at = await planning.ready(30);
    const buyer = await Follower.of(at);
    const plan = await planning.published(at);
    const free = async () =>
      (await kit.sql<{ free: number }[]>`SELECT free FROM app.branch_stock WHERE branch_id = ${at.branchId}`)[0]?.free;
    expect(await free()).toBe(0);
    await later(7 * HOUR_MS, at, buyer);
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${idOf(plan)}/cancellation`, at.owner.access, {
        headers: keyed(randomUUID()),
      }),
    );
    // The worker's job that gives them back, before any other.
    await kit.sql`
      UPDATE app.job SET run_at = '2020-01-01T00:00:00Z' WHERE kind = 'campaign.units' AND subject_id = ${idOf(plan)}`;
    await workOnce(deps, { log: { write: () => undefined } });
    expect(await free()).toBe(30);
    expect(kinds(await buyer.page()).sort()).toEqual(["new_plan", "new_product"]);
  });

  it("is one from its publication, as « Bons plans » says it now, its end included", async () => {
    const at = await planning.ready();
    const buyer = await Follower.of(at);
    const plan = await planning.published(at);
    const published = instant();
    const card = async () =>
      items((await call(kit, "GET", `/v1/campaigns?zone_id=${planning.zone}`, undefined)).json<Json>()).find(
        (one) => idOf(one) === idOf(plan),
      );
    const [news] = await buyer.news("new_plan");
    expect(news).toMatchObject({ at: published, campaign: { state: "open", shop: news?.["shop"] } });
    expect(news?.["campaign"]).toEqual(await card());
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/campaigns/${idOf(plan)}/cancellation`, at.owner.access, {
        headers: keyed(randomUUID()),
      }),
    );
    expect(await buyer.news("new_plan")).toMatchObject([{ id: news?.["id"], campaign: { state: "cancelled" } }]);
    // Fourteen days, to the second.
    await later(14 * DAY_MS - 1_000, buyer);
    expect(await buyer.news("new_plan")).toHaveLength(1);
    kit.clock.advance(1_000);
    expect(await buyer.news("new_plan")).toEqual([]);
  });
});

describe("a price lowered (price_drop; T2, T28)", () => {
  it("is one under the price the shop said before, with both amounts, while it counts and until it changes", async () => {
    const pack = await daily.pack();
    const at = await shopOf(pack);
    const buyer = await Follower.of(at);
    await daily.confirm(at, pack, 15_000);
    expect(await buyer.news("price_drop")).toEqual([]);
    await later(6 * HOUR_MS, at, buyer);
    await daily.confirm(at, pack, 12_000);
    const said = instant();
    const page = await buyer.page();
    const [drop, ...others] = items(page).filter((one) => one["type"] === "price_drop");
    expect(others).toEqual([]);
    const [branch] = await kit.sql<{ public_id: string; name: string; zone: string }[]>`
      SELECT b.public_id, b.name, z.name AS zone FROM app.branch b JOIN app.zone z ON z.id = b.zone_id
      WHERE b.id = ${at.branchId}`;
    expect(drop).toEqual({
      type: "price_drop",
      id: expect.stringMatching(/^snw_[0-9a-f]{32}$/u) as string,
      shop: { public_id: branch?.public_id, name: branch?.name, zone: { id: at.zoneId, name: branch?.zone } },
      at: said,
      variant: expect.objectContaining({ id: pack }) as Json,
      before_xof: 15_000,
      price: { id: PRICE, amount_xof: 12_000, confirmed_at: said, expires_at: instant(DAY_MS) },
    });
    expect(page["counted_until"]).toBe(instant(DAY_MS));
    // A product has one line, its latest news: it was new here too.
    expect(items(page)).toHaveLength(1);
    // Confirmed again, it's the same news, from the same time, for as long as the price counts.
    await later(20 * HOUR_MS, at, buyer);
    await daily.confirm(at, pack, 12_000);
    expect(await buyer.news("price_drop")).toEqual([
      { ...drop, price: { ...(drop?.["price"] as Json), confirmed_at: instant(), expires_at: instant(DAY_MS) } },
    ]);
    await later(DAY_MS - 1_000, buyer);
    expect(await buyer.news("price_drop")).toHaveLength(1);
    kit.clock.advance(1_000);
    expect(await buyer.news("price_drop")).toEqual([]);
    // Said again the day after, it's lowered still; raised, it isn't.
    await later(HOUR_MS, at, buyer);
    await daily.confirm(at, pack, 12_000);
    expect(await buyer.news("price_drop")).toHaveLength(1);
    await daily.confirm(at, pack, 13_000);
    expect(await buyer.news("price_drop")).toEqual([]);
    expect(kinds(await buyer.page())).toEqual(["new_product"]);
    // Back at a lower price than ever, after a day out: one line, the price's.
    await daily.say(at, { variant_id: pack, expected_version: 5 });
    await later(7 * HOUR_MS, at, buyer);
    await daily.confirm(at, pack, 11_000);
    expect(kinds(await buyer.page())).toEqual(["price_drop"]);
    // At another price, it's a return.
    await daily.confirm(at, pack, 14_000);
    expect(kinds(await buyer.page())).toEqual(["back_in_stock"]);
  });

  it("is none after an amount that counted less than six hours, nor one it had asked in the last thirty days (FQ163)", async () => {
    const [typed, raised, evening] = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await shopOf(typed, raised, evening);
    const buyer = await Follower.of(at);
    const lowered = async (pack: string) => (await buyer.news("price_drop")).filter((one) => variantOf(one) === pack);
    // Typed wrong, then right: 20 000 counted a second less than six hours.
    await daily.confirm(at, typed, 20_000);
    await daily.confirm(at, raised, 10_000);
    await daily.confirm(at, evening, 15_000);
    await later(6 * HOUR_MS - 1_000, at, buyer);
    await daily.confirm(at, typed, 15_000);
    expect(await lowered(typed)).toEqual([]);
    // 15 000 a second less than six hours, then 12 000 for an hour: neither counted long enough yet.
    await daily.confirm(at, evening, 12_000);
    expect(await lowered(evening)).toEqual([]);
    await later(HOUR_MS, at, buyer);
    expect(await lowered(evening)).toEqual([]);
    // Raised to be cut: the lowest it counted at is what matters, and it's no lower.
    await daily.confirm(at, raised, 14_000);
    await daily.confirm(at, evening, 16_000);
    await later(7 * HOUR_MS, at, buyer);
    await daily.confirm(at, raised, 10_000);
    await daily.confirm(at, evening, 14_500);
    expect(await lowered(raised)).toEqual([]);
    // Under 16 000 for seven hours by now, at 15 000 at most: that's the one it's lowered from. A little more than
    // the last is a raise, even under it.
    expect(await lowered(evening)).toMatchObject([{ before_xof: 15_000, price: { amount_xof: 14_500 } }]);
    await daily.confirm(at, evening, 14_800);
    expect(await lowered(evening)).toEqual([]);
    // Lower than it ever was, it's from that lowest price, not from the raised one.
    await daily.confirm(at, raised, 9_000);
    expect(await lowered(raised)).toMatchObject([{ before_xof: 10_000, price: { amount_xof: 9_000 } }]);
    // A cheaper price for three hours each day is one it asks: after two days of it, a third is no lower, whatever the
    // few francs between them.
    for (const [day, amount, before] of [
      [1, 7_020, 9_000],
      [2, 7_010, 9_000],
      [3, 7_020, undefined],
      [4, 7_000, 7_020],
    ] as const) {
      await later(DAY_MS - 3 * HOUR_MS, at, buyer);
      await daily.confirm(at, raised, amount);
      expect([day, (await lowered(raised))[0]?.["before_xof"]]).toEqual([day, before]);
      await later(3 * HOUR_MS, at);
      await daily.confirm(at, raised, 9_000);
    }
  });

  it("is none after an amount asked for an hour, on its first day: typed wrong, or raised to be cut", async () => {
    const [typed, raised] = [await daily.pack(), await daily.pack()];
    const at = await shopOf(typed, raised);
    const buyer = await Follower.of(at);
    const said = async (hours: number, amounts: readonly [string, number][]) => {
      await later(hours * HOUR_MS, at, buyer);
      for (const [pack, amount] of amounts) await daily.confirm(at, pack, amount);
    };
    await said(1, [[typed, 20_000]]);
    await said(1, [
      [typed, 12_000],
      [raised, 10_000],
    ]);
    await said(5, [
      [typed, 11_500],
      [raised, 20_000],
    ]);
    await said(1, [[raised, 10_000]]);
    expect(await buyer.news("price_drop")).toEqual([]);
    // Six hours at 11 500 and more, and under: that's the one it's lowered from.
    await said(1, [[typed, 11_000]]);
    expect(await buyer.news("price_drop")).toMatchObject([{ before_xof: 12_000, price: { amount_xof: 11_000 } }]);
  });

  it("is from what it asked in the thirty days before, to the second", async () => {
    const old = await daily.pack();
    const at = await shopOf(old);
    const buyer = await Follower.of(at);
    await daily.confirm(at, old, 10_000);
    // The old 10 000 counted for its day; thirty days after its last six hours, it doesn't matter any more.
    await later(DAY_MS, at, buyer);
    await daily.confirm(at, old, 14_000);
    await later(30 * DAY_MS - 6 * HOUR_MS, at, buyer);
    // Six hours of its thirtieth day before are still within the thirty.
    await daily.confirm(at, old, 9_999);
    expect(await buyer.news("price_drop")).toMatchObject([{ before_xof: 10_000 }]);
    await daily.confirm(at, old, 14_000);
    kit.clock.advance(1_000);
    await daily.confirm(at, old, 9_999);
    expect(await buyer.news("price_drop")).toMatchObject([{ before_xof: 14_000 }]);
  });

  it("is none under an amount a check found untrue, and never makes one of a price said again after it (T73)", async () => {
    const [untrue, usual, corrected, short] = [
      ...[await daily.pack(), await daily.pack()],
      ...[await daily.pack(), await daily.pack()],
    ] as [string, string, string, string];
    // One check a day at a shop: each has its own.
    const [one, two, three, four] = [
      await shopOf(untrue),
      await shopOf(usual),
      await shopOf(corrected),
      await shopOf(short),
    ];
    const shops = [one, two, three, four];
    const buyer = await Follower.of(...shops);
    await daily.confirm(one, untrue, 20_000);
    await daily.confirm(two, usual, 10_000);
    await daily.confirm(three, corrected, 20_000);
    await daily.confirm(four, short, 20_000);
    const found = await drawn(three, corrected);
    await later(HOUR_MS, four);
    // Taken down after an hour, a price stops counting then.
    await checked(four, short, "unavailable");
    await later(6 * HOUR_MS, buyer, ...shops);
    // It wasn't what the shop asked: the 15 000 it says then isn't a lower price.
    await checked(one, untrue);
    await daily.confirm(one, untrue, 15_000);
    // Not found on the shelf that day, its price is still the one the shop asks: raised then cut back to it, no drop.
    await checked(two, usual, "unavailable");
    await daily.confirm(two, usual, 14_000);
    // Corrected by the shop before the check was recorded, which then takes nothing down.
    await daily.confirm(three, corrected, 15_000);
    await found("different_amount");
    await daily.confirm(four, short, 15_000);
    expect(await buyer.news("price_drop")).toEqual([]);
    await later(7 * HOUR_MS, buyer, ...shops);
    await daily.confirm(two, usual, 10_000);
    expect(await buyer.news("price_drop")).toEqual([]);
    // A lower price than the one it truly asks is one; a check that finds it untrue, another day, takes its news with it.
    await later(18 * HOUR_MS, buyer, ...shops);
    await daily.confirm(two, usual, 9_000);
    expect(await buyer.news("price_drop")).toMatchObject([{ before_xof: 10_000, variant: { id: usual } }]);
    await checked(two, usual);
    expect(await buyer.news("price_drop")).toEqual([]);
  });

  it("is one for fourteen days, and no longer", async () => {
    const pack = await daily.pack();
    const at = await shopOf(pack);
    const buyer = await Follower.of(at);
    await daily.confirm(at, pack, 15_000);
    await later(DAY_MS, at);
    await daily.confirm(at, pack, 12_000);
    await later(13.5 * DAY_MS, at);
    await daily.confirm(at, pack, 12_000);
    await later(DAY_MS / 2 - 1_000, buyer);
    expect(await buyer.news("price_drop")).toHaveLength(1);
    kit.clock.advance(1_000);
    expect(await buyer.news("price_drop")).toEqual([]);
  });

  it("says nothing of a price cut by more than half, and says one cut by half", async () => {
    const [half, more] = [await daily.pack(), await daily.pack()];
    const at = await shopOf(half, more);
    const buyer = await Follower.of(at);
    for (const pack of [half, more]) await daily.confirm(at, pack, 20_000);
    await later(6 * HOUR_MS, at, buyer);
    await daily.confirm(at, half, 10_000);
    await daily.confirm(at, more, 9_999);
    expect(await buyer.news("price_drop")).toMatchObject([{ variant: { id: half }, before_xof: 20_000 }]);
  });
});

describe("a product never there before (new_product; T64)", () => {
  it("is one once the shop has it, for fourteen days, then said to have run out, and gone when it's taken off", async () => {
    const pack = await daily.pack();
    const at = await shopOf(pack);
    const listed = instant();
    const buyer = await Follower.of(at);
    // Listed, with no word that the shop has it.
    expect(await buyer.news("new_product")).toEqual([]);
    await says(at, pack, "available");
    const [found] = await buyer.news("new_product");
    expect(found).toMatchObject({ at: listed, variant: { id: pack }, available: true });
    expect(found).not.toHaveProperty("price");
    await daily.confirm(at, pack, 5_000);
    expect(await buyer.news("new_product")).toEqual([
      {
        ...found,
        price: { id: PRICE, amount_xof: 5_000, confirmed_at: instant(), expires_at: instant(DAY_MS) },
      },
    ]);
    // Sold out: it stays, said so, with nothing to buy.
    await later(HOUR_MS, at, buyer);
    await says(at, pack, "unavailable");
    expect(await buyer.news("new_product")).toEqual([{ ...found, available: false }]);
    await daily.change(at, pack, "pause");
    expect(await buyer.news("new_product")).toEqual([]);
    await daily.change(at, pack, "resume");
    expect(await buyer.news("new_product")).toHaveLength(1);
    // Fourteen days, to the second.
    await later(14 * DAY_MS - HOUR_MS - 1_000, buyer);
    expect(await buyer.news("new_product")).toHaveLength(1);
    kit.clock.advance(1_000);
    expect(await buyer.news("new_product")).toEqual([]);
  });

  it("keeps its first day when it's taken off and listed again; used, or not compared by Le Prix du Jour, it isn't one", async () => {
    const [again, other] = [await daily.pack(), idOf(await counter.variant())];
    const used = await daily.pack({ conditions: ["new", "used"] });
    const at = await shopOf(again, other);
    await daily.register(at, [used], "used");
    await unit(at, used, "received", 1, { condition: "used" });
    const buyer = await Follower.of(at);
    for (const pack of [again, other]) await says(at, pack, "available");
    const [news, ...others] = await buyer.news("new_product");
    expect(others).toEqual([]);
    await daily.change(at, again, "remove");
    expect(await buyer.news("new_product")).toEqual([]);
    for (const wait of [DAY_MS, 14 * DAY_MS]) {
      await later(wait, at, buyer);
      if (wait === DAY_MS) await daily.register(at, [again]);
      await says(at, again, "available");
      expect(await buyer.news("new_product")).toEqual(wait === DAY_MS ? [news] : []);
      await says(at, again, "unavailable");
    }
  });

  it("is dated from the first word that says the shop has it, in its list, by its price or by its units", async () => {
    const [listed, priced, received] = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await shopOf(listed, priced, received);
    const buyer = await Follower.of(at);
    // Listed twenty days ago « à confirmer »: new the day the shop has it.
    await later(20 * DAY_MS, at, buyer);
    expect(await buyer.news("new_product")).toEqual([]);
    const said = new Map<unknown, string>();
    await says(at, listed, "unavailable");
    for (const [pack, does] of [
      [listed, () => says(at, listed, "available")],
      [priced, () => daily.confirm(at, priced, 5_000)],
      [received, () => unit(at, received, "received", 1)],
    ] as const) {
      kit.clock.advance(1_000);
      await does();
      said.set(pack, instant());
    }
    const news = await buyer.page();
    expect(kinds(news)).toEqual(["new_product", "new_product", "new_product"]);
    for (const one of items(news)) expect(one["at"]).toBe(said.get(variantOf(one)));
    // Said again in another way the day after, it's the same news.
    await later(DAY_MS, at, buyer);
    await says(at, priced, "available");
    await daily.confirm(at, received, 4_000);
    for (const one of await buyer.news("new_product")) expect(one["at"]).toBe(said.get(variantOf(one)));
  });

  it("isn't one the shop had under a product merged into it since (S02)", async () => {
    const [gone, kept, twin, stays] = [
      ...[await daily.pack(), await daily.pack()],
      ...[await daily.pack(), await daily.pack()],
    ] as [string, string, string, string];
    const [first, second, last] = [await daily.pack(), await daily.pack(), await daily.pack()];
    const [start, middle, end] = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await shopOf(gone, twin, second);
    // Listed after the one it became, itself merged later, and the only one the shop said it had; another it had a price for.
    kit.clock.advance(1_000);
    await daily.register(at, [first, start]);
    await says(at, first, "available");
    await daily.confirm(at, start, 5_000);
    // One it took off its list, one it still had, « à confirmer » with a price, when each was merged.
    await says(at, gone, "available");
    await daily.confirm(at, twin, 5_000);
    await daily.change(at, gone, "remove");
    await later(20 * DAY_MS, at);
    await daily.merged(gone, kept);
    await daily.merged(twin, stays);
    await daily.merged(first, second);
    await daily.merged(second, last);
    await daily.merged(start, middle);
    await daily.merged(middle, end);
    await daily.register(at, [kept]);
    await says(at, kept, "available");
    await daily.confirm(at, stays, 5_000);
    for (const pack of [last, end]) await says(at, pack, "available");
    const buyer = await Follower.of(at);
    expect(kinds(await buyer.page())).toEqual([]);
  });

  it("isn't one the list said out before it was ever there, though it has a price", async () => {
    const pack = await daily.pack();
    const at = await shopOf(pack);
    const buyer = await Follower.of(at);
    await says(at, pack, "unavailable");
    await daily.confirm(at, pack, 5_000);
    expect(kinds(await buyer.page())).toEqual([]);
    await says(at, pack, "available");
    expect(kinds(await buyer.page())).toEqual(["new_product"]);
  });

  it("stays, said to have run out, when its units ran out and its count says none", async () => {
    const pack = await daily.pack();
    const at = await shopOf(pack);
    const buyer = await Follower.of(at);
    await unit(at, pack, "received", 2);
    const [news] = await buyer.news("new_product");
    expect(news).toMatchObject({ at: instant(), available: true });
    await unit(at, pack, "shelf_sale", 2);
    expect(await buyer.news("new_product")).toEqual([{ ...news, available: false }]);
    await planning.move(at, { id: pack }, { reason: "count", counted_on_hand: 0, expected_version: 2 });
    expect(await buyer.news("new_product")).toEqual([{ ...news, available: false }]);
  });
});

describe("a product back in stock (back_in_stock)", () => {
  it("is one the shop had been without for six hours, by its list, by its price or by its units", async () => {
    const [listed, priced, received, counted] = [
      ...[await daily.pack(), await daily.pack()],
      ...[await daily.pack(), await daily.pack()],
    ] as [string, string, string, string];
    const at = await shopOf(listed, priced, received, counted);
    const buyer = await Follower.of(at);
    await says(at, listed, "available");
    await daily.confirm(at, priced, 8_000);
    // Its first units aren't a return.
    for (const pack of [received, counted]) await unit(at, pack, "received", 2);
    expect(await buyer.news("back_in_stock")).toEqual([]);
    // Out: marked in the list, « Indisponible » among the prices, the last unit sold on the shelf.
    await says(at, listed, "unavailable");
    await priceOut(at, priced);
    for (const pack of [received, counted]) await unit(at, pack, "shelf_sale", 2);
    await later(HOUR_MS, at);
    // Said out once more, it's still out since the first time.
    await priceOut(at, priced);
    await later(5 * HOUR_MS, at, buyer);
    await says(at, listed, "available");
    await daily.confirm(at, priced, 8_000);
    await unit(at, received, "received", 1);
    await planning.move(at, { id: counted }, { reason: "count", counted_on_hand: 3, expected_version: 2 });
    const back = await buyer.news("back_in_stock");
    // Three of a kind for a day; the fourth is one more.
    expect(back).toHaveLength(3);
    expect(back[2]?.["more"]).toBe(1);
    const all = [listed, priced, received, counted];
    const seen = back.map(variantOf);
    expect(all.filter((pack) => seen.includes(pack))).toHaveLength(3);
    for (const one of back) expect(one).toMatchObject({ at: instant(), available: true });
    // Never how many (T10).
    expect(JSON.stringify(back)).not.toMatch(/quantity|free|unit"/u);
  });

  it("isn't one after less than six hours, « à confirmer », nor used goods back", async () => {
    const [listed, priced, received] = [await daily.pack(), await daily.pack(), await daily.pack()];
    // Sold new, « à confirmer » with some there, and used, which runs out and comes back, by its units and by its list.
    const used = await daily.pack({ conditions: ["new", "used"] });
    const at = await shopOf(listed, priced, received, used);
    await daily.register(at, [used], "used");
    await unit(at, used, "received", 1);
    const usedSays = (availability: string) => kit.sql`
      UPDATE app.branch_product SET availability = ${availability}, version = version + 1, updated_at = ${instant()}
      WHERE branch_id = ${at.branchId} AND variant_id = ${used} AND condition = 'used'`;
    const buyer = await Follower.of(at);
    await says(at, listed, "available");
    await daily.confirm(at, priced, 8_000);
    for (const [pack, more] of [[received, {}] as const, [used, { condition: "used" }] as const])
      await unit(at, pack, "received", 2, more);
    await unit(at, used, "shelf_sale", 2, { condition: "used" });
    for (const word of ["available", "unavailable"]) await usedSays(word);
    await later(1_000);
    await says(at, listed, "unavailable");
    await priceOut(at, priced);
    await unit(at, received, "shelf_sale", 2);
    await later(6 * HOUR_MS - 1_000, at, buyer);
    await says(at, listed, "available");
    await daily.confirm(at, priced, 8_000);
    await unit(at, received, "received", 1);
    kit.clock.advance(1_000);
    await usedSays("available");
    await unit(at, used, "received", 1, { condition: "used" });
    expect(
      (await kit.sql`SELECT FROM app.branch_product WHERE variant_id = ${used} AND back_at IS NOT NULL`).count,
    ).toBe(1);
    expect(await buyer.news("back_in_stock")).toEqual([]);
    await says(at, listed, "unavailable");
    await later(6 * HOUR_MS, at, buyer);
    await says(at, listed, "unknown");
    expect(await buyer.news("back_in_stock")).toEqual([]);
    await says(at, listed, "available");
    expect(await buyer.news("back_in_stock")).toMatchObject([{ at: instant(), variant: { id: listed } }]);
    // Marked out again, it's no longer back; and it's its last return that's said, for fourteen days.
    await says(at, listed, "unavailable");
    expect(await buyer.news("back_in_stock")).toEqual([]);
    await later(7 * HOUR_MS, at, buyer);
    await says(at, listed, "available");
    expect(await buyer.news("back_in_stock")).toMatchObject([{ at: instant() }]);
    await later(14 * DAY_MS - 1_000, buyer);
    expect(await buyer.news("back_in_stock")).toHaveLength(1);
    kit.clock.advance(1_000);
    expect(await buyer.news("back_in_stock")).toEqual([]);
  });

  it("is only said while the shop's page has it: its list, its price and its units agree", async () => {
    const pack = await daily.pack();
    const at = await shopOf(pack);
    const buyer = await Follower.of(at);
    await says(at, pack, "available");
    await daily.confirm(at, pack, 8_000);
    await says(at, pack, "unavailable");
    await priceOut(at, pack);
    await later(6 * HOUR_MS, at, buyer);
    // A price again, while the list says it's out: not there.
    await daily.confirm(at, pack, 8_000);
    expect(await buyer.news("back_in_stock")).toEqual([]);
    await says(at, pack, "available");
    const [news] = await buyer.news("back_in_stock");
    expect(news).toMatchObject({ at: instant(), available: true, price: { amount_xof: 8_000 } });
    // « Indisponible » among its prices the hour after: neither its page nor its news has it.
    await later(HOUR_MS, at, buyer);
    await priceOut(at, pack);
    expect(await buyer.news("back_in_stock")).toEqual([]);
  });
});

describe("the page (listMyShopNews; T7, T9, T16)", () => {
  it("lists three of a kind for a shop and a day, the last with how many others, the latest first, page by page", async () => {
    const packs = [await daily.pack(), await daily.pack(), await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await shopOf();
    const buyer = await Follower.of(at);
    // The last two at one instant.
    for (const [place, pack] of packs.entries()) {
      await daily.register(at, [pack]);
      await says(at, pack, "available");
      if (place !== 3) kit.clock.advance(1_000);
    }
    const all = await buyer.page();
    const seen = items(all).map(variantOf);
    expect(seen.slice(0, 2).sort()).toEqual(packs.slice(3).sort());
    expect(seen.slice(2)).toEqual([packs[2]]);
    expect(items(all).map((one) => one["more"])).toEqual([undefined, undefined, 2]);
    expect(Object.keys(all).sort()).toEqual(["items", "server_time"]);
    // The next day has its own three.
    await later(DAY_MS, at, buyer);
    const next = await daily.pack();
    await daily.register(at, [next]);
    await says(at, next, "available");
    const both = await buyer.page();
    expect(items(both).map((one) => one["more"])).toEqual([undefined, undefined, undefined, 2]);
    const [first, second] = [await buyer.page("?limit=3"), await buyer.page("?limit=3")];
    expect(second).toEqual(first);
    const rest = await buyer.page(`?limit=3&cursor=${encodeURIComponent(first["next_cursor"] as string)}`);
    expect([...items(first), ...items(rest)]).toEqual(items(both));
    expect(rest).not.toHaveProperty("next_cursor");
    // One at a time, those of one instant too, each comes once.
    const walked: Json[] = [];
    let cursor = "";
    do {
      const page = await buyer.page(`?limit=1${cursor}`);
      walked.push(...items(page));
      cursor = page["next_cursor"] === undefined ? "" : `&cursor=${encodeURIComponent(page["next_cursor"] as string)}`;
    } while (cursor !== "");
    expect(walked).toEqual(items(both));
    for (const wrong of ["x", "1:snw_1", "1:fav_1"])
      expect((await buyer.asked(`?cursor=${wrong}`)).json<Json>()).toMatchObject({
        code: "INVALID_REQUEST",
        param: "cursor",
      });
  });

  it("is what the shops followed as it's read did, those that take buyers alone, and only its buyer's", async () => {
    const pack = await daily.pack();
    const [at, other] = [await shopOf(pack), await shopOf(pack)];
    for (const one of [at, other]) await says(one, pack, "available");
    const buyer = await Follower.of();
    expect(await buyer.page()).toEqual({ items: [], server_time: instant() });
    // Followed after, a shop's latest news are there; no longer followed, none.
    await buyer.follow(at);
    expect(kinds(await buyer.page())).toEqual(["new_product"]);
    await buyer.leave(at);
    expect(kinds(await buyer.page())).toEqual([]);
    await buyer.follow(at);
    await buyer.follow(other);
    expect(kinds(await buyer.page())).toEqual(["new_product", "new_product"]);
    for (const feature of FEATURES) await counter.switched(feature, "branch", other.branchId, false);
    expect(kinds(await buyer.page())).toEqual(["new_product"]);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
    expect(kinds(await buyer.page())).toEqual([]);
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${at.zoneId}`;
    expect(kinds(await buyer.page())).toEqual(["new_product"]);
    // One whose page guests can no longer open.
    await verify(kit, at.merchantId, "submitted");
    expect(kinds(await buyer.page())).toEqual([]);
    // The shop's own people read their own follows, and a guest or Studio none.
    expect(items((await call(kit, "GET", "/v1/me/shop-news", at.owner.access)).json<Json>())).toEqual([]);
    expect((await call(kit, "GET", "/v1/me/shop-news", undefined)).statusCode).toBe(401);
    expect((await call(kit, "GET", "/v1/me/shop-news", (await operator(kit, "admin")).access)).statusCode).not.toBe(
      200,
    );
  });

  it("says until when it holds: the first of its prices to end (T2)", async () => {
    const [first, second] = [await daily.pack(), await daily.pack()];
    const at = await shopOf(first, second);
    const buyer = await Follower.of(at);
    await daily.confirm(at, first, 5_000);
    const ends = instant(DAY_MS);
    await later(HOUR_MS, at, buyer);
    await daily.confirm(at, second, 5_000);
    expect(await buyer.page()).toMatchObject({ counted_until: ends });
    expect((await buyer.page("?limit=1"))["counted_until"]).toBe(instant(DAY_MS));
  });

  it("reads its time once more when a shop spoke while it was read (T1, T2)", async () => {
    const pack = await daily.pack();
    const at = await shopOf(pack);
    const buyer = await Follower.of(at);
    await daily.confirm(at, pack, 15_000);
    await later(6 * HOUR_MS, at, buyer);
    // Just after the page's time is read, the shop lowers its price, a second later.
    const sample = kit.clock.sample.bind(kit.clock);
    kit.clock.sample = async (tx) => {
      const now = await sample(tx);
      kit.clock.sample = sample;
      kit.clock.advance(1_000);
      await daily.confirm(at, pack, 12_000);
      return now;
    };
    try {
      const page = await buyer.page();
      expect(page["server_time"]).toBe(instant());
      expect(items(page).filter((one) => one["type"] === "price_drop")).toMatchObject([
        { at: instant(), before_xof: 15_000, price: { amount_xof: 12_000 } },
      ]);
    } finally {
      kit.clock.sample = sample;
    }
  });
});
