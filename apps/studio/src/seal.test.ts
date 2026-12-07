// Studio's sealed cookies (src/seal.ts; docs/plans/stage-0-studio-cookies.md): what opens, what
// doesn't, and where the key comes from.
import { describe, expect, it } from "vitest";

import { ConfigError } from "./config.ts";
import { cookieKey, DEVELOPMENT_KEY, MAX_SEALED, seal, unseal } from "./seal.ts";

const KEY = Buffer.alloc(32, 7).toString("base64");
const OTHER = Buffer.alloc(32, 9).toString("base64url");
const PRODUCTION = { NODE_ENV: "production", MONBRO_STUDIO_COOKIE_KEY: KEY } as const;
// A synthetic number, as every test uses (T60).
const NUMBER = "+22600000027";
const STEP = JSON.stringify({ challenge_id: "chl_ben_1", phone: NUMBER, phone_suffix: "27" });
const SESSION = JSON.stringify({
  access_token: "mock-access-token-studio",
  refresh_token: "mock-refresh-token-studio",
});

describe("a sealed cookie", () => {
  it("opens with its key and its cookie's name", async () => {
    const sealed = await seal("__Host-mb_signin", STEP, PRODUCTION);
    expect(await unseal("__Host-mb_signin", sealed, PRODUCTION)).toBe(STEP);
  });

  it("shows nothing it holds, only characters a cookie keeps as they are", async () => {
    for (const [name, value] of [
      ["__Host-mb_signin", STEP],
      ["__Host-mb_session", SESSION],
    ] as const) {
      const sealed = await seal(name, value, PRODUCTION);
      expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u);
      // Only strings long enough that a random sealed value can't hold them by chance.
      for (const secret of ["00000027", "22600000027", "mock-access-token", "mock-refresh-token", "chl_ben_1"]) {
        expect(sealed).not.toContain(secret);
      }
      expect(encodeURIComponent(sealed)).toBe(sealed);
    }
  });

  it("is different each time, even for the same value", async () => {
    const first = await seal("__Host-mb_session", SESSION, PRODUCTION);
    const second = await seal("__Host-mb_session", SESSION, PRODUCTION);
    expect(first).not.toBe(second);
  });

  it("doesn't open with another key, in another cookie, or changed", async () => {
    const sealed = await seal("__Host-mb_signin", STEP, PRODUCTION);
    expect(await unseal("__Host-mb_signin", sealed, { ...PRODUCTION, MONBRO_STUDIO_COOKIE_KEY: OTHER })).toBeNull();
    expect(await unseal("__Host-mb_session", sealed, PRODUCTION)).toBeNull();
    const [version, nonce, body] = sealed.split(".") as [string, string, string];
    const flipped = body.startsWith("A") ? `B${body.slice(1)}` : `A${body.slice(1)}`;
    expect(await unseal("__Host-mb_signin", `${version}.${nonce}.${flipped}`, PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", `${version}.${nonce}.${body.slice(0, -4)}`, PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", `v2.${nonce}.${body}`, PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", `${version}.${nonce.slice(2)}.${body}`, PRODUCTION)).toBeNull();
    // Nothing added opens either, nor another spelling of the same bytes.
    expect(await unseal("__Host-mb_signin", `${sealed}.x`, PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", `${sealed}A`, PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", `${version}.${nonce}=.${body}`, PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", `${version}.${nonce}.${body}==`, PRODUCTION)).toBeNull();
  });

  it("refuses to make a cookie a browser would drop", async () => {
    await expect(seal("__Host-mb_session", "x".repeat(MAX_SEALED), PRODUCTION)).rejects.toThrow(/characters/u);
  });

  it("refuses a value in clear, an empty one and none", async () => {
    expect(await unseal("__Host-mb_signin", STEP, PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", "v1..", PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", "", PRODUCTION)).toBeNull();
    expect(await unseal("__Host-mb_signin", undefined, PRODUCTION)).toBeNull();
  });
});

describe("the cookies' key", () => {
  it("is MONBRO_STUDIO_COOKIE_KEY's 32 bytes, in base64 or base64url", () => {
    expect(cookieKey(PRODUCTION)).toEqual(new Uint8Array(32).fill(7));
    expect(cookieKey({ NODE_ENV: "production", MONBRO_STUDIO_COOKIE_KEY: OTHER })).toEqual(new Uint8Array(32).fill(9));
  });

  it("is required in production, and refused if it isn't 32 bytes", () => {
    expect(() => cookieKey({ NODE_ENV: "production" })).toThrow(ConfigError);
    for (const key of [
      "",
      "short",
      Buffer.alloc(16).toString("base64"),
      Buffer.alloc(33).toString("base64"),
      "not base64!",
    ]) {
      expect(() => cookieKey({ NODE_ENV: "production", MONBRO_STUDIO_COOKIE_KEY: key }), key).toThrow(ConfigError);
    }
  });

  it("falls back to the public development key only where Studio shows the fixtures", () => {
    expect(cookieKey({ NODE_ENV: "development" })).toEqual(DEVELOPMENT_KEY);
    expect(cookieKey({ NODE_ENV: "test" })).toEqual(DEVELOPMENT_KEY);
    // Whatever NODE_ENV says, a real API means a real key (next start keeps a NODE_ENV already set).
    const remote = "https://monbro-api-dev.fly.dev";
    // "staging" and no NODE_ENV are outside Next's type for it, which is the point: cast for them.
    const envs: Record<string, string>[] = [
      { MONBRO_API_URL: remote },
      { NODE_ENV: "staging", MONBRO_API_URL: remote },
      { NODE_ENV: "development", MONBRO_API_URL: remote },
      { NODE_ENV: "test", MONBRO_API_URL: remote },
    ];
    for (const env of envs) {
      expect(() => cookieKey(env as NodeJS.ProcessEnv), JSON.stringify(env)).toThrow(ConfigError);
    }
    expect(cookieKey({ NODE_ENV: "production", MONBRO_MOCK: "1", MONBRO_API_URL: "http://127.0.0.1:4111" })).toEqual(
      DEVELOPMENT_KEY,
    );
    // Mock mode against a remote API isn't mock mode (src/config.ts): the key is required.
    expect(() =>
      cookieKey({ NODE_ENV: "production", MONBRO_MOCK: "1", MONBRO_API_URL: "https://monbro-api-dev.fly.dev" }),
    ).toThrow(ConfigError);
  });

  it("refuses the public development key as a configured key, except with the fixtures", () => {
    const configured = Buffer.from(DEVELOPMENT_KEY).toString("base64");
    expect(() => cookieKey({ NODE_ENV: "production", MONBRO_STUDIO_COOKIE_KEY: configured })).toThrow(ConfigError);
    expect(cookieKey({ NODE_ENV: "development", MONBRO_STUDIO_COOKIE_KEY: configured })).toEqual(DEVELOPMENT_KEY);
  });

  it("refuses to seal or open anything without its key in production", async () => {
    await expect(seal("__Host-mb_session", SESSION, { NODE_ENV: "production" })).rejects.toThrow(ConfigError);
    await expect(unseal("__Host-mb_session", "v1.a.b", { NODE_ENV: "production" })).rejects.toThrow(ConfigError);
  });
});
