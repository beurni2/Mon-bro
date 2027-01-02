// S14's switch steps on Studio's server (app/(studio)/reglages/fonctions/steps.ts), with the
// API client and the viewer's roles replaced: what each answer the contract allows does to the
// page's state, the switch's state before a change read beside its preview (never inferred), paid
// joins refused outside `dev` at the preview and at the change (T44), and an AI workflow likewise
// (AI_LOCKED, FQ59), the change's Idempotency-Key across retries (T54), and the state the browser
// sends back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  applySwitch,
  LIST,
  previewSwitch,
  stateOf,
  type Outcome,
  type SwitchState,
} from "../app/(studio)/reglages/fonctions/steps.ts";
import {
  call,
  type ApiResult,
  type FeatureSwitchChangeBody,
  type FeatureSwitchListBody,
  type FeatureSwitchPreviewBody,
} from "./api.ts";
import type { FeatureKey, Pick } from "./switches.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";

const PICK = { key: "buying_plans", scope: "locality", scopeId: "loc_ouagadougou", enabled: false } as const;

const PREVIEW: FeatureSwitchPreviewBody = {
  preview_id: "fsp_buying_plans_off",
  key: "buying_plans",
  scope: "locality",
  scope_id: "loc_ouagadougou",
  scope_name: "Ouagadougou",
  enabled: false,
  impact: { branches: 7, buyers: 2, open_requests: 0 },
  expires_at: "2026-12-02T09:10:00Z",
  server_time: "2026-12-02T09:05:00Z",
};

/** The voice turned on again for Mon Bro: an AI workflow's preview counts nobody. */
const AI_PREVIEW: FeatureSwitchPreviewBody = {
  ...PREVIEW,
  preview_id: "fsp_ai_voice_on",
  key: "ai_voice",
  scope: "platform",
  scope_id: "platform",
  scope_name: "Mon Bro",
  enabled: true,
  impact: { branches: 0, buyers: 0, open_requests: 0 },
};

const CHANGE: FeatureSwitchChangeBody = {
  id: "fsc_1",
  key: "buying_plans",
  scope: "locality",
  scope_id: "loc_ouagadougou",
  scope_name: "Ouagadougou",
  enabled: false,
  reason: "Pause",
  by: { display_name: "Ben" },
  version: 2,
  effective_at: "2026-12-02T09:06:00Z",
};

const previewing: Extract<SwitchState, { view: "preview" }> = {
  view: "preview",
  preview: PREVIEW,
  before: true,
  command: { key: KEY, sentFor: null },
  reason: "",
};

