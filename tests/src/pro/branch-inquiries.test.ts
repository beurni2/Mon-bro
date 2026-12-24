// Demander le prix, for the shops asked (listBranchPriceInquiries, answerPriceInquiry, withdrawPriceAnswer and
// the dashboard's count; M04, M09; spec §6, §26; ai §8.2; A07; T1, T2, T7, T8, T10, T11, T20, T24, T46, T54, T64,
// T65, T72; FQ35, FQ48, FQ110; docs/plans/stage-3-inquiries.md section 7): one row for a pack however many ask;
// what a shop may see, and stops seeing at once; an answer to one buyer, given again and taken back; who may;
// what's kept; and the races on real connections. The buyer's side is ../requests/price-inquiries.test.ts.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Counter, idOf, made, type Seller } from "../counter/counter.ts";
import { call, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { randomId } from "../random.ts";
import { Inquiries } from "../requests/inquiries.ts";
import { DailyPrices, HOUR_MS } from "./daily-prices.ts";
import { staff } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const inquiries = new Inquiries(counter);

beforeAll(() => daily.setUp());
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const listOf = (answer: Json | undefined, field: string) => (answer?.[field] ?? []) as Json[];
const packsOf = (list: Json) => listOf(list, "items").map((row) => (row["variant"] as Json)["id"]);
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const dashboard = async (at: Seller): Promise<Json> =>
  (await call(kit, "GET", `/v1/branches/${at.branchId}/dashboard`, at.owner.access)).json<Json>();
/** The question asked of the shop's zone by a fresh buyer. */
const asked = async (pack: string, ...zones: readonly string[]) => {
  const buyer = await counter.shopper([]);
  return { buyer, question: await inquiries.asked(buyer, pack, ...zones) };
};
const row = async (at: Seller, pack: string) => listOf(await inquiries.rows(at, `?variant_id=${pack}`), "items")[0];
/** Everything the branch said of an answer, oldest first, and what was told of it. */
const history = (answerId: unknown) =>
  kit.sql<Record<string, unknown>[]>`
    SELECT version, state, amount_xof::int4 AS amount_xof, variant_id, person_id,
           (said_at = answered_at) AS when_given
    FROM app.price_answer_version WHERE answer_id = ${String(answerId)} ORDER BY version`;
const events = (answerId: unknown) =>
  kit.sql<{ event_type: string; aggregate_version: number; payload: Json }[]>`
    SELECT event_type, aggregate_version, payload FROM app.outbox_event
    WHERE aggregate_type = 'price_answer' AND aggregate_id = ${String(answerId)} ORDER BY aggregate_version`;

describe("the packs whose price is asked (listBranchPriceInquiries; M09)", () => {
  it("shows one row for a pack, each buyer by when they asked, and nothing of who or where (A07, T8)", async () => {
    const pack = await daily.pack();
    const [zone, other] = [await counter.area(), await counter.area()];
    const at = await daily.shop([pack], zone.id);
    await daily.shop([pack], other.id);
    expect(await inquiries.rows(at)).toEqual({
      branch: expect.objectContaining({ id: at.branchId }) as unknown,
      items: [],
      server_time: instant(),
    });
    const first = await asked(pack, zone.id, other.id);
    kit.clock.advance(1_000);
    const second = await asked(pack, zone.id);
    const list = await inquiries.rows(at);
    expect(listOf(list, "items")).toEqual([
      {
        variant: first.question["variant"],
        waiting: 2,
        askers: [
          { inquiry_id: first.question["id"], asked_at: instant(-1_000), expires_at: instant(24 * HOUR_MS - 1_000) },
          { inquiry_id: second.question["id"], asked_at: instant(), expires_at: instant(24 * HOUR_MS) },
        ],
        asker_count: 2,
        price: {
          variant: first.question["variant"],
          version: 0,
          current: false,
          not_current_reason: "never_priced",
        },
      },
    ]);
    const body = JSON.stringify(list);
    for (const told of [first.buyer.id, second.buyer.id, other.id, other.name]) expect(body).not.toContain(told);
    expect(await dashboard(at)).toMatchObject({ price_inquiries: 1 });
  });

  it("puts the packs with a buyer waiting first, then the first asked, page by page", async () => {
    const packs = [await daily.pack(), await daily.pack(), await daily.pack()];
    const at = await daily.shop(packs);
    const questions: Json[] = [];
    for (const pack of packs) {
      questions.push((await asked(pack, at.zoneId)).question);
      kit.clock.advance(1_000);
    }
    const [a, b, c] = packs as [string, string, string];
    expect(packsOf(await inquiries.rows(at))).toEqual([a, b, c]);
    await inquiries.answered(at, questions[0]?.["id"], 5_000);
    expect(packsOf(await inquiries.rows(at))).toEqual([b, c, a]);
    expect(await dashboard(at)).toMatchObject({ price_inquiries: 2 });
    // One more buyer for the first: someone waits again, since the last to ask.
    const late = await asked(a, at.zoneId);
    const whole = await inquiries.rows(at);
    expect(packsOf(whole)).toEqual([b, c, a]);
    expect(listOf(whole, "items")[2]).toMatchObject({
      waiting: 1,
      asker_count: 2,
      // The one waiting first, then the one answered.
      askers: [{ inquiry_id: late.question["id"] }, { inquiry_id: questions[0]?.["id"], answer: { state: "held" } }],
    });
    const seen: unknown[] = [];
    let cursor: string | undefined;
    do {
      const page = await inquiries.rows(at, `?limit=1${cursor === undefined ? "" : `&cursor=${cursor}`}`);
      seen.push(...packsOf(page));
      cursor = page["next_cursor"] as string | undefined;
    } while (cursor !== undefined && seen.length < 10);
    expect(seen).toEqual([b, c, a]);
    for (const bad of ["x", "2:1:var_1", "0:1", `0:${"9".repeat(40)}:var_1`]) {
      expect(codeOf(await inquiries.toBranch(at.owner, at.branchId, `?cursor=${bad}`)), bad).toEqual([
        422,
        "INVALID_REQUEST",
        "cursor",
      ]);
    }
  });

  it("names the first fifty, and counts them all", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { buyer, question } = await asked(pack, at.zoneId);
    // Fifty more questions, written as the command writes them.
    await kit.sql.begin(async (tx) => {
      const rows = Array.from({ length: 50 }, (_, n) => ({
        id: `piq_many_${String(n).padStart(2, "0")}_${pack}`.slice(0, 60),
        user_id: buyer.id,
        variant_id: pack,
        asked_at: instant(n + 1),
        expires_at: instant(24 * HOUR_MS + n + 1),
      }));
      await tx`ALTER TABLE app.price_inquiry DISABLE TRIGGER price_inquiry_asked_once`;
      await tx`INSERT INTO app.price_inquiry ${tx(rows)}`;
      await tx`ALTER TABLE app.price_inquiry ENABLE TRIGGER price_inquiry_asked_once`;
      await tx`
        INSERT INTO app.price_inquiry_zone ${tx(
          rows.map((one) => ({
            inquiry_id: one.id,
            zone_id: at.zoneId,
            added_at: one.asked_at,
            expires_at: one.expires_at,
          })),
        )}`;
    });
    kit.clock.advance(1_000);
    const shown = await row(at, pack);
    expect(shown).toMatchObject({ waiting: 51, asker_count: 51 });
    expect(listOf(shown, "askers")).toHaveLength(50);
    expect(listOf(shown, "askers")[0]).toMatchObject({ inquiry_id: question["id"] });
  });

  it("stops showing it at once when the shop may no longer answer, or the question ends (T1, T65)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { buyer, question } = await asked(pack, at.zoneId);
    const shown = async () => {
      const seen = (await row(at, pack)) !== undefined;
      const counted = (await dashboard(at))["price_inquiries"];
      expect(counted).toBe(seen ? 1 : 0);
      // What isn't shown can't be answered either, and reads as one that isn't there (T7).
      if (!seen) {
        expect(codeOf(await inquiries.answer(at.owner, at.branchId, question["id"], 5_000))).toEqual([
          404,
          "NOT_FOUND",
        ]);
      }
      return seen;
    };
    expect(await shown()).toBe(true);
    await daily.change(at, pack, "pause");
    expect(await shown()).toBe(false);
    await daily.change(at, pack, "resume");
    expect(await shown()).toBe(true);
    await daily.change(at, pack, "set_availability", { availability: "unavailable" });
    expect(await shown()).toBe(false);
    await daily.change(at, pack, "set_availability", { availability: "available" });
    await counter.switched("daily_prices", "branch", at.branchId, false);
    expect(await shown()).toBe(false);
    await counter.switched("daily_prices", "branch", at.branchId, true);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${at.zoneId}`;
    expect(await shown()).toBe(false);
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${at.zoneId}`;
    await daily.stop(pack);
    expect(await shown()).toBe(false);
    await daily.follow(pack);
    expect(await shown()).toBe(true);
    // To its last instant: signing Studio in moved the clock.
    kit.clock.advance(Date.parse(String(question["expires_at"])) - Date.parse(instant()) - 1);
    at.owner = await counter.again(at.owner);
    expect(await row(at, pack)).toMatchObject({ waiting: 1 });
    kit.clock.advance(1);
    expect(await row(at, pack)).toBeUndefined();
    expect((await inquiries.read(await counter.again(buyer), question["id"]))["state"]).toBe("expired");
  });

  it("asks shops that registered the pack new, never those selling it used alone (FQ108)", async () => {
    const pack = await daily.pack({ conditions: ["new", "used"] });
    const at = await daily.shop([pack]);
    const used = await daily.shop([], at.zoneId);
    await daily.register(used, [pack], "used");
    const { question } = await asked(pack, at.zoneId);
    expect(await row(at, pack)).toMatchObject({ waiting: 1 });
    expect(await row(used, pack)).toBeUndefined();
    expect(codeOf(await inquiries.answer(used.owner, used.branchId, question["id"], 5_000))).toEqual([
      404,
      "NOT_FOUND",
    ]);
  });

  it("keeps the row of a question that ended while its answer holds, to be taken back", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const silent = await daily.shop([pack], at.zoneId);
    const { buyer, question } = await asked(pack, at.zoneId);
    kit.clock.advance(20 * HOUR_MS);
    at.owner = await counter.again(at.owner);
    const given = await inquiries.answered(at, question["id"], 5_000);
    kit.clock.advance(4 * HOUR_MS);
    at.owner = await counter.again(at.owner);
    const debby = await counter.again(buyer);
    expect(await inquiries.read(debby, question["id"])).toMatchObject({ state: "expired", answers: [{}] });
    expect(await row(at, pack)).toMatchObject({ waiting: 0, askers: [{ inquiry_id: question["id"], answer: given }] });
    expect((await dashboard(at))["price_inquiries"]).toBe(0);
    // Another shop there, which never answered, isn't told that one did (T10).
    silent.owner = await counter.again(silent.owner);
    expect(await row(silent, pack)).toBeUndefined();
    // Read and taken back, not given again: nobody asks any more.
    expect(codeOf(await inquiries.answer(at.owner, at.branchId, question["id"], 4_000, 1))).toEqual([
      409,
      "STATE_CONFLICT",
    ]);
    await inquiries.withdrawn(at, given);
    expect(await row(at, pack)).toBeUndefined();
    expect((await inquiries.read(debby, question["id"]))["answers"]).toEqual([]);
  });

  it("drops the row of a question that ended with its answer's last instant (T2)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { question } = await asked(pack, at.zoneId);
    kit.clock.advance(HOUR_MS);
    at.owner = await counter.again(at.owner);
    await inquiries.answered(at, question["id"], 5_000);
    kit.clock.advance(24 * HOUR_MS - 1);
    at.owner = await counter.again(at.owner);
    expect(await row(at, pack)).toBeDefined();
    kit.clock.advance(1);
    expect(await row(at, pack)).toBeUndefined();
  });

  it("reads again an answer a colleague gave as the list was read (T1)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { question } = await asked(pack, at.zoneId);
    const given = await inquiries.answered(at, question["id"], 5_000);
    const sample = kit.clock.sample.bind(kit.clock);
    let readings = 0;
    const watched: typeof sample = async (tx) => {
      const now = await sample(tx);
      readings += 1;
      if (readings === 2) {
        kit.clock.sample = sample;
        kit.clock.advance(1_000);
        await inquiries.answered(at, question["id"], 4_500, 1);
        kit.clock.sample = watched;
      }
      return now;
    };
    kit.clock.sample = watched;
    let list: Json;
    try {
      list = await inquiries.rows(at, `?variant_id=${pack}`);
    } finally {
      kit.clock.sample = sample;
    }
    expect(readings).toBe(3);
    expect(list).toMatchObject({
      items: [{ askers: [{ answer: { id: given["id"], version: 2, amount_xof: 4_500, answered_at: instant() } }] }],
      server_time: instant(),
    });
  });

  it("shows a pack merged since under the one kept, both its questions together", async () => {
    const [duplicate, kept] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([duplicate, kept]);
    const [one, two] = [await asked(duplicate, at.zoneId), await asked(kept, at.zoneId)];
    expect(packsOf(await inquiries.rows(at))).toHaveLength(2);
    await daily.merged(duplicate, kept);
    const list = await inquiries.rows(at);
    expect(packsOf(list)).toEqual([kept]);
    expect(new Set(listOf(listOf(list, "items")[0], "askers").map((asker) => asker["inquiry_id"]))).toEqual(
      new Set([one.question["id"], two.question["id"]]),
    );
    expect(await row(at, duplicate)).toMatchObject({ asker_count: 2 });
    // Answered now, it's an answer for the pack kept (T64, T72).
    const given = await inquiries.answered(at, one.question["id"], 4_000);
    expect((await history(given["id"])).map((said) => said["variant_id"])).toEqual([kept]);
  });
});

