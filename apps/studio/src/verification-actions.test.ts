// S03's server actions (app/(studio)/boutiques/[id]/actions.ts), with Next's cache and navigation,
// the cookies, the sign-out and the API client replaced: the state the browser sends back is checked
// before it's used, every way back reads the dossier again, a decision goes out with the version its
// form opened with whatever the form sends (T54), and a session the API no longer takes is
// forgotten, the page sent to the sign-in.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { readDocumentLink, verificationStep } from "../app/(studio)/boutiques/[id]/actions.ts";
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

const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const SESSION = { access_token: "tok" } as never;
const DOSSIER = { view: "dossier", kept: null } as const;

const formData = (fields: Readonly<Record<string, string>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
};

const rejectForm = {
  view: "reject",
  verification: "ver_maison_awa",
  version: 4,
  command: { key: KEY, sentFor: null },
  draft: { decision: "reject", activities: [], items: [], reason: "" },
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionState).mockResolvedValue(SESSION);
  vi.mocked(mockCookie).mockResolvedValue(undefined);
});

describe("the way back to the dossier", () => {
  it("reads the dossier again, and keeps a conflict's reason with the form it was typed in", async () => {
    const kept = { reason: "Adresse introuvable", view: "reject", decision: "reject" };
    const state = await verificationStep(
      { view: "conflict", code: "VERSION_CONFLICT", kept },
      formData({ intent: "back" }),
    );
    expect(state).toEqual({ view: "dossier", kept });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps nothing from a step it can't check, and still reads the dossier again", async () => {
    for (const previous of [
      null,
      "conflict",
      { view: "conflict", kept: { reason: 5, view: "reject", decision: "reject" } },
      { view: "conflict", kept: { reason: "x".repeat(601), view: "reject", decision: "reject" } },
      { view: "conflict", reason: "the old shape" },
    ]) {
      expect(await verificationStep(previous, formData({ intent: "back" }))).toEqual(DOSSIER);
    }
    expect(refresh).toHaveBeenCalledTimes(5);
  });
});

describe("opening a form", () => {
  it("keeps the dossier and the version the page showed", async () => {
    const state = await verificationStep(
      DOSSIER,
      formData({ intent: "open", form: "decision", verification: "ver_maison_awa", version: "4" }),
    );
    expect(state).toMatchObject({ view: "decision", verification: "ver_maison_awa", version: 4 });
  });

  it("stays on the dossier when the form's fields aren't Studio's", async () => {
    for (const fields of [
      { form: "approve", verification: "ver_maison_awa", version: "4" },
      { form: "decision", verification: "../overview", version: "4" },
      { form: "decision", verification: "ver_maison_awa", version: "four" },
    ]) {
      expect(await verificationStep(DOSSIER, formData({ intent: "open", ...fields }))).toEqual(DOSSIER);
    }
  });

  it("sends a page without a session to the sign-in", async () => {
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(
      verificationStep(DOSSIER, formData({ intent: "open", form: "reject", verification: "ver_a", version: "1" })),
    ).rejects.toThrow("redirect /connexion");
  });
});

describe("sending a decision", () => {
  it("uses the version its form opened with, whatever version the form sends (T54)", async () => {
    vi.mocked(call).mockResolvedValueOnce({ ok: false, kind: "unreachable" });
    await verificationStep(
      rejectForm,
      formData({
        intent: "decide",
        decision: "reject",
        reason: "Adresse introuvable",
        version: "9",
        verification: "ver_x",
      }),
    );
    expect(vi.mocked(call).mock.calls[0]?.[1]).toMatchObject({
      path: "/v1/studio/verifications/ver_maison_awa/decisions",
      idempotencyKey: KEY,
      ifMatch: 4,
    });
  });

  it("forgets a session the API no longer takes, and the sign-in says so", async () => {
    vi.mocked(call).mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED", message: "", request_id: "req_1" } as never,
    });
    await expect(
      verificationStep(rejectForm, formData({ intent: "decide", decision: "reject", reason: "Adresse introuvable" })),
    ).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  it("does nothing for a decision sent from a step that isn't a form", async () => {
    const recorded = { view: "recorded", record: {}, at: "" };
    expect(await verificationStep(recorded, formData({ intent: "decide", reason: "x" }))).toBe(recorded);
    expect(call).not.toHaveBeenCalled();
  });
});

describe("reading a document", () => {
  it("answers the session's end with where the page goes, after forgetting it", async () => {
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    expect(await readDocumentLink("doc_1", "Motif")).toEqual({ kind: "ended", to: "/connexion" });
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
