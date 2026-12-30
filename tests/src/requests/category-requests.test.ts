// A request to the shops of a category (ADR-094; FQ159; B05, B07, M05, M06; T8, T26, T64, T65, T68;
// docs/plans/stage-6-category-requests.md): when no shop of the buyer's zones has the product, the buyer may send it to
// those that sell its category; and a product the catalog doesn't know goes to the shops of a category they choose, in
// their own words. Only when they say so, and to nobody else. And what every shop reads of the prices listed for it: that
// this buyer wants it for less, never how much.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog, size, word } from "../catalog/published.ts";
import { Counter, FEE, idOf, items, keyed, made, PRICE, type Person, type Seller } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices } from "../pro/daily-prices.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
/** A budget nothing else here holds. */
const BUDGET = 187_431;
let screens: { id: string; name: string };
/** The screens' family, whose products all state 43 inches here. */
let tv: string;

beforeAll(async () => {
  await daily.setUp();
  const [row] = await kit.sql<{ name: string }[]>`SELECT name FROM app.category WHERE id = ${counter.screens}`;
  screens = { id: counter.screens, name: row?.name ?? "" };
  const [family] = await kit.sql<{ id: string }[]>`
    SELECT family_id AS id FROM app.catalog_entry WHERE id = ${idOf(counter.hisense)}`;
  tv = family?.id ?? "";
});
afterAll(async () => {
  await kit.app.settled();
  await places.remove();
  await kit.close();
});

/** Another catalog, in a fresh category under `parent` if given: its id, and a published exact product of it. */
async function shelf(
  parent?: string,
  conditions = ["new"],
): Promise<{ id: string; name: string; product: string; catalog: Catalog }> {
  const admin = await operator(kit, "admin");
  const catalog = new Catalog(kit, places, () => admin);
  const name = `Rayon ${word("r")}`;
  const id = await catalog.category(name, parent);
  const family = await catalog.family(id, `Famille ${word("f")}`, { attributes: [] });
  const product = idOf(await catalog.variant(idOf(family), `Produit ${word("p")}`, { conditions }));
  return { id, name, product, catalog };
}

const terms = (productId: string | null, more: Json = {}): Json => ({
  ...(productId === null ? {} : { product: { entry_id: productId, version: 1 } }),
  requirements: [],
  condition: "new",
  quantity: 1,
  ...more,
});
const preview = (who: Person, body: Json) => call(kit, "POST", "/v1/intent-previews", who.access, { payload: body });
const publish = (who: Person, body: Json) =>
  call(kit, "POST", "/v1/intents", who.access, {
    payload: {
      max_total_xof: BUDGET,
      description: "Pour la maison",
      accepts_alternatives: false,
      warranty: "not_needed",
      ...body,
    },
    headers: keyed(randomUUID()),
  });
const published = async (who: Person, body: Json) => made(await publish(who, body));
const edit = (who: Person, intent: Json, body: Json) =>
  call(kit, "PATCH", `/v1/intents/${idOf(intent)}`, who.access, {
    payload: body,
    headers: { "if-match": `"${String(intent["version"])}"` },
  });
async function edited(who: Person, intent: Json, body: Json): Promise<Json> {
  const answer = await edit(who, intent, body);
  if (answer.statusCode !== 200) throw new Error(`category-requests: the edit answered ${answer.body}`);
  return answer.json<Json>()["intent"] as Json;
}
const lead = (at: Seller, intent: Json) =>
  call(kit, "GET", `/v1/branches/${at.branchId}/leads/${idOf(intent)}`, at.owner.access);
const leadOf = async (at: Seller, intent: Json): Promise<Json> => {
  const answer = await lead(at, intent);
  if (answer.statusCode !== 200) throw new Error(`category-requests: the lead answered ${answer.body}`);
  return answer.json<Json>();
};
const leads = async (at: Seller): Promise<Json[]> =>
  items(await call(kit, "GET", `/v1/branches/${at.branchId}/leads`, at.owner.access));
const matches = (of: Json) =>
  (of["matches"] as Json[]).map((one) => [idOf(one["variant"] as Json), one["alternative"]] as const);