describe("answering one buyer (answerPriceInquiry; M09)", () => {
  it("holds 24 hours from the server's time, published nowhere, and is given again at a new version", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { buyer, question } = await asked(pack, at.zoneId);
    const answer = await inquiries.answer(at.owner, at.branchId, question["id"], 14_000);
    const given = made(answer)["answer"] as Json;
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    expect(answer.json<Json>()).toEqual({
      answer: {
        id: given["id"],
        version: 1,
        state: "held",
        amount_xof: 14_000,
        answered_at: instant(),
        expires_at: instant(24 * HOUR_MS),
      },
      server_time: instant(),
    });
    // Its own price line says nothing of it: publishing is another command (A07, T11).
    expect(await row(at, pack)).toMatchObject({
      waiting: 0,
      askers: [{ answer: given }],
      price: { version: 0, not_current_reason: "never_priced" },
    });
    expect(await kit.sql`SELECT 1 FROM app.retail_quote WHERE branch_id = ${at.branchId}`).toHaveLength(0);
    kit.clock.advance(1_000);
    const again = await inquiries.answered(at, question["id"], 13_500, 1);
    expect(again).toMatchObject({ id: given["id"], version: 2, amount_xof: 13_500, answered_at: instant() });
    expect((await inquiries.read(buyer, question["id"]))["answers"]).toMatchObject([
      { version: 2, amount_xof: 13_500 },
    ]);
    const said = { variant_id: pack, person_id: at.owner.id, when_given: true };
    expect(await history(given["id"])).toEqual([
      { version: 1, state: "held", amount_xof: 14_000, ...said },
      { version: 2, state: "held", amount_xof: 13_500, ...said },
    ]);
    // Ids alone, never the amount or the buyer (T46, T55).
    const payload = { answer_id: given["id"], inquiry_id: question["id"], branch_id: at.branchId };
    expect(await events(given["id"])).toEqual([
      { event_type: "price_answer.given", aggregate_version: 1, payload },
      { event_type: "price_answer.given", aggregate_version: 2, payload },
    ]);
  });

  it("answers at the question's last instant, and not after it (T1)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const [early, late] = [await asked(pack, at.zoneId), await asked(pack, at.zoneId)];
    kit.clock.advance(24 * HOUR_MS - 1);
    at.owner = await counter.again(at.owner);
    const given = await inquiries.answered(at, early.question["id"], 5_000);
    kit.clock.advance(1);
    expect(codeOf(await inquiries.answer(at.owner, at.branchId, late.question["id"], 5_000))).toEqual([
      409,
      "STATE_CONFLICT",
    ]);
    expect(codeOf(await inquiries.answer(at.owner, at.branchId, early.question["id"], 4_000, 1))).toEqual([
      409,
      "STATE_CONFLICT",
    ]);
    // The answer outlives its question, and may still be taken back.
    const buyer = await counter.again(early.buyer);
    expect(await inquiries.read(buyer, early.question["id"])).toMatchObject({ state: "expired", answers: [{}] });
    await inquiries.withdrawn(at, given);
    expect(await inquiries.read(buyer, early.question["id"])).toMatchObject({ answers: [] });
  });

  it("is for staff who confirm prices there, and nobody else (T7, T20; FQ35)", async () => {
    const pack = await daily.pack();
    const zone = await counter.area();
    const [at, rival] = [await daily.shop([pack], zone.id), await daily.shop([pack], zone.id)];
    const stranger = await daily.shop([pack]);
    const { buyer, question } = await asked(pack, zone.id);
    const given = await inquiries.answered(at, question["id"], 5_000);
    const id = question["id"];
    // A shop in another zone was never asked: it's a question that isn't there (T65).
    const missing = await inquiries.answer(stranger.owner, stranger.branchId, randomId("piq"), 5_000);
    const unasked = await inquiries.answer(stranger.owner, stranger.branchId, id, 5_000);
    expect(codeOf(unasked)).toEqual([404, "NOT_FOUND"]);
    expect(Object.keys(unasked.json<Json>())).toEqual(Object.keys(missing.json<Json>()));
    const cashier = await staff(kit, at.merchantId, at.branchId, "cashier");
    const clerk = await staff(kit, at.merchantId, at.branchId, "sales_clerk");
    for (const [who, code] of [
      [cashier, [403, "FORBIDDEN"]],
      [rival.owner, [404, "NOT_FOUND"]],
      [buyer, [404, "NOT_FOUND"]],
    ] as const) {
      expect(codeOf(await inquiries.toBranch(who, at.branchId))).toEqual(code);
      expect(codeOf(await inquiries.answer(who, at.branchId, id, 1, 1))).toEqual(code);
      expect(codeOf(await inquiries.withdraw(who, at.branchId, given["id"], 1))).toEqual(code);
      expect(codeOf(await inquiries.withdraw(who, at.branchId, given["id"], 1, null))).toEqual(code);
    }
    expect((await inquiries.toBranch(undefined, at.branchId)).statusCode).toBe(401);
    // The rival can't reach the answer by its id from its own branch, nor see that the other shop gave one.
    expect(codeOf(await inquiries.withdraw(rival.owner, rival.branchId, given["id"], 1))).toEqual([404, "NOT_FOUND"]);
    const theirs = JSON.stringify(await inquiries.rows(rival));
    expect(theirs).not.toContain(String(given["id"]));
    expect(theirs).not.toContain(at.branchId);
    // A clerk answers as the owner does, over the owner's answer.
    expect((await inquiries.answer(clerk, at.branchId, id, 4_800, 1)).statusCode).toBe(201);
    expect((await history(given["id"])).map((said) => said["person_id"])).toEqual([at.owner.id, clerk.id]);
  });

  it("answers one tap twice the same, and a stale version VERSION_CONFLICT (T54)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { question } = await asked(pack, at.zoneId);
    // None given yet: there's no current version to say.
    const early = await inquiries.answer(at.owner, at.branchId, question["id"], 5_000, 1);
    expect(codeOf(early)).toEqual([409, "VERSION_CONFLICT"]);
    expect(early.json<Json>()).not.toHaveProperty("current_version");
    const key = randomUUID();
    const first = await inquiries.answer(at.owner, at.branchId, question["id"], 5_000, 0, key);
    expect((await inquiries.answer(at.owner, at.branchId, question["id"], 5_000, 0, key)).body).toBe(first.body);
    expect(codeOf(await inquiries.answer(at.owner, at.branchId, question["id"], 5_500, 0, key))).toEqual([
      409,
      "IDEMPOTENCY_MISMATCH",
    ]);
    for (const version of [0, 2]) {
      const stale = await inquiries.answer(at.owner, at.branchId, question["id"], 5_500, version);
      expect(codeOf(stale), String(version)).toEqual([409, "VERSION_CONFLICT"]);
      expect(stale.json<Json>()["current_version"]).toBe(1);
    }
    expect(codeOf(await inquiries.answer(at.owner, at.branchId, question["id"], 5_500, 1, null))).toEqual([
      422,
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    expect((await inquiries.answer(at.owner, at.branchId, question["id"], 0, 1)).statusCode).toBe(422);
    // On a question that isn't its own to see, a key used already says nothing: as one that isn't there (T7).
    const elsewhere = await asked(pack, (await daily.shop([pack])).zoneId);
    for (const id of [elsewhere.question["id"], randomId("piq")]) {
      expect(codeOf(await inquiries.answer(at.owner, at.branchId, id, 5_000, 0, key))).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await inquiries.answer(at.owner, at.branchId, id, 5_000, 0, null))).toEqual([404, "NOT_FOUND"]);
    }
    // Its own answer repeats, though the shop paused the product since.
    await daily.change(at, pack, "pause");
    expect((await inquiries.answer(at.owner, at.branchId, question["id"], 5_000, 0, key)).body).toBe(first.body);
    expect(await history(idOf(made(first)["answer"] as Json))).toHaveLength(1);
  });
});

