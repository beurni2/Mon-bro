// S02 / Mots des acheteurs / Nouveau terme and Modifier on Studio's server, with the API client and the
// viewer's roles replaced (app/(studio)/catalogue/vocabulaire/term-steps.ts; ai §16.2, §17; T7, T54):
// a creation under one key kept while its body is the same and in doubt until its own key answers; a
// change read first, sent under If-Match with no key, never over a term changed meanwhile; each field
// the API refuses said at its field, the phrase's holder looked up; and the state the browser sends
// back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createStateOf,
  createTerm,
  doubtOf,
  formVersionOf,
  saveTerm,
  type CreateFormState,
  type CreateOutcome,
  type SaveOutcome,
} from "../app/(studio)/catalogue/vocabulaire/term-steps.ts";
import { call, type ApiResult } from "./api.ts";
import type { TermBase, TermTyped } from "./term-form.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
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
const options = (index: number) => called.mock.calls[index]?.[1];
const operations = () => called.mock.calls.map(([operation]) => operation);

// As call() keeps it: the operator by name only (src/operators.ts).
const ventilateurs = { id: "cat_ventilateurs", name: "Ventilateurs", parent_id: "cat_electromenager" };
const refrigerateurs = { id: "cat_refrigerateurs", name: "Réfrigérateurs", parent_id: "cat_electromenager" };
const ventilo = (fields: object = {}) => ({
  kind: "category",
  id: "voc_ventilo",
  version: 2,
  phrase: "ventilo",
  status: "active",
  saved_at: "2026-12-02T08:40:00Z",
  saved_by: { display_name: "Ben" },
  category: ventilateurs,
  ...fields,
});
const detail = (term: object) => ({ term, changes: [] });

const TYPED: TermTyped = {
  kind: "category",
  phrase: "ventilo",
  category: "cat_ventilateurs",
  attribute: "",
  value: "",
  categories: [],
  reason: "Mot courant au marché.",
};
const BODY = { kind: "category", phrase: "ventilo", category_id: "cat_ventilateurs", reason: "Mot courant au marché." };
const START: CreateFormState = {
  view: "form",
  command: { key: "11111111-1111-4111-8111-111111111111", sentFor: null },
};

const create = (from: CreateFormState = START, typed: TermTyped = TYPED): Promise<CreateOutcome> =>
  createTerm(from, typed, "tok", undefined);
const formIn = (outcome: CreateOutcome): CreateFormState => {
  if (outcome.ended || !("state" in outcome) || outcome.state.view !== "form") throw new Error("not the form");
  return outcome.state;
};

beforeEach(() => {
  called.mockReset();
});

