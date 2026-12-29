// Catalog entries through the API (listStudioCatalog, getStudioCatalogEntry, createCatalogFamily,
// createCatalogVariant, saveCatalogVersion, discardCatalogDraft, getCatalogEntry; cat §2, §3.2, §8.2,
// §11; spec §19, §26; S02; FQ53; T6, T7, T54, T64; CAT-07; docs/plans/stage-2-catalog.md part 2):
// families and variants made as drafts against their category's published schema, saved under the
// entry's version, materially fixed once published, discarded without deleting anything; Studio's
// list and read, and the public read that never shows a draft. Publishing is part 3's: these tests
// plant a publication directly, as part 3's command will write it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";

const kit = makeKit();
const places = new Places(kit);
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };
let shopper: { access: string };
let tag: string;
let televisions: string;

const SCREEN = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "at_least",
  unit: "pouces",
};
const WIFI = { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" };
const RESOLUTION = {
  type: "choice",
  key: "resolution",
  label: "Résolution",
  required: false,
  on_card: false,
  comparison: "equal",
  choices: [
    { value: "hd", label: "HD" },
    { value: "full_hd", label: "Full HD" },
  ],
};
const HDR = { type: "boolean", key: "hdr", label: "HDR", required: false, on_card: true, comparison: "equal" };

const size = (value: number) => ({ type: "number", key: "ecran_pouces", value });
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });
const fullHd = { type: "choice", key: "resolution", value: "full_hd" };

/** A category, offered, with `attributes` published as its schema's version 1 unless `draftOnly`; its id. */
async function category(attributes: unknown[] = [SCREEN, WIFI, RESOLUTION], draftOnly = false, parent?: string) {
  const made = await places.category(true, parent, `Téléviseurs ${tag} ${randomUUID().slice(0, 6)}`);
  await kit.sql`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
                VALUES (${made.id}, 1, 'draft', ${kit.sql.json(attributes)}, now(), ${admin.id})`;
  if (!draftOnly) await publishSchema(made.id, 1);
  return made.id;
}

async function publishSchema(categoryId: string, number: number) {
  await kit.sql`UPDATE app.category_schema SET state = 'published', published_at = now(), published_by = ${admin.id}
                WHERE category_id = ${categoryId} AND number = ${number}`;
}

/** The category's next schema version, published at once. */
async function nextSchema(categoryId: string, attributes: unknown[]): Promise<number> {
  const [row] = await kit.sql<{ number: number }[]>`
    INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
    SELECT ${categoryId}, max(number) + 1, 'draft', ${kit.sql.json(attributes)}, now(), ${admin.id}
    FROM app.category_schema WHERE category_id = ${categoryId}
    RETURNING number`;
  const number = row?.number ?? 0;
  await publishSchema(categoryId, number);
  return number;
}

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
  shopper = await buyer(kit);
  await kit.sql`UPDATE app.app_user SET display_name = 'Awa Studio' WHERE id = ${admin.id}`;
  televisions = await category();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

function post(url: string, payload: Json | undefined, key: string | null, token: string | undefined, version?: number) {
  kit.clock.advance(1_000);
  return call(kit, "POST", url, token, {
    ...(payload === undefined ? {} : { payload }),
    headers: {
      ...(key === null ? {} : { "idempotency-key": key }),
      ...(version === undefined ? {} : { "if-match": `"${String(version)}"` }),
    },
  });
}

const familyBody = (overrides: Json = {}): Json => ({
  category_id: televisions,
  title: `Smart TV 43 pouces ${tag}`,
  attributes: [size(43)],
  required_attribute_keys: ["ecran_pouces"],
  aliases: ["télé 43"],
  ...overrides,
});

const createFamily = (payload: Json = familyBody(), key: string | null = randomUUID(), token = admin.access) =>
  post("/v1/studio/catalog-families", payload, key, token);

const createVariant = (payload: Json, key: string | null = randomUUID(), token = admin.access) =>
  post("/v1/studio/catalog-variants", payload, key, token);

function save(id: string, payload: Json, version: number | null, token = admin.access) {
  kit.clock.advance(1_000);
  return call(kit, "PUT", `/v1/studio/catalog-entries/${id}/draft`, token, {
    payload,
    headers: version === null ? {} : { "if-match": `"${String(version)}"` },
  });
}

const discard = (id: string, version: number, key: string | null = randomUUID(), token = admin.access) =>
  post(`/v1/studio/catalog-entries/${id}/draft-discards`, undefined, key, token, version);

const studioRead = (id: string, token = admin.access) => call(kit, "GET", `/v1/studio/catalog-entries/${id}`, token);
const publicRead = (id: string) => call(kit, "GET", `/v1/catalog/entries/${id}`, undefined);

function list(query: Record<string, string>, token = admin.access) {
  return kit.app.inject({
    method: "GET",
    url: "/v1/studio/catalog-entries",
    query,
    headers: { authorization: `Bearer ${token}` },
  });
}

/** `value` without `keys`. */
const without = (value: Json, ...keys: string[]): Json =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));

const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];

async function family(overrides: Json = {}): Promise<Json> {
  const answer = await createFamily(familyBody(overrides));
  if (answer.statusCode !== 201) throw new Error(`entries: creating a family answered ${answer.body}`);
  return answer.json<Json>();
}

