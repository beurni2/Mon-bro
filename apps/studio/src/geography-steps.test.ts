// S01's geography steps on Studio's server (app/(studio)/reglages/localites/steps.ts), with the API client
// and the viewer's roles replaced: what each answer the contract allows does to the page's state,
// the change's Idempotency-Key across retries (T54), and the state the browser sends back, checked
// before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyChange,
  LIST,
  previewChange,
  stateOf,
  type GeographyState,
  type Outcome,
} from "../app/(studio)/reglages/localites/steps.ts";
import { call, type ApiResult, type GeographyPreviewBody } from "./api.ts";
import { clip } from "./command.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const PREVIEW: GeographyPreviewBody = {
  preview_id: "gpv_archive_pissy",
  action: "archive_zone",
  target_id: "zone_pissy",
  impact: { branches: 3, buyers: 2, open_requests: 0 },
  affected_branches: [
    { id: "br_wend", merchant_id: "mer_wend", name: "Alimentation Wend", zone: { id: "zone_pissy", name: "Pissy" } },
  ],
  geography_version: 1,
  expires_at: "2026-12-02T09:10:00Z",
  server_time: "2026-12-02T08:40:00Z",
};

const previewing: Extract<GeographyState, { view: "preview" }> = {
  view: "preview",
  preview: PREVIEW,
  command: { key: "key-first", sentFor: null },
  reason: "",
};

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

const stateIn = (outcome: Outcome): GeographyState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

beforeEach(() => {
  called.mockReset();
});

describe("a preview", () => {
  it("comes with a new key, not sent yet, and the reason kept", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: PREVIEW });
    const outcome = await previewChange(
      LIST,
      { action: "archive_zone", targetId: "zone_pissy" },
      "Fermeture",
      "tok",
      undefined,
    );
    const state = stateIn(outcome);
    expect(state.view).toBe("preview");
    if (state.view !== "preview") return;
    expect(state.command.sentFor).toBeNull();
    expect(state.command.key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(state.reason).toBe("Fermeture");
    expect(called.mock.calls[0]?.[1]).toMatchObject({ body: { action: "archive_zone", target_id: "zone_pissy" } });
  });

  it("refused for want of a role shows the refusal with its reference and the roles", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    const state = stateIn(
      await previewChange(LIST, { action: "archive_zone", targetId: "zone_pissy" }, "", "tok", undefined),
    );
    expect(state).toEqual({
      view: "refused",
      picked: { action: "archive_zone", targetId: "zone_pissy" },
      operation: "previewGeographyChange",
      roles: ["support"],
      reference: "req_forbidden",
    });
  });

  it("of a place that's gone goes back to the list, read again", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    const outcome = await previewChange(LIST, { action: "archive_zone", targetId: "zone_pissy" }, "", "tok", undefined);
    expect(outcome).toEqual({ ended: false, state: { view: "list", problem: { kind: "gone" } }, reread: true });
  });

  it("of a change already in place is marked in place, the list read again, with nothing to confirm", async () => {
    // The API refuses to open what's open or close what's closed as INVALID_REQUEST naming `action`
    // (services/api/src/studio-geography.ts previewGeographyChange): another operator's change, or
    // the history's way back after a later change. "Changement déjà en place" is on the API's
    // word, whatever the list read again says (./flow.tsx OutOfDate).
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "action"));
    const outcome = await previewChange(
      LIST,
      { action: "archive_zone", targetId: "zone_pissy" },
      "Fermeture",
      "tok",
      undefined,
    );
    expect(outcome).toEqual({
      ended: false,
      state: {
        view: "stale",
        picked: { action: "archive_zone", targetId: "zone_pissy" },
        reason: "Fermeture",
        inPlace: true,
      },
      reread: true,
    });
  });

  it("of a change already in place, asked again from the stale view, says so there", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "action"));
    const stale: GeographyState = {
      view: "stale",
      picked: { action: "archive_zone", targetId: "zone_pissy" },
      reason: "Fermeture",
    };
    const outcome = await previewChange(
      stale,
      { action: "archive_zone", targetId: "zone_pissy" },
      "Fermeture",
      "tok",
      undefined,
    );
    expect(outcome).toEqual({ ended: false, state: { ...stale, inPlace: true }, reread: true });
  });

  it("refused as INVALID_REQUEST for anything else is a refusal on the list, with its reference", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "target_id"));
    const outcome = await previewChange(LIST, { action: "archive_zone", targetId: "zone_pissy" }, "", "tok", undefined);
    expect(outcome).toEqual({
      ended: false,
      state: { view: "list", problem: { kind: "refused", reference: "req_invalid_request" } },
      reread: false,
    });
  });

  it("that fails from the stale view stays there, with the reason", async () => {
    called.mockResolvedValueOnce(unreachable);
    const stale: GeographyState = {
      view: "stale",
      picked: { action: "archive_zone", targetId: "zone_pissy" },
      reason: "Fermeture",
    };
    const state = stateIn(
      await previewChange(stale, { action: "archive_zone", targetId: "zone_pissy" }, "Fermeture", "tok", undefined),
    );
    expect(state).toEqual({ ...stale, problem: { kind: "unreachable" } });
  });
});

