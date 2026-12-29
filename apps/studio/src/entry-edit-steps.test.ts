// S02's editor on Studio's server (app/(studio)/catalogue/produits/[id]/save.ts), with the API client and the
// viewer's roles replaced: a save built from the entry and schema Studio read itself, sent as a PUT under
// `If-Match` with no key, what each answer does, a save in doubt (T54, T64).
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fieldOf, save } from "../app/(studio)/catalogue/produits/[id]/save.ts";
import { stateOf } from "../app/(studio)/catalogue/produits/[id]/steps.ts";
import { call, type ApiResult, type CatalogEntryBody, type StudioCategoryListBody } from "./api.ts";
import type { EntryVersion } from "./entries.ts";
import { valuesOf, type FormValues } from "./entry-form.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["admin"])) }));

const called = vi.mocked(call);
// An operator as call() keeps it (src/operators.ts): its name alone, here none.
const founder = {};
const TARGET = { id: "var_telesahel_43ts", version: 3 };
const screen = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  value: 43,
  display: "43 pouces",
  on_card: true,
} as const;

const CATEGORIES: StudioCategoryListBody = {
  items: [
    {
      id: "cat_televiseurs",
      name: "Téléviseurs",
      depth: 2,
      schema: {
        number: 1,
        state: "published",
        attributes: [
          {
            type: "number",
            key: "ecran_pouces",
            label: "Écran",
            required: true,
            on_card: true,
            comparison: "at_least",
            unit: "pouces",
          },
          { type: "boolean", key: "wifi", label: "Wi-Fi", required: false, on_card: true, comparison: "equal" },
        ],
        saved_at: "2026-12-01T09:00:00Z",
        saved_by: founder,
      },
      entries: 4,
      version: 3,
      updated_at: "2026-12-01T09:00:00Z",
    },
  ],
};

const version = (fields: Partial<EntryVersion> = {}): EntryVersion => ({
  number: 1,
  title: "Télésahel 43TS · 43 pouces",
  brand: "Télésahel",
  model: "43TS",
  pack: { count: 1 },
  generic: false,
  attributes: [screen],
  conditions: ["new"],
  aliases: [],
  schema_version: 1,
  ready_for_review: false,
  saved_at: "2026-12-01T10:20:00Z",
  saved_by: founder,
  ...fields,
});