const offer = (at: Seller, intent: Json, registrationId: string) =>
  call(kit, "POST", `/v1/intents/${idOf(intent)}/offers`, at.owner.access, {
    payload: {
      branch_id: at.branchId,
      registration_id: registrationId,
      intent_revision: intent["revision"],
      quantity: intent["quantity"],
      unit_price_xof: PRICE,
      fees: [FEE],
      valid_until: intent["expires_at"],
      warranty_months: 0,
    },
    headers: keyed(randomUUID()),
  });
/** The branches told of the request, in any routing. */
const told = async (intent: Json): Promise<string[]> =>
  (
    await kit.sql<{ branch_id: string }[]>`
      SELECT DISTINCT branch_id FROM app.intent_dispatch WHERE intent_id = ${idOf(intent)}`
  )
    .map((row) => row.branch_id)
    .sort();
/** The shop registers the variant, available, with units to sell. */
async function stocked(at: Seller, variantId: string): Promise<string> {
  const [registration] = await daily.register(at, [variantId]);
  await daily.change(at, variantId, "set_availability", { availability: "available" });
  made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
      payload: { variant_id: variantId, reason: "received", quantity: 5, condition: "new" },
      headers: keyed(randomUUID()),
    }),
  );
  return idOf(registration ?? {});
}

