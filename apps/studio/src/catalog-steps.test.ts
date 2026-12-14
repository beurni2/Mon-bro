// S02's decisions on a shop's proposal, on Studio's server (app/(studio)/catalogue/[id]/steps.ts;
// decideCatalogSubmission, slice 4b), with the API client and the viewer's roles replaced: the
// decision's body, its Idempotency-Key and If-Match (T54), what each answer the contract allows does
// to the page's state, a decision that got no answer kept in doubt until its own key's answer
// settles it, the search for a published variant, and the state the browser sends back, checked
// before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decide,
  draftOf,
  findVariants,
  formOf,
  openForm,
  preparedForm,
  preparedOf,
  stateOf,
  versionOf,
  type FormState,
  type ProposalState,
  type StepOutcome,
} from "../app/(studio)/catalogue/[id]/steps.ts";
import { call, type ApiResult, type CatalogEntryBody, type ProposalBody } from "./api.ts";
import type { Draft } from "./catalog.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const NB = "\u00A0";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const TELESAHEL = "var_telesahel_43ts";
const PROPOSAL_ID = "cpr_telesahel_43ts";

const APPROVED: ProposalBody = {
  id: PROPOSAL_ID,
  merchant: { id: "mer_maison_awa", business_name: "Maison Awa" },
  branch: {
    id: "br_maison_awa_gounghin",
    merchant_id: "mer_maison_awa",
    name: "Maison Awa",
    zone: { id: "zone_gounghin", name: "Gounghin" },
  },
  proposed: {
    category_id: "cat_televiseurs",
    product_name: "Smart TV 43 pouces",
    brand: "Télésahel",
    model: "43TS",
    pack: { count: 1 },
    specs: [],
  },
  photos: [],
  status: "accepted",
  possible_duplicates: [],
  created_at: "2026-12-01T15:00:00Z",
  variant: { id: TELESAHEL, label: "Télésahel 43TS · 43 pouces" },
  reason: "Identité vérifiée.",
  decided_at: "2026-12-02T09:05:00Z",
  decided_by: { display_name: "Ben" },
  version: 4,
  condition: "new",
  as_described: true,
  registration: { outcome: "registered", branch_product_id: "bpr_maison_awa_telesahel_new" },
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

/** An entry with no published version (never published). */
const unpublished = (id: string): CatalogEntryBody => {
  const { published, ...rest } = entry(id);
  expect(published).toBeDefined();
  return rest;
};

const form = (view: FormState["view"], fields: Partial<FormState> = {}): FormState => ({
  view,
  proposal: PROPOSAL_ID,
  command: { key: KEY, sentFor: null },
  draft: { outcome: view, variant: "", asDescribed: false, message: "", reason: "" },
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

const stateIn = (outcome: StepOutcome): ProposalState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

const draft = (outcome: Draft["outcome"], fields: Partial<Draft> = {}): Draft => ({
  outcome,
  variant: "",
  asDescribed: false,
  message: "",
  reason: "",
  ...fields,
});
const approve = draft("approve", { variant: TELESAHEL, asDescribed: true, reason: "Identité vérifiée." });
const match = draft("match", { variant: TELESAHEL, reason: "Même téléviseur." });
const ask = draft("request_information", { message: "Le Wi-Fi est-il intégré ?", reason: "Vérifier la fiche." });
const reject = draft("reject", { reason: "Ce modèle n’est pas vendu ici." });

beforeEach(() => {
  called.mockReset();
});

describe("opening a decision's form", () => {
  it("makes a new key, not sent yet, for the form's own outcome, with nothing typed or ticked, at the version shown", () => {
    const first = openForm("match", PROPOSAL_ID, 3);
    const second = openForm("match", PROPOSAL_ID, null);
    expect(first).toMatchObject({
      view: "match",
      proposal: PROPOSAL_ID,
      command: { sentFor: null },
      draft: { outcome: "match", variant: "", asDescribed: false, message: "", reason: "" },
      seen: 3,
    });
    expect(first.command.key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(first.command.key).not.toBe(second.command.key);
    expect(second).not.toHaveProperty("seen");
  });

  it("reads only the four forms from a button, and a version only as the page writes it", () => {
    const forms = ["approve", "match", "request_information", "reject"];
    expect(forms.map(formOf)).toEqual(forms);
    expect([undefined, "", "accept", "decide"].map(formOf)).toEqual([null, null, null, null]);
    expect(["3", "12"].map(versionOf)).toEqual([3, 12]);
    expect(["", "0", "03", "-1", "1.5", "1e3", "9999999999", '"3"'].map(versionOf)).toEqual(Array(8).fill(null));
  });

  it("keeps each field only for the decision that takes it, and texts clipped a little past the contract's length", () => {
    const sent = { variant: TELESAHEL, asDescribed: "oui", message: "Lequel ?", reason: "Note" };
    expect(draftOf("match", sent)).toEqual(draft("match", { variant: TELESAHEL, asDescribed: true, reason: "Note" }));
    expect(draftOf("approve", { ...sent, asDescribed: "" })).toEqual(
      draft("approve", { variant: TELESAHEL, reason: "Note" }),
    );
    expect(draftOf("request_information", sent)).toEqual(
      draft("request_information", { message: "Lequel ?", reason: "Note" }),
    );
    expect(draftOf("reject", sent)).toEqual(draft("reject", { reason: "Note" }));
    expect(draftOf("match", { variant: "../x", asDescribed: true, message: 5, reason: 5 })).toEqual(draft("match"));
    expect(draftOf("reject", { ...sent, reason: "x".repeat(700) }).reason).toHaveLength(600);
    expect(draftOf("request_information", { ...sent, message: "x".repeat(700) }).message).toHaveLength(600);
  });
});

describe("a decision", () => {
  it("sends the contract's body at the version read, with the form's key, and shows it recorded on the API's clock", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: APPROVED, answeredAt: "2026-12-02T09:05:01Z" });
    const outcome = await decide(form("approve"), approve, 3, "tok", undefined);
    expect(called).toHaveBeenCalledWith("decideCatalogSubmission", {
      method: "post",
      path: `/v1/studio/catalog-proposals/${PROPOSAL_ID}/reviews`,
      body: { outcome: "approve", entry_id: TELESAHEL, as_described: true, reason: "Identité vérifiée." },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 3,
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: { view: "recorded", record: APPROVED, at: `2${NB}décembre à 09:05` },
    });
  });

  it("sends each outcome's own fields: a match not as described, a request with its message, a rejection", async () => {
    called.mockResolvedValue({ ok: true, status: 201, data: APPROVED });
    await decide(form("match"), match, 3, "tok", "code=201");
    await decide(form("request_information"), ask, 3, "tok", undefined);
    await decide(form("request_information"), { ...ask, reason: "  " }, 3, "tok", undefined);
    await decide(form("reject"), reject, 3, "tok", undefined);
    expect(called.mock.calls.map(([, request]) => request.body)).toEqual([
      { outcome: "match", entry_id: TELESAHEL, as_described: false, reason: "Même téléviseur." },
      { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?", reason: "Vérifier la fiche." },
      { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?" },
      { outcome: "reject", reason: "Ce modèle n’est pas vendu ici." },
    ]);
    expect(called.mock.calls[0]?.[1]).toMatchObject({ mock: "code=201" });
  });

  it("isn't sent while it lacks something, and says what, keeping the key and the last search", async () => {
    const search = { q: "tele", results: [{ id: TELESAHEL, label: "Télésahel", line: "43 pouces" }] };
    const state = stateIn(await decide(form("match", { search }), draft("match"), 3, "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      view: "match",
      missing: ["variant", "reason"],
      command: { key: KEY, sentFor: null },
      search,
    });
    expect(
      stateIn(await decide(form("request_information"), draft("request_information"), 3, "tok", undefined)),
    ).toMatchObject({ missing: ["message"] });
  });

  it("sends nothing without the version the page read, says so, and reads the proposal again", async () => {
    expect(await decide(form("reject"), reject, null, "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { ...form("reject"), draft: reject, problem: { kind: "noVersion" } },
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("goes only at the version the operator was shown: a page read again to another version says so first, sending nothing", async () => {
    const moved = await decide(form("approve", { seen: 3 }), approve, 4, "tok", undefined);
    expect(called).not.toHaveBeenCalled();
    expect(moved).toMatchObject({
      reread: true,
      state: {
        view: "approve",
        draft: { ...approve, asDescribed: false },
        command: { sentFor: null },
        problem: { kind: "changed", unticked: true },
      },
    });
    const told = stateIn(moved);
    if (told.view !== "approve") throw new Error("still the form");
    expect(told.command.key).not.toBe(KEY);
    expect(told).not.toHaveProperty("seen");
    // Shown with the notice, the version the page now shows is the operator's: the next send goes.
    called.mockResolvedValueOnce({ ok: true, status: 201, data: APPROVED });
    await decide(told, { ...approve, asDescribed: false }, 4, "tok", undefined);
    expect(called.mock.calls.map(([, request]) => [request.ifMatch, request.idempotencyKey])).toEqual([
      [4, told.command.key],
    ]);
    // A send at the version shown goes as before.
    called.mockResolvedValueOnce({ ok: true, status: 201, data: APPROVED });
    await decide(form("approve", { seen: 3 }), approve, 3, "tok", undefined);
    expect(called).toHaveBeenCalledTimes(2);
  });

  it("keeps the key for a retry of the same body at the same version, and makes a new one once either changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await decide(form("reject"), reject, 3, "tok", undefined));
    expect(first).toMatchObject({ view: "reject", problem: { kind: "unreachable" }, unanswered: KEY });
    if (first.view !== "reject") throw new Error("still the form");
    expect(first.command.key).toBe(KEY);
    expect(first.command.sentFor).toMatch(/^[A-Za-z0-9_-]{43}$/u);

    const again = stateIn(await decide(first, reject, 3, "tok", undefined));
    if (again.view !== "reject") throw new Error("still the form");
    expect(again.command).toEqual(first.command);

    const edited = stateIn(await decide(again, { ...reject, reason: "Autre" }, 3, "tok", undefined));
    if (edited.view !== "reject") throw new Error("still the form");
    expect(edited.command.key).not.toBe(KEY);

    // Read again at version 4 with the "changed" notice, so the operator was shown it.
    const moved = stateIn(await decide({ ...edited, seen: 4 }, { ...reject, reason: "Autre" }, 4, "tok", undefined));
    if (moved.view !== "reject") throw new Error("still the form");
    expect(moved.command.key).not.toBe(edited.command.key);
    expect(called.mock.calls.map(([, request]) => [request.idempotencyKey, request.ifMatch])).toEqual([
      [KEY, 3],
      [KEY, 3],
      [edited.command.key, 3],
      [moved.command.key, 4],
    ]);
  });

  it("reads a proposal changed or decided meanwhile again, keeping the form and what was typed, under a new key", async () => {
    for (const [status, code] of [
      [409, "VERSION_CONFLICT"],
      [409, "STATE_CONFLICT"],
    ] as const) {
      called.mockResolvedValueOnce(refusal(status, code));
      const outcome = await decide(form("match", { seen: 3 }), match, 3, "tok", undefined);
      expect(outcome).toEqual({
        ended: false,
        reread: true,
        state: {
          ...form("match"),
          draft: match,
          command: { key: expect.any(String) as unknown, sentFor: null },
          problem: { kind: "changed", unticked: false },
        },
      });
      const state = stateIn(outcome);
      if (state.view !== "match") throw new Error("still the form");
      expect(state.command.key).not.toBe(KEY);
    }
  });

  it('unticks "as described" when the proposal changed, so the next send says it only if ticked again (FQ79)', async () => {
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const state = stateIn(await decide(form("approve", { seen: 3 }), approve, 3, "tok", undefined));
    expect(state).toMatchObject({
      draft: { ...approve, asDescribed: false },
      problem: { kind: "changed", unticked: true },
    });
    if (state.view !== "approve") throw new Error("still the form");
    called.mockResolvedValueOnce({ ok: true, status: 201, data: APPROVED });
    await decide(state, state.draft, 4, "tok", undefined);
    expect(called.mock.calls[1]?.[1]).toMatchObject({
      body: { outcome: "approve", entry_id: TELESAHEL, as_described: false },
      ifMatch: 4,
      idempotencyKey: state.command.key,
    });
  });

  it("after an attempt that got no answer, keeps it in doubt through a conflict on another key", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await decide(form("match"), match, 3, "tok", undefined));
    expect(first).toMatchObject({ view: "match", unanswered: KEY, problem: { kind: "unreachable" } });
    if (first.view !== "match") throw new Error("still the form");
    // The note edited, so a new key: its conflict can't tell whose decision was recorded.
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(stateIn(await decide(first, { ...match, reason: "Même TV." }, 3, "tok", undefined))).toMatchObject({
      problem: { kind: "changed" },
      unanswered: KEY,
    });
  });

  it("settles the doubt with the same key's answer, and keeps it through other answers", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await decide(form("approve"), approve, 3, "tok", undefined));
    if (first.view !== "approve") throw new Error("still the form");
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(stateIn(await decide(first, approve, 3, "tok", undefined))).not.toHaveProperty("unanswered");
    expect(stateIn(await decide(first, { ...approve, reason: "" }, 3, "tok", undefined))).toMatchObject({
      unanswered: KEY,
      missing: ["reason"],
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "as_described"));
    expect(stateIn(await decide(first, { ...approve, reason: "Autre note" }, 3, "tok", undefined))).toMatchObject({
      unanswered: KEY,
      problem: { kind: "refused" },
    });
  });

  it("keeps the doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = stateIn(await decide(form("approve"), approve, 3, "tok", undefined));
    if (first.view !== "approve") throw new Error("still the form");
    expect(stateIn(await decide(first, approve, 3, "tok", undefined))).toMatchObject({ unanswered: KEY });
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await decide(form("approve"), approve, 3, "tok", undefined));
    expect(throttled).toMatchObject({ view: "approve" });
    expect(throttled).not.toHaveProperty("unanswered");
  });

  it("says at the variant's field when the API won't take it, dropping it, keeping it out of the choices and reading the proposal again", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "entry_id"));
    const other = { id: "var_ecranor_43ex1", label: "Écranor 43EX1", line: "" };
    const search = { q: "tele", results: [{ id: TELESAHEL, label: "Télésahel", line: "", version: 2 }, other] };
    const outcome = await decide(form("approve", { search }), approve, 3, "tok", undefined);
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: {
        ...form("approve"),
        command: { key: KEY, sentFor: expect.any(String) as unknown },
        draft: { ...approve, variant: "" },
        search,
        refused: [TELESAHEL],
        seen: 3,
        problem: { kind: "entry" },
      },
    });
    // A close reference the API refuses is remembered too, beside the ones refused before.
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "entry_id"));
    const failed = { q: "tele", results: null };
    const from = form("match", { search: failed, refused: ["var_ancien"] });
    expect(stateIn(await decide(from, match, 3, "tok", undefined))).toMatchObject({
      search: failed,
      refused: ["var_ancien", TELESAHEL],
      problem: { kind: "entry" },
    });
  });

  it("says at its field a text the API refused, with the refusal's reference, and a refusal naming anything else with its reference", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "message"));
    expect(stateIn(await decide(form("request_information"), ask, 3, "tok", undefined))).toMatchObject({
      missing: ["message"],
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "entry_id"));
    expect(stateIn(await decide(form("reject"), reject, 3, "tok", undefined))).toMatchObject({
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("reads the page again when the proposal itself is gone (T7: as if it never existed)", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(await decide(form("reject"), reject, 3, "tok", undefined)).toMatchObject({
      reread: true,
      state: { view: "reject", problem: { kind: "gone" } },
    });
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

  it("after IDEMPOTENCY_MISMATCH, keeps the key in doubt (a decision was made under it), reads the proposal again and makes a new key", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const outcome = await decide(form("reject"), reject, 3, "tok", undefined);
    expect(outcome).toMatchObject({ reread: true });
    const state = stateIn(outcome);
    if (state.view !== "reject") throw new Error("still the form");
    expect(state).toMatchObject({
      problem: { kind: "refused", reference: "req_idempotency_mismatch" },
      unanswered: KEY,
    });
    expect(state.command).toMatchObject({ sentFor: null });
    expect(state.command.key).not.toBe(KEY);
  });
});

