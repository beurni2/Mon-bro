// S05 / Contrôle de prix on Studio's server (app/(studio)/assistance/marche/prix-du-jour/[id]/steps.ts and
// actions.ts), with the API client, the viewer's roles, the cookies and the sign-out replaced: a result goes
// out as chosen, with its note, under one key while its body is the same (T54); each answer the contract
// allows leads to its own ending; a send that got no answer stays in doubt until an answer to its own key
// settles it; the state the browser sends back is checked, for the price the form names; and nothing is
// sent before the result was checked.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkStep } from "../app/(studio)/assistance/marche/prix-du-jour/[id]/actions.ts";
import { review } from "../app/(studio)/assistance/marche/prix-du-jour/[id]/review.ts";
import {
  record,
  stateOf,
  typedOf,
  UNSENT,
  type CheckState,
} from "../app/(studio)/assistance/marche/prix-du-jour/[id]/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import type { Typed } from "./price-checks.ts";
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const CHECK = "chk_wend_riz_25kg";
const OTHER: Typed = { outcome: "different_amount", note: " 14 800 F au comptoir. " };

const recorded: ApiResult<unknown> = { ok: true, status: 201, data: {}, answeredAt: "2026-12-02T15:10:01Z" };
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, param } as never,
});
const answer = (result: ApiResult<unknown>) => called.mockResolvedValueOnce(result);
const keyOf = (index: number) => (called.mock.calls[index]?.[1] as { idempotencyKey?: string }).idempotencyKey;

/** A send's next state and whether the price is read again. */
async function sent(from: CheckState, typed: Typed = OTHER, press?: { key: string; again: boolean }) {
  const outcome = await record(from, CHECK, typed, "tok", undefined, press);
  if (outcome.ended) throw new Error("the session ended");
  return { state: outcome.state, reread: outcome.reread, ending: outcome.state.last?.ending };
}

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

