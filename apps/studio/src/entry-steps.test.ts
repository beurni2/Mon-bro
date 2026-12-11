// S02's steps on one catalog entry, on Studio's server (app/(studio)/catalogue/produits/[id]/steps.ts),
// with the API client and the viewer's roles replaced: the checks before publishing, the
// publication's body, Idempotency-Key and If-Match (T54), what each answer the contract allows does
// to the page's state, a publication that got no answer kept in doubt until its own key answers, the
// discard, and the state the browser sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  discard,
  openDiscard,
  openPreview,
  publish,
  stateOf,
  targetOf,
  tickedOf,
  type DiscardState,
  type PreviewState,
  type StepOutcome,
} from "../app/(studio)/catalogue/produits/[id]/steps.ts";
import { call, type ApiResult, type CatalogEntryBody, type PublishPreviewBody } from "./api.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const TARGET = { id: "var_telesahel_43ts", version: 3 };

const PREVIEW: PublishPreviewBody = {
  entry_id: "var_telesahel_43ts",
  draft_number: 2,
  checks: [
    { check: "schema", passed: true },
    { check: "required_attributes", passed: true },
    { check: "image", passed: true },
    { check: "duplicates", passed: false },
    { check: "conditions", passed: true },
    { check: "family", passed: true },
  ],
  publishable: false,
  duplicates: [{ id: "var_smart_tv_43_generique", kind: "variant", title: "Smart TV 43 pouces Wi-Fi" }],
  card: {
    kind: "variant",
    id: "var_telesahel_43ts",
    title: "Télésahel 43TS · 43 pouces",
    brand: "Télésahel",
    model: "43TS",
    generic: false,
    pack: { count: 1 },
    attributes: [],
    status: "published",
    version: 2,
    category_id: "cat_televiseurs",
    schema_version: 1,
    family: { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" },
    conditions: ["new"],
  },
  server_time: "2026-12-02T08:40:00Z",
};

const ENTRY = {
  id: "var_telesahel_43ts",
  kind: "variant",
  state: "published",
  version: 4,
} as unknown as CatalogEntryBody;

const preview = (fields: Partial<PreviewState> = {}): PreviewState => ({
  view: "preview",
  preview: PREVIEW,
  command: { key: KEY, sentFor: null },
  ticked: [],
  note: "",
  ...fields,
});

const ok = <T>(data: T): ApiResult<T> => ({ ok: true, status: 201, data });
const refusal = (code: string, extra: object = {}): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status: 409,
  error: { code, message: "…", request_id: "req_x", ...extra } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

const stateAfter = (outcome: StepOutcome) => {
  if (outcome.ended) throw new Error("ended");
  return outcome.state;
};

beforeEach(() => {
  called.mockReset();
});

describe("checking a draft before publishing", () => {
  it("opens the preview with a new key, reading the draft's checks (cat §3.2)", async () => {
    called.mockResolvedValueOnce(ok(PREVIEW));
    const outcome = await openPreview(TARGET, "tok", undefined);
    const state = stateAfter(outcome);
    expect(state.view).toBe("preview");
    expect(state.view === "preview" && state.command.key).toMatch(UUID);
    expect(called).toHaveBeenCalledWith("previewCatalogPublish", {
      method: "get",
      path: "/v1/studio/catalog-entries/var_telesahel_43ts/publish-preview",
      token: "tok",
      mock: undefined,
    });
  });

  it("reads the entry again when it has no draft any more, and says the entry is gone on NOT_FOUND (T7)", async () => {
    called.mockResolvedValueOnce(refusal("STATE_CONFLICT"));
    expect(await openPreview(TARGET, "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", notice: "noDraft" },
      reread: true,
    });
    called.mockResolvedValueOnce(refusal("NOT_FOUND"));
    expect(stateAfter(await openPreview(TARGET, "tok", undefined))).toEqual({
      view: "entry",
      problem: { kind: "gone" },
    });
  });

  it("ends the session on 401, and shows the refused state with the viewer's roles on 403", async () => {
    called.mockResolvedValueOnce(refusal("UNAUTHENTICATED"));
    expect(await openPreview(TARGET, "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal("FORBIDDEN"));
    expect(stateAfter(await openPreview(TARGET, "tok", undefined))).toEqual({
      view: "refused",
      operation: "previewCatalogPublish",
      roles: ["support"],
      reference: "req_x",
    });
  });
});

describe("publishing a previewed draft", () => {
  it("sends nothing while a probable duplicate isn't named a different product", async () => {
    const state = stateAfter(await publish(preview(), TARGET, [], "", "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      view: "preview",
      missing: { kind: "duplicates", ids: ["var_smart_tv_43_generique"] },
    });
  });

  it("sends the draft's number, the duplicates named and the note, under a key and If-Match (T54)", async () => {
    called.mockResolvedValueOnce(ok(ENTRY));
    const outcome = await publish(preview(), TARGET, ["var_smart_tv_43_generique"], " Vérifié. ", "tok", undefined);
    expect(outcome).toEqual({
      ended: false,
      state: { view: "published", record: ENTRY, note: "Vérifié." },
      reread: false,
    });
    expect(called).toHaveBeenCalledWith("publishCatalogEntry", {
      method: "post",
      path: "/v1/studio/catalog-entries/var_telesahel_43ts/publications",
      body: { draft_number: 2, not_duplicate_ids: ["var_smart_tv_43_generique"], reason: "Vérifié." },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 3,
      mock: undefined,
    });
  });

  it("keeps the key of a send that got no answer, for the same body, and makes a new one for another", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateAfter(await publish(preview(), TARGET, ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(first).toMatchObject({ view: "preview", problem: { kind: "unreachable" }, unanswered: KEY });
    if (first.view !== "preview") throw new Error("view");
    called.mockResolvedValueOnce(unreachable);
    await publish(first, TARGET, ["var_smart_tv_43_generique"], "", "tok", undefined);
    expect(called.mock.calls[1]?.[1].idempotencyKey).toBe(KEY);
    called.mockResolvedValueOnce(unreachable);
    await publish(first, TARGET, ["var_smart_tv_43_generique"], "Autre motif.", "tok", undefined);
    expect(called.mock.calls[2]?.[1].idempotencyKey).toMatch(UUID);
    expect(called.mock.calls[2]?.[1].idempotencyKey).not.toBe(KEY);
  });

  it("names the checks the API refused, only those the contract names", async () => {
    called.mockResolvedValueOnce(refusal("CATALOG_CHECKS_FAILED", { failed_checks: ["image", "invented"] }));
    const state = stateAfter(await publish(preview(), TARGET, ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", problem: { kind: "checks", checks: ["image"] } });
  });

  it("reads the entry again on a conflict, saying the change may be the operator's own after a lost answer", async () => {
    called.mockResolvedValueOnce(refusal("VERSION_CONFLICT"));
    expect(await publish(preview(), TARGET, ["var_smart_tv_43_generique"], "", "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", notice: "changed" },
      reread: true,
    });
    called.mockResolvedValueOnce(refusal("STATE_CONFLICT"));
    const doubt = preview({ command: { key: KEY, sentFor: "x" }, unanswered: KEY });
    expect(stateAfter(await publish(doubt, TARGET, ["var_smart_tv_43_generique"], "", "tok", undefined))).toEqual({
      view: "entry",
      notice: "noDraft",
      uncertain: true,
    });
  });

  it("gets a new key when the API says the key met another body", async () => {
    called.mockResolvedValueOnce(refusal("IDEMPOTENCY_MISMATCH"));
    const state = stateAfter(await publish(preview(), TARGET, ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", problem: { kind: "refused", reference: "req_x" } });
    expect(state.view === "preview" && state.command).toMatchObject({ sentFor: null });
    expect(state.view === "preview" && state.command.key).not.toBe(KEY);
  });
});

describe("discarding a draft", () => {
  it("sends no body, under its key and If-Match, and reads the entry again", async () => {
    called.mockResolvedValueOnce(ok(ENTRY));
    const from = openDiscard() as DiscardState;
    const outcome = await discard(from, TARGET, "tok", undefined);
    expect(outcome).toEqual({ ended: false, state: { view: "discarded", record: ENTRY }, reread: true });
    expect(called).toHaveBeenCalledWith("discardCatalogDraft", {
      method: "post",
      path: "/v1/studio/catalog-entries/var_telesahel_43ts/draft-discards",
      token: "tok",
      idempotencyKey: from.command.key,
      ifMatch: 3,
      mock: undefined,
    });
  });
});

describe("the state the browser sends back", () => {
  it("takes a preview whose checks and duplicates read as the contract's, dropping what it typed", () => {
    expect(stateOf({ ...preview({ ticked: ["x"], note: "n" }), missing: { kind: "note" } })).toEqual(preview());
    expect(stateOf({ ...preview(), unanswered: KEY })).toEqual(preview({ unanswered: KEY }));
  });

  it("falls back to the entry on anything malformed", () => {
    expect(stateOf(null)).toEqual({ view: "entry" });
    expect(stateOf({ view: "published" })).toEqual({ view: "entry" });
    expect(stateOf({ ...preview(), preview: { ...PREVIEW, checks: [{ check: "made_up", passed: true }] } })).toEqual({
      view: "entry",
    });
    expect(stateOf({ ...preview(), preview: { ...PREVIEW, entry_id: "../x" } })).toEqual({ view: "entry" });
    expect(stateOf({ ...preview(), command: { key: "not-a-uuid", sentFor: null } })).toEqual({ view: "entry" });
  });

  it("checks the target and the duplicates a form names", () => {
    expect(targetOf("var_telesahel_43ts", "3")).toEqual(TARGET);
    expect(targetOf("var/x", "3")).toBeNull();
    expect(targetOf("var_telesahel_43ts", "0")).toBeNull();
    expect(targetOf("var_telesahel_43ts", "3.5")).toBeNull();
    expect(tickedOf(PREVIEW, ["var_smart_tv_43_generique", "var_smart_tv_43_generique", "var_other"])).toEqual([
      "var_smart_tv_43_generique",
    ]);
  });
});