describe("looking for a published variant", () => {
  const typed = draft("approve", { reason: "Variante préparée" });

  it("asks Studio's catalog for published variants with the words typed, and keeps only those, never merged", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        items: [
          entry(TELESAHEL),
          entry("fam_tv_43", { kind: "family" }),
          entry("var_telesahel_32ts", { state: "draft" }),
          entry("var_ancien", { state: "archived" }),
          entry("var_doublon", { merged_into: { id: TELESAHEL, label: "Télésahel 43TS" } }),
          unpublished("var_jamais_publiee"),
        ],
      },
    });
    const outcome = await findVariants(form("approve"), typed, "  tele 43 ", 3, "tok", undefined);
    expect(called).toHaveBeenCalledWith("listStudioCatalog", {
      method: "get",
      path: "/v1/studio/catalog-entries?q=tele+43&kind=variant&state=published",
      token: "tok",
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      reread: false,
      state: {
        ...form("approve"),
        draft: typed,
        seen: 3,
        search: {
          q: "tele 43",
          results: [
            {
              id: TELESAHEL,
              label: "Télésahel 43TS · 43 pouces",
              line: `Télésahel${NB}· 43TS${NB}· À l’unité${NB}· Écran${NB}: 43 pouces`,
              version: 2,
            },
          ],
        },
      },
    });
  });

  it("searches nothing for words outside the contract's 1 to 100 characters", async () => {
    for (const words of ["", "   ", "x".repeat(101)]) {
      expect(stateIn(await findVariants(form("match"), typed, words, null, "tok", undefined))).toEqual({
        ...form("match"),
        draft: typed,
      });
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps the last results and the choice among them when nothing was searched", async () => {
    const search = { q: "tele", results: [{ id: TELESAHEL, label: "Télésahel", line: "" }] };
    const chosen = { ...typed, variant: TELESAHEL };
    const from = form("approve", { search, unanswered: KEY });
    expect(stateIn(await findVariants(from, chosen, "", null, "tok", undefined))).toEqual({ ...from, draft: chosen });
    expect(called).not.toHaveBeenCalled();
  });

  it("says when the search failed, keeping the words; shows a refusal as such, and ends a session the API no longer takes", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await findVariants(form("match"), typed, "tele", 3, "tok", undefined))).toMatchObject({
      search: { q: "tele", results: null },
    });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await findVariants(form("match"), typed, "tele", 3, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await findVariants(form("match"), typed, "tele", 3, "tok", undefined)).toEqual({ ended: true });
  });

  it("searches nothing from a page read again to another version than the one shown: it says so first", async () => {
    const ticked = { ...typed, variant: TELESAHEL, asDescribed: true };
    const outcome = await findVariants(form("match", { seen: 3 }), ticked, "tele", 4, "tok", undefined);
    expect(called).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({
      reread: true,
      state: { draft: { ...ticked, asDescribed: false }, problem: { kind: "changed", unticked: true } },
    });
  });
});

