// The proxy's part in W01, W03 and W04 (proxy.ts, src/api.ts probe): which addresses are a plan's or a shop's,
// and which answers send one to the site's missing page. Only the contract's own word for a page the public
// can't see does; an outage is passed on to the page as unavailable.
import { statusOf } from "@monbro/contracts";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it } from "vitest";

import { pageOf } from "../proxy.ts";
import { probe } from "./api.ts";
import { ownUrl } from "./config.ts";

const PATHS = openapi.paths;
const ENV = { NODE_ENV: "production", MONBRO_API_URL: "https://api.example" } as unknown as NodeJS.ProcessEnv;

const answering = (answer: () => Promise<Response>) => {
  const urls: string[] = [];
  const fetch = (async (url: string | URL | Request) => {
    urls.push(typeof url === "string" ? url : url instanceof URL ? url.href : url.url);
    return answer();
  }) as typeof globalThis.fetch;
  return { urls, fetch };
};

describe("pageOf", () => {
  it("reads a shop's and a plan's address, its id decoded, and nothing else", () => {
    for (const [first, kind] of [
      ["boutique", "storefront"],
      ["plan-offre", "plan"],
      ["plan-achat", "buyingPlan"],
    ] as const) {
      expect(pageOf(`/${first}/id_1`)).toEqual({ kind, id: "id_1" });
      expect(pageOf(`/${first}/id_1/`)).toEqual({ kind, id: "id_1" });
      expect(pageOf(`/${first}/a%2Fb`)).toEqual({ kind, id: "a/b" });
      expect(pageOf(`/${first}/%E9`)).toEqual({ kind, id: "" });
      for (const path of [`/${first}`, `/${first}/`, `/${first}/a/b`, `/${first}s/id_1`]) {
        expect(pageOf(path), path).toBeNull();
      }
    }
    for (const path of ["/", "/aide", "/constructor/x"]) expect(pageOf(path), path).toBeNull();
  });

  it("reads a shop's poster as its shop, and no plan's", () => {
    expect(pageOf("/boutique/id_1/affiche")).toEqual({ kind: "storefront", id: "id_1" });
    expect(pageOf("/boutique/id_1/affiche/")).toEqual({ kind: "storefront", id: "id_1" });
    expect(pageOf("/boutique/affiche")).toEqual({ kind: "storefront", id: "affiche" });
    for (const path of [
      "/plan-offre/id_1/affiche",
      "/plan-achat/id_1/affiche",
      "/boutique/id_1/qr",
      "/boutique/id_1/affiche/x",
    ]) {
      expect(pageOf(path), path).toBeNull();
    }
  });
});

describe("ownUrl", () => {
  it("is where the server listens, by its own two settings", () => {
    for (const [HOSTNAME, PORT, url] of [
      [undefined, undefined, "http://127.0.0.1:3000"],
      ["", "", "http://127.0.0.1:3000"],
      ["0.0.0.0", "3000", "http://127.0.0.1:3000"],
      ["::", "8080", "http://[::1]:8080"],
      ["::1", "3100", "http://[::1]:3100"],
      ["localhost", "3100", "http://localhost:3100"],
      ["127.0.0.2", "3100", "http://127.0.0.2:3100"],
    ]) {
      expect(ownUrl({ NODE_ENV: "production", HOSTNAME, PORT }), HOSTNAME).toBe(url);
    }
  });
});

describe.each([
  {
    kind: "storefront",
    param: "public_id",
    path: "/v1/storefronts/id_1",
    shown:
      PATHS["/v1/storefronts/{public_id}"].get.responses["200"].content["application/json"].examples.maison_awa.value,
  },
  {
    kind: "plan",
    param: "campaign_id",
    path: "/v1/campaigns/id_1",
    shown: PATHS["/v1/campaigns/{campaign_id}"].get.responses["200"].content["application/json"].examples.deposit.value,
  },
  {
    kind: "buyingPlan",
    param: "buying_plan_id",
    path: "/v1/buying-plans/id_1",
    shown:
      PATHS["/v1/buying-plans/{buying_plan_id}"].get.responses["200"].content["application/json"].examples.open.value,
  },
] as const)("probe of a $kind", ({ kind, param, path, shown }) => {
  it("is missing for an id outside the pattern, without a call", async () => {
    const { urls, fetch } = answering(() => Promise.resolve(new Response("{}", { status: 200 })));
    for (const id of ["", "a/b", "é"]) expect(await probe(kind, id, { env: ENV, fetch }), id).toBe("missing");
    expect(urls).toEqual([]);
  });

  it("is missing on the contract's NOT_FOUND or INVALID_REQUEST naming the id alone", async () => {
    const error = (code: "NOT_FOUND" | "INVALID_REQUEST" | "RATE_LIMITED", extra: object = {}) =>
      new Response(JSON.stringify({ code, message: "x", request_id: "r", ...extra }), { status: statusOf(code) });
    const cases: [() => Response, string][] = [
      [() => error("NOT_FOUND"), "missing"],
      [() => error("INVALID_REQUEST", { param }), "missing"],
      [() => new Response("{}", { status: 404 }), "unavailable"],
      [() => error("INVALID_REQUEST", { param: "accept" }), "unavailable"],
      // An answer its page couldn't show.
      [() => new Response("{}", { status: 200 }), "unavailable"],
      [() => new Response(JSON.stringify(shown), { status: 200 }), "ok"],
      [() => error("RATE_LIMITED", { retry_after_seconds: 30 }), "unavailable"],
      [() => new Response("{}", { status: 500 }), "unavailable"],
      [() => new Response("{}", { status: 503 }), "unavailable"],
    ];
    for (const [answer, outcome] of cases) {
      const { urls, fetch } = answering(() => Promise.resolve(answer()));
      expect(await probe(kind, "id_1", { env: ENV, fetch }), outcome).toBe(outcome);
      expect(urls).toEqual([`https://api.example${path}`]);
    }
    const { fetch } = answering(() => Promise.reject(new TypeError("fetch failed")));
    expect(await probe(kind, "id_1", { env: ENV, fetch })).toBe("unavailable");
  });
});
