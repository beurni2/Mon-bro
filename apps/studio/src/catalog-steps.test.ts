// S02's decisions on a proposal, on Studio's server (app/(studio)/catalogue/[id]/steps.ts), with the
// API client and the viewer's roles replaced: the decision's body and Idempotency-Key (T54), what
// each answer the contract allows does to the page's state, a decision that got no answer kept in
// doubt until its own key's answer settles it, the search for a variant to match, and the state the
// browser sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decide,
  draftOf,
  findVariants,
  formOf,
  instead,
  openForm,
  stateOf,
  type FormState,
  type ProposalState,
  type StepOutcome,
} from "../app/(studio)/catalogue/[id]/steps.ts";
import { call, type ApiResult, type ProposalBody, type VariantBody } from "./api.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const NB = " ";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const RICE_25 = "var_riz_parfume_marque_du_marche_25kg";

const ACCEPTED: ProposalBody = {
  id: "cpr_riz_5kg",
  merchant: { id: "mer_alimentation_wend", business_name: "Alimentation Wend" },
  branch: {
    id: "bra_alimentation_wend_pissy",
    merchant_id: "mer_alimentation_wend",
    name: "Pissy",
    zone: { id: "zone_pissy", name: "Pissy" },
  },
  proposed: {
    category_id: "cat_alimentation",
    product_name: "Riz parfumé",
    brand: "Marque du Marché",
    pack: { count: 1, size: { value: 5, unit: "kg" }, container: "sac" },
    specs: [],
  },
  photos: [],
  status: "accepted",
  possible_duplicates: [{ id: RICE_25, label: "Riz parfumé · Marque du Marché · sac de 25 kg" }],
  created_at: "2026-12-01T16:05:00Z",
  variant: { id: "var_riz_parfume_marque_du_marche_5kg", label: "Riz parfumé · Marque du Marché · sac de 5 kg" },
  reason: "Nouveau format confirmé.",
  decided_at: "2026-12-02T09:05:00Z",
  decided_by: { user_id: "usr_founder", display_name: "Ben" },
};

const variant = (id: string, label: string, status: VariantBody["status"] = "active"): VariantBody => ({
  id,
  label,
  product_id: `prd_${id.slice(4)}`,
  product_name: "Riz parfumé",
  category_id: "cat_alimentation",
  brand: "Marque du Marché",
  pack: { count: 1, size: { value: 25, unit: "kg" }, container: "sac" },
  specs: [],
  status,
  version: 1,
});

