// The server action of a proposal's and a suggestion's forms
// (app/(studio)/catalogue/submission-actions.ts), with Next's cache and navigation, the cookies, the
// sign-out and the API client replaced: the state the browser sends back is checked before it's used,
// a form Studio doesn't write does nothing, only a button that confirms sends, and a session the API
// no longer takes is forgotten, the page sent to the sign-in.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { submissionStep } from "../app/(studio)/catalogue/submission-actions.ts";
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
const RECORD = { view: "record" } as const;

const formData = (fields: Readonly<Record<string, string>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    source: "shop",
    submission: "cpr_telesahel_43ts",
    version: "3",
    ...fields,
  })) {
    form.append(name, value);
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

describe("a submission's forms", () => {
  it("do nothing when they name no decision on a submission at a version", async () => {
    for (const fields of [
      { form: "accept" },
      { form: "resolve" },
      { form: "reject", submission: "../x" },
      { form: "reject", source: "everyone" },
      { form: "reject", version: "" },
    ]) {
      expect(await submissionStep(RECORD, formData({ step: "confirm", reason: "x", ...fields }))).toEqual(RECORD);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("show the check, or the words again, and send nothing, unless the button confirms", async () => {
    const typed = { form: "reject", reason: "Pas vendu ici." };
    for (const step of ["review", "", "decide"]) {
      expect(await submissionStep(RECORD, formData({ ...typed, step }))).toMatchObject({
        view: "reject",
        stage: "review",
        // Shown at this version: a page that moves to another before the send says so first.
        seen: 3,
        draft: { reason: "Pas vendu ici." },
      });
    }
    expect(await submissionStep(RECORD, formData({ ...typed, step: "edit" }))).toMatchObject({ stage: "edit" });
    expect(called).not.toHaveBeenCalled();
  });

  it("search Studio's catalog with the words typed and keep the draft; a form that chooses nothing searches nothing", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { items: [] } });
    const typed = { step: "search", q: "tele", as_described: "oui", reason: "Même TV" };
    expect(await submissionStep(RECORD, formData({ form: "match", ...typed }))).toMatchObject({
      view: "match",
      draft: { asDescribed: true, reason: "Même TV" },
      search: { q: "tele", results: [] },
    });
    expect(called).toHaveBeenCalledWith(
      "listStudioCatalog",
      expect.objectContaining({ token: "tok", mock: "code=201" }),
    );
    expect(await submissionStep(RECORD, formData({ form: "reject", ...typed }))).toMatchObject({ view: "reject" });
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("send a decision at the version the form sent, with only its own fields, and read it again on a conflict", async () => {
    called.mockResolvedValueOnce(refused(409, "VERSION_CONFLICT"));
    const state = await submissionStep(
      RECORD,
      formData({
        form: "request_information",
        step: "confirm",
        message: "Le Wi-Fi est-il intégré ?",
        entry: "var_x",
      }),
    );
    expect(called).toHaveBeenCalledWith(
      "decideCatalogSubmission",
      expect.objectContaining({
        token: "tok",
        ifMatch: 3,
        body: { outcome: "request_information", message: "Le Wi-Fi est-il intégré ?" },
      }),
    );
    expect(state).toMatchObject({ view: "request_information", problem: { kind: "changed" } });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("send a buyer's suggestion to its own operation", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: { status: "rejected" } });
    const sent = formData({
      source: "buyer",
      submission: "csg_telesahel_43ts",
      form: "reject",
      step: "confirm",
      reason: "Pas vendu ici.",
    });
    expect(await submissionStep(RECORD, sent)).toEqual({ view: "recorded", status: "rejected" });
    expect(called.mock.calls[0]?.[0]).toBe("decideCatalogSuggestion");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("forget a session the API no longer takes, and send the page to the sign-in", async () => {
    called.mockResolvedValueOnce(refused(401, "UNAUTHENTICATED"));
    const sent = formData({ form: "reject", step: "confirm", reason: "x" });
    await expect(submissionStep(RECORD, sent)).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(submissionStep(RECORD, sent)).rejects.toThrow("redirect /connexion");
  });
});
