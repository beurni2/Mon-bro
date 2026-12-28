// The API's routes against the contract (ADR-031), its answers' common form, and its logs (T7, T13).
// No database: the health check runs on a stubbed pool and the tests' fake clock.
import { CodeRequest, OPERATIONS } from "@monbro/contracts";
import Type from "typebox";
import openapi from "@monbro/contracts/openapi.json" with { type: "json" };
import { describe, expect, it, vi } from "vitest";
import { buildApp, nulField } from "./app.ts";
import { HANDLERS, PLANNED } from "./routes.ts";
import { fakeEmbedding } from "./ai/embedding.ts";
import { fakeSpeech } from "./ai/speech.ts";
import { fakeLanguage } from "./ai/language.ts";
import { recordingSms, testAuth } from "./auth/testing.ts";
import type { Pool } from "./db/connection.ts";
import type { SimulatedPages } from "./money/simulated-partner.ts";
import { fakeStorage } from "./storage/testing.ts";
import { fakeClock } from "./time/testing.ts";

type Json = Record<string, unknown>;

/** What a database that's down fails with. */
const DOWN = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432 user=monbro_app"), { code: "ECONNREFUSED" });

/** A pool whose transactions answer the isolation the clocks check, or fail with `failure`. */
function pool(failure?: Error): Pool {
  const tx = (() => Promise.resolve([{ isolation: "read committed" }])) as unknown;
  return {
    begin: (body: (tx: unknown) => unknown) =>
      failure === undefined ? Promise.resolve(body(tx)) : Promise.reject(failure),
  } as unknown as Pool;
}

/** The API on stubbed pools: `failure` is what its requests' pool fails with, `health` the health check's own. */
function app(options: { failure?: Error; health?: Error; sql?: Pool; healthSql?: Pool } = {}) {
  const lines: string[] = [];
  const instance = buildApp(
    {
      sql: options.sql ?? pool(options.failure),
      healthSql: options.healthSql ?? pool(options.health),
      clock: fakeClock("2026-12-02T08:40:00.123456Z"),
      auth: testAuth(),
      sms: recordingSms(),
      environment: "dev",
      storage: fakeStorage(),
      language: fakeLanguage(),
      embedding: fakeEmbedding(),
      speech: fakeSpeech(),
    },
    { logStream: { write: (line) => lines.push(line) } },
  );
  return { instance, lines };
}

describe("the API's routes", () => {
  it("cover every operation of the contract: each built, or planned with the slice that builds it", () => {
    const ids = OPERATIONS.map((op) => op.id);
    for (const id of ids) {
      expect(Object.hasOwn(HANDLERS, id) !== Object.hasOwn(PLANNED, id), `${id}: built xor planned`).toBe(true);
    }
    expect(Object.keys(HANDLERS).filter((id) => !ids.includes(id))).toEqual([]);
    expect(Object.keys(PLANNED).filter((id) => !ids.includes(id))).toEqual([]);
  });

  /** Every route such a server holds. */
  async function routesOf(partnerPages?: SimulatedPages): Promise<string[]> {
    const instance = buildApp(
      {
        sql: pool(),
        healthSql: pool(),
        clock: fakeClock("2026-12-02T08:40:00Z"),
        auth: testAuth(),
        sms: recordingSms(),
        environment: "dev",
        storage: fakeStorage(),
        language: fakeLanguage(),
        embedding: fakeEmbedding(),
        speech: fakeSpeech(),
        partnerPages,
      },
      { logLevel: "silent" },
    );
    await instance.ready();
    // Every route Fastify holds, from its own listing (HEAD comes with each GET). A route under
    // another route's path is printed as its child, four characters in, with only the text it adds:
    // a segment (`/v1/me`, then `└── /zones`), or the rest of one its parent's path begins
    // (`/v1/me`, then `└── rchants` for `/v1/merchants`); a line of any other shape fails the test.
    const parents: string[] = [];
    const registered: string[] = [];
    for (const line of instance.printRoutes({ commonPrefix: false }).split("\n")) {
      if (line.trim() === "") continue;
      const match = /^((?:\u2502 {3}| {4})*)[\u251c\u2514]\u2500\u2500 (\S+)(?: \(([A-Z, ]+)\))?$/u.exec(line);
      expect(match?.[2], line).toBeDefined();
      const depth = (match?.[1] ?? "").length / 4;
      expect(depth, line).toBeLessThanOrEqual(parents.length);
      parents.length = depth;
      const path = `${parents.at(-1) ?? ""}${match?.[2] ?? ""}`;
      parents.push(path);
      for (const method of match?.[3]?.split(", ") ?? []) if (method !== "HEAD") registered.push(`${method} ${path}`);
    }
    return registered.sort();
  }

  it("are registered exactly as openapi.json declares the built operations, and nothing else", async () => {
    const paths = (openapi as { paths: Record<string, Record<string, { operationId: string }>> }).paths;
    const declared = new Map<string, string>();
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        declared.set(operation.operationId, `${method.toUpperCase()} ${path.replace(/\{([a-z_]+)\}/gu, ":$1")}`);
      }
    }
    const want = Object.keys(HANDLERS).map((id) => declared.get(id) ?? `${id} is missing from openapi.json`);
    const registered = await routesOf();
    expect(registered).toEqual(want.sort());
    // An operation that isn't built answers as a path the API doesn't serve: the neutral 404.
    for (const id of Object.keys(PLANNED)) expect(registered, id).not.toContain(declared.get(id));
  });

  it("are those and four of the simulated partner's page, where that partner is, and no other", async () => {
    const page = "/simulation/paiement/:token";
    const nobodys = { open: () => Promise.resolve(null), decide: () => Promise.resolve(null) };
    const ours = await routesOf();
    expect((await routesOf(nobodys)).filter((route) => !ours.includes(route))).toEqual([
      `GET ${page}`,
      `GET ${page}/plus-tard`,
      `POST ${page}/payer`,
      `POST ${page}/refuser`,
    ]);
  });
});