const variantBody = (familyId: string, overrides: Json = {}): Json => ({
  family_id: familyId,
  title: `Écranor 43EX1 · 43 pouces ${tag}`,
  brand: "Écranor",
  model: "43EX1",
  generic: false,
  pack: { count: 1 },
  attributes: [size(43), fullHd],
  conditions: ["new"],
  aliases: ["écranor 43"],
  ...overrides,
});

async function variant(familyId: string, overrides: Json = {}): Promise<Json> {
  const answer = await createVariant(variantBody(familyId, overrides));
  if (answer.statusCode !== 201) throw new Error(`entries: creating a variant answered ${answer.body}`);
  return answer.json<Json>();
}

/** Publishes the entry's draft as part 3's command will: the draft as saved, the entry's version raised. */
async function plantPublication(entryId: string): Promise<number> {
  await kit.sql`UPDATE app.catalog_version SET state = 'published', published_at = saved_at, published_by = ${admin.id}
                WHERE entry_id = ${entryId} AND state = 'draft'`;
  const [row] = await kit.sql<{ version: number }[]>`
    UPDATE app.catalog_entry SET version = version + 1 WHERE id = ${entryId} RETURNING version`;
  return row?.version ?? 0;
}

const now = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

describe("creating a family (createCatalogFamily)", () => {
  it("makes a draft following the category's published schema, with its values as cards read them", async () => {
    const key = randomUUID();
    const answer = await createFamily(familyBody(), key);
    expect(answer.statusCode).toBe(201);
    const made = answer.json<Json>();
    expect(made).toEqual({
      id: expect.stringMatching(/^prd_/u) as string,
      kind: "family",
      state: "draft",
      category_id: televisions,
      draft: {
        number: 1,
        title: `Smart TV 43 pouces ${tag}`,
        attributes: [
          { type: "number", key: "ecran_pouces", label: "Écran", display: "43 pouces", on_card: true, value: 43 },
        ],
        required_attribute_keys: ["ecran_pouces"],
        aliases: ["télé 43"],
        schema_version: 1,
        ready_for_review: false,
        saved_at: now(),
        saved_by: { user_id: admin.id, display_name: "Awa Studio" },
      },
      registrations: 0,
      version: 1,
      created_at: now(),
      updated_at: now(),
    });
    // A retry answers the first answer; the same key with another body is refused.
    const again = await createFamily(familyBody(), key);
    expect([again.statusCode, again.json<Json>()]).toEqual([201, made]);
    const changed = await createFamily(familyBody({ title: "Autre" }), key);
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    const [event] = await kit.sql<{ action: string; actor_id: string; reason: string | null }[]>`
      SELECT action, actor_id, reason FROM app.audit_event
      WHERE target_type = 'catalog_entry' AND target_id = ${made["id"] as string}`;
    expect(event).toEqual({ action: "catalog_entry.create", actor_id: admin.id, reason: null });
  });

  it("refuses a missing key, a category with no published schema, and attributes the schema doesn't hold", async () => {
    const missing = await createFamily(familyBody(), null);
    expect([missing.statusCode, paramOf(missing)]).toEqual([422, "Idempotency-Key"]);
    const unknown = await createFamily(familyBody({ category_id: `cat_${randomUUID().slice(0, 8)}` }));
    expect([unknown.statusCode, codeOf(unknown), paramOf(unknown)]).toEqual([404, "NOT_FOUND", "category_id"]);
    const drafted = await createFamily(familyBody({ category_id: await category([SCREEN], true) }));
    expect([drafted.statusCode, paramOf(drafted)]).toEqual([422, "category_id"]);
    for (const [overrides, param] of [
      [{ attributes: [{ type: "boolean", key: "bluetooth", value: true }] }, "attributes"],
      [{ attributes: [{ type: "choice", key: "ecran_pouces", value: "grand" }] }, "attributes"],
      [{ attributes: [{ type: "choice", key: "resolution", value: "uhd" }] }, "attributes"],
      [{ required_attribute_keys: ["bluetooth"] }, "required_attribute_keys"],
      [{ image: { source: "library", image_id: `img_${randomUUID().slice(0, 8)}` } }, "image"],
    ] as const) {
      const answer = await createFamily(familyBody(overrides));
      expect([answer.statusCode, codeOf(answer), paramOf(answer)]).toEqual([422, "INVALID_REQUEST", param]);
    }
  });

  it("takes dev's labelled placeholder instead of an image (FQ56)", async () => {
    const made = await family({ image: { source: "placeholder" } });
    expect(made["draft"]).toMatchObject({ placeholder: true });
    expect((made["draft"] as Json)["image"]).toBeUndefined();
  });
});

