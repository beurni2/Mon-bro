// S04 / Récupération ou suppression on Studio's server (app/(studio)/assistance/comptes/[access]/steps.ts),
// with the API client and the viewer's roles replaced: each action's path, body and Idempotency-Key
// (T54), the doubt kept until its own key answers, what each answer the contract allows does to the
// page's state, and the state the browser sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  accessIdOf,
  act,
  actionOf,
  requestStateOf,
  UNSENT,
  type FormState,
  type RequestOutcome,
  type RequestState,
} from "../app/(studio)/assistance/comptes/[access]/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { contractExample } from "./contract-examples.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const REVOKE = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const RECOVERY = "1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d";
const DELETION = "2b3c4d5e-6f70-4b2c-9d3e-4f5a6b7c8d9e";
const REASON = "Numéro déclaré perdu ; sécuriser le compte.";

const ok = (data: unknown): ApiResult<never> => ({ ok: true, status: 201, data: data as never });
const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: {
    code,
    message: "refused",
    request_id: `req_${code.toLowerCase()}`,
    ...(param === undefined ? {} : { param }),
  } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

const form = (fields: Partial<FormState> = {}): FormState => ({
  view: "form",
  commands: {
    revoke_sessions: { key: REVOKE, sentFor: null },
    record_recovery: { key: RECOVERY, sentFor: null },
    record_deletion: { key: DELETION, sentFor: null },
  },
  unanswered: {},
  ...fields,
});

const stateIn = (outcome: RequestOutcome): RequestState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
const formIn = (outcome: RequestOutcome): FormState => {
  const state = stateIn(outcome);
  if (state.view !== "form") throw new Error(`not the form: ${state.view}`);
  return state;
};

const revoked = contractExample("revokeStudioAccountSessions", "revoked");
const recorded = contractExample("recordStudioAccountRequest", "recovery");

beforeEach(() => {
  called.mockReset();
});

