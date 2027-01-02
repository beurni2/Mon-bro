// A buyer's requests (slice 3's first part, docs/plans/stage-2-requests.md section 5; spec §4, §28; cat
// §8; ai §7.3; T1, T7, T8, T14, T17, T24, T26, T46, T54, T64, T65): previewIntent's count and its read
// limit; createIntent's terms, its photos, its strict dispatch to the branches the predicate admits and
// nothing written without one; getIntent and listMyIntents for the buyer alone, each state read at the
// server's instant; updateIntent's material and immaterial edits, its added zones and photos; renewIntent
// and closeIntent with their keys; the buyer's own uploads; and the races a command must decide one way,
// on real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, uid, whileLocked } from "../geography/places.ts";
import { logText } from "../logs.ts";
import { plantUpload, shop, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const REFERENCE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u;
const DAY_MS = 86_400_000;
const WEEK_US = 7n * 86_400_000_000n;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 187_431;
const NOTE = "Pour le salon, sans livraison: note-sentinelle-7Q4";
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let family: Json;
let hisense: Json;
let small: Json;

const idOf = (entry: Json) => entry["id"] as string;
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });

interface Buyer {
  access: string;
  id: string;
  phone: string;
}

/** A fresh active zone of the tests' city, so each test counts its own branches. */
async function area(name = `Zone ${word("z")}`): Promise<string> {
  return (await places.zone(city.id, true, `${name} ${tag}`)).id;
}

/** A buyer whose Mes zones are `zones`. */
async function shopper(zones: readonly string[]): Promise<Buyer> {
  const made = await buyer(kit);
  await places.choose(made.id, city.id, zones);
  return made;
}

/** The buyer signed in again, after the clock moved past their session (15 minutes). */
async function again(who: Buyer): Promise<Buyer> {
  const { access } = await kit.signIn(who.phone, kit.installation());
  return { ...who, access };
}

/** Registers `[variant, condition]` pairs at the shop's branch, as its owner. */
async function register(at: Shop, rows: readonly (readonly [Json, "new" | "used"])[]): Promise<void> {
  if (rows.length === 0) return;
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({ variant_id: idOf(variant), condition })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`requests: registering answered ${answer.body}`);
}

/** A verified shop in `zoneId` selling screens, with these registrations. */
async function seller(zoneId: string, rows: readonly (readonly [Json, "new" | "used"])[]): Promise<Shop> {
  const made = await shop(kit, zoneId, [screens], { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  await register(made, rows);
  return made;
}

/** Previews and applies a feature switch as the admin (S14). */
async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`requests: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`requests: the switch answered ${applied.body}`);
}

/**
 * A buyer's upload planted as the worker leaves it: no merchant, ready unless said, its checked copy stored, and its
 * small one when `small` (one checked before there was any has none: T52).
 */
async function photo(
  ownerId: string,
  status: "ready" | "pending" = "ready",
  purpose = "request_photo",
  small = false,
): Promise<string> {
  const id = uid("upl");
  const ready = status === "ready";
  await kit.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, small_copy, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, NULL, ${ownerId}, ${purpose}, 'image/jpeg', 120000, ${status}, ${ready ? 98000 : null},
            ${ready ? 1200 : null}, ${ready ? 900 : null}, ${small}, '2026-12-02T10:38:00Z', '2026-12-02T08:40:00Z',
            ${ready ? "2026-12-02T08:41:00Z" : null}, '2026-12-02T08:41:00Z')`;
  for (const copy of [...(ready ? ["checked"] : []), ...(small ? ["small"] : [])]) {
    kit.storage.objects.set(`monbro-private/${copy}/${id}`, {
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/jpeg",
      cacheControl: "no-store",
    });
  }
  return id;
}

/** The family's terms: a new Smart TV of at least 43″ (its required attribute), in Mes zones. */
const terms = (overrides: Json = {}): Json => ({
  product: { entry_id: idOf(family), version: 1 },
  requirements: [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" }],
  condition: "new",
  quantity: 1,
  ...overrides,
});

const publication = (overrides: Json = {}): Json => ({
  ...terms(),
  max_total_xof: BUDGET,
  description: NOTE,
  accepts_alternatives: false,
  warranty: "preferred",
  ...overrides,
});

const preview = (who: { access: string } | undefined, body: Json = terms()) =>
  call(kit, "POST", "/v1/intent-previews", who?.access, { payload: body });

const create = (who: { access: string } | undefined, body: Json = publication(), key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/intents", who?.access, {
    payload: body,
    headers: key === null ? {} : { "idempotency-key": key },
  });

/** Publishes a request and answers it; fails the test on anything but 201. */
async function published(who: Buyer, body: Json = publication()): Promise<Json> {
  const answer = await create(who, body);
  if (answer.statusCode !== 201) throw new Error(`requests: publishing answered ${answer.body}`);
  return answer.json<Json>();
}

const read = (who: { access: string } | undefined, intentId: string) =>
  call(kit, "GET", `/v1/intents/${intentId}`, who?.access);

const edit = (who: { access: string } | undefined, intentId: string, body: Json, version?: number) =>
  call(kit, "PATCH", `/v1/intents/${intentId}`, who?.access, {
    payload: body,
    headers: version === undefined ? {} : { "if-match": `"${String(version)}"` },
  });

const versioned =
  (path: "renewal" | "closure") =>
  (who: { access: string } | undefined, intentId: string, version?: number, key: string | null = randomUUID()) =>
    call(kit, "POST", `/v1/intents/${intentId}/${path}`, who?.access, {
      payload: {},
      headers: {
        ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }),
        ...(key === null ? {} : { "idempotency-key": key }),
      },
    });
const renew = versioned("renewal");
const close = versioned("closure");

const list = (who: { access: string }, query = "") => call(kit, "GET", `/v1/me/intents${query}`, who.access);

/** The branches told of the request, by routing, in branch order. */
async function told(intentId: string): Promise<{ routing: number; branch_id: string; revision: number }[]> {
  return kit.sql<{ routing: number; branch_id: string; revision: number }[]>`
    SELECT routing, branch_id, revision FROM app.intent_dispatch WHERE intent_id = ${intentId}
    ORDER BY routing, branch_id COLLATE "C"`;
}

/** The request's events, oldest first. */
async function events(intentId: string): Promise<{ event_type: string; payload: Json }[]> {
  return kit.sql<{ event_type: string; payload: Json }[]>`
    SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${intentId}
    ORDER BY occurred_at, aggregate_version, event_type, payload->>'branch_id'`;
}

/**
 * Moves a request's stored state as a reservation or a handover would, one version up: reserved with a hold
 * that lasts past the test (db/migrations/0027's `reserved_until`).
 */
async function plantState(intentId: string, state: "reserved" | "fulfilled" | "active"): Promise<void> {
  await kit.sql`
    UPDATE app.intent
    SET state = ${state}, reserved_until = ${state === "reserved" ? "2099-01-01T00:00:00Z" : null},
        version = version + 1
    WHERE id = ${intentId}`;
}

const instant = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();
const micros = (text: unknown) => BigInt(Date.parse(text as string)) * 1000n;

