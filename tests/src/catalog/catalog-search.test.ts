// The catalog's search and brands (searchCatalog, listCatalogBrands; cat §3.3, §5.2, §7; spec §5;
// M07; ADR-041; T7, T64, T65, T68; docs/plans/stage-2-catalog.md section 4): the index kept by
// publication and archive alone, never a draft; the three steps in their order; the filters; offered
// categories only; the cursor and the total; the brands grouped as the brand filter groups them; no
// query text in the log.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, label, operator, Places } from "../geography/places.ts";
import { Catalog, size, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
let admin: { access: string; id: string };
let shopper: { access: string };
let catalog: Catalog;
let tag: string;
let televisions: string;
let smart: string;

interface Page {
  items: Json[];
  next_cursor?: string;
  total: number;
}

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  shopper = await buyer(kit);
  catalog = new Catalog(kit, places, () => admin);
  televisions = await catalog.category(`Téléviseurs ${tag}`);
  smart = await catalog.category(`Téléviseurs connectés ${tag}`, televisions);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** searchCatalog's answer for `query`, as a guest unless `token` is given. */
async function search(query: Record<string, string>, token?: string) {
  const answer = await kit.app.inject({
    method: "GET",
    url: "/v1/catalog/entries",
    query,
    ...(token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } }),
  });
  return { status: answer.statusCode, body: answer.json<Json>(), page: answer.json<Page>() };
}

const ids = (page: Page) => page.items.map((item) => item["id"] as string);
const idOf = (entry: Json) => entry["id"] as string;

async function brands(query: Record<string, string>) {
  const answer = await kit.app.inject({ method: "GET", url: "/v1/catalog/brands", query });
  return { status: answer.statusCode, body: answer.json<Json>() };
}

describe("the index", () => {
  it("takes an entry at its publication, never a draft, and follows each later publication", async () => {
    const first = word("ecran");
    const second = word("ecran");
    const draft = await catalog.familyDraft(televisions, `Téléviseur ${first} ${tag}`);
    expect(ids((await search({ q: first })).page)).toEqual([]);
    const family = await catalog.publish(draft);
    expect(ids((await search({ q: first })).page)).toEqual([idOf(family)]);
    const saved = await catalog.save(family, { title: `Téléviseur ${second} ${tag}`, aliases: [`télé ${second}`] });
    // The draft's title and alias reach nothing until the draft is published.
    expect(ids((await search({ q: second })).page)).toEqual([]);
    await catalog.publish(saved);
    expect(ids((await search({ q: first })).page)).toEqual([]);
    expect(ids((await search({ q: second })).page)).toEqual([idOf(family)]);
    const [row] = await kit.sql<{ number: number; title: string }[]>`
      SELECT number, title FROM app.catalog_search WHERE entry_id = ${idOf(family)}`;
    expect(row).toEqual({ number: 2, title: `Téléviseur ${second} ${tag}` });
  });

  it("drops an archived entry", async () => {
    const term = word("lampe");
    const family = await catalog.family(televisions, `Lampe ${term} ${tag}`);
    const variant = await catalog.variant(idOf(family), `Lampe Écranor ${term} ${tag}`);
    expect(ids((await search({ q: term })).page).sort()).toEqual([idOf(family), idOf(variant)].sort());
    await catalog.archive(idOf(variant));
    expect(ids((await search({ q: term })).page)).toEqual([idOf(family)]);
    const rows = await kit.sql`SELECT 1 FROM app.catalog_search WHERE entry_id = ${idOf(variant)}`;
    expect(rows).toHaveLength(0);
    // The archived variant's card stays readable by its id (part 2), and out of search.
    const read = await kit.app.inject({ method: "GET", url: `/v1/catalog/entries/${idOf(variant)}` });
    expect(read.json<Json>()["status"]).toBe("archived");
  });

  it("is what app.index_catalog_entry makes again, row for row", async () => {
    const before = await kit.sql`SELECT * FROM app.catalog_search ORDER BY entry_id`;
    await kit.sql.begin(async (tx) => {
      await tx`SELECT app.index_catalog_entry(id) FROM app.catalog_entry`;
    });
    const after = await kit.sql`SELECT * FROM app.catalog_search ORDER BY entry_id`;
    expect(after).toEqual(before);
  });
});

