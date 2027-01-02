// S05's server action on a reported Plan d'achat (app/(studio)/assistance/signalements/plans-achat/[id]/actions.ts), with
// Next's cache and navigation, the cookies, the sign-out and the API client replaced: what the form names is sent, and a
// form Studio wouldn't send (another shape of id, no version, no report, more than a decision names) sends nothing (T54);
// the plan is read again once its decision is recorded; and a session that ended goes to the sign-in.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { decisionStep } from "../app/(studio)/assistance/signalements/plans-achat/[id]/actions.ts";
import { UNSENT } from "../app/(studio)/assistance/signalements/report-steps.ts";
import { call } from "./api.ts";
import { DECIDE_MAX } from "./buying-plans.ts";
import { contractExample } from "./contract-examples.ts";
import { mockCookie, sessionState } from "./cookies.ts";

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

interface Sent {
  readonly report?: string;
  readonly version?: string;
  readonly read?: readonly string[];
  readonly step?: string;
}
const form = ({ report = "pa_1", version = "2", read = ["bpx_1", "bpx_2"], step = "confirm" }: Sent = {}): FormData => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ report, version, step, outcome: "hidden", reason: "Hors sujet." })) {
    data.append(name, value);
  }
  for (const id of read) data.append("read", id);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue(undefined);
  called.mockResolvedValue({
    ok: true,
    status: 201,
    data: contractExample("decideStudioBuyingPlan", "removed"),
  });
});

describe("the decision on a reported Plan d'achat", () => {
  it("sends the plan, the version and the reports its page read, then reads the plan again", async () => {
    await decisionStep(UNSENT, form());
    expect(called).toHaveBeenCalledTimes(1);
    expect(called.mock.calls[0]?.[1]).toMatchObject({
      path: "/v1/studio/buying-plans/pa_1/decisions",
      ifMatch: 2,
      body: { outcome: "removed", report_ids: ["bpx_1", "bpx_2"], reason: "Hors sujet." },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("only shows the decision to check before its own button sends it", async () => {
    const shown = await decisionStep(UNSENT, form({ step: "review" }));
    expect(shown.last?.result.kind).toBe("review");
    expect(called).not.toHaveBeenCalled();
  });

  it("sends nothing from a form Studio wouldn't send", async () => {
    const many = Array.from({ length: DECIDE_MAX + 1 }, (_, n) => `bpx_${String(n)}`);
    for (const wrong of [
      { report: "../x" },
      { report: "" },
      { version: "" },
      { version: "0" },
      { version: "2.5" },
      { read: [] },
      { read: ["bpx_1", "../x"] },
      { read: many },
    ]) {
      expect(await decisionStep(UNSENT, form(wrong)), JSON.stringify(wrong).slice(0, 60)).toEqual(UNSENT);
    }
    expect(called).not.toHaveBeenCalled();
    await decisionStep(UNSENT, form({ read: many.slice(1) }));
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("sends nothing once the session is over", async () => {
    vi.mocked(sessionState).mockResolvedValue(null);
    await expect(decisionStep(UNSENT, form())).rejects.toThrow(/redirect \/connexion/u);
    expect(called).not.toHaveBeenCalled();
  });
});
