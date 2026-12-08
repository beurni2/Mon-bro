// S03's steps on Studio's server (app/(studio)/boutiques/[id]/steps.ts), with the API client and the
// viewer's roles replaced: the decision's body, Idempotency-Key and If-Match (T54), what each answer
// the contract allows does to the page's state, the state the browser sends back, checked before
// it's used, and the document's short-lived link (T14).
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decide,
  draftOf,
  formOf,
  idOf,
  openForm,
  readDocument,
  stateOf,
  versionOf,
  type FormState,
  type Outcome,
  type VerificationState,
} from "../app/(studio)/boutiques/[id]/steps.ts";
import { call, type ApiResult, type VerificationBody } from "./api.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const DECIDED: VerificationBody = {
  id: "ver_comptoir_issa",
  status: "approved",
  merchant: {
    id: "mer_comptoir_issa",
    business_name: "Comptoir Issa",
    business_phone_suffix: "07",
    category_ids: ["cat_alimentation"],
    created_at: "2026-11-30T09:00:00Z",
  },
  branches: [],
  documents: [],
  permitted_activities: ["answer_requests"],
  requested_items: [],
  campaign_eligibility: { status: "not_started", missing: ["settlement_identity"] },
  history: [
    { status: "submitted", at: "2026-12-01T10:05:00Z", by: "merchant" },
    { status: "approved", at: "2026-12-02T09:05:00Z", by: "studio" },
  ],
  version: 3,
};

const deciding = (view: FormState["view"], draft: Partial<FormState["draft"]> = {}): FormState => ({
  view,
  command: { key: "key-first", sentFor: null },
  draft: { decision: "approve", activities: [], items: [], reason: "", ...draft },
});

