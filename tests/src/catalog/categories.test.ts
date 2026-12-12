// Categories and their attribute schemas through the API (listStudioCategories, createStudioCategory,
// getStudioCategory, saveCategorySchemaDraft, publishCategorySchema, getCategorySchema; cat §3.1;
// spec §19, §26; S02; T6, T7, T54, T55, T64; docs/plans/stage-2-catalog.md part 1): three levels and
// no fourth, one name among siblings however it's written, a draft saved under the category's
// version and checked against every published version, a publication that never changes, and the
// public read that never shows a draft.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, uid } from "../geography/places.ts";
import { plantVariant } from "./variants.ts";

const kit = makeKit();
const places = new Places(kit);
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };
let shopper: { access: string };
let tag: string;

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
  shopper = await buyer(kit);
  await kit.sql`UPDATE app.app_user SET display_name = 'Awa Studio' WHERE id = ${admin.id}`;
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const screen = (overrides: Json = {}): Json => ({
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "at_least",
  unit: "pouces",
  ...overrides,
});
const wifi = (overrides: Json = {}): Json => ({
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
  ...overrides,
});
const resolution = (choices: readonly string[] = ["hd", "full_hd"]): Json => ({
  type: "choice",
  key: "resolution",
  label: "Résolution",
  required: false,
  on_card: true,
  comparison: "equal",
  choices: choices.map((value) => ({ value, label: value.toUpperCase() })),
});

