// S02 / Types de boutique's answers for Studio's smoke tests that the contract's examples don't give
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against
// the contract). The story is the contract's own (packages/contracts src/fixtures/catalog-v2.ts):
// three types, Alimentation générale, Électronique et télévision (Électronique and Téléviseurs, the
// family Smart TV 43 pouces, version 2) and Vêtements; the operator adds Smart TV 32 pouces, found by
// searching "smart tv", to the television type (version 3), and creates Électroménager. Families as
// e2e/fixtures.ts's categories have them; synthetic names (T60).
import type { WebFixture } from "./fixtures.ts";

const SERVER_TIME = "2026-12-02T08:40:00Z";
const UPDATED = "2026-12-01T11:00:00Z";
const founder = { user_id: "usr_founder" };

const tv43 = { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" };
const tv32 = { id: "prd_smart_tv_32", title: "Smart TV 32 pouces" };

const shopType = (
  id: string,
  name: string,
  category_ids: readonly string[],
  families: readonly { readonly id: string; readonly title: string }[],
  version: number,
  updated_at = UPDATED,
) => ({ id, name, category_ids, families, version, updated_at });

const food = shopType("sht_alimentation", "Alimentation générale", ["cat_alimentation"], [], 1);
const tvType = shopType(
  "sht_electronique_tv",
  "Électronique et télévision",
  ["cat_electronique", "cat_televiseurs"],
  [tv43],
  2,
);
const clothes = shopType("sht_vetements", "Vêtements", ["cat_vetements"], [], 1);
const tvSaved = shopType(
  "sht_electronique_tv",
  "Électronique et télévision",
  ["cat_electronique", "cat_televiseurs"],
  [tv43, tv32],
  3,
  SERVER_TIME,
);
// Renamed by another operator after the page read it.
const tvRenamed = shopType("sht_electronique_tv", "Télévision", ["cat_televiseurs"], [tv43], 3, SERVER_TIME);
const appliances = shopType("sht_electromenager", "Électroménager", ["cat_electronique"], [], 1, SERVER_TIME);

const types = (...items: readonly unknown[]) => ({ items });

/** A family's catalog entry as listStudioCatalog gives it: its one version a draft, or published. */
function family(id: string, title: string, inches: number, state: "draft" | "published" | "archived") {
  const version = {
    number: 1,
    title,
    attributes: [
      {
        type: "number",
        key: "ecran_pouces",
        label: "Écran",
        value: inches,
        display: `${String(inches)} pouces`,
        on_card: true,
      },
    ],
    required_attribute_keys: ["ecran_pouces"],
    aliases: [],
    schema_version: 1,
    ready_for_review: false,
    saved_at: "2026-12-01T09:40:00Z",
    saved_by: founder,
  };
  return {
    id,
    kind: "family",
    state,
    category_id: "cat_televiseurs",
    ...(state === "draft"
      ? { draft: version }
      : { published: { ...version, published_at: "2026-12-01T09:45:00Z", published_by: founder } }),
    ...(state === "archived" ? { archived_at: "2026-12-01T10:00:00Z" } : {}),
    registrations: 0,
    version: 1,
    created_at: "2026-12-01T09:30:00Z",
    updated_at: "2026-12-01T09:45:00Z",
  };
}

const list = { operation: "listStudioShopTypes", method: "GET", path: "/v1/studio/shop-types", status: 200 } as const;
const preview = {
  operation: "previewShopType",
  method: "GET",
  path: "/v1/studio/shop-types/{shop_type_id}/preview",
  status: 200,
} as const;
const update = {
  operation: "updateShopType",
  method: "PATCH",
  path: "/v1/studio/shop-types/{shop_type_id}",
  status: 200,
} as const;
const creation = { operation: "createShopType", method: "POST", path: "/v1/studio/shop-types", status: 201 } as const;
const search = {
  operation: "listStudioCatalog",
  method: "GET",
  path: "/v1/studio/catalog-entries",
  status: 200,
} as const;
const invalidRequest = (request_id: string, param: string) => ({
  code: "INVALID_REQUEST",
  message: "La demande est incomplète ou mal formée.",
  request_id,
  param,
});

export const SHOP_TYPE_FIXTURES: Readonly<Record<string, WebFixture>> = {
  "web-shop-types": { ...list, body: types(food, tvType, clothes) },
  "web-shop-types-empty": { ...list, body: types() },
  // Read by the save step (still version 2), then by the page the save opens.
  "web-shop-types-saved": {
    ...list,
    body: types(food, tvType, clothes),
    inTurn: [types(food, tvType, clothes), types(food, tvSaved, clothes)],
  },
  // After another operator renamed the type the page read at version 2.
  "web-shop-types-renamed": { ...list, body: types(food, tvRenamed, clothes) },
  // The created type, listed when its page opens.
  "web-shop-types-created": { ...list, body: types(food, tvType, appliances, clothes) },
  "web-shop-type-preview": {
    ...preview,
    body: {
      shop_type: tvType,
      categories: [
        { id: "cat_electronique", name: "Électronique" },
        { id: "cat_televiseurs", name: "Téléviseurs", parent_id: "cat_electronique" },
      ],
      families: 1,
      variants: 2,
      server_time: SERVER_TIME,
    },
  },
  // Téléviseurs isn't offered to shops: the type keeps it, and its shops browse one variant.
  "web-shop-type-preview-narrow": {
    ...preview,
    body: {
      shop_type: tvType,
      categories: [{ id: "cat_electronique", name: "Électronique" }],
      families: 0,
      variants: 1,
      server_time: SERVER_TIME,
    },
  },
  "web-shop-type-preview-empty": {
    ...preview,
    body: { shop_type: appliances, categories: [], families: 0, variants: 0, server_time: SERVER_TIME },
  },
  "web-shop-type-updated": { ...update, body: tvSaved },
  "web-shop-type-name-taken": { ...update, status: 422, body: invalidRequest("req_web_shop_type_name", "name") },
  "web-shop-type-family-refused": {
    ...update,
    status: 422,
    body: invalidRequest("req_web_shop_type_family", "family_ids"),
  },
  "web-shop-type-created": { ...creation, body: appliances },
  "web-shop-type-create-name-taken": {
    ...creation,
    status: 422,
    body: invalidRequest("req_web_shop_type_create_name", "name"),
  },
  // "smart tv": the family the type shows, one more published, one draft, one archived.
  "web-family-search": {
    ...search,
    body: {
      items: [
        family("prd_smart_tv_24", "Smart TV 24 pouces", 24, "archived"),
        family("prd_smart_tv_32", "Smart TV 32 pouces", 32, "published"),
        family("prd_smart_tv_43", "Smart TV 43 pouces", 43, "published"),
        family("prd_smart_tv_50", "Smart TV 50 pouces", 50, "draft"),
      ],
    },
  },
  "web-family-search-none": { ...search, body: { items: [] } },
};