const refusal = (status: number, code: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}` } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

const stateIn = (outcome: Outcome): VerificationState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

const approveDraft = { decision: "approve", activities: ["answer_requests"], items: [], reason: "" } as const;

beforeEach(() => {
  called.mockReset();
});

describe("opening a decision's form", () => {
  it("makes a new key, not sent yet, and starts from the form's first decision", () => {
    const first = openForm({ view: "dossier", reason: "" }, "decision");
    const second = openForm({ view: "dossier", reason: "" }, "decision");
    expect(first).toMatchObject({ view: "decision", command: { sentFor: null }, draft: { decision: "approve" } });
    if (first.view !== "decision" || second.view !== "decision") throw new Error("not a form");
    expect(first.command.key).not.toBe(second.command.key);
    expect(openForm({ view: "dossier", reason: "" }, "correction")).toMatchObject({
      draft: { decision: "request_information" },
    });
    expect(openForm({ view: "dossier", reason: "" }, "reject")).toMatchObject({ draft: { decision: "reject" } });
  });

  it("starts with the reason kept from a conflict (F44)", () => {
    expect(openForm({ view: "dossier", reason: "Adresse illisible" }, "reject")).toMatchObject({
      draft: { reason: "Adresse illisible" },
    });
  });
});

describe("a decision", () => {
  it("sends the contract's body with the key, and If-Match with the version read", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: DECIDED, answeredAt: "2026-12-02T09:05:01Z" });
    const outcome = await decide(deciding("decision"), approveDraft, "ver_comptoir_issa", 2, "tok", undefined);
    expect(called).toHaveBeenCalledWith("decideVerification", {
      method: "post",
      path: "/v1/studio/verifications/ver_comptoir_issa/decisions",
      body: { decision: "approve", permitted_activities: ["answer_requests"] },
      token: "tok",
      idempotencyKey: "key-first",
      ifMatch: 2,
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: { view: "recorded", record: DECIDED, at: "2\u00A0décembre à 09:05" },
    });
  });

  it("isn't sent while it lacks something, and says what", async () => {
    const state = stateIn(
      await decide(
        deciding("correction"),
        { ...approveDraft, decision: "request_information", activities: [] },
        "ver_a",
        2,
        "tok",
        undefined,
      ),
    );
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({ view: "correction", missing: ["items", "reason"] });
  });

  it("keeps its key for a retry of the same body, and changes it for an edited one (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const reject = { decision: "reject", activities: [], items: [], reason: "Adresse introuvable" } as const;
    const first = stateIn(await decide(deciding("reject", reject), reject, "ver_a", 2, "tok", undefined));
    if (first.view !== "reject") throw new Error("not the form");
    expect(first.problem).toEqual({ kind: "unreachable" });
    expect(first.command.key).toBe("key-first");
    const again = stateIn(await decide(first, reject, "ver_a", 2, "tok", undefined));
    if (again.view !== "reject") throw new Error("not the form");
    expect(again.command.key).toBe("key-first");
    const edited = stateIn(
      await decide(again, { ...reject, reason: "Façade introuvable" }, "ver_a", 2, "tok", undefined),
    );
    if (edited.view !== "reject") throw new Error("not the form");
    expect(edited.command.key).not.toBe("key-first");
    expect(called.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([
      "key-first",
      "key-first",
      edited.command.key,
    ]);
  });

  it("shows the conflict, with the reason kept and the dossier read again, for either code", async () => {
    for (const code of ["VERSION_CONFLICT", "STATE_CONFLICT"]) {
      called.mockResolvedValueOnce(refusal(409, code));
      const reject = { decision: "reject", activities: [], items: [], reason: "Adresse introuvable" } as const;
      const outcome = await decide(deciding("reject"), reject, "ver_a", 2, "tok", undefined);
      expect(outcome).toEqual({
        ended: false,
        reread: true,
        state: { view: "conflict", code, reason: "Adresse introuvable" },
      });
    }
  });

  it("shows the refused state with the viewer's roles, and ends the session on 401", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await decide(deciding("decision"), approveDraft, "ver_a", 2, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await decide(deciding("decision"), approveDraft, "ver_a", 2, "tok", undefined)).toEqual({ ended: true });
  });

  it("stays on its form for a dossier gone, a refusal with its reference, or a key the API refuses", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await decide(deciding("decision"), approveDraft, "ver_a", 2, "tok", undefined))).toMatchObject({
      view: "decision",
      problem: { kind: "gone" },
    });
    called.mockResolvedValueOnce(refusal(422, "VALIDATION_FAILED"));
    expect(stateIn(await decide(deciding("decision"), approveDraft, "ver_a", 2, "tok", undefined))).toMatchObject({
      view: "decision",
      problem: { kind: "refused", reference: "req_validation_failed" },
    });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await decide(deciding("decision"), approveDraft, "ver_a", 2, "tok", undefined));
    if (state.view !== "decision") throw new Error("not the form");
    expect(state.command).toMatchObject({ sentFor: null });
    expect(state.command.key).not.toBe("key-first");
  });
});

describe("what the browser sends back", () => {
  it("is a form with its key and draft, or the dossier; anything else is the dossier", () => {
    const form = deciding("decision", { activities: ["offer_plans"], reason: "Note" });
    expect(stateOf(form)).toEqual(form);
    expect(stateOf({ view: "dossier", reason: "Gardé" })).toEqual({ view: "dossier", reason: "Gardé" });
    for (const bad of [
      null,
      "decision",
      { ...form, view: "recorded" },
      { ...form, draft: { ...form.draft, decision: "reject" } },
      { ...form, draft: { ...form.draft, activities: ["everything"] } },
      { ...form, draft: { ...form.draft, reason: "x".repeat(601) } },
      { ...form, command: { key: "k".repeat(65), sentFor: null } },
    ]) {
      expect(stateOf(bad)).toEqual({ view: "dossier", reason: "" });
    }
  });

  it("names a form, an id and a version only as Studio writes them", () => {
    expect(formOf("reject")).toBe("reject");
    expect(formOf("approve")).toBeNull();
    expect(idOf("ver_comptoir_issa")).toBe("ver_comptoir_issa");
    expect(idOf("../studio/overview")).toBeNull();
    expect(versionOf("3")).toBe(3);
    for (const bad of ["0", "-1", "1.5", "", "1e3"]) expect(versionOf(bad)).toBeNull();
  });

  it("makes a draft its form allows: the form's own decisions, the contract's activities and items", () => {
    expect(
      draftOf("decision", {
        decision: "reject",
        activities: ["offer_plans", "everything", "answer_requests"],
        items: ["categories"],
        reason: "Note",
      }),
    ).toEqual({
      decision: "approve",
      activities: ["answer_requests", "offer_plans"],
      items: ["categories"],
      reason: "Note",
    });
    expect(draftOf("decision", { decision: "restrict", activities: [], items: [], reason: 3 })).toEqual({
      decision: "restrict",
      activities: [],
      items: [],
      reason: "",
    });
  });
});

describe("a document's link", () => {
  const LINK = {
    url: "https://storage.example.invalid/object/sign/private/doc_1?token=mock",
    expires_at: "2026-12-02T08:45:00Z",
    server_time: "2026-12-02T08:40:00Z",
  };

  it("asks with the trimmed reason and no key, and answers the link with its expiry in words", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: LINK });
    const outcome = await readDocument("doc_1", "  Vérifier l’identité  ", "tok", undefined);
    expect(called).toHaveBeenCalledWith("createDocumentReadUrl", {
      method: "post",
      path: "/v1/studio/documents/doc_1/read-urls",
      body: { reason: "Vérifier l’identité" },
      token: "tok",
      mock: undefined,
    });
    expect(outcome).toEqual({
      kind: "ready",
      url: LINK.url,
      expiresAt: LINK.expires_at,
      serverTime: LINK.server_time,
      until: "2\u00A0décembre à 08:45",
      at: "2\u00A0décembre à 08:40",
      reason: "Vérifier l’identité",
    });
  });

  it("isn't asked for without a reason", async () => {
    expect(await readDocument("doc_1", "   ", "tok", undefined)).toEqual({ kind: "missing" });
    expect(called).not.toHaveBeenCalled();
  });

  it("is never a link that isn't https", async () => {
    for (const url of ["http://storage.example.invalid/doc", "javascript:alert(1)", "not a url"]) {
      called.mockResolvedValueOnce({ ok: true, status: 200, data: { ...LINK, url } });
      expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({
        kind: "problem",
        problem: { kind: "unreachable" },
      });
    }
  });

  it("answers the refusal, a document gone, the session's end, and the service not answering", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({
      kind: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({ kind: "ended" });
    called.mockResolvedValueOnce(unreachable);
    expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({
      kind: "problem",
      problem: { kind: "unreachable" },
    });
  });
});
