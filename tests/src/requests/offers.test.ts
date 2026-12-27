// A branch's offers and its buyer's comparison (slice 4's first part, docs/plans/stage-2-offers.md sections 4
// and 5; spec §5, §9, §18; cat §5.3, §7, §8.1, CAT-11; FQ51, FQ61, FQ69, FQ74, FQ82; T1, T7, T8, T10, T14,
// T20, T22, T26, T27, T28, T46, T54, T65, T66, T71, T72, T73): createOffer, reviseOffer, withdrawOffer,
// getBranchOffer and listBranchOffers through the policy and the predicate; getOffer, declineOffer and
// listIntentMatches for the request's buyer alone, never above the budget; each state both sides read; a
// branch's ended leads; and the races T24's locks settle.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { plantUpload, shop, staff, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const DAY_MS = 86_400_000;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 264_913;
/** One unit's price, and the delivery fee on top: a total within the budget. */
const PRICE = 150_000;
const FEE = { label: "Livraison", amount_xof: 2_500 };
const NOTE = "Pour la boutique du marché: note-sentinelle-Q4W";
const OFFER_NOTE = "Carton d'origine, télécommande incluse";
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let fridges: string;
let family: Json;
let hisense: Json;
let vista: Json;
let small: Json;
let cooler: Json;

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

/** The shop's `index`th registration (as `seller` made them, in order). */
const reg = (at: Seller, index = 0): Json => {
  const found = at.registrations[index];
  if (found === undefined) throw new Error(`offers: no registration ${String(index)}`);
  return found;
};

/** A fresh active zone of the tests' city. */
async function area(name = `Zone ${word("z")}`): Promise<{ id: string; name: string }> {
  return places.zone(city.id, true, `${name} ${tag}`);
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

/** Receives `quantity` units of the variant in that condition at the shop's branch (M11). */
async function receive(at: Shop, variant: Json, condition: "new" | "used", quantity: number): Promise<void> {
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
    payload: { variant_id: idOf(variant), reason: "received", quantity, condition },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`offers: receiving answered ${answer.body}`);
}

/** Sells `quantity` units over the counter at the shop's branch, from its free units (M11). */
async function sell(at: Shop, variant: Json, condition: "new" | "used", quantity: number): Promise<void> {
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
    payload: { variant_id: idOf(variant), reason: "shelf_sale", quantity, condition },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`offers: selling answered ${answer.body}`);
}

async function register(at: Shop, rows: readonly Row[], availability: "available" | "unknown"): Promise<Json[]> {
  if (rows.length === 0) return [];
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({
        variant_id: idOf(variant),
        condition,
        ...(availability === "unknown" ? {} : { availability }),
      })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`offers: registering answered ${answer.body}`);
  return (answer.json<Json>()["results"] as Json[]).map((result) => result["registration"] as Json);
}

/** A registration's version now, which a change names (M07). */
async function versionOf(registration: Json | string): Promise<number> {
  const id = typeof registration === "string" ? registration : idOf(registration);
  const [row] = await kit.sql<{ version: number }[]>`SELECT version FROM app.branch_product WHERE id = ${id}`;
  if (row === undefined) throw new Error(`offers: no registration ${id}`);
  return row.version;
}

/** Changes the shop's registrations as its owner (M07). */
async function change(at: Shop, changes: readonly Json[]): Promise<void> {
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
    payload: { changes, confirmed: true },
    headers: { "idempotency-key": randomUUID() },
  });
  const outcomes =
    answer.statusCode === 201 ? (answer.json<Json>()["results"] as Json[]).map((row) => row["outcome"]) : [];
  if (outcomes.length !== changes.length || outcomes.some((outcome) => outcome !== "changed"))
    throw new Error(`offers: changing answered ${answer.body}`);
}

interface Stocked {
  /** Units received on each registration's line: 5 unless said. */
  readonly stock?: number;
  /** As registered: available unless said. */
  readonly availability?: "available" | "unknown";
  readonly categories?: readonly string[];
}

/** A verified shop in `zoneId` with these registrations, each line holding `stock` units. */
async function seller(zoneId: string, rows: readonly Row[], options: Stocked = {}): Promise<Seller> {
  const made = await shop(kit, zoneId, options.categories ?? [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  const registrations = await register(made, rows, options.availability ?? "available");
  const stock = options.stock ?? 5;
  if (stock > 0) for (const [variant, condition] of rows) await receive(made, variant, condition, stock);
  return { ...made, registrations };
}

/** A sales clerk of the shop's branch, who answers requests (spec §18). */
const clerk = (at: Shop) => staff(kit, at.merchantId, at.branchId, "sales_clerk");

async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`offers: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`offers: the switch answered ${applied.body}`);
}

/** Merges `duplicate` into `target` as Studio's admin (S02; ADR-053). */
async function mergeInto(duplicate: Json, target: Json): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
    payload: { source_variant_id: idOf(duplicate), target_variant_id: idOf(target) },
  });
  if (preview.statusCode !== 200) throw new Error(`offers: the merge's preview answered ${preview.body}`);
  const merged = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même téléviseur" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (merged.statusCode !== 201) throw new Error(`offers: the merge answered ${merged.body}`);
}

/** What archiving the entry would touch, as Studio's preview counts it (S02 / Archivage). */
async function archiveCounts(entryId: string): Promise<Json> {
  const preview = await call(kit, "POST", "/v1/studio/catalog-archive-previews", admin.access, {
    payload: { entry_id: entryId },
  });
  if (preview.statusCode !== 200) throw new Error(`offers: the archive's preview answered ${preview.body}`);
  return preview.json<Json>()["affected"] as Json;
}

/** The family's terms: a new Smart TV of at least 43″ (its required attribute). */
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
  if (answer.statusCode !== 201) throw new Error(`offers: publishing answered ${answer.body}`);
  return answer.json<Json>();
}

/** The buyer's edit of the request (B08), at `version`. */
const edit = (who: Who, intentId: string, payload: Json, version: number) =>
  call(kit, "PATCH", `/v1/intents/${intentId}`, who?.access, {
    payload,
    headers: { "if-match": `"${String(version)}"` },
  });

const close = (who: Who, intentId: string, version: number) =>
  call(kit, "POST", `/v1/intents/${intentId}/closure`, who?.access, {
    payload: {},
    headers: { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() },
  });

/**
 * An offer's terms for `intent` from the shop's registration: one unit's price and the delivery fee, valid
 * until the request's expiry, a year's warranty.
 */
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
const restated = (body: Json, overrides: Json = {}): Json => ({
  ...Object.fromEntries(Object.entries(body).filter(([key]) => key !== "branch_id" && key !== "registration_id")),
  ...overrides,
});

const keyed = (key: string | null): Record<string, string> => (key === null ? {} : { "idempotency-key": key });
const matched = (version: number | null): Record<string, string> =>
  version === null ? {} : { "if-match": `"${String(version)}"` };

const send = (who: Who, intentId: string, body: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/intents/${intentId}/offers`, who?.access, { payload: body, headers: keyed(key) });
const revise = (
  who: Who,
  branchId: string,
  offerId: string,
  body: Json,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `/v1/branches/${branchId}/offers/${offerId}/revisions`, who?.access, {
    payload: body,
    headers: { ...keyed(key), ...matched(version) },
  });
const withdraw = (
  who: Who,
  branchId: string,
  offerId: string,
  version: number | null,
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `/v1/branches/${branchId}/offers/${offerId}/withdrawal`, who?.access, {
    payload: {},
    headers: { ...keyed(key), ...matched(version) },
  });
const branchOffer = (who: Who, branchId: string, offerId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/offers/${offerId}`, who?.access);
const branchOffers = (who: Who, branchId: string, query = "") =>
  call(kit, "GET", `/v1/branches/${branchId}/offers${query}`, who?.access);
const offer = (who: Who, offerId: string) => call(kit, "GET", `/v1/offers/${offerId}`, who?.access);
const decline = (who: Who, offerId: string, version: number | null, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/offers/${offerId}/decline`, who?.access, {
    payload: {},
    headers: { ...keyed(key), ...matched(version) },
  });
const matches = (who: Who, intentId: string, query = "") =>
  call(kit, "GET", `/v1/intents/${intentId}/matches${query}`, who?.access);
const lead = (who: Who, branchId: string, intentId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/leads/${intentId}`, who?.access);
const leads = (who: Who, branchId: string, query = "") =>
  call(kit, "GET", `/v1/branches/${branchId}/leads${query}`, who?.access);

const ids = (answer: LightMyRequestResponse) => (answer.json<Json>()["items"] as Json[]).map((item) => item["id"]);
const items = (answer: LightMyRequestResponse) => answer.json<Json>()["items"] as Json[];

/** The answer's body, which must be a 201's. */
function made(answer: LightMyRequestResponse): Json {
  if (answer.statusCode !== 201) throw new Error(`offers: expected 201, answered ${answer.body}`);
  return answer.json<Json>();
}

/** The state each side reads now: the buyer's (or "hidden" above the budget) and the branch's. */
async function states(
  awa: Person,
  at: Shop & { owner: Person },
  offerId: string,
): Promise<{ buyer: string; branch: string }> {
  const seen = await offer(awa, offerId);
  const own = await branchOffer(at.owner, at.branchId, offerId);
  return {
    buyer: seen.statusCode === 404 ? "hidden" : (seen.json<Json>()["state"] as string),
    branch: own.json<Json>()["state"] as string,
  };
}

const nowhere = (prefix: string) => `${prefix}_${word("n")}${randomUUID().slice(0, 8)}`;

/** The keys of every BuyerOffer card, in the contract's order (T73), with the optional ones it may carry. */
const BUYER_KEYS = [
  "id",
  "version",
  "intent_id",
  "intent_revision",
  "branch",
  "product",
  "quantity",
  "unit_price_xof",
  "fees",
  "total_xof",
  "valid_until",
  "warranty_months",
  "note",
  "server_time",
  "photos",
  "state",
  "received_at",
  "revised_at",
  "previous",
];