describe("a product no shop of the zones has (ADR-094)", () => {
  it("goes to the shops of its category, only when the buyer says so, and to nobody else", async () => {
    const zone = await counter.area();
    const product = idOf(await counter.variant());
    const sells = await daily.shop([], zone.id); // screens, another one
    const far = await daily.shop([]); // screens, in another zone
    const other = await shelf();
    const elsewhere = await daily.shop([other.product], zone.id);
    await daily.change(elsewhere, idOf(counter.hisense), "remove"); // now none of its products is a screen
    const awa = await counter.shopper([zone.id]);

    const seen = (await preview(awa, terms(product))).json<Json>();
    expect(seen).toMatchObject({ eligible_branches: 0, category: { ...screens, eligible_branches: 1 } });
    // Never by itself: the buyer's choice.
    const refused = await publish(awa, terms(product));
    expect(refused.json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });

    const intent = await published(awa, terms(product, { category_id: screens.id }));
    expect(intent).toMatchObject({ category: screens, eligible_branches: 1, product: { entry_id: product } });
    expect(await told(intent)).toEqual([sells.branchId]);
    // The shop reads that it's asked as one that sells screens, with nothing of its own to answer from yet.
    const open = await leadOf(sells, intent);
    expect(open).toMatchObject({
      state: "open",
      category: screens,
      wants_cheaper: false,
      matches: [],
      product: { kind: "variant", entry_id: product },
    });
    expect((await leads(sells)).find((one) => idOf(one) === idOf(intent))).toMatchObject({
      category: screens,
      matches: [],
    });
    expect(JSON.stringify(open)).not.toContain(String(BUDGET));
    for (const none of [far, elsewhere]) {
      expect((await lead(none, intent)).statusCode).toBe(404);
      expect((await leads(none)).map(idOf)).not.toContain(idOf(intent));
    }
    // It can't answer with what it has, since the buyer takes no other; once it has the product, it can.
    expect((await offer(sells, intent, idOf(sells.registration))).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "registration_id",
    });
    const registration = await stocked(sells, product);
    expect(matches(await leadOf(sells, intent))).toEqual([[product, false]]);
    const sent = made(await offer(sells, intent, registration));
    expect(sent).toMatchObject({ state: "sent", product: { alternative: false } });
    const offers = items(await call(kit, "GET", `/v1/intents/${idOf(intent)}/matches`, awa.access));
    expect(offers.map(idOf)).toEqual([idOf(sent)]);
    expect(offers[0]).toMatchObject({ state: "active" });
  });

  it("changes nothing while a shop has it: that shop alone is asked", async () => {
    const zone = await counter.area();
    const product = idOf(await counter.variant());
    const has = await daily.shop([product], zone.id);
    const sells = await daily.shop([], zone.id);
    const awa = await counter.shopper([zone.id]);
    const seen = (await preview(awa, terms(product, { category_id: screens.id }))).json<Json>();
    expect(seen).toMatchObject({ eligible_branches: 1 });
    expect(seen).not.toHaveProperty("category");
    const intent = await published(awa, terms(product, { category_id: screens.id }));
    expect(intent).not.toHaveProperty("category");
    expect(await told(intent)).toEqual([has.branchId]);
    expect((await lead(sells, intent)).statusCode).toBe(404);
    expect(await leadOf(has, intent)).not.toHaveProperty("category");
  });

  it("names the narrowest category that has shops, and refuses one the product isn't in", async () => {
    const zone = await counter.area();
    const parent = await shelf();
    const child = await shelf(parent.id);
    const [sells, both] = [await daily.shop([parent.product], zone.id), await daily.shop([], zone.id)];
    const awa = await counter.shopper([zone.id]);
    const asks = (more: Json = {}) => terms(child.product, more);
    // Nobody sells its own category here; one shop sells the one above it.
    expect((await preview(awa, asks())).json<Json>()["category"]).toEqual({
      id: parent.id,
      name: parent.name,
      eligible_branches: 1,
    });
    const narrow = await publish(awa, asks({ category_id: child.id }));
    expect(narrow.json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    const intent = await published(awa, asks({ category_id: parent.id }));
    expect(await told(intent)).toEqual([sells.branchId]);
    expect((await lead(both, intent)).statusCode).toBe(404);
    // A category that isn't the product's, or that isn't there, reads alike.
    for (const category_id of [screens.id, "cat_nowhere"]) {
      const refused = await publish(awa, asks({ category_id }));
      expect(refused.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "category_id" });
    }
    // And where no shop sells anything like it, nothing is offered.
    const alone = await counter.shopper([(await counter.area()).id]);
    expect((await preview(alone, asks())).json<Json>()).not.toHaveProperty("category");
  });

  it("answered with another product, labelled so, only when the buyer takes one (spec §5; FQ82)", async () => {
    const zone = await counter.area();
    const parent = await shelf();
    const child = await shelf(parent.id);
    const at = await daily.shop([], zone.id);
    const other = await stocked(at, parent.product);
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(child.product, { category_id: parent.id, accepts_alternatives: true }));
    expect(matches(await leadOf(at, intent))).toEqual([[parent.product, true]]);
    const sent = made(await offer(at, intent, other));
    expect(sent).toMatchObject({ product: { alternative: true } });
    // The screen it sells too isn't of that category: no answer.
    expect((await offer(at, intent, idOf(at.registration))).json<Json>()).toMatchObject({ param: "registration_id" });
    // No longer welcome once the buyer takes no other: the offer is withdrawn, the shop is still asked.
    const read = (await call(kit, "GET", `/v1/intents/${idOf(intent)}`, awa.access)).json<Json>();
    const answer = (await edit(awa, read, { accepts_alternatives: false })).json<Json>();
    expect(answer).toMatchObject({ withdrawn_offer_ids: [idOf(sent)], intent: { category: { id: parent.id } } });
    expect(await leadOf(at, intent)).toMatchObject({ state: "open", matches: [], offers: [{ state: "ended" }] });
  });

  it("asks nothing of a shop's other products that it asks of its own, and labels them (T65, FQ82)", async () => {
    const zone = await counter.area();
    const at = await daily.shop([], zone.id); // the 43-inch Hisense
    const awa = await counter.shopper([zone.id]);
    const wants = [{ ...size(85), importance: "required", source: "explicit" }];
    const asks = (more: Json) => terms(tv, { requirements: wants, accepts_alternatives: true, ...more });
    expect((await preview(awa, terms(tv, { requirements: wants }))).json<Json>()).toMatchObject({
      eligible_branches: 0,
      category: { ...screens, eligible_branches: 1 },
    });
    expect((await publish(awa, asks({}))).json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    const intent = await published(awa, asks({ category_id: screens.id }));
    expect(matches(await leadOf(at, intent))).toEqual([[idOf(counter.hisense), true]]);
  });

  it("is a missing one to every shop it doesn't reach: no offer, no message (T7)", async () => {
    const zone = await counter.area();
    const at = await daily.shop([], zone.id);
    const other = await daily.shop([(await shelf()).product], zone.id);
    await daily.change(other, idOf(counter.hisense), "pause");
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(null, { wanted: "Une antenne", category_id: screens.id }));
    const writes = (who: Seller) =>
      call(kit, "POST", `/v1/intents/${idOf(intent)}/threads`, who.owner.access, {
        payload: { branch_id: who.branchId },
        headers: keyed(randomUUID()),
      });
    for (const refused of [await offer(other, intent, idOf(other.registration)), await writes(other)]) {
      expect(refused.json<Json>()).toMatchObject({ code: "NOT_FOUND" });
    }
    expect((await writes(at)).statusCode).toBe(201);
  });

  it("tells a shop whose product of the category a new version lets answer (T46, T65)", async () => {
    const zone = await counter.area();
    const shelved = await shelf(undefined, ["new", "used"]);
    const [first, second] = [await daily.shop([shelved.product], zone.id), await daily.shop([], zone.id)];
    made(
      await call(kit, "POST", `/v1/branches/${second.branchId}/products`, second.owner.access, {
        payload: { selections: [{ variant_id: shelved.product, condition: "used" }], confirmed: true },
        headers: keyed(randomUUID()),
      }),
    );
    // Its next version dropped used ones, which only a row written here does (MATERIAL_CHANGE).
    await kit.sql.begin(async (tx) => {
      await tx`
        INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                         title, brand, model, generic, pack_count, attributes, conditions, aliases,
                                         placeholder, saved_at, saved_by)
        SELECT entry_id, kind, category_id, 2, 'draft', ready_for_review, schema_version, title, brand, model, generic,
               pack_count, attributes, ARRAY['new'], aliases, placeholder, now(), saved_by
        FROM app.catalog_version WHERE entry_id = ${shelved.product} AND number = 1`;
      await tx`UPDATE app.catalog_version SET state = 'published', published_at = now(), published_by = saved_by
               WHERE entry_id = ${shelved.product} AND number = 2`;
    });
    const awa = await counter.shopper([zone.id]);
    const asks = { wanted: "Un modèle d'exposition", category_id: shelved.id, condition: "either" };
    const intent = await published(awa, terms(null, asks));
    expect(await told(intent)).toEqual([first.branchId]);
    const entry = (await shelved.catalog.send("GET", `/v1/studio/catalog-entries/${shelved.product}`)).json<Json>();
    await shelved.catalog.publish(await shelved.catalog.save(entry, { conditions: ["new", "used"] }));
    expect(await told(intent)).toEqual([first.branchId, second.branchId].sort());
    expect(await leadOf(second, intent)).toMatchObject({ state: "open", category: { id: shelved.id } });
  });

  it("tells a shop that starts selling the category, and ends with a product that leaves the catalog", async () => {
    const zone = await counter.area();
    const shelved = await shelf();
    const child = await shelf(shelved.id);
    const first = await daily.shop([shelved.product], zone.id);
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(child.product, { category_id: shelved.id }));
    const second = await daily.shop([], zone.id);
    expect((await lead(second, intent)).statusCode).toBe(404);
    await daily.register(second, [shelved.product]);
    expect(await told(intent)).toEqual([first.branchId, second.branchId].sort());
    expect(await leadOf(second, intent)).toMatchObject({ state: "open" });
    // Paused, its only product of the category no longer grants it.
    await daily.change(second, shelved.product, "pause");
    expect((await lead(second, intent)).statusCode).toBe(404);
    await kit.sql`UPDATE app.catalog_entry SET archived_at = updated_at, version = version + 1 WHERE id = ${child.product}`;
    expect((await lead(first, intent)).statusCode).toBe(404);
    const read = (await call(kit, "GET", `/v1/intents/${idOf(intent)}`, awa.access)).json<Json>();
    expect(read).toMatchObject({ product: { archived: true }, eligible_branches: 0 });
  });
});

