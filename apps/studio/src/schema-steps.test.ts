// S02 / Schémas de catégorie on Studio's server (app/(studio)/catalogue/schemas/: [id]/publish.ts,
// [id]/brouillon/save.ts, nouvelle/create.ts and their actions), with the API client, the viewer's
// roles, the cookies and the sign-out replaced: a publication goes out only with a reason, under one
// key while its body and the version read are the same, with `If-Match` (T54); a save is a PUT with
// `If-Match` and no key, checked against what the published version fixes as Studio read it; a
// category that moved since is never sent to, and a save in doubt whose draft now reads as sent
// counts as saved; a creation keeps its key while its body is the same; every answer the contract
// allows leads to its own state; and the state the browser sends back is checked.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveStep } from "../app/(studio)/catalogue/schemas/[id]/brouillon/actions.ts";
import {
  doubtOf,
  saveDraft,
  saveTargetOf,
  type SaveOutcome,
} from "../app/(studio)/catalogue/schemas/[id]/brouillon/save.ts";
import { publishStep } from "../app/(studio)/catalogue/schemas/[id]/actions.ts";
import {
  publish,
  publishStateOf,
  startPublish,
  targetOf,
  type FormState as PublishForm,
  type PublishOutcome,
  type PublishTarget,
} from "../app/(studio)/catalogue/schemas/[id]/publish.ts";
import { createStep } from "../app/(studio)/catalogue/schemas/nouvelle/actions.ts";
import {
  createCategory,
  createStateOf,
  type CreateOutcome,
  type FormState as CreateForm,
} from "../app/(studio)/catalogue/schemas/nouvelle/create.ts";
import { call, type ApiResult } from "./api.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { formsOf, type PickedAttribute, type StudioCategory } from "./schemas.ts";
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
// An operator as call() keeps it (src/operators.ts): its name alone.
const founder = { display_name: "Ben" };
const REASON = "Ajouter le HDR aux téléviseurs.";

const ecran: PickedAttribute = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "equal",
  unit: "pouces",
};
const wifi: PickedAttribute = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
};
const hdr: PickedAttribute = {
  type: "boolean",
  key: "hdr",
  label: "HDR",
  required: false,
  on_card: false,
  comparison: "equal",
};

const v1 = {
  number: 1,
  state: "published" as const,
  attributes: [ecran, wifi],
  saved_at: "2026-12-01T09:00:00Z",
  saved_by: founder,
  published_at: "2026-12-01T09:05:00Z",
  published_by: founder,
};
const v2Draft = {
  number: 2,
  state: "draft" as const,
  attributes: [ecran, wifi, hdr],
  saved_at: "2026-12-02T08:30:00Z",
  saved_by: founder,
};
const televiseurs = (fields: Partial<StudioCategory> = {}): StudioCategory => ({
  id: "cat_televiseurs",
  name: "Téléviseurs",
  parent_id: "cat_electronique",
  depth: 2,
  schema: v1,
  draft_schema: v2Draft,
  entries: 5,
  version: 4,
  updated_at: "2026-12-02T08:30:00Z",
  ...fields,
});
const published = (): StudioCategory => ({
  id: "cat_televiseurs",
  name: "Téléviseurs",
  parent_id: "cat_electronique",
  depth: 2,
  schema: { ...v2Draft, state: "published", published_at: "2026-12-02T08:41:00Z", published_by: founder },
  entries: 5,
  version: 5,
  updated_at: "2026-12-02T08:41:00Z",
});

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

beforeEach(() => {
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue(undefined);
  vi.mocked(endSession).mockReset();
});

// Publishing.

const TARGET: PublishTarget = { categoryId: "cat_televiseurs", version: 4, draftNumber: 2 };
const FRESH: PublishForm = { view: "form", command: { key: KEY, sentFor: null }, reason: "" };

const publishState = (outcome: PublishOutcome) => {
  if (outcome.ended || "published" in outcome) throw new Error("not a state");
  return outcome;
};

describe("targetOf", () => {
  it("takes the category, the version read and the draft's number", () => {
    expect(targetOf("cat_televiseurs", "4", "2")).toEqual(TARGET);
    expect(targetOf("../x", "4", "2")).toBeNull();
    expect(targetOf("cat_televiseurs", "0", "2")).toBeNull();
    expect(targetOf("cat_televiseurs", "4", "2.5")).toBeNull();
    expect(targetOf("cat_televiseurs", "", "2")).toBeNull();
  });
});

