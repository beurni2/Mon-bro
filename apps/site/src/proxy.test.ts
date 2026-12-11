// The proxy's part in W03 (proxy.ts, src/api.ts storefrontIsMissing): which addresses are
// storefronts, and which answers send one to the site's missing page. Anything but a definite
// "doesn't exist for the public" leaves the page to answer.
import { describe, expect, it } from "vitest";

import { storefrontId } from "../proxy.ts";
import { storefrontIsMissing } from "./api.ts";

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

describe("storefrontIsMissing", () => {
  it("is missing for an id outside the pattern, without a call", async () => {
    const { urls, fetch } = answering(() => Promise.resolve(new Response("{}", { status: 200 })));
    for (const id of ["", "a/b", "é"]) expect(await storefrontIsMissing(id, { env: ENV, fetch }), id).toBe(true);
    expect(urls).toEqual([]);
  });

  it("is missing on NOT_FOUND or INVALID_REQUEST alone", async () => {
    const cases: [number, boolean][] = [
      [404, true],
      [400, true],
      [200, false],
      [429, false],
      [500, false],
      [503, false],
    ];
    for (const [status, missing] of cases) {
      const { urls, fetch } = answering(() => Promise.resolve(new Response("{}", { status })));
      expect(await storefrontIsMissing("sf_1", { env: ENV, fetch }), String(status)).toBe(missing);
      expect(urls).toEqual(["https://api.example/v1/storefronts/sf_1"]);
    }
    const { fetch } = answering(() => Promise.reject(new TypeError("fetch failed")));
    expect(await storefrontIsMissing("sf_1", { env: ENV, fetch })).toBe(false);
  });
});
