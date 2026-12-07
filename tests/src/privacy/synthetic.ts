// A test app for proving the privacy harness's and the leak scanner's teeth (harness.test.ts,
// scanner.test.ts): plain Fastify, with the API's defaults (its request ids, `no-store`, its neutral
// 404, one JSON log line per answer), and whatever routes a test plants, faults included. Its world
// lives in memory: no database, so a fault is only ever the test's own.
import { randomBytes } from "node:crypto";
import { messageOf, type ErrorCodeName } from "@monbro/contracts";
import Fastify, { LogController, type FastifyInstance, type FastifyReply } from "fastify";
import type { Target } from "./harness.ts";
import { nameSentinel, phoneSentinel, type World } from "./world.ts";

export const NO_STORE = "private, no-store";

/** An error answer as the API writes it (services/api/src/answers.ts). */
export function errorAnswer(
  reply: FastifyReply,
  status: number,
  code: ErrorCodeName,
  message = messageOf(code),
): FastifyReply {
  return reply
    .code(status)
    .type("application/json; charset=utf-8")
    .send(JSON.stringify({ code, message, request_id: reply.request.id }));
}

export function syntheticApp(plant: (app: FastifyInstance) => void): Target {
  const logs: string[] = [];
  const app = Fastify({
    logger: {
      level: "info",
      stream: { write: (line: string) => void logs.push(line.trimEnd()) },
      serializers: { req: () => ({}), res: () => ({}) },
    },
    logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: false,
    genReqId: () => `req_${randomBytes(16).toString("base64url")}`,
    // A path Fastify can't read answers as one the app doesn't serve, as the API's does.
    frameworkErrors: (_error, request, reply) => {
      reply.header("x-request-id", request.id).header("cache-control", NO_STORE);
      void errorAnswer(reply, 404, "NOT_FOUND");
    },
  });
  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
    reply.header("cache-control", NO_STORE);
  });
  app.addHook("onResponse", async (request, reply) => {
    request.log.info(
      { method: request.method, route: request.routeOptions.url ?? "(none)", status: reply.statusCode },
      "answered",
    );
  });
  app.setNotFoundHandler((_request, reply) => errorAnswer(reply, 404, "NOT_FOUND"));
  plant(app);
  return { app, logs };
}

/** A world in memory: two buyers' names and numbers, and the signed-in roles' tokens. */
export function fakeWorld(): World & { ownerName: string; ownerPhone: string; hidden: string } {
  const ownerName = nameSentinel("the owning buyer's name", ["buyer.owner"]);
  const otherName = nameSentinel("the other buyer's name", ["buyer.other"]);
  const ownerPhone = phoneSentinel("the owning buyer's number");
  const tokens = {
    guest: undefined,
    "buyer.owner": `tok_${randomBytes(12).toString("hex")}`,
    "buyer.other": `tok_${randomBytes(12).toString("hex")}`,
  };
  return {
    ids: { locality: "loc_fake", zone: "zon_fake", owner: "usr_owner", other: "usr_other" },
    tokens,
    sentinels: [
      ownerName,
      otherName,
      ownerPhone,
      { label: "the owning buyer's token", forms: [tokens["buyer.owner"]], visibleTo: [] },
      { label: "the other buyer's token", forms: [tokens["buyer.other"]], visibleTo: [] },
    ],
    ownerName: ownerName.name,
    ownerPhone: ownerPhone.e164,
    hidden: `var_${randomBytes(16).toString("base64url")}`,
    remove: () => Promise.resolve(),
  };
}
