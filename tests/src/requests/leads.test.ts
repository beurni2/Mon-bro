// A branch's leads (slice 3's second part, docs/plans/stage-2-leads.md section 4; spec §4, §5, §18, §19;
// ai §7.2; cat §8.1 to §8.3, CAT-01 to CAT-03; T1, T7, T8, T10, T14, T20, T26, T46, T54, T65): listLeads,
// getLead and reportIntent through the policy and then the eligibility predicate on every call; what a
// lead shows and never shows; each term of the predicate failing alone, answered exactly as a missing
// request; the order and its cursor; the photos; and the dispatch to a branch a registration newly admits.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparable, makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { addLater, patchBranch, readyAddress, sendCheck, shop, staff, verify, type Shop } from "../pro/shops.ts";
import { Catalog, size, word } from "../catalog/published.ts";

const kit = makeKit();
const places = new Places(kit);
const ACTIVITIES = ["answer_requests", "confirm_daily_prices", "offer_plans"];
const DAY_MS = 86_400_000;
/** A budget no other number in these tests holds, to find it wherever it leaks (T8). */
const BUDGET = 264_913;
const NOTE = "Pour la boutique du marché: note-sentinelle-K8D";
let tag: string;
let admin: { access: string; id: string };
let catalog: Catalog;
let city: { id: string; name: string };
let screens: string;
let fridges: string;
let family: Json;
let hisense: Json;
let small: Json;
let cooler: Json;

const idOf = (entry: Json) => entry["id"] as string;
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });

interface Person {
  access: string;
  id: string;
  phone: string;
}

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

async function register(at: Shop, rows: readonly (readonly [Json, "new" | "used"])[]): Promise<Json[]> {
  if (rows.length === 0) return [];
  const answer = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
    payload: {
      selections: rows.map(([variant, condition]) => ({ variant_id: idOf(variant), condition })),
      confirmed: true,
    },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201) throw new Error(`leads: registering answered ${answer.body}`);
  return (answer.json<Json>()["results"] as Json[]).map((result) => result["registration"] as Json);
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
    throw new Error(`leads: changing answered ${answer.body}`);
}

/** A verified shop in `zoneId` selling `categories`, with these registrations. */
async function seller(
  zoneId: string,
  rows: readonly (readonly [Json, "new" | "used"])[],
  categories: readonly string[] = [screens],
): Promise<Shop & { registrations: Json[] }> {
  const made = await shop(kit, zoneId, categories, { business_name: `Boutique ${word("b")}` });
  await verify(kit, made.merchantId, "approved", ACTIVITIES);
  return { ...made, registrations: await register(made, rows) };
}

/** Merges `duplicate` into `target` as Studio's admin (S02; ADR-053). */
async function mergeInto(duplicate: Json, target: Json): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
    payload: { source_variant_id: idOf(duplicate), target_variant_id: idOf(target) },
  });
  if (preview.statusCode !== 200) throw new Error(`leads: the merge's preview answered ${preview.body}`);
  const merged = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même téléviseur" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (merged.statusCode !== 201) throw new Error(`leads: the merge answered ${merged.body}`);
}

/** A sales clerk of the shop's branch, who answers requests (spec §18). */
const clerk = (at: Shop) => staff(kit, at.merchantId, at.branchId, "sales_clerk");

async function switched(key: string, scope: string, scopeId: string, enabled: boolean): Promise<void> {
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
    payload: { key, scope, scope_id: scopeId, enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`leads: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Pilote" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`leads: the switch answered ${applied.body}`);
}

/** A buyer's ready request photo, its checked copy stored. */
async function photo(ownerId: string): Promise<string> {
  const id = `upl_${word("p")}${randomUUID().slice(0, 8)}`;
  await kit.sql`
    INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status, ready_byte_size,
                            width, height, url_expires_at, created_at, ready_at, updated_at)
    VALUES (${id}, NULL, ${ownerId}, 'request_photo', 'image/jpeg', 120000, 'ready', 98000, 1200, 900,
            '2026-12-02T10:38:00Z', '2026-12-02T08:40:00Z', '2026-12-02T08:41:00Z', '2026-12-02T08:41:00Z')`;
  kit.storage.objects.set(`monbro-private/checked/${id}`, {
    bytes: new Uint8Array([1, 2, 3]),
    contentType: "image/jpeg",
    cacheControl: "no-store",
  });
  return id;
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
  if (answer.statusCode !== 201) throw new Error(`leads: publishing answered ${answer.body}`);
  return answer.json<Json>();
}

const leads = (who: { access: string } | undefined, branchId: string, query = "") =>
  call(kit, "GET", `/v1/branches/${branchId}/leads${query}`, who?.access);
const lead = (who: { access: string } | undefined, branchId: string, intentId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/leads/${intentId}`, who?.access);
const report = (
  who: { access: string } | undefined,
  branchId: string,
  intentId: string,
  body: Json = { reason: "spam" },
  key: string | null = randomUUID(),
) =>
  call(kit, "POST", `/v1/branches/${branchId}/leads/${intentId}/reports`, who?.access, {
    payload: body,
    headers: key === null ? {} : { "idempotency-key": key },
  });

const ids = (answer: LightMyRequestResponse) => (answer.json<Json>()["items"] as Json[]).map((item) => item["id"]);

/** The request's dispatches to `branchId`, by routing. */
async function told(intentId: string, branchId: string): Promise<{ routing: number; revision: number }[]> {
  return kit.sql<{ routing: number; revision: number }[]>`
    SELECT routing, revision FROM app.intent_dispatch WHERE intent_id = ${intentId} AND branch_id = ${branchId}
    ORDER BY routing`;
}

/**
 * Whether `branchId`'s staff `who` read the request exactly as a missing one (T7): absent from the list,
 * and its detail and a report answered as for an id that names nothing.
 */
