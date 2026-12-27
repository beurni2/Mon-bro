// Demander le prix, for the buyer who asks (countPriceInquiryShops, createPriceInquiry, listMyPriceInquiries,
// getPriceInquiry; B08, B11, B12; spec §6; ai §8.2; A07; T1, T2, T7, T8, T10, T11, T17, T46, T54, T65, T73;
// FQ25, FQ110; docs/plans/stage-3-inquiries.md section 7): how many shops would be asked; a question for 24
// hours, asked again while it's open; its refusals; the private answers and the public price, each apart;
// the list; what a merge or a stop leaves; and the races on real connections. The shop's side is
// ../pro/branch-inquiries.test.ts.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, made, type Person } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { addLater, checkApproved, verify } from "../pro/shops.ts";
import { randomId } from "../random.ts";
import { Inquiries } from "./inquiries.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const inquiries = new Inquiries(counter);
let debby: Person;
let ben: Person;

beforeAll(() => daily.setUp());
// The clock moves by hours below, past a session.
beforeEach(async () => {
  debby = await counter.shopper([]);
  ben = await counter.shopper([]);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const listOf = (answer: Json, field: string) => answer[field] as Json[];
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const shopsOf = (answer: LightMyRequestResponse) => {
  expect(answer.statusCode).toBe(200);
  return answer.json<Json>()["shops"];
};
/** Time passes, and after more than a minute of it the two buyers sign in again. */
async function later(ms: number): Promise<void> {
  kit.clock.advance(ms);
  if (ms < 60_000) return;
  debby = await counter.again(debby);
  ben = await counter.again(ben);
}
const nameOf = async (branchId: string): Promise<string> => {
  const [row] = await kit.sql<{ name: string }[]>`SELECT name FROM app.branch WHERE id = ${branchId}`;
  return row?.name ?? "";
};
/** What was told of a question: each branch once, in the outbox's order. */
const told = (inquiryId: unknown) =>
  kit.sql<{ event_type: string; payload: Json }[]>`
    SELECT event_type, payload FROM app.outbox_event
    WHERE aggregate_type = 'price_inquiry' AND aggregate_id = ${String(inquiryId)}
    ORDER BY payload->>'branch_id' COLLATE "C"`;
const zonesKept = async (inquiryId: unknown) =>
  (
    await kit.sql<{ zone_id: string }[]>`
      SELECT zone_id FROM app.price_inquiry_zone WHERE inquiry_id = ${String(inquiryId)} ORDER BY zone_id COLLATE "C"`
  ).map((row) => row.zone_id);

describe("how many shops would be asked (countPriceInquiryShops; B11 / Aucun prix)", () => {
  it("counts those the predicate admits in the zones named, and names none", async () => {
    const pack = await daily.pack({ conditions: ["new", "used"] });
    const [here, there, elsewhere] = [await counter.area(), await counter.area(), await counter.area()];
    const count = async (...zones: string[]) => shopsOf(await inquiries.count(debby, pack, ...zones));
    expect(await count(here.id, there.id)).toBe(0);
    await daily.shop([pack], here.id);
    const second = await daily.shop([pack], there.id);
    await daily.shop([pack], elsewhere.id);
    // One that sells it used only, and one that sells something else, are asked nothing (FQ108; T65).
    await daily.register(await daily.shop([], here.id), [pack], "used");
    await daily.shop([await daily.pack()], here.id);
    const answer = await inquiries.count(debby, pack, here.id, there.id);
    expect(answer.json<Json>()).toEqual({ shops: 2, server_time: instant() });
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    expect(await count(here.id)).toBe(1);
    // A pause, « indisponible », the switch and the activity each take one away; its price doesn't.
    await daily.confirm(second, pack, 9_000);
    expect(await count(there.id)).toBe(1);
    await daily.change(second, pack, "set_availability", { availability: "unavailable" });
    expect(await count(there.id)).toBe(0);
    await daily.change(second, pack, "set_availability", { availability: "available" });
    await counter.switched("daily_prices", "branch", second.branchId, false);
    expect(await count(there.id)).toBe(0);
    await counter.switched("daily_prices", "branch", second.branchId, true);
    // Requests off there changes nothing: it's another feature's switch (T66).
    await counter.switched("requests", "branch", second.branchId, false);
    expect(await count(there.id)).toBe(1);
    await kit.sql`
      UPDATE app.verification SET status = 'restricted', permitted_activities = ARRAY['answer_requests']
      WHERE merchant_id = ${second.merchantId}`;
    expect(await count(there.id)).toBe(0);
  });

  it("refuses a pack that isn't compared, whatever it is, and a zone that isn't open", async () => {
    const zone = await counter.area();
    const closed = await places.zone(counter.cityId(), false);
    const pack = await daily.pack();
    const stopped = await daily.pack();
    await daily.stop(stopped);
    for (const one of [idOf(await counter.variant()), stopped, randomId("var")]) {
      expect(codeOf(await inquiries.count(debby, one, zone.id)), one).toEqual([409, "NOT_FOLLOWED"]);
      expect(codeOf(await inquiries.ask(debby, one, [zone.id])), one).toEqual([409, "NOT_FOLLOWED"]);
    }
    for (const other of [closed.id, randomId("zon")]) {
      expect(codeOf(await inquiries.count(debby, pack, zone.id, other)), other).toEqual([
        422,
        "ZONE_NOT_ACTIVE",
        "zone_ids",
      ]);
      expect(codeOf(await inquiries.ask(debby, pack, [zone.id, other])), other).toEqual([
        422,
        "ZONE_NOT_ACTIVE",
        "zone_ids",
      ]);
    }
    expect((await inquiries.count(undefined, pack, zone.id)).statusCode).toBe(401);
  });

  it("takes turns with asking, 60 in 10 minutes, a retry of an answer kept taking none (T73)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const awa = await counter.shopper([]);
    const key = randomUUID();
    const first = await inquiries.ask(awa, pack, [at.zoneId], key);
    expect(first.statusCode).toBe(201);
    await kit.sql`UPDATE app.read_limit SET reads = 59 WHERE user_id = ${awa.id} AND scope = 'price_inquiries'`;
    expect(shopsOf(await inquiries.count(awa, pack, at.zoneId))).toBe(1);
    for (const past of [await inquiries.count(awa, pack, at.zoneId), await inquiries.ask(awa, pack, [at.zoneId])]) {
      expect(codeOf(past)).toEqual([429, "RATE_LIMITED"]);
      expect(past.json<Json>()["retry_after_seconds"]).toBe(600);
    }
    // The same key answers what it answered, and never counts.
    expect((await inquiries.ask(awa, pack, [at.zoneId], key)).body).toBe(first.body);
    kit.clock.advance(600_000);
    expect(shopsOf(await inquiries.count(awa, pack, at.zoneId))).toBe(1);
  });
});

describe("asking (createPriceInquiry; B12)", () => {
  it("asks for 24 hours, and tells each shop once, ids alone", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const other = await counter.area();
    const [awa, issa] = [await daily.shop([pack], zone.id), await daily.shop([pack], zone.id)];
    await daily.shop([pack], other.id);
    const answer = await inquiries.ask(debby, pack, [zone.id]);
    const question = made(answer);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    expect(question).toEqual({
      id: question["id"],
      variant: question["variant"],
      state: "open",
      asked_at: instant(),
      expires_at: instant(24 * HOUR_MS),
      answered: false,
      zones: [{ id: zone.id, name: zone.name }],
      shops: 0,
      answers: [],
      server_time: instant(),
    });
    expect((question["variant"] as Json)["id"]).toBe(pack);
    expect(await inquiries.read(debby, question["id"])).toEqual(question);
    // Nothing of the buyer in what's told (T46, T55).
    expect(await told(question["id"])).toEqual(
      [awa.branchId, issa.branchId].sort().map((branch_id) => ({
        event_type: "price_inquiry.opened",
        payload: { inquiry_id: question["id"], branch_id, variant_id: pack },
      })),
    );
    // Another buyer the same day: their own question, and no shop is told again of the pack.
    const bens = await inquiries.asked(ben, pack, zone.id);
    expect(bens["id"]).not.toBe(question["id"]);
    expect(await told(bens["id"])).toEqual([]);
    // The window past, one asking tells them again.
    await later(24 * HOUR_MS);
    expect(await told((await inquiries.asked(ben, pack, zone.id))["id"])).toHaveLength(2);
  });

  it("answers the same question while it's open, with any zone added and its time unchanged (A07, T17)", async () => {
    const pack = await daily.pack();
    const [near, far, third] = [await counter.area(), await counter.area(), await counter.area()];
    await daily.shop([pack], near.id);
    const away = await daily.shop([pack], far.id);
    const first = await inquiries.asked(debby, pack, near.id);
    await later(HOUR_MS);
    const again = await inquiries.asked(debby, pack, far.id, third.id);
    expect(again).toMatchObject({
      id: first["id"],
      asked_at: first["asked_at"],
      expires_at: first["expires_at"],
      state: "open",
    });
    expect(new Set(listOf(again, "zones").map((zone) => zone["id"]))).toEqual(new Set([near.id, far.id, third.id]));
    expect(await zonesKept(first["id"])).toEqual([near.id, far.id, third.id].sort());
    expect((await told(first["id"])).map((row) => row.payload["branch_id"])).toContain(away.branchId);
    // Asked again with a zone it has: nothing is added, and nobody is told twice.
    expect((await inquiries.asked(debby, pack, near.id))["id"]).toBe(first["id"]);
    expect(await told(first["id"])).toHaveLength(2);
    // At its end, not before, another question is asked.
    await later(23 * HOUR_MS - 1);
    expect((await inquiries.asked(debby, pack, near.id))["id"]).toBe(first["id"]);
    await later(1);
    expect(await inquiries.read(debby, first["id"])).toMatchObject({
      state: "expired",
      server_time: first["expires_at"],
    });
    const next = await inquiries.asked(debby, pack, near.id);
    expect(next["id"]).not.toBe(first["id"]);
    expect(await zonesKept(next["id"])).toEqual([near.id]);
  });

  it("asks nothing where a price counts, or where no shop could answer, and writes nothing then", async () => {
    const pack = await daily.pack();
    const [priced, quiet] = [await counter.area(), await counter.area()];
    const at = await daily.shop([pack], priced.id);
    await daily.shop([pack], quiet.id);
    await daily.confirm(at, pack, 14_500);
    const awa = await counter.shopper([]);
    expect(codeOf(await inquiries.ask(awa, pack, [quiet.id, priced.id]))).toEqual([409, "STATE_CONFLICT"]);
    const empty = await counter.area();
    expect(codeOf(await inquiries.ask(awa, pack, [empty.id]))).toEqual([409, "NO_ELIGIBLE_BRANCH"]);
    const kept = await kit.sql`SELECT 1 FROM app.price_inquiry WHERE user_id = ${awa.id}`;
    expect(kept).toHaveLength(0);
    // The zones without one may be asked; and once the price ends, those too (T2).
    expect((await inquiries.ask(awa, pack, [quiet.id])).statusCode).toBe(201);
    await later(24 * HOUR_MS);
    expect((await inquiries.ask(await counter.again(awa), pack, [priced.id])).statusCode).toBe(201);
  });

  it("answers one tap twice the same, and a key reused for another ask IDEMPOTENCY_MISMATCH (T54)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const key = randomUUID();
    const first = await inquiries.ask(debby, pack, [at.zoneId], key);
    expect((await inquiries.ask(debby, pack, [at.zoneId], key)).body).toBe(first.body);
    const other = await daily.pack();
    expect(codeOf(await inquiries.ask(debby, other, [at.zoneId], key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(codeOf(await inquiries.ask(debby, pack, [at.zoneId], null))).toEqual([
      422,
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    // Two taps at once, each with its own key: one question, told once.
    const awa = await counter.shopper([]);
    const both = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${awa.id} FOR UPDATE`,
      () => inquiries.ask(awa, pack, [at.zoneId]),
      () => inquiries.ask(awa, pack, [at.zoneId]),
    );
    const ids = both.map((answer) => made(answer)["id"]);
    expect(ids[0]).toBe(ids[1]);
    expect(await kit.sql`SELECT 1 FROM app.price_inquiry WHERE user_id = ${awa.id}`).toHaveLength(1);
  });

  it("tells a shop once when two buyers ask at once", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const [awa, issa] = [await counter.shopper([]), await counter.shopper([])];
    // A notice from another day, held by a third transaction while both ask.
    await kit.sql`
      INSERT INTO app.price_inquiry_notice (variant_id, branch_id, told_at)
      VALUES (${pack}, ${at.branchId}, ${instant(-48 * HOUR_MS)})`;
    const answers = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.price_inquiry_notice WHERE variant_id = ${pack} FOR UPDATE`,
      () => inquiries.ask(awa, pack, [at.zoneId]),
      () => inquiries.ask(issa, pack, [at.zoneId]),
    );
    const events = await Promise.all(answers.map((answer) => told(made(answer)["id"])));
    expect(events.map((rows) => rows.length)).toEqual([1, 0]);
  });
});

describe("what the buyer reads (getPriceInquiry, listMyPriceInquiries; A07)", () => {
  it("shows a private answer to its buyer alone, and never as a public price", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const [awa, issa] = [await daily.shop([pack], zone.id), await daily.shop([pack], zone.id)];
    const mine = await inquiries.asked(debby, pack, zone.id);
    const bens = await inquiries.asked(ben, pack, zone.id);
    kit.clock.advance(60_000);
    const given = await inquiries.answered(awa, mine["id"], 14_000);
    const [facts] = await kit.sql<{ public_id: string; name: string }[]>`
      SELECT public_id, name FROM app.branch WHERE id = ${awa.branchId}`;
    const read = await inquiries.read(debby, mine["id"]);
    expect(read).toMatchObject({ state: "open", answered: true, shops: 0 });
    expect(read).not.toHaveProperty("lowest");
    expect(read["answers"]).toEqual([
      {
        id: given["id"],
        version: 1,
        shop: { name: facts?.name, zone: { id: zone.id, name: zone.name }, public_id: facts?.public_id },
        amount_xof: 14_000,
        answered_at: instant(),
        expires_at: instant(24 * HOUR_MS),
        reservable: false,
      },
    ]);
    // Ben, who asked for the same pack, sees nothing of it, nor may he read Debby's (T7, T11).
    expect(await inquiries.read(ben, bens["id"])).toMatchObject({ answered: false, answers: [] });
    const missing = await inquiries.get(ben, randomId("piq"));
    const denied = await inquiries.get(ben, mine["id"]);
    expect(codeOf(denied)).toEqual([404, "NOT_FOUND"]);
    expect(Object.keys(denied.json<Json>())).toEqual(Object.keys(missing.json<Json>()));
    expect((await inquiries.get(undefined, mine["id"])).statusCode).toBe(401);
    // Nor does anyone's comparison, count or shop's page hold it.
    const compared = await call(kit, "GET", `/v1/daily-prices/${pack}?zone_id=${zone.id}`, undefined);
    expect(compared.json<Json>()).toMatchObject({ followed: true, shops: 0, prices: [] });
    const page = await call(kit, "GET", `/v1/storefronts/${facts?.public_id ?? ""}`, undefined);
    expect(page.body).not.toContain("14000");
    // The second shop publishes its own: a public price, apart from the answer, for both.
    await daily.confirm(issa, pack, 15_000);
    for (const [who, id] of [
      [debby, mine["id"]],
      [ben, bens["id"]],
    ] as const) {
      const now = await inquiries.read(who, id);
      expect(now).toMatchObject({
        shops: 1,
        counted_until: instant(24 * HOUR_MS),
        lowest: { amount_xof: 15_000, shop: { name: await nameOf(issa.branchId) } },
      });
      expect(listOf(now, "answers").map((one) => one["amount_xof"])).toEqual(who === debby ? [14_000] : []);
    }
  });

  it("puts answers by amount, then the latest, then id, and drops each at its instant (T2)", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const shop = () => daily.shop([pack], zone.id);
    const [a, b, c, d] = [await shop(), await shop(), await shop(), await shop()];
    const mine = await inquiries.asked(debby, pack, zone.id);
    const read = async () => listOf(await inquiries.read(debby, mine["id"]), "answers").map(idOf);
    const early = idOf(await inquiries.answered(a, mine["id"], 9_000));
    kit.clock.advance(1_000);
    const dearer = idOf(await inquiries.answered(b, mine["id"], 9_500));
    kit.clock.advance(1_000);
    const tied = [
      idOf(await inquiries.answered(c, mine["id"], 9_000)),
      idOf(await inquiries.answered(d, mine["id"], 9_000)),
    ].sort();
    expect(await read()).toEqual([...tied, early, dearer]);
    const summary = async () => listOf(await inquiries.list(debby, `?variant_id=${pack}`), "items")[0];
    expect(await summary()).toMatchObject({ answers: 4, answers_until: instant(24 * HOUR_MS - 2_000) });
    await later(24 * HOUR_MS - 2_001);
    expect(await read()).toEqual([...tied, early, dearer]);
    kit.clock.advance(1);
    expect(await read()).toEqual([...tied, dearer]);
    expect(await summary()).toMatchObject({
      state: "expired",
      answered: true,
      answers: 3,
      answers_until: instant(1_000),
    });
    kit.clock.advance(2_000);
    expect(await read()).toEqual([]);
    // It was answered, though nothing of it holds now.
    const past = await summary();
    expect(past).toMatchObject({ answered: true, answers: 0 });
    expect(past).not.toHaveProperty("answers_until");
  });

  it("keeps a shop's last word for the pack, given to an earlier question or taken back", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const first = await inquiries.asked(debby, pack, at.zoneId);
    kit.clock.advance(20 * 60_000);
    at.owner = await counter.again(at.owner);
    await later(10 * HOUR_MS);
    at.owner = await counter.again(at.owner);
    await inquiries.answered(at, first["id"], 12_000);
    await later(14 * HOUR_MS);
    at.owner = await counter.again(at.owner);
    // Asked again: what the shop said to the question before still shows, while it holds.
    const second = await inquiries.asked(debby, pack, at.zoneId);
    expect(second["id"]).not.toBe(first["id"]);
    expect(second).toMatchObject({ answered: true, answers: [{ amount_xof: 12_000 }] });
    const list = await inquiries.list(debby, `?variant_id=${pack}`);
    expect(listOf(list, "items").map((one) => one["id"])).toEqual([second["id"]]);
    // Its later word replaces it; taken back, the older one doesn't come out again.
    const next = await inquiries.answered(at, second["id"], 13_000);
    expect((await inquiries.read(debby, second["id"]))["answers"]).toMatchObject([{ amount_xof: 13_000 }]);
    await inquiries.withdrawn(at, next);
    for (const id of [first["id"], second["id"]]) {
      expect((await inquiries.read(debby, id))["answers"], String(id)).toEqual([]);
    }
    expect(await inquiries.read(debby, second["id"])).toMatchObject({ answered: false });
    expect(await inquiries.list(debby, `?variant_id=${pack}`)).toMatchObject({ answers: 0 });
  });

  it("shows an answer while its shop stands behind it, in the question and in the counts (T65; cat §5.3)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const mine = await inquiries.asked(debby, pack, at.zoneId);
    await inquiries.answered(at, mine["id"], 6_000);
    const shown = async () => {
      const answers = listOf(await inquiries.read(debby, mine["id"]), "answers").length;
      expect(await inquiries.list(debby)).toMatchObject({ answers, items: [{ answered: true, answers }] });
      return answers === 1;
    };
    expect(await shown()).toBe(true);
    await daily.change(at, pack, "pause");
    expect(await shown()).toBe(false);
    await daily.change(at, pack, "resume");
    expect(await shown()).toBe(true);
    await daily.change(at, pack, "set_availability", { availability: "unavailable" });
    expect(await shown()).toBe(false);
    await daily.change(at, pack, "set_availability", { availability: "available" });
    // Studio's stop of everything there: as the shop's public prices, its answers leave with it.
    await counter.switched("daily_prices", "branch", at.branchId, false);
    expect(await shown()).toBe(false);
    await counter.switched("daily_prices", "branch", at.branchId, true);
    expect(await shown()).toBe(true);
  });

  it("answers a retry with the question as it is now: an answer taken back since isn't read again (T54, T11)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const mine = await inquiries.asked(debby, pack, at.zoneId);
    const given = await inquiries.answered(at, mine["id"], 6_543);
    const key = randomUUID();
    const again = await inquiries.ask(debby, pack, [at.zoneId], key);
    expect(made(again)).toMatchObject({ id: mine["id"], answers: [{ amount_xof: 6_543 }] });
    await inquiries.withdrawn(at, given);
    kit.clock.advance(1_000);
    const retried = made(await inquiries.ask(debby, pack, [at.zoneId], key));
    expect(retried).toMatchObject({ id: mine["id"], answers: [], server_time: instant() });
    // Nor does the receipt keep it.
    const [kept] = await kit.sql<{ answer: string }[]>`
      SELECT answer::text AS answer FROM app.idempotency_record
      WHERE caller_id = ${debby.id} AND operation_id = 'createPriceInquiry' AND idempotency_key = ${key}`;
    expect(JSON.parse(kept?.answer ?? "")).toEqual({ id: mine["id"] });
  });

  it("lists the last question about each pack, the last asked first, page by page, and counts them all", async () => {
    const awa = await counter.shopper([]);
    expect(await inquiries.list(awa)).toEqual({ items: [], answers: 0, server_time: instant() });
    const zone = await counter.area();
    const packs = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await daily.shop(packs, zone.id);
    const asked: Json[] = [];
    for (const pack of packs) {
      asked.push(await inquiries.asked(awa, pack, zone.id));
      kit.clock.advance(1_000);
    }
    const [one, two, three] = asked as [Json, Json, Json];
    await inquiries.answered(at, one["id"], 5_000);
    const whole = await inquiries.list(awa);
    expect(listOf(whole, "items").map((item) => item["id"])).toEqual([three["id"], two["id"], one["id"]]);
    expect(listOf(whole, "items")[2]).toEqual({
      id: one["id"],
      variant: one["variant"],
      state: "open",
      asked_at: one["asked_at"],
      expires_at: one["expires_at"],
      answered: true,
      zones: [{ id: zone.id, name: zone.name }],
      shops: 0,
      answers: 1,
      answers_until: instant(24 * HOUR_MS),
    });
    const first = await inquiries.list(awa, "?limit=2");
    // The answer is on the next page, and counted on this one.
    expect(first).toMatchObject({ answers: 1, answers_until: instant(24 * HOUR_MS) });
    expect(listOf(first, "items").map((item) => item["id"])).toEqual([three["id"], two["id"]]);
    const cursor = String(first["next_cursor"]);
    const rest = await inquiries.list(awa, `?limit=2&cursor=${cursor}`);
    expect(listOf(rest, "items").map((item) => item["id"])).toEqual([one["id"]]);
    expect(rest).not.toHaveProperty("next_cursor");
    // A later question about a pack already shown is on the first page, and this one doesn't slip.
    expect(await inquiries.list(awa, `?variant_id=${String(packs[1])}`)).toMatchObject({
      items: [{ id: two["id"] }],
      answers: 0,
    });
    for (const bad of ["x", "12", "12:", `${"9".repeat(40)}:piq_1`]) {
      expect(codeOf(await inquiries.mine(awa, `?cursor=${bad}`)), bad).toEqual([422, "INVALID_REQUEST", "cursor"]);
    }
    // Ben's list holds none of them.
    expect((await inquiries.mine(ben)).body).not.toContain(String(one["id"]));
  });

  it("asks an address added since only once Studio has approved it (FQ146), and keeps its answer while its page is public (FQ88)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([]);
    const annexe = { ...at, branchId: await addLater(kit, at, at.zoneId, "Maison Awa, annexe") };
    await daily.register(annexe, [pack]);
    // Not asked until Studio has approved it (FQ146): nobody else could answer.
    expect(codeOf(await inquiries.ask(debby, pack, [at.zoneId]))).toEqual([409, "NO_ELIGIBLE_BRANCH"]);
    await checkApproved(kit, annexe.branchId);
    const mine = await inquiries.asked(debby, pack, at.zoneId);
    await inquiries.answered(annexe, mine["id"], 7_000);
    const answers = async () => listOf(await inquiries.read(debby, mine["id"]), "answers");
    expect((await answers())[0]?.["shop"]).toMatchObject({
      name: "Maison Awa, annexe",
      public_id: expect.any(String) as string,
    });
    // Studio takes the shop's file up again: its pages close, and what it answered with them.
    await verify(kit, at.merchantId, "submitted");
    expect(await answers()).toEqual([]);
  });
});