describe("publish", () => {
  it("sends nothing without a reason, and keeps what was typed", async () => {
    const outcome = publishState(await publish(FRESH, TARGET, "   ", "tok", undefined));
    expect(outcome.state).toEqual({ ...FRESH, reason: "   ", reasonMissing: true });
    expect(called).not.toHaveBeenCalled();
  });

  it("publishes the draft as read, with its key and If-Match, and says which version it published", async () => {
    called.mockResolvedValueOnce(ok(published(), 201));
    const outcome = await publish(FRESH, TARGET, ` ${REASON} `, "tok", undefined);
    expect(called).toHaveBeenCalledWith("publishCategorySchema", {
      method: "post",
      path: "/v1/studio/categories/cat_televiseurs/schema-publications",
      body: { draft_number: 2, reason: REASON },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 4,
      mock: undefined,
    });
    expect(outcome).toEqual({ ended: false, published: 2 });
  });

  it("keeps the key for the same body and version, and takes a new one when either changes", async () => {
    called.mockResolvedValue(unreachable);
    const first = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state as PublishForm;
    expect(first.command.key).toBe(KEY);
    expect(first.unanswered).toBe(KEY);
    expect(first.problem).toEqual({ kind: "unreachable" });
    const again = publishState(await publish(first, TARGET, REASON, "tok", undefined)).state as PublishForm;
    expect(again.command.key).toBe(KEY);
    const edited = publishState(await publish(first, TARGET, `${REASON} Bis.`, "tok", undefined)).state as PublishForm;
    expect(edited.command.key).not.toBe(KEY);
    expect(edited.command.key).toMatch(UUID);
    expect(edited.unanswered).toBe("*");
    const moved = publishState(await publish(first, { ...TARGET, version: 5 }, REASON, "tok", undefined))
      .state as PublishForm;
    expect(moved.command.key).not.toBe(KEY);
  });

  it("settles the doubt when its own key answers", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(ok(published(), 201));
    const first = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state as PublishForm;
    expect(await publish(first, TARGET, REASON, "tok", undefined)).toEqual({ ended: false, published: 2 });
  });

  it("keeps the doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state as PublishForm;
    expect(publishState(await publish(first, TARGET, REASON, "tok", undefined)).state).toMatchObject({
      unanswered: KEY,
    });
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state;
    expect(throttled).toMatchObject({ view: "form" });
    expect(throttled).not.toHaveProperty("unanswered");
  });

  it("reads the page again when the draft changed, the reason and the doubt kept", async () => {
    called.mockResolvedValueOnce(refusal(412, "VERSION_CONFLICT"));
    const doubtful: PublishForm = { ...FRESH, command: { key: KEY, sentFor: "x".repeat(43) }, unanswered: KEY };
    const outcome = publishState(await publish(doubtful, TARGET, REASON, "tok", undefined));
    expect(outcome.reread).toBe(true);
    expect(outcome.state).toMatchObject({
      view: "form",
      reason: REASON,
      problem: { kind: "changed" },
      unanswered: KEY,
    });
  });

  it("reads a draft number the API no longer has as a change", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "draft_number"));
    const outcome = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined));
    expect(outcome.reread).toBe(true);
    expect(outcome.state).toMatchObject({ problem: { kind: "changed" } });
  });

  it("says there's no draft any more after STATE_CONFLICT", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const outcome = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined));
    expect(outcome).toMatchObject({ reread: true, state: { problem: { kind: "noDraft" } } });
    expect(outcome.state).not.toHaveProperty("unanswered");
  });

  it("says the category is gone after NOT_FOUND (T7)", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state).toMatchObject({
      problem: { kind: "gone" },
    });
  });

  it("shows the refused state after FORBIDDEN, and ends the session after 401", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await publish(FRESH, TARGET, REASON, "tok", undefined)).toEqual({ ended: true });
  });

  it("takes a new key after IDEMPOTENCY_MISMATCH", async () => {
    called.mockResolvedValueOnce(refusal(422, "IDEMPOTENCY_MISMATCH"));
    const state = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state as PublishForm;
    expect(state.command.key).not.toBe(KEY);
    expect(state.problem).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
  });

  it("shows nothing as done for an answer about another category or another version", async () => {
    called.mockResolvedValueOnce(ok({ ...published(), id: "cat_autre" }, 201));
    const other = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state;
    expect(other).toMatchObject({ view: "form", problem: { kind: "unreachable" }, unanswered: KEY });
    called.mockResolvedValueOnce(ok(televiseurs(), 201));
    const unpublished = publishState(await publish(FRESH, TARGET, REASON, "tok", undefined)).state;
    expect(unpublished).toMatchObject({ view: "form", problem: { kind: "unreachable" }, unanswered: KEY });
  });
});