describe("creating a variant (createCatalogVariant)", () => {
  it("makes an exact variant, with a brand and a model, in its family's category", async () => {
    const parent = await family();
    const made = await variant(parent["id"] as string);
    expect(made).toMatchObject({
      id: expect.stringMatching(/^var_/u) as string,
      kind: "variant",
      state: "draft",
      category_id: televisions,
      family: { id: parent["id"], title: `Smart TV 43 pouces ${tag}` },
      draft: {
        number: 1,
        brand: "Écranor",
        model: "43EX1",
        generic: false,
        pack: { count: 1 },
        conditions: ["new"],
        attributes: [
          { type: "number", key: "ecran_pouces", label: "Écran", display: "43 pouces", on_card: true, value: 43 },
          {
            type: "choice",
            key: "resolution",
            label: "Résolution",
            display: "Full HD",
            on_card: false,
            value: "full_hd",
          },
        ],
      },
      version: 1,
    });
    expect(made["equivalence_key"]).toBeUndefined();
    expect((made["draft"] as Json)["required_attribute_keys"]).toBeUndefined();
  });

  it("makes a generic variant, with neither brand nor model, stating every required attribute (FQ53)", async () => {
    const parent = await family();
    const body = variantBody(parent["id"] as string, {
      generic: true,
      title: `Téléviseur 43 pouces ${tag}`,
      pack: { count: 1, container: "carton", size: { value: 0.5, unit: "kg" } },
    });
    const answer = await createVariant(without(body, "brand", "model"));
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()["draft"]).toMatchObject({
      generic: true,
      pack: { count: 1, container: "carton", size: { value: 0.5, unit: "kg" } },
    });
    expect((answer.json<Json>()["draft"] as Json)["brand"]).toBeUndefined();
  });

  it("makes a branded variant without a model, stating every required attribute (FQ158)", async () => {
    const parent = await family();
    const id = parent["id"] as string;
    const noModel = without(variantBody(id, { title: `Écranor 43 pouces ${tag}` }), "model");
    const answer = await createVariant(noModel);
    expect(answer.statusCode).toBe(201);
    const draft = answer.json<Json>()["draft"] as Json;
    expect(draft).toMatchObject({ brand: "Écranor", generic: false, title: `Écranor 43 pouces ${tag}` });
    expect(draft["model"]).toBeUndefined();
    // With a model, the draft may wait for the attribute; without one, it's what says which goods it is.
    const less = { attributes: [wifi(true)] };
    expect((await createVariant(variantBody(id, less))).statusCode).toBe(201);
    const vague = await createVariant({ ...noModel, ...less });
    expect([vague.statusCode, codeOf(vague), paramOf(vague)]).toEqual([422, "INVALID_REQUEST", "attributes"]);
    // Its saves keep the rule: the attribute stays, until a model says as much.
    const made = answer.json<Json>()["id"] as string;
    const emptied = await save(made, less, 1);
    expect([emptied.statusCode, codeOf(emptied), paramOf(emptied)]).toEqual([422, "INVALID_REQUEST", "attributes"]);
    const named = await save(made, { ...less, model: "43EX9" }, 1);
    expect(named.statusCode).toBe(200);
    expect(named.json<Json>()["draft"]).toMatchObject({ brand: "Écranor", model: "43EX9" });
    // A generic draft becomes a branded one with its brand alone.
    const plain = await createVariant({ ...without(noModel, "brand"), generic: true });
    const branded = await save(plain.json<Json>()["id"] as string, { generic: false, brand: "Écranor" }, 1);
    expect(branded.statusCode).toBe(200);
    expect(branded.json<Json>()["draft"]).toMatchObject({ brand: "Écranor", generic: false });
    // The rule is a variant's: a family states what it wants, at a save too.
    const free = await family({ attributes: [], required_attribute_keys: [] });
    expect((await save(free["id"] as string, { aliases: ["écran"] }, 1)).statusCode).toBe(200);
  });

  it("names what's missing or out of place, and refuses an unknown or archived family", async () => {
    const parent = await family();
    const id = parent["id"] as string;
    const unbranded = without(variantBody(id), "brand", "model");
    for (const [payload, param] of [
      [without(variantBody(id), "brand"), "brand"],
      [unbranded, "brand"],
      [{ ...variantBody(id), generic: true }, "brand"],
      [{ ...unbranded, generic: true, attributes: [wifi(true)] }, "attributes"],
      [variantBody(id, { attributes: [wifi(true), wifi(false)] }), "attributes"],
      [variantBody(id, { attributes: [{ type: "number", key: "resolution", value: 1 }] }), "attributes"],
      [variantBody(id, { image: { source: "library", image_id: `img_${randomUUID().slice(0, 8)}` } }), "image"],
    ] as const) {
      const answer = await createVariant(payload);
      expect([answer.statusCode, codeOf(answer), paramOf(answer)]).toEqual([422, "INVALID_REQUEST", param]);
    }
    const unknown = await createVariant(variantBody(`prd_${randomUUID().slice(0, 8)}`));
    expect([unknown.statusCode, paramOf(unknown)]).toEqual([404, "family_id"]);
    const aVariant = await variant(id);
    const notFamily = await createVariant(variantBody(aVariant["id"] as string));
    expect([notFamily.statusCode, paramOf(notFamily)]).toEqual([404, "family_id"]);
    // A family discarded before any publication is archived, and takes no variant.
    const gone = await family();
    expect((await discard(gone["id"] as string, 1)).statusCode).toBe(201);
    const archived = await createVariant(variantBody(gone["id"] as string));
    expect([archived.statusCode, paramOf(archived)]).toEqual([422, "family_id"]);
  });
});

