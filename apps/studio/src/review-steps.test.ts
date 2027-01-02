// S04's decisions on a reported review, message or shop's own details, on Studio's server
// (app/(studio)/assistance/comptes/report-steps.ts), with
// the API client and the viewer's roles replaced: the path, the body and the Idempotency-Key (T54),
// the doubt kept until its own key answers, what each answer the contract allows does to the page's
// state, and the state the browser sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decide,
  stateOf,
  typedOf,
  UNSENT,
  type DecisionOutcome,
  type DecisionState,
  type Result,
} from "../app/(studio)/assistance/signalements/report-steps.ts";
import { review } from "../app/(studio)/assistance/signalements/report-check.ts";
import { call, type ApiResult } from "./api.ts";
import { REASON_MAX } from "./command.ts";
import { contractExample } from "./contract-examples.ts";
import type { Typed } from "./review-reports.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const REPORT = "rpt_rev_awa_b";
const REASON = "L’avis décrit une expérience d’achat sans contenu interdit.";
const KEPT: Typed = { outcome: "kept", reason: REASON };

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
const decided = contractExample("decideStudioReviewReport", "kept");

const run = (from: DecisionState, typed: Typed, report = REPORT): Promise<DecisionOutcome> =>
  decide(from, "review", report, typed, "tok", undefined);
const stateIn = (outcome: DecisionOutcome): DecisionState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
const resultIn = (outcome: DecisionOutcome): Result | undefined => stateIn(outcome).last?.result;
const rereads = (outcome: DecisionOutcome): boolean => !outcome.ended && outcome.reread;
const sentWith = (index = 0) => called.mock.calls[index]?.[1];

beforeEach(() => {
  called.mockReset();
});