describe("a product the catalog doesn't know, in the buyer's own words (ADR-094)", () => {
  const WANTED = "Support mural pour télé 43 pouces";

  it("goes to the shops of the category the buyer chooses, who read those words and answer with what they sell", async () => {
    const zone = await counter.area();
    const at = await daily.shop([], zone.id);
    const other = await daily.shop([(await shelf()).product], zone.id);
    await daily.change(other, idOf(counter.hisense), "pause");
    const awa = await counter.shopper([zone.id]);
    const asks = terms(null, { wanted: WANTED, category_id: screens.id });
    const seen = (await preview(awa, asks)).json<Json>();
    expect(seen).toMatchObject({ eligible_branches: 1 });
    expect(seen).not.toHaveProperty("category");
    const intent = await published(awa, asks);
    expect(intent).toMatchObject({
      product: { kind: "wanted", title: WANTED, archived: false },
      category: screens,
      requirements: [],
      eligible_branches: 1,
    });
    expect(Object.keys(intent["product"] as Json).sort()).toEqual(["archived", "kind", "title"]);
    expect(await told(intent)).toEqual([at.branchId]);
    expect((await lead(other, intent)).statusCode).toBe(404);
    const mine = items(await call(kit, "GET", "/v1/me/intents", awa.access));
    expect(mine).toMatchObject([{ id: idOf(intent), title: WANTED }]);
    expect(mine[0]).not.toHaveProperty("image");

    expect(await leadOf(at, intent)).toMatchObject({
      product: intent["product"],
      category: screens,
      wants_cheaper: false,
    });
    expect(matches(await leadOf(at, intent))).toEqual([[idOf(counter.hisense), false]]);
    const [listed] = (await leads(at)).filter((one) => idOf(one) === idOf(intent));
    expect(listed).toMatchObject({ title: WANTED, category: screens });
    // Only this category's, as the list's own filter reads it.
    const filtered = (category: string) =>
      call(kit, "GET", `/v1/branches/${at.branchId}/leads?category_id=${category}`, at.owner.access);
    expect(items(await filtered(screens.id)).map(idOf)).toContain(idOf(intent));

    await stockOf(at);
    const sent = made(await offer(at, intent, idOf(at.registration)));
    expect(sent).toMatchObject({ product: { alternative: false, variant: { id: idOf(counter.hisense) } } });
    const reserved = await counter.reserved(awa, sent);
    expect(reserved).toMatchObject({ state: "reserved" });
  });

  it("names what a shop may answer with, five in its list and fifty on the request's page, and takes any of them", async () => {
    const zone = await counter.area();
    const rayon = await shelf();
    const at = await daily.shop([rayon.product], zone.id);
    // Sixty more products of the category, as the catalog and the shop hold them, each titled by its number.
    const number = (n: number) => String(n).padStart(2, "0");
    const variants = Array.from({ length: 60 }, (_, n) => ({
      id: `var_${randomUUID().replaceAll("-", "")}`,
      registration: `bpr_${randomUUID().replaceAll("-", "")}`,
      title: `Article ${number(n)}`,
    }));
    await kit.sql.begin(async (tx) => {
      for (const one of variants) {
        await tx`
          INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                                   created_at, updated_at)
          SELECT ${one.id}, v.product_id, ${one.title}, 1, '[]'::jsonb, ${one.id}, ${one.title.toLowerCase()}, 'active', 1,
                 v.created_at, v.created_at
          FROM app.variant v WHERE v.id = ${rayon.product}`;
        await tx`SELECT app.adopt_catalog_variant(v.id, v.created_at, NULL) FROM app.variant v WHERE v.id = ${one.id}`;
        await tx`
          INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                          registered_at, updated_at, version)
          SELECT ${one.registration}, branch_id, ${one.id}, 'new', 'active', 'available', registered_at, registered_at,
                 registered_at, 1
          FROM app.branch_product WHERE branch_id = ${at.branchId} AND variant_id = ${rayon.product}`;
      }
    });
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(null, { wanted: "Autre chose", category_id: rayon.id }));
    const titles = (of: Json) => (of["matches"] as Json[]).map((one) => (one["variant"] as Json)["title"] as string);
    const [listed] = (await leads(at)).filter((one) => idOf(one) === idOf(intent));
    expect(titles(listed ?? {})).toEqual([0, 1, 2, 3, 4].map((n) => `Article ${number(n)}`));
    const page = await leadOf(at, intent);
    expect(titles(page)).toEqual(Array.from({ length: 50 }, (_, n) => `Article ${number(n)}`));
    // The last of them isn't named, and answers all the same.
    const last = variants.at(-1);
    const named = (of: Json) => (of["matches"] as Json[]).map((one) => one["registration_id"]);
    expect(named(page)).not.toContain(last?.registration);
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
        payload: { variant_id: last?.id, reason: "received", quantity: 5, condition: "new" },
        headers: keyed(randomUUID()),
      }),
    );
    expect(made(await offer(at, intent, last?.registration ?? ""))).toMatchObject({
      product: { alternative: false, variant: { title: "Article 59" } },
    });
    // Offered, it's named from then on, first, so that the shop can send it again after an edit.
    const [after] = (await leads(at)).filter((one) => idOf(one) === idOf(intent));
    for (const read of [after ?? {}, await leadOf(at, intent)]) expect(named(read)[0]).toBe(last?.registration);
  });

  it("needs its words or a product, never both nor neither, a category offered, and no requirement", async () => {
    const zone = await counter.area();
    await daily.shop([], zone.id);
    const awa = await counter.shopper([zone.id]);
    const words = { wanted: WANTED, category_id: screens.id };
    const closed = (await places.category(false)).id;
    const cases: readonly (readonly [Json, string, string])[] = [
      [terms(idOf(counter.hisense), words), "INVALID_REQUEST", "wanted"],
      [terms(null, { category_id: screens.id }), "INVALID_REQUEST", "product"],
      [terms(null, { wanted: WANTED }), "INVALID_REQUEST", "category_id"],
      // One line, as a product's title is, that shows something.
      [terms(null, { ...words, wanted: "Une lampe\net un câble" }), "INVALID_REQUEST", "wanted"],
      [terms(null, { ...words, wanted: "\u200b" }), "INVALID_REQUEST", "wanted"],
      [terms(null, { ...words, wanted: "x".repeat(101) }), "INVALID_REQUEST", "wanted"],
      [terms(null, { wanted: WANTED, category_id: "cat_nowhere" }), "NOT_FOUND", "category_id"],
      [terms(null, { wanted: WANTED, category_id: closed }), "NOT_FOUND", "category_id"],
      [
        terms(null, { ...words, requirements: [{ ...size(43), importance: "required", source: "explicit" }] }),
        "INVALID_REQUEST",
        "requirements",
      ],
    ];
    for (const [body, code, param] of cases) {
      expect((await preview(awa, body)).json<Json>()).toMatchObject({ code, param });
      expect((await publish(awa, body)).json<Json>()).toMatchObject({ code, param });
    }
  });

  /** Units of the shop's screen, so it can be sold. */
  async function stockOf(at: Seller): Promise<void> {
    made(await counter.recorded(at, { reason: "received", quantity: 3 }));
  }
});

