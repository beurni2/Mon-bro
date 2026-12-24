// S02 / Indexation / Échec's retry on Studio's server, with the API client and the viewer's roles
// replaced (app/(studio)/reglages/ia/indexation/[id]/steps.ts; ai §16.2, §17; T54): the reason as its
// body and nothing sent without one, If-Match the version read, one key per job, version and reason,
// the doubt kept until its own key answers, the retry made read back, each refusal the contract
// allows, what was typed kept, and the state the browser sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  fromForm,
  retry,
  stateOf,
  unsent,
  versionOf,
  type RetryOutcome,
  type RetryState,
} from "../app/(studio)/reglages/ia/indexation/[id]/steps.ts";
import { call, type ApiResult } from "./api.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const JOB = "idx_telesahel_43ts_2";
const ok = (data: unknown, status = 201): ApiResult<never> => ({ ok: true, status, data: data as never });
const refusal = (status: number, code: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}` } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const sentWith = (index = 0) => called.mock.calls[index]?.[1];

/** The contract's retried job: pending again, or suspended while inference is stopped. */
const retried = (id = JOB, state = "pending") => ({
  id,
  version: 2,
  entry: { id: "var_telesahel_43ts", kind: "variant", title: "Télésahel 43TS · 43 pouces" },
  catalog_version: 2,
  model: "@cf/google/embeddinggemma-300m",
  state,
  attempts: 3,
  queued_at: "2026-12-02T08:00:00Z",
  ...(state === "failed" ? { failure: "timed_out", finished_at: "2026-12-02T08:41:00Z" } : {}),
});

const START = { view: "form", job: JOB } as const;
type Form = Extract<RetryState, { view: "form" }>;

const REASON = "Relancer après l’indisponibilité du service.";
const send = (from: Form = START, version = 1, reason = REASON): Promise<RetryOutcome> =>
  retry(from, version, { reason }, "tok", undefined);
/** How a send ended, with what was typed. */
const ended = (result: unknown, reason = REASON) => ({ typed: { reason }, result });
const stateIn = (outcome: RetryOutcome): RetryState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
const formIn = (outcome: RetryOutcome): Form => {
  const state = stateIn(outcome);
  if (state.view !== "form") throw new Error(`not the form: ${state.view}`);
  return state;
};

beforeEach(() => {
  called.mockReset();
});

describe("the retry", () => {
  it("retries at the version read, with the reason trimmed as its body, under a new key, and reads the page again", async () => {
    called.mockResolvedValueOnce(ok(retried()));
    const outcome = await send(START, 1, `  ${REASON}\n`);
    const options = sentWith();
    expect(called.mock.calls[0]?.[0]).toBe("retryStudioIndexingJob");
    expect(options?.method).toBe("post");
    expect(options?.path).toBe(`/v1/studio/indexing-jobs/${JOB}/retry`);
    expect(options?.ifMatch).toBe(1);
    expect(options?.idempotencyKey).toMatch(UUID);
    expect(options?.body).toEqual({ reason: REASON });
    expect(outcome).toEqual({ ended: false, state: { view: "done", job: JOB, state: "pending" }, reread: true });
  });

  it("takes the job suspended as the retry made, and says so", async () => {
    called.mockResolvedValueOnce(ok(retried(JOB, "suspended")));
    expect(await send()).toEqual({ ended: false, state: { view: "done", job: JOB, state: "suspended" }, reread: true });
  });

  it("takes a receipt Studio can't read, or in another state, as the retry made, saying neither state", async () => {
    for (const answer of [{ id: JOB }, null, retried(JOB, "running")]) {
      called.mockResolvedValueOnce(ok(answer));
      expect(await send()).toEqual({ ended: false, state: { view: "done", job: JOB }, reread: true });
    }
  });

  it("reads another job's answer, or one still failed, as no answer: nothing done, still in doubt", async () => {
    for (const answer of [retried("idx_other"), retried(JOB, "failed")]) {
      called.mockResolvedValueOnce(ok(answer));
      const state = formIn(await send());
      expect(state.last).toEqual(ended({ kind: "unknown" }));
      expect(state.unanswered).toBe(sentWith(called.mock.calls.length - 1)?.idempotencyKey);
    }
  });

  it("keeps the key for the same job, version and reason, and makes a new one when any changes", async () => {
    called.mockResolvedValue(unreachable);
    const first = formIn(await send());
    const key = sentWith(0)?.idempotencyKey;
    // The same reason as typed again, its spaces apart: the same body, the same key.
    await send(first, 1, ` ${REASON} `);
    expect(sentWith(1)?.idempotencyKey).toBe(key);
    await send(first, 2);
    expect(sentWith(2)?.idempotencyKey).not.toBe(key);
    // Another job's page: the form's key for this job is never sent for it.
    await send({ ...first, job: "idx_other" });
    expect(sentWith(3)?.idempotencyKey).not.toBe(key);
    expect(sentWith(3)?.path).toBe("/v1/studio/indexing-jobs/idx_other/retry");
    // Another reason: another body, under a new key, the first attempt still in doubt.
    const other = formIn(await send(first, 1, "Le service répond de nouveau."));
    expect(sentWith(4)?.idempotencyKey).not.toBe(key);
    expect(sentWith(4)?.body).toEqual({ reason: "Le service répond de nouveau." });
    expect(other.unanswered).toBe("*");
  });

  it("sends nothing without a reason, or with one too long, and keeps what was typed and the doubt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    for (const reason of ["", "   \n ", "a".repeat(501)]) {
      const state = formIn(await send(doubt, 1, reason));
      expect(state.last).toEqual(ended({ kind: "missing" }, reason));
      expect(state.command).toEqual(doubt.command);
      expect(state.unanswered).toBe(doubt.unanswered);
    }
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("marks the reason when the API refuses it, with the refusal's reference, the attempt settled", async () => {
    called.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 422,
      error: { code: "INVALID_REQUEST", message: "refused", request_id: "req_reason", param: "reason" } as never,
    });
    const state = formIn(await send());
    expect(state.last).toEqual(ended({ kind: "refusedReason", reference: "req_reason" }));
    expect(state.unanswered).toBeUndefined();
  });

  it("stays in doubt after no answer until its own key answers, and the retry gets the first receipt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    expect(doubt.last).toEqual(ended({ kind: "unknown" }));
    expect(doubt.unanswered).toBe(sentWith(0)?.idempotencyKey);
    called.mockResolvedValueOnce(ok(retried()));
    expect(stateIn(await send(doubt)).view).toBe("done");
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });

  it("ends the form when the job isn't failed any more, saying it may be the operator's own after a doubt", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const plain = await send();
    expect(stateIn(plain)).toEqual({ view: "decided", job: JOB });
    expect(!plain.ended && plain.reread).toBe(true);
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    // The page read again after a version change: a new key, and the first attempt still in doubt.
    expect(stateIn(await send(doubt, 2))).toEqual({ view: "decided", job: JOB, uncertain: true });
  });

  it("reads the page again when the job changed", async () => {
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const outcome = await send();
    expect(formIn(outcome).last).toEqual(ended({ kind: "changed" }));
    expect(!outcome.ended && outcome.reread).toBe(true);
  });

  it("says the job gone, a refusal with its reference, the refused role, and ends the session on 401", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(formIn(await send()).last).toEqual(ended({ kind: "gone" }));
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
    expect(formIn(await send()).last).toEqual(ended({ kind: "refused", reference: "req_invalid_request" }));
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await send())).toEqual({
      view: "refused",
      job: JOB,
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
    expect(throttled.last).toEqual(ended({ kind: "refused", reference: "req_rate_limited" }));
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const conflict = formIn(await send(throttled));
    expect(conflict.command?.key).not.toBe(key);
    expect(conflict.command?.sentFor).toBeNull();
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = formIn(await send());
    expect(throttled.unanswered).toBeUndefined();
    called.mockResolvedValueOnce(ok(retried()));
    expect(stateIn(await send(throttled)).view).toBe("done");
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });
});

describe("the state the browser sends back", () => {
  it("keeps the key and the doubt for the same job only", () => {
    const sent = {
      view: "form",
      job: JOB,
      command: { key: "3f0c9a7e-2b1d-4c5e-8f6a-1b2c3d4e5f60", sentFor: "a".repeat(43) },
      unanswered: "*",
    };
    expect(stateOf(sent, JOB)).toEqual(sent);
    expect(stateOf(sent, "idx_other")).toEqual({ view: "form", job: "idx_other" });
    expect(stateOf({ ...sent, command: { key: "not a key" } }, JOB)).toEqual(START);
    expect(stateOf({ ...sent, view: "done" }, JOB)).toEqual(START);
    expect(stateOf(null, JOB)).toEqual(START);
    expect(unsent(JOB)).toEqual(START);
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
