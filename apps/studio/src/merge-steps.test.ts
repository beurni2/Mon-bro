// S02's merge of a duplicate variant, on Studio's server (app/(studio)/catalogue/fusion/steps.ts),
// with the API client and the viewer's roles replaced: the preview changes nothing and starts the
// merge's key (T54); the merge goes out only with F51's checks and a reason, its key kept while the
// body is the same; each answer the contract allows (PREVIEW_STALE, UNITS_COMMITTED, NOT_FOUND,
// FORBIDDEN, 401) leads to its own state; a merge that got no answer stays in doubt until an answer
// to its own key settles it; and the state the browser sends back is checked.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyMerge,
  CHOOSE,
  checksOf,
  previewMerge,
  staleFrom,
  stateOf,
  type MergeState,
  type Outcome,
  type Previewed,
} from "../app/(studio)/catalogue/fusion/steps.ts";
import { call, type ApiResult, type MergeBody, type MergePreviewBody } from "./api.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const NB = " ";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const SOURCE = "var_smart_tv_43_doublon";
const TARGET = "var_smart_tv_43";

const PREVIEW: MergePreviewBody = {
  preview_id: "vmp_tv_duplicate",
  source: { id: SOURCE, label: "TV intelligente 43 pouces" },
  target: { id: TARGET, label: "Smart TV 43 pouces" },
  affected: { branches: 1, stock_lines: 1, units: 2, registrations: 1 },
  expires_at: "2026-12-02T09:10:00Z",
  server_time: "2026-12-02T08:40:00Z",
};
const PREVIEWED: Previewed = { body: PREVIEW, at: `2${NB}décembre à 08:40` };

const MERGED: MergeBody = {
  id: "vmg_tv_duplicate",
  source: PREVIEW.source,
  target: PREVIEW.target,
  reason: "Même téléviseur, même emballage",
  by: { display_name: "Ben" },
  movements: 2,
  merged_at: "2026-12-02T08:41:00Z",
};

const ALL = ["brand", "variant", "pack"] as const;

const previewing = (fields: Partial<Extract<MergeState, { view: "preview" }>> = {}) =>
  ({
    view: "preview",
    preview: PREVIEWED,
    command: { key: KEY, sentFor: null },
    reason: "",
    checks: [],
    ...fields,
  }) as const;

const refusal = (status: number, code: string, more: object = {}): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, ...more } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

const stateIn = (outcome: Outcome): MergeState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

beforeEach(() => {
  called.mockReset();
});

describe("a preview", () => {
  it("asks the contract's preview, and starts the merge with a new key and no check ticked", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const state = stateIn(await previewMerge(CHOOSE, SOURCE, TARGET, "", "tok", undefined));
    expect(called).toHaveBeenCalledWith("previewVariantMerge", {
      method: "post",
      path: "/v1/studio/variant-merge-previews",
      body: { source_variant_id: SOURCE, target_variant_id: TARGET },
      token: "tok",
      mock: undefined,
    });
    expect(state).toMatchObject({
      view: "preview",
      preview: PREVIEWED,
      command: { sentFor: null },
      reason: "",
      checks: [],
    });
    if (state.view !== "preview") throw new Error("the preview");
    expect(state.command.key).toMatch(/^[0-9a-f-]{36}$/u);
  });

  it("from an out-of-date preview, keeps the reason typed for the new one", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const stale = { view: "stale", source: SOURCE, target: TARGET, preview: PREVIEWED, reason: "Même TV" } as const;
    expect(stateIn(await previewMerge(stale, SOURCE, TARGET, "Même TV", "tok", undefined))).toMatchObject({
      view: "preview",
      reason: "Même TV",
    });
  });

  it("shows the merge blocked while units on the duplicate are reserved or pooled (F35)", async () => {
    called.mockResolvedValueOnce(refusal(409, "UNITS_COMMITTED"));
    expect(await previewMerge(CHOOSE, SOURCE, TARGET, "", "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { view: "blocked", source: SOURCE, target: TARGET },
    });
  });

  it("goes back to the choice, read again, when a variant is gone", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(await previewMerge(CHOOSE, SOURCE, TARGET, "", "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { view: "choose", problem: { kind: "gone" } },
    });
  });

  it("says when the product kept can't take the duplicate's units, by the field the API names", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", { param: "source_variant_id" }));
    expect(stateIn(await previewMerge(CHOOSE, SOURCE, TARGET, "", "tok", undefined))).toEqual({
      view: "choose",
      problem: { kind: "unfit" },
    });
  });

  it("says what failed where it was asked: the choice, or the out-of-date preview with its reason", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await previewMerge(CHOOSE, SOURCE, TARGET, "", "tok", undefined))).toEqual({
      view: "choose",
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST"));
    const stale = { view: "stale", source: SOURCE, target: TARGET, preview: null, reason: "" } as const;
    expect(stateIn(await previewMerge(stale, SOURCE, TARGET, "Même TV", "tok", undefined))).toEqual({
      ...stale,
      reason: "Même TV",
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("shows the refusal without signing out, and ends the session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await previewMerge(CHOOSE, SOURCE, TARGET, "", "tok", undefined))).toEqual({
      view: "refused",
      operation: "previewVariantMerge",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await previewMerge(CHOOSE, SOURCE, TARGET, "", "tok", undefined)).toEqual({ ended: true });
  });
});