describe("publishStateOf", () => {
  it("keeps a key, a doubt and a reason the browser sent back, and nothing else", () => {
    const back = { view: "form", command: { key: KEY, sentFor: null }, reason: REASON, unanswered: KEY, extra: 1 };
    expect(publishStateOf(back)).toEqual({
      view: "form",
      command: { key: KEY, sentFor: null },
      reason: REASON,
      unanswered: KEY,
    });
    expect(publishStateOf({ view: "form", command: { key: "not-a-uuid", sentFor: null } }).command.key).toMatch(UUID);
    expect(publishStateOf({ view: "refused" }).view).toBe("form");
    expect(startPublish().command.sentFor).toBeNull();
  });
});

describe("publishStep", () => {
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };

  it("publishes for the category the form names, from the state sent back, and opens its page", async () => {
    called.mockResolvedValueOnce(ok(published(), 201));
    await expect(
      publishStep({ state: FRESH }, form({ category: "cat_televiseurs", version: "4", draft: "2", reason: REASON })),
    ).rejects.toThrow("redirect /catalogue/schemas/cat_televiseurs?publiee=2");
    expect(called.mock.calls[0]?.[1]).toMatchObject({ idempotencyKey: KEY, ifMatch: 4 });
  });

  it("asks the page to read the category again after a change", async () => {
    called.mockResolvedValueOnce(refusal(412, "VERSION_CONFLICT"));
    const result = await publishStep(
      { state: FRESH },
      form({ category: "cat_televiseurs", version: "4", draft: "2", reason: REASON }),
    );
    expect(result).toMatchObject({ reread: true, state: { problem: { kind: "changed" }, reason: REASON } });
  });

  it("does nothing for a form naming nothing Studio would send", async () => {
    const result = await publishStep({ state: FRESH }, form({ category: "../x", version: "4", draft: "2" }));
    expect(result).toEqual({ state: FRESH });
    expect(called).not.toHaveBeenCalled();
  });

  it("signs out when the session ended", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    await expect(
      publishStep({ state: FRESH }, form({ category: "cat_televiseurs", version: "4", draft: "2", reason: REASON })),
    ).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalled();
  });
});

// Saving the draft.

const SAVE = { categoryId: "cat_televiseurs", version: 4 };
const json = (attributes: readonly PickedAttribute[]) => JSON.stringify(formsOf(attributes));
const saveState = (outcome: SaveOutcome) => {
  if (outcome.ended || "saved" in outcome) throw new Error("not a state");
  return outcome.state;
};
const wider: readonly PickedAttribute[] = [ecran, wifi, hdr, { ...hdr, key: "dolby", label: "Dolby" }];

describe("saveTargetOf and doubtOf", () => {
  it("check what the form and the browser sent back", () => {
    expect(saveTargetOf("cat_televiseurs", "4")).toEqual(SAVE);
    expect(saveTargetOf("cat televiseurs", "4")).toBeNull();
    expect(saveTargetOf("cat_televiseurs", "-1")).toBeNull();
    expect(doubtOf({ view: "form", unanswered: true })).toBe(true);
    expect(doubtOf({ view: "form", unanswered: "yes" })).toBe(false);
    expect(doubtOf(null)).toBe(false);
  });
});

