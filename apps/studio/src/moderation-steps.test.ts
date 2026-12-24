// S05 / Demande's decisions on Studio's server (app/(studio)/assistance/signalements/demandes/[id]/steps.ts and actions.ts),
// with the API client, the viewer's roles, the cookies, the cache and the sign-out replaced: the
// removal's preview changes nothing and starts the removal's key (T54); the removal and the dismissal
// go out only with a reason, each key kept while the body is the same; the dismissal names the open
// reports the page read; each answer the contract allows (PREVIEW_STALE, NOT_FOUND, STATE_CONFLICT,
// FORBIDDEN, 401) leads to its own state; a decision that got no answer stays in doubt until an
// answer to its own key settles it, and a later refusal says it may have been the operator's own; an
// answer about another request shows nothing as done; the decision recorded is the API's, its counts
// as the API gave them; and the state the browser sends back is checked, for the request the form
// names.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { moderationStep } from "../app/(studio)/assistance/signalements/demandes/[id]/actions.ts";
import {
  applyDismissal,
  applyRemoval,
  dismissalFrom,
  previewRemoval,
  reportsOf,
  staleFrom,
  stateOf,
  type ModerationState,
  type Outcome,
  type Recorded,
} from "../app/(studio)/assistance/signalements/demandes/[id]/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { contractExample as example } from "./contract-examples.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { pickPreview, type PreviewBody } from "./intents.ts";
import { endSession } from "./sign-out.ts";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("./cookies.ts", () => ({ sessionState: vi.fn(), mockCookie: vi.fn() }));
vi.mock("./sign-out.ts", () => ({ endSession: vi.fn() }));
vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const { refresh } = await import("next/cache");
const called = vi.mocked(call);
const NB = "\u00a0";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const INTENT = "int_tv43_r";
const START: ModerationState = { view: "start", intentId: INTENT };
const REASON = "Signalement reçu. Suspendre pendant la vérification.";

const PREVIEW = pickPreview(example("previewStudioIntentRemoval", "preview")) as PreviewBody;
/** The contract's removal, with the operator's name, as call() keeps it (src/operators.ts). */
const REMOVAL = {
  ...example("removeStudioIntent", "removed"),
  by: { display_name: "Ben" },
};
const DISMISSAL = {
  ...example("dismissStudioIntentReports", "dismissed"),
  intent_id: INTENT,
  by: { display_name: "Ben" },
};

const RECORDED_REMOVAL: Recorded = {
  decision: {
    intentId: INTENT,
    outcome: "removed",
    reason: REASON,
    by: "Ben",
    decidedAt: "2026-12-02T10:15:00Z",
    reportsDecided: 1,
    applied: { offersSuspended: 1, threadsReadOnly: 1, reservationsKept: 0 },
    suspendedOffers: [
      {
        branch: "Maison Awa · Gounghin",
        state: "ended",
        totalXof: 135_000,
      },
    ],
  },
  at: `2${NB}décembre à 10:15`,
};

const previewing = (fields: Partial<Extract<ModerationState, { view: "preview" }>> = {}) =>
  ({ view: "preview", preview: PREVIEW, command: { key: KEY, sentFor: null }, reason: "", ...fields }) as const;
const dismissing = (fields: Partial<Extract<ModerationState, { view: "dismissal" }>> = {}) =>
  ({
    view: "dismissal",
    intentId: INTENT,
    reports: ["rpt_int_tv43_r"],
    command: { key: KEY, sentFor: null },
    reason: "",
    ...fields,
  }) as const;

const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, ...(param ? { param } : {}) } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

const stateIn = (outcome: Outcome): ModerationState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

