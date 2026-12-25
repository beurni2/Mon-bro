// S02's steps on one catalog entry, on Studio's server (app/(studio)/catalogue/produits/[id]/steps.ts),
// with the API client and the viewer's roles replaced: the checks before publishing, the
// publication's body, Idempotency-Key and If-Match (T54), what each answer the contract allows does
// to the page's state, a publication that got no answer kept in doubt until its own key answers, the
// discard and its retry, "Vérifier à nouveau", and the state the browser sends back, checked before
// it's used: each state a step returns survives the trip, so its retry sends the same key.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkAgain,
  discard,
  openDiscard,
  openPreview,
  publish,
  sameTarget,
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
/** The key of an earlier attempt, made for another body. */
const EARLIER = "5c2d7e90-1b3a-4f6e-8d2c-7a9b0e1f2a3b";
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
  target: TARGET,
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

/** The state as the page keeps it in the browser and sends it back with the next form. */
const roundTrip = (state: unknown) => stateOf(JSON.parse(JSON.stringify(state)));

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

  it("reads the entry again when it has no draft any more, and when it's not found (T7)", async () => {
    called.mockResolvedValueOnce(refusal("STATE_CONFLICT"));
    expect(await openPreview(TARGET, "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", notice: "noDraft" },
      reread: true,
    });
    called.mockResolvedValueOnce(refusal("NOT_FOUND"));
    expect(await openPreview(TARGET, "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", problem: { kind: "gone" } },
      reread: true,
    });
  });

  it("opens no preview from an answer for another entry", async () => {
    called.mockResolvedValueOnce(ok({ ...PREVIEW, entry_id: "var_telesahel_32ts" }));
    expect(stateAfter(await openPreview(TARGET, "tok", undefined))).toEqual({
      view: "entry",
      problem: { kind: "refused", reference: null },
    });
  });

  it("checks again for the entry's version now, reading it first, and keeps an attempt in doubt", async () => {
    called.mockResolvedValueOnce(ok({ ...ENTRY, version: 5 }));
    called.mockResolvedValueOnce(ok(PREVIEW));
    const outcome = await checkAgain(preview({ unanswered: KEY }), "", "tok", undefined);
    expect(outcome).toMatchObject({
      ended: false,
      reread: true,
      state: { view: "preview", target: { id: "var_telesahel_43ts", version: 5 }, unanswered: KEY },
    });
    expect(called.mock.calls[0]?.[0]).toBe("getStudioCatalogEntry");
    expect(called.mock.calls[0]?.[1].path).toBe("/v1/studio/catalog-entries/var_telesahel_43ts");
    called.mockResolvedValueOnce(unreachable);
    expect(stateAfter(await checkAgain(preview(), "", "tok", undefined))).toEqual(
      preview({ problem: { kind: "unreachable" } }),
    );
  });

  it("says a publication in doubt still is, whatever the checks read again answer (T54)", async () => {
    const entry = ok({ ...ENTRY, version: 5 });
    for (const [answer, problem] of [
      [unreachable, { kind: "unreachable" }],
      [refusal("RATE_LIMITED"), { kind: "refused", reference: "req_x" }],
      [refusal("NOT_FOUND"), { kind: "gone" }],
      [ok({ ...PREVIEW, entry_id: "var_telesahel_32ts" }), { kind: "refused", reference: null }],
    ] as const) {
      called.mockResolvedValueOnce(entry);
      called.mockResolvedValueOnce(answer);
      expect(stateAfter(await checkAgain(preview({ unanswered: KEY }), "", "tok", undefined))).toEqual({
        view: "entry",
        problem,
        uncertain: true,
      });
    }
    called.mockResolvedValueOnce(refusal("NOT_FOUND"));
    expect(stateAfter(await checkAgain(preview({ unanswered: KEY }), "", "tok", undefined))).toEqual({
      view: "entry",
      problem: { kind: "gone" },
      uncertain: true,
    });
  });

  it("keeps the note typed for the publication through the checks read again, and when the entry can’t be read again (F30)", async () => {
    const note = "Alias complétés sans changer l’identité du produit.";
    called.mockResolvedValueOnce(ok(ENTRY)).mockResolvedValueOnce(ok(PREVIEW));
    expect(stateAfter(await checkAgain(preview({ note: "" }), note, "tok", undefined))).toMatchObject({
      view: "preview",
      note,
    });
    called.mockResolvedValueOnce(unreachable);
    expect(stateAfter(await checkAgain(preview(), note, "tok", undefined))).toEqual(
      preview({ note, problem: { kind: "unreachable" } }),
    );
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
    const state = stateAfter(await publish(preview(), [], "", "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      view: "preview",
      missing: { kind: "duplicates", ids: ["var_smart_tv_43_generique"] },
    });
  });

  it("sends the draft's number, the duplicates named and the note, under a key and If-Match (T54)", async () => {
    called.mockResolvedValueOnce(ok(ENTRY)).mockResolvedValueOnce(ok(ENTRY));
    const outcome = await publish(preview(), ["var_smart_tv_43_generique"], " Vérifié. ", "tok", undefined);
    expect(outcome).toEqual({
      ended: false,
      state: { view: "published", record: ENTRY, note: "Vérifié." },
      // The page behind it is read again: it shows the version published.
      reread: true,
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

  it("says a publication even when the product can’t be read again after it", async () => {
    called.mockResolvedValueOnce(ok(ENTRY)).mockResolvedValueOnce(unreachable);
    expect(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined)).toEqual({
      ended: false,
      state: { view: "published", record: ENTRY, note: null },
      reread: false,
    });
    expect(called.mock.calls.map(([operation]) => operation)).toEqual(["publishCatalogEntry", "getStudioCatalogEntry"]);
  });

  it("keeps the key of a send that got no answer, for the same body, and makes a new one for another", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateAfter(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(first).toMatchObject({ view: "preview", problem: { kind: "unreachable" }, unanswered: KEY });
    if (first.view !== "preview") throw new Error("view");
    called.mockResolvedValueOnce(unreachable);
    await publish(first, ["var_smart_tv_43_generique"], "", "tok", undefined);
    expect(called.mock.calls[1]?.[1].idempotencyKey).toBe(KEY);
    called.mockResolvedValueOnce(unreachable);
    await publish(first, ["var_smart_tv_43_generique"], "Autre motif.", "tok", undefined);
    expect(called.mock.calls[2]?.[1].idempotencyKey).toMatch(UUID);
    expect(called.mock.calls[2]?.[1].idempotencyKey).not.toBe(KEY);
  });

  it("keeps the doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal("RATE_LIMITED"));
    const first = stateAfter(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined));
    if (first.view !== "preview") throw new Error("view");
    expect(stateAfter(await publish(first, ["var_smart_tv_43_generique"], "", "tok", undefined))).toMatchObject({
      unanswered: KEY,
    });
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal("RATE_LIMITED"));
    const throttled = stateAfter(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(throttled).toMatchObject({ view: "preview" });
    expect(throttled).not.toHaveProperty("unanswered");
  });

  it("turns the preview into the checks' view with those the API refused marked, only the contract's", async () => {
    called.mockResolvedValueOnce(refusal("CATALOG_CHECKS_FAILED", { failed_checks: ["image", "invented"] }));
    const state = stateAfter(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", problem: { kind: "checks", checks: ["image"] } });
    if (state.view !== "preview") throw new Error("view");
    expect(state.preview.publishable).toBe(false);
    expect(state.preview.checks.find((c) => c.check === "image")).toEqual({ check: "image", passed: false });
    expect(state.preview.checks.filter((c) => !c.passed)).toHaveLength(2);
  });

  it("keeps the key for one version only, and reads the entry again when it's not found", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateAfter(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined));
    if (first.view !== "preview") throw new Error("view");
    called.mockResolvedValueOnce(unreachable);
    const moved = { ...first, target: { ...TARGET, version: 4 } };
    const second = stateAfter(await publish(moved, ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(called.mock.calls[1]?.[1]).toMatchObject({ ifMatch: 4 });
    expect(called.mock.calls[1]?.[1].idempotencyKey).not.toBe(KEY);
    // Two keys in doubt: an answer to the second settles nothing about the first.
    expect(second).toMatchObject({ unanswered: "*" });
    if (second.view !== "preview") throw new Error("view");
    called.mockResolvedValueOnce(refusal("NOT_FOUND"));
    expect(await publish(second, ["var_smart_tv_43_generique"], "", "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", problem: { kind: "gone" }, uncertain: true },
      reread: true,
    });
  });

  it("reads the entry again on a conflict, saying the change may be the operator's own after a lost answer", async () => {
    called.mockResolvedValueOnce(refusal("VERSION_CONFLICT"));
    expect(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", notice: "changed" },
      reread: true,
    });
    called.mockResolvedValueOnce(refusal("STATE_CONFLICT"));
    const doubt = preview({ command: { key: KEY, sentFor: "x" }, unanswered: KEY });
    expect(stateAfter(await publish(doubt, ["var_smart_tv_43_generique"], "", "tok", undefined))).toEqual({
      view: "entry",
      notice: "noDraft",
      uncertain: true,
    });
  });

  it("gets a new key when the API says the key met another body", async () => {
    called.mockResolvedValueOnce(refusal("IDEMPOTENCY_MISMATCH"));
    const state = stateAfter(await publish(preview(), ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", problem: { kind: "refused", reference: "req_x" } });
    expect(state.view === "preview" && state.command).toMatchObject({ sentFor: null });
    expect(state.view === "preview" && state.command.key).not.toBe(KEY);
  });
});