function create(
  payload: Json,
  key: string | null = randomUUID(),
  token = admin.access,
): Promise<LightMyRequestResponse> {
  kit.clock.advance(1_000);
  return call(kit, "POST", "/v1/studio/categories", token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

/** A new category through the API, removed with the rest; its answer. */
async function made(name = `Rayon ${tag} ${randomUUID().slice(0, 8)}`, parent?: string): Promise<Json> {
  const answer = await create({ name, ...(parent === undefined ? {} : { parent_id: parent }) });
  if (answer.statusCode !== 201) throw new Error(`categories: creating answered ${answer.body}`);
  const category = answer.json<Json>();
  places.track(category["id"] as string);
  return category;
}

function save(id: string, attributes: Json[], version: number | null, token = admin.access) {
  kit.clock.advance(1_000);
  return call(kit, "PUT", `/v1/studio/categories/${id}/schema-draft`, token, {
    payload: { attributes },
    headers: version === null ? {} : { "if-match": `"${String(version)}"` },
  });
}

function publish(id: string, draft: number, version: number, key: string | null = randomUUID(), reason?: string) {
  kit.clock.advance(1_000);
  return call(kit, "POST", `/v1/studio/categories/${id}/schema-publications`, admin.access, {
    payload: { draft_number: draft, ...(reason === undefined ? {} : { reason }) },
    headers: { "if-match": `"${String(version)}"`, ...(key === null ? {} : { "idempotency-key": key }) },
  });
}

const read = (id: string, token = admin.access) => call(kit, "GET", `/v1/studio/categories/${id}`, token);
const schemaOf = (id: string) => call(kit, "GET", `/v1/categories/${id}/schema`, undefined);

/** Saves then publishes `attributes` on the category; its answer after the publication. */
async function published(id: string, attributes: Json[]): Promise<Json> {
  const before = (await read(id)).json<Json>();
  const saved = await save(id, attributes, before["version"] as number);
  expect(saved.statusCode).toBe(200);
  const draft = saved.json<{ draft_schema: Json; version: number }>();
  const answer = await publish(id, draft.draft_schema["number"] as number, draft.version);
  expect(answer.statusCode).toBe(201);
  return answer.json<Json>();
}

describe("creating a category (createStudioCategory)", () => {
  it("makes three levels, each with an empty draft, offered at once, and refuses a fourth", async () => {
    const top = await made();
    expect(top).toMatchObject({ depth: 1, entries: 0, version: 1 });
    expect(top["parent_id"]).toBeUndefined();
    expect(top["schema"]).toBeUndefined();
    expect(top["draft_schema"]).toMatchObject({
      number: 1,
      state: "draft",
      attributes: [],
      saved_by: { user_id: admin.id, display_name: "Awa Studio" },
    });
    const second = await made(undefined, top["id"] as string);
    const third = await made(undefined, second["id"] as string);
    expect([second["depth"], third["depth"], third["parent_id"]]).toEqual([2, 3, second["id"]]);
    const fourth = await create({ name: `Trop profond ${tag}`, parent_id: third["id"] });
    expect(fourth.statusCode).toBe(422);
    expect(fourth.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "parent_id" });
    const offered = (await call(kit, "GET", "/v1/categories", undefined)).json<{ items: Json[] }>().items;
    expect(offered.map((item) => item["id"])).toEqual(expect.arrayContaining([top["id"], second["id"], third["id"]]));
  });

  it("refuses a parent that isn't there, and a sibling's name however it's written", async () => {
    const unknown = await create({ name: `Orphelin ${tag}`, parent_id: `cat_${randomUUID().slice(0, 8)}` });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "parent_id" });
    const top = await made(`Téléviseurs ${tag}`);
    for (const name of [`televiseurs ${tag}`, `TÉLÉVISEURS — ${tag.toUpperCase()} !`]) {
      const twin = await create({ name });
      expect(twin.statusCode).toBe(422);
      expect(twin.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "name" });
    }
    await made(`Écrans plats ${tag}`, top["id"] as string);
    const other = await made();
    expect((await create({ name: `ecrans plats ${tag}`, parent_id: top["id"] })).statusCode).toBe(422);
    const cousin = await create({ name: `ECRANS PLATS ${tag}`, parent_id: other["id"] });
    expect(cousin.statusCode).toBe(201);
    places.track(cousin.json<Json>()["id"] as string);
  });

  it("answers a replay byte for byte, refuses the key with another body, and needs a key", async () => {
    const key = randomUUID();
    const body = { name: `Riz ${tag}` };
    const first = await create(body, key);
    expect(first.statusCode).toBe(201);
    places.track(first.json<Json>()["id"] as string);
    const again = await create(body, key);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(first.body);
    const other = await create({ name: `Huile ${tag}` }, key);
    expect(other.statusCode).toBe(409);
    expect(other.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    const keyless = await create({ name: `Ciment ${tag}` }, null);
    expect(keyless.statusCode).toBe(422);
    expect(keyless.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "Idempotency-Key" });
  });

  it("is audited with its operator and no reason", async () => {
    const category = await made();
    const rows = await kit.sql<{ actor_id: string; action: string; reason: string | null }[]>`
      SELECT actor_id, action, reason FROM app.audit_event WHERE target_type = 'category' AND target_id = ${category["id"] as string}`;
    expect(rows).toEqual([{ actor_id: admin.id, action: "category.create", reason: null }]);
  });

  it("is Studio admin's alone", async () => {
    for (const token of [support.access, finance.access, shopper.access]) {
      expect((await create({ name: `Refusé ${tag}` }, randomUUID(), token)).statusCode).toBe(403);
    }
    expect((await create({ name: `Refusé ${tag}` }, randomUUID(), "x")).statusCode).toBe(401);
  });
});

describe("reading the categories (listStudioCategories, getStudioCategory)", () => {
  it("puts parents before their children, then names in French order, each with its schemas and entries", async () => {
    const top = await made(`Électroménager ${tag}`);
    const child = await made(`Zz ${tag}`, top["id"] as string);
    const sibling = await made(`Aa ${tag}`, top["id"] as string);
    // Its schema published first: a Stage 1 variant joins the catalog only under a published schema
    // (db/migrations/0015), and counts with its family as two entries.
    await published(child["id"] as string, [screen()]);
    await plantVariant(kit, child["id"] as string, {
      productName: `Réfrigérateur ${tag}`,
      brand: "Froid du Sahel",
      pack: { count: 1, container: "carton" },
      specs: [],
    });
    const after = (await read(child["id"] as string)).json<Json>();
    const answer = await call(kit, "GET", "/v1/studio/categories", admin.access);
    expect(answer.statusCode).toBe(200);
    const items = answer.json<{ items: Json[] }>().items;
    const ids = items.map((item) => item["id"]);
    expect(ids.indexOf(top["id"])).toBeLessThan(ids.indexOf(sibling["id"]));
    expect(ids.indexOf(sibling["id"])).toBeLessThan(ids.indexOf(child["id"]));
    const listed = items.find((item) => item["id"] === child["id"]);
    expect(listed).toEqual(after);
    expect(listed).toMatchObject({ entries: 2, schema: { number: 1, state: "published" } });
    expect(listed?.["draft_schema"]).toBeUndefined();
    expect((await read(child["id"] as string)).json<Json>()).toEqual(after);
  });

  it("answers an unknown category as none, and only to Studio's admin", async () => {
    expect((await read(`cat_${randomUUID().slice(0, 8)}`)).statusCode).toBe(404);
    const category = await made();
    expect((await read(category["id"] as string, support.access)).statusCode).toBe(403);
    expect((await call(kit, "GET", "/v1/studio/categories", finance.access)).statusCode).toBe(403);
  });
});