/** The backends waiting on `pid`'s locks. */
async function waitingOn(pid: number): Promise<number[]> {
  const rows = await kit.sql<{ pid: number }[]>`
    SELECT pid FROM pg_catalog.pg_stat_activity WHERE ${pid}::int = ANY (pg_catalog.pg_blocking_pids(pid))`;
  return rows.map((row) => row.pid);
}

/** Waits until a backend waits on `pid`'s locks, and answers those that do. */
async function untilWaitingOn(pid: number): Promise<number[]> {
  for (let look = 0; ; look += 1) {
    const waiting = await waitingOn(pid);
    if (waiting.length > 0) return waiting;
    if (look === 250) throw new Error("offers: nothing waited on the lock");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** Waits until `count` backends wait on the locks of any of `pids`. */
async function untilWaitingOnAny(pids: readonly number[], count: number): Promise<void> {
  for (let look = 0; ; look += 1) {
    const rows = await kit.sql<{ pid: number }[]>`
      SELECT pid FROM pg_catalog.pg_stat_activity
      WHERE pg_catalog.pg_blocking_pids(pid) && ${[...pids]}::int[]`;
    if (rows.length >= count) return;
    if (look === 250) throw new Error("offers: fewer than expected waited on the locks");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** The backend running `tx`. */
async function pidOf(tx: TransactionSql): Promise<number> {
  const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
  return me?.pid ?? 0;
}

/** Writes the request's revision 2, for `quantity` units, as updateIntent does while it holds the request. */
async function revisedMeanwhile(tx: TransactionSql, intentId: string, quantity: number): Promise<void> {
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition,
                                     quantity, warranty, accepts_alternatives, created_at)
    SELECT intent_id, 2, entry_id, entry_version, requirements, condition, ${quantity}, warranty,
           accepts_alternatives, created_at
    FROM app.intent_revision WHERE intent_id = ${intentId} AND revision = 1`;
  await tx`UPDATE app.intent SET revision = 2, version = version + 1 WHERE id = ${intentId}`;
}

/**
 * Runs `request` while another transaction holds `lock`: once the request is seen waiting on it, `during`
 * runs in that transaction, with the waiting backends, and the transaction then commits. A request that
 * never waits fails here (as ./leads.test.ts does it).
 */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql, waiting: number[]) => Promise<void>,
): Promise<LightMyRequestResponse> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(request());
    await during(tx, await untilWaitingOn(me?.pid ?? 0));
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("offers: the request didn't start");
  return answer;
}

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  city = await places.locality(true);
  screens = await catalog.category(`Écrans ${tag}`);
  fridges = await catalog.category(`Froid ${tag}`);
  family = await catalog.family(screens, `Smart TV ${word("t")} ${tag}`, { attributes: [] });
  hisense = await catalog.variant(idOf(family), `Hisense 43 ${word("v")} ${tag}`, {
    attributes: [size(43), wifi(true)],
    conditions: ["new", "used"],
  });
  vista = await catalog.variant(idOf(family), `Vistéo 50 ${word("v")} ${tag}`, {
    attributes: [size(50), wifi(true)],
    conditions: ["new"],
  });
  small = await catalog.variant(idOf(family), `Écranor 32 ${word("v")} ${tag}`, {
    attributes: [size(32), wifi(true)],
    conditions: ["new"],
  });
  const coolers = await catalog.family(fridges, `Glacière ${word("t")} ${tag}`, { attributes: [] });
  cooler = await catalog.variant(idOf(coolers), `Froidor ${word("v")} ${tag}`, {
    attributes: [size(43)],
    conditions: ["new"],
  });
  await switched("requests", "locality", city.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("createOffer (M06; spec §5; cat §7, §8.1; T20, T22, T26, T54, T65, T72)", () => {
  it("sends from a match as the branch's clerk, manager and owner: the server's total, the catalog's snapshot, ids only in its event", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const manager = await staff(kit, at.merchantId, at.branchId, "manager");
    for (const who of [await clerk(at), manager, at.owner]) {
      const intent = await published(awa);
      const id = idOf(intent);
      const key = randomUUID();
      const body = terms(intent, at, reg(at), { note: OFFER_NOTE });
      const sent = await send(who, id, body, key);
      expect(sent.statusCode, sent.body).toBe(201);
      const answer = sent.json<Json>();
      expect(Object.keys(answer)).toEqual([
        "id",
        "version",
        "intent_id",
        "intent_revision",
        "branch",
        "product",
        "quantity",
        "unit_price_xof",
        "fees",
        "total_xof",
        "valid_until",
        "warranty_months",
        "note",
        "server_time",
        "photo_ids",
        "state",
        "sent_at",
      ]);
      expect(answer).toMatchObject({
        version: 1,
        intent_id: id,
        intent_revision: 1,
        branch: { id: at.branchId, merchant_id: at.merchantId, zone: { id: zone.id, name: zone.name } },
        product: { variant: { id: idOf(hisense) }, catalog_version: 1, condition: "new", alternative: false },
        quantity: 1,
        unit_price_xof: PRICE,
        fees: [FEE],
        total_xof: PRICE + FEE.amount_xof,
        valid_until: intent["expires_at"],
        warranty_months: 12,
        note: OFFER_NOTE,
        photo_ids: [],
        state: "sent",
        sent_at: answer["server_time"],
      });
      expect(sent.headers["cache-control"]).toContain("no-store");
      for (const leak of [String(BUDGET), "max_total_xof", awa.id, awa.phone.slice(-6), NOTE]) {
        expect(sent.body).not.toContain(leak);
      }
      // The same key answers the receipt; with another body, IDEMPOTENCY_MISMATCH (T54).
      const replay = await send(who, id, body, key);
      expect(replay.statusCode).toBe(201);
      expect(replay.json<Json>()).toEqual(answer);
      const mismatch = await send(who, id, { ...body, unit_price_xof: PRICE + 1 }, key);
      expect(mismatch.json<Json>()).toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
      expect((await send(who, id, body, null)).json<Json>()).toMatchObject({
        code: "INVALID_REQUEST",
        param: "Idempotency-Key",
      });
      // One offer per registration: the branch revises its own.
      expect((await send(who, id, body)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
      const [row] = await kit.sql<{ sent_by: string; total_xof: string }[]>`
        SELECT sent_by, total_xof::text FROM app.offer_version WHERE offer_id = ${idOf(answer)}`;
      expect(row).toEqual({ sent_by: who.id, total_xof: String(PRICE + FEE.amount_xof) });
      const events = await kit.sql<{ event_type: string; payload: Json }[]>`
        SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(answer)}`;
      expect(events).toEqual([
        { event_type: "offer.sent", payload: { offer_id: idOf(answer), intent_id: id, branch_id: at.branchId } },
      ]);
    }
  });

  it("refuses the branch's cashier and finance, and answers anyone else as for a missing branch or offer (T7, T10, T20)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const rival = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const body = terms(intent, at, reg(at));
    const sent = made(await send(at.owner, id, body));
    const offerId = idOf(sent);
    for (const role of ["cashier", "finance"] as const) {
      const who = await staff(kit, at.merchantId, at.branchId, role);
      for (const answer of [
        await send(who, id, body),
        await revise(who, at.branchId, offerId, restated(body), 1),
        await withdraw(who, at.branchId, offerId, 1),
        await branchOffer(who, at.branchId, offerId),
        await branchOffers(who, at.branchId),
      ]) {
        expect(answer.statusCode).toBe(403);
        expect(answer.json<Json>()).toMatchObject({ code: "FORBIDDEN" });
      }
    }
    const elsewhere = nowhere("brn");
    const missing = nowhere("off");
    const rivalClerk = await clerk(rival);
    for (const who of [awa, rival.owner, rivalClerk]) {
      // At the shop's branch: as at a branch that isn't there.
      expect(comparable(await send(who, id, body))).toBe(
        comparable(await send(who, id, { ...body, branch_id: elsewhere })),
      );
      for (const [here, there] of [
        [revise(who, at.branchId, offerId, restated(body), 1), revise(who, elsewhere, offerId, restated(body), 1)],
        [withdraw(who, at.branchId, offerId, 1), withdraw(who, elsewhere, offerId, 1)],
        [branchOffer(who, at.branchId, offerId), branchOffer(who, elsewhere, offerId)],
        [branchOffers(who, at.branchId), branchOffers(who, elsewhere)],
      ] as const) {
        expect(comparable(await here)).toBe(comparable(await there));
      }
    }
    // At the rival's own branch, the shop's offer reads as a missing one (T10).
    for (const who of [rival.owner, rivalClerk]) {
      expect(comparable(await branchOffer(who, rival.branchId, offerId))).toBe(
        comparable(await branchOffer(who, rival.branchId, missing)),
      );
      expect(comparable(await revise(who, rival.branchId, offerId, restated(body), 1))).toBe(
        comparable(await revise(who, rival.branchId, missing, restated(body), 1)),
      );
      expect(comparable(await withdraw(who, rival.branchId, offerId, 1))).toBe(
        comparable(await withdraw(who, rival.branchId, missing, 1)),
      );
      expect(ids(await branchOffers(who, rival.branchId))).toEqual([]);
    }
    for (const answer of [
      await send(undefined, id, body),
      await branchOffer(undefined, at.branchId, offerId),
      await branchOffers(undefined, at.branchId),
      await withdraw(undefined, at.branchId, offerId, 1),
    ]) {
      expect(answer.statusCode).toBe(401);
    }
    expect((await branchOffer(at.owner, at.branchId, offerId)).json<Json>()).toMatchObject({ state: "sent" });
  });

  it("answers a branch the predicate doesn't admit exactly as for a missing request, before the key, newer revision or not (T7, T65)", async () => {
    const zone = await area();
    const far = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ accepts_alternatives: true }));
    const id = idOf(intent);
    const missing = nowhere("int");
    // The right one used where the request asks new; in a zone it doesn't reach; only an alternative (the
    // 32″, which the request welcomes but which grants nothing, FQ82); unknown in stock but paused.
    const paused = await seller(zone.id, [[hisense, "new"]]);
    await change(paused, [
      { action: "pause", registration_id: idOf(reg(paused)), expected_version: await versionOf(reg(paused)) },
    ]);
    for (const other of [
      await seller(zone.id, [[hisense, "used"]]),
      await seller(far.id, [[hisense, "new"]]),
      await seller(zone.id, [[small, "new"]]),
      paused,
    ]) {
      const who = await clerk(other);
      const body = terms(intent, other, reg(other));
      expect(comparable(await send(who, id, body))).toBe(comparable(await send(who, missing, body)));
      expect(comparable(await send(who, id, body, null))).toBe(comparable(await send(who, missing, body, null)));
      expect((await send(who, id, body)).statusCode).toBe(404);
    }
    // A revision the shop no longer meets: NOT_FOUND for the terms it saw, never OFFER_STALE (T7).
    const revised = await edit(awa, id, { condition: "used" }, 1);
    expect(revised.statusCode).toBe(200);
    const who = await clerk(at);
    const body = terms(intent, at, reg(at));
    expect(comparable(await send(who, id, body))).toBe(comparable(await send(who, missing, body)));
    expect(await kit.sql`SELECT 1 FROM app.offer WHERE intent_id = ${id}`).toHaveLength(0);
    // A key the branch used on a request it may read, reused on one it can't see: NOT_FOUND as that request
    // answers, never IDEMPOTENCY_MISMATCH (T7).
    const open = await published(awa, publication());
    const key = randomUUID();
    expect((await send(who, idOf(open), terms(open, at, reg(at)), key)).statusCode).toBe(201);
    expect(comparable(await send(who, missing, body, key))).toBe(comparable(await send(who, nowhere("int"), body)));
    expect((await send(who, id, body, key)).statusCode).toBe(404);
  });

  it("takes one of the lead's matches, or an alternative the request welcomes, labelled; anything else names registration_id (FQ82)", async () => {
    const zone = await area();
    const at = await seller(
      zone.id,
      [
        [hisense, "new"],
        [small, "new"],
        [hisense, "used"],
        [cooler, "new"],
      ],
      { categories: [screens, fridges] },
    );
    const [exact, alternative, used, cold] = [reg(at, 0), reg(at, 1), reg(at, 2), reg(at, 3)];
    const other = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const who = await clerk(at);
    const welcoming = await published(awa, publication({ accepts_alternatives: true }));
    const shown = (await lead(who, at.branchId, idOf(welcoming))).json<Json>();
    expect((shown["matches"] as Json[]).map((match) => [match["registration_id"], match["alternative"]])).toEqual([
      [idOf(exact), false],
      [idOf(alternative), true],
    ]);
    // Used where the request asks new, another family, another branch's, one that isn't there.
    for (const wrong of [used, cold, reg(other), { id: nowhere("bpr") }]) {
      expect((await send(who, idOf(welcoming), terms(welcoming, at, wrong))).json<Json>()).toMatchObject({
        code: "INVALID_REQUEST",
        param: "registration_id",
      });
    }
    const sent = made(await send(who, idOf(welcoming), terms(welcoming, at, alternative)));
    expect(sent["product"]).toMatchObject({ variant: { id: idOf(small) }, condition: "new", alternative: true });
    expect(made(await send(who, idOf(welcoming), terms(welcoming, at, exact)))["product"]).toMatchObject({
      alternative: false,
    });
    expect((await offer(awa, idOf(sent))).json<Json>()).toMatchObject({
      product: { alternative: true },
      state: "active",
    });
    // A request that doesn't welcome alternatives: none listed, none taken.
    const plain = await published(awa);
    const lone = (await lead(who, at.branchId, idOf(plain))).json<Json>();
    expect((lone["matches"] as Json[]).map((match) => match["registration_id"])).toEqual([idOf(exact)]);
    expect((await send(who, idOf(plain), terms(plain, at, alternative))).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "registration_id",
    });
    // A paused match is no longer one.
    await change(at, [
      { action: "pause", registration_id: idOf(alternative), expected_version: await versionOf(alternative) },
    ]);
    const third = await published(awa, publication({ accepts_alternatives: true }));
    expect((await send(who, idOf(third), terms(third, at, alternative))).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "registration_id",
    });
  });

  it("confirms the stock: available and its line holding the quantity free, else STOCK_CONFLICT (with the free units only when available), allocating nothing (T22, T23; cat §8.1)", async () => {
    const zone = await area();
    const unknown = await seller(zone.id, [[hisense, "new"]], { availability: "unknown" });
    const empty = await seller(zone.id, [[hisense, "new"]], { stock: 0 });
    const short = await seller(zone.id, [[hisense, "new"]], { stock: 1 });
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ quantity: 2 }));
    const id = idOf(intent);
    for (const [at, available] of [
      [unknown, undefined],
      [empty, 0],
      [short, 1],
    ] as const) {
      const who = await clerk(at);
      // The lead reads (`seller.stock_unknown` too); the offer is refused.
      expect((await lead(who, at.branchId, id)).statusCode).toBe(200);
      const answer = await send(who, id, terms(intent, at, reg(at)));
      expect(answer.statusCode).toBe(409);
      const body = answer.json<Json>();
      expect(body).toMatchObject({ code: "STOCK_CONFLICT" });
      // Availability not confirmed: the line's units aren't what's in question, so none are told.
      if (available === undefined) expect(body).not.toHaveProperty("available");
      else expect(body).toMatchObject({ available });
    }
    // Marked unavailable, a registration is no match (cat §8.1): the branch, admitted through another, names
    // it as for any registration the lead doesn't hold.
    const both = await seller(zone.id, [
      [hisense, "new"],
      [vista, "new"],
    ]);
    const off = reg(both, 1);
    await change(both, [
      {
        action: "set_availability",
        registration_id: idOf(off),
        expected_version: await versionOf(off),
        availability: "unavailable",
      },
    ]);
    expect((await send(await clerk(both), id, terms(intent, both, off))).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "registration_id",
    });
    await receive(short, hisense, "new", 1);
    const sent = made(await send(await clerk(short), id, terms(intent, short, reg(short))));
    expect(sent).toMatchObject({ quantity: 2, total_xof: 2 * PRICE + FEE.amount_xof });
    const [line] = await kit.sql<{ free: number }[]>`
      SELECT free FROM app.branch_stock
      WHERE branch_id = ${short.branchId} AND variant_id = ${idOf(hisense)} AND condition = 'new'`;
    expect(line?.free).toBe(2);
  });

  it("refuses terms its revision doesn't take: the quantity, a total past 1 000 000 000, a validity, a warranty; an older revision OFFER_STALE (T26, T32)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ warranty: "required" }));
    const id = idOf(intent);
    const who = await clerk(at);
    const base = terms(intent, at, reg(at));
    const expiry = Date.parse(intent["expires_at"] as string);
    for (const [overrides, param] of [
      [{ quantity: 2 }, "quantity"],
      [{ unit_price_xof: 999_999_999, fees: [{ label: "Livraison", amount_xof: 2 }] }, "unit_price_xof"],
      [{ valid_until: intent["created_at"] }, "valid_until"],
      [{ valid_until: new Date(expiry + 1).toISOString() }, "valid_until"],
      [{ warranty_months: 0 }, "warranty_months"],
      [{ intent_revision: 2 }, "intent_revision"],
    ] as const) {
      const answer = await send(who, id, { ...base, ...overrides });
      expect(answer.statusCode, JSON.stringify(overrides)).toBe(422);
      expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param });
    }
    // At the cap and the request's expiry exactly: sent.
    const capped = made(
      await send(who, id, { ...base, unit_price_xof: 999_997_500, fees: [FEE], valid_until: intent["expires_at"] }),
    );
    expect(capped).toMatchObject({ total_xof: 1_000_000_000, valid_until: intent["expires_at"] });
    // Revised since: OFFER_STALE before any other term; the current revision sent.
    const second = await published(awa, publication({ warranty: "required" }));
    const edited = (await edit(awa, idOf(second), { quantity: 2 }, 1)).json<Json>();
    expect(edited).toMatchObject({ material: true, reconfirm_offer_ids: [], withdrawn_offer_ids: [] });
    const stale = await send(who, idOf(second), terms(second, at, reg(at), { warranty_months: 0 }));
    expect(stale.json<Json>()).toMatchObject({ code: "OFFER_STALE" });
    const current = edited["intent"] as Json;
    expect(made(await send(who, idOf(second), terms(current, at, reg(at))))).toMatchObject({
      intent_revision: 2,
      quantity: 2,
    });
    // Closed: as a missing request to a branch that never offered on it (T7); STATE_CONFLICT, for a reason
    // not told, to one that did, as its ended lead reads (FQ69).
    const closing = await published(awa);
    const two = await seller(zone.id, [
      [hisense, "new"],
      [vista, "new"],
    ]);
    const helper = await clerk(two);
    made(await send(helper, idOf(closing), terms(closing, two, reg(two, 0))));
    expect((await close(awa, idOf(closing), 1)).statusCode).toBe(201);
    expect(comparable(await send(who, idOf(closing), terms(closing, at, reg(at))))).toBe(
      comparable(await send(who, nowhere("int"), terms(closing, at, reg(at)))),
    );
    expect((await send(helper, idOf(closing), terms(closing, two, reg(two, 1)))).json<Json>()).toMatchObject({
      code: "STATE_CONFLICT",
    });
  });

  it("keeps what each version agreed when the catalog changes after: a new version, a merge, an archive (CAT-11; T72)", async () => {
    const zone = await area();
    const facts = { attributes: [size(43), wifi(true)], conditions: ["new"] };
    const plato = await catalog.variant(idOf(family), `Plato 43 ${word("v")} ${tag}`, facts);
    const twin = await catalog.variant(idOf(family), `Plato 43 bis ${word("v")} ${tag}`, facts);
    const at = await seller(zone.id, [[plato, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const sent = made(await send(await clerk(at), idOf(intent), terms(intent, at, reg(at))));
    const agreed = sent["product"] as Json;
    expect(agreed).toMatchObject({ variant: { id: idOf(plato) }, catalog_version: 1 });
    const reads = async () => [
      (await branchOffer(at.owner, at.branchId, idOf(sent))).json<Json>(),
      (await offer(awa, idOf(sent))).json<Json>(),
    ];
    expect(await archiveCounts(idOf(plato))).toMatchObject({ registrations: 1, open_requests: 0, open_offers: 1 });
    // Studio renames it in its next version: the offer keeps the first.
    const saved = await catalog.save(plato, { title: `Plato 43 nouveau ${word("v")} ${tag}` });
    await catalog.publish(saved);
    for (const read of await reads()) expect(read["product"]).toEqual(agreed);
    // Merged into its twin: the registration moves, the offer keeps what it agreed, and counts on the twin.
    await mergeInto(plato, twin);
    for (const read of await reads()) expect(read["product"]).toEqual(agreed);
    expect(await archiveCounts(idOf(twin))).toMatchObject({ registrations: 1, open_offers: 1 });
    // The twin archived: the registration stops granting, so the offer ends for both sides (FQ69), its
    // terms as agreed.
    await catalog.archive(idOf(twin));
    const [mine, theirs] = await reads();
    expect(mine).toMatchObject({ product: agreed, state: "ended" });
    expect(theirs).toMatchObject({ product: agreed, state: "withdrawn" });
  });
});

describe("the buyer's offers: getOffer, listIntentMatches, declineOffer (B09; FQ51, FQ61; T8, T27, T28, T66, T73)", () => {
  it("shows each offer within the budget, the same fields in the same order, and one above it as a missing one; the branch reads both alike (T8, T73)", async () => {
    const zone = await area();
    const within = await seller(zone.id, [[hisense, "new"]]);
    const above = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const cheap = made(await send(within.owner, id, terms(intent, within, reg(within), { note: OFFER_NOTE })));
    kit.clock.advance(1_000);
    const dear = made(await send(above.owner, id, terms(intent, above, reg(above), { unit_price_xof: BUDGET })));
    // Alike to each branch: the same fields, the same state.
    expect(Object.keys(dear)).toEqual(Object.keys(cheap).filter((key) => key !== "note"));
    expect(dear["state"]).toBe("sent");
    const page = await matches(awa, id);
    expect(page.statusCode).toBe(200);
    expect(ids(page)).toEqual([idOf(cheap)]);
    const [card] = items(page);
    expect(Object.keys(card ?? {})).toEqual(BUYER_KEYS.filter((key) => key in (card ?? {})));
    expect(Object.keys(card ?? {})).not.toContain("revised_at");
    expect(card).toMatchObject({
      id: idOf(cheap),
      branch: cheap["branch"],
      product: cheap["product"],
      total_xof: PRICE + FEE.amount_xof,
      note: OFFER_NOTE,
      photos: [],
      state: "active",
      received_at: cheap["sent_at"],
    });
    const read = await offer(awa, idOf(cheap));
    expect({ ...read.json<Json>(), server_time: null }).toEqual({ ...card, server_time: null });
    expect(read.headers["cache-control"]).toContain("no-store");
    // Above the budget: as a missing offer, to read and to decline (T7, T8).
    const missing = nowhere("off");
    expect(comparable(await offer(awa, idOf(dear)))).toBe(comparable(await offer(awa, missing)));
    expect(comparable(await decline(awa, idOf(dear), 1))).toBe(comparable(await decline(awa, missing, 1)));
    const counted = async () => {
      const one = (await call(kit, "GET", `/v1/intents/${id}`, awa.access)).json<Json>();
      const mine = (await call(kit, "GET", "/v1/me/intents", awa.access)).json<Json>();
      const listed = (mine["items"] as Json[]).find((item) => item["id"] === id);
      return [one["offers_received"], listed?.["offers_received"]];
    };
    expect(await counted()).toEqual([1, 1]);
    // The budget raised: both listed; lowered under both: none. No branch reads a change (T8).
    const before = (await branchOffer(above.owner, above.branchId, idOf(dear))).json<Json>();
    expect((await edit(awa, id, { max_total_xof: BUDGET * 2 }, 1)).statusCode).toBe(200);
    expect(ids(await matches(awa, id))).toEqual([idOf(cheap), idOf(dear)]);
    expect(await counted()).toEqual([2, 2]);
    expect((await edit(awa, id, { max_total_xof: PRICE }, 2)).statusCode).toBe(200);
    expect(ids(await matches(awa, id))).toEqual([]);
    expect(await counted()).toEqual([0, 0]);
    const after = (await branchOffer(above.owner, above.branchId, idOf(dear))).json<Json>();
    expect({ ...after, server_time: null }).toEqual({ ...before, server_time: null });
    // Anyone else reads the request's offers as a missing request's (T7, T66).
    const ben = await shopper([zone.id]);
    for (const who of [ben, within.owner]) {
      expect(comparable(await matches(who, id))).toBe(comparable(await matches(who, nowhere("int"))));
      expect(comparable(await offer(who, idOf(cheap)))).toBe(comparable(await offer(who, missing)));
      expect(comparable(await decline(who, idOf(cheap), 1))).toBe(comparable(await decline(who, missing, 1)));
    }
    expect((await matches(undefined, id)).statusCode).toBe(401);
    expect((await offer(undefined, idOf(cheap))).statusCode).toBe(401);
  });

  it("orders by receipt, total or latest send, then id; filters by state; pages after the last card shown (FQ61; T28)", async () => {
    const zone = await area();
    const shops = [
      await seller(zone.id, [[hisense, "new"]]),
      await seller(zone.id, [[hisense, "new"]]),
      await seller(zone.id, [[hisense, "new"]]),
    ];
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const prices = [PRICE, PRICE - 10_000, PRICE + 10_000];
    const sent: Json[] = [];
    for (const [index, at] of shops.entries()) {
      sent.push(made(await send(at.owner, id, terms(intent, at, reg(at), { unit_price_xof: prices[index] }))));
      kit.clock.advance(1_000);
    }
    const [first, second, third] = sent.map(idOf);
    // The first revised last: `recent` puts it first, `received` keeps it first.
    const firstShop = shops[0] as Seller;
    const revised = made(
      await revise(
        firstShop.owner,
        firstShop.branchId,
        first ?? "",
        restated(terms(intent, firstShop, reg(firstShop))),
        1,
      ),
    );
    expect(revised).toMatchObject({ version: 2, state: "sent" });
    expect(ids(await matches(awa, id))).toEqual([first, second, third]);
    expect(ids(await matches(awa, id, "?sort=received"))).toEqual([first, second, third]);
    expect(ids(await matches(awa, id, "?sort=total"))).toEqual([second, first, third]);
    expect(ids(await matches(awa, id, "?sort=recent"))).toEqual([first, third, second]);
    const card = items(await matches(awa, id)).find((item) => item["id"] === first);
    expect(card).toMatchObject({
      version: 2,
      received_at: sent[0]?.["sent_at"],
      revised_at: revised["sent_at"],
      previous: { version: 1, unit_price_xof: PRICE, total_xof: PRICE + FEE.amount_xof },
    });
    // Paged by the last card, in the order asked; one naming none of its offers starts again from the top.
    const page = (await matches(awa, id, "?sort=total&limit=2")).json<Json>();
    expect((page["items"] as Json[]).map(idOf)).toEqual([second, first]);
    const next = (await matches(awa, id, `?sort=total&limit=2&cursor=${page["next_cursor"] as string}`)).json<Json>();
    expect((next["items"] as Json[]).map(idOf)).toEqual([third]);
    expect(next["next_cursor"]).toBeUndefined();
    const unknown = await matches(awa, id, `?sort=total&limit=2&cursor=${nowhere("off")}`);
    expect(ids(unknown)).toEqual([second, first]);
    expect((await matches(awa, id, "?cursor=a%20b")).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "cursor",
    });
    // A state filter.
    const thirdShop = shops[2] as Seller;
    made(await withdraw(thirdShop.owner, thirdShop.branchId, third ?? "", 1));
    expect(ids(await matches(awa, id, "?state=withdrawn"))).toEqual([third]);
    expect(ids(await matches(awa, id, "?state=active"))).toEqual([first, second]);
  });

  it("signs the actual item's photos for the buyer alone, after the transaction; the branch reads their ids (T14, T71)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const rival = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const who = await clerk(at);
    const front = await plantUpload(kit, at.merchantId, who.id, "offer_photo");
    const back = await plantUpload(kit, at.merchantId, who.id, "offer_photo");
    const pending = await plantUpload(kit, at.merchantId, who.id, "offer_photo", { status: "pending" });
    const colleague = await plantUpload(kit, at.merchantId, at.owner.id, "offer_photo");
    const theirs = await plantUpload(kit, rival.merchantId, rival.owner.id, "offer_photo");
    const storefront = await plantUpload(kit, at.merchantId, who.id, "branch_photo");
    const body = terms(intent, at, reg(at));
    const missingPhoto = await send(who, id, { ...body, photo_upload_ids: [nowhere("upl")] });
    expect(missingPhoto.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    expect(missingPhoto.json<Json>()).not.toHaveProperty("param");
    for (const wrong of [colleague, theirs, storefront]) {
      expect(comparable(await send(who, id, { ...body, photo_upload_ids: [front, wrong] }))).toBe(
        comparable(missingPhoto),
      );
    }
    expect((await send(who, id, { ...body, photo_upload_ids: [pending] })).json<Json>()).toMatchObject({
      code: "MEDIA_NOT_READY",
      param: "photo_upload_ids",
    });
    const signing = (from: number) =>
      kit.storage.calls.slice(from).filter((one) => one.paths.some((path) => path.includes(front)));
    let from = kit.storage.calls.length;
    const sent = made(await send(who, id, { ...body, photo_upload_ids: [front, back] }));
    expect(sent["photo_ids"]).toEqual([front, back]);
    expect(JSON.stringify(sent)).not.toContain("checked/");
    expect((await branchOffer(who, at.branchId, idOf(sent))).json<Json>()["photo_ids"]).toEqual([front, back]);
    expect((await branchOffers(who, at.branchId)).body).not.toContain(front);
    expect(signing(from)).toEqual([]);
    // The buyer reads them signed for an hour less a margin, apart from the catalog's image.
    const read = (await offer(awa, idOf(sent))).json<Json>();
    const photos = read["photos"] as Json[];
    expect(photos.map(idOf)).toEqual([front, back]);
    expect(photos[0]?.["url"]).toContain(`checked/${front}`);
    // These were checked before small copies were kept: shown whole in both places (T52).
    expect(photos.map((each) => each["small_url"])).toEqual(photos.map((each) => each["url"]));
    const now = BigInt(Date.parse(read["server_time"] as string));
    expect(BigInt(Date.parse(photos[0]?.["url_expires_at"] as string)) - now).toBe(3_570_000n);
    expect(items(await matches(awa, id))[0]?.["photos"]).toHaveLength(2);
    // Attached, an upload serves no other offer; a revision may keep it.
    const other = await published(awa);
    from = kit.storage.calls.length;
    expect(comparable(await send(who, idOf(other), { ...terms(other, at, reg(at)), photo_upload_ids: [front] }))).toBe(
      comparable(await send(who, idOf(other), { ...terms(other, at, reg(at)), photo_upload_ids: [nowhere("upl")] })),
    );
    const kept = made(await revise(who, at.branchId, idOf(sent), restated(body, { photo_upload_ids: [back] }), 1));
    expect(kept["photo_ids"]).toEqual([back]);
    expect(signing(from)).toEqual([]);
    const latest = (await offer(awa, idOf(sent))).json<Json>();
    expect((latest["photos"] as Json[]).map(idOf)).toEqual([back]);
    expect(JSON.stringify(latest["previous"])).not.toContain(front);
  });

  it("compares with the version before at its quantity, and leaves it out while its total is above the budget now: in a read, the list and a decline's replay (T8, T26, T27, T54)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    // A budget two units fit in, for the edit that asks for two.
    const intent = await published(awa, publication({ max_total_xof: 2 * BUDGET }));
    const id = idOf(intent);
    const sent = made(await send(at.owner, id, terms(intent, at, reg(at))));
    // Two units now: the shop reconfirms at two (version 2), then lowers its price (version 3).
    const current = (await edit(awa, id, { quantity: 2 }, 1)).json<Json>()["intent"] as Json;
    const two = restated(terms(current, at, reg(at)));
    made(await revise(at.owner, at.branchId, idOf(sent), two, 1));
    const second = 2 * PRICE + FEE.amount_xof;
    const reconfirmed = (await offer(awa, idOf(sent))).json<Json>();
    expect(reconfirmed).toMatchObject({
      version: 2,
      quantity: 2,
      total_xof: second,
      previous: { version: 1, quantity: 1, unit_price_xof: PRICE, total_xof: PRICE + FEE.amount_xof },
    });
    expect(Object.keys(reconfirmed["previous"] as Json)).toEqual([
      "version",
      "product",
      "quantity",
      "unit_price_xof",
      "fees",
      "total_xof",
      "valid_until",
      "warranty_months",
    ]);
    const cheaper = PRICE - 50_000;
    made(await revise(at.owner, at.branchId, idOf(sent), restated(two, { unit_price_xof: cheaper }), 2));
    const third = 2 * cheaper + FEE.amount_xof;
    expect((await offer(awa, idOf(sent))).json<Json>()).toMatchObject({
      version: 3,
      total_xof: third,
      previous: { version: 2, quantity: 2, total_xof: second },
    });
    const branchRead = async () => ({
      ...(await branchOffer(at.owner, at.branchId, idOf(sent))).json<Json>(),
      server_time: null,
    });
    const before = await branchRead();
    // The budget lowered to the version before's total: still compared, at most the budget.
    expect((await edit(awa, id, { max_total_xof: second }, 2)).json<Json>()).toMatchObject({ material: false });
    expect((await offer(awa, idOf(sent))).json<Json>()).toMatchObject({ previous: { version: 2 } });
    // One franc under it: the offer still read and listed, without the version before (T8).
    expect((await edit(awa, id, { max_total_xof: second - 1 }, 3)).json<Json>()).toMatchObject({ material: false });
    const read = (await offer(awa, idOf(sent))).json<Json>();
    expect(read).toMatchObject({ version: 3, total_xof: third, state: "active" });
    expect(read).not.toHaveProperty("previous");
    expect(Object.keys(read)).toEqual(BUYER_KEYS.filter((key) => key in read));
    const [listed] = items(await matches(awa, id));
    expect({ ...listed, server_time: null }).toEqual({ ...read, server_time: null });
    // Raised again, compared again; a decline answers with it, and its replay leaves it out once the
    // budget is under it again, as a fresh read does (T54's receipt, read through T8).
    expect((await edit(awa, id, { max_total_xof: 2 * BUDGET }, 4)).statusCode).toBe(200);
    expect((await offer(awa, idOf(sent))).json<Json>()).toMatchObject({ previous: { version: 2 } });
    const key = randomUUID();
    const declined = made(await decline(awa, idOf(sent), 3, key));
    expect(declined).toMatchObject({ state: "declined", previous: { version: 2, total_xof: second } });
    expect((await decline(awa, idOf(sent), 3, key)).json<Json>()).toEqual(declined);
    expect((await edit(awa, id, { max_total_xof: second - 1 }, 5)).statusCode).toBe(200);
    const replayed = await decline(awa, idOf(sent), 3, key);
    expect(replayed.statusCode).toBe(201);
    expect(replayed.json<Json>()).toEqual(
      Object.fromEntries(Object.entries(declined).filter(([field]) => field !== "previous")),
    );
    expect((await offer(awa, idOf(sent))).json<Json>()).not.toHaveProperty("previous");
    // Raised once more: the replay answers as first made, its fields in the contract's order (T73).
    expect((await edit(awa, id, { max_total_xof: 2 * BUDGET }, 6)).statusCode).toBe(200);
    const again = (await decline(awa, idOf(sent), 3, key)).json<Json>();
    expect(again).toEqual(declined);
    expect(Object.keys(again)).toEqual(Object.keys(declined));
    // Its branch read none of it (T8).
    expect(await branchRead()).toEqual({ ...before, state: "declined" });
  });

  it("shows an offer its shop revised from above the budget to under it without the version above, which its buyer never read (T8, T27)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const body = terms(intent, at, reg(at), { unit_price_xof: BUDGET });
    const sent = made(await send(at.owner, id, body));
    expect(comparable(await offer(awa, idOf(sent)))).toBe(comparable(await offer(awa, nowhere("off"))));
    const revised = made(await revise(at.owner, at.branchId, idOf(sent), restated(body, { unit_price_xof: PRICE }), 1));
    // The shop always reads its version before, so nothing tells it the buyer didn't see that one (T8).
    expect(revised).toMatchObject({
      version: 2,
      total_xof: PRICE + FEE.amount_xof,
      previous: { version: 1, unit_price_xof: BUDGET, total_xof: BUDGET + FEE.amount_xof },
    });
    const read = await offer(awa, idOf(sent));
    // Its times as the contract describes them: the first send, then the revision; with no version to
    // compare, B09 shows no Offre modifiée.
    expect(read.json<Json>()).toMatchObject({
      version: 2,
      total_xof: PRICE + FEE.amount_xof,
      state: "active",
      received_at: sent["sent_at"],
      revised_at: revised["sent_at"],
    });
    expect(read.json<Json>()).not.toHaveProperty("previous");
    expect(read.body).not.toContain(String(BUDGET));
    const page = await matches(awa, id);
    expect(ids(page)).toEqual([idOf(sent)]);
    expect(page.body).not.toContain(String(BUDGET));
    // Declined so, its answer without the version above, and its replay too.
    const key = randomUUID();
    const declined = made(await decline(awa, idOf(sent), 2, key));
    expect(declined).toMatchObject({ state: "declined", version: 2 });
    expect(declined).not.toHaveProperty("previous");
    expect(JSON.stringify(declined)).not.toContain(String(BUDGET));
    // The budget raised over it: the buyer compares both versions (T27); the decline's replay answers as
    // first made, never adding what its receipt didn't keep (T54).
    expect((await edit(awa, id, { max_total_xof: 2 * BUDGET }, 1)).statusCode).toBe(200);
    expect((await offer(awa, idOf(sent))).json<Json>()).toMatchObject({
      previous: { version: 1, quantity: 1, unit_price_xof: BUDGET, total_xof: BUDGET + FEE.amount_xof },
    });
    expect((await decline(awa, idOf(sent), 2, key)).json<Json>()).toEqual(declined);
  });

  it("answers a decline of an offer above the budget as for a missing one: without a key, with a key used for another, or replayed once the budget drops (T7, T8, T54)", async () => {
    const zone = await area();
    const cheap = await seller(zone.id, [[hisense, "new"]]);
    const dear = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const within = made(await send(cheap.owner, id, terms(intent, cheap, reg(cheap))));
    const above = made(await send(dear.owner, id, terms(intent, dear, reg(dear), { unit_price_xof: BUDGET })));
    const missing = nowhere("off");
    const key = randomUUID();
    const declined = made(await decline(awa, idOf(within), 1, key));
    expect(declined).toMatchObject({ state: "declined" });
    const absent = comparable(await decline(awa, missing, 1));
    // An offer the buyer sees is told apart: its key asked for, its key's reuse refused, its replay answered.
    expect((await decline(awa, idOf(within), 1, null)).json<Json>()).toMatchObject({ param: "Idempotency-Key" });
    expect((await decline(awa, idOf(within), 1, key)).json<Json>()).toEqual(declined);
    // One above the budget: as a missing one, whatever the key.
    expect(comparable(await decline(awa, idOf(above), 1, null))).toBe(absent);
    expect(comparable(await decline(awa, idOf(above), 1, key))).toBe(absent);
    // The budget lowered below the declined offer's total (no shop told, T8): its replay reads it missing too.
    expect((await edit(awa, id, { max_total_xof: PRICE }, 1)).json<Json>()).toMatchObject({ material: false });
    expect(comparable(await decline(awa, idOf(within), 1, key))).toBe(absent);
    expect(comparable(await offer(awa, idOf(within)))).toBe(comparable(await offer(awa, missing)));
    // Its branch reads it declined, whatever the buyer can see.
    expect((await branchOffer(cheap.owner, cheap.branchId, idOf(within))).json<Json>()).toMatchObject({
      state: "declined",
    });
  });
});

describe("each state both sides read (spec §5; cat §5.3; FQ69, FQ74; T1, T26, T27)", () => {
  it("asks to reconfirm after an edit the shop still meets, and withdraws or ends one it doesn't, keeping the shop's ended lead (T26, T65; FQ69)", async () => {
    const zone = await area();
    const staying = await seller(zone.id, [
      [hisense, "new"],
      [hisense, "used"],
    ]);
    const dropping = await seller(zone.id, [[hisense, "new"]]);
    const either = await seller(zone.id, [[vista, "new"]]);
    const awa = await shopper([zone.id]);
    // A budget two units fit in, for the revision that asks for two.
    const intent = await published(awa, publication({ max_total_xof: 2 * BUDGET }));
    const id = idOf(intent);
    const kept = made(await send(staying.owner, id, terms(intent, staying, reg(staying))));
    const lost = made(await send(dropping.owner, id, terms(intent, dropping, reg(dropping))));
    const other = made(await send(either.owner, id, terms(intent, either, reg(either))));
    // Used now: the new registrations no longer match; `staying` is still eligible through its used one,
    // but its offer came from the new one, so the edit withdraws it too: it can't be reconfirmed.
    const revised = (await edit(awa, id, { condition: "either", quantity: 2 }, 1)).json<Json>();
    expect(revised).toMatchObject({ material: true, withdrawn_offer_ids: [] });
    expect([...(revised["reconfirm_offer_ids"] as string[])].sort()).toEqual(
      [idOf(kept), idOf(lost), idOf(other)].sort(),
    );
    expect(await states(awa, staying, idOf(kept))).toEqual({ buyer: "to_reconfirm", branch: "to_reconfirm" });
    const used = (await edit(awa, id, { condition: "used" }, 2)).json<Json>();
    expect([...(used["withdrawn_offer_ids"] as string[])].sort()).toEqual([idOf(kept), idOf(lost), idOf(other)].sort());
    expect(used["reconfirm_offer_ids"]).toEqual([]);
    for (const [at, sent] of [
      [staying, kept],
      [dropping, lost],
      [either, other],
    ] as const) {
      expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "withdrawn", branch: "ended" });
      expect(
        (
          await revise(at.owner, at.branchId, idOf(sent), restated(terms(used["intent"] as Json, at, reg(at))), 1)
        ).json<Json>(),
      ).toMatchObject({
        code: "STATE_CONFLICT",
      });
    }
    // The staying shop's lead is still open, at revision 3, its old offer ended; it answers anew from its used one.
    const open = (await lead(staying.owner, staying.branchId, id)).json<Json>();
    expect(open).toMatchObject({
      state: "open",
      revision: 3,
      offers: [{ id: idOf(kept), version: 1, state: "ended" }],
    });
    kit.clock.advance(1_000);
    const fresh = made(await send(staying.owner, id, terms(used["intent"] as Json, staying, reg(staying, 1))));
    expect(await states(awa, staying, idOf(fresh))).toEqual({ buyer: "active", branch: "sent" });
    // The dropped shop keeps reading the request it answered, at its offer's revision, without what the
    // buyer may have changed since (T65; FQ69).
    const ended = await lead(dropping.owner, dropping.branchId, id);
    expect(ended.statusCode).toBe(200);
    expect(ended.json<Json>()).toMatchObject({
      state: "ended",
      revision: 1,
      quantity: 1,
      condition: "new",
      description: "",
      photos: [],
      matches: [],
      offers: [{ id: idOf(lost), version: 1, state: "ended" }],
      expires_at: intent["expires_at"],
    });
    expect(ended.body).not.toContain(NOTE);
    const listed = (await leads(dropping.owner, dropping.branchId)).json<Json>();
    expect((listed["items"] as Json[]).map((item) => [item["id"], item["state"], item["offer_state"]])).toEqual([
      [id, "ended", "ended"],
    ]);
    expect(ids(await leads(dropping.owner, dropping.branchId, "?state=ended"))).toEqual([id]);
    expect(ids(await leads(dropping.owner, dropping.branchId, "?state=open"))).toEqual([]);
    const summary = items(await leads(staying.owner, staying.branchId))[0];
    expect(summary).toMatchObject({ id, state: "open", offer_state: "sent" });
    // A shop that never offered reads nothing of it once it can't (T7).
    const late = await seller(zone.id, [[hisense, "new"]]);
    expect((await lead(late.owner, late.branchId, id)).statusCode).toBe(404);
  });

  it("reconfirms with a new version the buyer accepts afresh; refuses a stale one, a missing or stale If-Match (T26, T27, T54)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ max_total_xof: 2 * BUDGET }));
    const id = idOf(intent);
    const who = await clerk(at);
    const body = terms(intent, at, reg(at));
    const sent = made(await send(who, id, body));
    const edited = (await edit(awa, id, { quantity: 2 }, 1)).json<Json>();
    expect(edited["reconfirm_offer_ids"]).toEqual([idOf(sent)]);
    const current = edited["intent"] as Json;
    const next = restated(terms(current, at, reg(at)), { unit_price_xof: PRICE - 5_000 });
    expect((await revise(who, at.branchId, idOf(sent), next, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "If-Match",
    });
    expect((await revise(who, at.branchId, idOf(sent), next, 2)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 1,
    });
    expect((await revise(who, at.branchId, idOf(sent), restated(body), 1)).json<Json>()).toMatchObject({
      code: "OFFER_STALE",
    });
    expect((await revise(who, at.branchId, idOf(sent), next, 1, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    const key = randomUUID();
    const reconfirmed = made(await revise(who, at.branchId, idOf(sent), next, 1, key));
    expect(reconfirmed).toMatchObject({
      version: 2,
      intent_revision: 2,
      quantity: 2,
      unit_price_xof: PRICE - 5_000,
      total_xof: 2 * (PRICE - 5_000) + FEE.amount_xof,
      state: "sent",
    });
    expect((await revise(who, at.branchId, idOf(sent), next, 1, key)).json<Json>()).toEqual(reconfirmed);
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "active", branch: "sent" });
    expect((await offer(awa, idOf(sent))).json<Json>()).toMatchObject({
      version: 2,
      quantity: 2,
      previous: { version: 1, quantity: 1, unit_price_xof: PRICE },
    });
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${idOf(sent)} ORDER BY event_type`;
    expect(events.map((event) => [event.event_type, Object.keys(event.payload).sort()])).toEqual([
      ["offer.revised", ["branch_id", "intent_id", "offer_id", "version"]],
      ["offer.sent", ["branch_id", "intent_id", "offer_id"]],
    ]);
  });

  it("expires at its validity's instant and revises with a new one while the request is open; ends for the branch with the request (T1, T27)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const created = Date.parse(intent["created_at"] as string);
    const body = terms(intent, at, reg(at), { valid_until: new Date(created + DAY_MS).toISOString() });
    const sent = made(await send(at.owner, id, body));
    kit.clock.advance(DAY_MS - 1);
    let owner = await again(at.owner);
    let buyerNow = await again(awa);
    const read = () => states(buyerNow, { ...at, owner }, idOf(sent));
    expect(await read()).toEqual({ buyer: "active", branch: "sent" });
    kit.clock.advance(1);
    expect(await read()).toEqual({ buyer: "expired", branch: "expired" });
    // Revised with a new validity: back in the comparison.
    const renewed = made(
      await revise(owner, at.branchId, idOf(sent), restated(body, { valid_until: intent["expires_at"] }), 1),
    );
    expect(renewed).toMatchObject({ version: 2, state: "sent" });
    expect(await read()).toEqual({ buyer: "active", branch: "sent" });
    // The request expires: expired for the buyer, ended for the branch; nothing more to revise.
    kit.clock.set(intent["expires_at"] as string);
    owner = await again(at.owner);
    buyerNow = await again(awa);
    expect(await read()).toEqual({ buyer: "expired", branch: "ended" });
    expect(
      (
        await revise(owner, at.branchId, idOf(sent), restated(body, { valid_until: intent["expires_at"] }), 2)
      ).json<Json>(),
    ).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await lead(owner, at.branchId, id)).json<Json>()).toMatchObject({ state: "ended", revision: 1 });
    // The buyer may still decline an expired one.
    expect(made(await decline(buyerNow, idOf(sent), 2))).toMatchObject({ state: "declined" });
    admin = await operator(kit, "admin");
  });

  it("withdraws with the shop's pause or unavailability, ends with a close, and is suspended with Studio's removal (cat §5.3; FQ74)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const sent = made(await send(at.owner, id, terms(intent, at, reg(at))));
    const registration = idOf(reg(at));
    const set = async (change1: Json) =>
      change(at, [{ ...change1, registration_id: registration, expected_version: await versionOf(registration) }]);
    await set({ action: "pause" });
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "withdrawn", branch: "withdrawn" });
    await set({ action: "resume" });
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "active", branch: "sent" });
    await set({ action: "set_availability", availability: "unavailable" });
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "withdrawn", branch: "withdrawn" });
    await set({ action: "set_availability", availability: "available" });
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "active", branch: "sent" });
    // Closed by its buyer: expired for the buyer, ended for the shop.
    expect((await close(awa, id, 1)).statusCode).toBe(201);
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "expired", branch: "ended" });
    // Removed by Studio (slice 8, FQ74), as that slice will write it: suspended for the buyer.
    const removing = await published(awa);
    const held = made(await send(at.owner, idOf(removing), terms(removing, at, reg(at))));
    await kit.sql`UPDATE app.intent SET state = 'removed', version = version + 1 WHERE id = ${idOf(removing)}`;
    expect(await states(awa, at, idOf(held))).toEqual({ buyer: "suspended", branch: "ended" });
    expect((await decline(awa, idOf(held), 1)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });

  it("withdraws for good, and declines for good; each refuses what follows, readable to both (T27, T54)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const body = terms(intent, at, reg(at));
    const who = await clerk(at);
    // Withdrawn by the shop.
    const withdrawing = made(await send(who, id, body));
    expect((await withdraw(who, at.branchId, idOf(withdrawing), null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "If-Match",
    });
    expect((await withdraw(who, at.branchId, idOf(withdrawing), 2)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 1,
    });
    const key = randomUUID();
    const withdrawn = made(await withdraw(who, at.branchId, idOf(withdrawing), 1, key));
    expect(withdrawn).toMatchObject({ version: 1, state: "withdrawn" });
    expect((await withdraw(who, at.branchId, idOf(withdrawing), 1, key)).json<Json>()).toEqual(withdrawn);
    expect(await states(awa, at, idOf(withdrawing))).toEqual({ buyer: "withdrawn", branch: "withdrawn" });
    for (const answer of [
      await withdraw(who, at.branchId, idOf(withdrawing), 1),
      await revise(who, at.branchId, idOf(withdrawing), restated(body), 1),
      await decline(awa, idOf(withdrawing), 1),
    ]) {
      expect(answer.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    }
    // Declined by the buyer, from another registration of the same shop.
    const [second] = await register(at, [[vista, "new"]], "available");
    await receive(at, vista, "new", 2);
    kit.clock.advance(1_000);
    const declining = made(await send(who, id, terms(intent, at, second ?? {})));
    expect((await decline(awa, idOf(declining), null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "If-Match",
    });
    expect((await decline(awa, idOf(declining), 2)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 1,
    });
    const declineKey = randomUUID();
    const declined = await decline(awa, idOf(declining), 1, declineKey);
    expect(declined.statusCode).toBe(201);
    expect(declined.json<Json>()).toMatchObject({ id: idOf(declining), state: "declined" });
    expect((await decline(awa, idOf(declining), 1, declineKey)).json<Json>()["state"]).toBe("declined");
    expect(await states(awa, at, idOf(declining))).toEqual({ buyer: "declined", branch: "declined" });
    for (const answer of [
      await decline(awa, idOf(declining), 1),
      await withdraw(who, at.branchId, idOf(declining), 1),
      await revise(who, at.branchId, idOf(declining), restated(terms(intent, at, second ?? {})), 1),
    ]) {
      expect(answer.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    }
    const events = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event
      WHERE aggregate_id IN (${idOf(withdrawing)}, ${idOf(declining)}) AND event_type <> 'offer.sent'
      ORDER BY event_type`;
    expect(events.map((event) => [event.event_type, Object.keys(event.payload).sort()])).toEqual([
      ["offer.declined", ["branch_id", "intent_id", "offer_id"]],
      ["offer.withdrawn", ["branch_id", "intent_id", "offer_id"]],
    ]);
    // Both still listed, each in its state; the branch's list too, newest sent first.
    expect(items(await matches(awa, id)).map((item) => [item["id"], item["state"]])).toEqual([
      [idOf(withdrawing), "withdrawn"],
      [idOf(declining), "declined"],
    ]);
    expect(ids(await branchOffers(who, at.branchId, "?state=declined"))).toEqual([idOf(declining)]);
    expect(new Set(ids(await branchOffers(who, at.branchId)))).toEqual(new Set([idOf(withdrawing), idOf(declining)]));
  });

  it("labels each version as its registration answered the request then: an alternative a revision makes a match, and back; ended once alternatives aren't welcome (FQ82, FQ83)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [
      [hisense, "new"],
      [small, "new"],
    ]);
    const awa = await shopper([zone.id]);
    const who = await clerk(at);
    let current = await published(awa, publication({ accepts_alternatives: true }));
    const id = idOf(current);
    const at32 = [{ type: "number", key: "ecran_pouces", value: 32, importance: "required", source: "explicit" }];
    const at43 = [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }];
    const editTo = async (payload: Json): Promise<Json> => {
      const answer = (await edit(awa, id, payload, current["version"] as number)).json<Json>();
      current = answer["intent"] as Json;
      return answer;
    };
    const sent = made(await send(who, id, terms(current, at, reg(at, 1))));
    const offerId = idOf(sent);
    expect(sent["product"]).toMatchObject({ variant: { id: idOf(small) }, alternative: true });
    // At least 32″: the small screen now meets the request; the offer waits for its shop, whose next
    // version answers as a match.
    expect(await editTo({ requirements: at32 })).toMatchObject({
      material: true,
      reconfirm_offer_ids: [offerId],
      withdrawn_offer_ids: [],
    });
    const second = made(await revise(who, at.branchId, offerId, restated(terms(current, at, reg(at, 1))), 1));
    expect(second).toMatchObject({ version: 2, product: { alternative: false }, state: "sent" });
    expect((await offer(awa, offerId)).json<Json>()).toMatchObject({
      version: 2,
      product: { alternative: false },
      state: "active",
    });
    // At least 43″ again: an alternative once more, still welcome.
    expect(await editTo({ requirements: at43 })).toMatchObject({
      reconfirm_offer_ids: [offerId],
      withdrawn_offer_ids: [],
    });
    const third = made(await revise(who, at.branchId, offerId, restated(terms(current, at, reg(at, 1))), 2));
    expect(third).toMatchObject({ version: 3, product: { alternative: true } });
    // Alternatives no longer welcome: withdrawn for the buyer, by the edit; ended for the shop, which can't
    // reconfirm it, its lead still open through its match.
    expect(await editTo({ accepts_alternatives: false })).toMatchObject({
      reconfirm_offer_ids: [],
      withdrawn_offer_ids: [offerId],
    });
    expect(await states(awa, at, offerId)).toEqual({ buyer: "withdrawn", branch: "ended" });
    expect(
      (await revise(who, at.branchId, offerId, restated(terms(current, at, reg(at, 1))), 3)).json<Json>(),
    ).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await lead(who, at.branchId, id)).json<Json>()).toMatchObject({
      state: "open",
      offers: [{ id: offerId, version: 3, state: "ended" }],
    });
  });

  it("withdraws an offer once its line holds less than its quantity free, on both sides, and stands again when units come back; an edit meanwhile names it neither way (spec §5; T22)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]], { stock: 2 });
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ quantity: 2, max_total_xof: 2 * BUDGET }));
    const id = idOf(intent);
    const sent = made(await send(at.owner, id, terms(intent, at, reg(at))));
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "active", branch: "sent" });
    await sell(at, hisense, "new", 1);
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "withdrawn", branch: "withdrawn" });
    expect(items(await leads(at.owner, at.branchId))[0]).toMatchObject({ id, state: "open", offer_state: "withdrawn" });
    // A material edit while it's short: not its shop's to reconfirm, nor withdrawn by the edit (FQ69).
    expect((await edit(awa, id, { warranty: "required" }, 1)).json<Json>()).toMatchObject({
      material: true,
      reconfirm_offer_ids: [],
      withdrawn_offer_ids: [],
    });
    await receive(at, hisense, "new", 1);
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "to_reconfirm", branch: "to_reconfirm" });
  });

  it("pages through the open leads, then the ended ones: a lead that ends between two pages shows again, never skipped (FQ69; T7)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const who = await clerk(at);
    const first = await published(awa);
    kit.clock.advance(1_000);
    const second = await published(awa);
    kit.clock.advance(1_000);
    const third = await published(awa);
    for (const intent of [first, second]) made(await send(who, idOf(intent), terms(intent, at, reg(at))));
    expect((await close(awa, idOf(first), 1)).statusCode).toBe(201);
    const page = async (cursor?: unknown): Promise<Json> =>
      (await leads(who, at.branchId, `?limit=1${typeof cursor === "string" ? `&cursor=${cursor}` : ""}`)).json<Json>();
    const shown = (one: Json) => (one["items"] as Json[]).map((item) => [item["id"], item["state"]]);
    const one = await page();
    expect(shown(one)).toEqual([[idOf(third), "open"]]);
    const two = await page(one["next_cursor"]);
    expect(shown(two)).toEqual([[idOf(second), "open"]]);
    // The one shown last ends: read at its place among the open, the next page starts with the ended.
    expect((await close(awa, idOf(second), 1)).statusCode).toBe(201);
    const three = await page(two["next_cursor"]);
    expect(shown(three)).toEqual([[idOf(second), "ended"]]);
    const four = await page(three["next_cursor"]);
    expect(shown(four)).toEqual([[idOf(first), "ended"]]);
    expect(four["next_cursor"]).toBeUndefined();
    expect(shown((await leads(who, at.branchId)).json<Json>())).toEqual([
      [idOf(third), "open"],
      [idOf(second), "ended"],
      [idOf(first), "ended"],
    ]);
  });
});

describe("the races T24's locks settle (T1, T24, T26, T65)", () => {
  it("an offer waiting on the buyer's edit answers OFFER_STALE; an edit waiting on an offer names it to reconfirm", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    // The edit holds the request (as updateIntent's lock does) and writes revision 2 meanwhile.
    const stale = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => send(at.owner, id, terms(intent, at, reg(at))),
      (tx) => revisedMeanwhile(tx, id, 2),
    );
    expect(stale.json<Json>()).toMatchObject({ code: "OFFER_STALE" });
    // The offer holds the request while it waits on its stock line; the buyer's edit waits for it, then
    // names it to reconfirm.
    const second = await published(awa);
    const pending: { edit?: Promise<LightMyRequestResponse> } = {};
    const sent = await whileHolding(
      (tx) =>
        tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} FOR UPDATE`,
      () => send(at.owner, idOf(second), terms(second, at, reg(at))),
      async (_tx, [sender]) => {
        pending.edit = edit(awa, idOf(second), { quantity: 2 }, 1);
        await untilWaitingOn(sender ?? 0);
      },
    );
    const offerId = idOf(made(sent));
    const answer = await (pending.edit ?? Promise.reject(new Error("offers: the edit didn't start")));
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toMatchObject({ reconfirm_offer_ids: [offerId], withdrawn_offer_ids: [] });
    expect(await states(awa, at, offerId)).toEqual({ buyer: "to_reconfirm", branch: "to_reconfirm" });
  });

  it("an offer waiting on a pause finds the shop no longer admitted; a pause waiting on an offer withdraws it after (T22, T65)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const registration = idOf(reg(at));
    const missing = nowhere("int");
    const refused = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE id = ${registration} FOR UPDATE`,
      () => send(at.owner, id, terms(intent, at, reg(at))),
      async (tx) => {
        await tx`UPDATE app.branch_product SET state = 'paused', version = version + 1 WHERE id = ${registration}`;
      },
    );
    expect(comparable(refused)).toBe(comparable(await send(at.owner, missing, terms(intent, at, reg(at)))));
    await change(at, [
      { action: "resume", registration_id: registration, expected_version: await versionOf(registration) },
    ]);
    const pending: { pause?: Promise<void> } = {};
    const sent = await whileHolding(
      (tx) =>
        tx`SELECT 1 FROM app.branch_stock WHERE branch_id = ${at.branchId} AND variant_id = ${idOf(hisense)} FOR UPDATE`,
      () => send(at.owner, id, terms(intent, at, reg(at))),
      async (_tx, [sender]) => {
        const version = await versionOf(registration);
        pending.pause = change(at, [{ action: "pause", registration_id: registration, expected_version: version }]);
        await untilWaitingOn(sender ?? 0);
      },
    );
    const offerId = idOf(made(sent));
    await pending.pause;
    expect(await states(awa, at, offerId)).toEqual({ buyer: "withdrawn", branch: "withdrawn" });
  });

  it("a comparison read while a revision commits shows one version whole, never a mix (T27, T72)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const owner = at.owner;
    const first = await plantUpload(kit, at.merchantId, owner.id, "offer_photo");
    const second = await plantUpload(kit, at.merchantId, owner.id, "offer_photo");
    const sent = made(await send(owner, id, { ...terms(intent, at, reg(at)), photo_upload_ids: [first] }));
    const offerId = idOf(sent);
    // The read takes its rows, then waits on the photos while the revision's version 2 commits.
    const page = await whileHolding(
      (tx) => tx`LOCK TABLE app.offer_photo IN ACCESS EXCLUSIVE MODE`,
      () => matches(awa, id),
      async (tx) => {
        await tx`UPDATE app.offer SET version = 2 WHERE id = ${offerId}`;
        await tx`
          INSERT INTO app.offer_version (offer_id, version, intent_id, intent_revision, intent_expires_at, variant_id,
                                         catalog_version, condition, quantity, unit_price_xof, fees, total_xof,
                                         valid_until, warranty_months, note, sent_by, sent_at, alternative,
                                         photo_count)
          SELECT offer_id, 2, intent_id, intent_revision, intent_expires_at, variant_id, catalog_version, condition,
                 quantity, unit_price_xof - 1000, fees, total_xof - 1000, valid_until, warranty_months, note, sent_by,
                 sent_at, alternative, 1
          FROM app.offer_version WHERE offer_id = ${offerId} AND version = 1`;
        await tx`INSERT INTO app.offer_photo (offer_id, version, upload_id, position) VALUES (${offerId}, 2, ${second}, 0)`;
      },
    );
    const [card] = items(page);
    expect(card).toMatchObject({ version: 1, unit_price_xof: PRICE, photos: [{ id: first }] });
    expect(card).not.toHaveProperty("previous");
    const [now] = items(await matches(awa, id));
    expect(now).toMatchObject({
      version: 2,
      unit_price_xof: PRICE - 1000,
      photos: [{ id: second }],
      previous: { version: 1, unit_price_xof: PRICE },
    });
  });

  it("asks the policy again after the locks: a grant that ends while a send or a withdrawal waits answers as for a missing one (T1, T7, T20)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const minute = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + 60_000).toISOString();
    const leaving = await staff(kit, at.merchantId, at.branchId, "sales_clerk", { endsAt: minute() });
    const late = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => send(leaving, id, terms(intent, at, reg(at))),
      () => {
        kit.clock.advance(61_000);
        return Promise.resolve();
      },
    );
    expect(late.statusCode).toBe(404);
    expect(comparable(late)).toBe(comparable(await send(leaving, nowhere("int"), terms(intent, at, reg(at)))));
    expect(await kit.sql`SELECT 1 FROM app.offer WHERE intent_id = ${id}`).toHaveLength(0);
    const sent = made(await send(at.owner, id, terms(intent, at, reg(at))));
    const going = await staff(kit, at.merchantId, at.branchId, "sales_clerk", { endsAt: minute() });
    const refused = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.offer WHERE id = ${idOf(sent)} FOR UPDATE`,
      () => withdraw(going, at.branchId, idOf(sent), 1),
      () => {
        kit.clock.advance(61_000);
        return Promise.resolve();
      },
    );
    expect(comparable(refused)).toBe(comparable(await withdraw(going, at.branchId, nowhere("off"), 1)));
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "active", branch: "sent" });
  });

  it("two sends from one registration at once make one offer; the other answers STATE_CONFLICT (T24, T54)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const body = terms(intent, at, reg(at));
    const pending: { other?: Promise<LightMyRequestResponse> } = {};
    const first = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => send(at.owner, id, body),
      async (tx, [sender]) => {
        pending.other = send(at.owner, id, body);
        await untilWaitingOnAny([await pidOf(tx), sender ?? 0], 2);
      },
    );
    const other = await (pending.other ?? Promise.reject(new Error("offers: the second send didn't start")));
    const both = [first, other].sort((a, b) => a.statusCode - b.statusCode);
    expect(both.map((answer) => answer.statusCode)).toEqual([201, 409]);
    expect(both[1]?.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await kit.sql`SELECT 1 FROM app.offer WHERE intent_id = ${id}`).toHaveLength(1);
  });

  it("a revision racing a withdrawal or a decline: the first whole, the other refused (T24, T27, T54)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [
      [hisense, "new"],
      [vista, "new"],
    ]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const body = (index: number) => terms(intent, at, reg(at, index));
    /** Runs `first`, then `second` behind it, both waiting on a hold of the offer. */
    const queued = async (
      offerId: string,
      first: () => Promise<LightMyRequestResponse>,
      second: () => Promise<LightMyRequestResponse>,
    ): Promise<[LightMyRequestResponse, LightMyRequestResponse]> => {
      const pending: { second?: Promise<LightMyRequestResponse> } = {};
      const answer = await whileHolding(
        (tx) => tx`SELECT 1 FROM app.offer WHERE id = ${offerId} FOR UPDATE`,
        first,
        async (tx, [waiting]) => {
          pending.second = second();
          await untilWaitingOnAny([await pidOf(tx), waiting ?? 0], 2);
        },
      );
      return [answer, await (pending.second ?? Promise.reject(new Error("offers: the second didn't start")))];
    };
    // Withdrawn first: the revision behind it finds it withdrawn.
    const one = made(await send(at.owner, id, body(0)));
    const [withdrawn, late] = await queued(
      idOf(one),
      () => withdraw(at.owner, at.branchId, idOf(one), 1),
      () => revise(at.owner, at.branchId, idOf(one), restated(body(0), { unit_price_xof: PRICE - 1_000 }), 1),
    );
    expect(made(withdrawn)).toMatchObject({ version: 1, state: "withdrawn" });
    expect(late.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    // Revised first: the buyer's decline of the version read answers VERSION_CONFLICT, the new one active.
    const two = made(await send(at.owner, id, body(1)));
    const [revised, stale] = await queued(
      idOf(two),
      () => revise(at.owner, at.branchId, idOf(two), restated(body(1), { unit_price_xof: PRICE - 1_000 }), 1),
      () => decline(awa, idOf(two), 1),
    );
    expect(made(revised)).toMatchObject({ version: 2, unit_price_xof: PRICE - 1_000 });
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    expect(await states(awa, at, idOf(two))).toEqual({ buyer: "active", branch: "sent" });
    // Declined first: the revision behind it finds it declined.
    const [declined, refused] = await queued(
      idOf(two),
      () => decline(awa, idOf(two), 2),
      () => revise(at.owner, at.branchId, idOf(two), restated(body(1)), 2),
    );
    expect(made(declined)).toMatchObject({ version: 2, state: "declined" });
    expect(refused.json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect(await states(awa, at, idOf(two))).toEqual({ buyer: "declined", branch: "declined" });
  });

  it("a revision waiting on the buyer's edit answers OFFER_STALE (T24, T26)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = idOf(intent);
    const body = terms(intent, at, reg(at));
    const sent = made(await send(at.owner, id, body));
    const stale = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => revise(at.owner, at.branchId, idOf(sent), restated(body, { unit_price_xof: PRICE - 1_000 }), 1),
      (tx) => revisedMeanwhile(tx, id, 1),
    );
    expect(stale.json<Json>()).toMatchObject({ code: "OFFER_STALE" });
    expect(await states(awa, at, idOf(sent))).toEqual({ buyer: "to_reconfirm", branch: "to_reconfirm" });
  });
});