describe("publishing when the catalog holds the name, or the checks changed since the preview (FQ78)", () => {
  type Duplicate = PublishPreviewBody["duplicates"][number];
  const PROBABLE: Duplicate = {
    id: "var_smart_tv_43_generique",
    kind: "variant",
    title: "Smart TV 43 pouces Wi-Fi",
    nameable: true,
  };
  const HELD: Duplicate = {
    id: "var_telesahel_43ts_ancien",
    kind: "variant",
    title: "Télésahel 43TS",
    nameable: false,
  };
  const NEW: Duplicate = {
    id: "var_ecranor_43ex1",
    kind: "variant",
    title: "Écranor 43EX1 · 43 pouces",
    nameable: true,
  };
  const withDuplicates = (...duplicates: PublishPreviewBody["duplicates"]): PublishPreviewBody => ({
    ...PREVIEW,
    duplicates,
  });

  it("sends nothing while an entry the catalog holds is listed: naming it resolves nothing", async () => {
    const held = preview({ preview: withDuplicates(PROBABLE, HELD) });
    const state = stateAfter(await publish(held, [PROBABLE.id, HELD.id], "", "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({ view: "preview", missing: { kind: "checks", checks: ["duplicates"] } });
  });

  it("names only the probable duplicates the form ticked, never one the catalog holds", () => {
    expect(tickedOf(withDuplicates(PROBABLE, HELD), [HELD.id, PROBABLE.id])).toEqual([PROBABLE.id]);
  });

  /** The entry as read again: the same version as the preview's target unless said. */
  const SAME: CatalogEntryBody = { ...ENTRY, version: 3 };

  it("reads the entry and its checks again when the API says a named duplicate isn't one any more", async () => {
    // The duplicate named is held now (archived meanwhile, FQ78): its tick goes, F19 shows it.
    called
      .mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "not_duplicate_ids" }))
      .mockResolvedValueOnce(ok(SAME))
      .mockResolvedValueOnce(ok(withDuplicates({ ...PROBABLE, nameable: false })));
    const outcome = await publish(
      preview({ preview: withDuplicates(PROBABLE), unanswered: EARLIER }),
      [PROBABLE.id],
      "Vérifié.",
      "tok",
      undefined,
    );
    expect(called.mock.calls.map((c) => c[0])).toEqual([
      "publishCatalogEntry",
      "getStudioCatalogEntry",
      "previewCatalogPublish",
    ]);
    expect(outcome).toMatchObject({
      ended: false,
      reread: true,
      state: { view: "preview", target: TARGET, ticked: [], note: "Vérifié.", problem: { kind: "stale" } },
    });
    const state = stateAfter(outcome);
    expect(state.view === "preview" && state.command.key).not.toBe(KEY);
    // The refusal came after If-Match passed, so no earlier attempt went through: the doubt ends.
    expect(state).not.toHaveProperty("unanswered");
  });

  it("keeps the ticks still listed as probable, for the same draft at the same version only", async () => {
    called
      .mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "not_duplicate_ids" }))
      .mockResolvedValueOnce(ok(SAME))
      .mockResolvedValueOnce(ok(withDuplicates(PROBABLE)));
    const named = preview({ preview: withDuplicates(PROBABLE, NEW) });
    expect(stateAfter(await publish(named, [PROBABLE.id, NEW.id], "", "tok", undefined))).toMatchObject({
      ticked: [PROBABLE.id],
      problem: { kind: "stale" },
    });
    // Another version: the operator never compared it, so nothing stays ticked.
    called
      .mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "not_duplicate_ids" }))
      .mockResolvedValueOnce(ok(ENTRY))
      .mockResolvedValueOnce(ok(withDuplicates(PROBABLE)));
    expect(stateAfter(await publish(named, [PROBABLE.id, NEW.id], "", "tok", undefined))).toMatchObject({
      target: { version: 4 },
      ticked: [],
      problem: { kind: "stale" },
    });
  });

  it("does the same when the draft isn't the one previewed, without the ticks", async () => {
    called
      .mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "draft_number" }))
      .mockResolvedValueOnce(ok(SAME))
      .mockResolvedValueOnce(ok({ ...withDuplicates(PROBABLE), draft_number: 3 }));
    expect(
      stateAfter(await publish(preview({ preview: withDuplicates(PROBABLE) }), [PROBABLE.id], "", "tok", undefined)),
    ).toMatchObject({ view: "preview", preview: { draft_number: 3 }, ticked: [], problem: { kind: "stale" } });
  });

  it("says a refusal that nothing read again explains is a refusal, with its reference", async () => {
    called
      .mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "not_duplicate_ids" }))
      .mockResolvedValueOnce(ok(SAME))
      .mockResolvedValueOnce(ok(withDuplicates(PROBABLE)));
    expect(
      stateAfter(await publish(preview({ preview: withDuplicates(PROBABLE) }), [PROBABLE.id], "", "tok", undefined)),
    ).toMatchObject({ view: "preview", ticked: [PROBABLE.id], problem: { kind: "refused", reference: "req_x" } });
  });

  it("shows the entry read again, saying the checks changed and couldn't be read, when they can't be", async () => {
    called
      .mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "not_duplicate_ids" }))
      .mockResolvedValueOnce(unreachable);
    expect(await publish(preview(), [PROBABLE.id], "", "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", problem: { kind: "stale", unread: true } },
      reread: true,
    });
  });

  it("answers another INVALID_REQUEST as refused, reading nothing again", async () => {
    called.mockResolvedValueOnce(refusal("INVALID_REQUEST", { param: "reason" }));
    expect(stateAfter(await publish(preview(), [PROBABLE.id], "", "tok", undefined))).toMatchObject({
      view: "preview",
      problem: { kind: "refused", reference: "req_x" },
    });
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("reads the checks again when the API refuses the duplicates though each was named, to tell why", async () => {
    // The same duplicates listed again: something the preview lists no entry for holds the name.
    called
      .mockResolvedValueOnce(refusal("CATALOG_CHECKS_FAILED", { failed_checks: ["duplicates"] }))
      .mockResolvedValueOnce(ok(SAME))
      .mockResolvedValueOnce(ok(withDuplicates(PROBABLE)));
    expect(stateAfter(await publish(preview(), [PROBABLE.id], "", "tok", undefined))).toMatchObject({
      view: "preview",
      duplicatesRefused: true,
      problem: { kind: "checks", checks: ["duplicates"] },
    });
    // A new probable duplicate listed: the operator examines it; nothing is said held.
    called
      .mockResolvedValueOnce(refusal("CATALOG_CHECKS_FAILED", { failed_checks: ["duplicates"] }))
      .mockResolvedValueOnce(ok(SAME))
      .mockResolvedValueOnce(ok(withDuplicates(PROBABLE, NEW)));
    const state = stateAfter(await publish(preview(), [PROBABLE.id], "", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", ticked: [PROBABLE.id], problem: { kind: "checks" } });
    expect(state).not.toHaveProperty("duplicatesRefused");
  });

  it("shows the entry read again, naming the checks refused, when the checks can't be read again", async () => {
    called
      .mockResolvedValueOnce(refusal("CATALOG_CHECKS_FAILED", { failed_checks: ["duplicates", "image"] }))
      .mockResolvedValueOnce(unreachable);
    expect(await publish(preview(), [PROBABLE.id], "", "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", problem: { kind: "checks", checks: ["duplicates", "image"], unread: true } },
      reread: true,
    });
  });

  it('keeps the duplicates refused through "Vérifier à nouveau" while nothing listed changes', async () => {
    const refusedState = preview({ preview: withDuplicates(PROBABLE), duplicatesRefused: true });
    // The flag survives the trip through the browser.
    expect(roundTrip(refusedState)).toMatchObject({ duplicatesRefused: true });
    called.mockResolvedValueOnce(ok(SAME)).mockResolvedValueOnce(ok(withDuplicates(PROBABLE)));
    expect(stateAfter(await checkAgain(refusedState, "", "tok", undefined))).toMatchObject({ duplicatesRefused: true });
    // A new probable duplicate, another draft or another version: examined afresh.
    called.mockResolvedValueOnce(ok(SAME)).mockResolvedValueOnce(ok(withDuplicates(PROBABLE, NEW)));
    expect(stateAfter(await checkAgain(refusedState, "", "tok", undefined))).not.toHaveProperty("duplicatesRefused");
    called.mockResolvedValueOnce(ok(SAME)).mockResolvedValueOnce(ok({ ...withDuplicates(PROBABLE), draft_number: 3 }));
    expect(stateAfter(await checkAgain(refusedState, "", "tok", undefined))).not.toHaveProperty("duplicatesRefused");
    called.mockResolvedValueOnce(ok(ENTRY)).mockResolvedValueOnce(ok(withDuplicates(PROBABLE)));
    expect(stateAfter(await checkAgain(refusedState, "", "tok", undefined))).not.toHaveProperty("duplicatesRefused");
  });
});

describe("discarding a draft", () => {
  it("sends no body, under its key and If-Match, and reads the entry again", async () => {
    called.mockResolvedValueOnce(ok(ENTRY)).mockResolvedValueOnce(ok(ENTRY));
    const from = openDiscard(TARGET) as DiscardState;
    const outcome = await discard(from, "tok", undefined);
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

  it("sends the same key again after no answer, once the state has been to the browser and back", async () => {
    called.mockResolvedValueOnce(unreachable);
    const opened = roundTrip(openDiscard(TARGET));
    if (opened.view !== "discard") throw new Error("view");
    const first = stateAfter(await discard(opened, "tok", undefined));
    expect(first).toMatchObject({ view: "discard", problem: { kind: "unreachable" }, unanswered: opened.command.key });
    const back = roundTrip(first);
    expect(back).toMatchObject({ view: "discard", target: TARGET, unanswered: opened.command.key });
    if (back.view !== "discard") throw new Error("view");
    // It went through; the product, which can't be read just after, doesn't hide it.
    called.mockResolvedValueOnce(ok(ENTRY)).mockResolvedValueOnce(unreachable);
    expect(await discard(back, "tok", undefined)).toEqual({
      ended: false,
      state: { view: "discarded", record: ENTRY },
      reread: false,
    });
    expect(called.mock.calls[1]?.[1].idempotencyKey).toBe(opened.command.key);
  });

  it("reads the entry again on a conflict or when it's not found, in doubt after a lost answer", async () => {
    const doubt: DiscardState = {
      view: "discard",
      target: TARGET,
      command: { key: KEY, sentFor: null },
      unanswered: EARLIER,
    };
    called.mockResolvedValueOnce(refusal("VERSION_CONFLICT"));
    expect(await discard(doubt, "tok", undefined)).toEqual({
      ended: false,
      state: { view: "entry", notice: "changed", uncertain: true },
      reread: true,
    });
    called.mockResolvedValueOnce(refusal("NOT_FOUND"));
    expect(stateAfter(await discard(doubt, "tok", undefined))).toEqual({
      view: "entry",
      problem: { kind: "gone" },
      uncertain: true,
    });
  });
});

describe("the state the browser sends back", () => {
  it("keeps every state a step stays on, its target and its key, so a retry sends the same", async () => {
    called.mockResolvedValueOnce(ok(PREVIEW));
    const opened = stateAfter(await openPreview(TARGET, "tok", undefined));
    expect(roundTrip(opened)).toEqual(opened);
    called.mockResolvedValueOnce(unreachable);
    if (opened.view !== "preview") throw new Error("view");
    const lost = stateAfter(await publish(opened, ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(roundTrip(lost)).toMatchObject({ view: "preview", target: TARGET, command: (lost as PreviewState).command });
    called.mockResolvedValueOnce(refusal("CATALOG_CHECKS_FAILED", { failed_checks: ["image"] }));
    const failed = stateAfter(await publish(opened, ["var_smart_tv_43_generique"], "", "tok", undefined));
    expect(roundTrip(failed)).toMatchObject({ view: "preview", preview: { publishable: false } });
  });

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
    expect(stateOf({ ...preview(), target: undefined })).toEqual({ view: "entry" });
    expect(stateOf({ ...preview(), target: { id: "var_telesahel_43ts", version: "3" } })).toEqual({ view: "entry" });
    expect(stateOf({ ...preview(), target: { id: "var_telesahel_32ts", version: 3 } })).toEqual({ view: "entry" });
    expect(stateOf({ view: "discard", target: TARGET, command: { key: KEY, sentFor: "discard" } })).toEqual({
      view: "entry",
    });
  });

  it("refuses a preview whose duplicate says it's nameable in anything but true or false", () => {
    const odd = { ...PREVIEW, duplicates: [{ ...PREVIEW.duplicates[0], nameable: "yes" }] };
    expect(stateOf({ ...preview(), preview: odd })).toEqual({ view: "entry" });
    const held = { ...PREVIEW, duplicates: [{ ...PREVIEW.duplicates[0], nameable: false }] };
    expect(stateOf({ ...preview(), preview: held })).toEqual(preview({ preview: held as PublishPreviewBody }));
  });

  it("checks the target and the duplicates a form names", () => {
    expect(targetOf("var_telesahel_43ts", "3")).toEqual(TARGET);
    expect(targetOf("var/x", "3")).toBeNull();
    expect(targetOf("var_telesahel_43ts", "0")).toBeNull();
    expect(targetOf("var_telesahel_43ts", "3.5")).toBeNull();
    expect(sameTarget(TARGET, { id: "var_telesahel_43ts", version: 3 })).toBe(true);
    expect(sameTarget(TARGET, { id: "var_telesahel_43ts", version: 4 })).toBe(false);
    expect(tickedOf(PREVIEW, ["var_smart_tv_43_generique", "var_smart_tv_43_generique", "var_other"])).toEqual([
      "var_smart_tv_43_generique",
    ]);
  });
});