describe("the three steps", () => {
  let term: string;
  let code: string;
  let gtin: string;
  let family: Json;
  let exact: Json;
  let byWord: Json;
  let byBarcode: Json;
  beforeAll(async () => {
    term = word("rang");
    code = `Q${word("x").slice(1, 6).toUpperCase()}7`;
    gtin = String(6_000_000_000_000 + Math.floor(Math.random() * 999_999_999_999));
    family = await catalog.family(smart, `Smart TV ${term} ${tag}`);
    // The model's code, written with a dash; found exactly as "QABCD7" or "qabcd-7".
    exact = await catalog.variant(idOf(family), `Zénith ${term} 43 pouces ${tag}`, {
      model: `${code.slice(0, 3)}-${code.slice(3)}`,
    });
    // The code in a title's words: found by its start, after the exact match.
    byWord = await catalog.variant(idOf(family), `Aube ${code} ${term} ${tag}`, { model: `AB ${word("m")}` });
    byBarcode = await catalog.variant(idOf(family), `Barre ${term} ${tag}`, { gtin, model: `BR ${word("m")}` });
  });

  it("puts an exact model code first, then a word's start, whatever their titles", async () => {
    const { page } = await search({ q: code.toLowerCase() });
    expect(ids(page)).toEqual([idOf(exact), idOf(byWord)]);
    expect(ids((await search({ q: `${code.slice(0, 3)} ${code.slice(3)}` })).page)[0]).toBe(idOf(exact));
  });

  it("finds a barcode exactly, and not by its start", async () => {
    expect(ids((await search({ q: gtin })).page)).toEqual([idOf(byBarcode)]);
    expect(ids((await search({ q: gtin.slice(0, 8) })).page)).toEqual([]);
  });

  it("finds words by their start, accents and case aside, every word required", async () => {
    expect(ids((await search({ q: `ZENI ${term}` })).page)).toEqual([idOf(exact)]);
    expect(ids((await search({ q: `zénith aube ${term}` })).page)).toEqual([]);
    // "4" doesn't start "43" (app.starts_a_word).
    expect(ids((await search({ q: `4 pouces ${term}` })).page)).toEqual([]);
    expect(ids((await search({ q: `43 pouces ${term}` })).page)).toEqual([idOf(exact)]);
  });

  it("finds an alias, and a stem after the words' starts", async () => {
    const stem = word("vent");
    const one = await catalog.family(televisions, `Ventilateur ${stem} ${tag}`, { aliases: [`brasseur ${stem}`] });
    const many = await catalog.family(televisions, `Ventilateurs ${stem} solaires ${tag}`);
    expect(ids((await search({ q: `brasseur ${stem}` })).page)).toEqual([idOf(one)]);
    // "ventilateur" starts "ventilateurs" (step 2) and "ventilateur" itself (step 2): by title.
    expect(ids((await search({ q: `ventilateur ${stem}` })).page)).toEqual([idOf(one), idOf(many)]);
    // "ventilateurs" starts only the plural (step 2); the singular comes by its stem (step 3), after.
    expect(ids((await search({ q: `ventilateurs ${stem}` })).page)).toEqual([idOf(many), idOf(one)]);
    // A stop word drops out of the stems: "de" is in neither title, yet both are found.
    expect(ids((await search({ q: `ventilateurs de ${stem}` })).page).sort()).toEqual([idOf(one), idOf(many)].sort());
  });

  it("finds a pack's amount by its parts, never through the stemmer alone", async () => {
    const oil = word("huile");
    const bottle = await catalog.family(televisions, `Huile ${oil} 0,75 L ${tag}`);
    expect(ids((await search({ q: `${oil} 0,75` })).page)).toEqual([idOf(bottle)]);
    expect(ids((await search({ q: `${oil} 0,7` })).page)).toEqual([]);
  });

  it("finds nothing for a query of punctuation", async () => {
    const { status, page } = await search({ q: "-- !" });
    expect(status).toBe(200);
    expect(page).toEqual({ items: [], total: 0 });
  });

  it("answers the public card: a family without its variants, a variant with its family", async () => {
    const { page } = await search({ q: term, family_id: idOf(family) });
    const card = page.items.find((item) => item["id"] === idOf(exact));
    expect(card).toMatchObject({
      kind: "variant",
      status: "published",
      title: `Zénith ${term} 43 pouces ${tag}`,
      brand: "Écranor",
      family: { id: idOf(family), title: `Smart TV ${term} ${tag}` },
      conditions: ["new"],
      attributes: [expect.objectContaining({ key: "ecran_pouces", value: 43 })],
    });
    const familyCard = (await search({ q: term, kind: "family" })).page.items;
    expect(familyCard).toHaveLength(1);
    expect(familyCard[0]).toMatchObject({
      kind: "family",
      id: idOf(family),
      required_attribute_keys: ["ecran_pouces"],
    });
    expect(familyCard[0]).not.toHaveProperty("variants");
    expect(familyCard[0]).not.toHaveProperty("image");
  });
});