describe("who may change the catalog (T6, T7)", () => {
  it("is Studio's admin alone, refused before anything is looked up", async () => {
    const parent = await family();
    const id = parent["id"] as string;
    for (const token of [support.access, finance.access, shopper.access]) {
      expect((await createFamily(familyBody(), randomUUID(), token)).statusCode).toBe(403);
      expect((await createVariant(variantBody(id), randomUUID(), token)).statusCode).toBe(403);
      expect((await save(id, { title: "Autre" }, 1, token)).statusCode).toBe(403);
      expect((await discard(id, 1, randomUUID(), token)).statusCode).toBe(403);
      expect((await studioRead(id, token)).statusCode).toBe(403);
      expect((await list({}, token)).statusCode).toBe(403);
      expect((await discard(`prd_${randomUUID().slice(0, 8)}`, 1, null, token)).statusCode).toBe(403);
    }
    expect((await studioRead(id, "")).statusCode).toBe(401);
  });

  it("answers an unknown entry as missing, before a missing header", async () => {
    const guessed = `prd_${randomUUID().slice(0, 8)}`;
    expect((await studioRead(guessed)).statusCode).toBe(404);
    expect((await save(guessed, { title: "Autre" }, null)).statusCode).toBe(404);
    expect((await discard(guessed, 1, null)).statusCode).toBe(404);
    expect((await discard(guessed, 1)).statusCode).toBe(404);
    expect((await publicRead(guessed)).statusCode).toBe(404);
  });
});

