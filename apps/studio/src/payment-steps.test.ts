// S09 on Studio's server (app/(studio)/finances/paiements: steps.ts and actions.ts, and [id]'s), with the API
// client, the viewer's roles, the cookies and the sign-out replaced: a search sends one whole reference in
// its body and nowhere else (T13), and each answer the contract allows leads to its own state; asking the
// partner sends no words and no key, says what the API's reply says and nothing more (T34), and reads the
// payment again only when it may have changed.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkStep } from "../app/(studio)/finances/paiements/[id]/actions.ts";
import { ask, UNASKED } from "../app/(studio)/finances/paiements/[id]/steps.ts";
import { searchStep } from "../app/(studio)/finances/paiements/actions.ts";
import { search, START, type SearchState } from "../app/(studio)/finances/paiements/steps.ts";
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
const PAYMENT = "pay_debby_riz";
const NBSP = "\u00a0";

const took = (data: unknown): ApiResult<unknown> => ({
  ok: true,
  status: 200,
  data,
  answeredAt: "2026-12-05T10:02:01Z",
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const refusal = (status: number, code: string, more: object = {}): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, ...more } as never,
});
const answer = (result: ApiResult<unknown>) => called.mockResolvedValueOnce(result);
const form = (fields: Readonly<Record<string, string>>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=200");
});

describe("a search", () => {
  const found = async (typed: string): Promise<SearchState> => {
    const outcome = await search(typed, "tok", undefined);
    if (outcome.ended) throw new Error("the session ended");
    return outcome.state;
  };

  it("sends the reference in its body alone, trimmed, without a key (T13)", async () => {
    answer(took(contractExample("searchStudioPayments", "one")));
    const state = await found("  P7QM-4TXD ");
    expect(called).toHaveBeenCalledExactlyOnceWith("searchStudioPayments", {
      method: "post",
      path: "/v1/studio/payment-searches",
      body: { reference: "P7QM-4TXD" },
      token: "tok",
      mock: undefined,
    });
    expect(state).toMatchObject({ view: "found", at: `5${NBSP}décembre à 10${NBSP}h` });
    // What was typed stays in the browser's field.
    expect(Object.keys(state)).toEqual(["view", "found", "at"]);
  });

  it("asks for a whole reference without sending anything", async () => {
    expect(await found("  ")).toEqual({ view: "start", invalid: "empty" });
    expect(await found("Q7M")).toEqual({ view: "start", invalid: "format" });
    // Too long is refused, never cut to what would fit.
    expect(await found("Q".repeat(5_000))).toEqual({ view: "start", invalid: "format" });
    expect(called).not.toHaveBeenCalled();
    answer(refusal(422, "INVALID_REQUEST", { param: "reference" }));
    expect(await found("Q7MX 3KDP")).toEqual({ view: "start", invalid: "format" });
  });

  it("tells nothing found from a failure (T7)", async () => {
    answer(took(contractExample("searchStudioPayments", "none")));
    expect(await found("ZZZZ-ZZZZ")).toMatchObject({ view: "found", found: { items: [], more: false } });
    for (const result of [unreachable, took({ items: "x" })]) {
      answer(result);
      expect(await found("P7QM-4TXD")).toEqual({ view: "start", problem: { kind: "unreachable" } });
    }
    answer(refusal(404, "NOT_FOUND"));
    expect(await found("P7QM-4TXD")).toEqual({
      view: "start",
      problem: { kind: "refused", reference: "req_not_found" },
    });
  });

  it("says how long to wait past its limit, and the whole window for a wait it can't read", async () => {
    answer(refusal(429, "RATE_LIMITED", { retry_after_seconds: 125 }));
    expect(await found("P7QM-4TXD")).toEqual({
      view: "start",
      problem: { kind: "throttled", wait: `2${NBSP}min 05${NBSP}s` },
    });
    for (const wait of [undefined, 0, 1.5, 5_000, "60"]) {
      answer(refusal(429, "RATE_LIMITED", { retry_after_seconds: wait }));
      expect(await found("P7QM-4TXD")).toMatchObject({ problem: { kind: "throttled", wait: `10${NBSP}min` } });
    }
  });

  it("ends the session on 401, and shows the refused state on 403", async () => {
    answer(refusal(401, "UNAUTHENTICATED"));
    expect(await search("P7QM-4TXD", "tok", undefined)).toEqual({ ended: true });
    answer(refusal(403, "FORBIDDEN"));
    expect(await found("P7QM-4TXD")).toEqual({ view: "refused", roles: ["support"], reference: "req_forbidden" });
  });

  it("goes through the page's action: the search, the way back, and a session that ended", async () => {
    answer(took(contractExample("searchStudioPayments", "one")));
    const found = await searchStep(START, form({ intent: "search", reference: "P7QM-4TXD" }));
    expect(found.view).toBe("found");
    expect(await searchStep(found, form({ intent: "back" }))).toEqual(START);
    expect(called).toHaveBeenCalledTimes(1);
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(searchStep(START, form({ intent: "search", reference: "P7QM-4TXD" }))).rejects.toThrow(
      "redirect /connexion",
    );
    expect(endSession).toHaveBeenCalledOnce();
  });
});