describe("an edit, and a renewal (T26)", () => {
  it("keeps the category while the product stays the same, and drops it with another product", async () => {
    const zone = await counter.area();
    const product = idOf(await counter.variant());
    const [one, two] = [await daily.shop([], zone.id), await daily.shop([], zone.id)];
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(product, { category_id: screens.id }));
    // One of them gets the product: the others are still asked, after an edit too.
    await daily.register(one, [product]);
    const more = await edited(awa, intent, { quantity: 2 });
    expect(more).toMatchObject({ revision: 2, category: screens, eligible_branches: 2 });
    expect(await leadOf(two, more)).toMatchObject({ quantity: 2, revision: 2 });
    // The screen both sell: they are asked for it as shops that have it.
    const known = await edited(awa, more, { product: { entry_id: idOf(counter.hisense), version: 1 } });
    expect(known).toMatchObject({ revision: 3, eligible_branches: 2 });
    expect(known).not.toHaveProperty("category");
    // And from a product to words, with the category it then needs.
    const words = { wanted: "Un écran d'occasion pliable" };
    expect((await edit(awa, known, words)).json<Json>()).toMatchObject({ param: "category_id" });
    const said = await edited(awa, known, { ...words, category_id: screens.id });
    expect(said).toMatchObject({
      product: { kind: "wanted", title: words.wanted },
      category: screens,
      requirements: [],
    });
    // Other words, the same shops; the same words again are no change.
    const again = await edited(awa, said, { wanted: "Un écran de démonstration" });
    expect(again).toMatchObject({ revision: 5, category: screens });
    const same = (await edit(awa, again, { wanted: "Un écran de démonstration" })).json<Json>();
    expect(same).toMatchObject({ material: false, intent: { revision: 5 } });
    // Nothing can be required of a product no schema describes.
    const requirements = [{ ...size(43), importance: "required", source: "explicit" }];
    const refused = await edit(awa, same["intent"] as Json, { requirements });
    expect(refused.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "requirements" });
  });

  it("goes to a category's shops from an edit nobody could answer otherwise", async () => {
    const zone = await counter.area();
    const product = idOf(await counter.variant());
    await daily.shop([], zone.id);
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(idOf(counter.hisense)));
    const other = { product: { entry_id: product, version: 1 } };
    expect((await edit(awa, intent, other)).json<Json>()).toMatchObject({ code: "NO_ELIGIBLE_BRANCH" });
    // A category named while the shop has the product changes nothing, and asks nobody to answer again.
    const same = (await edit(awa, intent, { category_id: screens.id })).json<Json>();
    expect(same).toMatchObject({ material: false, intent: { revision: 1, eligible_branches: 1 } });
    expect(same["intent"]).not.toHaveProperty("category");
    const sent = await edited(awa, same["intent"] as Json, { ...other, category_id: screens.id });
    expect(sent).toMatchObject({ revision: 2, category: screens });
  });

  it("opens again after a sale with the same words, for the same category's shops", async () => {
    const zone = await counter.area();
    const at = await daily.shop([], zone.id);
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(null, { wanted: "Une antenne", category_id: screens.id }));
    await kit.sql`UPDATE app.intent SET state = 'fulfilled', version = version + 1 WHERE id = ${idOf(intent)}`;
    expect((await lead(at, intent)).statusCode).toBe(404);
    const opened = made(
      await call(kit, "POST", `/v1/intents/${idOf(intent)}/renewal`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"2"' },
      }),
    );
    expect(opened).toMatchObject({ revision: 2, product: intent["product"], category: screens });
    expect(await leadOf(at, opened)).toMatchObject({ revision: 2, category: screens });
  });
});