describe("saving an entry's next version (saveCatalogVersion)", () => {
  it("saves the draft again under the entry's version, and marks it ready for review", async () => {
    const made = await family();
    const id = made["id"] as string;
    const missing = await save(id, { title: "Smart TV 43" }, null);
    expect([missing.statusCode, paramOf(missing)]).toEqual([422, "If-Match"]);
    const saved = await save(id, { title: `Smart TV 43 pouces Full HD ${tag}`, ready_for_review: true }, 1);
    expect(saved.statusCode).toBe(200);
    expect(saved.json<Json>()).toMatchObject({
      state: "review",
      version: 2,
      updated_at: now(),
      draft: { number: 1, title: `Smart TV 43 pouces Full HD ${tag}`, ready_for_review: true, aliases: ["télé 43"] },
    });
    const stale = await save(id, { title: "Autre" }, 1);
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      2,
    ]);
    const back = await save(id, { ready_for_review: false }, 2);
    expect(back.json<Json>()).toMatchObject({ state: "draft", version: 3, draft: { ready_for_review: false } });
    const events = await kit.sql`
      SELECT 1 FROM app.audit_event WHERE action = 'catalog_entry.save' AND target_id = ${id}`;
    expect(events).toHaveLength(2);
  });

  it("refuses a field its kind doesn't hold, and, before publication, a variant neither exact nor generic", async () => {
    const parent = await family();
    const id = parent["id"] as string;
    for (const [payload, param] of [
      [{ brand: "Écranor" }, "brand"],
      [{ pack: { count: 2 } }, "pack"],
      [{ conditions: ["new"] }, "conditions"],
      [{ gtin: "06123456789012" }, "gtin"],
    ] as const) {
      const answer = await save(id, payload, 1);
      expect([answer.statusCode, paramOf(answer)]).toEqual([422, param]);
    }
    const made = await variant(id);
    const variantId = made["id"] as string;
    const keys = await save(variantId, { required_attribute_keys: ["wifi"] }, 1);
    expect([keys.statusCode, paramOf(keys)]).toEqual([422, "required_attribute_keys"]);
    const generic = await save(variantId, { generic: true }, 1);
    expect([generic.statusCode, paramOf(generic)]).toEqual([422, "brand"]);
    // Before its first publication every field may change: here it becomes another model.
    const renamed = await save(variantId, { model: "43EX2", pack: { count: 2 } }, 1);
    expect(renamed.json<Json>()).toMatchObject({ version: 2, draft: { model: "43EX2", pack: { count: 2 } } });
  });

  it("starts the next draft from the published version, which stays as it was", async () => {
    const parent = await family();
    const made = await variant(parent["id"] as string);
    const id = made["id"] as string;
    const version = await plantPublication(id);
    const read = (await studioRead(id)).json<Json>();
    expect(read).toMatchObject({
      state: "published",
      version,
      published: { number: 1, title: `Écranor 43EX1 · 43 pouces ${tag}` },
    });
    expect(read["draft"]).toBeUndefined();
    const saved = await save(id, { aliases: ["écranor 43", "tv écranor"] }, version);
    expect(saved.statusCode).toBe(200);
    expect(saved.json<Json>()).toMatchObject({
      state: "published",
      published: { number: 1, aliases: ["écranor 43"] },
      draft: { number: 2, aliases: ["écranor 43", "tv écranor"], ready_for_review: false, brand: "Écranor" },
    });
  });

  it("refuses a material change once published, naming the field: it's a new entry (CAT-07)", async () => {
    const parent = await family();
    const made = await variant(parent["id"] as string, { conditions: ["new", "used"] });
    const id = made["id"] as string;
    const version = await plantPublication(id);
    for (const [payload, param] of [
      [{ brand: "Autre" }, "brand"],
      [{ model: "43EX2" }, "model"],
      [{ grade: "Extra" }, "grade"],
      [{ pack: { count: 2 } }, "pack"],
      [{ attributes: [size(50), fullHd] }, "attributes"],
      [{ attributes: [size(43)] }, "attributes"],
      [{ conditions: ["new"] }, "conditions"],
    ] as const) {
      const answer = await save(id, payload, version);
      expect([answer.statusCode, codeOf(answer), paramOf(answer)]).toEqual([422, "MATERIAL_CHANGE", param]);
    }
    const generic = await save(id, { generic: true }, version);
    expect([codeOf(generic), paramOf(generic)]).toEqual(["MATERIAL_CHANGE", "generic"]);
    const familyVersion = await plantPublication(parent["id"] as string);
    const keys = await save(
      parent["id"] as string,
      { required_attribute_keys: ["ecran_pouces", "wifi"] },
      familyVersion,
    );
    expect([codeOf(keys), paramOf(keys)]).toEqual(["MATERIAL_CHANGE", "required_attribute_keys"]);
  });

  it("takes spelling, aliases, a barcode, a newly verified attribute and a newly allowed condition (cat §8.2)", async () => {
    const parent = await family();
    const made = await variant(parent["id"] as string);
    const id = made["id"] as string;
    const version = await plantPublication(id);
    const saved = await save(
      id,
      {
        title: `Écranor 43EX1 · 43 pouces · Wi-Fi ${tag}`,
        gtin: "06123456789012",
        attributes: [size(43), fullHd, wifi(true)],
        conditions: ["new", "used"],
      },
      version,
    );
    expect(saved.statusCode).toBe(200);
    expect(saved.json<Json>()["draft"]).toMatchObject({
      number: 2,
      gtin: "06123456789012",
      conditions: ["new", "used"],
      attributes: [
        { key: "ecran_pouces", display: "43 pouces" },
        { key: "wifi", label: "Wi-Fi", display: "Oui", value: true },
        { key: "resolution", display: "Full HD" },
      ],
    });
  });

  it("follows the latest published schema when what it states fits, else the version it started from", async () => {
    const cat = await category([SCREEN, WIFI, RESOLUTION]);
    const parent = await family({ category_id: cat });
    const made = await variant(parent["id"] as string);
    const id = made["id"] as string;
    // Version 2 adds HDR: the draft moves to it and may state it.
    const withHdr = await nextSchema(cat, [SCREEN, WIFI, RESOLUTION, HDR]);
    const saved = await save(id, { attributes: [size(43), fullHd, { type: "boolean", key: "hdr", value: true }] }, 1);
    expect(saved.json<Json>()["draft"]).toMatchObject({ schema_version: withHdr });
    // Version 3 leaves resolution out: the draft states it, so it stays on version 2.
    await nextSchema(cat, [SCREEN, WIFI, HDR]);
    const kept = await save(id, { title: `Écranor 43EX1 ${tag}` }, 2);
    expect(kept.json<Json>()["draft"]).toMatchObject({ schema_version: withHdr });
    const unknown = await save(id, { attributes: [size(43), { type: "boolean", key: "bluetooth", value: true }] }, 3);
    expect([unknown.statusCode, paramOf(unknown)]).toEqual([422, "attributes"]);
  });

  it("answers STATE_CONFLICT on an archived entry", async () => {
    const made = await family();
    const id = made["id"] as string;
    expect((await discard(id, 1)).statusCode).toBe(201);
    const answer = await save(id, { title: "Autre" }, 2);
    expect([answer.statusCode, codeOf(answer)]).toEqual([409, "STATE_CONFLICT"]);
  });

  it("lets one of two saves under one version through, and refuses the other (T54)", async () => {
    const made = await family();
    const id = made["id"] as string;
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${id} FOR NO KEY UPDATE`;
      started.push(save(id, { title: "Premier" }, 1), save(id, { title: "Second" }, 1));
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FROM app.catalog_entry WHERE id = %FOR NO KEY UPDATE%'
            AND pid <> pg_catalog.pg_backend_pid()`;
        if ((row?.waiting ?? 0) >= 2) break;
        if (look === 250) throw new Error("entries: the saves never waited on the entry");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    const answers = await Promise.all(started);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    expect(answers.find((answer) => answer.statusCode === 409)?.json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 2,
    });
  });
});