describe("saving a draft schema (saveCategorySchemaDraft)", () => {
  it("needs the category's version, and raises it at each save, keeping the draft's number", async () => {
    const category = await made();
    const id = category["id"] as string;
    const keyless = await save(id, [screen()], null);
    expect(keyless.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "If-Match" });
    const stale = await save(id, [screen()], 2);
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: 1 });
    const first = await save(id, [screen()], 1);
    expect(first.statusCode).toBe(200);
    expect(first.json<Json>()).toMatchObject({ version: 2, draft_schema: { number: 1, attributes: [screen()] } });
    const second = await save(id, [screen(), wifi()], 2);
    expect(second.json<Json>()).toMatchObject({
      version: 3,
      draft_schema: { number: 1, attributes: [screen(), wifi()] },
    });
    const audited = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.audit_event WHERE target_id = ${id} AND action = 'category_schema.save'`;
    expect(audited[0]?.n).toBe(2);
  });

  it("refuses a key or a choice's value twice", async () => {
    const category = await made();
    const id = category["id"] as string;
    for (const attributes of [[wifi(), screen({ key: "wifi" })], [resolution(["hd", "full_hd", "hd"])]]) {
      const answer = await save(id, attributes, 1);
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "attributes" });
    }
  });

  it("keeps a published key's type, unit and choices' values, across every published version", async () => {
    const category = await made();
    const id = category["id"] as string;
    let current = await published(id, [screen(), wifi(), resolution()]);
    const refused = async (attributes: Json[]) => {
      const answer = await save(id, attributes, current["version"] as number);
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "attributes" });
    };
    await refused([wifi({ type: "number", comparison: "equal" })]);
    await refused([screen({ unit: "cm" })]);
    await refused([resolution(["full_hd", "uhd"])]);
    // Labels, required, on_card, the comparison and new choices may change, and a key be left out.
    current = await published(id, [
      screen({ label: "Taille d’écran", required: false, comparison: "equal" }),
      resolution(["hd", "full_hd", "uhd"]),
    ]);
    expect(current["schema"]).toMatchObject({ number: 2 });
    // Wi-Fi, left out of version 2, comes back only as version 1 had it.
    await refused([wifi({ type: "number", comparison: "equal" })]);
    await refused([resolution(["hd", "full_hd"])]);
    const back = await save(id, [wifi()], current["version"] as number);
    expect(back.statusCode).toBe(200);
  });
});

describe("publishing a schema (publishCategorySchema)", () => {
  it("publishes the draft as read, never changes it, and opens the next number with the next save", async () => {
    const category = await made();
    const id = category["id"] as string;
    expect((await save(id, [screen(), wifi()], 1)).statusCode).toBe(200);
    const key = randomUUID();
    const answer = await publish(id, 1, 2, key, "Première version du rayon.");
    expect(answer.statusCode).toBe(201);
    const after = answer.json<Json>();
    expect(after).toMatchObject({
      version: 3,
      schema: {
        number: 1,
        state: "published",
        attributes: [screen(), wifi()],
        published_by: { user_id: admin.id, display_name: "Awa Studio" },
      },
    });
    expect(after["draft_schema"]).toBeUndefined();
    const again = await publish(id, 1, 2, key, "Première version du rayon.");
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(answer.body);
    const next = await save(id, [screen()], 3);
    expect(next.json<Json>()).toMatchObject({
      schema: { number: 1, attributes: [screen(), wifi()] },
      draft_schema: { number: 2, attributes: [screen()] },
    });
    const late = await publish(id, 1, 2, key, "Première version du rayon.");
    expect(late.statusCode).toBe(201);
    expect(late.body).toBe(answer.body);
    const [audit] = await kit.sql<{ actor_id: string; reason: string }[]>`
      SELECT actor_id, reason FROM app.audit_event WHERE target_id = ${id} AND action = 'category_schema.publish'`;
    expect(audit).toEqual({ actor_id: admin.id, reason: "Première version du rayon." });
    const events = await kit.sql<{ aggregate_version: number; payload: Json }[]>`
      SELECT aggregate_version, payload FROM app.outbox_event
      WHERE event_type = 'category_schema.published' AND aggregate_id = ${id}`;
    expect(events).toEqual([{ aggregate_version: 3, payload: { category_id: id, number: 1 } }]);
  });

  it("refuses a stale version, no draft, a number that isn't the draft's, and no key", async () => {
    const category = await made();
    const id = category["id"] as string;
    await published(id, [screen()]);
    const now = (await read(id)).json<Json>()["version"] as number;
    const undrafted = await publish(id, 2, now);
    expect(undrafted.statusCode).toBe(409);
    expect(undrafted.json<Json>()["code"]).toBe("STATE_CONFLICT");
    expect((await save(id, [screen(), wifi()], now)).statusCode).toBe(200);
    const stale = await publish(id, 2, now);
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: now + 1 });
    const wrong = await publish(id, 1, now + 1);
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "draft_number" });
    const keyless = await publish(id, 2, now + 1, null);
    expect(keyless.statusCode).toBe(422);
    expect(keyless.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "Idempotency-Key" });
    expect((await publish(`cat_${randomUUID().slice(0, 8)}`, 1, 1, null)).statusCode).toBe(404);
  });
});

describe("a category migration 0015 left out, its schema versions all drafts (part 2)", () => {
  const fridge = (name: string, brand = "Froid du Sahel") => ({
    productName: `Réfrigérateur ${name} ${tag}`,
    brand,
    pack: { count: 1, container: "carton" },
    specs: [],
  });
  const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
  const entryRows = (ids: string[]) =>
    kit.sql<{ id: string; kind: string; archived: boolean }[]>`
      SELECT id, kind, archived_at IS NOT NULL AS archived FROM app.catalog_entry WHERE id IN ${kit.sql(ids)}
      ORDER BY kind, id`;
  /** The entries among `ids` the catalog's search holds (migration 0016's index). */
  const indexed = async (ids: string[]) =>
    (
      await kit.sql<{ entry_id: string }[]>`
        SELECT entry_id FROM app.catalog_search WHERE entry_id IN ${kit.sql(ids)} ORDER BY entry_id COLLATE "C"`
    ).map((row) => row.entry_id);
  const publishedEvents = (ids: string[]) =>
    kit.sql<{ aggregate_id: string; aggregate_version: number; payload: Json }[]>`
      SELECT aggregate_id, aggregate_version, payload FROM app.outbox_event
      WHERE event_type = 'catalog_entry.published' AND aggregate_id IN ${kit.sql(ids)} ORDER BY aggregate_id`;

  it("carries its Stage 1 products over at its first publication, to the outbox those it published", async () => {
    const id = (await made())["id"] as string;
    expect((await save(id, [screen()], 1)).statusCode).toBe(200);
    const kept = await plantVariant(kit, id, fridge("A"), { adopt: false });
    const gone = await plantVariant(kit, id, fridge("A", "Glace du Faso"), {
      adopt: false,
      productId: kept.productId,
      label: `Réfrigérateur ancien ${tag}`,
      status: "archived",
    });
    const ids = [kept.productId, kept.id, gone.id];
    expect(await entryRows(ids)).toEqual([]);
    const answer = await publish(id, 1, 2);
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()).toMatchObject({ version: 3, entries: 2, schema: { number: 1 } });
    expect(await entryRows(ids)).toEqual([
      { id: kept.productId, kind: "family", archived: false },
      ...[
        { id: kept.id, kind: "variant", archived: false },
        { id: gone.id, kind: "variant", archived: true },
      ].sort((a, b) => (a.id < b.id ? -1 : 1)),
    ]);
    const versions = await kit.sql<{ entry_id: string; saved_by: string; published_by: string }[]>`
      SELECT entry_id, saved_by, published_by FROM app.catalog_version WHERE entry_id IN ${kit.sql(ids)}`;
    expect(versions).toHaveLength(3);
    for (const version of versions) expect(version).toMatchObject({ saved_by: admin.id, published_by: admin.id });
    const read = async (entryId: string) =>
      (await call(kit, "GET", `/v1/catalog/entries/${entryId}`, undefined)).json<Json>();
    expect(await read(kept.id)).toMatchObject({ id: kept.id, status: "published" });
    // An archived entry stays readable for what names it (getCatalogEntry), as archived.
    expect(await read(gone.id)).toMatchObject({ id: gone.id, status: "archived" });
    // The search holds what it published, never the archived variant.
    expect(await indexed(ids)).toEqual([kept.productId, kept.id].sort());
    const events = [
      { aggregate_id: kept.productId, kind: "family" },
      { aggregate_id: kept.id, kind: "variant" },
    ]
      .sort((a, b) => (a.aggregate_id < b.aggregate_id ? -1 : 1))
      .map((event) => ({
        aggregate_id: event.aggregate_id,
        aggregate_version: 1,
        payload: { entry_id: event.aggregate_id, kind: event.kind, category_id: id, number: 1 },
      }));
    expect(await publishedEvents(ids)).toEqual(events);
    // The next publication carries nothing more over.
    await published(id, [screen(), wifi()]);
    expect(await publishedEvents(ids)).toEqual(events);
    expect(await entryRows(ids)).toHaveLength(3);
  });

  it("carries nothing over when it refuses, and everything at the publication that goes through", async () => {
    const id = (await made())["id"] as string;
    expect((await save(id, [screen()], 1)).statusCode).toBe(200);
    const planted = await plantVariant(kit, id, fridge("C"), { adopt: false });
    const ids = [planted.productId, planted.id];
    const stale = await publish(id, 1, 1);
    expect([stale.statusCode, codeOf(stale)]).toEqual([409, "VERSION_CONFLICT"]);
    const wrong = await publish(id, 2, 2);
    expect([wrong.statusCode, codeOf(wrong)]).toEqual([422, "INVALID_REQUEST"]);
    expect(await entryRows(ids)).toEqual([]);
    expect(await publishedEvents(ids)).toEqual([]);
    expect((await publish(id, 1, 2)).statusCode).toBe(201);
    expect((await entryRows(ids)).map((row) => row.id)).toEqual(ids);
  });

  it("lets a merge waiting on a variant it carries over archive the new entry once it's published", async () => {
    const id = (await made())["id"] as string;
    expect((await save(id, [screen()], 1)).statusCode).toBe(200);
    const target = await plantVariant(kit, id, fridge("D"), { adopt: false });
    const source = await plantVariant(kit, id, fridge("D", "Glace du Faso"), {
      adopt: false,
      productId: target.productId,
      label: `Réfrigérateur en double ${tag}`,
    });
    const preview = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: source.id, target_variant_id: target.id },
    });
    expect(preview.statusCode).toBe(200);
    const waitFor = async (pattern: string, what: string) => {
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE ${pattern}`;
        if ((row?.waiting ?? 0) >= 1) return;
        if (look === 250) throw new Error(`categories: ${what} never waited`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    };
    let publication: Promise<LightMyRequestResponse> | undefined;
    let merging: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      // The publication takes the variants, then waits here for the category.
      await tx`SELECT 1 FROM app.category WHERE id = ${id} FOR NO KEY UPDATE`;
      publication = publish(id, 1, 2);
      await waitFor("%FOR NO KEY UPDATE OF c%", "the publication");
      // The merge then waits for the variants the publication holds.
      merging = call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
        payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Doublon du même réfrigérateur" },
        headers: { "idempotency-key": randomUUID() },
      });
      await waitFor("%FROM app.variant WHERE id = %FOR UPDATE%", "the merge");
    });
    expect((await publication)?.statusCode).toBe(201);
    expect((await merging)?.statusCode).toBe(201);
    expect(await entryRows([source.id])).toEqual([{ id: source.id, kind: "variant", archived: true }]);
    // The merge took the duplicate out of the search, the target stays.
    expect(await indexed([source.id, target.id])).toEqual([target.id]);
    const events = await kit.sql<{ event_type: string; aggregate_version: number }[]>`
      SELECT event_type, aggregate_version FROM app.outbox_event
      WHERE aggregate_type = 'catalog_entry' AND aggregate_id = ${source.id} ORDER BY aggregate_version`;
    expect(events).toEqual([
      { event_type: "catalog_entry.published", aggregate_version: 1 },
      { event_type: "catalog_entry.archived", aggregate_version: 2 },
    ]);
  });

  it("waits for a merge holding a variant it carries over, then reads it as the merge left it (ADR-051)", async () => {
    const id = (await made())["id"] as string;
    expect((await save(id, [screen()], 1)).statusCode).toBe(200);
    const target = await plantVariant(kit, id, fridge("B"), { adopt: false });
    const source = await plantVariant(kit, id, fridge("B", "Glace du Faso"), {
      adopt: false,
      productId: target.productId,
      label: `Réfrigérateur doublon ${tag}`,
    });
    let answer: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      // What Studio's merge holds (services/api/src/studio-merge.ts: its variants `FOR UPDATE`).
      await tx`SELECT 1 FROM app.variant WHERE id IN ${tx([source.id, target.id])} ORDER BY id FOR UPDATE`;
      answer = publish(id, 1, 2);
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FROM app.variant WHERE id = %FOR SHARE%'`;
        if ((row?.waiting ?? 0) >= 1) break;
        if (look === 250) throw new Error("categories: the publication never waited on the variant");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      // It waits holding no category (ADR-051: the variant before the category), so a save of the
      // category's schema, or an accept, is never caught in a cycle with the merge.
      const free = await kit.sql.begin(async (other) => {
        await other`SET LOCAL lock_timeout = '2s'`;
        return other`SELECT 1 FROM app.category WHERE id = ${id} FOR NO KEY UPDATE`;
      });
      expect(free).toHaveLength(1);
      const preview = uid("vmp");
      await tx`
        INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                               target_version, branches, stock_lines, units, lines, created_at,
                                               expires_at)
        VALUES (${preview}, ${admin.id}, ${source.id}, ${target.id}, 1, 1, 0, 0, 0, '[]'::jsonb, now(),
                now() + interval '10 minutes')`;
      await tx`
        INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                       movements, merged_at)
        VALUES (${uid("vmg")}, ${preview}, ${source.id}, ${target.id}, 'Doublon', ${admin.id}, 0, now())`;
      await tx`UPDATE app.variant SET status = 'merged', merged_into = ${target.id}, version = 2
               WHERE id = ${source.id}`;
    });
    expect((await answer)?.statusCode).toBe(201);
    expect(await entryRows([source.id, target.id])).toEqual(
      [
        { id: source.id, kind: "variant", archived: true },
        { id: target.id, kind: "variant", archived: false },
      ].sort((a, b) => (a.id < b.id ? -1 : 1)),
    );
    expect((await publishedEvents([source.id, target.id])).map((event) => event.aggregate_id)).toEqual([target.id]);
  });
});