describe("a list of variants alone", () => {
  let use: string;
  let nick: string;
  let brand: string;
  let family: Json;
  let named: Json;
  let bare: Json;
  let other: Json;
  beforeAll(async () => {
    use = word("savon");
    nick = word("mousse");
    brand = word("citec");
    family = await catalog.family(televisions, `${use}s de ménage ${tag}`, {
      aliases: [nick, `c${brand}`],
      attributes: [],
    });
    // One variant says what it is, one only its brand and its model, as shops know them.
    named = await catalog.variant(idOf(family), `Barre ${use} ${tag}`, { brand: word("autre"), model: word("mb") });
    bare = await catalog.variant(idOf(family), `${brand} ${tag}`, { brand, model: `C-${brand}` });
    const drinks = await catalog.family(televisions, `Boisson ${word("b")} ${tag}`, { attributes: [] });
    other = await catalog.variant(idOf(drinks), `${brand} pétillante ${tag}`, { brand, model: word("mp") });
  });

  it("finds a variant by its family's title, its alias and its stem, and by both together", async () => {
    const found = async (q: string) => ids((await search({ kind: "variant", q })).page).sort();
    const both = [idOf(named), idOf(bare)].sort();
    // Before, only the one whose own title says it.
    expect(await found(use)).toEqual(both);
    expect(await found(use.slice(0, -2).toUpperCase())).toEqual(both);
    expect(await found(nick)).toEqual(both);
    // By its stem: the family's title says « ménage », and « des » is a stop word.
    expect(await found(`${use}s des ménages`)).toEqual(both);
    // One word of the family's, one of the variant's: every word is required still.
    expect(await found(`${use} ${brand}`)).toEqual([idOf(bare)]);
    expect(await found(`${nick} pétillante`)).toEqual([]);
    expect(await found(brand)).toEqual([idOf(bare), idOf(other)].sort());
  });

  it("does so with a brand or a family too, and counts and pages what it finds", async () => {
    expect(ids((await search({ q: use, brand })).page)).toEqual([idOf(bare)]);
    const inFamily = await search({ q: nick, family_id: idOf(family) });
    expect(ids(inFamily.page).sort()).toEqual([idOf(named), idOf(bare)].sort());
    const first = await search({ kind: "variant", q: use, limit: "1" });
    expect(first.page.total).toBe(2);
    const next = await search({ kind: "variant", q: use, limit: "1", cursor: first.page.next_cursor ?? "" });
    expect(next.page.total).toBe(2);
    // « Barre … » comes before « citec… » by title: a family's word ranks as the variant's own.
    expect([...ids(first.page), ...ids(next.page)]).toEqual([idOf(named), idOf(bare)]);
  });

  it("puts a variant's exact model first, before those found by its family's words", async () => {
    // The family's alias is that model's code: both answer to it, and « Barre … » is first by title.
    const { page } = await search({ kind: "variant", q: `c${brand}` });
    expect(ids(page)).toEqual([idOf(bare), idOf(named)]);
  });

  it("leaves a search with families in it as it was: the family answers for its variants", async () => {
    expect(ids((await search({ q: use })).page).sort()).toEqual([idOf(family), idOf(named)].sort());
    expect(ids((await search({ q: nick })).page)).toEqual([idOf(family)]);
    expect(ids((await search({ kind: "family", q: nick })).page)).toEqual([idOf(family)]);
    // A category or a shop type leaves its families in the list.
    expect(ids((await search({ q: nick, category_id: televisions })).page)).toEqual([idOf(family)]);
    const type = await kit.app.inject({
      method: "POST",
      url: "/v1/studio/shop-types",
      headers: { authorization: `Bearer ${admin.access}`, "idempotency-key": randomUUID() },
      payload: { name: `Type ${nick} ${tag}`, category_ids: [], family_ids: [idOf(family)] },
    });
    expect(type.statusCode).toBe(201);
    const shown = { q: nick, shop_type_id: type.json<Json>()["id"] as string };
    expect(ids((await search(shown)).page)).toEqual([idOf(family)]);
    expect(ids((await search({ ...shown, kind: "variant" })).page)).toEqual([idOf(named), idOf(bare)]);
  });

  it("reads a family's published words, never its draft's", async () => {
    const said = word("dit");
    const draft = word("brouillon");
    const published = await catalog.family(televisions, `Rayon ${said} ${tag}`, { attributes: [] });
    const variant = await catalog.variant(idOf(published), `Sans nom ${tag}`, { brand: word("sn") });
    const saved = await catalog.save(published, { title: `Rayon ${draft} ${tag}`, aliases: [`a${draft}`] });
    for (const q of [draft, `a${draft}`]) {
      expect((await search({ kind: "variant", q })).page).toEqual({ items: [], total: 0 });
      expect((await brands({ q })).body).toEqual({ items: [] });
    }
    expect(ids((await search({ kind: "variant", q: said })).page)).toEqual([idOf(variant)]);
    await catalog.publish(saved);
    expect(ids((await search({ kind: "variant", q: draft })).page)).toEqual([idOf(variant)]);
    expect(ids((await search({ kind: "variant", q: said })).page)).toEqual([]);
  });

  it("finds « maïs » in the family's words, which the stems alone would drop", async () => {
    const field = word("champ");
    const corn = await catalog.family(televisions, `Huile de maïs ${field} ${tag}`, { attributes: [] });
    const nut = await catalog.family(televisions, `Huile d’arachide ${field} ${tag}`, { attributes: [] });
    const ofCorn = await catalog.variant(idOf(corn), `Dorée A ${tag}`, { brand: word("da") });
    const ofNut = await catalog.variant(idOf(nut), `Dorée B ${tag}`, { brand: word("db") });
    const found = async (q: string) => ids((await search({ kind: "variant", q })).page).sort();
    // « huiles » starts no word of the titles: by its stem.
    expect(await found(`huiles de maïs ${field}`)).toEqual([idOf(ofCorn)]);
    expect(await found(`huiles ${field}`)).toEqual([idOf(ofCorn), idOf(ofNut)].sort());
  });

  it("lists the brands of the variants it finds", async () => {
    const { body } = await brands({ q: nick });
    const listed = body["items"] as { name: string; entries: number }[];
    expect(listed.map((item) => item.name)).toContain(brand);
    expect(listed).toHaveLength(2);
    for (const item of listed) {
      expect((await search({ q: nick, brand: item.name })).page.total).toBe(item.entries);
    }
  });

  it("takes no word from an archived family, whose variants answer to their own", async () => {
    const gone = word("vieux");
    const retired = await catalog.family(televisions, `Rayon ${gone} ${tag}`, { attributes: [] });
    const own = word("reste");
    const kept = await catalog.variant(idOf(retired), `Reste ${own} ${tag}`, { brand: word("r") });
    expect(ids((await search({ kind: "variant", q: gone })).page)).toEqual([idOf(kept)]);
    await catalog.archive(idOf(retired));
    expect(ids((await search({ kind: "variant", q: gone })).page)).toEqual([]);
    expect(ids((await search({ kind: "variant", q: own })).page)).toEqual([idOf(kept)]);
  });
});