describe("discarding a draft (discardCatalogDraft)", () => {
  it("refuses a family never published while it has variants not archived, then takes it once they're gone", async () => {
    const parent = await family();
    const familyId = parent["id"] as string;
    const child = await variant(familyId);
    const childId = child["id"] as string;
    const refused = await discard(familyId, 1);
    expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
    expect((await discard(childId, 1)).statusCode).toBe(201);
    const taken = await discard(familyId, 1);
    expect(taken.statusCode).toBe(201);
    expect(taken.json<Json>()).toMatchObject({ state: "archived" });
  });

  it("makes a variant's creation wait for its family's discard, then refuse it", async () => {
    const parent = await family();
    const familyId = parent["id"] as string;
    let answer: Promise<LightMyRequestResponse> | undefined;
    // The discard's order, held: the family's row, then its draft and its archive.
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${familyId} FOR NO KEY UPDATE`;
      answer = createVariant(variantBody(familyId));
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FROM app.catalog_entry%FOR SHARE%'
            AND pid <> pg_catalog.pg_backend_pid()`;
        if ((row?.waiting ?? 0) >= 1) break;
        if (look === 250) throw new Error("entries: the creation never waited on its family");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await tx`UPDATE app.catalog_version SET state = 'discarded' WHERE entry_id = ${familyId} AND state = 'draft'`;
      await tx`UPDATE app.catalog_entry SET archived_at = now(), updated_at = now(), version = version + 1
               WHERE id = ${familyId}`;
    });
    const refused = await (answer ?? Promise.reject(new Error("entries: no creation started")));
    expect([refused.statusCode, refused.json<Json>()["param"]]).toEqual([422, "family_id"]);
    expect(await kit.sql`SELECT 1 FROM app.catalog_entry WHERE family_id = ${familyId}`).toHaveLength(0);
  });

  it("keeps a published entry's published version, and archives one never published, which no public read finds", async () => {
    const parent = await family();
    const made = await variant(parent["id"] as string);
    const id = made["id"] as string;
    const version = await plantPublication(id);
    expect((await save(id, { title: "Brouillon" }, version)).statusCode).toBe(200);
    const key = randomUUID();
    const answer = await discard(id, version + 1, key);
    expect(answer.statusCode).toBe(201);
    const kept = answer.json<Json>();
    expect(kept).toMatchObject({ state: "published", version: version + 2, published: { number: 1 } });
    expect(kept["draft"]).toBeUndefined();
    expect(kept["archived_at"]).toBeUndefined();
    expect((await discard(id, version + 1, key)).json<Json>()).toEqual(kept);
    const none = await discard(id, version + 2);
    expect([none.statusCode, codeOf(none)]).toEqual([409, "STATE_CONFLICT"]);

    const never = await family();
    const neverId = never["id"] as string;
    const stale = await discard(neverId, 2);
    expect([stale.statusCode, codeOf(stale)]).toEqual([409, "VERSION_CONFLICT"]);
    const missing = await discard(neverId, 1, null);
    expect([missing.statusCode, paramOf(missing)]).toEqual([422, "Idempotency-Key"]);
    const archived = (await discard(neverId, 1)).json<Json>();
    expect(archived).toMatchObject({ state: "archived", version: 2, archived_at: now() });
    expect(archived["draft"]).toBeUndefined();
    expect(archived["published"]).toBeUndefined();
    expect((await publicRead(neverId)).statusCode).toBe(404);
    const [row] = await kit.sql<{ state: string }[]>`SELECT state FROM app.catalog_version WHERE entry_id = ${neverId}`;
    expect(row?.state).toBe("discarded");
  });
});

