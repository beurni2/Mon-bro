// The address of a shop's recording (src/recording.ts; ADR-092; T14, T15), with the API client and the viewer's roles
// replaced: what's asked, for how long the address is good, an address that isn't the project's storage refused, and
// what each answer the contract allows says.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { call, type ApiResult } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { hearRecording } from "./recording.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["finance"])) }));

const called = vi.mocked(call);
const STORAGE = "https://storage.monbro.test";
const URL_SIGNED = `${STORAGE}/storage/v1/object/sign/monbro-private/voice/upl_wend_voix_1?token=web`;

const link = (extra: object = {}): ApiResult<never> => ({
  ok: true,
  status: 200,
  data: { ...(contractExample("getStudioDetailsRecording", "address") as object), url: URL_SIGNED, ...extra } as never,
});
const refusal = (status: number, code: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}` } as never,
});
const hear = (storage: string | null = STORAGE) => hearRecording("rpt_details_wend_riz", "tok", undefined, storage);

beforeEach(() => {
  called.mockReset();
});

describe("a recording's address", () => {
  it("is asked for the report alone, and good for the time the API's clock gives it (T1)", async () => {
    called.mockResolvedValueOnce(link());
    expect(await hear()).toEqual({ kind: "ready", url: URL_SIGNED, seconds: 600 });
    expect(called.mock.calls).toEqual([
      [
        "getStudioDetailsRecording",
        {
          method: "get",
          path: "/v1/studio/details-reports/rpt_details_wend_riz/recording",
          token: "tok",
          mock: undefined,
        },
      ],
    ]);
  });

  it("is none when it's elsewhere, not a private file's, already over, or without a storage origin (T15)", async () => {
    for (const extra of [
      { url: "https://elsewhere.example/storage/v1/object/sign/x?token=web" },
      { url: `${STORAGE}/storage/v1/object/public/x` },
      { url: "not an address" },
      { url_expires_at: "2026-12-02T09:41:00Z" },
      { url_expires_at: "soon" },
    ]) {
      called.mockResolvedValueOnce(link(extra));
      expect(await hear()).toEqual({ kind: "failed" });
    }
    called.mockResolvedValueOnce(link());
    expect(await hear(null)).toEqual({ kind: "failed" });
  });

  it("says what each refusal means", async () => {
    called.mockResolvedValueOnce({ ok: false, kind: "unreachable" });
    expect(await hear()).toEqual({ kind: "failed" });
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(await hear()).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await hear()).toEqual({ kind: "ended" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await hear()).toEqual({ kind: "forbidden", roles: ["finance"], reference: "req_forbidden" });
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(await hear()).toEqual({ kind: "failed", reference: "req_rate_limited" });
  });
});
