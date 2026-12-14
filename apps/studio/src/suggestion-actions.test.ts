// S02's server action for a buyer's suggestion (app/(studio)/catalogue/suggestions/[id]/actions.ts;
// slice 4d), with Next's cache and navigation, the cookies, the sign-out and the API client replaced:
// the state the browser sends back is checked before it's used, every way back reads the page again,
// a form that no longer fits the step does nothing, and a session the API no longer takes is
// forgotten, the page sent to the sign-in.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { suggestionStep } from "../app/(studio)/catalogue/suggestions/[id]/actions.ts";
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

const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const SESSION = { access_token: "tok" } as never;
const SUGGESTION = "csg_telesahel_43ts";

const formData = (fields: Readonly<Record<string, string>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
};

const resolveForm = {
  view: "resolve",
  suggestion: SUGGESTION,
  command: { key: KEY, sentFor: null },
  draft: { outcome: "resolve", entry: "", message: "", reason: "" },
} as const;
const askForm = {
  ...resolveForm,
  view: "request_information",
  draft: { ...resolveForm.draft, outcome: "request_information" },
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue(SESSION);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

describe("a buyer's suggestion's forms", () => {
  it("go back to the suggestion read again, whatever the step sent", async () => {
    for (const previous of [null, resolveForm, { view: "recorded", record: {}, at: "" }]) {
      expect(await suggestionStep(previous, formData({ intent: "back" }))).toEqual({ view: "suggestion" });
    }
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("open a form only from the suggestion, for one of the three outcomes and a well-formed id", async () => {
    for (const view of ["resolve", "request_information", "reject"] as const) {
      const opened = await suggestionStep(
        { view: "suggestion" },
        formData({ intent: "open", form: view, suggestion: SUGGESTION, version: "3" }),
      );
      expect(opened).toMatchObject({ view, suggestion: SUGGESTION, draft: { outcome: view }, seen: 3 });
    }
    expect(
      await suggestionStep({ view: "suggestion" }, formData({ intent: "open", form: "approve", suggestion: "csg_x" })),
    ).toEqual({ view: "suggestion" });
    expect(
      await suggestionStep({ view: "suggestion" }, formData({ intent: "open", form: "reject", suggestion: "../x" })),
    ).toEqual({ view: "suggestion" });
    // A second press queued behind a form already open keeps what the page shows.
    expect(await suggestionStep(resolveForm, formData({ intent: "open", form: "reject", suggestion: "csg_x" }))).toBe(
      resolveForm,
    );
    expect(called).not.toHaveBeenCalled();
  });

  it("search Studio's catalog with the words typed and keep the draft, with the session's token and the mock's cookie", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { items: [] } });
    const state = await suggestionStep(
      resolveForm,
      formData({ intent: "search", suggestion: SUGGESTION, version: "3", q: "tele", entry: "", reason: "Même TV" }),
    );
    expect(called).toHaveBeenCalledWith(
      "listStudioCatalog",
      expect.objectContaining({ token: "tok", mock: "code=201" }),
    );
    expect(state).toMatchObject({ view: "resolve", draft: { reason: "Même TV" }, search: { q: "tele", results: [] } });
  });

  it("do nothing from a form sent for another suggestion than the step's, and search nothing but for a resolution", async () => {
    for (const intent of ["search", "decide"]) {
      const sent = formData({ intent, suggestion: "csg_autre", version: "3", q: "tele", entry: "var_x", reason: "x" });
      expect(await suggestionStep(resolveForm, sent)).toBe(resolveForm);
      expect(await suggestionStep(resolveForm, formData({ intent, version: "3", q: "tele", reason: "x" }))).toBe(
        resolveForm,
      );
    }
    expect(await suggestionStep(askForm, formData({ intent: "search", suggestion: SUGGESTION, q: "tele" }))).toBe(
      askForm,
    );
    expect(called).not.toHaveBeenCalled();
  });

  it("send a decision with the session's token at the version the form sent, and read the suggestion again on a conflict", async () => {
    called.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 409,
      error: { code: "VERSION_CONFLICT" } as never,
    });
    const state = await suggestionStep(
      askForm,
      formData({ intent: "decide", suggestion: SUGGESTION, version: "3", message: "Lequel ?", entry: "var_x" }),
    );
    expect(called).toHaveBeenCalledWith(
      "decideCatalogSuggestion",
      expect.objectContaining({
        path: `/v1/studio/catalog-suggestions/${SUGGESTION}/decisions`,
        token: "tok",
        ifMatch: 3,
        body: { outcome: "request_information", message: "Lequel ?" },
      }),
    );
    expect(state).toMatchObject({ view: "request_information", problem: { kind: "changed" } });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("send nothing without a version, reading the suggestion again; nothing from a step that isn't a form", async () => {
    const state = await suggestionStep(
      askForm,
      formData({ intent: "decide", suggestion: SUGGESTION, version: "", message: "Lequel ?" }),
    );
    expect(state).toMatchObject({ view: "request_information", problem: { kind: "noVersion" } });
    expect(refresh).toHaveBeenCalledTimes(1);
    const recorded = { view: "recorded", record: {}, at: "" };
    expect(await suggestionStep(recorded, formData({ intent: "decide", version: "3", reason: "x" }))).toBe(recorded);
    expect(called).not.toHaveBeenCalled();
  });

  it("forget a session the API no longer takes, and send the page to the sign-in", async () => {
    called.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED" } as never,
    });
    await expect(
      suggestionStep(
        resolveForm,
        formData({ intent: "decide", suggestion: SUGGESTION, version: "3", entry: "var_telesahel_43ts", reason: "x" }),
      ),
    ).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(
      suggestionStep(resolveForm, formData({ intent: "decide", suggestion: SUGGESTION, reason: "x" })),
    ).rejects.toThrow("redirect /connexion");
  });
});