describe("Studio's catalog (listStudioCatalog)", () => {
  it("lists every entry by current title in French order, then id, page by page, filtered", async () => {
    const cat = await category();
    const sub = await places.category(true, cat, `Écrans ${tag}`);
    await kit.sql`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
                  VALUES (${sub.id}, 1, 'draft', ${kit.sql.json([SCREEN] as never)}, now(), ${admin.id})`;
    await publishSchema(sub.id, 1);
    const zeta = await family({ category_id: cat, title: `Zêta ${tag}`, aliases: ["tv zeta"] });
    const ecran = await family({ category_id: cat, title: `Écran ${tag}` });
    const alpha = await family({
      category_id: sub.id,
      title: `Alpha ${tag}`,
      attributes: [],
      required_attribute_keys: [],
    });
    const child = await variant(zeta["id"] as string, { title: `Brio ${tag}`, model: "BR-77" });
    await save(child["id"] as string, { ready_for_review: true, gtin: "06123456789012" }, 1);
    const all = await list({ category_id: cat });
    expect(all.statusCode).toBe(200);
    const titles = (page: LightMyRequestResponse) =>
      page.json<{ items: Json[] }>().items.map((item) => ((item["draft"] ?? item["published"]) as Json)["title"]);
    expect(titles(all)).toEqual([`Alpha ${tag}`, `Brio ${tag}`, `Écran ${tag}`, `Zêta ${tag}`]);
    const first = await list({ category_id: cat, limit: "2" });
    const cursor = first.json<Json>()["next_cursor"] as string;
    expect(titles(first)).toEqual([`Alpha ${tag}`, `Brio ${tag}`]);
    const second = await list({ category_id: cat, limit: "2", cursor });
    expect(titles(second)).toEqual([`Écran ${tag}`, `Zêta ${tag}`]);
    expect(second.json<Json>()["next_cursor"]).toBeUndefined();
    expect(titles(await list({ category_id: sub.id }))).toEqual([`Alpha ${tag}`]);
    expect(titles(await list({ category_id: cat, kind: "variant" }))).toEqual([`Brio ${tag}`]);
    expect(titles(await list({ category_id: cat, state: "review" }))).toEqual([`Brio ${tag}`]);
    expect(titles(await list({ family_id: zeta["id"] as string }))).toEqual([`Brio ${tag}`]);
    // By words, without accents or case, in titles, models, barcodes and aliases.
    expect(titles(await list({ category_id: cat, q: "ZETA" }))).toEqual([`Zêta ${tag}`]);
    expect(titles(await list({ category_id: cat, q: "tv zêta" }))).toEqual([`Zêta ${tag}`]);
    expect(titles(await list({ category_id: cat, q: "br 77" }))).toEqual([`Brio ${tag}`]);
    expect(titles(await list({ category_id: cat, q: "0612345678" }))).toEqual([]);
    expect(titles(await list({ category_id: cat, q: "06123456789012" }))).toEqual([`Brio ${tag}`]);
    expect(titles(await list({ category_id: cat, q: "…" }))).toEqual([]);
    expect(ecran["id"]).toBeDefined();
    expect(alpha["id"]).toBeDefined();
    const bad = await list({ cursor: `prd_${randomUUID().slice(0, 8)}` });
    expect([bad.statusCode, paramOf(bad)]).toEqual([422, "cursor"]);
  });

  it("finds a pack by its container, its size in either unit and its characteristics, whatever its title says", async () => {
    const memory = {
      type: "number",
      key: "memoire",
      label: "Mémoire",
      required: false,
      on_card: true,
      comparison: "at_least",
      unit: "Go",
    };
    const battery = { ...memory, key: "batterie", label: "Batterie", unit: "mAh" };
    const casing = {
      ...RESOLUTION,
      key: "coque",
      label: "Coque",
      choices: [
        { value: "true", label: "Pliante" },
        { value: "false", label: "Rigide" },
      ],
    };
    const cat = await category([SCREEN, WIFI, RESOLUTION, memory, battery, casing]);
    const parent = await family({ category_id: cat, title: `Gamme ${tag}`, attributes: [], aliases: [] });
    const make = async (title: string, more: Json) => {
      const made = await variant(parent["id"] as string, {
        title: `${title} ${tag}`,
        model: title,
        aliases: [],
        attributes: [size(43)],
        conditions: ["new"],
        ...more,
      });
      return made["id"] as string;
    };
    const pack = (value: number, unit: string, container?: string) => ({
      count: 1,
      size: { value, unit },
      ...(container === undefined ? {} : { container }),
    });
    const bag = await make("Aube", { pack: pack(25, "kg", "sac") });
    const quarter = await make("Brume", { pack: pack(250, "g", "boîte") });
    const small = await make("Cime", { pack: pack(0.5, "l", "bouteille") });
    const large = await make("Dune", { pack: pack(5, "l", "bidon") });
    const phone = await make("Étoile", {
      pack: { count: 1 },
      attributes: [
        size(6.5),
        wifi(true),
        fullHd,
        { type: "number", key: "memoire", value: 128 },
        { type: "number", key: "batterie", value: 10_000 },
        { type: "choice", key: "coque", value: "false" },
      ],
    });
    const plain = await make("Falaise", { pack: { count: 1 }, attributes: [size(43), wifi(false)] });
    const crate = await make("Givre", { pack: { ...pack(1.5, "l", "carton"), count: 12 } });
    const heavy = await make("Houle", { pack: pack(1000, "g", "paquet") });
    // Its pack said by its title alone.
    const titled = await make("Iris 13 · 40 kg", { pack: { count: 1 } });
    const found = async (q: string) => {
      const page = await list({ category_id: cat, kind: "variant", q });
      expect(page.statusCode, q).toBe(200);
      return page.json<{ items: Json[] }>().items.map((item) => item["id"]);
    };
    // Its container, and its size: the unit apart or joined, in its other unit, with a word of the title.
    expect(await found("SAC")).toEqual([bag]);
    expect(await found("sac 25 kg")).toEqual([bag]);
    expect(await found("25kg aube")).toEqual([bag]);
    expect(await found("25000 g")).toEqual([bag]);
    expect(await found("boite 250g")).toEqual([quarter]);
    expect(await found("0,25 kg")).toEqual([quarter]);
    expect(await found("0.25kg")).toEqual([quarter]);
    expect(await found("500 ml")).toEqual([small]);
    expect(await found("5000ml")).toEqual([large]);
    for (const q of ["1 kg", "1000 g", "1 000 g", "1\u202f000\u00a0g", "paquet 1 000g"])
      expect(await found(q), q).toEqual([heavy]);
    for (const q of ["40 kg", "40kg", "iris 13 40 kg"]) expect(await found(q), q).toEqual([titled]);
    // Its pack as Studio writes it.
    expect(await found("Sac de 25 kg")).toEqual([bag]);
    expect(await found("carton de 12 × 1,5 L")).toEqual([crate]);
    expect(await found("lot de 12")).toEqual([crate]);
    // A size is that size, never its number with another unit: 5 L isn't 0,5 L, nor 5 kg a bag of 25 kg.
    expect(await found("5 l")).toEqual([large]);
    expect(await found("5l")).toEqual([large]);
    expect(await found("0,5 L")).toEqual([small]);
    for (const q of ["5 kg", "25 g", "25g", "5 ml", "500 l", "1000 kg", "40 g"]) expect(await found(q), q).toEqual([]);
    // Its number alone finds it, a whole one.
    expect(await found("25")).toEqual([bag]);
    expect(await found("2")).toEqual([]);
    // Its characteristics by name and by value as the schema writes them; a yes or no, only when it's yes.
    expect(await found("full hd")).toEqual([phone]);
    expect(await found("mémoire 128 go")).toEqual([phone]);
    expect(await found("128go")).toEqual([phone]);
    for (const q of ["10 000 mAh", "10000 mah", "10000mAh"]) expect(await found(q), q).toEqual([phone]);
    expect(await found("6,5 pouces")).toEqual([phone]);
    expect(await found("wi-fi")).toEqual([phone]);
    expect(await found("coque rigide")).toEqual([phone]);
    expect(await found("full_hd")).toEqual([phone]);
    expect(await found("ecran 43 falaise")).toEqual([plain]);
    expect(await found("true")).toEqual([]);
    expect(await found("memoire 43")).toEqual([]);
    // Each word on its own or another: every one must be there.
    expect(await found("sac bidon")).toEqual([]);
  });
});