describe("the decision", () => {
  it("sends the outcome and the reason on the report's own path, with a new key and no If-Match", async () => {
    called.mockResolvedValueOnce(ok(decided));
    const outcome = await run(UNSENT, { outcome: "kept", reason: `  ${REASON}  ` });
    expect(called).toHaveBeenCalledTimes(1);
    expect(called.mock.calls[0]?.[0]).toBe("decideStudioReviewReport");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/review-reports/rpt_rev_awa_b/decision",
      body: { outcome: "kept", reason: REASON },
      token: "tok",
    });
    expect(sentWith()?.idempotencyKey).toMatch(UUID);
    expect(sentWith()?.ifMatch).toBeUndefined();
    expect(resultIn(outcome)).toEqual({ kind: "done" });
    expect(rereads(outcome)).toBe(true);
    expect(stateIn(outcome)).toMatchObject({
      kind: "review",
      report: REPORT,
      command: { key: sentWith()?.idempotencyKey },
    });
    expect(stateIn(outcome).unanswered).toBeUndefined();
  });

  it("decides a reported message on its own path, and never under a review's key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const review = stateIn(await run(UNSENT, KEPT, "rpt_same"));
    called.mockResolvedValueOnce(ok(contractExample("decideStudioMessageReport", "hidden")));
    const outcome = await decide(review, "message", "rpt_same", KEPT, "tok", undefined);
    expect(called.mock.calls[1]?.[0]).toBe("decideStudioMessageReport");
    expect(sentWith(1)).toMatchObject({
      method: "post",
      path: "/v1/studio/message-reports/rpt_same/decision",
      body: { outcome: "kept", reason: REASON },
    });
    // The review's attempt in doubt belongs to the review's page: the message's send takes its own key.
    expect(sentWith(1)?.idempotencyKey).not.toBe(review.command?.key);
    expect(resultIn(outcome)).toEqual({ kind: "done" });
    expect(stateIn(outcome)).toMatchObject({ kind: "message", report: "rpt_same" });
    expect(stateIn(outcome).unanswered).toBeUndefined();
  });

  it("decides a shop's reported details on their own path, and keeps the kind in the page's state", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await decide(UNSENT, "details", "rpt_same", KEPT, "tok", undefined));
    expect(called.mock.calls[0]?.[0]).toBe("decideStudioDetailsReport");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/details-reports/rpt_same/decision",
      body: { outcome: "kept", reason: REASON },
    });
    // What the browser sends back is still this page's: the same words, the same key.
    called.mockResolvedValueOnce(ok(contractExample("decideStudioDetailsReport", "kept")));
    const again = await decide(stateOf(first), "details", "rpt_same", KEPT, "tok", undefined);
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith()?.idempotencyKey);
    expect(resultIn(again)).toEqual({ kind: "done" });
  });

  it("decides a reported Plan d'achat on what its page read: its version and its reports (ADR-116; T54)", async () => {
    const read = { version: 2, reports: ["bpx_mock_1"] };
    const removal = { ...KEPT, outcome: "hidden" } as const;
    const send = (from: DecisionState, seen = read) =>
      decide(from, "plan", "pa_same", removal, "tok", undefined, undefined, seen);
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await send(UNSENT));
    expect(called.mock.calls[0]?.[0]).toBe("decideStudioBuyingPlan");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/buying-plans/pa_same/decisions",
      ifMatch: 2,
      body: { outcome: "removed", report_ids: ["bpx_mock_1"], reason: REASON },
    });
    // The same words on the same page: the same key, whose answer settles it.
    called.mockResolvedValueOnce(ok(contractExample("decideStudioBuyingPlan", "removed")));
    expect(resultIn(await send(stateOf(first)))).toEqual({ kind: "done" });
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith()?.idempotencyKey);
    // A report came since: refused, read again, and what was decided on it is another command.
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const moved = await send(UNSENT);
    expect(resultIn(moved)).toEqual({ kind: "conflict", uncertain: false });
    expect(rereads(moved)).toBe(true);
    called.mockResolvedValueOnce(ok(contractExample("decideStudioBuyingPlan", "removed")));
    await send(stateOf(stateIn(moved)), { version: 3, reports: ["bpx_mock_1", "bpx_2"] });
    expect(sentWith(3)?.idempotencyKey).not.toBe(sentWith(2)?.idempotencyKey);
    expect(sentWith(3)).toMatchObject({ ifMatch: 3, body: { report_ids: ["bpx_mock_1", "bpx_2"] } });
  });

  it("sends nothing while the choice or the reason is missing, or the reason is too long", async () => {
    const none = await run(UNSENT, { outcome: null, reason: "" });
    expect(resultIn(none)).toEqual({ kind: "missing", fields: ["outcome", "reason"] });
    const long = await run(UNSENT, { outcome: "hidden", reason: "x".repeat(REASON_MAX + 1) });
    expect(resultIn(long)).toEqual({ kind: "missing", fields: ["reason"] });
    // What was typed comes back for the form.
    expect(stateIn(long).last?.typed.reason).toHaveLength(REASON_MAX + 1);
    expect(called).not.toHaveBeenCalled();
    expect(rereads(long)).toBe(false);
  });

  it("keeps an attempt with no answer in doubt, and sends the same words again under the same key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = await run(UNSENT, KEPT);
    const key = sentWith(0)?.idempotencyKey;
    expect(resultIn(first)).toEqual({ kind: "unknown" });
    expect(stateIn(first).unanswered).toBe(key);
    expect(rereads(first)).toBe(false);

    called.mockResolvedValueOnce(ok(decided));
    const again = await run(stateIn(first), KEPT);
    expect(sentWith(1)?.idempotencyKey).toBe(key);
    expect(resultIn(again)).toEqual({ kind: "done" });
    expect(stateIn(again).unanswered).toBeUndefined();
  });

  it("puts a first decision throttled in no doubt, and keeps one through a throttle", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(stateIn(await run(UNSENT, KEPT)).unanswered).toBeUndefined();
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = await run(UNSENT, KEPT);
    const key = sentWith(1)?.idempotencyKey;
    expect(stateIn(await run(stateIn(first), KEPT)).unanswered).toBe(key);
  });

  it("sends edited words under a new key, and says a decision found made may be the operator's own", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = await run(UNSENT, KEPT);
    const key = sentWith(0)?.idempotencyKey;

    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const edited = await run(stateIn(first), { outcome: "hidden", reason: "Coordonnées dans l’avis." });
    expect(sentWith(1)?.idempotencyKey).toMatch(UUID);
    expect(sentWith(1)?.idempotencyKey).not.toBe(key);
    expect(resultIn(edited)).toEqual({ kind: "conflict", uncertain: true });
    expect(rereads(edited)).toBe(true);
    // The words typed stay, for the record.
    expect(stateIn(edited).last?.typed).toEqual({ outcome: "hidden", reason: "Coordonnées dans l’avis." });
  });

  it("says a report decided by someone else is decided, with no doubt of its own", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const outcome = await run(UNSENT, KEPT);
    expect(resultIn(outcome)).toEqual({ kind: "conflict", uncertain: false });
    expect(rereads(outcome)).toBe(true);
  });

  it("answers each other refusal: gone, forbidden, the session's end, a reason refused, a key conflict", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    const gone = await run(UNSENT, KEPT);
    expect(resultIn(gone)).toEqual({ kind: "gone" });
    // Said where the form was: the page's own missing state would take the panel and the focus away.
    expect(rereads(gone)).toBe(false);

    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(resultIn(await run(UNSENT, KEPT))).toEqual({
      kind: "forbidden",
      roles: ["support"],
      reference: "req_forbidden",
    });

    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await run(UNSENT, KEPT)).toEqual({ ended: true });

    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    expect(resultIn(await run(UNSENT, KEPT))).toEqual({ kind: "missing", fields: ["reason"] });

    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "outcome"));
    expect(resultIn(await run(UNSENT, KEPT))).toEqual({ kind: "refused", reference: "req_invalid_request" });

    // A key conflict says a command was made under the key: the doubt stays, and the next send gets
    // a new key.
    called.mockResolvedValueOnce(unreachable);
    const doubt = await run(UNSENT, KEPT);
    const key = stateIn(doubt).command?.key;
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const mismatch = await run(stateIn(doubt), KEPT);
    expect(resultIn(mismatch)).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
    expect(stateIn(mismatch).unanswered).toBe(key);
    expect(stateIn(mismatch).command).toMatchObject({ sentFor: null });
    expect(stateIn(mismatch).command?.key).not.toBe(key);
  });

  it("never sends another report's key: a state from another page starts over", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = await run(UNSENT, KEPT, "rpt_other");
    const key = sentWith(0)?.idempotencyKey;
    called.mockResolvedValueOnce(ok(decided));
    await run(stateIn(first), KEPT);
    expect(sentWith(1)?.idempotencyKey).not.toBe(key);
    expect(sentWith(1)?.path).toBe("/v1/studio/review-reports/rpt_rev_awa_b/decision");
  });
});

