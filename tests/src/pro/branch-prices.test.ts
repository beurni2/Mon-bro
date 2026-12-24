// A shop's price list and its confirmation (listBranchPrices, confirmBranchPrices, and the counts that read
// them; M04, M08, S02; spec §6; cat §9.2; T1, T2, T6, T7, T20, T24, T54, T55, T64, T72; A06; CAT-07;
// docs/plans/stage-3-confirm-prices.md section 6): what the list holds and in what order; prices confirmed
// from the server's time, each row on its own; every refusal; who may; what's kept; and the races on real
// connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { word } from "../catalog/published.ts";
import { Counter, idOf, keyed, made, refusalOf, type Seller, type Who } from "../counter/counter.ts";
import { call, operator, Places, uid } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "./daily-prices.ts";
import { staff } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
let rice: string;
let oil: string;

beforeAll(async () => {
  await daily.setUp();
  rice = await daily.pack();
  oil = await daily.pack();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const itemsOf = (list: Json) => list["items"] as Json[];
const packsOf = (list: Json) => itemsOf(list).map((item) => (item["variant"] as Json)["id"]);
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const again = async (at: Seller): Promise<Seller> => ({ ...at, owner: await counter.again(at.owner) });

/** What's kept of a branch's price of a pack, oldest first. */
const history = (branchId: string, variantId: string) =>
  kit.sql<Record<string, unknown>[]>`
    SELECT s.version, s.availability, s.amount_xof::int4 AS amount_xof, s.amount_version, s.catalog_version, s.person_id
    FROM app.retail_quote_version s JOIN app.retail_quote q ON q.id = s.quote_id
    WHERE q.branch_id = ${branchId} AND q.variant_id = ${variantId} ORDER BY s.version`;
const events = (branchId: string) =>
  kit.sql<{ event_type: string; aggregate_version: number; payload: Json }[]>`
    SELECT o.event_type, o.aggregate_version, o.payload
    FROM app.outbox_event o JOIN app.retail_quote q ON q.id = o.aggregate_id
    WHERE o.aggregate_type = 'retail_quote' AND q.branch_id = ${branchId} ORDER BY o.aggregate_id, o.aggregate_version`;

describe("the shop's list (listBranchPrices; M08)", () => {
  it("holds the followed packs it registered new, by title, a pack never priced said so", async () => {
    const unfollowed = idOf(await counter.variant());
    const both = await daily.pack({ conditions: ["new", "used"] });
    const at = await daily.shop([rice, oil, unfollowed]);
    await daily.register(at, [both], "used");
    const list = await daily.list(at);
    const titles = itemsOf(list).map((item) => (item["variant"] as Json)["title"] as string);
    expect(new Set(packsOf(list))).toEqual(new Set([rice, oil]));
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, "fr")));
    expect(list).toMatchObject({ branch: { id: at.branchId }, server_time: instant() });
    expect(list).not.toHaveProperty("hidden_reason");
    for (const item of itemsOf(list)) {
      expect(item).toEqual({
        variant: item["variant"],
        version: 0,
        current: false,
        not_current_reason: "never_priced",
      });
    }
  });

  it("goes in French order, whatever the case or the accent, two of one title each once", async () => {
    const tag = word("t");
    const titled = (title: string) => daily.pack({ title: `${title} ${tag}` });
    const zinc = await titled("Zinc");
    const eggs = await titled("Œufs");
    const small = await titled("écran");
    // Studio publishes no two of one title; a later version may come to it.
    const twins = [await titled("Maïs"), await titled("Maïs bis")];
    await daily.nextVersion(twins[1] as string, { title: `Maïs ${tag}` });
    twins.sort();
    const at = await daily.shop([zinc, eggs, small, ...twins]);
    const seen: unknown[] = [];
    let cursor: string | undefined;
    do {
      const page = await daily.list(at, `?limit=1${cursor === undefined ? "" : `&cursor=${cursor}`}`);
      seen.push(...packsOf(page));
      cursor = page["next_cursor"] as string | undefined;
    } while (cursor !== undefined && seen.length < 10);
    expect(seen).toEqual([small, ...twins, eggs, zinc]);
  });

  it("reads a price confirmed while it was being read as one that counts, and asks for none again", async () => {
    const at = await daily.shop([rice]);
    await daily.confirm(at, rice, 13_900);
    // Each read signs its caller in at one reading of the clock and judges them at a second. Just after that
    // one, a colleague confirms the price, a second later; then the prices are read.
    const during = async (read: () => Promise<LightMyRequestResponse>, version: number): Promise<[Json, number]> => {
      const sample = kit.clock.sample.bind(kit.clock);
      let readings = 0;
      const watched: typeof sample = async (tx) => {
        const now = await sample(tx);
        readings += 1;
        if (readings === 2) {
          kit.clock.sample = sample;
          kit.clock.advance(1_000);
          await daily.say(at, { variant_id: rice, expected_version: version, amount_xof: 13_900 });
          kit.clock.sample = watched;
        }
        return now;
      };
      kit.clock.sample = watched;
      try {
        return [(await read()).json<Json>(), readings];
      } finally {
        kit.clock.sample = sample;
      }
    };
    const [list, listed] = await during(() => daily.read(at.branchId, at.owner), 1);
    expect(itemsOf(list)).toMatchObject([{ version: 2, current: true, confirmed_at: instant() }]);
    // Read a third time, for the page read again.
    expect([list["server_time"], listed]).toEqual([instant(), 3]);
    const [counts, counted] = await during(
      () => call(kit, "GET", `/v1/branches/${at.branchId}/dashboard`, at.owner.access),
      2,
    );
    expect(await history(at.branchId, rice)).toHaveLength(3);
    expect(counts).toMatchObject({ prices_to_confirm: 0, server_time: instant(-1_000) });
    expect(counted).toBe(2);
  });

  it("goes page by page, whatever left the list since", async () => {
    const packs = [rice, oil, await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await daily.shop(packs);
    const whole = packsOf(await daily.list(at, "?limit=100"));
    expect(whole).toHaveLength(5);
    const first = await daily.list(at, "?limit=2");
    expect(packsOf(first)).toEqual(whole.slice(0, 2));
    // The page's last line leaves the list before the next is read.
    await daily.change(at, whole[1] as string, "pause");
    const second = await daily.list(at, `?limit=2&cursor=${String(first["next_cursor"])}`);
    expect(packsOf(second)).toEqual(whole.slice(2, 4));
    const third = await daily.list(at, `?limit=2&cursor=${String(second["next_cursor"])}`);
    expect(packsOf(third)).toEqual(whole.slice(4));
    expect(third).not.toHaveProperty("next_cursor");
    for (const cursor of [uid("var"), "%20"]) {
      const answer = await daily.read(at.branchId, at.owner, `?cursor=${cursor}`);
      expect(codeOf(answer)).toEqual([422, "INVALID_REQUEST", "cursor"]);
    }
  });
});

