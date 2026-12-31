// Builds the OpenAPI 3.1 document from the TypeBox schemas and the operations (ADR-005, ADR-031).
// `scripts/openapi.ts` writes it to openapi.json; `openapi:check` and the tests fail when the file
// and this disagree. Adapted from Tadayo's packages/contracts/src/document.ts (beurni2/tadayo at
// 9e4fda0, ADR-018), with TypeBox's JSON Schema in place of zod's conversion.
import type { TSchema } from "typebox";

import { ID_PATTERN } from "./common.ts";
import { ERRORS, statusOf, type ErrorCodeName } from "./errors.ts";
import { errorExample, SUCCESS_EXAMPLES } from "./fixtures/examples.ts";
import { pathParameters, standardErrors, type Operation } from "./operation.ts";
import { OPERATIONS } from "./operations/index.ts";
import { metaOf, namedSchemas } from "./registry.ts";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const API_VERSION = "0.1.0";

const DESCRIPTION = `Mon Bro's v1 API: the seam between the TypeScript API, the app, Founder Studio and the public pages (docs/MILESTONES.md, "Lanes"). This first version covers Stage 0's and Stage 1's endpoints.

Generated from the TypeBox schemas in packages/contracts/src by \`pnpm --filter @monbro/contracts openapi:write\`; never edit it by hand.

Rules every endpoint keeps (spec §28, §32; docs/TECH-DESIGN.md section 6):
- Authentication: the API's own access token as a bearer token (ADR-008), except where an operation is public. Only a session made with the second factor reaches /v1/studio/ (T21).
- Not found means not found: anything the caller may not see answers exactly as a missing thing does, 404 NOT_FOUND (T7). 401 asks for sign-in; 403 refuses an action on something the caller can see.
- The server decides branch scope: every merchant command names its merchant or branch, and the server checks the caller's grant and capability there (T20). Every id a request names, in its path or its body, goes through the authorization module: one the caller may not use answers as a missing one.
- Studio operations name the Studio roles that may call them (x-studio-roles); any other caller gets FORBIDDEN before anything is looked up (spec §32).
- Commands that create records or move stock take an Idempotency-Key. A receipt belongs to its caller, its operation and its key: the same caller, path and body return the original answer, for 30 days, or for one after a guided session's command; a changed path or body is IDEMPOTENCY_MISMATCH (T54). A receipt never keeps a signed URL: a replay signs a fresh one after the check. Changes to a versioned record take If-Match with the version read; a stale one is VERSION_CONFLICT with the current version.
- Errors share one body: a stable code, a safe French message, the request id, and the field or facts that help. 422 for invalid input, 429 with Retry-After for throttling.
- Times are UTC instants, and the server's clock decides: time-sensitive answers carry server_time (T1). Lists are cursor-paged with an opaque cursor and a stable order.
- Projections are whitelists: each answer is its audience's own (T9). No answer carries a phone number but its last two digits (T13), a document's contents, or a storage URL except the caller's own signed upload URL and Studio's short-lived document URL (T14).
- Every answer says Cache-Control: private, no-store.
- Requests refuse fields they don't name; answers may gain fields, so a client ignores the ones it doesn't know.
- Any operation may also answer 500 when the server fails, or 503 when something it needs is out of reach, with no body. Only getHealth and getWorkHealth list their 503.`;

function asObject(value: Json | undefined, where: string): JsonObject {
  if (value === null || value === undefined || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${where}: expected an object`);
  }
  return value;
}

/** Code-unit order, the same in every locale. */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function ref(id: string): JsonObject {
  return { $ref: `#/components/schemas/${id}` };
}

/**
 * A TypeBox schema as the document's JSON Schema: a named schema inside another becomes a `$ref` to
 * its name, TypeBox's own marks (`~kind`) go, and a string enum says its type.
 */
export function toJson(node: unknown, self?: object): Json {
  if (Array.isArray(node)) return node.map((item) => toJson(item));
  if (node === null || typeof node !== "object") return node as Json;
  if (node !== self) {
    const meta = metaOf(node);
    if (meta) return ref(meta.id);
  }
  let out: JsonObject = {};
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith("~")) continue;
    out[key] = toJson(value);
  }
  const values = out.enum;
  if (Array.isArray(values) && out.type === undefined && values.every((value) => typeof value === "string")) {
    out = { type: "string", ...out };
  }
  return out;
}

