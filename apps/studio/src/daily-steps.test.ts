// S02 / Prix du Jour on Studio's server (app/(studio)/catalogue/produits/[id]/prix-du-jour/steps.ts and
// actions.ts), with the API client, the viewer's roles, the cookies and the sign-out replaced: a follow
// goes out against the version read and a stop with its preview's id, each with a reason and one key
// while its body is the same (T54); each answer the contract allows leads to its own state; a send that
// got no answer stays in doubt until an answer to its own key settles it; an answer about another
// product or the other change shows nothing as done; only the fields the page shows reach the browser
// (T9); and the state the browser sends back is checked, for the product the form names.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { dailyStep } from "../app/(studio)/catalogue/produits/[id]/prix-du-jour/actions.ts";
import {
  followOf,
  previewStop,
  send,
  staleFrom,
  stateOf,
  type DailyState,
  type Outcome,
  type Previewed,
} from "../app/(studio)/catalogue/produits/[id]/prix-du-jour/steps.ts";
import { call, type ApiResult, type DailyPackChangeBody, type DailyPackStopPreviewBody } from "./api.ts";
import { mockCookie, sessionState } from "./cookies.ts";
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
const NB = "\u00a0";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const ENTRY = "var_telesahel_43ts";
const WHY = "Vendu dans plusieurs boutiques.";
const START: DailyState = { view: "start", entryId: ENTRY };
const TITLED = { id: ENTRY, kind: "variant", title: "Télésahel 43TS" } as const;

const PREVIEW = {
  preview_id: "prv_daily_1",
  entry: TITLED,
  affected: { registrations: 2, prices: 2, price_inquiries: 1 },
  expires_at: "2026-12-02T08:50:00Z",
  server_time: "2026-12-02T08:40:00Z",
} as unknown as DailyPackStopPreviewBody;
const PREVIEWED: Previewed = {
  body: {
    preview_id: "prv_daily_1",
    affected: { registrations: 2, prices: 2, price_inquiries: 1 },
    expires_at: "2026-12-02T08:50:00Z",
    server_time: "2026-12-02T08:40:00Z",
  },
  at: `2${NB}décembre à 08:40`,
};
const change = (followed: boolean, fields: object = {}) =>
  ({
    id: "dpc_1",
    entry: TITLED,
    followed,
    reason: WHY,
    by: { display_name: "Ben" },
    changed_at: "2026-12-02T08:41:00Z",
    ...fields,
  }) as unknown as DailyPackChangeBody;

type Follow = Extract<DailyState, { view: "follow" }>;
type Stopping = Extract<DailyState, { view: "preview" }>;
const command = { key: KEY, sentFor: null };
const following = (fields: Partial<Follow> = {}): Follow => ({
  view: "follow",
  entryId: ENTRY,
  version: 2,
  command,
  reason: "",
  ...fields,
});
const stopping = (fields: Partial<Stopping> = {}): Stopping => ({
  view: "preview",
  entryId: ENTRY,
  preview: PREVIEWED,
  command,
  reason: "",
  ...fields,
});
/** Both sends, for what they share. */
const BOTH = [
  ["follow", following, "followDailyPack"],
  ["stop", stopping, "stopDailyPack"],
] as const;

