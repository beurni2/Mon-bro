// S10's three steps on Studio's server (app/(studio)/finances/remboursements/[id]: steps.ts and actions.ts),
// with the API client, the viewer's roles, the cookies and the sign-out replaced: asking the partner carries
// no key and promises nothing (T34); another refund is made once whatever is lost on the way (T41, T54), and
// only from its check; a follow-up says when a lost one may have been recorded; and each answer the contract
// allows leads to its own words.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { refundStep } from "../app/(studio)/finances/remboursements/[id]/actions.ts";
import {
  check,
  follow,
  relaunch,
  stateOf,
  UNSENT,
  type Outcome,
  type RefundState,
} from "../app/(studio)/finances/remboursements/[id]/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { pressOf } from "./command.ts";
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
const REFUND = "ref_ben_kit";
const READ_AT = "2026-12-05T10:00:00Z";
const REASON = "Refusé par le partenaire, rien n’a été rendu.";
/** The page before any press, as its action reads it. */
const START = stateOf(UNSENT, REFUND);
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
  refund: REFUND,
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
/** The options of each call to `operation`. */
const sent = (operation: string) => called.mock.calls.filter(([op]) => op === operation).map(([, options]) => options);
const made = () => took(contractExample("relaunchStudioRefund", "made"), 201);

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=200");
});

