// The leak scanner's teeth (docs/plans/stage-0-schema.md, "Its teeth"): a test app answers the
// health check with one planted fault at a time, and the check named for the fault catches it.
import { hostname } from "node:os";
import { messageOf } from "@monbro/contracts";
import type { FastifyInstance, FastifyReply } from "fastify";
import { describe, expect, it } from "vitest";
import { runMatrix } from "./harness.ts";
import { ACTIVE_ROLES, everyRole, type Row } from "./matrix.ts";
import { documentOperations } from "./operations.ts";
import { scanAnswer, scanLogs, SCANNER_WHITELISTS, type Check, type Finding, type Whitelists } from "./scanner.ts";
import { errorAnswer, fakeWorld, syntheticApp } from "./synthetic.ts";

const ROW: Row = {
  operationId: "getHealth",
  states: [
    { name: "the database answers", database: "answers", cells: everyRole({ status: 200, audience: "everyone" }) },
  ],
};
const OK = { status: "ok", server_time: "2026-12-02T08:40:00.000Z" };
const world = fakeWorld();
const NNBSP = "\u202f";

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
    expect(sentinel.map((finding) => finding.where)).toEqual(
      ACTIVE_ROLES.filter((role) => role !== "buyer.owner").map((role) => `getHealth as ${role}, the database answers`),
    );
    expect(details(found, "sentinel")).toEqual(["the owning buyer's name is in the body"]);
  });

  it("catches a sentinel in a header, even one the API's answers have", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        json(reply.header("x-request-id", `req_${world.ownerPhone.slice(1)}`), OK),
      ),
    );
    expect(checks(found)).toEqual(["sentinel"]);
    expect(details(found, "sentinel")).toEqual(["the owning buyer's number is in the x-request-id header"]);
  });

  it("catches a 429 without Retry-After, or with one that isn't the body's wait", async () => {
    const limited = (reply: FastifyReply, wait: number) =>
      reply
        .code(429)
        .type("application/json; charset=utf-8")
        .send(
          JSON.stringify({
            code: "RATE_LIMITED",
            message: messageOf("RATE_LIMITED"),
            request_id: reply.request.id,
            retry_after_seconds: wait,
          }),
        );
    const missing = await findings((app) => app.get("/v1/health", (_request, reply) => limited(reply, 60)));
    expect(details(missing, "shape")).toEqual(["a 429 without Retry-After"]);
    const differs = await findings((app) =>
      app.get("/v1/health", (_request, reply) => limited(reply.header("retry-after", "30"), 60)),
    );
    expect(details(differs, "shape")).toEqual(["Retry-After 30 isn't the body's retry_after_seconds 60"]);
    const same = await findings((app) =>
      app.get("/v1/health", (_request, reply) => limited(reply.header("retry-after", "60"), 60)),
    );
    expect(details(same, "shape")).toEqual([]);
  });

  it("catches a header the API's answers don't have, whatever it carries, and Retry-After off a 429", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        json(reply.header("x-debug", "nothing secret").header("retry-after", "30"), OK),
      ),
    );
    expect(checks(found)).toEqual(["shape"]);
    expect(details(found, "shape")).toEqual([
      "the x-debug header isn't one the API's answers have",
      "Retry-After on a 200: the contract gives it only with RATE_LIMITED",
    ]);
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

  it("catches a phone number, a token, a sentinel and a field the API's lines don't have, in a log line", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (request, reply) => {
        request.log.info({ caller: "+226 00 11 22 33" }, "a number nobody planted");
        request.log.info({ authorization: `Bearer ${world.ownerToken}` }, "a header");
        request.log.info({ who: world.ownerName }, "a name");
        request.log.info({ url: request.url, err: { message: "duplicate key" } }, "answered");
        return json(reply, OK);
      }),
    );
    expect(checks(found)).toEqual(["log"]);
    const logged = details(found, "log");
    expect(logged.filter((detail) => detail.startsWith("carries a phone number")).length).toBeGreaterThan(0);
    expect(logged).toContain("carries a bearer token");
    expect(logged).toContain("carries the owning buyer's token");
    expect(logged).toContain("carries the owning buyer's name");
    expect(logged).toContain("carries the request's query");
    for (const field of ["caller", "authorization", "who", "url", "err"]) {
      expect(logged).toContain(`has a field ${field}, which the API's log lines don't have`);
    }
    expect(logged).toContain("has msg not as the API writes it");
  });

  it("catches the fake Storage's address out of place: in a body, in a header, in a log line (T14, T57)", async () => {
    const signed = "https://storage.invalid/storage/v1/object/upload/sign/monbro-private/pending/upl_x?token=abc";
    const inBody = await findings((app) =>
      app.get("/v1/health", (_request, reply) => json(reply, { ...OK, status: signed })),
    );
    const outside = (where: string) =>
      [
        "the fake Storage's address",
        "a signed URL's token",
        "a private object's path",
        "the private bucket's name",
      ].map((mark) => `${mark} is in the ${where}`);
    expect(details(inBody, "storage")).toEqual(outside("body, outside a signed upload URL's own field"));
    const inHeader = await findings((app) =>
      app.get("/v1/health", (_request, reply) => json(reply.header("x-request-id", signed), OK)),
    );
    expect(details(inHeader, "storage")).toEqual(outside("x-request-id header"));
    // Each mark alone, as a body would carry it: a path, a token, the bucket, however written.
    for (const [value, mark] of [
      ["checked/upl_AbCdEfGhIjKlMnOpQrStUv", "a private object's path"],
      ["Pending%2Fupl_AbCdEfGhIjKlMnOpQrStUv", "a private object's path"],
      ["https://example.test/x?token=abc", "a signed URL's token"],
      ["monbro_private", "the private bucket's name"],
    ] as const) {
      const alone = await findings((app) =>
        app.get("/v1/health", (_request, reply) => json(reply, { ...OK, status: value })),
      );
      expect(details(alone, "storage"), value).toEqual([
        `${mark} is in the body, outside a signed upload URL's own field`,
      ]);
    }
    const logged = await findings((app) =>
      app.get("/v1/health", (request, reply) => {
        request.log.info({ route: signed }, "answered");
        request.log.info({ route: "/v1/x?token=abc" }, "answered");
        request.log.info({ route: "/v1/pending/upl_AbCdEfGhIjKlMnOpQrStUv" }, "answered");
        return json(reply, OK);
      }),
    );
    // The three lines, in every role's cell.
    expect(
      logged.filter((finding) => finding.detail === "carries a signed Storage URL or an object's place"),
    ).toHaveLength(3 * ACTIVE_ROLES.length);
  });

  it("finds no storage mark in an upload's status words", async () => {
    for (const status of ["pending", "processing", "ready", "rejected", "checked"]) {
      const answer = await findings((app) =>
        app.get("/v1/health", (_request, reply) => json(reply, { ...OK, status })),
      );
      expect(details(answer, "storage"), status).toEqual([]);
    }
  });

  it("lets a signed upload URL through only at createUpload's upload_url, for its caller", () => {
    const op = documentOperations().find((each) => each.id === "createUpload");
    if (!op) throw new Error("no createUpload in the document");
    const url = "https://storage.invalid/storage/v1/object/upload/sign/monbro-private/pending/upl_x?token=abc";
    const ticket = {
      upload_id: `upl_${"a".repeat(22)}`,
      upload_url: url,
      headers: [{ name: "Content-Type", value: "image/jpeg" }],
      expires_at: "2026-12-02T10:38:00.000Z",
      server_time: "2026-12-02T08:40:00.000Z",
    };
    const answer = (body: unknown) => ({
      where: "createUpload as staff.owner",
      role: "staff.owner" as const,
      status: 201,
      headers: { "cache-control": "private, no-store", "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });
    const storage = (found: Finding[]) => found.filter((finding) => finding.check === "storage");
    expect(scanAnswer(answer(ticket), op, "self", [])).toEqual([]);
    // To another audience, or anywhere but its field: each of the URL's four marks is found.
    expect(storage(scanAnswer(answer(ticket), op, "owner", []))).toHaveLength(4);
    const moved = { ...ticket, headers: [{ name: "Content-Type", value: url }] };
    expect(storage(scanAnswer(answer(moved), op, "self", []))).toHaveLength(4);
  });

  it("finds a number however it's written, each form on its own", () => {
    const line = (value: string) =>
      JSON.stringify({ level: 30, reqId: "req_AbCdEfGhIjKlMnOpQrStUv", msg: "answered", route: value });
    for (const written of [
      "+22600112233",
      "+226 00 11 22 33",
      "+226-00-11-22-33",
      "0022600112233",
      "00112233",
      "00 11 22 33",
      "00.11.22.33",
      "00-11-22-33",
    ]) {
      const found = scanLogs([line(written)], []);
      expect(
        found.some((finding) => finding.detail.startsWith("carries a phone number")),
        written,
      ).toBe(true);
    }
  });

  it("finds a sentinel spaced as French copy writes it, or percent-encoded, in a body or a header", async () => {
    const local = world.ownerPhone.slice(4);
    const spaced = `+226${NNBSP}${local.slice(0, 2)}${NNBSP}${local.slice(2, 4)}${NNBSP}${local.slice(4, 6)}${NNBSP}${local.slice(6)}`;
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        errorAnswer(
          reply.header("x-who", encodeURIComponent(world.ownerName.toUpperCase())),
          422,
          "INVALID_REQUEST",
          `Appel au ${spaced}`,
        ),
      ),
    );
    expect(details(found, "sentinel")).toEqual([
      "the owning buyer's name is in the x-who header",
      "the owning buyer's number is in the body",
    ]);
  });

  it("catches an answer that echoes what the request carried: a cookie, a user agent, a client's request id", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (request, reply) =>
        json(
          reply.header(
            "x-echo",
            `${request.headers.cookie ?? ""} ${request.headers["user-agent"] ?? ""} ${String(request.headers["x-request-id"])}`,
          ),
          OK,
        ),
      ),
    );
    expect(details(found, "sentinel")).toEqual([
      "the request's cookie is in the x-echo header",
      "the request's user agent is in the x-echo header",
      "the client's own request id is in the x-echo header",
    ]);
  });

  it("catches a value hidden under pino's own field names, repeated or not the process's own", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (request, reply) => {
        request.log.info({ hostname: world.ownerPhone, pid: 22_600_123_456 }, "answered");
        return json(reply, OK);
      }),
    );
    const logged = details(found, "log");
    expect(logged).toContain("repeats the field hostname, and only the last one is read");
    expect(logged).toContain("repeats the field pid, and only the last one is read");
    expect(logged).toContain("has hostname not as the API writes it");
    expect(logged).toContain("has pid not as the API writes it");
    const forged = JSON.stringify({ level: 30, time: 22_600_123_456, pid: process.pid, hostname: hostname() });
    expect(scanLogs([forged], world.sentinels).map((finding) => finding.detail)).toEqual([
      "has time not as the API writes it",
    ]);
  });

  it("doesn't take pino's time, an id's digits or a duration for a phone number", () => {
    const line = JSON.stringify({
      level: 30,
      time: Date.now(),
      pid: process.pid,
      hostname: hostname(),
      reqId: "req_00123456AbCdEfGhIjKlMn",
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
