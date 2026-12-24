// Studio's decisions on a shop's proposal and a buyer's suggestion, on Studio's server
// (app/(studio)/catalogue/submission-steps.ts and submission-form.ts; decideCatalogSubmission,
// decideCatalogSuggestion), with the API client and the viewer's roles replaced: the decision's body,
// its Idempotency-Key and If-Match (T54), what each answer the contract allows does to the page's
// state, a decision that got no answer kept in doubt until its own key's answer settles it, the
// search for a published entry, the variant the editor prepared, and the state the browser sends
// back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  formFor,
  RECORD,
  review,
  type SubmissionForm,
  type SubmissionState,
} from "../app/(studio)/catalogue/submission-form.ts";
import {
  decide,
  draftOf,
  findEntries,
  outcomeOf,
  preparedForm,
  preparedOf,
  stateOf,
  versionOf,
  type StepOutcome,
} from "../app/(studio)/catalogue/submission-steps.ts";
import { call, type ApiResult, type CatalogEntryBody, type ProposalBody, type SuggestionBody } from "./api.ts";
import { blankDraft, type Draft, type Outcome } from "./submission-decision.ts";
import type { Source } from "./submissions.ts";
import { viewerRoles } from "./viewer.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const roles = vi.mocked(viewerRoles);
const NB = "\u00A0";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const TELESAHEL = "var_telesahel_43ts";
const FAMILY = "prd_smart_tv_43";
const ID = { shop: "cpr_telesahel_43ts", buyer: "csg_telesahel_43ts" } as const;

const recorded = (status: string): ApiResult<ProposalBody | SuggestionBody> => ({
  ok: true,
  status: 201,
  data: { status } as never,
});

/** Studio's catalog entry: a published variant, unless told otherwise. */
const entry = (id: string, fields: Partial<CatalogEntryBody> = {}): CatalogEntryBody => ({
  id,
  kind: "variant",
  state: "published",
  category_id: "cat_televiseurs",
  published: {
    number: 2,
    title: "Télésahel 43TS · 43 pouces",
    brand: "Télésahel",
    model: "43TS",
    generic: false,
    pack: { count: 1 },
    attributes: [
      { type: "number", key: "ecran_pouces", label: "Écran", value: 43, display: "43 pouces", on_card: true },
    ],
    aliases: [],
    schema_version: 1,
    ready_for_review: false,
    saved_at: "2026-12-01T10:20:00Z",
  },
  registrations: 0,
  version: 3,
  created_at: "2026-12-01T10:20:00Z",
  updated_at: "2026-12-01T10:30:00Z",
  ...fields,
});

/** An entry with no published version (never published). */
const unpublished = (id: string): CatalogEntryBody => {
  const { published, ...rest } = entry(id);
  expect(published).toBeDefined();
  return rest;
};
const CHOICE = {
  id: TELESAHEL,
  label: "Télésahel 43TS · 43 pouces",
  line: `Télésahel${NB}· 43TS${NB}· À l’unité${NB}· Écran${NB}: 43 pouces`,
};

const draft = (outcome: Outcome, fields: Partial<Draft> = {}): Draft => ({ ...blankDraft(outcome), ...fields });
const approve = draft("approve", { entry: TELESAHEL, asDescribed: true, reason: "Identité vérifiée." });
const match = draft("match", { entry: TELESAHEL, reason: "Même téléviseur." });
const resolve = draft("resolve", { entry: FAMILY, reason: "Même téléviseur." });
const ask = draft("request_information", { message: "Le Wi-Fi est-il intégré ?", reason: "Vérifier la fiche." });
const reject = draft("reject", { reason: "Ce modèle n’est pas vendu ici." });

/** A form about to be sent, its key already made, so a test can follow it. */
const form = (typed: Draft, fields: Partial<SubmissionForm> = {}, source: Source = "shop"): SubmissionForm => ({
  view: typed.outcome,
  source,
  id: ID[source],
  command: { key: KEY, sentFor: null },
  draft: typed,
  ...fields,
});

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