describe("a pack merged or stopped since", () => {
  it("reads as the pack kept, with the answers given, asked again as one question", async () => {
    // Merged twice since: it reads as the last.
    const [duplicate, between, kept] = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await daily.shop([duplicate]);
    const mine = await inquiries.asked(debby, duplicate, at.zoneId);
    await inquiries.answered(at, mine["id"], 6_000);
    await daily.merged(duplicate, between);
    await daily.merged(between, kept);
    const read = await inquiries.read(debby, mine["id"]);
    expect(read).toMatchObject({ state: "open", variant: { id: kept }, answers: [{ amount_xof: 6_000 }] });
    expect(codeOf(await inquiries.ask(debby, duplicate, [at.zoneId]))).toEqual([409, "NOT_FOLLOWED"]);
    expect((await inquiries.asked(debby, kept, at.zoneId))["id"]).toBe(mine["id"]);
    // Studio counts it with the pack kept.
    expect((await daily.stopPreview(kept)).preview["affected"]).toMatchObject({ price_inquiries: 1 });
    for (const named of [duplicate, between, kept]) {
      const list = await inquiries.list(debby, `?variant_id=${named}`);
      expect(
        listOf(list, "items").map((one) => one["id"]),
        named,
      ).toEqual([mine["id"]]);
    }
  });

  it("says it's no longer followed, its answers holding for their time, and Studio counts what's open", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const mine = await inquiries.asked(debby, pack, at.zoneId);
    await inquiries.asked(ben, pack, at.zoneId);
    await inquiries.answered(at, mine["id"], 6_000);
    const { admin, preview } = await daily.stopPreview(pack);
    expect(preview["affected"]).toEqual({ registrations: 1, prices: 0, price_inquiries: 2, price_alerts: 0 });
    expect((await daily.applyStop(admin, preview["preview_id"] as string)).statusCode).toBe(201);
    expect(await inquiries.read(debby, mine["id"])).toMatchObject({
      state: "not_followed",
      answers: [{ amount_xof: 6_000 }],
    });
    // The state's first word, whatever its time.
    await later(24 * HOUR_MS);
    expect(await inquiries.read(debby, mine["id"])).toMatchObject({ state: "not_followed", answers: [] });
    await daily.follow(pack);
    expect(await inquiries.read(debby, mine["id"])).toMatchObject({ state: "expired" });
    expect((await daily.stopPreview(pack)).preview["affected"]).toMatchObject({ price_inquiries: 0 });
  });
});