async function missingTo(who: Person, branchId: string, intentId: string): Promise<void> {
  expect(ids(await leads(who, branchId))).not.toContain(intentId);
  const nowhere = `int_${word("n")}${randomUUID().slice(0, 8)}`;
  expect(comparable(await lead(who, branchId, intentId))).toBe(comparable(await lead(who, branchId, nowhere)));
  const key = randomUUID();
  expect(comparable(await report(who, branchId, intentId, { reason: "spam" }, key))).toBe(
    comparable(await report(who, branchId, nowhere, { reason: "spam" }, randomUUID())),
  );
}

/**
 * Runs `request` while another transaction holds `lock`: once the request is seen waiting on it, `during`
 * runs in that transaction, which then commits. A request that never waits fails here (as
 * ../catalog/branch-products.test.ts does it).
 */
async function whileHolding(
  lock: (tx: TransactionSql) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
  during: (tx: TransactionSql) => Promise<void>,
): Promise<LightMyRequestResponse> {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
    await lock(tx);
    started.push(request());
    for (let look = 0; ; look += 1) {
      const [row] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
        WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) break;
      if (look === 250) throw new Error("leads: the request never waited on the lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await during(tx);
  });
  const [answer] = started;
  if (answer === undefined) throw new Error("leads: the request didn't start");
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

