// S02 / Types de boutique on Studio's server (app/(studio)/catalogue/types/steps.ts and actions.ts),
// with the API client, the viewer's roles, the cookies and the sign-out replaced: a change reads the
// type first and is a PATCH under `If-Match`, with no key and only the fields it changes; a type
// changed meanwhile is never sent to, and a change in doubt whose type now says what the form says
// counts as saved; a creation keeps its key while its body is the same (T54); every answer the
// contract allows leads to its own state; the forms' fields are read, never trusted.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTypeStep, saveTypeStep } from "../app/(studio)/catalogue/types/actions.ts";
import {
  createStateOf,
  createType,
  doubtOf,
  saveTargetOf,
  saveType,
  type CreateFormState,
  type CreateOutcome,
  type SaveOutcome,
  type SaveTarget,
} from "../app/(studio)/catalogue/types/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import type { TypeBase, TypeForm } from "./shop-types.ts";
import { endSession } from "./sign-out.ts";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));
vi.mock("./cookies.ts", () => ({ sessionState: vi.fn(), mockCookie: vi.fn() }));
vi.mock("./sign-out.ts", () => ({ endSession: vi.fn() }));
vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const REASON = "Présenter les téléviseurs 32 pouces aux boutiques Électronique.";

const tv = (fields: Record<string, unknown> = {}) => ({
  id: "sht_electronique_tv",
  name: "Électronique et télévision",
  category_ids: ["cat_electronique", "cat_televiseurs"],
  families: [{ id: "prd_smart_tv_43", title: "Smart TV 43 pouces" }],
  version: 2,
  updated_at: "2026-12-01T11:00:00Z",
  ...fields,
});
const food = {
  id: "sht_alimentation",
  name: "Alimentation générale",
  category_ids: ["cat_alimentation"],
  families: [],
  version: 1,
  updated_at: "2026-12-01T11:00:00Z",
};
const both = [
  { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" },
  { id: "prd_smart_tv_32", title: "Smart TV 32 pouces" },
];
const listed = (type = tv()) => ({ items: [food, type] });

const ok = <T>(data: T, status = 200): ApiResult<T> => ({
  ok: true,
  status,
  data,
  answeredAt: "2026-12-02T08:41:00.000Z",
});
const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, ...(param ? { param } : {}) } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

const TARGET: SaveTarget = { typeId: "sht_electronique_tv", version: 2 };
// The type as the form's page read it, at version 2.
const BASE: TypeBase = {
  name: "Électronique et télévision",
  categoryIds: ["cat_electronique", "cat_televiseurs"],
  familyIds: ["prd_smart_tv_43"],
};
const typed = (fields: Partial<TypeForm> = {}): TypeForm => ({
  name: "Électronique et télévision",
  categoryIds: ["cat_electronique", "cat_televiseurs"],
  familyIds: ["prd_smart_tv_43", "prd_smart_tv_32"],
  reason: REASON,
  ...fields,
});

const saveState = (outcome: SaveOutcome) => {
  if (outcome.ended || "saved" in outcome) throw new Error("not a state");
  return outcome.state;
};
const NEW: CreateFormState = { view: "form", command: { key: KEY, sentFor: null } };
const createState = (outcome: CreateOutcome) => {
  if (outcome.ended || "created" in outcome) throw new Error("not a state");
  return outcome.state;
};

beforeEach(() => {
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue(undefined);
  vi.mocked(endSession).mockReset();
});

describe("saveTargetOf and doubtOf", () => {
  it("takes a type and a version Studio would send, else nothing", () => {
    expect(saveTargetOf("sht_electronique_tv", "2")).toEqual(TARGET);
    expect(saveTargetOf("../x", "2")).toBeNull();
    expect(saveTargetOf("sht_electronique_tv", "0")).toBeNull();
    expect(saveTargetOf("sht_electronique_tv", "2.5")).toBeNull();
  });

  it("reads only whether a change is in doubt from the state sent back", () => {
    expect(doubtOf({ view: "form", unanswered: true })).toBe(true);
    expect(doubtOf({ view: "form", unanswered: "yes" })).toBe(false);
    expect(doubtOf(null)).toBe(false);
  });
});

