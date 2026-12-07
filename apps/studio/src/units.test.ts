// Studio's server-side units: the number and code checks, the dates, the cookies' readers and
// their clock, the API client and the mock's gate, the headers.
import { describe, expect, it } from "vitest";

import { call, mockPrefer } from "./api.ts";
import { apiUrl, ConfigError, mockMode, MOCK_API_URL } from "./config.ts";
import { duration, formatDateTime } from "./format.ts";
import { contentSecurityPolicy, FIXED_HEADERS } from "./headers.ts";
import { burkinaNumber, sixDigits } from "./phone.ts";
import { maxAgeUntil, needsRefresh, readSecondFactor, readSession, readSignIn, secondsUntil } from "./session.ts";
import { t } from "./strings.ts";

const vars = (values: Record<string, string>): NodeJS.ProcessEnv => values as NodeJS.ProcessEnv;

// Synthetic numbers only, as the fixtures' +226 00 00 00 0x (T60): never one that could be someone's.
describe("burkinaNumber", () => {
  it("takes eight digits, with spaces, dots or dashes between them", () => {
    expect(burkinaNumber("00 00 00 01")).toBe("+22600000001");
    expect(burkinaNumber("00.00-00.01")).toBe("+22600000001");
    expect(burkinaNumber("00 00 0001")).toBe("+22600000001");
  });
  it("refuses anything else, the prefix included", () => {
    for (const typed of ["", "0000000", "000000011", "+22600000001", "0000000a"]) {
      expect(burkinaNumber(typed)).toBeNull();
    }
  });
});

describe("sixDigits", () => {
  it("takes six digits only", () => {
    expect(sixDigits(" 123 456 ")).toBe("123456");
    expect(sixDigits("12345")).toBeNull();
    expect(sixDigits("12345a")).toBeNull();
  });
});

describe("dates and waits (T48)", () => {
  const now = "2026-12-07T13:00:00Z";
  it("writes the day and the hour in Ouagadougou's time, as FQ29's default and PR #7 write them", () => {
    expect(formatDateTime("2026-12-02T08:40:00Z", { now })).toBe("2\u00a0décembre à 08:40");
    expect(formatDateTime("2026-12-04T18:00:00Z", { now })).toBe("4\u00a0décembre à 18\u00a0h");
    expect(formatDateTime("2026-12-31T23:59:59Z", { now })).toBe("31\u00a0décembre à 23:59");
    expect(formatDateTime("2026-12-01T09:05:00Z", { now })).toBe("1er\u00a0décembre à 09:05");
  });
  it("shows the year only when it isn't the server's current year", () => {
    expect(formatDateTime("2027-01-01T00:00:00Z", { now })).toBe("1er\u00a0janvier\u00a02027 à 0\u00a0h");
    expect(formatDateTime("2027-01-01T00:00:00Z", { now: "2027-01-01T00:00:00Z" })).toBe("1er\u00a0janvier à 0\u00a0h");
  });
  it("refuses what isn't an instant", () => {
    expect(() => formatDateTime("hier", { now })).toThrow();
  });
  it("writes a wait in seconds and minutes, each number held to its unit", () => {
    expect(duration(30)).toBe("30\u00a0s");
    expect(duration(59.2)).toBe("1\u00a0min");
    expect(duration(125)).toBe("2\u00a0min 05\u00a0s");
    expect(duration(-3)).toBe("0\u00a0s");
  });
});

describe("the cookies' clock (T1)", () => {
  const received = { server_time: "2026-12-02T08:40:00Z", received_at: 1_000_000 };
  it("measures from the API's time, plus what Studio's server measured since", () => {
    expect(secondsUntil("2026-12-02T08:41:00Z", received, 1_000_000)).toBe(60);
    expect(secondsUntil("2026-12-02T08:41:00Z", received, 1_045_000)).toBe(15);
    expect(secondsUntil("2026-12-02T08:41:00Z", received, 1_090_000)).toBe(-30);
  });
  it("never sets a cookie to last less than a second", () => {
    expect(maxAgeUntil("2026-12-02T08:39:00Z", received, 1_000_000)).toBe(1);
  });
  it("refreshes an access token with under a minute left", () => {
    const session = {
      access_token: "a",
      access_expires_at: "2026-12-02T08:55:00Z",
      refresh_token: "r",
      refresh_expires_at: "2026-12-02T20:40:00Z",
      ...received,
    };
    expect(needsRefresh(session, 1_000_000)).toBe(false);
    expect(needsRefresh(session, 1_000_000 + 841_000)).toBe(true);
  });
});

