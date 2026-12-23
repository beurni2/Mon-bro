// S02 / Vocabulaire / Terme's retirement on Studio's server, with the API client and the viewer's roles
// replaced (app/(studio)/catalogue/vocabulaire/[id]/steps.ts; ai §16.2, §17; T54): If-Match the version
// read, one key per term, version and reason, the doubt kept until its own key answers, the
// retirement made read back, each refusal the contract allows, and the state the browser sends back,
// checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  fromForm,
  retire,
  stateOf,
  unsent,
  versionOf,
  type RetireOutcome,
  type RetireState,
} from "../app/(studio)/catalogue/vocabulaire/[id]/steps.ts";
import { call, type ApiResult } from "./api.ts";
import type { RetireTyped } from "./vocabulary.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const TERM = "voc_ventilo";
const ok = (data: unknown, status = 201): ApiResult<never> => ({ ok: true, status, data: data as never });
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
const sentWith = (index = 0) => called.mock.calls[index]?.[1];

// As call() keeps it: the operator by name only (src/operators.ts).
const retired = (id = TERM, status = "retired") => ({
  kind: "category",
  id,
  version: 2,
  phrase: "ventilo",
  status,
  saved_at: "2026-12-02T08:40:00Z",
  saved_by: { display_name: "Ben" },
  category: { id: "cat_ventilateurs", name: "Ventilateurs", parent_id: "cat_electromenager" },
});

const TYPED: RetireTyped = { reason: "Retirer ce synonyme pour vérification." };
const START = { view: "form", term: TERM } as const;
type Form = Extract<RetireState, { view: "form" }>;

const send = (from: Form = START, typed: RetireTyped = TYPED, version = 1): Promise<RetireOutcome> =>
  retire(from, version, typed, "tok", undefined);
const stateIn = (outcome: RetireOutcome): RetireState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
const formIn = (outcome: RetireOutcome): Form => {
  const state = stateIn(outcome);
  if (state.view !== "form") throw new Error(`not the form: ${state.view}`);
  return state;
};

beforeEach(() => {
  called.mockReset();
});