/** The switches as listed beside a preview: Plans d’achat at Ouagadougou in the state given. */
const listed = (enabled: boolean): ApiResult<FeatureSwitchListBody> => ({
  ok: true,
  status: 200,
  data: {
    items: [
      {
        key: "buying_plans",
        scope: "locality",
        scope_id: "loc_ouagadougou",
        scope_name: "Ouagadougou",
        enabled,
        version: 4,
        changed_at: "2026-12-01T09:00:00Z",
      },
    ],
  },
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

const stateIn = (outcome: Outcome): SwitchState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

beforeEach(() => {
  called.mockReset();
});

/** The preview's answer, and the list's beside it (by default, the switch on, so turning it off
 * changes it). */
function answer(preview: ApiResult<unknown>, list: ApiResult<unknown> = listed(true)) {
  called.mockImplementation((operation) => Promise.resolve(operation === "listFeatureSwitches" ? list : preview));
}

describe("a preview", () => {
  it("sends the switch asked for, and comes with a new key, not sent yet, and the reason kept", async () => {
    answer({ ok: true, status: 200, data: PREVIEW });
    const state = stateIn(await previewSwitch(LIST, PICK, "Pause", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", reason: "Pause", preview: PREVIEW, before: true });
    if (state.view !== "preview") return;
    expect(state.command.sentFor).toBeNull();
    expect(state.command.key).toMatch(/^[0-9a-f-]{36}$/u);
    const sent = called.mock.calls.find((args) => args[0] === "previewFeatureSwitch");
    expect(sent?.[1]).toMatchObject({
      method: "post",
      path: "/v1/studio/feature-switch-previews",
      body: { key: "buying_plans", scope: "locality", scope_id: "loc_ouagadougou", enabled: false },
    });
    const read = called.mock.calls.find((args) => args[0] === "listFeatureSwitches");
    expect(read?.[1]).toMatchObject({ method: "get", path: "/v1/studio/feature-switches", token: "tok" });
  });

  it("says what the switch was before as the list says, never inferring it from the change", async () => {
    answer({ ok: true, status: 200, data: PREVIEW }, { ok: true, status: 200, data: { items: [] } });
    expect(stateIn(await previewSwitch(LIST, PICK, "", "tok", undefined))).toMatchObject({ before: "none" });
    answer({ ok: true, status: 200, data: PREVIEW }, unreachable);
    expect(stateIn(await previewSwitch(LIST, PICK, "", "tok", undefined))).toMatchObject({ before: null });
  });

  it("says that a suspended shop's money waits when the list read beside it says it may be (T42)", async () => {
    const at = { scope: "branch", scope_id: "br_wend", scope_name: "Alimentation Wend" } as const;
    const branch = { ok: true, status: 200, data: { ...PREVIEW, ...at } } as const;
    const off = (key: FeatureKey) => ({ ...at, key, enabled: false, version: 1, changed_at: "2026-12-01T09:00:00Z" });
    const others = [off("requests"), off("daily_prices"), off("offer_plans")];
    const pick: Pick = { ...PICK, scope: "branch", scopeId: "br_wend" };
    answer(branch, { ok: true, status: 200, data: { items: others } });
    expect(stateIn(await previewSwitch(LIST, pick, "", "tok", undefined))).not.toHaveProperty("moneyWaits");
    answer(branch, { ok: true, status: 200, data: { items: [...others, off("paid_joins")] } });
    const last = stateIn(await previewSwitch(LIST, pick, "", "tok", undefined));
    expect(last).toMatchObject({ view: "preview", moneyWaits: true });
    // The browser sends the step back with the next press, and a send without a reason keeps it.
    const back = stateOf(JSON.parse(JSON.stringify(last)));
    expect(back).toMatchObject({ view: "preview", moneyWaits: true });
    if (back.view !== "preview") throw new Error("the preview is kept");
    expect(stateIn(await applySwitch(back, " ", "tok", undefined))).toMatchObject({
      reasonMissing: true,
      moneyWaits: true,
    });
    // The list unread: a shop's switch may be the one.
    answer(branch, unreachable);
    expect(stateIn(await previewSwitch(LIST, pick, "", "tok", undefined))).toMatchObject({
      before: null,
      moneyWaits: true,
    });
  });

  it("of a switch already in place there has nothing to confirm, the list read again", async () => {
    answer({ ok: true, status: 200, data: PREVIEW }, listed(false));
    expect(await previewSwitch(LIST, PICK, "Pause", "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { view: "unchanged", pick: PICK },
    });
  });

  it("refused as asking for the state the switch already has there says it's in place, the list read again", async () => {
    answer(refusal(422, "INVALID_REQUEST", "enabled"));
    expect(await previewSwitch(LIST, PICK, "Pause", "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { view: "unchanged", pick: PICK },
    });
    // Another field named: a refusal like any other.
    answer(refusal(422, "INVALID_REQUEST", "scope_id"));
    expect(stateIn(await previewSwitch(LIST, PICK, "", "tok", undefined))).toEqual({
      view: "list",
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("of paid joins outside dev is locked before any reason is typed, nothing changed (T44)", async () => {
    answer(refusal(409, "PAID_JOINS_LOCKED"));
    const pick = { ...PICK, key: "paid_joins", enabled: true } as const;
    const outcome = await previewSwitch(LIST, pick, "", "tok", undefined);
    expect(outcome).toEqual({ ended: false, reread: false, state: { view: "locked", pick } });
  });

  it("of an AI workflow turned on outside dev is locked the same way, nothing changed (AI_LOCKED; FQ59)", async () => {
    answer(refusal(409, "AI_LOCKED"));
    const pick = { key: "ai_voice", scope: "platform", scopeId: "platform", enabled: true } as const;
    const outcome = await previewSwitch(LIST, pick, "", "tok", undefined);
    expect(outcome).toEqual({ ended: false, reread: false, state: { view: "locked", pick } });
  });

  it("refused for want of a role shows the refusal with its reference and the roles", async () => {
    answer(refusal(403, "FORBIDDEN"));
    const state = stateIn(await previewSwitch(LIST, PICK, "", "tok", undefined));
    expect(state).toEqual({
      view: "refused",
      pick: PICK,
      operation: "previewFeatureSwitch",
      roles: ["support"],
      reference: "req_forbidden",
    });
  });

  it("of a scope that's gone goes back to the list, read again", async () => {
    answer(refusal(404, "NOT_FOUND"));
    expect(await previewSwitch(LIST, PICK, "", "tok", undefined)).toEqual({
      ended: false,
      state: { view: "list", problem: { kind: "gone" } },
      reread: true,
    });
  });

  it("that fails from the list says so on the list", async () => {
    answer(unreachable);
    expect(stateIn(await previewSwitch(LIST, PICK, "", "tok", undefined))).toEqual({
      view: "list",
      problem: { kind: "unreachable" },
    });
    answer(refusal(400, "INVALID_REQUEST"));
    expect(stateIn(await previewSwitch(LIST, PICK, "", "tok", undefined))).toEqual({
      view: "list",
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("that fails from the stale view stays there, with the last preview and the reason", async () => {
    answer(unreachable);
    const stale: SwitchState = { view: "stale", pick: PICK, preview: previewing.preview, reason: "Pause" };
    expect(stateIn(await previewSwitch(stale, PICK, "Pause", "tok", undefined))).toEqual({
      ...stale,
      problem: { kind: "unreachable" },
    });
  });

  it("whose session the API no longer takes ends it", async () => {
    answer(refusal(401, "UNAUTHENTICATED"));
    expect(await previewSwitch(LIST, PICK, "", "tok", undefined)).toEqual({ ended: true });
  });
});

describe("a change", () => {
  it("without a reason isn't sent, and says so", async () => {
    const state = stateIn(await applySwitch(previewing, "   ", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", reasonMissing: true, command: previewing.command });
    expect(called).not.toHaveBeenCalled();
  });

  it("sends the preview's id and the trimmed reason with the key, and is made, the list read again", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: CHANGE, answeredAt: "2026-12-02T09:06:00Z" });
    const outcome = await applySwitch(previewing, "  Pause  ", "tok", undefined);
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: {
        view: "applied",
        // Only what the page shows: no operator's id, no version, no change's id (T9).
        change: {
          key: "buying_plans",
          enabled: false,
          scope: "locality",
          scope_id: "loc_ouagadougou",
          scope_name: "Ouagadougou",
          reason: "Pause",
          by: "Ben",
        },
        inverse: { key: "buying_plans", scope: "locality", scopeId: "loc_ouagadougou", enabled: true },
        effectiveAt: expect.stringMatching(/^2\sdécembre\sà\s09:06$/u) as string,
      },
    });
    expect(called.mock.calls[0]?.[0]).toBe("applyFeatureSwitch");
    expect(called.mock.calls[0]?.[1]).toMatchObject({
      path: "/v1/studio/feature-switch-changes",
      body: { preview_id: "fsp_buying_plans_off", reason: "Pause" },
      idempotencyKey: KEY,
    });
  });

  it("that got no answer keeps its key and stays in doubt, so a retry gets the first receipt (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await applySwitch(previewing, "Pause", "tok", undefined));
    expect(first).toMatchObject({ view: "preview", problem: { kind: "unreachable" }, unanswered: KEY });
    if (first.view !== "preview") return;
    const again = stateIn(await applySwitch(first, "Pause", "tok", undefined));
    expect(again).toMatchObject({ unanswered: KEY });
    const edited = stateIn(await applySwitch(first, "Pause des plans", "tok", undefined));
    const keys = called.mock.calls.map((args) => args[1].idempotencyKey);
    expect(keys[0]).toBe(KEY);
    expect(keys[1]).toBe(KEY);
    expect(keys[2]).not.toBe(KEY);
    // Two keys went unanswered: either may have been made.
    expect(edited).toMatchObject({ command: { key: keys[2] }, unanswered: "*" });
  });

  it("keeps its doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = stateIn(await applySwitch(previewing, "Pause", "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    expect(stateIn(await applySwitch(first, "Pause", "tok", undefined))).toMatchObject({ unanswered: KEY });
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await applySwitch(previewing, "Pause", "tok", undefined));
    expect(throttled).toMatchObject({ view: "preview" });
    expect(throttled).not.toHaveProperty("unanswered");
  });

  it("keeps its doubt when sent again without a reason", async () => {
    const doubt = { ...previewing, unanswered: KEY };
    expect(stateIn(await applySwitch(doubt, "", "tok", undefined))).toMatchObject({
      reasonMissing: true,
      unanswered: KEY,
    });
  });

  it("in doubt, then refused as out of date, still says it may have been made (T54)", async () => {
    called.mockResolvedValueOnce(refusal(409, "PREVIEW_STALE"));
    const state = stateIn(await applySwitch({ ...previewing, unanswered: "*" }, "Vérification", "tok", undefined));
    expect(state).toMatchObject({ view: "stale", reason: "Vérification", uncertain: true });
    // A new preview that fails says nothing about that attempt; one that answers shows the switch as it is.
    answer(unreachable);
    const failed = stateIn(await previewSwitch(state, PICK, "Vérification", "tok", undefined));
    expect(failed).toMatchObject({ view: "stale", problem: { kind: "unreachable" }, uncertain: true });
    answer(refusal(403, "FORBIDDEN"));
    expect(stateIn(await previewSwitch(state, PICK, "Vérification", "tok", undefined))).toMatchObject({
      view: "refused",
      uncertain: true,
    });
    answer({ ok: true, status: 200, data: PREVIEW });
    const again = stateIn(await previewSwitch(state, PICK, "Vérification", "tok", undefined));
    expect(again).toMatchObject({ view: "preview", reason: "Vérification" });
    expect(again).not.toHaveProperty("uncertain");
    // Now in place: by that attempt, or by another operator.
    answer({ ok: true, status: 200, data: PREVIEW }, listed(false));
    expect(stateIn(await previewSwitch(state, PICK, "Vérification", "tok", undefined))).toEqual({
      view: "unchanged",
      pick: PICK,
      uncertain: true,
    });
  });

  it.each([
    ["PREVIEW_STALE", 409],
    ["NOT_FOUND", 404],
  ])("refused as %s shows the stale preview, with the reason, the list read again", async (code, status) => {
    called.mockResolvedValueOnce(refusal(status, code));
    expect(await applySwitch(previewing, "Pause", "tok", undefined)).toEqual({
      ended: false,
      reread: true,
      state: { view: "stale", pick: PICK, preview: previewing.preview, reason: "Pause" },
    });
  });

  it("of paid joins outside dev is locked again at the change (T44)", async () => {
    called.mockResolvedValueOnce(refusal(409, "PAID_JOINS_LOCKED"));
    const paid = { ...previewing, preview: { ...PREVIEW, key: "paid_joins" as const } };
    expect(stateIn(await applySwitch(paid, "Ouverture", "tok", undefined))).toEqual({
      view: "locked",
      pick: { ...PICK, key: "paid_joins" },
    });
  });

  it("of an AI workflow outside dev is locked again at the change (AI_LOCKED; FQ59)", async () => {
    called.mockResolvedValueOnce(refusal(409, "AI_LOCKED"));
    const voice = { ...previewing, preview: AI_PREVIEW };
    expect(stateIn(await applySwitch(voice, "Essai", "tok", undefined))).toEqual({
      view: "locked",
      pick: { key: "ai_voice", scope: "platform", scopeId: "platform", enabled: true },
    });
  });

  it("refused as IDEMPOTENCY_MISMATCH gets a new key, and shows the reference", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await applySwitch(previewing, "Pause", "tok", undefined));
    expect(state).toMatchObject({
      view: "preview",
      problem: { kind: "refused", reference: "req_idempotency_mismatch" },
      command: { sentFor: null },
    });
    if (state.view !== "preview") return;
    expect(state.command.key).not.toBe(KEY);
  });

  it("refused otherwise stays on the preview with the reference, its key kept, nothing in doubt", async () => {
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST"));
    const state = stateIn(await applySwitch(previewing, "Pause", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", problem: { kind: "refused", reference: "req_invalid_request" } });
    expect(state).not.toHaveProperty("unanswered");
  });

  it("refused for want of a role shows the refusal, without ending the session", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await applySwitch(previewing, "Pause", "tok", undefined))).toMatchObject({
      view: "refused",
      operation: "applyFeatureSwitch",
      reference: "req_forbidden",
    });
  });

  it("whose session the API no longer takes ends it", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await applySwitch(previewing, "Pause", "tok", undefined)).toEqual({ ended: true });
  });
});

describe("the state the browser sends back", () => {
  it("is taken when it's a preview or a stale preview as the server made them", () => {
    expect(stateOf(previewing)).toEqual(previewing);
    expect(stateOf({ ...previewing, unanswered: KEY })).toEqual({ ...previewing, unanswered: KEY });
    const zoned = {
      ...previewing,
      preview: {
        ...PREVIEW,
        scope: "branch",
        scope_id: "br_wend",
        scope_zone: { id: "zone_pissy", name: "Pissy" },
      },
    };
    expect(stateOf(zoned)).toEqual(zoned);
    const stale = { view: "stale", pick: PICK, preview: null, reason: "x" };
    expect(stateOf(stale)).toEqual(stale);
    expect(stateOf({ ...stale, uncertain: true })).toEqual({ ...stale, uncertain: true });
    expect(stateOf({ ...stale, uncertain: "yes" })).toEqual(stale);
    // An AI workflow's preview, for Mon Bro as a whole (ai §17).
    const voice = { ...previewing, preview: AI_PREVIEW };
    expect(stateOf(voice)).toEqual(voice);
    const aiPick = { key: "ai_voice", scope: "platform", scopeId: "platform", enabled: true };
    expect(stateOf({ view: "stale", pick: aiPick, preview: voice.preview, reason: "x" })).toEqual({
      view: "stale",
      pick: aiPick,
      preview: voice.preview,
      reason: "x",
    });
  });

  it("keeps only the fields it checked", () => {
    const extra = {
      ...previewing,
      problem: { kind: "refused", reference: "x" },
      preview: { ...PREVIEW, owner: "sentinel" },
    };
    expect(stateOf(extra)).toEqual(previewing);
    expect(stateOf({ ...previewing, before: "on" })).toEqual({ ...previewing, before: null });
    expect(stateOf({ ...previewing, before: "none" })).toEqual({ ...previewing, before: "none" });
  });

  it("keeps how many Plans d'achat it touches, and drops a count that isn't one (T8)", () => {
    const counted = (open_buying_plans: unknown) => ({
      ...previewing,
      preview: { ...PREVIEW, key: "buying_plans", impact: { ...PREVIEW.impact, open_buying_plans } },
    });
    expect(stateOf(counted(0))).toEqual(counted(0));
    expect(stateOf(counted(12))).toEqual(counted(12));
    for (const wrong of [-1, 1.5, "12", ["bp_tv"]]) {
      expect(stateOf(counted(wrong))).toEqual({
        ...previewing,
        preview: { ...PREVIEW, key: "buying_plans", impact: PREVIEW.impact },
      });
    }
  });

  it("is the list when it's anything else, or malformed", () => {
    expect(stateOf(null)).toEqual(LIST);
    expect(stateOf("preview")).toEqual(LIST);
    expect(stateOf({ view: "applied", reason: "" })).toEqual(LIST);
    expect(stateOf({ view: "locked", pick: PICK, reason: "" })).toEqual(LIST);
    expect(stateOf({ ...previewing, preview: { preview_id: "x" } })).toEqual(LIST);
    expect(stateOf({ ...previewing, command: { key: 42, sentFor: null } })).toEqual(LIST);
    expect(stateOf({ ...previewing, reason: "x".repeat(601) })).toEqual(LIST);
    const body = (over: Record<string, unknown>) => ({
      ...previewing,
      preview: { ...PREVIEW, ...over },
    });
    expect(stateOf(body({ key: "refunds" }))).toEqual(LIST);
    expect(stateOf(body({ scope: "market" }))).toEqual(LIST);
    expect(stateOf(body({ enabled: "false" }))).toEqual(LIST);
    expect(stateOf(body({ impact: { branches: -1, buyers: 0, open_requests: 0 } }))).toEqual(LIST);
    expect(stateOf(body({ preview_id: "<script>" }))).toEqual(LIST);
    // An AI workflow anywhere but the platform, or a market feature there, is no switch.
    expect(stateOf(body({ key: "ai_voice" }))).toEqual(LIST);
    expect(stateOf(body({ scope: "platform", scope_id: "platform" }))).toEqual(LIST);
    expect(stateOf(body({ ...AI_PREVIEW, scope_id: "loc_ouagadougou" }))).toEqual(LIST);
    expect(stateOf({ view: "stale", pick: { ...PICK, key: "refunds" }, preview: null, reason: "" })).toEqual(LIST);
    expect(stateOf({ view: "stale", pick: { ...PICK, enabled: "on" }, preview: null, reason: "" })).toEqual(LIST);
  });
});
