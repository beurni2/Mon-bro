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
  keptAfter,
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

const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";

const deciding = (
  view: FormState["view"],
  draft: Partial<FormState["draft"]> = {},
  verification = "ver_a",
): FormState => ({
  view,
  verification,
  version: 2,
  command: { key: KEY, sentFor: null },
  draft: { decision: "approve", activities: [], items: [], reason: "", ...draft },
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

const stateIn = (outcome: Outcome): VerificationState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

const approveDraft = {
  decision: "approve",
  activities: ["answer_requests"],
  items: [],
  reason: "Pièces conformes.",
} as const;

const DOSSIER = { view: "dossier", kept: null } as const;

beforeEach(() => {
  called.mockReset();
});

describe("opening a decision's form", () => {
  it("makes a new key, not sent yet, keeps the dossier and version shown, and starts from the form's first decision", () => {
    const first = openForm(DOSSIER, "decision", "ver_a", 4);
    const second = openForm(DOSSIER, "decision", "ver_a", 4);
    expect(first).toMatchObject({
      view: "decision",
      verification: "ver_a",
      version: 4,
      command: { sentFor: null },
      draft: { decision: "approve", reason: "" },
    });
    expect(first.command.key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(first.command.key).not.toBe(second.command.key);
    expect(openForm(DOSSIER, "correction", "ver_a", 4)).toMatchObject({ draft: { decision: "request_information" } });
    expect(openForm(DOSSIER, "reject", "ver_a", 4)).toMatchObject({ draft: { decision: "reject" } });
  });

  it("takes the reason kept from a conflict only into the form and decision it was typed in (F44)", () => {
    const restricted = {
      view: "dossier",
      kept: { reason: "Stock à vérifier", view: "decision", decision: "restrict" },
    } as const;
    expect(openForm(restricted, "decision", "ver_a", 5)).toMatchObject({
      draft: { decision: "restrict", reason: "Stock à vérifier" },
    });
    // An approval's internal note never lands in a field the shop reads.
    const note = { view: "dossier", kept: { reason: "Note interne", view: "decision", decision: "approve" } } as const;
    expect(openForm(note, "correction", "ver_a", 5)).toMatchObject({ draft: { reason: "" } });
    expect(openForm(note, "reject", "ver_a", 5)).toMatchObject({ draft: { reason: "" } });
  });
});

describe("a decision", () => {
  it("sends the contract's body with the key, and If-Match with the version the form opened with", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: DECIDED, answeredAt: "2026-12-02T09:05:01Z" });
    const outcome = await decide(deciding("decision", {}, "ver_comptoir_issa"), approveDraft, "tok", undefined);
    expect(called).toHaveBeenCalledWith("decideVerification", {
      method: "post",
      path: "/v1/studio/verifications/ver_comptoir_issa/decisions",
      body: { decision: "approve", permitted_activities: ["answer_requests"], reason: "Pièces conformes." },
      token: "tok",
      idempotencyKey: KEY,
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
        { ...approveDraft, decision: "request_information", activities: [], reason: "" },
        "tok",
        undefined,
      ),
    );
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      view: "correction",
      verification: "ver_a",
      version: 2,
      missing: ["items", "reason"],
    });
    // An approval asks for its note too (docs/plans/stage-1-web.md: a reason for every change).
    expect(
      stateIn(await decide(deciding("decision"), { ...approveDraft, reason: " " }, "tok", undefined)),
    ).toMatchObject({
      missing: ["reason"],
    });
  });

  it("keeps its key for a retry of the same body, and changes it for an edited one (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const reject = { decision: "reject", activities: [], items: [], reason: "Adresse introuvable" } as const;
    const first = stateIn(await decide(deciding("reject", reject), reject, "tok", undefined));
    if (first.view !== "reject") throw new Error("not the form");
    expect(first.problem).toEqual({ kind: "unreachable" });
    expect(first.command.key).toBe(KEY);
    const again = stateIn(await decide(first, reject, "tok", undefined));
    if (again.view !== "reject") throw new Error("not the form");
    expect(again.command.key).toBe(KEY);
    const edited = stateIn(await decide(again, { ...reject, reason: "Façade introuvable" }, "tok", undefined));
    if (edited.view !== "reject") throw new Error("not the form");
    expect(edited.command.key).not.toBe(KEY);
    expect(called.mock.calls.map(([, options]) => options.idempotencyKey)).toEqual([KEY, KEY, edited.command.key]);
  });

  it("shows the conflict, with the reason kept for its own form and the dossier read again, for either code", async () => {
    for (const code of ["VERSION_CONFLICT", "STATE_CONFLICT"]) {
      called.mockResolvedValueOnce(refusal(409, code));
      const reject = { decision: "reject", activities: [], items: [], reason: "Adresse introuvable" } as const;
      const outcome = await decide(deciding("reject"), reject, "tok", undefined);
      expect(outcome).toEqual({
        ended: false,
        reread: true,
        state: { view: "conflict", code, kept: { reason: "Adresse introuvable", view: "reject", decision: "reject" } },
      });
    }
  });

  it("keeps a decision that got no answer in doubt through a refusal of edited words, sent under another key", async () => {
    const reject = { decision: "reject", activities: [], items: [], reason: "Adresse introuvable" } as const;
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
    const lost = stateIn(await decide(deciding("reject", reject), reject, "tok", undefined));
    expect(lost).toMatchObject({ view: "reject", unanswered: KEY });
    if (lost.view !== "reject") throw new Error("not the form");
    const edited = { ...reject, reason: "Façade introuvable" };
    const refused = stateIn(await decide(lost, edited, "tok", undefined));
    expect(refused).toMatchObject({ view: "reject", unanswered: KEY, problem: { kind: "refused" } });
    // Without what the decision needs, nothing is sent, and the doubt stays.
    const empty = stateIn(await decide(lost, { ...reject, reason: "" }, "tok", undefined));
    expect(empty).toMatchObject({ unanswered: KEY, missing: ["reason"] });
  });

  it("after a decision in doubt, says a conflict may be the operator's own; a conflict to its own key settles it", async () => {
    const reject = { decision: "reject", activities: [], items: [], reason: "Adresse introuvable" } as const;
    const lost: FormState = {
      ...deciding("reject", reject),
      command: { key: KEY, sentFor: "A".repeat(43) },
      unanswered: KEY,
    };
    for (const code of ["VERSION_CONFLICT", "STATE_CONFLICT"]) {
      called.mockResolvedValueOnce(refusal(409, code));
      // Edited words: another key, so the decision in doubt may be what the dossier now shows.
      expect(stateIn(await decide(lost, { ...reject, reason: "Façade introuvable" }, "tok", undefined))).toEqual({
        view: "conflict",
        code,
        kept: { reason: "Façade introuvable", view: "reject", decision: "reject" },
        uncertain: true,
      });
    }
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const fresh = stateIn(await decide(deciding("reject", reject), reject, "tok", undefined));
    if (fresh.view !== "reject") throw new Error("not the form");
    // The same key answered with a conflict: that attempt made nothing (T54 returns a made one's receipt).
    expect(stateIn(await decide(fresh, reject, "tok", undefined))).not.toHaveProperty("uncertain");
  });

  it("puts a first decision throttled in no doubt, and keeps one through a throttle", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await decide(deciding("decision"), approveDraft, "tok", undefined));
    expect(throttled).toMatchObject({ view: "decision", problem: { kind: "refused" } });
    expect(throttled).not.toHaveProperty("unanswered");
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const lost = stateIn(await decide(deciding("decision"), approveDraft, "tok", undefined));
    if (lost.view !== "decision") throw new Error("not the form");
    expect(stateIn(await decide(lost, approveDraft, "tok", undefined))).toMatchObject({ unanswered: KEY });
  });

  it("shows the refused state with the viewer's roles, and ends the session on 401", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await decide(deciding("decision"), approveDraft, "tok", undefined))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await decide(deciding("decision"), approveDraft, "tok", undefined)).toEqual({ ended: true });
  });

  it("restricting while keeping all three activities isn't sent, and marks the activities", async () => {
    // The API refuses it (422 INVALID_REQUEST naming `permitted_activities`); without JavaScript
    // the form is sent anyway, so the step checks it before asking.
    const keepingAll = {
      ...approveDraft,
      decision: "restrict" as const,
      activities: ["answer_requests", "confirm_daily_prices", "offer_plans"] as const,
    };
    const state = stateIn(await decide(deciding("decision"), keepingAll, "tok", undefined));
    expect(called).not.toHaveBeenCalled();
    expect(state).toMatchObject({ view: "decision", missing: ["activities"] });
  });

  it("refused by the API for its activities all the same shows the refusal with its reference, key kept", async () => {
    // Only if the API's rule and Studio's drift apart: nothing was written, and the reference
    // lets an administrator look it up.
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "permitted_activities"));
    const restricting = { ...approveDraft, decision: "restrict" as const, activities: ["answer_requests" as const] };
    const state = stateIn(await decide(deciding("decision"), restricting, "tok", undefined));
    expect(state).toMatchObject({
      view: "decision",
      draft: restricting,
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
    if (state.view !== "decision") throw new Error("not the form");
    expect(state.command.key).toBe(called.mock.calls[0]?.[1]?.idempotencyKey);
  });

  it("stays on its form for a dossier gone, a refusal with its reference, or a key the API refuses", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await decide(deciding("decision"), approveDraft, "tok", undefined))).toMatchObject({
      view: "decision",
      problem: { kind: "gone" },
    });
    called.mockResolvedValueOnce(refusal(422, "VALIDATION_FAILED"));
    expect(stateIn(await decide(deciding("decision"), approveDraft, "tok", undefined))).toMatchObject({
      view: "decision",
      problem: { kind: "refused", reference: "req_validation_failed" },
    });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await decide(deciding("decision"), approveDraft, "tok", undefined));
    if (state.view !== "decision") throw new Error("not the form");
    expect(state.command).toMatchObject({ sentFor: null });
    expect(state.command.key).not.toBe(KEY);
  });
});