describe("the filters", () => {
  let term: string;
  let other: string;
  let family: Json;
  let below: Json;
  let below2: Json;
  let generic: Json;
  let elsewhere: Json;
  beforeAll(async () => {
    term = word("filtre");
    other = await catalog.category(`Radios ${tag} ${randomUUID().slice(0, 4)}`);
    // A family stating no size, so its variants state their own.
    family = await catalog.family(televisions, `Téléviseur ${term} ${tag}`, { attributes: [] });
    below = await catalog.variant(idOf(family), `Écranor A ${term} ${tag}`, { brand: "Écranor" });
    below2 = await catalog.variant(idOf(family), `Ecranor B ${term} ${tag}`, { brand: "ECRANOR" });
    generic = await catalog.variant(idOf(family), `Générique ${term} ${tag}`, {
      brand: undefined,
      model: undefined,
      generic: true,
      attributes: [size(32)],
    });
    const radio = await catalog.family(other, `Radio ${term} ${tag}`);
    elsewhere = await catalog.variant(idOf(radio), `Ondes ${term} ${tag}`, { brand: "Ondes" });
  });

  it("filters by category, with the categories under it", async () => {
    const sub = await catalog.family(smart, `Smart ${term} ${tag}`);
    const all = ids((await search({ q: term, category_id: televisions })).page);
    expect(all.sort()).toEqual([idOf(family), idOf(below), idOf(below2), idOf(generic), idOf(sub)].sort());
    expect(ids((await search({ q: term, category_id: smart })).page)).toEqual([idOf(sub)]);
    expect(ids((await search({ q: term, category_id: other })).page)).toHaveLength(2);
  });

  it("takes the filters together", async () => {
    const shown = await kit.app.inject({
      method: "POST",
      url: "/v1/studio/shop-types",
      headers: { authorization: `Bearer ${admin.access}`, "idempotency-key": randomUUID() },
      payload: { name: `Type ${term} ${tag}`, category_ids: [], family_ids: [idOf(family)] },
    });
    expect(shown.statusCode).toBe(201);
    const type = shown.json<Json>()["id"] as string;
    const all = { shop_type_id: type, q: term };
    expect(ids((await search(all)).page).sort()).toEqual(
      [idOf(family), idOf(below), idOf(below2), idOf(generic)].sort(),
    );
    expect(ids((await search({ ...all, kind: "variant", brand: "ECRANOR" })).page).sort()).toEqual(
      [idOf(below), idOf(below2)].sort(),
    );
    expect(ids((await search({ ...all, kind: "family", brand: "Écranor" })).page)).toEqual([]);
    expect(ids((await search({ ...all, category_id: other })).page)).toEqual([]);
    const brandsOf = await brands({ shop_type_id: type, q: term });
    // One "Écranor", one "ECRANOR": a tie, named by the first in code-point order.
    expect(brandsOf.body).toEqual({ items: [{ name: "ECRANOR", entries: 2 }] });
  });

  it("filters by kind, family and brand, accents and case aside", async () => {
    expect(ids((await search({ q: term, kind: "family", category_id: other })).page)).toHaveLength(1);
    const ofFamily = ids((await search({ family_id: idOf(family) })).page);
    expect(ofFamily.sort()).toEqual([idOf(below), idOf(below2), idOf(generic)].sort());
    const ecranor = ids((await search({ q: term, brand: "écranor" })).page);
    expect(ecranor.sort()).toEqual([idOf(below), idOf(below2)].sort());
    expect(ids((await search({ q: term, brand: "Ondes" })).page)).toEqual([idOf(elsewhere)]);
  });

  it("finds nothing for an id that isn't there, as for one that finds nothing", async () => {
    for (const query of [
      { category_id: "cat_nothing" },
      { family_id: "prd_nothing" },
      { shop_type_id: "shp_nothing" },
    ]) {
      const { status, page } = await search(query);
      expect(status).toBe(200);
      expect(page).toEqual({ items: [], total: 0 });
    }
  });

  it("leaves out a closed category and the categories under it", async () => {
    const closed = await catalog.category(`Fermé ${tag} ${randomUUID().slice(0, 4)}`);
    const under = await catalog.category(`Sous-rayon ${tag} ${randomUUID().slice(0, 4)}`, closed);
    const shut = word("ferme");
    const top = await catalog.family(closed, `Poste ${shut} ${tag}`);
    const low = await catalog.family(under, `Poste bas ${shut} ${tag}`);
    expect(ids((await search({ q: shut })).page).sort()).toEqual([idOf(top), idOf(low)].sort());
    await kit.sql`UPDATE app.category SET active = false WHERE id = ${closed}`;
    expect((await search({ q: shut })).page).toEqual({ items: [], total: 0 });
    // Still readable by its id (part 2: a request that names it stays readable).
    const read = await kit.app.inject({ method: "GET", url: `/v1/catalog/entries/${idOf(low)}` });
    expect(read.statusCode).toBe(200);
  });

  it("leaves out an archived family's variants from its filter, as from its card", async () => {
    const gone = word("parti");
    const retired = await catalog.family(other, `Ancien ${gone} ${tag}`);
    const kept = await catalog.variant(idOf(retired), `Ancien modèle ${gone} ${tag}`, { brand: "Ondes" });
    expect(ids((await search({ family_id: idOf(retired) })).page)).toEqual([idOf(kept)]);
    await catalog.archive(idOf(retired));
    expect(ids((await search({ family_id: idOf(retired) })).page)).toEqual([]);
    // The variant stays published, and words still find it (FQ78).
    expect(ids((await search({ q: gone })).page)).toEqual([idOf(kept)]);
  });

  it("is the same for a guest and a signed-in buyer, and logs no query text (T68)", async () => {
    const asGuest = await search({ q: term, category_id: televisions });
    const asBuyer = await search({ q: term, category_id: televisions }, shopper.access);
    expect(asBuyer.body).toEqual(asGuest.body);
    expect(kit.logs.join("\n")).not.toContain(term);
  });
});