describe("asking the partner", () => {
  const asked = async () => {
    const outcome = await ask(PAYMENT, "tok", undefined);
    if (outcome.ended) throw new Error("the session ended");
    return { last: outcome.state.last, reread: outcome.reread };
  };

  it("names the payment alone: no words, no key", async () => {
    answer(took(contractExample("checkStudioPayment", "confirmed")));
    expect(await asked()).toEqual({
      last: { kind: "asked", reply: "answered", said: "confirmed", state: "confirmed" },
      reread: true,
    });
    expect(called).toHaveBeenCalledExactlyOnceWith("checkStudioPayment", {
      method: "post",
      path: `/v1/studio/payments/${PAYMENT}/checks`,
      token: "tok",
      mock: undefined,
    });
  });

  it("says no more than the reply does, and reads the payment again", async () => {
    for (const name of ["unreachable", "asked_recently"] as const) {
      answer(took(contractExample("checkStudioPayment", name)));
      expect(await asked()).toEqual({
        last: { kind: "asked", reply: name, said: "pending", state: "to_verify" },
        reread: true,
      });
    }
    // An answer it can't read may have changed the payment: read again, and nothing claimed.
    answer(took({ reply: "maybe" }));
    expect(await asked()).toEqual({ last: { kind: "noAnswer" }, reread: true });
  });

  it("reads each refusal", async () => {
    answer(unreachable);
    expect(await asked()).toEqual({ last: { kind: "noAnswer" }, reread: false });
    answer(refusal(404, "NOT_FOUND"));
    expect(await asked()).toEqual({ last: { kind: "gone" }, reread: false });
    answer(refusal(429, "RATE_LIMITED"));
    expect(await asked()).toEqual({ last: { kind: "refused", reference: "req_rate_limited" }, reread: false });
    answer(refusal(403, "FORBIDDEN"));
    expect(await asked()).toEqual({
      last: { kind: "forbidden", roles: ["support"], reference: "req_forbidden" },
      reread: false,
    });
    answer(refusal(401, "UNAUTHENTICATED"));
    expect(await ask(PAYMENT, "tok", undefined)).toEqual({ ended: true });
  });

  it("goes through the page's action, for the payment the form names and no other address", async () => {
    answer(took(contractExample("checkStudioPayment", "confirmed")));
    await checkStep(UNASKED, form({ payment: PAYMENT }));
    expect(refresh).toHaveBeenCalledOnce();
    answer(unreachable);
    await checkStep(UNASKED, form({ payment: PAYMENT }));
    expect(refresh).toHaveBeenCalledOnce();
    expect(called).toHaveBeenCalledTimes(2);
    // A form Studio wouldn't send does nothing.
    expect(await checkStep(UNASKED, form({ payment: "../accounts" }))).toEqual(UNASKED);
    expect(called).toHaveBeenCalledTimes(2);
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(checkStep(UNASKED, form({ payment: PAYMENT }))).rejects.toThrow("redirect /connexion");
  });
});
