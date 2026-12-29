// Studio's server-side units: the number and code checks, the dates, the cookies' readers and
// their clock, the API client (with what it keeps of an operator) and the mock's gate, the headers,
// and the steps' refusal copy.
import { formatDateTime } from "@monbro/domain/format";
import { describe, expect, it } from "vitest";

import { call, mockPrefer, type ApiErrorBody } from "./api.ts";
import { apiUrl, ConfigError, mockMode, MOCK_API_URL, showsFixtures, siteUrl, storageOrigin } from "./config.ts";
import { countdown, duration } from "./format.ts";
import { contentSecurityPolicy, FIXED_HEADERS } from "./headers.ts";
import { burkinaNumber, PHONE_LENGTH, sixDigits } from "./phone.ts";
import { maxAgeUntil, needsRefresh, readSecondFactor, readSession, readSignIn, secondsUntil } from "./session.ts";
import { codeDigits, failure, nextCode } from "./steps.ts";
import { t } from "./page-strings.ts";

const vars = (values: Record<string, string>): NodeJS.ProcessEnv => values as NodeJS.ProcessEnv;

// Synthetic numbers only, as the fixtures' +226 00 00 00 0x (T60): never one that could be someone's.
describe("burkinaNumber", () => {
  it("takes eight digits, with spaces, dots or dashes between them", () => {
    expect(burkinaNumber("00 00 00 01")).toBe("+22600000001");
    expect(burkinaNumber("00.00-00.01")).toBe("+22600000001");
    expect(burkinaNumber("00 00 0001")).toBe("+22600000001");
  });
  it("takes the whole number too, its prefix written either way", () => {
    for (const typed of ["+226 00 00 00 01", "+22600000001", "00226 00 00 00 01", "00226 00-00-00-01"]) {
      expect(typed.length).toBeLessThanOrEqual(PHONE_LENGTH);
      expect(burkinaNumber(typed)).toBe("+22600000001");
    }
  });
  it("refuses anything else", () => {
    // Too short or too long, a letter, another country's prefix, the prefix alone or without its sign.
    for (const typed of [
      "",
      "0000000",
      "000000011",
      "0000000a",
      "+22500000001",
      "+226",
      "+2260000001",
      "22600000001",
    ]) {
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
  it("writes the day and the hour in Ouagadougou's time, as Studio's copy needs (the shared formatter, FQ29)", () => {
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

  it("counts down in minutes and seconds, as F22 writes it", () => {
    expect(["00:42", "01:00", "02:05", "00:00"]).toEqual([41.2, 60, 125, -3].map(countdown));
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
    const step = { token: "x", phone_suffix: "01", expires_at: "e", server_time: "s", enrollment_required: true };
    expect(readSecondFactor(JSON.stringify({ ...step, enrollment_required: "yes", received_at: 1 }))).toBeNull();
    expect(readSecondFactor(JSON.stringify({ ...step, phone_suffix: undefined, received_at: 1 }))).toBeNull();
    expect(readSecondFactor(JSON.stringify({ ...step, received_at: 1 }))).not.toBeNull();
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
  it("says the data are the mock's fixtures whenever they are, mock mode or not", () => {
    expect(showsFixtures({ MONBRO_MOCK: "1", NODE_ENV: "production" })).toBe(true);
    expect(showsFixtures({ NODE_ENV: "development" })).toBe(true);
    expect(showsFixtures(vars({ MONBRO_API_URL: "https://monbro-api-dev.fly.dev" }))).toBe(false);
    expect(showsFixtures({ NODE_ENV: "production" })).toBe(false);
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
  it("hands back an answer with each operator taken down to its name (T9)", async () => {
    const entry = {
      id: "var_1",
      published: {
        number: 1,
        saved_by: { user_id: "usr_founder" },
        published_by: { user_id: "usr_founder", display_name: "Ben" },
      },
    };
    const result = await call("getStudioCatalogEntry", { method: "get", path: "/", fetch: answer(200, entry), env });
    expect(result).toEqual({
      ok: true,
      status: 200,
      data: { id: "var_1", published: { number: 1, saved_by: {}, published_by: { display_name: "Ben" } } },
    });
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
    }); // A 5xx is never the API's refusal (the contract's carry no body), even shaped like one: a write
    // behind it may have happened, so nothing may say it didn't.
    const shaped = { code: "VALIDATION_FAILED", message: "m", request_id: "r" };
    for (const status of [500, 503]) {
      expect(await call("signOut", { method: "post", path: "/", fetch: answer(status, shaped), env })).toEqual({
        ok: false,
        kind: "unreachable",
      });
    }
    // An error body without its request id has no reference to show.
    expect(
      await call("signOut", {
        method: "post",
        path: "/",
        fetch: answer(409, { code: "STATE_CONFLICT", message: "m" }),
        env,
      }),
    ).toEqual({ ok: false, kind: "unreachable" });
  });
  it("answers 204 with no body", async () => {
    expect(await call("signOut", { method: "post", path: "/", fetch: answer(204), env })).toEqual({
      ok: true,
      status: 204,
      data: undefined,
    });
  });
});

describe("the storage origin", () => {
  it("is the public site's only as an HTTPS address of its own, and none when it isn't set", () => {
    expect(siteUrl({ MONBRO_SITE_URL: "https://monbro.example/" })).toBe("https://monbro.example");
    expect(siteUrl({ MONBRO_SITE_URL: "http://monbro.example" })).toBeNull();
    expect(siteUrl({ MONBRO_SITE_URL: "https://monbro.example/boutique" })).toBeNull();
    expect(siteUrl({})).toBeNull();
  });

  it("is SUPABASE_URL's origin when it is an HTTPS address of its own", () => {
    expect(storageOrigin({ SUPABASE_URL: "https://ref.supabase.co" })).toBe("https://ref.supabase.co");
    expect(storageOrigin({ SUPABASE_URL: "https://ref.supabase.co/" })).toBe("https://ref.supabase.co");
  });

  it("is none without it, or for anything else", () => {
    for (const value of [
      undefined,
      "",
      "http://ref.supabase.co",
      "https://user:pw@ref.supabase.co",
      "https://ref.supabase.co/storage",
      "https://ref.supabase.co/?x=1",
      "ref.supabase.co",
    ]) {
      expect(storageOrigin(value === undefined ? {} : { SUPABASE_URL: value })).toBeNull();
    }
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
    expect(FIXED_HEADERS["Referrer-Policy"]).toBe("same-origin");
    expect(FIXED_HEADERS["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains");
    expect(csp).toContain("img-src 'self';");
    expect(csp).toContain("media-src 'self';");
    expect(csp).toContain("connect-src 'self';");
  });

  it("name the one storage origin for images, recordings and uploads, and nothing else", () => {
    const csp = contentSecurityPolicy("abc", false, "https://ref.supabase.co");
    // By its paths: the public derivatives and the signed originals; uploads to their signed URLs.
    expect(csp).toContain(
      "img-src 'self' https://ref.supabase.co/storage/v1/object/public/ https://ref.supabase.co/storage/v1/object/sign/;",
    );
    // A recording only by the address signed for it.
    expect(csp).toContain("media-src 'self' https://ref.supabase.co/storage/v1/object/sign/;");
    expect(csp).toContain("connect-src 'self' https://ref.supabase.co/storage/v1/object/upload/sign/;");
    expect(csp).not.toMatch(/https:\/\/ref\.supabase\.co[ ;]/u);
    expect(csp).toContain("default-src 'self';");
    expect(csp).toContain("form-action 'self';");
  });
});

describe("strings", () => {
  it("fills placeholders and refuses a missing one", () => {
    expect(t("overview.refreshed", { time: "2 décembre à 08:40" })).toBe("Dernière actualisation · 2 décembre à 08:40");
    expect(() => t("overview.refreshed")).toThrow();
  });
});

describe("a step's copy for a refusal", () => {
  const wrong = {
    one: "signin.secondFactor.wrongOne",
    many: "signin.secondFactor.wrongMany",
    none: "signin.secondFactor.wrongNone",
    locked: "signin.secondFactor.locked",
  } as const;
  const refused = (code: ApiErrorBody["code"], extra: Partial<ApiErrorBody> = {}) =>
    ({ ok: false, kind: "error", status: 422, error: { code, message: "m", request_id: "req_1", ...extra } }) as const;
  const CURRENT = "Code incorrect ou expiré. Saisissez le code actuel de votre application.";

  it("gives handoff 1's line for a wrong authenticator code, then the tries left before the lock (D5)", () => {
    expect(failure(refused("TOTP_INVALID", { attempts_left: 4 }), wrong)).toEqual({
      message: `${CURRENT} Il reste 4 essais avant le blocage du compte.`,
      field: "code",
    });
    expect(failure(refused("TOTP_INVALID", { attempts_left: 1 }), wrong).message).toBe(
      `${CURRENT} Il reste 1 essai avant le blocage du compte.`,
    );
    expect(failure(refused("TOTP_INVALID"), wrong).message).toBe(CURRENT);
  });
  it("says a locked account must be unlocked, with no try left or past the limit, and locks the form", () => {
    const LOCKED = { message: "Compte bloqué après trop d’essais. Un administrateur doit le débloquer.", locked: true };
    // The contract's attempts_left counts the tries before the lock: none left is the lock.
    expect(failure(refused("TOTP_INVALID", { attempts_left: 0 }), wrong)).toEqual(LOCKED);
    expect(failure(refused("RATE_LIMITED"), wrong)).toEqual(LOCKED);
    // A step without a lock (the SMS code) asks for a new code instead.
    const sms = { one: "signin.code.wrongOne", many: "signin.code.wrongMany", none: "signin.code.wrongNone" } as const;
    expect(failure(refused("CODE_INVALID", { attempts_left: 0 }), sms)).toEqual({
      message: "Ce code est incorrect. Demandez un nouveau code.",
      field: "code",
    });
  });
  it("gives the server's wait for a rate limit on a step without a lock", () => {
    expect(failure(refused("RATE_LIMITED", { retry_after_seconds: 30 }))).toEqual({
      message: "Trop de tentatives. Réessayez dans 30\u00a0s.",
      retryAfter: 30,
    });
    // None given: a minute, said and counted alike.
    expect(failure(refused("RATE_LIMITED"))).toMatchObject({ retryAfter: 60 });
  });
  it("never names a field for a refusal it can't place, nor for the API not answering", () => {
    expect(failure(refused("INVALID_REQUEST"), wrong)).toEqual({
      message: "La demande n’a pas été acceptée. Vérifiez la saisie.",
    });
    expect(failure({ ok: false, kind: "unreachable" })).toEqual({
      message: "Le service ne répond pas. Réessayez dans un instant.",
    });
  });
});

describe("codeDigits", () => {
  it("keeps the six digits typed or pasted, and nothing else", () => {
    expect(codeDigits("123 456")).toBe("123456");
    expect(codeDigits("12-34-56-78")).toBe("123456");
    expect(codeDigits("abc")).toBe("");
    expect(codeDigits("\u00a012\u202f34")).toBe("1234");
  });
});

describe("nextCode", () => {
  it("adds what's typed to a code that isn't full", () => {
    expect(nextCode("", "1")).toBe("1");
    expect(nextCode("123", "1234")).toBe("1234");
    expect(nextCode("12345", "123456")).toBe("123456");
    expect(nextCode("123456", "12345")).toBe("12345");
  });
  it("starts a new code with what's typed or pasted into a full one", () => {
    expect(nextCode("000000", "0000006")).toBe("6");
    expect(nextCode("000000", "000000654321")).toBe("654321");
    expect(nextCode("000000", "000000Votre code : 654 321")).toBe("654321");
  });
  it("keeps a pasted message's first six digits, and a value that replaced the whole field", () => {
    expect(nextCode("", "Votre code : 123 456, valable 10 min")).toBe("123456");
    expect(nextCode("000000", "7")).toBe("7");
    expect(nextCode("000000", "1234567")).toBe("123456");
  });
});
