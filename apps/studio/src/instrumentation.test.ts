// The startup check (instrumentation.ts): a server without its cookie key or API address refuses to
// start (ADR-033), and the build needs neither.
import { afterEach, describe, expect, it, vi } from "vitest";

import { register } from "../instrumentation.ts";
import { ConfigError } from "./config.ts";

const KEY = Buffer.alloc(32, 0x33).toString("base64");
const REMOTE = "https://monbro-api-dev.fly.dev";

afterEach(() => {
  vi.unstubAllEnvs();
});

function server(env: Record<string, string | undefined>): void {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "phase-production-server");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("MONBRO_MOCK", undefined);
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

describe("Studio's server at startup", () => {
  it("starts with its key and the API's address", async () => {
    server({ MONBRO_API_URL: REMOTE, MONBRO_STUDIO_COOKIE_KEY: KEY });
    await expect(register()).resolves.toBeUndefined();
  });

  it("refuses to start without its cookie key", async () => {
    server({ MONBRO_API_URL: REMOTE, MONBRO_STUDIO_COOKIE_KEY: undefined });
    await expect(register()).rejects.toThrow(new ConfigError("MONBRO_STUDIO_COOKIE_KEY is not set"));
  });

  it("refuses to start with a key that isn't 32 bytes", async () => {
    server({ MONBRO_API_URL: REMOTE, MONBRO_STUDIO_COOKIE_KEY: Buffer.alloc(16, 1).toString("base64") });
    await expect(register()).rejects.toThrow(ConfigError);
  });

  it("refuses to start without the API's address", async () => {
    server({ MONBRO_API_URL: undefined, MONBRO_STUDIO_COOKIE_KEY: KEY });
    await expect(register()).rejects.toThrow(new ConfigError("MONBRO_API_URL is not set"));
  });

  it("checks nothing while building, nor in the edge runtime", async () => {
    server({ MONBRO_API_URL: undefined, MONBRO_STUDIO_COOKIE_KEY: undefined });
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    await expect(register()).resolves.toBeUndefined();
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    vi.stubEnv("NEXT_RUNTIME", "edge");
    await expect(register()).resolves.toBeUndefined();
  });
});
