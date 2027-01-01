// The handover at the counter and the purchases it hands over (slice 6's first part,
// docs/plans/stage-2-handover.md section 5; spec §4, §9, §14, §28; B23, B24, M16, M17; A10; FQ35, FQ46,
// FQ48; ADR-042; T1, T7, T8, T13, T20, T22, T24, T25, T46, T54): redeemPurchase through its refusals in
// the contract's order, nothing written on any; the handover's one transaction (the ledger, the
// reservation, its code, the request, the receipt and its event); its replay; the attempts' throttle and
// audit; the deadline by the server's clock; a line with an open stock exception; the races T24's locks
// settle; and the purchase as its buyer and as the branch's counter read it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unkept } from "../accounts.ts";
import { Catalog, size, word } from "../catalog/published.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { patchBranch, shop, staff, verify, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 271_846;
const PRICE = 150_000;
const FEE = { label: "Livraison", amount_xof: 2_500 };
const TOTAL = PRICE + FEE.amount_xof;
const RECEIPT_NUMBER = "Reçu 0042";
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let family: Json;
let hisense: Json;

const idOf = (entry: Json) => entry["id"] as string;
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });

interface Person {
  access: string;
  id: string;
  phone: string;
}
type Who = { access: string } | undefined;
type Seller = Shop & { owner: Person; registration: Json };

async function area(): Promise<{ id: string; name: string }> {
  return places.zone(city.id, true, `Zone ${word("z")} ${tag}`);
}

async function shopper(zones: readonly string[]): Promise<Person> {
  const made = await buyer(kit);
  await places.choose(made.id, city.id, zones);
  return made;
}

/** Signed in again, after the clock moved past a session (15 minutes). */
async function again<T extends Person>(who: T): Promise<T> {
  const { access } = await kit.signIn(who.phone, kit.installation());
  return { ...who, access };
}

const keyed = (key: string | null): Record<string, string> => (key === null ? {} : { "idempotency-key": key });

function made(answer: LightMyRequestResponse): Json {
  if (answer.statusCode !== 201) throw new Error(`purchases: expected 201, answered ${answer.body}`);
  return answer.json<Json>();
}

/** Records a movement of the shop's line of `hisense`, new, as its owner (M11). */
const recorded = (at: Seller, body: Json) =>
  call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
    payload: { variant_id: idOf(hisense), condition: "new", ...body },
    headers: keyed(randomUUID()),
  });

/** A verified shop in `zoneId` registering `hisense` new, its line holding `stock` units (none opening hours). */
async function seller(zoneId: string, stock: number): Promise<Seller> {
  const at = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, at.merchantId, "approved", ACTIVITIES);
  const registered = made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
      payload: {
        selections: [{ variant_id: idOf(hisense), condition: "new", availability: "available" }],
        confirmed: true,
      },
      headers: keyed(randomUUID()),
    }),
  );
  const registration = ((registered["results"] as Json[])[0] as Json)["registration"] as Json;
  const seller = { ...at, owner: at.owner, registration };
  // No opening hours, so a hold lasts exactly 24 hours (FQ47).
  await kit.sql`UPDATE app.branch SET hours = ${kit.sql.json([])}, version = version + 1 WHERE id = ${at.branchId}`;
  if (stock > 0) made(await recorded(seller, { reason: "received", quantity: stock }));
  return seller;
}

const cashier = (at: Shop) => staff(kit, at.merchantId, at.branchId, "cashier");
const manager = (at: Shop) => staff(kit, at.merchantId, at.branchId, "manager");
const clerk = (at: Shop) => staff(kit, at.merchantId, at.branchId, "sales_clerk");

/** Turns a feature switch, as a fresh Studio admin. */
async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  const studio = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", studio.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`purchases: the switch's preview answered ${preview.body}`);
  made(
    await call(kit, "POST", "/v1/studio/feature-switch-changes", studio.access, {
      payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
      headers: keyed(randomUUID()),
    }),
  );
}

/** A request for a 43-inch Hisense, new, by `who`, published. */
async function published(who: Person, overrides: Json = {}): Promise<Json> {
  return made(
    await call(kit, "POST", "/v1/intents", who.access, {
      payload: {
        product: { entry_id: idOf(family), version: 1 },
        requirements: [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }],
        condition: "new",
        quantity: 1,
        max_total_xof: BUDGET,
        description: "Un écran pour le salon",
        accepts_alternatives: false,
        warranty: "preferred",
        ...overrides,
      },
      headers: keyed(randomUUID()),
    }),
  );
}

/** The shop's offer on `intent`, sent by a fresh clerk of its. */
async function offered(intent: Json, at: Seller): Promise<Json> {
  const who = await clerk(at);
  return made(
    await call(kit, "POST", `/v1/intents/${idOf(intent)}/offers`, who.access, {
      payload: {
        branch_id: at.branchId,
        registration_id: idOf(at.registration),
        intent_revision: intent["revision"],
        quantity: intent["quantity"],
        unit_price_xof: PRICE,
        fees: [FEE],
        valid_until: intent["expires_at"],
        warranty_months: 12,
      },
      headers: keyed(randomUUID()),
    }),
  );
}

/** `who` reserves the offer as read (B22). */
async function reserved(who: Person, offer: Json): Promise<Json> {
  return made(
    await call(kit, "POST", "/v1/reservations", who.access, {
      payload: {
        source: { type: "offer", offer_id: idOf(offer), offer_version: offer["version"] },
        branch_id: (offer["branch"] as Json)["id"],
        variant_id: ((offer["product"] as Json)["variant"] as Json)["id"],
        quantity: offer["quantity"],
        accepted_total_xof: offer["total_xof"],
      },
      headers: keyed(randomUUID()),
    }),
  );
}

/** A fresh buyer's reservation of a fresh offer at `at`: the buyer, the request, the reservation, its code. */
async function bought(at: Seller, zoneId: string, asked: Json = {}) {
  const awa = await shopper([zoneId]);
  const intent = await published(awa, asked);
  const reservation = await reserved(awa, await offered(intent, at));
  return {
    awa,
    intent,
    reservation,
    purchaseId: reservation["purchase_id"] as string,
    code: await codeOf(awa, reservation),
  };
}

/** A fresh shop with `stock` units and one reservation of a fresh buyer's. */
async function world(stock = 2) {
  const zone = await area();
  const at = await seller(zone.id, stock);
  return { zone, at, ...(await bought(at, zone.id)) };
}

async function codeOf(who: Person, reservation: Json): Promise<string> {
  const answer = await call(kit, "GET", `/v1/reservations/${idOf(reservation)}/pickup-code`, who.access);
  if (answer.statusCode !== 200) throw new Error(`purchases: the code answered ${answer.body}`);
  return answer.json<Json>()["code"] as string;
}

/** What "Confirmer la remise" sends (M17): the branch, the code, the amount confirmed, the shop's receipt number. */
const redemption = (branchId: string, code: string, overrides: Json = {}): Json => ({
  branch_id: branchId,
  code,
  expected_balance_xof: TOTAL,
  counter_receipt_reference: RECEIPT_NUMBER,
  ...overrides,
});

const redeem = (who: Who, purchaseId: string, body: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/purchases/${purchaseId}/redeem`, who?.access, { payload: body, headers: keyed(key) });
const purchase = (who: Who, purchaseId: string) => call(kit, "GET", `/v1/purchases/${purchaseId}`, who?.access);
const myPurchases = (who: Who, query = "") => call(kit, "GET", `/v1/me/purchases${query}`, who?.access);
const atCounter = (who: Who, branchId: string, purchaseId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/purchases/${purchaseId}`, who?.access);
const board = (who: Who, branchId: string, query = "") =>
  call(kit, "GET", `/v1/branches/${branchId}/purchases${query}`, who?.access);
const reservationOf = (who: Who, id: string) => call(kit, "GET", `/v1/reservations/${id}`, who?.access);
const items = (answer: LightMyRequestResponse) => answer.json<Json>()["items"] as Json[];
/** A refusal's body without its request's id, to compare two refusals. */
const refusalOf = (answer: LightMyRequestResponse) => answer.body.replace(/"request_id":"[^"]*"/u, "");

