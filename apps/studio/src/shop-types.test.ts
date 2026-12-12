// S02 / Types de boutique's helpers (src/shop-types.ts; handoff 3's F24): what reaches the pages is
// picked field by field and a list with one broken item isn't shown (T9); a form's fields are checked
// as the contract takes them before anything is sent; a change sends only the fields it changes, with
// the reason; the family search keeps families a type may take; categories read by their path.
import { describe, expect, it } from "vitest";

import { categoryChoices, type StudioCategory } from "./schemas.ts";
import {
  baseOf,
  byPath,
  changeBody,
  checkedType,
  createBody,
  familySearchQuery,
  foundFamilies,
  pickedPreview,
  pickedShopType,
  pickedShopTypes,
  rebased,
  sameAsForm,
  type CheckedType,
  type PickedShopType,
} from "./shop-types.ts";

const tvType = {
  id: "sht_electronique_tv",
  name: "Électronique et télévision",
  category_ids: ["cat_electronique", "cat_televiseurs"],
  families: [{ id: "prd_smart_tv_43", title: "Smart TV 43 pouces" }],
  version: 2,
  updated_at: "2026-12-01T11:00:00Z",
};
const picked: PickedShopType = {
  id: "sht_electronique_tv",
  name: "Électronique et télévision",
  categoryIds: ["cat_electronique", "cat_televiseurs"],
  families: [{ id: "prd_smart_tv_43", title: "Smart TV 43 pouces" }],
  version: 2,
  updatedAt: "2026-12-01T11:00:00Z",
};
const REASON = "Présenter les téléviseurs aux boutiques Électronique.";
const form = (fields: Partial<Parameters<typeof checkedType>[0]> = {}) => ({
  name: "Électronique et télévision",
  categoryIds: ["cat_electronique", "cat_televiseurs"],
  familyIds: ["prd_smart_tv_43"],
  reason: REASON,
  ...fields,
});
const checked = (fields: Partial<Parameters<typeof checkedType>[0]> = {}): CheckedType => {
  const verdict = checkedType(form(fields));
  if (!("checked" in verdict)) throw new Error("refused");
  return verdict.checked;
};

describe("pickedShopType and pickedShopTypes", () => {
  it("picks a type's fields, and nothing else", () => {
    expect(pickedShopType({ ...tvType, reason: "secret", created_by: "usr_x" })).toEqual(picked);
  });

  it("refuses an item that breaks the contract", () => {
    expect(pickedShopType({ ...tvType, id: "../x" })).toBeNull();
    expect(pickedShopType({ ...tvType, name: " " })).toBeNull();
    expect(pickedShopType({ ...tvType, category_ids: ["cat_x", 3] })).toBeNull();
    expect(pickedShopType({ ...tvType, families: [{ id: "prd_x" }] })).toBeNull();
    expect(pickedShopType({ ...tvType, version: 0 })).toBeNull();
    expect(pickedShopType({ ...tvType, updated_at: undefined })).toBeNull();
    expect(pickedShopType([tvType])).toBeNull();
  });

  it("shows every type or none: one broken item makes the list unreadable", () => {
    expect(pickedShopTypes({ items: [tvType] })).toEqual([picked]);
    expect(pickedShopTypes({ items: [] })).toEqual([]);
    expect(pickedShopTypes({ items: [tvType, { ...tvType, id: 7 }] })).toBeNull();
    expect(pickedShopTypes({})).toBeNull();
  });
});

describe("pickedPreview", () => {
  const preview = {
    shop_type: tvType,
    categories: [
      { id: "cat_electronique", name: "Électronique" },
      { id: "cat_televiseurs", name: "Téléviseurs", parent_id: "cat_electronique" },
    ],
    families: 1,
    variants: 2,
    server_time: "2026-12-02T08:40:00Z",
  };

  it("picks the categories offered and the counts, for the type asked", () => {
    expect(pickedPreview(preview, "sht_electronique_tv")).toEqual({
      categories: [
        { id: "cat_electronique", name: "Électronique" },
        { id: "cat_televiseurs", name: "Téléviseurs" },
      ],
      families: 1,
      variants: 2,
    });
  });

  it("refuses another type's preview, or one that breaks the contract", () => {
    expect(pickedPreview(preview, "sht_alimentation")).toBeNull();
    expect(pickedPreview({ ...preview, variants: -1 }, "sht_electronique_tv")).toBeNull();
    expect(pickedPreview({ ...preview, families: 1.5 }, "sht_electronique_tv")).toBeNull();
    expect(pickedPreview({ ...preview, categories: [{ id: "cat_x" }] }, "sht_electronique_tv")).toBeNull();
  });
});

