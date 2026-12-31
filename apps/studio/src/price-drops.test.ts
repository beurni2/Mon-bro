// The price drops held from a shop's followers (S05 / Baisses de prix; ADR-099; FQ121; T6, T9, T54): the fields the list
// shows, an answer refused whole when one can't be read, and the one command, with the API client and the roles replaced.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { lastCommand, show } from "../app/(studio)/assistance/marche/baisses-de-prix/steps.ts";
import { DROP_FIXTURES } from "../e2e/drop-fixtures.ts";
import { call, type ApiResult } from "./api.ts";
import type { CommandKey } from "./command.ts";
import { dropsHref, pickDropPage } from "./price-drops.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));
const called = vi.mocked(call);

describe("the list", () => {
  const body = DROP_FIXTURES["web-drops"]?.body as { readonly items: readonly Record<string, unknown>[] };

  it("keeps what the page shows, and nothing else of the answer (T9)", () => {
    const page = pickDropPage(body);
    expect(page?.next).toBe("page-2");
    expect(page?.items[0]).toEqual({
      id: "rq_wend_riz_25kg",
      version: 3,
      title: "Riz parfumé Marque du Marché · sac de 25 kg",
      pack: null,
      shop: "Alimentation Wend",
      zone: "Pissy",
      beforeXof: 14_300,
      amountXof: 1_430,
      loweredAt: "2026-12-03T11:00:00Z",
    });
    expect(JSON.stringify(page)).not.toMatch(/br_|zone_|var_/u);
  });

  it("is refused whole when a line can't be read, rather than shown without it", () => {
    for (const [field, value] of [
      ["version", 0],
      ["amount_xof", 1430.5],
      ["before_xof", undefined],
      ["lowered_at", "hier"],
      ["shop", { name: "Alimentation Wend" }],
    ] as const) {
      expect(pickDropPage({ ...body, items: [{ ...body.items[0], [field]: value }] }), field).toBeNull();
    }
  });

  it("follows the API's cursor", () => {
    expect(dropsHref()).toBe("/assistance/marche/baisses-de-prix");
    expect(dropsHref("page 2")).toBe("/assistance/marche/baisses-de-prix?curseur=page+2");
  });
});

describe("showing one to the followers", () => {
  const DROP = { id: "rq_wend_riz_25kg", version: 3 };
  const PRESS = { key: "0b6f1c1e-6f0a-4d0c-9a55-0d8c8f1f7a11", again: false };
  const OTHER = { key: "5d7a2f0e-1b1c-4a3e-8f22-3c9d6e7b8a42", again: false };
  const refusal = (status: number, code: string): ApiResult<never> => ({
    ok: false,
    kind: "error",
    status,
    error: { code, message: "refused", request_id: "req_drop" } as never,
  });
  const press = (last?: CommandKey, by = PRESS, drop = DROP) => show(drop, last, by, "tok", undefined);
  const sent = (index: number) => called.mock.calls[index]?.[1];
  beforeEach(() => called.mockReset());

  it("names the version read, in one command", async () => {
    called.mockResolvedValue({ ok: true, status: 201, data: {} });
    const outcome = await press();
    expect(outcome).toMatchObject({ state: { ended: "shown" }, reread: true });
    expect(called).toHaveBeenCalledTimes(1);
    expect(called.mock.calls[0]?.[0]).toBe("showStudioPriceDrop");
    expect(sent(0)).toMatchObject({
      method: "post",
      path: "/v1/studio/price-drops/rq_wend_riz_25kg/publication",
      ifMatch: 3,
      idempotencyKey: PRESS.key,
    });
    expect(sent(0)).not.toHaveProperty("body");
  });

  it("sends the same key again after no answer, and another for another drop or another version (T54)", async () => {
    called.mockResolvedValue({ ok: false, kind: "unreachable" });
    const first = await press();
    expect(first).toMatchObject({ state: { ended: "unknown" }, reread: false });
    const last = lastCommand(first?.state);
    await press(last, OTHER);
    await press(last, OTHER, { ...DROP, id: "rq_awa_huile_5l" });
    await press(last, OTHER, { ...DROP, version: 4 });
    expect([0, 1, 2, 3].map((index) => sent(index)?.idempotencyKey)).toEqual([
      PRESS.key,
      PRESS.key,
      OTHER.key,
      OTHER.key,
    ]);
    // What the browser sent back is checked.
    for (const planted of [undefined, null, "x", {}, { command: { key: "../x", sentFor: null } }]) {
      expect(lastCommand(planted)).toBeUndefined();
    }
  });

  it("says how each refusal ended, and reads the list again when it changed", async () => {
    for (const [status, code, ended, reread] of [
      [409, "VERSION_CONFLICT", "changed", true],
      [409, "STATE_CONFLICT", "gone", true],
      [404, "NOT_FOUND", "gone", true],
      [403, "FORBIDDEN", "refused", false],
      [429, "RATE_LIMITED", "failed", false],
    ] as const) {
      called.mockResolvedValue(refusal(status, code));
      expect(await press(), code).toMatchObject({ state: { ended }, reread });
    }
    called.mockResolvedValue(refusal(401, "UNAUTHENTICATED"));
    expect(await press()).toBeNull();
  });
});