const stateIn = (outcome: StepOutcome): SubmissionState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
/** The form a step stayed on. */
const formIn = (outcome: StepOutcome): SubmissionForm => {
  const state = stateIn(outcome);
  if (!("draft" in state)) throw new Error("still the form");
  return state;
};

const send = (from: SubmissionForm, version = 3) => decide(from, version, "tok", undefined);
const find = (from: SubmissionForm, words: string, version = 3) => findEntries(from, words, version, "tok", undefined);

beforeEach(() => {
  called.mockReset();
});

describe("what a form sent", () => {
  it("names a decision its source takes, and a version only as the page writes it", () => {
    expect(["approve", "match", "request_information", "reject"].map((v) => outcomeOf("shop", v))).toEqual([
      "approve",
      "match",
      "request_information",
      "reject",
    ]);
    expect([undefined, "", "accept", "resolve"].map((v) => outcomeOf("shop", v))).toEqual([null, null, null, null]);
    expect(["resolve", "approve", "match"].map((v) => outcomeOf("buyer", v))).toEqual(["resolve", null, null]);
    expect(["3", "12"].map(versionOf)).toEqual([3, 12]);
    expect(["", "0", "03", "-1", "1.5", "1e3", "9999999999", '"3"'].map(versionOf)).toEqual(Array(8).fill(null));
  });

  it("keeps each field only for the decision that takes it, and texts clipped a little past the contract's length", () => {
    const sent = { entry: TELESAHEL, asDescribed: "oui", message: "Lequel ?", reason: "Note" };
    expect(draftOf("match", sent)).toEqual(draft("match", { entry: TELESAHEL, asDescribed: true, reason: "Note" }));
    expect(draftOf("approve", { ...sent, asDescribed: "" })).toEqual(
      draft("approve", { entry: TELESAHEL, reason: "Note" }),
    );
    expect(draftOf("resolve", sent)).toEqual(draft("resolve", { entry: TELESAHEL, reason: "Note" }));
    expect(draftOf("request_information", sent)).toEqual(
      draft("request_information", { message: "Lequel ?", reason: "Note" }),
    );
    expect(draftOf("reject", sent)).toEqual(draft("reject", { reason: "Note" }));
    expect(draftOf("match", { entry: "../x", asDescribed: true, message: 5, reason: 5 })).toEqual(draft("match"));
    expect(draftOf("reject", { ...sent, reason: "x".repeat(700) }).reason).toHaveLength(600);
    expect(draftOf("request_information", { ...sent, message: "x".repeat(700) }).message).toHaveLength(600);
  });
});

describe("a decision's check", () => {
  it("shows what's to confirm, or what it lacks; its words again to change them; nothing is sent", () => {
    expect(review(form(match), "review")).toEqual({ ...form(match), stage: "review" });
    expect(review(form(draft("match")), "review")).toEqual({
      ...form(draft("match")),
      missing: ["entry", "reason"],
    });
    expect(review(form(match), "edit")).toEqual({ ...form(match), stage: "edit" });
    expect(called).not.toHaveBeenCalled();
  });

  it("stands on its own search, key and refusals, and on the submission's doubt and version whichever form came before", () => {
    const search = { q: "tele", results: [CHOICE] };
    const from = form(match, { search, refused: ["var_x"], unanswered: KEY, seen: 3, problem: { kind: "entry" } });
    const same = formFor(from, "match", { source: "shop", id: ID.shop }, match);
    expect(same).toEqual(form(match, { search, refused: ["var_x"], unanswered: KEY, seen: 3 }));
    expect(formFor(from, "reject", { source: "shop", id: ID.shop }, reject)).toEqual({
      view: "reject",
      source: "shop",
      id: ID.shop,
      draft: reject,
      others: { match: from.command },
      unanswered: KEY,
      seen: 3,
    });
    // Nothing crosses from one submission to another.
    for (const other of [
      { source: "shop", id: "cpr_autre" },
      { source: "buyer", id: ID.shop },
    ] as const) {
      expect(formFor(from, "reject", other, reject)).toEqual({ view: "reject", ...other, draft: reject });
    }
    expect(formFor(RECORD, "match", { source: "shop", id: ID.shop }, match)).not.toHaveProperty("command");
  });
});

