// S03's server actions (app/(studio)/boutiques/[id]/actions.ts), with Next's cache and navigation, the
// cookies, the sign-out and the API client replaced: the state the browser sends back is checked before
// it's used, a form Studio doesn't write does nothing, only a button that confirms sends, a session the
// API no longer takes is forgotten, and a document's link is asked for with an id and a reason only.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { branchCheckStep, readDocumentLink, verificationStep } from "../app/(studio)/boutiques/[id]/actions.ts";
import { RECORD } from "../app/(studio)/boutiques/[id]/verification-form.ts";
import { call } from "./api.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { endSession } from "./sign-out.ts";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));
vi.mock("./cookies.ts", () => ({ sessionState: vi.fn(), mockCookie: vi.fn() }));
vi.mock("./sign-out.ts", () => ({ endSession: vi.fn() }));
vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["admin"])) }));

const { refresh } = await import("next/cache");
const called = vi.mocked(call);

const formData = (fields: Readonly<Record<string, string | readonly string[]>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ record: "ver_maison_awa", version: "3", ...fields })) {
    for (const one of typeof value === "string" ? [value] : value) form.append(name, one);
  }
  return form;
};
const refused = (status: number, code: string) =>
  ({ ok: false, kind: "error", status, error: { code } as never }) as const;

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

describe("a dossier's forms", () => {
  it("do nothing when they name no decision on a dossier at a version", async () => {
    for (const fields of [
      { form: "suspend" },
      { form: "reject", record: "../x" },
      { form: "reject", version: "" },
      { form: "" },
    ]) {
      expect(await verificationStep(RECORD, formData({ step: "confirm", reason: "x", ...fields }))).toEqual(RECORD);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("show the check, or the words again, and send nothing, unless the button confirms", async () => {
    const typed = { form: "reject", reason: "Adresse introuvable." };
    for (const step of ["review", "", "decide"]) {
      expect(await verificationStep(RECORD, formData({ ...typed, step }))).toMatchObject({
        view: "reject",
        stage: "review",
        draft: { reason: "Adresse introuvable." },
      });
    }
    expect(await verificationStep(RECORD, formData({ ...typed, step: "edit" }))).toMatchObject({ stage: "edit" });
    expect(called).not.toHaveBeenCalled();
  });

  it("send a decision at the version the form sent, with only its own fields, and read it again on a conflict", async () => {
    called.mockResolvedValueOnce(refused(409, "VERSION_CONFLICT"));
    const sent = formData({
      form: "restrict",
      step: "confirm",
      activity: ["offer_plans", "answer_requests", "everything"],
      item: "branch_photo",
      reason: "Stock à vérifier.",
    });
    expect(await verificationStep(RECORD, sent)).toMatchObject({ view: "restrict", problem: { kind: "changed" } });
    expect(called).toHaveBeenCalledWith(
      "decideVerification",
      expect.objectContaining({
        token: "tok",
        mock: "code=201",
        ifMatch: 3,
        body: {
          decision: "restrict",
          permitted_activities: ["answer_requests", "offer_plans"],
          reason: "Stock à vérifier.",
        },
      }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("read the dossier again once a decision is recorded", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: {} });
    const sent = formData({ form: "reject", step: "confirm", reason: "Adresse introuvable." });
    expect(await verificationStep(RECORD, sent)).toEqual({ view: "recorded", step: "reject" });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("forget a session the API no longer takes, and send the page to the sign-in", async () => {
    called.mockResolvedValueOnce(refused(401, "UNAUTHENTICATED"));
    const sent = formData({ form: "reject", step: "confirm", reason: "x" });
    await expect(verificationStep(RECORD, sent)).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(verificationStep(RECORD, sent)).rejects.toThrow("redirect /connexion");
  });
});

describe("an address's own forms (FQ146)", () => {
  it("send its decision to its own check, and take no restriction, no activity and no owner's name", async () => {
    const own = { record: "br_awa_pissy", step: "confirm", activity: "offer_plans", owner: "Awa", reason: "Conforme." };
    for (const form of ["restrict", "owner_name", ""]) {
      expect(await branchCheckStep(RECORD, formData({ ...own, form }))).toEqual(RECORD);
    }
    expect(called).not.toHaveBeenCalled();
    called.mockResolvedValueOnce({ ok: true, status: 201, data: {} });
    expect(await branchCheckStep(RECORD, formData({ ...own, form: "approve" }))).toEqual({
      view: "recorded",
      step: "approve",
    });
    expect(called).toHaveBeenCalledWith(
      "decideBranchCheck",
      expect.objectContaining({
        path: "/v1/studio/branch-checks/br_awa_pissy/decisions",
        ifMatch: 3,
        body: { decision: "approve", reason: "Conforme." },
      }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("reading a document", () => {
  it("answers the session's end with where the page goes, after forgetting it", async () => {
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    expect(await readDocumentLink("doc_1", "Motif")).toEqual({ kind: "ended", to: "/connexion?motif=session" });
    vi.mocked(call).mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED", message: "", request_id: "req_1" } as never,
    });
    expect(await readDocumentLink("doc_1", "Motif")).toEqual({ kind: "ended", to: "/connexion?motif=session" });
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  it("asks nothing for an id or a reason that isn't Studio's", async () => {
    expect(await readDocumentLink("../overview", "Motif")).toEqual({ kind: "gone" });
    expect(await readDocumentLink("doc_1", 5)).toEqual({ kind: "gone" });
    expect(call).not.toHaveBeenCalled();
  });
});
