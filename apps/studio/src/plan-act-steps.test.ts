// S06's three acts on Studio's server (app/(studio)/assistance/marche/plans-offre/[id]/steps.ts and actions.ts), with
// the API client, the viewer's roles, the cookies and the sign-out replaced: an act goes out with its reason alone, and
// a cancellation with what its page said it gives back, under one key while they are the same (T54); each answer the contract allows leads to its
// own ending; a send that got no answer stays in doubt until an answer to its own key settles it; and the state the
// browser sends back is checked, for the plan and the act the form names.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { planActStep } from "../app/(studio)/assistance/marche/plans-offre/[id]/actions.ts";
import {
  actOf,
  decide,
  stateOf,
  UNSENT,
  type ActState,
} from "../app/(studio)/assistance/marche/plans-offre/[id]/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import type { PlanAct, Seen } from "./plans.ts";
import { endSession } from "./sign-out.ts";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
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
const OTHER_KEY = "8d5f1f3a-2a55-4c0e-8f0d-9a2f6a1b7c33";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const PLAN = "pl_ventilateur_boutique_a";
const WHY = "Trois acheteurs disent que la boutique est fermée.";

const receipt = (name: string): ApiResult<unknown> => ({
  ok: true,
  status: 201,
  data: contractExample("decideStudioCampaign", name),
  answeredAt: "2026-12-04T11:20:01Z",
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, param } as never,
});
const answer = (result: ApiResult<unknown>) => called.mockResolvedValueOnce(result);
const keyOf = (index: number) => (called.mock.calls[index]?.[1] as { idempotencyKey?: string }).idempotencyKey;

async function sent(
  from: ActState,
  typed: string = WHY,
  { act = "stop", press, seen }: { act?: PlanAct; press?: { key: string; again: boolean }; seen?: Seen } = {},
) {
  const outcome = await decide(
    from,
    { planId: PLAN, act, typed, ...(seen === undefined ? {} : { seen }) },
    { token: "tok", mock: undefined, ...(press === undefined ? {} : { press }) },
  );
  if (outcome.ended) throw new Error("the session ended");
  return { state: outcome.state, ending: outcome.state.last?.ending, reread: outcome.reread };
}
const start = stateOf(null, PLAN, "stop");

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

