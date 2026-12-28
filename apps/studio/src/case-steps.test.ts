// S04 / Dossier's actions on Studio's server (app/(studio)/assistance/dossiers/[id]/steps.ts), with the
// API client and the viewer's roles replaced: each action's path, body, Idempotency-Key and If-Match
// (T54), the doubt kept until its own key answers and checked against the case before a send under
// a new version, what each answer the contract allows does to the page's state, and the state the
// browser sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  act,
  actionOf,
  caseIdOf,
  caseStateOf,
  instantOf,
  NOTHING_TYPED,
  typedOf,
  UNSENT,
  versionOf,
  type CaseActionState,
  type CaseOutcome,
  type Result,
} from "../app/(studio)/assistance/dossiers/[id]/steps.ts";
import { review } from "../app/(studio)/assistance/dossiers/[id]/check.ts";
import { call, type ApiResult } from "./api.ts";
import type { Typed } from "./cases.ts";
import { contractExample } from "./contract-examples.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const CASE = "cas_debby_a";
const READ = "2026-12-03T11:20:00Z";
const NOTE = "Boutique appelée : le modèle offert n’est plus en rayon.";

type Case = Readonly<Record<string, unknown>>;
const without = (value: unknown, ...names: readonly string[]): Case =>
  Object.fromEntries(Object.entries(value as Case).filter(([name]) => !names.includes(name)));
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

const inReview = contractExample("getStudioSupportCase", "in_review");
const noted = contractExample("updateStudioSupportCase", "noted");
const resolvedCase = contractExample("resolveStudioSupportCase", "resolved");
const askedCase = contractExample("writeToStudioCaseShop", "asked");
const promisedCase = contractExample("promiseStudioCaseNews", "promised");
/** A purchase its shop can't supply (FQ140), made of the contract's example until it has that kind. */
const unsuppliedCase: Case = {
  ...without(askedCase, "shop", "statement", "can_decide", "can_ask_shop"),
  kind: "purchase_not_supplied",
  state: "in_review",
  opened_by: "studio",
  money: without((askedCase as Case)["money"], "problem"),
  not_supplied: { reason: "Le dernier est cassé.", said_at: "2026-12-07T08:00:00Z" },
};

const typed = (fields: Partial<Typed>): Typed => ({ ...NOTHING_TYPED, ...fields });
const run = (
  from: CaseActionState,
  action: Parameters<typeof act>[1],
  fields: Partial<Typed>,
  version = 5,
  readAt = READ,
): Promise<CaseOutcome> => act(from, action, CASE, version, readAt, typed(fields), "tok", undefined);

const stateIn = (outcome: CaseOutcome): CaseActionState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
const resultIn = (outcome: CaseOutcome): Result | undefined => stateIn(outcome).last?.result;
const sentWith = (index = 0) => called.mock.calls[index]?.[1];

beforeEach(() => {
  called.mockReset();
});

