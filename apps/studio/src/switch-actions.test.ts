// S14's server action (app/(studio)/parametres/interrupteurs/actions.ts), with Next's cache and
// navigation, the cookies, the sign-out and the API client replaced: a set switch's button and the
// new switch's form each make a pick, checked before anything is sent; the state the browser sends
// back is checked before it's used; going back reads the list again; a form that no longer fits
// the step does nothing; and a session the API no longer takes is forgotten, the page sent to the
// sign-in.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { switchStep } from "../app/(studio)/parametres/interrupteurs/actions.ts";
import { LIST, type SwitchState } from "../app/(studio)/parametres/interrupteurs/steps.ts";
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

const formData = (fields: Readonly<Record<string, string>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
};

const BODY = {
  preview_id: "fsp_buying_plans_off",
  key: "buying_plans",
  scope: "locality",
  scope_id: "loc_ouagadougou",
  scope_name: "Ouagadougou",
  enabled: false,
  impact: { branches: 7, buyers: 2, open_requests: 0 },
  expires_at: "2026-12-02T09:10:00Z",
  server_time: "2026-12-02T09:05:00Z",
} as const;

const preview: SwitchState = {
  view: "preview",
  preview: { body: BODY, at: "2 décembre à 09:05" },
  before: true,
  command: { key: KEY, sentFor: null },
  reason: "",
};

/** A preview's answer; the list read beside it holds no switch, so any switch is a change. */
const previewed = (data: unknown) => {
  called.mockImplementation((operation) =>
    Promise.resolve(
      operation === "listFeatureSwitches"
        ? { ok: true, status: 200, data: { items: [] } }
        : { ok: true, status: 200, data },
    ),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue(SESSION);
  vi.mocked(mockCookie).mockResolvedValue("code=200");
});

describe("the switches' forms", () => {
  it("go back to the list read again, whatever the step sent, without asking the API", async () => {
    for (const previous of [preview, LIST, { view: "applied" } as never]) {
      expect(await switchStep(previous, formData({ intent: "cancel" }))).toEqual(LIST);
    }
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(called).not.toHaveBeenCalled();
  });

  it("preview a set switch's change from its button, with the session's token and the mock's cookie", async () => {
    previewed(BODY);
    const state = await switchStep(
      LIST,
      formData({ intent: "preview", pick: "buying_plans:locality:loc_ouagadougou:off" }),
    );
    expect(state).toMatchObject({ view: "preview", preview: { body: BODY } });
    expect(called).toHaveBeenCalledWith(
      "previewFeatureSwitch",
      expect.objectContaining({
        token: "tok",
        mock: "code=200",
        body: { key: "buying_plans", scope: "locality", scope_id: "loc_ouagadougou", enabled: false },
      }),
    );
  });

  it("preview a new switch from its three fields", async () => {
    previewed({ ...BODY, scope: "zone", scope_id: "zone_pissy" });
    await switchStep(LIST, formData({ intent: "preview", key: "daily_prices", place: "zone:zone_pissy", state: "on" }));
    expect(called).toHaveBeenCalledWith(
      "previewFeatureSwitch",
      expect.objectContaining({ body: { key: "daily_prices", scope: "zone", scope_id: "zone_pissy", enabled: true } }),
    );
  });

  it("send nothing for a pick the contract doesn't take", async () => {
    for (const fields of [
      { intent: "preview", pick: "refunds:locality:loc_ouagadougou:off" },
      { intent: "preview", pick: "requests:locality:../x:off" },
      { intent: "preview", key: "requests", place: "market:loc_ouagadougou", state: "on" },
      { intent: "preview", key: "requests", place: "zone:zone_pissy", state: "maybe" },
      { intent: "preview" },
    ]) {
      expect(await switchStep(LIST, formData(fields))).toBe(LIST);
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("apply only from a preview, with the reason typed and the preview's key", async () => {
    called.mockResolvedValueOnce({ ok: false, kind: "unreachable" });
    const state = await switchStep(preview, formData({ intent: "apply", reason: "Pause" }));
    expect(called).toHaveBeenCalledWith(
      "applyFeatureSwitch",
      expect.objectContaining({ body: { preview_id: "fsp_buying_plans_off", reason: "Pause" }, idempotencyKey: KEY }),
    );
    expect(state).toMatchObject({ view: "preview", unanswered: KEY, problem: { kind: "unreachable" } });
    called.mockClear();
    const stale = { view: "stale", pick: { key: "requests", scope: "zone", scopeId: "zone_pissy", enabled: true } };
    const kept = { ...stale, preview: null, reason: "x" } as SwitchState;
    expect(await switchStep(kept, formData({ intent: "apply", reason: "Pause" }))).toBe(kept);
    expect(called).not.toHaveBeenCalled();
  });

  it("read the list again once a change is made", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: {
        id: "fsc_1",
        key: "buying_plans",
        scope: "locality",
        scope_id: "loc_ouagadougou",
        scope_name: "Ouagadougou",
        enabled: false,
        reason: "Pause",
        by: { user_id: "usr_1" },
        version: 2,
        effective_at: "2026-12-02T09:06:00Z",
      },
    });
    expect(await switchStep(preview, formData({ intent: "apply", reason: "Pause" }))).toMatchObject({
      view: "applied",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("check the state the browser sends back before using it", async () => {
    called.mockResolvedValueOnce({ ok: false, kind: "unreachable" });
    // A forged preview with an id the contract can't hold is the list: the apply sends nothing.
    const forged = { ...preview, preview: { body: { ...BODY, preview_id: "../x" }, at: "x" } } as SwitchState;
    expect(await switchStep(forged, formData({ intent: "apply", reason: "Pause" }))).toBe(forged);
    expect(called).not.toHaveBeenCalled();
  });

  it("forget a session the API no longer takes, and send the page to the sign-in", async () => {
    called.mockResolvedValueOnce({
      ok: false,
      kind: "error",
      status: 401,
      error: { code: "UNAUTHENTICATED" } as never,
    });
    await expect(switchStep(preview, formData({ intent: "apply", reason: "Pause" }))).rejects.toThrow(
      "redirect /connexion?motif=session",
    );
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(switchStep(preview, formData({ intent: "apply", reason: "Pause" }))).rejects.toThrow(
      "redirect /connexion",
    );
  });
});