describe("paging", () => {
  it("pages by cursor in rank, title and id order, counting every match on each page", async () => {
    const term = word("page");
    const family = await catalog.family(smart, `Gamme ${term} ${tag}`);
    const code = `P${word("c").slice(1, 6).toUpperCase()}9`;
    const first = await catalog.variant(idOf(family), `Zulu ${term} ${tag}`, { model: code });
    const second = await catalog.variant(idOf(family), `Alpha ${code} ${term} ${tag}`);
    const third = await catalog.variant(idOf(family), `Bravo ${code} ${term} ${tag}`);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 3; i++) {
      const { page } = await search({ q: code, limit: "1", ...(cursor === undefined ? {} : { cursor }) });
      expect(page.total).toBe(3);
      seen.push(...ids(page));
      cursor = page.next_cursor;
    }
    expect(seen).toEqual([idOf(first), idOf(second), idOf(third)]);
    expect(cursor).toBeUndefined();
    // A cursor whose entry was archived since still places the next page.
    const one = await search({ q: code, limit: "1" });
    await catalog.archive(idOf(first));
    const next = await search({ q: code, limit: "1", cursor: one.page.next_cursor ?? "" });
    expect(ids(next.page)).toEqual([idOf(second)]);
    expect(next.page.total).toBe(2);
  });

  it("starts the next page where the last ended though its entry was published again under another title", async () => {
    const term = word("titre");
    const family = await catalog.family(smart, `Série ${term} ${tag}`, { attributes: [] });
    const titles = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];
    const made: Json[] = [];
    for (const title of titles) {
      made.push(await catalog.variant(idOf(family), `${title} ${term} ${tag}`, { attributes: [size(40)] }));
    }
    const ofTerm = { q: term, kind: "variant", limit: "2" };
    const one = await search(ofTerm);
    expect(ids(one.page)).toEqual([idOf(made[0] ?? {}), idOf(made[1] ?? {})]);
    // Bravo, the page's last, published again as "Zulu…": the next page still starts after "Bravo".
    const bravo = await catalog.save(made[1] ?? {}, { title: `Zulu ${term} ${tag}` });
    await catalog.publish(bravo);
    const two = await search({ ...ofTerm, cursor: one.page.next_cursor ?? "" });
    expect(ids(two.page)).toEqual([idOf(made[2] ?? {}), idOf(made[3] ?? {})]);
    const three = await search({ ...ofTerm, cursor: two.page.next_cursor ?? "" });
    // Echo, then Bravo at its new place: shown again, and nothing skipped.
    expect(ids(three.page)).toEqual([idOf(made[4] ?? {}), idOf(made[1] ?? {})]);
    expect(three.page.next_cursor).toBeUndefined();
  });

  it("pages through entries of one title by their ids", async () => {
    const term = word("meme");
    // The same title three times: families in three categories (within one, Stage 1's product name
    // key refuses a second).
    const third = await catalog.category(`Écrans ${tag} ${randomUUID().slice(0, 4)}`);
    const made: string[] = [];
    for (const category of [televisions, smart, third]) {
      made.push(idOf(await catalog.family(category, `Pareil ${term} ${tag}`)));
    }
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const { page } = await search({
        q: term,
        limit: "1",
        ...(cursor === undefined ? {} : { cursor }),
      });
      seen.push(...ids(page));
      cursor = page.next_cursor;
    } while (cursor !== undefined);
    expect(seen).toEqual([...made].sort());
  });

  it("refuses a cursor it didn't make, or one naming a version that isn't published, as the same", async () => {
    const term = word("brouillon");
    const family = await catalog.family(smart, `Brouillon ${term} ${tag}`);
    const draft = await catalog.save(family, { title: `Brouillon suivant ${term} ${tag}` });
    const number = String((draft["draft"] as Json)["number"]);
    for (const cursor of [
      "nonsense",
      "9:prd_x:1",
      "1:prd_x",
      "1:prd_nothing_here:1",
      "1::1",
      "1:prd_x:0",
      "1:prd_x:1:2",
      `1:${idOf(family)}:${number}`,
      `1:${idOf(family)}:9`,
    ]) {
      const { status, body } = await search({ q: "page", cursor });
      expect(status, cursor).toBe(422);
      expect(body, cursor).toMatchObject({ code: "INVALID_REQUEST", param: "cursor" });
      expect(Object.keys(body).sort()).toEqual(["code", "message", "param", "request_id"]);
    }
    // The published version's number is a cursor.
    expect((await search({ q: "page", cursor: `1:${idOf(family)}:1` })).status).toBe(200);
  });
});

