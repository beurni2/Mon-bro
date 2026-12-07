// The API's Fastify app (docs/TECH-DESIGN.md section 6; ADR-005, ADR-031). Each built operation is
// registered from its contract declaration (packages/contracts/src/operations/), with the same
// schemas, checked by TypeBox itself (`TypeBoxValidatorCompiler`), so the server validates exactly
// as the contract's tests do: a body isn't coerced and refuses unknown fields; the query and the
// path are converted from text first.
//
// Every answer says `Cache-Control: private, no-store` and carries `X-Request-Id`. A request that
// doesn't match the contract answers 422 INVALID_REQUEST; a path the API doesn't serve, the neutral
// 404 NOT_FOUND (T7); an unexpected failure, a bare 500 that says nothing.
//
// Logs (T13; ADR-022): one line per answer, with the method, the route as the contract writes it
// (never the path's ids, the query or a body), the status and the time taken, and the request's own
// id. No header's value is logged, and an error is logged by its kind only, since a driver's
// message can quote the values of a row.

import { TypeBoxValidatorCompiler } from "@fastify/type-provider-typebox";
import { ID_PATTERN, OPERATIONS, pathParameters } from "@monbro/contracts";
import Fastify, { LogController, type FastifyError, type FastifyInstance } from "fastify";
import Type from "typebox";
import { bare, NO_STORE, problem } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { errorKind } from "./health.ts";
import { newId } from "./ids.ts";
import { fastifyPath, HANDLERS } from "./routes.ts";

export interface AppOptions {
  /** Where the log lines go: stdout by default; the tests read them (the leak scanner). */
  readonly logStream?: { write(line: string): void };
  readonly logLevel?: "info" | "warn" | "error" | "silent";
}

/** The largest body the API reads (the contract's largest request is a few kilobytes). */
export const BODY_LIMIT = 64 * 1024;

/** The first field at fault in a validation error, by name: never its value. */
function paramOf(error: FastifyError): string | undefined {
  const first = error.validation?.[0] as { instancePath?: unknown; params?: Record<string, unknown> } | undefined;
  if (!first) return undefined;
  const path = typeof first.instancePath === "string" ? first.instancePath : "";
  const segment = path.split("/")[1];
  if (segment !== undefined && segment !== "")
    return decodeURIComponent(segment.replace(/~1/gu, "/").replace(/~0/gu, "~"));
  const required = first.params?.["requiredProperties"];
  if (Array.isArray(required) && typeof required[0] === "string") return required[0];
  return undefined;
}

/** A parameter name the contract could have declared: anything else isn't echoed back. */
const PARAM_NAME = /^[a-z][a-z0-9_]{0,63}$/u;

export function buildApp(deps: Deps, options: AppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: {
      level: options.logLevel ?? "info",
      ...(options.logStream ? { stream: options.logStream } : {}),
      // Nothing of the request or the answer is logged through pino's own serializers: the one line
      // per answer below names what it keeps.
      serializers: { req: () => ({}), res: () => ({}) },
    },
    logController: new LogController({ disableRequestLogging: true }),
    // The request id is the server's own: a client's header is never taken, nor echoed.
    requestIdHeader: false,
    genReqId: () => newId("req"),
    bodyLimit: BODY_LIMIT,
    return503OnClosing: true,
  });
  app.setValidatorCompiler(TypeBoxValidatorCompiler);

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
    reply.header("cache-control", NO_STORE);
  });
  app.addHook("onResponse", async (request, reply) => {
    request.log.info(
      {
        method: request.method,
        route: request.routeOptions.url ?? "(none)",
        status: reply.statusCode,
        ms: Math.round(reply.elapsedTime),
      },
      "answered",
    );
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.validation) {
      const param = paramOf(error);
      return problem(reply, "INVALID_REQUEST", param !== undefined && PARAM_NAME.test(param) ? { param } : {});
    }
    // Fastify's own refusals of what the request carries (a body that isn't JSON, too large, of
    // another media type) are INVALID_REQUEST too: every operation declares it (the contract's
    // standardErrors).
    if (typeof error.statusCode === "number" && error.statusCode >= 400 && error.statusCode < 500) {
      return problem(reply, "INVALID_REQUEST");
    }
    request.log.error({ event: "unexpected_failure", kind: errorKind(error) }, "failed");
    return bare(reply, 500);
  });
  app.setNotFoundHandler((_request, reply) => problem(reply, "NOT_FOUND"));

  for (const op of OPERATIONS) {
    const handler = HANDLERS[op.id];
    if (!handler) continue;
    // Each path parameter is an id, as the contract declares it (packages/contracts/src/document.ts).
    const params = pathParameters(op.path);
    app.route({
      method: op.method.toUpperCase(),
      url: fastifyPath(op),
      schema: {
        ...(params.length > 0
          ? {
              params: Type.Object(
                Object.fromEntries(params.map((name) => [name, Type.String({ pattern: ID_PATTERN })])),
              ),
            }
          : {}),
        ...(op.query ? { querystring: op.query } : {}),
        ...(op.body ? { body: op.body } : {}),
      },
      handler: (request, reply) => handler(deps, request, reply),
    });
  }
  return app;
}
