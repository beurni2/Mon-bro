// What Mon Bro hasn't done by itself (src/service.ts; spec §33): each work in words, for the contract's own examples,
// nothing else of the answer (T9, T13); an answer Studio can't read whole refused, never read as all going on.
import { LateWork } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import { contractExample } from "./contract-examples.ts";
import { lateLine, pickServiceHealth } from "./service.ts";

const NOW = "2026-12-02T08:40:00Z";
const one = (more: object = {}) => ({
  late: [{ work: "refunds", waiting: 1, since: "2026-12-02T06:10:00Z", ...more }],
  server_time: NOW,
});
const plain = (text: string | undefined) => text?.replace(/\s/gu, " ");

describe("what Mon Bro hasn't done by itself", () => {
  it("is said by what a buyer or a shop misses, how much of it and since when", () => {
    const health = pickServiceHealth(contractExample("getStudioServiceHealth", "late"));
    expect(health?.late.map(({ label, value }) => [label, plain(value)])).toEqual([
      ["Remboursements", "2 en attente depuis le 2 décembre à 06:10"],
      ["Photos et documents envoyés", "1 en attente depuis le 2 décembre à 07:55"],
    ]);
    expect(pickServiceHealth(contractExample("getStudioServiceHealth", "well"))).toEqual({ late: [], serverTime: NOW });
  });

  it("writes a long count as every other", () => {
    expect(pickServiceHealth(one({ work: "search", waiting: 1234 }))?.late[0]?.value).toMatch(
      /^1\u202F234 en attente/u,
    );
  });

  it("has words for each work the contract names, and a line for one it doesn't yet", () => {
    const works = (LateWork.properties.work as unknown as { enum: string[] }).enum;
    const labels = works.map((work) => pickServiceHealth(one({ work }))?.late[0]?.label);
    expect(new Set(labels).size).toBe(works.length);
    expect(labels).not.toContain("Autre travail de Mon Bro");
    expect(pickServiceHealth(one({ work: "messages" }))?.late[0]?.label).toBe("Autre travail de Mon Bro");
  });

  it.each([
    ["no list", { late: undefined }],
    ["a count that isn't one", one({ waiting: "2" })],
    ["no time", one({ since: undefined })],
    ["no hour of its own", { ...one(), server_time: undefined }],
  ])("is refused with %s", (_what, raw) => {
    expect(pickServiceHealth({ server_time: NOW, ...raw })).toBeNull();
  });
});

describe("À traiter's line", () => {
  it("says since when, and nothing without a time", () => {
    expect(plain(lateLine("2026-12-02T06:10:00Z", NOW) ?? "")).toBe("Mon Bro a du retard depuis le 2 décembre à 06:10");
    expect([lateLine(undefined, NOW), lateLine("hier", NOW)]).toEqual([null, null]);
  });
});