describe("« Vérifier le statut »", () => {
  it("asks about this very refund with the reason, no key and no version, and reads it again", async () => {
    answer(took(contractExample("reconcileStudioRefund", "confirmed")));
    const outcome = await check(START, pressed({ reason: `  ${REASON} ` }), WITH);
    expect(called).toHaveBeenCalledExactlyOnceWith("reconcileStudioRefund", {
      method: "post",
      path: `/v1/studio/refunds/${REFUND}/reconcile`,
      body: { reason: REASON },
      token: "tok",
      mock: undefined,
    });
    expect(endingOf(outcome)).toEqual({
      ending: {
        ...{ kind: "asked", reply: "answered", said: "confirmed", state: "confirmed", paymentId: "pay_debby_huile" },
        ...{ next: null, awaitingRecovery: false, takenBackXof: 0, difference: null },
      },
      reread: true,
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
    answer(refusal(422, "INVALID_REQUEST", { param: "reason" }));
    expect(endingOf(await check(START, pressed({ reason: REASON }), WITH)).ending).toEqual({
      kind: "missing",
      fields: ["reason"],
    });
  });

  it("claims nothing of an answer it didn't get, or can't read (T34)", async () => {
    answer(unreachable, took({ reply: "answered" }));
    const press = () => check(START, pressed({ reason: REASON }), WITH);
    expect(endingOf(await press())).toEqual({ ending: { kind: "noAnswer" }, reread: false });
    expect(endingOf(await press())).toEqual({ ending: { kind: "noAnswer" }, reread: true });
  });
});

describe("« Relancer le remboursement »", () => {
  const press = (from: RefundState, reason = REASON, version = 2) => relaunch(from, pressed({ reason }, version), WITH);

  it("makes one under one key, at the version read, and names the new one", async () => {
    answer(made());
    const outcome = await press(START);
    const [options] = sent("relaunchStudioRefund");
    expect(options).toMatchObject({
      method: "post",
      path: `/v1/studio/refunds/${REFUND}/relaunches`,
      body: { reason: REASON },
      ifMatch: 2,
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/u) as string,
    });
    expect(endingOf(outcome)).toEqual({
      ending: { kind: "relaunched", id: "ref_ben_kit_2", reference: "E9LK-5RWB" },
      reread: true,
    });
    expect(open(outcome).state.unanswered).toBeUndefined();
  });

  it("sends the same key again after a lost answer, and never a second refund under another (T41, T54)", async () => {
    answer(unreachable, refusal(503, "TEMPORARILY_UNAVAILABLE"), made());
    const lost = open(await press(START));
    expect(lost.state.last?.ending).toEqual({ kind: "noAnswer" });
    expect(lost.reread).toBe(false);
    expect(lost.state.unanswered).toBe(lost.state.command?.key);
    // Through the browser and back, as the page holds it.
    const again = open(await press(stateOf(JSON.parse(JSON.stringify(lost.state)), REFUND)));
    const done = open(await press(again.state));
    expect(done.state.last?.ending.kind).toBe("relaunched");
    expect(done.state.unanswered).toBeUndefined();
    expect(new Set(sent("relaunchStudioRefund").map((options) => options.idempotencyKey)).size).toBe(1);
  });

  it("takes another key with another reason or another version, and keeps the first in doubt", async () => {
    answer(unreachable, refusal(409, "VERSION_CONFLICT"), refusal(409, "STATE_CONFLICT"));
    const lost = open(await press(START));
    const other = open(await press(lost.state, "Autre motif"));
    expect(other).toMatchObject({ reread: true, state: { last: { ending: { kind: "changed" } } } });
    expect(other.state.unanswered).toBe(lost.state.command?.key);
    const late = open(await press(other.state, "Autre motif", 3));
    expect(late).toMatchObject({ reread: true, state: { last: { ending: { kind: "state" } } } });
    expect(new Set(sent("relaunchStudioRefund").map((options) => options.idempotencyKey)).size).toBe(3);
    // Another refund's page sends nothing under this one's key.
    expect(stateOf(late.state, "ref_debby_huile")).toEqual({ refund: "ref_debby_huile" });
  });

  it("leaves nothing in doubt once one is made: a refund is replaced once (T41)", async () => {
    answer(unreachable, made());
    const lost = open(await press(START));
    const done = open(await press(lost.state, "Autre motif"));
    expect(done.state.last?.ending.kind).toBe("relaunched");
    expect(done.state.unanswered).toBeUndefined();
  });

  it("takes an answer that isn't another refund in this one's place for no answer", async () => {
    answer(took(contractExample("getStudioRefund", "refused"), 201), took({}, 201));
    for (let time = 0; time < 2; time += 1) {
      const { state, reread } = open(await press(START));
      expect(state.last?.ending).toEqual({ kind: "noAnswer" });
      expect(state.unanswered).toBe(state.command?.key);
      expect(reread).toBe(false);
    }
  });

  it("reads each refusal, and takes a new key out of a key conflict", async () => {
    answer(
      refusal(404, "NOT_FOUND"),
      refusal(403, "FORBIDDEN"),
      refusal(429, "RATE_LIMITED"),
      refusal(409, "IDEMPOTENCY_MISMATCH"),
      refusal(401, "UNAUTHENTICATED"),
    );
    expect(endingOf(await press(START)).ending).toEqual({ kind: "gone" });
    expect(endingOf(await press(START)).ending).toEqual({
      kind: "forbidden",
      roles: ["support"],
      reference: "req_forbidden",
    });
    expect(endingOf(await press(START)).ending).toEqual({ kind: "refused", reference: "req_rate_limited" });
    const conflict = open(await press(START)).state;
    expect(conflict.command?.key).not.toBe(sent("relaunchStudioRefund").at(-1)?.idempotencyKey);
    expect(conflict.command?.sentFor).toBeNull();
    expect(await press(START)).toEqual({ ended: true });
  });
});

describe("« Suivi »", () => {
  const typed = { look: "tomorrow", note: " Vu avec eux. " } as const;

  it("sends the date shown and the note at the version read, without a key", async () => {
    answer(took(contractExample("followStudioRefund", "followed")));
    const outcome = await follow(START, pressed(typed, 3), WITH);
    expect(called).toHaveBeenCalledExactlyOnceWith("followStudioRefund", {
      method: "post",
      path: `/v1/studio/refunds/${REFUND}/follow-ups`,
      body: { next_check_at: "2026-12-06T09:00:00.000Z", note: "Vu avec eux." },
      token: "tok",
      ifMatch: 3,
      mock: undefined,
    });
    expect(endingOf(outcome)).toEqual({ ending: { kind: "followed" }, reread: true });
  });

  it("says after a lost answer that it may have been recorded, until the refund is read again or one is", async () => {
    answer(
      unreachable,
      refusal(429, "RATE_LIMITED"),
      refusal(409, "VERSION_CONFLICT"),
      refusal(409, "VERSION_CONFLICT"),
    );
    const lost = open(await follow(START, pressed(typed), WITH));
    expect(lost).toMatchObject({ reread: false, state: { followDoubt: true, last: { ending: { kind: "noAnswer" } } } });
    const held = open(await follow(stateOf(lost.state, REFUND), pressed(typed), WITH));
    expect(held.state).toMatchObject({ followDoubt: true, last: { ending: { kind: "refused" } } });
    const moved = open(await follow(stateOf(held.state, REFUND), pressed(typed), WITH));
    expect(endingOf(moved)).toEqual({ ending: { kind: "changed", mine: true }, reread: true });
    expect(moved.state.followDoubt).toBeUndefined();
    // Changed again, by someone else this time.
    expect(endingOf(await follow(moved.state, pressed(typed, 3), WITH)).ending).toEqual({ kind: "changed" });
    answer(unreachable, took(contractExample("followStudioRefund", "followed")));
    const again = open(await follow(START, pressed(typed), WITH));
    expect(open(await follow(again.state, pressed(typed), WITH)).state.followDoubt).toBeUndefined();
    // The browser sent the first one again by itself.
    answer(refusal(409, "VERSION_CONFLICT"));
    const press = { ...pressOf(null), again: true };
    expect(endingOf(await follow(START, pressed(typed), { ...WITH, press })).ending).toEqual({
      kind: "changed",
      mine: true,
    });
  });

  it("asks for a date, and for another when the API says it's past", async () => {
    expect(endingOf(await follow(START, pressed({}), WITH)).ending).toEqual({ kind: "missing", fields: ["look"] });
    expect(called).not.toHaveBeenCalled();
    answer(
      refusal(422, "INVALID_REQUEST", { param: "next_check_at" }),
      refusal(422, "INVALID_REQUEST", { param: "note" }),
      refusal(409, "STATE_CONFLICT"),
    );
    // Its dates are counted again from now.
    expect(endingOf(await follow(START, pressed(typed), WITH))).toEqual({ ending: { kind: "past" }, reread: true });
    expect(endingOf(await follow(START, pressed(typed), WITH)).ending).toEqual({ kind: "missing", fields: ["note"] });
    expect(endingOf(await follow(START, pressed(typed), WITH))).toEqual({ ending: { kind: "state" }, reread: true });
  });
});

describe("the page's action", () => {
  const form = (fields: Readonly<Record<string, string>>) => {
    const data = new FormData();
    const all = { refund: REFUND, version: "2", "read-at": READ_AT, reason: REASON, ...fields };
    for (const [name, value] of Object.entries(all)) data.set(name, value);
    return data;
  };

  it("shows the new refund for a check, and sends it from there alone", async () => {
    const shown = await refundStep(UNSENT, form({ action: "relaunch" }));
    expect(shown.last?.ending).toEqual({ kind: "review" });
    const edited = await refundStep(shown, form({ action: "relaunch", step: "edit" }));
    expect(edited.last).toMatchObject({ typed: { reason: REASON }, ending: { kind: "edit" } });
    expect((await refundStep(UNSENT, form({ action: "relaunch", reason: "" }))).last?.ending.kind).toBe("missing");
    expect(called).not.toHaveBeenCalled();
    answer(made());
    const done = await refundStep(shown, form({ action: "relaunch", step: "confirm" }));
    expect(done.last?.ending.kind).toBe("relaunched");
    // The key was already the check's: two quick presses of its button make one (T54).
    expect(sent("relaunchStudioRefund")[0]?.idempotencyKey).toBe(shown.command?.key);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does nothing with a form Studio wouldn't send, and signs out with the session", async () => {
    for (const fields of [
      { action: "check", refund: "../accounts" },
      { action: "pay" },
      { action: "check", version: "0" },
      { action: "follow", "read-at": "hier" },
    ]) {
      const state = await refundStep(UNSENT, form(fields));
      expect(state.last, JSON.stringify(fields)).toBeUndefined();
    }
    expect(called).not.toHaveBeenCalled();
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(refundStep(UNSENT, form({ action: "check" }))).rejects.toThrow("redirect /connexion");
    expect(endSession).toHaveBeenCalledOnce();
  });
});