describe("what a shop reads of the prices listed for it (T8; ADR-094)", () => {
  it("that every one is above what this buyer would pay, never the amount, and nothing when one isn't", async () => {
    const zone = await counter.area();
    const product = await daily.pack();
    const [low, high] = [await daily.shop([product], zone.id), await daily.shop([product], zone.id)];
    await daily.confirm(low, product, 95_000);
    await daily.confirm(high, product, 99_000);
    const awa = await counter.shopper([zone.id]);
    const says = async (more: Json) => {
      const intent = await published(awa, terms(product, more));
      const read = [await leadOf(low, intent), await leadOf(high, intent)];
      expect(JSON.stringify(read)).not.toContain(String(more["max_total_xof"]));
      // The same for each shop, in its list as on its page.
      const [listed] = (await leads(high)).filter((one) => idOf(one) === idOf(intent));
      const said = [...read, listed ?? {}].map((one) => one["wants_cheaper"]);
      expect(new Set(said).size).toBe(1);
      return { intent, said: said[0] };
    };
    const { intent, said } = await says({ max_total_xof: 94_999 });
    expect(said).toBe(true);
    expect((await says({ max_total_xof: 95_000 })).said).toBe(false);
    // For the quantity asked; and a used one has no price listed.
    expect((await says({ max_total_xof: 189_999, quantity: 2 })).said).toBe(true);
    expect((await says({ max_total_xof: 190_000, quantity: 2 })).said).toBe(false);
    expect((await says({ max_total_xof: 94_998, condition: "either" })).said).toBe(true);

    // Neither the budget, a price nor a zone moves it, nor a revision that asks for the same thing: no shop learns that
    // any of them changed.
    const raised = await edited(awa, intent, { max_total_xof: 97_000 });
    expect(await leadOf(low, raised)).toMatchObject({ revision: 1, wants_cheaper: true });
    await daily.confirm(low, product, 90_000);
    expect(await leadOf(high, raised)).toMatchObject({ wants_cheaper: true });
    const kept = await edited(awa, raised, { warranty: "preferred", max_total_xof: 98_000 });
    expect(await leadOf(high, kept)).toMatchObject({ revision: 2, wants_cheaper: true });
    const next = await counter.area();
    const near = await daily.shop([product], next.id);
    await daily.confirm(near, product, 50_000);
    const wider = await edited(awa, kept, { extra_zone_ids: [next.id] });
    expect(await leadOf(near, wider)).toMatchObject({ revision: 2, wants_cheaper: true });
    // Nor the product's next version, sent again with a lower budget: a new revision that says what the last one did.
    const other = await daily.pack();
    await daily.confirm(await daily.shop([other], zone.id), other, 60_000);
    const asked = await published(awa, terms(other, { max_total_xof: 70_000 }));
    await daily.nextVersion(other, { title: "Un écran, photographié à nouveau" });
    const again = await edited(awa, asked, { product: { entry_id: other, version: 2 }, max_total_xof: 50_000 });
    expect(again).toMatchObject({ revision: 2, product: { version: 2 } });
    const [row] = await kit.sql<{ wants_cheaper: boolean }[]>`
      SELECT wants_cheaper FROM app.intent_revision WHERE intent_id = ${idOf(asked)} AND revision = 2`;
    expect(row).toEqual({ wants_cheaper: false });
    // Nor one that said nothing, once the budget is lowered: the buyer reads that no shop will know.
    const quiet = await published(awa, terms(product, { max_total_xof: 200_000 }));
    const lowered = await edited(awa, quiet, { max_total_xof: 40_000, accepts_alternatives: true });
    expect(await leadOf(high, lowered)).toMatchObject({ revision: 2, wants_cheaper: false });
    // Asked for something else, it's worked out again.
    const two = await edited(awa, wider, { quantity: 2 });
    expect(await leadOf(high, two)).toMatchObject({ revision: 3, wants_cheaper: true });
    const enough = await edited(awa, await edited(awa, two, { max_total_xof: 100_000 }), { quantity: 1 });
    expect(await leadOf(high, enough)).toMatchObject({ revision: 4, wants_cheaper: false });
  });

  it("follows a product merged into another, and a family's own requirements", async () => {
    const zone = await counter.area();
    const [old, now] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([now], zone.id);
    const holds = await daily.shop([old], zone.id);
    await daily.confirm(at, now, 80_000);
    await daily.confirm(holds, old, 81_000);
    const awa = await counter.shopper([zone.id]);
    const intent = await published(awa, terms(old, { max_total_xof: 70_000 }));
    expect(await leadOf(holds, intent)).toMatchObject({ wants_cheaper: true });
    await daily.merged(old, now);
    const two = await edited(awa, intent, { quantity: 2 });
    expect(await leadOf(at, two)).toMatchObject({ revision: 2, wants_cheaper: true });
    expect(await leadOf(at, await edited(awa, two, { max_total_xof: 160_000 }))).toMatchObject({ wants_cheaper: true });
    // Of a family, the products that meet what's required alone: every one here states 43 inches.
    const family = (value: number, more: Json) =>
      terms(tv, {
        requirements: [{ ...size(value), importance: "required", source: "explicit" }],
        accepts_alternatives: true,
        ...more,
      });
    expect(await leadOf(at, await published(awa, family(43, { max_total_xof: 79_999 })))).toMatchObject({
      wants_cheaper: true,
    });
    expect(await leadOf(at, await published(awa, family(43, { max_total_xof: 80_000 })))).toMatchObject({
      wants_cheaper: false,
    });
    const bigger = family(85, { max_total_xof: 10_000, category_id: screens.id });
    expect(await leadOf(at, await published(awa, bigger))).toMatchObject({ wants_cheaper: false, category: screens });
  });

  it("says nothing of a product nobody listed, or listed in another zone", async () => {
    const zone = await counter.area();
    const product = await daily.pack();
    const at = await daily.shop([product], zone.id);
    const far = await daily.shop([product]);
    await daily.confirm(far, product, 500_000);
    const awa = await counter.shopper([zone.id]);
    expect(await leadOf(at, await published(awa, terms(product)))).toMatchObject({ wants_cheaper: false });
  });
});

