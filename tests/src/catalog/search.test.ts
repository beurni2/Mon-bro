// The catalog's public reads (searchVariants, getVariant; spec §6, §26; ux §08; M07; T19;
// docs/plans/stage-1-catalog.md section 2): words in any case and with or without accents, every
// word required, the best match first, a category with its subcategories, only active variants in
// offered categories, the cursor; and any variant read by its id, merged ones with what they became.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { label, Places } from "../geography/places.ts";
import { plantVariant, type Planted } from "./variants.ts";

const kit = makeKit();
const places = new Places(kit);
let tag: string;
let food: string;
let rice: string;
let closed: string;
let underClosed: string;
let grocery: string;
const planted: Record<string, Planted> = {};

interface Page {
  items: Json[];
  next_cursor?: string;
}

const search = async (query: Record<string, string>) => {
  const answer = await kit.app.inject({ method: "GET", url: "/v1/catalog/variants", query });
  return { status: answer.statusCode, page: answer.json<Page>(), headers: answer.headers };
};
const labels = (page: Page) => page.items.map((item) => item["label"]);

beforeAll(async () => {
  tag = label();
  food = (await places.category(true, undefined, `Alimentation ${tag}`)).id;
  rice = (await places.category(true, food, `Riz ${tag}`)).id;
  closed = (await places.category(false, undefined, `Fermé ${tag}`)).id;
  underClosed = (await places.category(true, closed, `Sous fermé ${tag}`)).id;
  const kg = (value: number) => ({ value, unit: "kg" as const });
  planted["parfume25"] = await plantVariant(kit, rice, {
    productName: `Riz parfumé ${tag}`,
    brand: "Marque du Marché",
    pack: { count: 1, container: "sac", size: kg(25) },
    specs: [],
  });
  planted["parfume5"] = await plantVariant(
    kit,
    rice,
    {
      productName: `Riz parfumé ${tag}`,
      brand: "Marque du Marché",
      pack: { count: 1, container: "sac", size: kg(5) },
      specs: [],
    },
    { productId: planted["parfume25"].productId },
  );
  planted["brise"] = await plantVariant(kit, rice, {
    productName: `Riz brisé ${tag}`,
    grade: "25 % brisure",
    pack: { count: 1, container: "sac", size: kg(50) },
    specs: [],
  });
  planted["huile"] = await plantVariant(kit, food, {
    productName: `Huile parfumée ${tag}`,
    pack: { count: 1, size: { value: 5, unit: "l" } },
    specs: [],
  });
  planted["archived"] = await plantVariant(
    kit,
    rice,
    { productName: `Riz parfumé ${tag}`, brand: "Ancienne", pack: { count: 1, size: kg(25) }, specs: [] },
    { status: "archived", productId: planted["parfume25"].productId },
  );
  planted["merged"] = await plantVariant(
    kit,
    rice,
    { productName: `Riz parfumé ${tag}`, brand: "Doublon", pack: { count: 1, size: kg(25) }, specs: [] },
    { status: "merged", mergedInto: planted["parfume25"].id, productId: planted["parfume25"].productId },
  );
  planted["hidden"] = await plantVariant(kit, underClosed, {
    productName: `Riz caché ${tag}`,
    pack: { count: 1 },
    specs: [],
  });
  planted["off"] = await plantVariant(kit, closed, { productName: `Riz fermé ${tag}`, pack: { count: 1 }, specs: [] });
  // Sizes written with decimals and in other units, in a category of their own.
  grocery = (await places.category(true, undefined, `Épicerie ${tag}`)).id;
  const oil = (value: number, unit: "l" | "ml") => ({
    productName: `Huile d'arachide ${tag}`,
    pack: { count: 1, size: { value, unit } },
    specs: [],
  });
  planted["half"] = await plantVariant(kit, grocery, oil(0.5, "l"));
  planted["five"] = await plantVariant(kit, grocery, oil(5, "l"), { productId: planted["half"].productId });
  planted["threeQuarters"] = await plantVariant(kit, grocery, oil(0.75, "l"), { productId: planted["half"].productId });
  planted["sugar"] = await plantVariant(kit, grocery, {
    productName: `Sucre ${tag}`,
    pack: { count: 1, size: { value: 1000, unit: "g" } },
    specs: [],
  });
  planted["quarter"] = await plantVariant(kit, grocery, {
    productName: `Riz long ${tag}`,
    pack: { count: 1, size: { value: 0.25, unit: "kg" } },
    specs: [],
  });
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("searching the catalog (searchVariants)", () => {
  it("is public, and finds each word at the start of one of the variant's, in any case, with or without accents", async () => {
    const answer = await search({ q: `RIZ parfume ${tag}` });
    expect(answer.status).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    expect(labels(answer.page)).toEqual([planted["parfume25"]?.label, planted["parfume5"]?.label]);
    expect(labels((await search({ q: `riz PARFUMÉ ${tag} 25 kg` })).page)).toEqual([planted["parfume25"]?.label]);
    expect(labels((await search({ q: `riz ${tag} 25kg` })).page)).toEqual([planted["parfume25"]?.label]);
    expect(labels((await search({ q: `parf ${tag}`, category_id: rice })).page)).toEqual([
      planted["parfume25"]?.label,
      planted["parfume5"]?.label,
    ]);
    // Inside a word finds nothing: "ris" starts no word of "Riz brisé".
    expect((await search({ q: `ris ${tag}` })).page.items).toEqual([]);
    expect(labels((await search({ q: `bris ${tag}` })).page)).toEqual([planted["brise"]?.label]);
  });

  it("finds a number only as a whole number, so 5 kg is never 25 kg or 50 kg", async () => {
    expect(labels((await search({ q: `riz ${tag} 5 kg` })).page)).toEqual([planted["parfume5"]?.label]);
    expect(labels((await search({ q: `riz ${tag} 5kg` })).page)).toEqual([planted["parfume5"]?.label]);
    expect(labels((await search({ q: `riz ${tag} 50` })).page)).toEqual([planted["brise"]?.label]);
    expect((await search({ q: `riz ${tag} 2` })).page.items).toEqual([]);
  });

  it("reads a decimal as one number, and a size in its other units", async () => {
    const found = async (q: string) => labels((await search({ q, category_id: grocery })).page);
    // 5 L is never 0,5 L, written with or without its space, with a comma or a point.
    expect(await found(`huile ${tag} 5 l`)).toEqual([planted["five"]?.label]);
    expect(await found(`huile ${tag} 5l`)).toEqual([planted["five"]?.label]);
    expect(await found(`huile ${tag} 5`)).toEqual([planted["five"]?.label]);
    expect(await found(`huile ${tag} 0,5 L`)).toEqual([planted["half"]?.label]);
    expect(await found(`huile ${tag} 0.5l`)).toEqual([planted["half"]?.label]);
    // 0,7 isn't 0,75, nor 75 0,75.
    expect(await found(`huile ${tag} 0,7`)).toEqual([]);
    expect(await found(`huile ${tag} 75`)).toEqual([]);
    // One pack in another unit: 0,75 L is 750 ml, 1 000 g is 1 kg; 25 kg finds no 0,25 kg.
    expect(await found(`huile ${tag} 750 ml`)).toEqual([planted["threeQuarters"]?.label]);
    expect(await found(`sucre ${tag} 1 kg`)).toEqual([planted["sugar"]?.label]);
    expect(await found(`sucre ${tag} 1000 g`)).toEqual([planted["sugar"]?.label]);
    expect(await found(`sucre ${tag} 1 000 g`)).toEqual([planted["sugar"]?.label]);
    expect(await found(`sucre ${tag} 1`)).toEqual([planted["sugar"]?.label]);
    expect(await found(`sucre ${tag} 000`)).toEqual([]);
    expect(await found(`riz ${tag} 25 kg`)).toEqual([]);
    expect(await found(`riz ${tag} 250 g`)).toEqual([planted["quarter"]?.label]);
  });

  it("puts first the variants with more words matching a whole word, then by label", async () => {
    // "parfume" is a whole word of the rice's text, only the start of one ("parfumee") of the oil's.
    const page = (await search({ q: `parfume ${tag}`, category_id: food })).page;
    expect(labels(page)).toEqual([planted["parfume25"]?.label, planted["parfume5"]?.label, planted["huile"]?.label]);
    // "parfum" is no whole word of either: by label.
    const prefix = (await search({ q: `parfum ${tag}`, category_id: food })).page;
    expect(labels(prefix)).toEqual([planted["huile"]?.label, planted["parfume25"]?.label, planted["parfume5"]?.label]);
  });

  it("reads a category with its subcategories, and nothing in a category that isn't offered", async () => {
    expect(labels((await search({ q: tag, category_id: rice })).page)).toEqual([
      planted["brise"]?.label,
      planted["parfume25"]?.label,
      planted["parfume5"]?.label,
    ]);
    expect(labels((await search({ q: tag, category_id: food })).page)).toEqual([
      planted["huile"]?.label,
      planted["brise"]?.label,
      planted["parfume25"]?.label,
      planted["parfume5"]?.label,
    ]);
    expect((await search({ q: tag, category_id: closed })).page.items).toEqual([]);
    expect((await search({ q: tag, category_id: underClosed })).page.items).toEqual([]);
    expect((await search({ q: tag, category_id: "cat_nothing_here" })).page.items).toEqual([]);
  });

  it("shows only active variants", async () => {
    const found = (await search({ q: tag })).page.items.map((item) => item["id"]);
    expect(found).not.toContain(planted["archived"]?.id);
    expect(found).not.toContain(planted["merged"]?.id);
    expect(found).not.toContain(planted["hidden"]?.id);
    expect(found).not.toContain(planted["off"]?.id);
    expect((await search({ q: tag })).page.items.every((item) => item["status"] === "active")).toBe(true);
  });

  it("finds nothing for a search with no word in it", async () => {
    const answer = await search({ q: "— !" });
    expect(answer.status).toBe(200);
    expect(answer.page).toEqual({ items: [] });
  });

  it("pages by the last variant's id, without a repeat or a gap, even once that one has left the catalog", async () => {
    const all = labels((await search({ q: tag, category_id: food })).page);
    const first = (await search({ q: tag, category_id: food, limit: "2" })).page;
    expect(labels(first)).toEqual(all.slice(0, 2));
    expect(first.next_cursor).toBe(first.items[1]?.["id"]);
    const second = (await search({ q: tag, category_id: food, limit: "2", cursor: first.next_cursor ?? "" })).page;
    expect(labels(second)).toEqual(all.slice(2, 4));
    expect(second.next_cursor).toBeUndefined();
    // The cursor's variant archived between two pages: the next page still starts after its place.
    const extra = await plantVariant(kit, rice, { productName: `Riz rond ${tag}`, pack: { count: 2 }, specs: [] });
    await kit.sql`UPDATE app.variant SET status = 'archived', version = 2 WHERE id = ${extra.id}`;
    const after = (await search({ q: tag, category_id: food, cursor: extra.id })).page;
    expect(labels(after)).toEqual(all.filter((one) => String(one).localeCompare(extra.label, "fr") > 0));
    expect((await search({ q: tag, cursor: "var_nothing" })).status).toBe(422);
  });

  it("answers each variant as the contract has it", async () => {
    const [item] = (await search({ q: `riz ${tag} 25kg` })).page.items;
    expect(item).toEqual({
      id: planted["parfume25"]?.id,
      label: `Riz parfumé ${tag} · Marque du Marché · sac de 25 kg`,
      product_id: planted["parfume25"]?.productId,
      product_name: `Riz parfumé ${tag}`,
      category_id: rice,
      brand: "Marque du Marché",
      pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
      specs: [],
      status: "active",
      version: 1,
    });
  });
});

describe("reading a variant (getVariant)", () => {
  it("is public, and reads a merged or archived one too, a merged one with what it became", async () => {
    const merged = await kit.app.inject({ method: "GET", url: `/v1/catalog/variants/${planted["merged"]?.id ?? ""}` });
    expect(merged.statusCode).toBe(200);
    expect(merged.json<Json>()).toMatchObject({
      status: "merged",
      merged_into: { id: planted["parfume25"]?.id, label: planted["parfume25"]?.label },
    });
    const archived = await kit.app.inject({
      method: "GET",
      url: `/v1/catalog/variants/${planted["archived"]?.id ?? ""}`,
    });
    expect(archived.json<Json>()["status"]).toBe("archived");
    expect(archived.json<Json>()["merged_into"]).toBeUndefined();
    const missing = await kit.app.inject({ method: "GET", url: "/v1/catalog/variants/var_nothing_here" });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<Json>()["code"]).toBe("NOT_FOUND");
  });
});
