// Publishing and archiving catalog entries through the API (previewCatalogPublish,
// publishCatalogEntry, previewCatalogArchive, archiveCatalogEntry; and Studio's accept joining a
// family; cat §2.3, §3.2, §11.1; spec §19, §26; S02; ADR-044, ADR-051; T1, T7, T24, T54, T55, T64,
// T72; CAT-10; docs/plans/stage-2-catalog.md section 3): the checks, a publication with its Stage 1
// row found at once, the duplicates an operator can and can't resolve, an archive from its preview,
// and the races with real connections.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { Sql, TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, uid } from "../geography/places.ts";
import { shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { plantVariant } from "./variants.ts";

const kit = makeKit();
const places = new Places(kit);
let admin: { access: string; id: string };
let other: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };
let shopper: { access: string };
let boutique: Shop;
let manager: Person;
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
const ATTRIBUTES = [SCREEN, WIFI, RESOLUTION];

const size = (value: number) => ({ type: "number", key: "ecran_pouces", value });
const wifi = (value: boolean) => ({ type: "boolean", key: "wifi", value });
const fullHd = { type: "choice", key: "resolution", value: "full_hd" };
const PLACEHOLDER = { source: "placeholder" };

/** A category, offered, with `attributes` published as its schema's version 1; its id. */
async function category(attributes: unknown[] = ATTRIBUTES): Promise<string> {
  const made = await places.category(true, undefined, `Téléviseurs ${tag} ${randomUUID().slice(0, 6)}`);
  await kit.sql`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
                VALUES (${made.id}, 1, 'draft', ${kit.sql.json(attributes)}, now(), ${admin.id})`;
  await kit.sql`UPDATE app.category_schema SET state = 'published', published_at = now(), published_by = ${admin.id}
                WHERE category_id = ${made.id} AND number = 1`;
  return made.id;
}

/** The category's next schema version, published at once, as `publishCategorySchema` writes it. */
async function nextSchema(sql: Sql | TransactionSql, id: string) {
  await sql`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
            SELECT ${id}, max(number) + 1, 'draft', ${sql.json(ATTRIBUTES)}, now(), ${admin.id}
            FROM app.category_schema WHERE category_id = ${id}`;
  await sql`UPDATE app.category_schema SET state = 'published', published_at = now(), published_by = ${admin.id}
            WHERE category_id = ${id} AND state = 'draft'`;
  await sql`UPDATE app.category SET version = version + 1 WHERE id = ${id}`;
}

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  other = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
  shopper = await buyer(kit);
  await kit.sql`UPDATE app.app_user SET display_name = 'Awa Studio' WHERE id = ${admin.id}`;
  televisions = await category();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  boutique = await shop(kit, zone.id, [televisions]);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

function post(url: string, payload: Json | undefined, headers: Record<string, string>, token: string | undefined) {
  kit.clock.advance(1_000);
  return call(kit, "POST", url, token, { ...(payload === undefined ? {} : { payload }), headers });
}

const keyed = (key: string | null): Record<string, string> => (key === null ? {} : { "idempotency-key": key });

async function made(url: string, payload: Json): Promise<Json> {
  const answer = await post(url, payload, keyed(randomUUID()), admin.access);
  if (answer.statusCode !== 201) throw new Error(`publish: ${url} answered ${answer.body}`);
  return answer.json<Json>();
}

/** A family, as a draft with dev's placeholder, in `categoryId`. */
const family = (overrides: Json = {}, categoryId = televisions) =>
  made("/v1/studio/catalog-families", {
    category_id: categoryId,
    title: `Smart TV ${tag} ${randomUUID().slice(0, 6)}`,
    attributes: [size(43)],
    required_attribute_keys: ["ecran_pouces"],
    aliases: [],
    image: PLACEHOLDER,
    ...overrides,
  });

/** An exact variant, as a draft with dev's placeholder, in `familyId`. */
const variant = (familyId: string, overrides: Json = {}) =>
  made("/v1/studio/catalog-variants", {
    family_id: familyId,
    title: `Écranor ${randomUUID().slice(0, 6)} · 43 pouces ${tag}`,
    brand: "Écranor",
    model: `EX${randomUUID().slice(0, 6)}`,
    generic: false,
    pack: { count: 1 },
    attributes: [size(43), wifi(true), fullHd],
    conditions: ["new"],
    aliases: [],
    image: PLACEHOLDER,
    ...overrides,
  });

function save(id: string, payload: Json, version: number) {
  kit.clock.advance(1_000);
  return call(kit, "PUT", `/v1/studio/catalog-entries/${id}/draft`, admin.access, {
    payload,
    headers: { "if-match": `"${String(version)}"` },
  });
}

const preview = (id: string, token = admin.access) =>
  call(kit, "GET", `/v1/studio/catalog-entries/${id}/publish-preview`, token);

interface Publication {
  readonly key?: string | null;
  readonly token?: string;
  readonly notDuplicates?: string[];
  readonly reason?: string;
  readonly version?: number | null;
}

/** Publishes the entry's draft `number`, under `version` (the entry's, read) unless told otherwise. */
function publish(id: string, number: number, version: number, options: Publication = {}) {
  const headers = {
    ...keyed(options.key === undefined ? randomUUID() : options.key),
    ...(options.version === null ? {} : { "if-match": `"${String(options.version ?? version)}"` }),
  };
  return post(
    `/v1/studio/catalog-entries/${id}/publications`,
    {
      draft_number: number,
      ...(options.notDuplicates === undefined ? {} : { not_duplicate_ids: options.notDuplicates }),
      ...(options.reason === undefined ? {} : { reason: options.reason }),
    },
    headers,
    options.token ?? admin.access,
  );
}

/** Publishes the entry's draft as read, and answers the entry as Studio reads it after. */
async function published(entry: Json, options: Publication = {}): Promise<Json> {
  const draft = entry["draft"] as Json;
  const answer = await publish(entry["id"] as string, draft["number"] as number, entry["version"] as number, options);
  if (answer.statusCode !== 201) throw new Error(`publish: publishing answered ${answer.body}`);
  return answer.json<Json>();
}

const archivePreview = (entryId: string, token = admin.access) =>
  post("/v1/studio/catalog-archive-previews", { entry_id: entryId }, {}, token);

const archive = (previewId: string, key: string | null = randomUUID(), token = admin.access, reason = "Retiré") =>
  post("/v1/studio/catalog-archives", { preview_id: previewId, reason }, keyed(key), token);

const studioRead = (id: string) => call(kit, "GET", `/v1/studio/catalog-entries/${id}`, admin.access);
const publicRead = (id: string) => call(kit, "GET", `/v1/catalog/entries/${id}`, undefined);
const stageOneRead = (id: string) => call(kit, "GET", `/v1/catalog/variants/${id}`, shopper.access);
/** The variants the catalog's search finds for `q`. */
const found = async (q: string) =>
  (
    await kit.app.inject({
      method: "GET",
      url: "/v1/catalog/entries",
      query: { q, category_id: televisions, kind: "variant" },
    })
  )
    .json<{ items: Json[] }>()
    .items.map((item) => item["id"]);