/** Every named schema, by name. A tagged union becomes a `oneOf` with its discriminator. */
function components(): JsonObject {
  const out: JsonObject = {};
  const entries = [...namedSchemas().entries()].sort(([a], [b]) => byCodeUnit(a, b));
  for (const [id, schema] of entries) {
    const meta = metaOf(schema);
    if (!meta) throw new Error(`${id}: unnamed`);
    if (meta.discriminator) {
      const members = (schema as { anyOf?: unknown[] }).anyOf ?? [];
      out[id] = {
        description: meta.description,
        oneOf: members.map((member) => toJson(member)),
        discriminator: { propertyName: meta.discriminator.propertyName, mapping: { ...meta.discriminator.mapping } },
      };
    } else {
      out[id] = { description: meta.description, ...asObject(toJson(schema, schema), id) };
    }
  }
  return out;
}

function schemaRef(schema: TSchema, where: string): JsonObject {
  const meta = metaOf(schema);
  if (!meta) throw new Error(`${where}: a body or an answer is a named schema (registry.ts)`);
  return ref(meta.id);
}

function parameters(op: Operation): Json[] {
  const list: Json[] = pathParameters(op.path).map((name) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string", pattern: ID_PATTERN },
  }));
  if (op.query) {
    const query = asObject(toJson(op.query, op.query), `${op.id}'s query`);
    const required = new Set((query.required as string[] | undefined) ?? []);
    for (const [name, schema] of Object.entries(asObject(query.properties ?? {}, `${op.id}'s query`))) {
      const field = { ...asObject(schema, `${op.id}.${name}`) };
      const description = field.description;
      delete field.description;
      list.push({
        name,
        in: "query",
        required: required.has(name),
        ...(typeof description === "string" ? { description } : {}),
        schema: field,
      });
    }
  }
  if (op.idempotent) list.push({ $ref: "#/components/parameters/IdempotencyKey" });
  if (op.versioned) list.push({ $ref: "#/components/parameters/IfMatch" });
  return list;
}

const NO_STORE = "private, no-store";

const HEADERS: JsonObject = {
  CacheControl: {
    description:
      "Every answer is for the caller alone: no shared or device cache keeps it (T9, T13). The app keeps what it needs in its own per-account store, with the time of the last refresh (docs/TECH-DESIGN.md section 4).",
    required: true,
    schema: { type: "string", enum: [NO_STORE] },
    example: NO_STORE,
  },
  RetryAfter: {
    description: "Seconds to wait before trying again: the same as the body's retry_after_seconds.",
    required: true,
    schema: { type: "integer", minimum: 1, maximum: 86_400 },
    example: 30,
  },
};

function headerRef(name: string): JsonObject {
  return { $ref: `#/components/headers/${name}` };
}

function success(op: Operation): JsonObject {
  const ok = op.ok;
  if (ok.status === 204) {
    return { "204": { description: op.summary, headers: { "Cache-Control": headerRef("CacheControl") } } };
  }
  const examples = SUCCESS_EXAMPLES[op.id];
  if (!examples || Object.keys(examples).length === 0)
    throw new Error(`${op.id}: give it an example (fixtures/examples.ts)`);
  const named: JsonObject = {};
  for (const [name, example] of Object.entries(examples)) {
    named[name] = { summary: example.summary, value: JSON.parse(JSON.stringify(example.value)) as Json };
  }
  return {
    [String(ok.status)]: {
      description: op.summary,
      headers: { "Cache-Control": headerRef("CacheControl") },
      content: { "application/json": { schema: schemaRef(ok.json, op.id), examples: named } },
    },
  };
}

/** Every error an operation can return, by status, each with its example. */
export function errorsOf(op: Operation): ErrorCodeName[] {
  const codes = [...standardErrors(op), ...(op.errors ?? [])];
  if (new Set(codes).size !== codes.length) throw new Error(`${op.id}: an error is listed twice`);
  return codes;
}

