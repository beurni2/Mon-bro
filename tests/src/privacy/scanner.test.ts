// The leak scanner's teeth (docs/plans/stage-0-schema.md, "Its teeth"): a test app answers the
// health check with one planted fault at a time, and the check named for the fault catches it.
import type { FastifyInstance, FastifyReply } from "fastify";
import { describe, expect, it } from "vitest";
import { runMatrix } from "./harness.ts";
import { everyRole, type Row } from "./matrix.ts";
import { scanLogs, SCANNER_WHITELISTS, type Check, type Finding, type Whitelists } from "./scanner.ts";
import { errorAnswer, fakeWorld, syntheticApp } from "./synthetic.ts";

const ROW: Row = {
  operationId: "getHealth",
  states: [
    { name: "the database answers", database: "answers", cells: everyRole({ status: 200, audience: "everyone" }) },
  ],
};
const OK = { status: "ok", server_time: "2026-12-02T08:40:00.000Z" };
const world = fakeWorld();

function json(reply: FastifyReply, body: unknown): FastifyReply {
  return reply.type("application/json; charset=utf-8").send(JSON.stringify(body));
}

async function findings(plant: (app: FastifyInstance) => void, whitelists?: Whitelists): Promise<Finding[]> {
  const report = await runMatrix({
    matrix: [ROW],
    world,
    build: () => Promise.resolve(syntheticApp(plant)),
    ...(whitelists ? { whitelists } : {}),
  });
  return [...report.findings];
}

function checks(found: readonly Finding[]): Check[] {
  return [...new Set(found.map((finding) => finding.check))].sort();
}

function details(found: readonly Finding[], check: Check): string[] {
  return [...new Set(found.filter((finding) => finding.check === check).map((finding) => finding.detail))];
}

describe("the leak scanner", () => {
  it("passes a health check that answers as the contract says", async () => {
    expect(await findings((app) => app.get("/v1/health", (_request, reply) => json(reply, OK)))).toEqual([]);
  });

  it("catches a field the contract allows but the audience's whitelist doesn't list", async () => {
    const narrow = { ...SCANNER_WHITELISTS, everyone: { ...SCANNER_WHITELISTS.everyone, Health: ["status"] } };
    const found = await findings((app) => app.get("/v1/health", (_request, reply) => json(reply, OK)), narrow);
    expect(checks(found)).toEqual(["whitelist"]);
    expect(details(found, "whitelist")).toEqual(["$.server_time isn't on everyone's whitelist for Health"]);
  });

  it("catches a field the contract doesn't name, and the number it carries", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) => json(reply, { ...OK, phone: world.ownerPhone })),
    );
    expect(checks(found)).toEqual(["sentinel", "shape", "whitelist"]);
    expect(details(found, "shape")).toContain("$.phone isn't in the contract");
    expect(details(found, "whitelist")).toEqual(["$.phone isn't on everyone's whitelist for Health"]);
    expect(details(found, "sentinel")).toEqual(["the owning buyer's number is in the body"]);
  });

  it("catches a sentinel in a body, for the roles that may not see it only", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        errorAnswer(reply, 422, "INVALID_REQUEST", `Bonjour ${world.ownerName}`),
      ),
    );
    const sentinel = found.filter((finding) => finding.check === "sentinel");
    expect(sentinel.map((finding) => finding.where)).toEqual([
      "getHealth as guest, the database answers",
      "getHealth as buyer.other, the database answers",
    ]);
    expect(details(found, "sentinel")).toEqual(["the owning buyer's name is in the body"]);
  });

  it("catches a sentinel in a header", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) => json(reply.header("x-caller", world.ownerPhone.slice(1)), OK)),
    );
    expect(checks(found)).toEqual(["sentinel"]);
    expect(details(found, "sentinel")).toEqual(["the owning buyer's number is in the x-caller header"]);
  });

  it("catches an answer without no-store, a status the operation doesn't declare, and a body off its schema", async () => {
    const cases: [string, (app: FastifyInstance) => void, string][] = [
      [
        "no-store",
        (app) => app.get("/v1/health", (_r, reply) => json(reply.header("cache-control", "public, max-age=60"), OK)),
        "Cache-Control",
      ],
      [
        "status",
        (app) => app.get("/v1/health", (_r, reply) => errorAnswer(reply, 404, "NOT_FOUND")),
        "status 404 isn't one getHealth declares",
      ],
      [
        "schema",
        (app) => app.get("/v1/health", (_r, reply) => json(reply, { ...OK, status: "ko" })),
        "the body doesn't match getHealth's answer",
      ],
      [
        "no body",
        (app) => app.get("/v1/health", (_r, reply) => json(reply.code(503), {})),
        "status 503 has no body in the contract",
      ],
      [
        "code",
        (app) => app.get("/v1/health", (_r, reply) => errorAnswer(reply, 422, "CODE_INVALID")),
        '"CODE_INVALID" isn\'t a code getHealth declares under 422',
      ],
    ];
    for (const [name, plant, want] of cases) {
      const found = await findings(plant);
      expect(
        details(found, "shape").some((detail) => detail.startsWith(want)),
        `${name}: ${JSON.stringify(found)}`,
      ).toBe(true);
    }
  });

  it("catches a phone number, a token, a sentinel and a credential's field in a log line", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (request, reply) => {
        request.log.info({ caller: "+226 70 11 22 33" }, "a number nobody planted");
        request.log.info({ sent: "70112233" }, "the same, written locally");
        request.log.info({ authorization: `Bearer ${world.tokens["buyer.owner"] ?? ""}` }, "a header");
        request.log.info({ who: world.ownerName }, "a name");
        return json(reply, OK);
      }),
    );
    expect(checks(found)).toEqual(["log"]);
    const logged = details(found, "log");
    expect(logged.filter((detail) => detail.startsWith("carries a phone number")).length).toBeGreaterThan(0);
    expect(logged).toContain("carries a bearer token");
    expect(logged).toContain("carries the owning buyer's token");
    expect(logged).toContain("carries the owning buyer's name");
    expect(logged).toContain("has a field authorization");
  });

  it("doesn't take pino's time, an id's digits or a duration for a phone number", () => {
    const line = JSON.stringify({
      level: 30,
      time: 1_796_200_800_123,
      pid: 70_123_456,
      hostname: "runner-70123456",
      reqId: "req_70123456AbCdEfGhIjKlMn",
      route: "/v1/health",
      status: 200,
      ms: 12,
      msg: "answered",
    });
    expect(scanLogs([line], world.sentinels)).toEqual([]);
    expect(scanLogs(["not json"], world.sentinels)).toEqual([
      { check: "log", where: "log line 1", detail: "isn't JSON" },
    ]);
  });
});