describe("what the page's forms send", () => {
  it("names an access and an action only as Studio writes them", () => {
    expect(accessIdOf("acs_ben_1")).toBe("acs_ben_1");
    expect(accessIdOf("../acs")).toBeNull();
    expect(actionOf("record_deletion")).toBe("record_deletion");
    expect(actionOf("move_number")).toBeNull();
  });

  it("takes the state back only as Studio wrote it, with no key for any missing", () => {
    const state = form({ unanswered: { revoke_sessions: REVOKE } });
    expect(requestStateOf(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(requestStateOf(undefined)).toEqual(UNSENT);
    const tampered = requestStateOf({
      ...state,
      commands: { ...state.commands, record_recovery: { key: "nope", sentFor: null } },
      unanswered: { revoke_sessions: "nope", record_deletion: DELETION },
    });
    expect(tampered.commands.revoke_sessions?.key).toBe(REVOKE);
    expect(tampered.commands).not.toHaveProperty("record_recovery");
    expect(tampered.unanswered).toEqual({ record_deletion: DELETION });
  });
});

describe("an action on the account opened", () => {
  it("asks for the reason first, without asking the API", async () => {
    expect(formIn(await act(form(), "revoke_sessions", "acs_ben_1", "  ", "tok", undefined)).missing).toBe(true);
    expect(called).not.toHaveBeenCalled();
  });

  it("sends each action to its route with its body, the reason trimmed and its own key", async () => {
    called.mockResolvedValue(ok(recorded));
    await act(form(), "revoke_sessions", "acs_ben_1", ` ${REASON} `, "tok", "{}");
    await act(form(), "record_recovery", "acs_ben_1", REASON, "tok", "{}");
    await act(form(), "record_deletion", "acs_ben_1", REASON, "tok", "{}");
    expect(called.mock.calls).toEqual([
      [
        "revokeStudioAccountSessions",
        {
          method: "post",
          path: "/v1/studio/account-accesses/acs_ben_1/session-revocations",
          body: { reason: REASON },
          token: "tok",
          idempotencyKey: REVOKE,
          mock: "{}",
        },
      ],
      [
        "recordStudioAccountRequest",
        {
          method: "post",
          path: "/v1/studio/account-accesses/acs_ben_1/account-requests",
          body: { kind: "recovery", reason: REASON },
          token: "tok",
          idempotencyKey: RECOVERY,
          mock: "{}",
        },
      ],
      [
        "recordStudioAccountRequest",
        {
          method: "post",
          path: "/v1/studio/account-accesses/acs_ben_1/account-requests",
          body: { kind: "deletion", reason: REASON },
          token: "tok",
          idempotencyKey: DELETION,
          mock: "{}",
        },
      ],
    ]);
  });

  it("shows what the API did: the sessions ended, who, when and why", async () => {
    called.mockResolvedValue(ok(revoked));
    expect(stateIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined))).toEqual({
      view: "done",
      action: expect.objectContaining({
        kind: "revoke_sessions",
        sessionsEnded: 2,
        activeAfter: 0,
        reason: REASON,
      }) as unknown,
    });
  });

  it("keeps an attempt in doubt until its own key answers, and its key for the same body", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined));
    expect(doubt.problem).toEqual({ kind: "unknown" });
    expect(doubt.unanswered).toEqual({ revoke_sessions: REVOKE });
    // Another action's answer settles nothing about the revocation.
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const other = formIn(await act(doubt, "record_recovery", "acs_ben_1", REASON, "tok", undefined));
    expect(other.unanswered).toEqual({ revoke_sessions: REVOKE });
    called.mockResolvedValueOnce(ok(revoked));
    expect(stateIn(await act(other, "revoke_sessions", "acs_ben_1", REASON, "tok", undefined)).view).toBe("done");
    expect(called.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([REVOKE, RECOVERY, REVOKE]);
  });

  it("changes the key with the reason, and keeps the first in doubt as several", async () => {
    called.mockResolvedValue(unreachable);
    const first = formIn(await act(form(), "record_deletion", "acs_ben_1", REASON, "tok", undefined));
    const edited = formIn(await act(first, "record_deletion", "acs_ben_1", "Autre motif.", "tok", undefined));
    expect(edited.commands.record_deletion?.key).not.toBe(DELETION);
    expect(edited.unanswered).toEqual({ record_deletion: "*" });
  });

  it("keeps an attempt in doubt when the retry is throttled, which says nothing of the first", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const doubt = formIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined));
    const throttled = formIn(await act(doubt, "revoke_sessions", "acs_ben_1", REASON, "tok", undefined));
    expect(throttled.unanswered).toEqual({ revoke_sessions: REVOKE });
    expect(throttled.problem).toEqual({ kind: "refused", reference: "req_rate_limited" });
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = formIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined));
    expect(throttled.unanswered).toEqual({});
    expect(throttled.problem).toEqual({ kind: "refused", reference: "req_rate_limited" });
  });

  it("starts with no key: the first send takes its press's, the same when that press is sent again, and a page shown again never reuses one", async () => {
    expect(UNSENT).toEqual({ view: "form", commands: {}, unanswered: {} });
    const press = { key: "2f7d4c1a-9b3e-4f60-8a57-6c1d0e9b2a34", again: false };
    called.mockResolvedValueOnce(unreachable);
    await act(requestStateOf(UNSENT), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined, press);
    called.mockResolvedValueOnce(ok(revoked));
    const again = { ...press, again: true };
    await act(requestStateOf(UNSENT), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined, again);
    expect(called.mock.calls.map(([, sent]) => sent.idempotencyKey)).toEqual([press.key, press.key]);
    called.mockResolvedValueOnce(ok(revoked));
    expect(stateIn(await act(UNSENT, "revoke_sessions", "acs_ben_1", REASON, "tok", undefined)).view).toBe("done");
    expect(called.mock.calls[2]?.[1].idempotencyKey).toMatch(UUID);
    expect(called.mock.calls[2]?.[1].idempotencyKey).not.toBe(press.key);
  });

  it("gives back the action sent and its reason until it goes through, so its form stays open with its words", async () => {
    const kept = async (answer: ApiResult<never> | null, typed: string) => {
      if (answer !== null) called.mockResolvedValueOnce(answer);
      return formIn(await act(form(), "record_recovery", "acs_ben_1", typed, "tok", undefined)).last;
    };
    // Nothing sent without a reason; a reason too long isn't one, and comes back only a little over its limit.
    expect(await kept(null, "  ")).toEqual({ kind: "record_recovery", reason: "  " });
    expect(called).not.toHaveBeenCalled();
    expect((await kept(null, "a".repeat(5000)))?.reason).toHaveLength(600);
    expect(await kept(unreachable, REASON)).toEqual({ kind: "record_recovery", reason: REASON });
    expect(await kept(refusal(409, "STATE_CONFLICT"), REASON)).toEqual({ kind: "record_recovery", reason: REASON });
    expect(await kept(refusal(422, "INVALID_REQUEST", "reason"), REASON)).toEqual({
      kind: "record_recovery",
      reason: REASON,
    });
    // The next send reads its own form, never what the browser says was typed before.
    expect(requestStateOf({ ...form(), last: { kind: "record_recovery", reason: REASON } }).last).toBeUndefined();
  });

  it("reads an answer it can't read as one that may have gone through", async () => {
    called.mockResolvedValueOnce(ok({ ...revoked, sessions_ended: -1 }));
    const state = formIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined));
    expect(state).toMatchObject({ problem: { kind: "unknown" }, unanswered: { revoke_sessions: REVOKE } });
  });

  it("reads the account again on a conflict or an access not found, and keeps the form", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(await act(form(), "record_recovery", "acs_ben_1", REASON, "tok", undefined)).toMatchObject({
      reread: true,
      state: { view: "form", problem: { kind: "conflict" } },
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(await act(form(), "record_recovery", "acs_ben_1", REASON, "tok", undefined)).toMatchObject({
      reread: true,
      state: { view: "form", problem: { kind: "gone" } },
    });
  });

  it("reads each other refusal", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    expect(formIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined)).missing).toBe(true);
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "kind"));
    expect(formIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined)).problem).toEqual({
      kind: "refused",
      reference: "req_invalid_request",
    });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const mismatch = formIn(await act(form(), "revoke_sessions", "acs_ben_1", REASON, "tok", undefined));
    expect(mismatch.commands.revoke_sessions?.key).not.toBe(REVOKE);
    // The API keeps a key's receipt only for a command it made: one was made under this key.
    expect(mismatch.unanswered).toEqual({ revoke_sessions: REVOKE });
  });
});