describe("a change", () => {
  it("without a reason isn't sent, and says so", async () => {
    const state = stateIn(await applyChange(previewing, "   ", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", reasonMissing: true, command: previewing.command });
    expect(called).not.toHaveBeenCalled();
  });

  it("sends the preview's id and the trimmed reason, and is applied, the list read again", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: {
        id: "geo_1",
        action: "archive_zone",
        target_id: "zone_pissy",
        reason: "Fermeture",
        by: { user_id: "usr_ben" },
        geography_version: 2,
        effective_at: "2026-12-02T08:41:00Z",
      },
      answeredAt: "2026-12-02T08:41:00Z",
    });
    const outcome = await applyChange(previewing, "  Fermeture  ", "tok", undefined);
    // Only what the page shows: no operator's id, no version, no change's id (T9).
    expect(outcome).toEqual({
      ended: false,
      reread: true,
      state: {
        view: "applied",
        change: { action: "archive_zone", target_id: "zone_pissy", reason: "Fermeture", by: undefined },
        effectiveAt: expect.stringMatching(/^2\sdécembre\sà\s08:41$/u) as string,
      },
    });
    expect(called.mock.calls[0]?.[1]).toMatchObject({
      body: { preview_id: "gpv_archive_pissy", reason: "Fermeture" },
      idempotencyKey: "key-first",
    });
  });

  it("that got no answer keeps its key, so a retry of the same body gets the first receipt (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await applyChange(previewing, "Fermeture", "tok", undefined));
    expect(first).toMatchObject({ view: "preview", problem: { kind: "unreachable" }, reason: "Fermeture" });
    if (first.view !== "preview") return;
    await applyChange(first, "Fermeture", "tok", undefined);
    const edited = stateIn(await applyChange(first, "Fermeture de la zone", "tok", undefined));
    const keys = called.mock.calls.map((args) => args[1].idempotencyKey);
    expect(keys[0]).toBe("key-first");
    expect(keys[1]).toBe("key-first");
    expect(keys[2]).not.toBe("key-first");
    expect(edited).toMatchObject({ command: { key: keys[2] } });
  });

  describe("in doubt", () => {
    const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
    const keyed = { ...previewing, command: { key: KEY, sentFor: null } };

    it("stays in doubt after no answer, through a refusal of the reason edited, sent under another key", async () => {
      called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
      const lost = stateIn(await applyChange(keyed, "Fermeture", "tok", undefined));
      expect(lost).toMatchObject({ view: "preview", unanswered: KEY });
      if (lost.view !== "preview") return;
      const refused = stateIn(await applyChange(lost, "Fermeture de la zone", "tok", undefined));
      expect(refused).toMatchObject({ view: "preview", unanswered: KEY, problem: { kind: "refused" } });
      expect(called.mock.calls[1]?.[1].idempotencyKey).not.toBe(KEY);
    });

    it("is settled by its own key's answer, and kept without a reason", async () => {
      called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
      const lost = stateIn(await applyChange(keyed, "Fermeture", "tok", undefined));
      if (lost.view !== "preview") return;
      expect(stateIn(await applyChange(lost, "", "tok", undefined))).toMatchObject({
        reasonMissing: true,
        unanswered: KEY,
      });
      expect(stateIn(await applyChange(lost, "Fermeture", "tok", undefined))).not.toHaveProperty("unanswered");
    });

    it("is carried to the steps an answer to another key leads to: out of date, or refused", async () => {
      const lost = { ...keyed, unanswered: KEY, command: { key: KEY, sentFor: "another body" } };
      called.mockResolvedValueOnce(refusal(409, "PREVIEW_STALE"));
      const stale = stateIn(await applyChange(lost, "Fermeture de la zone", "tok", undefined));
      expect(stale).toMatchObject({ view: "stale", uncertain: true });
      called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
      expect(stateIn(await applyChange(lost, "Fermeture de la zone", "tok", undefined))).toMatchObject({
        view: "refused",
        uncertain: true,
      });
      // A new preview that fails says nothing of it; one that answers shows the place as it is now.
      const picked = { action: "archive_zone", targetId: "zone_pissy" } as const;
      called.mockResolvedValueOnce(unreachable);
      expect(stateIn(await previewChange(stale, picked, "x", "tok", undefined))).toMatchObject({
        view: "stale",
        uncertain: true,
      });
      called.mockResolvedValueOnce({ ok: true, status: 201, data: PREVIEW });
      const again = stateIn(await previewChange(stale, picked, "x", "tok", undefined));
      expect(again.view).toBe("preview");
      expect(again).not.toHaveProperty("unanswered");
    });

    it("keeps the key of a conflict on it in doubt, and puts a first change throttled in none", async () => {
      called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
      expect(stateIn(await applyChange(keyed, "Fermeture", "tok", undefined))).toMatchObject({ unanswered: KEY });
      called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
      const throttled = stateIn(await applyChange(keyed, "Fermeture", "tok", undefined));
      expect(throttled).toMatchObject({ view: "preview", problem: { kind: "refused" } });
      expect(throttled).not.toHaveProperty("unanswered");
    });
  });

  it.each(["STATE_CONFLICT", "NOT_FOUND", "PREVIEW_STALE"])(
    "refused as %s shows the stale preview, with the reason, the list read again",
    async (code) => {
      called.mockResolvedValueOnce(refusal(code === "NOT_FOUND" ? 404 : 409, code));
      const outcome = await applyChange(previewing, "Fermeture", "tok", undefined);
      expect(outcome).toEqual({
        ended: false,
        reread: true,
        state: {
          view: "stale",
          picked: { action: "archive_zone", targetId: "zone_pissy" },
          reason: "Fermeture",
        },
      });
    },
  );

  it("refused as IDEMPOTENCY_MISMATCH gets a new key, and shows the reference", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await applyChange(previewing, "Fermeture", "tok", undefined));
    expect(state).toMatchObject({
      view: "preview",
      problem: { kind: "refused", reference: "req_idempotency_mismatch" },
      command: { sentFor: null },
    });
    if (state.view !== "preview") return;
    expect(state.command.key).not.toBe("key-first");
  });

  it("refused for want of a role shows the refusal, without ending the session", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    const state = stateIn(await applyChange(previewing, "Fermeture", "tok", undefined));
    expect(state).toMatchObject({ view: "refused", operation: "applyGeographyChange", reference: "req_forbidden" });
  });

  it("whose session the API no longer takes ends it", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await applyChange(previewing, "Fermeture", "tok", undefined)).toEqual({ ended: true });
  });
});