describe("the public read (getCatalogEntry)", () => {
  it("never shows a draft, and shows a published family with its published variants, by title", async () => {
    const parent = await family({ title: `Smart TV 43 pouces ${tag}` });
    const familyId = parent["id"] as string;
    expect((await publicRead(familyId)).statusCode).toBe(404);
    const exact = await variant(familyId, { title: `Zéphyr 43 ${tag}`, gtin: "06123456789012" });
    const other = await variant(familyId, { title: `Bravo 43 ${tag}`, model: "B43" });
    const drafted = await variant(familyId, { title: `Draft 43 ${tag}`, model: "D43" });
    await plantPublication(familyId);
    const exactAt = await plantPublication(exact["id"] as string);
    await plantPublication(other["id"] as string);
    expect((await publicRead(drafted["id"] as string)).statusCode).toBe(404);
    // A published variant's next draft waits unseen, in its family's list as in its own read.
    expect((await save(exact["id"] as string, { title: `Zéphyr 43 brouillon ${tag}` }, exactAt)).statusCode).toBe(200);
    const read = await publicRead(familyId);
    expect(read.statusCode).toBe(200);
    expect(read.json<Json>()).toEqual({
      kind: "family",
      id: familyId,
      title: `Smart TV 43 pouces ${tag}`,
      attributes: [
        { type: "number", key: "ecran_pouces", label: "Écran", display: "43 pouces", on_card: true, value: 43 },
      ],
      status: "published",
      version: 1,
      category_id: televisions,
      schema_version: 1,
      required_attribute_keys: ["ecran_pouces"],
      variants: [
        expect.objectContaining({ id: other["id"], title: `Bravo 43 ${tag}`, model: "B43" }) as Json,
        expect.objectContaining({ id: exact["id"], title: `Zéphyr 43 ${tag}`, brand: "Écranor" }) as Json,
      ],
    });
    const one = (await publicRead(exact["id"] as string)).json<Json>();
    expect(one).toEqual({
      kind: "variant",
      id: exact["id"],
      title: `Zéphyr 43 ${tag}`,
      attributes: [
        { type: "number", key: "ecran_pouces", label: "Écran", display: "43 pouces", on_card: true, value: 43 },
        {
          type: "choice",
          key: "resolution",
          label: "Résolution",
          display: "Full HD",
          on_card: false,
          value: "full_hd",
        },
      ],
      brand: "Écranor",
      model: "43EX1",
      generic: false,
      pack: { count: 1 },
      status: "published",
      version: 1,
      category_id: televisions,
      schema_version: 1,
      family: { id: familyId, title: `Smart TV 43 pouces ${tag}` },
      conditions: ["new"],
    });
    // No alias, barcode, operator or draft reaches the public read.
    expect(JSON.stringify(one)).not.toMatch(/écranor 43|06123456789012|Awa Studio|saved_|brouillon/u);
    expect(JSON.stringify(read.json<Json>())).not.toMatch(/brouillon/u);
    // An archived variant reads alone, as archived, and leaves its family's list.
    await kit.sql`UPDATE app.catalog_entry SET archived_at = now(), updated_at = now(), version = version + 1
                  WHERE id = ${other["id"] as string}`;
    expect((await publicRead(other["id"] as string)).json<Json>()).toMatchObject({ status: "archived" });
    const after = (await publicRead(familyId)).json<{ variants: Json[] }>();
    expect(after.variants.map((item) => item["id"])).toEqual([exact["id"]]);
  });

  it("shows a published version while a draft of the next waits, and an archived entry as archived", async () => {
    const parent = await family();
    const familyId = parent["id"] as string;
    const version = await plantPublication(familyId);
    await save(familyId, { title: `Brouillon secret ${tag}` }, version);
    const read = (await publicRead(familyId)).json<Json>();
    expect(read).toMatchObject({ title: `Smart TV 43 pouces ${tag}`, status: "published" });
    await kit.sql`UPDATE app.catalog_entry SET archived_at = now(), updated_at = now(), version = version + 1
                  WHERE id = ${familyId}`;
    expect((await publicRead(familyId)).json<Json>()).toMatchObject({ status: "archived", version: 1 });
  });
});

describe("outside dev (FQ56)", () => {
  it("refuses the placeholder, naming the image", async () => {
    const prod = makeKit({ environment: "prod" });
    try {
      const prodAdmin = await operator(prod, "admin");
      prod.clock.advance(1_000);
      const answer = await call(prod, "POST", "/v1/studio/catalog-families", prodAdmin.access, {
        payload: familyBody({ image: { source: "placeholder" } }),
        headers: { "idempotency-key": randomUUID() },
      });
      expect([answer.statusCode, paramOf(answer)]).toEqual([422, "image"]);
    } finally {
      await prod.close();
    }
  });
});