/** A word of letters alone, new each time, that a search finds whole. */
const word = (start: string) => `${start}${randomUUID().replace(/[^a-f]/gu, "")}`;

/** A variant's Stage 1 search text, which Studio's possible duplicates read (studio-catalog.ts). */
async function searchTextOf(id: string): Promise<string | undefined> {
  const [row] = await kit.sql<{ search_text: string }[]>`SELECT search_text FROM app.variant WHERE id = ${id}`;
  return row?.search_text;
}

const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
const paramOf = (answer: LightMyRequestResponse) => answer.json<Json>()["param"];
const failedOf = (answer: LightMyRequestResponse) => answer.json<Json>()["failed_checks"];
const checksOf = (answer: LightMyRequestResponse): Record<string, unknown> =>
  Object.fromEntries(
    (answer.json<Json>()["checks"] as Json[]).map((each): [string, unknown] => [
      each["check"] as string,
      each["passed"],
    ]),
  );

const ALL_PASS = {
  schema: true,
  required_attributes: true,
  image: true,
  duplicates: true,
  conditions: true,
  family: true,
};

/** The entry's outbox events, in order. */
async function events(id: string) {
  return kit.sql<{ event_type: string; aggregate_version: number; payload: Json }[]>`
    SELECT event_type, aggregate_version, payload FROM app.outbox_event
    WHERE aggregate_type = 'catalog_entry' AND aggregate_id = ${id} ORDER BY aggregate_version`;
}

async function audits(id: string) {
  return kit.sql<{ action: string; reason: string | null; actor_id: string }[]>`
    SELECT action, reason, actor_id FROM app.audit_event
    WHERE target_type = 'catalog_entry' AND target_id = ${id} ORDER BY occurred_at, action`;
}

async function stageOneVariant(id: string) {
  const [row] = await kit.sql<
    { label: string; brand: string | null; status: string; version: number; equivalence_key: string; specs: Json[] }[]
  >`SELECT label, brand, status, version, equivalence_key, specs FROM app.variant WHERE id = ${id}`;
  return row;
}

