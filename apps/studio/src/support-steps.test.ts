// S04 / Recherche masquée and Motif d'accès on Studio's server (app/(studio)/assistance/comptes/steps.ts), with
// the API client and the viewer's roles replaced: the search's body and what comes back to the page
// (never what was typed, T13), the access's and a new case's bodies and Idempotency-Keys (T54), what
// each answer the contract allows does to the page's state, and the state the browser sends back,
// checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  back,
  choose,
  open,
  search,
  START,
  stateOf,
  type Outcome,
  type ReasonState,
  type SearchState,
  type Sent,
  type SupportState,
} from "../app/(studio)/assistance/comptes/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { casesOf } from "./support.ts";
import { contractExample } from "./contract-examples.ts";
import { viewerRoles } from "./viewer.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const CASE_KEY = "1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d";

const ok = (data: unknown, status = 200): ApiResult<never> => ({ ok: true, status, data: data as never });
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

const stateIn = (outcome: Outcome): SupportState => {
  if (outcome.ended) throw new Error("the session ended");
  if ("opened" in outcome) throw new Error(`opened ${outcome.opened}`);
  return outcome.state;
};
const reasonIn = (outcome: Outcome): ReasonState => {
  const state = stateIn(outcome);
  if (state.view !== "reason") throw new Error(`not the reason's form: ${state.view}`);
  return state;
};

const debbyCase = { id: "cas_debby_a", reference: "C2XL-9PDF", kind: "pickup_problem", state: "in_review" } as const;
const debby = { account: "acc_debby", reference: "A8HV-2NZE", suffix: "11", cases: [debbyCase] };
const benCase = { id: "cas_ben_recovery", reference: "R5JB-7TQS", kind: "account_recovery", state: "open" } as const;
/** The API's time in words, with the no-break space the formatter puts after the day (T48). */
const AT = "3\u00A0décembre à 11:40";
const found = { items: [debby], more: false, at: AT };

const reasonState = (fields: Partial<ReasonState> = {}): ReasonState => ({
  view: "reason",
  match: debby,
  found,
  caseCommand: { key: CASE_KEY, sentFor: null },
  openCommand: { key: KEY, sentFor: null },
  ...fields,
});

const sent = (fields: Partial<Sent> = {}): Sent => ({
  case: "cas_debby_a",
  kind: "account_recovery",
  statement: "",
  reason: "Examiner le problème au retrait.",
  ...fields,
});

const opened = contractExample("openStudioAccount", "opened");
const created = contractExample("createStudioSupportCase", "recovery");

beforeEach(() => {
  called.mockReset();
});

