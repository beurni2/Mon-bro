// S03's steps on Studio's server (app/(studio)/boutiques/[id]/steps.ts) and its forms
// (./verification-form.ts), with the API client and the viewer's roles replaced: the decision's body,
// Idempotency-Key and If-Match (T54), what each answer the contract allows does to the page's state,
// the state the browser sends back, checked before it's used, and a document's short-lived link (T14).
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decide,
  draftOf,
  idOf,
  readDocument,
  stateOf,
  stepOf,
  versionOf,
  type Outcome,
} from "../app/(studio)/boutiques/[id]/steps.ts";
import {
  formFor,
  RECORD,
  review,
  type VerificationForm,
  type VerificationState,
} from "../app/(studio)/boutiques/[id]/verification-form.ts";
import { call, type ApiResult } from "./api.ts";
import { blankDraft, type Draft } from "./verification.ts";
import { viewerRoles } from "./viewer.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const roles = vi.mocked(viewerRoles);
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const OTHER = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

const approving: Draft = {
  decision: "approve",
  activities: ["answer_requests"],
  items: [],
  owner: "",
  reason: "Pièces conformes.",
};
const rejecting: Draft = { decision: "reject", activities: [], items: [], owner: "", reason: "Adresse introuvable." };
const naming: Draft = {
  decision: "owner_name",
  activities: [],
  items: [],
  owner: "Awa Exemple",
  reason: "Lu sur la carte.",
};