describe("confirming (confirmBranchPrices; M08)", () => {
  it("counts a price from the server's time for 24 hours, then asks for it again at its last amount (A06)", async () => {
    const at = await daily.shop([rice]);
    // Confirmed at 09:00.
    const nine = 24 * HOUR_MS - (Number(kit.clock.peek().epochMicroseconds / 1000n) % (24 * HOUR_MS)) + 9 * HOUR_MS;
    kit.clock.advance(nine);
    const morning = await again(at);
    const confirmedAt = instant();
    expect(confirmedAt.slice(11)).toBe("09:00:00.000Z");
    const line = await daily.confirm(morning, rice, 13_900);
    expect(line).toEqual({
      variant: line["variant"],
      version: 1,
      availability: "in_stock",
      amount_xof: 13_900,
      confirmed_at: confirmedAt,
      expires_at: instant(24 * HOUR_MS),
      current: true,
    });
    kit.clock.advance(24 * HOUR_MS - 1_000);
    const late = await again(at);
    expect(instant().slice(11)).toBe("08:59:59.000Z");
    expect(await daily.line(late, rice)).toEqual(line);
    expect(await daily.counts(at.branchId, rice)).toBe(true);
    kit.clock.advance(1_000);
    expect(instant().slice(11)).toBe("09:00:00.000Z");
    expect(await daily.counts(at.branchId, rice)).toBe(false);
    expect(await daily.line(late, rice)).toEqual({ ...line, current: false, not_current_reason: "expired" });
    // The same amount, confirmed again: a new version, a new time, and no new amount.
    const next = await daily.confirm(late, rice, 13_900);
    expect(next).toMatchObject({ version: 2, amount_xof: 13_900, confirmed_at: instant(), current: true });
    expect(await history(at.branchId, rice)).toEqual([
      expect.objectContaining({ version: 1, amount_xof: 13_900, amount_version: 1 }),
      expect.objectContaining({ version: 2, amount_xof: 13_900, amount_version: 1 }),
    ]);
  });

  it("keeps everything said, by whom and on which catalog version, and tells the outbox of a price in stock alone", async () => {
    const at = await daily.shop([rice, oil]);
    const clerk = await counter.clerk(at);
    made(await daily.send(at.branchId, clerk, [{ variant_id: rice, expected_version: 0, amount_xof: 13_900 }]));
    await daily.say(at, { variant_id: rice, expected_version: 1 });
    await daily.say(at, { variant_id: rice, expected_version: 2, amount_xof: 14_200 });
    const said = { catalog_version: 1 };
    expect(await history(at.branchId, rice)).toEqual([
      { version: 1, availability: "in_stock", amount_xof: 13_900, amount_version: 1, person_id: clerk.id, ...said },
      {
        version: 2,
        availability: "unavailable",
        amount_xof: 13_900,
        amount_version: 1,
        person_id: at.owner.id,
        ...said,
      },
      { version: 3, availability: "in_stock", amount_xof: 14_200, amount_version: 3, person_id: at.owner.id, ...said },
    ]);
    const [quote] = await kit.sql<{ id: string }[]>`SELECT id FROM app.retail_quote WHERE branch_id = ${at.branchId}`;
    const payload = { quote_id: quote?.id, branch_id: at.branchId, variant_id: rice };
    expect(await events(at.branchId)).toEqual([
      { event_type: "price.confirmed", aggregate_version: 1, payload },
      { event_type: "price.confirmed", aggregate_version: 3, payload },
    ]);
    // A line nobody sent didn't change.
    expect(await daily.line(at, oil)).toMatchObject({ version: 0, not_current_reason: "never_priced" });
  });

  it("keeps the published version it was confirmed on, whatever Studio publishes or drafts since (T64, T72)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const said = await daily.confirm(at, pack, 9_000);
    await daily.nextVersion(pack, { title: `Écran corrigé ${word("v")}` });
    await daily.nextVersion(pack, { title: "Écran en brouillon", draft: true });
    kit.clock.advance(1_000);
    const line = await daily.line(at, pack);
    expect((line?.["variant"] as Json)["title"]).toMatch(/^Écran corrigé/u);
    expect(line).toEqual({ ...said, variant: line?.["variant"] });
    await daily.confirm(at, pack, 9_000);
    expect((await history(at.branchId, pack)).map((one) => one["catalog_version"])).toEqual([1, 2]);
  });

  it("takes a price down and keeps its amount; Mes produits, and requests, stay as they were", async () => {
    const at = await daily.shop([rice]);
    await daily.confirm(at, rice, 13_900);
    const [result] = await daily.say(at, { variant_id: rice, expected_version: 1 });
    expect(result).toMatchObject({
      outcome: "confirmed",
      variant_id: rice,
      price: {
        version: 2,
        availability: "unavailable",
        amount_xof: 13_900,
        current: false,
        not_current_reason: "unavailable",
      },
    });
    expect(await daily.counts(at.branchId, rice)).toBe(false);
    const [row] = await kit.sql<{ availability: string; state: string; version: number }[]>`
      SELECT availability, state, version FROM app.branch_product
      WHERE branch_id = ${at.branchId} AND variant_id = ${rice}`;
    expect(row).toEqual({ availability: "unknown", state: "active", version: 1 });
  });

  it("confirms each row on its own, in the order sent, and says why one is refused, with the line as it is", async () => {
    const paused = await daily.pack();
    const stopped = await daily.pack();
    const at = await daily.shop([rice, oil, paused, stopped]);
    const unregistered = await daily.pack();
    await daily.confirm(at, oil, 7_500);
    await daily.confirm(at, stopped, 9_000);
    await daily.change(at, paused, "pause");
    await daily.stop(stopped);
    const nobody = uid("var");
    const results = await daily.say(
      at,
      { variant_id: nobody, expected_version: 0, amount_xof: 1 },
      { variant_id: oil, expected_version: 0, amount_xof: 8_000 },
      { variant_id: unregistered, expected_version: 0, amount_xof: 8_000 },
      { variant_id: rice, expected_version: 0, amount_xof: 13_900 },
      { variant_id: paused, expected_version: 0, amount_xof: 8_000 },
      { variant_id: stopped, expected_version: 1, amount_xof: 8_000 },
    );
    expect(results).toEqual([
      { outcome: "refused", variant_id: nobody, reason: "not_followed" },
      {
        outcome: "refused",
        variant_id: oil,
        reason: "version_conflict",
        price: expect.objectContaining({ version: 1, amount_xof: 7_500, current: true }) as unknown,
      },
      { outcome: "refused", variant_id: unregistered, reason: "not_registered" },
      {
        outcome: "confirmed",
        variant_id: rice,
        price: expect.objectContaining({ version: 1, amount_xof: 13_900, current: true }) as unknown,
      },
      { outcome: "refused", variant_id: paused, reason: "not_registered" },
      { outcome: "refused", variant_id: stopped, reason: "not_followed" },
    ]);
    expect(await history(at.branchId, oil)).toHaveLength(1);
    expect(await history(at.branchId, stopped)).toHaveLength(1);
    // A line never priced has nothing to take down.
    const other = await daily.shop([rice]);
    const [nothing] = await daily.say(other, { variant_id: rice, expected_version: 1 });
    expect(nothing).toMatchObject({ outcome: "refused", reason: "version_conflict", price: { version: 0 } });
  });

  it("writes several together: a first price, another amount, the same one, and one taken down (T54, T55)", async () => {
    const [flour, sugar, salt, soap] = [await daily.pack(), await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await daily.shop([flour, sugar, salt, soap]);
    for (const [pack, amount] of [
      [sugar, 700],
      [salt, 300],
      [soap, 250],
    ] as const)
      await daily.confirm(at, pack, amount);
    kit.clock.advance(1_000);
    const results = await daily.say(
      at,
      { variant_id: salt, expected_version: 1, amount_xof: 300 },
      { variant_id: flour, expected_version: 0, amount_xof: 500 },
      { variant_id: soap, expected_version: 1 },
      { variant_id: sugar, expected_version: 1, amount_xof: 650 },
    );
    expect(results.map((result) => [result["variant_id"], (result["price"] as Json)["version"]])).toEqual([
      [salt, 2],
      [flour, 1],
      [soap, 2],
      [sugar, 2],
    ]);
    for (const result of results) expect(result).toMatchObject({ price: { confirmed_at: instant() } });
    const last = async (pack: string) => (await history(at.branchId, pack)).at(-1);
    expect(await last(flour)).toMatchObject({ version: 1, amount_xof: 500, amount_version: 1 });
    expect(await last(sugar)).toMatchObject({ version: 2, amount_xof: 650, amount_version: 2 });
    expect(await last(salt)).toMatchObject({ version: 2, amount_xof: 300, amount_version: 1 });
    expect(await last(soap)).toMatchObject({ version: 2, availability: "unavailable", amount_xof: 250 });
    const told = (await events(at.branchId)).map((event) => [event.payload["variant_id"], event.aggregate_version]);
    expect(told).toHaveLength(6);
    expect(told).toEqual(
      expect.arrayContaining([
        [flour, 1],
        [sugar, 1],
        [sugar, 2],
        [salt, 1],
        [salt, 2],
        [soap, 1],
      ]),
    );
  });

  it("writes a price buyers can't see for want of a unit, or while Mes produits says out of stock, and says so", async () => {
    const at = await daily.shop([rice, oil]);
    await daily.change(at, rice, "set_availability", { availability: "unavailable" });
    made(await counter.recorded(at, { variant_id: oil, reason: "received", quantity: 1 }));
    made(await counter.recorded(at, { variant_id: oil, reason: "shelf_sale", quantity: 1 }));
    const [one, two] = await daily.say(
      at,
      { variant_id: rice, expected_version: 0, amount_xof: 13_900 },
      { variant_id: oil, expected_version: 0, amount_xof: 7_500 },
    );
    expect(one).toMatchObject({
      outcome: "confirmed",
      price: { current: false, not_current_reason: "product_unavailable" },
    });
    expect(two).toMatchObject({ outcome: "confirmed", price: { current: false, not_current_reason: "no_free_unit" } });
  });

  it("writes nothing while none of the branch's prices can reach buyers", async () => {
    const at = await daily.shop([rice]);
    await counter.switched("daily_prices", "branch", at.branchId, false);
    const answer = await daily.send(at.branchId, at.owner, [
      { variant_id: rice, expected_version: 0, amount_xof: 13_900 },
    ]);
    expect(codeOf(answer)).toEqual([409, "STATE_CONFLICT"]);
    expect(await history(at.branchId, rice)).toEqual([]);
    expect(await daily.list(at)).toMatchObject({ hidden_reason: "prices_off", items: [{ version: 0 }] });
  });

  it("answers the same key as first sent, refuses it with another body, and needs one", async () => {
    const at = await daily.shop([rice]);
    const key = randomUUID();
    const said = [{ variant_id: rice, expected_version: 0, amount_xof: 13_900 }];
    const first = await daily.send(at.branchId, at.owner, said, key);
    expect(first.statusCode).toBe(201);
    kit.clock.advance(1_000);
    const second = await daily.send(at.branchId, at.owner, said, key);
    expect(second.body).toBe(first.body);
    const other = await daily.send(at.branchId, at.owner, [{ ...said[0], amount_xof: 14_000 } as never], key);
    expect(codeOf(other)).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(codeOf(await daily.send(at.branchId, at.owner, said, null))).toEqual([
      422,
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    expect(await history(at.branchId, rice)).toHaveLength(1);
  });

  it("refuses one pack sent twice, an amount out of bounds and a number of rows out of bounds", async () => {
    const at = await daily.shop([rice]);
    const twice = await daily.send(at.branchId, at.owner, [
      { variant_id: rice, expected_version: 0, amount_xof: 13_900 },
      { variant_id: rice, expected_version: 0, amount_xof: 14_000 },
    ]);
    expect(codeOf(twice)).toEqual([422, "INVALID_REQUEST", "prices"]);
    for (const amount_xof of [0, -1, 13_900.5, 1_000_000_001]) {
      const answer = await daily.send(at.branchId, at.owner, [{ variant_id: rice, expected_version: 0, amount_xof }]);
      expect(answer.statusCode, String(amount_xof)).toBe(422);
    }
    for (const count of [0, 51]) {
      const rows = Array.from({ length: count }, () => ({
        variant_id: uid("var"),
        expected_version: 0,
        amount_xof: 5,
      }));
      expect((await daily.send(at.branchId, at.owner, rows)).statusCode, String(count)).toBe(422);
    }
    expect(await history(at.branchId, rice)).toEqual([]);
  });
});

describe("who may (T6, T7, T20; FQ35)", () => {
  it("lets the owner, a manager and a sales clerk there, and nobody else, the same for reading and confirming", async () => {
    const at = await daily.shop([rice]);
    const elsewhere = await daily.shop([rice]);
    await daily.confirm(at, rice, 13_900);
    const revoked = await staff(kit, at.merchantId, at.branchId, "sales_clerk", { revokedAt: "2026-12-01T09:00:00Z" });
    const guest: Who = undefined;
    const said = [{ variant_id: rice, expected_version: 0, amount_xof: 1 }];
    for (const [who, status, code] of [
      [at.owner, 200, undefined],
      [await counter.manager(at), 200, undefined],
      [await counter.clerk(at), 200, undefined],
      [await counter.cashier(at), 403, "FORBIDDEN"],
      [await counter.finance(at), 403, "FORBIDDEN"],
      [revoked, 404, "NOT_FOUND"],
      [elsewhere.owner, 404, "NOT_FOUND"],
      [await counter.clerk(elsewhere), 404, "NOT_FOUND"],
      [guest, 401, "UNAUTHENTICATED"],
    ] as const) {
      const read = await daily.read(at.branchId, who);
      expect([read.statusCode, read.json<Json>()["code"]]).toEqual([status, code]);
      const sent = await daily.send(at.branchId, who, said);
      const keyless = await daily.send(at.branchId, who, said, null);
      if (code === undefined) {
        expect(made(sent)["results"]).toMatchObject([{ outcome: "refused", reason: "version_conflict" }]);
      } else {
        expect([sent.statusCode, sent.json<Json>()["code"]]).toEqual([status, code]);
        expect(refusalOf(keyless)).toBe(refusalOf(sent));
        // Another branch's list reads as a branch that isn't there (T7), and says nothing of its prices.
        if (status === 404) expect(refusalOf(read)).toBe(refusalOf(await daily.read(uid("bra"), who)));
        expect(read.body + sent.body).not.toContain("13900");
      }
    }
    expect(await history(at.branchId, rice)).toHaveLength(1);
  });

  it("answers a replay to nobody whose grant ended since", async () => {
    const at = await daily.shop([rice]);
    const clerk = await counter.clerk(at);
    const key = randomUUID();
    const said = [{ variant_id: rice, expected_version: 0, amount_xof: 13_900 }];
    made(await daily.send(at.branchId, clerk, said, key));
    await kit.sql`UPDATE app.staff_grant SET revoked_at = ${instant()}, updated_at = ${instant()} WHERE user_id = ${clerk.id}`;
    kit.clock.advance(1_000);
    expect(codeOf(await daily.send(at.branchId, clerk, said, key))).toEqual([404, "NOT_FOUND"]);
  });
});

describe("the counts (M04, S02)", () => {
  const dashboard = async (who: Who, branchId: string) =>
    (await call(kit, "GET", `/v1/branches/${branchId}/dashboard`, who?.access)).json<Json>();
  const useOf = async (variantId: string) => (await daily.stopPreview(variantId)).preview["affected"];

  it("says how many prices to confirm again, for whoever may, while they can reach buyers", async () => {
    const [sold, out] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([rice, oil, sold, out]);
    await daily.say(
      at,
      { variant_id: rice, expected_version: 0, amount_xof: 13_900 },
      { variant_id: oil, expected_version: 0, amount_xof: 7_500 },
      { variant_id: out, expected_version: 0, amount_xof: 5_000 },
    );
    await daily.say(at, { variant_id: out, expected_version: 1 });
    expect(await dashboard(at.owner, at.branchId)).toHaveProperty("prices_to_confirm", 0);
    kit.clock.advance(24 * HOUR_MS);
    const next = await again(at);
    // Neither the pack never priced nor the one last said unavailable.
    expect(await dashboard(next.owner, at.branchId)).toHaveProperty("prices_to_confirm", 2);
    expect(await dashboard(await counter.clerk(at), at.branchId)).toHaveProperty("prices_to_confirm", 2);
    for (const colleague of [await counter.cashier(at), await counter.finance(at)]) {
      const theirs = await dashboard(colleague, at.branchId);
      expect(theirs).toHaveProperty("branch");
      expect(theirs).not.toHaveProperty("prices_to_confirm");
    }
    await daily.confirm(next, oil, 7_500);
    await daily.change(next, rice, "set_availability", { availability: "unavailable" });
    expect(await dashboard(next.owner, at.branchId)).toHaveProperty("prices_to_confirm", 0);
    await counter.switched("daily_prices", "branch", at.branchId, false);
    expect(await dashboard(next.owner, at.branchId)).not.toHaveProperty("prices_to_confirm");
  });

  it("counts, for Studio, the prices of a pack that count now, and a stop doesn't compare them", async () => {
    const pack = await daily.pack();
    const [one, two, hidden] = [await daily.shop([pack]), await daily.shop([pack]), await daily.shop([pack])];
    expect(await useOf(pack)).toMatchObject({ registrations: 3, prices: 0 });
    for (const at of [one, two, hidden]) await daily.confirm(at, pack, 9_000);
    await counter.switched("daily_prices", "merchant", hidden.merchantId, false);
    const { admin, preview } = await daily.stopPreview(pack);
    expect(preview["affected"]).toMatchObject({ registrations: 3, prices: 2 });
    await daily.say(two, { variant_id: pack, expected_version: 1 });
    expect(await useOf(pack)).toMatchObject({ registrations: 3, prices: 1 });
    expect((await daily.applyStop(admin, preview["preview_id"] as string)).statusCode).toBe(201);
  });
});

describe("the races (T24; ADR-071)", () => {
  const holding =
    (table: "variant" | "registration", at: Seller, pack: string) =>
    (tx: Parameters<Parameters<typeof kit.sql.begin>[1]>[0]) =>
      table === "variant"
        ? tx`SELECT 1 FROM app.variant WHERE id = ${pack} FOR UPDATE`
        : tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${at.branchId} AND variant_id = ${pack} FOR UPDATE`;
  const outcomes = (answers: readonly LightMyRequestResponse[]) =>
    answers.map((answer) => {
      const [row] = made(answer)["results"] as Json[];
      return row?.["reason"] ?? row?.["outcome"];
    });

  it("lets one of two people confirm a line, a first price or a later one; the other reads the winner's", async () => {
    for (const version of [0, 1]) {
      const at = await daily.shop([rice]);
      const clerk = await counter.clerk(at);
      if (version === 1) await daily.confirm(at, rice, 13_000);
      const sent = (who: Who, amount_xof: number) => () =>
        daily.send(at.branchId, who, [{ variant_id: rice, expected_version: version, amount_xof }]);
      const answers = await daily.behind(holding("registration", at, rice), [
        sent(at.owner, 13_900),
        sent(clerk, 14_250),
      ]);
      expect(outcomes(answers), String(version)).toEqual(["confirmed", "version_conflict"]);
      const [, second] = answers;
      expect((second?.json<Json>()["results"] as Json[])[0]).toMatchObject({
        price: { version: version + 1, amount_xof: 13_900 },
      });
      expect(await history(at.branchId, rice)).toHaveLength(version + 1);
    }
  });

  it("reads the clock once it holds its locks (T1)", async () => {
    const at = await daily.shop([rice]);
    const sent = (expected_version: number) =>
      daily.send(at.branchId, at.owner, [{ variant_id: rice, expected_version, amount_xof: 13_900 }]);
    const [first] = await daily.behind(holding("registration", at, rice), [
      () => sent(0),
      () => {
        // A minute passes while the first waits.
        kit.clock.advance(60_000);
        return sent(9);
      },
    ]);
    const [row] = made(first as LightMyRequestResponse)["results"] as Json[];
    expect(row).toMatchObject({ outcome: "confirmed", price: { confirmed_at: instant() } });
  });

  it("never confirms a pack stopped or a registration paused meanwhile, whichever comes first", async () => {
    for (const first of ["confirm", "other"] as const) {
      for (const other of ["stop", "pause"] as const) {
        const pack = await daily.pack();
        const at = await daily.shop([pack]);
        const { admin, preview } = await daily.stopPreview(pack);
        const confirming = () =>
          daily.send(at.branchId, at.owner, [{ variant_id: pack, expected_version: 0, amount_xof: 9_000 }]);
        const changing = () =>
          other === "stop" ? daily.applyStop(admin, preview["preview_id"] as string) : daily.change(at, pack, "pause");
        const requests = first === "confirm" ? [confirming, changing] : [changing, confirming];
        const held = holding(other === "stop" ? "variant" : "registration", at, pack);
        const answers = await daily.behind(held, requests);
        const confirmed = answers[first === "confirm" ? 0 : 1] as LightMyRequestResponse;
        const said = first === "confirm" ? "confirmed" : other === "stop" ? "not_followed" : "not_registered";
        expect(outcomes([confirmed]), `${first} ${other}`).toEqual([said]);
        // Either way nobody sees it now, and what was confirmed first is kept.
        expect(await daily.counts(at.branchId, pack)).toBe(false);
        expect(await history(at.branchId, pack)).toHaveLength(first === "confirm" ? 1 : 0);
      }
    }
  });

  it("never confirms a pack merged or archived meanwhile, and moves no price to the pack it joins (T64)", async () => {
    for (const first of ["confirm", "end"] as const) {
      for (const by of ["merge", "archive"] as const) {
        const [pack, target] = [await daily.pack(), await daily.pack()];
        const at = await daily.shop([pack]);
        const admin = await operator(kit, "admin");
        const shown = await call(
          kit,
          "POST",
          by === "merge" ? "/v1/studio/variant-merge-previews" : "/v1/studio/catalog-archive-previews",
          admin.access,
          { payload: by === "merge" ? { source_variant_id: pack, target_variant_id: target } : { entry_id: pack } },
        );
        expect(shown.statusCode, shown.body).toBe(200);
        const ending = () =>
          call(
            kit,
            "POST",
            by === "merge" ? "/v1/studio/variant-merges" : "/v1/studio/catalog-archives",
            admin.access,
            {
              payload: { preview_id: shown.json<Json>()["preview_id"], reason: "Doublon du même produit" },
              headers: keyed(randomUUID()),
            },
          );
        const confirming = () =>
          daily.send(at.branchId, at.owner, [{ variant_id: pack, expected_version: 0, amount_xof: 9_000 }]);
        const answers = await daily.behind(
          holding("variant", at, pack),
          first === "confirm" ? [confirming, ending] : [ending, confirming],
        );
        const [confirmed, ended] = (first === "confirm" ? answers : [...answers].reverse()) as [
          LightMyRequestResponse,
          LightMyRequestResponse,
        ];
        expect(ended.statusCode, ended.body).toBe(201);
        expect(outcomes([confirmed]), `${first} ${by}`).toEqual([first === "confirm" ? "confirmed" : "not_followed"]);
        expect(await daily.counts(at.branchId, pack)).toBe(false);
        expect(await daily.counts(at.branchId, target)).toBe(false);
        expect(await history(at.branchId, target)).toEqual([]);
        if (by === "merge") {
          expect(await daily.line(at, target)).toMatchObject({ version: 0, not_current_reason: "never_priced" });
        }
      }
    }
  });

  it("reads the units of both packs after a merge: a duplicate counted at none leaves none free (spec §9)", async () => {
    const [pack, target] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([pack, target]);
    await daily.confirm(at, target, 9_000);
    made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity: 1 }));
    made(await counter.recorded(at, { variant_id: pack, reason: "shelf_sale", quantity: 1 }));
    expect(await daily.counts(at.branchId, target)).toBe(true);
    const admin = await operator(kit, "admin");
    const shown = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: pack, target_variant_id: target },
    });
    made(
      await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
        payload: { preview_id: shown.json<Json>()["preview_id"], reason: "Doublon du même produit" },
        headers: keyed(randomUUID()),
      }),
    );
    expect(await daily.line(at, target)).toMatchObject({ amount_xof: 9_000, not_current_reason: "no_free_unit" });
    made(await counter.recorded(at, { variant_id: target, reason: "received", quantity: 1 }));
    expect(await daily.line(at, target)).toMatchObject({ version: 1, current: true });
  });
});
