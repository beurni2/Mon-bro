// How an endpoint is declared (ADR-031). `document.ts` turns each declaration into an OpenAPI
// operation and adds the errors every endpoint of its kind returns, so a declaration lists only
// its own. The API's Fastify routes register the same declarations from slice 5. Adapted from
// Tadayo's packages/contracts/src/operation.ts (beurni2/tadayo at 9e4fda0, ADR-018).
import type { TObject, TSchema } from "typebox";

import type { ErrorCodeName } from "./errors.ts";

export type Method = "get" | "post" | "put" | "patch" | "delete";

export type Success = { status: 200 | 201 | 202; json: TSchema } | { status: 204 };

/** Studio's roles (spec §32), as `schemas/studio.ts` `StudioRole` lists them. */
export type StudioRoleName = "admin" | "support" | "finance";

export interface Operation {
  /** The operationId: the generated clients' method name. */
  id: string;
  method: Method;
  path: `/v1/${string}`;
  summary: string;
  /** What it does and the sources it follows (spec, ux, invariants, ADRs). */
  description: string;
  /** No session needed: a guest's read, or a step of signing in. */
  public?: true;
  /** Creates a record, moves stock or issues something: takes an `Idempotency-Key` (T54). */
  idempotent?: true;
  /** Changes a versioned record: takes `If-Match` with the version it read (T54). */
  versioned?: true;
  /** For a Studio operation: the Studio roles that may call it, least privilege first (spec §32). */
  studioRoles?: readonly StudioRoleName[];
  /** Its 503, with no body, is part of what it says (the health check). */
  unavailable?: true;
  query?: TObject;
  body?: TSchema;
  /**
   * The body may be left out, while a client that doesn't send it yet is changed to (its
   * `requestBody` not required): a step toward a required body, never a lasting state.
   */
  bodyOptional?: true;
  ok: Success;
  /** The errors it returns beyond those every endpoint of its kind returns. */
  errors?: ErrorCodeName[];
}

/**
 * The errors every endpoint of a kind returns:
 * - every endpoint: INVALID_REQUEST and RATE_LIMITED;
 * - with a session: UNAUTHENTICATED;
 * - Studio's: FORBIDDEN without a Studio session, before anything is looked up, so it says nothing
 *   about what exists (T7);
 * - naming something by a path parameter, or with a body (whose ids go through the authorization
 *   module too): NOT_FOUND, for missing and not the caller's alike (T7);
 * - with an `Idempotency-Key`: IDEMPOTENCY_MISMATCH; with `If-Match`: VERSION_CONFLICT (T54).
 */
export function standardErrors(op: Operation): ErrorCodeName[] {
  const codes: ErrorCodeName[] = ["INVALID_REQUEST"];
  if (!op.public) codes.push("UNAUTHENTICATED");
  if (op.path.startsWith("/v1/studio/")) codes.push("FORBIDDEN");
  if (op.path.includes("{") || (!op.public && op.body)) codes.push("NOT_FOUND");
  if (op.idempotent) codes.push("IDEMPOTENCY_MISMATCH");
  if (op.versioned) codes.push("VERSION_CONFLICT");
  codes.push("RATE_LIMITED");
  return codes;
}

/** The path's parameters, in order. */
export function pathParameters(path: string): string[] {
  return [...path.matchAll(/\{([a-z_]+)\}/gu)].map((match) => match[1] ?? "");
}
