// S12's two steps on Studio's server (app/(studio)/finances/differences/[id]: steps.ts and actions.ts), with the API
// client, the viewer's roles, the cookies and the sign-out replaced: asking the partner carries no key and says whether
// its answer settled the difference, never that money moved (T34); a follow-up says when a lost one may have been
// recorded; and each answer the contract allows leads to its own words.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { differenceStep } from "../app/(studio)/finances/differences/[id]/actions.ts";
import { check, follow, stateOf, UNSENT, type Outcome } from "../app/(studio)/finances/differences/[id]/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { NOTHING_TYPED, type Typed } from "./follow.ts";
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
const DIFFERENCE = "dif_kit";
const READ_AT = "2026-12-05T10:00:00Z";
const REASON = "Le relevé du 4 décembre ne donne pas la même somme.";
/** The page before any press, as its action reads it. */
const START = stateOf(UNSENT, DIFFERENCE);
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
const pressed = (typed: Partial<Typed>, version = 2) => ({
  difference: DIFFERENCE,
  version,
  readAt: READ_AT,
  typed: { ...NOTHING_TYPED, ...typed },
});
const open = (outcome: Outcome) => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome;
};
const endingOf = (outcome: Outcome) => {
  const { state, reread } = open(outcome);
  return { ending: state.last?.ending, reread };
};

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=200");
});

describe("« Vérifier le statut »", () => {
  const press = () => check(START, pressed({ reason: `  ${REASON} ` }), WITH);

  it("asks about this very difference with the reason, no key and no version, and reads it again", async () => {
    answer(took(contractExample("reconcileStudioDifference", "same")));
    expect(endingOf(await press())).toEqual({
      ending: { kind: "asked", reply: "answered", settled: false, missing: false },
      reread: true,
    });
    expect(called).toHaveBeenCalledExactlyOnceWith("reconcileStudioDifference", {
      method: "post",
      path: `/v1/studio/differences/${DIFFERENCE}/reconcile`,
      body: { reason: REASON },
      token: "tok",
      mock: undefined,
    });
  });

  it("says that the difference is settled only when the difference it answers with is", async () => {
    const same = contractExample("reconcileStudioDifference", "same") as { readonly difference: object };
    answer(
      took({ ...same, difference: contractExample("getStudioDifference", "settled") }),
      took(contractExample("reconcileStudioDifference", "unreachable")),
    );
    expect(endingOf(await press()).ending).toEqual({
      kind: "asked",
      reply: "answered",
      settled: true,
      missing: false,
    });
    expect(endingOf(await press()).ending).toEqual({
      kind: "asked",
      reply: "unreachable",
      settled: false,
      missing: false,
    });
  });

  it("sends nothing without a reason, or with one too long", async () => {
    for (const reason of [" ", "x".repeat(501)]) {
      expect(endingOf(await check(START, pressed({ reason }), WITH))).toEqual({
        ending: { kind: "missing", fields: ["reason"] },
        reread: false,
      });
    }
    expect(called).not.toHaveBeenCalled();
    answer(refusal(422, "INVALID_REQUEST", { param: "reason" }), refusal(429, "RATE_LIMITED"));
    expect(endingOf(await press()).ending).toEqual({ kind: "missing", fields: ["reason"] });
    expect(endingOf(await press()).ending).toEqual({ kind: "refused", reference: "req_rate_limited" });
  });

  it("claims nothing of an answer it didn't get, or can't read (T34)", async () => {
    answer(unreachable, took({ reply: "answered" }));
    expect(endingOf(await press())).toEqual({ ending: { kind: "noAnswer" }, reread: false });
    expect(endingOf(await press())).toEqual({ ending: { kind: "noAnswer" }, reread: true });
  });

  it("leaves nothing of a difference that's gone, or for a role that lacks it (T6, T7)", async () => {
    answer(refusal(404, "NOT_FOUND"), refusal(403, "FORBIDDEN"));
    expect(endingOf(await press()).ending).toEqual({ kind: "gone" });
    expect(endingOf(await press()).ending).toMatchObject({ kind: "forbidden", roles: ["support"] });
  });
});

