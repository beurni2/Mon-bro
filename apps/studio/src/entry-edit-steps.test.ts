// S02's editor and new entries, on Studio's server (app/(studio)/catalogue/produits/[id]/save.ts,
// app/(studio)/catalogue/produits/creation.ts), with the API client and the viewer's roles replaced:
// a save built from the entry and schema Studio read itself, sent as a PUT under `If-Match` with no
// key, what each answer does, a save in doubt; a creation under one Idempotency-Key per body, never a
// second body while one is in doubt (T54, T64).
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fieldOf, save } from "../app/(studio)/catalogue/produits/[id]/save.ts";
import { stateOf } from "../app/(studio)/catalogue/produits/[id]/steps.ts";
import { create, createStateOf, parentOf, type CreateState } from "../app/(studio)/catalogue/produits/creation.ts";
import { call, type ApiResult, type CatalogEntryBody, type StudioCategoryListBody } from "./api.ts";
import type { EntryVersion } from "./entries.ts";
import { valuesOf, type FormValues } from "./entry-form.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["admin"])) }));

const called = vi.mocked(call);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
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

describe("creating an entry", () => {
  type Form = Extract<CreateState, { view: "form" }>;
  const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
  const fresh = (): Form => ({ view: "form", command: { key: KEY, sentFor: null } });
  /** The form a creation left, as the browser sends it back. */
  const formOf = (outcome: Awaited<ReturnType<typeof create>>): Form => {
    if (outcome.ended || "created" in outcome || outcome.state.view !== "form") throw new Error("outcome");
    return { ...outcome.state, ...createStateOf(JSON.parse(JSON.stringify(outcome.state))) };
  };
  /** Sent, its answer lost, then sent again while the categories can't be read. */
  const cutThenUnreadable = (from: Form, values: FormValues) => {
    called.mockResolvedValueOnce(unreachable);
    const press = { key: "2f7d4c1a-9b3e-4f60-8a57-6c1d0e9b2a34", again: true };
    return create(from, { kind: "family", id: "cat_televiseurs" }, values, "tok", undefined, press);
  };
  const keysSent = () =>
    called.mock.calls.filter((c) => c[0] === "createCatalogFamily").map((c) => c[1].idempotencyKey);
  const familyForm = (fields: Partial<FormValues> = {}): FormValues => ({
    ...valuesOf(version({ title: "Smart TV 32 pouces", attributes: [] })),
    ...fields,
  });

  it("creates a family in its category under a key, and opens it", async () => {
    called.mockResolvedValueOnce(ok(CATEGORIES));
    called.mockResolvedValueOnce(ok({ ...FAMILY, id: "prd_smart_tv_32" }));
    const outcome = await create(
      fresh(),
      { kind: "family", id: "cat_televiseurs" },
      familyForm({ required: ["ecran_pouces"] }),
      "tok",
      undefined,
    );
    expect(outcome).toEqual({ ended: false, created: "prd_smart_tv_32" });
    expect(called.mock.calls[1]).toEqual([
      "createCatalogFamily",
      {
        method: "post",
        path: "/v1/studio/catalog-families",
        body: {
          category_id: "cat_televiseurs",
          title: "Smart TV 32 pouces",
          required_attribute_keys: ["ecran_pouces"],
        },
        token: "tok",
        idempotencyKey: "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70",
        mock: undefined,
      },
    ]);
  });

  it("creates a variant with its family's values, read by Studio itself", async () => {
    called.mockResolvedValueOnce(ok(CATEGORIES));
    called.mockResolvedValueOnce(ok(FAMILY));
    called.mockResolvedValueOnce(ok({ ...ENTRY, id: "var_ecranor_43ex1" }));
    const form = typed({
      title: "Écranor 43EX1",
      brand: "Écranor",
      model: "43EX1",
      attributes: { ecran_pouces: "32" },
    });
    expect(await create(fresh(), { kind: "variant", id: "prd_smart_tv_43" }, form, "tok", undefined)).toEqual({
      ended: false,
      created: "var_ecranor_43ex1",
    });
    expect(called.mock.calls[2]?.[1].body).toMatchObject({
      family_id: "prd_smart_tv_43",
      attributes: [{ type: "number", key: "ecran_pouces", value: 43 }],
    });
  });

  it("sends nothing while the form lacks a field, or names a family that isn't one", async () => {
    called.mockResolvedValueOnce(ok(CATEGORIES));
    expect(
      await create(fresh(), { kind: "family", id: "cat_televiseurs" }, familyForm({ title: "" }), "tok", undefined),
    ).toMatchObject({
      state: { view: "form", invalid: { title: "missing" } },
    });
    called.mockResolvedValueOnce(ok(CATEGORIES));
    called.mockResolvedValueOnce(ok(ENTRY));
    expect(
      await create(fresh(), { kind: "variant", id: "var_telesahel_43ts" }, typed(), "tok", undefined),
    ).toMatchObject({
      state: { view: "form", problem: { kind: "parentGone" } },
    });
    expect(called.mock.calls.map((c) => c[0])).not.toContain("createCatalogFamily");
    expect(called.mock.calls.map((c) => c[0])).not.toContain("createCatalogVariant");
  });

  it("sends every creation under the form's one key, whatever its words became (T54)", async () => {
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "title" }));
    const refused = formOf(await create(fresh(), parent, familyForm({ title: "—" }), "tok", undefined));
    expect(refused).not.toHaveProperty("unanswered");
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(unreachable);
    const lost = formOf(await create(refused, parent, familyForm(), "tok", undefined));
    expect(lost).toMatchObject({ problem: { kind: "unreachable" }, unanswered: KEY });
    // Other words while that one is in doubt: they go under the same key, so they can't make a second.
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(unreachable);
    const other = formOf(await create(lost, parent, familyForm({ title: "Autre titre" }), "tok", undefined));
    expect(other).toMatchObject({ problem: { kind: "doubtChanged" }, unanswered: KEY });
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(ok({ ...FAMILY, id: "prd_smart_tv_32" }));
    expect(await create(other, parent, familyForm(), "tok", undefined)).toEqual({
      ended: false,
      created: "prd_smart_tv_32",
    });
    expect(keysSent()).toEqual([KEY, KEY, KEY, KEY]);
  });

  it("keeps a creation in doubt through a throttle, which the API answers before it looks up the key", async () => {
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(unreachable);
    const lost = await create(fresh(), parent, familyForm(), "tok", undefined);
    if (lost.ended || "created" in lost || lost.state.view !== "form") throw new Error("outcome");
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(refusal("RATE_LIMITED"));
    expect(await create(lost.state, parent, familyForm(), "tok", undefined)).toMatchObject({
      state: { unanswered: "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70" },
    });
  });

  it("keeps in doubt a creation sent again after a cut, whatever stops it before it's sent (T54)", async () => {
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    const press = { key: "2f7d4c1a-9b3e-4f60-8a57-6c1d0e9b2a34", again: true };
    for (const [answer, said] of [
      [unreachable, { problem: { kind: "unreachable" }, unanswered: KEY }],
      [refusal("INTERNAL"), { problem: { kind: "refused" }, unanswered: KEY }],
      [refusal("NOT_FOUND"), { problem: { kind: "parentGone" }, unanswered: KEY }],
      [refusal("FORBIDDEN"), { view: "refused", uncertain: true }],
    ] as const) {
      called.mockResolvedValueOnce(answer);
      expect(await create(fresh(), parent, familyForm(), "tok", undefined, press)).toMatchObject({ state: said });
    }
    expect(called.mock.calls.map((c) => c[0])).not.toContain("createCatalogFamily");
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(refusal("RATE_LIMITED"));
    const throttled = await create(fresh(), parent, familyForm(), "tok", undefined);
    if (throttled.ended || "created" in throttled || throttled.state.view !== "form") throw new Error("outcome");
    expect(throttled.state).not.toHaveProperty("unanswered");
  });

  it("keeps a creation answered with an id Studio won't open in doubt, so its retry gets the same receipt (T54)", async () => {
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    called.mockResolvedValueOnce(ok(CATEGORIES));
    called.mockResolvedValueOnce(ok({ ...FAMILY, id: "../x" }));
    const odd = await create(fresh(), parent, familyForm(), "tok", undefined);
    if (odd.ended || "created" in odd) throw new Error("outcome");
    expect(odd.state).toMatchObject({ view: "form", problem: { kind: "unreachable" } });
    const back = createStateOf(JSON.parse(JSON.stringify(odd.state)));
    expect(back).toMatchObject({ unanswered: "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70" });
  });

  it("says the parent is gone, or marks a field, as the API answers", async () => {
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    called.mockResolvedValueOnce(ok(CATEGORIES));
    called.mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "category_id" }));
    expect(await create(fresh(), parent, familyForm(), "tok", undefined)).toMatchObject({
      state: { problem: { kind: "parentGone" } },
    });
    called.mockResolvedValueOnce(ok(CATEGORIES));
    called.mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "title" }));
    expect(await create(fresh(), parent, familyForm(), "tok", undefined)).toMatchObject({
      state: { invalid: { title: "format" } },
    });
  });

  it("says a product may have been made with other words, and keeps to its key (T54)", async () => {
    // Recorded, its answer cut, sent again while the categories can't be read, then changed.
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    const lost = formOf(await cutThenUnreadable(fresh(), familyForm()));
    expect(lost).toMatchObject({ problem: { kind: "unreachable" }, unanswered: KEY });
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(refusal("IDEMPOTENCY_MISMATCH"));
    const other = formOf(await create(lost, parent, familyForm({ title: "Autre titre" }), "tok", undefined));
    expect(other).toMatchObject({ problem: { kind: "doubtChanged" }, unanswered: KEY });
    // Refused for its own words, before the key is looked up: that settles nothing of the first.
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "title" }));
    const refused = formOf(await create(other, parent, familyForm({ title: "—" }), "tok", undefined));
    expect(refused).toMatchObject({ invalid: { title: "format" }, unanswered: KEY });
    // Still unread, or no answer: never « Créez-le à nouveau sans rien modifier », since the words changed.
    called.mockResolvedValueOnce(unreachable);
    expect(formOf(await create(refused, parent, familyForm(), "tok", undefined)).problem).toEqual({
      kind: "doubtChanged",
    });
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(unreachable);
    expect(formOf(await create(refused, parent, familyForm(), "tok", undefined)).problem).toEqual({
      kind: "doubtChanged",
    });
    // The first words again: the first receipt.
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(ok({ ...FAMILY, id: "prd_smart_tv_32" }));
    expect(await create(refused, parent, familyForm(), "tok", undefined)).toEqual({
      ended: false,
      created: "prd_smart_tv_32",
    });
    expect(new Set(keysSent())).toEqual(new Set([KEY]));
  });

  it("says a form opened again after its creation made one already, and gives it a new key", async () => {
    const parent = { kind: "family", id: "cat_televiseurs" } as const;
    called.mockResolvedValueOnce(ok(CATEGORIES)).mockResolvedValueOnce(refusal("IDEMPOTENCY_MISMATCH"));
    const used = formOf(await create(fresh(), parent, familyForm({ title: "Autre titre" }), "tok", undefined));
    expect(used).toMatchObject({ problem: { kind: "alreadyUsed" }, command: { sentFor: null } });
    expect(used).not.toHaveProperty("unanswered");
    expect(used.command.key).toMatch(UUID);
    expect(used.command.key).not.toBe(KEY);
  });

  it("checks the parent a form names, and the state the browser sends back", () => {
    expect(parentOf("family", "cat_televiseurs")).toEqual({ kind: "family", id: "cat_televiseurs" });
    expect(parentOf("variant", "../x")).toBeNull();
    expect(parentOf("other", "cat_televiseurs")).toBeNull();
    expect(createStateOf({ view: "form", command: { key: "nope", sentFor: null } }).command.key).toMatch(UUID);
  });
});