describe("an act on a plan", () => {
  it("goes out with its reason, trimmed, and nothing else, under a key of its own (T36, T54)", async () => {
    answer(receipt("stopped"));
    const { ending } = await sent(start, `  ${WHY} `, { press: { key: KEY, again: false } });
    expect(called).toHaveBeenCalledExactlyOnceWith("decideStudioCampaign", {
      method: "post",
      path: `/v1/studio/campaigns/${PLAN}/decisions`,
      body: { decision: "stop", reason: WHY },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    expect(ending).toEqual({ kind: "done", stops: ["stopped"], backXof: null, backToo: false });
  });

  it("says what goes back once a plan is cancelled, as the receipt gives it (T34, T38)", async () => {
    answer(receipt("cancelled"));
    const { back_xof: back } = contractExample("decideStudioCampaign", "cancelled");
    expect((await sent(stateOf(null, PLAN, "cancel"), WHY, { act: "cancel" })).ending).toEqual({
      kind: "done",
      stops: [],
      backXof: back,
      backToo: false,
    });
  });

  it("says with a cancellation what its page said it gives back, and has the page read again when it's more (T54)", async () => {
    const from = stateOf(null, PLAN, "cancel");
    const seen = { buyers: 2, pieces: 3, backXof: 9_000 };
    answer(refusal(409, "PREVIEW_STALE"));
    const stale = await sent(from, WHY, { act: "cancel", seen });
    expect(called.mock.calls[0]?.[1]).toMatchObject({
      body: { decision: "cancel", reason: WHY, seen: { buyers: 2, pieces: 3, back_xof: 9_000 } },
    });
    expect(stale).toMatchObject({ ending: { kind: "more" }, reread: true });
    expect(stale.state).toMatchObject({ last: { reason: WHY } });
    expect(stale.state.unanswered).toBeUndefined();
    // It proves that no earlier send cancelled the plan either: one without an answer isn't in doubt any more.
    answer(unreachable);
    const lost = await sent(from, "Un autre motif.", { act: "cancel", seen });
    expect(lost.state.unanswered).toBeDefined();
    answer(refusal(409, "PREVIEW_STALE"));
    expect((await sent(lost.state, WHY, { act: "cancel", seen })).state.unanswered).toBeUndefined();
    called.mockClear();
    // The new figures are another command; nothing else has the page read again.
    answer(unreachable);
    const again = await sent(stale.state, WHY, { act: "cancel", seen: { ...seen, buyers: 3 } });
    expect(keyOf(0)).toMatch(UUID);
    expect(keyOf(0)).not.toBe(stale.state.command?.key);
    expect(again.reread).toBeUndefined();
  });

  it("asks for a reason, of 300 characters at most, without sending anything, and keeps what was typed", async () => {
    for (const typed of ["", "  ", "a".repeat(301)]) {
      const { state, ending } = await sent(start, typed);
      expect(ending).toEqual({ kind: "missing" });
      expect(state.last?.reason).toBe(typed);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps its key for the same words, and takes another for others", async () => {
    answer(refusal(429, "RATE_LIMITED"));
    answer(refusal(429, "RATE_LIMITED"));
    answer(receipt("stopped"));
    const first = await sent(start);
    expect(first.ending).toEqual({ kind: "refused", reference: "req_rate_limited" });
    const second = await sent(first.state);
    await sent(second.state, "Un autre motif.");
    expect(keyOf(0)).toMatch(UUID);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(keyOf(2)).not.toBe(keyOf(0));
  });

  it("stays in doubt after no answer, until an answer to the same key settles it", async () => {
    answer(unreachable);
    const lost = await sent(start);
    expect(lost.ending).toEqual({ kind: "unreachable" });
    expect(lost.state.unanswered).toBe(keyOf(0));
    answer(receipt("stopped"));
    const again = await sent(lost.state);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(again.ending?.kind).toBe("done");
    expect(again.state.unanswered).toBeUndefined();
  });

  it("takes a receipt that isn't this plan's, or that Studio can't read, for no answer", async () => {
    const other = { ...contractExample("decideStudioCampaign", "stopped"), id: "pl_autre" };
    for (const data of [other, {}]) {
      answer({ ok: true, status: 201, data, answeredAt: null } as never);
      const { state, ending } = await sent(start);
      expect(ending).toEqual({ kind: "unreachable" });
      expect(state.unanswered).toMatch(UUID);
    }
  });

  it("says that a plan that changed meanwhile may have by the operator's own send, when one had no answer", async () => {
    answer(refusal(409, "STATE_CONFLICT"));
    expect((await sent(start)).ending).toEqual({ kind: "state", mine: false });
    answer(unreachable);
    const lost = await sent(start);
    answer(refusal(409, "STATE_CONFLICT"));
    const edited = await sent(lost.state, "Un autre motif.");
    expect(edited.ending).toEqual({ kind: "state", mine: true });
    expect(edited.state.last?.reason).toBe("Un autre motif.");
  });

  it("ends when the plan is gone or the role is refused, keeping an earlier doubt", async () => {
    answer(refusal(404, "NOT_FOUND"));
    expect((await sent(start)).ending).toEqual({ kind: "gone" });
    answer(unreachable);
    const lost = await sent(start);
    answer(refusal(403, "FORBIDDEN"));
    const refused = await sent(lost.state);
    expect(refused.ending).toEqual({ kind: "forbidden", roles: ["support"], reference: "req_forbidden" });
    expect(refused.state.unanswered).toBe(lost.state.unanswered);
  });

  it("points at the reason when the service doesn't take its words, and names any other refusal", async () => {
    answer(refusal(422, "INVALID_REQUEST", "reason"));
    expect((await sent(start)).ending).toEqual({ kind: "textRefused" });
    answer(refusal(422, "INVALID_REQUEST", "decision"));
    expect((await sent(start)).ending).toEqual({ kind: "refused", reference: "req_invalid_request" });
  });

  it("takes a new key out of a key conflict, which leaves the send in doubt", async () => {
    answer(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const { state, ending } = await sent(start, WHY, { press: { key: KEY, again: false } });
    expect(ending).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
    expect(state.command?.key).not.toBe(KEY);
    expect(state.unanswered).toBe(KEY);
  });
});

describe("the state a form was sent from", () => {
  const command = { key: KEY, sentFor: "d".repeat(43) };
  it("is taken back for the plan and the act it was made for alone", () => {
    const held = { planId: PLAN, act: "stop", command, unanswered: KEY, last: { reason: WHY } };
    expect(stateOf(held, PLAN, "stop")).toEqual({ planId: PLAN, act: "stop", command, unanswered: KEY });
    expect(stateOf(held, PLAN, "cancel")).toEqual({ planId: PLAN, act: "cancel" });
    expect(stateOf(held, "pl_autre", "stop")).toEqual({ planId: "pl_autre", act: "stop" });
    for (const value of [null, "x", {}, { ...held, command: { key: "x", sentFor: null } }]) {
      expect(stateOf(value, PLAN, "stop")).toEqual({ planId: PLAN, act: "stop" });
    }
  });
});

describe("the server action", () => {
  const form = (fields: Readonly<Record<string, string>>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };
  const whole = { plan: PLAN, act: "stop", reason: WHY, press: OTHER_KEY };
  const SEEN = { buyers: "1", pieces: "2", back: "6000" };

  it("does nothing for a form Studio wouldn't send", async () => {
    const noSeen = { ...whole, act: "cancel" };
    const wrong = ["buyers", "pieces", "back"].flatMap((field) =>
      ["", "-1", "1.5", "x"].map((value) => ({ ...noSeen, ...SEEN, [field]: value })),
    );
    for (const fields of [{ ...whole, plan: "../x" }, { ...whole, act: "price" }, {}, noSeen, ...wrong]) {
      expect(await planActStep(UNSENT, form(fields))).toEqual(UNSENT);
    }
    expect(called).not.toHaveBeenCalled();
    expect(actOf("price")).toBeNull();
  });

  it("sends the act its form names under its press, and never the key of another act", async () => {
    answer(receipt("cancelled"));
    const stopped = { planId: PLAN, act: "stop", command: { key: KEY, sentFor: null } };
    const state = await planActStep(stopped, form({ ...whole, act: "cancel", ...SEEN }));
    expect(state.last?.ending.kind).toBe("done");
    expect(keyOf(0)).toBe(OTHER_KEY);
    const seen = { buyers: 1, pieces: 2, back_xof: 6_000 };
    expect(called.mock.calls[0]?.[1]).toMatchObject({
      body: { decision: "cancel", reason: WHY, seen },
      mock: "code=201",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("has the plan read again when a cancellation would give back more than its page said", async () => {
    answer(refusal(409, "PREVIEW_STALE"));
    const state = await planActStep(UNSENT, form({ ...whole, act: "cancel", ...SEEN }));
    expect(state.last).toEqual({ reason: WHY, ending: { kind: "more" } });
    expect(refresh).toHaveBeenCalledOnce();
    // Another act sends none of it.
    answer(receipt("stopped"));
    await planActStep(UNSENT, form({ ...whole, ...SEEN }));
    expect(called.mock.calls[1]?.[1]).toMatchObject({ body: { decision: "stop", reason: WHY } });
    expect((called.mock.calls[1]?.[1] as { body: object }).body).not.toHaveProperty("seen");
  });

  it("signs a session that's over out, before or after the send", async () => {
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(planActStep(UNSENT, form(whole))).rejects.toThrow("redirect /connexion?motif=session");
    expect(called).not.toHaveBeenCalled();
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(planActStep(UNSENT, form(whole))).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalled();
  });
});