describe("the search", () => {
  it("refuses what the field can't take, without asking the API", async () => {
    expect(stateIn(await search("27", "tok", undefined))).toEqual({ view: "search", invalid: "format" });
    expect(stateIn(await search("  ", "tok", undefined))).toEqual({ view: "search", invalid: "empty" });
    expect(called).not.toHaveBeenCalled();
  });

  it("sends the digits or the reference in the body, with the session's token and no key", async () => {
    called.mockResolvedValue(ok(contractExample("searchStudioAccounts", "found")));
    await search("70 12 45 27", "tok", "{}");
    await search("a8hv2nze", "tok", "{}");
    expect(called.mock.calls.map(([operation, options]) => [operation, options])).toEqual([
      [
        "searchStudioAccounts",
        {
          method: "post",
          path: "/v1/studio/account-searches",
          body: { by: "phone_digits", digits: "70124527" },
          token: "tok",
          mock: "{}",
        },
      ],
      [
        "searchStudioAccounts",
        {
          method: "post",
          path: "/v1/studio/account-searches",
          body: { by: "reference", reference: "A8HV-2NZE" },
          token: "tok",
          mock: "{}",
        },
      ],
    ]);
  });

  it("answers the accounts found, masked, and never what was typed (T13)", async () => {
    called.mockResolvedValue(ok(contractExample("searchStudioAccounts", "found")));
    const state = stateIn(await search("70124527", "tok", undefined));
    expect(state).toEqual({
      view: "search",
      found: {
        items: [expect.objectContaining({ account: "acc_debby", reference: "A8HV-2NZE", cases: [debbyCase] })],
        more: false,
        at: AT,
      },
    });
    expect(JSON.stringify(state)).not.toContain("70124527");
  });

  it("answers none apart from a failure", async () => {
    called.mockResolvedValue(ok(contractExample("searchStudioAccounts", "none")));
    expect(stateIn(await search("4527", "tok", undefined))).toEqual({
      view: "search",
      found: { items: [], more: false, at: AT },
    });
  });

  it("reads an answer it can't read, or none, as the service not answering", async () => {
    called.mockResolvedValueOnce(ok({ items: [{ account_id: "acc_x" }], more: false, server_time: "x" }));
    expect(stateIn(await search("4527", "tok", undefined))).toEqual({
      view: "search",
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await search("4527", "tok", undefined))).toEqual({
      view: "search",
      problem: { kind: "unreachable" },
    });
  });

  it("says the wait past the search's limit, from the API's seconds, and at most its 10 minutes without them", async () => {
    called.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 429,
      error: { code: "RATE_LIMITED", message: "refused", request_id: "req_rate_limited", retry_after_seconds: 125 },
    } as never);
    expect(stateIn(await search("4527", "tok", undefined))).toEqual({
      view: "search",
      problem: { kind: "throttled", wait: "2\u00a0min 05\u00a0s" },
    });
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(stateIn(await search("4527", "tok", undefined))).toEqual({
      view: "search",
      problem: { kind: "throttled", wait: "10\u00a0min" },
    });
    // A wait Studio can't read, or past the window, says the window.
    for (const wait of [0, 1.5, 5_000, "60"]) {
      called.mockResolvedValueOnce({
        ok: false,
        kind: "error",
        status: 429,
        error: { code: "RATE_LIMITED", message: "refused", request_id: "req_rate_limited", retry_after_seconds: wait },
      } as never);
      expect(stateIn(await search("4527", "tok", undefined))).toEqual({
        view: "search",
        problem: { kind: "throttled", wait: "10\u00a0min" },
      });
    }
  });

  it("ends the session on 401, shows the refused state on 403, and the field's word on 422", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await search("4527", "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await search("4527", "tok", undefined))).toEqual({
      view: "refused",
      operation: "searchStudioAccounts",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "digits"));
    expect(stateIn(await search("4527", "tok", undefined))).toEqual({ view: "search", invalid: "format" });
  });
});

describe("choosing an account", () => {
  it("opens the access reason's form with a key for a new case and one for the access", () => {
    const state = choose({ view: "search", found }, "acc_debby");
    expect(state).toMatchObject({ view: "reason", match: debby, found });
    if (state.view !== "reason") return;
    expect(state.caseCommand).toEqual({ key: expect.stringMatching(UUID) as unknown, sentFor: null });
    expect(state.openCommand).toEqual({ key: expect.stringMatching(UUID) as unknown, sentFor: null });
    expect(state.caseCommand.key).not.toBe(state.openCommand.key);
  });

  it("keeps the results for an account they don't hold, and goes back to them", () => {
    const results: SearchState = { view: "search", found };
    expect(choose(results, "acc_other")).toBe(results);
    expect(back(reasonState())).toEqual(results);
    expect(back(reasonState({ found: null }))).toEqual(START);
  });

  it("goes back to a new search once a case was opened here or may have been, so none is opened twice", () => {
    // Those results don't list the case, and choosing the account again would offer a new one.
    expect(back(reasonState({ created: benCase }))).toEqual(START);
    expect(back(reasonState({ caseUnanswered: CASE_KEY }))).toEqual(START);
  });
});

