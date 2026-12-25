// The catalog's public read of one variant (getVariant; spec §6, §26; ux §08; T19;
// docs/plans/stage-1-catalog.md section 2): any variant by its id, as the contract has it, merged ones
// with what they became. Its search is catalog-search.test.ts's.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { label, Places } from "../geography/places.ts";
import { plantVariant, type Planted } from "./variants.ts";

const kit = makeKit();
const places = new Places(kit);
let tag: string;
let rice: string;
let active: Planted;
let archived: Planted;
let merged: Planted;

const read = (id: string) => kit.app.inject({ method: "GET", url: `/v1/catalog/variants/${id}` });

beforeAll(async () => {
  tag = label();
  rice = (await places.category(true, undefined, `Riz ${tag}`)).id;
  const productName = `Riz parfumé ${tag}`;
  const size = { value: 25, unit: "kg" as const };
  active = await plantVariant(kit, rice, {
    productName,
    brand: "Marque du Marché",
    pack: { count: 1, container: "sac", size },
    specs: [],
  });
  const { productId } = active;
  archived = await plantVariant(
    kit,
    rice,
    { productName, brand: "Ancienne", pack: { count: 1, size }, specs: [] },
    { status: "archived", productId },
  );
  merged = await plantVariant(
    kit,
    rice,
    { productName, brand: "Doublon", pack: { count: 1, size }, specs: [] },
    { status: "merged", mergedInto: active.id, productId },
  );
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("reading a variant (getVariant)", () => {
  it("is public, and answers a variant as the contract has it", async () => {
    const answer = await read(active.id);
    expect(answer.statusCode).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    expect(answer.json<Json>()).toEqual({
      id: active.id,
      label: `Riz parfumé ${tag} · Marque du Marché · sac de 25 kg`,
      product_id: active.productId,
      product_name: `Riz parfumé ${tag}`,
      category_id: rice,
      brand: "Marque du Marché",
      pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
      specs: [],
      status: "active",
      version: 1,
    });
  });

  it("reads a merged or archived one too, a merged one with what it became", async () => {
    const twin = await read(merged.id);
    expect(twin.statusCode).toBe(200);
    expect(twin.json<Json>()).toMatchObject({
      status: "merged",
      merged_into: { id: active.id, label: active.label },
    });
    const gone = await read(archived.id);
    expect(gone.json<Json>()["status"]).toBe("archived");
    expect(gone.json<Json>()["merged_into"]).toBeUndefined();
    const missing = await read("var_nothing_here");
    expect(missing.statusCode).toBe(404);
    expect(missing.json<Json>()["code"]).toBe("NOT_FOUND");
  });
});
