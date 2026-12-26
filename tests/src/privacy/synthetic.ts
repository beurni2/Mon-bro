// A test app for proving the privacy harness's and the leak scanner's teeth (harness.test.ts,
// scanner.test.ts): plain Fastify, with the API's defaults (its request ids, `no-store`, its neutral
// 404, one JSON log line per answer, the work left for after one), and whatever routes a test plants,
// faults included. Its world lives in memory: no database, so a fault is only ever the test's own.
import { randomBytes, randomUUID } from "node:crypto";
import { runAfterReplies } from "@monbro/api/testing";
import { messageOf, type ErrorCodeName } from "@monbro/contracts";
import Fastify, { LogController, type FastifyInstance, type FastifyReply } from "fastify";
import type { Target } from "./harness.ts";
import { ACTIVE_ROLES, type ActiveRole } from "./matrix.ts";
import { nameSentinel, phoneSentinel, type World } from "./world.ts";

export const NO_STORE = "private, no-store";

/** An error answer as the API writes it (services/api/src/answers.ts). */
export function errorAnswer(
  reply: FastifyReply,
  status: number,
  code: ErrorCodeName,
  message = messageOf(code),
  facts: { readonly param?: string } = {},
): FastifyReply {
  return reply
    .code(status)
    .type("application/json; charset=utf-8")
    .send(JSON.stringify({ code, message, ...facts, request_id: reply.request.id }));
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
  // What an answer leaves for after it, as the API runs it (services/api/src/after-reply.ts).
  runAfterReplies(app);
  app.setNotFoundHandler((_request, reply) => errorAnswer(reply, 404, "NOT_FOUND"));
  plant(app);
  return { app, logs };
}

const TOKEN_LABELS: Readonly<Record<string, string>> = {
  "buyer.owner": "the owning buyer's token",
  "buyer.other": "the other buyer's token",
};

/** A world in memory: two buyers' names and numbers, and fixed tokens for each signed-in role. */
export function fakeWorld(): World & { ownerName: string; ownerPhone: string; ownerToken: string; hidden: string } {
  const ownerName = nameSentinel("the owning buyer's name", ["buyer.owner"]);
  const otherName = nameSentinel("the other buyer's name", ["buyer.other"]);
  const ownerPhone = phoneSentinel("the owning buyer's number");
  const tokens: Partial<Record<ActiveRole, string>> = {};
  for (const role of ACTIVE_ROLES) if (role !== "guest") tokens[role] = `mba_${randomBytes(32).toString("base64url")}`;
  return {
    ids: {
      locality: "loc_fake",
      zone: "zon_fake",
      owner: "usr_owner",
      other: "usr_other",
      own: {
        "buyer.owner": { open: "zon_owner_open", archived: "zon_owner_archived" },
        "buyer.other": { open: "zon_other_open", archived: "zon_other_archived" },
      },
      listed: "loc_listed",
      closed: "loc_closed",
      category: "cat_fake",
      studio: { "studio.support": "usr_support", "studio.finance": "usr_finance", "studio.admin": "usr_admin" },
    },
    session(role) {
      const access = tokens[role];
      return Promise.resolve(
        access === undefined
          ? undefined
          : { access, refresh: `mbr_${randomBytes(32).toString("base64url")}`, installation: randomUUID() },
      );
    },
    sentinels: [
      ownerName,
      otherName,
      ownerPhone,
      ...Object.entries(tokens).map(([role, token]) => ({
        label: TOKEN_LABELS[role] ?? `${role}'s token`,
        forms: [token],
        visibleTo: [],
      })),
    ],
    ownerName: ownerName.name,
    ownerPhone: ownerPhone.e164,
    ownerToken: tokens["buyer.owner"] ?? "",
    hidden: `var_${randomBytes(16).toString("base64url")}`,
    remove: () => Promise.resolve(),
  };
}