describe("what the browser sends back", () => {
  it("keeps the report, its key and the doubt, and nothing else", async () => {
    called.mockResolvedValueOnce(unreachable);
    const state = stateIn(await run(UNSENT, KEPT));
    const back = stateOf(JSON.parse(JSON.stringify(state)));
    expect(back).toEqual({ kind: "review", report: REPORT, command: state.command, unanswered: state.unanswered });
    expect(back.last).toBeUndefined();
  });

  it("starts over from anything malformed", () => {
    const command = { key: "6f1d2c1e-1b2a-4c3d-8e4f-0a1b2c3d4e5f", sentFor: null };
    expect(stateOf(null)).toEqual(UNSENT);
    expect(stateOf({ kind: "review", report: "../x", command })).toEqual(UNSENT);
    expect(stateOf({ kind: "review", report: REPORT, command: { key: "not-a-key", sentFor: null } })).toEqual(UNSENT);
    expect(stateOf({ kind: "intent", report: REPORT, command })).toEqual(UNSENT);
    expect(stateOf({ report: REPORT, command })).toEqual(UNSENT);
    expect(stateOf({ kind: "message", report: REPORT, command, unanswered: "nope" })).toEqual({
      kind: "message",
      report: REPORT,
      command,
    });
  });

  it("takes what the form sent: a known outcome and the reason kept to a little more than the contract takes", () => {
    expect(typedOf({ outcome: "hidden", reason: REASON })).toEqual({ outcome: "hidden", reason: REASON });
    expect(typedOf({ outcome: "deleted", reason: 12 })).toEqual({ outcome: null, reason: "" });
    expect(typedOf({ outcome: null, reason: "x".repeat(2000) }).reason).toHaveLength(REASON_MAX + 100);
  });
});

describe("a decision's check, before it's sent", () => {
  it("shows the words, says what they lack, or gives them back, and sends nothing", () => {
    expect(review(UNSENT, KEPT, "review").last).toEqual({ typed: KEPT, result: { kind: "review" } });
    expect(review(UNSENT, { outcome: null, reason: "" }, "review").last?.result).toEqual({
      kind: "missing",
      fields: ["outcome", "reason"],
    });
    expect(review(UNSENT, { outcome: null, reason: "" }, "edit").last?.result).toEqual({ kind: "edit" });
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps an attempt in doubt, and its key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubtful = stateIn(await run(UNSENT, KEPT));
    expect(review(doubtful, KEPT, "review")).toEqual({
      ...doubtful,
      last: { typed: KEPT, result: { kind: "review" } },
    });
  });
});