const form = (view: FormState["view"], fields: Partial<FormState> = {}): FormState => ({
  view,
  proposal: "cpr_riz_5kg",
  command: { key: KEY, sentFor: null },
  draft: { outcome: view, variant: "", reason: "" },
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

const accept = { outcome: "accept", variant: "", reason: "Nouveau format confirmé." } as const;
const match = { outcome: "match", variant: RICE_25, reason: "Même riz, même sac." } as const;

beforeEach(() => {
  called.mockReset();
});

describe("opening a decision's form", () => {
  it("makes a new key, not sent yet, for the form's own outcome", () => {
    const first = openForm("match", "cpr_riz_5kg");
    const second = openForm("match", "cpr_riz_5kg");
    expect(first).toMatchObject({
      view: "match",
      proposal: "cpr_riz_5kg",
      command: { sentFor: null },
      draft: { outcome: "match", variant: "", reason: "" },
    });
    expect(first.command.key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(first.command.key).not.toBe(second.command.key);
  });

  it("reads only the three forms from a button", () => {
    expect(["accept", "match", "reject"].map(formOf)).toEqual(["accept", "match", "reject"]);
    expect([undefined, "", "approve", "decide"].map(formOf)).toEqual([null, null, null, null]);
  });

  it("keeps a variant only for a match, and a reason clipped a little past the contract's length", () => {
    expect(draftOf("match", { variant: RICE_25, reason: "Même riz" })).toEqual({
      outcome: "match",
      variant: RICE_25,
      reason: "Même riz",
    });
    expect(draftOf("accept", { variant: RICE_25, reason: "Nouveau" })).toEqual({
      outcome: "accept",
      variant: "",
      reason: "Nouveau",
    });
    expect(draftOf("match", { variant: "../x", reason: 5 })).toEqual({ outcome: "match", variant: "", reason: "" });
    expect(draftOf("reject", { variant: "", reason: "x".repeat(700) }).reason).toHaveLength(600);
  });
});

describe("a decision", () => {
  it("sends the contract's body with the form's key, and shows the decision recorded on the API's clock", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: ACCEPTED, answeredAt: "2026-12-02T09:05:01Z" });
    const outcome = await decide(form("accept"), accept, "tok", undefined);
    expect(called).toHaveBeenCalledWith("decideCatalogProposal", {
      method: "post",
      path: "/v1/studio/catalog-proposals/cpr_riz_5kg/decisions",
      body: { outcome: "accept", reason: "Nouveau format confirmé." },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: { view: "recorded", record: ACCEPTED, at: `2${NB}décembre à 09:05` },
    });
  });

  it("names the variant for a match", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: { ...ACCEPTED, status: "matched" } });
    await decide(form("match"), match, "tok", "code=201");
    expect(called).toHaveBeenCalledWith(
      "decideCatalogProposal",
      expect.objectContaining({
        body: { outcome: "match", variant_id: RICE_25, reason: "Même riz, même sac." },
        mock: "code=201",
      }),
    );
  });

  it("isn't sent while it lacks something, and says what, keeping the key and the last search", async () => {
    const search = { q: "riz", results: [{ id: RICE_25, label: "Riz", line: "sac" }] };
    const state = stateIn(
      await decide(form("match", { search }), { outcome: "match", variant: "", reason: "" }, "tok", undefined),
    );
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      view: "match",
      missing: ["variant", "reason"],
      command: { key: KEY, sentFor: null },
      search,
    });
  });

  it("keeps the key for a retry of the same body, and makes a new one once the reason changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await decide(form("reject"), { ...accept, outcome: "reject" }, "tok", undefined));
    expect(first).toMatchObject({ view: "reject", problem: { kind: "unreachable" } });
    if (first.view !== "reject") throw new Error("still the form");
    expect(first.command.key).toBe(KEY);
    expect(first.command.sentFor).toMatch(/^[A-Za-z0-9_-]{43}$/u);

    const again = stateIn(await decide(first, { ...accept, outcome: "reject" }, "tok", undefined));
    if (again.view !== "reject") throw new Error("still the form");
    expect(again.command).toEqual(first.command);

    const edited = stateIn(await decide(again, { outcome: "reject", variant: "", reason: "Autre" }, "tok", undefined));
    if (edited.view !== "reject") throw new Error("still the form");
    expect(edited.command.key).not.toBe(KEY);
    expect(called.mock.calls.map(([, request]) => request.idempotencyKey)).toEqual([KEY, KEY, edited.command.key]);
  });

  it("shows a proposal decided meanwhile, read again, with the text typed kept for the record", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(await decide(form("match"), match, "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { view: "conflict", reason: "Même riz, même sac." },
    });
  });

  it("after an attempt that got no answer, says the decision found recorded may be the operator's own", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await decide(form("match"), match, "tok", undefined));
    expect(first).toMatchObject({ view: "match", unanswered: KEY, problem: { kind: "unreachable" } });
    if (first.view !== "match") throw new Error("still the form");
    // The reason edited, so a new key: its STATE_CONFLICT can't tell whose decision was recorded.
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await decide(first, { ...match, reason: "Même riz." }, "tok", undefined))).toEqual({
      view: "conflict",
      reason: "Même riz.",
      uncertain: true,
    });
  });

  it("settles the doubt with the same key's answer, and keeps it through other answers", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await decide(form("accept"), accept, "tok", undefined));
    if (first.view !== "accept") throw new Error("still the form");
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await decide(first, accept, "tok", undefined))).toEqual({
      view: "conflict",
      reason: accept.reason,
    });
    expect(stateIn(await decide(first, { ...accept, reason: "" }, "tok", undefined))).toMatchObject({
      unanswered: KEY,
      missing: ["reason"],
    });
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST", "reason"));
    expect(stateIn(await decide(first, { ...accept, reason: "Autre note" }, "tok", undefined))).toMatchObject({
      unanswered: KEY,
      problem: { kind: "refused" },
    });
  });

  it("keeps the doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = stateIn(await decide(form("accept"), accept, "tok", undefined));
    if (first.view !== "accept") throw new Error("still the form");
    expect(stateIn(await decide(first, accept, "tok", undefined))).toMatchObject({ unanswered: KEY });
  });

  it("keeps the form when the variant chosen left the catalog, dropping it and reading the proposal again", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND", "variant_id"));
    const other = { id: "var_riz_parfume_marque_du_marche_5kg", label: "Riz 5 kg", line: "" };
    const search = { q: "riz", results: [{ id: RICE_25, label: "Riz 25 kg", line: "" }, other] };
    const outcome = await decide(form("match", { search }), match, "tok", undefined);
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: {
        view: "match",
        proposal: "cpr_riz_5kg",
        command: { key: KEY, sentFor: expect.any(String) as unknown },
        draft: { ...match, variant: "" },
        search: { q: "riz", results: [other] },
        problem: { kind: "variantGone" },
      },
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND", "variant_id"));
    const failed = { q: "riz", results: null };
    expect(stateIn(await decide(form("match", { search: failed }), match, "tok", undefined))).toMatchObject({
      search: failed,
    });
  });

  it("says an acceptance an active variant already holds isn't recorded, keeping the form and its key, and reads the proposal again", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "outcome"));
    const outcome = await decide(form("accept"), accept, "tok", undefined);
    expect(outcome).toMatchObject({
      reread: true,
      state: { view: "accept", draft: accept, command: { key: KEY }, problem: { kind: "held" } },
    });
  });

  it("settles a doubt on the acceptance's own key when the catalog refuses it", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "outcome"));
    const state = stateIn(await decide(form("accept", { unanswered: KEY }), accept, "tok", undefined));
    expect(state).toMatchObject({ problem: { kind: "held" } });
    expect(state).not.toHaveProperty("unanswered");
  });

  it("names nothing held for a match refused naming outcome, nor for an acceptance refused naming another field", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "outcome"));
    expect(stateIn(await decide(form("match"), match, "tok", undefined))).toMatchObject({
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    expect(stateIn(await decide(form("accept"), accept, "tok", undefined))).toMatchObject({
      problem: { kind: "refused" },
    });
  });

  it("reads the page again when the proposal itself is gone (T7: as if it never existed)", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(await decide(form("accept"), accept, "tok", undefined)).toMatchObject({
      reread: true,
      state: { view: "accept", problem: { kind: "gone" } },
    });
  });

  it("shows the refusal without signing out, and ends the session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await decide(form("accept"), accept, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await decide(form("accept"), accept, "tok", undefined)).toEqual({ ended: true });
  });

  it("gives a refusal's reference, and a new key after IDEMPOTENCY_MISMATCH", async () => {
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST", "reason"));
    expect(stateIn(await decide(form("accept"), accept, "tok", undefined))).toMatchObject({
      problem: { kind: "refused", reference: "req_invalid_request" },
      command: { key: KEY },
    });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await decide(form("accept"), accept, "tok", undefined));
    if (state.view !== "accept") throw new Error("still the form");
    expect(state.command).toMatchObject({ sentFor: null });
    expect(state.command.key).not.toBe(KEY);
  });
});