/** Runs `request` while another transaction holds `lock`, then writes `during` there and commits. */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql) => Promise<void> | void,
): Promise<LightMyRequestResponse> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(request());
    for (let look = 0; ; look += 1) {
      const [found] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
        WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
      if ((found?.waiting ?? 0) > 0) break;
      if (look === 250) throw new Error("requests: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("requests: the request didn't start");
  return answer;
}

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
  small = await catalog.variant(idOf(family), `Écranor 32 ${word("v")} ${tag}`, {
    attributes: [size(32), wifi(true)],
    conditions: ["new"],
  });
  await switched("requests", "locality", city.id, true);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("previewIntent (ai §7.3; T65, T73)", () => {
  it("counts the branches the predicate admits now, naming none, and zero as zero", async () => {
    const zone = await area();
    const other = await area();
    await seller(zone, [[hisense, "new"]]);
    await seller(zone, []); // sells screens, registered nothing (CAT-01)
    await seller(zone, [[small, "new"]]); // 32″ only
    await seller(other, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const answer = await preview(awa);
    expect(answer.statusCode).toBe(200);
    expect(Object.keys(answer.json<Json>()).sort()).toEqual(["eligible_branches", "server_time"]);
    expect(answer.json<Json>()["eligible_branches"]).toBe(1);
    expect((await preview(awa, terms({ extra_zone_ids: [other] }))).json<Json>()["eligible_branches"]).toBe(2);
    const empty = await shopper([await area()]);
    expect((await preview(empty)).json<Json>()).toMatchObject({ eligible_branches: 0 });
  });

  it("refuses a closed zone, an entry not published, an old version and requirements outside the schema", async () => {
    const zone = await area();
    const awa = await shopper([zone]);
    const closed = (await places.zone(city.id, false)).id;
    const refused = async (body: Json) => (await preview(awa, body)).json<Json>();
    expect(await refused(terms({ extra_zone_ids: [closed] }))).toMatchObject({
      code: "ZONE_NOT_ACTIVE",
      param: "extra_zone_ids",
    });
    expect(await refused(terms({ product: { entry_id: "var_nowhere", version: 1 } }))).toMatchObject({
      code: "NOT_FOUND",
      param: "entry_id",
    });
    expect(await refused(terms({ product: { entry_id: idOf(family), version: 2 } }))).toMatchObject({
      code: "INVALID_REQUEST",
      param: "version",
    });
    // The family's required attribute left out; a key outside the schema; a value of the wrong type.
    for (const requirements of [
      [],
      [{ type: "number", key: "poids_kg", value: 4, importance: "required", source: "explicit" }],
      [{ type: "boolean", key: "ecran_pouces", value: true, importance: "required", source: "explicit" }],
    ]) {
      expect(await refused(terms({ requirements }))).toMatchObject({ code: "INVALID_REQUEST", param: "requirements" });
    }
  });

  it("refuses the 61st preview in ten minutes, before reading the terms, apart from the catalog's counts", async () => {
    const awa = await shopper([await area()]);
    await kit.sql`
      INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
      VALUES (${awa.id}, 'intent_preview', ${instant()}, 60)`;
    const answer = await preview(awa, terms({ product: { entry_id: "var_nowhere", version: 1 } }));
    expect(answer.statusCode).toBe(429);
    expect(answer.json<Json>()).toMatchObject({ code: "RATE_LIMITED" });
    const counts = await call(kit, "POST", "/v1/catalog/counts", awa.access, {
      payload: { entry_ids: [idOf(hisense)] },
    });
    expect(counts.statusCode).toBe(200);
    const rows = await kit.sql<{ scope: string; reads: number }[]>`
      SELECT scope, reads FROM app.read_limit WHERE user_id = ${awa.id} ORDER BY scope`;
    expect(rows).toEqual([
      { scope: "catalog_counts", reads: 1 },
      { scope: "intent_preview", reads: 60 },
    ]);
    expect((await preview(undefined)).statusCode).toBe(401);
  });

  it("counts a publication and an edit asking the predicate at the same limit; a key already answered and a budget edit pass", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    await kit.sql`
      INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
      VALUES (${awa.id}, 'intent_preview', ${instant()}, 59)`;
    const key = randomUUID();
    const first = await create(awa, publication(), key);
    expect(first.statusCode).toBe(201);
    const id = first.json<Json>()["id"] as string;
    const replay = await create(awa, publication(), key);
    expect(replay.body).toBe(first.body);
    const refused = await create(awa, publication(), randomUUID());
    expect(refused.statusCode).toBe(429);
    expect(refused.json<Json>()).toMatchObject({ code: "RATE_LIMITED" });
    expect((await edit(awa, id, { max_total_xof: BUDGET + 1 }, 1)).statusCode).toBe(200);
    expect((await edit(awa, id, { quantity: 2 }, 2)).statusCode).toBe(200);
    for (const change of [{ condition: "used" }, { extra_zone_ids: [await area()] }, { requirements: [] }]) {
      const answer = await edit(awa, id, change, 3);
      expect(answer.json<Json>(), JSON.stringify(change)).toMatchObject({ code: "RATE_LIMITED" });
    }
    expect((await preview(awa)).statusCode).toBe(429);
    const mine = await kit.sql<{ count: number }[]>`SELECT count(*)::int FROM app.intent WHERE user_id = ${awa.id}`;
    expect(mine[0]?.count).toBe(1);
    const [limit] = await kit.sql<{ reads: number }[]>`
      SELECT reads FROM app.read_limit WHERE user_id = ${awa.id} AND scope = 'intent_preview'`;
    expect(limit?.reads).toBe(60);
    const ben = await shopper([zone]);
    expect((await edit(ben, id, { condition: "used" }, 3)).statusCode).toBe(404);
  });
});

describe("createIntent (spec §4; ai §7.3; T8, T54, T65)", () => {
  it("publishes for seven days by the server's clock, with a fresh reference, its budget for its buyer alone", async () => {
    const zone = await area("Gounghin");
    const at = await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const before = kit.clock.peek().epochMicroseconds;
    const answer = await create(awa);
    expect(answer.statusCode).toBe(201);
    const intent = answer.json<Json>();
    expect(intent).toMatchObject({
      state: "active",
      revision: 1,
      condition: "new",
      quantity: 1,
      max_total_xof: BUDGET,
      description: NOTE,
      accepts_alternatives: false,
      warranty: "preferred",
      photos: [],
      eligible_branches: 1,
      offers_received: 0,
      version: 1,
      zones: [{ id: zone, name: `Gounghin ${tag}` }],
      product: { kind: "family", entry_id: idOf(family), version: 1, archived: false },
      requirements: [
        {
          type: "number",
          key: "ecran_pouces",
          label: "Écran",
          value: 43,
          comparison: "at_least",
          importance: "required",
          source: "explicit",
        },
      ],
    });
    expect(intent["reference"]).toMatch(REFERENCE);
    expect(micros(intent["created_at"])).toBeGreaterThanOrEqual((before / 1000n) * 1000n);
    expect(micros(intent["expires_at"]) - micros(intent["created_at"])).toBe(WEEK_US);
    expect(intent["created_at"]).toBe(intent["server_time"]);
    expect(await told(intent["id"] as string)).toEqual([{ routing: 1, branch_id: at.branchId, revision: 1 }]);
  });

  it("tells only the branches the predicate admits, once each, with events holding ids alone (T46, T65, T8)", async () => {
    const zone = await area();
    const added = await area();
    const exact = await seller(zone, [[hisense, "new"]]);
    const categoryOnly = await seller(zone, []);
    const usedOnly = await seller(zone, [[hisense, "used"]]);
    const elsewhere = await seller(added, [[hisense, "new"]]);
    const away = await seller(await area(), [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const intent = await published(awa, publication({ extra_zone_ids: [added] }));
    const id = intent["id"] as string;
    const reached = await told(id);
    expect(reached.map((row) => row.branch_id).sort()).toEqual([exact.branchId, elsewhere.branchId].sort());
    for (const left of [categoryOnly, usedOnly, away]) {
      expect(reached.map((row) => row.branch_id)).not.toContain(left.branchId);
    }
    expect((intent["zones"] as Json[]).map((each) => each["id"])).toEqual([zone, added]);
    const sources = await kit.sql<{ zone_id: string; source: string }[]>`
      SELECT zone_id, source FROM app.intent_zone WHERE intent_id = ${id} ORDER BY source DESC`;
    expect(sources).toEqual([
      { zone_id: zone, source: "mes_zones" },
      { zone_id: added, source: "added" },
    ]);
    const written = await events(id);
    // One transaction's events, at one instant: by type, then branch.
    expect(written.map((event) => event.event_type)).toEqual([
      "intent.dispatched",
      "intent.dispatched",
      "intent.published",
    ]);
    expect(written[2]?.payload).toEqual({ intent_id: id, revision: 1, routing: 1 });
    for (const event of written.slice(0, 2)) {
      expect(Object.keys(event.payload).sort()).toEqual(["branch_id", "intent_id", "revision", "routing"]);
    }
    const everywhere = JSON.stringify(written) + logText(kit.logs);
    expect(everywhere).not.toContain(String(BUDGET));
    expect(everywhere).not.toContain("note-sentinelle");
  });

  it("answers NO_ELIGIBLE_BRANCH and writes nothing when the predicate admits no branch", async () => {
    const zone = await area();
    await seller(zone, [[small, "new"]]);
    const awa = await shopper([zone]);
    const answer = await create(awa);
    expect(answer.statusCode).toBe(409);
    expect(answer.json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.intent WHERE user_id = ${awa.id}`;
    expect(row?.n).toBe(0);
  });

  it("refuses a request reaching no zone at all, naming extra_zone_ids", async () => {
    const lost = await buyer(kit);
    const answer = await create(lost);
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "extra_zone_ids" });
  });

  it("answers a retry with its key as it answered first, another body with that key IDEMPOTENCY_MISMATCH, and no key 422 (T54)", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const key = randomUUID();
    const first = await create(awa, publication(), key);
    kit.clock.advance(1_000);
    const retry = await create(awa, publication(), key);
    expect(retry.statusCode).toBe(201);
    expect(retry.body).toBe(first.body);
    const changed = await create(awa, publication({ quantity: 2 }), key);
    expect(changed.statusCode).toBe(409);
    expect(changed.json<Json>()).toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.intent WHERE user_id = ${awa.id}`;
    expect(row?.n).toBe(1);
    expect((await create(awa, publication(), null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    expect((await create(undefined, publication(), null)).statusCode).toBe(401);
    // Another buyer with the same key makes a request of their own.
    const ben = await shopper([zone]);
    const theirs = await create(ben, publication(), key);
    expect(theirs.statusCode).toBe(201);
    expect(theirs.json<Json>()["id"]).not.toBe(first.json<Json>()["id"]);
  });

  it("snapshots Mes zones as they are, open ones only, and keeps them when Mes zones change (T17)", async () => {
    const zone = await area();
    const later = await area();
    const closed = (await places.zone(city.id, false)).id;
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone, closed]);
    const intent = await published(awa);
    expect((intent["zones"] as Json[]).map((each) => each["id"])).toEqual([zone]);
    await kit.sql`DELETE FROM app.buyer_zone WHERE user_id = ${awa.id}`;
    await places.choose(awa.id, city.id, [later]);
    const reread = (await read(awa, intent["id"] as string)).json<Json>();
    expect((reread["zones"] as Json[]).map((each) => each["id"])).toEqual([zone]);
  });

  it("shows the buyer's ready photos in order, each whole and small, through URLs signed for an hour, less a margin, in one call (T14, T52)", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    // One the worker made a small copy of, and one checked before there was any, shown whole in both places.
    const [first, second] = [await photo(awa.id), await photo(awa.id, "ready", "request_photo", true)];
    const calls = kit.storage.calls.length;
    const intent = await published(awa, publication({ photo_upload_ids: [second, first] }));
    const signing = kit.storage.calls.slice(calls).filter((one) => one.operation === "sign_read");
    expect(signing.map((one) => one.paths)).toEqual([[`checked/${second}`, `small/${second}`, `checked/${first}`]]);
    const photos = intent["photos"] as Json[];
    expect(photos.map((each) => each["id"])).toEqual([second, first]);
    const names = photos.map((each) =>
      ["url", "small_url"].map((key) => kit.storage.readSigned(each[key] as string)?.name),
    );
    expect(names).toEqual([
      [`monbro-private/checked/${second}`, `monbro-private/small/${second}`],
      [`monbro-private/checked/${first}`, `monbro-private/checked/${first}`],
    ]);
    for (const each of photos) {
      expect(Object.keys(each).sort()).toEqual(["id", "small_url", "url", "url_expires_at"]);
      expect(micros(each["url_expires_at"]) - micros(intent["server_time"])).toBe(3570n * 1_000_000n);
    }
    // Nothing signed is kept: the receipt holds the answer without its URLs.
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record WHERE operation_id = 'createIntent' AND caller_id = ${awa.id}`;
    expect(receipt?.answer).not.toContain("https://");
  });

  it("refuses another's photo, a shop's, a case's, one taken, as missing, and one not ready as MEDIA_NOT_READY", async () => {
    const zone = await area();
    const at = await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const ben = await shopper([zone]);
    const taken = await photo(awa.id);
    await published(awa, publication({ photo_upload_ids: [taken] }));
    const missing = [
      await photo(ben.id),
      await plantUpload(kit, at.merchantId, at.owner.id, "branch_photo"),
      await photo(awa.id, "ready", "case_evidence"),
      taken,
      "upl_nowhere",
    ];
    for (const id of missing) {
      const answer = await create(awa, publication({ photo_upload_ids: [id] }));
      expect(answer.statusCode, id).toBe(404);
      expect(answer.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "photo_upload_ids" });
    }
    const pending = await create(awa, publication({ photo_upload_ids: [await photo(awa.id, "pending")] }));
    expect(pending.statusCode).toBe(409);
    expect(pending.json<Json>()).toMatchObject({ code: "MEDIA_NOT_READY", param: "photo_upload_ids" });
  });

  it("gives one photo to one request when two publish it at once, on real connections", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const shared = await photo(awa.id);
    const answers = await Promise.all([
      create(awa, publication({ photo_upload_ids: [shared] })),
      create(awa, publication({ photo_upload_ids: [shared] })),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 404]);
    const [row] = await kit.sql<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM app.intent_photo WHERE upload_id = ${shared}`;
    expect(row?.n).toBe(1);
  });

  it("reads the zones once the geography's lock is free: one closed while it waited is refused (T24)", async () => {
    const zone = await area();
    const added = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const answer = await whileLocked(
      kit,
      () => create(awa, publication({ extra_zone_ids: [added] })),
      async (tx) => {
        await tx`UPDATE app.zone SET active = false WHERE id = ${added}`;
      },
    );
    expect(answer.json<Json>()).toMatchObject({ code: "ZONE_NOT_ACTIVE", param: "extra_zone_ids" });
  });

  it("reads the switches once their lock is free: requests switched off in its only zone meanwhile, no branch admitted (T24)", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const answer = await whileLocked(
      kit,
      () => create(awa),
      async (tx) => {
        // As an apply writes it (./studio-switches.ts): the preview, the change and the switch together.
        const at = instant();
        const [previewId, switchId] = [uid("fsp"), uid("fsw")];
        await tx`
          INSERT INTO app.feature_switch_preview (id, operator_id, key, scope, scope_id, enabled, switch_version,
                                                  impact_branches, impact_buyers, impact_open_requests, created_at,
                                                  expires_at)
          VALUES (${previewId}, ${admin.id}, 'requests', 'zone', ${zone}, false, 0, 1, 1, 0, ${at},
                  ${at}::timestamptz + interval '10 minutes')`;
        await tx`
          INSERT INTO app.feature_switch_change (id, preview_id, switch_id, key, scope, scope_id, scope_name, enabled,
                                                 reason, operator_id, impact_branches, impact_buyers,
                                                 impact_open_requests, version, effective_at)
          VALUES (${uid("fsc")}, ${previewId}, ${switchId}, 'requests', 'zone', ${zone}, 'Zone', false, 'Incident',
                  ${admin.id}, 1, 1, 0, 1, ${at})`;
        await tx`
          INSERT INTO app.feature_switch (id, key, scope, scope_id, zone_id, enabled, version, created_at, changed_at)
          VALUES (${switchId}, 'requests', 'zone', ${zone}, ${zone}, false, 1, ${at}, ${at})`;
      },
      "switches",
    );
    expect(answer.json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    expect((await list(awa)).json<Json>()["items"]).toEqual([]);
  });

  it("takes no catalog lock: an archive committed while it waits is read (NOT_FOUND), one after keeps the request's snapshot", async () => {
    const zone = await area();
    const lasting = await catalog.variant(idOf(family), `Lumio 43 ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    });
    const leaving = await catalog.variant(idOf(family), `Vistar 43 ${word("v")} ${tag}`, {
      attributes: [size(43), wifi(true)],
      conditions: ["new"],
    });
    await seller(zone, [
      [lasting, "new"],
      [leaving, "new"],
    ]);
    const awa = await shopper([zone]);
    const naming = (entry: Json) => publication({ product: { entry_id: idOf(entry), version: 1 }, requirements: [] });
    const waited = await whileLocked(
      kit,
      () => create(awa, naming(leaving)),
      async () => {
        await catalog.archive(idOf(leaving));
      },
    );
    expect(waited.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "entry_id" });
    expect((await list(awa)).json<Json>()["items"]).toEqual([]);
    const id = (await published(awa, naming(lasting)))["id"] as string;
    await catalog.archive(idOf(lasting));
    expect((await read(awa, id)).json<Json>()).toMatchObject({
      state: "active",
      eligible_branches: 0,
      product: { entry_id: idOf(lasting), version: 1, archived: true },
    });
  });
});

describe("getIntent and listMyIntents (B08; T1, T7)", () => {
  it("answers the buyer alone: another buyer's read is exactly a missing one's, a guest's 401", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const ben = await shopper([zone]);
    const intent = await published(awa);
    const mine = await read(awa, intent["id"] as string);
    expect(mine.statusCode).toBe(200);
    expect(mine.json<Json>()["max_total_xof"]).toBe(BUDGET);
    const theirs = await read(ben, intent["id"] as string);
    expect(theirs.statusCode).toBe(404);
    expect(comparable(theirs)).toBe(comparable(await read(ben, "int_nowhere")));
    expect((await read(undefined, intent["id"] as string)).statusCode).toBe(401);
  });

  it("reads expired at its expiry's microsecond by the server's clock, active the millisecond before (T1)", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    let awa = await shopper([zone]);
    const intent = await published(awa);
    const id = intent["id"] as string;
    kit.clock.advance(7 * DAY_MS - 1);
    awa = await again(awa);
    expect((await read(awa, id)).json<Json>()).toMatchObject({ state: "active", eligible_branches: 1 });
    kit.clock.advance(1);
    const expired = (await read(awa, id)).json<Json>();
    expect(expired).toMatchObject({ state: "expired", eligible_branches: 0 });
    expect(expired["server_time"]).toBe(intent["expires_at"]);
    admin = await operator(kit, "admin");
  });

  it("lists active and reserved first, then by last change, each state read now, and pages by the last id", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    let awa = await shopper([zone]);
    const old = await published(awa);
    kit.clock.advance(7 * DAY_MS); // the first expires
    awa = await again(awa);
    const closing = await published(awa);
    kit.clock.advance(1_000);
    const reserved = await published(awa);
    kit.clock.advance(1_000);
    const open = await published(awa);
    kit.clock.advance(1_000);
    expect((await close(awa, closing["id"] as string, 1)).statusCode).toBe(201);
    await plantState(reserved["id"] as string, "reserved");
    const items = (await list(awa)).json<Json>()["items"] as Json[];
    expect(items.map((item) => [item["id"], item["state"]])).toEqual([
      [open["id"], "active"],
      [reserved["id"], "reserved"],
      [closing["id"], "closed"],
      [old["id"], "expired"],
    ]);
    expect(Object.keys(items[0] ?? {}).sort()).toEqual([
      "expires_at",
      "id",
      "offers_received",
      "quantity",
      "reference",
      "state",
      "title",
      "updated_at",
    ]);
    const ids = (query: string) => async () =>
      ((await list(awa, query)).json<Json>()["items"] as Json[]).map((item) => item["id"]);
    expect(await ids("?state=expired")()).toEqual([old["id"]]);
    expect(await ids("?state=active")()).toEqual([open["id"]]);
    expect(await ids("?state=closed")()).toEqual([closing["id"]]);
    const page = (await list(awa, "?limit=2")).json<Json>();
    expect(page["next_cursor"]).toBe(reserved["id"]);
    const next = (await list(awa, `?limit=2&cursor=${reserved["id"] as string}`)).json<Json>();
    expect((next["items"] as Json[]).map((item) => item["id"])).toEqual([closing["id"], old["id"]]);
    expect(next["next_cursor"]).toBeUndefined();
    const ben = await shopper([zone]);
    const foreign = await list(ben, `?cursor=${open["id"] as string}`);
    expect(foreign.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "cursor" });
    admin = await operator(kit, "admin");
  });
});

describe("updateIntent (spec §4, §28; T26, T8)", () => {
  it("asks the policy before If-Match, then refuses a missing or stale one", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const ben = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    const theirs = await edit(ben, id, { quantity: 2 });
    expect(theirs.statusCode).toBe(404);
    expect(comparable(theirs)).toBe(comparable(await edit(ben, "int_nowhere", { quantity: 2 })));
    expect((await edit(awa, id, { quantity: 2 })).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "If-Match",
    });
    expect((await edit(awa, id, { quantity: 2 }, 7)).json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 1,
    });
  });

  it("changes the budget and the description without a revision, a dispatch or an event (T8)", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    const before = await events(id);
    const answer = await edit(awa, id, { max_total_xof: BUDGET - 1, description: "Plus petit budget." }, 1);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toMatchObject({
      material: false,
      reconfirm_offer_ids: [],
      withdrawn_offer_ids: [],
      intent: { version: 2, revision: 1, max_total_xof: BUDGET - 1, description: "Plus petit budget." },
    });
    expect(await events(id)).toEqual(before);
    expect((await told(id)).length).toBe(1);
  });

  it("makes a material edit a new revision with intent.revised, telling only a branch newly admitted (T26)", async () => {
    const zone = await area();
    const fresh = await seller(zone, [[hisense, "new"]]);
    const used = await seller(zone, [[hisense, "used"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    const answer = await edit(awa, id, { condition: "either", quantity: 2 }, 1);
    expect(answer.json<Json>()).toMatchObject({
      material: true,
      intent: { revision: 2, version: 2, condition: "either", quantity: 2, eligible_branches: 2 },
    });
    expect(await told(id)).toEqual(
      [
        { routing: 1, branch_id: fresh.branchId, revision: 1 },
        { routing: 1, branch_id: used.branchId, revision: 2 },
      ].sort((a, b) => (a.branch_id < b.branch_id ? -1 : 1)),
    );
    const written = (await events(id)).map((event) => event.event_type);
    expect(written.filter((type) => type === "intent.revised")).toHaveLength(1);
    expect((await events(id)).find((event) => event.event_type === "intent.revised")?.payload).toEqual({
      intent_id: id,
      revision: 2,
    });
    const revisions = await kit.sql<{ revision: number; quantity: number }[]>`
      SELECT revision, quantity FROM app.intent_revision WHERE intent_id = ${id} ORDER BY revision`;
    expect(revisions).toEqual([
      { revision: 1, quantity: 1 },
      { revision: 2, quantity: 2 },
    ]);
  });

  it("refuses a material edit no branch is admitted for, changing nothing", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    const answer = await edit(awa, id, { condition: "used" }, 1);
    expect(answer.statusCode).toBe(409);
    expect(answer.json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    expect((await read(awa, id)).json<Json>()).toMatchObject({ version: 1, revision: 1, condition: "new" });
  });

  it("adds zones only, telling the branches newly admitted there; a zone reached adds nothing; closed or past 200 refused", async () => {
    const zone = await area();
    const added = await area();
    await seller(zone, [[hisense, "new"]]);
    const there = await seller(added, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    const answer = await edit(awa, id, { extra_zone_ids: [added, zone] }, 1);
    expect(answer.json<Json>()).toMatchObject({ material: false, intent: { revision: 1, eligible_branches: 2 } });
    expect(((answer.json<Json>()["intent"] as Json)["zones"] as Json[]).map((each) => each["id"])).toEqual([
      zone,
      added,
    ]);
    expect((await told(id)).filter((row) => row.branch_id === there.branchId)).toEqual([
      { routing: 1, branch_id: there.branchId, revision: 1 },
    ]);
    const closed = (await places.zone(city.id, false)).id;
    expect((await edit(awa, id, { extra_zone_ids: [closed] }, 2)).json<Json>()).toMatchObject({
      code: "ZONE_NOT_ACTIVE",
      param: "extra_zone_ids",
    });
    const many: string[] = [];
    for (let made = 0; made < 199; made += 1) many.push((await places.zone(city.id, true)).id);
    expect((await edit(awa, id, { extra_zone_ids: many }, 2)).statusCode).toBe(200);
    const past = await edit(awa, id, { extra_zone_ids: [await area()] }, 3);
    expect(past.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "extra_zone_ids" });
  });

  it("takes a zone it reaches, closed since, as no change, and a requirement's source alone as no revision", async () => {
    const zone = await area();
    const added = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa, publication({ extra_zone_ids: [added] })))["id"] as string;
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${added}`;
    const resent = await edit(awa, id, { extra_zone_ids: [added], description: `${NOTE} bis` }, 1);
    expect(resent.json<Json>()).toMatchObject({ material: false, intent: { version: 2, revision: 1 } });
    const confirmed = [{ type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "confirmed" }];
    const same = await edit(awa, id, { requirements: confirmed }, 2);
    expect(same.json<Json>()).toMatchObject({ material: false, intent: { version: 3, revision: 1 } });
    expect((await told(id)).map((row) => row.revision)).toEqual([1]);
  });

  it("checks a new product as a publication does: an old version refused, an exact variant a new revision", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    expect(
      (await edit(awa, id, { product: { entry_id: idOf(hisense), version: 2 }, requirements: [] }, 1)).json<Json>(),
    ).toMatchObject({ code: "INVALID_REQUEST", param: "version" });
    const answer = await edit(awa, id, { product: { entry_id: idOf(hisense), version: 1 }, requirements: [] }, 1);
    expect(answer.json<Json>()).toMatchObject({
      material: true,
      intent: { revision: 2, product: { kind: "variant", entry_id: idOf(hisense) }, requirements: [] },
    });
  });

  it("replaces and reorders the photos; one taken off stays with its request, never attached again", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const [one, two, three] = [await photo(awa.id), await photo(awa.id), await photo(awa.id)];
    const id = (await published(awa, publication({ photo_upload_ids: [one, two] })))["id"] as string;
    const answer = await edit(awa, id, { photo_upload_ids: [three, two] }, 1);
    expect(answer.json<Json>()).toMatchObject({ material: false, intent: { revision: 1 } });
    expect(((answer.json<Json>()["intent"] as Json)["photos"] as Json[]).map((each) => each["id"])).toEqual([
      three,
      two,
    ]);
    const kept = await kit.sql<{ upload_id: string; detached: boolean }[]>`
      SELECT upload_id, detached_at IS NOT NULL AS detached FROM app.intent_photo WHERE intent_id = ${id}
      ORDER BY upload_id COLLATE "C"`;
    expect(kept).toEqual(
      [
        { upload_id: one, detached: true },
        { upload_id: two, detached: false },
        { upload_id: three, detached: false },
      ].sort((a, b) => (a.upload_id < b.upload_id ? -1 : 1)),
    );
    // On the request's own path, exactly as a missing request answers (T7).
    const reattached = await edit(awa, id, { photo_upload_ids: [one] }, 2);
    const missing = await edit(awa, uid("int"), { photo_upload_ids: [one] }, 2);
    expect(reattached.statusCode).toBe(404);
    expect(comparable(reattached)).toBe(comparable(missing));
  });

  it("refuses an expired request INTENT_EXPIRED and a closed one STATE_CONFLICT", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    let awa = await shopper([zone]);
    const closing = (await published(awa))["id"] as string;
    expect((await close(awa, closing, 1)).statusCode).toBe(201);
    expect((await edit(awa, closing, { quantity: 2 }, 2)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    const lapsing = (await published(awa))["id"] as string;
    kit.clock.advance(7 * DAY_MS);
    awa = await again(awa);
    expect((await edit(awa, lapsing, { quantity: 2 }, 1)).json<Json>()).toMatchObject({ code: "INTENT_EXPIRED" });
    admin = await operator(kit, "admin");
  });

  it("waits for the request, then refuses an edit or a close at a version another change took meanwhile (T24, T26, T54)", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    // A close commits while the edit waits on the request's row: the edit reads the new version after
    // its lock, never the one before (without the lock it would write over it and the database refuse).
    const edited = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`,
      () => edit(awa, id, { quantity: 2 }, 1),
      async (tx) => {
        await tx`UPDATE app.intent SET state = 'closed', version = 2, updated_at = ${instant()} WHERE id = ${id}`;
      },
    );
    expect(edited.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    const other = (await published(awa))["id"] as string;
    // And an edit commits while a close waits.
    const closed = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${other} FOR NO KEY UPDATE`,
      () => close(awa, other, 1),
      async (tx) => {
        await tx`UPDATE app.intent SET version = 2, max_total_xof = ${BUDGET + 5}, updated_at = ${instant()}
                 WHERE id = ${other}`;
      },
    );
    expect(closed.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 2 });
    expect((await read(awa, other)).json<Json>()).toMatchObject({ state: "active", max_total_xof: BUDGET + 5 });
    const answers = await Promise.all([edit(awa, other, { quantity: 2 }, 2), edit(awa, other, { quantity: 3 }, 2)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
  });

  it("saves Mes zones while another write naming the account holds its key, and while one publishes (no cycle with the geography's lock)", async () => {
    const zone = await area();
    const awa = await shopper([zone]);
    const me = await call(kit, "GET", "/v1/me", awa.access);
    const version = me.json<Json>()["version"] as number;
    const saved = await kit.sql.begin(async (tx) => {
      // What the insert of a row that names the account takes on it.
      await tx`SELECT 1 FROM app.app_user WHERE id = ${awa.id} FOR KEY SHARE`;
      return Promise.race([
        call(kit, "PUT", "/v1/me/zones", awa.access, {
          payload: { locality_id: city.id, zone_ids: [zone] },
          headers: { "if-match": `"${String(version)}"` },
        }),
        new Promise<"waited">((resolve) => {
          setTimeout(() => {
            resolve("waited");
          }, 5_000);
        }),
      ]);
    });
    expect(saved === "waited" ? saved : saved.statusCode).toBe(200);
    // A publication takes the geography's lock and then the account's, as the save does.
    await seller(zone, [[hisense, "new"]]);
    const both = await Promise.all([
      create(awa),
      call(kit, "PUT", "/v1/me/zones", awa.access, {
        payload: { locality_id: city.id, zone_ids: [zone] },
        headers: { "if-match": `"${String(version + 1)}"` },
      }),
    ]);
    expect(both.map((answer) => answer.statusCode)).toEqual([201, 200]);
  });
});

describe("renewIntent and closeIntent (spec §4; T1, T26, T54)", () => {
  it("renews an expired request for seven days from the server's clock, telling only a branch admitted since (T46)", async () => {
    const zone = await area();
    const first = await seller(zone, [[hisense, "new"]]);
    let awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    kit.clock.advance(8 * DAY_MS);
    awa = await again(awa);
    admin = await operator(kit, "admin");
    const second = await seller(zone, [[hisense, "new"]]);
    const answer = await renew(awa, id, 1);
    expect(answer.statusCode).toBe(201);
    const intent = answer.json<Json>();
    expect(intent).toMatchObject({ state: "active", revision: 1, version: 2, eligible_branches: 2 });
    expect(micros(intent["expires_at"]) - micros(intent["server_time"])).toBe(WEEK_US);
    expect(await told(id)).toEqual(
      [first.branchId, second.branchId].sort().map((branch) => ({ routing: 1, branch_id: branch, revision: 1 })),
    );
    expect((await events(id)).find((event) => event.event_type === "intent.renewed")?.payload).toEqual({
      intent_id: id,
      revision: 1,
      routing: 1,
    });
    const dispatched = async () =>
      (await events(id)).filter((event) => event.event_type === "intent.dispatched").map((event) => event.payload);
    expect(await dispatched()).toEqual([
      { intent_id: id, branch_id: first.branchId, routing: 1, revision: 1 },
      { intent_id: id, branch_id: second.branchId, routing: 1, revision: 1 },
    ]);
    // Renewing again, active, tells no shop twice.
    expect((await renew(awa, id, 2)).statusCode).toBe(201);
    expect((await told(id)).length).toBe(2);
    expect((await dispatched()).length).toBe(2);
  });

  it("opens a fulfilled request again as a new revision of the same terms", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    await plantState(id, "fulfilled");
    const answer = await renew(awa, id, 2);
    expect(answer.json<Json>()).toMatchObject({ state: "active", revision: 2, version: 3 });
    expect((await told(id)).map((row) => [row.routing, row.revision])).toEqual([
      [1, 1],
      [2, 2],
    ]);
    const revisions = await kit.sql<{ revision: number; condition: string }[]>`
      SELECT revision, condition FROM app.intent_revision WHERE intent_id = ${id} ORDER BY revision`;
    expect(revisions).toEqual([
      { revision: 1, condition: "new" },
      { revision: 2, condition: "new" },
    ]);
  });

  it("refuses a reserved or closed request, and one no branch is admitted for, changing nothing", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const reserved = (await published(awa))["id"] as string;
    await plantState(reserved, "reserved");
    expect((await renew(awa, reserved, 2)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    const closing = (await published(awa))["id"] as string;
    await close(awa, closing, 1);
    expect((await renew(awa, closing, 2)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    const lonely = (await published(awa))["id"] as string;
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone}`;
    const none = await renew(awa, lonely, 1);
    expect(none.json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    expect((await read(awa, lonely)).json<Json>()).toMatchObject({ version: 1 });
  });

  it("answers a renewal's retry as first, asks the policy before the key, and refuses a stale If-Match", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const ben = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    expect((await renew(ben, id, 1, null)).statusCode).toBe(404);
    expect((await renew(awa, id, 1, null)).json<Json>()).toMatchObject({ param: "Idempotency-Key" });
    expect((await renew(awa, id)).json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "If-Match" });
    expect((await renew(awa, id, 4)).json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 1 });
    const key = randomUUID();
    const first = await renew(awa, id, 1, key);
    kit.clock.advance(1_000);
    const retry = await renew(awa, id, 1, key);
    expect(retry.body).toBe(first.body);
    expect((await told(id)).map((row) => row.routing)).toEqual([1]);
  });

  it("reads the clock for the new expiry once the request is free: a renewal that waited counts from then (T1)", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    const answer = await whileHolding(
      (tx) => tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR UPDATE`,
      () => renew(awa, id, 1),
      () => {
        kit.clock.advance(60_000);
      },
    );
    const intent = answer.json<Json>();
    expect(intent["server_time"]).toBe(instant());
    expect(micros(intent["expires_at"]) - micros(instant())).toBe(WEEK_US);
  });

  it("closes an active, an expired or a fulfilled request once; a second key and a reserved one STATE_CONFLICT", async () => {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    const awa = await shopper([zone]);
    const id = (await published(awa))["id"] as string;
    const key = randomUUID();
    const closed = await close(awa, id, 1, key);
    expect(closed.statusCode).toBe(201);
    expect(closed.json<Json>()).toMatchObject({ state: "closed", version: 2 });
    expect((await close(awa, id, 1, key)).body).toBe(closed.body);
    expect((await close(awa, id, 2)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await events(id)).filter((event) => event.event_type === "intent.closed")).toEqual([
      { event_type: "intent.closed", payload: { intent_id: id } },
    ]);
    const fulfilled = (await published(awa))["id"] as string;
    await plantState(fulfilled, "fulfilled");
    expect((await close(awa, fulfilled, 2)).json<Json>()).toMatchObject({ state: "closed" });
    const reserved = (await published(awa))["id"] as string;
    await plantState(reserved, "reserved");
    expect((await close(awa, reserved, 2)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
  });
});

describe("how many requests one account sends, and keeps open (FQ173; T1, T24, T54)", () => {
  /** Does `act` so many times, one after the other. */
  const times = async (many: number, act: (place: number) => Promise<unknown>): Promise<void> => {
    for (let place = 0; place < many; place += 1) await act(place);
  };
  /** A buyer with one shop to ask in their zone. */
  async function asking(): Promise<Buyer> {
    const zone = await area();
    await seller(zone, [[hisense, "new"]]);
    return shopper([zone]);
  }
  const limited = (answer: LightMyRequestResponse) => {
    expect(answer.statusCode, answer.body).toBe(409);
    expect(answer.json<Json>()).toMatchObject({ code: "INTENT_LIMIT" });
    return answer.json<Json>()["retry_after_seconds"];
  };
  const count = async (who: Buyer) => {
    const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.intent WHERE user_id = ${who.id}`;
    return row?.n;
  };

  it("sends ten in twenty-four hours, closed ones counted, and the next once the first of them is a day old", async () => {
    let awa = await asking();
    const zone = await area();
    // A try that reaches nobody publishes nothing, and counts for nothing.
    const nobody = await shopper([zone]);
    await times(10, async () => {
      expect((await create(nobody)).json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    });
    await seller(zone, [[hisense, "new"]]);
    expect((await create(nobody)).statusCode).toBe(201);

    const first = await published(awa);
    kit.clock.advance(60_000);
    await close(awa, first["id"] as string, 1);
    const key = randomUUID();
    await times(8, async (place) => {
      const one = await published(awa);
      if (place % 2 === 0) await close(awa, one["id"] as string, 1);
    });
    const tenth = await create(awa, publication(), key);
    expect(tenth.statusCode).toBe(201);
    // The eleventh waits for the first to be a day old: a minute has passed since.
    expect(limited(await create(awa))).toBe(86_400 - 60);
    expect(await count(awa)).toBe(10);
    // The tenth's own retry isn't one more.
    expect((await create(awa, publication(), key)).body).toBe(tenth.body);
    kit.clock.advance(DAY_MS - 60_001);
    awa = await again(awa);
    // Five are open, and the first isn't a day old yet.
    expect(limited(await create(awa))).toBe(1);
    kit.clock.advance(1);
    expect((await create(awa)).statusCode).toBe(201);
    // The others were sent a minute after the first.
    expect(limited(await create(awa))).toBe(60);
    admin = await operator(kit, "admin");
  });

  it("keeps ten open, a reserved one among them, never an expired, a closed or a fulfilled one", async () => {
    let awa = await asking();
    const old = (await published(awa))["id"] as string;
    kit.clock.advance(6 * DAY_MS);
    awa = await again(awa);
    const open: string[] = [];
    await times(9, async () => open.push((await published(awa))["id"] as string));
    kit.clock.advance(DAY_MS - 1);
    awa = await again(awa);
    // Ten open: the day's nine and the one of last week, a millisecond before it ends. A day isn't over for the nine.
    expect(limited(await create(awa))).toBeUndefined();
    kit.clock.advance(1);
    // It has expired: room for one, sent now that the nine are a day old.
    const last = (await published(awa))["id"] as string;
    expect(limited(await create(awa))).toBeUndefined();
    await plantState(open[0] ?? "", "reserved");
    expect(limited(await create(awa))).toBeUndefined();
    // Extending one that's open needs no room; the expired one does.
    expect((await renew(awa, last, 1)).statusCode).toBe(201);
    const refused = await renew(awa, old, 1);
    expect(limited(refused)).toBeUndefined();
    expect((await read(awa, old)).json<Json>()).toMatchObject({ state: "expired", version: 1 });
    await plantState(open[1] ?? "", "fulfilled");
    expect((await renew(awa, old, 1)).statusCode).toBe(201);
    // Nor can the fulfilled one open again while ten are.
    expect(limited(await renew(awa, open[1] ?? "", 2))).toBeUndefined();
    await close(awa, open[2] ?? "", 1);
    expect((await renew(awa, open[1] ?? "", 2)).statusCode).toBe(201);
    admin = await operator(kit, "admin");
  });

  it("closes any request whatever their number: an open one, an expired one, a fulfilled one", async () => {
    let awa = await asking();
    const old = (await published(awa))["id"] as string;
    const done = (await published(awa))["id"] as string;
    kit.clock.advance(7 * DAY_MS);
    awa = await again(awa);
    await plantState(done, "fulfilled");
    let one = "";
    await times(10, async () => (one = (await published(awa))["id"] as string));
    for (const [id, version] of [
      [old, 1],
      [done, 2],
      [one, 1],
    ] as const)
      expect((await close(awa, id, version)).json<Json>()).toMatchObject({ state: "closed" });
    admin = await operator(kit, "admin");
  });

  it("an edit sends nothing new: no room asked, and a shop told once stays told once (T26, T46)", async () => {
    const zone = await area();
    const at = await seller(zone, [
      [hisense, "new"],
      [hisense, "used"],
    ]);
    const awa = await shopper([zone]);
    let one = "";
    await times(10, async () => (one = (await published(awa))["id"] as string));
    expect((await edit(awa, one, { condition: "used" }, 1)).statusCode).toBe(200);
    expect((await edit(awa, one, { condition: "either" }, 2)).statusCode).toBe(200);
    expect((await told(one)).map((row) => row.branch_id)).toEqual([at.branchId]);
  });

  it("gives the last open place to one of two at once, a publication or a request opened again (T24)", async () => {
    let awa = await asking();
    const old = (await published(awa))["id"] as string;
    const older = (await published(awa))["id"] as string;
    kit.clock.advance(7 * DAY_MS);
    awa = await again(awa);
    admin = await operator(kit, "admin");
    await times(9, () => published(awa));
    // Nine are open: one place, for a publication or for the one opened again.
    const last = await Promise.all([create(awa), renew(awa, old, 1)]);
    expect(last.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    // Each waits for the account, so the second counts what the first wrote.
    const held = (tx: TransactionSql) => tx`SELECT 1 FROM app.app_user WHERE id = ${awa.id} FOR NO KEY UPDATE`;
    for (const again of [() => create(awa), () => renew(awa, older, 1)]) {
      limited(await whileHolding(held, again, () => undefined));
    }
  });

  it("gives the day's last place to one of two sent at once, and counts nobody else's (T24)", async () => {
    const awa = await asking();
    await times(9, () => published(awa));
    const answers = await Promise.all([create(awa), create(awa)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(await count(awa)).toBe(10);
    const zone = (
      await kit.sql<{ zone_id: string }[]>`
      SELECT z.zone_id FROM app.intent_zone z JOIN app.intent i ON i.id = z.intent_id WHERE i.user_id = ${awa.id}`
    )[0]?.zone_id as string;
    expect((await create(await shopper([zone]))).statusCode).toBe(201);
  });
});

describe("Studio's previews count the open requests (S01, S02, S14; T8)", () => {
  it("counts the open requests reaching a zone, a locality or a branch, and those naming an entry; never a closed or expired one", async () => {
    const town = await places.locality(true);
    const zone = (await places.zone(town.id, true, `Tampouy ${tag}`)).id;
    await switched("requests", "locality", town.id, true);
    const tv = await catalog.variant(idOf(family), `Écranor 50 ${word("v")} ${tag}`, {
      attributes: [size(50), wifi(true)],
      conditions: ["new"],
    });
    const at = await seller(zone, [[tv, "new"]]);
    let awa: Buyer = await buyer(kit);
    await places.choose(awa.id, town.id, [zone]);
    const naming = publication({ product: { entry_id: idOf(tv), version: 1 }, requirements: [] });
    await published(awa, naming); // expires below, by the server's clock (T1)
    kit.clock.advance(7 * DAY_MS);
    awa = await again(awa);
    admin = await operator(kit, "admin");
    await published(awa, naming);
    const closing = (await published(awa, naming))["id"] as string;
    expect((await close(awa, closing, 1)).statusCode).toBe(201);
    const preview = async (url: string, payload: Json, field: "impact" | "affected") => {
      const answer = await call(kit, "POST", url, admin.access, { payload });
      expect(answer.statusCode, answer.body).toBe(200);
      return (answer.json<Json>()[field] as Json)["open_requests"];
    };
    const geography = (payload: Json) => preview("/v1/studio/geography-previews", payload, "impact");
    const switches = (payload: Json) => preview("/v1/studio/feature-switch-previews", payload, "impact");
    expect(await geography({ action: "archive_zone", target_id: zone })).toBe(1);
    expect(await geography({ action: "deactivate_locality", target_id: town.id })).toBe(1);
    expect(await switches({ key: "requests", scope: "locality", scope_id: town.id, enabled: false })).toBe(1);
    expect(await switches({ key: "requests", scope: "branch", scope_id: at.branchId, enabled: false })).toBe(1);
    // No other feature touches a request.
    expect(await switches({ key: "daily_prices", scope: "locality", scope_id: town.id, enabled: true })).toBe(0);
    expect(await preview("/v1/studio/catalog-archive-previews", { entry_id: idOf(tv) }, "affected")).toBe(1);

    // Shown, not compared: a request published after a geography or switch preview leaves it fresh to apply.
    const made = async (url: string, payload: Json) => {
      const answer = await call(kit, "POST", url, admin.access, { payload });
      return answer.json<Json>()["preview_id"] as string;
    };
    const archiving = await made("/v1/studio/geography-previews", { action: "archive_zone", target_id: zone });
    const off = await made("/v1/studio/feature-switch-previews", {
      key: "requests",
      scope: "branch",
      scope_id: at.branchId,
      enabled: false,
    });
    await published(awa, naming);
    const apply = (url: string, previewId: string) =>
      call(kit, "POST", url, admin.access, {
        payload: { preview_id: previewId, reason: "Pilote" },
        headers: { "idempotency-key": randomUUID() },
      });
    const switchedOff = await apply("/v1/studio/feature-switch-changes", off);
    expect(switchedOff.statusCode, switchedOff.body).toBe(201);
    const archived = await apply("/v1/studio/geography-changes", archiving);
    expect(archived.statusCode, archived.body).toBe(201);
  });
});

describe("the buyer's own uploads (createMyUpload, getMyUpload; T7, T14, T54)", () => {
  const ask = (who: { access: string } | undefined, payload: Json, key: string | null = randomUUID()) =>
    call(kit, "POST", "/v1/me/uploads", who?.access, {
      payload,
      headers: key === null ? {} : { "idempotency-key": key },
    });
  const body = { purpose: "request_photo", content_type: "image/jpeg", byte_size: 120_000 };

  it("signs a URL for an upload of the buyer's own, naming no merchant, and signs again on a retry", async () => {
    const awa = await buyer(kit);
    const key = randomUUID();
    const answer = await ask(awa, body, key);
    expect(answer.statusCode).toBe(201);
    const ticket = answer.json<Json>();
    expect(Object.keys(ticket).sort()).toEqual(["expires_at", "headers", "server_time", "upload_id", "upload_url"]);
    const [row] = await kit.sql<{ merchant_id: string | null; uploader_id: string; purpose: string; status: string }[]>`
      SELECT merchant_id, uploader_id, purpose, status FROM app.upload WHERE id = ${ticket["upload_id"] as string}`;
    expect(row).toEqual({ merchant_id: null, uploader_id: awa.id, purpose: "request_photo", status: "pending" });
    const retry = await ask(awa, body, key);
    expect(retry.json<Json>()["upload_id"]).toBe(ticket["upload_id"]);
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${ticket["upload_id"] as string}`;
    expect((await ask(awa, body, key)).json<Json>()).toMatchObject({ code: "STATE_CONFLICT" });
    expect((await ask(awa, body, null)).json<Json>()).toMatchObject({ param: "Idempotency-Key" });
    expect((await ask(undefined, body, null)).statusCode).toBe(401);
    expect((await ask(awa, { ...body, purpose: "branch_photo" })).statusCode).toBe(422);
  });

  it("answers an upload's state to its uploader alone, never a URL; a shop's, another's or a discarded one is missing", async () => {
    const zone = await area();
    const at = await seller(zone, []);
    const awa = await buyer(kit);
    const ben = await buyer(kit);
    const mine = await photo(awa.id);
    const answer = await call(kit, "GET", `/v1/me/uploads/${mine}`, awa.access);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toMatchObject({ id: mine, purpose: "request_photo", status: "ready" });
    expect(answer.body).not.toContain("https://");
    const missing = comparable(await call(kit, "GET", "/v1/me/uploads/upl_nowhere", awa.access));
    expect(comparable(await call(kit, "GET", `/v1/me/uploads/${mine}`, ben.access))).toBe(
      comparable(await call(kit, "GET", "/v1/me/uploads/upl_nowhere", ben.access)),
    );
    const shops = await plantUpload(kit, at.merchantId, at.owner.id, "branch_photo");
    expect(comparable(await call(kit, "GET", `/v1/me/uploads/${shops}`, at.owner.access))).toBe(
      comparable(await call(kit, "GET", "/v1/me/uploads/upl_nowhere", at.owner.access)),
    );
    await kit.sql`UPDATE app.upload SET status = 'discarded', discarded_at = '2026-12-03T09:00:00Z' WHERE id = ${mine}`;
    expect(comparable(await call(kit, "GET", `/v1/me/uploads/${mine}`, awa.access))).toBe(missing);
  });
});