describe("one time for what's read (T1, T2)", () => {
  it("reads again an answer given as the page is read, and says so once", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const mine = await inquiries.asked(debby, pack, at.zoneId);
    await inquiries.answered(at, mine["id"], 8_000);
    // The caller is signed in at the clock's first reading and judged at its second; the shop answers again just
    // after, a second later.
    const sample = kit.clock.sample.bind(kit.clock);
    let readings = 0;
    const watched: typeof sample = async (tx) => {
      const now = await sample(tx);
      readings += 1;
      if (readings === 2) {
        kit.clock.sample = sample;
        kit.clock.advance(1_000);
        await inquiries.answered(at, mine["id"], 7_500, 1);
        kit.clock.sample = watched;
      }
      return now;
    };
    kit.clock.sample = watched;
    let read: Json;
    try {
      read = await inquiries.read(debby, mine["id"]);
    } finally {
      kit.clock.sample = sample;
    }
    expect(read).toMatchObject({
      answered: true,
      answers: [{ version: 2, amount_xof: 7_500, answered_at: instant() }],
      server_time: instant(),
    });
    expect(readings).toBe(3);
  });

  /** Runs `ask` with `then` run just after the clock's `at`th reading in it, a second later. */
  const asTheClockIsRead = async <T>(at: number, then: () => Promise<unknown>, ask: () => Promise<T>): Promise<T> => {
    const sample = kit.clock.sample.bind(kit.clock);
    let readings = 0;
    const watched: typeof sample = async (tx) => {
      const now = await sample(tx);
      readings += 1;
      if (readings === at) {
        kit.clock.sample = sample;
        kit.clock.advance(1_000);
        await then();
        kit.clock.sample = watched;
      }
      return now;
    };
    kit.clock.sample = watched;
    try {
      return await ask();
    } finally {
      kit.clock.sample = sample;
    }
  };

  it("asks nothing where a price is confirmed again as it's asked", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    await daily.confirm(at, pack, 5_000);
    let confirmed = 0;
    for (const reading of [1, 2, 3, 4, 5]) {
      const answer = await asTheClockIsRead(
        reading,
        async () => {
          confirmed += 1;
          await daily.confirm(at, pack, 5_000);
        },
        () => inquiries.ask(debby, pack, [at.zoneId]),
      );
      expect(codeOf(answer), String(reading)).toEqual([409, "STATE_CONFLICT"]);
    }
    expect(confirmed).toBeGreaterThanOrEqual(3);
    expect(await inquiries.list(debby)).toMatchObject({ items: [] });
  });

  it("isn't Studio's to read or ask", async () => {
    const studio = await operator(kit, "admin");
    const pack = await daily.pack();
    const zone = await counter.area();
    for (const answer of [
      await inquiries.count(studio, pack, zone.id),
      await inquiries.ask(studio, pack, [zone.id]),
      await inquiries.mine(studio),
    ]) {
      expect(answer.statusCode).toBe(401);
    }
  });
});
