// Reserving at a price of the day or a private answer (createReservation, previewReservation; B10, B22; spec §9,
// §14, §28; ADR-072; A01, A05, A08; T1, T2, T7, T11, T18, T22, T24, T27, T54, T64, T65, T72; FQ46, FQ108, FQ111,
// FQ115, FQ117; docs/plans/stage-3-reserve-price.md section 5): what's kept; each refusal in the contract's order; the
// price's and the answer's own ends; every path a reservation takes after, for both; and the races on real
// connections. Reserving at an offer is ./reservations.test.ts, and each path's own rules its own file's.
import { randomUUID } from "node:crypto";
import { fakeEmbedding, lapseReservation, type ClaimedJob } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "../catalog/published.ts";
import { buyer, call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { approvedImage, plantedWithUnits } from "../pro/campaign-rows.ts";
import { DailyPrices, DAY_MS, HOUR_MS } from "../pro/daily-prices.ts";
import { patchBranch } from "../pro/shops.ts";
import { randomId } from "../random.ts";
import { Inquiries } from "../requests/inquiries.ts";
import { Counter, idOf, items, keyed, made, refusalOf, type Person, type Seller, type Who } from "./counter.ts";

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

const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
const AMOUNT = 14_500;
type Kind = "daily_price" | "price_answer";
const KINDS: readonly Kind[] = ["daily_price", "price_answer"];
type Shop = Seller & { readonly zoneId: string };

/** A price someone reads: of the day, or the shop's answer to `who`. */
interface Quote {
  readonly kind: Kind;
  readonly pack: string;
  readonly at: Shop;
  readonly who: Person;
  readonly source: Json;
}

const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const read = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 200) throw new Error(`price-reservations: the read answered ${answer.body}`);
  return answer.json<Json>();
};
const without = (value: Readonly<Json>, field: string): Json =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== field));
const micros = (instant: unknown) => BigInt(Date.parse(String(instant))) * 1000n;

const received = async (at: Seller, pack: string, quantity: number) =>
  made(await counter.recorded(at, { variant_id: pack, reason: "received", quantity }));

/** The pack's prices as anyone reads them (compareDailyPrices), or as `who` does. */
const compare = async (pack: string, zoneId: string, who?: Who): Promise<Json> =>
  read(await call(kit, "GET", `/v1/daily-prices/${pack}?zone_id=${zoneId}`, who?.access));

/** What reserving at the shop's price of the day, as read now, names. */
async function priceSource(pack: string, zoneId: string, at = 0): Promise<Json> {
  const row = ((await compare(pack, zoneId))["prices"] as Json[])[at];
  return { type: "daily_price", price_id: row?.["id"], price_version: row?.["version"] };
}
const answerSource = (answer: Json): Json => ({
  type: "price_answer",
  answer_id: idOf(answer),
  answer_version: answer["version"],
});

/** A followed pack a shop registered and counts `stock` units of (none counted at 0), with nothing said of it. */
async function shelf(stock: number) {
  const pack = await daily.pack();
  const at = await daily.shop([pack]);
  if (stock > 0) await received(at, pack, stock);
  return { pack, at };
}

/** `who`'s price at the shop: its price of the day confirmed, or its answer to their question. */
async function quoteAt(kind: Kind, pack: string, at: Shop, who: Person, amount = AMOUNT): Promise<Quote> {
  if (kind === "daily_price") {
    await daily.confirm(at, pack, amount);
    return { kind, pack, at, who, source: await priceSource(pack, at.zoneId) };
  }
  const asked = await inquiries.asked(who, pack, at.zoneId);
  return { kind, pack, at, who, source: answerSource(await inquiries.answered(at, idOf(asked), amount)) };
}

/** A shop's price for a fresh buyer of its zone, `stock` units on its shelf. */
async function quote(kind: Kind, stock = 3): Promise<Quote> {
  const { pack, at } = await shelf(stock);
  return quoteAt(kind, pack, at, await counter.shopper([at.zoneId]));
}

const body = (one: Quote, overrides: Json = {}, amount = AMOUNT): Json => {
  const quantity = (overrides["quantity"] as number | undefined) ?? 1;
  return {
    source: one.source,
    variant_id: one.pack,
    quantity,
    accepted_total_xof: amount * quantity,
    ...overrides,
  };
};
const reserve = (who: Who, sent: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/reservations", who?.access, { payload: sent, headers: keyed(key) });
const preview = (who: Who, sent: Json) => call(kit, "POST", "/v1/reservation-previews", who?.access, { payload: sent });
const cancel = (who: Who, reservation: Json, version = reservation["version"] as number) =>
  call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, who?.access, {
    payload: {},
    headers: { ...keyed(randomUUID()), "if-match": `"${String(version)}"` },
  });
/** The same price, its shop's owner signed in again once the clock moved past a session. */
const ownerAgain = async (one: Quote): Promise<Quote> => ({
  ...one,
  at: { ...one.at, owner: await counter.again(one.at.owner) },
});
const reservationOf = async (who: Who, reservation: Json) =>
  read(await call(kit, "GET", `/v1/reservations/${idOf(reservation)}`, who?.access));
const purchaseOf = async (who: Who, reservation: Json) =>
  read(await call(kit, "GET", `/v1/purchases/${String(reservation["purchase_id"])}`, who?.access));
const redeem = (one: Pick<Quote, "at">, reservation: Json, code: string, amount = AMOUNT) =>
  call(kit, "POST", `/v1/purchases/${String(reservation["purchase_id"])}/redeem`, one.at.owner.access, {
    payload: { branch_id: one.at.branchId, code, expected_balance_xof: amount, counter_receipt_reference: "Reçu 0007" },
    headers: keyed(randomUUID()),
  });

/** The shop's line of the pack: what the ledger holds (T22). Undefined when it doesn't count it. */
async function lineOf(one: Pick<Quote, "at" | "pack">): Promise<Json | undefined> {
  const [line] = await kit.sql<Json[]>`
    SELECT on_hand, free, reserved, uncovered FROM app.branch_stock
    WHERE branch_id = ${one.at.branchId} AND variant_id = ${one.pack} AND condition = 'new'`;
  return line;
}
async function reasons(one: Pick<Quote, "at" | "pack">): Promise<string[]> {
  const rows = await kit.sql<{ reason: string }[]>`
    SELECT reason FROM app.stock_move WHERE branch_id = ${one.at.branchId} AND variant_id = ${one.pack}
    ORDER BY version_after`;
  return rows.map((row) => row.reason);
}
/** What was said of an aggregate, in order: ids alone (T46). */
const events = (aggregateId: string) =>
  kit.sql<Json[]>`SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${aggregateId}
                  ORDER BY aggregate_version, event_type`;