describe("a removal's preview", () => {
  it("asks the contract's preview for the request, and starts the removal with a new key", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: example("previewStudioIntentRemoval", "preview") });
    const state = stateIn(await previewRemoval(START, INTENT, "", "tok", undefined));
    expect(called).toHaveBeenCalledWith("previewStudioIntentRemoval", {
      method: "post",
      path: "/v1/studio/intent-removal-previews",
      body: { intent_id: INTENT },
      token: "tok",
      mock: undefined,
    });
    expect(state).toMatchObject({ view: "preview", preview: PREVIEW, command: { sentFor: null }, reason: "" });
    if (state.view !== "preview") throw new Error("the preview");
    expect(state.command.key).toMatch(/^[0-9a-f-]{36}$/u);
  });

  it("opens nothing from a preview of another request, or one Studio can't read", async () => {
    for (const data of [
      { ...PREVIEW, intent_id: "int_autre" },
      { ...PREVIEW, effect: {} },
    ]) {
      called.mockResolvedValueOnce({ ok: true, status: 200, data });
      expect(stateIn(await previewRemoval(START, INTENT, "", "tok", undefined))).toEqual({
        view: "start",
        intentId: INTENT,
        problem: { kind: "unreachable" },
      });
    }
  });

  it("keeps only the preview's fields the page shows (T9)", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { ...PREVIEW, budget_xof: 150_000, note: "x" } });
    const state = stateIn(await previewRemoval(START, INTENT, "", "tok", undefined));
    expect(JSON.stringify(state)).not.toMatch(/budget|150000|note/u);
  });

  it("from an out-of-date preview, keeps the reason typed for the new one, or for a request that changed", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const stale = { view: "stale", intentId: INTENT, reason: REASON } as const;
    expect(stateIn(await previewRemoval(stale, INTENT, REASON, "tok", undefined))).toMatchObject({
      view: "preview",
      reason: REASON,
    });
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await previewRemoval(stale, INTENT, "Autre motif", "tok", undefined))).toEqual({
      view: "changed",
      intentId: INTENT,
      step: "remove",
      reason: "Autre motif",
    });
  });

  it("says the request changed when it was removed, closed or fulfilled meanwhile, and gone when the API doesn't show it (T7)", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await previewRemoval(START, INTENT, "", "tok", undefined))).toEqual({
      view: "changed",
      intentId: INTENT,
      step: "remove",
      reason: "",
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await previewRemoval(START, INTENT, "", "tok", undefined))).toEqual({
      view: "gone",
      intentId: INTENT,
    });
  });

  it("says what failed where it was asked: the start, or the out-of-date preview with its reason", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await previewRemoval(START, INTENT, "", "tok", undefined))).toEqual({
      view: "start",
      intentId: INTENT,
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST"));
    const stale = { view: "stale", intentId: INTENT, reason: "" } as const;
    expect(stateIn(await previewRemoval(stale, INTENT, REASON, "tok", undefined))).toEqual({
      ...stale,
      reason: REASON,
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("shows the refusal without signing out, and ends the session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await previewRemoval(START, INTENT, "", "tok", undefined))).toEqual({
      view: "refused",
      intentId: INTENT,
      operation: "previewStudioIntentRemoval",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await previewRemoval(START, INTENT, "", "tok", undefined)).toEqual({ ended: true });
  });
});

