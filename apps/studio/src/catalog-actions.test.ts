// S02's server actions (app/(studio)/catalogue/[id]/actions.ts and fusion/actions.ts), with Next's
// cache and navigation, the cookies, the sign-out and the API client replaced: the state the browser
// sends back is checked before it's used, every way back reads the page again, a form that no
// longer fits the step does nothing, and a session the API no longer takes is forgotten, the page
// sent to the sign-in.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { proposalStep } from "../app/(studio)/catalogue/[id]/actions.ts";
import { mergeStep } from "../app/(studio)/catalogue/fusion/actions.ts";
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

const formData = (fields: Readonly<Record<string, string | readonly string[]>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const one of typeof value === "string" ? [value] : value) form.append(name, one);
  }
  return form;
};

const matchForm = {
  view: "match",
  proposal: "cpr_telesahel_43ts",
  command: { key: KEY, sentFor: null },
  draft: { outcome: "match", variant: "", asDescribed: false, message: "", reason: "" },
} as const;
const askForm = {
  ...matchForm,
  view: "request_information",
  draft: { ...matchForm.draft, outcome: "request_information" },
} as const;

const preview = {
  view: "preview",
  preview: {
    body: {
      preview_id: "vmp_tv_duplicate",
      source: { id: "var_smart_tv_43_doublon", label: "TV intelligente 43 pouces" },
      target: { id: "var_smart_tv_43", label: "Smart TV 43 pouces" },
      affected: { branches: 1, stock_lines: 1, units: 2 },
      expires_at: "2026-12-02T09:10:00Z",
      server_time: "2026-12-02T08:40:00Z",
    },
    at: "2 décembre à 08:40",
  },
  command: { key: KEY, sentFor: null },
  reason: "",
  checks: [],
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue(SESSION);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

const PROPOSAL = "cpr_telesahel_43ts";

describe("a proposal's forms", () => {
  it("go back to the proposal read again, whatever the step sent", async () => {
    for (const previous of [null, matchForm, { view: "recorded", record: {}, at: "" }]) {
      expect(await proposalStep(previous, formData({ intent: "back" }))).toEqual({ view: "proposal" });
    }
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("open a form only from the proposal, for one of the four outcomes and a well-formed id", async () => {
    for (const view of ["approve", "match", "request_information", "reject"] as const) {
      const opened = await proposalStep(
        { view: "proposal" },
        formData({ intent: "open", form: view, proposal: "cpr_telesahel_43ts", version: "3" }),
      );
      expect(opened).toMatchObject({ view, proposal: "cpr_telesahel_43ts", draft: { outcome: view }, seen: 3 });
    }
    expect(
      await proposalStep({ view: "proposal" }, formData({ intent: "open", form: "accept", proposal: "cpr_x" })),
    ).toEqual({ view: "proposal" });
    expect(
      await proposalStep({ view: "proposal" }, formData({ intent: "open", form: "reject", proposal: "../x" })),
    ).toEqual({ view: "proposal" });
    // A second press queued behind a form already open keeps what the page shows.
    expect(await proposalStep(matchForm, formData({ intent: "open", form: "reject", proposal: "cpr_x" }))).toBe(
      matchForm,
    );
    expect(called).not.toHaveBeenCalled();
  });

  it("search Studio's catalog with the words typed and keep the draft, with the session's token and the mock's cookie", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { items: [] } });
    const state = await proposalStep(
      matchForm,
      formData({
        intent: "search",
        proposal: PROPOSAL,
        q: "tele",
        variant: "",
        as_described: "oui",
        reason: "Même TV",
      }),
    );
    expect(called).toHaveBeenCalledWith(
      "listStudioCatalog",
      expect.objectContaining({ token: "tok", mock: "code=201" }),
    );
    expect(state).toMatchObject({
      view: "match",
      draft: { asDescribed: true, reason: "Même TV" },
      search: { q: "tele", results: [] },
    });
  });

  it("do nothing from a form sent for another proposal than the step's", async () => {
    for (const intent of ["search", "decide"]) {
      const sent = formData({ intent, proposal: "cpr_autre", version: "3", q: "tele", variant: "var_x", reason: "x" });
      expect(await proposalStep(matchForm, sent)).toBe(matchForm);
      expect(await proposalStep(matchForm, formData({ intent, version: "3", q: "tele", reason: "x" }))).toBe(matchForm);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("search nothing from a form that doesn't choose a variant", async () => {
    expect(await proposalStep(askForm, formData({ intent: "search", q: "tele" }))).toBe(askForm);
    expect(called).not.toHaveBeenCalled();
  });

  it("send a decision with the session's token at the version the form sent, and read the proposal again on a conflict", async () => {
    called.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 409,
      error: { code: "VERSION_CONFLICT" } as never,
    });
    const state = await proposalStep(
      askForm,
      formData({
        intent: "decide",
        proposal: PROPOSAL,
        version: "3",
        message: "Le Wi-Fi est-il intégré ?",
        variant: "var_x",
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

  it("send nothing without a version, reading the proposal again; nothing from a step that isn't a form", async () => {
    const state = await proposalStep(
      askForm,
      formData({ intent: "decide", proposal: PROPOSAL, version: "", message: "Lequel ?" }),
    );
    expect(state).toMatchObject({
      view: "request_information",
      draft: { message: "Lequel ?" },
      problem: { kind: "noVersion" },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    const recorded = { view: "recorded", record: {}, at: "" };
    expect(await proposalStep(recorded, formData({ intent: "decide", version: "3", reason: "x" }))).toBe(recorded);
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
      proposalStep(
        matchForm,
        formData({
          intent: "decide",
          proposal: PROPOSAL,
          version: "3",
          variant: "var_telesahel_43ts",
          reason: "Même TV",
        }),
      ),
    ).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(
      proposalStep(matchForm, formData({ intent: "decide", proposal: PROPOSAL, reason: "x" })),
    ).rejects.toThrow("redirect /connexion");
  });
});

describe("the merge's forms", () => {
  it("go back to the choice read again", async () => {
    expect(await mergeStep(preview, formData({ intent: "cancel" }))).toEqual({ view: "choose" });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("preview only two different, well-formed variants", async () => {
    for (const [source, target] of [
      ["var_smart_tv_43", "var_smart_tv_43"],
      ["../x", "var_smart_tv_43"],
      ["var_smart_tv_43_doublon", ""],
    ] as const) {
      expect(await mergeStep({ view: "choose" }, formData({ intent: "preview", source, target }))).toEqual({
        view: "choose",
      });
    }
    expect(called).not.toHaveBeenCalled();
    called.mockResolvedValueOnce({ ok: true, status: 200, data: preview.preview.body });
    const state = await mergeStep(
      { view: "choose" },
      formData({ intent: "preview", source: "var_smart_tv_43_doublon", target: "var_smart_tv_43" }),
    );
    expect(state).toMatchObject({ view: "preview", checks: [] });
  });

  it("ask a new preview from a preview whose time ran out in the page, keeping the reason typed", async () => {
    called.mockResolvedValueOnce({ ok: false, kind: "unreachable" });
    const form = { intent: "preview", source: "var_smart_tv_43_doublon", target: "var_smart_tv_43", reason: "Même TV" };
    expect(await mergeStep(preview, formData(form))).toMatchObject({
      view: "stale",
      reason: "Même TV",
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce({ ok: true, status: 200, data: preview.preview.body });
    expect(await mergeStep(preview, formData(form))).toMatchObject({ view: "preview", reason: "Même TV", checks: [] });
    expect(called).toHaveBeenCalledTimes(2);
  });

  it("merge with every check the form ticked, and the reason typed", async () => {
    called.mockResolvedValueOnce({ ok: false, kind: "unreachable" });
    const state = await mergeStep(
      preview,
      formData({ intent: "merge", check: ["pack", "brand", "variant"], reason: "Même TV" }),
    );
    expect(called).toHaveBeenCalledWith(
      "mergeVariants",
      expect.objectContaining({
        body: { preview_id: "vmp_tv_duplicate", reason: "Même TV" },
        idempotencyKey: KEY,
        token: "tok",
      }),
    );
    expect(state).toMatchObject({
      view: "preview",
      checks: ["brand", "variant", "pack"],
      problem: { kind: "unreachable" },
    });
  });

  it("send nothing from a step a form no longer fits, and nothing from a preview it can't check", async () => {
    const merged = { view: "merged", merge: {}, at: "" };
    expect(await mergeStep(merged, formData({ intent: "merge", check: ["brand"], reason: "x" }))).toBe(merged);
    const forged = { ...preview, command: { key: "forged", sentFor: null } };
    expect(await mergeStep(forged, formData({ intent: "merge", check: ["brand"], reason: "x" }))).toBe(forged);
    expect(called).not.toHaveBeenCalled();
  });

  it("forget a session the API no longer takes", async () => {
    called.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED" } as never,
    });
    await expect(
      mergeStep(preview, formData({ intent: "merge", check: ["brand", "variant", "pack"], reason: "Même TV" })),
    ).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalledTimes(1);
  });
});