describe("the brands", () => {
  let term: string;
  let family: Json;
  beforeAll(async () => {
    term = word("marque");
    family = await catalog.family(televisions, `Téléviseur ${term} ${tag}`, { attributes: [] });
    await catalog.variant(idOf(family), `Un ${term} ${tag}`, { brand: "Écranor" });
    await catalog.variant(idOf(family), `Deux ${term} ${tag}`, { brand: "Écranor" });
    await catalog.variant(idOf(family), `Trois ${term} ${tag}`, { brand: "ECRANOR" });
    await catalog.variant(idOf(family), `Quatre ${term} ${tag}`, { brand: "Coca-Cola" });
    await catalog.variant(idOf(family), `Cinq ${term} ${tag}`, { brand: "Coca Cola" });
    await catalog.variant(idOf(family), `Six ${term} ${tag}`, { brand: "Bélier" });
    await catalog.variant(idOf(family), `Sept ${term} ${tag}`, {
      brand: undefined,
      model: undefined,
      generic: true,
      attributes: [size(24)],
    });
  });

  it("groups spellings as the brand filter does, names the most used, and counts what the filter finds", async () => {
    const { status, body } = await brands({ q: term });
    expect(status).toBe(200);
    expect(body).toEqual({
      items: [
        { name: "Bélier", entries: 1 },
        { name: "Coca Cola", entries: 2 },
        { name: "Écranor", entries: 3 },
      ],
    });
    for (const item of body["items"] as { name: string; entries: number }[]) {
      expect((await search({ q: term, brand: item.name })).page.total).toBe(item.entries);
    }
  });

  it("takes searchCatalog's filters and pages by cursor", async () => {
    const one = await brands({ family_id: idOf(family), limit: "2" });
    expect((one.body["items"] as Json[]).map((item) => item["name"])).toEqual(["Bélier", "Coca Cola"]);
    const two = await brands({ family_id: idOf(family), limit: "2", cursor: one.body["next_cursor"] as string });
    expect(two.body).toEqual({ items: [{ name: "Écranor", entries: 3 }] });
    expect((await brands({ q: term, category_id: smart })).body).toEqual({ items: [] });
    const refused = await brands({ cursor: "Not A Key!" });
    expect(refused.status).toBe(422);
    expect(refused.body).toMatchObject({ code: "INVALID_REQUEST", param: "cursor" });
  });

  it("reads none of the query but the contract's filters", async () => {
    const only = await brands({ q: term });
    // A brand, kind or repeated parameter the operation doesn't take changes nothing, and fails nothing.
    for (const query of [
      { q: term, brand: "Bélier" },
      { q: term, kind: "family" },
    ]) {
      const { status, body } = await brands(query);
      expect(status).toBe(200);
      expect(body).toEqual(only.body);
    }
    const repeated = await kit.app.inject({
      method: "GET",
      url: `/v1/catalog/brands?q=${encodeURIComponent(term)}&brand=a&brand=b`,
    });
    expect(repeated.statusCode).toBe(200);
    expect(repeated.json<Json>()).toEqual(only.body);
  });
});