describe("createTerm", () => {
  it("creates the term under the page's key and opens it", async () => {
    called.mockResolvedValueOnce(ok(ventilo({ version: 1 }), 201));
    expect(await create()).toEqual({ ended: false, created: "voc_ventilo" });
    expect(called).toHaveBeenCalledWith("createStudioVocabularyTerm", {
      method: "post",
      path: "/v1/studio/ai/vocabulary",
      body: BODY,
      token: "tok",
      idempotencyKey: START.command.key,
      mock: undefined,
    });
  });

  it("sends nothing while a field lacks what the contract asks", async () => {
    const state = formIn(await create(START, { ...TYPED, phrase: " ", reason: "" }));
    expect(state.invalid).toEqual({ phrase: "missing", reason: "missing" });
    expect(state.typed?.phrase).toBe(" ");
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps a creation with no answer in doubt, sends the same body again under the same key, and no other", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = formIn(await create());
    expect(first.problem).toEqual({ kind: "unreachable" });
    expect(first.unanswered).toBe(START.command.key);
    // Another body while in doubt: nothing sent.
    const changed = formIn(await create(first, { ...TYPED, phrase: "ventilos" }));
    expect(changed.problem).toEqual({ kind: "doubtChanged" });
    expect(called).toHaveBeenCalledTimes(1);
    // The same body: the same key, whose receipt settles it.
    called.mockResolvedValueOnce(ok(ventilo({ version: 1 }), 201));
    expect(await create(first)).toEqual({ ended: false, created: "voc_ventilo" });
    expect(options(1)?.idempotencyKey).toBe(START.command.key);
  });

  it("takes the key's receipt as this term, its phrase as the API keeps it", async () => {
    called.mockResolvedValueOnce(ok(ventilo({ version: 1, phrase: "Ventilo" }), 201));
    expect(await create()).toEqual({ ended: false, created: "voc_ventilo" });
  });

  it("keeps in doubt a creation answered with a term of another kind, or one Studio can't read", async () => {
    const clarify = {
      kind: "clarify",
      id: "voc_portable",
      version: 1,
      phrase: "portable",
      status: "active",
      saved_at: "2026-12-02T08:40:00Z",
      saved_by: { display_name: "Ben" },
      categories: [ventilateurs, refrigerateurs],
    };
    called.mockResolvedValueOnce(ok(clarify, 201));
    expect(formIn(await create()).unanswered).toBe(START.command.key);
    called.mockResolvedValueOnce(ok({ id: "voc_ventilo" }, 201));
    expect(formIn(await create()).problem).toEqual({ kind: "unreachable" });
  });

  it("keeps the doubt through a throttle, and takes a new key after a mismatch", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = formIn(await create());
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = formIn(await create(first));
    expect(throttled.unanswered).toBe(START.command.key);
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const mismatch = formIn(await create(throttled));
    expect(mismatch.command.key).toMatch(UUID);
    expect(mismatch.command.key).not.toBe(START.command.key);
    expect(mismatch.problem).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
    expect(mismatch.unanswered).toBe(START.command.key);
    // The new key is for the same body only, while the first is in doubt: another body sends nothing.
    expect(formIn(await create(mismatch, { ...TYPED, phrase: "ventilos" })).problem).toEqual({ kind: "doubtChanged" });
    expect(called).toHaveBeenCalledTimes(3);
    called.mockResolvedValueOnce(ok(ventilo({ version: 1 }), 201));
    expect(await create(mismatch)).toEqual({ ended: false, created: "voc_ventilo" });
    expect(options(3)?.idempotencyKey).toBe(mismatch.command.key);
    // A first attempt throttled puts nothing in doubt: the throttle came before its key.
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(formIn(await create()).unanswered).toBeUndefined();
  });

  it("names the term that holds the phrase, looked up among the active terms", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "phrase"));
    called.mockResolvedValueOnce(ok({ items: [ventilo({ phrase: "Ventilo" })] }));
    const state = formIn(await create());
    expect(state.invalid).toEqual({ phrase: "taken" });
    expect(state.problem).toEqual({ kind: "fields" });
    expect(state.holder).toEqual({ id: "voc_ventilo", phrase: "Ventilo", catalog: "Ventilateurs" });
    expect(state.unanswered).toBeUndefined();
    expect(options(1)?.path).toBe("/v1/studio/ai/vocabulary?status=active&q=ventilo");
    // The lookup failing, or finding none: the phrase is said taken, without a name.
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "phrase"));
    called.mockResolvedValueOnce(unreachable);
    const unnamed = formIn(await create());
    expect(unnamed.invalid).toEqual({ phrase: "taken" });
    expect(unnamed.holder).toBeUndefined();
  });

  it("says each field the API refuses at that field", async () => {
    const cases = [
      [refusal(404, "NOT_FOUND", "category_id"), { category: "inactive" }],
      [refusal(404, "NOT_FOUND", "category_ids"), { categories: "inactive" }],
      [refusal(422, "INVALID_REQUEST", "value"), { value: "refused" }],
      [refusal(422, "INVALID_REQUEST", "category_ids"), { categories: "refused" }],
      [refusal(422, "INVALID_REQUEST", "category_id"), { category: "refused" }],
      [refusal(422, "INVALID_REQUEST", "reason"), { reason: "missing" }],
    ] as const;
    for (const [answer, invalid] of cases) {
      called.mockResolvedValueOnce(answer);
      const state = formIn(await create());
      expect(state.invalid).toEqual(invalid);
      expect(state.problem).toEqual({ kind: "fields" });
    }
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(formIn(await create()).problem).toEqual({ kind: "refused", reference: "req_not_found" });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "kind"));
    expect(formIn(await create()).problem).toEqual({ kind: "refused", reference: "req_invalid_request" });
  });

  it("shows the refused state after FORBIDDEN, ends the session after 401", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await create()).toEqual({
      ended: false,
      state: { view: "refused", roles: ["support"], reference: "req_forbidden" },
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await create()).toEqual({ ended: true });
  });

  it("reads only a key and a doubt from the state sent back", () => {
    expect(createStateOf({ view: "form", command: START.command, unanswered: "*", typed: { phrase: "x" } })).toEqual({
      view: "form",
      command: START.command,
      unanswered: "*",
    });
    const fresh = createStateOf({ view: "form", command: { key: "not-a-key", sentFor: null } });
    expect(fresh.command.key).toMatch(UUID);
    expect(fresh.command.key).not.toBe("not-a-key");
    expect(createStateOf(null).command.sentFor).toBeNull();
  });
});