describe("the state the browser sends back", () => {
  it("is taken when it's a preview or a stale preview as the server made them", () => {
    expect(stateOf(previewing)).toEqual(previewing);
    const wanted = { ...previewing, preview: { ...PREVIEW, impact: { ...PREVIEW.impact, open_buying_plans: 12 } } };
    expect(stateOf(wanted)).toEqual(wanted);
    const stale = {
      view: "stale",
      picked: { action: "archive_zone", targetId: "zone_pissy" },
      reason: "x",
    };
    expect(stateOf(stale)).toEqual(stale);
  });

  it("keeps a change in doubt as a UUID or *, and nothing else", () => {
    const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
    expect(stateOf({ ...previewing, unanswered: KEY })).toEqual({ ...previewing, unanswered: KEY });
    expect(stateOf({ ...previewing, unanswered: "*" })).toEqual({ ...previewing, unanswered: "*" });
    expect(stateOf({ ...previewing, unanswered: "key-first" })).toEqual(previewing);
  });

  it("keeps a stale preview's marks, a change in place or in doubt, and only as true", () => {
    const stale = {
      view: "stale",
      picked: { action: "archive_zone", targetId: "zone_pissy" },
      reason: "",
    };
    expect(stateOf({ ...stale, inPlace: true })).toEqual({ ...stale, inPlace: true });
    expect(stateOf({ ...stale, uncertain: true })).toEqual({ ...stale, uncertain: true });
    expect(stateOf({ ...stale, inPlace: "yes", uncertain: "yes" })).toEqual(stale);
  });

  it("is the list when it's anything else, or malformed", () => {
    expect(stateOf(null)).toEqual(LIST);
    expect(stateOf("preview")).toEqual(LIST);
    expect(stateOf({ view: "applied", reason: "" })).toEqual(LIST);
    expect(stateOf({ ...previewing, preview: { action: "archive_zone" } })).toEqual(LIST);
    expect(stateOf({ ...previewing, command: { key: 42, sentFor: null } })).toEqual(LIST);
    expect(stateOf({ ...previewing, reason: "x".repeat(601) })).toEqual(LIST);
    const noZone = { ...PREVIEW, affected_branches: [{ id: "br", name: "Wend" }] };
    expect(stateOf({ ...previewing, preview: noZone })).toEqual(LIST);
    for (const open_buying_plans of ["12", -1, 1.5]) {
      const impact = { ...PREVIEW.impact, open_buying_plans };
      expect(stateOf({ ...previewing, preview: { ...PREVIEW, impact } })).toEqual(LIST);
    }
    expect(stateOf({ view: "stale", picked: { action: "drop_table", targetId: "x" }, reason: "" })).toEqual(LIST);
  });
});

describe("a reason clipped to the contract's length", () => {
  it("never ends inside a character written with two UTF-16 units", () => {
    expect(clip("ab😀", 3)).toBe("ab");
    expect(clip("ab😀", 4)).toBe("ab😀");
    expect(clip("abc", 2)).toBe("ab");
  });
});