const ENTRY: CatalogEntryBody = {
  id: "var_telesahel_43ts",
  kind: "variant",
  state: "published",
  category_id: "cat_televiseurs",
  family: { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" },
  published: version(),
  registrations: 1,
  version: 3,
  created_at: "2026-12-01T10:20:00Z",
  updated_at: "2026-12-01T10:20:00Z",
};
const FAMILY: CatalogEntryBody = {
  ...ENTRY,
  id: "prd_smart_tv_43",
  kind: "family",
  published: version({ title: "Smart TV 43 pouces", attributes: [screen] }),
};
const SAVED: CatalogEntryBody = { ...ENTRY, state: "published", draft: version({ number: 2 }), version: 4 };

const ok = <T>(data: T): ApiResult<T> => ({ ok: true, status: 200, data });
const refusal = (code: string, extra: object = {}): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status: 409,
  error: { code, message: "…", request_id: "req_x", ...extra } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

/** The entry and the categories, as Studio reads them before a save, then a variant's family once
 * the entry is as the form read it (null: not read, the save stopping before). */
function reads(entry: CatalogEntryBody = ENTRY, family: CatalogEntryBody | null = FAMILY): void {
  called.mockResolvedValueOnce(ok(entry));
  called.mockResolvedValueOnce(ok(CATEGORIES));
  if (entry.kind === "variant" && family !== null) called.mockResolvedValueOnce(ok(family));
}

const typed = (fields: Partial<FormValues> = {}): FormValues => ({ ...valuesOf(version()), ...fields });

beforeEach(() => {
  called.mockReset();
});

describe("saving the editor's changes", () => {
  it("sends only what changed, as a PUT under If-Match and no key, and reads the entry again (cat §8.2)", async () => {
    reads();
    called.mockResolvedValueOnce(ok(SAVED));
    const outcome = await save(
      TARGET,
      typed({ aliases: "télé 43", attributes: { ecran_pouces: "43", wifi: "true" } }),
      false,
      "tok",
      undefined,
    );
    expect(outcome).toEqual({ ended: false, state: { view: "entry", saved: { number: 2, version: 4 } }, reread: true });
    expect(called.mock.calls[2]?.[0]).toBe("getStudioCatalogEntry");
    expect(called.mock.calls[2]?.[1]).toMatchObject({ path: "/v1/studio/catalog-entries/prd_smart_tv_43" });
    expect(called.mock.calls[3]).toEqual([
      "saveCatalogVersion",
      {
        method: "put",
        path: "/v1/studio/catalog-entries/var_telesahel_43ts/draft",
        body: {
          aliases: ["télé 43"],
          attributes: [
            { type: "number", key: "ecran_pouces", value: 43 },
            { type: "boolean", key: "wifi", value: true },
          ],
        },
        token: "tok",
        ifMatch: 3,
        mock: undefined,
      },
    ]);
    expect(called.mock.calls[3]?.[1]).not.toHaveProperty("idempotencyKey");
  });

  it("sends nothing when the entry moved, was archived, or nothing changed, or a field is refused", async () => {
    reads({ ...ENTRY, version: 4 }, null);
    expect(await save(TARGET, typed({ title: "Autre" }), false, "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", notice: "changed", saving: true },
      reread: true,
    });
    // Archived since, which moved its version too: said as archived.
    reads({ ...ENTRY, state: "archived", version: 4 }, null);
    expect(await save(TARGET, typed({ title: "Autre" }), false, "tok", undefined)).toMatchObject({
      state: { view: "entry", notice: "archived", saving: true },
    });
    reads();
    expect(await save(TARGET, typed(), false, "tok", undefined)).toMatchObject({
      state: { view: "entry", unchanged: true, saving: true },
    });
    reads();
    expect(await save(TARGET, typed({ brand: "Autre" }), false, "tok", undefined)).toMatchObject({
      state: { view: "entry", invalid: { brand: "fixed" }, saving: true },
    });
    expect(called.mock.calls.map((c) => c[0])).not.toContain("saveCatalogVersion");
  });

  it("reads the page again when what a draft without a reference lacks has no field there, and not when it has one (FQ158)", async () => {
    const draft = { ...version({ attributes: [] }) };
    delete draft.model;
    const entry: CatalogEntryBody = { ...ENTRY, state: "draft", draft };
    delete entry.published;
    const unstated: CatalogEntryBody = { ...FAMILY, published: version({ title: "Smart TV", attributes: [] }) };
    const saving = async (attributes: FormValues["attributes"]) => {
      reads(entry, unstated);
      return save(TARGET, { ...valuesOf(draft), attributes }, false, "tok", undefined);
    };
    const lacks = { view: "entry", invalid: { attribute_ecran_pouces: "missing" }, saving: true };
    expect(await saving({})).toEqual({ ended: false, state: lacks, reread: true });
    expect(await saving({ ecran_pouces: "" })).toEqual({ ended: false, state: lacks, reread: false });
  });

  it("keeps a save with no answer in doubt, and says a conflict after it may be the operator's own", async () => {
    reads();
    called.mockResolvedValueOnce(unreachable);
    const lost = await save(TARGET, typed({ title: "Télésahel 43TS (corrigé)" }), false, "tok", undefined);
    expect(lost).toEqual({
      ended: false,
      state: { view: "entry", problem: { kind: "unsaved" }, saveDoubt: true, saving: true },
      reread: false,
    });
    if (lost.ended) throw new Error("ended");
    const back = stateOf(JSON.parse(JSON.stringify(lost.state)));
    expect(back).toEqual({ view: "entry", saveDoubt: true });
    reads({ ...ENTRY, version: 4 }, null);
    expect(await save(TARGET, typed({ title: "Télésahel 43TS (corrigé)" }), true, "tok", undefined)).toMatchObject({
      state: { view: "entry", notice: "changed", uncertain: true, saving: true },
    });
  });

  it("marks the field a refusal names, and reads the entry again on a conflict", async () => {
    reads();
    called.mockResolvedValueOnce(refusal("MATERIAL_CHANGE", { param: "pack" }));
    expect(await save(TARGET, typed({ title: "TV" }), false, "tok", undefined)).toMatchObject({
      state: { view: "entry", invalid: { pack_count: "fixed" }, saving: true },
    });
    reads();
    called.mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "aliases" }));
    expect(await save(TARGET, typed({ title: "TV" }), false, "tok", undefined)).toMatchObject({
      state: { view: "entry", invalid: { aliases: "format" }, saving: true },
    });
    reads();
    called.mockResolvedValueOnce(refusal("VERSION_CONFLICT"));
    expect(await save(TARGET, typed({ title: "TV" }), false, "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", notice: "changed", saving: true },
      reread: true,
    });
    reads();
    called.mockResolvedValueOnce(refusal("STATE_CONFLICT"));
    expect(await save(TARGET, typed({ title: "TV" }), false, "tok", undefined)).toMatchObject({
      state: { view: "entry", notice: "archived", saving: true },
      reread: true,
    });
  });

  it("names a field inside the pack by its path, and one in a list by the list", () => {
    expect(fieldOf("pack.size.value")).toBe("pack_size");
    expect(fieldOf("pack.size")).toBe("pack_size");
    expect(fieldOf("pack.container")).toBe("pack_container");
    expect(fieldOf("pack.count")).toBe("pack_count");
    expect(fieldOf("pack")).toBe("pack_count");
    expect(fieldOf("required_attribute_keys")).toBe("required");
    expect(fieldOf("attributes")).toBe("attributes");
    expect(fieldOf(undefined)).toBe("form");
  });

  it("states a variant's family values as Studio reads the family, and sends nothing without it", async () => {
    const draft = version({ attributes: [screen] });
    const unpublished = Object.fromEntries(
      Object.entries({ ...ENTRY, state: "draft", draft }).filter(([key]) => key !== "published"),
    ) as CatalogEntryBody;
    const wifi = { type: "boolean", key: "wifi", label: "Wi-Fi", value: true, display: "Oui", on_card: true } as const;
    reads(unpublished, { ...FAMILY, published: version({ title: "Smart TV 43 pouces", attributes: [screen, wifi] }) });
    called.mockResolvedValueOnce(ok(SAVED));
    await save(
      TARGET,
      { ...valuesOf(draft), title: "TV", attributes: { ecran_pouces: "43", wifi: "false" } },
      false,
      "tok",
      undefined,
    );
    expect(called.mock.calls[3]?.[1]).toMatchObject({
      body: {
        title: "TV",
        attributes: [
          { type: "number", key: "ecran_pouces", value: 43 },
          { type: "boolean", key: "wifi", value: true },
        ],
      },
    });
    called.mockReset();
    called.mockResolvedValueOnce(ok(unpublished));
    called.mockResolvedValueOnce(ok(CATEGORIES));
    called.mockResolvedValueOnce(unreachable);
    expect(await save(TARGET, { ...valuesOf(draft), title: "TV" }, false, "tok", undefined)).toMatchObject({
      state: { view: "entry", problem: { kind: "unreachable" }, saving: true },
    });
    expect(called.mock.calls.map((c) => c[0])).not.toContain("saveCatalogVersion");
  });

  it("ends the session on 401 and shows the refused state on 403, at the read or the save", async () => {
    called.mockResolvedValueOnce(refusal("UNAUTHENTICATED"));
    called.mockResolvedValueOnce(ok(CATEGORIES));
    expect(await save(TARGET, typed(), false, "tok", undefined)).toEqual({ ended: true });
    reads();
    called.mockResolvedValueOnce(refusal("FORBIDDEN"));
    expect(await save(TARGET, typed({ title: "TV" }), false, "tok", undefined)).toMatchObject({
      state: { view: "refused", operation: "saveCatalogVersion", roles: ["admin"], reference: "req_x" },
    });
  });

  it("says an earlier save in doubt when the role is refused, at the read or the save (T54)", async () => {
    called.mockResolvedValueOnce(refusal("FORBIDDEN"));
    called.mockResolvedValueOnce(ok(CATEGORIES));
    expect(await save(TARGET, typed(), true, "tok", undefined)).toMatchObject({
      state: { view: "refused", uncertain: true },
    });
    reads();
    called.mockResolvedValueOnce(refusal("FORBIDDEN"));
    expect(await save(TARGET, typed({ title: "TV" }), true, "tok", undefined)).toMatchObject({
      state: { view: "refused", uncertain: true },
    });
    reads();
    called.mockResolvedValueOnce(refusal("FORBIDDEN"));
    const first = await save(TARGET, typed({ title: "TV" }), false, "tok", undefined);
    expect(first).toMatchObject({ state: { view: "refused" } });
    expect(first).not.toHaveProperty("state.uncertain");
  });
});