/** One example for each error code, which every operation's errors refer to. */
function errorExamples(): JsonObject {
  const out: JsonObject = {};
  for (const code of Object.keys(ERRORS) as ErrorCodeName[]) {
    out[code] = { summary: ERRORS[code][1], value: JSON.parse(JSON.stringify(errorExample(code))) as Json };
  }
  return out;
}

function failures(op: Operation): JsonObject {
  const byStatus = new Map<number, ErrorCodeName[]>();
  for (const code of errorsOf(op)) byStatus.set(statusOf(code), [...(byStatus.get(statusOf(code)) ?? []), code]);
  const out: JsonObject = {};
  for (const [status, codes] of [...byStatus.entries()].sort(([a], [b]) => a - b)) {
    const examples: JsonObject = {};
    for (const code of codes) examples[code] = { $ref: `#/components/examples/${code}` };
    const headers: JsonObject = { "Cache-Control": headerRef("CacheControl") };
    if (status === 429) headers["Retry-After"] = headerRef("RetryAfter");
    out[String(status)] = {
      description: codes.join(", "),
      headers,
      content: { "application/json": { schema: ref("Error"), examples } },
    };
  }
  if (op.unavailable) {
    out["503"] = {
      description: "The database can't be reached, or didn't answer in time. No body.",
      headers: { "Cache-Control": headerRef("CacheControl") },
    };
  }
  return out;
}

export function buildDocument(): JsonObject {
  const paths: Record<string, JsonObject> = {};
  const ids = new Set<string>();
  for (const op of OPERATIONS) {
    if (ids.has(op.id)) throw new Error(`two operations are called ${op.id}`);
    ids.add(op.id);
    const item = (paths[op.path] ??= {});
    if (op.method in item) throw new Error(`${op.method} ${op.path} is declared twice`);
    const operation: JsonObject = {
      operationId: op.id,
      summary: op.summary,
      description: op.studioRoles ? `${op.description} Studio roles: ${op.studioRoles.join(", ")}.` : op.description,
      ...(op.public ? { security: [] } : {}),
      ...(op.studioRoles ? { "x-studio-roles": [...op.studioRoles] } : {}),
      parameters: parameters(op),
    };
    if (op.body) {
      operation.requestBody = {
        required: op.optionalBody !== true,
        content: { "application/json": { schema: schemaRef(op.body, op.id) } },
      };
    }
    operation.responses = { ...success(op), ...failures(op) };
    item[op.method] = operation;
  }
  const sortedPaths: JsonObject = {};
  for (const path of Object.keys(paths).sort(byCodeUnit)) sortedPaths[path] = paths[path] ?? {};
  return {
    openapi: "3.1.0",
    info: { title: "Mon Bro API", version: API_VERSION, description: DESCRIPTION },
    servers: [
      { url: "https://monbro-api-dev.fly.dev", description: "dev (Fly's own hostname until a domain is chosen)" },
      {
        url: "http://127.0.0.1:4010",
        description:
          "The Prism mock (pnpm --filter @monbro/contracts mock), with the specs' fixtures. It checks a request's shape, not the rules only the API can (authorization, time, idempotency, stock).",
      },
    ],
    security: [{ bearer: [] }],
    paths: sortedPaths,
    components: {
      schemas: components(),
      headers: HEADERS,
      examples: errorExamples(),
      parameters: {
        IdempotencyKey: {
          name: "Idempotency-Key",
          in: "header",
          required: true,
          description:
            "Made when the action starts and reused on every retry of it (T54). A receipt belongs to the caller, the operation and the key: the same caller, path and body return the original answer, for 30 days, or for one after a guided session's command; a changed path or body is IDEMPOTENCY_MISMATCH. The same key from another account is another command.",
          schema: { type: "string", format: "uuid" },
        },
        IfMatch: {
          name: "If-Match",
          in: "header",
          required: true,
          description:
            'The version read, in quotes ("3"). A stale one is VERSION_CONFLICT with the current version (T54).',
          schema: { type: "string", pattern: '^"[1-9][0-9]{0,9}"$' },
        },
      },
      securitySchemes: {
        bearer: {
          type: "http",
          scheme: "bearer",
          description: "The API's own access token, from signing in (ADR-008).",
        },
      },
    },
  };
}