describe("the state the browser sends back", () => {
  it("is taken only as Studio wrote it", () => {
    const state = reasonState({ created: benCase, caseUnanswered: CASE_KEY, openUnanswered: KEY });
    expect(stateOf(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(stateOf({ ...state, openUnanswered: "*" })).toEqual({ ...state, openUnanswered: "*" });
    expect(stateOf({ view: "search", found })).toEqual({ view: "search", found });
    expect(stateOf({ ...state, match: { ...debby, suffix: "70124527" } })).toEqual(START);
    expect(stateOf({ ...state, openCommand: { key: "nope", sentFor: null } })).toEqual(START);
    expect(
      stateOf({ ...state, created: { id: "x", reference: "nope" }, caseUnanswered: "nope", openUnanswered: "nope" }),
    ).toEqual(reasonState());
    expect(stateOf({ view: "refused" })).toEqual(START);
    expect(stateOf("reason")).toEqual(START);
  });
});

describe("opening the account", () => {
  it("says what the form lacks, without asking the API", async () => {
    expect(reasonIn(await open(reasonState(), sent({ reason: "  " }), "tok", undefined)).missing).toEqual(["reason"]);
    expect(reasonIn(await open(reasonState(), sent({ case: "cas_other" }), "tok", undefined)).missing).toEqual([
      "case",
    ]);
    expect(
      reasonIn(await open(reasonState(), sent({ case: "new", statement: " ", reason: "" }), "tok", undefined)).missing,
    ).toEqual(["statement", "reason"]);
    expect(
      reasonIn(await open(reasonState(), sent({ case: "new", kind: "pickup_problem" }), "tok", undefined)).missing,
    ).toEqual(["case", "statement"]);
    expect(called).not.toHaveBeenCalled();
  });

  it("opens it for the case chosen, with the reason trimmed and the access's key", async () => {
    called.mockResolvedValue(ok(opened, 201));
    expect(await open(reasonState(), sent({ reason: "  Examiner le retrait. " }), "tok", "{}")).toEqual({
      ended: false,
      opened: "acs_ben_1",
    });
    expect(called).toHaveBeenCalledWith("openStudioAccount", {
      method: "post",
      path: "/v1/studio/account-accesses",
      body: { account_id: "acc_debby", case_id: "cas_debby_a", reason: "Examiner le retrait." },
      token: "tok",
      idempotencyKey: KEY,
      mock: "{}",
    });
  });

  it("keeps the access's key for the same body after no answer, and changes it with the reason", async () => {
    called.mockResolvedValue(unreachable);
    const first = reasonIn(await open(reasonState(), sent(), "tok", undefined));
    expect(first.problem).toEqual({ kind: "openUnknown" });
    expect(first.openCommand.key).toBe(KEY);
    const again = reasonIn(await open(first, sent(), "tok", undefined));
    expect(again.openCommand.key).toBe(KEY);
    const edited = reasonIn(await open(again, sent({ reason: "Autre motif." }), "tok", undefined));
    expect(edited.openCommand.key).not.toBe(KEY);
    expect(called.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([KEY, KEY, edited.openCommand.key]);
  });

  it("opens a new case first, then the account with it", async () => {
    called.mockResolvedValueOnce(ok(created, 201)).mockResolvedValueOnce(ok(opened, 201));
    const outcome = await open(
      reasonState(),
      sent({ case: "new", kind: "account_recovery", statement: " Numéro déclaré perdu. " }),
      "tok",
      undefined,
    );
    expect(outcome).toEqual({ ended: false, opened: "acs_ben_1" });
    expect(called.mock.calls.map(([operation, options]) => [operation, options.body, options.idempotencyKey])).toEqual([
      [
        "createStudioSupportCase",
        { account_id: "acc_debby", kind: "account_recovery", statement: "Numéro déclaré perdu." },
        CASE_KEY,
      ],
      ["openStudioAccount", { account_id: "acc_debby", case_id: "cas_ben_recovery", reason: sent().reason }, KEY],
    ]);
  });

  it("keeps the case it opened when the access fails, so a retry opens no second case", async () => {
    called.mockResolvedValueOnce(ok(created, 201)).mockResolvedValueOnce(unreachable);
    const failed = reasonIn(
      await open(reasonState(), sent({ case: "new", statement: "Numéro déclaré perdu." }), "tok", undefined),
    );
    expect(failed.created).toEqual(benCase);
    expect(failed.problem).toEqual({ kind: "openUnknown" });
    expect(casesOf(failed).map((c) => c.id)).toEqual(["cas_ben_recovery", "cas_debby_a"]);
    called.mockReset();
    called.mockResolvedValueOnce(ok(opened, 201));
    expect(await open(failed, sent({ case: "cas_ben_recovery" }), "tok", undefined)).toEqual({
      ended: false,
      opened: "acs_ben_1",
    });
    expect(called.mock.calls.map(([operation]) => operation)).toEqual(["openStudioAccount"]);
  });

  it("keeps a new case in doubt until its own key answers, and sends no other words meanwhile", async () => {
    const newCase = sent({ case: "new", statement: "Numéro déclaré perdu." });
    called.mockResolvedValueOnce(unreachable);
    const doubt = reasonIn(await open(reasonState(), newCase, "tok", undefined));
    expect(doubt).toMatchObject({ problem: { kind: "createUnknown" }, caseUnanswered: CASE_KEY });
    const changed = reasonIn(await open(doubt, { ...newCase, statement: "Autres mots." }, "tok", undefined));
    expect(changed.problem).toEqual({ kind: "doubtChanged" });
    expect(called).toHaveBeenCalledTimes(1);
    called.mockResolvedValueOnce(ok(created, 201)).mockResolvedValueOnce(ok(opened, 201));
    expect(await open(changed, newCase, "tok", undefined)).toEqual({ ended: false, opened: "acs_ben_1" });
    expect(called.mock.calls[1]?.[1].idempotencyKey).toBe(CASE_KEY);
  });

  it("reads each refusal of a new case", async () => {
    const newCase = sent({ case: "new", statement: "Numéro déclaré perdu." });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(reasonIn(await open(reasonState(), newCase, "tok", undefined)).problem).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await open(reasonState(), newCase, "tok", undefined))).toMatchObject({
      view: "refused",
      operation: "createStudioSupportCase",
    });
    // Naming the account: the operator's own, on which no case opens; the account isn't asked.
    called.mockClear();
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN", "account_id"));
    const own = reasonIn(await open(reasonState(), newCase, "tok", undefined));
    expect(own.problem).toEqual({ kind: "ownAccount", at: "case", reference: "req_forbidden" });
    expect(own.created).toBeUndefined();
    expect(called).toHaveBeenCalledTimes(1);
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await open(reasonState(), newCase, "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const mismatch = reasonIn(await open(reasonState(), newCase, "tok", undefined));
    expect(mismatch.caseCommand.key).not.toBe(CASE_KEY);
    // The API keeps a key's receipt only for a command it made: a case was opened under this key.
    expect(mismatch.caseUnanswered).toBe(CASE_KEY);
  });

  it("takes a resolved case out of the list and keeps the reason's form", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const state = reasonIn(await open(reasonState(), sent(), "tok", undefined));
    expect(state.problem).toEqual({ kind: "resolved" });
    expect(state.match.cases).toEqual([]);
    expect(state.caseCommand.key).toBe(CASE_KEY);
  });

  it("drops a case opened here once it's resolved, with its key, so the same words open a new one", async () => {
    const newCase = sent({ case: "new", statement: "Numéro déclaré perdu." });
    called.mockResolvedValueOnce(ok(created, 201)).mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const state = reasonIn(await open(reasonState(), newCase, "tok", undefined));
    expect(state.problem).toEqual({ kind: "resolved" });
    expect(state.created).toBeUndefined();
    expect(casesOf(state).map((c) => c.id)).toEqual(["cas_debby_a"]);
    expect(state.caseCommand).toEqual({ key: expect.stringMatching(UUID) as unknown, sentFor: null });
    expect(state.caseCommand.key).not.toBe(CASE_KEY);
  });

  it("keeps a new case in doubt when the retry is throttled, which says nothing of the first", async () => {
    const newCase = sent({ case: "new", statement: "Numéro déclaré perdu." });
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const doubt = reasonIn(await open(reasonState(), newCase, "tok", undefined));
    const throttled = reasonIn(await open(doubt, newCase, "tok", undefined));
    expect(throttled.caseUnanswered).toBe(CASE_KEY);
    expect(throttled.problem).toEqual({ kind: "refused", reference: "req_rate_limited" });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "statement"));
    expect(reasonIn(await open(throttled, newCase, "tok", undefined)).caseUnanswered).toBeUndefined();
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    const newCase = sent({ case: "new", statement: "Numéro déclaré perdu." });
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = reasonIn(await open(reasonState(), newCase, "tok", undefined));
    expect(throttled.problem).toEqual({ kind: "refused", reference: "req_rate_limited" });
    expect(throttled.caseUnanswered).toBeUndefined();
  });

  it("reads each refusal of the access", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "case_id"));
    expect(reasonIn(await open(reasonState(), sent(), "tok", undefined)).problem).toEqual({ kind: "notThisAccount" });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    expect(reasonIn(await open(reasonState(), sent(), "tok", undefined)).problem).toEqual({
      kind: "refused",
      reference: "req_invalid_request",
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(reasonIn(await open(reasonState(), sent(), "tok", undefined)).problem).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await open(reasonState(), sent(), "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    expect(reasonIn(await open(reasonState(), sent(), "tok", undefined)).openCommand.key).not.toBe(KEY);
  });

  it("reads FORBIDDEN naming account_id as the operator's own account, the account and its key kept", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN", "account_id"));
    const own = reasonIn(await open(reasonState(), sent(), "tok", undefined));
    expect(own.problem).toEqual({ kind: "ownAccount", at: "access", reference: "req_forbidden" });
    expect(own.match).toEqual(reasonState().match);
    expect(own.openCommand.key).toBe(KEY);
    // Naming nothing, the roles' refusal, whatever the roles: the API's word, never Studio's guess.
    for (const roles of [["support"], ["finance"], null] as const) {
      vi.mocked(viewerRoles).mockResolvedValueOnce(roles);
      called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
      expect(stateIn(await open(reasonState(), sent(), "tok", undefined))).toEqual({
        view: "refused",
        operation: "openStudioAccount",
        roles,
        reference: "req_forbidden",
      });
    }
  });

  it("keeps a case opened here, though none opens on one's own account, when the access is refused so", async () => {
    const newCase = sent({ case: "new", statement: "Numéro déclaré perdu." });
    called.mockResolvedValueOnce(ok(created, 201)).mockResolvedValueOnce(refusal(403, "FORBIDDEN", "account_id"));
    const own = reasonIn(await open(reasonState(), newCase, "tok", undefined));
    expect(own.problem).toEqual({ kind: "ownAccount", at: "access", reference: "req_forbidden" });
    expect(own.created?.id).toBe("cas_ben_recovery");
    expect(own.caseCommand.key).toBe(CASE_KEY);
  });

  it("settles every send in doubt on the operator's own account, where nothing opens, and keeps the results", async () => {
    // The case's opening refused so: an earlier new case in doubt, or after a key conflict, opened none.
    const newCase = sent({ case: "new", statement: "Numéro déclaré perdu." });
    for (const unanswered of [CASE_KEY, "*"]) {
      called.mockResolvedValueOnce(refusal(403, "FORBIDDEN", "account_id"));
      const own = reasonIn(
        await open(reasonState({ caseUnanswered: unanswered, openUnanswered: KEY }), newCase, "tok", undefined),
      );
      expect(own.problem).toEqual({ kind: "ownAccount", at: "case", reference: "req_forbidden" });
      expect(own.caseUnanswered).toBeUndefined();
      expect(own.openUnanswered).toBeUndefined();
      expect(back(own)).toEqual({ view: "search", found: reasonState().found });
    }
    // The access refused so: neither its own send in doubt nor a case's opened anything.
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN", "account_id"));
    const own = reasonIn(
      await open(reasonState({ caseUnanswered: CASE_KEY, openUnanswered: KEY }), sent(), "tok", undefined),
    );
    expect(own.problem).toEqual({ kind: "ownAccount", at: "access", reference: "req_forbidden" });
    expect(own.caseUnanswered).toBeUndefined();
    expect(own.openUnanswered).toBeUndefined();
    expect(back(own)).toEqual({ view: "search", found: reasonState().found });
  });

  it("reads a conflict to a key whose access was in doubt as the case resolved or that access ended", async () => {
    // The same key again, its access opened and ended since, or the case resolved: the case stays,
    // and the next send takes a new key.
    for (const unanswered of [KEY, "*"]) {
      called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
      const state = reasonIn(await open(reasonState({ openUnanswered: unanswered }), sent(), "tok", undefined));
      expect(state.problem).toEqual({ kind: "resolvedOrEnded" });
      expect(state.match.cases).toEqual([debbyCase]);
      expect(state.openCommand.key).not.toBe(KEY);
      expect(state.openCommand.key).toMatch(UUID);
    }
  });

  it("reads an access it can't read as one that may have opened", async () => {
    called.mockResolvedValueOnce(ok({ ...opened, access: { id: "acs ben" } }, 201));
    const state = reasonIn(await open(reasonState(), sent(), "tok", undefined));
    expect(state.problem).toEqual({ kind: "openUnknown" });
    expect(state.openCommand.key).toBe(KEY);
    expect(state.openUnanswered).toBe(KEY);
  });

  it("keeps an access that got no answer in doubt through a refusal of another reason, sent under another key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    const lost = reasonIn(await open(reasonState(), sent(), "tok", undefined));
    expect(lost.openUnanswered).toBe(KEY);
    const refused = reasonIn(await open(lost, sent({ reason: "Autre motif." }), "tok", undefined));
    expect(refused.problem).toEqual({ kind: "refused", reference: "req_invalid_request" });
    expect(refused.openUnanswered).toBe(KEY);
    expect(refused.openCommand.key).not.toBe(KEY);
    // Without a reason nothing is sent, and the doubt stays.
    expect(reasonIn(await open(refused, sent({ reason: "" }), "tok", undefined)).openUnanswered).toBe(KEY);
  });

  it("settles an access in doubt with its own key's answer, keeps it through a throttle, and adds none for a first throttled", async () => {
    called
      .mockResolvedValueOnce(unreachable)
      .mockResolvedValueOnce(refusal(429, "RATE_LIMITED"))
      .mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    const lost = reasonIn(await open(reasonState(), sent(), "tok", undefined));
    const throttled = reasonIn(await open(lost, sent(), "tok", undefined));
    expect(throttled.openUnanswered).toBe(KEY);
    expect(reasonIn(await open(throttled, sent(), "tok", undefined)).openUnanswered).toBeUndefined();
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(reasonIn(await open(reasonState(), sent(), "tok", undefined)).openUnanswered).toBeUndefined();
  });

  it("keeps an access in doubt when a resolved case leaves the list, and the key of a conflict on it", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const doubtful = reasonState({ openUnanswered: "6d1e2f3a-4b5c-4d6e-8f70-819203a4b5c6" });
    expect(reasonIn(await open(doubtful, sent(), "tok", undefined))).toMatchObject({
      problem: { kind: "resolved" },
      openUnanswered: "6d1e2f3a-4b5c-4d6e-8f70-819203a4b5c6",
    });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const mismatch = reasonIn(await open(reasonState(), sent(), "tok", undefined));
    expect(mismatch.openUnanswered).toBe(KEY);
    expect(mismatch.openCommand.key).not.toBe(KEY);
  });
});