describe("listLeads and getLead (M05, M06; ai §7.2; T8, T10, T65)", () => {
  it("shows the branch's clerk, manager and owner what the predicate admits: no budget, buyer or other zone", async () => {
    const zone = await area();
    const other = await area();
    const at = await seller(zone.id, [
      [hisense, "new"],
      [small, "new"],
    ]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa, publication({ extra_zone_ids: [other.id] }));
    const id = intent["id"] as string;
    const manager = await staff(kit, at.merchantId, at.branchId, "manager");
    for (const who of [await clerk(at), manager, at.owner]) {
      const page = await leads(who, at.branchId);
      expect(page.statusCode).toBe(200);
      const items = page.json<Json>()["items"] as Json[];
      expect(items.map((item) => item["id"])).toEqual([id]);
      const [item] = items;
      expect(Object.keys(item ?? {}).sort()).toEqual(
        [
          "id",
          "reference",
          "branch",
          "state",
          "quantity",
          "condition",
          "zone",
          "wants_cheaper",
          "expires_at",
          "received_at",
          "title",
          "image",
          "requirements",
          "matches",
        ]
          .filter((key) => key !== "image" || item?.["image"] !== undefined)
          .sort(),
      );
      expect(item).toMatchObject({
        reference: intent["reference"],
        branch: { id: at.branchId, merchant_id: at.merchantId, zone: { id: zone.id, name: zone.name } },
        state: "open",
        quantity: 1,
        condition: "new",
        zone: { id: zone.id, name: zone.name },
        expires_at: intent["expires_at"],
      });
      // Only the registration the request matched (the 32″ fails its requirement), by its own card.
      const matches = item?.["matches"] as Json[];
      expect(
        matches.map((match) => [match["variant"] && (match["variant"] as Json)["id"], match["condition"]]),
      ).toEqual([[idOf(hisense), "new"]]);
      expect(matches[0]).toMatchObject({ registration_id: idOf(at.registrations[0] ?? {}), alternative: false });
      const detail = await lead(who, at.branchId, id);
      expect(detail.statusCode).toBe(200);
      expect(detail.json<Json>()).toMatchObject({
        id,
        revision: 1,
        description: NOTE,
        accepts_alternatives: false,
        warranty: "preferred",
        photos: [],
        offers: [],
        product: { entry_id: idOf(family), version: 1 },
      });
      for (const answer of [page, detail]) {
        expect(answer.body).not.toContain(String(BUDGET));
        expect(answer.body).not.toContain("max_total_xof");
        expect(answer.body).not.toContain(awa.id);
        expect(answer.body).not.toContain(awa.phone.slice(-6));
        expect(answer.body).not.toContain(other.id);
        expect(answer.body).not.toContain(other.name);
        expect(answer.headers["cache-control"]).toContain("no-store");
      }
    }
  });

  it("refuses the branch's other staff, and answers anyone else as for a missing branch (T7, T20)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const id = (await published(awa))["id"] as string;
    for (const role of ["cashier", "finance"] as const) {
      const who = await staff(kit, at.merchantId, at.branchId, role);
      for (const answer of [
        await leads(who, at.branchId),
        await lead(who, at.branchId, id),
        await report(who, at.branchId, id),
      ]) {
        expect(answer.statusCode).toBe(403);
        expect(answer.json<Json>()).toMatchObject({ code: "FORBIDDEN" });
      }
    }
    const nowhere = `brn_${word("n")}${randomUUID().slice(0, 8)}`;
    const rival = await seller(zone.id, [[hisense, "new"]]);
    for (const who of [awa, rival.owner, await clerk(rival)]) {
      expect(comparable(await leads(who, at.branchId))).toBe(comparable(await leads(who, nowhere)));
      expect(comparable(await lead(who, at.branchId, id))).toBe(comparable(await lead(who, nowhere, id)));
      expect(comparable(await report(who, at.branchId, id))).toBe(comparable(await report(who, nowhere, id)));
    }
    for (const answer of [await leads(undefined, at.branchId), await lead(undefined, at.branchId, id)]) {
      expect(answer.statusCode).toBe(401);
    }
  });

  it("answers NOT_FOUND exactly as a missing request when one term fails, and lists it nowhere (CAT-01 to CAT-03)", async () => {
    const zone = await area();
    const far = await area();
    await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const id = (await published(awa))["id"] as string;
    // CAT-01: sells screens, registered none; another category's product alone; the 32″ alone (its
    // required size unmet); the right one used where the request asks new; in a zone it doesn't reach.
    const failing: Shop[] = [
      await seller(zone.id, []),
      await seller(zone.id, [[cooler, "new"]], [fridges]),
      await seller(zone.id, [[small, "new"]]),
      await seller(zone.id, [[hisense, "used"]]),
      await seller(far.id, [[hisense, "new"]]),
    ];
    // CAT-03: registered and paused; marked unavailable.
    const paused = await seller(zone.id, [[hisense, "new"]]);
    await change(paused, [
      { action: "pause", registration_id: idOf(paused.registrations[0] ?? {}), expected_version: 1 },
    ]);
    const unavailable = await seller(zone.id, [[hisense, "new"]]);
    await change(unavailable, [
      {
        action: "set_availability",
        registration_id: idOf(unavailable.registrations[0] ?? {}),
        expected_version: 1,
        availability: "unavailable",
      },
    ]);
    // A merchant not approved; one restricted without requests; requests switched off at the branch.
    const unapproved = await seller(zone.id, [[hisense, "new"]]);
    await verify(kit, unapproved.merchantId, "needs_information");
    const restricted = await seller(zone.id, [[hisense, "new"]]);
    await verify(kit, restricted.merchantId, "restricted", ["confirm_daily_prices"]);
    const off = await seller(zone.id, [[hisense, "new"]]);
    await switched("requests", "branch", off.branchId, false);
    for (const at of [...failing, paused, unavailable, unapproved, restricted, off]) {
      await missingTo(await clerk(at), at.branchId, id);
    }
    const rows = await kit.sql`SELECT 1 FROM app.intent_report WHERE intent_id = ${id}`;
    expect(rows.length).toBe(0);
  });

  it("lists requests that ask the same, and requests that don't, as the predicate admits each one alone (T65)", async () => {
    const [zone, beyond] = [(await area()).id, (await area()).id];
    const unsold = await catalog.variant(idOf(family), `Invendu 50 ${word("v")} ${tag}`, {
      attributes: [size(50)],
      conditions: ["new"],
    });
    // Everything asked is sold by the first, so each request is published; the second has one product, new.
    const all = [hisense, small, cooler].map((one) => [one, "new"] as const);
    const sells = await seller(zone, [...all, [hisense, "used"]], [screens, fridges]);
    const one = await seller(zone, [[hisense, "new"]]);
    const named = (entry: Json, more: Json = {}) =>
      publication({ product: { entry_id: idOf(entry), version: 1 }, requirements: [], ...more });
    const size43 = publication()["requirements"];
    const asked: Json[] = [
      publication(),
      publication({ condition: "used" }),
      publication({ condition: "either" }),
      named(hisense),
      named(hisense, { condition: "used" }),
      named(hisense, { requirements: size43 }),
      named(small),
      named(cooler),
      // To a category's shops: a product nobody in the zones sells new, and one in the buyer's own words (ADR-094).
      named(unsold, { category_id: screens }),
      {
        ...publication({ requirements: [], category_id: fridges, wanted: "Un petit congélateur" }),
        product: undefined,
      },
    ];
    for (const zones of [[zone], [zone, beyond]]) {
      const who = await shopper(zones);
      for (const body of asked) await published(who, body);
    }
    const byOne = async (branchId: string) =>
      (
        await kit.sql<{ id: string }[]>`
          SELECT i.id FROM app.intent i
          JOIN app.intent_revision r ON r.intent_id = i.id AND r.revision = i.revision
          WHERE EXISTS (SELECT FROM app.intent_zone z WHERE z.intent_id = i.id AND z.zone_id = ${zone})
            AND app.eligible(${branchId}, r.entry_id, r.requirements, r.condition,
                             ARRAY(SELECT z.zone_id::text FROM app.intent_zone z WHERE z.intent_id = i.id), true,
                             'requests', r.category_id)`
      )
        .map((row) => row.id)
        .sort();
    for (const [at, count] of [
      [sells, 20],
      [one, 10],
    ] as const) {
      const listed = ids(await leads(at.owner, at.branchId, "?limit=50")).sort();
      expect(listed).toEqual(await byOne(at.branchId));
      expect(listed).toHaveLength(count);
    }
  });

  it("drops a request once it closes, expires, is reserved or removed, and once the branch loses it (T1, T65)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const closing = await published(awa);
    const reserving = await published(awa);
    const expiring = await published(awa);
    const removing = await published(awa);
    let who = await clerk(at);
    expect(new Set(ids(await leads(who, at.branchId)))).toEqual(
      new Set([closing["id"], reserving["id"], expiring["id"], removing["id"]]),
    );
    const closed = await call(kit, "POST", `/v1/intents/${closing["id"] as string}/closure`, awa.access, {
      payload: {},
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    });
    expect(closed.statusCode).toBe(201);
    // Reserved (slice 5, a hold past the test) and removed by Studio (slice 8, FQ74) as those slices write them.
    await kit.sql`UPDATE app.intent SET state = 'reserved', reserved_until = '2099-01-01T00:00:00Z', version = version + 1
                  WHERE id = ${reserving["id"] as string}`;
    await kit.sql`UPDATE app.intent SET state = 'removed', version = version + 1 WHERE id = ${removing["id"] as string}`;
    await missingTo(who, at.branchId, closing["id"] as string);
    await missingTo(who, at.branchId, reserving["id"] as string);
    await missingTo(who, at.branchId, removing["id"] as string);
    // The registration paused, then resumed: gone, then back (the predicate decides at each read).
    const registration = idOf(at.registrations[0] ?? {});
    await change(at, [{ action: "pause", registration_id: registration, expected_version: 1 }]);
    await missingTo(who, at.branchId, expiring["id"] as string);
    await change(at, [{ action: "resume", registration_id: registration, expected_version: 2 }]);
    expect((await lead(who, at.branchId, expiring["id"] as string)).statusCode).toBe(200);
    // Expired at its expiry's microsecond by the server's clock (T1).
    kit.clock.advance(7 * DAY_MS - 1);
    who = await again(who);
    expect((await lead(who, at.branchId, expiring["id"] as string)).statusCode).toBe(200);
    kit.clock.advance(1);
    await missingTo(who, at.branchId, expiring["id"] as string);
    admin = await operator(kit, "admin");
  });

  it("reads a request a command held only once it commits, at the clock after the lock: reserved or expired meanwhile, gone (T1, T7, T65)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const reserving = (await published(awa))["id"] as string;
    const expiring = (await published(awa))["id"] as string;
    const held = (id: string) => (tx: TransactionSql) =>
      tx`SELECT 1 FROM app.intent WHERE id = ${id} FOR NO KEY UPDATE`;
    const nowhere = `int_${word("n")}${randomUUID().slice(0, 8)}`;
    let who = await clerk(at);
    // Reserved (slice 5) while getLead waits on the request's lock: the predicate, asked again after it,
    // refuses, exactly as for a missing request.
    const reserved = await whileHolding(
      held(reserving),
      () => lead(who, at.branchId, reserving),
      async (tx) => {
        await tx`UPDATE app.intent SET state = 'reserved', reserved_until = '2099-01-01T00:00:00Z', version = version + 1
                 WHERE id = ${reserving}`;
      },
    );
    expect(comparable(reserved)).toBe(comparable(await lead(who, at.branchId, nowhere)));
    // Its expiry passes while getLead waits: the clock read after the lock decides (T1).
    kit.clock.advance(7 * DAY_MS - 1);
    who = await again(who);
    expect((await lead(who, at.branchId, expiring)).statusCode).toBe(200);
    const expired = await whileHolding(
      held(expiring),
      () => lead(who, at.branchId, expiring),
      async () => {
        kit.clock.advance(1);
        await Promise.resolve();
      },
    );
    expect(comparable(expired)).toBe(comparable(await lead(who, at.branchId, nowhere)));
    admin = await operator(kit, "admin");
  });

  it("leaves out of a page a request reserved after the predicate admitted it, before its rows were read (T65)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const kept = (await published(awa))["id"] as string;
    const reserving = (await published(awa))["id"] as string;
    const who = await clerk(at);
    // The list reads the categories after the predicate: held there, the request is reserved and committed.
    const page = await whileHolding(
      (tx) => tx`LOCK TABLE app.category IN ACCESS EXCLUSIVE MODE`,
      () => leads(who, at.branchId),
      async () => {
        await kit.sql`UPDATE app.intent SET state = 'reserved', reserved_until = '2099-01-01T00:00:00Z',
                             version = version + 1 WHERE id = ${reserving}`;
      },
    );
    expect(page.statusCode).toBe(200);
    expect(ids(page)).toEqual([kept]);
  });

  it("reads a budget edit as no change, and a material edit as a new revision (T8, T26)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = intent["id"] as string;
    const who = await clerk(at);
    const before = (await lead(who, at.branchId, id)).json<Json>();
    const budget = await call(kit, "PATCH", `/v1/intents/${id}`, awa.access, {
      payload: { max_total_xof: BUDGET + 1 },
      headers: { "if-match": '"1"' },
    });
    expect(budget.statusCode).toBe(200);
    const after = (await lead(who, at.branchId, id)).json<Json>();
    expect({ ...after, server_time: null }).toEqual({ ...before, server_time: null });
    const quantity = await call(kit, "PATCH", `/v1/intents/${id}`, awa.access, {
      payload: { quantity: 2 },
      headers: { "if-match": '"2"' },
    });
    expect(quantity.statusCode).toBe(200);
    expect((await lead(who, at.branchId, id)).json<Json>()).toMatchObject({ revision: 2, quantity: 2 });
  });

  it("orders by when the branch received each, newest first, and pages after the last one shown (T7, T65)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const first = await published(awa);
    kit.clock.advance(1_000);
    const second = await published(awa);
    kit.clock.advance(1_000);
    const third = await published(awa);
    const who = await clerk(at);
    const all = (await leads(who, at.branchId)).json<Json>();
    expect((all["items"] as Json[]).map((item) => item["id"])).toEqual([third["id"], second["id"], first["id"]]);
    // Received when each was told to the branch: its publication.
    expect((all["items"] as Json[]).map((item) => item["received_at"])).toEqual(
      [third, second, first].map((intent) => intent["created_at"]),
    );
    expect(all["next_cursor"]).toBeUndefined();
    const page = (await leads(who, at.branchId, "?limit=1")).json<Json>();
    expect((page["items"] as Json[]).map((item) => item["id"])).toEqual([third["id"]]);
    // The one shown last leaves meanwhile: the next page starts after its place, skipping nothing.
    const closed = await call(kit, "POST", `/v1/intents/${third["id"] as string}/closure`, awa.access, {
      payload: {},
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    });
    expect(closed.statusCode).toBe(201);
    const next = (await leads(who, at.branchId, `?limit=1&cursor=${page["next_cursor"] as string}`)).json<Json>();
    expect((next["items"] as Json[]).map((item) => item["id"])).toEqual([second["id"]]);
    const last = (await leads(who, at.branchId, `?limit=1&cursor=${next["next_cursor"] as string}`)).json<Json>();
    expect((last["items"] as Json[]).map((item) => item["id"])).toEqual([first["id"]]);
    expect(last["next_cursor"]).toBeUndefined();
    // A cursor naming nothing, or a request this branch was never told, starts again from the top, alike
    // (T7); one no id could be is refused.
    const far = await area();
    await seller(far.id, [[hisense, "new"]]);
    const elsewhere = await shopper([far.id]);
    const untold = (await published(elsewhere))["id"] as string;
    const unknown = await leads(who, at.branchId, `?limit=1&cursor=int_${word("n")}`);
    expect(unknown.json<Json>()).toEqual((await leads(who, at.branchId, "?limit=1")).json<Json>());
    expect(ids(unknown)).toEqual([second["id"]]);
    expect(comparable(await leads(who, at.branchId, `?limit=1&cursor=${untold}`))).toBe(comparable(unknown));
    expect((await leads(who, at.branchId, "?cursor=a%20b")).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "cursor",
    });
    // Filters: another category's, nothing; open, all; paused and ended, none before slices 4 and 5.
    expect(ids(await leads(who, at.branchId, `?category_id=${fridges}`))).toEqual([]);
    expect(ids(await leads(who, at.branchId, `?category_id=${screens}`))).toEqual([second["id"], first["id"]]);
    expect(ids(await leads(who, at.branchId, "?state=open"))).toEqual([second["id"], first["id"]]);
    expect(ids(await leads(who, at.branchId, "?state=paused"))).toEqual([]);
    expect(ids(await leads(who, at.branchId, "?state=ended"))).toEqual([]);
  });

  it("starts again from the top once a lead the branch was never told of has left: repeats, never skips (T7)", async () => {
    const zone = await area();
    await seller(zone.id, [[hisense, "new"]]);
    // Admitted by a feature switch, so told of nothing (Stage 5's sweep will).
    const dark = await seller(zone.id, []);
    await switched("requests", "branch", dark.branchId, false);
    await register(dark, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const first = (await published(awa))["id"] as string;
    kit.clock.advance(1_000);
    const second = (await published(awa))["id"] as string;
    await switched("requests", "branch", dark.branchId, true);
    expect([...(await told(first, dark.branchId)), ...(await told(second, dark.branchId))]).toEqual([]);
    const who = await clerk(dark);
    const page = (await leads(who, dark.branchId, "?limit=1")).json<Json>();
    expect((page["items"] as Json[]).map((item) => item["id"])).toEqual([second]);
    const closed = await call(kit, "POST", `/v1/intents/${second}/closure`, awa.access, {
      payload: {},
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    });
    expect(closed.statusCode).toBe(201);
    const next = (await leads(who, dark.branchId, `?limit=1&cursor=${page["next_cursor"] as string}`)).json<Json>();
    expect((next["items"] as Json[]).map((item) => item["id"])).toEqual([first]);
    expect(next["next_cursor"]).toBeUndefined();
    admin = await operator(kit, "admin");
  });

  it("filters by a category with its subcategories, as a product's own category or an ancestor (M05)", async () => {
    const zone = await area();
    const sets = await catalog.category(`Téléviseurs ${tag}`, screens);
    const big = await catalog.family(sets, `Grand écran ${word("t")} ${tag}`, { attributes: [] });
    const set = await catalog.variant(idOf(big), `Écranor 55 ${word("v")} ${tag}`, {
      attributes: [size(55)],
      conditions: ["new"],
    });
    // A third level: a request's category two below the one filtered on.
    const curved = await catalog.category(`Incurvés ${tag}`, sets);
    const arc = await catalog.family(curved, `Écran incurvé ${word("t")} ${tag}`, { attributes: [] });
    const bent = await catalog.variant(idOf(arc), `Arcéo 65 ${word("v")} ${tag}`, {
      attributes: [size(65)],
      conditions: ["new"],
    });
    const at = await seller(
      zone.id,
      [
        [hisense, "new"],
        [set, "new"],
        [bent, "new"],
        [cooler, "new"],
      ],
      [screens, sets, curved, fridges],
    );
    const awa = await shopper([zone.id]);
    const tv = (await published(awa))["id"] as string;
    const nested = (await published(awa, publication({ product: { entry_id: idOf(big), version: 1 } })))[
      "id"
    ] as string;
    const cold = (
      await published(awa, publication({ product: { entry_id: idOf(cooler), version: 1 }, requirements: [] }))
    )["id"] as string;
    const deep = (await published(awa, publication({ product: { entry_id: idOf(arc), version: 1 } })))["id"] as string;
    const who = await clerk(at);
    expect(new Set(ids(await leads(who, at.branchId)))).toEqual(new Set([tv, nested, cold, deep]));
    expect(new Set(ids(await leads(who, at.branchId, `?category_id=${screens}`)))).toEqual(new Set([tv, nested, deep]));
    expect(new Set(ids(await leads(who, at.branchId, `?category_id=${sets}`)))).toEqual(new Set([nested, deep]));
    expect(ids(await leads(who, at.branchId, `?category_id=${curved}`))).toEqual([deep]);
    expect(ids(await leads(who, at.branchId, `?category_id=${fridges}`))).toEqual([cold]);
  });

  it("signs the request's photos for an hour less a margin, after the predicate, and shows none detached (T14)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const upload = await photo(awa.id);
    const id = (await published(awa, publication({ photo_upload_ids: [upload] })))["id"] as string;
    const who = await clerk(at);
    const detail = (await lead(who, at.branchId, id)).json<Json>();
    const [shown] = detail["photos"] as Json[];
    expect(shown?.["id"]).toBe(upload);
    expect(shown?.["url"]).toContain(`checked/${upload}`);
    const now = BigInt(Date.parse(detail["server_time"] as string));
    expect(BigInt(Date.parse(shown?.["url_expires_at"] as string)) - now).toBe(3_570_000n);
    // The list signs and shows no photo; a branch the predicate refuses gets no signature either (T7).
    const signing = (from: number) =>
      kit.storage.calls.slice(from).filter((one) => one.paths.some((path) => path.includes(upload)));
    let from = kit.storage.calls.length;
    expect((await leads(who, at.branchId)).body).not.toContain(upload);
    expect(signing(from)).toEqual([]);
    const refused = await seller(zone.id, [[hisense, "used"]]);
    from = kit.storage.calls.length;
    await missingTo(await clerk(refused), refused.branchId, id);
    expect(signing(from)).toEqual([]);
    const removed = await call(kit, "PATCH", `/v1/intents/${id}`, awa.access, {
      payload: { photo_upload_ids: [] },
      headers: { "if-match": '"1"' },
    });
    expect(removed.statusCode).toBe(200);
    const after = await lead(who, at.branchId, id);
    expect(after.json<Json>()["photos"]).toEqual([]);
    expect(after.body).not.toContain(upload);
  });
});