describe("a removal", () => {
  it("sends the preview's id and the trimmed reason with the preview's key, and shows the decision the API recorded", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: REMOVAL, answeredAt: "2026-12-02T10:15:01Z" });
    const outcome = await applyRemoval(previewing(), `  ${REASON} `, "tok", undefined);
    expect(called).toHaveBeenCalledWith("removeStudioIntent", {
      method: "post",
      path: "/v1/studio/intent-removals",
      body: { preview_id: "prv_int_tv43_r", reason: REASON },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    expect(outcome).toEqual({ ended: false, state: { view: "decided", recorded: RECORDED_REMOVAL } });
  });

  it("isn't sent without a reason the contract takes, and says so, keeping the key and the doubt", async () => {
    expect(stateIn(await applyRemoval(previewing({ unanswered: KEY }), "   ", "tok", undefined))).toEqual(
      previewing({ reason: "   ", reasonMissing: true, unanswered: KEY }),
    );
    expect(stateIn(await applyRemoval(previewing(), "x".repeat(501), "tok", undefined))).toMatchObject({
      reasonMissing: true,
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps the key for a retry of the same body, and makes a new one once the reason changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await applyRemoval(previewing(), REASON, "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    const again = stateIn(await applyRemoval(first, REASON, "tok", undefined));
    if (again.view !== "preview") throw new Error("still the preview");
    expect(again.command.key).toBe(KEY);
    const edited = stateIn(await applyRemoval(again, "Autre motif", "tok", undefined));
    if (edited.view !== "preview") throw new Error("still the preview");
    expect(edited.command.key).not.toBe(KEY);
    expect(called.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([KEY, KEY, edited.command.key]);
  });

  it("shows a preview the API no longer takes as out of date, with its counts and the reason kept", async () => {
    for (const [status, code] of [
      [409, "PREVIEW_STALE"],
      [404, "NOT_FOUND"],
    ] as const) {
      called.mockResolvedValueOnce(refusal(status, code));
      expect(stateIn(await applyRemoval(previewing(), REASON, "tok", undefined))).toEqual({
        view: "stale",
        intentId: INTENT,
        reason: REASON,
      });
    }
  });

  it("shows nothing as done when the answer is about another request, and stays in doubt", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: { ...REMOVAL, intent_id: "int_autre" } });
    expect(stateIn(await applyRemoval(previewing(), REASON, "tok", undefined))).toMatchObject({
      view: "preview",
      unanswered: KEY,
      problem: { kind: "unreachable" },
    });
  });

  it("shows the refusal, ends a session the API no longer takes, and starts a new key after IDEMPOTENCY_MISMATCH", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await applyRemoval(previewing(), REASON, "tok", undefined))).toMatchObject({
      view: "refused",
      operation: "removeStudioIntent",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await applyRemoval(previewing(), REASON, "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const mismatch = stateIn(await applyRemoval(previewing(), REASON, "tok", undefined));
    if (mismatch.view !== "preview") throw new Error("still the preview");
    expect(mismatch.command).toEqual({ key: expect.not.stringMatching(KEY) as unknown, sentFor: null });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    expect(stateIn(await applyRemoval(previewing(), REASON, "tok", undefined))).toMatchObject({
      view: "preview",
      reasonMissing: true,
    });
  });
});