describe("from an acceptance the catalog refused", () => {
  it("opens the match or the rejection with a new key and nothing typed, for the same proposal", () => {
    const refused = form("accept", { draft: accept, problem: { kind: "held" } });
    for (const view of ["match", "reject"] as const) {
      const state = instead(refused, view);
      expect(state).toMatchObject({ view, proposal: "cpr_riz_5kg", draft: { outcome: view, variant: "", reason: "" } });
      expect(state.command.sentFor).toBeNull();
      expect(state.command.key).not.toBe(KEY);
      expect(state).not.toHaveProperty("problem");
    }
  });

  it("keeps an earlier attempt in doubt, so a conflict can still say it may be the operator's own", () => {
    expect(instead(form("accept", { unanswered: "*" }), "match")).toMatchObject({ view: "match", unanswered: "*" });
    expect(instead(form("accept"), "reject")).not.toHaveProperty("unanswered");
  });
});

describe("looking for a variant to match", () => {
  const draft = { outcome: "match", variant: "", reason: "Même riz" } as const;

  it("asks the catalog's search with the words typed, keeps only active variants, and keeps the draft", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        items: [
          variant(RICE_25, "Riz parfumé · Marque du Marché · sac de 25 kg"),
          variant("var_riz_ancien", "Riz parfumé · ancien format", "archived"),
        ],
      },
    });
    const outcome = await findVariants(form("match"), draft, "  riz 25 kg ", undefined);
    expect(called).toHaveBeenCalledWith("searchVariants", {
      method: "get",
      path: "/v1/catalog/variants?q=riz+25+kg",
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      reread: false,
      state: {
        ...form("match"),
        draft,
        search: {
          q: "riz 25 kg",
          results: [{ id: RICE_25, label: "Riz parfumé · Marque du Marché · sac de 25 kg", line: `sac de 25${NB}kg` }],
        },
      },
    });
  });

  it("searches nothing for words outside the contract's 1 to 100 characters", async () => {
    for (const typed of ["", "   ", "x".repeat(101)]) {
      expect(stateIn(await findVariants(form("match"), draft, typed, undefined))).toEqual({ ...form("match"), draft });
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps the last results and the choice among them when nothing was searched", async () => {
    const search = { q: "riz", results: [{ id: RICE_25, label: "Riz", line: "sac" }] };
    const chosen = { ...draft, variant: RICE_25 };
    const from = form("match", { search, unanswered: KEY });
    expect(stateIn(await findVariants(from, chosen, "", undefined))).toEqual({ ...from, draft: chosen });
    expect(called).not.toHaveBeenCalled();
  });

  it("says when the search failed, keeping the words", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await findVariants(form("match"), draft, "riz", undefined))).toMatchObject({
      search: { q: "riz", results: null },
    });
  });
});