describe("a step on the case", () => {
  it("takes it: its own path, no body but the action, a new key and the version read as If-Match", async () => {
    called.mockResolvedValueOnce(ok(inReview));
    const outcome = await run(UNSENT, "take", {});
    expect(called).toHaveBeenCalledTimes(1);
    expect(called.mock.calls[0]?.[0]).toBe("updateStudioSupportCase");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/support-cases/cas_debby_a/actions",
      body: { action: "take" },
      ifMatch: 5,
      token: "tok",
    });
    expect(sentWith()?.idempotencyKey).toMatch(UUID);
    expect(outcome).toMatchObject({ ended: false, reread: true });
    expect(resultIn(outcome)).toEqual({ kind: "done", version: 5 });
  });

  it("adds a note with its text trimmed, and refuses an empty one before anything is sent", async () => {
    const missing = await run(UNSENT, "note", { text: "   " });
    expect(called).not.toHaveBeenCalled();
    expect(resultIn(missing)).toEqual({ kind: "missing", fields: ["text"] });
    expect(stateIn(missing).last?.typed.text).toBe("   ");
    called.mockResolvedValueOnce(ok(noted));
    await run(UNSENT, "note", { text: `  ${NOTE}  ` });
    expect(sentWith()?.body).toEqual({ action: "note", text: NOTE });
  });

  it("resolves through the resolution's path with the outcome, what the buyer reads and the reason", async () => {
    called.mockResolvedValueOnce(ok(resolvedCase));
    const outcome = await run(UNSENT, "resolve", {
      outcome: "reservation_cancelled",
      message: "Ta réservation est annulée.",
      reason: "Photo et déclaration concordantes.",
    });
    expect(called.mock.calls[0]?.[0]).toBe("resolveStudioSupportCase");
    expect(sentWith()).toMatchObject({
      path: "/v1/studio/support-cases/cas_debby_a/resolution",
      body: {
        action: "resolve",
        outcome: "reservation_cancelled",
        message: "Ta réservation est annulée.",
        reason: "Photo et déclaration concordantes.",
      },
      ifMatch: 5,
    });
    expect(resultIn(outcome)).toEqual({ kind: "done", version: 6 });
  });

  it("closes a purchase its shop can't supply with the reason alone: nobody is written to (FQ140)", async () => {
    // The case Studio asks back is the contract's: the answer that it's made is what's tested here.
    called.mockResolvedValueOnce(ok(resolvedCase));
    const reason = "Vu avec la boutique.";
    const outcome = await run(UNSENT, "resolve", { outcome: "closed", message: null, reason });
    expect(sentWith()).toMatchObject({ path: "/v1/studio/support-cases/cas_debby_a/resolution" });
    expect(sentWith()?.body).toEqual({ action: "resolve", outcome: "closed", reason });
    expect(resultIn(outcome)).toEqual({ kind: "done", version: 6 });
    // Any other form asks for the words: empty, they're missing.
    const lacks = await run(UNSENT, "resolve", { outcome: "closed", message: "", reason });
    expect(resultIn(lacks)).toEqual({ kind: "missing", fields: ["message"] });
    expect(called).toHaveBeenCalledOnce();
    // The API naming words that the form doesn't ask for: a refusal is said, never a field that isn't there.
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "message"));
    const refused = await run(UNSENT, "resolve", { outcome: "closed", message: null, reason });
    expect(resultIn(refused)).toEqual({ kind: "refused", reference: "req_invalid_request" });
  });

  it("finds a silent closing whose answer was lost in the case itself, and never makes it twice (T54)", async () => {
    const fields = { outcome: "closed", message: null, reason: "Vu avec la boutique." } as const;
    called.mockResolvedValueOnce(unreachable);
    const lost = stateIn(await run(UNSENT, "resolve", fields));
    called.mockResolvedValueOnce(unreachable);
    const again = stateIn(await run(lost, "resolve", fields));
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
    // Read again since: the case says it's closed, for that reason, by nobody's words.
    const closed = {
      ...unsuppliedCase,
      state: "resolved",
      version: 6,
      resolution: {
        outcome: "closed",
        reason: "Vu avec la boutique.",
        by: { user_id: "usr_founder" },
        decided_at: "2026-12-07T09:10:00Z",
      },
    };
    called.mockResolvedValueOnce(ok(closed));
    const found = await run(again, "resolve", fields, 6);
    expect(called.mock.calls.map(([operation]) => operation)).toEqual([
      "resolveStudioSupportCase",
      "resolveStudioSupportCase",
      "getStudioSupportCase",
    ]);
    expect(resultIn(found)).toMatchObject({ kind: "done" });
  });

  it("writes to a case's shop, a question or a message, by its own operation (S07)", async () => {
    called.mockResolvedValueOnce(ok(askedCase));
    const outcome = await run(UNSENT, "shop", { text: "  Avez-vous le bon ?  ", question: true });
    expect(called.mock.calls[0]?.[0]).toBe("writeToStudioCaseShop");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/support-cases/cas_debby_a/shop-messages",
      body: { text: "Avez-vous le bon ?", question: true },
      ifMatch: 5,
    });
    expect(sentWith()?.idempotencyKey).toMatch(UUID);
    expect(outcome).toMatchObject({ reread: true });
    expect(resultIn(outcome)).toEqual({ kind: "done", version: 3 });
    called.mockResolvedValueOnce(ok(askedCase));
    await run(UNSENT, "shop", { text: "Merci.", question: false });
    expect(sentWith(1)?.body).toEqual({ text: "Merci.", question: false });
  });

  it("gives the buyer a date counted from the page's read, and says when it has passed", async () => {
    expect(resultIn(await run(UNSENT, "news", {}))).toEqual({ kind: "missing", fields: ["look"] });
    expect(called).not.toHaveBeenCalled();
    called.mockResolvedValueOnce(ok(promisedCase));
    const outcome = await run(UNSENT, "news", { look: "tomorrow" });
    expect(called.mock.calls[0]?.[0]).toBe("promiseStudioCaseNews");
    expect(sentWith()).toMatchObject({
      path: "/v1/studio/support-cases/cas_debby_a/next-news",
      body: { next_news_at: "2026-12-04T09:00:00.000Z" },
      ifMatch: 5,
    });
    expect(resultIn(outcome)).toEqual({ kind: "done", version: 4 });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "next_news_at"));
    const past = await run(UNSENT, "news", { look: "hours" });
    expect(resultIn(past)).toEqual({ kind: "past" });
    expect(past).toMatchObject({ reread: true });
  });

  it("asks the shop once: a lost question the case shows is said done, never sent again", async () => {
    const question = { text: "Avez-vous vérifié l’article avec le client avant la remise ?", question: true };
    called.mockResolvedValueOnce(unreachable);
    const lost = stateIn(await run(UNSENT, "shop", question, 2, "2026-12-07T08:50:00Z"));
    expect(lost.unanswered.shop).toBeDefined();
    // The page read the case again: another version. The case is read before anything is sent.
    called.mockResolvedValueOnce(ok(askedCase));
    const again = await run(lost, "shop", question, 3, "2026-12-07T09:01:00Z");
    expect(called.mock.calls.map(([operation]) => operation)).toEqual([
      "writeToStudioCaseShop",
      "getStudioSupportCase",
    ]);
    expect(resultIn(again)).toEqual({ kind: "done", version: 3 });
    expect(stateIn(again).unanswered).toEqual({});
  });

  it("answers an appeal with no outcome, and asks what a decision lacks", async () => {
    called.mockResolvedValueOnce(ok(resolvedCase));
    await run(UNSENT, "answer_appeal", { outcome: "closed", message: "Maintenue.", reason: "Revu." });
    expect(sentWith()?.body).toEqual({ action: "answer_appeal", message: "Maintenue.", reason: "Revu." });
    const missing = await run(UNSENT, "resolve", { message: "Réponse." });
    expect(resultIn(missing)).toEqual({ kind: "missing", fields: ["outcome", "reason"] });
    expect(called).toHaveBeenCalledTimes(1);
  });
});