describe("the state the browser sends back", () => {
  const sent = {
    view: "match",
    proposal: PROPOSAL_ID,
    command: { key: KEY, sentFor: null },
    draft: { outcome: "match", variant: TELESAHEL, asDescribed: true, message: "", reason: "Même TV" },
    search: { q: "tele", results: [{ id: TELESAHEL, label: "Télésahel", line: "43 pouces", version: 2 }] },
  };
  const asking = {
    view: "request_information",
    proposal: PROPOSAL_ID,
    command: { key: KEY, sentFor: null },
    draft: { outcome: "request_information", variant: "", asDescribed: false, message: "Lequel ?", reason: "" },
  };

  it("keeps a well-formed form, with its search for an approval or a match", () => {
    expect(stateOf(sent)).toEqual(sent);
    expect(stateOf(asking)).toEqual(asking);
    expect(stateOf({ ...asking, search: sent.search })).toEqual(asking);
  });

  it("keeps the version shown and the variants refused only when well-formed, the latter for a form that chooses one", () => {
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

  it("drops what a form may not carry, and keeps nothing it can't check", () => {
    expect(stateOf({ ...sent, missing: ["reason"], problem: { kind: "changed" } })).toEqual(sent);
    expect(stateOf({ ...sent, search: { q: "tele", results: [{ id: "../x", label: "", line: "" }] } })).toEqual({
      ...sent,
      search: undefined,
    });
    expect(
      stateOf({ ...sent, search: { q: "tele", results: [{ id: TELESAHEL, label: "", line: "", version: 0 }] } }),
    ).toEqual({ ...sent, search: undefined });
  });

  it("is the proposal for anything malformed", () => {
    for (const value of [
      null,
      "match",
      { ...sent, view: "recorded" },
      { ...sent, view: "accept", draft: { ...sent.draft, outcome: "accept" } },
      { ...sent, proposal: "../studio" },
      { ...sent, command: { key: "x", sentFor: null } },
      { ...sent, draft: { ...sent.draft, outcome: "approve" } },
      { ...sent, draft: { ...sent.draft, reason: "x".repeat(601) } },
      { ...sent, draft: { ...sent.draft, asDescribed: "oui" } },
      { ...sent, draft: { ...sent.draft, message: "Lequel ?" } },
      { ...sent, draft: { ...sent.draft, variant: "../x" } },
      { ...asking, draft: { ...asking.draft, variant: TELESAHEL } },
      { ...asking, draft: { ...asking.draft, asDescribed: true } },
      { ...asking, draft: { ...asking.draft, message: "x".repeat(601) } },
      { ...sent, view: "reject", draft: { ...sent.draft, outcome: "reject" } },
    ]) {
      expect(stateOf(value)).toEqual({ view: "proposal" });
    }
  });
});

describe("the variant the editor prepared (slice 4c, ?approuver=)", () => {
  const ready = {
    kind: "ready",
    choice: {
      id: TELESAHEL,
      label: "Télésahel 43TS · 43 pouces",
      line: `Télésahel${NB}· 43TS${NB}· 1 unité${NB}· Écran 43${NB}pouces`,
      version: 2,
    },
  } as const;

  it("is a published variant, neither merged nor archived, offered with its family and published version", () => {
    const read = preparedOf(TELESAHEL, { ok: true, status: 200, data: entry(TELESAHEL) });
    expect(read).toEqual({ kind: "ready", choice: { ...ready.choice, line: expect.any(String) as string } });
    if (read === "ended" || "refused" in read || read.kind !== "ready") throw new Error("not ready");
    expect(read.choice.line).toContain("Écran");
    const named = preparedOf(TELESAHEL, {
      ok: true,
      status: 200,
      data: entry(TELESAHEL, { family: { id: "prd_smart_tv_43", title: "Smart TV 43 pouces" } }),
    });
    if (named === "ended" || "refused" in named || named.kind !== "ready") throw new Error("not ready");
    expect(named.choice.line.startsWith(`Famille Smart TV 43 pouces${NB}· `)).toBe(true);
  });

  it("isn't offered as the proposal's when it is in another category; one that can't be said is offered", () => {
    const read = { ok: true, status: 200, data: entry(TELESAHEL) } as const;
    expect(preparedOf(TELESAHEL, read, () => false)).toEqual({ kind: "elsewhere", id: TELESAHEL });
    expect(preparedOf(TELESAHEL, read, () => null)).toMatchObject({ kind: "ready" });
    expect(preparedOf(TELESAHEL, read, (category) => category === "cat_televiseurs")).toMatchObject({
      kind: "ready",
    });
  });

  it("says a draft isn't published yet, and anything else can't be chosen; a read that failed, unreadable; a role refused, refused", () => {
    expect(preparedOf(TELESAHEL, { ok: true, status: 200, data: unpublished(TELESAHEL) })).toEqual({
      kind: "draft",
      id: TELESAHEL,
    });
    for (const fields of [
      { kind: "family" as const },
      { state: "archived" as const },
      { merged_into: { id: "var_other", label: "Autre" } },
    ]) {
      expect(preparedOf(TELESAHEL, { ok: true, status: 200, data: entry(TELESAHEL, fields) })).toEqual({
        kind: "unusable",
        id: TELESAHEL,
      });
    }
    // Another entry than the one asked for is no answer about it.
    expect(preparedOf(TELESAHEL, { ok: true, status: 200, data: entry("var_other") })).toEqual({
      kind: "unusable",
      id: TELESAHEL,
    });
    expect(preparedOf(TELESAHEL, refusal(404, "NOT_FOUND"))).toEqual({ kind: "unusable", id: TELESAHEL });
    expect(preparedOf(TELESAHEL, unreachable)).toEqual({ kind: "unreadable", id: TELESAHEL });
    // A role the API refuses is refused, as every Studio page says it, with its reference.
    expect(preparedOf(TELESAHEL, refusal(403, "FORBIDDEN"))).toEqual({ refused: "req_forbidden" });
    expect(preparedOf(TELESAHEL, refusal(401, "UNAUTHENTICATED"))).toBe("ended");
  });

  it('opens the approval at the version shown, with a new key, the variant chosen and "as described" unticked (FQ79)', () => {
    const opened = preparedForm(PROPOSAL_ID, 3, ready);
    expect(opened).toEqual({
      view: "approve",
      proposal: PROPOSAL_ID,
      command: { key: expect.stringMatching(/^[0-9a-f-]{36}$/u) as string, sentFor: null },
      draft: { outcome: "approve", variant: TELESAHEL, asDescribed: false, message: "", reason: "" },
      seen: 3,
      prepared: ready,
    });
    // One that can't be chosen opens the approval with nothing chosen, saying why.
    expect(preparedForm(PROPOSAL_ID, 3, { kind: "draft", id: TELESAHEL })).toMatchObject({
      draft: { variant: "" },
      prepared: { kind: "draft", id: TELESAHEL },
    });
  });

  it("stays through a search, a conflict and a refusal of the variant, which then leaves the choices", async () => {
    const from = form("approve", { draft: approve, seen: 3, prepared: ready });
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { items: [] } });
    expect(stateIn(await findVariants(from, approve, "tele", 3, "tok", undefined))).toMatchObject({ prepared: ready });
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    expect(stateIn(await decide(from, approve, 3, "tok", undefined))).toMatchObject({ prepared: ready });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "entry_id"));
    expect(stateIn(await decide(from, approve, 3, "tok", undefined))).toMatchObject({
      prepared: ready,
      refused: [TELESAHEL],
      draft: { variant: "" },
    });
  });

  it("comes back from the browser only well-formed, and only for an approval", () => {
    const sent = { ...form("approve", { draft: draft("approve", { variant: TELESAHEL }) }), prepared: ready };
    expect(stateOf(sent)).toEqual(sent);
    expect(stateOf({ ...sent, prepared: { kind: "draft", id: TELESAHEL } })).toEqual({
      ...sent,
      prepared: { kind: "draft", id: TELESAHEL },
    });
    expect(stateOf({ ...sent, prepared: { kind: "elsewhere", id: TELESAHEL } })).toEqual({
      ...sent,
      prepared: { kind: "elsewhere", id: TELESAHEL },
    });
    const without = { ...sent, prepared: undefined };
    for (const prepared of [
      { kind: "ready", choice: { ...ready.choice, id: "../x" } },
      { kind: "ready" },
      { kind: "draft", id: "../x" },
      { kind: "maybe", id: TELESAHEL },
      { refused: "req_x" },
      "ready",
    ]) {
      expect(stateOf({ ...sent, prepared })).toEqual(without);
    }
    const matching = { ...form("match"), prepared: ready };
    const matchWithout = { ...matching, prepared: undefined };
    expect(stateOf(matching)).toEqual(matchWithout);
  });
});