describe("saveTerm", () => {
  const target = { termId: "voc_ventilo", version: 2 };
  const CHANGED: TermTyped = { ...TYPED, category: "cat_refrigerateurs", reason: "Rattacher aux réfrigérateurs." };
  // What the form started from: the term at version 2.
  const BASE: TermBase = { phrase: "ventilo", category: "cat_ventilateurs", attribute: "", value: "", categories: [] };
  const save = (typed: TermTyped = CHANGED, doubt = false, base: TermBase | null = BASE): Promise<SaveOutcome> =>
    saveTerm(target, typed, base, doubt, "tok", undefined);
  const stateIn = (outcome: SaveOutcome) => {
    if (outcome.ended || !("state" in outcome)) throw new Error("not a state");
    return outcome.state;
  };

  it("reads the term, then restates it whole under If-Match and no key", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(ok(ventilo({ version: 3, category: refrigerateurs })));
    expect(await save()).toEqual({ ended: false, saved: "voc_ventilo" });
    expect(operations()).toEqual(["getStudioVocabularyTerm", "updateStudioVocabularyTerm"]);
    expect(options(1)).toEqual({
      method: "put",
      path: "/v1/studio/ai/vocabulary/voc_ventilo",
      body: { ...BODY, category_id: "cat_refrigerateurs", reason: "Rattacher aux réfrigérateurs." },
      token: "tok",
      ifMatch: 2,
      mock: undefined,
    });
    expect(options(1)).not.toHaveProperty("idempotencyKey");
  });

  it("sends nothing while a field is missing, or when the form says what the term says", async () => {
    expect(stateIn(await save({ ...CHANGED, category: "" }))).toMatchObject({ invalid: { category: "missing" } });
    expect(called).not.toHaveBeenCalled();
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    expect(stateIn(await save({ ...TYPED, reason: "Rien." }))).toMatchObject({ problem: { kind: "unchanged" } });
    expect(operations()).toEqual(["getStudioVocabularyTerm"]);
  });

  it("never sends over a term changed meanwhile: shows it now, laid under the fields left alone", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo({ version: 3, phrase: "ventilateur" }))));
    // The operator changed the category, not the phrase: the phrase now read comes in, their category stays.
    expect(stateIn(await save())).toEqual({
      view: "form",
      version: 3,
      typed: { ...CHANGED, phrase: "ventilateur" },
      problem: {
        kind: "changed",
        current: {
          version: 3,
          phrase: "ventilateur",
          catalog: "Ventilateurs",
          typed: { ...TYPED, phrase: "ventilateur", reason: "" },
          categories: [{ id: "cat_ventilateurs", name: "Ventilateurs" }],
          value: null,
        },
      },
    });
    expect(operations()).toEqual(["getStudioVocabularyTerm"]);
    // With no base sent back, every field stays as typed.
    called.mockResolvedValueOnce(ok(detail(ventilo({ version: 3, phrase: "ventilateur" }))));
    expect(stateIn(await save(CHANGED, false, null))).toMatchObject({ typed: CHANGED });
  });

  it("counts a change in doubt as saved when the term now says what the form says", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo({ version: 3, category: refrigerateurs }))));
    expect(await save(CHANGED, true)).toEqual({ ended: false, saved: "voc_ventilo" });
    // Someone else's identical change, with nothing in doubt, is shown, never claimed.
    called.mockResolvedValueOnce(ok(detail(ventilo({ version: 3, category: refrigerateurs }))));
    expect(stateIn(await save(CHANGED, false))).toMatchObject({ problem: { kind: "changed" } });
  });

  it("keeps a change with no answer in doubt until the term read settles it", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await save())).toMatchObject({ problem: { kind: "unreachable" }, unanswered: true });
    // The read fails: still in doubt.
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await save(CHANGED, true))).toMatchObject({ problem: { kind: "unreachable" }, unanswered: true });
    // The term read at the form's version: the change is sent again. A throttle or a role refused is
    // answered before the change is looked at, so the earlier one may still land; anything the API
    // says of the change itself settles it.
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(stateIn(await save(CHANGED, true))).toMatchObject({
      problem: { kind: "refused", reference: "req_rate_limited" },
      unanswered: true,
    });
    expect(operations().slice(-2)).toEqual(["getStudioVocabularyTerm", "updateStudioVocabularyTerm"]);
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await save(CHANGED, true))).toMatchObject({ view: "refused", uncertain: true });
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "value"));
    expect(stateIn(await save(CHANGED, true))).not.toHaveProperty("unanswered");
  });

  it("says a read with no answer sent nothing, when nothing is in doubt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const state = stateIn(await save());
    expect(state).toMatchObject({ problem: { kind: "unread" } });
    expect(state).not.toHaveProperty("unanswered");
    expect(operations()).toEqual(["getStudioVocabularyTerm"]);
  });

  it("sends nothing for a form whose kind isn't the term's", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    const clarify = { ...CHANGED, kind: "clarify", categories: ["cat_ventilateurs", "cat_refrigerateurs"] };
    expect(stateIn(await save(clarify))).toMatchObject({ problem: { kind: "refused", reference: null } });
    expect(operations()).toEqual(["getStudioVocabularyTerm"]);
  });

  it("reads the term again after VERSION_CONFLICT, the doubt kept until the read settles it", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    called.mockResolvedValueOnce(ok(detail(ventilo({ version: 3, phrase: "ventilateur" }))));
    expect(stateIn(await save(CHANGED, true))).toMatchObject({
      version: 3,
      unanswered: true,
      problem: { kind: "changed" },
    });
    // Read again still at the form's version: the answers disagree, and nothing is claimed.
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    expect(stateIn(await save())).toMatchObject({ problem: { kind: "refused", reference: "req_version_conflict" } });
  });

  it("ends the form for a term retired, from the read or the change", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo({ version: 3, status: "retired" }))));
    expect(stateIn(await save())).toEqual({ view: "retired" });
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await save())).toEqual({ view: "retired" });
    // With an earlier change still without its answer, the page says it may have been made.
    called.mockResolvedValueOnce(ok(detail(ventilo({ version: 4, status: "retired" }))));
    expect(stateIn(await save(CHANGED, true))).toEqual({ view: "retired", uncertain: true });
  });

  it("says a field the API refuses, the phrase's holder other than this term, and a term gone", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "phrase"));
    called.mockResolvedValueOnce(
      ok({ items: [ventilo(), ventilo({ id: "voc_ventilo_2", phrase: "Ventilo", category: refrigerateurs })] }),
    );
    expect(stateIn(await save({ ...CHANGED, phrase: "Ventilo" }))).toMatchObject({
      invalid: { phrase: "taken" },
      holder: { id: "voc_ventilo_2", catalog: "Réfrigérateurs" },
      problem: { kind: "fields" },
    });
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND", "category_id"));
    expect(stateIn(await save())).toMatchObject({ invalid: { category: "inactive" } });
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await save())).toMatchObject({ problem: { kind: "gone" } });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await save())).toMatchObject({ problem: { kind: "gone" } });
  });

  it("refuses a read Studio can't use, shows the refused state, ends the session after 401", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo({ id: "voc_frigo" }))));
    expect(stateIn(await save())).toMatchObject({ problem: { kind: "refused", reference: null } });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await save())).toEqual({ view: "refused", roles: ["support"], reference: "req_forbidden" });
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await save()).toEqual({ ended: true });
  });

  it("keeps in doubt a change answered with another term", async () => {
    called.mockResolvedValueOnce(ok(detail(ventilo())));
    called.mockResolvedValueOnce(ok(ventilo({ id: "voc_frigo" })));
    expect(stateIn(await save())).toMatchObject({ problem: { kind: "unreachable" }, unanswered: true });
  });

  it("reads only a doubt and a version Studio would send", () => {
    expect(doubtOf({ view: "form", unanswered: true })).toBe(true);
    expect(doubtOf({ view: "form", unanswered: "yes" })).toBe(false);
    expect(doubtOf({ view: "retired", unanswered: true })).toBe(false);
    expect(doubtOf(null)).toBe(false);
    expect([formVersionOf("2"), formVersionOf("02"), formVersionOf("0"), formVersionOf(3), formVersionOf(1.5)]).toEqual(
      [2, null, null, 3, null],
    );
  });
});