describe("saveType", () => {
  it("reads the type, then sends only what changed, with the reason, under If-Match and no key", async () => {
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(ok(tv({ families: both, version: 3 })));
    expect(await saveType(TARGET, typed(), BASE, false, "tok", undefined)).toEqual({
      ended: false,
      saved: "sht_electronique_tv",
    });
    expect(called).toHaveBeenNthCalledWith(1, "listStudioShopTypes", {
      method: "get",
      path: "/v1/studio/shop-types",
      token: "tok",
      mock: undefined,
    });
    expect(called).toHaveBeenNthCalledWith(2, "updateShopType", {
      method: "patch",
      path: "/v1/studio/shop-types/sht_electronique_tv",
      body: { family_ids: ["prd_smart_tv_43", "prd_smart_tv_32"], reason: REASON },
      token: "tok",
      ifMatch: 2,
      mock: undefined,
    });
  });

  it("marks the form's refused fields and sends nothing", async () => {
    expect(saveState(await saveType(TARGET, typed({ name: "", reason: "" }), BASE, false, "tok", undefined))).toEqual({
      view: "form",
      typed: typed({ name: "", reason: "" }),
      invalid: { name: "missing", reason: "missing" },
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("sends nothing when the form says what the type says", async () => {
    called.mockResolvedValueOnce(ok(listed()));
    const same = typed({ familyIds: ["prd_smart_tv_43"] });
    expect(saveState(await saveType(TARGET, same, BASE, false, "tok", undefined))).toEqual({
      view: "form",
      typed: same,
      problem: { kind: "unchanged" },
    });
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("never sends to a type changed meanwhile: shows it, lays it under the fields left untouched, takes its version", async () => {
    called.mockResolvedValueOnce(
      ok(listed(tv({ name: "Électronique", category_ids: ["cat_electronique"], version: 3 }))),
    );
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toEqual({
      view: "form",
      version: 3,
      // The name and categories as the other operator left them; the families as this one ticked them.
      typed: typed({ name: "Électronique", categoryIds: ["cat_electronique"] }),
      problem: {
        kind: "changed",
        current: {
          name: "Électronique",
          categoryIds: ["cat_electronique"],
          families: [{ id: "prd_smart_tv_43", title: "Smart TV 43 pouces" }],
        },
      },
    });
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("keeps every field as typed when the form sent no base it can read", async () => {
    called.mockResolvedValueOnce(ok(listed(tv({ name: "Électronique", version: 3 }))));
    expect(saveState(await saveType(TARGET, typed(), null, false, "tok", undefined))).toMatchObject({
      version: 3,
      typed: typed(),
      problem: { kind: "changed" },
    });
  });

  it("says a type someone else changed the same way, never claiming this change was saved", async () => {
    called.mockResolvedValueOnce(ok(listed(tv({ families: both, version: 3 }))));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toMatchObject({
      version: 3,
      typed: typed(),
      problem: { kind: "changed" },
    });
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("counts a change in doubt as saved when the type now says what the form says", async () => {
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(unreachable);
    const first = saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined));
    expect(first).toEqual({ view: "form", typed: typed(), problem: { kind: "unreachable" }, unanswered: true });
    called.mockResolvedValueOnce(ok(listed(tv({ families: both, version: 3 }))));
    expect(await saveType(TARGET, typed(), BASE, doubtOf(first), "tok", undefined)).toEqual({
      ended: false,
      saved: "sht_electronique_tv",
    });
    expect(called).toHaveBeenCalledTimes(3);
  });

  it("keeps a change in doubt while the read fails, and through a throttle", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(saveState(await saveType(TARGET, typed(), BASE, true, "tok", undefined))).toMatchObject({
      problem: { kind: "unreachable" },
      unanswered: true,
    });
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(saveState(await saveType(TARGET, typed(), BASE, true, "tok", undefined))).toMatchObject({
      problem: { kind: "refused", reference: "req_rate_limited" },
      unanswered: true,
    });
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).not.toHaveProperty("unanswered");
  });

  it("reads the type again after VERSION_CONFLICT and shows it as changed", async () => {
    called
      .mockResolvedValueOnce(ok(listed()))
      .mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"))
      .mockResolvedValueOnce(ok(listed(tv({ category_ids: ["cat_electronique"], version: 3 }))));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toMatchObject({
      version: 3,
      problem: { kind: "changed", current: { categoryIds: ["cat_electronique"] } },
    });
    called
      .mockResolvedValueOnce(ok(listed()))
      .mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"))
      .mockResolvedValueOnce(ok(listed()));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toMatchObject({
      problem: { kind: "refused", reference: "req_version_conflict" },
    });
  });

  it("keeps a change in doubt through VERSION_CONFLICT, which the attempt in doubt may have caused", async () => {
    called
      .mockResolvedValueOnce(ok(listed()))
      .mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"))
      .mockResolvedValueOnce(ok(listed(tv({ name: "Électronique", version: 3 }))));
    expect(saveState(await saveType(TARGET, typed(), BASE, true, "tok", undefined))).toMatchObject({
      version: 3,
      problem: { kind: "changed" },
      unanswered: true,
    });
    called
      .mockResolvedValueOnce(ok(listed()))
      .mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"))
      .mockResolvedValueOnce(unreachable);
    expect(saveState(await saveType(TARGET, typed(), BASE, true, "tok", undefined))).toMatchObject({
      problem: { kind: "unreachable" },
      unanswered: true,
    });
  });

  it("says which field the API refused", async () => {
    for (const [param, invalid] of [
      ["name", { name: "taken" }],
      ["category_ids", { categories: "refused" }],
      ["family_ids", { families: "refused" }],
    ] as const) {
      called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", param));
      expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toEqual({
        view: "form",
        typed: typed(),
        invalid,
      });
    }
  });

  it("says a type gone, from the list or from the change", async () => {
    called.mockResolvedValueOnce(ok({ items: [food] }));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toMatchObject({
      problem: { kind: "gone" },
    });
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toMatchObject({
      problem: { kind: "gone" },
    });
  });

  it("shows the refused state after FORBIDDEN, ends the session after 401", async () => {
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await saveType(TARGET, typed(), BASE, false, "tok", undefined)).toEqual({ ended: true });
  });

  it("keeps in doubt a change answered with another type, and refuses a list it can't read", async () => {
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(ok(food));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toMatchObject({
      problem: { kind: "unreachable" },
      unanswered: true,
    });
    called.mockResolvedValueOnce(ok({ items: [{ ...food, id: 3 }] }));
    expect(saveState(await saveType(TARGET, typed(), BASE, false, "tok", undefined))).toMatchObject({
      problem: { kind: "refused", reference: null },
    });
  });
});

describe("createType", () => {
  const NEW_TYPE = typed({ name: " Électroménager ", categoryIds: ["cat_electromenager"], familyIds: [] });

  it("creates the type with its key and opens it", async () => {
    called.mockResolvedValueOnce(ok(tv({ id: "sht_electromenager", version: 1 }), 201));
    expect(await createType(NEW, NEW_TYPE, "tok", undefined)).toEqual({ ended: false, created: "sht_electromenager" });
    expect(called).toHaveBeenCalledWith("createShopType", {
      method: "post",
      path: "/v1/studio/shop-types",
      body: { name: "Électroménager", category_ids: ["cat_electromenager"], family_ids: [], reason: REASON },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
  });

  it("marks the refused fields and sends nothing", async () => {
    expect(createState(await createType(NEW, typed({ name: "", reason: "" }), "tok", undefined))).toMatchObject({
      invalid: { name: "missing", reason: "missing" },
      command: { key: KEY },
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps a creation in doubt, resends only the same body under the same key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = createState(await createType(NEW, NEW_TYPE, "tok", undefined)) as CreateFormState;
    expect(first).toMatchObject({ unanswered: KEY, problem: { kind: "unreachable" } });
    expect(createState(await createType(first, { ...NEW_TYPE, name: "Maison" }, "tok", undefined))).toMatchObject({
      problem: { kind: "doubtChanged" },
    });
    expect(called).toHaveBeenCalledTimes(1);
    called.mockResolvedValueOnce(ok(tv({ id: "sht_electromenager", version: 1 }), 201));
    expect(await createType(first, NEW_TYPE, "tok", undefined)).toEqual({
      ended: false,
      created: "sht_electromenager",
    });
    expect(called.mock.calls[1]?.[1]).toMatchObject({ idempotencyKey: KEY });
  });

  it("keeps the doubt through a throttle; takes a new key after a mismatch", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = createState(await createType(NEW, NEW_TYPE, "tok", undefined)) as CreateFormState;
    expect(createState(await createType(first, NEW_TYPE, "tok", undefined))).toMatchObject({ unanswered: KEY });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const mismatch = createState(await createType(NEW, NEW_TYPE, "tok", undefined)) as CreateFormState;
    expect(mismatch.command.key).not.toBe(KEY);
    expect(mismatch.command.key).toMatch(UUID);
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = createState(await createType(NEW, NEW_TYPE, "tok", undefined)) as CreateFormState;
    expect(throttled.view).toBe("form");
    expect(throttled).not.toHaveProperty("unanswered");
  });

  it("says a name another type has, a category or a family refused", async () => {
    for (const [param, invalid] of [
      ["name", { name: "taken" }],
      ["category_ids", { categories: "refused" }],
      ["family_ids", { families: "refused" }],
    ] as const) {
      called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", param));
      expect(createState(await createType(NEW, NEW_TYPE, "tok", undefined))).toMatchObject({ invalid });
    }
  });

  it("shows the refused state after FORBIDDEN, ends the session after 401", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(createState(await createType(NEW, NEW_TYPE, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await createType(NEW, NEW_TYPE, "tok", undefined)).toEqual({ ended: true });
  });

  it("keeps in doubt a creation answered with what Studio won't read", async () => {
    called.mockResolvedValueOnce(ok({ id: "sht_x" }, 201));
    expect(createState(await createType(NEW, NEW_TYPE, "tok", undefined))).toMatchObject({
      unanswered: KEY,
      problem: { kind: "unreachable" },
    });
  });
});

describe("the actions", () => {
  const formOf = (fields: Record<string, string | readonly string[]>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) {
      for (const one of typeof value === "string" ? [value] : value) data.append(name, one);
    }
    return data;
  };

  it("reads every box of a change and what it started from, and opens the type saved", async () => {
    called.mockResolvedValueOnce(ok(listed())).mockResolvedValueOnce(ok(tv({ families: both, version: 3 })));
    const data = formOf({
      type: "sht_electronique_tv",
      version: "2",
      "base-name": "Électronique et télévision",
      "base-category": ["cat_electronique", "cat_televiseurs"],
      "base-family": ["prd_smart_tv_43"],
      name: "Électronique et télévision",
      category: ["cat_electronique", "cat_televiseurs"],
      family: ["prd_smart_tv_43", "prd_smart_tv_32"],
      reason: REASON,
    });
    await expect(saveTypeStep(null, data)).rejects.toThrow(
      "redirect /catalogue/types?type=sht_electronique_tv&enregistre=1",
    );
    expect(called.mock.calls[1]?.[1]).toMatchObject({ ifMatch: 2, body: { family_ids: both.map((f) => f.id) } });
  });

  it("lays the type as now under the fields the form left as it started", async () => {
    called.mockResolvedValueOnce(ok(listed(tv({ name: "Télévision", version: 3 }))));
    const state = await saveTypeStep(
      null,
      formOf({
        type: "sht_electronique_tv",
        version: "2",
        "base-name": "Électronique et télévision",
        "base-category": ["cat_electronique", "cat_televiseurs"],
        "base-family": ["prd_smart_tv_43"],
        name: "Électronique et télévision",
        category: ["cat_electronique", "cat_televiseurs"],
        reason: REASON,
      }),
    );
    expect(state).toMatchObject({ version: 3, typed: { name: "Télévision", familyIds: [] } });
    // A base Studio wouldn't send is no base: every field stays as typed.
    called.mockResolvedValueOnce(ok(listed(tv({ name: "Télévision", version: 3 }))));
    const tampered = await saveTypeStep(
      null,
      formOf({
        type: "sht_electronique_tv",
        version: "2",
        "base-name": "x",
        "base-family": ["../x"],
        name: "Électronique et télévision",
        reason: REASON,
      }),
    );
    expect(tampered).toMatchObject({ typed: { name: "Électronique et télévision" } });
  });

  it("does nothing for a change that names no type Studio would send", async () => {
    expect(await saveTypeStep(null, formOf({ type: "../x", version: "2" }))).toEqual({ view: "form" });
    expect(called).not.toHaveBeenCalled();
  });

  it("forgets a session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    await expect(
      saveTypeStep(null, formOf({ type: "sht_electronique_tv", version: "2", name: "x", reason: REASON })),
    ).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalled();
  });

  it("creates a type without the families a tampered form names, under the key sent back", async () => {
    called.mockResolvedValueOnce(ok(tv({ id: "sht_electromenager", version: 1 }), 201));
    const data = formOf({
      name: "Électroménager",
      category: ["cat_electromenager"],
      family: ["prd_smart_tv_43"],
      reason: REASON,
    });
    await expect(createTypeStep(NEW, data)).rejects.toThrow("redirect /catalogue/types?type=sht_electromenager&cree=1");
    expect(called.mock.calls[0]?.[1]).toMatchObject({ idempotencyKey: KEY, body: { family_ids: [] } });
  });

  it("keeps only a key and a doubt from the creation's state sent back", () => {
    expect(createStateOf({ view: "form", command: { key: KEY, sentFor: null }, unanswered: KEY, typed: {} })).toEqual({
      ...NEW,
      unanswered: KEY,
    });
    expect(createStateOf({ view: "refused" }).command.key).toMatch(UUID);
  });
});