const formOf = (draft: Draft, more: Partial<VerificationForm> = {}): VerificationForm => ({
  view: draft.decision,
  id: "ver_a",
  command: { key: KEY, sentFor: null },
  draft,
  ...more,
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
const recorded = (status: string) => ({ ok: true, status: 201, data: { status } as never }) satisfies ApiResult<never>;

const send = (form: VerificationForm, version = 2) => decide(form, version, "tok", undefined);
const stateIn = (outcome: Outcome): VerificationState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
/** The form a step left, for the next one. */
const left = async (form: VerificationForm, version = 2): Promise<VerificationForm> => {
  const state = stateIn(await send(form, version));
  if (!("draft" in state)) throw new Error("not a form");
  return state;
};
const keys = () => called.mock.calls.map(([, options]) => options.idempotencyKey);

beforeEach(() => {
  called.mockReset();
});

describe("a decision's form", () => {
  it("names its decision, its dossier and its version only as the page writes them", () => {
    expect(stepOf("restrict")).toBe("restrict");
    expect(stepOf("owner_name")).toBe("owner_name");
    for (const bad of [undefined, "decision", "suspend", ["approve"]]) expect(stepOf(bad)).toBeNull();
    expect(idOf("ver_comptoir_issa")).toBe("ver_comptoir_issa");
    expect(idOf("../studio/overview")).toBeNull();
    expect(versionOf("3")).toBe(3);
    for (const bad of ["0", "-1", "1.5", "", "1e3", 3, null]) expect(versionOf(bad)).toBeNull();
  });

  it("keeps each field only for the form that takes it, in the contract's order, and a text clipped a little past its length", () => {
    const sent = {
      activities: ["offer_plans", "everything", "answer_requests"],
      items: ["branch_photo", "everything", "branch_zone", "branch_address"],
      owner: "Awa Exemple",
      reason: "Note",
    };
    for (const decision of ["approve", "restrict"] as const) {
      expect(draftOf(decision, sent)).toEqual({
        decision,
        activities: ["answer_requests", "offer_plans"],
        items: [],
        owner: decision === "approve" ? "Awa Exemple" : "",
        reason: "Note",
      });
    }
    expect(draftOf("owner_name", sent)).toEqual({ ...naming, reason: "Note" });
    expect(draftOf("owner_name", { ...sent, owner: null }).owner).toBe("");
    expect(draftOf("request_information", sent)).toEqual({
      decision: "request_information",
      activities: [],
      items: ["branch_address", "branch_zone", "branch_photo"],
      owner: "",
      reason: "Note",
    });
    expect(draftOf("reject", { ...sent, reason: 3 })).toEqual({ ...rejecting, reason: "" });
    expect(draftOf("reject", { ...sent, reason: "x".repeat(900) }).reason).toHaveLength(600);
  });

  it("shows what's to confirm, or what it lacks; its words again to change them; nothing is sent", () => {
    expect(review(formOf(approving), "review")).toEqual({ ...formOf(approving), stage: "review" });
    expect(review(formOf({ ...approving, activities: [], reason: " " }), "review")).toMatchObject({
      missing: ["activities", "reason"],
    });
    // Keeping all three is an approval: the API refuses it as a restriction.
    const all = ["answer_requests", "confirm_daily_prices", "offer_plans"] as const;
    expect(review(formOf({ ...approving, decision: "restrict", activities: all }), "review")).toMatchObject({
      missing: ["activities"],
    });
    expect(review(formOf(approving), "edit")).toEqual({ ...formOf(approving), stage: "edit" });
    expect(called).not.toHaveBeenCalled();
  });

  it("stands on its own key and the dossier's doubt, whichever form came before; on another dossier's, nothing", () => {
    const from = formOf(rejecting, { unanswered: KEY, problem: { kind: "unreachable" } });
    expect(formFor(from, "reject", "ver_a", rejecting)).toEqual(formOf(rejecting, { unanswered: KEY }));
    expect(formFor(from, "approve", "ver_a", approving)).toEqual({
      view: "approve",
      id: "ver_a",
      draft: approving,
      others: { reject: from.command },
      unanswered: KEY,
    });
    // Back to the first form, by way of another that was sent too: each has its own key again.
    const between = { ...formFor(from, "approve", "ver_a", approving), command: { key: OTHER, sentFor: null } };
    expect(formFor(between, "reject", "ver_a", rejecting)).toEqual(
      formOf(rejecting, { unanswered: KEY, others: { approve: { key: OTHER, sentFor: null } } }),
    );
    expect(formFor(from, "reject", "ver_b", rejecting)).toEqual({ view: "reject", id: "ver_b", draft: rejecting });
    expect(formFor(RECORD, "reject", "ver_a", rejecting)).toEqual({ view: "reject", id: "ver_a", draft: rejecting });
  });
});

describe("a decision sent", () => {
  it("is the contract's body at the version read, with its key, and says what was recorded", async () => {
    called.mockResolvedValueOnce(recorded("approved"));
    expect(await send(formOf(approving), 3)).toEqual({
      ended: false,
      reread: true,
      state: { view: "recorded", step: "approve" },
    });
    expect(called).toHaveBeenCalledWith("decideVerification", {
      method: "post",
      path: "/v1/studio/verifications/ver_a/decisions",
      body: { decision: "approve", permitted_activities: ["answer_requests"], reason: "Pièces conformes." },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 3,
      mock: undefined,
    });
  });

  it("sends each decision's own fields, and makes its key at its first send", async () => {
    called.mockResolvedValue(recorded("restricted"));
    await send({ view: "restrict", id: "ver_a", draft: { ...approving, decision: "restrict" } });
    await send(
      formOf({
        decision: "request_information",
        activities: [],
        items: ["branch_photo"],
        owner: "",
        reason: "La façade ?",
      }),
    );
    await send(formOf(rejecting));
    expect(called.mock.calls.map(([, options]) => options.body)).toEqual([
      { decision: "restrict", permitted_activities: ["answer_requests"], reason: "Pièces conformes." },
      { decision: "request_information", requested_items: ["branch_photo"], reason: "La façade ?" },
      { decision: "reject", reason: "Adresse introuvable." },
    ]);
    expect(keys()[0]).toMatch(/^[0-9a-f-]{36}$/u);
    expect(keys()[0]).not.toBe(KEY);
  });

  it("carries the owner's name with an approval, or by itself, to an address of its own", async () => {
    called.mockResolvedValueOnce(recorded("approved")).mockResolvedValueOnce(recorded("restricted"));
    await send(formOf({ ...approving, owner: "Awa Exemple" }));
    expect(stateIn(await send(formOf(naming), 5))).toEqual({ view: "recorded", step: "owner_name" });
    expect(
      called.mock.calls.map(([operation, { path, body, ifMatch }]) => ({ operation, path, body, ifMatch })),
    ).toEqual([
      {
        operation: "decideVerification",
        path: "/v1/studio/verifications/ver_a/decisions",
        body: {
          decision: "approve",
          permitted_activities: ["answer_requests"],
          owner_name: "Awa Exemple",
          reason: "Pièces conformes.",
        },
        ifMatch: 2,
      },
      {
        operation: "recordVerifiedOwnerName",
        path: "/v1/studio/verifications/ver_a/owner-name",
        body: { owner_name: "Awa Exemple", reason: "Lu sur la carte." },
        ifMatch: 5,
      },
    ]);
  });

  it("isn't sent while it lacks something, and says what, keeping its key and what is in doubt", async () => {
    const form = formOf({ ...rejecting, reason: " " }, { unanswered: OTHER });
    expect(stateIn(await send(form))).toEqual({ ...form, missing: ["reason"] });
    // Without the page's scripts, a restriction that keeps all three is sent anyway: checked first.
    const all = ["answer_requests", "confirm_daily_prices", "offer_plans"] as const;
    expect(stateIn(await send(formOf({ ...approving, decision: "restrict", activities: all })))).toMatchObject({
      missing: ["activities"],
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps the key for a retry of the same body at the same version, and makes a new one once either changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const lost = await left(formOf(rejecting));
    expect(lost).toMatchObject({ problem: { kind: "unreachable" }, unanswered: KEY, command: { key: KEY } });
    const again = await left(lost);
    const edited = await left({ ...again, draft: { ...rejecting, reason: "Façade introuvable." } });
    await left(edited, 3);
    const [first, second, third, fourth] = keys();
    expect([first, second]).toEqual([KEY, KEY]);
    expect(third).not.toBe(KEY);
    expect(fourth).not.toBe(third);
  });

  it("reads a dossier changed or decided meanwhile again, keeping what was typed in its own form, with no key left", async () => {
    for (const code of ["VERSION_CONFLICT", "STATE_CONFLICT"]) {
      called.mockResolvedValueOnce(refusal(409, code));
      expect(await send(formOf(approving))).toEqual({
        ended: false,
        reread: true,
        state: { view: "approve", id: "ver_a", draft: approving, problem: { kind: "changed" } },
      });
    }
  });

  it("keeps an attempt that got no answer in doubt through another key's refusal or conflict; its own key's answer settles it", async () => {
    const doubtful = formOf(rejecting, { unanswered: OTHER });
    for (const answer of [refusal(422, "INVALID_REQUEST"), refusal(409, "STATE_CONFLICT")]) {
      called.mockResolvedValueOnce(answer);
      expect(await left(doubtful)).toMatchObject({ unanswered: OTHER });
    }
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    // The same key answered with a conflict: that attempt made nothing (T54 returns a made one's receipt).
    expect(await left(await left(formOf(rejecting)))).not.toHaveProperty("unanswered");
  });

  it("keeps the doubt through a throttle, which comes before the key; a first attempt throttled leaves none", async () => {
    called.mockResolvedValue(refusal(429, "RATE_LIMITED"));
    const throttled = await left(formOf(rejecting));
    expect(throttled).toMatchObject({ problem: { kind: "refused", reference: "req_rate_limited" } });
    expect(throttled).not.toHaveProperty("unanswered");
    expect(await left({ ...throttled, unanswered: KEY })).toMatchObject({ unanswered: KEY });
  });

  it("says at its field a text the API refused, and any other refusal by its reference, the key kept", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    expect(await left(formOf(rejecting))).toMatchObject({ missing: ["reason"], problem: { kind: "refused" } });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "owner_name"));
    expect(await left(formOf(naming))).toMatchObject({ missing: ["owner"], problem: { kind: "refused" } });
    // Only if the API's rule on activities and Studio's drift apart.
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "permitted_activities"));
    const refused = await left(formOf(approving));
    expect(refused).toMatchObject({
      command: { key: KEY },
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
    expect(refused).not.toHaveProperty("missing");
  });

  it("keeps nothing of a dossier that is gone (T7: as if it never existed), but the doubt", async () => {
    called.mockResolvedValue(refusal(404, "NOT_FOUND"));
    expect(await send(formOf(rejecting))).toEqual({ ended: false, reread: false, state: { view: "gone" } });
    expect(stateIn(await send(formOf(rejecting, { unanswered: OTHER })))).toEqual({
      view: "gone",
      unanswered: OTHER,
    });
  });

  it("sends the same words under the same key after another form was sent, whose own key stays apart", async () => {
    called.mockResolvedValue(unreachable);
    const first = await left(formOf(rejecting));
    const asked = await left(
      formFor(first, "request_information", "ver_a", {
        decision: "request_information",
        activities: [],
        items: ["branch_photo"],
        owner: "",
        reason: "La façade ?",
      }),
    );
    const again = await left(formFor(stateOf(asked), "reject", "ver_a", rejecting));
    await send(formFor(again, "reject", "ver_a", { ...rejecting, reason: "Autre motif." }));
    const [one, two, three, four] = keys();
    expect(three).toBe(one);
    expect(new Set([one, two, four]).size).toBe(3);
    // A form refused for want of a field keeps them too.
    const lacking = await left(formFor(first, "approve", "ver_a", { ...approving, reason: "" }));
    expect(formFor(stateOf(lacking), "reject", "ver_a", rejecting).command).toEqual(first.command);
  });

  it("shows the refusal without signing out, the dossier read again, and ends the session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    const outcome = await send(formOf(rejecting, { unanswered: OTHER }));
    expect(outcome).toMatchObject({ reread: true });
    expect(stateIn(outcome)).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
      unanswered: OTHER,
    });
    // Support reads the dossier, but never writes the owner's name down.
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await send(formOf(naming)))).toEqual({
      view: "refused",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await send(formOf(rejecting))).toEqual({ ended: true });
  });

  it.each([[["finance" as const]], [null]])(
    "closes a dossier the operator no longer reads, their roles %j: nothing read again, an earlier send under the same key still in doubt",
    async (held) => {
      roles.mockResolvedValueOnce(held);
      called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
      expect(await send(formOf(rejecting, { unanswered: KEY }))).toEqual({
        ended: false,
        reread: false,
        state: { view: "refused", roles: held, reference: "req_forbidden", unanswered: KEY, closed: true },
      });
    },
  );

  it("after IDEMPOTENCY_MISMATCH, keeps the key in doubt (a decision was made under it), reads again and makes a new key", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const outcome = await send(formOf(rejecting));
    expect(outcome).toMatchObject({
      reread: true,
      state: { view: "reject", unanswered: KEY, command: { sentFor: null }, problem: { kind: "refused" } },
    });
    expect(stateIn(outcome)).not.toMatchObject({ command: { key: KEY } });
  });
});

