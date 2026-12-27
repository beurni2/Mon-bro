// S11's two steps on Studio's server (app/(studio)/finances/versements: send-steps.ts and send-actions.ts, and
// [id]'s steps.ts and actions.ts), with the API client, the viewer's roles, the cookies and the sign-out replaced: a
// sending names the preview alone, leaves once whatever is lost on the way (T41, T54), and only from its check;
// asking the partner carries the reason and no key, and promises nothing (T34); and each answer the contract allows
// leads to its own words.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askStep } from "../app/(studio)/finances/versements/[id]/actions.ts";
import { ask, UNASKED } from "../app/(studio)/finances/versements/[id]/steps.ts";
import { sendStep } from "../app/(studio)/finances/versements/send-actions.ts";
import { send, stateOf, UNSENT, type Outcome, type SendState } from "../app/(studio)/finances/versements/send-steps.ts";
import { call, type ApiResult } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { mockCookie, sessionState } from "./cookies.ts";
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
const PREVIEW = "prv_payouts_1";
const PAYOUT = "pyo_a_1209";
const REASON = "La boutique dit n’avoir rien reçu.";
const WITH = { token: "tok", mock: undefined };

const took = (data: unknown, status = 200): ApiResult<unknown> => ({ ok: true, status, data });
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const refusal = (status: number, code: string, more: object = {}): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, ...more } as never,
});
const answer = (...results: ApiResult<unknown>[]) => {
  for (const result of results) called.mockResolvedValueOnce(result);
};
const form = (fields: Readonly<Record<string, string>>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const open = (outcome: Outcome) => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome;
};
/** The key of each call made. */
const keys = () =>
  called.mock.calls.map(([, options]) => (options as { readonly idempotencyKey?: string }).idempotencyKey);
const left = () => took(contractExample("sendStudioPayouts", "sent"), 201);

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=200");
});