describe("dispatch to a branch a registration newly admits (T46; ADR-045)", () => {
  it("tells an address added since its shop's file only once Studio has approved it, which sees and answers nothing before (FQ146)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const later = { ...at, branchId: await addLater(kit, at, zone.id, "Annexe") };
    // Its owner prepares it meanwhile: its products, its hours, its photo.
    const [registration] = await register(later, [[hisense, "new"]]);
    await readyAddress(kit, at, later.branchId);
    const intent = await published(await shopper([zone.id]));
    const id = intent["id"] as string;
    expect(await told(id, at.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    expect(await told(id, later.branchId)).toEqual([]);
    const who = await clerk(later);
    const seen = async () =>
      (await leads(who, later.branchId)).json<{ items: Json[] }>().items.map((lead) => lead["id"]);
    // Nor may it read the request by its id, report it, ask its buyer something or offer: each as if it weren't there.
    const answers = async (about: string) => {
      const asking = { branch_id: later.branchId };
      const offer = {
        ...asking,
        registration_id: idOf(registration as Json),
        intent_revision: 1,
        quantity: 1,
        unit_price_xof: 150_000,
        fees: [],
        valid_until: intent["expires_at"],
        warranty_months: 12,
      };
      const sent = await Promise.all(
        [
          ["threads", asking],
          ["offers", offer],
        ].map(([path, payload]) =>
          call(kit, "POST", `/v1/intents/${about}/${path as string}`, who.access, {
            payload: payload as Json,
            headers: { "idempotency-key": randomUUID() },
          }),
        ),
      );
      return sent.map((answer) => [answer.statusCode, answer.json<Json>()["code"]]);
    };
    const nothing = async () => {
      await missingTo(who, later.branchId, id);
      expect(await answers(id)).toEqual([
        [404, "NOT_FOUND"],
        [404, "NOT_FOUND"],
      ]);
    };
    await nothing();
    expect((await sendCheck(kit, at.owner.access, later.branchId)).statusCode).toBe(201);
    await nothing();
    const approved = await call(kit, "POST", `/v1/studio/branch-checks/${later.branchId}/decisions`, admin.access, {
      payload: { decision: "approve" },
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    });
    expect(approved.statusCode, approved.body).toBe(201);
    expect(await told(id, later.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    expect(await seen()).toEqual([id]);
    // It may ask its buyer something now, and offer: refused only for the units it hasn't counted yet.
    expect(await answers(id)).toEqual([
      [201, undefined],
      [409, "STOCK_CONFLICT"],
    ]);
  });

  it("settles Studio's approval and the owner's own edit one after the other, with a request open there (T24)", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const later = { ...at, branchId: await addLater(kit, at, zone.id, "Annexe") };
    await register(later, [[hisense, "new"]]);
    await readyAddress(kit, at, later.branchId);
    const intent = await published(await shopper([zone.id]));
    expect((await sendCheck(kit, at.owner.access, later.branchId)).statusCode).toBe(201);
    // Both wait for the check, held here; the approval first, which then tells the address of the request.
    const waiting = async (n: number) => {
      for (let look = 0; look < 250; look += 1) {
        const [row] = await kit.sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_catalog.pg_stat_activity
          WHERE datname = pg_catalog.current_database() AND pg_catalog.cardinality(pg_catalog.pg_blocking_pids(pid)) > 0`;
        if ((row?.n ?? 0) >= n) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error("leads: a request never waited for the check");
    };
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.branch_check WHERE branch_id = ${later.branchId} FOR UPDATE`;
      started.push(
        call(kit, "POST", `/v1/studio/branch-checks/${later.branchId}/decisions`, admin.access, {
          payload: { decision: "approve" },
          headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
        }),
      );
      await waiting(1);
      started.push(patchBranch(kit, at.owner.access, later.branchId, { landmark: "Face au marché" }));
      await waiting(2);
    });
    expect((await Promise.all(started)).map((answer) => answer.statusCode)).toEqual([201, 200]);
    expect(await told(intent["id"] as string, later.branchId)).toEqual([{ routing: 1, revision: 1 }]);
  });

  it("tells it once per routing, ids only, when it registers, resumes, is available again or is approved", async () => {
    const zone = await area();
    await seller(zone.id, [[hisense, "new"]]);
    // Paused before the request is published: not told then.
    const waiting = await seller(zone.id, [[hisense, "new"]]);
    const waitingRow = idOf(waiting.registrations[0] ?? {});
    await change(waiting, [{ action: "pause", registration_id: waitingRow, expected_version: 1 }]);
    const awa = await shopper([zone.id]);
    const intent = await published(awa);
    const id = intent["id"] as string;
    expect(await told(id, waiting.branchId)).toEqual([]);
    kit.clock.advance(60_000);
    const late = await seller(zone.id, [[hisense, "new"]]);
    expect(await told(id, late.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    const events = await kit.sql<{ payload: Json }[]>`
      SELECT payload FROM app.outbox_event
      WHERE aggregate_id = ${id} AND event_type = 'intent.dispatched' AND payload->>'branch_id' = ${late.branchId}`;
    expect(events.map((event) => Object.keys(event.payload).sort())).toEqual([
      ["branch_id", "intent_id", "revision", "routing"],
    ]);
    const who = await clerk(late);
    const received = ((await leads(who, late.branchId)).json<Json>()["items"] as Json[])[0]?.["received_at"];
    expect(received).not.toBe(intent["created_at"]);
    // Paused and resumed: still once in this routing.
    const registration = idOf(late.registrations[0] ?? {});
    await change(late, [{ action: "pause", registration_id: registration, expected_version: 1 }]);
    await change(late, [{ action: "resume", registration_id: registration, expected_version: 2 }]);
    expect(await told(id, late.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    // Resumed after the request: told then.
    await change(waiting, [{ action: "resume", registration_id: waitingRow, expected_version: 2 }]);
    expect(await told(id, waiting.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    // Registered as unavailable: told only once it's available again (cat §8.1).
    const out = await seller(zone.id, []);
    const registered = await call(kit, "POST", `/v1/branches/${out.branchId}/products`, out.owner.access, {
      payload: {
        selections: [{ variant_id: idOf(hisense), condition: "new", availability: "unavailable" }],
        confirmed: true,
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(registered.statusCode).toBe(201);
    expect(await told(id, out.branchId)).toEqual([]);
    const outRow = idOf((registered.json<Json>()["results"] as Json[])[0]?.["registration"] as Json);
    await change(out, [
      { action: "set_availability", registration_id: outRow, expected_version: 1, availability: "available" },
    ]);
    expect(await told(id, out.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    // A merchant Studio approves (S03): each of its branches told in the decision's transaction.
    const pending = await shop(kit, zone.id, [screens], { business_name: `Boutique ${word("b")}` });
    await kit.sql`
      UPDATE app.verification SET status = 'submitted', submitted_at = created_at WHERE merchant_id = ${pending.merchantId}`;
    await register(pending, [[hisense, "new"]]);
    expect(await told(id, pending.branchId)).toEqual([]);
    const [dossier] = await kit.sql<{ id: string; version: number }[]>`
      SELECT id, version FROM app.verification WHERE merchant_id = ${pending.merchantId}`;
    const decided = await call(kit, "POST", `/v1/studio/verifications/${dossier?.id ?? ""}/decisions`, admin.access, {
      payload: { decision: "approve", permitted_activities: ACTIVITIES },
      headers: { "if-match": `"${String(dossier?.version)}"`, "idempotency-key": randomUUID() },
    });
    expect(decided.statusCode).toBe(201);
    expect(await told(id, pending.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    // A branch admitted by a feature switch, which tells nobody before Stage 5's sweep: no dispatch, and
    // it reads the request as received at its revision's time.
    const dark = await seller(zone.id, []);
    await switched("requests", "branch", dark.branchId, false);
    await register(dark, [[hisense, "new"]]);
    expect(await told(id, dark.branchId)).toEqual([]);
    await switched("requests", "branch", dark.branchId, true);
    expect(await told(id, dark.branchId)).toEqual([]);
    const items = (await leads(await clerk(dark), dark.branchId)).json<Json>()["items"] as Json[];
    expect(items.map((item) => [item["id"], item["received_at"]])).toEqual([[id, intent["created_at"]]]);
    admin = await operator(kit, "admin");
  });

  it("tells a branch a variant's new published version admits, in the publication's transaction (T64, T65)", async () => {
    const zone = await area();
    const plain = await catalog.variant(idOf(family), `Plato 43 ${word("v")} ${tag}`, {
      attributes: [size(43)],
      conditions: ["new"],
    });
    const at = await seller(zone.id, [[plain, "new"]]);
    await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const connected = publication({
      requirements: [
        { type: "number", key: "ecran_pouces", value: 43, importance: "required", source: "explicit" },
        { type: "boolean", key: "wifi", value: true, importance: "required", source: "explicit" },
      ],
    });
    const id = (await published(awa, connected))["id"] as string;
    expect(await told(id, at.branchId)).toEqual([]);
    await missingTo(await clerk(at), at.branchId, id);
    // Studio states the variant's Wi-Fi in its next version: the branch is told at that publication.
    await catalog.publish(await catalog.save(plain, { attributes: [size(43), wifi(true)] }));
    expect(await told(id, at.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    expect(ids(await leads(await clerk(at), at.branchId))).toEqual([id]);
  });

  it("tells a branch Studio's decision registers through its consent, and one a merge moves onto the requested variant (cat §6.2; ADR-053)", async () => {
    const zone = await area();
    const facts = { attributes: [size(43), wifi(true)], conditions: ["new"] };
    const target = await catalog.variant(idOf(family), `Vistéo 43 ${word("v")} ${tag}`, facts);
    const duplicate = await catalog.variant(idOf(family), `Vistéo 43 bis ${word("v")} ${tag}`, facts);
    const holder = await seller(zone.id, [[target, "new"]]);
    const awa = await shopper([zone.id]);
    const exact = publication({ product: { entry_id: idOf(target), version: 1 }, requirements: [] });
    const id = (await published(awa, exact))["id"] as string;
    // Proposed with consent and matched as described: registered by Studio's command, and told there.
    const proposer = await seller(zone.id, []);
    const proposed = await call(kit, "POST", "/v1/catalog/proposals", proposer.owner.access, {
      payload: {
        branch_id: proposer.branchId,
        proposed: {
          category_id: screens,
          product_name: `Smart TV ${word("p")}`,
          brand: "Vistéo",
          pack: { count: 1 },
          specs: [],
          attributes: [size(43), wifi(true)],
        },
        condition: "new",
        register_if_approved: true,
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(proposed.statusCode).toBe(201);
    expect(await told(id, proposer.branchId)).toEqual([]);
    const decided = await call(
      kit,
      "POST",
      `/v1/studio/catalog-proposals/${proposed.json<Json>()["id"] as string}/reviews`,
      admin.access,
      {
        payload: { outcome: "match", entry_id: idOf(target), as_described: true },
        headers: { "idempotency-key": randomUUID(), "if-match": '"1"' },
      },
    );
    expect(decided.json<Json>()["registration"]).toMatchObject({ outcome: "registered" });
    expect(await told(id, proposer.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    // Registered on a duplicate the request doesn't name: told once the merge moves it onto the target.
    const twin = await seller(zone.id, [[duplicate, "new"]]);
    expect(await told(id, twin.branchId)).toEqual([]);
    await missingTo(await clerk(twin), twin.branchId, id);
    // A request naming the duplicate: told to the twin alone, until the merge makes it read as the target,
    // whose holders are told then though the merge wrote none of their registrations.
    const named = (
      await published(awa, publication({ product: { entry_id: idOf(duplicate), version: 1 }, requirements: [] }))
    )["id"] as string;
    expect(await told(named, twin.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    expect(await told(named, holder.branchId)).toEqual([]);
    await missingTo(await clerk(holder), holder.branchId, named);
    await mergeInto(duplicate, target);
    expect(await told(id, twin.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    expect(new Set(ids(await leads(await clerk(twin), twin.branchId)))).toEqual(new Set([id, named]));
    for (const branchId of [holder.branchId, proposer.branchId]) {
      expect(await told(named, branchId)).toEqual([{ routing: 1, revision: 1 }]);
    }
    expect(new Set(ids(await leads(await clerk(holder), holder.branchId)))).toEqual(new Set([id, named]));
  });

  it("follows a chain of merges: a request naming a variant merged earlier reaches the last target's holders (ADR-053)", async () => {
    const zone = await area();
    const facts = { attributes: [size(43), wifi(true)], conditions: ["new"] };
    const oldest = await catalog.variant(idOf(family), `Lumio 43 ${word("v")} ${tag}`, facts);
    const middle = await catalog.variant(idOf(family), `Lumio 43 bis ${word("v")} ${tag}`, facts);
    const last = await catalog.variant(idOf(family), `Lumio 43 ter ${word("v")} ${tag}`, facts);
    await seller(zone.id, [[oldest, "new"]]);
    const keeper = await seller(zone.id, [[last, "new"]]);
    const awa = await shopper([zone.id]);
    const exact = publication({ product: { entry_id: idOf(oldest), version: 1 }, requirements: [] });
    const id = (await published(awa, exact))["id"] as string;
    await mergeInto(oldest, middle);
    expect(await told(id, keeper.branchId)).toEqual([]);
    // The request names `oldest`, merged into `middle`, now merged into `last`, which the keeper holds.
    await mergeInto(middle, last);
    expect(await told(id, keeper.branchId)).toEqual([{ routing: 1, revision: 1 }]);
    expect(ids(await leads(await clerk(keeper), keeper.branchId))).toEqual([id]);
  });
});

describe("reportIntent (spec §19; T54, T65)", () => {
  it("records a report once per key, through the predicate, with ids only in its event", async () => {
    const zone = await area();
    const at = await seller(zone.id, [[hisense, "new"]]);
    const awa = await shopper([zone.id]);
    const id = (await published(awa))["id"] as string;
    const who = await clerk(at);
    const key = randomUUID();
    const body = { reason: "contact_details", note: "Numéro dans la description" };
    const first = await report(who, at.branchId, id, body, key);
    expect(first.statusCode).toBe(201);
    const receipt = first.json<Json>();
    expect(Object.keys(receipt).sort()).toEqual(["id", "received_at"]);
    const again = await report(who, at.branchId, id, body, key);
    expect(again.statusCode).toBe(201);
    expect(again.json<Json>()).toEqual(receipt);
    const mismatch = await report(who, at.branchId, id, { reason: "spam" }, key);
    expect(mismatch.json<Json>()).toMatchObject({ code: "IDEMPOTENCY_MISMATCH" });
    const keyless = await report(who, at.branchId, id, body, null);
    expect(keyless.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "Idempotency-Key" });
    expect((await report(who, at.branchId, id, { reason: "other" })).statusCode).toBe(201);
    const rows = await kit.sql<
      { id: string; branch_id: string; user_id: string; revision: number; reason: string; note: string | null }[]
    >`
      SELECT id, branch_id, user_id, revision, reason, note FROM app.intent_report WHERE intent_id = ${id}
      ORDER BY created_at, reason`;
    expect(rows.map((row) => [row.branch_id, row.user_id, row.revision, row.reason, row.note])).toEqual([
      [at.branchId, who.id, 1, "contact_details", body.note],
      [at.branchId, who.id, 1, "other", null],
    ]);
    expect(rows[0]?.id).toBe(receipt["id"]);
    const events = await kit.sql<{ payload: Json }[]>`
      SELECT payload FROM app.outbox_event WHERE aggregate_id = ${id} AND event_type = 'intent.reported'`;
    expect(events.map((event) => Object.keys(event.payload).sort())).toEqual([
      ["branch_id", "intent_id", "report_id"],
      ["branch_id", "intent_id", "report_id"],
    ]);
    // The note reaches no branch's read, and the buyer's own request says nothing of a report.
    expect((await lead(who, at.branchId, id)).body).not.toContain(body.note);
    expect((await call(kit, "GET", `/v1/intents/${id}`, awa.access)).body).not.toContain("report");
    // The branch loses the request: the same key's retry answers as for a missing one (T7).
    await change(at, [{ action: "pause", registration_id: idOf(at.registrations[0] ?? {}), expected_version: 1 }]);
    const lost = await report(who, at.branchId, id, body, key);
    const nowhere = await report(who, at.branchId, `int_${word("n")}`, body, randomUUID());
    expect(comparable(lost)).toBe(comparable(nowhere));
  });
});