describe("a decision", () => {
  it("sends the contract's body at the version read, with its key, and says what was recorded", async () => {
    called.mockResolvedValueOnce(recorded("accepted")).mockResolvedValueOnce(recorded("resolved"));
    expect(await send(form(approve))).toEqual({
      ended: false,
      reread: true,
      state: { view: "recorded", status: "accepted" },
    });
    expect(called).toHaveBeenLastCalledWith("decideCatalogSubmission", {
      method: "post",
      path: `/v1/studio/catalog-proposals/${ID.shop}/reviews`,
      body: { outcome: "approve", entry_id: TELESAHEL, as_described: true, reason: "Identité vérifiée." },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 3,
      mock: undefined,
    });
    expect(stateIn(await decide(form(resolve, {}, "buyer"), 2, "tok", "code=201"))).toEqual({
      view: "recorded",
      status: "resolved",
    });
    expect(called).toHaveBeenLastCalledWith("decideCatalogSuggestion", {
      method: "post",
      path: `/v1/studio/catalog-suggestions/${ID.buyer}/decisions`,
      body: { outcome: "resolve", entry_id: FAMILY, reason: "Même téléviseur." },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 2,
      mock: "code=201",
    });
  });

  it("makes its key at its first send, never before", async () => {
    called.mockResolvedValue(unreachable);
    const { command, ...first } = form(reject);
    expect(command).toBeDefined();
    const sent = formIn(await send(first));
    const key = called.mock.calls[0]?.[1].idempotencyKey;
    expect(key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(sent.command?.key).toBe(key);
    await send(sent);
    expect(called.mock.calls[1]?.[1].idempotencyKey).toBe(key);
  });

  it("sends each outcome's own fields", async () => {
    called.mockResolvedValue(recorded("matched"));
    await send(form(match));
    await send(form(ask));
    await send(form({ ...ask, reason: "  " }));
    await send(form(reject));
    expect(called.mock.calls.map(([, request]) => request.body)).toEqual([
      { outcome: "match", entry_id: TELESAHEL, as_described: false, reason: "Même téléviseur." },
      { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?", reason: "Vérifier la fiche." },
      { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?" },
      { outcome: "reject", reason: "Ce modèle n’est pas vendu ici." },
    ]);
  });

  it("isn't sent while it lacks something, and says what, keeping the key and the last search", async () => {
    const search = { q: "tele", results: [CHOICE] };
    expect(stateIn(await send(form(draft("match"), { search })))).toEqual({
      ...form(draft("match"), { search }),
      seen: 3,
      missing: ["entry", "reason"],
    });
    expect(stateIn(await send(form(draft("request_information"))))).toMatchObject({ missing: ["message"] });
    expect(called).not.toHaveBeenCalled();
  });

  it("goes only at the version the operator was shown: a page read again to another says so first, sending nothing", async () => {
    const moved = await send(form(approve, { seen: 3 }), 4);
    expect(called).not.toHaveBeenCalled();
    const told = formIn(moved);
    expect(moved).toMatchObject({ reread: true });
    expect(told).toEqual({
      view: "approve",
      source: "shop",
      id: ID.shop,
      draft: { ...approve, asDescribed: false },
      problem: { kind: "changed", unticked: true },
    });
    // Shown with the notice, the version the page now shows is the operator's: the next send goes,
    // under a key of its own.
    called.mockResolvedValue(recorded("accepted"));
    await send(told, 4);
    expect(called.mock.calls[0]?.[1].ifMatch).toBe(4);
    expect(called.mock.calls[0]?.[1].idempotencyKey).not.toBe(KEY);
    await send(form(approve, { seen: 3 }), 3);
    expect(called).toHaveBeenCalledTimes(2);
  });

  it("keeps the key for a retry of the same body at the same version, and makes a new one once either changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = formIn(await send(form(reject)));
    expect(first).toMatchObject({ problem: { kind: "unreachable" }, unanswered: KEY, seen: 3, command: { key: KEY } });
    expect(first.command?.sentFor).toMatch(/^[A-Za-z0-9_-]{43}$/u);

    const again = formIn(await send(first));
    expect(again.command).toEqual(first.command);

    const edited = formIn(await send({ ...again, draft: { ...reject, reason: "Autre" } }));
    expect(edited.command?.key).not.toBe(KEY);

    // Read again at version 4 with the "changed" notice, so the operator was shown it.
    const moved = formIn(await send({ ...edited, seen: 4 }, 4));
    expect(called.mock.calls.map(([, request]) => [request.idempotencyKey, request.ifMatch])).toEqual([
      [KEY, 3],
      [KEY, 3],
      [edited.command?.key, 3],
      [moved.command?.key, 4],
    ]);
    expect(new Set([KEY, edited.command?.key, moved.command?.key]).size).toBe(3);
  });

  it("reads a submission changed or decided meanwhile again, keeping what was typed, with no key left", async () => {
    for (const code of ["VERSION_CONFLICT", "STATE_CONFLICT"]) {
      called.mockResolvedValueOnce(refusal(409, code));
      expect(await send(form(match, { seen: 3 }))).toEqual({
        ended: false,
        reread: true,
        state: {
          view: "match",
          source: "shop",
          id: ID.shop,
          draft: match,
          problem: { kind: "changed", unticked: false },
        },
      });
    }
  });

  it('unticks "as described" when the proposal changed, so the next send says it only if ticked again (FQ79)', async () => {
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT")).mockResolvedValueOnce(recorded("accepted"));
    const state = formIn(await send(form(approve, { seen: 3 })));
    expect(state).toMatchObject({ draft: { asDescribed: false }, problem: { kind: "changed", unticked: true } });
    await send(state, 4);
    expect(called.mock.calls[1]?.[1]).toMatchObject({
      body: { outcome: "approve", entry_id: TELESAHEL, as_described: false },
      ifMatch: 4,
    });
  });

  it("keeps an attempt that got no answer in doubt through a conflict on another key; its own key's answer settles it", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = formIn(await send(form(match)));
    // The note edited, so a new key: its conflict can't tell whose decision was recorded.
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(formIn(await send({ ...first, draft: { ...match, reason: "Même TV." } }))).toMatchObject({
      problem: { kind: "changed" },
      unanswered: KEY,
    });
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(formIn(await send(first))).not.toHaveProperty("unanswered");
    expect(formIn(await send({ ...first, draft: { ...match, reason: "" } }))).toMatchObject({
      unanswered: KEY,
      missing: ["reason"],
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "as_described"));
    expect(formIn(await send({ ...first, draft: { ...match, reason: "Autre note" } }))).toMatchObject({
      unanswered: KEY,
      problem: { kind: "refused" },
    });
  });

  it("keeps the doubt through a throttle, which comes before the key; a first attempt throttled leaves none", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValue(refusal(429, "RATE_LIMITED"));
    const first = formIn(await send(form(approve)));
    expect(formIn(await send(first))).toMatchObject({ unanswered: KEY });
    expect(formIn(await send(form(approve)))).not.toHaveProperty("unanswered");
  });

  it("says at its field an entry the API won't take, dropping it from the choices and reading the submission again", async () => {
    const other = { id: "var_ecranor_43ex1", label: "Écranor 43EX1", line: "" };
    const search = { q: "tele", results: [CHOICE, other] };
    called.mockResolvedValue(refusal(422, "INVALID_REQUEST", "entry_id"));
    expect(await send(form(approve, { search }))).toEqual({
      ended: false,
      reread: true,
      state: {
        ...form({ ...approve, entry: "" }),
        command: { key: KEY, sentFor: expect.any(String) as unknown },
        search,
        refused: [TELESAHEL],
        seen: 3,
        problem: { kind: "entry" },
      },
    });
    // One refused is remembered beside those refused before, whatever the last search gave.
    const failed = { q: "tele", results: null };
    expect(formIn(await send(form(match, { search: failed, refused: ["var_ancien"] })))).toMatchObject({
      search: failed,
      refused: ["var_ancien", TELESAHEL],
      problem: { kind: "entry" },
    });
    // A decision that names no entry has no such field: a refusal like any other.
    expect(formIn(await send(form(reject)))).toMatchObject({
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("says at its field a text the API refused, with the refusal's reference", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "message"));
    expect(formIn(await send(form(ask)))).toMatchObject({
      missing: ["message"],
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("keeps nothing of a submission that is gone (T7: as if it never existed), but the doubt", async () => {
    called.mockResolvedValue(refusal(404, "NOT_FOUND"));
    expect(await send(form(reject))).toEqual({ ended: false, reread: false, state: { view: "gone" } });
    expect(stateIn(await send(form(reject, { unanswered: "*" })))).toEqual({ view: "gone", unanswered: "*" });
  });

  it("sends the same words under the same key after a search in another form, or a conflict there", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = formIn(await send(form(reject)));
    const target = { source: "shop", id: ID.shop } as const;
    called.mockResolvedValueOnce(unreachable);
    const searched = formIn(await find(formFor(first, "match", target, match), "tele"));
    called.mockResolvedValueOnce(unreachable);
    await send(formFor(stateOf(searched), "reject", target, reject));
    const sent = called.mock.calls.map(([, options]) => options.idempotencyKey).filter((key) => key !== undefined);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe(sent[0]);
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const conflict = formIn(await send(formFor(first, "match", target, match)));
    expect(conflict.others).toEqual({ reject: first.command });
  });

  it("shows the refusal without signing out, and ends the session the API no longer takes", async () => {
    roles.mockResolvedValueOnce(["admin"]);
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await send(form(reject))).toEqual({
      ended: false,
      reread: true,
      state: { view: "refused", roles: ["admin"], reference: "req_forbidden" },
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await send(form(reject))).toEqual({ ended: true });
  });

  it.each([[["support" as const]], [null]])(
    "closes a submission the operator no longer reads, their roles %j: nothing read again, an earlier send under the same key still in doubt",
    async (held) => {
      for (const source of ["shop", "buyer"] as const) {
        roles.mockResolvedValueOnce(held);
        called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
        expect(await send(form(reject, { unanswered: KEY }, source))).toEqual({
          ended: false,
          reread: false,
          state: { view: "refused", roles: held, reference: "req_forbidden", unanswered: KEY, closed: true },
        });
      }
    },
  );

  it("after IDEMPOTENCY_MISMATCH, keeps the key in doubt (a decision was made under it), reads again and makes a new key", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const outcome = await send(form(reject));
    expect(outcome).toMatchObject({ reread: true });
    const state = formIn(outcome);
    expect(state).toMatchObject({
      problem: { kind: "refused", reference: "req_idempotency_mismatch" },
      unanswered: KEY,
      command: { sentFor: null },
    });
    expect(state.command?.key).not.toBe(KEY);
  });
});

describe("looking for a published entry", () => {
  const items = [
    entry(TELESAHEL),
    entry(FAMILY, { kind: "family" }),
    entry("var_telesahel_32ts", { state: "draft" }),
    entry("var_ancien", { state: "archived" }),
    entry("var_doublon", { merged_into: { id: TELESAHEL, label: "Télésahel 43TS" } }),
    unpublished("var_jamais_publiee"),
  ];

  it("asks for published variants with the words typed for a shop's proposal, and offers only those, never merged", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { items } });
    const typed = form(draft("approve", { reason: "Variante préparée" }));
    expect(await find(typed, "  tele 43 ")).toEqual({
      ended: false,
      reread: false,
      state: { ...typed, seen: 3, search: { q: "tele 43", results: [CHOICE] } },
    });
    expect(called).toHaveBeenCalledWith("listStudioCatalog", {
      method: "get",
      path: "/v1/studio/catalog-entries?q=tele+43&kind=variant&state=published",
      token: "tok",
      mock: undefined,
    });
  });

  it("offers families too for a buyer's suggestion, each kind in words", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { items } });
    const state = formIn(await find(form(draft("resolve"), {}, "buyer"), "tele"));
    expect(called.mock.calls[0]?.[1].path).toBe("/v1/studio/catalog-entries?q=tele&state=published");
    expect(state.search?.results?.map(({ id, kind }) => [id, kind])).toEqual([
      [TELESAHEL, expect.any(String)],
      [FAMILY, expect.any(String)],
    ]);
    const [variant, family] = state.search?.results ?? [];
    expect(variant?.kind).not.toBe(family?.kind);
  });

  it("cuts a title past what the browser may send back, so the search still passes its check", async () => {
    const long = entry(TELESAHEL);
    if (long.published === undefined) throw new Error("published");
    const data = { items: [{ ...long, published: { ...long.published, title: "x".repeat(600) } }] };
    called.mockResolvedValueOnce({ ok: true, status: 200, data });
    const state = formIn(await find(form(draft("match")), "tele"));
    expect(state.search?.results?.[0]?.label.length).toBeLessThanOrEqual(512);
    expect(stateOf(state)).toMatchObject({ search: state.search });
  });

  it("searches nothing for words outside the contract's 1 to 100 characters, keeping the last results and the choice", async () => {
    const from = form(match, { search: { q: "tele", results: [CHOICE] }, unanswered: KEY });
    for (const words of ["", "   ", "x".repeat(101)]) {
      expect(stateIn(await find(from, words))).toEqual({ ...from, seen: 3 });
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("says when the search failed, keeping the words; shows a refusal as such, and ends a session the API no longer takes", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await find(form(match), "tele"))).toMatchObject({ search: { q: "tele", results: null } });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await find(form(match, { unanswered: KEY }), "tele")).toEqual({
      ended: false,
      reread: false,
      state: { view: "refused", roles: ["support"], reference: "req_forbidden", unanswered: KEY, closed: true },
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await find(form(match), "tele")).toEqual({ ended: true });
  });

  it("searches nothing from a page read again to another version than the one shown: it says so first", async () => {
    expect(await find(form(approve, { seen: 3 }), "tele", 4)).toMatchObject({
      reread: true,
      state: { draft: { ...approve, asDescribed: false }, problem: { kind: "changed", unticked: true } },
    });
    expect(called).not.toHaveBeenCalled();
  });
});