/** The shop's line of `hisense` (M11): its counts. */
async function counts(at: Seller): Promise<Json> {
  const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/stock`, at.owner.access);
  const line = items(answer).find((item) => (item["variant"] as Json)["id"] === idOf(hisense));
  return (line?.["counts"] as Json | undefined) ?? {};
}

/** The line's movements' reasons, oldest first. */
async function reasons(at: Shop): Promise<string[]> {
  const rows = await kit.sql<{ reason: string }[]>`
    SELECT reason FROM app.stock_move WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)}
    ORDER BY version_after`;
  return rows.map((row) => row.reason);
}

/** What a refused handover must leave as it was: the line, the reservation, its code, its request, the receipts. */
async function untouched(at: Shop, reservationId: string) {
  const line = await kit.sql<Json[]>`
    SELECT on_hand, free, reserved, pooled, uncovered, version FROM app.branch_stock
    WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} AND condition = 'new'`;
  const [row] = await kit.sql<Json[]>`
    SELECT r.state, r.version, i.state AS intent_state,
           (SELECT pg_catalog.count(*)::int4 FROM app.pickup_credential c
            WHERE c.reservation_id = r.id AND c.voided_at IS NULL) AS current_codes,
           (SELECT pg_catalog.count(*)::int4 FROM app.redemption d WHERE d.reservation_id = r.id) AS redemptions
    FROM app.reservation r JOIN app.intent i ON i.id = r.intent_id WHERE r.id = ${reservationId}`;
  return { line, reasons: await reasons(at), row };
}

/** The purchase's attempts at the handover, kept: who and when, never the code. */
async function attempts(purchaseId: string): Promise<Json[]> {
  return kit.sql<Json[]>`
    SELECT purchase_id, branch_id, user_id FROM app.pickup_attempt WHERE purchase_id = ${purchaseId}
    ORDER BY attempted_at, id COLLATE "C"`;
}

/** The backends waiting on `pid`'s locks. */
async function waitingOn(pids: readonly number[], count: number): Promise<number[]> {
  for (let look = 0; ; look += 1) {
    const rows = await kit.sql<{ pid: number }[]>`
      SELECT pid FROM pg_catalog.pg_stat_activity
      WHERE pg_catalog.pg_blocking_pids(pid) && ${[...pids]}::int[]`;
    if (rows.length >= count) return rows.map((row) => row.pid);
    if (look === 250) throw new Error("purchases: fewer than expected waited on the locks");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Runs `first` while another transaction holds `lock`, then `second` once `first` waits on it, and lets both
 * go once `second` waits too: each waits in the order it came (T24's locks), so `first` takes the lock first.
 */
async function inTurn<A, B>(
  lock: (tx: TransactionSql) => Promise<unknown>,
  first: () => Promise<A>,
  second: () => Promise<B>,
): Promise<[A, B]> {
  let firstDone: Promise<A> | undefined;
  let secondDone: Promise<B> | undefined;
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    firstDone = first();
    const waiting = await waitingOn([me?.pid ?? 0], 1);
    secondDone = second();
    await waitingOn([me?.pid ?? 0, ...waiting], 2);
  });
  if (firstDone === undefined || secondDone === undefined) throw new Error("purchases: the requests didn't start");
  return Promise.all([firstDone, secondDone]);
}

const BRANCH_PURCHASE_KEYS = [
  "id",
  "reference",
  "state",
  "branch",
  "product",
  "quantity",
  "amount_due_xof",
  "on_hold",
  "reservation_id",
  "deadline",
  "receipt",
  "server_time",
  "handed_over_by",
];

/** The contract's Receipt, in its order. */
const RECEIPT_KEYS = [
  "product",
  "quantity",
  "branch",
  "warranty_months",
  "fees",
  "total_xof",
  "paid_at_counter_xof",
  "paid_online_xof",
  "outstanding_xof",
  "counter_receipt_reference",
  "handed_over_at",
];

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  screens = await catalog.category(`Écrans ${tag}`);
  family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
  hisense = await catalog.variant(idOf(family), `Hisense 43 ${word("v")} ${tag}`, {
    attributes: [size(43), wifi(true)],
    conditions: ["new", "used"],
  });
  await switched("requests", "locality", city.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("redeemPurchase (M17; spec §4, §9, §14, §28; T22, T25, T46, T54; A10)", () => {
  it("hands over once: the receipt, the units off the shelf, the reservation collected and its code void, the request fulfilled, ids only in its event; a repeat answers the receipt", async () => {
    const { at, awa, intent, reservation, purchaseId, code } = await world();
    const desk = await cashier(at);
    const key = randomUUID();
    kit.clock.advance(60_000);
    const answer = await redeem(desk, purchaseId, redemption(at.branchId, code), key);
    expect(answer.statusCode, answer.body).toBe(201);
    const value = answer.json<Json>();
    expect(Object.keys(value)).toEqual(BRANCH_PURCHASE_KEYS);
    expect(Object.keys(value["receipt"] as Json)).toEqual(RECEIPT_KEYS);
    expect((value["receipt"] as Json)["fees"]).toEqual([FEE]);
    expect(value).toMatchObject({
      id: purchaseId,
      reference: reservation["reference"],
      state: "collected",
      branch: { id: at.branchId },
      product: { variant: { id: idOf(hisense) }, condition: "new", alternative: false },
      quantity: 1,
      amount_due_xof: 0,
      on_hold: false,
      reservation_id: idOf(reservation),
      deadline: reservation["deadline"],
      receipt: {
        product: { variant: { id: idOf(hisense) } },
        quantity: 1,
        branch: { id: at.branchId },
        warranty_months: 12,
        fees: [FEE],
        total_xof: TOTAL,
        paid_at_counter_xof: TOTAL,
        paid_online_xof: 0,
        outstanding_xof: 0,
        counter_receipt_reference: RECEIPT_NUMBER,
        handed_over_at: value["server_time"],
      },
      handed_over_by: "cashier",
    });
    // Neither the code nor the budget in the answer, its receipt or the event (T8, T13).
    expect(answer.body).not.toContain(code);
    expect(answer.body).not.toContain(String(BUDGET));
    // The units left the shelf through the ledger, once, recorded under the cashier's grant (T22).
    expect(await counts(at)).toEqual({ on_hand: 1, free: 1, reserved: 0, pooled: 0 });
    expect(await reasons(at)).toEqual(["received", "reserve", "handover"]);
    const moves = items(await call(kit, "GET", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access));
    expect(moves[0]).toMatchObject({
      reason: "handover",
      on_hand_delta: -1,
      free_delta: 0,
      reserved_delta: -1,
      pooled_delta: 0,
      recorded_by: { source: "branch" },
    });
    const [grant] = await kit.sql<{ id: string }[]>`SELECT id FROM app.staff_grant WHERE user_id = ${desk.id}`;
    expect((moves[0]?.["recorded_by"] as Json)["grant_id"]).toBe(grant?.id);
    // Its buyer's list dates its end by the handover.
    expect(items(await call(kit, "GET", "/v1/me/reservations", awa.access))).toMatchObject([
      { id: idOf(reservation), state: "collected", ended_at: value["server_time"] },
    ]);
    expect(value["server_time"]).not.toBe(reservation["created_at"]);
    // The reservation collected, nothing more to collect, its code void; the request fulfilled (spec §4).
    expect((await reservationOf(awa, idOf(reservation))).json<Json>()).toMatchObject({
      state: "collected",
      amount_due_xof: 0,
    });
    expect(
      (await call(kit, "GET", `/v1/reservations/${idOf(reservation)}/pickup-code`, awa.access)).json<Json>(),
    ).toMatchObject({
      code: "STATE_CONFLICT",
    });
    expect((await call(kit, "GET", `/v1/intents/${idOf(intent)}`, awa.access)).json<Json>()["state"]).toBe("fulfilled");
    // The offer bought stays reserved, to the buyer and to the branch, and its shop can't withdraw it.
    const offerId = reservation["offer_id"] as string;
    expect((await call(kit, "GET", `/v1/offers/${offerId}`, awa.access)).json<Json>()["state"]).toBe("reserved");
    const sold = await call(kit, "GET", `/v1/branches/${at.branchId}/offers/${offerId}`, at.owner.access);
    expect(sold.json<Json>()["state"]).toBe("reserved");
    const withdrawal = await call(
      kit,
      "POST",
      `/v1/branches/${at.branchId}/offers/${offerId}/withdrawal`,
      at.owner.access,
      {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": `"${String(sold.json<Json>()["version"])}"` },
      },
    );
    expect(withdrawal.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    // The receipt keeps the branch as it was named at the handover (T59): renamed since, the receipt isn't.
    await kit.sql`UPDATE app.branch SET name = ${`Renommée ${word("r")}`}, version = version + 1 WHERE id = ${at.branchId}`;
    // Its event names ids alone (T46).
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${purchaseId}`;
    expect(events).toEqual([
      {
        event_type: "purchase.redeemed",
        payload: {
          purchase_id: purchaseId,
          reservation_id: idOf(reservation),
          branch_id: at.branchId,
          intent_id: idOf(intent),
        },
      },
    ]);
    // The record for retries keeps the code's keyed digest, never the code (the contract's Redemption; T13).
    const [kept] = await kit.sql<{ text: string }[]>`
      SELECT row_to_json(x)::text AS text FROM app.idempotency_record x
      WHERE operation_id = 'redeemPurchase' AND idempotency_key = ${key}`;
    expect(kept?.text).toBeDefined();
    expect(kept?.text).not.toContain(code);
    // The same key answers the receipt again, a day later too (T25, T54).
    kit.clock.advance(DAY_MS);
    const later = await again(desk);
    const replay = await redeem(later, purchaseId, redemption(at.branchId, code), key);
    expect(replay.statusCode).toBe(201);
    expect(replay.body).toBe(answer.body);
    // Another key finds it handed over: STATE_CONFLICT, nothing more recorded.
    expect((await redeem(later, purchaseId, redemption(at.branchId, code))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
    expect(await reasons(at)).toEqual(["received", "reserve", "handover"]);
    // The buyer reads the receipt, never who confirmed it, and may review it (spec §20).
    const mine = await purchase(await again(awa), purchaseId);
    expect(mine.statusCode).toBe(200);
    expect(mine.json<Json>()).toMatchObject({ state: "collected", receipt: value["receipt"], reviewable: true });
    expect(mine.json<Json>()).not.toHaveProperty("handed_over_by");
  });

  /** The offer sold (or held) as its shop, its buyer, its shop's list, lead and Accueil read it now. */
  async function everyReader(at: Seller, awa: Person, intentId: string, offerId: string) {
    const shop = `/v1/branches/${at.branchId}`;
    const [own, bought, list, lead, dashboard] = await Promise.all([
      call(kit, "GET", `${shop}/offers/${offerId}`, at.owner.access),
      call(kit, "GET", `/v1/offers/${offerId}`, awa.access),
      call(kit, "GET", `${shop}/offers`, at.owner.access),
      call(kit, "GET", `${shop}/leads/${intentId}`, at.owner.access),
      call(kit, "GET", `${shop}/dashboard`, at.owner.access),
    ]);
    const stateOf = (rows: unknown) => (rows as Json[]).find((row) => row["id"] === offerId)?.["state"];
    return {
      shop: own.json<Json>()["state"],
      accepted_at: own.json<Json>()["accepted_at"],
      buyer: bought.json<Json>()["state"],
      list: stateOf(list.json<Json>()["items"]),
      lead: stateOf(lead.json<Json>()["offers"]),
      to_reconfirm: dashboard.json<Json>()["offers_to_reconfirm"],
    };
  }

  /** The offer's shop sends its next version, answering the request's `revision`. */
  const revised = (at: Seller, offerId: string, version: number, intent: Json, price: number) =>
    call(kit, "POST", `/v1/branches/${at.branchId}/offers/${offerId}/revisions`, at.owner.access, {
      payload: {
        intent_revision: intent["revision"],
        quantity: 1,
        unit_price_xof: price,
        fees: [FEE],
        valid_until: intent["expires_at"],
        warranty_months: 12,
      },
      headers: { ...keyed(randomUUID()), "if-match": `"${String(version)}"` },
    });

  /** Its buyer opens the request again, or closes it (B08). */
  async function changed(who: Person, intentId: string, operation: "renewal" | "closure"): Promise<Json> {
    const read = (await call(kit, "GET", `/v1/intents/${intentId}`, who.access)).json<Json>();
    return made(
      await call(kit, "POST", `/v1/intents/${intentId}/${operation}`, who.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": `"${String(read["version"])}"` },
      }),
    );
  }

  it("opens again for another unit (spec §4): the offer sold waits for its shop, then sells again; until then it stays reserved, and isn't revised", async () => {
    const { at, awa, intent, reservation, purchaseId, code } = await world(2);
    const offerId = reservation["offer_id"] as string;
    const readers = () => everyReader(at, awa, idOf(intent), offerId);
    const reserved1 = {
      ...{ shop: "reserved", buyer: "reserved", list: "reserved", lead: "reserved", to_reconfirm: 0 },
      accepted_at: reservation["created_at"],
    };
    // Held, then sold: reserved for everyone, its shop reads when it was accepted, and it isn't revised (spec §5).
    expect(await readers()).toEqual(reserved1);
    expect((await revised(at, offerId, 1, intent, PRICE)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    const desk = await cashier(at);
    made(await redeem(desk, purchaseId, redemption(at.branchId, code)));
    expect(await readers()).toEqual(reserved1);
    expect((await revised(at, offerId, 1, intent, PRICE)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    // Opened again by its buyer: a new revision, which every earlier offer waits for, the one sold too (T26);
    // its shop no longer reads that it was accepted.
    const reopened = await changed(awa, idOf(intent), "renewal");
    expect(reopened).toMatchObject({ state: "active", revision: 2 });
    expect(await readers()).toEqual({
      ...{ shop: "to_reconfirm", buyer: "to_reconfirm", list: "to_reconfirm", lead: "to_reconfirm", to_reconfirm: 1 },
      accepted_at: undefined,
    });
    // The version sold can't be reserved again (T27).
    const stale = await call(kit, "POST", "/v1/reservations", awa.access, {
      payload: {
        source: { type: "offer", offer_id: offerId, offer_version: 1 },
        branch_id: at.branchId,
        variant_id: idOf(hisense),
        quantity: 1,
        accepted_total_xof: TOTAL,
      },
      headers: keyed(randomUUID()),
    });
    expect(stale.json<Json>()["code"]).toBe("OFFER_STALE");
    // Reconfirmed at another price: sent, the version sold beside it, and its buyer can reserve another unit.
    const second = made(await revised(at, offerId, 1, reopened, PRICE - 5_000));
    expect(second).toMatchObject({
      version: 2,
      state: "sent",
      intent_revision: 2,
      total_xof: TOTAL - 5_000,
      previous: { version: 1, unit_price_xof: PRICE, total_xof: TOTAL, warranty_months: 12 },
    });
    expect(second).not.toHaveProperty("accepted_at");
    expect(await readers()).toEqual({
      ...{ shop: "sent", buyer: "active", list: "sent", lead: "sent", to_reconfirm: 0 },
      accepted_at: undefined,
    });
    kit.clock.advance(60_000);
    const another = await reserved(awa, (await call(kit, "GET", `/v1/offers/${offerId}`, awa.access)).json<Json>());
    expect(another["created_at"]).not.toBe(reservation["created_at"]);
    expect(await readers()).toEqual({ ...reserved1, accepted_at: another["created_at"] });
    made(
      await redeem(
        desk,
        another["purchase_id"] as string,
        redemption(at.branchId, await codeOf(awa, another), { expected_balance_xof: TOTAL - 5_000 }),
      ),
    );
    expect(await readers()).toEqual({ ...reserved1, accepted_at: another["created_at"] });
    // Two units sold, each once, on two receipts (T22).
    expect(await reasons(at)).toEqual(["received", "reserve", "handover", "reserve", "handover"]);
    expect(await counts(at)).toEqual({ on_hand: 0, free: 0, reserved: 0, pooled: 0 });
    expect(items(await myPurchases(awa)).map((one) => one["state"])).toEqual(["collected", "collected"]);
  });

  it("its last unit sold, the offer reads withdrawn once the request is open again, until its shop has another; closed since, it reads as sold", async () => {
    const { at, awa, intent, reservation, purchaseId, code } = await world(1);
    const offerId = reservation["offer_id"] as string;
    const readers = async () => {
      const { shop, buyer } = await everyReader(at, awa, idOf(intent), offerId);
      return { shop, buyer };
    };
    made(await redeem(at.owner, purchaseId, redemption(at.branchId, code)));
    const reopened = await changed(awa, idOf(intent), "renewal");
    expect(await readers()).toEqual({ shop: "withdrawn", buyer: "withdrawn" });
    expect((await revised(at, offerId, 1, reopened, PRICE)).json<Json>()).toMatchObject({
      code: "STOCK_CONFLICT",
      available: 0,
    });
    made(await recorded(at, { reason: "received", quantity: 1 }));
    expect(await readers()).toEqual({ shop: "to_reconfirm", buyer: "to_reconfirm" });
    await changed(awa, idOf(intent), "closure");
    expect(await readers()).toEqual({ shop: "reserved", buyer: "expired" });
  });

  it("once its request is open again, the offer sold may be withdrawn, and the sale stands; past its validity it reads expired", async () => {
    const { at, awa, intent, reservation, purchaseId, code } = await world(2);
    const offerId = reservation["offer_id"] as string;
    made(await redeem(at.owner, purchaseId, redemption(at.branchId, code)));
    // Past the offer's validity, which is its request's expiry; then its buyer opens the request again.
    kit.clock.advance(8 * DAY_MS);
    const buyerNow = await again(awa);
    const shopNow = { ...at, owner: await again(at.owner) };
    const readers = () => everyReader(shopNow, buyerNow, idOf(intent), offerId);
    expect(await readers()).toMatchObject({ shop: "reserved", buyer: "reserved" });
    await changed(buyerNow, idOf(intent), "renewal");
    expect(await readers()).toMatchObject({ shop: "expired", buyer: "expired" });
    const withdrawn = made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/offers/${offerId}/withdrawal`, shopNow.owner.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    expect(withdrawn["state"]).toBe("withdrawn");
    // Withdrawn for good, whatever its request does next.
    await changed(buyerNow, idOf(intent), "closure");
    expect(await readers()).toMatchObject({ shop: "withdrawn", buyer: "withdrawn", accepted_at: undefined });
    expect((await purchase(buyerNow, purchaseId)).json<Json>()).toMatchObject({ state: "collected", reviewable: true });
    expect((await reservationOf(buyerNow, idOf(reservation))).json<Json>()["state"]).toBe("collected");
  });

  /** The shop's registration, `action` applied at the version it has (Mes produits): as it reads after. */
  async function product(at: Seller, action: "pause" | "resume"): Promise<Seller> {
    const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
      payload: {
        changes: [{ action, registration_id: idOf(at.registration), expected_version: at.registration["version"] }],
        confirmed: true,
      },
      headers: keyed(randomUUID()),
    });
    const [changed] = answer.json<Json>()["results"] as Json[];
    if (changed?.["outcome"] !== "changed") throw new Error(`purchases: the ${action} answered ${answer.body}`);
    return { ...at, registration: changed["registration"] as Json };
  }

  const declined = async (who: Person, offerId: string, version = 1) =>
    call(kit, "POST", `/v1/offers/${offerId}/decline`, who.access, {
      payload: {},
      headers: { ...keyed(randomUUID()), "if-match": `"${String(version)}"` },
    });

  it("still hands over what was reserved at an address Studio must now check by itself: told of no new request, its sale goes on, in the zone it was made in (FQ146, T59, T65)", async () => {
    const { at, awa, intent, purchaseId, code } = await world(2);
    const zone = (intent["zones"] as Json[])[0] as Json;
    // As though it had been added after its shop's file was sent: it sold before Studio's check of each address began.
    await kit.sql.begin((tx) =>
      unkept(
        tx,
        ["branch"],
        () => tx`UPDATE app.branch SET created_at = created_at + interval '1 second',
                                       updated_at = updated_at + interval '1 second' WHERE id = ${at.branchId}`,
      ),
    );
    const [stands] = await kit.sql<{ state: string | null; open: boolean }[]>`
      SELECT app.branch_check_state(${at.branchId}) AS state, app.branch_published(${at.branchId}) AS open`;
    expect(stands).toEqual({ state: "to_send", open: false });
    const ben = await shopper([zone["id"] as string]);
    await expect(published(ben)).rejects.toThrow("NO_ELIGIBLE_BRANCH");
    const elsewhere = await patchBranch(kit, at.owner.access, at.branchId, { zone_id: (await area()).id });
    expect([elsewhere.statusCode, elsewhere.json<Json>()]).toMatchObject([409, { code: "STATE_CONFLICT" }]);
    expect(made(await redeem(at.owner, purchaseId, redemption(at.branchId, code)))).toMatchObject({
      state: "collected",
    });
    expect((await call(kit, "GET", `/v1/purchases/${purchaseId}`, awa.access)).json<Json>()).toMatchObject({
      state: "collected",
    });
  });

  it("never tells a shop that no longer answers the request that its buyer came back: its offer sold, lead, list and Accueil read the same to the byte, it isn't withdrawn, nor declined (T65; FQ69)", async () => {
    // Its product paused since the sale, or its shop no longer allowed to answer, its product still in Mes produits.
    for (const lost of ["product", "activity"] as const) {
      const { at, awa, intent, reservation, purchaseId, code } = await world(2);
      const offerId = reservation["offer_id"] as string;
      made(await redeem(at.owner, purchaseId, redemption(at.branchId, code)));
      // Another shop of the zone still answers the request, so its buyer can open it again.
      await seller(((intent["zones"] as Json[])[0] as Json)["id"] as string, 1);
      const paused = lost === "product" ? await product(at, "pause") : at;
      if (lost === "activity") await verify(kit, at.merchantId, "approved", ["confirm_daily_prices", "offer_plans"]);
      const shop = `/v1/branches/${at.branchId}`;
      const surfaces = ["offers", `offers/${offerId}`, "leads", `leads/${idOf(intent)}`, "dashboard"];
      const read = () =>
        Promise.all(surfaces.map(async (path) => (await call(kit, "GET", `${shop}/${path}`, at.owner.access)).body));
      const sold = await read();
      expect(JSON.parse(sold[1] ?? "")).toMatchObject({ state: "reserved", accepted_at: reservation["created_at"] });
      const refusals = async () => {
        const withdrawal = await call(kit, "POST", `${shop}/offers/${offerId}/withdrawal`, at.owner.access, {
          payload: {},
          headers: { ...keyed(randomUUID()), "if-match": '"1"' },
        });
        return [withdrawal, await declined(awa, offerId)].map((answer) => answer.json<Json>()["code"]);
      };
      expect(await refusals(), lost).toEqual(["STATE_CONFLICT", "STATE_CONFLICT"]);
      for (const operation of ["renewal", "closure"] as const) {
        await changed(awa, idOf(intent), operation);
        expect(await read(), `${lost}, ${operation}`).toEqual(sold);
        expect(await refusals(), `${lost}, ${operation}`).toEqual(["STATE_CONFLICT", "STATE_CONFLICT"]);
      }
      // Its product back, or its permission, on the request closed: the buyer reads the offer expired, one they
      // could decline had it never sold, and its shop would read by that that the request had opened again.
      if (lost === "product") await product(paused, "resume");
      else await verify(kit, at.merchantId, "approved", ACTIVITIES);
      expect((await call(kit, "GET", `/v1/offers/${offerId}`, awa.access)).json<Json>()["state"]).toBe("expired");
      expect(await refusals(), lost).toEqual(["STATE_CONFLICT", "STATE_CONFLICT"]);
      expect(await read(), lost).toEqual(sold);
      const events = await kit.sql`
        SELECT 1 FROM app.outbox_event WHERE aggregate_id = ${offerId} AND event_type <> 'offer.sent'`;
      expect(events, lost).toEqual([]);
    }
  });

  it("reads a sold offer as any earlier one to a shop the open request reaches through another product: withdrawn while paused, ended once its terms leave it (FQ83)", async () => {
    const zone = await area();
    const at = await seller(zone.id, 2);
    const used = made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
        payload: {
          selections: [{ variant_id: idOf(hisense), condition: "used", availability: "available" }],
          confirmed: true,
        },
        headers: keyed(randomUUID()),
      }),
    );
    const other = ((used["results"] as Json[])[0] as Json)["registration"] as Json;
    const awa = await shopper([zone.id]);
    const intent = await published(awa, { condition: "either" });
    const reservation = await reserved(awa, await offered(intent, at));
    const offerId = reservation["offer_id"] as string;
    const code = await codeOf(awa, reservation);
    made(await redeem(at.owner, reservation["purchase_id"] as string, redemption(at.branchId, code)));
    const paused = await product(at, "pause");
    const readers = () => everyReader(at, awa, idOf(intent), offerId);
    expect(await readers()).toMatchObject({ shop: "reserved", buyer: "reserved", lead: "reserved" });
    // Open again to it, from its used one alone: its lead is open, and its offer sold no longer reads taken.
    const reopened = await changed(awa, idOf(intent), "renewal");
    const lead = (
      await call(kit, "GET", `/v1/branches/${at.branchId}/leads/${idOf(intent)}`, at.owner.access)
    ).json<Json>();
    expect(lead).toMatchObject({ state: "open", matches: [{ registration_id: idOf(other) }] });
    const left = { buyer: "withdrawn", accepted_at: undefined, to_reconfirm: 0 };
    expect(await readers()).toMatchObject({ ...left, shop: "withdrawn", list: "withdrawn", lead: "withdrawn" });
    // Its new one back, the buyer now asks for a used one.
    await product(paused, "resume");
    expect(await readers()).toMatchObject({ shop: "to_reconfirm", buyer: "to_reconfirm", to_reconfirm: 1 });
    const edited = await call(kit, "PATCH", `/v1/intents/${idOf(intent)}`, awa.access, {
      payload: { condition: "used" },
      headers: { "if-match": `"${String(reopened["version"])}"` },
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(await readers()).toMatchObject({ ...left, shop: "ended", list: "ended", lead: "ended" });
    // The request closed, it reads as sold again.
    await changed(awa, idOf(intent), "closure");
    expect(await readers()).toMatchObject({ shop: "reserved", list: "reserved", lead: "reserved", buyer: "expired" });
  });

  it("a second unit's reservation cancelled, then lapsed before any release, leaves the offer to reserve again: the first sale never counts for it (T22, T27)", async () => {
    const { at, awa, intent, reservation, purchaseId, code } = await world(2);
    const offerId = reservation["offer_id"] as string;
    made(await redeem(at.owner, purchaseId, redemption(at.branchId, code)));
    made(await revised(at, offerId, 1, await changed(awa, idOf(intent), "renewal"), PRICE));
    const offer = async (who: Person) => (await call(kit, "GET", `/v1/offers/${offerId}`, who.access)).json<Json>();
    const states = async (shopNow: Seller, buyerNow: Person) => {
      const { shop, buyer, accepted_at } = await everyReader(shopNow, buyerNow, idOf(intent), offerId);
      return { shop, buyer, accepted_at };
    };
    const second = await reserved(awa, await offer(awa));
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(second)}/cancellation`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": `"${String(second["version"])}"` },
      }),
    );
    expect(await states(at, awa)).toEqual({ shop: "sent", buyer: "active", accepted_at: undefined });
    const third = await reserved(awa, await offer(awa));
    kit.clock.set(third["deadline"] as string);
    const buyerNow = await again(awa);
    const shopNow = { ...at, owner: await again(at.owner) };
    expect(await states(shopNow, buyerNow)).toEqual({ shop: "sent", buyer: "active", accepted_at: undefined });
    const fourth = await reserved(buyerNow, await offer(buyerNow));
    expect(await counts(shopNow)).toEqual({ on_hand: 1, free: 0, reserved: 1, pooled: 0 });
    made(
      await redeem(
        shopNow.owner,
        fourth["purchase_id"] as string,
        redemption(at.branchId, await codeOf(buyerNow, fourth)),
      ),
    );
    expect(await counts(shopNow)).toEqual({ on_hand: 0, free: 0, reserved: 0, pooled: 0 });
    expect(await states(shopNow, buyerNow)).toEqual({
      shop: "reserved",
      buyer: "reserved",
      accepted_at: fourth["created_at"],
    });
  });

  it("another shop sells the next unit: the first shop's offer reads as sold meanwhile, and both wait for their shop once the request opens again (T26)", async () => {
    const zone = await area();
    const [first, second] = [await seller(zone.id, 2), await seller(zone.id, 2)];
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const [one, two] = [idOf(await offered(intent, first)), idOf(await offered(intent, second))];
    const sell = async (at: Seller, offerId: string) => {
      const offer = (await call(kit, "GET", `/v1/offers/${offerId}`, awa.access)).json<Json>();
      const held = await reserved(awa, offer);
      const during = await states();
      // Another offer holds the request, so to its shop the one sold before still is: it can't be declined (T65).
      if (offerId === two) expect((await declined(awa, one)).json<Json>()["code"]).toBe("STATE_CONFLICT");
      made(await redeem(at.owner, held["purchase_id"] as string, redemption(at.branchId, await codeOf(awa, held))));
      return during;
    };
    const states = async () => {
      const [a, b] = await Promise.all([
        everyReader(first, awa, idOf(intent), one),
        everyReader(second, awa, idOf(intent), two),
      ]);
      return [a.shop, a.buyer, b.shop, b.buyer];
    };
    await sell(first, one);
    const reopened = await changed(awa, idOf(intent), "renewal");
    made(await revised(second, two, 1, reopened, PRICE));
    expect(await sell(second, two)).toEqual(["reserved", "to_reconfirm", "reserved", "reserved"]);
    expect(await states()).toEqual(["reserved", "expired", "reserved", "reserved"]);
    await changed(awa, idOf(intent), "renewal");
    expect(await states()).toEqual(["to_reconfirm", "to_reconfirm", "to_reconfirm", "to_reconfirm"]);
  });

  it("a renewal committed while a withdrawal waits on the offer sold: the withdrawal finds the request open again (T24)", async () => {
    const { at, awa, intent, reservation, purchaseId, code } = await world(2);
    const offerId = reservation["offer_id"] as string;
    made(await redeem(at.owner, purchaseId, redemption(at.branchId, code)));
    let withdrawal: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT 1 FROM app.offer WHERE id = ${offerId} FOR NO KEY UPDATE`;
      withdrawal = call(kit, "POST", `/v1/branches/${at.branchId}/offers/${offerId}/withdrawal`, at.owner.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      });
      await waitingOn([me?.pid ?? 0], 1);
      await changed(awa, idOf(intent), "renewal");
    });
    if (withdrawal === undefined) throw new Error("purchases: the withdrawal didn't start");
    expect(made(await withdrawal)).toMatchObject({ id: offerId, state: "withdrawn" });
  });

  it("tells its shop when an offer was accepted while it reads reserved, and only then: not once cancelled or lapsed, still while a case holds it (T1, T20)", async () => {
    const { at, awa, reservation } = await world(2);
    const offerId = reservation["offer_id"] as string;
    const read = async (who: Person) =>
      (await call(kit, "GET", `/v1/branches/${at.branchId}/offers/${offerId}`, who.access)).json<Json>();
    expect(await read(at.owner)).toMatchObject({ state: "reserved", accepted_at: reservation["created_at"] });
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": `"${String(reservation["version"])}"` },
      }),
    );
    const cancelled = await read(at.owner);
    expect(cancelled["state"]).toBe("sent");
    expect(cancelled).not.toHaveProperty("accepted_at");
    // Reserved again, and past its deadline, whatever the release has done.
    kit.clock.advance(60_000);
    const second = await reserved(awa, (await call(kit, "GET", `/v1/offers/${offerId}`, awa.access)).json<Json>());
    expect(await read(at.owner)).toMatchObject({ state: "reserved", accepted_at: second["created_at"] });
    kit.clock.set(second["deadline"] as string);
    const later = await again(at.owner);
    const lapsed = await read(later);
    expect(lapsed["state"]).toBe("sent");
    expect(lapsed).not.toHaveProperty("accepted_at");
    // A third, held by its buyer's case past its deadline.
    const buyerNow = await again(awa);
    const third = await reserved(
      buyerNow,
      (await call(kit, "GET", `/v1/offers/${offerId}`, buyerNow.access)).json<Json>(),
    );
    made(
      await call(kit, "POST", "/v1/support-cases", buyerNow.access, {
        payload: {
          kind: "pickup_problem",
          subject: { type: "reservation", id: idOf(third) },
          statement: "Le vendeur ne retrouve pas l'écran réservé.",
        },
        headers: keyed(randomUUID()),
      }),
    );
    kit.clock.set(new Date(Date.parse(third["deadline"] as string) + HOUR_MS).toISOString());
    expect(await read(await again(at.owner))).toMatchObject({ state: "reserved", accepted_at: third["created_at"] });
  });

  it("keeps on the receipt the warranty and the fees of the offer's version reserved, as the buyer and the counter read it (F49; spec §14; T72)", async () => {
    const zone = await area();
    const at = await seller(zone.id, 1);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const first = await offered(intent, at);
    // The offer's second version, before the reservation: another warranty, another fee.
    const fees = [FEE, { label: "Installation", amount_xof: 1_000 }];
    const total = PRICE + FEE.amount_xof + 1_000;
    const second = made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/offers/${idOf(first)}/revisions`, at.owner.access, {
        payload: {
          intent_revision: intent["revision"],
          quantity: intent["quantity"],
          unit_price_xof: PRICE,
          fees,
          valid_until: intent["expires_at"],
          warranty_months: 6,
        },
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    expect(second).toMatchObject({ version: 2, warranty_months: 6, total_xof: total });
    const reservation = await reserved(awa, second);
    const purchaseId = reservation["purchase_id"] as string;
    const desk = await cashier(at);
    const handed = made(
      await redeem(
        desk,
        purchaseId,
        redemption(at.branchId, await codeOf(awa, reservation), { expected_balance_xof: total }),
      ),
    );
    const receipt = handed["receipt"] as Json;
    expect(Object.keys(receipt)).toEqual(RECEIPT_KEYS);
    expect(receipt).toMatchObject({ warranty_months: 6, total_xof: total, paid_at_counter_xof: total });
    expect(receipt["fees"]).toEqual(fees);
    // Both sides read the same receipt, at the counter and in Moi.
    expect((await atCounter(desk, at.branchId, purchaseId)).json<Json>()["receipt"]).toEqual(receipt);
    expect((await purchase(awa, purchaseId)).json<Json>()["receipt"]).toEqual(receipt);
  });

  it("is the owner's and a cashier's: a manager and a clerk FORBIDDEN before the purchase is looked up, another shop's staff and the buyer NOT_FOUND, a guest UNAUTHENTICATED; nothing written", async () => {
    const { zone, at, awa, reservation, purchaseId, code } = await world();
    const other = await seller(zone.id, 1);
    const before = await untouched(at, idOf(reservation));
    const body = redemption(at.branchId, code);
    for (const who of [await manager(at), await clerk(at)]) {
      expect((await redeem(who, purchaseId, body)).json<Json>()).toMatchObject({ code: "FORBIDDEN" });
      // Before the purchase is looked up: one that isn't there answers the same.
      expect((await redeem(who, "pur_none", body)).json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    }
    for (const who of [other.owner, await cashier(other), awa]) {
      expect((await redeem(who, purchaseId, body)).json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    }
    expect((await redeem(undefined, purchaseId, body)).json<Json>()).toMatchObject({ code: "UNAUTHENTICATED" });
    // A cashier of another branch naming their own branch: the purchase isn't there (T7).
    const elsewhere = await cashier(other);
    const there = await redeem(elsewhere, purchaseId, redemption(other.branchId, code));
    expect(there.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    expect(refusalOf(there)).toBe(refusalOf(await redeem(elsewhere, "pur_none", redemption(other.branchId, code))));
    expect(await untouched(at, idOf(reservation))).toEqual(before);
    expect(await attempts(purchaseId)).toEqual([]);
    // The owner may.
    expect((await redeem(at.owner, purchaseId, body)).statusCode).toBe(201);
    expect((await atCounter(at.owner, at.branchId, purchaseId)).json<Json>()["handed_over_by"]).toBe("owner");
  });

  it("refuses in the contract's order, writing nothing: the key, the amount, the receipt number, the shelf, a wrong and a replaced code alike", async () => {
    const { at, awa, reservation, purchaseId, code } = await world();
    const desk = await cashier(at);
    const before = await untouched(at, idOf(reservation));
    // Without a key: the policy first, then the header named.
    expect((await redeem(desk, purchaseId, redemption(at.branchId, code), null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    expect((await redeem(desk, "pur_none", redemption(at.branchId, code), null)).json<Json>()).toMatchObject({
      code: "NOT_FOUND",
    });
    // Another amount: BALANCE_CHANGED, before the code is compared (a wrong code too).
    expect(
      (
        await redeem(desk, purchaseId, redemption(at.branchId, "000000", { expected_balance_xof: TOTAL - 1 }))
      ).json<Json>(),
    ).toMatchObject({ code: "BALANCE_CHANGED" });
    // Money due without the shop's receipt number.
    const bare: Record<string, unknown> = { ...redemption(at.branchId, code) };
    delete bare.counter_receipt_reference;
    expect((await redeem(desk, purchaseId, bare)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "counter_receipt_reference",
    });
    // A wrong code and a replaced one answer alike (T25).
    const wrong = await redeem(desk, purchaseId, redemption(at.branchId, code === "000000" ? "000001" : "000000"));
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json<Json>()).toMatchObject({ code: "PICKUP_CODE_REFUSED" });
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/pickup-code-reissues`, awa.access, {
        payload: {},
        headers: keyed(randomUUID()),
      }),
    );
    const replaced = await redeem(desk, purchaseId, redemption(at.branchId, code));
    expect(replaced.statusCode).toBe(422);
    expect(refusalOf(replaced)).toBe(refusalOf(wrong));
    expect(await untouched(at, idOf(reservation))).toEqual(before);
    // Each attempt that reached the code was kept: two; the refusals before it (the key, the amount, the
    // receipt number) count none, so a mistyped amount never uses up the buyer's attempts.
    expect(await attempts(purchaseId)).toHaveLength(2);
    // The new code works.
    expect((await redeem(desk, purchaseId, redemption(at.branchId, await codeOf(awa, reservation)))).statusCode).toBe(
      201,
    );
  });

  it("a cancelled purchase STATE_CONFLICT; one past its deadline STATE_CONFLICT at it, whatever the release has done (T1)", async () => {
    const { zone, at, awa, reservation, purchaseId, code } = await world();
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    const desk = await cashier(at);
    expect((await redeem(desk, purchaseId, redemption(at.branchId, code))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
    // In the contract's order: cancelled before another amount, and nothing counted.
    expect(
      (await redeem(desk, purchaseId, redemption(at.branchId, code, { expected_balance_xof: 1 }))).json<Json>(),
    ).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await attempts(purchaseId)).toEqual([]);
    expect((await atCounter(desk, at.branchId, purchaseId)).json<Json>()).toMatchObject({
      state: "cancelled",
      amount_due_xof: 0,
    });
    // A second purchase: ready a microsecond before its deadline, refused at it, nothing released yet.
    const next = await bought(at, zone.id);
    const deadline = Date.parse(next.reservation["deadline"] as string);
    kit.clock.set(new Date(deadline - 1).toISOString());
    const late = await cashier(at);
    expect((await atCounter(late, at.branchId, next.purchaseId)).json<Json>()["state"]).toBe("ready");
    kit.clock.set(new Date(deadline).toISOString());
    const after = await cashier(at);
    const before = await untouched(at, idOf(next.reservation));
    expect((await redeem(after, next.purchaseId, redemption(at.branchId, next.code))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
    expect(await untouched(at, idOf(next.reservation))).toEqual(before);
    expect((await atCounter(after, at.branchId, next.purchaseId)).json<Json>()).toMatchObject({
      state: "cancelled",
      amount_due_xof: 0,
    });
  });

  it("one a case holds: PURCHASE_ON_HOLD before another amount or a wrong code, ready past its deadline, on M16's on_hold view; nothing written or counted", async () => {
    const { awa, at, reservation, purchaseId, code } = await world();
    // Its buyer's pickup problem holds it (slice 8): the reservation held, its request reserved without end.
    made(
      await call(kit, "POST", "/v1/support-cases", awa.access, {
        payload: {
          kind: "pickup_problem",
          subject: { type: "reservation", id: idOf(reservation) },
          statement: "Le vendeur ne retrouve pas l'écran réservé.",
        },
        headers: keyed(randomUUID()),
      }),
    );
    kit.clock.set(new Date(Date.parse(reservation["deadline"] as string) + HOUR_MS).toISOString());
    // Past its deadline it's still held: its buyer's list gives it no end.
    const [held] = items(await call(kit, "GET", "/v1/me/reservations", (await again(awa)).access));
    expect(held).toMatchObject({ id: idOf(reservation), state: "reserved", on_hold: true });
    expect(held).not.toHaveProperty("ended_at");
    const desk = await cashier(at);
    const before = await untouched(at, idOf(reservation));
    for (const body of [
      redemption(at.branchId, code),
      redemption(at.branchId, code === "000000" ? "000001" : "000000", { expected_balance_xof: 1 }),
    ]) {
      expect((await redeem(desk, purchaseId, body)).json<Json>()).toMatchObject({ code: "PURCHASE_ON_HOLD" });
    }
    expect(await untouched(at, idOf(reservation))).toEqual(before);
    expect(await attempts(purchaseId)).toEqual([]);
    expect((await atCounter(desk, at.branchId, purchaseId)).json<Json>()).toMatchObject({
      state: "ready",
      on_hold: true,
    });
    expect(items(await board(desk, at.branchId, "?view=on_hold")).map((item) => item["id"])).toEqual([purchaseId]);
    expect(items(await board(desk, at.branchId, "?view=ready"))).toEqual([]);
  });

  it("one of more pieces than a count found left on the shelf: refused, and nothing moves; handed over once they're back (T22, T25)", async () => {
    const zone = await area();
    const at = await seller(zone.id, 2);
    const { reservation, purchaseId, code } = await bought(at, zone.id, { quantity: 2, max_total_xof: 3 * BUDGET });
    const desk = await cashier(at);
    const handing = () =>
      redeem(desk, purchaseId, redemption(at.branchId, code, { expected_balance_xof: reservation["amount_due_xof"] }));
    made(await recorded(at, { reason: "discrepancy", quantity: 1, note: "Un écran introuvable" }));
    const before = [await untouched(at, idOf(reservation)), await counts(at), await reasons(at)];
    expect(before[1]).toMatchObject({ on_hand: 1, reserved: 2 });
    const refused = await handing();
    expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
    expect([await untouched(at, idOf(reservation)), await counts(at), await reasons(at)]).toEqual(before);
    // It took its turn, as any attempt that isn't refused before the code (T13).
    expect(await attempts(purchaseId)).toHaveLength(1);
    made(await recorded(at, { reason: "received", quantity: 1 }));
    const done = await handing();
    expect(done.statusCode, done.body).toBe(201);
    expect(await counts(at)).toMatchObject({ on_hand: 0, reserved: 0 });
  });

  it("releases the line's lapsed holds first, then hands over (A05)", async () => {
    const zone = await area();
    const at = await seller(zone.id, 2);
    const first = await bought(at, zone.id);
    kit.clock.advance(2 * HOUR_MS);
    const second = await bought(at, zone.id);
    kit.clock.set(new Date(Date.parse(first.reservation["deadline"] as string)).toISOString());
    const desk = await cashier(at);
    const answer = await redeem(desk, second.purchaseId, redemption(at.branchId, second.code));
    expect(answer.statusCode, answer.body).toBe(201);
    expect(await reasons(at)).toEqual(["received", "reserve", "reserve", "release", "handover"]);
    const owner = { ...at, owner: await again(at.owner) };
    expect(await counts(owner)).toEqual({ on_hand: 1, free: 1, reserved: 0, pooled: 0 });
  });
});

describe("the attempts at the handover: throttled and kept (spec §14; T7, T13, T25)", () => {
  it("takes 5 per purchase in 15 minutes, each that reached the code counted, then RATE_LIMITED with the seconds left and nothing kept; the window passes; a mistyped amount counts none; a replay is never limited", async () => {
    const { at, purchaseId, code } = await world();
    const desk = await cashier(at);
    // A mistyped amount, three times: refused before the code, nothing counted.
    for (let i = 0; i < 3; i += 1) {
      expect(
        (
          await redeem(desk, purchaseId, redemption(at.branchId, code, { expected_balance_xof: TOTAL + 1 }))
        ).json<Json>(),
      ).toMatchObject({ code: "BALANCE_CHANGED" });
    }
    expect(await attempts(purchaseId)).toEqual([]);
    const wrong = redemption(at.branchId, code === "000000" ? "000001" : "000000");
    for (let i = 0; i < 5; i += 1) {
      expect((await redeem(desk, purchaseId, wrong)).json<Json>()).toMatchObject({ code: "PICKUP_CODE_REFUSED" });
      kit.clock.advance(MINUTE_MS);
    }
    const limited = await redeem(desk, purchaseId, redemption(at.branchId, code));
    expect(limited.statusCode).toBe(429);
    // The first attempt was 5 minutes ago: 10 minutes left.
    expect(limited.json<Json>()["retry_after_seconds"]).toBe(10 * 60);
    // The limit guards the code alone: a mistyped amount still answers as it is.
    expect(
      (await redeem(desk, purchaseId, redemption(at.branchId, code, { expected_balance_xof: 1 }))).json<Json>(),
    ).toMatchObject({ code: "BALANCE_CHANGED" });
    expect(await attempts(purchaseId)).toHaveLength(5);
    // Once the first attempt leaves the window, one more is taken.
    kit.clock.advance(10 * MINUTE_MS + 1);
    const desk2 = await again(desk);
    const key = randomUUID();
    const answer = await redeem(desk2, purchaseId, redemption(at.branchId, code), key);
    expect(answer.statusCode, answer.body).toBe(201);
    // Handed over, another key finds it so, before the code, counting nothing; the key answered replays.
    expect((await redeem(desk2, purchaseId, redemption(at.branchId, code))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
    const replay = await redeem(desk2, purchaseId, redemption(at.branchId, code), key);
    expect(replay.statusCode).toBe(201);
    expect(replay.body).toBe(answer.body);
    // Who tried, never the code.
    const kept = await attempts(purchaseId);
    expect(kept).toHaveLength(6);
    expect(new Set(kept.map((row) => row["user_id"]))).toEqual(new Set([desk.id]));
    expect(JSON.stringify(kept)).not.toContain(code);
  });

  it("a purchase at its limit answers another branch's staff, and another merchant's, as a missing one, counting nothing (T7)", async () => {
    const { zone, at, purchaseId, code } = await world();
    const desk = await cashier(at);
    const wrong = redemption(at.branchId, code === "000000" ? "000001" : "000000");
    for (let i = 0; i < 5; i += 1) await redeem(desk, purchaseId, wrong);
    expect((await redeem(desk, purchaseId, wrong)).statusCode).toBe(429);
    const other = await seller(zone.id, 1);
    for (const who of [await cashier(other), other.owner]) {
      const there = await redeem(who, purchaseId, redemption(other.branchId, code));
      expect(there.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
      expect(refusalOf(there)).toBe(refusalOf(await redeem(who, "pur_none", redemption(other.branchId, code))));
    }
    expect(await attempts(purchaseId)).toHaveLength(5);
  });

  it("takes 30 failed ones per staff account across its purchases; its handovers don't count", async () => {
    const zone = await area();
    const at = await seller(zone.id, 3);
    const spent = await bought(at, zone.id);
    const first = await bought(at, zone.id);
    const second = await bought(at, zone.id);
    const desk = await cashier(at);
    // A handover counts nothing against the account.
    made(await redeem(desk, first.purchaseId, redemption(at.branchId, first.code)));
    // 29 failed attempts in the window, on another purchase: one more is taken.
    const plant = async (count: number) => {
      const now = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
      for (let i = 0; i < count; i += 1) {
        await kit.sql`
          INSERT INTO app.pickup_attempt (id, purchase_id, branch_id, user_id, request_id, attempted_at)
          VALUES (${`pat_${randomUUID()}`}, ${spent.purchaseId}, ${at.branchId}, ${desk.id},
                  ${`req_${randomUUID().replace(/-/gu, "").slice(0, 22)}`}, ${now})`;
      }
    };
    await plant(29);
    const wrong = redemption(at.branchId, second.code === "000000" ? "000001" : "000000");
    expect((await redeem(desk, second.purchaseId, wrong)).json<Json>()).toMatchObject({ code: "PICKUP_CODE_REFUSED" });
    // Now 30: RATE_LIMITED for the whole window, though the purchase has had one.
    const limited = await redeem(desk, second.purchaseId, redemption(at.branchId, second.code));
    expect(limited.statusCode).toBe(429);
    expect(limited.json<Json>()["retry_after_seconds"]).toBe(15 * 60);
    // A purchase that isn't the branch's answers NOT_FOUND first, as a missing one (T7).
    expect((await redeem(desk, "pur_none", redemption(at.branchId, second.code))).json<Json>()).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await attempts(second.purchaseId)).toHaveLength(1);
    // Another cashier of the branch has turns of their own.
    expect((await redeem(await cashier(at), second.purchaseId, redemption(at.branchId, second.code))).statusCode).toBe(
      201,
    );
  });

  it("counts concurrent attempts one at a time: of eight wrong codes at once, five are compared and three RATE_LIMITED", async () => {
    const { at, purchaseId, code } = await world();
    const desks = await Promise.all(Array.from({ length: 8 }, () => cashier(at)));
    const wrong = redemption(at.branchId, code === "000000" ? "000001" : "000000");
    const answers = await Promise.all(desks.map((desk) => redeem(desk, purchaseId, wrong)));
    const codes = answers.map((answer) => answer.json<Json>()["code"]).sort();
    expect(codes).toEqual(
      [...Array<string>(5).fill("PICKUP_CODE_REFUSED"), ...Array<string>(3).fill("RATE_LIMITED")].sort(),
    );
    expect(await attempts(purchaseId)).toHaveLength(5);
  });
});

describe("a line with an open stock exception (spec §9; slice 5's second part)", () => {
  it("hands over what the shelf holds, leaving the uncovered unit uncovered; refuses what it doesn't until units arrive; an exception opened after a handover doesn't name it", async () => {
    const zone = await area();
    const at = await seller(zone.id, 2);
    const first = await bought(at, zone.id);
    const second = await bought(at, zone.id);
    // One unit broken: free stock is zero, so the promise is uncovered (on hand 1, reserved 2, uncovered 1).
    made(await recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran fissuré" }));
    expect(await counts(at)).toEqual({ on_hand: 1, free: 0, reserved: 2, pooled: 0, uncovered: 1 });
    const desk = await cashier(at);
    expect((await redeem(desk, first.purchaseId, redemption(at.branchId, first.code))).statusCode).toBe(201);
    expect(await counts(at)).toEqual({ on_hand: 0, free: 0, reserved: 1, pooled: 0, uncovered: 1 });
    // The second can't leave a shelf that holds nothing: refused, nothing written.
    const before = await untouched(at, idOf(second.reservation));
    expect((await redeem(desk, second.purchaseId, redemption(at.branchId, second.code))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
    expect(await untouched(at, idOf(second.reservation))).toEqual(before);
    // A unit received covers it; the exception closes; the handover goes ahead.
    made(await recorded(at, { reason: "received", quantity: 1 }));
    expect(await counts(at)).toEqual({ on_hand: 1, free: 0, reserved: 1, pooled: 0 });
    expect((await redeem(desk, second.purchaseId, redemption(at.branchId, second.code))).statusCode).toBe(201);
    // A third reservation, then a discrepancy uncovers it: the exception names it alone, not the handed over.
    made(await recorded(at, { reason: "received", quantity: 1 }));
    const third = await bought(at, zone.id);
    made(await recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran tombé" }));
    const opened = await kit.sql<{ reservations: string[] }[]>`
      SELECT ARRAY(SELECT x.reservation_id FROM app.stock_exception_reservation x WHERE x.exception_id = e.id) AS reservations
      FROM app.stock_exception e WHERE e.branch_id = ${at.branchId} AND e.closed_at IS NULL`;
    expect(opened).toEqual([{ reservations: [idOf(third.reservation)] }]);
  });
});

describe("the races the handover's locks settle (T24; ADR-042)", () => {
  it("two handovers of one purchase with two keys: one receipt, one STATE_CONFLICT", async () => {
    const { at, reservation, purchaseId, code } = await world();
    const one = await cashier(at);
    const two = await cashier(at);
    const [a, b] = await inTurn(
      (tx) => tx`SELECT 1 FROM app.reservation WHERE id = ${idOf(reservation)} FOR NO KEY UPDATE`,
      () => redeem(one, purchaseId, redemption(at.branchId, code)),
      () => redeem(two, purchaseId, redemption(at.branchId, code)),
    );
    expect(a.statusCode, a.body).toBe(201);
    expect(b.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await reasons(at)).toEqual(["received", "reserve", "handover"]);
  });

  it("a reissue and a handover: whichever holds the reservation first decides, the handover with the code current then", async () => {
    // The reissue first: the code the cashier was shown is replaced, so the handover is refused.
    const one = await world();
    const desk = await cashier(one.at);
    const [reissued, refused] = await inTurn(
      (tx) => tx`SELECT 1 FROM app.reservation WHERE id = ${idOf(one.reservation)} FOR NO KEY UPDATE`,
      () =>
        call(kit, "POST", `/v1/reservations/${idOf(one.reservation)}/pickup-code-reissues`, one.awa.access, {
          payload: {},
          headers: keyed(randomUUID()),
        }),
      () => redeem(desk, one.purchaseId, redemption(one.at.branchId, one.code)),
    );
    expect(reissued.statusCode, reissued.body).toBe(201);
    expect(refused.json<Json>()).toMatchObject({ code: "PICKUP_CODE_REFUSED" });
    // The handover first: it decides with the code it was shown, and the reissue finds it collected.
    const two = await world();
    const other = await cashier(two.at);
    const [handed, late] = await inTurn(
      (tx) => tx`SELECT 1 FROM app.reservation WHERE id = ${idOf(two.reservation)} FOR NO KEY UPDATE`,
      () => redeem(other, two.purchaseId, redemption(two.at.branchId, two.code)),
      () =>
        call(kit, "POST", `/v1/reservations/${idOf(two.reservation)}/pickup-code-reissues`, two.awa.access, {
          payload: {},
          headers: keyed(randomUUID()),
        }),
    );
    expect(handed.statusCode, handed.body).toBe(201);
    expect(late.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });

  it("a cancellation and a handover: one wins, the other STATE_CONFLICT, the units moved once", async () => {
    const { at, awa, reservation, purchaseId, code } = await world();
    const desk = await cashier(at);
    const [cancelled, refused] = await inTurn(
      (tx) => tx`SELECT 1 FROM app.reservation WHERE id = ${idOf(reservation)} FOR NO KEY UPDATE`,
      () =>
        call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, awa.access, {
          payload: {},
          headers: { ...keyed(randomUUID()), "if-match": '"1"' },
        }),
      () => redeem(desk, purchaseId, redemption(at.branchId, code)),
    );
    expect(cancelled.statusCode, cancelled.body).toBe(201);
    expect(refused.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await reasons(at)).toEqual(["received", "reserve", "release"]);
  });
});

describe("the purchases as the buyer and the counter read them (B23, B24, M16, M17; T7, T8, T13; FQ48)", () => {
  it("the buyer alone reads theirs, newest first, by state; never who handed it over", async () => {
    const zone = await area();
    const at = await seller(zone.id, 3);
    const awa = await shopper([zone.id]);
    const first = await reserved(awa, await offered(await published(awa), at));
    kit.clock.advance(MINUTE_MS);
    const second = await reserved(awa, await offered(await published(awa), at));
    const desk = await cashier(at);
    made(await redeem(desk, first["purchase_id"] as string, redemption(at.branchId, await codeOf(awa, first))));
    const all = await myPurchases(awa);
    expect(all.statusCode).toBe(200);
    expect(items(all).map((item) => item["id"])).toEqual([second["purchase_id"], first["purchase_id"]]);
    expect(items(all)[1]).toMatchObject({
      state: "collected",
      branch: { id: at.branchId },
      total_xof: TOTAL,
      on_hold: false,
      reviewable: true,
    });
    expect(items(all)[1]).toHaveProperty("handed_over_at");
    expect(items(all)[0]).toMatchObject({ state: "ready", reviewable: false });
    expect(items(await myPurchases(awa, "?state=collected")).map((item) => item["id"])).toEqual([first["purchase_id"]]);
    const paged = await myPurchases(awa, "?limit=1");
    expect(items(paged)).toHaveLength(1);
    const rest = await myPurchases(awa, `?limit=1&cursor=${String(paged.json<Json>()["next_cursor"])}`);
    expect(items(rest).map((item) => item["id"])).toEqual([first["purchase_id"]]);
    expect((await myPurchases(awa, "?cursor=pur_none")).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "cursor",
    });
    // Anyone else: NOT_FOUND, as a missing one (T7).
    const ali = await shopper([zone.id]);
    const theirs = await purchase(ali, second["purchase_id"] as string);
    expect(theirs.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    expect(refusalOf(theirs)).toBe(refusalOf(await purchase(ali, "pur_none")));
    expect(items(await myPurchases(ali))).toEqual([]);
    expect((await purchase(undefined, second["purchase_id"] as string)).json<Json>()).toMatchObject({
      code: "UNAUTHENTICATED",
    });
    const ready = (await purchase(awa, second["purchase_id"] as string)).json<Json>();
    expect(ready).toMatchObject({ state: "ready", amount_due_xof: TOTAL, reviewable: false });
    expect(ready).not.toHaveProperty("receipt");
    expect(JSON.stringify(ready)).not.toContain(String(BUDGET));
  });

  it("the counter reads the branch's by M16's views and order, or by the reference the buyer shows, each with its product as the purchase reads it (T72); never a code or the buyer", async () => {
    const zone = await area();
    const at = await seller(zone.id, 4);
    const early = await bought(at, zone.id);
    kit.clock.advance(MINUTE_MS);
    const collected = await bought(at, zone.id);
    kit.clock.advance(MINUTE_MS);
    const cancelled = await bought(at, zone.id);
    kit.clock.advance(MINUTE_MS);
    const late = await bought(at, zone.id);
    const desk = await cashier(at);
    made(await redeem(desk, collected.purchaseId, redemption(at.branchId, collected.code)));
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(cancelled.reservation)}/cancellation`, cancelled.awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    const all = await board(desk, at.branchId);
    expect(all.statusCode).toBe(200);
    // Ready first, the nearest deadline first; then the others, the newest first.
    expect(items(all).map((item) => item["id"])).toEqual([
      early.purchaseId,
      late.purchaseId,
      cancelled.purchaseId,
      collected.purchaseId,
    ]);
    expect(Object.keys(items(all)[3] ?? {})).toEqual([
      "id",
      "reference",
      "state",
      "title",
      "product",
      "quantity",
      "amount_due_xof",
      "on_hold",
      "deadline",
      "handed_over_at",
    ]);
    // Each item's product is its purchase's own, as the counter reads it whole: the variant at the version
    // reserved, its condition, whether it's an alternative (M16's « Taille M · quantité 1 »).
    const products = new Map<string, unknown>();
    for (const item of items(all)) {
      const whole = (await atCounter(desk, at.branchId, idOf(item))).json<Json>();
      expect(item["product"]).toEqual(whole["product"]);
      expect(item["title"]).toBe((whole["product"] as { variant: { title: string } }).variant.title);
      expect(item["product"]).toMatchObject({ variant: { id: idOf(hisense) }, condition: "new", alternative: false });
      products.set(idOf(item), item["product"]);
    }
    expect(items(await board(desk, at.branchId, "?view=ready")).map((item) => item["id"])).toEqual([
      early.purchaseId,
      late.purchaseId,
    ]);
    expect(items(await board(desk, at.branchId, "?view=on_hold"))).toEqual([]);
    expect(items(await board(desk, at.branchId, "?view=collected")).map((item) => item["id"])).toEqual([
      collected.purchaseId,
    ]);
    expect(items(await board(desk, at.branchId, "?view=cancelled")).map((item) => item["id"])).toEqual([
      cancelled.purchaseId,
    ]);
    const reference = late.reservation["reference"] as string;
    const found = items(await board(desk, at.branchId, `?reference=${reference}`));
    expect(found.map((item) => [item["id"], item["product"]])).toEqual([
      [late.purchaseId, products.get(late.purchaseId)],
    ]);
    // None of these comes from a Plan d'offre, whichever plan is asked about.
    for (const beside of ["", "&view=ready", "&limit=1", `&reference=${reference}`]) {
      const none = await board(desk, at.branchId, `?campaign_id=pl_guessed${beside}`);
      expect([none.statusCode, items(none), none.json<Json>()["next_cursor"]], beside).toEqual([200, [], undefined]);
    }
    const paged = await board(desk, at.branchId, "?limit=2");
    expect(
      items(await board(desk, at.branchId, `?limit=2&cursor=${String(paged.json<Json>()["next_cursor"])}`)).map(
        (item) => item["id"],
      ),
    ).toEqual([cancelled.purchaseId, collected.purchaseId]);
    // The variant's next version, published after the purchases: the board keeps the version each reserved
    // (T72), and a purchase made after it reads the new one, each row its own purchase's.
    admin = await operator(kit, "admin"); // Studio's session lasts 15 minutes of the clock earlier tests moved.
    const before = await board(desk, at.branchId);
    const first = products.get(early.purchaseId) as { catalog_version: number; variant: { title: string } };
    const bis = `${first.variant.title} bis`;
    const next = (await catalog.publish(await catalog.save(hisense, { title: bis })))["published"] as Json;
    expect([next["number"], next["title"]]).toEqual([first.catalog_version + 1, bis]);
    expect(items(await board(desk, at.branchId)).map((item) => [idOf(item), item["product"], item["title"]])).toEqual(
      items(before).map((item) => [idOf(item), products.get(idOf(item)), item["title"]]),
    );
    kit.clock.advance(MINUTE_MS);
    const newer = await bought(at, zone.id);
    const after = items(await board(desk, at.branchId));
    expect(after.map(idOf)).toEqual([
      early.purchaseId,
      late.purchaseId,
      newer.purchaseId,
      cancelled.purchaseId,
      collected.purchaseId,
    ]);
    for (const item of after) {
      const whole = (await atCounter(desk, at.branchId, idOf(item))).json<Json>();
      expect(item["product"]).toEqual(whole["product"]);
      const { catalog_version, variant } = item["product"] as { catalog_version: number; variant: { title: string } };
      expect([catalog_version, variant.title, item["title"]]).toEqual(
        idOf(item) === newer.purchaseId
          ? [first.catalog_version + 1, bis, bis]
          : [first.catalog_version, first.variant.title, first.variant.title],
      );
    }
    // Another branch's reference lists nothing there; its purchase reads NOT_FOUND there (T7).
    const other = await seller(zone.id, 1);
    const there = await cashier(other);
    expect(items(await board(there, other.branchId, `?reference=${reference}`))).toEqual([]);
    expect((await atCounter(there, other.branchId, late.purchaseId)).json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    // The branch's other staff FORBIDDEN; anyone else NOT_FOUND. Its manager reads those its plans made, and here there
    // are none (FQ140): any other reads as one that isn't there.
    const sells = await clerk(at);
    for (const refused of [await board(sells, at.branchId), await atCounter(sells, at.branchId, late.purchaseId)])
      expect(refused.json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    const manages = await manager(at);
    for (const query of ["", `?reference=${reference}`])
      expect(items(await board(manages, at.branchId, query))).toEqual([]);
    expect(refusalOf(await atCounter(manages, at.branchId, late.purchaseId))).toBe(
      refusalOf(await atCounter(manages, at.branchId, "pur_none")),
    );
    expect((await board(manages, at.branchId, `?cursor=${late.purchaseId}`)).json<Json>()).toMatchObject({
      ...{ code: "INVALID_REQUEST", param: "cursor" },
    });
    expect((await board(late.awa, at.branchId)).json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    // What the counter reads: no code, no buyer, no budget, no request (T8, T13; FQ48).
    const one = await atCounter(desk, at.branchId, late.purchaseId);
    expect(one.json<Json>()).toMatchObject({ state: "ready", amount_due_xof: TOTAL, on_hold: false });
    for (const text of [all.body, one.body]) {
      expect(text).not.toContain(late.code);
      expect(text).not.toContain(late.awa.phone);
      expect(text).not.toContain(late.awa.id);
      expect(text).not.toContain(idOf(late.intent));
      expect(text).not.toContain(String(BUDGET));
    }
  });
});

/** The instant the fake clock reads, as text. */
const nowText = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

/** A staff member's grant at the shop: its id, holder and role. */
async function grantOf(who: { id: string }): Promise<{ id: string; user: string; role: string }> {
  const [row] = await kit.sql<{ id: string; user: string; role: string }[]>`
    SELECT id, user_id AS user, role FROM app.staff_grant WHERE user_id = ${who.id}`;
  if (row === undefined) throw new Error("purchases: no grant");
  return row;
}

/**
 * The handover's writes by hand, in one transaction, as redeemPurchase makes them (db/migrations/0029), with
 * `change` applied: the movement and its line, the reservation collected, its code void, the redemption, the
 * request fulfilled.
 */
async function handOverByHand(
  purchaseId: string,
  grant: { id: string; user: string; role: string },
  change: {
    readonly source?: string;
    readonly role?: string;
    readonly paidOnline?: number;
    readonly at?: string;
    readonly fulfil?: boolean;
  } = {},
): Promise<void> {
  await kit.sql.begin(async (tx) => {
    const [p] = await tx<
      {
        reservation_id: string;
        intent_id: string;
        branch_id: string;
        variant_id: string;
        condition: string;
        quantity: number;
        amount: number;
      }[]
    >`
      SELECT p.reservation_id, r.intent_id, r.branch_id, r.variant_id, r.condition, r.quantity,
             p.amount_due_xof::int4 AS amount
      FROM app.purchase p JOIN app.reservation r ON r.id = p.reservation_id WHERE p.id = ${purchaseId}`;
    if (p === undefined) throw new Error("purchases: no purchase");
    const at = change.at ?? nowText();
    const [line] = await tx<
      { on_hand: number; free: number; reserved: number; pooled: number; uncovered: number; version: number }[]
    >`
      SELECT on_hand, free, reserved, pooled, uncovered, version FROM app.branch_stock
      WHERE branch_id = ${p.branch_id} AND variant_id = ${p.variant_id} AND condition = ${p.condition}
      FOR UPDATE`;
    if (line === undefined) throw new Error("purchases: no line");
    const q = p.quantity;
    const requestId = `req_${randomUUID().replace(/-/gu, "").slice(0, 22)}`;
    await tx`
      INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                  reserved_delta, pooled_delta, uncovered_delta, on_hand_after, free_after,
                                  reserved_after, pooled_after, uncovered_after, version_after, note, source,
                                  recorder_id, grant_id, reservation_id, idempotency_key, request_id, recorded_at)
      VALUES (${`smv_${randomUUID()}`}, ${p.branch_id}, ${p.variant_id}, ${p.condition}, 'handover', ${-q}, 0, ${-q},
              0, 0, ${line.on_hand - q}, ${line.free}, ${line.reserved - q}, ${line.pooled}, ${line.uncovered},
              ${line.version + 1}, NULL, ${change.source ?? "branch"}, ${grant.user}, ${grant.id}, ${p.reservation_id},
              ${randomUUID()}, ${requestId}, ${at})`;
    await tx`
      UPDATE app.branch_stock
      SET on_hand = ${line.on_hand - q}, reserved = ${line.reserved - q}, version = ${line.version + 1},
          updated_at = ${at}
      WHERE branch_id = ${p.branch_id} AND variant_id = ${p.variant_id} AND condition = ${p.condition}`;
    await tx`
      UPDATE app.reservation SET state = 'collected', version = version + 1, updated_at = ${at}, ended_at = ${at}
      WHERE id = ${p.reservation_id}`;
    await tx`UPDATE app.pickup_credential SET voided_at = ${at} WHERE reservation_id = ${p.reservation_id} AND voided_at IS NULL`;
    const online = change.paidOnline ?? 0;
    await tx`
      INSERT INTO app.redemption (id, purchase_id, reservation_id, branch_id, branch_name, zone_id, zone_name, grant_id,
                                  role, paid_at_counter_xof, paid_online_xof, outstanding_xof,
                                  counter_receipt_reference, request_id, handed_over_at)
      SELECT ${`rdm_${randomUUID()}`}, ${purchaseId}, ${p.reservation_id}, b.id, b.name, z.id, z.name, ${grant.id},
             ${change.role ?? grant.role}, ${p.amount - online}, ${online}, 0, ${RECEIPT_NUMBER}, ${requestId}, ${at}
      FROM app.branch b JOIN app.zone z ON z.id = b.zone_id WHERE b.id = ${p.branch_id}`;
    if (change.fulfil !== false) {
      await tx`
        UPDATE app.intent SET state = 'fulfilled', reserved_until = NULL, version = version + 1, updated_at = ${at}
        WHERE id = ${p.intent_id}`;
    }
  });
}

describe("the database keeps the handover (db/migrations/0029)", () => {
  it("a redemption and an attempt are never changed; a reservation is collected only with its handover and redemption", async () => {
    const { zone, at, purchaseId, code } = await world();
    const next = await bought(at, zone.id);
    made(await redeem(await cashier(at), purchaseId, redemption(at.branchId, code)));
    await expect(
      kit.sql`UPDATE app.redemption SET outstanding_xof = 1 WHERE purchase_id = ${purchaseId}`,
    ).rejects.toThrow(/a redemption is kept as made/u);
    await expect(kit.sql`DELETE FROM app.redemption WHERE purchase_id = ${purchaseId}`).rejects.toThrow(
      /a redemption is kept as made/u,
    );
    await expect(kit.sql`TRUNCATE app.redemption`).rejects.toThrow(/redemptions are kept/u);
    await expect(kit.sql`DELETE FROM app.pickup_attempt WHERE purchase_id = ${purchaseId}`).rejects.toThrow(
      /a pickup attempt is kept/u,
    );
    await expect(
      kit.sql`UPDATE app.pickup_attempt SET attempted_at = attempted_at WHERE purchase_id = ${purchaseId}`,
    ).rejects.toThrow(/a pickup attempt is kept/u);
    // An attempt kept at another branch than its purchase's: refused.
    const other = await seller(zone.id, 1);
    const desk = await cashier(at);
    await expect(
      kit.sql`
        INSERT INTO app.pickup_attempt (id, purchase_id, branch_id, user_id, request_id, attempted_at)
        VALUES (${`pat_${randomUUID()}`}, ${next.purchaseId}, ${other.branchId}, ${desk.id},
                ${`req_${randomUUID().replace(/-/gu, "").slice(0, 22)}`}, ${nowText()})`,
    ).rejects.toThrow(/an attempt is at its purchase's branch/u);
    // Another reservation collected by hand, without its movement or redemption: refused at commit.
    await expect(
      kit.sql.begin(async (tx) => {
        const changed = await tx`
          UPDATE app.reservation SET state = 'collected', version = version + 1, ended_at = updated_at
          WHERE id = ${idOf(next.reservation)} AND state = 'reserved'`;
        expect(changed.count).toBe(1);
      }),
    ).rejects.toThrow(/a reservation moves with its units/u);
  });

  it("takes a handover only as redeemPurchase writes it: under a current grant that confirms pickups, the whole amount at the counter, before the deadline, the request fulfilled", async () => {
    const zone = await area();
    const at = await seller(zone.id, 2);
    const { purchaseId, reservation } = await bought(at, zone.id);
    const desk = await grantOf(await cashier(at));
    const before = await untouched(at, idOf(reservation));
    // A manager's grant, which doesn't confirm pickups (FQ35): its movement refused.
    await expect(handOverByHand(purchaseId, await grantOf(await manager(at)))).rejects.toThrow(
      /a reservation's movement moves its quantity on its own line/u,
    );
    // A revoked cashier's grant: refused too.
    const gone = await grantOf(await cashier(at));
    await kit.sql`UPDATE app.staff_grant SET revoked_at = ${nowText()}, updated_at = ${nowText()} WHERE id = ${gone.id}`;
    kit.clock.advance(1_000);
    await expect(handOverByHand(purchaseId, gone)).rejects.toThrow(
      /a reservation's movement moves its quantity on its own line/u,
    );
    // Recorded as the buyer's (`source` reservation): refused.
    await expect(handOverByHand(purchaseId, desk, { source: "reservation" })).rejects.toThrow(/stock_move/u);
    // Money claimed online, with no partner's evidence (T34), or a role other than the grant's: refused at commit.
    await expect(handOverByHand(purchaseId, desk, { paidOnline: 1 })).rejects.toThrow(
      /a redemption is its purchase's handover/u,
    );
    await expect(handOverByHand(purchaseId, desk, { role: "owner" })).rejects.toThrow(
      /a redemption is its purchase's handover/u,
    );
    // At the deadline, or with its request left reserved: refused at commit.
    await expect(handOverByHand(purchaseId, desk, { at: reservation["deadline"] as string })).rejects.toThrow(
      /a reservation moves with its units/u,
    );
    await expect(handOverByHand(purchaseId, desk, { fulfil: false })).rejects.toThrow(
      /a reservation moves with its units/u,
    );
    expect(await untouched(at, idOf(reservation))).toEqual(before);
    // As redeemPurchase writes it: taken.
    await handOverByHand(purchaseId, desk);
    expect((await untouched(at, idOf(reservation))).row).toMatchObject({
      state: "collected",
      intent_state: "fulfilled",
      current_codes: 0,
      redemptions: 1,
    });
  });
});
