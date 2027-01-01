// Reservations and the pickup code (slice 5's first part, docs/plans/stage-2-reservations.md section 3; spec
// §4, §9, §14, §28; B22, B23, M12; FQ25, FQ45, FQ47, FQ48; ADR-042; A05, A08; T1, T7, T8, T13, T20, T22,
// T23, T24, T26, T27, T46, T54, T72): previewReservation and createReservation through their checks in the
// contract's order; the reservation, its request and its offer as each side reads them; the deadline; the
// buyer's code, its reissue and its limit; the branch's list; a lapse read at every read and released once,
// by the next command on its line or the worker; cancellation; and the races T24's locks settle. Slice 5's
// second part (docs/plans/stage-2-stock-exceptions.md; spec §9's physical exceptions): a discrepancy or a
// count that leaves promised units uncovered keeps every reservation, flags it, and stops new ones from the
// line until a receipt, a release or a count covers them.
import { randomUUID } from "node:crypto";
import { fakeEmbedding, lapseReservation, pickupCodeMatches, pickupKeys, type ClaimedJob } from "@monbro/api/testing";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog, size, word } from "../catalog/published.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { logText } from "../logs.ts";
import { patchBranch, shop, staff, verify, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 264_913;
const PRICE = 150_000;
const FEE = { label: "Livraison", amount_xof: 2_500 };
const TOTAL = PRICE + FEE.amount_xof;
const NOTE = "Pour la boutique du marché: note-sentinelle-R7K";
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let family: Json;
let hisense: Json;
let vista: Json;

const idOf = (entry: Json) => entry["id"] as string;
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });

interface Person {
  access: string;
  id: string;
  phone: string;
}
type Who = { access: string } | undefined;
type Row = readonly [Json, "new" | "used"];
type Seller = Shop & { registrations: Json[] };

const reg = (at: Seller, index = 0): Json => {
  const found = at.registrations[index];
  if (found === undefined) throw new Error(`reservations: no registration ${String(index)}`);
  return found;
};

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

async function movement(at: Shop, variant: Json, reason: "received" | "shelf_sale", quantity: number): Promise<void> {
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
    payload: { variant_id: idOf(variant), reason, quantity, condition: "new" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`reservations: the movement answered ${answer.body}`);
}

async function register(at: Shop, rows: readonly Row[]): Promise<Json[]> {
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({
        variant_id: idOf(variant),
        condition,
        availability: "available",
      })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`reservations: registering answered ${answer.body}`);
  return (answer.json<Json>()["results"] as Json[]).map((result) => result["registration"] as Json);
}

type Period = { day: string; opens: string; closes: string };

/**
 * A verified shop in `zoneId` with these registrations, each line holding `stock` units (5 unless said), open
 * by `hours` (none unless said, so a hold lasts exactly 24 hours).
 */
async function seller(
  zoneId: string,
  rows: readonly Row[],
  options: { stock?: number; hours?: readonly Period[] } = {},
): Promise<Seller & { owner: Person }> {
  const made = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  const registrations = await register(made, rows);
  const stock = options.stock ?? 5;
  if (stock > 0) for (const [variant] of rows) await movement(made, variant, "received", stock);
  await kit.sql`
    UPDATE app.branch SET hours = ${kit.sql.json(options.hours ?? [])}, version = version + 1
    WHERE id = ${made.branchId}`;
  return { ...made, registrations, owner: made.owner };
}

const clerk = (at: Shop) => staff(kit, at.merchantId, at.branchId, "sales_clerk");
const cashier = (at: Shop) => staff(kit, at.merchantId, at.branchId, "cashier");

/** Turns a feature switch, as a fresh Studio admin: a session lasts 15 minutes of the clock these tests move. */
async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  const studio = await operator(kit, "admin");
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", studio.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`reservations: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", studio.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`reservations: the switch answered ${applied.body}`);
}

const publication = (overrides: Json = {}): Json => ({
  product: { entry_id: idOf(family), version: 1 },
  requirements: [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }],
  condition: "new",
  quantity: 1,
  max_total_xof: BUDGET,
  description: NOTE,
  accepts_alternatives: false,
  warranty: "preferred",
  ...overrides,
});

