// S02's decisions on a buyer's suggestion, on Studio's server (app/(studio)/catalogue/suggestions/[id]/
// steps.ts; decideCatalogSuggestion, slice 4d), with the API client and the viewer's roles replaced:
// the decision's body, its Idempotency-Key and If-Match (T54), what each answer the contract allows
// does to the page's state, a decision that got no answer kept in doubt until its own key's answer
// settles it, the search for a published entry, the receipt's fields picked (T9, T13), and the state
// the browser sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decide,
  draftOf,
  findEntries,
  formOf,
  openForm,
  stateOf,
  versionOf,
  type FormState,
  type StepOutcome,
  type SuggestionState,
} from "../app/(studio)/catalogue/suggestions/[id]/steps.ts";
import { call, type ApiResult, type CatalogEntryBody, type SuggestionBody } from "./api.ts";
import type { SuggestionDraft } from "./catalog.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const NB = "\u00A0";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const TELESAHEL = "var_telesahel_43ts";
const FAMILY = "prd_smart_tv_43";
const SUGGESTION_ID = "csg_telesahel_43ts";

const RESOLVED: SuggestionBody = {
  id: SUGGESTION_ID,
  suggested: { category_id: "cat_televiseurs", product_name: "Télévision Télésahel 43 pouces", brand: "Télésahel" },
  status: "resolved",
  exchanges: [],
  duplicates: [],
  entry: { id: TELESAHEL, kind: "variant", title: "Télésahel 43TS · 43 pouces" },
  version: 4,
  created_at: "2026-12-01T19:00:00Z",
  decided_at: "2026-12-02T09:05:00Z",
  decided_by: { display_name: "Ben" },
};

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

