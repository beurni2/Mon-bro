// The API's Fastify app (docs/TECH-DESIGN.md section 6; ADR-005, ADR-031). Each built operation is
// registered from its contract declaration (packages/contracts/src/operations/), with the same
// schemas, checked by TypeBox itself (`TypeBoxValidatorCompiler`), so the server validates exactly
// as the contract's tests do: a body isn't coerced and refuses unknown fields; the query and the
// path are converted from text first.
//
// Every answer says `Cache-Control: private, no-store` and carries `X-Request-Id`. A request that
// doesn't match the contract answers 422 INVALID_REQUEST; a path the API doesn't serve, or one it
// can't even read (a broken percent-escape, an over-long segment), the neutral 404 NOT_FOUND (T7);
// a database out of reach, or that made it wait too long, a bare 503 (./db/failures.ts); any other
// unexpected failure, a bare 500: neither says anything. Only the methods the contract declares are
// served: no HEAD. While the server closes, it finishes what it has and serves until it stops, with no
// 503 of its own.
//
// Logs (T13; ADR-022): one line per answer, with the method, the route as Fastify writes it
// (`/v1/branches/:branch_id`: never the path's ids, the query or a body), the status and the time
// taken, and the request's own id. No header's value is logged, and an error is logged by its kind
// only, since a driver's message can quote the values of a row.