describe("a merge", () => {
  it("sends the preview's id and the trimmed reason with the preview's key, once the three checks are ticked", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: MERGED, answeredAt: "2026-12-02T08:41:01Z" });
    const outcome = await applyMerge(previewing(), ALL, "  Même téléviseur, même emballage ", "tok", undefined);
    expect(called).toHaveBeenCalledWith("mergeVariants", {
      method: "post",
      path: "/v1/studio/variant-merges",
      body: { preview_id: "vmp_tv_duplicate", reason: "Même téléviseur, même emballage" },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: { view: "merged", merge: MERGED, at: `2${NB}décembre à 08:41` },
    });
  });

  it("isn't sent while a check or the reason is missing, and says what, keeping what was ticked and typed", async () => {
    const state = stateIn(await applyMerge(previewing(), ["brand"], "", "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toEqual(previewing({ checks: ["brand"], missing: ["checks", "reason"] }));
  });

  it("keeps the key for a retry of the same body, and makes a new one once the reason changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    expect(first).toMatchObject({ problem: { kind: "unreachable" }, reason: "Même TV", checks: ALL });
    expect(first.command.key).toBe(KEY);
    const again = stateIn(await applyMerge(first, ALL, "Même TV", "tok", undefined));
    if (again.view !== "preview") throw new Error("still the preview");
    expect(again.command).toEqual(first.command);
    const edited = stateIn(await applyMerge(again, ALL, "Même téléviseur", "tok", undefined));
    if (edited.view !== "preview") throw new Error("still the preview");
    expect(edited.command.key).not.toBe(KEY);
    expect(called.mock.calls.map(([, request]) => request.idempotencyKey)).toEqual([KEY, KEY, edited.command.key]);
  });

  it("shows a preview the API no longer takes as out of date, with its counts and the reason kept", async () => {
    for (const code of ["PREVIEW_STALE", "NOT_FOUND"]) {
      called.mockResolvedValueOnce(refusal(code === "NOT_FOUND" ? 404 : 409, code));
      expect(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined)).toEqual({
        ended: false,
        reread: true,
        state: { view: "stale", source: SOURCE, target: TARGET, preview: PREVIEWED, reason: "Même TV" },
      });
    }
  });

  it("shows the merge blocked when units were reserved or pooled after the preview (F35)", async () => {
    called.mockResolvedValueOnce(refusal(409, "UNITS_COMMITTED"));
    expect(stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined))).toEqual({
      view: "blocked",
      source: SOURCE,
      target: TARGET,
    });
  });

  it("shows the refusal, ends a session the API no longer takes, and starts a new key after IDEMPOTENCY_MISMATCH", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined))).toMatchObject({
      view: "refused",
      operation: "mergeVariants",
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined));
    if (state.view !== "preview") throw new Error("still the preview");
    expect(state.command.key).not.toBe(KEY);
    expect(state.problem).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
  });
});