const reservations = async (one: Quote): Promise<number> => {
  const [row] = await kit.sql<{ n: number }[]>`
    SELECT pg_catalog.count(*)::int4 AS n FROM app.reservation
    WHERE branch_id = ${one.at.branchId} AND variant_id = ${one.pack}`;
  return row?.n ?? 0;
};

/** The reservation's `reservation.lapse` job, claimed as the worker would, then handled. */
async function lapseNow(reservation: Json): Promise<string> {
  const [row] = await kit.sql<{ id: string; claims: number; attempts: number }[]>`
    UPDATE app.job SET state = 'running', claims = claims + 1, attempts = attempts + 1,
                       lease_until = '9999-12-31T00:00:00Z', updated_at = updated_at
    WHERE kind = 'reservation.lapse' AND subject_id = ${idOf(reservation)} AND state IN ('queued', 'running')
    RETURNING id, claims, attempts`;
  if (row === undefined) throw new Error("price-reservations: no open lapse job");
  const job: ClaimedJob = {
    id: row.id,
    kind: "reservation.lapse",
    subjectId: idOf(reservation),
    claim: row.claims,
    attempt: row.attempts,
    crashes: 0,
  };
  return lapseReservation({ sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() }, job);
}

/** The shop's price said again, at another amount: the next version. */
async function saidAgain(one: Quote, amount: number): Promise<void> {
  if (one.kind === "daily_price") {
    await daily.confirm(one.at, one.pack, amount);
    return;
  }
  const [answer] = await kit.sql<{ inquiry_id: string; version: number }[]>`
    SELECT inquiry_id, version FROM app.price_answer WHERE id = ${String(one.source["answer_id"])}`;
  await inquiries.answered(one.at, answer?.inquiry_id, amount, answer?.version);
}
/** Holds the price's or the answer's own row, whole: what a reservation at it waits for (ADR-071). */
const rowOf = (tx: TransactionSql, one: Quote) =>
  one.kind === "daily_price"
    ? tx`SELECT 1 FROM app.retail_quote WHERE id = ${String(one.source["price_id"])} FOR UPDATE`
    : tx`SELECT 1 FROM app.price_answer WHERE id = ${String(one.source["answer_id"])} FOR UPDATE`;
/** What reserving at a private offer sends. */
const offerBody = (offer: Json): Json => ({
  source: { type: "offer", offer_id: idOf(offer), offer_version: offer["version"] },
  branch_id: (offer["branch"] as Json)["id"],
  variant_id: ((offer["product"] as Json)["variant"] as Json)["id"],
  quantity: offer["quantity"],
  accepted_total_xof: offer["total_xof"],
});

/** Everything that ends what a shop's price can start (FQ46, T65). */
const STOPS: Record<string, (one: Quote) => Promise<unknown>> = {
  "taken down": (one) => takenDown(one),
  paused: (one) => daily.change(one.at, one.pack, "pause"),
  unavailable: (one) => daily.change(one.at, one.pack, "set_availability", { availability: "unavailable" }),
  suspended: async (one) => {
    for (const key of FEATURES) await counter.switched(key, "branch", one.at.branchId, false);
  },
  "the switch off": (one) => counter.switched("daily_prices", "branch", one.at.branchId, false),
  "the pack stopped": (one) => daily.stop(one.pack),
};
/** The shop takes its price down. */
async function takenDown(one: Quote): Promise<void> {
  if (one.kind === "daily_price") {
    const version = (await daily.line(one.at, one.pack))?.["version"] as number;
    await daily.say(one.at, { variant_id: one.pack, expected_version: version });
    return;
  }
  await inquiries.withdrawn(one.at, { id: one.source["answer_id"], version: one.source["answer_version"] });
}