describe("checkedType", () => {
  it("takes the name trimmed, each id once, and the reason", () => {
    expect(
      checkedType(
        form({ name: "  Électronique  ", categoryIds: ["cat_a", "cat_a", "cat_b"], familyIds: ["prd_a", "prd_a"] }),
      ),
    ).toEqual({
      checked: { name: "Électronique", categoryIds: ["cat_a", "cat_b"], familyIds: ["prd_a"], reason: REASON },
    });
  });

  it("takes a type with no category and no family", () => {
    expect(checkedType(form({ categoryIds: [], familyIds: [] }))).toMatchObject({
      checked: { categoryIds: [], familyIds: [] },
    });
  });

  it("marks each field the contract would refuse", () => {
    expect(checkedType(form({ name: " " }))).toEqual({ invalid: { name: "missing" } });
    // The API folds a name to its letters and digits: one with none would be refused as another's.
    expect(checkedType(form({ name: "!!! ··· ?" }))).toEqual({ invalid: { name: "format" } });
    expect(checkedType(form({ name: "x".repeat(61) }))).toEqual({ invalid: { name: "tooLong" } });
    expect(checkedType(form({ reason: "  " }))).toEqual({ invalid: { reason: "missing" } });
    expect(checkedType(form({ reason: "x".repeat(501) }))).toEqual({ invalid: { reason: "tooLong" } });
    const many = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}_${String(i)}`);
    expect(checkedType(form({ categoryIds: many("cat", 30) }))).toHaveProperty("checked");
    expect(checkedType(form({ categoryIds: many("cat", 31) }))).toEqual({ invalid: { categories: "tooMany" } });
    expect(checkedType(form({ familyIds: many("prd", 200) }))).toHaveProperty("checked");
    expect(checkedType(form({ familyIds: many("prd", 201) }))).toEqual({ invalid: { families: "tooMany" } });
  });

  it("refuses a list holding an id Studio wouldn't send, rather than dropping it", () => {
    expect(checkedType(form({ categoryIds: ["cat_a", "../x"] }))).toEqual({ invalid: { categories: "refused" } });
    expect(checkedType(form({ familyIds: ["prd a"] }))).toEqual({ invalid: { families: "refused" } });
  });

  it("marks every refused field at once", () => {
    expect(checkedType({ name: "", categoryIds: ["/"], familyIds: ["/"], reason: "" })).toEqual({
      invalid: { name: "missing", categories: "refused", families: "refused", reason: "missing" },
    });
  });
});

describe("sameAsForm and changeBody", () => {
  it("sends only the fields the form changed, each whole, with the reason", () => {
    expect(changeBody(picked, checked({ familyIds: ["prd_smart_tv_43", "prd_smart_tv_32"] }))).toEqual({
      family_ids: ["prd_smart_tv_43", "prd_smart_tv_32"],
      reason: REASON,
    });
    expect(changeBody(picked, checked({ name: "Électronique", categoryIds: ["cat_electronique"] }))).toEqual({
      name: "Électronique",
      category_ids: ["cat_electronique"],
      reason: REASON,
    });
    expect(changeBody(picked, checked({ familyIds: [] }))).toEqual({ family_ids: [], reason: REASON });
  });

  it("sends nothing when the form says what the type says, in any order", () => {
    const same = checked({ categoryIds: ["cat_televiseurs", "cat_electronique"] });
    expect(sameAsForm(picked, same)).toBe(true);
    expect(changeBody(picked, same)).toBeNull();
    expect(sameAsForm(picked, checked({ name: "Électronique" }))).toBe(false);
  });

  it("makes a new type's body", () => {
    expect(createBody(checked({ familyIds: [] }))).toEqual({
      name: "Électronique et télévision",
      category_ids: ["cat_electronique", "cat_televiseurs"],
      family_ids: [],
      reason: REASON,
    });
  });
});

describe("baseOf and rebased", () => {
  it("takes a base Studio would send, each id once, else none", () => {
    expect(baseOf("Électronique", ["cat_a", "cat_a"], ["prd_a"])).toEqual({
      name: "Électronique",
      categoryIds: ["cat_a"],
      familyIds: ["prd_a"],
    });
    expect(baseOf("", [], [])).toBeNull();
    expect(baseOf("Électronique", ["../x"], [])).toBeNull();
    expect(baseOf("Électronique", [], ["prd x"])).toBeNull();
  });

  it("lays the type as now under each field left as it started, and keeps each one changed", () => {
    const base = { name: picked.name, categoryIds: picked.categoryIds, familyIds: ["prd_smart_tv_43"] };
    const now: PickedShopType = {
      ...picked,
      name: "Télévision",
      categoryIds: ["cat_televiseurs"],
      families: [...picked.families, { id: "prd_smart_tv_50", title: "Smart TV 50 pouces" }],
      version: 3,
    };
    // Only the families changed, in another order: the categories as typed count as untouched.
    const typedForm = form({ categoryIds: ["cat_televiseurs", "cat_electronique"], familyIds: [] });
    expect(
      rebased(typedForm, checked({ categoryIds: ["cat_televiseurs", "cat_electronique"], familyIds: [] }), base, now),
    ).toEqual({
      name: "Télévision",
      categoryIds: ["cat_televiseurs"],
      familyIds: [],
      reason: REASON,
    });
    const renamed = form({ name: "Électronique" });
    expect(rebased(renamed, checked({ name: "Électronique" }), base, now)).toEqual({
      name: "Électronique",
      categoryIds: ["cat_televiseurs"],
      familyIds: ["prd_smart_tv_43", "prd_smart_tv_50"],
      reason: REASON,
    });
    expect(rebased(renamed, checked({ name: "Électronique" }), null, now)).toBe(renamed);
  });
});

describe("foundFamilies and familySearchQuery", () => {
  const family = (id: string, state: string, version: Record<string, unknown>) => ({
    id,
    kind: "family",
    state,
    category_id: "cat_televiseurs",
    ...version,
  });

  it("keeps the families a type may take, by Studio's current title", () => {
    expect(
      foundFamilies({
        items: [
          family("prd_smart_tv_32", "published", {
            published: { title: "Smart TV 32 pouces" },
            draft: { title: "Smart TV 32 pouces HD" },
          }),
          family("prd_smart_tv_50", "draft", { draft: { title: "Smart TV 50 pouces" } }),
          family("prd_smart_tv_55", "review", { draft: { title: "Smart TV 55 pouces" } }),
          family("prd_smart_tv_24", "archived", { published: { title: "Smart TV 24 pouces" } }),
          { id: "var_ecranor_43ex1", kind: "variant", state: "published", published: { title: "Écranor 43EX1" } },
        ],
      }),
    ).toEqual([
      { id: "prd_smart_tv_32", title: "Smart TV 32 pouces HD", draft: false },
      { id: "prd_smart_tv_50", title: "Smart TV 50 pouces", draft: true },
      { id: "prd_smart_tv_55", title: "Smart TV 55 pouces", draft: true },
    ]);
    expect(foundFamilies({ items: [] })).toEqual([]);
  });

  it("refuses an answer that breaks the contract", () => {
    expect(foundFamilies({ items: [family("../x", "draft", { draft: { title: "x" } })] })).toBeNull();
    expect(foundFamilies({ items: [family("prd_x", "draft", {})] })).toBeNull();
    expect(foundFamilies({})).toBeNull();
  });

  it("asks for families only, by the words given", () => {
    expect(familySearchQuery("télé 32")).toBe("?kind=family&q=t%C3%A9l%C3%A9+32&limit=20");
  });
});

describe("categoryChoices and byPath", () => {
  const category = (id: string, name: string, depth: number, parent_id?: string) =>
    ({ id, name, depth, ...(parent_id === undefined ? {} : { parent_id }) }) as StudioCategory;

  it("names each category by its path, at any depth", () => {
    expect(
      categoryChoices([
        category("cat_electronique", "Électronique", 1),
        category("cat_televiseurs", "Téléviseurs", 2, "cat_electronique"),
        category("cat_oled", "OLED", 3, "cat_televiseurs"),
      ]),
    ).toEqual([
      { id: "cat_electronique", path: "Électronique", depth: 1 },
      { id: "cat_televiseurs", path: "Électronique · Téléviseurs", depth: 2 },
      { id: "cat_oled", path: "Électronique · Téléviseurs · OLED", depth: 3 },
    ]);
  });

  it("orders them by path, each after its parent, accents aside", () => {
    expect(
      byPath([
        { id: "a", path: "Vêtements" },
        { id: "b", path: "Électronique · Téléviseurs" },
        { id: "c", path: "Alimentation · Riz" },
        { id: "d", path: "Électronique" },
        { id: "e", path: "Alimentation" },
      ]).map((choice) => choice.id),
    ).toEqual(["e", "c", "d", "b", "a"]);
  });
});