describe("a merge that got no answer", () => {
  it("leaves it in doubt: an out-of-date or blocked answer to an edited body says it may have been made", async () => {
    for (const [status, code, view] of [
      [409, "PREVIEW_STALE", "stale"],
      [404, "NOT_FOUND", "stale"],
      [409, "UNITS_COMMITTED", "blocked"],
    ] as const) {
      called.mockResolvedValueOnce(unreachable);
      const first = stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined));
      expect(first).toMatchObject({ view: "preview", unanswered: KEY, problem: { kind: "unreachable" } });
      if (first.view !== "preview") throw new Error("still the preview");
      called.mockResolvedValueOnce(refusal(status, code));
      const after = stateIn(await applyMerge(first, ALL, "Même téléviseur", "tok", undefined));
      expect(after).toMatchObject({ view, uncertain: true });
    }
  });

  it("is settled by the same key's answer: then nothing was merged", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    called.mockResolvedValueOnce(refusal(409, "PREVIEW_STALE"));
    expect(stateIn(await applyMerge(first, ALL, "Même TV", "tok", undefined))).toEqual({
      view: "stale",
      source: SOURCE,
      target: TARGET,
      preview: PREVIEWED,
      reason: "Même TV",
    });
  });

  it("keeps the doubt through a send that lacks a check, a refusal, and two keys unanswered", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubtful = stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined));
    if (doubtful.view !== "preview") throw new Error("still the preview");
    expect(stateIn(await applyMerge(doubtful, ["brand"], "Même TV", "tok", undefined))).toMatchObject({
      unanswered: KEY,
      missing: ["checks"],
    });
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST"));
    const refused = stateIn(await applyMerge(doubtful, ALL, "Autre motif", "tok", undefined));
    expect(refused).toMatchObject({ unanswered: KEY, problem: { kind: "refused" } });
    if (refused.view !== "preview") throw new Error("still the preview");
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await applyMerge(refused, ALL, "Autre motif", "tok", undefined))).toMatchObject({
      unanswered: "*",
    });
  });

  it("keeps the doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const doubtful = stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined));
    if (doubtful.view !== "preview") throw new Error("still the preview");
    expect(stateIn(await applyMerge(doubtful, ALL, "Même TV", "tok", undefined))).toMatchObject({ unanswered: KEY });
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await applyMerge(previewing(), ALL, "Même TV", "tok", undefined));
    expect(throttled).toMatchObject({ view: "preview" });
    expect(throttled).not.toHaveProperty("unanswered");
  });
});

describe("a preview whose time ran out in the page", () => {
  it("becomes the out-of-date step with the reason typed, in doubt if a merge went unanswered", () => {
    expect(staleFrom(previewing(), "Même TV")).toEqual({
      view: "stale",
      source: SOURCE,
      target: TARGET,
      preview: PREVIEWED,
      reason: "Même TV",
    });
    expect(staleFrom(previewing({ unanswered: KEY }), "")).toMatchObject({ view: "stale", uncertain: true });
  });

  it("keeps the doubt where the new preview fails, and drops it with the new preview", async () => {
    const stale = staleFrom(previewing({ unanswered: KEY }), "Même TV");
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await previewMerge(stale, SOURCE, TARGET, "Même TV", "tok", undefined))).toMatchObject({
      view: "stale",
      uncertain: true,
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const fresh = stateIn(await previewMerge(stale, SOURCE, TARGET, "Même TV", "tok", undefined));
    expect(fresh).toMatchObject({ view: "preview", reason: "Même TV" });
    expect(fresh).not.toHaveProperty("unanswered");
  });
});

