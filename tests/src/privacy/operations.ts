// The contract as the privacy matrix reads it: packages/contracts/openapi.json, the document the
// clients are generated from (ADR-005), so the matrix covers what clients can call, not only what
// the API's code names. Its body schemas come from the same declarations (`OPERATIONS`), which
// `openapi:check` keeps equal to the document.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OPERATIONS, type Operation } from "@monbro/contracts";
import { ROOT } from "../database.ts";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export const DOCUMENT = JSON.parse(
  readFileSync(join(ROOT, "packages", "contracts", "openapi.json"), "utf8"),
) as JsonObject;

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

export interface DocResponse {
  /** The error codes the document lists under this status, by their examples. */
  readonly codes: readonly string[];
  /** Whether the answer has a body. */
  readonly json: boolean;
}

export interface DocOperation {
  readonly id: string;
  readonly method: string;
  /** As the contract writes it: `/v1/branches/{branch_id}`. */
  readonly path: string;
  /** No session needed (`security: []`). */
  readonly public: boolean;
  readonly responses: Readonly<Record<string, DocResponse>>;
  /** The declaration it comes from, with the TypeBox schemas. */
  readonly declared: Operation;
}

function responsesOf(operation: JsonObject): Record<string, DocResponse> {
  const out: Record<string, DocResponse> = {};
  for (const [status, response] of Object.entries(operation["responses"] as JsonObject)) {
    const content = isObject(response) ? response["content"] : undefined;
    const json = isObject(content) ? content["application/json"] : undefined;
    const examples = isObject(json) ? json["examples"] : undefined;
    out[status] = {
      json: json !== undefined,
      codes: Number(status) >= 400 && isObject(examples) ? Object.keys(examples) : [],
    };
  }
  return out;
}

/** Every operation in openapi.json, with the declaration it comes from. */
export function documentOperations(): DocOperation[] {
  const declared = new Map(OPERATIONS.map((op) => [op.id, op]));
  const out: DocOperation[] = [];
  for (const [path, item] of Object.entries(DOCUMENT["paths"] as JsonObject)) {
    if (!isObject(item)) continue;
    for (const method of METHODS) {
      const operation = item[method];
      if (!isObject(operation)) continue;
      const id = operation["operationId"];
      if (typeof id !== "string") throw new Error(`privacy: ${method} ${path} has no operationId`);
      const op = declared.get(id);
      if (!op) throw new Error(`privacy: ${id} is in openapi.json but not declared (run openapi:check)`);
      const security = operation["security"];
      out.push({
        id,
        method: method.toUpperCase(),
        path,
        public: Array.isArray(security) && security.length === 0,
        responses: responsesOf(operation),
        declared: op,
      });
    }
  }
  return out;
}

/** The route as Fastify writes it: `/v1/branches/:branch_id`. */
export function routeOf(path: string): string {
  return path.replace(/\{([a-z_]+)\}/gu, ":$1");
}

/** True when `url` (a path, without its query) is the contract's `path` with an id in each parameter. */
export function pathMatches(path: string, url: string): boolean {
  const pattern = path
    .split(/\{[a-z_]+\}/u)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&"))
    .join("[^/?#]+");
  return new RegExp(`^${pattern}$`, "u").test(url.split("?")[0] ?? "");
}

/**
 * The operation a request to `url` reaches: of those whose path matches, the one with the fewest
 * parameters, as a router prefers a literal segment (`/x/me` before `/x/{id}`).
 */
export function operationAt<T extends { readonly method: string; readonly path: string }>(
  operations: readonly T[],
  method: string,
  url: string,
): T | undefined {
  const parameters = (path: string) => path.split("{").length - 1;
  return operations
    .filter((candidate) => candidate.method === method && pathMatches(candidate.path, url))
    .sort((a, b) => parameters(a.path) - parameters(b.path))[0];
}
