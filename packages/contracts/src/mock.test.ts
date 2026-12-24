// The mock's smoke test: Prism serves openapi.json as the web and app lanes will use it
// (docs/MILESTONES.md, "Lanes"). It proves the mock answers each read with its fixture, the headers
// the contract names, an error example on request, and refuses a request whose shape is wrong as the
// API does. It proves nothing about authorization, time, idempotency or stock, which only the API's
// own tests can. Adapted from Tadayo's packages/contracts/src/mock.test.ts (beurni2/tadayo at
// 9e4fda0, ADR-018).
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

import Schema from "typebox/schema";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildDocument } from "./document.ts";
import { ApiError } from "./errors.ts";
import { OPERATIONS } from "./operations/index.ts";
import { metaOf } from "./registry.ts";
import { unknownKeys } from "./strict.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
let prism: ChildProcess | undefined;
let base = "";
let output = "";

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("no port"));
      });
    });
  });
}

beforeAll(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${String(port)}`;
  const child = spawn(
    `${root}node_modules/.bin/prism`,
    ["mock", "--host", "127.0.0.1", "--port", String(port), "openapi.json"],
    {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  prism = child;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Prism didn't start:\n${output}`));
    }, 45_000);
    const read = (chunk: Buffer): void => {
      output += chunk.toString();
      if (output.includes("Prism is listening")) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Prism exited with ${String(code)}:\n${output}`));
    });
  });
}, 60_000);

afterAll(() => {
  prism?.kill();
});

const signedIn = { authorization: "Bearer mock-access-token-ben" };
const document = buildDocument();
const isError = Schema.Compile(ApiError);

async function call(
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: unknown,
): Promise<{ status: number; json: unknown; headers: Headers }> {
  const response = await fetch(base + path, {
    method,
    headers: {
      accept: "application/json",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const type = response.headers.get("content-type") ?? "";
  const text = await response.text();
  const json = text && type.includes("json") ? (JSON.parse(text) as unknown) : undefined;
  return { status: response.status, json, headers: response.headers };
}

function codeOf(json: unknown): string {
  return isError.Check(json) ? json.code : `not an error: ${JSON.stringify(json)}`;
}

describe("the Prism mock", () => {
  it("refuses a request without a session with UNAUTHENTICATED, and says no-store", async () => {
    const answer = await call("GET", "/v1/me");
    expect(answer.status).toBe(401);
    expect(codeOf(answer.json)).toBe("UNAUTHENTICATED");
    expect(answer.headers.get("cache-control")).toBe("private, no-store");
  });

  it("answers a public sign-in step without a session, with the masked number", async () => {
    const answer = await call("POST", "/v1/auth/code", {}, { phone: "+22600000001", installation_id: randomUUID() });
    expect(answer.status).toBe(202);
    expect(answer.json).toMatchObject({ challenge_id: "chl_ben_1", phone_suffix: "01" });
  });

  it("refuses a number outside Burkina Faso, and an unknown field, with INVALID_REQUEST", async () => {
    const foreign = await call("POST", "/v1/auth/code", {}, { phone: "+22500000001", installation_id: randomUUID() });
    expect(foreign.status).toBe(422);
    expect(codeOf(foreign.json)).toBe("INVALID_REQUEST");
    const unknown = await call(
      "POST",
      "/v1/auth/code",
      {},
      { phone: "+22600000001", installation_id: randomUUID(), channel: "sms" },
    );
    expect(unknown.status).toBe(422);
    expect(codeOf(unknown.json)).toBe("INVALID_REQUEST");
  });

  it("answers with the example a `Prefer` header names", async () => {
    const answer = await call(
      "POST",
      "/v1/auth/verify",
      { prefer: "example=second_factor" },
      {
        challenge_id: "chl_ben_1",
        code: "123456",
        installation_id: randomUUID(),
        client: "studio",
      },
    );
    expect(answer.status).toBe(200);
    expect(answer.json).toMatchObject({ step: "second_factor", enrollment_required: false });
  });

  it("answers a Studio sign-in that must enrol the second factor first, on request", async () => {
    const answer = await call(
      "POST",
      "/v1/auth/verify",
      { prefer: "example=second_factor_enrollment" },
      { challenge_id: "chl_ben_1", code: "123456", installation_id: randomUUID(), client: "studio" },
    );
    expect(answer.status).toBe(200);
    expect(answer.json).toMatchObject({ step: "second_factor", enrollment_required: true });
  });

  it("answers FORBIDDEN to a Studio sign-in by a number that isn't staff, on request", async () => {
    const answer = await call(
      "POST",
      "/v1/auth/verify",
      { prefer: "code=403, example=FORBIDDEN" },
      { challenge_id: "chl_ben_1", code: "123456", installation_id: randomUUID(), client: "studio" },
    );
    expect(answer.status).toBe(403);
    expect(codeOf(answer.json)).toBe("FORBIDDEN");
  });

  it("refuses a code request whose installation id is missing or isn't one", async () => {
    for (const body of [{ phone: "+22600000001", installation_id: "not-a-uuid" }, { phone: "+22600000001" }]) {
      const answer = await call("POST", "/v1/auth/code", {}, body);
      expect(answer.status).toBe(422);
      expect(codeOf(answer.json)).toBe("INVALID_REQUEST");
    }
  });

  it("refuses to start an enrolment whose installation id is missing or isn't one", async () => {
    for (const body of [
      { second_factor_token: "mock-second-factor-token", installation_id: "not-a-uuid" },
      { second_factor_token: "mock-second-factor-token" },
    ]) {
      const answer = await call("POST", "/v1/auth/second-factor/enrollment", {}, body);
      expect(answer.status).toBe(422);
      expect(codeOf(answer.json)).toBe("INVALID_REQUEST");
    }
  });

  it("answers an error example on request, with Retry-After on a 429", async () => {
    const wrong = await call(
      "POST",
      "/v1/auth/verify",
      { prefer: "code=422, example=CODE_INVALID" },
      {
        challenge_id: "chl_ben_1",
        code: "000000",
        installation_id: randomUUID(),
        client: "app",
      },
    );
    expect(wrong.status).toBe(422);
    expect(wrong.json).toMatchObject({ code: "CODE_INVALID", attempts_left: 2 });
    const throttled = await call(
      "POST",
      "/v1/auth/code",
      { prefer: "code=429" },
      { phone: "+22600000001", installation_id: randomUUID() },
    );
    expect(throttled.status).toBe(429);
    expect(codeOf(throttled.json)).toBe("RATE_LIMITED");
    expect(throttled.headers.get("retry-after")).toBe("30");
  });

  it("requires If-Match on a change and an Idempotency-Key on a creation (T54)", async () => {
    const change = { display_name: "Ben" };
    const noVersion = await call("PATCH", "/v1/me", signedIn, change);
    expect(noVersion.status).toBe(422);
    expect(codeOf(noVersion.json)).toBe("INVALID_REQUEST");
    const versioned = await call("PATCH", "/v1/me", { ...signedIn, "if-match": '"3"' }, change);
    expect(versioned.status, JSON.stringify(versioned.json)).toBe(200);

    const movement = { reason: "received", variant_id: "var_smart_tv_43", quantity: 10 };
    const noKey = await call("POST", "/v1/branches/br_wend_electronique_pissy/stock-movements", signedIn, movement);
    expect(noKey.status).toBe(422);
    const keyed = await call(
      "POST",
      "/v1/branches/br_wend_electronique_pissy/stock-movements",
      { ...signedIn, "idempotency-key": randomUUID() },
      movement,
    );
    expect(keyed.status, JSON.stringify(keyed.json)).toBe(201);
    expect(keyed.json).toMatchObject({ reason: "received", on_hand_delta: 10 });
  });

  it("answers a Studio refusal as FORBIDDEN on request", async () => {
    const answer = await call("GET", "/v1/studio/overview", { ...signedIn, prefer: "code=403" });
    expect(answer.status).toBe(403);
    expect(codeOf(answer.json)).toBe("FORBIDDEN");
  });

  // Every read answers with its default example, and the answer is what the schema says.
  const queryValues: Record<string, string> = {
    locality_id: "loc_ouagadougou",
    period: "this_month",
    zone_id: "zone_gounghin",
  };
  for (const op of OPERATIONS) {
    if (op.method !== "get" || !("json" in op.ok)) continue;
    const schema = op.ok.json;
    it(`GET ${op.path} answers with its default example`, async () => {
      const path = op.path.replace(/\{[a-z_]+\}/gu, "x_1");
      const query = new URLSearchParams();
      for (const key of op.query?.required ?? []) {
        const value = queryValues[key];
        if (value === undefined) throw new Error(`${op.id}: give the required query parameter ${key} a value here`);
        query.set(key, value);
      }
      const answer = await call(
        "GET",
        query.size > 0 ? `${path}?${query.toString()}` : path,
        op.public ? {} : signedIn,
      );
      expect(answer.status, JSON.stringify(answer.json)).toBe(op.ok.status);
      expect(answer.headers.get("cache-control")).toBe("private, no-store");
      const check = Schema.Compile(schema);
      expect(check.Check(answer.json), JSON.stringify(check.Errors(answer.json))).toBe(true);
      expect(unknownKeys(document, { $ref: `#/components/schemas/${metaOf(schema)?.id ?? ""}` }, answer.json)).toEqual(
        [],
      );
    });
  }
});