describe("the state the browser sends back", () => {
  const sent = form(draft("match"), { search: { q: "tele", results: [CHOICE] } });
  const asking = form(draft("request_information"));

  it("keeps the submission, the key and the search of a form that chooses; the words come from the form, never from here", () => {
    expect(stateOf({ ...sent, draft: match })).toEqual(sent);
    expect(stateOf(asking)).toEqual(asking);
    expect(stateOf({ ...asking, search: sent.search })).toEqual(asking);
    const buyer = form(
      draft("resolve"),
      { search: { q: "tv", results: [{ ...CHOICE, kind: "Produit général" }] } },
      "buyer",
    );
    expect(stateOf(buyer)).toEqual(buyer);
    const { command, ...unsent } = sent;
    expect(command).toBeDefined();
    expect(stateOf(unsent)).toEqual(unsent);
  });

  it("keeps the version shown and the entries refused only when well-formed, the latter for a form that chooses one", () => {
    expect(stateOf({ ...sent, seen: 4, refused: [TELESAHEL] })).toEqual({ ...sent, seen: 4, refused: [TELESAHEL] });
    expect(stateOf({ ...sent, seen: 0, refused: ["../x"] })).toEqual(sent);
    expect(stateOf({ ...sent, seen: "4", refused: [] })).toEqual(sent);
    expect(stateOf({ ...sent, refused: Array(21).fill(TELESAHEL) })).toEqual(sent);
    expect(stateOf({ ...asking, refused: [TELESAHEL] })).toEqual(asking);
  });

  it("keeps an attempt in doubt only as a key or *", () => {
    expect(stateOf({ ...sent, unanswered: KEY })).toEqual({ ...sent, unanswered: KEY });
    expect(stateOf({ ...sent, unanswered: "*" })).toEqual({ ...sent, unanswered: "*" });
    expect(stateOf({ ...sent, unanswered: "maybe" })).toEqual(sent);
  });

  it("drops what went wrong last time, the check shown, and anything it can't check", () => {
    expect(stateOf({ ...sent, missing: ["reason"], problem: { kind: "changed" }, stage: "review" })).toEqual(sent);
    const { search, ...without } = sent;
    expect(search).toBeDefined();
    for (const results of [[{ id: "../x", label: "", line: "" }], [{ id: TELESAHEL, label: "" }], "tele"]) {
      expect(stateOf({ ...sent, search: { q: "tele", results } })).toEqual(without);
    }
    const { command, ...unsent } = sent;
    expect(command).toBeDefined();
    expect(stateOf({ ...sent, command: { key: "x", sentFor: null } })).toEqual(unsent);
  });

  it("is the record's for anything that names no decision on a submission", () => {
    for (const value of [
      null,
      "match",
      { ...sent, view: "recorded" },
      { ...sent, view: "accept" },
      { ...sent, view: "resolve" },
      { ...sent, source: "buyer" },
      { ...sent, source: "everyone" },
      { ...sent, id: "../studio" },
    ]) {
      expect(stateOf(value)).toEqual(RECORD);
    }
  });
});