describe("the key (T54)", () => {
  it("is kept while the body and the version are the same, and new when either changes", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: NOTE }));
    const key = sentWith(0)?.idempotencyKey;
    await run(first, "note", { text: NOTE });
    expect(sentWith(1)?.idempotencyKey).toBe(key);
    await run(first, "note", { text: "Autre note." });
    expect(sentWith(2)?.idempotencyKey).not.toBe(key);
    called.mockReset();
    called.mockResolvedValue(unreachable);
    // Another version with a note in doubt reads the case first (below); with none, a new key.
    const answered: CaseActionState = { ...first, unanswered: {}, doubts: {} };
    await run(answered, "note", { text: NOTE }, 6);
    expect(sentWith(0)?.idempotencyKey).not.toBe(key);
  });

  it("is made anew after a key conflict, keeping the doubt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: NOTE }));
    const key = first.commands.note?.key;
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const after = stateIn(await run(first, "note", { text: NOTE }));
    expect(after.commands.note?.key).not.toBe(key);
    expect(after.unanswered.note).toBe(key);
    expect(after.last?.result.kind).toBe("refused");
  });
});

describe("an attempt with no answer", () => {
  it("stays in doubt until its own key answers", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = await run(UNSENT, "note", { text: NOTE });
    const state = stateIn(first);
    expect(resultIn(first)).toEqual({ kind: "unknown" });
    expect(first).toMatchObject({ reread: false });
    expect(state.unanswered.note).toBe(state.commands.note?.key);
    expect(state.doubts.note).toEqual([{ typed: typed({ text: NOTE }), version: 5, since: READ }]);
    called.mockResolvedValueOnce(ok(noted));
    const settled = stateIn(await run(state, "note", { text: NOTE }));
    expect(settled.unanswered.note).toBeUndefined();
    expect(settled.doubts.note).toBeUndefined();
  });

  it("keeps the doubt through a throttle, and settles it on a version conflict to its own key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: NOTE }));
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await run(first, "note", { text: NOTE }));
    expect(throttled.unanswered.note).toBe(first.commands.note?.key);
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const conflict = await run(throttled, "note", { text: NOTE });
    expect(stateIn(conflict).unanswered.note).toBeUndefined();
    expect(resultIn(conflict)).toEqual({ kind: "changed" });
    expect(conflict).toMatchObject({ reread: true });
  });

  it("keeps the words of a note sent again after a cut and throttled, so the case is read before a later one", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const press = { key: "2f7d4c1a-9b3e-4f60-8a57-6c1d0e9b2a34", again: true };
    const throttled = stateIn(await act(UNSENT, "note", CASE, 5, READ, typed({ text: NOTE }), "tok", undefined, press));
    expect(throttled.unanswered.note).toBe(press.key);
    expect(throttled.doubts.note).toEqual([{ typed: typed({ text: NOTE }), version: 5, since: READ }]);
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await run(UNSENT, "note", { text: NOTE }));
    expect(throttled.unanswered.note).toBeUndefined();
    expect(throttled.doubts.note).toBeUndefined();
  });

  it("sent again at a new version, reads the case first: one that shows it is done, nothing sent", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: NOTE }));
    // The note was made: the case, at version 6 since, shows it.
    called.mockResolvedValueOnce(ok({ ...inReview, version: 6 }));
    const again = await run(first, "note", { text: NOTE }, 6, "2026-12-03T11:40:00Z");
    expect(called).toHaveBeenCalledTimes(2);
    expect(called.mock.calls[1]?.[0]).toBe("getStudioSupportCase");
    expect(sentWith(1)).toMatchObject({ method: "get", path: "/v1/studio/support-cases/cas_debby_a" });
    expect(resultIn(again)).toEqual({ kind: "done", version: 6 });
    expect(again).toMatchObject({ reread: true });
    expect(stateIn(again).doubts.note).toBeUndefined();
  });

  it("sent again at a new version, a case that doesn't show it gets the step under a new key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: "Autre note." }));
    called.mockResolvedValueOnce(ok({ ...inReview, version: 6 }));
    called.mockResolvedValueOnce(ok({ ...noted, version: 7 }));
    const again = await run(first, "note", { text: "Autre note." }, 6, "2026-12-03T11:40:00Z");
    expect(called).toHaveBeenCalledTimes(3);
    expect(called.mock.calls[2]?.[0]).toBe("updateStudioSupportCase");
    expect(sentWith(2)?.ifMatch).toBe(6);
    expect(sentWith(2)?.idempotencyKey).not.toBe(first.commands.note?.key);
    expect(stateIn(again).unanswered.note).toBeUndefined();
    expect(resultIn(again)).toEqual({ kind: "done", version: 7 });
  });

  it("sent with other words at a new version, sends them, even when the case shows the attempt in doubt", async () => {
    // The first note got no answer but was made (the contract's case shows it at 11:30).
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: NOTE }, 5, "2026-12-03T11:20:00Z"));
    called.mockResolvedValueOnce(ok({ ...noted, version: 7 }));
    const other = await run(first, "note", { text: "Une tout autre note." }, 6, "2026-12-03T11:40:00Z");
    // No read first: a different note is another step, sent under its own key.
    expect(called).toHaveBeenCalledTimes(2);
    expect(called.mock.calls[1]?.[0]).toBe("updateStudioSupportCase");
    expect(sentWith(1)).toMatchObject({ body: { action: "note", text: "Une tout autre note." }, ifMatch: 6 });
    expect(sentWith(1)?.idempotencyKey).not.toBe(first.commands.note?.key);
    expect(resultIn(other)).toEqual({ kind: "done", version: 7 });
    expect(stateIn(other).doubts.note).toBeUndefined();
  });

  it("reading the case first, says a case gone or refused as such, never as no answer", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: NOTE }));
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(resultIn(await run(first, "note", { text: NOTE }, 6))).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(resultIn(await run(first, "note", { text: NOTE }, 6))).toEqual({
      kind: "forbidden",
      roles: ["support"],
      reference: "req_forbidden",
    });
    expect(called).toHaveBeenCalledTimes(3);
    expect(called.mock.calls.slice(1).map((c) => c[0])).toEqual(["getStudioSupportCase", "getStudioSupportCase"]);
  });

  it("can't read the case first: says it may have been done, and sends nothing", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await run(UNSENT, "note", { text: NOTE }));
    called.mockResolvedValueOnce(unreachable);
    const again = await run(first, "note", { text: NOTE }, 6);
    expect(called).toHaveBeenCalledTimes(2);
    expect(resultIn(again)).toEqual({ kind: "unknown" });
    expect(stateIn(again).unanswered.note).toBe(first.commands.note?.key);
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await run(first, "note", { text: NOTE }, 6)).toEqual({ ended: true });
  });
});