import { TypeBoxValidatorCompiler } from "@fastify/type-provider-typebox";
import { ID_PATTERN, OPERATIONS, pathParameters, type Operation } from "@monbro/contracts";
import Fastify, {
  LogController,
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import Type from "typebox";
import { bare, NO_STORE, problem } from "./answers.ts";
import { afterReply, runAfterReplies } from "./after-reply.ts";
import { authenticate, type Authenticated } from "./auth/sessions.ts";
import { decide, type Request } from "./authz/decide.ts";
import { databaseFailure } from "./db/failures.ts";
import type { Deps } from "./deps.ts";
import { countDenial, leadNamed } from "./eligibility-denials.ts";
import { errorKind } from "./health.ts";
import { newId } from "./ids.ts";
import { servePages } from "./money/simulated-page.ts";
import { fastifyPath, HANDLERS } from "./routes.ts";

declare module "fastify" {
  interface FastifyRequest {
    /** The session behind the request's access token, on an operation that isn't public; else null. */
    authenticated: Authenticated | null;
  }
}

export interface AppOptions {
  /** Where the log lines go: stdout by default; the tests read them (the leak scanner). */
  readonly logStream?: { write(line: string): void };
  readonly logLevel?: "info" | "warn" | "error" | "silent";
  /** How each request is named, in its answer and its log line: at random by default; the privacy matrix's hold no digit. */
  readonly requestId?: () => string;
}

/** The operations any session may call, the app's or Studio's, named one by one: only signing out. */
const ANY_SESSION: ReadonlySet<string> = new Set(["signOut"]);

/**
 * The kind of session an operation that isn't public needs, for the session check: Studio's
 * operations, a Studio session with one of the roles the contract names; signing out, any session;
 * everything else, the app's. A new operation that isn't public is the app's until it's named here.
 */
function callerKind(op: Operation): Request {
  if (op.studioRoles) return { action: "studio.call", roles: op.studioRoles };
  if (ANY_SESSION.has(op.id)) return { action: "session.own" };
  return { action: "app.call" };
}

/** The operations whose body is another's, signed over its bytes: their handler reads it, once the signature holds (T56). */
const RAW_BODY: ReadonlySet<string> = new Set(["receiveProviderEvent"]);
/** The routes of the operations whose body may be left out (the contract's `optionalBody`). */
const MAY_SEND_NO_BODY: ReadonlySet<string> = new Set(
  OPERATIONS.filter((op) => op.optionalBody === true).map((op) => fastifyPath(op)),
);

/** Hands a body over as its bytes, whatever media type it names, or none. */
function handOverBytes(app: FastifyInstance): void {
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("*", { parseAs: "buffer" }, (_request, body, done) => {
    done(null, body);
  });
}

/** The largest body the API reads (the contract's largest request is a few kilobytes). */
export const BODY_LIMIT = 64 * 1024;

/** The schema of the property `name` of `part`, looking through anyOf, oneOf and allOf, if declared. */
function propertyOf(part: unknown, name: string): unknown {
  if (part === null || typeof part !== "object") return undefined;
  const properties = (part as { properties?: unknown }).properties;
  if (properties !== null && typeof properties === "object" && Object.hasOwn(properties, name)) {
    return (properties as Record<string, unknown>)[name];
  }
  for (const key of ["anyOf", "oneOf", "allOf"]) {
    const members = (part as Record<string, unknown>)[key];
    if (!Array.isArray(members)) continue;
    for (const member of members) {
      const found = propertyOf(member, name);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/**
 * The longest start of `segments` that names declared properties, one inside the other, from the
 * route's path, query or body schema. A list's index, or a name the route doesn't declare, ends it.
 */
function declaredPath(request: FastifyRequest, segments: readonly string[]): string[] {
  const schema = request.routeOptions.schema as Record<string, unknown> | undefined;
  let parts: unknown[] = ["params", "querystring", "body"].map((key) => schema?.[key]);
  const path: string[] = [];
  for (const segment of segments) {
    const inner = parts.map((part) => propertyOf(part, segment)).filter((found) => found !== undefined);
    if (inner.length === 0) break;
    path.push(segment);
    parts = inner;
  }
  return path;
}

/**
 * The first field at fault in a validation error, by its declared path (the contract's ApiError
 * `param`: `first_branch.name` inside an object, a list by its own name): never its value, and never
 * a name only the caller wrote (an unknown field is the caller's own text, so the path stops before
 * it). The error's path is a JSON pointer, unescaped as one (RFC 6901), never percent-decoded.
 */
function paramOf(error: FastifyError, request: FastifyRequest): string | undefined {
  const first = error.validation?.[0] as { instancePath?: unknown; params?: Record<string, unknown> } | undefined;
  if (!first) return undefined;
  const pointer = typeof first.instancePath === "string" ? first.instancePath : "";
  const segments = pointer
    .split("/")
    .slice(1)
    .map((segment) => segment.replace(/~1/gu, "/").replace(/~0/gu, "~"));
  const required = first.params?.["requiredProperties"];
  const missing = Array.isArray(required) && typeof required[0] === "string" ? required[0] : undefined;
  const path = declaredPath(request, segments);
  // A missing property is named inside the object that lacks it, when that object is declared.
  const named =
    missing !== undefined && path.length === segments.length ? declaredPath(request, [...segments, missing]) : path;
  return named.length > 0 ? named.join(".") : undefined;
}

/**
 * Fastify's own refusals of what a request carries, before its handler runs: a body that isn't JSON,
 * too large or empty, or of another media type (its content-type parser's errors). Every operation
 * declares INVALID_REQUEST for these (the contract's standardErrors). Any other error, whatever its
 * status, is unexpected.
 */
function refusedContent(error: FastifyError): boolean {
  return (
    typeof error.code === "string" &&
    error.code.startsWith("FST_ERR_CTP_") &&
    (error.statusCode === 400 || error.statusCode === 413 || error.statusCode === 415)
  );
}

/**
 * The answer to a request Fastify refuses before routing it (its `frameworkErrors`): a path it can't
 * read is a path the API doesn't serve. No hook runs for these, so this writes every answer's headers
 * and its log line itself.
 */
function beforeRouting(error: FastifyError, request: FastifyRequest, reply: FastifyReply): void {
  reply.header("x-request-id", request.id);
  const unreadable = error.code === "FST_ERR_BAD_URL" || error.code === "FST_ERR_MAX_PARAM_LENGTH";
  if (!unreadable) request.log.error({ event: "unexpected_failure", kind: errorKind(error) }, "failed");
  void (unreadable ? problem(reply, "NOT_FOUND") : bare(reply, 500));
  request.log.info({ method: request.method, route: "(none)", status: reply.statusCode, ms: 0 }, "answered");
}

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
    genReqId: options.requestId ?? (() => newId("req")),
    bodyLimit: BODY_LIMIT,
    exposeHeadRoutes: false,
    return503OnClosing: false,
    frameworkErrors: beforeRouting,
  });
  app.setValidatorCompiler(TypeBoxValidatorCompiler);
  app.decorateRequest("authenticated", null);

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-request-id", request.id);
    reply.header("cache-control", NO_STORE);
  });
  // An operation whose body may be left out reads none as an empty one (the contract's `optionalBody`).
  app.addHook("preValidation", (request, _reply, done) => {
    if (request.body === undefined && MAY_SEND_NO_BODY.has(request.routeOptions.url ?? "")) request.body = {};
    done();
  });
  // After the contract's validation: a text the contract takes may still hold U+0000, which
  // PostgreSQL's text can't store, so it's refused here as the request's fault, naming its field,
  // rather than reaching the database as a 500.
  app.addHook("preHandler", async (request, reply) => {
    const param = nulField(request.body) ?? nulField(request.query);
    if (param !== undefined) return problem(reply, "INVALID_REQUEST", { param });
    return undefined;
  });
  // Work left for after an answer (./after-reply.ts): an attempt the predicate refused is counted there,
  // never before the answer goes out (T7, T65). Its hook leaves the work before the next one starts it.
  app.addHook("onResponse", (request, reply, done) => {
    const refused = reply.statusCode === 404 || reply.statusCode === 409;
    const lead = refused && request.authenticated ? leadNamed(request) : undefined;
    if (lead !== undefined) afterReply(request, () => countDenial(deps, request, lead));
    done();
  });
  runAfterReplies(app);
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
    // Nothing here may throw: Fastify's fallback would answer with the error's own message.
    try {
      if (error.validation) {
        const param = paramOf(error, request);
        return problem(reply, "INVALID_REQUEST", param !== undefined ? { param } : {});
      }
      if (refusedContent(error)) return problem(reply, "INVALID_REQUEST");
      request.log.error({ event: "unexpected_failure", kind: errorKind(error) }, "failed");
      // The database out of reach or busy, or a statement stopped at its limit (./db/connection.ts): the same
      // request may do better in a moment, and a command's key makes it safe to send again (T54).
      const database = databaseFailure(error);
      if (database === "unavailable" || database === "too_slow") return bare(reply, 503);
    } catch (failure) {
      request.log.error({ event: "unexpected_failure", kind: errorKind(failure) }, "failed");
    }
    return bare(reply, 500);
  });
  app.setNotFoundHandler((_request, reply) => problem(reply, "NOT_FOUND"));

  for (const op of OPERATIONS) {
    const handler = HANDLERS[op.id];
    if (!handler) continue;
    // Each path parameter is an id, as the contract declares it (packages/contracts/src/document.ts).
    const params = pathParameters(op.path);
    const route = (served: FastifyInstance) =>
      served.route({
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
        // Every operation the contract doesn't mark public needs a session, checked as the request
        // arrives, before its body is even read, so a caller without the right one learns nothing
        // about what it sent (T7): no header, or a token that isn't a live access token, answers
        // UNAUTHENTICATED alike; then the authorization module says whether this kind of session may
        // call this kind of operation. The handler asks it again about the object.
        ...(op.public
          ? {}
          : {
              onRequest: async (request: FastifyRequest, reply: FastifyReply) => {
                const found = await authenticate(deps, request.headers.authorization);
                if (!found) return problem(reply, "UNAUTHENTICATED");
                const decision = decide(found.actor, callerKind(op), found.now);
                if (!decision.allowed) return problem(reply, decision.refusal);
                request.authenticated = found;
                return undefined;
              },
            }),
        handler: (request, reply) => handler(deps, request, reply),
      });
    if (!RAW_BODY.has(op.id)) route(app);
    else
      void app.register((served, _options, done) => {
        handOverBytes(served);
        route(served);
        done();
      });
  }
  // `dev`'s payment partner has pages of its own, outside the contract: another company's, which the API serves for it.
  const { partnerPages } = deps;
  if (partnerPages !== undefined)
    void app.register((served, _options, done) => {
      handOverBytes(served);
      servePages(served, partnerPages);
      done();
    });
  return app;
}

/** The top-level field of a parsed body or query holding U+0000 at any depth, if one does. */
export function nulField(value: unknown): string | undefined {
  // A body handed over as bytes is its own handler's to read.
  if (value === null || typeof value !== "object" || Buffer.isBuffer(value)) return undefined;
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if (key.includes("\u0000") || holdsNul(inner)) return key;
  }
  return undefined;
}

function holdsNul(value: unknown): boolean {
  if (typeof value === "string") return value.includes("\u0000");
  if (Array.isArray(value)) return value.some(holdsNul);
  if (value !== null && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).some(
      ([key, inner]) => key.includes("\u0000") || holdsNul(inner),
    );
  }
  return false;
}