describe("a removal that got no answer", () => {
  it("stays in doubt: an out-of-date or changed answer to an edited body says it may have been made", async () => {
    for (const [status, code, view] of [
      [409, "PREVIEW_STALE", "stale"],
      [404, "NOT_FOUND", "stale"],
      [409, "STATE_CONFLICT", "changed"],
    ] as const) {
      called.mockResolvedValueOnce(unreachable);
      const first = stateIn(await applyRemoval(previewing(), REASON, "tok", undefined));
      expect(first).toMatchObject({ view: "preview", unanswered: KEY, problem: { kind: "unreachable" } });
      if (first.view !== "preview") throw new Error("still the preview");
      called.mockResolvedValueOnce(refusal(status, code));
      expect(stateIn(await applyRemoval(first, "Autre motif", "tok", undefined))).toMatchObject({
        view,
        reason: "Autre motif",
        uncertain: true,
      });
    }
  });

  it("stays in doubt through a refusal of the role after an edited body, and through a new preview that ends the step", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await applyRemoval(previewing(), REASON, "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await applyRemoval(first, "Autre motif", "tok", undefined))).toMatchObject({
      view: "refused",
      uncertain: true,
    });
    const stale = { view: "stale", intentId: INTENT, reason: REASON, uncertain: true } as const;
    for (const [status, code, view] of [
      [403, "FORBIDDEN", "refused"],
      [404, "NOT_FOUND", "gone"],
    ] as const) {
      called.mockResolvedValueOnce(refusal(status, code));
      expect(stateIn(await previewRemoval(stale, INTENT, REASON, "tok", undefined))).toMatchObject({
        view,
        uncertain: true,
      });
    }
    // A preview Studio can't read leaves the step, its reason and its doubt where they were.
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { ...PREVIEW, intent_id: "int_autre" } });
    expect(stateIn(await previewRemoval(stale, INTENT, REASON, "tok", undefined))).toEqual({
      ...stale,
      problem: { kind: "unreachable" },
    });
  });

  it("is settled by the same key's answer: the decision recorded, or nothing removed", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await applyRemoval(previewing(), REASON, "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    called.mockResolvedValueOnce({ ok: true, status: 201, data: REMOVAL });
    expect(stateIn(await applyRemoval(first, REASON, "tok", undefined))).toMatchObject({ view: "decided" });
    called.mockResolvedValueOnce(refusal(409, "PREVIEW_STALE"));
    expect(stateIn(await applyRemoval(first, REASON, "tok", undefined))).toEqual({
      view: "stale",
      intentId: INTENT,
      reason: REASON,
    });
  });

  it("keeps the doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const doubtful = stateIn(await applyRemoval(previewing(), REASON, "tok", undefined));
    if (doubtful.view !== "preview") throw new Error("still the preview");
    expect(stateIn(await applyRemoval(doubtful, REASON, "tok", undefined))).toMatchObject({ unanswered: KEY });
  });
});

describe("a dismissal", () => {
  it("is reviewed first, with the open reports the page read and a new key", () => {
    const state = dismissalFrom(INTENT, ["rpt_int_tv43_r"], "");
    expect(state).toMatchObject({ view: "dismissal", intentId: INTENT, reports: ["rpt_int_tv43_r"], reason: "" });
    if (state.view !== "dismissal") throw new Error("the review");
    expect(state.command).toEqual({ key: expect.stringMatching(/^[0-9a-f-]{36}$/u) as unknown, sentFor: null });
  });

  it("names those reports with the trimmed reason, under its key, and shows the decision the API recorded", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: DISMISSAL, answeredAt: "2026-12-02T10:15:01Z" });
    const state = stateIn(
      await applyDismissal(dismissing(), " La demande décrit un produit du catalogue. ", "tok", undefined),
    );
    expect(called).toHaveBeenCalledWith("dismissStudioIntentReports", {
      method: "post",
      path: `/v1/studio/intents/${INTENT}/report-dismissals`,
      body: { report_ids: ["rpt_int_tv43_r"], reason: "La demande décrit un produit du catalogue." },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    expect(state).toEqual({
      view: "decided",
      recorded: {
        decision: {
          intentId: INTENT,
          outcome: "dismissed",
          reason: "La demande décrit un produit du catalogue.",
          by: "Ben",
          decidedAt: "2026-12-02T10:15:00Z",
          reportsDecided: 2,
          applied: null,
          suspendedOffers: [],
        },
        at: `2${NB}décembre à 10:15`,
      },
    });
  });

  it("isn't sent without a reason, and says so, keeping the key", async () => {
    expect(stateIn(await applyDismissal(dismissing(), " ", "tok", undefined))).toEqual(
      dismissing({ reason: " ", reasonMissing: true }),
    );
    expect(called).not.toHaveBeenCalled();
  });

  it("says the request changed when its open reports did, or gone when the API doesn't show it", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await applyDismissal(dismissing(), "Non fondé.", "tok", undefined))).toEqual({
      view: "changed",
      intentId: INTENT,
      step: "dismiss",
      reason: "Non fondé.",
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await applyDismissal(dismissing(), "Non fondé.", "tok", undefined))).toEqual({
      view: "gone",
      intentId: INTENT,
    });
  });

  it("stays in doubt after no answer, settles with the same key, and says a later conflict may be its own", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await applyDismissal(dismissing(), "Non fondé.", "tok", undefined));
    expect(first).toMatchObject({ view: "dismissal", unanswered: KEY, problem: { kind: "unreachable" } });
    if (first.view !== "dismissal") throw new Error("still the review");
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await applyDismissal(first, "Signalement non fondé.", "tok", undefined))).toEqual({
      view: "changed",
      intentId: INTENT,
      step: "dismiss",
      reason: "Signalement non fondé.",
      uncertain: true,
    });
    called.mockResolvedValueOnce({ ok: true, status: 201, data: DISMISSAL });
    expect(stateIn(await applyDismissal(first, "Non fondé.", "tok", undefined))).toMatchObject({ view: "decided" });
    expect(called.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([
      KEY,
      expect.not.stringMatching(KEY),
      KEY,
    ]);
  });

  it("shows the refusal without signing out, and says an earlier send may have been recorded", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    const refused = stateIn(await applyDismissal(dismissing(), "Non fondé.", "tok", undefined));
    expect(refused).toMatchObject({ view: "refused", operation: "dismissStudioIntentReports" });
    expect(refused).not.toHaveProperty("uncertain");
    for (const [status, code, view] of [
      [403, "FORBIDDEN", "refused"],
      [404, "NOT_FOUND", "gone"],
    ] as const) {
      called.mockResolvedValueOnce(unreachable);
      const first = stateIn(await applyDismissal(dismissing(), "Non fondé.", "tok", undefined));
      if (first.view !== "dismissal") throw new Error("still the review");
      called.mockResolvedValueOnce(refusal(status, code));
      expect(stateIn(await applyDismissal(first, "Non fondé, relu.", "tok", undefined))).toMatchObject({
        view,
        uncertain: true,
      });
    }
  });
});