const refusal = (status: number, code: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}` } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const answers = (data: unknown, status = 201) => ({ ok: true, status, data, answeredAt: "2026-12-02T08:41:01Z" });
const answer = (data: unknown, status = 201) => called.mockResolvedValueOnce(answers(data, status) as never);

const stateIn = (outcome: Outcome): DailyState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
const sentFrom = async (from: Follow | Stopping, reason: string) => stateIn(await send(from, reason, "tok", undefined));
/** The same, still on its form. */
async function form(from: Follow | Stopping, reason: string): Promise<Follow | Stopping> {
  const state = await sentFrom(from, reason);
  if (state.view !== "follow" && state.view !== "preview") throw new Error(`still the form, not ${state.view}`);
  return state;
}

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

describe("a follow", () => {
  it("starts against the version read, with a key of its own", () => {
    const state = followOf(ENTRY, 2);
    expect(state).toMatchObject({ view: "follow", entryId: ENTRY, version: 2, reason: "" });
    if (state.view !== "follow") throw new Error("the form");
    expect(state.command).toEqual({ key: expect.stringMatching(/^[0-9a-f-]{36}$/u) as string, sentFor: null });
  });

  it("sends the trimmed reason alone, with that version and that key (cat §9.3, T54)", async () => {
    answer(change(true));
    const state = await sentFrom(following(), `  ${WHY} `);
    expect(called).toHaveBeenCalledWith("followDailyPack", {
      method: "post",
      path: `/v1/studio/catalog-entries/${ENTRY}/daily-follows`,
      body: { reason: WHY },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 2,
      mock: undefined,
    });
    expect(state).toEqual({
      view: "recorded",
      recorded: { followed: true, reason: WHY, name: "Ben", at: `2${NB}décembre à 08:41` },
    });
  });

  it("says the product changed since it was read, or was decided meanwhile, the reason kept", async () => {
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(await sentFrom(following(), WHY)).toEqual({ view: "decided", why: "changed", reason: WHY });
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(await sentFrom(following(), WHY)).toEqual({ view: "decided", why: "already", reason: WHY });
  });

  it("says the product is gone, and that an earlier send may have been recorded (T7, T54)", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    const gone = await form(following(), WHY);
    expect(gone.problem).toEqual({ kind: "gone" });
    expect(gone).not.toHaveProperty("unanswered");
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    const doubtful = await form(following(), WHY);
    expect(await form(doubtful, "Autre motif")).toMatchObject({ problem: { kind: "gone" }, unanswered: KEY });
  });

  it("takes another key for another version, the reason the same", async () => {
    called.mockResolvedValue(unreachable);
    const first = await form(following(), WHY);
    const later = await form(following({ version: 3, command: first.command }), WHY);
    expect(first.command.key).toBe(KEY);
    expect(later.command.key).not.toBe(KEY);
  });
});

describe("a stop's preview", () => {
  it("asks for the product's counts, and starts the stop with a new key (T8)", async () => {
    answer(PREVIEW, 200);
    const state = stateIn(await previewStop(START, ENTRY, "", "tok", undefined));
    expect(called).toHaveBeenCalledWith("previewDailyPackStop", {
      method: "post",
      path: "/v1/studio/daily-pack-stop-previews",
      body: { variant_id: ENTRY },
      token: "tok",
      mock: undefined,
    });
    expect(state).toMatchObject({ view: "preview", preview: PREVIEWED, command: { sentFor: null }, reason: "" });
  });

  it("keeps only the counts and the times the page shows (T9)", async () => {
    answer({ ...PREVIEW, note: "x", affected: { ...PREVIEW.affected, buyers: ["usr_deb"] } }, 200);
    expect(stateIn(await previewStop(START, ENTRY, "", "tok", undefined))).toMatchObject({ preview: PREVIEWED });
  });

  it("opens nothing from a preview of another product, or one Studio can't read", async () => {
    for (const data of [
      { ...PREVIEW, entry: { ...TITLED, id: "var_autre" } },
      { ...PREVIEW, affected: { prices: 2 } },
      { ...PREVIEW, expires_at: undefined },
    ]) {
      answer(data, 200);
      expect(stateIn(await previewStop(START, ENTRY, "", "tok", undefined))).toEqual({
        ...START,
        problem: { kind: "unreachable" },
      });
    }
  });

  it("says each refusal where it was asked, the reason and the doubt of an out-of-date one kept", async () => {
    const stale = { view: "stale", entryId: ENTRY, preview: PREVIEWED, reason: WHY, uncertain: true } as const;
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await previewStop(START, ENTRY, "", "tok", undefined))).toEqual({
      view: "decided",
      why: "stopped",
      reason: "",
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await previewStop(START, ENTRY, "", "tok", undefined))).toEqual({
      ...START,
      problem: { kind: "gone" },
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await previewStop(stale, ENTRY, WHY, "tok", undefined))).toEqual({
      ...START,
      problem: { kind: "gone" },
      uncertain: true,
    });
    // One Studio can't read, asked from there, changes nothing on the page.
    answer({ ...PREVIEW, affected: { prices: 2 } }, 200);
    expect(stateIn(await previewStop(stale, ENTRY, WHY, "tok", undefined))).toEqual({
      ...stale,
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await previewStop(stale, ENTRY, WHY, "tok", undefined))).toEqual({
      view: "refused",
      operation: "previewDailyPackStop",
      roles: ["support"],
      reference: "req_forbidden",
      uncertain: true,
    });
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await previewStop(stale, ENTRY, "Autre motif", "tok", undefined))).toEqual({
      ...stale,
      reason: "Autre motif",
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await previewStop(START, ENTRY, "", "tok", undefined)).toEqual({ ended: true });
  });
});

describe("a stop", () => {
  it("sends the preview's id and the trimmed reason, and no version", async () => {
    answer(change(false));
    const state = await sentFrom(stopping(), ` ${WHY}  `);
    expect(called).toHaveBeenCalledWith("stopDailyPack", {
      method: "post",
      path: "/v1/studio/daily-pack-stops",
      body: { preview_id: "prv_daily_1", reason: WHY },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    expect(state).toMatchObject({ view: "recorded", recorded: { followed: false, reason: WHY } });
  });

  it("shows a preview the API no longer takes as out of date, its counts and the reason kept (T1)", async () => {
    for (const [status, code] of [
      [409, "PREVIEW_STALE"],
      [404, "NOT_FOUND"],
    ] as const) {
      called.mockResolvedValueOnce(refusal(status, code));
      expect(await sentFrom(stopping(), WHY)).toEqual({
        view: "stale",
        entryId: ENTRY,
        preview: PREVIEWED,
        reason: WHY,
      });
    }
  });

  it("says it's stopped already, and becomes out of date once its time ran out, with its doubt", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(await sentFrom(stopping(), WHY)).toEqual({ view: "decided", why: "stopped", reason: WHY });
    const stale = { view: "stale", entryId: ENTRY, preview: PREVIEWED, reason: WHY };
    expect(staleFrom(stopping(), WHY)).toEqual(stale);
    expect(staleFrom(stopping({ unanswered: KEY }), WHY)).toEqual({ ...stale, uncertain: true });
  });
});

describe.each(BOTH)("a %s, as the other", (_name, from, operation) => {
  const followed = operation === "followDailyPack";

  it("isn't sent without a reason, or with one too long, and keeps the key and the doubt", async () => {
    for (const reason of ["   ", "x".repeat(501)]) {
      expect(await sentFrom(from({ unanswered: KEY }), reason)).toEqual(
        from({ reason, unanswered: KEY, reasonMissing: true }),
      );
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps its key for a retry of the same body, and takes a new one once the reason changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = await form(from(), WHY);
    expect(first).toMatchObject({ problem: { kind: "unreachable" }, reason: WHY, unanswered: KEY });
    const again = await form(first, WHY);
    expect(again.command).toEqual(first.command);
    const edited = await form(again, "Autre motif");
    expect(edited.command.key).not.toBe(KEY);
    expect(edited.unanswered).toBe("*");
    expect(called.mock.calls.map(([, request]) => request.idempotencyKey)).toEqual([KEY, KEY, edited.command.key]);
  });

  it("shows nothing as done from an answer about another product, or the other change", async () => {
    for (const data of [change(followed, { entry: { ...TITLED, id: "var_autre" } }), change(!followed)]) {
      answer(data);
      expect(await sentFrom(from(), WHY)).toMatchObject({
        view: from().view,
        unanswered: KEY,
        problem: { kind: "unreachable" },
        command: { key: KEY },
      });
    }
  });

  it("shows a refusal, a missing product, and ends a session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await sentFrom(from(), WHY)).toEqual({
      view: "refused",
      operation,
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
    const invalid = await form(from(), WHY);
    expect(invalid.problem).toEqual({ kind: "refused", reference: "req_invalid_request" });
    expect(invalid).not.toHaveProperty("unanswered");
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await send(from(), WHY, "tok", undefined)).toEqual({ ended: true });
  });

  it("stays in doubt until its own key is answered, whatever another body's answer says", async () => {
    const [status, code, view] = followed
      ? ([409, "VERSION_CONFLICT", "decided"] as const)
      : ([409, "PREVIEW_STALE", "stale"] as const);
    called.mockResolvedValueOnce(unreachable);
    const doubtful = await form(from(), WHY);
    called.mockResolvedValueOnce(refusal(status, code));
    expect(await sentFrom(doubtful, "Autre motif")).toMatchObject({ view, uncertain: true });
    called.mockResolvedValueOnce(refusal(status, code));
    const settled = await sentFrom(doubtful, WHY);
    expect(settled).toMatchObject({ view });
    expect(settled).not.toHaveProperty("uncertain");
  });

  it("keeps the doubt through a throttle and a key conflict, the last with a new key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(await form(from({ unanswered: KEY }), WHY)).toMatchObject({ unanswered: KEY, command: { key: KEY } });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const renewed = await form(from(), WHY);
    expect(renewed.unanswered).toBe(KEY);
    expect(renewed.command.key).not.toBe(KEY);
  });

  it("gives the browser the change's own fields alone (T9)", async () => {
    answer(change(followed, { by: { phone: "70000000" }, extra: 1 }));
    expect(await sentFrom(from(), WHY)).toEqual({
      view: "recorded",
      recorded: { followed, reason: WHY, name: null, at: `2${NB}décembre à 08:41` },
    });
  });
});

describe("the state the browser sends back", () => {
  it("is taken for the product the page shows, rebuilt from its checked fields", () => {
    const uncertain = { view: "stale", entryId: ENTRY, preview: null, reason: WHY, uncertain: true } as const;
    for (const state of [following({ reason: WHY }), stopping({ unanswered: KEY }), uncertain, START]) {
      expect(stateOf(JSON.parse(JSON.stringify({ ...state, extra: 1 })), ENTRY)).toEqual(state);
      expect(stateOf(state, "var_autre")).toBeNull();
    }
  });

  it("is refused when it's malformed, or is no step to send from", () => {
    for (const state of [
      null,
      "follow",
      { ...following(), version: 0 },
      { ...following(), version: "2" },
      { ...following(), reason: "x".repeat(2000) },
      { ...following(), command: { key: "../x", sentFor: null } },
      { ...stopping(), preview: null },
      { ...stopping(), preview: { ...PREVIEWED, body: { ...PREVIEWED.body, preview_id: "../x" } } },
      { ...stopping(), preview: { ...PREVIEWED, body: { ...PREVIEWED.body, affected: {} } } },
      { view: "recorded", entryId: ENTRY, reason: "", command },
    ]) {
      expect(stateOf(state, ENTRY)).toBeNull();
    }
  });
});

describe("the page's server action", () => {
  const posted = (fields: Readonly<Record<string, string>>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ entry: ENTRY, ...fields })) data.set(name, value);
    return data;
  };

  it("runs the step its form names, from the step it came from", async () => {
    answer(change(true));
    await expect(dailyStep(following(), posted({ intent: "follow", reason: WHY }))).resolves.toMatchObject({
      view: "recorded",
    });
    answer(change(false));
    await expect(dailyStep(stopping(), posted({ intent: "stop", reason: WHY }))).resolves.toMatchObject({
      view: "recorded",
    });
    answer(PREVIEW, 200);
    // From a preview whose time ran out in the page.
    await expect(dailyStep(stopping(), posted({ intent: "preview", reason: WHY }))).resolves.toMatchObject({
      view: "preview",
      reason: WHY,
    });
    expect(called.mock.calls.map(([operation]) => operation)).toEqual([
      "followDailyPack",
      "stopDailyPack",
      "previewDailyPackStop",
    ]);
    expect(called.mock.calls[0]?.[1]).toMatchObject({ token: "tok", mock: "code=201" });
  });

  it("does nothing for another product, a malformed state, or a step its form doesn't take", async () => {
    for (const [state, fields] of [
      [following(), { entry: "var_autre", intent: "follow" }],
      [following(), { entry: "../x", intent: "follow" }],
      [following(), { intent: "stop" }],
      [following(), { intent: "preview" }],
      [stopping(), { intent: "follow" }],
      [START, { intent: "stop" }],
      [{ view: "nope" }, { intent: "follow" }],
    ] as const) {
      expect(await dailyStep(state, posted({ reason: WHY, ...fields }))).toBe(state);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("goes to the sign-in when the session ended, and forgets it", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    await expect(dailyStep(following(), posted({ intent: "follow", reason: WHY }))).rejects.toThrow(/redirect/u);
    expect(vi.mocked(endSession)).toHaveBeenCalled();
  });
});