describe("an address's own check (FQ146)", () => {
  const approve: Draft = { ...approving, activities: [], reason: "Adresse conforme." };
  const from = formOf(approve, { id: "br_awa_pissy", of: "branch" });

  it("is answered at its own address, with its key and the version read, and nothing of the shop's file", async () => {
    called.mockResolvedValueOnce(recorded("approved"));
    expect(await send(from, 4)).toEqual({
      ended: false,
      reread: true,
      state: { view: "recorded", step: "approve" },
    });
    expect(called).toHaveBeenCalledWith("decideBranchCheck", {
      method: "post",
      path: "/v1/studio/branch-checks/br_awa_pissy/decisions",
      body: { decision: "approve", reason: "Adresse conforme." },
      token: "tok",
      idempotencyKey: KEY,
      ifMatch: 4,
      mock: undefined,
    });
  });

  it("stays its own from one step to the next: its check, what it lacks, a send with no answer, the browser's return", async () => {
    expect(review(from, "review")).toEqual({ ...from, stage: "review" });
    expect(review({ ...from, draft: blankDraft("approve") }, "review")).toMatchObject({ missing: ["reason"] });
    called.mockResolvedValueOnce(unreachable);
    const lost = await left(from);
    expect(lost).toMatchObject({ of: "branch", unanswered: KEY, problem: { kind: "unreachable" } });
    const back = stateOf(lost);
    expect(back).toMatchObject({ view: "approve", id: "br_awa_pissy", of: "branch", unanswered: KEY });
    expect(formFor(back, "reject", "br_awa_pissy", rejecting, "branch")).toMatchObject({
      of: "branch",
      others: { approve: { key: KEY } },
      unanswered: KEY,
    });
    // A shop's file under the same id would be another record: nothing carries over.
    expect(formFor(back, "reject", "br_awa_pissy", rejecting)).toEqual({
      view: "reject",
      id: "br_awa_pissy",
      draft: rejecting,
    });
  });

  it("takes neither a restriction nor the owner's name", () => {
    expect(stepOf("approve", "branch")).toBe("approve");
    for (const step of ["restrict", "owner_name"]) {
      expect(stepOf(step, "branch")).toBeNull();
      expect(stateOf({ ...from, view: step })).toEqual(RECORD);
    }
    expect(
      draftOf(
        "approve",
        { activities: ["offer_plans"], items: ["branch_photo"], owner: "Awa", reason: "Oui" },
        "branch",
      ),
    ).toEqual({ ...blankDraft("approve"), reason: "Oui" });
    // Nothing of the shop itself is asked of one address.
    const items = ["business_name", "identity_document", "branch_hours", "branch_zone", "branch_photo"];
    expect(
      draftOf("request_information", { activities: [], items, owner: "", reason: "La façade ?" }, "branch"),
    ).toEqual({
      ...blankDraft("request_information"),
      items: ["branch_zone", "branch_hours", "branch_photo"],
      reason: "La façade ?",
    });
  });

  it("closes for an operator who no longer reads it", async () => {
    roles.mockResolvedValueOnce(["finance"]);
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await send(from)).toMatchObject({ reread: false, state: { view: "refused", closed: true } });
  });
});