describe("the API's refusals", () => {
  it.each([
    [409, "STATE_CONFLICT", undefined, { kind: "state" }, true],
    [422, "INVALID_REQUEST", "outcome", { kind: "outcome" }, true],
    [422, "INVALID_REQUEST", "message", { kind: "missing", fields: ["message"] }, false],
    [422, "INVALID_REQUEST", "case_id", { kind: "refused", reference: "req_invalid_request" }, false],
    [404, "NOT_FOUND", undefined, { kind: "gone" }, false],
    [403, "FORBIDDEN", undefined, { kind: "forbidden", roles: ["support"], reference: "req_forbidden" }, false],
  ] as const)("%s %s %s", async (status, code, param, result, reread) => {
    called.mockResolvedValueOnce(refusal(status, code, param));
    const outcome = await run(UNSENT, "resolve", { outcome: "hold_lifted", message: "Réponse.", reason: "Motif." });
    expect(resultIn(outcome)).toEqual(result);
    expect(outcome).toMatchObject({ reread });
    expect(stateIn(outcome).last?.typed).toEqual(
      typed({ outcome: "hold_lifted", message: "Réponse.", reason: "Motif." }),
    );
  });

  it("ends the session on 401", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await run(UNSENT, "take", {})).toEqual({ ended: true });
  });

  it("reads an answer it can't read as no answer, in doubt", async () => {
    called.mockResolvedValueOnce(ok({ ...inReview, version: "5" }));
    const outcome = await run(UNSENT, "take", {});
    expect(resultIn(outcome)).toEqual({ kind: "unknown" });
    expect(stateIn(outcome).unanswered.take).toMatch(UUID);
  });
});