const form = (view: FormState["view"], fields: Partial<FormState> = {}): FormState => ({
  view,
  suggestion: SUGGESTION_ID,
  command: { key: KEY, sentFor: null },
  draft: { outcome: view, entry: "", message: "", reason: "" },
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

const stateIn = (outcome: StepOutcome): SuggestionState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

const draft = (outcome: SuggestionDraft["outcome"], fields: Partial<SuggestionDraft> = {}): SuggestionDraft => ({
  outcome,
  entry: "",
  message: "",
  reason: "",
  ...fields,
});
const resolve = draft("resolve", { entry: TELESAHEL, reason: "Même téléviseur." });
const ask = draft("request_information", { message: "Connais-tu le modèle ?", reason: "Deux modèles." });
const reject = draft("reject", { reason: "Ce modèle n’est pas vendu ici." });

beforeEach(() => {
  called.mockReset();
});

describe("opening a decision's form on a suggestion", () => {
  it("makes a new key, not sent yet, for the form's own outcome, with nothing typed or chosen, at the version shown", () => {
    const first = openForm("resolve", SUGGESTION_ID, 3);
    const second = openForm("resolve", SUGGESTION_ID, null);
    expect(first).toMatchObject({
      view: "resolve",
      suggestion: SUGGESTION_ID,
      command: { sentFor: null },
      draft: { outcome: "resolve", entry: "", message: "", reason: "" },
      seen: 3,
    });
    expect(first.command.key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(first.command.key).not.toBe(second.command.key);
    expect(second).not.toHaveProperty("seen");
  });

  it("reads only the three forms from a button, and a version only as the page writes it", () => {
    const forms = ["resolve", "request_information", "reject"];
    expect(forms.map(formOf)).toEqual(forms);
    expect([undefined, "", "approve", "match", "decide"].map(formOf)).toEqual([null, null, null, null, null]);
    expect(["3", "12"].map(versionOf)).toEqual([3, 12]);
    expect(["", "0", "03", "-1", "1.5", "9999999999", '"3"'].map(versionOf)).toEqual(Array(7).fill(null));
  });

  it("keeps each field only for the decision that takes it, and texts clipped a little past the contract's length", () => {
    const sent = { entry: TELESAHEL, message: "Lequel ?", reason: "Note" };
    expect(draftOf("resolve", sent)).toEqual(draft("resolve", { entry: TELESAHEL, reason: "Note" }));
    expect(draftOf("request_information", sent)).toEqual(
      draft("request_information", { message: "Lequel ?", reason: "Note" }),
    );
    expect(draftOf("reject", sent)).toEqual(draft("reject", { reason: "Note" }));
    expect(draftOf("resolve", { entry: "../x", message: 5, reason: 5 })).toEqual(draft("resolve"));
    expect(draftOf("reject", { ...sent, reason: "x".repeat(700) }).reason).toHaveLength(600);
    expect(draftOf("request_information", { ...sent, message: "x".repeat(700) }).message).toHaveLength(600);
  });
});

describe("a decision on a suggestion", () => {
  it("sends the contract's body at the version read, with the form's key, and shows it recorded on the API's clock", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: RESOLVED, answeredAt: "2026-12-02T09:05:01Z" });
    const outcome = await decide(form("resolve"), resolve, 3, "tok", undefined);
    expect(called).toHaveBeenCalledWith("decideCatalogSuggestion", {
      method: "post",
      path: `/v1/studio/catalog-suggestions/${SUGGESTION_ID}/decisions`,
      body: { outcome: "resolve", entry_id: TELESAHEL, reason: "Même téléviseur." },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 3,
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: { view: "recorded", record: RESOLVED, at: `2${NB}décembre à 09:05` },
    });
  });

  it("sends each outcome's own fields: a request with its message and note or without the note, a rejection", async () => {
    called.mockResolvedValue({ ok: true, status: 201, data: RESOLVED });
    await decide(form("request_information"), ask, 3, "tok", "code=201");
    await decide(form("request_information"), { ...ask, reason: "  " }, 3, "tok", undefined);
    await decide(form("reject"), reject, 3, "tok", undefined);
    expect(called.mock.calls.map(([, request]) => request.body)).toEqual([
      { outcome: "request_information", message: "Connais-tu le modèle ?", reason: "Deux modèles." },
      { outcome: "request_information", message: "Connais-tu le modèle ?" },
      { outcome: "reject", reason: "Ce modèle n’est pas vendu ici." },
    ]);
    expect(called.mock.calls[0]?.[1]).toMatchObject({ mock: "code=201" });
  });

  it("dates a request for information by its exchange, and keeps only the contract's fields of the receipt (T9, T13)", async () => {
    const asked = {
      ...RESOLVED,
      status: "needs_information",
      entry: undefined,
      decided_at: undefined,
      decided_by: undefined,
      buyer: { display_name: "Debby", phone: "+22600000002" },
      exchanges: [
        { kind: "request", message: "Lequel ?", by: { display_name: "Ben" }, at: "2026-12-02T08:40:00Z", phone: "x" },
      ],
    } as unknown as SuggestionBody;
    called.mockResolvedValueOnce({ ok: true, status: 201, data: asked, answeredAt: "2026-12-02T08:40:01Z" });
    const state = stateIn(await decide(form("request_information"), ask, 3, "tok", undefined));
    expect(state).toMatchObject({ view: "recorded", at: `2${NB}décembre à 08:40` });
    expect(JSON.stringify(state)).not.toMatch(/Debby|22600000002|"phone"|"entry"|"decided_by"/u);
  });

  it("isn't sent while it lacks something, and says what, keeping the key and the last search", async () => {
    const search = { q: "tele", results: [{ id: TELESAHEL, label: "Télésahel", line: "Variante exacte" }] };
    const state = stateIn(await decide(form("resolve", { search }), draft("resolve"), 3, "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      view: "resolve",
      missing: ["entry", "reason"],
      command: { key: KEY, sentFor: null },
      search,
    });
    expect(
      stateIn(await decide(form("request_information"), draft("request_information"), 3, "tok", undefined)),
    ).toMatchObject({ missing: ["message"] });
    expect(stateIn(await decide(form("reject"), draft("reject"), 3, "tok", undefined))).toMatchObject({
      missing: ["reason"],
    });
  });

  it("sends nothing without the version the page read, says so, and reads the suggestion again", async () => {
    expect(await decide(form("reject"), reject, null, "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { ...form("reject"), draft: reject, problem: { kind: "noVersion" } },
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("goes only at the version the operator was shown: a page read again to another version says so first, sending nothing", async () => {
    const outcome = await decide(form("reject", { seen: 3 }), reject, 4, "tok", undefined);
    expect(called).not.toHaveBeenCalled();
    const state = stateIn(outcome);
    expect(outcome).toMatchObject({ reread: true });
    expect(state).toMatchObject({ view: "reject", draft: reject, problem: { kind: "changed" } });
    if (state.view !== "reject") throw new Error("still the form");
    expect(state.command.key).not.toBe(KEY);
    expect(state).not.toHaveProperty("seen");
    // The next step's page shows version 4 with the notice: that is the version shown now.
    called.mockResolvedValueOnce({ ok: true, status: 201, data: RESOLVED });
    await decide(state, reject, 4, "tok", undefined);
    expect(called.mock.calls[0]?.[1]).toMatchObject({ ifMatch: 4, idempotencyKey: state.command.key });
  });

  it("keeps the key for a retry of the same body at the same version, and makes a new one once either changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await decide(form("reject"), reject, 3, "tok", undefined));
    expect(first).toMatchObject({ view: "reject", problem: { kind: "unreachable" }, unanswered: KEY });
    if (first.view !== "reject") throw new Error("still the form");
    expect(first.command.key).toBe(KEY);
    const again = stateIn(await decide(first, reject, 3, "tok", undefined));
    if (again.view !== "reject") throw new Error("still the form");
    expect(again.command).toEqual(first.command);
    const edited = stateIn(await decide(again, { ...reject, reason: "Autre" }, 3, "tok", undefined));
    if (edited.view !== "reject") throw new Error("still the form");
    expect(edited.command.key).not.toBe(KEY);
    expect(called.mock.calls.map(([, request]) => [request.idempotencyKey, request.ifMatch])).toEqual([
      [KEY, 3],
      [KEY, 3],
      [edited.command.key, 3],
    ]);
  });

  it("reads a suggestion changed or decided meanwhile again, keeping the form and what was typed, under a new key", async () => {
    for (const code of ["VERSION_CONFLICT", "STATE_CONFLICT"]) {
      called.mockResolvedValueOnce(refusal(409, code));
      const outcome = await decide(form("resolve", { seen: 3 }), resolve, 3, "tok", undefined);
      expect(outcome).toEqual({
        ended: false,
        reread: true,
        state: {
          ...form("resolve"),
          draft: resolve,
          command: { key: expect.any(String) as unknown, sentFor: null },
          problem: { kind: "changed" },
        },
      });
      const state = stateIn(outcome);
      if (state.view !== "resolve") throw new Error("still the form");
      expect(state.command.key).not.toBe(KEY);
    }
  });

  it("after an attempt that got no answer, keeps it in doubt through a conflict on another key; the same key's answer settles it", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await decide(form("resolve"), resolve, 3, "tok", undefined));
    expect(first).toMatchObject({ view: "resolve", unanswered: KEY, problem: { kind: "unreachable" } });
    if (first.view !== "resolve") throw new Error("still the form");
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(stateIn(await decide(first, { ...resolve, reason: "Même TV." }, 3, "tok", undefined))).toMatchObject({
      problem: { kind: "changed" },
      unanswered: KEY,
    });
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(stateIn(await decide(first, resolve, 3, "tok", undefined))).not.toHaveProperty("unanswered");
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const doubt = stateIn(await decide(form("reject"), reject, 3, "tok", undefined));
    if (doubt.view !== "reject") throw new Error("still the form");
    expect(stateIn(await decide(doubt, reject, 3, "tok", undefined))).toMatchObject({ unanswered: KEY });
  });

  it("puts a first decision throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await decide(form("reject"), reject, 3, "tok", undefined));
    expect(throttled).toMatchObject({ view: "reject" });
    expect(throttled).not.toHaveProperty("unanswered");
  });

  it("says at the entry's field when the API won't take it, dropping it, keeping it out of the choices and reading the suggestion again", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "entry_id"));
    const outcome = await decide(form("resolve", { refused: [FAMILY] }), resolve, 3, "tok", undefined);
    expect(outcome).toMatchObject({ reread: true });
    expect(stateIn(outcome)).toMatchObject({
      view: "resolve",
      draft: { ...resolve, entry: "" },
      refused: [FAMILY, TELESAHEL],
      seen: 3,
      problem: { kind: "entry" },
    });
    // Not a resolution, or no entry chosen: a refusal like any other, with its reference.
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "entry_id"));
    expect(stateIn(await decide(form("reject"), reject, 3, "tok", undefined))).toMatchObject({
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("says at its field a text the API refused, with the refusal's reference", async () => {
    for (const param of ["message", "reason"]) {
      called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", param));
      expect(stateIn(await decide(form("request_information"), ask, 3, "tok", undefined))).toMatchObject({
        missing: [param],
        problem: { kind: "refused", reference: "req_invalid_request" },
      });
    }
  });

  it("reads the page again when the suggestion itself is gone (T7: as if it never existed)", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    const outcome = await decide(form("reject"), reject, 3, "tok", undefined);
    expect(outcome).toMatchObject({ reread: true, state: { problem: { kind: "gone" } } });
  });

  it("shows the refusal without signing out, and ends the session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await decide(form("reject"), reject, 3, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await decide(form("reject"), reject, 3, "tok", undefined)).toEqual({ ended: true });
  });

  it("after IDEMPOTENCY_MISMATCH, keeps the key in doubt, reads the suggestion again and makes a new key", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const outcome = await decide(form("reject"), reject, 3, "tok", undefined);
    expect(outcome).toMatchObject({ reread: true });
    const state = stateIn(outcome);
    expect(state).toMatchObject({ unanswered: KEY, problem: { kind: "refused" } });
    if (state.view !== "reject") throw new Error("still the form");
    expect(state.command.key).not.toBe(KEY);
  });
});