async function published(who: Person, body: Json = publication()): Promise<Json> {
  const answer = await call(kit, "POST", "/v1/intents", who.access, {
    payload: body,
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`reservations: publishing answered ${answer.body}`);
  return answer.json<Json>();
}

const terms = (intent: Json, at: { branchId: string }, registration: Json, overrides: Json = {}): Json => ({
  branch_id: at.branchId,
  registration_id: idOf(registration),
  intent_revision: intent["revision"],
  quantity: intent["quantity"],
  unit_price_xof: PRICE,
  fees: [FEE],
  valid_until: intent["expires_at"],
  warranty_months: 12,
  ...overrides,
});

/** The terms a revision restates: all but the branch and the registration. */
const restated = (body: Json): Json =>
  Object.fromEntries(Object.entries(body).filter(([key]) => key !== "branch_id" && key !== "registration_id"));

const keyed = (key: string | null): Record<string, string> => (key === null ? {} : { "idempotency-key": key });
const matched = (version: number | null): Record<string, string> =>
  version === null ? {} : { "if-match": `"${String(version)}"` };

function made(answer: LightMyRequestResponse): Json {
  if (answer.statusCode !== 201) throw new Error(`reservations: expected 201, answered ${answer.body}`);
  return answer.json<Json>();
}

/** Sends an offer on `intent` from the shop's first registration, as a fresh clerk of its. */
async function offered(intent: Json, at: Seller, overrides: Json = {}): Promise<Json> {
  const who = await clerk(at);
  return made(
    await call(kit, "POST", `/v1/intents/${idOf(intent)}/offers`, who.access, {
      payload: terms(intent, at, reg(at), overrides),
      headers: keyed(randomUUID()),
    }),
  );
}

/** What reserving the offer at the version read sends (B22): its branch, variant, quantity and total. */
const reservation = (offer: Json, overrides: Json = {}): Json => ({
  source: { type: "offer", offer_id: idOf(offer), offer_version: offer["version"] },
  branch_id: (offer["branch"] as Json)["id"],
  variant_id: ((offer["product"] as Json)["variant"] as Json)["id"],
  quantity: offer["quantity"],
  accepted_total_xof: offer["total_xof"],
  ...overrides,
});

const reserve = (who: Who, body: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/reservations", who?.access, { payload: body, headers: keyed(key) });
const preview = (who: Who, body: Json) => call(kit, "POST", "/v1/reservation-previews", who?.access, { payload: body });
const read = (who: Who, id: string) => call(kit, "GET", `/v1/reservations/${id}`, who?.access);
const mine = (who: Who, query = "") => call(kit, "GET", `/v1/me/reservations${query}`, who?.access);
const cancel = (who: Who, id: string, version: number | null, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/reservations/${id}/cancellation`, who?.access, {
    payload: {},
    headers: { ...keyed(key), ...matched(version) },
  });
const code = (who: Who, id: string) => call(kit, "GET", `/v1/reservations/${id}/pickup-code`, who?.access);
const reissue = (who: Who, id: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/reservations/${id}/pickup-code-reissues`, who?.access, { payload: {}, headers: keyed(key) });
const branchList = (who: Who, branchId: string, query = "") =>
  call(kit, "GET", `/v1/branches/${branchId}/reservations${query}`, who?.access);
const buyerOffer = (who: Who, offerId: string) => call(kit, "GET", `/v1/offers/${offerId}`, who?.access);
const branchOffer = (who: Who, branchId: string, offerId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/offers/${offerId}`, who?.access);
const intentOf = (who: Who, id: string) => call(kit, "GET", `/v1/intents/${id}`, who?.access);
const items = (answer: LightMyRequestResponse) => answer.json<Json>()["items"] as Json[];

/** The shop's line of the variant (M11): its counts. */
async function counts(at: Shop & { owner: Person }, variant: Json): Promise<Json> {
  const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/stock`, at.owner.access);
  const line = items(answer).find((item) => (item["variant"] as Json)["id"] === idOf(variant));
  return (line?.["counts"] as Json | undefined) ?? {};
}

/** The line's movements' reasons, oldest first. */
async function reasons(at: Shop, variant: Json): Promise<string[]> {
  const rows = await kit.sql<{ reason: string }[]>`
    SELECT reason FROM app.stock_move WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(variant)}
    ORDER BY version_after`;
  return rows.map((row) => row.reason);
}

/** A reservation's `reservation.lapse` job, claimed as the worker would, then handled. */
async function lapseNow(reservationId: string): Promise<string> {
  const [row] = await kit.sql<{ id: string; claims: number; attempts: number }[]>`
    UPDATE app.job SET state = 'running', claims = claims + 1, attempts = attempts + 1,
                       lease_until = '9999-12-31T00:00:00Z', updated_at = updated_at
    WHERE kind = 'reservation.lapse' AND subject_id = ${reservationId} AND state IN ('queued', 'running')
    RETURNING id, claims, attempts`;
  if (row === undefined) throw new Error("reservations: no open lapse job");
  const job: ClaimedJob = {
    id: row.id,
    kind: "reservation.lapse",
    subjectId: reservationId,
    claim: row.claims,
    attempt: row.attempts,
    crashes: 0,
  };
  return lapseReservation({ sql: kit.sql, clock: kit.clock, storage: kit.storage, embedding: fakeEmbedding() }, job);
}

/** The backends waiting on `pid`'s locks. */
async function waitingOn(pids: readonly number[], count: number): Promise<number[]> {
  for (let look = 0; ; look += 1) {
    const rows = await kit.sql<{ pid: number }[]>`
      SELECT pid FROM pg_catalog.pg_stat_activity
      WHERE pg_catalog.pg_blocking_pids(pid) && ${[...pids]}::int[]`;
    if (rows.length >= count) return rows.map((row) => row.pid);
    if (look === 250) throw new Error("reservations: fewer than expected waited on the locks");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Runs `requests` while another transaction holds `lock`: once `count` backends wait on it (or on one another
 * behind it), `during` runs in that transaction, which then commits.
 */
async function whileHolding<T>(
  lock: (tx: TransactionSql) => Promise<unknown>,
  requests: () => Promise<T>,
  count: number,
  during: (tx: TransactionSql) => Promise<void> = () => Promise.resolve(),
): Promise<T> {
  const started: Promise<T>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(requests());
    const first = await waitingOn([me?.pid ?? 0], 1);
    if (count > 1) await waitingOn([me?.pid ?? 0, ...first], count);
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("reservations: the requests didn't start");
  return answer;
}

/** A request with an offer on it from a fresh shop in a fresh zone, and its buyer. */
async function world(options: { stock?: number; hours?: readonly Period[]; price?: number } = {}) {
  const zone = await area();
  const at = await seller(zone.id, [[hisense, "new"]], options);
  const awa = await shopper([zone.id]);
  const intent = await published(awa);
  const offer = await offered(intent, at, options.price === undefined ? {} : { unit_price_xof: options.price });
  return { zone, at, awa, intent, offer };
}

const RESERVATION_KEYS = [
  "id",
  "source",
  "reference",
  "state",
  "branch",
  "product",
  "quantity",
  "total_xof",
  "amount_due_xof",
  "deadline",
  "on_hold",
  "stock_exception",
  "purchase_id",
  "created_at",
  "version",
  "intent_id",
  "offer_id",
  "offer_version",
  "unit_price_xof",
  "fees",
  "pickup",
  "branch_standing",
  "server_time",
];

const micros = (instant: unknown) => BigInt(Date.parse(String(instant))) * 1000n;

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
  vista = await catalog.variant(idOf(family), `Vistéo 50 ${word("v")} ${tag}`, {
    attributes: [size(50), wifi(true)],
    conditions: ["new"],
  });
  await switched("requests", "locality", city.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("createReservation (B22; spec §4, §14, §28; T13, T22, T23, T46, T54, T72)", () => {
  it("reserves the offer as reviewed: its terms, the deadline, the reserve, the request and the offer reserved, ids only in its event, no code", async () => {
    const { at, awa, intent, offer } = await world({ stock: 2 });
    const key = randomUUID();
    const body = reservation(offer);
    const answer = await reserve(awa, body, key);
    expect(answer.statusCode, answer.body).toBe(201);
    const value = answer.json<Json>();
    expect(Object.keys(value)).toEqual(
      [...RESERVATION_KEYS.slice(0, -1), "thread_id", "server_time"].filter(
        (field) => field !== "thread_id" || value["thread_id"] !== undefined,
      ),
    );
    expect(value).toMatchObject({
      source: "offer",
      state: "reserved",
      branch: { id: at.branchId },
      product: { variant: { id: idOf(hisense) }, condition: "new", alternative: false },
      quantity: 1,
      total_xof: TOTAL,
      amount_due_xof: TOTAL,
      unit_price_xof: PRICE,
      fees: [FEE],
      on_hold: false,
      stock_exception: false,
      version: 1,
      intent_id: idOf(intent),
      offer_id: idOf(offer),
      offer_version: 1,
      pickup: { address: "Avenue Kwame Nkrumah, porte 12", landmark: "Face à la pharmacie", hours: [] },
      branch_standing: "active",
    });
    expect(value["reference"]).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u);
    // No hours: exactly 24 hours (FQ47).
    expect(micros(value["deadline"]) - micros(value["created_at"])).toBe(BigInt(DAY_MS) * 1000n);
    expect(answer.body).not.toContain(String(BUDGET));
    // The units moved from free to reserved, once, by a reservation's own movement (T22).
    expect(await counts(at, hisense)).toEqual({ on_hand: 2, free: 1, reserved: 1, pooled: 0 });
    expect(await reasons(at, hisense)).toEqual(["received", "reserve"]);
    const moves = await call(kit, "GET", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access);
    expect(items(moves)[0]).toMatchObject({
      reason: "reserve",
      on_hand_delta: 0,
      free_delta: -1,
      reserved_delta: 1,
      recorded_by: { source: "reservation" },
    });
    expect(Object.keys(items(moves)[0]?.["recorded_by"] as Json)).toEqual(["source"]);
    // The request reads reserved, the offer reserved to both sides (spec §4).
    expect((await intentOf(awa, idOf(intent))).json<Json>()["state"]).toBe("reserved");
    expect((await buyerOffer(awa, idOf(offer))).json<Json>()["state"]).toBe("reserved");
    expect((await branchOffer(at.owner, at.branchId, idOf(offer))).json<Json>()["state"]).toBe("reserved");
    // Its event names ids alone (T46).
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(value)}`;
    expect(events).toEqual([
      {
        event_type: "reservation.created",
        payload: {
          reservation_id: idOf(value),
          intent_id: idOf(intent),
          offer_id: idOf(offer),
          branch_id: at.branchId,
        },
      },
    ]);
    // The code reads only through getPickupCode: never in the answer, its receipt, an event or a log (T13).
    const pickup = (await code(awa, idOf(value))).json<Json>()["code"] as string;
    expect(pickup).toMatch(/^[0-9]{6}$/u);
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record WHERE operation_id = 'createReservation' AND idempotency_key = ${key}`;
    for (const text of [answer.body, receipt?.answer ?? "", JSON.stringify(events), logText(kit.logs)]) {
      expect(text).not.toContain(pickup);
    }
    // The same key and body answer the reservation made; another body under it, IDEMPOTENCY_MISMATCH.
    expect(comparable(await reserve(awa, body, key))).toBe(comparable(answer));
    const mismatch = await reserve(awa, { ...body, accepted_total_xof: TOTAL + 1 }, key);
    expect(mismatch.json<Json>()).toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    expect(await counts(at, hisense)).toEqual({ on_hand: 2, free: 1, reserved: 1, pooled: 0 });
  });

  it("keeps the address agreed when the shop moves, and says the new one beside it, to its buyer alone (FQ176; T72)", async () => {
    const { at, awa, offer } = await world({ stock: 1 });
    const made = (await reserve(awa, reservation(offer))).json<Json>();
    const agreed = made["pickup"] as Json;
    const pickup = async (): Promise<Json> => (await read(awa, idOf(made))).json<Json>()["pickup"] as Json;
    const moved_to = { address: "Avenue de la Liberté", landmark: "À côté de la station-service" };
    expect((await patchBranch(kit, at.owner.access, at.branchId, moved_to)).statusCode).toBe(200);
    expect(await pickup()).toEqual({ ...agreed, moved_to });
    const other = { address: "Rue de la Chance" };
    // An address said alone leaves the landmark of the one before.
    await patchBranch(kit, at.owner.access, at.branchId, other);
    expect(await pickup()).toEqual({ ...agreed, moved_to: other });
    // Back where it was, with another landmark: it's the same place.
    const { address } = agreed;
    await patchBranch(kit, at.owner.access, at.branchId, { address, landmark: "Près de l’école" });
    expect(await pickup()).toEqual(agreed);
  });

  it("previews the same terms and deadline, and holds nothing (B22's review)", async () => {
    const { at, awa, offer } = await world({ stock: 1 });
    const answer = await preview(awa, reservation(offer));
    expect(answer.statusCode, answer.body).toBe(200);
    const value = answer.json<Json>();
    expect(Object.keys(value)).toEqual([
      "branch",
      "product",
      "quantity",
      "total_xof",
      "amount_due_xof",
      "deadline",
      "pickup",
      "server_time",
    ]);
    expect(value).toMatchObject({ branch: { id: at.branchId }, quantity: 1, total_xof: TOTAL, amount_due_xof: TOTAL });
    expect(micros(value["deadline"]) - micros(value["server_time"])).toBe(BigInt(DAY_MS) * 1000n);
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 1, reserved: 0, pooled: 0 });
    // The same checks: another's offer NOT_FOUND, a short line STOCK_CONFLICT.
    const other = await shopper([]);
    expect((await preview(other, reservation(offer))).json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    await movement(at, hisense, "shelf_sale", 1);
    expect((await preview(awa, reservation(offer))).json<Json>()).toMatchObject({
      code: "STOCK_CONFLICT",
      available: 0,
    });
  });

  it("gives the end of the branch's next opening period when 24 hours fall while it's closed (FQ47; FQ25)", async () => {
    // Wednesday 9 December at 08:40, in branch time (UTC+0): 24 hours fall on Thursday at 08:40, closed;
    // the branch next closes on Saturday at 13:00. (The clock only moves forward here.)
    kit.clock.set("2026-12-09T08:40:00Z");
    const hours = [
      { day: "saturday", opens: "09:00", closes: "13:00" },
      { day: "monday", opens: "08:00", closes: "19:00" },
    ];
    const { awa, offer } = await world({ hours });
    const value = made(await reserve(awa, reservation(offer)));
    expect(value["deadline"]).toBe("2026-12-12T13:00:00.000Z");
    expect((value["pickup"] as Json)["hours"]).toEqual(hours);
  });

  it("answers in the contract's order: NOT_FOUND, then INVALID_REQUEST naming the term, OFFER_STALE, STATE_CONFLICT, STOCK_CONFLICT", async () => {
    const { zone, at, awa, intent, offer } = await world({ stock: 1 });
    const other = await shopper([]);
    const unknown = reservation(offer, {
      source: { type: "offer", offer_id: `off_${word("n")}${randomUUID().slice(0, 8)}`, offer_version: 1 },
    });
    // Another's offer, one above the budget and one that isn't there answer alike, before any term (T7, T8).
    const missing = await reserve(awa, unknown);
    expect(missing.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    expect(comparable(await reserve(other, reservation(offer, { quantity: 9 })))).toBe(comparable(missing));
    const dear = await seller(zone.id, [[hisense, "new"]]);
    const expensive = await offered(intent, dear, { unit_price_xof: BUDGET });
    expect(comparable(await reserve(awa, reservation(expensive, { quantity: 9 })))).toBe(comparable(missing));
    expect(comparable(await reserve(awa, reservation(expensive), null))).toBe(comparable(missing));
    // A key is required, once the policy has passed.
    expect((await reserve(awa, reservation(offer), null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    // Each term at the current version.
    const naming = async (overrides: Json, param: string): Promise<void> => {
      expect((await reserve(awa, reservation(offer, overrides))).json<Json>()).toMatchObject({
        code: "INVALID_REQUEST",
        param,
      });
    };
    await naming({ source: { type: "offer", offer_id: idOf(offer), offer_version: 2 } }, "source.offer_version");
    await naming({ branch_id: dear.branchId }, "branch_id");
    await naming({ branch_id: undefined }, "branch_id");
    await naming({ variant_id: idOf(vista) }, "variant_id");
    await naming({ quantity: 2 }, "quantity");
    await naming({ accepted_total_xof: TOTAL - 1 }, "accepted_total_xof");
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 1, reserved: 0, pooled: 0 });
    // A revision of the offer: the version reviewed is stale, whatever terms it names (T27).
    const revised = made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/offers/${idOf(offer)}/revisions`, at.owner.access, {
        payload: restated(terms(intent, at, reg(at), { unit_price_xof: PRICE - 1_000 })),
        headers: { ...keyed(randomUUID()), ...matched(1) },
      }),
    );
    expect((await reserve(awa, reservation(offer, { accepted_total_xof: 1 }))).json<Json>()).toMatchObject({
      code: "OFFER_STALE",
    });
    // Withdrawn, then STATE_CONFLICT.
    const withdrawn = await call(
      kit,
      "POST",
      `/v1/branches/${at.branchId}/offers/${idOf(offer)}/withdrawal`,
      at.owner.access,
      {
        payload: {},
        headers: { ...keyed(randomUUID()), ...matched(2) },
      },
    );
    expect(withdrawn.statusCode, withdrawn.body).toBe(201);
    expect((await reserve(awa, reservation(revised))).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });

  it("refuses a request revised since (OFFER_STALE), an offer past its validity (OFFER_STALE) and a short line (STOCK_CONFLICT)", async () => {
    const { at, awa, intent, offer } = await world({ stock: 1 });
    const edited = await call(kit, "PATCH", `/v1/intents/${idOf(intent)}`, awa.access, {
      payload: { quantity: 2 },
      headers: matched(intent["version"] as number),
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((await reserve(awa, reservation(offer))).json<Json>()).toMatchObject({ code: "OFFER_STALE" });

    const second = await world({ stock: 2 });
    const soon = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + HOUR_MS).toISOString();
    const brief = await offered(await published(second.awa), second.at, { valid_until: soon });
    // Both units sold over the counter: a line short of the offer answers what's free (T24).
    await movement(second.at, hisense, "shelf_sale", 2);
    expect((await reserve(second.awa, reservation(brief))).json<Json>()).toMatchObject({
      code: "STOCK_CONFLICT",
      available: 0,
    });
    await movement(second.at, hisense, "received", 1);
    kit.clock.advance(HOUR_MS);
    const late = await again(second.awa);
    expect((await reserve(late, reservation(brief))).json<Json>()).toMatchObject({ code: "OFFER_STALE" });
    expect(await counts({ ...at, owner: await again(at.owner) }, hisense)).toEqual({
      on_hand: 1,
      free: 1,
      reserved: 0,
      pooled: 0,
    });
  });

  it("refuses an offer whose registration is paused, or whose branch no longer answers requests since: its switch off, its zone closed, its merchant no longer approved (A14; FQ46): STATE_CONFLICT", async () => {
    const { zone, at, awa, offer } = await world();
    const registration = idOf(reg(at));
    const conflict = async (): Promise<void> => {
      expect((await reserve(awa, reservation(offer))).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    };
    await kit.sql`UPDATE app.branch_product SET state = 'paused', version = version + 1 WHERE id = ${registration}`;
    await conflict();
    await kit.sql`UPDATE app.branch_product SET state = 'active', version = version + 1 WHERE id = ${registration}`;
    await switched("requests", "branch", at.branchId, false);
    await conflict();
    await switched("requests", "branch", at.branchId, true);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    await conflict();
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zone.id}`;
    await verify(kit, at.merchantId, "restricted");
    await conflict();
    await verify(kit, at.merchantId, "approved", ACTIVITIES);
    expect((await reserve(awa, reservation(offer))).statusCode).toBe(201);
  });

  it("answers the first refusal in the contract's order when several apply", async () => {
    // A wrong term at the current version, with the request revised since: INVALID_REQUEST before OFFER_STALE.
    const edits = await world();
    const edited = await call(kit, "PATCH", `/v1/intents/${idOf(edits.intent)}`, edits.awa.access, {
      payload: { quantity: 2 },
      headers: matched(edits.intent["version"] as number),
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(
      (await reserve(edits.awa, reservation(edits.offer, { accepted_total_xof: TOTAL - 1 }))).json<Json>(),
    ).toMatchObject({ code: "INVALID_REQUEST", param: "accepted_total_xof" });
    // Withdrawn and past its validity: OFFER_STALE before STATE_CONFLICT.
    const brief = await world();
    const soon = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + HOUR_MS).toISOString();
    const short = await offered(await published(brief.awa), brief.at, { valid_until: soon });
    const withdrawn = await call(
      kit,
      "POST",
      `/v1/branches/${brief.at.branchId}/offers/${idOf(short)}/withdrawal`,
      brief.at.owner.access,
      { payload: {}, headers: { ...keyed(randomUUID()), ...matched(1) } },
    );
    expect(withdrawn.statusCode, withdrawn.body).toBe(201);
    kit.clock.advance(HOUR_MS);
    expect((await reserve(await again(brief.awa), reservation(short))).json<Json>()).toMatchObject({
      code: "OFFER_STALE",
    });
    // A registration paused, or a branch switched off, with its line empty: STATE_CONFLICT before STOCK_CONFLICT.
    const empty = await world({ stock: 1 });
    await movement(empty.at, hisense, "shelf_sale", 1);
    expect((await reserve(empty.awa, reservation(empty.offer))).json<Json>()).toMatchObject({
      code: "STOCK_CONFLICT",
      available: 0,
    });
    const registration = idOf(reg(empty.at));
    await kit.sql`UPDATE app.branch_product SET state = 'paused', version = version + 1 WHERE id = ${registration}`;
    expect((await reserve(empty.awa, reservation(empty.offer))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
    await kit.sql`UPDATE app.branch_product SET state = 'active', version = version + 1 WHERE id = ${registration}`;
    await switched("requests", "branch", empty.at.branchId, false);
    expect((await reserve(empty.awa, reservation(empty.offer))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
  });

  it("pauses the request's other offers: they read as they are to the buyer, ended to their branches, and can't be reserved (spec §4)", async () => {
    const { zone, at, awa, intent, offer } = await world();
    const rival = await seller(zone.id, [[hisense, "new"]]);
    const theirs = await offered(intent, rival);
    made(await reserve(awa, reservation(offer)));
    expect((await buyerOffer(awa, idOf(theirs))).json<Json>()["state"]).toBe("active");
    expect((await branchOffer(rival.owner, rival.branchId, idOf(theirs))).json<Json>()["state"]).toBe("ended");
    expect((await reserve(awa, reservation(theirs))).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    // The request takes no edit and no new offer while reserved.
    const version = (await intentOf(awa, idOf(intent))).json<Json>()["version"] as number;
    const edit = await call(kit, "PATCH", `/v1/intents/${idOf(intent)}`, awa.access, {
      payload: { description: "Autre chose" },
      headers: matched(version),
    });
    expect(edit.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    // The reserved offer can't be withdrawn by its branch: the reservation decides (FQ45).
    const withdrawal = await call(
      kit,
      "POST",
      `/v1/branches/${at.branchId}/offers/${idOf(offer)}/withdrawal`,
      at.owner.access,
      {
        payload: {},
        headers: { ...keyed(randomUUID()), ...matched(1) },
      },
    );
    expect(withdrawal.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });
});

describe("the threads while reserved (FQ85's default; spec §4, §5)", () => {
  it("reads every thread of the request read-only while the hold lasts, the reserved branch's too, and open again once cancelled", async () => {
    const { at, awa, offer } = await world();
    const opened = await call(kit, "POST", `/v1/offers/${idOf(offer)}/threads`, awa.access, {
      payload: {},
      headers: keyed(randomUUID()),
    });
    const threadId = idOf(made(opened));
    const say = (who: Who, body: string) =>
      call(kit, "POST", `/v1/threads/${threadId}/messages`, who?.access, {
        payload: { body, ...(who === awa ? {} : { branch_id: at.branchId }) },
        headers: keyed(randomUUID()),
      });
    const state = async () =>
      (await call(kit, "GET", `/v1/threads/${threadId}/messages`, awa.access)).json<Json>()["thread"] as Json;
    made(await say(awa, "Bonjour, est-il encore disponible ?"));
    const id = idOf(made(await reserve(awa, reservation(offer))));
    expect((await state())["state"]).toBe("read_only");
    expect((await say(awa, "Je passe demain.")).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await say(at.owner, "Nous vous attendons.")).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    made(await cancel(awa, id, 1));
    expect((await state())["state"]).toBe("open");
    made(await say(awa, "Finalement, je réfléchis."));
  });
});

describe("reading a reservation (getReservation, listMyReservations, listBranchReservations; B22, M12; T1, T7, T20)", () => {
  it("lets its buyer alone read it; anyone else NOT_FOUND as for none, a guest UNAUTHENTICATED", async () => {
    const { at, awa, offer } = await world();
    const value = made(await reserve(awa, reservation(offer)));
    const id = idOf(value);
    const fetched = await read(awa, id);
    expect(fetched.statusCode).toBe(200);
    expect(fetched.headers["cache-control"]).toBe("private, no-store");
    expect(fetched.json<Json>()).toEqual(value);
    const missing = await read(awa, `rsv_${word("n")}${randomUUID().slice(0, 8)}`);
    expect(missing.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    for (const who of [await shopper([]), at.owner, await cashier(at)]) {
      expect(comparable(await read(who, id))).toBe(comparable(missing));
      expect(comparable(await code(who, id))).toBe(comparable(await code(who, `rsv_${word("n")}x`)));
    }
    // A guest, and a Studio session, which isn't an app account: UNAUTHENTICATED, for it as for none.
    const studio = await operator(kit, "admin");
    for (const who of [undefined, studio]) {
      expect((await read(who, id)).json<Json>()).toMatchObject({ code: "UNAUTHENTICATED" });
      expect(comparable(await read(who, id))).toBe(comparable(await read(who, `rsv_${word("n")}x`)));
    }
  });

  it("lists the buyer's reservations: reserved first by deadline, then the others; by state now; in pages; each with its product as the reservation reads it", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    // c is another variant, at another shop: each summary must carry its own reservation's product.
    admin = await operator(kit, "admin"); // Studio's session lasts 15 minutes of the clock earlier tests moved.
    const title = `Lumo 55 ${word("v")} ${tag}`;
    const lumo = await catalog.variant(idOf(family), title, {
      attributes: [size(55), wifi(true)],
      conditions: ["new"],
    });
    const elsewhere = await seller(zone.id, [[lumo, "new"]]);
    const fifty = { type: "number", key: "ecran_pouces", value: 55, importance: "required", source: "explicit" };
    const first = await published(awa);
    const second = await published(awa);
    const third = await published(awa, publication({ requirements: [fifty] }));
    const a = made(await reserve(awa, reservation(await offered(first, at))));
    kit.clock.advance(1_000);
    const b = made(await reserve(awa, reservation(await offered(second, at))));
    kit.clock.advance(1_000);
    const c = made(await reserve(awa, reservation(await offered(third, elsewhere))));
    // b cancelled: it goes to the history, dated by its cancellation.
    kit.clock.advance(1_000);
    const cancelled = made(await cancel(awa, idOf(b), 1));
    // Lumo's next version, published after the reservation: the list keeps the version reserved (T72).
    await catalog.publish(await catalog.save(lumo, { title: `${title} bis` }));
    const all = await mine(awa);
    expect(all.statusCode).toBe(200);
    expect(items(all).map(idOf)).toEqual([idOf(a), idOf(c), idOf(b)]);
    expect(Object.keys(items(all)[0] ?? {})).toEqual([
      "id",
      "reference",
      "state",
      "branch",
      "title",
      "product",
      "quantity",
      "amount_due_xof",
      "deadline",
      "on_hold",
      "stock_exception",
    ]);
    expect(items(all).map((summary) => summary["ended_at"])).toEqual([undefined, undefined, cancelled["server_time"]]);
    // Each summary's product is its reservation's own, cancelled ones too: the variant at the version reserved.
    for (const summary of items(all)) {
      const whole = (await read(awa, idOf(summary))).json<Json>();
      expect(summary["product"]).toEqual(whole["product"]);
      expect(summary["title"]).toBe((whole["product"] as { variant: { title: string } }).variant.title);
    }
    expect(items(all).map((summary) => summary["product"])).toMatchObject([
      { variant: { id: idOf(hisense) }, condition: "new", alternative: false },
      { variant: { id: idOf(lumo), title }, catalog_version: 1, condition: "new", alternative: false },
      { variant: { id: idOf(hisense) }, condition: "new", alternative: false },
    ]);
    expect(items(await mine(awa, "?state=cancelled")).map(idOf)).toEqual([idOf(b)]);
    const page = await mine(awa, "?limit=1");
    expect(items(page).map(idOf)).toEqual([idOf(a)]);
    const next = page.json<Json>()["next_cursor"] as string;
    const later = items(await mine(awa, `?limit=1&cursor=${next}`));
    expect(later.map(idOf)).toEqual([idOf(c)]);
    expect(later[0]?.["product"]).toEqual(items(all)[1]?.["product"]);
    expect((await mine(awa, `?cursor=${idOf(a).replace("rsv_", "off_")}`)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "cursor",
    });
    // Another buyer's cursor names none of theirs.
    const other = await shopper([]);
    expect(items(await mine(other))).toEqual([]);
    expect((await mine(other, `?cursor=${idOf(a)}`)).json<Json>()).toMatchObject({ param: "cursor" });
  });

  it("orders the buyer's history by when each ended, the last first, one that expired at its deadline whatever its release, then id; the branch's by when each was reserved; one page goes on from another, from À retirer into the history", async () => {
    const { zone, at, awa } = await world({ stock: 9 });
    const held = async (who: Person, from: Seller) => {
      const intent = await published(who);
      return idOf(made(await reserve(who, reservation(await offered(intent, from)))));
    };
    const x = await held(awa, at);
    kit.clock.advance(1_000);
    // At one instant, so with one deadline.
    const tied = [await held(awa, at), await held(awa, at)].sort();
    const [y = "", y2 = ""] = tied;
    kit.clock.advance(1_000);
    const z = await held(awa, at);
    made(await cancel(awa, z, 1));
    kit.clock.advance(1_000);
    made(await cancel(awa, x, 1));
    // An hour past the tied ones' deadline, unreleased; two more are reserved elsewhere, and the first cancelled.
    kit.clock.advance(DAY_MS + HOUR_MS);
    const later = await again(awa);
    const owner = await again(at.owner);
    const elsewhere = await seller(zone.id, [[hisense, "new"]]);
    const v = await held(later, elsewhere);
    const w = await held(later, elsewhere);
    kit.clock.advance(1_000);
    made(await cancel(later, v, 1));
    const order = [w, v, y, y2, x, z];
    expect(items(await mine(later)).map(idOf)).toEqual(order);
    /** The list, one at a time, `between` done once `after` is shown. */
    const walked = async (after?: string, between?: () => Promise<void>) => {
      const found: string[] = [];
      let cursor = "";
      while (found.length <= order.length) {
        const page = await mine(later, `?limit=1${cursor}`);
        found.push(...items(page).map(idOf));
        const next = page.json<Json>()["next_cursor"];
        if (typeof next !== "string") break;
        cursor = `&cursor=${next}`;
        if (next === after) await between?.();
      }
      return found;
    };
    expect(await walked()).toEqual(order);
    // Their release, a second later, both at once as on one line, changes no place: between the two, then after.
    kit.clock.advance(1_000);
    const release = async () => {
      expect([await lapseNow(y), await lapseNow(y2)]).toEqual(["released", "ended"]);
    };
    expect(await walked(y, release)).toEqual(order);
    expect(await walked()).toEqual(order);
    const branch = items(await branchList(owner, at.branchId)).map(idOf);
    expect(branch).toEqual([z, y, y2, x]);
  });

  it("lists a branch's reservations for its cashier and owner (confirm_pickups): no code, buyer or request; its clerk FORBIDDEN, other staff NOT_FOUND", async () => {
    const { at, awa, offer } = await world();
    const value = made(await reserve(awa, reservation(offer)));
    const pickup = (await code(awa, idOf(value))).json<Json>()["code"] as string;
    const counter = await cashier(at);
    for (const who of [counter, at.owner]) {
      const answer = await branchList(who, at.branchId);
      expect(answer.statusCode, answer.body).toBe(200);
      const [item] = items(answer);
      expect(Object.keys(item ?? {})).toEqual(RESERVATION_KEYS.slice(0, 14));
      expect(item).toMatchObject({
        id: idOf(value),
        reference: value["reference"],
        state: "reserved",
        total_xof: TOTAL,
      });
      for (const absent of [pickup, awa.id, awa.phone, String(BUDGET), NOTE, value["intent_id"] as string]) {
        expect(answer.body).not.toContain(absent);
      }
    }
    expect((await branchList(await clerk(at), at.branchId)).json<Json>()).toMatchObject({ code: "FORBIDDEN" });
    const elsewhere = await seller((await area()).id, [[hisense, "new"]]);
    const theirs = await cashier(elsewhere);
    const missing = await branchList(theirs, `brn_${word("n")}${randomUUID().slice(0, 8)}`);
    expect(missing.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    expect(comparable(await branchList(theirs, at.branchId))).toBe(comparable(missing));
    expect(comparable(await branchList(awa, at.branchId))).toBe(comparable(missing));
  });
});

describe("a lapse (A05; T1): read expired at its deadline, released once by whichever comes first", () => {
  it("reads expired from the deadline with the worker stopped, its units free at every read; a movement on its line releases it, and the job finds it ended", async () => {
    const { at, awa, intent, offer } = await world({ stock: 1 });
    const value = made(await reserve(awa, reservation(offer)));
    const id = idOf(value);
    kit.clock.advance(DAY_MS - 1);
    const buyerNow = await again(awa);
    expect((await read(buyerNow, id)).json<Json>()["state"]).toBe("reserved");
    kit.clock.advance(1);
    const owner = await again(at.owner);
    const shopNow = { ...at, owner };
    expect((await read(buyerNow, id)).json<Json>()["state"]).toBe("expired");
    expect((await code(buyerNow, id)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await branchList(owner, at.branchId)).json<Json>()["items"]).toMatchObject([{ id, state: "expired" }]);
    // The list dates its end at the deadline, before its release and after one that comes later.
    const lapsed = { id, state: "expired", ended_at: value["deadline"] };
    expect(items(await mine(buyerNow))).toMatchObject([lapsed]);
    kit.clock.advance(60_000);
    // The request reads as it would unreserved; the offer as it stands; the units free (T1).
    expect((await intentOf(buyerNow, idOf(intent))).json<Json>()["state"]).toBe("active");
    expect((await buyerOffer(buyerNow, idOf(offer))).json<Json>()["state"]).toBe("active");
    expect(await counts(shopNow, hisense)).toEqual({ on_hand: 1, free: 1, reserved: 0, pooled: 0 });
    expect(await reasons(at, hisense)).toEqual(["received", "reserve"]);
    // A shelf sale on the line releases it first, then sells the unit.
    await movement(shopNow, hisense, "shelf_sale", 1);
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release", "shelf_sale"]);
    const [stored] = await kit.sql<{ state: string; version: number }[]>`
      SELECT state, version FROM app.reservation WHERE id = ${id}`;
    expect(stored).toEqual({ state: "expired", version: 2 });
    expect(items(await mine(buyerNow))).toMatchObject([lapsed]);
    const [voided] = await kit.sql<{ current: number }[]>`
      SELECT count(*)::int AS current FROM app.pickup_credential WHERE reservation_id = ${id} AND voided_at IS NULL`;
    expect(voided?.current).toBe(0);
    expect(await lapseNow(id)).toBe("ended");
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release", "shelf_sale"]);
    const events = await kit.sql<{ event_type: string }[]>`
      SELECT event_type FROM app.outbox_event WHERE aggregate_id = ${id} ORDER BY occurred_at, event_type`;
    expect(events.map((event) => event.event_type)).toEqual(["reservation.created", "reservation.expired"]);
  });

  it("is released by the worker's job at its deadline, once; early, the job waits", async () => {
    const { at, awa, offer } = await world({ stock: 1 });
    const id = idOf(made(await reserve(awa, reservation(offer))));
    expect(await lapseNow(id)).toBe("early");
    kit.clock.advance(DAY_MS);
    expect(await lapseNow(id)).toBe("released");
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release"]);
    const owner = await again(at.owner);
    expect(await counts({ ...at, owner }, hisense)).toEqual({ on_hand: 1, free: 1, reserved: 0, pooled: 0 });
  });

  it("lets the buyer reserve again once the hold lapsed, the earlier one released first (one held per request)", async () => {
    const { zone, at, awa, intent, offer } = await world({ stock: 1 });
    const rival = await seller(zone.id, [[hisense, "new"]], { stock: 1 });
    const theirs = await offered(intent, rival);
    const first = made(await reserve(awa, reservation(offer)));
    kit.clock.advance(DAY_MS);
    const later = await again(awa);
    const second = made(await reserve(later, reservation(theirs)));
    expect((await read(later, idOf(first))).json<Json>()["state"]).toBe("expired");
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release"]);
    expect(second["state"]).toBe("reserved");
    // The release has no key and a request of its own, never the command that happened to make it.
    const moves = await kit.sql<{ reservation_id: string; reason: string; key: string | null; request_id: string }[]>`
      SELECT reservation_id, reason, idempotency_key AS key, request_id FROM app.stock_move
      WHERE reservation_id IN (${idOf(first)}, ${idOf(second)}) AND reason IN ('release', 'reserve')
      ORDER BY recorded_at, version_after`;
    const release = moves.find((row) => row.reason === "release");
    const reserving = moves.find((row) => row.reservation_id === idOf(second));
    expect(release?.key).toBeNull();
    expect(release?.request_id).not.toBe(reserving?.request_id);
    // The same offer again, once that one is cancelled.
    made(await cancel(later, idOf(second), 1));
    expect(made(await reserve(later, reservation(offer)))["state"]).toBe("reserved");
  });
});

describe("cancelReservation (B22; spec §4, §14; A05; T54)", () => {
  it("returns the units once, voids the code and opens the request again; a retry answers the same, a second cancel STATE_CONFLICT", async () => {
    const { at, awa, intent, offer } = await world({ stock: 1 });
    const value = made(await reserve(awa, reservation(offer)));
    const id = idOf(value);
    expect((await cancel(awa, id, null)).json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "If-Match" });
    expect((await cancel(awa, id, 1, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    expect((await cancel(awa, id, 3)).json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 1 });
    const stranger = await shopper([]);
    expect(comparable(await cancel(stranger, id, 1))).toBe(
      comparable(await cancel(stranger, `rsv_${word("n")}${randomUUID().slice(0, 8)}`, 1)),
    );
    const shown = (await code(awa, id)).json<Json>()["code"] as string;
    const key = randomUUID();
    const answer = await cancel(awa, id, 1, key);
    expect(answer.statusCode, answer.body).toBe(201);
    expect(answer.json<Json>()).toMatchObject({ state: "cancelled", version: 2 });
    expect(answer.body).not.toContain(shown);
    // The release is the command's: its key and its request, as the event's (T22, T54).
    const [released] = await kit.sql<{ idempotency_key: string; request_id: string }[]>`
      SELECT idempotency_key, request_id FROM app.stock_move WHERE reservation_id = ${id} AND reason = 'release'`;
    const [told] = await kit.sql<{ request_id: string }[]>`
      SELECT correlation_id AS request_id FROM app.outbox_event
      WHERE aggregate_id = ${id} AND event_type = 'reservation.cancelled'`;
    expect(released).toEqual({ idempotency_key: key, request_id: told?.request_id });
    expect(comparable(await cancel(awa, id, 1, key))).toBe(comparable(answer));
    expect((await cancel(awa, id, 2)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release"]);
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 1, reserved: 0, pooled: 0 });
    expect((await code(awa, id)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await intentOf(awa, idOf(intent))).json<Json>()["state"]).toBe("active");
    expect((await buyerOffer(awa, idOf(offer))).json<Json>()["state"]).toBe("active");
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${id} AND event_type = 'reservation.cancelled'`;
    expect(events).toEqual([
      {
        event_type: "reservation.cancelled",
        payload: { reservation_id: id, intent_id: idOf(intent), offer_id: idOf(offer), branch_id: at.branchId },
      },
    ]);
  });

  it("refuses one past its deadline (STATE_CONFLICT), whatever the worker has done", async () => {
    const { awa, offer } = await world();
    const id = idOf(made(await reserve(awa, reservation(offer))));
    kit.clock.advance(DAY_MS);
    const late = await again(awa);
    expect((await cancel(late, id, 1)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });

  it("leaves a request past its expiry expired once cancelled (spec §4): only renewIntent resumes it", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const offer = await offered(intent, at);
    // Reserved an hour before the request's expiry: the hold runs past it.
    kit.clock.set(new Date(Date.parse(intent["expires_at"] as string) - HOUR_MS).toISOString());
    let buyerNow = await again(awa);
    const id = idOf(made(await reserve(buyerNow, reservation(offer))));
    expect((await intentOf(buyerNow, idOf(intent))).json<Json>()["state"]).toBe("reserved");
    kit.clock.advance(2 * HOUR_MS);
    buyerNow = await again(awa);
    expect((await intentOf(buyerNow, idOf(intent))).json<Json>()["state"]).toBe("reserved");
    expect(made(await cancel(buyerNow, id, 1))["state"]).toBe("cancelled");
    expect((await intentOf(buyerNow, idOf(intent))).json<Json>()["state"]).toBe("expired");
  });
});

describe("the pickup code (getPickupCode, reissuePickupCode; B23; spec §14; T13)", () => {
  it("shows six digits its digest matches, no-store; a reissue voids it for the next, audited; 5 an hour, then RATE_LIMITED; a replay never limited", async () => {
    const { awa, offer } = await world();
    const id = idOf(made(await reserve(awa, reservation(offer))));
    const shown = await code(awa, id);
    expect(shown.statusCode).toBe(200);
    expect(shown.headers["cache-control"]).toBe("private, no-store");
    const value = shown.json<Json>();
    expect(Object.keys(value)).toEqual(["reservation_id", "code", "expires_at", "server_time"]);
    const first = value["code"] as string;
    const keys = pickupKeys(kit.auth.pickupKey);
    const current = async () => {
      const [row] = await kit.sql<{ digest: Buffer }[]>`
        SELECT digest FROM app.pickup_credential WHERE reservation_id = ${id} AND voided_at IS NULL`;
      return row?.digest ?? Buffer.alloc(0);
    };
    expect(pickupCodeMatches(keys, id, await current(), first)).toBe(true);
    const key = randomUUID();
    const reissued = await reissue(awa, id, key);
    expect(reissued.statusCode, reissued.body).toBe(201);
    expect(Object.keys(reissued.json<Json>())).toEqual(["reservation_id", "reissued_at", "server_time"]);
    const next = (await code(awa, id)).json<Json>()["code"] as string;
    expect(pickupCodeMatches(keys, id, await current(), first)).toBe(first === next);
    expect(pickupCodeMatches(keys, id, await current(), next)).toBe(true);
    const audit = await kit.sql<{ issued_by: string; voided: boolean }[]>`
      SELECT issued_by, voided_at IS NOT NULL AS voided FROM app.pickup_credential
      WHERE reservation_id = ${id} ORDER BY issued_at, voided_at NULLS LAST`;
    expect(audit).toEqual([
      { issued_by: awa.id, voided: true },
      { issued_by: awa.id, voided: false },
    ]);
    for (const text of [reissued.body, logText(kit.logs)]) {
      expect(text).not.toContain(first);
      expect(text).not.toContain(next);
    }
    // Four more in the hour, then RATE_LIMITED before anything is looked up, even for another's id.
    for (let turn = 0; turn < 4; turn += 1) expect((await reissue(awa, id)).statusCode).toBe(201);
    const limited = await reissue(awa, id);
    expect(limited.json<Json>()).toMatchObject({ code: "RATE_LIMITED" });
    expect(limited.headers["retry-after"]).toBeDefined();
    expect((await reissue(awa, `rsv_${word("n")}x`)).json<Json>()).toMatchObject({ code: "RATE_LIMITED" });
    // The first key's answer is replayed, not limited.
    expect(comparable(await reissue(awa, id, key))).toBe(comparable(reissued));
    // Another's reservation: NOT_FOUND, as none (T7).
    const other = await shopper([]);
    expect(comparable(await reissue(other, id))).toBe(comparable(await reissue(other, `rsv_${word("n")}y`)));
  });
});

describe("the races T24's locks settle (ADR-042; A08)", () => {
  it("gives the last unit to one buyer: the other STOCK_CONFLICT with 0 available (A08)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]], { stock: 1 });
    const awa = await shopper([zone.id]);
    const ali = await shopper([zone.id]);
    const one = await offered(await published(awa), at);
    const two = await offered(await published(ali), at);
    const answers = await whileHolding(
      (tx) =>
        tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} FOR UPDATE`,
      () => Promise.all([reserve(awa, reservation(one)), reserve(ali, reservation(two))]),
      2,
    );
    const statuses = answers.map((answer) => answer.statusCode).sort();
    expect(statuses).toEqual([201, 409]);
    const refused = answers.find((answer) => answer.statusCode === 409);
    expect(refused?.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 0 });
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 0, reserved: 1, pooled: 0 });
  });

  it("a reservation waiting on the buyer's edit finds the request revised: OFFER_STALE", async () => {
    const { awa, intent, offer } = await world();
    const id = idOf(intent);
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => reserve(awa, reservation(offer)),
      1,
      async (tx) => {
        await tx`
          INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                           quantity, warranty, accepts_alternatives, created_at)
          SELECT intent_id, 2, entry_id, entry_version, requirements, condition, 2, warranty,
                 accepts_alternatives, created_at
          FROM app.intent_revision WHERE intent_id = ${id} AND revision = 1`;
        await tx`UPDATE app.intent SET revision = 2, version = version + 1 WHERE id = ${id}`;
      },
    );
    expect(answer.json<Json>()).toMatchObject({ code: "OFFER_STALE" });
  });

  it("a revision of the offer that goes first makes the version reviewed stale; one that comes after finds the request reserved", async () => {
    const { at, awa, intent, offer } = await world();
    const offerId = idOf(offer);
    const revise = () =>
      call(kit, "POST", `/v1/branches/${at.branchId}/offers/${offerId}/revisions`, at.owner.access, {
        payload: restated(terms(intent, at, reg(at), { unit_price_xof: PRICE - 500 })),
        headers: { ...keyed(randomUUID()), ...matched(1) },
      });
    // The revision holds the request shared and waits on the offer; the reservation waits on the request.
    const [revised, stale] = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.offer WHERE id = ${offerId} FOR NO KEY UPDATE`,
      async () => {
        const first = revise();
        await new Promise((resolve) => setTimeout(resolve, 150));
        return Promise.all([first, reserve(awa, reservation(offer))]);
      },
      2,
    );
    expect(revised.statusCode, revised.body).toBe(201);
    expect(stale.json<Json>()).toMatchObject({ code: "OFFER_STALE" });
    // The reservation first, waiting on the line; the revision waits on the request, then finds it reserved.
    const current = made(revised);
    const [reserved, late] = await whileHolding(
      (tx) =>
        tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} FOR UPDATE`,
      async () => {
        const first = reserve(awa, reservation(current));
        await new Promise((resolve) => setTimeout(resolve, 150));
        return Promise.all([
          first,
          call(kit, "POST", `/v1/branches/${at.branchId}/offers/${offerId}/revisions`, at.owner.access, {
            payload: restated(terms(intent, at, reg(at), { unit_price_xof: PRICE - 900 })),
            headers: { ...keyed(randomUUID()), ...matched(2) },
          }),
        ]);
      },
      2,
    );
    expect(reserved.statusCode, reserved.body).toBe(201);
    expect(late.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });

  it("a reservation waiting on a pause of the registration finds it paused: STATE_CONFLICT", async () => {
    const { at, awa, offer } = await world();
    const registration = idOf(reg(at));
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE id = ${registration} FOR UPDATE`,
      () => reserve(awa, reservation(offer)),
      1,
      async (tx) => {
        await tx`UPDATE app.branch_product SET state = 'paused', version = version + 1 WHERE id = ${registration}`;
      },
    );
    expect(answer.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });

  it("a cancellation and the lapse job before the deadline: the cancellation releases once, the job waits or finds it ended", async () => {
    const { at, awa, offer } = await world({ stock: 1 });
    const id = idOf(made(await reserve(awa, reservation(offer))));
    const [cancelled, lapse] = await whileHolding(
      (tx) =>
        tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} FOR UPDATE`,
      () => Promise.all([cancel(awa, id, 1), lapseNow(id)]),
      2,
    );
    expect(cancelled.statusCode, cancelled.body).toBe(201);
    expect(["early", "ended"]).toContain(lapse);
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release"]);
  });

  it("the lapse job due at the deadline and another buyer's reservation on the line release once, whichever takes it first (A05, A08)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]], { stock: 1 });
    const awa = await shopper([zone.id]);
    const ali = await shopper([zone.id]);
    const one = await offered(await published(awa), at);
    const two = await offered(await published(ali), at);
    const id = idOf(made(await reserve(awa, reservation(one))));
    kit.clock.advance(DAY_MS);
    const aliNow = await again(ali);
    const [lapse, second] = await whileHolding(
      (tx) =>
        tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} FOR UPDATE`,
      () => Promise.all([lapseNow(id), reserve(aliNow, reservation(two))]),
      2,
    );
    expect(["released", "ended"]).toContain(lapse);
    expect(second.statusCode, second.body).toBe(201);
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release", "reserve"]);
    const owner = await again(at.owner);
    expect(await counts({ ...at, owner }, hisense)).toEqual({ on_hand: 1, free: 0, reserved: 1, pooled: 0 });
  });

  it("the job first at the deadline releases; a cancellation after it finds the reservation expired, one release", async () => {
    const { at, awa, offer } = await world({ stock: 1 });
    const id = idOf(made(await reserve(awa, reservation(offer))));
    kit.clock.advance(DAY_MS);
    expect(await lapseNow(id)).toBe("released");
    expect((await cancel(await again(awa), id, 1)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await reasons(at, hisense)).toEqual(["received", "reserve", "release"]);
  });
});

// ---- Spec §9's physical exceptions (slice 5's second part, docs/plans/stage-2-stock-exceptions.md; M11, B22,
// M12; A05; T1, T22, T23, T24).

/** Records a movement of the shop's line of `hisense`, new, as its owner (M11). */
const recorded = (at: Seller & { owner: Person }, body: Json) =>
  call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
    payload: { variant_id: idOf(hisense), condition: "new", ...body },
    headers: keyed(randomUUID()),
  });

/** The line's version now, which a count starts from. */
async function lineVersion(at: Shop & { owner: Person }): Promise<number> {
  const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/stock`, at.owner.access);
  const line = items(answer).find((item) => (item["variant"] as Json)["id"] === idOf(hisense));
  return line?.["version"] as number;
}

/** The line's newest movement, as the branch's history reads it. */
async function lastMovement(at: Shop & { owner: Person }): Promise<Json | undefined> {
  return items(await call(kit, "GET", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access))[0];
}

/** The shop's exceptions, oldest first: open or closed, and the reservations each snapshot names. */
async function exceptions(at: Shop): Promise<{ open: boolean; reservations: string[] }[]> {
  return kit.sql<{ open: boolean; reservations: string[] }[]>`
    SELECT e.closed_at IS NULL AS open,
           ARRAY(SELECT x.reservation_id FROM app.stock_exception_reservation x
                 WHERE x.exception_id = e.id ORDER BY x.reservation_id COLLATE "C") AS reservations
    FROM app.stock_exception e WHERE e.branch_id = ${at.branchId} ORDER BY e.opened_at, e.id COLLATE "C"`;
}

const byId = (...ids: string[]) => [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

describe("spec §9's physical exceptions: promises kept, uncovered, and nothing new from the line", () => {
  it("a discrepancy past free stock leaves the promised unit uncovered, the reservation kept and flagged, and nothing new reserved; units received cover it first", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]], { stock: 2 });
    const awa = await shopper([zone.id]);
    const ali = await shopper([zone.id]);
    const first = await offered(await published(awa), at);
    const second = await offered(await published(ali), at);
    const held = idOf(made(await reserve(awa, reservation(first))));
    const broken = await recorded(at, { reason: "discrepancy", quantity: 2, note: "Deux écrans fissurés" });
    expect(broken.statusCode, broken.body).toBe(201);
    expect(broken.json<Json>()).toMatchObject({
      reason: "discrepancy",
      on_hand_delta: -2,
      free_delta: -1,
      reserved_delta: 0,
      pooled_delta: 0,
      uncovered_delta: 1,
      counts_after: { on_hand: 0, free: 0, reserved: 1, pooled: 0, uncovered: 1 },
    });
    expect(await counts(at, hisense)).toEqual({ on_hand: 0, free: 0, reserved: 1, pooled: 0, uncovered: 1 });
    // Kept, and flagged, for its buyer and at the counter (M12); its exception names it.
    expect((await read(awa, held)).json<Json>()).toMatchObject({ state: "reserved", stock_exception: true });
    expect(items(await mine(awa))).toMatchObject([{ id: held, stock_exception: true }]);
    expect(items(await branchList(await cashier(at), at.branchId))).toMatchObject([
      { id: held, stock_exception: true },
    ]);
    expect(await exceptions(at)).toEqual([{ open: true, reservations: [held] }]);
    // Nothing new from the line: the other buyer's preview and reservation; a shelf sale; nor more broken
    // than the branch has.
    expect((await preview(ali, reservation(second))).json<Json>()).toMatchObject({
      code: "STOCK_CONFLICT",
      available: 0,
    });
    expect((await reserve(ali, reservation(second))).json<Json>()).toMatchObject({
      code: "STOCK_CONFLICT",
      available: 0,
    });
    const sold = await recorded(at, { reason: "shelf_sale", quantity: 1 });
    expect(sold.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 0 });
    const more = await recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran tombé" });
    expect(more.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 0 });
    // Two received: the first covers the uncovered unit, the second is free; the exception closes, the flag
    // goes, and the line takes reservations again.
    const receipt = await recorded(at, { reason: "received", quantity: 2 });
    expect(receipt.statusCode, receipt.body).toBe(201);
    expect(receipt.json<Json>()).toMatchObject({
      on_hand_delta: 2,
      free_delta: 1,
      uncovered_delta: -1,
      counts_after: { on_hand: 2, free: 1, reserved: 1, pooled: 0 },
    });
    expect(receipt.json<Json>()["counts_after"]).not.toHaveProperty("uncovered");
    expect((await read(awa, held)).json<Json>()).toMatchObject({ state: "reserved", stock_exception: false });
    expect(await exceptions(at)).toEqual([{ open: false, reservations: [held] }]);
    expect((await reserve(ali, reservation(second))).statusCode).toBe(201);
    expect(await counts(at, hisense)).toEqual({ on_hand: 2, free: 0, reserved: 2, pooled: 0 });
  });

  it("a cancellation gives its units back to the uncovered ones first, closing the exception for every reservation of the line", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]], { stock: 2 });
    const awa = await shopper([zone.id]);
    const ali = await shopper([zone.id]);
    const mineHeld = made(await reserve(awa, reservation(await offered(await published(awa), at))));
    const theirs = idOf(made(await reserve(ali, reservation(await offered(await published(ali), at)))));
    expect((await recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran fissuré" })).statusCode).toBe(201);
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 0, reserved: 2, pooled: 0, uncovered: 1 });
    expect(await exceptions(at)).toEqual([{ open: true, reservations: byId(idOf(mineHeld), theirs) }]);
    expect((await read(ali, theirs)).json<Json>()["stock_exception"]).toBe(true);
    // The buyer cancels: the unit that wasn't there covers the uncovered one; nothing comes back free.
    expect((await cancel(awa, idOf(mineHeld), mineHeld["version"] as number)).statusCode).toBe(201);
    expect(await lastMovement(at)).toMatchObject({
      reason: "release",
      on_hand_delta: 0,
      free_delta: 0,
      reserved_delta: -1,
      uncovered_delta: -1,
      counts_after: { on_hand: 1, free: 0, reserved: 1, pooled: 0 },
      recorded_by: { source: "reservation" },
    });
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 0, reserved: 1, pooled: 0 });
    expect((await read(ali, theirs)).json<Json>()).toMatchObject({ state: "reserved", stock_exception: false });
    expect(await exceptions(at)).toEqual([{ open: false, reservations: byId(idOf(mineHeld), theirs) }]);
  });

  it("a second shortfall uncovers more under the same exception, past on hand refused with the units on hand; it closes once every unit is covered", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]], { stock: 2 });
    const awa = await shopper([zone.id]);
    const ali = await shopper([zone.id]);
    const mineHeld = idOf(made(await reserve(awa, reservation(await offered(await published(awa), at)))));
    const theirs = idOf(made(await reserve(ali, reservation(await offered(await published(ali), at)))));
    expect((await recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran fissuré" })).statusCode).toBe(201);
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 0, reserved: 2, pooled: 0, uncovered: 1 });
    // One unit on hand, none free: more broken than on hand is refused with the units on hand.
    const past = await recorded(at, { reason: "discrepancy", quantity: 2, note: "Deux écrans tombés" });
    expect(past.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 1 });
    const more = await recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran tombé" });
    expect(more.statusCode, more.body).toBe(201);
    expect(more.json<Json>()).toMatchObject({
      on_hand_delta: -1,
      free_delta: 0,
      uncovered_delta: 1,
      counts_after: { on_hand: 0, free: 0, reserved: 2, pooled: 0, uncovered: 2 },
    });
    const both = byId(mineHeld, theirs);
    expect(await exceptions(at)).toEqual([{ open: true, reservations: both }]);
    // One received covers one of the two: still open, both still flagged.
    expect((await recorded(at, { reason: "received", quantity: 1 })).statusCode).toBe(201);
    expect(await counts(at, hisense)).toEqual({ on_hand: 1, free: 0, reserved: 2, pooled: 0, uncovered: 1 });
    expect((await read(awa, mineHeld)).json<Json>()["stock_exception"]).toBe(true);
    expect(await exceptions(at)).toEqual([{ open: true, reservations: both }]);
    // A count that finds both covers the last and closes it, once.
    const found = await recorded(at, { reason: "count", counted_on_hand: 2, expected_version: await lineVersion(at) });
    expect(found.json<Json>()).toMatchObject({
      on_hand_delta: 1,
      free_delta: 0,
      uncovered_delta: -1,
      counts_after: { on_hand: 2, free: 0, reserved: 2, pooled: 0 },
    });
    expect((await read(ali, theirs)).json<Json>()["stock_exception"]).toBe(false);
    expect(await exceptions(at)).toEqual([{ open: false, reservations: both }]);
  });

  it("a lapse covers first: at every read with the worker stopped, then once by its release", async () => {
    const { at, awa, offer } = await world({ stock: 1 });
    const id = idOf(made(await reserve(awa, reservation(offer))));
    expect((await recorded(at, { reason: "discrepancy", quantity: 1, note: "Écran fissuré" })).statusCode).toBe(201);
    expect(await counts(at, hisense)).toEqual({ on_hand: 0, free: 0, reserved: 1, pooled: 0, uncovered: 1 });
    kit.clock.advance(DAY_MS);
    const buyerNow = await again(awa);
    const shopNow = { ...at, owner: await again(at.owner) };
    // Past its deadline: expired, unflagged; its unit covers the uncovered one at the read, none comes back free.
    expect((await read(buyerNow, id)).json<Json>()).toMatchObject({ state: "expired", stock_exception: false });
    expect(await counts(shopNow, hisense)).toEqual({ on_hand: 0, free: 0, reserved: 0, pooled: 0 });
    expect(await exceptions(at)).toEqual([{ open: true, reservations: [id] }]);
    // Released once, by the job: as read.
    expect(await lapseNow(id)).toBe("released");
    expect(await lastMovement(shopNow)).toMatchObject({
      reason: "release",
      free_delta: 0,
      reserved_delta: -1,
      uncovered_delta: -1,
    });
    expect(await counts(shopNow, hisense)).toEqual({ on_hand: 0, free: 0, reserved: 0, pooled: 0 });
    expect(await exceptions(at)).toEqual([{ open: false, reservations: [id] }]);
  });

  it("a count that finds fewer units than the line promises uncovers the rest; one that finds enough settles it", async () => {
    const { at, awa, offer } = await world({ stock: 2 });
    const id = idOf(made(await reserve(awa, reservation(offer))));
    const short = await recorded(at, {
      reason: "count",
      counted_on_hand: 0,
      expected_version: await lineVersion(at),
      note: "Inventaire du soir",
    });
    expect(short.statusCode, short.body).toBe(201);
    expect(short.json<Json>()).toMatchObject({
      on_hand_delta: -2,
      free_delta: -1,
      uncovered_delta: 1,
      counts_after: { on_hand: 0, free: 0, reserved: 1, pooled: 0, uncovered: 1 },
    });
    expect((await read(awa, id)).json<Json>()["stock_exception"]).toBe(true);
    const found = await recorded(at, { reason: "count", counted_on_hand: 3, expected_version: await lineVersion(at) });
    expect(found.json<Json>()).toMatchObject({
      on_hand_delta: 3,
      free_delta: 2,
      uncovered_delta: -1,
      counts_after: { on_hand: 3, free: 2, reserved: 1, pooled: 0 },
    });
    expect((await read(awa, id)).json<Json>()["stock_exception"]).toBe(false);
    expect(await exceptions(at)).toEqual([{ open: false, reservations: [id] }]);
  });

  it("a discrepancy and a reservation racing for the line's last free unit: either order keeps every promise counted (T24)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]], { stock: 2 });
    const awa = await shopper([zone.id]);
    const ali = await shopper([zone.id]);
    const held = idOf(made(await reserve(awa, reservation(await offered(await published(awa), at)))));
    const second = await offered(await published(ali), at);
    const [taken, broken] = await whileHolding(
      (tx) =>
        tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} FOR UPDATE`,
      () =>
        Promise.all([
          reserve(ali, reservation(second)),
          recorded(at, { reason: "discrepancy", quantity: 2, note: "Deux écrans volés" }),
        ]),
      2,
    );
    expect(broken.statusCode, broken.body).toBe(201);
    if (taken.statusCode === 201) {
      // The reservation first: the discrepancy found free stock empty and uncovered both units.
      const theirs = idOf(taken.json<Json>());
      expect(await counts(at, hisense)).toEqual({ on_hand: 0, free: 0, reserved: 2, pooled: 0, uncovered: 2 });
      expect(await exceptions(at)).toEqual([{ open: true, reservations: byId(held, theirs) }]);
    } else {
      // The discrepancy first: the unit it left free was gone, so nothing was there to reserve.
      expect(taken.json<Json>()).toMatchObject({ code: "STOCK_CONFLICT", available: 0 });
      expect(await counts(at, hisense)).toEqual({ on_hand: 0, free: 0, reserved: 1, pooled: 0, uncovered: 1 });
      expect(await exceptions(at)).toEqual([{ open: true, reservations: [held] }]);
    }
  });
});