describe("« Suivi »", () => {
  const typed = { look: "tomorrow", note: " Vu avec eux. " } as const;

  it("sends the date shown and the note at the version read, without a key", async () => {
    answer(took(contractExample("followStudioDifference", "followed")));
    const outcome = await follow(START, pressed(typed, 3), WITH);
    expect(called).toHaveBeenCalledExactlyOnceWith("followStudioDifference", {
      method: "post",
      path: `/v1/studio/differences/${DIFFERENCE}/follow-ups`,
      body: { next_check_at: "2026-12-06T09:00:00.000Z", note: "Vu avec eux." },
      token: "tok",
      ifMatch: 3,
      mock: undefined,
    });
    expect(endingOf(outcome)).toEqual({ ending: { kind: "followed" }, reread: true });
  });

  it("says after a lost answer that it may have been recorded, until the difference is read again", async () => {
    answer(unreachable, refusal(429, "RATE_LIMITED"), refusal(409, "VERSION_CONFLICT"), unreachable);
    const lost = open(await follow(START, pressed(typed), WITH));
    expect(lost).toMatchObject({ reread: false, state: { followDoubt: true, last: { ending: { kind: "noAnswer" } } } });
    // The partner asked meanwhile, the doubt stays; another difference's state says nothing of this one.
    const held = open(await follow(stateOf(lost.state, DIFFERENCE), pressed(typed), WITH));
    expect(held.state).toMatchObject({ followDoubt: true, last: { ending: { kind: "refused" } } });
    expect(stateOf(held.state, "dif_autre")).toEqual({ difference: "dif_autre" });
    const moved = open(await follow(stateOf(held.state, DIFFERENCE), pressed(typed), WITH));
    expect(endingOf(moved)).toEqual({ ending: { kind: "changed", mine: true }, reread: true });
    expect(moved.state.followDoubt).toBeUndefined();
    const doubt = stateOf(lost.state, DIFFERENCE);
    expect(open(await check(doubt, pressed({ reason: REASON }), WITH)).state.followDoubt).toBe(true);
  });

  it("asks for a date, and says when the difference is settled", async () => {
    expect(endingOf(await follow(START, pressed({}), WITH)).ending).toEqual({ kind: "missing", fields: ["look"] });
    expect(called).not.toHaveBeenCalled();
    answer(refusal(409, "STATE_CONFLICT"));
    expect(endingOf(await follow(START, pressed(typed), WITH))).toEqual({ ending: { kind: "state" }, reread: true });
  });
});

describe("the page's action", () => {
  const form = (fields: Readonly<Record<string, string>>) => {
    const data = new FormData();
    const all = { difference: DIFFERENCE, version: "2", "read-at": READ_AT, reason: REASON, ...fields };
    for (const [name, value] of Object.entries(all)) data.set(name, value);
    return data;
  };

  it("runs the form pressed, and reads the difference again", async () => {
    answer(took(contractExample("reconcileStudioDifference", "same")));
    const state = await differenceStep(UNSENT, form({ action: "check" }));
    expect(state).toMatchObject({ difference: DIFFERENCE, last: { action: "check", ending: { kind: "asked" } } });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does nothing with a form Studio wouldn't send, and signs out with the session", async () => {
    for (const fields of [
      { action: "check", difference: "../accounts" },
      { action: "relaunch" },
      { action: "check", version: "0" },
      { action: "follow", "read-at": "hier" },
    ]) {
      const state = await differenceStep(UNSENT, form(fields));
      expect(state.last, JSON.stringify(fields)).toBeUndefined();
    }
    expect(called).not.toHaveBeenCalled();
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(differenceStep(UNSENT, form({ action: "check" }))).rejects.toThrow("redirect /connexion");
    expect(endSession).toHaveBeenCalledOnce();
  });
});