describe("looking for a published entry", () => {
  const page = (items: readonly CatalogEntryBody[]) => ({ ok: true as const, status: 200, data: { items } });

  it("asks Studio's catalog for published entries of both kinds with the words typed, and keeps only those, never merged", async () => {
    const { brand, model, ...variantVersion } = entry(FAMILY).published ?? ({} as never);
    expect([brand, model]).toEqual(["Télésahel", "43TS"]);
    const family = entry(FAMILY, { kind: "family", published: { ...variantVersion, title: "Smart TV 43 pouces" } });
    called.mockResolvedValueOnce(
      page([
        entry(TELESAHEL),
        family,
        entry("var_brouillon", { state: "draft" }),
        entry("var_archivee", { state: "archived" }),
        entry("var_fusionnee", { merged_into: { id: TELESAHEL, label: "Télésahel 43TS" } }),
        { ...entry("var_jamais"), published: undefined } as unknown as CatalogEntryBody,
      ]),
    );
    const typed = draft("resolve", { reason: "Note gardée" });
    const state = stateIn(await findEntries(form("resolve", { seen: 3 }), typed, "  tele 43 ", 3, "tok", undefined));
    expect(called).toHaveBeenCalledWith("listStudioCatalog", {
      method: "get",
      path: "/v1/studio/catalog-entries?q=tele+43&state=published",
      token: "tok",
      mock: undefined,
    });
    expect(state).toMatchObject({
      view: "resolve",
      draft: typed,
      command: { key: KEY },
      seen: 3,
      search: {
        q: "tele 43",
        results: [
          {
            id: TELESAHEL,
            label: "Télésahel 43TS · 43 pouces",
            kind: "Variante exacte",
            line: `Télésahel${NB}· 43TS${NB}· À l’unité${NB}· Écran${NB}: 43 pouces`,
            version: 2,
          },
          { id: FAMILY, label: "Smart TV 43 pouces", kind: "Famille", line: `Écran${NB}: 43 pouces`, version: 2 },
        ],
      },
    });
  });

  it("cuts a title or line past 512 characters, so the browser's copy of the search still passes its check", async () => {
    const long = "Télévision ".repeat(60);
    const { published } = entry(TELESAHEL);
    if (published === undefined) throw new Error("a published variant");
    called.mockResolvedValueOnce(page([entry(TELESAHEL, { published: { ...published, title: long } })]));
    const state = stateIn(await findEntries(form("resolve"), resolve, "tele", 3, "tok", undefined));
    const label = state.view === "resolve" ? state.search?.results?.[0]?.label : undefined;
    expect(label).toHaveLength(512);
    expect(label?.endsWith("…")).toBe(true);
    expect(stateOf(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it("searches nothing for words outside the contract's 1 to 100 characters, keeping the last results", async () => {
    const search = { q: "tele", results: [{ id: TELESAHEL, label: "Télésahel", line: "" }] };
    expect(stateIn(await findEntries(form("resolve", { search }), resolve, "  ", 3, "tok", undefined))).toMatchObject({
      search,
      draft: resolve,
    });
    expect(
      stateIn(await findEntries(form("resolve"), resolve, "x".repeat(101), 3, "tok", undefined)),
    ).not.toHaveProperty("search");
    expect(called).not.toHaveBeenCalled();
  });

  it("says when the search failed, keeping the words; shows a refusal as such, and ends a session the API no longer takes", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await findEntries(form("resolve"), resolve, "tele", 3, "tok", undefined))).toMatchObject({
      search: { q: "tele", results: null },
    });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await findEntries(form("resolve"), resolve, "tele", 3, "tok", undefined))).toMatchObject({
      view: "refused",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await findEntries(form("resolve"), resolve, "tele", 3, "tok", undefined)).toEqual({ ended: true });
  });

  it("searches nothing from a page read again to another version than the one shown: it says so first", async () => {
    const state = stateIn(await findEntries(form("resolve", { seen: 3 }), resolve, "tele", 4, "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({ problem: { kind: "changed" } });
  });
});

describe("the state the browser sends back for a suggestion", () => {
  const search = {
    q: "tele",
    results: [{ id: TELESAHEL, label: "Télésahel", kind: "Variante exacte", line: "43TS", version: 1 }],
  };

  it("keeps a well-formed form, with its search for a resolution", () => {
    const sent = form("resolve", { draft: resolve, search, seen: 3, refused: [FAMILY], unanswered: KEY });
    expect(stateOf(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
    expect(stateOf(form("reject", { draft: reject, search }))).toEqual(form("reject", { draft: reject }));
  });

  it("drops what a form may not carry, and keeps nothing it can't check", () => {
    expect(stateOf(form("reject", { draft: reject, refused: [FAMILY] }))).toEqual(form("reject", { draft: reject }));
    expect(stateOf({ ...form("resolve"), search: { q: "x".repeat(101), results: [] } })).toEqual(form("resolve"));
    expect(stateOf({ ...form("resolve"), seen: 0, refused: ["../x"], unanswered: "nope" })).toEqual(form("resolve"));
    expect(stateOf({ ...form("resolve"), problem: { kind: "changed" }, missing: ["entry"] })).toEqual(form("resolve"));
    const longKind = { q: "tele", results: [{ id: TELESAHEL, label: "Télésahel", kind: "x".repeat(41), line: "" }] };
    expect(stateOf({ ...form("resolve"), search: longKind })).toEqual(form("resolve"));
  });

  it("is the suggestion for anything malformed", () => {
    const suggestion = { view: "suggestion" };
    for (const sent of [
      null,
      "resolve",
      { view: "recorded", record: RESOLVED, at: "" },
      { ...form("resolve"), view: "approve" },
      { ...form("resolve"), suggestion: "../x" },
      { ...form("resolve"), command: { key: "nope", sentFor: null } },
      { ...form("resolve"), draft: { ...resolve, outcome: "reject" } },
      { ...form("reject"), draft: draft("reject", { entry: TELESAHEL }) },
      { ...form("reject"), draft: draft("reject", { message: "Lequel ?" }) },
      { ...form("resolve"), draft: draft("resolve", { entry: "../x" }) },
      { ...form("resolve"), draft: draft("resolve", { reason: "x".repeat(601) }) },
    ]) {
      expect(stateOf(sent)).toEqual(suggestion);
    }
  });
});