describe("taking it back (withdrawPriceAnswer)", () => {
  it("leaves the buyer nothing to read, keeps what was said, and lets the shop answer again", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { buyer, question } = await asked(pack, at.zoneId);
    const given = await inquiries.answered(at, question["id"], 5_000);
    kit.clock.advance(1_000);
    expect(codeOf(await inquiries.withdraw(at.owner, at.branchId, given["id"], null))).toEqual([
      422,
      "INVALID_REQUEST",
      "If-Match",
    ]);
    expect(codeOf(await inquiries.withdraw(at.owner, at.branchId, given["id"], 2))).toEqual([409, "VERSION_CONFLICT"]);
    // The shop paused the product: its buyer no longer reads the answer, and it can still take it back.
    await daily.change(at, pack, "pause");
    expect(await inquiries.read(buyer, question["id"])).toMatchObject({ answered: true, answers: [] });
    const key = randomUUID();
    const taken = await inquiries.withdraw(at.owner, at.branchId, given["id"], 1, key);
    const back = made(taken)["answer"] as Json;
    expect(back).toEqual({ ...given, version: 2, state: "withdrawn" });
    // One tap twice is one withdrawal (T54). Its key, or none, on an answer that isn't the shop's says nothing (T7).
    expect((await inquiries.withdraw(at.owner, at.branchId, given["id"], 1, key)).body).toBe(taken.body);
    const rival = await daily.shop([pack]);
    const theirs = await inquiries.answered(rival, (await asked(pack, rival.zoneId)).question["id"], 7_000);
    for (const id of [theirs["id"], randomId("pra")]) {
      for (const used of [key, null]) {
        expect(codeOf(await inquiries.withdraw(at.owner, at.branchId, id, 1, used))).toEqual([404, "NOT_FOUND"]);
      }
    }
    expect(await inquiries.read(buyer, question["id"])).toMatchObject({ answered: false, answers: [] });
    expect(codeOf(await inquiries.withdraw(at.owner, at.branchId, given["id"], 2))).toEqual([409, "STATE_CONFLICT"]);
    await daily.change(at, pack, "resume");
    // It waits again, its answer said taken back.
    expect(await row(at, pack)).toMatchObject({ waiting: 1, askers: [{ answer: back }] });
    expect(await inquiries.answered(at, question["id"], 4_900, 2)).toMatchObject({ id: given["id"], version: 3 });
    expect(await history(given["id"])).toMatchObject([
      { version: 1, state: "held", when_given: true },
      { version: 2, state: "withdrawn", amount_xof: 5_000, when_given: false },
      { version: 3, state: "held", amount_xof: 4_900, when_given: true },
    ]);
    expect((await events(given["id"])).map((event) => event.event_type)).toEqual([
      "price_answer.given",
      "price_answer.withdrawn",
      "price_answer.given",
    ]);
    // Ids alone (T13).
    for (const event of await events(given["id"])) {
      expect(event.payload).toEqual({ answer_id: given["id"], inquiry_id: question["id"], branch_id: at.branchId });
    }
  });

  it("refuses one whose 24 hours have passed (T2)", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { question } = await asked(pack, at.zoneId);
    const given = await inquiries.answered(at, question["id"], 5_000);
    kit.clock.advance(24 * HOUR_MS);
    at.owner = await counter.again(at.owner);
    expect(codeOf(await inquiries.withdraw(at.owner, at.branchId, given["id"], 1))).toEqual([409, "STATE_CONFLICT"]);
    expect(codeOf(await inquiries.withdraw(at.owner, at.branchId, randomId("pra"), 1))).toEqual([404, "NOT_FOUND"]);
  });
});