describe("what the browser sends back", () => {
  const sent = formOf(rejecting, { command: { key: KEY, sentFor: "A".repeat(43) }, unanswered: OTHER });

  it("keeps the dossier, the key and the doubt; the words come from the form, never from here", () => {
    expect(stateOf({ ...sent, problem: { kind: "unreachable" }, stage: "review", missing: ["reason"] })).toEqual({
      ...sent,
      draft: { ...rejecting, reason: "" },
    });
    expect(stateOf({ ...sent, unanswered: "*" })).toMatchObject({ unanswered: "*" });
    // Another form's key, when it's one: nothing else of what the browser sent back.
    expect(
      stateOf({ ...sent, others: { approve: { key: OTHER, sentFor: null }, restrict: { key: "x" }, x: sent.command } }),
    ).toMatchObject({ others: { approve: { key: OTHER, sentFor: null } } });
    for (const bad of [undefined, null, "approve", {}, { restrict: { key: "x", sentFor: null } }]) {
      expect(stateOf({ ...sent, others: bad })).not.toHaveProperty("others");
    }
  });

  it("drops a key or a doubt it can't check, and is the record's for anything that names no decision on a dossier", () => {
    for (const bad of [
      { key: "key-first", sentFor: null },
      { key: `${KEY}\r\nX-Injected: 1`, sentFor: null },
      { key: KEY, sentFor: "short" },
      null,
    ]) {
      expect(stateOf({ ...sent, command: bad, unanswered: "key-first" })).toEqual({
        view: "reject",
        id: "ver_a",
        draft: { ...rejecting, reason: "" },
      });
    }
    for (const bad of [null, "reject", RECORD, { ...sent, view: "recorded" }, { ...sent, id: "../overview" }]) {
      expect(stateOf(bad)).toEqual(RECORD);
    }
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
    });
  });

  it("isn't asked for without a reason", async () => {
    expect(await readDocument("doc_1", "   ", "tok", undefined)).toEqual({ kind: "missing" });
    expect(called).not.toHaveBeenCalled();
  });

  it("is never a link that isn't https", async () => {
    for (const url of ["http://storage.example.invalid/doc", "javascript:alert(1)", "not a url"]) {
      called.mockResolvedValueOnce({ ok: true, status: 200, data: { ...LINK, url } });
      expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({ kind: "unreachable" });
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
    expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({ kind: "unreachable" });
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(await readDocument("doc_1", "Motif", "tok", undefined)).toEqual({
      kind: "failed",
      reference: "req_rate_limited",
    });
  });
});