describe("a sending", () => {
  const press = async (from: SendState = UNSENT, preview = PREVIEW) => open(await send(from, preview, WITH));

  it("names the preview, and no sum nor account (T38)", async () => {
    answer(left());
    const { state, reread } = await press();
    expect(called).toHaveBeenCalledExactlyOnceWith("sendStudioPayouts", {
      method: "post",
      path: "/v1/studio/payout-sendings",
      body: { preview_id: PREVIEW },
      token: "tok",
      idempotencyKey: expect.stringMatching(/^[\da-f-]{36}$/u) as string,
      mock: undefined,
    });
    expect(state.last).toEqual({ kind: "done", payouts: 2, simulated: true });
    expect(reread).toBe(true);
  });

  it("keeps its key after a lost answer, and its doubt until that key is answered (T54)", async () => {
    answer(unreachable, took({ payouts: [] }), left());
    const lost = await press();
    expect(lost).toMatchObject({ state: { last: { kind: "noAnswer" } }, reread: false });
    expect(lost.state.unanswered).toBe(lost.state.command?.key);
    // As the browser keeps it: a receipt Studio can't read settles nothing either.
    const again = await press(stateOf(JSON.parse(JSON.stringify(lost.state))));
    expect(again.state).toMatchObject({ last: { kind: "noAnswer" }, unanswered: lost.state.unanswered });
    const done = await press(again.state);
    expect(new Set(keys()).size).toBe(1);
    expect(done.state.last).toEqual({ kind: "done", payouts: 2, simulated: true });
    expect(done.state.unanswered).toBeUndefined();
  });

  it("keeps saying that an earlier one may have left, whatever the next preview's answer", async () => {
    answer(unreachable, refusal(409, "STATE_CONFLICT"), left());
    const lost = await press();
    const moved = await press(lost.state, "prv_payouts_2");
    expect(moved).toMatchObject({
      state: { last: { kind: "moved" }, unanswered: lost.state.unanswered },
      reread: true,
    });
    const done = await press(moved.state, "prv_payouts_2");
    expect(done.state).toMatchObject({ last: { kind: "done" }, unanswered: lost.state.unanswered });
    const [first, second] = keys();
    expect(second).not.toBe(first);
  });

  it("reads the sums again when nothing left because something moved", async () => {
    for (const result of [
      refusal(409, "PREVIEW_STALE"),
      refusal(409, "STATE_CONFLICT"),
      refusal(404, "NOT_FOUND", { param: "preview_id" }),
    ]) {
      answer(result);
      const { state, reread } = await press();
      expect(state.last).toEqual({ kind: "moved" });
      expect(state.unanswered).toBeUndefined();
      expect(reread).toBe(true);
    }
  });

  it("gives each other refusal its own words, and a new key after a conflict on the key", async () => {
    answer(refusal(403, "FORBIDDEN"));
    expect((await press()).state.last).toEqual({ kind: "forbidden", roles: ["support"], reference: "req_forbidden" });
    answer(refusal(429, "RATE_LIMITED"));
    expect((await press()).state.last).toEqual({ kind: "refused", reference: "req_rate_limited" });
    answer(refusal(404, "NOT_FOUND"));
    expect((await press()).state.last).toEqual({ kind: "refused", reference: "req_not_found" });
    answer(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const { state } = await press();
    expect(state.command?.key).not.toBe(keys().at(-1));
    expect(state.command?.sentFor).toBeNull();
    answer(refusal(401, "UNAUTHENTICATED"));
    expect(await send(UNSENT, PREVIEW, WITH)).toEqual({ ended: true });
  });

  it("reads nothing but its own state back from a browser", () => {
    const key = "4b0f5c1e-2f0b-4d0a-9a51-0d3b7f3e1c11";
    expect(stateOf({ command: { key, sentFor: null }, unanswered: "*", last: { kind: "done", payouts: 9 } })).toEqual({
      command: { key, sentFor: null },
      unanswered: "*",
    });
    for (const value of [null, "x", {}, { command: { key: "../x", sentFor: null } }]) {
      expect(stateOf(value)).toEqual(UNSENT);
    }
  });

  it("goes through the page's action: from its check alone, and the sums again without sending", async () => {
    answer(left());
    const done = await sendStep(UNSENT, form({ step: "confirm", preview: PREVIEW }));
    expect(done.last).toEqual({ kind: "done", payouts: 2, simulated: true });
    expect(refresh).toHaveBeenCalledOnce();
    expect((await sendStep(UNSENT, form({ step: "renew", preview: PREVIEW }))).last).toEqual({ kind: "renewed" });
    expect(refresh).toHaveBeenCalledTimes(2);
    // A form Studio wouldn't send does nothing.
    for (const fields of [
      { preview: PREVIEW },
      { step: "review", preview: PREVIEW },
      { step: "confirm", preview: "../x" },
    ]) {
      expect(await sendStep(UNSENT, form(fields as Readonly<Record<string, string>>))).toEqual(UNSENT);
    }
    expect(called).toHaveBeenCalledOnce();
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(sendStep(UNSENT, form({ step: "confirm", preview: PREVIEW }))).rejects.toThrow("redirect /connexion");
    expect(endSession).toHaveBeenCalledOnce();
  });
});

describe("asking the partner", () => {
  const asked = async (reason = REASON) => {
    const outcome = await ask(PAYOUT, reason, WITH);
    if (outcome.ended) throw new Error("the session ended");
    return { last: outcome.state.last, reread: outcome.reread };
  };

  it("sends the reason, trimmed, and no key; without one it asks nothing", async () => {
    answer(took(contractExample("reconcileStudioPayout", "paid")));
    expect(await asked(`  ${REASON} `)).toEqual({
      last: {
        reason: `  ${REASON} `,
        ending: {
          ...{ kind: "asked", reply: "answered", said: "confirmed", state: "paid", serverTime: "2026-12-08T10:10:00Z" },
          ...{ next: null, keptBy: [] },
        },
      },
      reread: true,
    });
    expect(called).toHaveBeenCalledExactlyOnceWith("reconcileStudioPayout", {
      method: "post",
      path: `/v1/studio/payouts/${PAYOUT}/reconcile`,
      body: { reason: REASON },
      token: "tok",
      mock: undefined,
    });
    for (const reason of ["", "   "]) {
      expect(await asked(reason)).toEqual({ last: { reason, ending: { kind: "missing" } }, reread: false });
    }
    expect(called).toHaveBeenCalledOnce();
  });

  it("says no more than the reply does (T34)", async () => {
    answer(took(contractExample("reconcileStudioPayout", "unreachable")), took({ reply: "maybe" }), unreachable);
    expect(await asked()).toMatchObject({
      last: { ending: { kind: "asked", reply: "unreachable", state: "to_verify" } },
      reread: true,
    });
    // An answer it can't read may have changed the payout: read again, and nothing claimed.
    expect(await asked()).toMatchObject({ last: { ending: { kind: "noAnswer" } }, reread: true });
    expect(await asked()).toMatchObject({ last: { ending: { kind: "noAnswer" } }, reread: false });
  });

  it("reads each refusal, and keeps the reason typed", async () => {
    for (const [result, ending] of [
      [refusal(404, "NOT_FOUND"), { kind: "gone" }],
      [refusal(422, "INVALID_REQUEST", { param: "reason" }), { kind: "missing" }],
      [refusal(422, "INVALID_REQUEST"), { kind: "refused", reference: "req_invalid_request" }],
      [refusal(429, "RATE_LIMITED"), { kind: "refused", reference: "req_rate_limited" }],
      [refusal(403, "FORBIDDEN"), { kind: "forbidden", roles: ["support"], reference: "req_forbidden" }],
    ] as const) {
      answer(result);
      expect(await asked()).toEqual({ last: { reason: REASON, ending }, reread: false });
    }
    answer(refusal(401, "UNAUTHENTICATED"));
    expect(await ask(PAYOUT, REASON, WITH)).toEqual({ ended: true });
  });

  it("goes through the page's action, for the payout the form names and no other address", async () => {
    answer(took(contractExample("reconcileStudioPayout", "paid")), unreachable);
    await askStep(UNASKED, form({ payout: PAYOUT, reason: REASON }));
    expect(refresh).toHaveBeenCalledOnce();
    await askStep(UNASKED, form({ payout: PAYOUT, reason: REASON }));
    expect(refresh).toHaveBeenCalledOnce();
    expect(await askStep(UNASKED, form({ payout: "../payments", reason: REASON }))).toEqual(UNASKED);
    expect(called).toHaveBeenCalledTimes(2);
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(askStep(UNASKED, form({ payout: PAYOUT, reason: REASON }))).rejects.toThrow("redirect /connexion");
  });
});