describe("a result", () => {
  it("goes out as chosen, its note trimmed, under a key of its own (T54)", async () => {
    answer(recorded);
    const { ending, reread } = await sent(UNSENT, OTHER, { key: KEY, again: false });
    expect(called).toHaveBeenCalledExactlyOnceWith("recordStudioPriceCheck", {
      method: "post",
      path: `/v1/studio/price-checks/${CHECK}/result`,
      body: { outcome: "different_amount", note: "14 800 F au comptoir." },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    // The page reads what it did from the price itself, never guessing whether it was taken down.
    expect(ending).toEqual({ kind: "done" });
    expect(reread).toBe(true);
  });

  it("asks for what's missing without sending anything, and keeps what was typed", async () => {
    const { state, ending } = await sent(UNSENT, { outcome: null, note: "a".repeat(501) });
    expect(ending).toEqual({ kind: "missing", fields: ["outcome", "note"] });
    expect(state.last?.typed.note).toHaveLength(501);
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps its key for the same words, and takes another for others", async () => {
    answer(refusal(429, "RATE_LIMITED"));
    answer(refusal(429, "RATE_LIMITED"));
    answer(recorded);
    const first = await sent(UNSENT);
    const second = await sent(first.state);
    await sent(second.state, { ...OTHER, outcome: "unavailable" });
    expect(keyOf(0)).toMatch(UUID);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(keyOf(2)).not.toBe(keyOf(0));
  });

  it("stays in doubt after no answer, until an answer to the same key settles it", async () => {
    answer(unreachable);
    const lost = await sent(UNSENT);
    expect(lost.ending).toEqual({ kind: "unknown" });
    expect(lost.reread).toBe(false);
    expect(lost.state.unanswered).toBe(keyOf(0));
    answer(recorded);
    const again = await sent(lost.state);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(again.ending).toEqual({ kind: "done" });
    expect(again.state.unanswered).toBeUndefined();
  });

  it("says a result found made may be the operator's own, when an earlier send had no answer", async () => {
    answer(refusal(409, "STATE_CONFLICT"));
    const plain = await sent(UNSENT);
    expect(plain.ending).toEqual({ kind: "conflict", uncertain: false });
    expect(plain.reread).toBe(true);

    answer(unreachable);
    const lost = await sent(UNSENT);
    answer(refusal(409, "STATE_CONFLICT"));
    const edited = await sent(lost.state, { ...OTHER, outcome: "unavailable" });
    expect(edited.ending).toEqual({ kind: "conflict", uncertain: true });
  });

  it("ends the step when the check is gone or the role is refused, keeping an earlier doubt", async () => {
    answer(refusal(404, "NOT_FOUND"));
    expect((await sent(UNSENT)).ending).toEqual({ kind: "gone" });
    answer(unreachable);
    const lost = await sent(UNSENT);
    answer(refusal(403, "FORBIDDEN"));
    const refused = await sent(lost.state);
    expect(refused.ending).toEqual({ kind: "forbidden", roles: ["support"], reference: "req_forbidden" });
    expect(refused.state.unanswered).toBe(lost.state.unanswered);
  });

  it("keeps the doubt of a send without an answer through a refusal, which settles only the send refused", async () => {
    answer(unreachable);
    const lost = await sent(UNSENT);
    answer(refusal(429, "RATE_LIMITED"));
    const refused = await sent(lost.state);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(refused.ending).toEqual({ kind: "refused", reference: "req_rate_limited" });
    expect(refused.state.unanswered).toBe(lost.state.unanswered);
  });

  it("says any other refusal with its reference, and a note the API refuses beside its field", async () => {
    answer(refusal(422, "INVALID_REQUEST", "note"));
    expect((await sent(UNSENT)).ending).toEqual({ kind: "missing", fields: ["note"] });
    answer(refusal(429, "RATE_LIMITED"));
    expect((await sent(UNSENT)).ending).toEqual({ kind: "refused", reference: "req_rate_limited" });
    // A key conflict isn't expected; a new key is the way out.
    answer(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const { state, ending } = await sent(UNSENT, OTHER, { key: KEY, again: false });
    expect(ending).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
    expect(state.command?.key).not.toBe(KEY);
  });

  it("ends the session the API no longer takes", async () => {
    answer(refusal(401, "UNAUTHENTICATED"));
    expect(await record(UNSENT, CHECK, OTHER, "tok", undefined)).toEqual({ ended: true });
  });

  it("sends nothing under another price's key", async () => {
    answer(recorded);
    await sent({ check: "chk_other", command: { key: KEY, sentFor: null }, unanswered: KEY });
    expect(keyOf(0)).not.toBe(KEY);
  });
});

describe("what the browser sends back", () => {
  const command = { key: KEY, sentFor: null };

  it("is the price, its key and the attempt in doubt; anything else is a new start", () => {
    expect(stateOf({ check: CHECK, command, unanswered: KEY, last: { typed: OTHER } })).toEqual({
      check: CHECK,
      command,
      unanswered: KEY,
    });
    expect(stateOf({ check: CHECK, command, unanswered: "x" })).toEqual({ check: CHECK, command });
    for (const bad of [null, "x", {}, { check: "../x", command }, { check: CHECK, command: { key: "x" } }]) {
      expect(stateOf(bad)).toEqual(UNSENT);
    }
  });

  it("holds one of the three outcomes, and a note cut a little over what the contract takes", () => {
    expect(typedOf({ outcome: "honoured", note: "Vu." })).toEqual({ outcome: "honoured", note: "Vu." });
    expect(typedOf({ outcome: "closed", note: new Blob() })).toEqual({ outcome: null, note: "" });
    expect(typedOf({ outcome: null, note: "a".repeat(900) }).note).toHaveLength(600);
  });
});

describe("the page's action", () => {
  const form = (fields: Readonly<Record<string, string>>): FormData => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ check: CHECK, outcome: "honoured", note: "", ...fields })) {
      data.set(name, value);
    }
    return data;
  };

  it("only shows the result until its own button confirms it", async () => {
    for (const step of [undefined, "review", "send"]) {
      const state = await checkStep(UNSENT, form(step === undefined ? {} : { step }));
      expect(state.last?.ending).toEqual({ kind: "review" });
    }
    expect((await checkStep(UNSENT, form({ step: "edit" }))).last?.ending).toEqual({ kind: "edit" });
    expect((await checkStep(UNSENT, form({ outcome: "" }))).last?.ending).toEqual({
      kind: "missing",
      fields: ["outcome"],
    });
    expect(called).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("gives the page it answers a key, so two quick presses before its scripts run send one result (T54)", async () => {
    const shown = await checkStep(UNSENT, form({ step: "review" }));
    answer(recorded);
    answer(recorded);
    await checkStep(shown, form({ step: "confirm" }));
    await checkStep(shown, form({ step: "confirm" }));
    expect(keyOf(0)).toBe(shown.command?.key);
    expect(keyOf(1)).toBe(keyOf(0));
    // The same page shown again (Back), its result changed: another key, one for both presses, since the
    // first may have been recorded with the other result.
    const again = await checkStep(shown, form({ step: "review", outcome: "unavailable" }));
    answer(recorded);
    answer(recorded);
    await checkStep(again, form({ step: "confirm", outcome: "unavailable" }));
    await checkStep(again, form({ step: "confirm", outcome: "unavailable" }));
    expect(keyOf(2)).not.toBe(keyOf(0));
    expect(keyOf(3)).toBe(keyOf(2));
    // The words alone taken up again, or a result Studio can't send, keep the key they had.
    expect((await checkStep(shown, form({ step: "edit" }))).command).toEqual(shown.command);
    expect((await checkStep(shown, form({ step: "review", outcome: "" }))).command).toEqual(shown.command);
    expect((await checkStep(UNSENT, form({ step: "review", outcome: "" }))).command).toBeUndefined();
  });

  it("keeps the doubt and the key of a send with no answer while the result is the same, never another price's", async () => {
    answer(unreachable);
    const lost = await checkStep(UNSENT, form({ step: "confirm" }));
    const same = await checkStep(lost, form({ step: "review" }));
    expect(same).toMatchObject({ command: lost.command, unanswered: lost.command?.key });
    const other = await checkStep(lost, form({ step: "review", outcome: "unavailable" }));
    expect(other.unanswered).toBe(lost.command?.key);
    expect(other.command?.key).not.toBe(lost.command?.key);
    const elsewhere = await checkStep(lost, form({ check: "chk_autre", step: "review" }));
    expect(elsewhere.unanswered).toBeUndefined();
    expect(elsewhere.command?.key).not.toBe(lost.command?.key);
  });

  it("sends it once confirmed, and reads the price again", async () => {
    answer(recorded);
    const state = await checkStep(UNSENT, form({ step: "confirm", note: "Vu\r\nau comptoir." }));
    expect(state.last?.ending).toEqual({ kind: "done" });
    expect(called.mock.calls[0]?.[1]).toMatchObject({ body: { outcome: "honoured", note: "Vu\nau comptoir." } });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does nothing for a form that names no price", async () => {
    expect(await checkStep(UNSENT, form({ check: "../x", step: "confirm" }))).toEqual(UNSENT);
    expect(called).not.toHaveBeenCalled();
  });

  it("forgets a session the API no longer takes", async () => {
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(checkStep(UNSENT, form({ step: "confirm" }))).rejects.toThrow("redirect");
    expect(endSession).toHaveBeenCalled();
  });

  it("keeps an attempt in doubt while its words are checked again", () => {
    const from: CheckState = { check: CHECK, command: { key: KEY, sentFor: null }, unanswered: KEY };
    expect(review(from, OTHER, "review")).toMatchObject({ unanswered: KEY, last: { ending: { kind: "review" } } });
  });
});