describe("two at once, on real connections (T24, T54)", () => {
  it("keeps one first answer when two colleagues give it, the second told to read again", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const clerk = await staff(kit, at.merchantId, at.branchId, "sales_clerk");
    const { question } = await asked(pack, at.zoneId);
    const [first, second] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${at.branchId} FOR UPDATE`,
      () => inquiries.answer(at.owner, at.branchId, question["id"], 5_000),
      () => inquiries.answer(clerk, at.branchId, question["id"], 5_500),
    );
    const given = made(first)["answer"] as Json;
    expect(codeOf(second)).toEqual([409, "VERSION_CONFLICT"]);
    expect(second.json<Json>()["current_version"]).toBe(1);
    expect(await history(given["id"])).toMatchObject([{ amount_xof: 5_000 }]);
  });

  it("puts a second answer and a withdrawal in a line, each finding what the other left", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { question } = await asked(pack, at.zoneId);
    const given = await inquiries.answered(at, question["id"], 5_000);
    const lock = (tx: Parameters<Parameters<typeof counter.inTurn>[0]>[0]) =>
      tx`SELECT 1 FROM app.price_answer WHERE id = ${idOf(given)} FOR UPDATE`;
    const [back, late] = await counter.inTurn(
      lock,
      () => inquiries.withdraw(at.owner, at.branchId, given["id"], 1),
      () => inquiries.answer(at.owner, at.branchId, question["id"], 4_000, 1),
    );
    expect(made(back)["answer"]).toMatchObject({ version: 2, state: "withdrawn" });
    expect(codeOf(late)).toEqual([409, "VERSION_CONFLICT"]);
    const [again, stale] = await counter.inTurn(
      lock,
      () => inquiries.answer(at.owner, at.branchId, question["id"], 4_000, 2),
      () => inquiries.withdraw(at.owner, at.branchId, given["id"], 2),
    );
    expect(made(again)["answer"]).toMatchObject({ version: 3, state: "held" });
    expect(codeOf(stale)).toEqual([409, "VERSION_CONFLICT"]);
  });

  it("refuses an answer a pause overtook, and gives one on the pack kept by a merge it waited for", async () => {
    const pack = await daily.pack();
    const at = await daily.shop([pack]);
    const { question } = await asked(pack, at.zoneId);
    const [paused, refused] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${at.branchId} FOR UPDATE`,
      () => daily.change(at, pack, "pause"),
      () => inquiries.answer(at.owner, at.branchId, question["id"], 5_000),
    );
    expect(paused.statusCode).toBeLessThan(300);
    expect(codeOf(refused)).toEqual([404, "NOT_FOUND"]);

    const [duplicate, kept] = [await daily.pack(), await daily.pack()];
    const shop = await daily.shop([duplicate, kept]);
    const about = await asked(duplicate, shop.zoneId);
    const [, answer] = await counter.inTurn(
      // The merge takes the two variants, then waits for the shop's registrations: the answer waits for the merge.
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${shop.branchId} FOR UPDATE`,
      () => daily.merged(duplicate, kept),
      () => inquiries.answer(shop.owner, shop.branchId, about.question["id"], 5_000),
    );
    const given = made(answer)["answer"] as Json;
    expect((await history(given["id"])).map((said) => said["variant_id"])).toEqual([kept]);
  });
});
