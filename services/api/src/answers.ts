// The answers the API writes (the contract's errors, packages/contracts/src/errors.ts; T7, T13).
// Every answer is for its caller alone, so it says `Cache-Control: private, no-store`, as the
// contract does (packages/contracts/src/document.ts). An error's body is the contract's Error: its
// code, its safe French message, the request id, and the few facts its code names, never a value
// the caller sent. One function writes each, so an answer doesn't depend on which of the causes
// behind it ran: NOT_FOUND for missing and for hidden is the same answer (T7). Adapted from
// Tadayo's services/api/src/answers.ts (beurni2/tadayo at 9e4fda0, ADR-018).

import { messageOf, statusOf, type ErrorCodeName } from "@monbro/contracts";
import type { FastifyReply } from "fastify";

export const NO_STORE = "private, no-store";
export const JSON_TYPE = "application/json; charset=utf-8";

/** The facts an error's body may carry beyond its code (the contract's Error schema). */
export interface ErrorFacts {
  /** The field or header at fault, by name: never its value. */
  readonly param?: string;
  readonly current_version?: number;
  readonly attempts_left?: number;
  readonly retry_after_seconds?: number;
  readonly available?: number;
  /** With VERIFICATION_INCOMPLETE: each item still missing, in the contract's VerificationItem order. */
  readonly missing?: readonly string[];
  /** With CATALOG_CHECKS_FAILED: each check that failed, in the contract's CatalogCheckName order. */
  readonly failed_checks?: readonly string[];
  /** With BUYING_PLAN_LIMIT: the caller's own open plan for that product. */
  readonly buying_plan_id?: string;
  /** With ZONE_NOT_ACCEPTED: the shop's zone, one of the plan's, that they'd have to add to theirs. */
  readonly zone?: { readonly id: string; readonly name: string };
}

/** The body of an error, as the contract's Error. */
export function errorBody(code: ErrorCodeName, requestId: string, facts: ErrorFacts = {}): string {
  return JSON.stringify({ code, message: messageOf(code), request_id: requestId, ...facts });
}

/** Sends an error as the contract has it. */
export function problem(reply: FastifyReply, code: ErrorCodeName, facts: ErrorFacts = {}): FastifyReply {
  if (code === "RATE_LIMITED" && facts.retry_after_seconds !== undefined) {
    reply.header("retry-after", String(facts.retry_after_seconds));
  }
  return reply
    .code(statusOf(code))
    .header("cache-control", NO_STORE)
    .type(JSON_TYPE)
    .send(errorBody(code, reply.request.id, facts));
}

/** Sends a status with no body (the health check's 503, an unexpected failure's 500). */
export function bare(reply: FastifyReply, status: 500 | 503): FastifyReply {
  return reply.code(status).header("cache-control", NO_STORE).send();
}