describe("the state the browser sends back", () => {
  const sent = {
    view: "match",
    proposal: "cpr_riz_5kg",
    command: { key: KEY, sentFor: null },
    draft: { outcome: "match", variant: RICE_25, reason: "Même riz" },
    search: { q: "riz", results: [{ id: RICE_25, label: "Riz", line: "sac" }] },
  };

  it("keeps a well-formed form, with its search", () => {
    expect(stateOf(sent)).toEqual(sent);
  });

  it("keeps an attempt in doubt only as a key or *", () => {
    expect(stateOf({ ...sent, unanswered: KEY })).toEqual({ ...sent, unanswered: KEY });
    expect(stateOf({ ...sent, unanswered: "*" })).toEqual({ ...sent, unanswered: "*" });
    expect(stateOf({ ...sent, unanswered: "maybe" })).toEqual(sent);
  });

  it("drops what a form may not carry, and keeps nothing it can't check", () => {
    expect(stateOf({ ...sent, missing: ["reason"], problem: { kind: "gone" } })).toEqual(sent);
    expect(stateOf({ ...sent, view: "accept", draft: { ...sent.draft, outcome: "accept", variant: "" } })).toEqual({
      view: "accept",
      proposal: "cpr_riz_5kg",
      command: sent.command,
      draft: { outcome: "accept", variant: "", reason: "Même riz" },
    });
    expect(stateOf({ ...sent, search: { q: "riz", results: [{ id: "../x", label: "", line: "" }] } })).toEqual({
      ...sent,
      search: undefined,
    });
  });

  it("is the proposal for anything malformed", () => {
    for (const value of [
      null,
      "match",
      { ...sent, view: "recorded" },
      { ...sent, proposal: "../studio" },
      { ...sent, command: { key: "x", sentFor: null } },
      { ...sent, draft: { ...sent.draft, outcome: "accept" } },
      { ...sent, view: "accept", draft: { ...sent.draft, outcome: "accept" } },
      { ...sent, draft: { ...sent.draft, reason: "x".repeat(601) } },
    ]) {
      expect(stateOf(value)).toEqual({ view: "proposal" });
    }
  });
});