/** Waits until `count` connections wait on a lock in a statement like `pattern`. */
async function waiting(pattern: string, what: string, count = 1): Promise<void> {
  for (let look = 0; ; look += 1) {
    const [row] = await kit.sql<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
      WHERE wait_event_type = 'Lock' AND query LIKE ${pattern}`;
    if ((row?.waiting ?? 0) >= count) return;
    if (look === 250) throw new Error(`publish: ${what} never waited`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("checking a draft before publishing (previewCatalogPublish)", () => {
  it("passes every check of a complete family, and shows its card as the public read will", async () => {
    const entry = await family({ aliases: ["télé intelligente"] });
    const answer = await preview(entry["id"] as string);
    expect(answer.statusCode).toBe(200);
    const body = answer.json<Json>();
    expect(checksOf(answer)).toEqual(ALL_PASS);
    expect(body).toMatchObject({
      entry_id: entry["id"],
      draft_number: 1,
      publishable: true,
      duplicates: [],
      card: {
        kind: "family",
        id: entry["id"],
        title: (entry["draft"] as Json)["title"],
        status: "published",
        version: 1,
        category_id: televisions,
        schema_version: 1,
        required_attribute_keys: ["ecran_pouces"],
        variants: [],
        attributes: [
          { type: "number", key: "ecran_pouces", label: "Écran", display: "43 pouces", on_card: true, value: 43 },
        ],
      },
    });
    // The card is what buyers will read: never an alias.
    expect(JSON.stringify(body["card"])).not.toContain("télé intelligente");
    // Nothing was written.
    expect((await studioRead(entry["id"] as string)).json<Json>()).toMatchObject({ state: "draft", version: 1 });
    expect(await events(entry["id"] as string)).toEqual([]);
  });

  it("answers an entry with no draft, or an archived one, STATE_CONFLICT, and one that isn't there as none", async () => {
    const entry = await published(await family());
    expect([(await preview(entry["id"] as string)).statusCode, codeOf(await preview(entry["id"] as string))]).toEqual([
      409,
      "STATE_CONFLICT",
    ]);
    const missing = await preview(uid("prd"));
    expect([missing.statusCode, codeOf(missing)]).toEqual([404, "NOT_FOUND"]);
  });

  it("is Studio admin's alone", async () => {
    const entry = await family();
    const id = entry["id"] as string;
    for (const token of [support.access, finance.access]) {
      const answer = await preview(id, token);
      expect([answer.statusCode, codeOf(answer)]).toEqual([403, "FORBIDDEN"]);
    }
    expect((await preview(id, shopper.access)).statusCode).toBe(403);
    expect((await preview(id, "")).statusCode).toBe(401);
  });
});

describe("publishing (publishCatalogEntry)", () => {
  it("publishes a family, then its variant, each with its Stage 1 row found at once", async () => {
    const draft = await family();
    const familyId = draft["id"] as string;
    const title = (draft["draft"] as Json)["title"] as string;
    const fam = await published(draft, { reason: "Gamme vérifiée" });
    expect(fam).toMatchObject({ id: familyId, state: "published", version: 2, published: { number: 1, title } });
    expect(fam["draft"]).toBeUndefined();
    expect((fam["published"] as Json)["published_by"]).toEqual({ user_id: admin.id, display_name: "Awa Studio" });
    const [product] = await kit.sql<{ name: string; name_key: string; category_id: string }[]>`
      SELECT name, name_key, category_id FROM app.product WHERE id = ${familyId}`;
    expect(product).toMatchObject({ name: title, category_id: televisions });
    expect(await events(familyId)).toEqual([
      {
        event_type: "catalog_entry.published",
        aggregate_version: 2,
        payload: { entry_id: familyId, kind: "family", category_id: televisions, number: 1 },
      },
    ]);
    expect(await audits(familyId)).toEqual([
      { action: "catalog_entry.create", reason: null, actor_id: admin.id },
      { action: "catalog_entry.publish", reason: "Gamme vérifiée", actor_id: admin.id },
    ]);
    expect((await publicRead(familyId)).json<Json>()).toMatchObject({ kind: "family", title, status: "published" });

    const second = await variant(familyId, { title: `Écranor 43EX1 · 43 pouces ${tag}`, model: "43EX1" });
    const variantId = second["id"] as string;
    const card = await preview(variantId);
    expect(checksOf(card)).toEqual(ALL_PASS);
    expect(card.json<Json>()["card"]).toMatchObject({ kind: "variant", family: { id: familyId, title } });
    const made = await published(second);
    expect(made).toMatchObject({ state: "published", version: 2 });
    const row = await stageOneVariant(variantId);
    expect(row).toMatchObject({
      label: `Écranor 43EX1 · 43 pouces ${tag}`,
      brand: "Écranor",
      status: "active",
      version: 1,
      specs: [
        { key: "ecran_pouces", label: "Écran", value: "43 pouces" },
        { key: "wifi", label: "Wi-Fi", value: "Oui" },
        { key: "resolution", label: "Résolution", value: "Full HD" },
      ],
    });
    // The equivalence key is Stage 1's with the model after it (docs/plans/stage-2-catalog.md 3.3).
    const key = JSON.parse(row?.equivalence_key ?? "[]") as unknown[];
    expect(key).toHaveLength(7);
    expect(key.at(-1)).toBe("43ex1");
    expect(made["equivalence_key"]).toBe(row?.equivalence_key);
    // Exact lookup and registration work at once (cat §3.2): the catalog's search and Stage 1's read find it.
    expect(await found(`Écranor 43EX1 ${tag}`)).toContain(variantId);
    expect((await stageOneRead(variantId)).json<Json>()).toMatchObject({
      id: variantId,
      product_id: familyId,
      product_name: title,
      status: "active",
    });
    const listed = (await publicRead(familyId)).json<Json>()["variants"] as Json[];
    expect(listed.map((each) => each["id"])).toEqual([variantId]);
  });

  it("follows a variant's title with Stage 1's label at a later publication, and keeps the family's first name", async () => {
    const fam = await published(await family());
    const familyId = fam["id"] as string;
    const firstName = (fam["published"] as Json)["title"] as string;
    const one = await published(await variant(familyId));
    const id = one["id"] as string;
    const before = await stageOneVariant(id);
    const renamed = `Écranor corrigé ${randomUUID().slice(0, 6)} ${tag}`;
    const saved = (await save(id, { title: renamed }, one["version"] as number)).json<Json>();
    const again = await published(saved);
    expect(again).toMatchObject({ version: 4, published: { number: 2, title: renamed } });
    expect(await stageOneVariant(id)).toMatchObject({
      label: renamed,
      version: 2,
      equivalence_key: before?.equivalence_key,
      specs: before?.specs,
    });
    expect((await events(id)).map((event) => [event.aggregate_version, event.payload["number"]])).toEqual([
      [2, 1],
      [4, 2],
    ]);
    // The first published version stays for the snapshots that name it (T72).
    const [versions] = await kit.sql<{ published: number }[]>`
      SELECT count(*)::int AS published FROM app.catalog_version WHERE entry_id = ${id} AND state = 'published'`;
    expect(versions?.published).toBe(2);
    // A family's later title stays out of Stage 1's product name (product_kept); the catalog reads it.
    const famSaved = (await save(familyId, { title: `Gamme renommée ${tag}` }, fam["version"] as number)).json<Json>();
    await published(famSaved);
    const [product] = await kit.sql<{ name: string }[]>`SELECT name FROM app.product WHERE id = ${familyId}`;
    expect(product?.name).toBe(firstName);
    expect((await publicRead(familyId)).json<Json>()["title"]).toBe(`Gamme renommée ${tag}`);
  });

  it("moves Stage 1's search text with a new title, and refuses a new title another variant holds", async () => {
    const fam = await published(await family());
    const familyId = fam["id"] as string;
    const old = word("ancien");
    const tv = await published(await variant(familyId, { title: `Écranor ${old} · 43 pouces ${tag}` }));
    const id = tv["id"] as string;
    expect(await searchTextOf(id)).toContain(old);
    expect(await found(old)).toContain(id);
    // A correction that keeps the title touches no Stage 1 row.
    const kept = (await save(id, { aliases: ["télé du salon"] }, tv["version"] as number)).json<Json>();
    const same = await published(kept);
    expect(await stageOneVariant(id)).toMatchObject({ version: 1 });
    const fresh = word("nouveau");
    const title = `Écranor ${fresh} · 43 pouces ${tag}`;
    const saved = (await save(id, { title }, same["version"] as number)).json<Json>();
    await published(saved);
    expect(await stageOneVariant(id)).toMatchObject({ label: title, version: 2 });
    expect(await searchTextOf(id)).toContain(fresh);
    expect(await searchTextOf(id)).not.toContain(old);
    expect(await found(fresh)).toContain(id);
    expect(await found(old)).not.toContain(id);
    // Another variant renamed to that title: Stage 1's active label is taken, whatever the operator says.
    const other = await published(await variant(familyId));
    const otherId = other["id"] as string;
    const clash = (await save(otherId, { title }, other["version"] as number)).json<Json>();
    const view = await preview(otherId);
    expect(checksOf(view)).toEqual({ ...ALL_PASS, duplicates: false });
    expect((view.json<Json>()["duplicates"] as Json[]).map((ref) => ref["id"])).toEqual([id]);
    const refused = await publish(otherId, 2, clash["version"] as number);
    expect([refused.statusCode, failedOf(refused)]).toEqual([409, ["duplicates"]]);
    expect(await stageOneVariant(otherId)).toMatchObject({ version: 1 });
  });

  it("names each failed check with CATALOG_CHECKS_FAILED and writes nothing", async () => {
    const fam = await published(await family());
    const familyId = fam["id"] as string;
    const expectRefused = async (entry: Json, checks: string[]) => {
      const id = entry["id"] as string;
      const answer = await publish(id, (entry["draft"] as Json)["number"] as number, entry["version"] as number);
      expect([answer.statusCode, codeOf(answer), failedOf(answer)]).toEqual([409, "CATALOG_CHECKS_FAILED", checks]);
      const view = await preview(id);
      expect(view.json<Json>()["publishable"]).toBe(false);
      for (const check of checks) expect(checksOf(view)[check]).toBe(false);
      expect((await studioRead(id)).json<Json>()).toMatchObject({ version: entry["version"] });
      expect(await events(id)).toEqual([]);
      expect(await stageOneVariant(id)).toBeUndefined();
    };
    // `image`: no placeholder and no image (a library image's case is in images.test.ts).
    await expectRefused(await variant(familyId, { image: undefined }), ["image"]);
    // `family`: another value than the family's, and a family never published.
    await expectRefused(await variant(familyId, { attributes: [size(50), wifi(true)] }), ["family"]);
    const unpublished = (await family())["id"] as string;
    await expectRefused(await variant(unpublished), ["family"]);
    // `required_attributes`: the family's required key unstated (and the schema's screen too).
    const loose = await published(await family({ attributes: [], required_attribute_keys: ["wifi"] }));
    await expectRefused(await variant(loose["id"] as string, { attributes: [size(43)] }), ["required_attributes"]);
    // `schema`: a newer schema version published since the draft was saved.
    const own = await category();
    const ownFamily = await published(await family({}, own));
    const stale = await variant(ownFamily["id"] as string);
    await nextSchema(kit.sql, own);
    await expectRefused(stale, ["schema"]);
    // Saving again moves the draft to the latest version, and it publishes.
    const moved = (await save(stale["id"] as string, { aliases: ["à jour"] }, stale["version"] as number)).json<Json>();
    expect((moved["draft"] as Json)["schema_version"]).toBe(2);
    expect((await published(moved))["state"]).toBe("published");
  });

  it("lists a probable duplicate, and publishes once the operator names it different", async () => {
    const first = await published(await family({ title: `Smart TV probable ${tag}` }));
    const firstId = first["id"] as string;
    const second = await family({ title: `Téléviseur connecté ${tag}`, aliases: [`smart-tv probable ${tag}`] });
    const id = second["id"] as string;
    const view = await preview(id);
    expect(checksOf(view)).toEqual({ ...ALL_PASS, duplicates: false });
    // A probable duplicate: the operator may name it different.
    expect(view.json<Json>()["duplicates"]).toEqual([
      { id: firstId, kind: "family", title: `Smart TV probable ${tag}`, nameable: true },
    ]);
    const refused = await publish(id, 1, 1);
    expect([refused.statusCode, failedOf(refused)]).toEqual([409, ["duplicates"]]);
    const stranger = await publish(id, 1, 1, { notDuplicates: [uid("prd")] });
    expect([stranger.statusCode, codeOf(stranger), paramOf(stranger)]).toEqual([
      422,
      "INVALID_REQUEST",
      "not_duplicate_ids",
    ]);
    expect((await publish(id, 1, 1, { notDuplicates: [firstId] })).statusCode).toBe(201);

    // A variant with the same exact attributes in another family is a probable duplicate too.
    const tv = await published(await variant(firstId, { brand: "Sahel", model: "S43" }));
    const twin = await variant(id, { brand: "SAHEL", model: "s-43", title: `Sahel S43 jumeau ${tag}` });
    const twinView = await preview(twin["id"] as string);
    expect(twinView.json<Json>()["duplicates"]).toEqual([
      { id: tv["id"], kind: "variant", title: (tv["published"] as Json)["title"], nameable: true },
    ]);
    expect((await publish(twin["id"] as string, 1, 1, { notDuplicates: [tv["id"] as string] })).statusCode).toBe(201);
  });

  it("publishes a brand without a model, and shows its probable duplicates (FQ158)", async () => {
    const fam = await published(await family({ title: `Télé de marque ${tag}` }));
    const familyId = fam["id"] as string;
    const brand = `Marque ${randomUUID().slice(0, 6)}`;
    const unmodelled = (overrides: Json = {}, inFamily = familyId) =>
      variant(inFamily, { brand, model: undefined, ...overrides });
    const first = await published(await unmodelled());
    const firstId = first["id"] as string;
    expect(first).toMatchObject({ published: { brand, generic: false } });
    expect((first["published"] as Json)["model"]).toBeUndefined();
    const shownFor = async (entry: Json) =>
      ((await preview(entry["id"] as string)).json<Json>()["duplicates"] as Json[]).map(({ id, nameable }) => ({
        id,
        nameable,
      }));
    // The same brand, pack and attributes: Stage 1 holds them as one product, so nobody may name them different.
    const twin = await unmodelled({ title: `Autre nom ${tag}` });
    expect(await shownFor(twin)).toEqual([{ id: firstId, nameable: false }]);
    // The same in another family, or with a model where the first has none: probable, and the operator decides.
    const other = await published(await family({ title: `Télé voisine ${tag}` }));
    expect(await shownFor(await unmodelled({}, other["id"] as string))).toEqual([{ id: firstId, nameable: true }]);
    expect(await shownFor(await unmodelled({ model: "M43" }))).toEqual([{ id: firstId, nameable: true }]);
    // The other way round: without a model, it may be any of its brand's that has one, until the operator says no.
    const modelled = await published(await unmodelled({ model: "M50", grade: "Pro" }));
    const plain = await unmodelled({ grade: "Pro" });
    expect(await shownFor(plain)).toEqual([{ id: modelled["id"], nameable: true }]);
    expect(await published(plain, { notDuplicates: [modelled["id"] as string] })).toMatchObject({ state: "published" });
    // Another pack, grade or stated attribute is another product.
    for (const apart of [
      { pack: { count: 2, container: "carton" } },
      { grade: "Premium" },
      { attributes: [size(43), wifi(false), fullHd] },
    ]) {
      expect(await shownFor(await unmodelled(apart))).toEqual([]);
    }
    // Once published, a model is never added (CAT-07): it's another product.
    const late = await save(firstId, { model: "M43" }, first["version"] as number);
    expect([late.statusCode, codeOf(late), paramOf(late)]).toEqual([422, "MATERIAL_CHANGE", "model"]);
  });

  it("refuses what Stage 1's catalog refuses, whatever the operator says", async () => {
    const first = await published(await family({ title: `Smart TV unique ${tag}` }));
    const firstId = first["id"] as string;
    // A family whose folded name is a product's of the category.
    const same = await family({ title: `SMART-TV UNIQUE ${tag}` });
    const view = await preview(same["id"] as string);
    // Probable, but Stage 1's product holds its name: not nameable.
    expect(view.json<Json>()["duplicates"]).toEqual([
      { id: firstId, kind: "family", title: `Smart TV unique ${tag}`, nameable: false },
    ]);
    const named = await publish(same["id"] as string, 1, 1, { notDuplicates: [firstId] });
    expect([named.statusCode, failedOf(named)]).toEqual([409, ["duplicates"]]);
    // A variant with another's equivalence key: its family, brand, model, pack and attributes.
    const tv = await published(await variant(firstId, { model: "K1" }));
    const copy = await variant(firstId, { model: "K1", title: `Autre titre K1 ${tag}` });
    const refused = await publish(copy["id"] as string, 1, 1, { notDuplicates: [tv["id"] as string] });
    expect([refused.statusCode, failedOf(refused)]).toEqual([409, ["duplicates"]]);
    // A variant whose title is an active Stage 1 variant's label.
    const planted = await plantVariant(kit, televisions, {
      productName: `Téléviseur ancien ${tag}`,
      brand: "Ancienne",
      pack: { count: 1 },
      specs: [],
    });
    const taken = await variant(firstId, { title: planted.label });
    const takenView = await preview(taken["id"] as string);
    // Not a probable duplicate (other attributes), only a Stage 1 row in the way: the check still fails.
    expect(checksOf(takenView)).toEqual({ ...ALL_PASS, duplicates: false });
    expect(takenView.json<Json>()["duplicates"]).toEqual([
      { id: planted.id, kind: "variant", title: expect.any(String) as unknown, nameable: false },
    ]);
    // Only a probable duplicate may be named different: naming a Stage 1 row in the way is refused.
    const named2 = await publish(taken["id"] as string, 1, 1, { notDuplicates: [planted.id] });
    expect([named2.statusCode, codeOf(named2), paramOf(named2)]).toEqual([422, "INVALID_REQUEST", "not_duplicate_ids"]);
    const takenAnswer = await publish(taken["id"] as string, 1, 1);
    expect([takenAnswer.statusCode, failedOf(takenAnswer)]).toEqual([409, ["duplicates"]]);
  });

  it("names what's in a variant's way before its family is published, as after", async () => {
    const planted = await plantVariant(kit, televisions, {
      productName: `Téléviseur déjà là ${tag}`,
      brand: "Ancienne",
      pack: { count: 1 },
      specs: [],
    });
    const fam = await family({ title: `Smart TV à venir ${tag}` });
    const inTheWay = (view: Awaited<ReturnType<typeof preview>>) =>
      (view.json<Json>()["duplicates"] as Json[]).map(({ id, nameable }) => ({ id, nameable }));
    // An active variant holds its title.
    const taken = await variant(fam["id"] as string, { title: planted.label });
    const before = await preview(taken["id"] as string);
    expect(checksOf(before)).toEqual({ ...ALL_PASS, duplicates: false, family: false });
    expect(inTheWay(before)).toEqual([{ id: planted.id, nameable: false }]);
    const refused = await publish(taken["id"] as string, 1, 1);
    expect([refused.statusCode, failedOf(refused)]).toEqual([409, ["duplicates", "family"]]);
    expect(await stageOneVariant(taken["id"] as string)).toBeUndefined();
    // Another category's variant is the same one, by the name the family will give its product.
    const elsewhere = await published(await family({ title: `SMART-TV à venir ${tag}` }, await category()));
    const same = await published(await variant(elsewhere["id"] as string, { model: "AV1" }));
    const twin = await variant(fam["id"] as string, { model: "av1" });
    const twinBefore = await preview(twin["id"] as string);
    expect(checksOf(twinBefore)).toEqual({ ...ALL_PASS, duplicates: false, family: false });
    expect(inTheWay(twinBefore)).toEqual([{ id: same["id"], nameable: false }]);
    // The same product under the same title in the same category: probable too, and no more nameable for that.
    const other = await published(await family({ title: `Smart TV voisine ${tag}` }));
    const sold = await published(await variant(other["id"] as string, { model: "AV2" }));
    const soldTitle = (sold["published"] as Json)["title"] as string;
    const again = await variant(fam["id"] as string, { model: "AV2", title: soldTitle });
    const againBefore = await preview(again["id"] as string);
    expect(inTheWay(againBefore)).toEqual([{ id: sold["id"], nameable: false }]);
    const insisted = await publish(again["id"] as string, 1, 1, { notDuplicates: [sold["id"] as string] });
    expect([insisted.statusCode, failedOf(insisted)]).toEqual([409, ["duplicates", "family"]]);
    // A key the family will require of its variants is asked for already.
    const demanding = await family({ attributes: [], required_attribute_keys: ["wifi"] });
    const without = await variant(demanding["id"] as string, { attributes: [size(43)] });
    expect(checksOf(await preview(without["id"] as string))).toEqual({
      ...ALL_PASS,
      required_attributes: false,
      family: false,
    });
    // Nothing is in the way of a variant like no other: its family alone is still to publish.
    const free = await variant(fam["id"] as string);
    expect(checksOf(await preview(free["id"] as string))).toEqual({ ...ALL_PASS, family: false });
    // Once the family is published, each check says the same.
    await published(fam);
    for (const [{ id }, was] of [
      [taken, before],
      [again, againBefore],
    ] as const) {
      const now = await preview(id as string);
      expect([checksOf(now), inTheWay(now)]).toEqual([{ ...ALL_PASS, duplicates: false }, inTheWay(was)]);
    }
    const twinAfter = await preview(twin["id"] as string);
    expect([checksOf(twinAfter), inTheWay(twinAfter)]).toEqual([
      { ...ALL_PASS, duplicates: false },
      inTheWay(twinBefore),
    ]);
    expect((await published(free))["state"]).toBe("published");
  });

  it("refuses a stale or missing If-Match, no draft, an archived entry and a wrong draft number", async () => {
    const entry = await family();
    const id = entry["id"] as string;
    const stale = await publish(id, 1, 7);
    expect([stale.statusCode, codeOf(stale), stale.json<Json>()["current_version"]]).toEqual([
      409,
      "VERSION_CONFLICT",
      1,
    ]);
    const unmatched = await publish(id, 1, 1, { version: null });
    expect([unmatched.statusCode, paramOf(unmatched)]).toEqual([422, "If-Match"]);
    const wrong = await publish(id, 2, 1);
    expect([wrong.statusCode, paramOf(wrong)]).toEqual([422, "draft_number"]);
    const keyless = await publish(id, 1, 1, { key: null });
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    const missing = await publish(uid("prd"), 1, 1, { key: null });
    expect([missing.statusCode, codeOf(missing)]).toEqual([404, "NOT_FOUND"]);
    expect((await publish(id, 1, 1)).statusCode).toBe(201);
    const undrafted = await publish(id, 1, 2);
    expect([undrafted.statusCode, codeOf(undrafted)]).toEqual([409, "STATE_CONFLICT"]);
    const gone = await family();
    const discarded = await post(
      `/v1/studio/catalog-entries/${gone["id"] as string}/draft-discards`,
      undefined,
      { ...keyed(randomUUID()), "if-match": '"1"' },
      admin.access,
    );
    expect(discarded.statusCode).toBe(201);
    const archived = await publish(gone["id"] as string, 1, 2);
    expect([archived.statusCode, codeOf(archived)]).toEqual([409, "STATE_CONFLICT"]);
  });

  it("answers a replay as first sent, and the same key with another body IDEMPOTENCY_MISMATCH", async () => {
    const entry = await family();
    const id = entry["id"] as string;
    const key = randomUUID();
    const first = await publish(id, 1, 1, { key });
    const again = await publish(id, 1, 1, { key });
    expect([first.statusCode, again.statusCode]).toEqual([201, 201]);
    expect(again.body).toBe(first.body);
    const changed = await publish(id, 1, 1, { key, reason: "Autre" });
    expect([changed.statusCode, codeOf(changed)]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await events(id)).toHaveLength(1);
  });

  it("refuses a title with no letter or digit when a draft is made or saved", async () => {
    const answer = await post(
      "/v1/studio/catalog-families",
      { category_id: televisions, title: "— · —", attributes: [], required_attribute_keys: [] },
      keyed(randomUUID()),
      admin.access,
    );
    expect([answer.statusCode, paramOf(answer)]).toEqual([422, "title"]);
    const entry = await family();
    const saved = await save(entry["id"] as string, { title: "?!" }, 1);
    expect([saved.statusCode, paramOf(saved)]).toEqual([422, "title"]);
  });

  it("is Studio admin's alone", async () => {
    const entry = await family();
    for (const token of [support.access, finance.access]) {
      const answer = await publish(entry["id"] as string, 1, 1, { token });
      expect([answer.statusCode, codeOf(answer)]).toEqual([403, "FORBIDDEN"]);
    }
    expect(await events(entry["id"] as string)).toEqual([]);
  });
});

describe("archiving (previewCatalogArchive, archiveCatalogEntry)", () => {
  it("counts a family's published variants, and archives it once from the preview, its variants still published", async () => {
    const fam = await published(await family());
    const familyId = fam["id"] as string;
    const one = await published(await variant(familyId));
    const two = await published(await variant(familyId));
    const never = await variant(familyId); // a draft never published: not counted
    expect((await publicRead(familyId)).json<Json>()["variants"]).toHaveLength(2);
    const shown = await archivePreview(familyId);
    expect(shown.statusCode).toBe(200);
    const body = shown.json<Json>();
    expect(body).toMatchObject({
      entry: { id: familyId, kind: "family", title: (fam["published"] as Json)["title"] },
      affected: { variants: 2, registrations: 0, open_requests: 0, open_offers: 0, reservations: 0, units: 0 },
    });
    const served = Date.parse(body["server_time"] as string);
    expect(Date.parse(body["expires_at"] as string) - served).toBe(10 * 60_000);
    const key = randomUUID();
    const done = await archive(body["preview_id"] as string, key, admin.access, "Gamme retirée du marché");
    expect(done.statusCode).toBe(201);
    expect(done.json<Json>()).toMatchObject({
      entry: { id: familyId, kind: "family" },
      reason: "Gamme retirée du marché",
      by: { user_id: admin.id, display_name: "Awa Studio" },
    });
    expect((await archive(body["preview_id"] as string, key, admin.access, "Gamme retirée du marché")).body).toBe(
      done.body,
    );
    expect((await studioRead(familyId)).json<Json>()).toMatchObject({ state: "archived", version: 3 });
    // Its variants stay published and readable, but leave its card (the contract's `affected.variants`).
    expect((await publicRead(familyId)).json<Json>()).toMatchObject({ status: "archived", variants: [] });
    for (const each of [one, two]) {
      expect((await studioRead(each["id"] as string)).json<Json>()["state"]).toBe("published");
      expect((await publicRead(each["id"] as string)).json<Json>()["status"]).toBe("published");
    }
    expect((await events(familyId)).map((event) => [event.event_type, event.aggregate_version])).toEqual([
      ["catalog_entry.published", 2],
      ["catalog_entry.archived", 3],
    ]);
    expect((await audits(familyId)).at(-1)).toEqual({
      action: "catalog_entry.archive",
      reason: "Gamme retirée du marché",
      actor_id: admin.id,
    });
    // A variant already published may still publish a correction; one never published no longer joins
    // it (the check `family`; cat §2.3; FQ78).
    const saved = (await save(one["id"] as string, { aliases: ["plus tard"] }, one["version"] as number)).json<Json>();
    expect((await publish(one["id"] as string, 2, saved["version"] as number)).statusCode).toBe(201);
    const late = await publish(never["id"] as string, 1, never["version"] as number);
    expect([late.statusCode, failedOf(late)]).toEqual([409, ["family"]]);
    // Archived once: a new preview refuses, and the old one applied again is stale.
    const again = await archivePreview(familyId);
    expect([again.statusCode, codeOf(again)]).toEqual([409, "STATE_CONFLICT"]);
    const twice = await archive(body["preview_id"] as string);
    expect([twice.statusCode, codeOf(twice)]).toEqual([409, "PREVIEW_STALE"]);
  });

  it("takes an archived variant out of the catalog's search and of receipts, its units still counted", async () => {
    const fam = await published(await family());
    const tv = await published(await variant(fam["id"] as string, { model: `AR${randomUUID().slice(0, 4)}` }));
    const id = tv["id"] as string;
    const receive = (quantity: number) =>
      call(kit, "POST", `/v1/branches/${boutique.branchId}/stock-movements`, manager.access, {
        payload: { reason: "received", variant_id: id, quantity },
        headers: { "idempotency-key": randomUUID() },
      });
    expect((await receive(5)).statusCode).toBe(201);
    const shown = (await archivePreview(id)).json<Json>();
    expect(shown["affected"]).toEqual({
      variants: 0,
      registrations: 0,
      open_requests: 0,
      open_buying_plans: 0,
      open_offers: 0,
      reservations: 0,
      units: 5,
      campaigns: 0,
    });
    expect((await archive(shown["preview_id"] as string)).statusCode).toBe(201);
    expect(await stageOneVariant(id)).toMatchObject({ status: "archived", version: 2 });
    expect((await stageOneRead(id)).json<Json>()["status"]).toBe("archived");
    expect(await found((tv["published"] as Json)["title"] as string)).not.toContain(id);
    const late = await receive(1);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "STATE_CONFLICT"]);
    const [line] = await kit.sql<{ on_hand: number }[]>`
      SELECT on_hand FROM app.branch_stock WHERE branch_id = ${boutique.branchId} AND variant_id = ${id}`;
    expect(line?.on_hand).toBe(5);
    expect((await publicRead(id)).json<Json>()).toMatchObject({ status: "archived" });
  });

  it("answers an expired preview, a moved entry or changed counts PREVIEW_STALE, another's as none", async () => {
    const fam = await published(await family());
    const familyId = fam["id"] as string;
    // Expired: one made eleven minutes ago, as the preview writes it, everything else unchanged (the
    // file's clock stays put, so its sessions don't lapse).
    const expiring = uid("cap");
    const at = Number(kit.clock.peek().epochMicroseconds / 1000n);
    await kit.sql`
      INSERT INTO app.catalog_archive_preview (id, operator_id, entry_id, entry_version, affected, created_at, expires_at)
      VALUES (${expiring}, ${admin.id}, ${familyId}, ${fam["version"] as number},
              ${kit.sql.json({ variants: 0, registrations: 0, open_requests: 0, open_offers: 0, open_buying_plans: 0, reservations: 0, units: 0, campaigns: 0 })},
              ${new Date(at - 11 * 60_000).toISOString()}, ${new Date(at - 60_000).toISOString()})`;
    const expired = await archive(expiring);
    expect([expired.statusCode, codeOf(expired)]).toEqual([409, "PREVIEW_STALE"]);
    // The entry moved: a draft saved since.
    const moving = (await archivePreview(familyId)).json<Json>();
    await save(familyId, { aliases: ["autre"] }, fam["version"] as number);
    const moved = await archive(moving["preview_id"] as string);
    expect([moved.statusCode, codeOf(moved)]).toEqual([409, "PREVIEW_STALE"]);
    // The counts changed: a variant published since.
    const counting = (await archivePreview(familyId)).json<Json>();
    await published(await variant(familyId));
    const counted = await archive(counting["preview_id"] as string);
    expect([counted.statusCode, codeOf(counted)]).toEqual([409, "PREVIEW_STALE"]);
    // Another operator's preview, and one that isn't there.
    const theirs = (await archivePreview(familyId, other.access)).json<Json>();
    const foreign = await archive(theirs["preview_id"] as string);
    expect([foreign.statusCode, codeOf(foreign), paramOf(foreign)]).toEqual([404, "NOT_FOUND", "preview_id"]);
    const none = await archive(uid("cap"));
    expect([none.statusCode, paramOf(none)]).toEqual([404, "preview_id"]);
    // Nothing was archived.
    expect((await studioRead(familyId)).json<Json>()["state"]).toBe("published");
    // The draft saved since is discarded with the archive.
    const fresh = (await archivePreview(familyId)).json<Json>();
    expect((await archive(fresh["preview_id"] as string)).statusCode).toBe(201);
    const after = (await studioRead(familyId)).json<Json>();
    expect(after["draft"]).toBeUndefined();
  });

  it("previews only a published entry not archived, and names an entry that isn't there", async () => {
    const draft = await family();
    const unpublished = await archivePreview(draft["id"] as string);
    expect([unpublished.statusCode, codeOf(unpublished)]).toEqual([409, "STATE_CONFLICT"]);
    const missing = await archivePreview(uid("prd"));
    expect([missing.statusCode, codeOf(missing), paramOf(missing)]).toEqual([404, "NOT_FOUND", "entry_id"]);
    const keyless = await archive(uid("cap"), null);
    expect([keyless.statusCode, paramOf(keyless)]).toEqual([422, "Idempotency-Key"]);
    for (const token of [support.access, finance.access]) {
      expect((await archivePreview(draft["id"] as string, token)).statusCode).toBe(403);
      expect((await archive(uid("cap"), randomUUID(), token)).statusCode).toBe(403);
    }
  });
});

describe("Studio's accept joining a family Studio published", () => {
  async function proposal(spec: string, productName: string): Promise<string> {
    kit.clock.advance(1_000);
    const answer = await call(kit, "POST", "/v1/catalog/proposals", manager.access, {
      payload: {
        branch_id: boutique.branchId,
        proposed: {
          category_id: televisions,
          product_name: productName,
          brand: `Wend ${randomUUID().slice(0, 4)}`,
          pack: { count: 1 },
          specs: [{ key: "ecran_pouces", label: "Écran", value: spec }],
        },
      },
      headers: { "idempotency-key": randomUUID() },
    });
    if (answer.statusCode !== 201) throw new Error(`publish: proposing answered ${answer.body}`);
    return answer.json<Json>()["id"] as string;
  }
  const accept = (id: string) =>
    post(`/v1/studio/catalog-proposals/${id}/decisions`, { outcome: "accept" }, keyed(randomUUID()), admin.access);

  it("refuses a variant the family disagrees with or an archived family, and accepts one that agrees", async () => {
    const fam = await published(await family({ title: `Téléviseur accepté ${tag}` }));
    const name = `Téléviseur accepté ${tag}`;
    const disagreeing = await accept(await proposal("50 pouces", name));
    expect([disagreeing.statusCode, codeOf(disagreeing), paramOf(disagreeing)]).toEqual([
      422,
      "INVALID_REQUEST",
      "outcome",
    ]);
    const agreeing = await accept(await proposal("43 pouces", name));
    expect(agreeing.statusCode).toBe(201);
    const variantId = agreeing.json<Json>()["variant"] as Json;
    const entry = (await studioRead(variantId["id"] as string)).json<Json>();
    expect(entry).toMatchObject({ state: "published", family: { id: fam["id"] } });
    // A family requiring of its variants a key the proposal doesn't state takes none.
    const keyed2 = `Téléviseur clés ${tag}`;
    await published(await family({ title: keyed2, attributes: [], required_attribute_keys: ["wifi"] }));
    const unkeyed = await accept(await proposal("43 pouces", keyed2));
    expect([unkeyed.statusCode, paramOf(unkeyed)]).toEqual([422, "outcome"]);
    // Archived, the family takes no accepted variant.
    const shown = (await archivePreview(fam["id"] as string)).json<Json>();
    expect((await archive(shown["preview_id"] as string)).statusCode).toBe(201);
    const late = await accept(await proposal("43 pouces", name));
    expect([late.statusCode, paramOf(late)]).toEqual([422, "outcome"]);
  });
});

describe("two operators at once (T24, T54; ADR-051)", () => {
  it("lets a save or a publication under one version through, never both", async () => {
    const entry = await family();
    const id = entry["id"] as string;
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${id} FOR NO KEY UPDATE`;
      started.push(publish(id, 1, 1), save(id, { aliases: ["entre-temps"] }, 1));
      await waiting("%FROM app.catalog_entry WHERE id = %FOR NO KEY UPDATE%", "the publication and the save", 2);
    });
    const answers = await Promise.all(started);
    const statuses = answers.map((answer) => answer.statusCode);
    expect(statuses.filter((status) => status === 409)).toHaveLength(1);
    expect(statuses.filter((status) => status === 200 || status === 201)).toHaveLength(1);
    expect(answers.find((answer) => answer.statusCode === 409)?.json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 2,
    });
  });

  it("checks the schema after waiting for a schema publication holding the category", async () => {
    const own = await category();
    const entry = await family({}, own);
    let answer: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      // What publishCategorySchema holds (services/api/src/categories.ts: the category `FOR NO KEY UPDATE`).
      await tx`SELECT 1 FROM app.category WHERE id = ${own} FOR NO KEY UPDATE`;
      answer = publish(entry["id"] as string, 1, 1);
      await waiting("%FROM app.category WHERE id = %FOR NO KEY UPDATE%", "the publication");
      await nextSchema(tx, own);
    });
    const refused = await answer;
    expect([refused?.statusCode, refused === undefined ? null : failedOf(refused)]).toEqual([409, ["schema"]]);
    expect(await kit.sql`SELECT 1 FROM app.product WHERE id = ${entry["id"] as string}`).toHaveLength(0);
  });

  it("waits for a merge holding the variant, holding no entry, then finds its preview stale", async () => {
    const fam = await published(await family());
    const familyId = fam["id"] as string;
    const source = await published(await variant(familyId));
    const target = await published(await variant(familyId, { attributes: [size(43), wifi(false)] }));
    const [sourceId, targetId] = [source["id"] as string, target["id"] as string];
    const shown = (await archivePreview(sourceId)).json<Json>();
    let answer: Promise<LightMyRequestResponse> | undefined;
    await kit.sql.begin(async (tx) => {
      // What Studio's merge holds (services/api/src/studio-merge.ts: its variants `FOR UPDATE`).
      await tx`SELECT 1 FROM app.variant WHERE id IN ${tx([sourceId, targetId])} ORDER BY id FOR UPDATE`;
      answer = archive(shown["preview_id"] as string);
      await waiting("%FROM app.variant WHERE id = %FOR UPDATE%", "the archive");
      // It waits holding no entry (ADR-051: the variant before the entry).
      const free = await kit.sql.begin(async (probe) => {
        await probe`SET LOCAL lock_timeout = '2s'`;
        return probe`SELECT 1 FROM app.catalog_entry WHERE id = ${sourceId} FOR NO KEY UPDATE`;
      });
      expect(free).toHaveLength(1);
      // The merge's writes, as mergeVariants makes them.
      const previewId = uid("vmp");
      await tx`
        INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                               target_version, branches, stock_lines, units, lines, created_at,
                                               expires_at)
        VALUES (${previewId}, ${admin.id}, ${sourceId}, ${targetId}, 1, 1, 0, 0, 0, '[]'::jsonb, now(),
                now() + interval '10 minutes')`;
      await tx`
        INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                       movements, merged_at)
        VALUES (${uid("vmg")}, ${previewId}, ${sourceId}, ${targetId}, 'Doublon', ${admin.id}, 0, now())`;
      await tx`UPDATE app.variant SET status = 'merged', merged_into = ${targetId}, version = 2 WHERE id = ${sourceId}`;
      await tx`UPDATE app.catalog_entry SET archived_at = updated_at, version = version + 1 WHERE id = ${sourceId}`;
    });
    const stale = await answer;
    expect([stale?.statusCode, stale === undefined ? null : codeOf(stale)]).toEqual([409, "PREVIEW_STALE"]);
    expect(await kit.sql`SELECT 1 FROM app.catalog_archive WHERE entry_id = ${sourceId}`).toHaveLength(0);
  });

  it("publishes one draft once when it's sent twice at once with two keys", async () => {
    const fam = await published(await family());
    const entry = await variant(fam["id"] as string);
    const id = entry["id"] as string;
    const answers = await Promise.all([publish(id, 1, 1), publish(id, 1, 1)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(answers.find((answer) => answer.statusCode === 409)?.json<Json>()).toMatchObject({
      code: "VERSION_CONFLICT",
      current_version: 2,
    });
    expect(await events(id)).toHaveLength(1);
    expect(await kit.sql`SELECT 1 FROM app.variant WHERE id = ${id}`).toHaveLength(1);
  });

  it("lets two probable duplicates published at once take turns, so the second finds the first", async () => {
    const own = await category();
    const first = await published(await family({}, own));
    const second = await published(await family({}, own));
    const a = await variant(first["id"] as string, { brand: "Jumeau", model: "J1" });
    const b = await variant(second["id"] as string, { brand: "JUMEAU", model: "j-1" });
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.category WHERE id = ${own} FOR NO KEY UPDATE`;
      started.push(publish(a["id"] as string, 1, 1), publish(b["id"] as string, 1, 1));
      await waiting("%FROM app.category WHERE id = %FOR NO KEY UPDATE%", "the two publications", 2);
    });
    const answers = await Promise.all(started);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    const second409 = answers.find((answer) => answer.statusCode === 409);
    expect(second409 === undefined ? null : failedOf(second409)).toEqual(["duplicates"]);
  });

  it("never sits waiting for another transaction's Stage 1 row while holding the entry and the category", async () => {
    const own = await category();
    const fam = await published(await family({}, own));
    const entry = await variant(fam["id"] as string);
    const title = (entry["draft"] as Json)["title"] as string;
    const rolledBack = new Error("rolled back");
    let answer: LightMyRequestResponse | undefined;
    await kit.sql
      .begin(async (tx) => {
        // A transaction making a Stage 1 variant labelled with the draft's title, not committed yet, as
        // Studio's accept makes its variant before it takes the category (ADR-051).
        await tx`
          INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status,
                                   version, created_at, updated_at)
          VALUES (${uid("var")}, ${fam["id"] as string}, ${title}, 1, '[]'::jsonb, ${uid("key")}, 'autre', 'active',
                  1, now(), now())`;
        // The publication doesn't wait for it: it answers `duplicates` while this transaction is open.
        const timer = new Promise<undefined>((resolve) =>
          setTimeout(() => {
            resolve(undefined);
          }, 5_000),
        );
        answer = await Promise.race([publish(entry["id"] as string, 1, 1), timer]);
        // Then this transaction takes the category, as an accept goes on to, with no deadlock.
        await tx`SET LOCAL lock_timeout = '2s'`;
        await tx`SELECT 1 FROM app.category WHERE id = ${own} FOR NO KEY UPDATE`;
        throw rolledBack;
      })
      .catch((error: unknown) => {
        if (error !== rolledBack) throw error;
      });
    expect([answer?.statusCode, answer === undefined ? null : failedOf(answer)]).toEqual([409, ["duplicates"]]);
    expect(await kit.sql`SELECT 1 FROM app.variant WHERE id = ${entry["id"] as string}`).toHaveLength(0);
  });

  it("archives or merges a variant only once its family's archive, holding the family, is done", async () => {
    const fam = await published(await family());
    const familyId = fam["id"] as string;
    const tv = await published(await variant(familyId));
    const source = await published(await variant(familyId, { attributes: [size(43), wifi(false)] }));
    const target = await published(await variant(familyId, { attributes: [size(43)] }));
    const shown = (await archivePreview(tv["id"] as string)).json<Json>();
    const merging = (
      await post(
        "/v1/studio/variant-merge-previews",
        { source_variant_id: source["id"] as string, target_variant_id: target["id"] as string },
        {},
        admin.access,
      )
    ).json<Json>();
    const started: Promise<LightMyRequestResponse>[] = [];
    await kit.sql.begin(async (tx) => {
      // What a family's archive holds (catalog-entries.ts `lockEntry`: the family `FOR NO KEY UPDATE`).
      await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${familyId} FOR NO KEY UPDATE`;
      started.push(
        archive(shown["preview_id"] as string),
        post(
          "/v1/studio/variant-merges",
          { preview_id: merging["preview_id"] as string, reason: "Doublon" },
          keyed(randomUUID()),
          admin.access,
        ),
      );
      await waiting("%FROM app.catalog_entry WHERE id = %FOR SHARE%", "the archive and the merge", 2);
    });
    expect((await Promise.all(started)).map((answer) => answer.statusCode)).toEqual([201, 201]);
    // The archived and the merged variant left the catalog's search; the merge's target stays.
    const left = await kit.sql<{ entry_id: string }[]>`
      SELECT entry_id FROM app.catalog_search
      WHERE entry_id IN ${kit.sql([tv["id"] as string, source["id"] as string, target["id"] as string])}`;
    expect(left.map((row) => row.entry_id)).toEqual([target["id"]]);
  });
});

describe("an archive preview's ten minutes (T1)", () => {
  // Last in the file: the clock moves ten minutes on, further than the file's other sessions need. A
  // fresh operator's session lasts 15 minutes (services/api/src/auth/limits.ts `accessLife`).
  it("applies the operator's own preview until ten minutes have passed, and is stale at the tenth", async () => {
    const own = await operator(kit, "admin");
    const first = await published(await family());
    const second = await published(await family());
    const one = (await archivePreview(first["id"] as string, own.access)).json<Json>();
    const two = (await archivePreview(second["id"] as string, own.access)).json<Json>();
    // `post` moves the clock a second on before each call: the first at 9 min 59.999 s applies.
    kit.clock.set(new Date(Date.parse(one["expires_at"] as string) - 1 - 1_000));
    expect((await archive(one["preview_id"] as string, randomUUID(), own.access)).statusCode).toBe(201);
    // The second at exactly ten minutes is stale.
    kit.clock.set(new Date(Date.parse(two["expires_at"] as string) - 1_000));
    const late = await archive(two["preview_id"] as string, randomUUID(), own.access);
    expect([late.statusCode, codeOf(late)]).toEqual([409, "PREVIEW_STALE"]);
  });
});
