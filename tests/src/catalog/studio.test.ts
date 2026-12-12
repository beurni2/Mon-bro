// Studio's review of proposed products, S02 (listStudioCatalogProposals, getStudioCatalogProposal,
// decideCatalogProposal; spec §6, §19, §26; ux §27; FQ33; T6, T7, T54, T55;
// docs/plans/stage-1-catalog.md section 2): the queue's order and cursor, a proposal with its note,
// photos and possible duplicates, and the three decisions with what each writes and refuses.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places } from "../geography/places.ts";
import { plantUpload, shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { plantVariant, type Planted } from "./variants.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let manager: Person;
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };
let category: string;
let tag: string;
let rice: Planted;

beforeAll(async () => {
  tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  category = (await places.category(true, undefined, `Riz ${tag}`)).id;
  boutique = await shop(kit, zone.id, [category]);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
  await kit.sql`UPDATE app.app_user SET display_name = 'Awa Studio' WHERE id = ${admin.id}`;
  rice = await plantVariant(kit, category, {
    productName: `Riz parfumé ${tag}`,
    brand: "Marque du Marché",
    pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
    specs: [],
  });
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const proposed = (overrides: Json = {}): Json => ({
  category_id: category,
  product_name: `Riz parfumé ${tag}`,
  brand: "Marque du Marché",
  pack: { count: 1, container: "sac", size: { value: 5, unit: "kg" } },
  specs: [],
  ...overrides,
});

/** A proposal from the boutique's first branch by its manager, a second on from the last. */
async function proposal(overrides: Json = {}, extra: Json = {}): Promise<string> {
  kit.clock.advance(1_000);
  const answer = await call(kit, "POST", "/v1/catalog/proposals", manager.access, {
    payload: { branch_id: boutique.branchId, proposed: proposed(overrides), ...extra },
    headers: { "idempotency-key": randomUUID() },
  });
  if (answer.statusCode !== 201)
    throw new Error(`studio: proposing answered ${String(answer.statusCode)} ${answer.body}`);
  return answer.json<Json>()["id"] as string;
}

function decide(
  token: string,
  proposalId: string,
  payload: Json,
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", `/v1/studio/catalog-proposals/${proposalId}/decisions`, token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

const read = (token: string, proposalId: string) =>
  kit.app.inject({
    method: "GET",
    url: `/v1/studio/catalog-proposals/${proposalId}`,
    headers: { authorization: `Bearer ${token}` },
  });

/**
 * The queue is every shop's, so it holds proposals other files or an interrupted run left: their
 * photos' checked copies go in this file's fake Storage, as the real one holds every attached photo's,
 * so their read URLs sign.
 */
async function queue(query: Record<string, string>): Promise<LightMyRequestResponse> {
  const photos = await kit.sql<{ upload_id: string }[]>`SELECT upload_id FROM app.catalog_proposal_photo`;
  for (const { upload_id: id } of photos) {
    if (!kit.storage.objects.has(`monbro-private/checked/${id}`)) {
      kit.storage.objects.set(`monbro-private/checked/${id}`, {
        bytes: new Uint8Array([1]),
        contentType: "image/jpeg",
        cacheControl: "no-store",
      });
    }
  }
  return kit.app.inject({
    method: "GET",
    url: "/v1/studio/catalog-proposals",
    query,
    headers: { authorization: `Bearer ${admin.access}` },
  });
}

/** Every item of the queue for `query`, page by page. */
async function wholeQueue(query: Record<string, string>): Promise<Json[]> {
  const items: Json[] = [];
  let cursor: string | undefined;
  do {
    const answer = await queue({ ...query, limit: "100", ...(cursor === undefined ? {} : { cursor }) });
    expect(answer.statusCode).toBe(200);
    const page = answer.json<{ items: Json[]; next_cursor?: string }>();
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor !== undefined);
  return items;
}

describe("the queue (listStudioCatalogProposals)", () => {
  it("puts the waiting first, oldest first, then the decided, and a decision between pages moves nothing", async () => {
    const ids = [await proposal(), await proposal(), await proposal(), await proposal()];
    const [a = "", b = "", c = "", d = ""] = ids;
    expect((await decide(admin.access, b, { outcome: "reject", reason: "Doublon." })).statusCode).toBe(201);
    const pages: string[][] = [];
    let cursor: string | undefined;
    let decidedMidway = false;
    for (;;) {
      const answer = await queue({ limit: "1", ...(cursor === undefined ? {} : { cursor }) });
      expect(answer.statusCode).toBe(200);
      const page = answer.json<{ items: Json[]; next_cursor?: string }>();
      pages.push(page.items.map((item) => item["id"] as string));
      // Once the page holding `a` is read, `c` is decided: it stays where the reading has got to.
      if (!decidedMidway && page.items.some((item) => item["id"] === a)) {
        expect((await decide(admin.access, c, { outcome: "reject", reason: "Doublon." })).statusCode).toBe(201);
        decidedMidway = true;
      }
      cursor = page.next_cursor;
      if (cursor === undefined) break;
    }
    const seen = pages.flat().filter((id) => ids.includes(id));
    // a, c and d were waiting when the reading started, b decided. The page after a's starts where a
    // stood: c, decided meanwhile, moved to the decided part, and is read there, once, after b.
    expect(seen).toEqual([a, d, b, c]);
  });

  it("filters by status", async () => {
    const waiting = await proposal();
    const rejected = await proposal();
    await decide(admin.access, rejected, { outcome: "reject", reason: "Hors catalogue." });
    const submitted = await wholeQueue({ status: "submitted" });
    expect(submitted.map((item) => item["id"])).toContain(waiting);
    expect(submitted.map((item) => item["id"])).not.toContain(rejected);
    expect(submitted.every((item) => item["status"] === "submitted")).toBe(true);
    expect((await queue({ cursor: "2.cpr_x" })).statusCode).toBe(422);
    expect((await queue({ cursor: "0.cpr_nothing_here" })).statusCode).toBe(422);
  });

  it("is admin's alone: support, finance and the app's sessions are refused before anything is read", async () => {
    for (const token of [support.access, finance.access, manager.access]) {
      const answer = await kit.app.inject({
        method: "GET",
        url: "/v1/studio/catalog-proposals",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(answer.statusCode).toBe(403);
    }
  });

  it("counts the proposals waiting on the overview", async () => {
    const count = async () => {
      const answer = await kit.app.inject({
        method: "GET",
        url: "/v1/studio/overview",
        headers: { authorization: `Bearer ${admin.access}` },
      });
      const queues = answer.json<{ queues: { queue: string; open: number }[] }>().queues;
      return queues.find((one) => one.queue === "catalog_proposals")?.open;
    };
    const before = (await count()) ?? 0;
    const id = await proposal();
    expect(await count()).toBe(before + 1);
    await decide(admin.access, id, { outcome: "reject", reason: "Doublon." });
    expect(await count()).toBe(before);
  });
});

describe("a proposal (getStudioCatalogProposal)", () => {
  it("shows the merchant, the branch, the note, the photos and the possible duplicates", async () => {
    const photo = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo");
    const id = await proposal({}, { note: "Arrivage de cette semaine", photo_upload_ids: [photo] });
    const answer = await read(admin.access, id);
    expect(answer.statusCode).toBe(200);
    const shown = answer.json<Json>();
    expect(shown).toMatchObject({
      id,
      merchant: { id: boutique.merchantId, business_name: "Maison Awa" },
      branch: { id: boutique.branchId, merchant_id: boutique.merchantId, name: "Maison Awa" },
      proposed: proposed(),
      note: "Arrivage de cette semaine",
      status: "submitted",
    });
    expect(shown["decided_by"]).toBeUndefined();
    const photos = shown["photos"] as { id: string; url: string }[];
    expect(photos.map((one) => one.id)).toEqual([photo]);
    expect(kit.storage.readSigned(photos[0]?.url ?? "")).toEqual({
      name: `monbro-private/checked/${photo}`,
      seconds: 3600,
    });
    // The 25 kg bag of the same product and brand is a possible duplicate of the 5 kg bag proposed.
    expect(shown["possible_duplicates"]).toEqual([{ id: rice.id, label: rice.label }]);
  });

  it("lists the variant holding the proposal's key first, followed through a merge, then by what they share", async () => {
    const own = label();
    const sameKey = await plantVariant(kit, category, {
      productName: `Huile ${own}`,
      pack: { count: 1, size: { value: 1, unit: "l" } },
      specs: [],
    });
    const sameName = await plantVariant(
      kit,
      category,
      { productName: `Huile ${own}`, brand: "Soleil", pack: { count: 1, size: { value: 5, unit: "l" } }, specs: [] },
      { productId: sameKey.productId },
    );
    const samePack = await plantVariant(
      kit,
      category,
      { productName: `Huile ${own}`, brand: "Autre", pack: { count: 1, size: { value: 1, unit: "l" } }, specs: [] },
      { productId: sameKey.productId },
    );
    const both = await plantVariant(
      kit,
      category,
      {
        productName: `Huile ${own}`,
        brand: "Soleil",
        pack: { count: 1, size: { value: 1000, unit: "ml" } },
        specs: [{ key: "type", label: "Type", value: "raffinée" }],
      },
      { productId: sameKey.productId },
    );
    // Proposed: "huile <own>", no brand, 1000 ml: the same key as `sameKey` (1 l).
    const exact = await proposal({
      product_name: `huile ${own}`,
      brand: undefined,
      pack: { count: 1, size: { value: 1000, unit: "ml" } },
    });
    const shown = (await read(admin.access, exact)).json<Json>();
    // Then the pack shared (1 l is 1 000 ml), by label; then the one sharing nothing.
    expect((shown["possible_duplicates"] as Json[]).map((one) => one["id"])).toEqual([
      sameKey.id,
      samePack.id,
      both.id,
      sameName.id,
    ]);
    // Brand Soleil, 1 l: both brand and pack shared by `both`, then one of them by the others.
    const branded = await proposal({
      product_name: `Huile ${own}`,
      brand: "SOLEIL",
      pack: { count: 1, size: { value: 1, unit: "l" } },
    });
    const ranked = (await read(admin.access, branded)).json<Json>();
    expect((ranked["possible_duplicates"] as Json[]).map((one) => one["id"])).toEqual([
      both.id,
      sameKey.id,
      samePack.id,
      sameName.id,
    ]);
    // The key's holder merged into another (S02's merge): the duplicate shown is the one it became.
    const merging = await call(kit, "POST", "/v1/studio/variant-merge-previews", admin.access, {
      payload: { source_variant_id: sameKey.id, target_variant_id: sameName.id },
    });
    const merged = await call(kit, "POST", "/v1/studio/variant-merges", admin.access, {
      payload: { preview_id: merging.json<Json>()["preview_id"], reason: "Doublon" },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(merged.statusCode).toBe(201);
    const followed = (await read(admin.access, exact)).json<Json>();
    expect((followed["possible_duplicates"] as Json[])[0]?.["id"]).toBe(sameName.id);
  });

  it("answers a guessed id as missing, and refuses support and finance first", async () => {
    expect((await read(admin.access, "cpr_nothing_here")).statusCode).toBe(404);
    const id = await proposal();
    expect((await read(support.access, id)).statusCode).toBe(403);
    expect((await read(finance.access, id)).statusCode).toBe(403);
  });
});

describe("deciding (decideCatalogProposal)", () => {
  it("accepts a proposal as a new variant of a new product, with the label the server writes", async () => {
    const own = label();
    const id = await proposal({
      product_name: `Savon ${own}`,
      brand: undefined,
      grade: "Extra",
      pack: { count: 6, container: "carton", size: { value: 0.25, unit: "kg" } },
      specs: [{ key: "parfum", label: "Parfum", value: "Karité" }],
    });
    const answer = await decide(admin.access, id, { outcome: "accept" });
    expect(answer.statusCode).toBe(201);
    const decided = answer.json<Json>();
    expect(decided).toMatchObject({
      status: "accepted",
      decided_at: expect.any(String) as string,
      decided_by: { user_id: admin.id, display_name: "Awa Studio" },
    });
    expect(decided["reason"]).toBeUndefined();
    const variant = decided["variant"] as { id: string; label: string };
    expect(variant.label).toBe(`Savon ${own} · Extra · carton de 6 × 0,25 kg · parfum Karité`);
    const read = await kit.app.inject({ method: "GET", url: `/v1/catalog/variants/${variant.id}` });
    expect(read.json<Json>()).toMatchObject({
      label: variant.label,
      product_name: `Savon ${own}`,
      category_id: category,
      grade: "Extra",
      pack: { count: 6, container: "carton", size: { value: 0.25, unit: "kg" } },
      specs: [{ key: "parfum", label: "Parfum", value: "Karité" }],
      status: "active",
      version: 1,
    });
    // The catalog finds it.
    const found = await kit.app.inject({ method: "GET", url: "/v1/catalog/variants", query: { q: `savon ${own}` } });
    expect(found.json<{ items: Json[] }>().items.map((item) => item["id"])).toEqual([variant.id]);
    // And it joins the catalog at once, a published variant of its product's family (ADR-044): generic
    // without a brand, new, with no image.
    const entry = (await kit.app.inject({ method: "GET", url: `/v1/catalog/entries/${variant.id}` })).json<Json>();
    expect(entry).toMatchObject({
      kind: "variant",
      status: "published",
      title: variant.label,
      grade: "Extra",
      generic: true,
      pack: { count: 6, container: "carton", size: { value: 0.25, unit: "kg" } },
      conditions: ["new"],
      category_id: category,
      version: 1,
      family: { title: `Savon ${own}` },
    });
    const product = (entry["family"] as Json)["id"] as string;
    expect(read.json<Json>()["product_id"]).toBe(product);
    // The catalog's search finds both at once (migration 0016's index, kept by the publication).
    const searched = await kit.app.inject({ method: "GET", url: "/v1/catalog/entries", query: { q: `savon ${own}` } });
    expect(
      searched
        .json<{ items: Json[] }>()
        .items.map((item) => item["id"])
        .sort(),
    ).toEqual([product, variant.id].sort());
  });

  it("refuses to accept into a category whose schema versions are all drafts, writing nothing, then accepts", async () => {
    const drafted = await places.category(true, undefined, `Savons ${tag}`);
    await kit.sql`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
                  VALUES (${drafted.id}, 1, 'draft', '[]'::jsonb, now(), ${admin.id})`;
    const own = label();
    const id = await proposal({ category_id: drafted.id, product_name: `Savon noir ${own}`, brand: undefined });
    const refused = await decide(admin.access, id, { outcome: "accept" });
    expect([refused.statusCode, refused.json<Json>()["param"]]).toEqual([422, "outcome"]);
    expect((await read(admin.access, id)).json<Json>()["status"]).toBe("submitted");
    const products = await kit.sql`SELECT 1 FROM app.product WHERE category_id = ${drafted.id}`;
    expect(products).toHaveLength(0);
    await kit.sql`UPDATE app.category_schema SET state = 'published', published_at = now(), published_by = ${admin.id}
                  WHERE category_id = ${drafted.id}`;
    const accepted = await decide(admin.access, id, { outcome: "accept" });
    expect(accepted.statusCode).toBe(201);
    const variant = accepted.json<{ variant: { id: string } }>().variant;
    const entry = await kit.app.inject({ method: "GET", url: `/v1/catalog/entries/${variant.id}` });
    expect(entry.json<Json>()).toMatchObject({ status: "published", category_id: drafted.id, schema_version: 1 });
  });

  it("reads the category's schema after its lock, so a first draft saved meanwhile refuses the accept", async () => {
    const fresh = await places.category(true, undefined, `Lessives ${tag}`);
    const id = await proposal({ category_id: fresh.id, product_name: `Lessive ${label()}`, brand: undefined });
    let answer: ReturnType<typeof decide> | undefined;
    // Studio's first schema save, held on the category's row: the accept waits for it, then sees its draft.
    await kit.sql.begin(async (tx) => {
      await tx`SELECT 1 FROM app.category WHERE id = ${fresh.id} FOR NO KEY UPDATE`;
      answer = decide(admin.access, id, { outcome: "accept" });
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FROM app.category%FOR NO KEY UPDATE%'
            AND pid <> pg_catalog.pg_backend_pid()`;
        if ((row?.waiting ?? 0) >= 1) break;
        if (look === 250) throw new Error("studio: the accept never waited on the category");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
               VALUES (${fresh.id}, 1, 'draft', '[]'::jsonb, now(), ${admin.id})`;
    });
    const refused = await (answer ?? Promise.reject(new Error("studio: no accept started")));
    expect([refused.statusCode, refused.json<Json>()["param"]]).toEqual([422, "outcome"]);
    expect((await read(admin.access, id)).json<Json>()["status"]).toBe("submitted");
    expect(await kit.sql`SELECT 1 FROM app.product WHERE category_id = ${fresh.id}`).toHaveLength(0);
  });

  it("sends what an accept published to the outbox: the category's first schema, the new family, the variant", async () => {
    const fresh = await places.category(true, undefined, `Bougies ${tag}`);
    const id = await proposal({ category_id: fresh.id, product_name: `Bougie ${label()}`, brand: undefined });
    const accepted = await decide(admin.access, id, { outcome: "accept" });
    expect(accepted.statusCode).toBe(201);
    const variant = accepted.json<{ variant: { id: string } }>().variant;
    const [made] = await kit.sql<{ product_id: string }[]>`SELECT product_id FROM app.variant WHERE id = ${variant.id}`;
    const events = await kit.sql<{ event_type: string; aggregate_id: string; payload: Json }[]>`
      SELECT event_type, aggregate_id, payload FROM app.outbox_event
      WHERE event_type IN ('category_schema.published', 'catalog_entry.published')
        AND aggregate_id IN (${fresh.id}, ${made?.product_id ?? ""}, ${variant.id})
      ORDER BY event_type, aggregate_id = ${variant.id}`;
    expect(events).toEqual([
      {
        event_type: "catalog_entry.published",
        aggregate_id: made?.product_id,
        payload: { entry_id: made?.product_id, kind: "family", category_id: fresh.id, number: 1 },
      },
      {
        event_type: "catalog_entry.published",
        aggregate_id: variant.id,
        payload: { entry_id: variant.id, kind: "variant", category_id: fresh.id, number: 1 },
      },
      {
        event_type: "category_schema.published",
        aggregate_id: fresh.id,
        payload: { category_id: fresh.id, number: 1 },
      },
    ]);
  });

  it("joins the product a name spelled another way names, and writes the label with that product's name", async () => {
    const id = await proposal({
      product_name: `riz PARFUME ${tag}`,
      pack: { count: 1, container: "sac", size: { value: 10, unit: "kg" } },
    });
    const answer = await decide(admin.access, id, { outcome: "accept", reason: "Format courant." });
    const variant = answer.json<{ variant: { id: string; label: string } }>().variant;
    expect(variant.label).toBe(`Riz parfumé ${tag} · Marque du Marché · sac de 10 kg`);
    const [row] = await kit.sql<{ product_id: string }[]>`SELECT product_id FROM app.variant WHERE id = ${variant.id}`;
    expect(row?.product_id).toBe(rice.productId);
    // An accept's reason is Studio's note: in Studio and the audit, never in the shop's answer.
    expect(answer.json<Json>()["reason"]).toBe("Format courant.");
    const shop = await kit.app.inject({
      method: "GET",
      url: `/v1/merchants/${boutique.merchantId}/catalog-proposals`,
      query: { limit: "100" },
      headers: { authorization: `Bearer ${manager.access}` },
    });
    const mine = shop.json<{ items: Json[] }>().items.find((item) => item["id"] === id);
    expect(mine).toMatchObject({ status: "accepted", variant });
    expect(mine?.["reason"]).toBeUndefined();
  });

  it("matches a proposal to an active variant, and rejects one with the reason the shop reads", async () => {
    const matched = await proposal();
    const answer = await decide(admin.access, matched, { outcome: "match", variant_id: rice.id });
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()).toMatchObject({ status: "matched", variant: { id: rice.id, label: rice.label } });
    const rejected = await proposal();
    const refusal = await decide(admin.access, rejected, { outcome: "reject", reason: "Précisez la marque." });
    expect(refusal.json<Json>()).toMatchObject({ status: "rejected", reason: "Précisez la marque." });
    expect(refusal.json<Json>()["variant"]).toBeUndefined();
  });

  it("writes the decision, its audit event and its outbox event together (T55)", async () => {
    const id = await proposal();
    const answer = await decide(admin.access, id, { outcome: "reject", reason: "Doublon de la référence 25 kg." });
    const requestId = answer.headers["x-request-id"];
    const [event] = await kit.sql<{ action: string; actor_id: string; reason: string; request_id: string }[]>`
      SELECT action, actor_id, reason, request_id FROM app.audit_event WHERE target_id = ${id}`;
    expect(event).toEqual({
      action: "catalog.reject",
      actor_id: admin.id,
      reason: "Doublon de la référence 25 kg.",
      request_id: requestId,
    });
    const [sent] = await kit.sql<{ event_type: string; payload: Json }[]>`
      SELECT event_type, payload FROM app.outbox_event WHERE aggregate_id = ${id}`;
    expect(sent).toEqual({
      event_type: "catalog_proposal.decided",
      payload: { merchant_id: boutique.merchantId, branch_id: boutique.branchId, status: "rejected" },
    });
  });

  it("answers STATE_CONFLICT for a decided proposal, before anything about the body", async () => {
    const id = await proposal();
    await decide(admin.access, id, { outcome: "match", variant_id: rice.id });
    for (const body of [
      { outcome: "reject", reason: "Encore." },
      { outcome: "match", variant_id: "var_nothing_here" },
      { outcome: "accept" },
    ]) {
      const again = await decide(admin.access, id, body);
      expect(again.statusCode).toBe(409);
      expect(again.json<Json>()["code"]).toBe("STATE_CONFLICT");
    }
  });

  it("refuses a match to a merged, archived or missing variant, naming it, and writes nothing", async () => {
    const merged = await plantVariant(
      kit,
      category,
      { productName: `Riz parfumé ${tag}`, brand: "Doublon", pack: { count: 1 }, specs: [] },
      { status: "merged", mergedInto: rice.id, productId: rice.productId },
    );
    const archived = await plantVariant(
      kit,
      category,
      { productName: `Riz parfumé ${tag}`, brand: "Ancien", pack: { count: 1 }, specs: [] },
      { status: "archived", productId: rice.productId },
    );
    const id = await proposal();
    for (const variantId of [merged.id, archived.id, "var_nothing_here"]) {
      const answer = await decide(admin.access, id, { outcome: "match", variant_id: variantId });
      expect(answer.statusCode).toBe(404);
      expect(answer.json<Json>()["param"]).toBe("variant_id");
    }
    const [row] = await kit.sql<{ status: string }[]>`SELECT status FROM app.catalog_proposal WHERE id = ${id}`;
    expect(row?.status).toBe("submitted");
    expect(await kit.sql`SELECT 1 FROM app.audit_event WHERE target_id = ${id}`).toHaveLength(0);
  });

  it("refuses to accept a proposal whose key a variant holds, naming the outcome: it's matched instead", async () => {
    const id = await proposal({ pack: { count: 1, container: "carton", size: { value: 25000, unit: "g" } } });
    const answer = await decide(admin.access, id, { outcome: "accept" });
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()["param"]).toBe("outcome");
    const duplicates = (await read(admin.access, id)).json<{ possible_duplicates: Json[] }>().possible_duplicates;
    expect(duplicates[0]).toEqual({ id: rice.id, label: rice.label });
  });

  it("refuses to accept a proposal whose label an active variant shows, though its key differs", async () => {
    // Six candles with no pack named read "lot de 6", as one pack named "lot de 6" does.
    const own = label();
    const shown = await plantVariant(kit, category, {
      productName: `Bougies ${own}`,
      pack: { count: 1, container: "lot de 6" },
      specs: [],
    });
    const id = await proposal({ product_name: `Bougies ${own}`, brand: undefined, pack: { count: 6 } });
    const answer = await decide(admin.access, id, { outcome: "accept" });
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()["param"]).toBe("outcome");
    const [row] = await kit.sql<{ status: string }[]>`SELECT status FROM app.catalog_proposal WHERE id = ${id}`;
    expect(row?.status).toBe("submitted");
    const waiting = (await read(admin.access, id)).json<{ possible_duplicates: Json[] }>();
    expect(waiting.possible_duplicates).toEqual([{ id: shown.id, label: shown.label }]);
    // Matched instead: a decided proposal names its variant, and shows no possible duplicate.
    expect((await decide(admin.access, id, { outcome: "match", variant_id: shown.id })).statusCode).toBe(201);
    expect((await read(admin.access, id)).json<{ possible_duplicates: Json[] }>().possible_duplicates).toEqual([]);
  });

  it("leaves one variant when two identical proposals are accepted at once", async () => {
    const own = label();
    const same = {
      product_name: `Farine ${own}`,
      brand: undefined,
      pack: { count: 1, size: { value: 50, unit: "kg" } },
    };
    const first = await proposal(same);
    const second = await proposal(same);
    const answers = await Promise.all([
      decide(admin.access, first, { outcome: "accept" }),
      decide(admin.access, second, { outcome: "accept" }),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 422]);
    const products =
      await kit.sql`SELECT 1 FROM app.product WHERE category_id = ${category} AND name_key = ${`farine ${own}`}`;
    expect(products).toHaveLength(1);
  });

  it("answers a retry with the first answer, a changed body with IDEMPOTENCY_MISMATCH, a missing key after the policy", async () => {
    const id = await proposal();
    const key = randomUUID();
    const first = await decide(admin.access, id, { outcome: "reject", reason: "Doublon." }, key);
    const again = await decide(admin.access, id, { outcome: "reject", reason: "Doublon." }, key);
    expect(again.statusCode).toBe(201);
    expect(again.json<Json>()["id"]).toBe(first.json<Json>()["id"]);
    expect(again.json<Json>()["decided_at"]).toBe(first.json<Json>()["decided_at"]);
    const changed = await decide(admin.access, id, { outcome: "reject", reason: "Autre." }, key);
    expect(changed.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    const keyless = await decide(admin.access, id, { outcome: "accept" }, null);
    expect(keyless.json<Json>()["param"]).toBe("Idempotency-Key");
    expect((await decide(admin.access, "cpr_nothing_here", { outcome: "accept" }, null)).statusCode).toBe(404);
    expect((await decide(support.access, id, { outcome: "accept" }, null)).statusCode).toBe(403);
  });
});
