// The proxy's part in W03 (proxy.ts, src/api.ts probeStorefront): which addresses are storefronts,
// and which answers send one to the site's missing page. Only the contract's own word for a
// storefront the public can't see does; an outage is passed on to the page as unavailable.
import { statusOf } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import { storefrontId } from "../proxy.ts";
import { probeStorefront } from "./api.ts";

const ENV = { NODE_ENV: "production", MONBRO_API_URL: "https://api.example" } as unknown as NodeJS.ProcessEnv;

const answering = (answer: () => Promise<Response>) => {
  const urls: string[] = [];
  const fetch = (async (url: string | URL | Request) => {
    urls.push(typeof url === "string" ? url : url instanceof URL ? url.href : url.url);
    return answer();
  }) as typeof globalThis.fetch;
  return { urls, fetch };
};

describe("storefrontId", () => {
  it("reads a storefront's address, decoded, and nothing else", () => {
    expect(storefrontId("/boutique/sf_1")).toBe("sf_1");
    expect(storefrontId("/boutique/sf_1/")).toBe("sf_1");
    expect(storefrontId("/boutique/a%2Fb")).toBe("a/b");
    expect(storefrontId("/boutique/%E9")).toBe("");
    for (const path of ["/", "/boutique", "/boutique/", "/boutique/a/b", "/aide", "/boutiques/sf_1"]) {
      expect(storefrontId(path), path).toBeNull();
    }
  });
});

describe("probeStorefront", () => {
  it("is missing for an id outside the pattern, without a call", async () => {
    const { urls, fetch } = answering(() => Promise.resolve(new Response("{}", { status: 200 })));
    for (const id of ["", "a/b", "é"]) expect(await probeStorefront(id, { env: ENV, fetch }), id).toBe("missing");
    expect(urls).toEqual([]);
  });

  it("is missing on the contract's NOT_FOUND or INVALID_REQUEST naming the id alone", async () => {
    const error = (code: "NOT_FOUND" | "INVALID_REQUEST" | "RATE_LIMITED", extra: object = {}) =>
      new Response(JSON.stringify({ code, message: "x", request_id: "r", ...extra }), { status: statusOf(code) });
    const cases: [() => Response, string][] = [
      [() => error("NOT_FOUND"), "missing"],
      [() => error("INVALID_REQUEST", { param: "public_id" }), "missing"],
      [() => new Response("{}", { status: 404 }), "unavailable"],
      [() => error("INVALID_REQUEST", { param: "accept" }), "unavailable"],
      [() => new Response("{}", { status: 200 }), "ok"],
      [() => error("RATE_LIMITED", { retry_after_seconds: 30 }), "unavailable"],
      [() => new Response("{}", { status: 500 }), "unavailable"],
      [() => new Response("{}", { status: 503 }), "unavailable"],
    ];
    for (const [answer, outcome] of cases) {
      const { urls, fetch } = answering(() => Promise.resolve(answer()));
      expect(await probeStorefront("sf_1", { env: ENV, fetch }), outcome).toBe(outcome);
      expect(urls).toEqual(["https://api.example/v1/storefronts/sf_1"]);
    }
    const { fetch } = answering(() => Promise.reject(new TypeError("fetch failed")));
    expect(await probeStorefront("sf_1", { env: ENV, fetch })).toBe("unavailable");
  });
});