describe("the public schema (getCategorySchema)", () => {
  it("gives the latest published version, never the draft, and none before a publication", async () => {
    const category = await made();
    const id = category["id"] as string;
    expect((await schemaOf(id)).statusCode).toBe(404);
    await published(id, [screen()]);
    const current = await published(id, [screen(), wifi()]);
    await save(id, [screen(), wifi({ label: `Brouillon ${tag}` })], current["version"] as number);
    const answer = await schemaOf(id);
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()).toEqual({ category_id: id, version: 2, attributes: [screen(), wifi()] });
    expect(answer.body).not.toContain(`Brouillon ${tag}`);
  });

  it("answers a closed category, or one under a closed category at any depth, as none", async () => {
    const top = await made();
    const middle = await made(undefined, top["id"] as string);
    const leaf = await made(undefined, middle["id"] as string);
    await published(leaf["id"] as string, [screen()]);
    expect((await schemaOf(leaf["id"] as string)).statusCode).toBe(200);
    for (const closed of [top, middle, leaf]) {
      await kit.sql`UPDATE app.category SET active = false WHERE id = ${closed["id"] as string}`;
      const answer = await schemaOf(leaf["id"] as string);
      expect(answer.statusCode).toBe(404);
      expect(answer.json<Json>()["code"]).toBe("NOT_FOUND");
      const offered = (await call(kit, "GET", "/v1/categories", undefined)).json<{ items: Json[] }>().items;
      expect(offered.map((item) => item["id"])).not.toContain(leaf["id"]);
      await kit.sql`UPDATE app.category SET active = true WHERE id = ${closed["id"] as string}`;
      expect((await schemaOf(leaf["id"] as string)).statusCode).toBe(200);
    }
  });
});