describe("the state the browser sends back", () => {
  it("keeps a well-formed preview, its checks each once in F51's order", () => {
    const sent = { ...previewing({ reason: "Même TV" }), checks: ["pack", "brand", "pack", "other"] };
    expect(stateOf(sent)).toEqual(previewing({ reason: "Même TV", checks: ["brand", "pack"] }));
    expect(checksOf(["variant", 5, "brand"])).toEqual(["brand", "variant"]);
  });

  it("keeps an out-of-date preview, with or without its counts", () => {
    const stale = { view: "stale", source: SOURCE, target: TARGET, preview: PREVIEWED, reason: "" };
    expect(stateOf(stale)).toEqual(stale);
    expect(stateOf({ ...stale, preview: { at: "x" } })).toEqual({ ...stale, preview: null });
  });

  it("keeps the doubt only as a key or *, and `uncertain` only as true", () => {
    expect(stateOf(previewing({ unanswered: KEY }))).toEqual(previewing({ unanswered: KEY }));
    expect(stateOf(previewing({ unanswered: "*" }))).toEqual(previewing({ unanswered: "*" }));
    expect(stateOf(previewing({ unanswered: "yes" }))).toEqual(previewing());
    const stale = { view: "stale", source: SOURCE, target: TARGET, preview: null, reason: "" } as const;
    expect(stateOf({ ...stale, uncertain: true })).toEqual({ ...stale, uncertain: true });
    expect(stateOf({ ...stale, uncertain: "true" })).toEqual(stale);
  });

  it("rebuilds a preview from its checked fields, dropping anything else", () => {
    const extra = { ...PREVIEWED, body: { ...PREVIEW, secret: "x", source: { ...PREVIEW.source, note: "y" } } };
    expect(stateOf({ ...previewing(), preview: extra })).toEqual(previewing());
  });

  it("keeps the counts of a duplicate Le Prix du Jour follows, and nothing about anyone (cat §9.3, T8)", () => {
    const daily = { registrations: 1, prices: 1, price_inquiries: 0, price_alerts: 2 };
    const body = (pack: object) => ({ ...PREVIEW, affected: { ...PREVIEW.affected, daily_pack: pack } });
    expect(
      stateOf({ ...previewing(), preview: { ...PREVIEWED, body: body({ ...daily, buyers: ["usr_deb"] }) } }),
    ).toEqual(previewing({ preview: { ...PREVIEWED, body: body(daily) as never } }));
    expect(stateOf({ ...previewing(), preview: { ...PREVIEWED, body: body({ prices: 2 }) } })).toEqual(previewing());
  });

  it("keeps what the merge removes and what's open, and drops a count that isn't one (T8)", () => {
    const counts = {
      registrations_doubled: 1,
      registrations_ended: 0,
      open_requests: 2,
      open_offers: 3,
      open_buying_plans: 4,
    };
    const body = (more: object) => ({ ...PREVIEW, affected: { ...PREVIEW.affected, ...more } });
    const kept = (more: object) => previewing({ preview: { ...PREVIEWED, body: body(more) } });
    expect(stateOf({ ...kept({ ...counts, buyers: ["usr_deb"] }) })).toEqual(kept(counts));
    expect(stateOf({ ...kept({ ...counts, open_offers: -1, open_buying_plans: 1.5 }) })).toEqual(
      kept({ registrations_doubled: 1, registrations_ended: 0, open_requests: 2 }),
    );
  });

  it("is the choice for anything malformed", () => {
    for (const value of [
      null,
      "preview",
      { view: "preview" },
      previewing({ reason: 5 as never }),
      { ...previewing(), command: { key: "x", sentFor: null } },
      { ...previewing(), preview: { ...PREVIEWED, body: { ...PREVIEW, affected: { branches: 1.5 } } } },
      {
        ...previewing(),
        preview: { ...PREVIEWED, body: { ...PREVIEW, affected: { ...PREVIEW.affected, units: -1 } } },
      },
      { ...previewing(), preview: { ...PREVIEWED, body: { ...PREVIEW, source: { id: "../x", label: "TV" } } } },
      { ...previewing(), checks: "brand" },
      { ...previewing(), reason: "x".repeat(601) },
      { view: "stale", source: "../x", target: TARGET, preview: null, reason: "" },
      { view: "merged", merge: MERGED, at: "now", reason: "" },
      { view: "blocked", source: SOURCE, target: TARGET, reason: "" },
    ]) {
      expect(stateOf(value)).toEqual(CHOOSE);
    }
  });
});