describe("GET /v1/health", () => {
  it("answers the database's clock, to the millisecond, and nothing else (T1)", async () => {
    const { instance } = app();
    const answer = await instance.inject({ method: "GET", url: "/v1/health" });
    expect(answer.statusCode).toBe(200);
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    expect(answer.headers["content-type"]).toBe("application/json; charset=utf-8");
    expect(answer.headers["x-request-id"]).toMatch(/^req_[A-Za-z0-9_-]{22}$/u);
    expect(answer.json()).toEqual({ status: "ok", server_time: "2026-12-02T08:40:00.123Z" });
  });

  it("answers 503 with no body when the database doesn't, and logs only the failure's kind (T13)", async () => {
    const { instance, lines } = app({ health: DOWN });
    const answer = await instance.inject({ method: "GET", url: "/v1/health" });
    expect(answer.statusCode).toBe(503);
    expect(answer.body).toBe("");
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const log = lines.join("");
    expect(log).toMatch(/health_database_unavailable/u);
    expect(log).toMatch(/Error:ECONNREFUSED/u);
    // The planted message's parts, never a bare 5432: pino's own time and pid can hold those digits.
    expect(log).not.toMatch(/connect ECONNREFUSED|monbro_app|127\.0\.0\.1|:5432/u);
  });

  it("asks one question at a time, however many come: whoever comes meanwhile shares its answer, or its failure", async () => {
    const answers: ((failure?: Error) => void)[] = [];
    const waiting = {
      begin: () =>
        new Promise((resolve, reject) => {
          answers.push((failure) => {
            if (failure === undefined) resolve(fakeClock("2026-12-02T08:40:00Z").peek());
            else reject(failure);
          });
        }),
    } as unknown as Pool;
    const { instance } = app({ healthSql: waiting });
    const checks = async (failure?: Error) => {
      const asked = Array.from({ length: 50 }, () => instance.inject({ method: "GET", url: "/v1/health" }));
      await vi.waitFor(() => {
        expect(answers).toHaveLength(1);
      });
      // Every other one is there, waiting, by the event loop's next turn.
      await new Promise((resolve) => setImmediate(resolve));
      answers.splice(0).forEach((answer) => {
        answer(failure);
      });
      return (await Promise.all(asked)).map(({ statusCode }) => statusCode);
    };
    expect(new Set(await checks())).toEqual(new Set([200]));
    // The next is a question of its own.
    expect(new Set(await checks(DOWN))).toEqual(new Set([503]));
    expect(new Set(await checks())).toEqual(new Set([200]));
  });

  it("asks on its own connection: requests that find none, or no database, don't make it fail", async () => {
    const { instance } = app({ failure: Object.assign(new Error("QUEUE_TIMEOUT"), { code: "QUEUE_TIMEOUT" }) });
    expect((await instance.inject({ method: "GET", url: "/v1/localities" })).statusCode).toBe(503);
    expect((await instance.inject({ method: "GET", url: "/v1/health" })).statusCode).toBe(200);
  });
});