/**
 * Runs `requests` while this test holds the category's row, until each waits on it, then lets them go,
 * so every one starts before any finishes, in an order Postgres picks.
 */
async function whileHeld(id: string, requests: (() => Promise<LightMyRequestResponse>)[]) {
  const started: Promise<LightMyRequestResponse>[] = [];
  await kit.sql.begin(async (tx) => {
    await tx`SELECT 1 FROM app.category WHERE id = ${id} FOR NO KEY UPDATE`;
    for (const request of requests) started.push(request());
    for (let look = 0; ; look += 1) {
      const [row] = await kit.sql<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
        WHERE wait_event_type = 'Lock' AND query LIKE '%FOR NO KEY UPDATE OF c%'
      `;
      if ((row?.waiting ?? 0) >= requests.length) break;
      if (look === 250) throw new Error("categories: the requests never waited on the category");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });
  return Promise.all(started);
}

describe("two operators at once (T54)", () => {
  it("makes one category of two names written alike, created together, and refuses the other", async () => {
    const parent = await made();
    const name = `Téléviseurs ${tag} ${randomUUID().slice(0, 8)}`;
    const answers = await Promise.all([
      create({ name, parent_id: parent["id"] }),
      create({ name: name.toUpperCase().replace("É", "E"), parent_id: parent["id"] }),
    ]);
    for (const answer of answers) if (answer.statusCode === 201) places.track(answer.json<Json>()["id"] as string);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 422]);
    expect(answers.find((answer) => answer.statusCode === 422)?.json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "name",
    });
    const rows = await kit.sql`SELECT 1 FROM app.category WHERE parent_id = ${parent["id"] as string}`;
    expect(rows).toHaveLength(1);
  });

  it("lets one of two saves under one version through, and answers the other with the version now", async () => {
    const id = (await made())["id"] as string;
    const answers = await whileHeld(id, [() => save(id, [screen()], 1), () => save(id, [wifi()], 1)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    expect(answers.find((answer) => answer.statusCode === 409)?.json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 2,
    });
    const drafts = await kit.sql`SELECT 1 FROM app.category_schema WHERE category_id = ${id}`;
    expect(drafts).toHaveLength(1);
  });

  it("lets a save or a publication under one version through, never both", async () => {
    const id = (await made())["id"] as string;
    expect((await save(id, [screen()], 1)).statusCode).toBe(200);
    const answers = await whileHeld(id, [() => save(id, [screen(), wifi()], 2), () => publish(id, 1, 2)]);
    const statuses = answers.map((answer) => answer.statusCode);
    expect(statuses.filter((status) => status === 409)).toHaveLength(1);
    expect(statuses.filter((status) => status === 200 || status === 201)).toHaveLength(1);
    expect(answers.find((answer) => answer.statusCode === 409)?.json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 3,
    });
    const after = (await read(id)).json<Json>();
    if (statuses.includes(201)) {
      expect(after).toMatchObject({ version: 3, schema: { number: 1, attributes: [screen()] } });
      expect(after["draft_schema"]).toBeUndefined();
    } else {
      expect(after).toMatchObject({ version: 3, draft_schema: { number: 1, attributes: [screen(), wifi()] } });
      expect(after["schema"]).toBeUndefined();
    }
  });

  it("answers one publication sent twice at once with one answer, and publishes once", async () => {
    const id = (await made())["id"] as string;
    expect((await save(id, [screen()], 1)).statusCode).toBe(200);
    const key = randomUUID();
    const answers = await Promise.all([publish(id, 1, 2, key), publish(id, 1, 2, key)]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([201, 201]);
    expect(answers[0].body).toBe(answers[1].body);
    const events = await kit.sql`
      SELECT 1 FROM app.outbox_event WHERE event_type = 'category_schema.published' AND aggregate_id = ${id}`;
    expect(events).toHaveLength(1);
  });
});