describe("the state the browser sends back", () => {
  it("keeps a well-formed review, preview or out-of-date preview, for the form's request", () => {
    expect(stateOf(dismissing({ reason: "x", unanswered: KEY }), INTENT)).toEqual(
      dismissing({ reason: "x", unanswered: KEY }),
    );
    expect(stateOf(previewing({ reason: "x" }), INTENT)).toEqual(previewing({ reason: "x" }));
    const stale = { view: "stale", intentId: INTENT, reason: "x", uncertain: true } as const;
    expect(stateOf(stale, INTENT)).toEqual(stale);
    expect(stateOf({ ...stale, uncertain: "yes" }, INTENT)).toEqual({ ...stale, uncertain: undefined });
  });

  it("is the start for another request than the form's, and for anything malformed", () => {
    expect(stateOf(previewing(), "int_autre")).toEqual({ view: "start", intentId: "int_autre" });
    expect(stateOf(dismissing(), "int_autre")).toEqual({ view: "start", intentId: "int_autre" });
    expect(stateOf(dismissing({ reports: [] }), INTENT)).toEqual(START);
    expect(stateOf(dismissing({ reports: ["../x"] }), INTENT)).toEqual(START);
    expect(stateOf(previewing({ command: { key: "", sentFor: null } }), INTENT)).toEqual(START);
    expect(stateOf({ view: "decided", recorded: RECORDED_REMOVAL }, INTENT)).toEqual(START);
    expect(stateOf("preview", INTENT)).toEqual(START);
    expect(stateOf(null, INTENT)).toEqual(START);
  });

  it("takes 1 to 50 report ids, each once", () => {
    expect(reportsOf(["rpt_a", "rpt_b"])).toEqual(["rpt_a", "rpt_b"]);
    expect(reportsOf(["rpt_a", "rpt_a"])).toBeNull();
    expect(reportsOf([])).toBeNull();
    expect(reportsOf(Array.from({ length: 51 }, (_, n) => `rpt_${String(n)}`))).toBeNull();
    expect(reportsOf("rpt_a")).toBeNull();
  });

  it("turns a preview whose time ran out into the out-of-date step, in doubt if a removal went unanswered", () => {
    expect(staleFrom(previewing({ unanswered: KEY }), REASON)).toEqual({
      view: "stale",
      intentId: INTENT,
      reason: REASON,
      uncertain: true,
    });
  });
});