describe("GET /v1/health/work", () => {
  const URL = "/v1/health/work";

  it("answers 503 with no body when the database doesn't, and logs only the failure's kind (T13)", async () => {
    const { instance, lines } = app({ failure: DOWN });
    const answer = await instance.inject({ method: "GET", url: URL });
    expect({ status: answer.statusCode, body: answer.body }).toEqual({ status: 503, body: "" });
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const log = lines.join("");
    expect(log).toMatch(
      /health_database_unavailable.*Error:ECONNREFUSED|Error:ECONNREFUSED.*health_database_unavailable/u,
    );
    expect(log).not.toMatch(/connect ECONNREFUSED|monbro_app|127\.0\.0\.1|:5432/u);
  });

  it("asks one question at a time, however many come, and says late or not, without a word more", async () => {
    const answers: ((late: boolean) => void)[] = [];
    const waiting = {
      begin: () =>
        new Promise((resolve) => {
          answers.push((late) => {
            resolve({ now: fakeClock("2026-12-02T08:40:00Z").peek(), late });
          });
        }),
    } as unknown as Pool;
    const { instance } = app({ sql: waiting });
    const checks = async (late: boolean) => {
      const asked = Array.from({ length: 50 }, () => instance.inject({ method: "GET", url: URL }));
      await vi.waitFor(() => {
        expect(answers).toHaveLength(1);
      });
      await new Promise((resolve) => setImmediate(resolve));
      answers.splice(0).forEach((answer) => {
        answer(late);
      });
      return new Set((await Promise.all(asked)).map(({ statusCode, body }) => `${String(statusCode)} ${body}`));
    };
    const well = '200 {"status":"ok","server_time":"2026-12-02T08:40:00.000Z"}';
    expect(await checks(false)).toEqual(new Set([well]));
    expect(await checks(true)).toEqual(new Set(["503 "]));
    expect(await checks(false)).toEqual(new Set([well]));
  });
});

describe("a database that fails a request", () => {
  const read = async (failure: Error) => {
    const { instance, lines } = app({ failure });
    const answer = await instance.inject({ method: "GET", url: "/v1/localities" });
    expect(answer.body).toBe("");
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    const [line] = lines.map((each) => JSON.parse(each) as Json).filter((each) => each["event"] !== undefined);
    expect(line).toMatchObject({ event: "unexpected_failure" });
    expect(lines.join("")).not.toMatch(/monbro_app|Sentinelle/u);
    return { status: answer.statusCode, kind: line?.["kind"] };
  };
  const postgres = (code: string) =>
    Object.assign(new Error("Key (name)=(Sentinelle) already exists"), { name: "PostgresError", code });

  it("answers 503 with no body when it's out of reach or busy, or stopped a statement at its limit", async () => {
    expect(await read(DOWN)).toEqual({ status: 503, kind: "Error:ECONNREFUSED" });
    const queue = Object.assign(new Error("QUEUE_TIMEOUT"), { code: "QUEUE_TIMEOUT" });
    expect(await read(queue)).toEqual({ status: 503, kind: "Error:QUEUE_TIMEOUT" });
    for (const code of ["55P03", "57014", "40P01"]) {
      expect(await read(postgres(code)), code).toEqual({ status: 503, kind: `PostgresError:${code}` });
    }
  });

  it("answers 500 with no body for anything else, a fault of the code's own among them", async () => {
    expect(await read(postgres("23505"))).toEqual({ status: 500, kind: "PostgresError:23505" });
    expect(await read(new TypeError("Sentinelle"))).toEqual({ status: 500, kind: "TypeError" });
  });
});