describe("the variant the editor prepared (?approuver=)", () => {
  const read = (data: CatalogEntryBody) => ({ ok: true, status: 200, data }) as const;

  it("is a published variant, neither merged nor archived, offered as one to choose", () => {
    expect(preparedOf(TELESAHEL, read(entry(TELESAHEL)))).toEqual({ kind: "ready", choice: CHOICE });
  });

  it("isn't offered as the proposal's when it is in another category; one that can't be said is offered", () => {
    const got = read(entry(TELESAHEL));
    expect(preparedOf(TELESAHEL, got, () => false)).toEqual({ kind: "elsewhere", id: TELESAHEL });
    expect(preparedOf(TELESAHEL, got, () => null)).toMatchObject({ kind: "ready" });
    expect(preparedOf(TELESAHEL, got, (category) => category === "cat_televiseurs")).toMatchObject({ kind: "ready" });
  });

  it("says a draft isn't published yet, and anything else can't be chosen; a read that failed, unreadable; a role refused, refused", () => {
    expect(preparedOf(TELESAHEL, read(unpublished(TELESAHEL)))).toEqual({ kind: "draft", id: TELESAHEL });
    for (const fields of [
      { kind: "family" as const },
      { state: "archived" as const },
      { merged_into: { id: "var_other", label: "Autre" } },
    ]) {
      expect(preparedOf(TELESAHEL, read(entry(TELESAHEL, fields)))).toEqual({ kind: "unusable", id: TELESAHEL });
    }
    // Another entry than the one asked for is no answer about it.
    expect(preparedOf(TELESAHEL, read(entry("var_other")))).toEqual({ kind: "unusable", id: TELESAHEL });
    expect(preparedOf(TELESAHEL, refusal(404, "NOT_FOUND"))).toEqual({ kind: "unusable", id: TELESAHEL });
    expect(preparedOf(TELESAHEL, unreachable)).toEqual({ kind: "unreadable", id: TELESAHEL });
    expect(preparedOf(TELESAHEL, refusal(403, "FORBIDDEN"))).toEqual({ refused: "req_forbidden" });
    expect(preparedOf(TELESAHEL, refusal(401, "UNAUTHENTICATED"))).toBe("ended");
  });

  it('opens the approval with it chosen and "as described" unticked (FQ79); with nothing chosen when it can\'t be', () => {
    expect(preparedForm(ID.shop, { kind: "ready", choice: CHOICE })).toEqual({
      view: "approve",
      source: "shop",
      id: ID.shop,
      draft: draft("approve", { entry: TELESAHEL }),
    });
    expect(preparedForm(ID.shop, { kind: "draft", id: TELESAHEL }).draft).toEqual(draft("approve"));
  });
});