describe("saveDraft", () => {
  it("reads the category, then saves the draft with If-Match and no key", async () => {
    called
      .mockResolvedValueOnce(ok(televiseurs()))
      .mockResolvedValueOnce(ok(televiseurs({ draft_schema: { ...v2Draft, attributes: [...wider] }, version: 5 })));
    const outcome = await saveDraft(SAVE, json(wider), false, "tok", undefined);
    expect(outcome).toEqual({ ended: false, saved: { number: 2 } });
    expect(called).toHaveBeenNthCalledWith(1, "getStudioCategory", {
      method: "get",
      path: "/v1/studio/categories/cat_televiseurs",
      token: "tok",
      mock: undefined,
    });
    expect(called).toHaveBeenNthCalledWith(2, "saveCategorySchemaDraft", {
      method: "put",
      path: "/v1/studio/categories/cat_televiseurs/schema-draft",
      body: { attributes: wider },
      token: "tok",
      ifMatch: 4,
      mock: undefined,
    });
    expect(called.mock.calls[1]?.[1]).not.toHaveProperty("idempotencyKey");
  });

  it("marks the fields it refuses, against what the published version fixes as Studio read it", async () => {
    called.mockResolvedValueOnce(ok(televiseurs()));
    const state = saveState(
      await saveDraft(
        SAVE,
        json([
          { ...ecran, unit: "cm" },
          { ...wifi, label: "" },
        ]),
        true,
        "tok",
        undefined,
      ),
    );
    expect(state).toEqual({ view: "form", invalid: { "0.unit": "fixed", "1.label": "missing" }, unanswered: true });
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the form says what the draft already says", async () => {
    called.mockResolvedValueOnce(ok(televiseurs()));
    expect(saveState(await saveDraft(SAVE, json([ecran, wifi, hdr]), false, "tok", undefined))).toEqual({
      view: "form",
      unchanged: true,
    });
    called.mockResolvedValueOnce(ok(published()));
    expect(
      saveState(await saveDraft({ ...SAVE, version: 5 }, json([ecran, wifi, hdr]), false, "tok", undefined)),
    ).toEqual({ view: "form", unchanged: true });
  });

  it("never sends to a category that moved: saved if its draft reads as sent, else shown changed", async () => {
    const moved = televiseurs({ draft_schema: { ...v2Draft, attributes: [...wider] }, version: 5 });
    called.mockResolvedValueOnce(ok(moved));
    expect(await saveDraft(SAVE, json(wider), true, "tok", undefined)).toEqual({ ended: false, saved: { number: 2 } });
    called.mockResolvedValueOnce(ok(moved));
    const state = saveState(await saveDraft(SAVE, json([ecran]), true, "tok", undefined));
    expect(state).toMatchObject({ view: "form", unanswered: true, changed: { version: 5, draft: { number: 2 } } });
    expect(called).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(state)).not.toContain("usr_founder");
  });

  it("reads the category again after VERSION_CONFLICT", async () => {
    const moved = televiseurs({ version: 6 });
    called
      .mockResolvedValueOnce(ok(televiseurs()))
      .mockResolvedValueOnce(refusal(412, "VERSION_CONFLICT"))
      .mockResolvedValueOnce(ok(moved));
    const state = saveState(await saveDraft(SAVE, json(wider), false, "tok", undefined));
    expect(state).toMatchObject({ view: "form", changed: { version: 6 } });
    expect(state).not.toHaveProperty("unanswered");
    // Only what the editor needs comes back (T9).
    expect(Object.keys((state as { changed: object }).changed).sort()).toEqual(["draft", "id", "published", "version"]);
  });

  it("claims nothing when VERSION_CONFLICT meets the category still at the form's version", async () => {
    called
      .mockResolvedValueOnce(ok(televiseurs()))
      .mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"))
      .mockResolvedValueOnce(ok(televiseurs()));
    // Never a silent "changed" the editor wouldn't show: the answers disagree, nothing was saved, and
    // the doubt of an earlier save is settled, since the version never moved.
    expect(saveState(await saveDraft(SAVE, json(wider), true, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "refused", reference: "req_version_conflict" },
    });
  });

  it("never saves a category holding a type Studio doesn't know", async () => {
    const unknown = televiseurs();
    called.mockResolvedValueOnce(
      ok({ ...unknown, draft_schema: { ...unknown.draft_schema, attributes: [{ ...hdr, type: "text" }] } }),
    );
    expect(saveState(await saveDraft(SAVE, json(wider), false, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "refused", reference: null },
    });
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("keeps a save that got no answer in doubt", async () => {
    called.mockResolvedValueOnce(ok(televiseurs())).mockResolvedValueOnce(unreachable);
    expect(saveState(await saveDraft(SAVE, json(wider), false, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "unreachable" },
      unanswered: true,
    });
  });

  it("settles the doubt with any other answer, the version not having moved", async () => {
    called
      .mockResolvedValueOnce(ok(televiseurs()))
      .mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "attributes"));
    expect(saveState(await saveDraft(SAVE, json(wider), true, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "schemaRefused" },
    });
    called.mockResolvedValueOnce(ok(televiseurs())).mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(saveState(await saveDraft(SAVE, json(wider), true, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "gone" },
    });
  });

  it("keeps the doubt through a throttle, which the API answers before it reads the version", async () => {
    called.mockResolvedValueOnce(ok(televiseurs())).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(saveState(await saveDraft(SAVE, json(wider), true, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "refused", reference: "req_rate_limited" },
      unanswered: true,
    });
  });

  it("says the category is gone, refused or unanswered when it can't be read", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(saveState(await saveDraft(SAVE, json(wider), false, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "gone" },
    });
    called.mockResolvedValueOnce(unreachable);
    expect(saveState(await saveDraft(SAVE, json(wider), true, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "unreachable" },
      unanswered: true,
    });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(saveState(await saveDraft(SAVE, json(wider), false, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await saveDraft(SAVE, json(wider), false, "tok", undefined)).toEqual({ ended: true });
  });

  it("sends nothing for attributes the editor wouldn't send", async () => {
    expect(saveState(await saveDraft(SAVE, "{not json", false, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "refused", reference: null },
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps in doubt an answer that isn't this save's", async () => {
    called.mockResolvedValueOnce(ok(televiseurs())).mockResolvedValueOnce(ok(televiseurs({ version: 5 })));
    expect(saveState(await saveDraft(SAVE, json(wider), false, "tok", undefined))).toEqual({
      view: "form",
      problem: { kind: "unreachable" },
      unanswered: true,
    });
  });
});

describe("saveStep", () => {
  it("opens the category's page once the draft is saved", async () => {
    called
      .mockResolvedValueOnce(ok(televiseurs()))
      .mockResolvedValueOnce(ok(televiseurs({ draft_schema: { ...v2Draft, attributes: [...wider] }, version: 5 })));
    const data = new FormData();
    data.set("category", "cat_televiseurs");
    data.set("version", "4");
    data.set("attributes", json(wider));
    await expect(saveStep({ view: "form" }, data)).rejects.toThrow(
      "redirect /catalogue/schemas/cat_televiseurs?enregistre=2",
    );
  });

  it("does nothing for a form naming nothing Studio would send", async () => {
    const data = new FormData();
    data.set("category", "cat_televiseurs");
    data.set("version", "x");
    // Nothing the browser sent back is returned to it.
    expect(await saveStep({ view: "form", unchanged: true, changed: { id: "x" } }, data)).toEqual({ view: "form" });
    expect(called).not.toHaveBeenCalled();
  });
});

// Creating a category.

const NEW: CreateForm = { view: "form", command: { key: KEY, sentFor: null }, name: "", parent: "" };
const created = {
  id: "cat_refrigerateurs",
  name: "Réfrigérateurs",
  parent_id: "cat_electromenager",
  depth: 2,
  draft_schema: { number: 1, state: "draft", attributes: [], saved_at: "2026-12-02T08:40:00Z", saved_by: founder },
  entries: 0,
  version: 1,
  updated_at: "2026-12-02T08:40:00Z",
};
const createState = (outcome: CreateOutcome) => {
  if (outcome.ended || "created" in outcome) throw new Error("not a state");
  return outcome.state;
};

describe("createCategory", () => {
  it("creates the category under its parent, with its key, and opens it", async () => {
    called.mockResolvedValueOnce(ok(created, 201));
    expect(await createCategory(NEW, " Réfrigérateurs ", "cat_electromenager", "tok", undefined)).toEqual({
      ended: false,
      created: "cat_refrigerateurs",
    });
    expect(called).toHaveBeenCalledWith("createStudioCategory", {
      method: "post",
      path: "/v1/studio/categories",
      body: { name: "Réfrigérateurs", parent_id: "cat_electromenager" },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
  });

  it("creates a top category with no parent", async () => {
    called.mockResolvedValueOnce(ok({ ...created, depth: 1 }, 201));
    await createCategory(NEW, "Maison", "", "tok", undefined);
    expect(called.mock.calls[0]?.[1]).toMatchObject({ body: { name: "Maison" } });
  });

  it("marks a missing name or a parent Studio wouldn't send, and sends nothing", async () => {
    expect(createState(await createCategory(NEW, "  ", "", "tok", undefined))).toMatchObject({
      invalid: { name: "missing" },
    });
    expect(createState(await createCategory(NEW, "Maison", "../x", "tok", undefined))).toMatchObject({
      invalid: { parent: "gone" },
      name: "Maison",
      parent: "../x",
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("says a name the parent holds, a parent too deep or gone", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "name"));
    expect(createState(await createCategory(NEW, "Polos", "cat_vetements", "tok", undefined))).toMatchObject({
      invalid: { name: "taken" },
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "parent_id"));
    expect(createState(await createCategory(NEW, "OLED", "cat_oled", "tok", undefined))).toMatchObject({
      invalid: { parent: "tooDeep" },
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(createState(await createCategory(NEW, "OLED", "cat_gone", "tok", undefined))).toMatchObject({
      invalid: { parent: "gone" },
    });
  });

  it("keeps a creation in doubt, resends only the same body under the same key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = createState(await createCategory(NEW, "Maison", "", "tok", undefined)) as CreateForm;
    expect(first).toMatchObject({ unanswered: KEY, problem: { kind: "unreachable" }, name: "Maison" });
    const changed = createState(await createCategory(first, "Maison et jardin", "", "tok", undefined));
    expect(changed).toMatchObject({ problem: { kind: "doubtChanged" } });
    expect(called).toHaveBeenCalledTimes(1);
    called.mockResolvedValueOnce(ok({ ...created, id: "cat_maison", depth: 1 }, 201));
    expect(await createCategory(first, "Maison", "", "tok", undefined)).toEqual({
      ended: false,
      created: "cat_maison",
    });
    expect(called.mock.calls[1]?.[1]).toMatchObject({ idempotencyKey: KEY });
  });

  it("keeps a creation in doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = createState(await createCategory(NEW, "Maison", "", "tok", undefined)) as CreateForm;
    expect(createState(await createCategory(first, "Maison", "", "tok", undefined))).toMatchObject({
      unanswered: KEY,
    });
  });

  it("puts a first creation throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = createState(await createCategory(NEW, "Maison", "", "tok", undefined));
    expect(throttled).toMatchObject({ view: "form" });
    expect(throttled).not.toHaveProperty("unanswered");
  });

  it("shows the refused state after FORBIDDEN, ends the session after 401, takes a new key after a mismatch", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(createState(await createCategory(NEW, "Maison", "", "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await createCategory(NEW, "Maison", "", "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(422, "IDEMPOTENCY_MISMATCH"));
    const state = createState(await createCategory(NEW, "Maison", "", "tok", undefined)) as CreateForm;
    expect(state.command.key).not.toBe(KEY);
  });

  it("keeps in doubt a creation answered with an id Studio wouldn't open", async () => {
    called.mockResolvedValueOnce(ok({ ...created, id: "../x" }, 201));
    expect(createState(await createCategory(NEW, "Maison", "", "tok", undefined))).toMatchObject({
      unanswered: KEY,
      problem: { kind: "unreachable" },
    });
  });
});

describe("createStateOf and createStep", () => {
  it("keeps only a key and a doubt from the state sent back", () => {
    expect(createStateOf({ view: "form", command: { key: KEY, sentFor: null }, unanswered: KEY, name: "x" })).toEqual({
      ...NEW,
      unanswered: KEY,
    });
    expect(createStateOf(null).command.key).toMatch(UUID);
  });

  it("opens the new category, saying it was created", async () => {
    called.mockResolvedValueOnce(ok(created, 201));
    const data = new FormData();
    data.set("name", "Réfrigérateurs");
    data.set("parent", "cat_electromenager");
    await expect(createStep(NEW, data)).rejects.toThrow("redirect /catalogue/schemas/cat_refrigerateurs?cree=1");
  });
});