describe("the retirement", () => {
  it("sends nothing without a reason, or with one longer than the contract's 500 characters", async () => {
    expect(formIn(await send(START, { reason: "  " })).last?.result).toEqual({ kind: "missing" });
    expect(formIn(await send(START, { reason: "x".repeat(501) })).last?.result).toEqual({ kind: "missing" });
    expect(called).not.toHaveBeenCalled();
  });

  it("retires at the version read under a new key, the reason trimmed, and reads the page again", async () => {
    called.mockResolvedValueOnce(ok(retired()));
    const outcome = await send(START, { reason: `  ${TYPED.reason}\n` });
    const options = sentWith();
    expect(called.mock.calls[0]?.[0]).toBe("retireStudioVocabularyTerm");
    expect(options?.method).toBe("post");
    expect(options?.path).toBe(`/v1/studio/ai/vocabulary/${TERM}/retirement`);
    expect(options?.ifMatch).toBe(1);
    expect(options?.idempotencyKey).toMatch(UUID);
    expect(options?.body).toEqual({ reason: TYPED.reason });
    const state = stateIn(outcome);
    expect(state.view === "done" && state.term).toBe(TERM);
    expect(state.view === "done" && state.recorded).toMatch(/^Ben · 2\sdécembre\sà\s08:40$/u);
    expect(!outcome.ended && outcome.reread).toBe(true);
  });

  it("names an operator with no name in the API's words", async () => {
    called.mockResolvedValueOnce(ok({ ...retired(), saved_by: {} }));
    const state = stateIn(await send());
    expect(state.view === "done" && state.recorded).toMatch(/^Opérateur · 2\sdécembre\sà\s08:40$/u);
  });

  it("reads another term's answer, or one not retired, as no answer: nothing done, still in doubt", async () => {
    for (const answer of [retired("voc_other"), retired(TERM, "active")]) {
      called.mockResolvedValueOnce(ok(answer));
      const state = formIn(await send());
      expect(state.last?.result).toEqual({ kind: "unknown" });
      expect(state.unanswered).toBe(sentWith(called.mock.calls.length - 1)?.idempotencyKey);
    }
  });

  it("takes a receipt Studio can't read as the retirement made, without who and when, and reads the page again", async () => {
    for (const answer of [{ id: TERM }, null, "retired"]) {
      called.mockResolvedValueOnce(ok(answer));
      const outcome = await send();
      expect(outcome).toEqual({ ended: false, state: { view: "done", term: TERM, recorded: null }, reread: true });
    }
  });

  it("keeps the key for the same term, version and reason, and makes a new one when any changes", async () => {
    called.mockResolvedValue(unreachable);
    const first = formIn(await send());
    const key = sentWith(0)?.idempotencyKey;
    await send(first);
    expect(sentWith(1)?.idempotencyKey).toBe(key);
    await send(first, { reason: "Autre motif." });
    expect(sentWith(2)?.idempotencyKey).not.toBe(key);
    await send(first, TYPED, 2);
    expect(sentWith(3)?.idempotencyKey).not.toBe(key);
    // Another term's page: the form's key for this term is never sent for it.
    await send({ ...first, term: "voc_other" });
    expect(sentWith(4)?.idempotencyKey).not.toBe(key);
    expect(sentWith(4)?.path).toBe("/v1/studio/ai/vocabulary/voc_other/retirement");
  });

  it("stays in doubt after no answer until its own key answers, and the retry gets the first receipt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    expect(doubt.last).toEqual({ typed: TYPED, result: { kind: "unknown" } });
    expect(doubt.unanswered).toBe(sentWith(0)?.idempotencyKey);
    called.mockResolvedValueOnce(ok(retired()));
    expect(stateIn(await send(doubt)).view).toBe("done");
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });

  it("says another reason refused after an attempt in doubt, which stays in doubt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    const refused = formIn(await send(doubt, { reason: "Autre motif." }));
    expect(refused.last?.result).toEqual({ kind: "refusedReason", reference: "req_invalid_request" });
    expect(refused.unanswered).toBe(sentWith(0)?.idempotencyKey);
    expect(sentWith(1)?.idempotencyKey).not.toBe(sentWith(0)?.idempotencyKey);
  });

  it("ends the form when the term is retired already, saying it may be the operator's own after a doubt", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const plain = await send();
    expect(stateIn(plain)).toEqual({ view: "decided", term: TERM });
    expect(!plain.ended && plain.reread).toBe(true);
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await send(doubt, { reason: "Autre motif." }))).toEqual({
      view: "decided",
      term: TERM,
      uncertain: true,
    });
  });

  it("reads the page again when the term changed, with what was typed kept", async () => {
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const outcome = await send();
    expect(formIn(outcome).last).toEqual({ typed: TYPED, result: { kind: "changed" } });
    expect(!outcome.ended && outcome.reread).toBe(true);
  });

  it("says a refused reason at its field with the refusal's reference, the term gone, the refused role, and ends the session on 401", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    const refused = formIn(await send());
    expect(refused.last?.result).toEqual({ kind: "refusedReason", reference: "req_invalid_request" });
    expect(refused.unanswered).toBeUndefined();
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "other"));
    expect(formIn(await send()).last?.result).toEqual({ kind: "refused", reference: "req_invalid_request" });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(formIn(await send()).last?.result).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await send())).toEqual({
      view: "refused",
      term: TERM,
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await send()).toEqual({ ended: true });
  });

  it("keeps the doubt through a throttle, and takes a new key after a key conflict", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    const key = sentWith(0)?.idempotencyKey;
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = formIn(await send(doubt));
    expect(throttled.unanswered).toBe(key);
    expect(throttled.last?.result).toEqual({ kind: "refused", reference: "req_rate_limited" });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const conflict = formIn(await send(throttled));
    expect(conflict.command?.key).not.toBe(key);
    expect(conflict.command?.sentFor).toBeNull();
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = formIn(await send());
    expect(throttled.unanswered).toBeUndefined();
    called.mockResolvedValueOnce(ok(retired()));
    expect(stateIn(await send(throttled)).view).toBe("done");
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });
});

describe("the state the browser sends back", () => {
  it("keeps the key and the doubt for the same term only", () => {
    const sent = {
      view: "form",
      term: TERM,
      command: { key: "3f0c9a7e-2b1d-4c5e-8f6a-1b2c3d4e5f60", sentFor: "a".repeat(43) },
      unanswered: "*",
    };
    expect(stateOf(sent, TERM)).toEqual(sent);
    expect(stateOf(sent, "voc_other")).toEqual({ view: "form", term: "voc_other" });
    expect(stateOf({ ...sent, command: { key: "not a key" } }, TERM)).toEqual(START);
    expect(stateOf({ ...sent, view: "done" }, TERM)).toEqual(START);
    expect(stateOf(null, TERM)).toEqual(START);
    expect(unsent(TERM)).toEqual(START);
  });

  it("sends nothing from a step without a form", () => {
    expect(fromForm(START)).toBe(true);
    expect(fromForm(undefined)).toBe(true);
    expect(fromForm({ view: "done" })).toBe(false);
    expect(fromForm({ view: "decided" })).toBe(false);
    expect(fromForm({ view: "refused" })).toBe(false);
  });

  it("takes a version only as the page writes one", () => {
    expect(versionOf("1")).toBe(1);
    expect(versionOf("0")).toBeNull();
    expect(versionOf("1.5")).toBeNull();
    expect(versionOf("1e3")).toBeNull();
    expect(versionOf(2)).toBeNull();
  });
});