describe("every answer", () => {
  it("answers a path the API doesn't serve with the neutral NOT_FOUND (T7)", async () => {
    const { instance } = app();
    for (const url of ["/v1/nothing", "/v1/merchants/mer_x/nothing", "/v1/me/zones", "/"]) {
      const answer = await instance.inject({ method: "GET", url });
      expect(answer.statusCode, url).toBe(404);
      expect(answer.headers["cache-control"]).toBe("private, no-store");
      const body = answer.json<Json>();
      expect(Object.keys(body).sort()).toEqual(["code", "message", "request_id"]);
      expect(body["code"]).toBe("NOT_FOUND");
      expect(body["request_id"]).toBe(answer.headers["x-request-id"]);
    }
  });

  it("refuses a body or a query that doesn't match the contract with INVALID_REQUEST, naming the field, never its value", async () => {
    const { instance } = app();
    instance.post("/test/code", { schema: { body: CodeRequest } }, (_request, reply) => reply.send({ ok: true }));
    instance.get(
      "/test/list",
      { schema: { querystring: Type.Object({ limit: Type.Integer({ minimum: 1 }) }) } },
      (request, reply) => reply.send(request.query),
    );
    const send = (payload: string) =>
      instance.inject({ method: "POST", url: "/test/code", payload, headers: { "content-type": "application/json" } });
    const installation_id = "6f1c2a4e-9b7d-4c3a-8e2f-1a2b3c4d5e6f";

    expect((await send(JSON.stringify({ phone: "+22600000001", installation_id }))).statusCode).toBe(200);
    const bad = await send(JSON.stringify({ phone: "+22500000001", installation_id }));
    expect(bad.statusCode).toBe(422);
    expect(bad.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "phone" });
    expect(bad.body).not.toContain("22500000001");
    const missing = await send(JSON.stringify({ installation_id }));
    expect(missing.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "phone" });
    // An unknown field is refused, not stripped; its name isn't echoed back (it's the caller's text),
    // even when it looks like a name the contract could have, and a percent sign in it is only text.
    for (const key of ["<script>", "p00112233", "awa_ouedraogo", "%zz", "%61wa"]) {
      const unknown = await send(JSON.stringify({ phone: "+22600000001", installation_id, [key]: 1 }));
      expect(unknown.statusCode, key).toBe(422);
      expect(unknown.json<Json>(), key).not.toHaveProperty("param");
      // Read without the random request id, which can hold any short run of letters ("zz").
      const facts = unknown.json<Json>();
      delete facts["request_id"];
      expect(JSON.stringify(facts), key).not.toContain(key.replace("%", ""));
    }
    // A body that isn't JSON, a number where a string goes (never coerced), another media type.
    expect((await send("{")).json<Json>()["code"]).toBe("INVALID_REQUEST");
    expect((await send(JSON.stringify({ phone: 22600000001, installation_id }))).statusCode).toBe(422);
    const text = await instance.inject({
      method: "POST",
      url: "/test/code",
      payload: "x",
      headers: { "content-type": "text/plain" },
    });
    expect(text.statusCode).toBe(422);
    const empty = await send("");
    expect(empty.statusCode).toBe(422);
    const large = await send(JSON.stringify({ phone: "+22600000001", pad: "x".repeat(70_000) }));
    expect(large.statusCode).toBe(422);

    // The query: converted from text, then checked; its declared name is given, never its value.
    const list = (query: string) => instance.inject({ method: "GET", url: `/test/list${query}` });
    expect((await list("?limit=5")).json<Json>()).toEqual({ limit: 5 });
    const notNumber = await list("?limit=cinq7011");
    expect(notNumber.statusCode).toBe(422);
    expect(notNumber.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "limit" });
    expect(notNumber.body).not.toContain("cinq7011");
    expect((await list("")).json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "limit" });
  });

  it("names a field inside an object by its path, a list by its own name, and stops before a name the caller made up", async () => {
    const { instance } = app();
    const Body = Type.Object(
      {
        first_branch: Type.Object(
          {
            name: Type.String({ maxLength: 5 }),
            hours: Type.Array(Type.Object({ opens: Type.String({ maxLength: 5 }) }, { additionalProperties: false })),
          },
          { additionalProperties: false },
        ),
      },
      { additionalProperties: false },
    );
    instance.post("/test/nested", { schema: { body: Body } }, (_request, reply) => reply.send({ ok: true }));
    const param = async (body: unknown) => {
      const answer = await instance.inject({ method: "POST", url: "/test/nested", payload: body as object });
      expect(answer.statusCode).toBe(422);
      return answer.json<Json>()["param"];
    };
    expect(await param({ first_branch: { name: "Boutique Awa", hours: [] } })).toBe("first_branch.name");
    expect(await param({ first_branch: { hours: [] } })).toBe("first_branch.name");
    expect(await param({ first_branch: { name: "Awa", hours: [{ opens: "trop long" }] } })).toBe("first_branch.hours");
    expect(await param({})).toBe("first_branch");
    expect(await param({ first_branch: { name: "Awa", hours: [], awa_ouedraogo: 1 } })).toBe("first_branch");
  });

  it("answers a path it can't even read with the neutral NOT_FOUND, its headers and its log line, never echoing it", async () => {
    const { instance, lines } = app();
    // A route with an id, as the later slices' are, so an over-long one reaches Fastify's own refusal
    // (414 without the API's handler), not only the not-found handler.
    instance.get("/test/:id", (_request, reply) => reply.send({ ok: true }));
    for (const url of ["/v1/%E0%A4%A", "/v1/health/%zz00112233", `/test/${"y".repeat(120)}`, `/test/%zz00112233`]) {
      const answer = await instance.inject({ method: "GET", url });
      expect(answer.statusCode, url).toBe(404);
      expect(answer.headers["cache-control"], url).toBe("private, no-store");
      expect(answer.headers["x-request-id"], url).toMatch(/^req_/u);
      expect(answer.json<Json>(), url).toEqual({
        code: "NOT_FOUND",
        message: expect.any(String) as unknown,
        request_id: answer.headers["x-request-id"],
      });
      expect(answer.body, url).not.toContain("00112233");
      expect(answer.body, url).not.toContain("yyyy");
    }
    const answered = lines.map((line) => JSON.parse(line) as Json).filter((line) => line["msg"] === "answered");
    expect(answered.map((line) => [line["status"], line["route"]])).toEqual([
      [404, "(none)"],
      [404, "(none)"],
      [404, "(none)"],
      [404, "(none)"],
    ]);
    expect(lines.join("")).not.toMatch(/00112233|yyyy|unexpected_failure/u);
  });

  it("serves only the methods the contract declares: no HEAD", async () => {
    const { instance } = app();
    const head = await instance.inject({ method: "HEAD", url: "/v1/health" });
    expect(head.statusCode).toBe(404);
    expect(head.headers["cache-control"]).toBe("private, no-store");
  });

  it("logs one line per answer: the route as declared, never a header's value, the query or the path's ids (T13)", async () => {
    const { instance, lines } = app();
    await instance.inject({
      method: "GET",
      url: "/v1/health?phone=%2B22600000001",
      headers: {
        authorization: "Bearer tok_secret_value",
        cookie: "mb_session=cookie_secret",
        "x-request-id": "client-chosen",
      },
    });
    await instance.inject({ method: "GET", url: "/v1/branches/br_secret_id" });
    const log = lines.join("");
    for (const secret of ["tok_secret_value", "cookie_secret", "22600000001", "client-chosen", "br_secret_id"]) {
      expect(log, secret).not.toContain(secret);
    }
    const answered = lines.map((line) => JSON.parse(line) as Json).filter((line) => line["msg"] === "answered");
    expect(answered.map((line) => [line["route"], line["status"]])).toEqual([
      ["/v1/health", 200],
      ["/v1/branches/:branch_id", 401],
    ]);
  });
});

describe("a text the database can't keep", () => {
  it("names the top-level field holding U+0000 at any depth, in a key or a value, and nothing otherwise", () => {
    expect(nulField({ reason: "Motif\u0000" })).toBe("reason");
    expect(nulField({ zone_ids: ["zon_a", "zon\u0000b"], locality_id: "loc_a" })).toBe("zone_ids");
    expect(nulField({ deep: { list: [{ ["k\u0000"]: 1 }] } })).toBe("deep");
    expect(nulField({ reason: "Motif", count: 2, list: [true, null] })).toBeUndefined();
    expect(nulField(undefined)).toBeUndefined();
    expect(nulField("\u0000")).toBeUndefined();
  });
});