describe("the cookies' readers", () => {
  it("read only what Studio wrote, whole", () => {
    expect(readSession(undefined)).toBeNull();
    expect(readSession("not json")).toBeNull();
    expect(readSession(JSON.stringify({ access_token: "a" }))).toBeNull();
    expect(readSignIn(JSON.stringify(["x"]))).toBeNull();
    expect(
      readSecondFactor(
        JSON.stringify({ token: "x", expires_at: "e", server_time: "s", enrollment_required: "yes", received_at: 1 }),
      ),
    ).toBeNull();
    expect(
      readSecondFactor(
        JSON.stringify({ token: "x", expires_at: "e", server_time: "s", enrollment_required: true, received_at: 1 }),
      ),
    ).not.toBeNull();
  });
});

describe("the API's address and the mock's gate", () => {
  it("uses MONBRO_API_URL, or the mock outside production", () => {
    expect(apiUrl(vars({ MONBRO_API_URL: "https://monbro-api-dev.fly.dev/" }))).toBe("https://monbro-api-dev.fly.dev");
    expect(apiUrl({ NODE_ENV: "development" })).toBe(MOCK_API_URL);
    expect(() => apiUrl({ NODE_ENV: "production" })).toThrow(ConfigError);
  });
  it("lets a test choose the mock's fixture only with MONBRO_MOCK=1 and a local API", () => {
    expect(mockMode({ MONBRO_MOCK: "1", NODE_ENV: "production" })).toBe(true);
    expect(mockMode({ NODE_ENV: "development" })).toBe(false);
    expect(mockMode(vars({ MONBRO_MOCK: "1", MONBRO_API_URL: "https://monbro-api-dev.fly.dev" }))).toBe(false);
  });
  it("reads a Prefer value per operation, and nothing that could carry another header", () => {
    const cookie = JSON.stringify({ verifySignInCode: "code=422, example=CODE_INVALID", signOut: "a\r\nX: y" });
    expect(mockPrefer(cookie, "verifySignInCode")).toBe("code=422, example=CODE_INVALID");
    expect(mockPrefer(cookie, "signOut")).toBeUndefined();
    expect(mockPrefer("{", "signOut")).toBeUndefined();
  });
});

describe("call", () => {
  const env = vars({ MONBRO_API_URL: "https://api.example", NODE_ENV: "production" });
  const answer = (status: number, body?: unknown) => () =>
    Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));

  it("sends the bearer token and JSON, and never a mock header against a real API", async () => {
    let seen: Request | undefined;
    const fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      seen = new Request(input, init);
      return Promise.resolve(new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    };
    const result = await call("getStudioOverview", {
      method: "get",
      path: "/v1/studio/overview",
      token: "tok",
      mock: JSON.stringify({ getStudioOverview: "code=403" }),
      fetch,
      env,
    });
    expect(result).toEqual({ ok: true, status: 200, data: { ok: 1 } });
    expect(seen?.url).toBe("https://api.example/v1/studio/overview");
    expect(seen?.headers.get("authorization")).toBe("Bearer tok");
    expect(seen?.headers.get("prefer")).toBeNull();
  });
  it("keeps the contract's error body", async () => {
    const body = { code: "FORBIDDEN", message: "m", request_id: "r" };
    const result = await call("getStudioOverview", { method: "get", path: "/", fetch: answer(403, body), env });
    expect(result).toEqual({ ok: false, kind: "error", status: 403, error: body });
  });
  it("calls anything else unreachable: no network, or an answer outside the contract", async () => {
    const offline = () => Promise.reject(new TypeError("fetch failed"));
    expect(await call("signOut", { method: "post", path: "/", fetch: offline, env })).toEqual({
      ok: false,
      kind: "unreachable",
    });
    expect(await call("signOut", { method: "post", path: "/", fetch: answer(502, { error: "x" }), env })).toEqual({
      ok: false,
      kind: "unreachable",
    });
  });
  it("answers 204 with no body", async () => {
    expect(await call("signOut", { method: "post", path: "/", fetch: answer(204), env })).toEqual({
      ok: true,
      status: 204,
      data: undefined,
    });
  });
});

describe("headers", () => {
  it("allow no inline script or style in production, and only this origin", () => {
    const csp = contentSecurityPolicy("abc", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(FIXED_HEADERS["X-Robots-Tag"]).toBe("noindex, nofollow");
    expect(FIXED_HEADERS["Cache-Control"]).toBe("private, no-store");
    expect(FIXED_HEADERS["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains");
  });
});

describe("strings", () => {
  it("fills placeholders and refuses a missing one", () => {
    expect(t("overview.open", { count: 2 })).toBe("2 en attente");
    expect(() => t("overview.open")).toThrow();
  });
});