const formData = (fields: Record<string, string | readonly string[]>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const one of typeof value === "string" ? [value] : value) form.append(name, one);
  }
  return form;
};

describe("the server action", () => {
  it("does nothing for a form that names no request Studio would send", async () => {
    const previous = previewing();
    expect(await moderationStep(previous, formData({ step: "remove", intent: "../x", reason: REASON }))).toBe(previous);
    expect(called).not.toHaveBeenCalled();
  });

  it("opens the dismissal's review from the start with the reports the page read, without calling the API", async () => {
    const state = await moderationStep(
      START,
      formData({ step: "dismissal", intent: INTENT, report: ["rpt_int_tv43_r", "rpt_int_tv43_s"] }),
    );
    expect(state).toMatchObject({ view: "dismissal", reports: ["rpt_int_tv43_r", "rpt_int_tv43_s"] });
    expect(await moderationStep(START, formData({ step: "dismissal", intent: INTENT }))).toEqual(START);
    expect(called).not.toHaveBeenCalled();
  });

  it("previews from the start with the session's token and the mock's cookie", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const state = await moderationStep(START, formData({ step: "preview", intent: INTENT }));
    expect(called).toHaveBeenCalledWith(
      "previewStudioIntentRemoval",
      expect.objectContaining({ token: "tok", mock: "code=201", body: { intent_id: INTENT } }),
    );
    expect(state).toMatchObject({ view: "preview", preview: PREVIEW });
  });

  it("removes only from a preview of the form's request, and dismisses only from its review", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: REMOVAL });
    expect(await moderationStep(previewing(), formData({ step: "remove", intent: INTENT, reason: REASON }))).toEqual({
      view: "decided",
      recorded: expect.objectContaining({ decision: RECORDED_REMOVAL.decision }) as unknown,
    });
    const previous = previewing();
    expect(await moderationStep(previous, formData({ step: "remove", intent: "int_autre", reason: REASON }))).toBe(
      previous,
    );
    expect(await moderationStep(START, formData({ step: "dismiss", intent: INTENT, reason: REASON }))).toEqual(START);
    called.mockResolvedValueOnce({ ok: true, status: 201, data: DISMISSAL });
    expect(
      await moderationStep(dismissing(), formData({ step: "dismiss", intent: INTENT, reason: "Non fondé." })),
    ).toMatchObject({ view: "decided" });
    expect(called).toHaveBeenCalledTimes(2);
  });

  it("reads the request again for another decision, after a change, or from the decision recorded", async () => {
    const decided = { view: "decided", recorded: RECORDED_REMOVAL } as const;
    expect(await moderationStep(decided, formData({ step: "reread", intent: INTENT }))).toEqual(START);
    expect(await moderationStep(dismissing(), formData({ step: "reread", intent: INTENT }))).toEqual(START);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(called).not.toHaveBeenCalled();
  });

  it("does nothing for a form that no longer fits the step", async () => {
    const decided = { view: "decided", recorded: RECORDED_REMOVAL } as const;
    expect(await moderationStep(decided, formData({ step: "remove", intent: INTENT, reason: "x" }))).toBe(decided);
    expect(called).not.toHaveBeenCalled();
  });

  it("forgets a session the API no longer takes and sends the page to the sign-in", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    await expect(moderationStep(START, formData({ step: "preview", intent: INTENT }))).rejects.toThrow(
      "redirect /connexion?motif=session",
    );
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(moderationStep(START, formData({ step: "preview", intent: INTENT }))).rejects.toThrow(
      "redirect /connexion",
    );
  });
});