describe.each(KINDS)("reserving at a %s (createReservation; B22; ADR-072)", (kind) => {
  it("keeps the price read, for the units asked: new, no fee, its deadline, no request, ids alone in its event (T22, T72)", async () => {
    const one = await quote(kind, 3);
    const sent = body(one, { quantity: 2 });
    const reviewed = await preview(one.who, sent);
    expect(reviewed.statusCode, reviewed.body).toBe(200);
    expect(await reservations(one)).toBe(0);
    const key = randomUUID();
    const answer = await reserve(one.who, sent, key);
    const value = made(answer);
    expect(value).toMatchObject({
      source: kind,
      state: "reserved",
      branch: { id: one.at.branchId, zone: { id: one.at.zoneId } },
      product: { variant: { id: one.pack }, condition: "new", alternative: false },
      quantity: 2,
      unit_price_xof: AMOUNT,
      fees: [],
      total_xof: 2 * AMOUNT,
      amount_due_xof: 2 * AMOUNT,
      version: 1,
      on_hold: false,
      stock_exception: false,
    });
    for (const absent of ["intent_id", "offer_id", "offer_version", "thread_id"])
      expect(value).not.toHaveProperty(absent);
    expect(value).toMatchObject(without(read(reviewed), "server_time"));
    // No opening hours: exactly 24 hours (FQ47), its own end and not the price's.
    expect(micros(value["deadline"]) - micros(value["created_at"])).toBe(BigInt(DAY_MS) * 1000n);
    expect(await lineOf(one)).toEqual({ on_hand: 3, free: 1, reserved: 2, uncovered: 0 });
    expect(await reasons(one)).toEqual(["received", "reserve"]);
    expect(await events(idOf(value))).toEqual([
      { event_type: "reservation.created", payload: { reservation_id: idOf(value), branch_id: one.at.branchId } },
    ]);
    // What it was made at is kept with it, at the version read (T27).
    const [kept] = await kit.sql<Json[]>`
      SELECT price_id, price_version, answer_id, answer_version FROM app.reservation WHERE id = ${idOf(value)}`;
    const none = { price_id: null, price_version: null, answer_id: null, answer_version: null };
    expect(kept).toEqual({ ...none, ...without(one.source, "type") });
    // The same key answers the same, and reserves nothing more (T54).
    expect(refusalOf(await reserve(one.who, sent, key))).toBe(refusalOf(answer));
    expect(codeOf(await reserve(one.who, { ...sent, quantity: 1 }, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await reservations(one)).toBe(1);
  });

  it("keeps the amount reserved when the shop changes its price since (T72)", async () => {
    const one = await quote(kind);
    const kept = made(await reserve(one.who, body(one)));
    await saidAgain(one, AMOUNT + 1_000);
    expect(await reservationOf(one.who, kept)).toMatchObject({ state: "reserved", total_xof: AMOUNT });
    const code = await counter.codeOf(one.who, kept);
    const handed = made(await redeem(one, kept, code));
    expect(handed).toMatchObject({ state: "collected", receipt: { total_xof: AMOUNT, paid_at_counter_xof: AMOUNT } });
  });

  it("stays to collect, or to cancel, whatever ends the price it was made at (FQ46)", async () => {
    for (const [name, stop] of Object.entries(STOPS)) {
      for (const collected of [true, false]) {
        const one = await quote(kind);
        const kept = made(await reserve(one.who, body(one)));
        await stop(one);
        const held = await reservationOf(one.who, kept);
        expect(held, name).toMatchObject({ state: "reserved", total_xof: AMOUNT });
        if (collected) made(await redeem(one, kept, await counter.codeOf(one.who, kept)));
        else made(await cancel(one.who, held));
        const left = collected ? { on_hand: 2, free: 2, reserved: 0 } : { on_hand: 3, free: 3, reserved: 0 };
        expect(await lineOf(one), name).toMatchObject(left);
      }
    }
  });

  it("refuses in the contract's order: a version not reached, one that moved, then each term, one held, too few units", async () => {
    const one = await quote(kind, 2);
    const field = kind === "daily_price" ? "price_version" : "answer_version";
    const at = (version: number, more: Json = {}) => ({
      ...body(one, more),
      source: { ...one.source, [field]: version },
    });
    const version = one.source[field] as number;
    const both = async (sent: Json) => {
      const [reviewed, reserved] = [await preview(one.who, sent), await reserve(one.who, sent)];
      expect(refusalOf(reviewed)).toBe(refusalOf(reserved));
      return reserved;
    };
    // Whatever else is wrong: a wrong pack, total and a branch named, all at once.
    const wrong = { branch_id: one.at.branchId, variant_id: randomId("var"), accepted_total_xof: 1 };
    expect(codeOf(await both(at(version + 1, wrong)))).toEqual([422, "INVALID_REQUEST", `source.${field}`]);
    expect(codeOf(await both(at(version, wrong)))).toEqual([422, "INVALID_REQUEST", "branch_id"]);
    expect(codeOf(await both(at(version, without(wrong, "branch_id"))))).toEqual([
      422,
      "INVALID_REQUEST",
      "variant_id",
    ]);
    expect(codeOf(await both(body(one, { quantity: 6, accepted_total_xof: 1 })))).toEqual([
      422,
      "INVALID_REQUEST",
      "quantity",
    ]);
    expect(codeOf(await both(body(one, { accepted_total_xof: AMOUNT - 1 })))).toEqual([
      422,
      "INVALID_REQUEST",
      "accepted_total_xof",
    ]);
    const short = await both(body(one, { quantity: 3 }));
    expect(codeOf(short)).toEqual([409, "STOCK_CONFLICT"]);
    expect(short.json<Json>()["available"]).toBe(2);
    const kept = made(await reserve(one.who, body(one)));
    // One held at a time for this pack there, whatever is left (FQ115), before the stock is said.
    expect(codeOf(await both(body(one, { quantity: 2 })))).toEqual([409, "STATE_CONFLICT"]);
    made(await cancel(one.who, kept));
    await saidAgain(one, AMOUNT + 500);
    expect(codeOf(await both(at(version, wrong)))).toEqual([409, "PRICE_STALE"]);
    expect(await reservations(one)).toBe(1);
    expect(await lineOf(one)).toMatchObject({ free: 2, reserved: 0 });
  });

  it("is refused without the key, and at a missing price exactly as at another's; a guest UNAUTHENTICATED (T7, T19)", async () => {
    const one = await quote(kind);
    expect(codeOf(await reserve(one.who, body(one), null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
    const gone = body({
      ...one,
      source: { ...one.source, [kind === "daily_price" ? "price_id" : "answer_id"]: randomId("rq") },
    });
    for (const key of [randomUUID(), null]) {
      expect(codeOf(await reserve(one.who, gone, key))).toEqual([404, "NOT_FOUND"]);
      expect(codeOf(await reserve(undefined, gone, key))).toEqual([401, "UNAUTHENTICATED"]);
      expect(codeOf(await reserve(undefined, body(one), key))).toEqual([401, "UNAUTHENTICATED"]);
    }
    expect(codeOf(await preview(one.who, gone))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await preview(undefined, body(one)))).toEqual([401, "UNAUTHENTICATED"]);
  });

  it("holds until its 24th hour, that instant excluded, whatever the buyer reviewed before it (T1, T2, T27)", async () => {
    const one = await quote(kind);
    kit.clock.advance(DAY_MS - 1);
    const who = await counter.again(one.who);
    expect((await preview(who, body(one))).statusCode).toBe(200);
    kit.clock.advance(1);
    expect(codeOf(await reserve(who, body(one)))).toEqual([409, "PRICE_STALE"]);
    expect(codeOf(await preview(who, body(one)))).toEqual([409, "PRICE_STALE"]);
    kit.clock.advance(-1);
    made(await reserve(who, body(one)));
  });

  it("starts nothing where the shop no longer stands behind it: taken down, paused, unavailable, suspended, the switch off, the pack stopped (FQ46, T65)", async () => {
    const field = kind === "daily_price" ? "price_version" : "answer_version";
    for (const [name, stop] of Object.entries(STOPS)) {
      const one = await quote(kind);
      await stop(one);
      // Whatever version is named, reached or not: it says nothing of a price that isn't shown.
      for (const version of [1, 2, 3, 99]) {
        const sent = { ...body(one), source: { ...one.source, [field]: version } };
        expect(codeOf(await reserve(one.who, sent)), name).toEqual([409, "PRICE_STALE"]);
        expect(codeOf(await preview(one.who, sent)), name).toEqual([409, "PRICE_STALE"]);
      }
      expect(await lineOf(one), name).toMatchObject({ free: 3, reserved: 0 });
    }
  });

  it("isn't reservable where the shop doesn't count the pack, and leaves no line behind (FQ111)", async () => {
    const one = await quote(kind, 0);
    const refused = await reserve(one.who, body(one));
    expect(codeOf(refused)).toEqual([409, "STOCK_CONFLICT"]);
    expect(refused.json<Json>()["available"]).toBe(0);
    expect(refusalOf(await preview(one.who, body(one)))).toBe(refusalOf(refused));
    expect(await lineOf(one)).toBeUndefined();
  });

  it("goes back to the shelf once cancelled, with nothing else to open again; another can be held after (A05)", async () => {
    const one = await quote(kind);
    const kept = made(await reserve(one.who, body(one, { quantity: 2 })));
    const cancelled = made(await cancel(one.who, kept));
    expect(cancelled).toMatchObject({ source: kind, state: "cancelled", version: 2 });
    expect(await lineOf(one)).toEqual({ on_hand: 3, free: 3, reserved: 0, uncovered: 0 });
    expect((await events(idOf(kept))).at(-1)).toEqual({
      event_type: "reservation.cancelled",
      payload: { reservation_id: idOf(kept), branch_id: one.at.branchId },
    });
    expect(codeOf(await cancel(one.who, cancelled))).toEqual([409, "STATE_CONFLICT"]);
    made(await reserve(one.who, body(one)));
    expect(await reasons(one)).toEqual(["received", "reserve", "release", "reserve"]);
  });

  it("lapses at its deadline: free at every read, released once by the job or the next buyer on the line (A05)", async () => {
    const one = await quote(kind, 1);
    const kept = made(await reserve(one.who, body(one)));
    kit.clock.advance(DAY_MS);
    const who = await counter.again(one.who);
    expect(await reservationOf(who, kept)).toMatchObject({ state: "expired" });
    const at = { ...one.at, owner: await counter.again(one.at.owner) };
    // The price passed its 24 hours with it: said again, the same buyer holds the pack again, on the unit released.
    const again =
      kind === "daily_price"
        ? await quoteAt(kind, one.pack, at, who)
        : { ...(await quoteAt(kind, one.pack, at, who)), at: one.at };
    const next = made(await reserve(who, body(again)));
    expect(await reasons(one)).toEqual(["received", "reserve", "release", "reserve"]);
    expect(await lapseNow(kept)).toBe("ended");
    kit.clock.advance(DAY_MS);
    expect(await lapseNow(next)).toBe("released");
    expect(await lineOf(one)).toEqual({ on_hand: 1, free: 1, reserved: 0, uncovered: 0 });
    expect((await events(idOf(next))).at(-1)).toEqual({
      event_type: "reservation.expired",
      payload: { reservation_id: idOf(next), branch_id: one.at.branchId },
    });
  });

  it("is handed over at the counter like any other: the shop's list, the code, the receipt without a warranty, the review", async () => {
    const one = await quote(kind);
    const kept = made(await reserve(one.who, body(one, { quantity: 2 })));
    const [listed] = items(await call(kit, "GET", `/v1/branches/${one.at.branchId}/reservations`, one.at.owner.access));
    expect(listed).toMatchObject({ id: idOf(kept), source: kind, quantity: 2, total_xof: 2 * AMOUNT });
    expect(JSON.stringify(listed)).not.toContain(one.who.id);
    const code = await counter.codeOf(one.who, kept);
    const handed = made(await redeem(one, kept, code, 2 * AMOUNT));
    const receipt = handed["receipt"] as Json;
    expect(receipt).toMatchObject({ quantity: 2, fees: [], total_xof: 2 * AMOUNT, paid_at_counter_xof: 2 * AMOUNT });
    expect(receipt).not.toHaveProperty("warranty_months");
    expect((await purchaseOf(one.who, kept))["receipt"]).toEqual(receipt);
    // The history says how many the total is for.
    expect(items(await call(kit, "GET", "/v1/me/purchases", one.who.access))).toMatchObject([
      { id: kept["purchase_id"], quantity: 2, total_xof: 2 * AMOUNT },
    ]);
    expect(await lineOf(one)).toEqual({ on_hand: 1, free: 1, reserved: 0, uncovered: 0 });
    expect(await events(String(kept["purchase_id"]))).toEqual([
      {
        event_type: "purchase.redeemed",
        payload: { purchase_id: kept["purchase_id"], reservation_id: idOf(kept), branch_id: one.at.branchId },
      },
    ]);
    const review = await call(kit, "POST", `/v1/purchases/${String(kept["purchase_id"])}/review`, one.who.access, {
      payload: { price_compliance: 5, accuracy: 5, availability: 5, service: 5, collection: 5 },
      headers: keyed(randomUUID()),
    });
    expect(review.statusCode, review.body).toBe(201);
    // Handed over, another may be held.
    made(await reserve(one.who, body(one)));
  });

  it("is held by its buyer's pickup problem past its deadline, then lifted, or cancelled by the case (spec §17; FQ73)", async () => {
    const decide = async (caseId: string, outcome: string) => {
      const admin = await operator(kit, "admin");
      return call(kit, "POST", `/v1/studio/support-cases/${caseId}/resolution`, admin.access, {
        payload: { action: "resolve", outcome, message: "Vu avec la boutique.", reason: "Appel à la boutique" },
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      });
    };
    for (const [outcome, quantity] of [
      ["hold_lifted", 1],
      ["reservation_cancelled", 2],
    ] as const) {
      const one = await quote(kind);
      const kept = made(await reserve(one.who, body(one, { quantity })));
      const opened = await counter.held(one.who, idOf(kept));
      expect((await events(idOf(kept))).at(-1)).toEqual({
        event_type: "reservation.held",
        payload: { reservation_id: idOf(kept), branch_id: one.at.branchId },
      });
      kit.clock.advance(DAY_MS + HOUR_MS);
      const who = await counter.again(one.who);
      expect(await lapseNow(kept)).toBe("held");
      expect(await reservationOf(who, kept)).toMatchObject({ state: "reserved", on_hold: true });
      const decided = await decide(idOf(opened), outcome);
      expect(decided.statusCode, decided.body).toBe(201);
      // Support reads how many the case's total is for.
      const admin = await operator(kit, "admin");
      const about = (await call(kit, "GET", `/v1/studio/support-cases/${idOf(opened)}`, admin.access)).json<Json>();
      expect(about["subject"]).toMatchObject({ quantity, total_xof: quantity * AMOUNT });
      if (outcome === "hold_lifted") {
        const lifted = await reservationOf(who, kept);
        expect(lifted).toMatchObject({ state: "reserved", on_hold: false });
        expect((await events(idOf(kept))).at(-1)?.["payload"]).toEqual({
          reservation_id: idOf(kept),
          branch_id: one.at.branchId,
        });
        made(await redeem(await ownerAgain(one), kept, await counter.codeOf(who, kept)));
      } else {
        expect(await reservationOf(who, kept)).toMatchObject({ state: "resolved" });
        expect(await lineOf(one)).toMatchObject({ free: 3, reserved: 0 });
      }
    }
  });

  it("keeps its promise when a count finds the unit gone, and nothing new is reserved there (spec §9)", async () => {
    const one = await quote(kind, 1);
    const kept = made(await reserve(one.who, body(one)));
    made(
      await counter.recorded(one.at, { variant_id: one.pack, reason: "discrepancy", quantity: 1, note: "Sac percé" }),
    );
    expect(await reservationOf(one.who, kept)).toMatchObject({ state: "reserved", stock_exception: true });
    expect(codeOf(await redeem(one, kept, await counter.codeOf(one.who, kept)))).toEqual([409, "STATE_CONFLICT"]);
    made(await cancel(one.who, kept));
    expect(await lineOf(one)).toEqual({ on_hand: 0, free: 0, reserved: 0, uncovered: 0 });
  });

  it("the last unit goes to one of two: one at this price, one with an offer; the other learns what's left (A08, T24)", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 1);
    const pack = idOf(counter.hisense);
    await followed(pack);
    const one = await quoteAt(kind, pack, { ...at, zoneId: zone.id }, await counter.shopper([zone.id]));
    const awa = await counter.shopper([zone.id]);
    const offer = await counter.offered(await counter.published(awa), at);
    const lock = (tx: TransactionSql) => tx`
      SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${pack} FOR UPDATE`;
    const atPrice = () => reserve(one.who, body(one));
    const atOffer = () => reserve(awa, offerBody(offer));
    const [first, second] = await counter.inTurn(lock, atPrice, atOffer);
    const won = made(first);
    expect(codeOf(second)).toEqual([409, "STOCK_CONFLICT"]);
    expect(second.json<Json>()["available"]).toBe(0);
    made(await cancel(one.who, won));
    const [taken, late] = await counter.inTurn(lock, atOffer, atPrice);
    made(taken);
    expect(codeOf(late)).toEqual([409, "STOCK_CONFLICT"]);
    expect(await lineOf(one)).toEqual({ on_hand: 1, free: 0, reserved: 1, uncovered: 0 });
  });

  it("one buyer reserving twice at once holds one (FQ115, T24)", async () => {
    const one = await quote(kind, 5);
    const lock = (tx: TransactionSql) => tx`
      SELECT 1 FROM app.branch_stock WHERE branch_id = ${one.at.branchId} AND variant_id = ${one.pack} FOR UPDATE`;
    const once = () => reserve(one.who, body(one));
    const [first, second] = await counter.inTurn(lock, once, once);
    made(first);
    expect(codeOf(second)).toEqual([409, "STATE_CONFLICT"]);
    expect(await reservations(one)).toBe(1);
  });

  it("the shop changing its price and a reservation at the old one: whichever is first, never the old amount after the new (T27)", async () => {
    const one = await quote(kind);
    // Behind the registration's lock, which both take: the shop first, then the buyer.
    const lock = (tx: TransactionSql) => tx`
      SELECT 1 FROM app.branch_product WHERE branch_id = ${one.at.branchId} AND variant_id = ${one.pack} FOR UPDATE`;
    const [, late] = await counter.inTurn(
      lock,
      () => saidAgain(one, AMOUNT + 700),
      () => reserve(one.who, body(one)),
    );
    expect(codeOf(late)).toEqual([409, "PRICE_STALE"]);
    const now: Quote =
      kind === "daily_price"
        ? { ...one, source: await priceSource(one.pack, one.at.zoneId) }
        : { ...one, source: { ...one.source, answer_version: 2 } };
    // The buyer first, then the shop: reserved at the price read, whatever it says next (T72). Behind the price's or
    // the answer's own row, which the reservation holds whole until it's made (ADR-071).
    const [kept] = await counter.inTurn(
      (tx) => rowOf(tx, now),
      () => reserve(one.who, body(now, {}, AMOUNT + 700)),
      () => saidAgain(one, AMOUNT + 900),
    );
    expect(made(kept)).toMatchObject({ total_xof: AMOUNT + 700 });
  });

  it("holds five in all at such prices, across every shop, whatever they were made at; one ended makes room (FQ117)", async () => {
    const { id: zoneId } = await counter.area();
    const who = await counter.shopper([zoneId]);
    /** Their price at another shop of the zone, which has one unit. */
    const at = async (of: Kind): Promise<Quote> => {
      const pack = await daily.pack();
      const shop = await daily.shop([pack], zoneId);
      await received(shop, pack, 1);
      return quoteAt(of, pack, shop, who);
    };
    const held: Json[] = [];
    const quotes: Quote[] = [];
    for (const of of ["daily_price", "price_answer", "daily_price", "price_answer"] as const) {
      const one = await at(of);
      quotes.push(one);
      held.push(made(await reserve(who, body(one))));
    }
    // Two more at once: the account's own lock lets one in, either of them (each already shares the account's row,
    // which its receipt names, so Postgres wakes them in no order).
    const [one, other] = [await at(kind), await at(kind)];
    const answers = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.app_user WHERE id = ${who.id} FOR NO KEY UPDATE`,
      () => reserve(who, body(one)),
      () => reserve(who, body(other)),
    );
    const [fifth, sixth] = answers[0].statusCode === 201 ? [one, other] : [other, one];
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(codeOf(answers.find((answer) => answer.statusCode === 409) as LightMyRequestResponse)).toEqual([
      409,
      "RESERVATION_LIMIT",
    ]);
    expect(codeOf(await preview(who, body(sixth)))).toEqual([409, "RESERVATION_LIMIT"]);
    // One already held there is said first, and the units left last: at the limit, no count is told.
    expect(codeOf(await reserve(who, body(fifth)))).toEqual([409, "STATE_CONFLICT"]);
    expect(codeOf(await reserve(who, body(sixth, { quantity: 5 })))).toEqual([409, "RESERVATION_LIMIT"]);
    expect(await lineOf(sixth)).toMatchObject({ free: 1, reserved: 0 });
    // An offer its shop made them is no part of it; another buyer has their own five.
    const seller = await counter.seller(zoneId, 1);
    const offer = await counter.offered(await counter.published(who), seller);
    await counter.reserved(who, offer);
    const ben = await counter.shopper([zoneId]);
    made(await cancel(ben, made(await reserve(ben, body(await quoteAt("daily_price", sixth.pack, sixth.at, ben))))));
    made(await cancel(who, held[0] as Json));
    const source = kind === "daily_price" ? await priceSource(sixth.pack, zoneId) : sixth.source;
    made(await reserve(who, body({ ...sixth, source })));
    // Past their deadlines, whether or not the job has released them, none counts any more (A05); but one a case
    // holds still does (spec §17).
    const [freed, , disputed] = quotes as [Quote, Quote, Quote];
    await counter.held(who, idOf(held[2] as Json));
    kit.clock.advance(3 * DAY_MS);
    const back = await counter.again(who);
    for (const one of [freed, disputed]) await daily.confirm((await ownerAgain(one)).at, one.pack, AMOUNT);
    made(await reserve(back, body({ ...freed, source: await priceSource(freed.pack, zoneId) })));
    const confirmed = { ...disputed.source, price_version: 2 };
    expect(codeOf(await reserve(back, body({ ...disputed, source: confirmed })))).toEqual([409, "STATE_CONFLICT"]);
  });

  it("takes the account's turn, 60 in 10 minutes, before anything is looked up; a kept key's answer takes none", async () => {
    const one = await quote(kind);
    const key = randomUUID();
    const kept = await reserve(one.who, body(one), key);
    made(kept);
    const taken = await kit.sql`
      UPDATE app.read_limit SET reads = 59 WHERE user_id = ${one.who.id} AND scope = 'price_reservations' AND reads = 1`;
    expect(taken.count).toBe(1);
    expect(codeOf(await preview(one.who, body(one)))).toEqual([409, "STATE_CONFLICT"]);
    const field = kind === "daily_price" ? "price_id" : "answer_id";
    const missing = body({ ...one, source: { ...one.source, [field]: randomId("rq") } });
    for (const refused of [await preview(one.who, body(one)), await reserve(one.who, missing)]) {
      expect(codeOf(refused)).toEqual([429, "RATE_LIMITED"]);
      expect(refused.json<Json>()["retry_after_seconds"]).toBeGreaterThan(0);
    }
    const replayed = await reserve(one.who, body(one), key);
    expect([replayed.statusCode, replayed.body]).toEqual([kept.statusCode, kept.body]);
    // Cancelling, and what's reviewed or reserved at an offer, take none: they go on at the limit.
    made(await cancel(one.who, kept.json<Json>()));
    const seller = await counter.seller(one.at.zoneId, 1);
    const offer = await counter.offered(await counter.published(one.who), seller);
    read(await preview(one.who, offerBody(offer)));
    made(await reserve(one.who, offerBody(offer)));
    kit.clock.advance(10 * 60_000);
    made(await reserve(one.who, body(one)));
  });

  it("reserved before Studio archives the pack, is handed over; nothing new starts on it (cat §2.3; T72)", async () => {
    const one = await quote(kind);
    const kept = made(await reserve(one.who, body(one)));
    const admin = await operator(kit, "admin");
    await new Catalog(kit, places, () => admin).archive(one.pack);
    expect(codeOf(await reserve(await counter.shopper([one.at.zoneId]), body(one)))[0]).toBeGreaterThanOrEqual(400);
    expect(await reservationOf(one.who, kept)).toMatchObject({ state: "reserved" });
    const handed = made(await redeem(one, kept, await counter.codeOf(one.who, kept)));
    expect(handed).toMatchObject({ state: "collected" });
    expect(await lineOf(one)).toMatchObject({ on_hand: 2, free: 2, reserved: 0 });
  });

  it("starts nothing on a pack Studio merged into one it doesn't follow (T64)", async () => {
    const one = await quote(kind);
    const twin = idOf(await counter.variant());
    await daily.merged(one.pack, twin);
    const refused = await reserve(one.who, body(one));
    expect(codeOf(refused)).toEqual([409, "PRICE_STALE"]);
  });
});

/** Follows the pack, unless it is already: the counter's screen, which several tests share. */
async function followed(pack: string): Promise<void> {
  const [row] = await kit.sql`SELECT 1 FROM app.daily_pack WHERE variant_id = ${pack}`;
  if (row === undefined) await daily.follow(pack);
}

describe("a price of the day (A01; T18; FQ111)", () => {
  it("is found by a guest, who makes an account and reserves it: the same price, its shop and its stock checked then (A01)", async () => {
    const { pack, at } = await shelf(1);
    await daily.confirm(at, pack, AMOUNT);
    const [found] = (await compare(pack, at.zoneId))["prices"] as Json[];
    expect(found).toMatchObject({ amount_xof: AMOUNT, reservable: true });
    const debby = await buyer(kit);
    const source = { type: "daily_price", price_id: idOf(found ?? {}), price_version: found?.["version"] };
    const sent = { source, variant_id: pack, quantity: 1, accepted_total_xof: AMOUNT };
    // Her account has no zones yet: the shop's isn't one of hers until she says she'll go there (T18).
    expect(codeOf(await reserve(debby, sent))).toEqual([422, "INVALID_REQUEST", "source.accepted_zone_id"]);
    const accepting = { ...sent, source: { ...source, accepted_zone_id: at.zoneId } };
    expect(read(await preview(debby, accepting))).toMatchObject({ branch: { id: at.branchId }, total_xof: AMOUNT });
    expect(made(await reserve(debby, accepting))).toMatchObject({ branch: { id: at.branchId }, total_xof: AMOUNT });
    // For this reservation alone: her zones are as they were.
    expect(await kit.sql`SELECT zone_id FROM app.buyer_zone WHERE user_id = ${debby.id}`).toEqual([]);
  });

  it("outside Mes zones, takes the shop's own zone and no other (T18)", async () => {
    const one = await quote("daily_price");
    const elsewhere = await counter.area();
    const ben = await counter.shopper([elsewhere.id]);
    const accepting = (zone: string) => body({ ...one, source: { ...one.source, accepted_zone_id: zone } });
    for (const sent of [body(one), accepting(elsewhere.id), accepting(randomId("zon"))]) {
      expect(codeOf(await reserve(ben, sent))).toEqual([422, "INVALID_REQUEST", "source.accepted_zone_id"]);
    }
    made(await reserve(ben, accepting(one.at.zoneId)));
    // Named by a buyer whose zone it is, it's the same; another one is still refused.
    expect(codeOf(await reserve(one.who, accepting(elsewhere.id)))).toEqual([
      422,
      "INVALID_REQUEST",
      "source.accepted_zone_id",
    ]);
    made(await reserve(one.who, accepting(one.at.zoneId)));
  });

  it("reads reservable while its shop counts the pack, in the comparison and the list; its last unit taken, it leaves (T2)", async () => {
    const { pack, at } = await shelf(1);
    const uncounted = await daily.shop([pack], at.zoneId);
    await daily.confirm(at, pack, AMOUNT);
    await daily.confirm(uncounted, pack, AMOUNT + 100);
    const rows = async () =>
      ((await compare(pack, at.zoneId))["prices"] as Json[]).map((row) => [row["amount_xof"], row["reservable"]]);
    expect(await rows()).toEqual([
      [AMOUNT, true],
      [AMOUNT + 100, false],
    ]);
    const lowest = async () => {
      const list = read(await call(kit, "GET", `/v1/daily-prices?zone_id=${at.zoneId}`, undefined));
      return (rowsOf(list).find((row) => (row["variant"] as Json)["id"] === pack)?.["lowest"] as Json)["reservable"];
    };
    expect(await lowest()).toBe(true);
    const who = await counter.shopper([at.zoneId]);
    const one: Quote = { kind: "daily_price", pack, at, who, source: await priceSource(pack, at.zoneId) };
    const kept = made(await reserve(who, body(one)));
    expect(await rows()).toEqual([[AMOUNT + 100, false]]);
    expect(await lowest()).toBe(false);
    // Another buyer who read it before: what's left is said, not that the price moved.
    const ben = await counter.shopper([at.zoneId]);
    const late = await reserve(ben, body(one));
    expect(codeOf(late)).toEqual([409, "STOCK_CONFLICT"]);
    expect(late.json<Json>()["available"]).toBe(0);
    made(await cancel(who, kept));
    expect(await rows()).toHaveLength(2);
    made(await reserve(ben, body(one)));
  });

  it("holds one pack at each shop, and each pack at one shop (FQ115)", async () => {
    const { pack, at } = await shelf(2);
    const other = await daily.pack();
    await daily.register(at, [other]);
    await received(at, other, 1);
    const rival = await daily.shop([pack], at.zoneId);
    await received(rival, pack, 1);
    const who = await counter.shopper([at.zoneId]);
    for (const [shop, sold] of [
      [at, pack],
      [at, other],
      [rival, pack],
    ] as const) {
      await daily.confirm(shop, sold, AMOUNT);
      const [price] = await kit.sql<{ id: string; version: number }[]>`
        SELECT id, version FROM app.retail_quote WHERE branch_id = ${shop.branchId} AND variant_id = ${sold}`;
      const source = { type: "daily_price", price_id: price?.id, price_version: price?.version };
      made(await reserve(who, { source, variant_id: sold, quantity: 1, accepted_total_xof: AMOUNT }));
    }
    expect(items(await call(kit, "GET", "/v1/me/reservations", who.access))).toHaveLength(3);
  });
});

/** A list's items, already read. */
const rowsOf = (list: Json) => list["items"] as Json[];

describe("a private answer (T7, T11; FQ110)", () => {
  it("is its buyer's alone: another buyer, the shop that gave it and a rival get what a missing one gets", async () => {
    const one = await quote("price_answer");
    const ben = await counter.shopper([one.at.zoneId]);
    const rival = await daily.shop([one.pack], one.at.zoneId);
    const missing = body({ ...one, source: { ...one.source, answer_id: randomId("pra") } });
    for (const who of [ben, one.at.owner, rival.owner]) {
      const none = refusalOf(await reserve(who, missing));
      for (const key of [randomUUID(), null]) expect(refusalOf(await reserve(who, body(one), key))).toBe(none);
      expect(refusalOf(await preview(who, body(one)))).toBe(refusalOf(await preview(who, missing)));
    }
    expect(await reservations(one)).toBe(0);
  });

  it("reads reservable while the pack is followed and its shop has a unit free (FQ111)", async () => {
    const { pack, at } = await shelf(1);
    const uncounted = await daily.shop([pack], at.zoneId);
    const who = await counter.shopper([at.zoneId]);
    const asked = await inquiries.asked(who, pack, at.zoneId);
    const answer = await inquiries.answered(at, idOf(asked), AMOUNT);
    await inquiries.answered(uncounted, idOf(asked), AMOUNT + 100);
    const flags = async () => {
      const shown = await inquiries.read(who, idOf(asked));
      return (shown["answers"] as Json[]).map((row) => row["reservable"]);
    };
    expect(await flags()).toEqual([true, false]);
    const one: Quote = { kind: "price_answer", pack, at, who, source: answerSource(answer) };
    const kept = made(await reserve(who, body(one)));
    expect(await flags()).toEqual([false, false]);
    made(await cancel(who, kept));
    expect(await flags()).toEqual([true, false]);
    await daily.stop(pack);
    expect(await flags()).toEqual([false, false]);
  });

  it("is the shop's last word: one it gave to an earlier question no longer holds once it answered the next", async () => {
    const one = await quote("price_answer");
    kit.clock.advance(DAY_MS - HOUR_MS);
    // Its answer said again just before the question ends, it outlives the question (FQ110).
    const at = { ...one.at, owner: await counter.again(one.at.owner) };
    await saidAgain({ ...one, at }, AMOUNT);
    const early: Quote = { ...one, source: { ...one.source, answer_version: 2 } };
    kit.clock.advance(2 * HOUR_MS);
    const who = await counter.again(one.who);
    expect((await preview(who, body(early))).statusCode).toBe(200);
    const next = await inquiries.asked(who, one.pack, one.at.zoneId);
    const owner = await counter.again(one.at.owner);
    const later = await inquiries.answered({ ...one.at, owner }, idOf(next), AMOUNT + 900);
    expect(codeOf(await reserve(who, body(early)))).toEqual([409, "PRICE_STALE"]);
    // Taken back, it uncovers nothing.
    const last: Quote = { ...one, source: answerSource(later) };
    await inquiries.withdrawn({ ...one.at, owner }, later);
    for (const sent of [body(early), body(last, {}, AMOUNT + 900)]) {
      expect(codeOf(await reserve(who, sent))).toEqual([409, "PRICE_STALE"]);
    }
  });

  it("taken back as it's reserved: whichever is first, and one reserved before stays (FQ46, T24)", async () => {
    const one = await quote("price_answer");
    const answer = { id: one.source["answer_id"], version: one.source["answer_version"] };
    const [kept, taken] = await counter.inTurn(
      (tx) => rowOf(tx, one),
      () => reserve(one.who, body(one)),
      () => inquiries.withdrawn(one.at, answer),
    );
    expect(taken).toMatchObject({ id: answer.id, state: "withdrawn" });
    expect(await reservationOf(one.who, made(kept))).toMatchObject({ state: "reserved", total_xof: AMOUNT });
    const two = await quote("price_answer");
    const given = { id: two.source["answer_id"], version: two.source["answer_version"] };
    const [, late] = await counter.inTurn(
      (tx) => rowOf(tx, two),
      () => inquiries.withdrawn(two.at, given),
      () => reserve(two.who, body(two)),
    );
    expect(codeOf(late)).toEqual([409, "PRICE_STALE"]);
    expect(await lineOf(two)).toMatchObject({ free: 3, reserved: 0 });
  });

  it("given for a pack merged since, reserves the one kept, once it's followed and its shop sells it (T64)", async () => {
    const one = await quote("price_answer");
    const kept = await daily.pack();
    await daily.register(one.at, [kept]);
    await daily.nextVersion(kept, { title: "Riz parfumé Bamba, sac de 25 kg" });
    await daily.merged(one.pack, kept);
    expect(codeOf(await reserve(one.who, body(one)))).toEqual([422, "INVALID_REQUEST", "variant_id"]);
    const reserved = made(await reserve(one.who, body(one, { variant_id: kept })));
    expect(reserved).toMatchObject({
      total_xof: AMOUNT,
      product: { variant: { id: kept, title: "Riz parfumé Bamba, sac de 25 kg" }, catalog_version: 2 },
    });
    expect(await lineOf({ ...one, pack: kept })).toMatchObject({ free: 2, reserved: 1 });
  });

  it("is reviewed again when the merge comes as it's reserved: no second pack is locked (T24)", async () => {
    const one = await quote("price_answer");
    const kept = await daily.pack();
    await daily.register(one.at, [kept]);
    const [, late] = await counter.inTurn(
      // The merge takes the two variants, then waits for the shop's registrations: the reservation waits for the merge.
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${one.at.branchId} FOR UPDATE`,
      () => daily.merged(one.pack, kept),
      () => reserve(one.who, body(one, { variant_id: kept })),
    );
    expect(codeOf(late)).toEqual([409, "PRICE_STALE"]);
    made(await reserve(one.who, body(one, { variant_id: kept })));
  });
});

/** Studio takes the shop's file up again and asks for its zone: it moves, but for what it told buyers. */
const moved = async (at: Seller) => {
  await kit.sql`
    UPDATE app.verification SET status = 'needs_information', permitted_activities = '{}', reason = 'Secteur à préciser',
                                requested_items = '["branch_zone"]'::jsonb WHERE merchant_id = ${at.merchantId}`;
  return patchBranch(kit, at.owner.access, at.branchId, { zone_id: (await counter.area()).id });
};

describe("the zone a shop gave a buyer (updateBranch; T18, T59; FQ146)", () => {
  it("moves with what it only said to everyone: its price of the day, its stock", async () => {
    expect((await moved((await quote("daily_price")).at)).statusCode).toBe(200);
  });

  it("stays once it has answered a question, made an offer, or reserved a unit", async () => {
    const answered = (await quote("price_answer")).at;
    const reserving = await quote("daily_price");
    made(await reserve(reserving.who, body(reserving)));
    const zone = await counter.area();
    const offering = await counter.seller(zone.id, 3);
    await counter.offered(await counter.published(await counter.shopper([zone.id])), offering);
    for (const at of [answered, reserving.at, offering]) {
      expect(codeOf(await moved(at))).toEqual([409, "STATE_CONFLICT", "zone_id"]);
    }
  });
});

describe("a price whose shop set units aside for a plan (A09; T23, T24)", () => {
  /** `units` of the pack set aside at the shop, as a publication does (services/api/src/campaign-pool.ts). */
  const aside = async (one: Quote, units: number) => {
    const { id: admin } = await operator(kit, "admin");
    const now = kit.clock.peek();
    const imageId = await approvedImage(kit.sql, admin, new Date(Number(now.epochMicroseconds / 1000n)).toISOString());
    const [branchId, variantId, personId] = [one.at.branchId, one.pack, one.at.owner.id];
    await plantedWithUnits(kit.sql, { branchId, variantId, imageId, personId, places: units }, now);
  };

  it("keeps its shop in the zone where the plan is collected (T18, T59, T72)", async () => {
    const one = await quote("daily_price", 5);
    await aside(one, 2);
    expect(codeOf(await moved(one.at))).toEqual([409, "STATE_CONFLICT", "zone_id"]);
  });

  it("sells what's left: 50 pieces, 30 of a plan and 5 reserved leave 15, and not one more", async () => {
    const one = await quote("daily_price", 50);
    await aside(one, 30);
    const taking = async (quantity: number) => {
      const who = await counter.shopper([one.at.zoneId]);
      return reserve(who, body(one, { quantity }));
    };
    const counts = async () => {
      const path = `/v1/branches/${one.at.branchId}/stock?variant_id=${one.pack}`;
      const [line] = items(await call(kit, "GET", path, one.at.owner.access));
      return line?.["counts"];
    };
    expect((await taking(5)).statusCode).toBe(201);
    expect(await counts()).toEqual({ on_hand: 50, free: 15, reserved: 5, pooled: 30 });
    // Fifteen more go, five at most to a buyer (FQ115); whoever asks for the sixteenth is refused.
    for (const quantity of [5, 5, 4]) expect((await taking(quantity)).statusCode).toBe(201);
    expect(codeOf(await taking(2))).toEqual([409, "STOCK_CONFLICT"]);
    expect((await taking(1)).statusCode).toBe(201);
    expect(codeOf(await taking(1))).toEqual([409, "STOCK_CONFLICT"]);
    expect(await counts()).toEqual({ on_hand: 50, free: 0, reserved: 20, pooled: 30 });
  });
});

describe("an offer, beside them (T27)", () => {
  it("still needs its branch named, and says so", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 1);
    const awa = await counter.shopper([zone.id]);
    const offer = await counter.offered(await counter.published(awa), at);
    const sent = {
      source: { type: "offer", offer_id: idOf(offer), offer_version: 1 },
      variant_id: idOf(counter.hisense),
      quantity: 1,
      accepted_total_xof: offer["total_xof"],
    };
    for (const answer of [await reserve(awa, sent), await preview(awa, sent)]) {
      expect(codeOf(answer)).toEqual([422, "INVALID_REQUEST", "branch_id"]);
    }
  });
});