// Last: the clock moves past every session's end here.
describe("a renewal, before its end and after (T1, T26)", () => {
  it("goes to the same category's shops, those that came once it had ended among them", async () => {
    const zone = await counter.area();
    const product = idOf(await counter.variant());
    const first = await daily.shop([], zone.id);
    let awa = await counter.shopper([zone.id]);
    const renewed = async (intent: Json) =>
      made(
        await call(kit, "POST", `/v1/intents/${idOf(intent)}/renewal`, awa.access, {
          payload: {},
          headers: { ...keyed(randomUUID()), "if-match": `"${String(intent["version"])}"` },
        }),
      );
    const intent = await published(awa, terms(product, { category_id: screens.id }));
    const longer = await renewed(intent);
    expect(longer).toMatchObject({ revision: 1, category: screens, eligible_branches: 1 });
    kit.clock.advance(8 * 24 * 60 * 60_000);
    awa = await counter.again(awa);
    const second = await daily.shop([], zone.id);
    expect(await told(intent)).toEqual([first.branchId]);
    expect((await lead(second, intent)).statusCode).toBe(404);
    const opened = await renewed(longer);
    expect(opened).toMatchObject({ state: "active", revision: 1, category: screens, eligible_branches: 2 });
    expect(await told(intent)).toEqual([first.branchId, second.branchId].sort());
    expect(await leadOf(second, opened)).toMatchObject({ state: "open", category: screens });
  });
});