describe("what the browser sends back", () => {
  it("is a form with its dossier, version, key and draft, or the dossier; anything else is the dossier", () => {
    const form = deciding("decision", { activities: ["offer_plans"], reason: "Note" });
    expect(stateOf(form)).toEqual(form);
    const sent = { ...form, command: { key: KEY, sentFor: "A".repeat(43) } };
    expect(stateOf(sent)).toEqual(sent);
    expect(stateOf({ ...sent, unanswered: KEY })).toEqual({ ...sent, unanswered: KEY });
    expect(stateOf({ ...sent, unanswered: "*" })).toEqual({ ...sent, unanswered: "*" });
    expect(stateOf({ ...sent, unanswered: "key-first" })).toEqual(sent);
    const kept = { reason: "Gardé", view: "reject", decision: "reject" } as const;
    expect(stateOf({ view: "dossier", kept })).toEqual({ view: "dossier", kept });
    expect(stateOf({ view: "dossier", kept: { ...kept, decision: "approve" } })).toEqual(DOSSIER);
    for (const bad of [
      null,
      "decision",
      { ...form, view: "recorded" },
      { ...form, verification: "../overview" },
      { ...form, version: 0 },
      { ...form, version: "2" },
      { ...form, draft: { ...form.draft, decision: "reject" } },
      { ...form, draft: { ...form.draft, activities: ["everything"] } },
      { ...form, draft: { ...form.draft, reason: "x".repeat(601) } },
      { ...form, command: { key: "key-first", sentFor: null } },
      { ...form, command: { key: `${KEY}\r\nX-Injected: 1`, sentFor: null } },
      { ...form, command: { key: KEY, sentFor: "short" } },
    ]) {
      expect(stateOf(bad)).toEqual(DOSSIER);
    }
  });

  it("keeps a conflict's reason only when it names a form and a decision that form makes", () => {
    const kept = { reason: "Adresse introuvable", view: "reject", decision: "reject" };
    expect(keptAfter({ view: "conflict", code: "STATE_CONFLICT", kept })).toEqual(kept);
    for (const bad of [
      null,
      { view: "dossier", kept },
      { view: "conflict", kept: { ...kept, decision: "approve" } },
      { view: "conflict", kept: { ...kept, view: "everything" } },
      { view: "conflict", kept: { ...kept, reason: "x".repeat(601) } },
      { view: "conflict", kept: { ...kept, reason: 5 } },
    ]) {
      expect(keptAfter(bad)).toBeNull();
    }
  });

  it("names a form, an id and a version only as Studio writes them", () => {
    expect(formOf("reject")).toBe("reject");
    expect(formOf("approve")).toBeNull();
    expect(idOf("ver_comptoir_issa")).toBe("ver_comptoir_issa");
    expect(idOf("../studio/overview")).toBeNull();
    expect(versionOf("3")).toBe(3);
    expect(versionOf(3)).toBe(3);
    for (const bad of ["0", "-1", "1.5", "", "1e3", 0, 1.5, -2]) expect(versionOf(bad)).toBeNull();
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
