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
  proposal: "cpr_riz_5kg",
  command: { key: KEY, sentFor: null },
  draft: { outcome: "match", variant: "", reason: "" },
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

describe("a proposal's forms", () => {
  it("go back to the proposal read again, whatever the step sent", async () => {
    for (const previous of [null, matchForm, { view: "conflict", reason: "x" }]) {
      expect(await proposalStep(previous, formData({ intent: "back" }))).toEqual({ view: "proposal" });
    }
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("open a form only from the proposal, for one of the three outcomes and a well-formed id", async () => {
    const opened = await proposalStep(
      { view: "proposal" },
      formData({ intent: "open", form: "reject", proposal: "cpr_riz_5kg" }),
    );
    expect(opened).toMatchObject({ view: "reject", proposal: "cpr_riz_5kg", draft: { outcome: "reject" } });
    expect(
      await proposalStep({ view: "proposal" }, formData({ intent: "open", form: "approve", proposal: "cpr_riz_5kg" })),
    ).toEqual({ view: "proposal" });
    expect(
      await proposalStep({ view: "proposal" }, formData({ intent: "open", form: "reject", proposal: "../x" })),
    ).toEqual({ view: "proposal" });
    // A second press queued behind a form already open keeps what the page shows.
    expect(await proposalStep(matchForm, formData({ intent: "open", form: "accept", proposal: "cpr_riz_5kg" }))).toBe(
      matchForm,
    );
  });

  it("go from an acceptance to the match or the rejection, for the form's own proposal, and from nothing else", async () => {
    const acceptForm = {
      ...matchForm,
      view: "accept",
      draft: { outcome: "accept", variant: "", reason: "Nouveau." },
    } as const;
    for (const [intent, view] of [
      ["instead-match", "match"],
      ["instead-reject", "reject"],
    ] as const) {
      const opened = await proposalStep(acceptForm, formData({ intent, proposal: "cpr_autre", reason: "Nouveau." }));
      expect(opened).toMatchObject({ view, proposal: "cpr_riz_5kg", draft: { outcome: view, reason: "" } });
      expect(opened).not.toMatchObject({ command: { key: KEY } });
    }
    // The way in is the refused acceptance's own buttons: "open" from a form keeps the page.
    expect(await proposalStep(acceptForm, formData({ intent: "open", form: "match" }))).toBe(acceptForm);
    const rejectForm = { ...matchForm, view: "reject", draft: { outcome: "reject", variant: "", reason: "" } } as const;
    expect(await proposalStep(rejectForm, formData({ intent: "instead-match" }))).toBe(rejectForm);
    expect(await proposalStep({ view: "proposal" }, formData({ intent: "instead-reject" }))).toEqual({
      view: "proposal",
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("search with the words typed and keep the draft, with the mock's cookie", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { items: [] } });
    const state = await proposalStep(
      matchForm,
      formData({ intent: "search", q: "riz", variant: "", reason: "Même riz" }),
    );
    expect(called).toHaveBeenCalledWith("searchVariants", expect.objectContaining({ mock: "code=201" }));
    expect(state).toMatchObject({ view: "match", draft: { reason: "Même riz" }, search: { q: "riz", results: [] } });
  });

  it("send a decision with the session's token, and read the proposal again once it's recorded", async () => {
    called.mockResolvedValueOnce({ ok: false, kind: "error", status: 409, error: { code: "STATE_CONFLICT" } as never });
    const state = await proposalStep(
      matchForm,
      formData({ intent: "decide", variant: "var_riz_parfume_marque_du_marche_25kg", reason: "Même riz" }),
    );
    expect(called).toHaveBeenCalledWith(
      "decideCatalogProposal",
      expect.objectContaining({
        token: "tok",
        body: { outcome: "match", variant_id: "var_riz_parfume_marque_du_marche_25kg", reason: "Même riz" },
      }),
    );
    expect(state).toEqual({ view: "conflict", reason: "Même riz" });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("send nothing from a step that isn't a form", async () => {
    const recorded = { view: "recorded", record: {}, at: "" };
    expect(await proposalStep(recorded, formData({ intent: "decide", reason: "x" }))).toBe(recorded);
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
        formData({ intent: "decide", variant: "var_riz_parfume_marque_du_marche_25kg", reason: "Même riz" }),
      ),
    ).rejects.toThrow("redirect /connexion?motif=session");
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(proposalStep(matchForm, formData({ intent: "decide", reason: "x" }))).rejects.toThrow(
      "redirect /connexion",
    );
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
