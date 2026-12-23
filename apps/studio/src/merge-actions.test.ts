// The merge's server action (app/(studio)/catalogue/fusion/actions.ts), with Next's cache and navigation, the cookies, the sign-out and the API client replaced: the state the browser
// sends back is checked before it's used, every way back reads the page again, a form that no
// longer fits the step does nothing, and a session the API no longer takes is forgotten, the page
// sent to the sign-in.
import { beforeEach, describe, expect, it, vi } from "vitest";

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