describe("what the browser sends back", () => {
  it("keeps each well-formed key, doubt and attempt, and drops the rest", async () => {
    called.mockResolvedValueOnce(unreachable);
    const state = stateIn(await run(UNSENT, "note", { text: NOTE }));
    const back = caseStateOf(JSON.parse(JSON.stringify(state)));
    expect(back).toEqual({ commands: state.commands, unanswered: state.unanswered, doubts: state.doubts });
    expect(caseStateOf(null)).toEqual(UNSENT);
    expect(
      caseStateOf({
        commands: { note: { key: "nope", sentFor: null }, take: "x", other: { key: state.commands.note?.key } },
        unanswered: { note: "nope", message: "*" },
        doubts: { note: [{ typed: {}, version: 0, since: READ }], message: "x" },
        last: { action: "note", result: { kind: "done", version: 9 } },
      }),
    ).toEqual({ commands: {}, unanswered: { message: "*" }, doubts: {} });
  });

  it("reads a case's id, version, time, action and typed fields as the contract takes them", () => {
    expect(caseIdOf("cas_debby_a")).toBe("cas_debby_a");
    expect(caseIdOf("../x")).toBeNull();
    expect(versionOf("5")).toBe(5);
    expect(versionOf("0")).toBeNull();
    expect(versionOf("5.5")).toBeNull();
    expect(instantOf(READ)).toBe(READ);
    expect(instantOf("hier")).toBeNull();
    expect(actionOf("answer_appeal")).toBe("answer_appeal");
    expect(actionOf("delete")).toBeNull();
    expect(
      typedOf({ text: "x".repeat(2000), message: 3, reason: "r", outcome: "refund", question: "yes", look: "soon" }),
    ).toEqual({
      text: "x".repeat(1100),
      message: null,
      reason: "r",
      outcome: null,
      question: true,
      look: null,
    });
  });
});

describe("a decision's check, before it's sent", () => {
  const decision = typed({
    outcome: "hold_lifted",
    message: "La remise peut reprendre.",
    reason: "Bon modèle en rayon.",
  });
  const doubtful: CaseActionState = {
    commands: { resolve: { key: "k", sentFor: "d" } },
    unanswered: { resolve: "k" },
    doubts: { resolve: [{ typed: decision, version: 5, since: READ }] },
  };

  it("shows the words, says what they lack, or gives them back, and sends nothing", () => {
    expect(review(UNSENT, "resolve", decision, "review", READ).last).toEqual({
      action: "resolve",
      typed: decision,
      result: { kind: "review" },
    });
    expect(review(UNSENT, "resolve", typed({ message: " " }), "review", READ).last?.result).toEqual({
      kind: "missing",
      fields: ["outcome", "message", "reason"],
    });
    expect(review(UNSENT, "answer_appeal", typed({ message: "Maintenue." }), "review", READ).last?.result).toEqual({
      kind: "missing",
      fields: ["reason"],
    });
    // Its words again, whatever they lack.
    expect(review(UNSENT, "resolve", NOTHING_TYPED, "edit", READ).last?.result).toEqual({ kind: "edit" });
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps an attempt in doubt, and its key", () => {
    expect(review(doubtful, "resolve", decision, "review", READ)).toMatchObject(doubtful);
    expect(review(doubtful, "resolve", decision, "edit", READ)).toMatchObject(doubtful);
  });
});
