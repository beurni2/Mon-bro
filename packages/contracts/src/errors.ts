// Every error the API returns: one body for all of them, with a stable code, a safe French message,
// the request id, and the facts that help (spec §28; docs/TECH-DESIGN.md section 6). The messages
// live in strings/shared.errors.json, in neither tu nor vous, so the copy lint reads them (ADR-028).
// Adapted from Tadayo's packages/contracts/src/errors.ts (beurni2/tadayo at 9e4fda0, ADR-018), with
// spec §28's statuses and a message in each body.
import Type from "typebox";

import { count, version } from "./common.ts";
import { named, opt } from "./registry.ts";
import strings from "../strings/shared.errors.json" with { type: "json" };

/** Each code with its HTTP status and when the API answers it. */
export const ERRORS = {
  INVALID_REQUEST: [
    422,
    "The request doesn't match the contract: a missing or unknown field, a bad value or a missing header. `param` names the first bad one, never its value.",
  ],
  UNAUTHENTICATED: [401, "No valid session: sign in again, or refresh the session (ADR-008)."],
  FORBIDDEN: [
    403,
    "Something the caller can see but may not do: an action outside the caller's role or capability at that branch (T20), or Studio without a Studio session.",
  ],
  NOT_FOUND: [
    404,
    "Missing, or not the caller's to see: the two are the same answer, and say nothing about what's hidden (T7).",
  ],
  VERSION_CONFLICT: [
    409,
    "`If-Match` names an older version: someone changed the record since it was read. `current_version` is the record's version now; nothing was written (T54).",
  ],
  IDEMPOTENCY_MISMATCH: [
    409,
    "The `Idempotency-Key` was already used for this operation with a different body: nothing was written (T54).",
  ],
  STOCK_CONFLICT: [409, "The movement would take free stock below zero: nothing was moved (T22, T23)."],
  STATE_CONFLICT: [
    409,
    "The record isn't in a state that allows this now (a grant already revoked, a verification already decided, a preview that's out of date): nothing was written.",
  ],
  MEDIA_NOT_READY: [409, "An upload it names hasn't finished its checks, or was refused: `param` names the field."],
  CODE_INVALID: [422, "The sign-in code is wrong. `attempts_left` says how many tries the challenge has left (T21)."],
  CODE_EXPIRED: [422, "The challenge has expired or has no attempts left: ask for a new code (T21)."],
  TOTP_INVALID: [422, "The second factor's code is wrong. `attempts_left` says how many tries are left (T21)."],
  LOCALITY_NOT_ACTIVE: [422, "The locality isn't open on Mon Bro yet (spec §2): `param` names the field."],
  ZONE_NOT_ACTIVE: [422, "A zone isn't active, or isn't in the locality given (spec §2): `param` names the field."],
  VERIFICATION_INCOMPLETE: [422, "Something the verification needs is missing (spec §18): `missing` names each item."],
  RATE_LIMITED: [
    429,
    "Too many attempts: wait `retry_after_seconds` (also the `Retry-After` header) before trying again (T21).",
  ],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCodeName = keyof typeof ERRORS;
export const ERROR_CODES = Object.keys(ERRORS) as ErrorCodeName[];

export function statusOf(code: ErrorCodeName): number {
  return ERRORS[code][0];
}

/** The safe French message for a code, from strings/shared.errors.json. */
export function messageOf(code: ErrorCodeName): string {
  const messages: Record<string, string | undefined> = strings.errors;
  const message = messages[code];
  if (message === undefined) throw new Error(`strings/shared.errors.json has no message for ${code}`);
  return message;
}

/** The codes as one named enum. */
export const ErrorCode = named(
  "ErrorCode",
  "The stable error codes. A client decides from the code, never from the message.",
  Type.Enum(ERROR_CODES),
);

/** Items `VERIFICATION_INCOMPLETE` can name. */
export const VerificationItem = named(
  "VerificationItem",
  "Something a merchant's verification needs (spec §18): the business's details, a branch's address, zone or hours, a branch photo, or an identity or branch document.",
  Type.Enum([
    "business_name",
    "business_phone",
    "categories",
    "branch_address",
    "branch_zone",
    "branch_hours",
    "branch_photo",
    "identity_document",
    "branch_document",
  ]),
);

export const ApiError = named(
  "Error",
  "Every error's body. `message` is safe to show as it is; the fields after it appear only with the codes that use them.",
  Type.Object({
    code: ErrorCode,
    message: Type.String({ description: "A safe French message, from strings/shared.errors.json (ADR-028)." }),
    request_id: Type.String({ description: "The request's id, to quote to support. It names nothing else." }),
    param: opt(Type.String({ description: "The field or header at fault, by name, never its value." })),
    current_version: opt(version("With VERSION_CONFLICT: the record's version now.")),
    attempts_left: opt(count("With CODE_INVALID and TOTP_INVALID: the tries left.")),
    retry_after_seconds: opt(
      Type.Integer({ minimum: 1, maximum: 86_400, description: "With RATE_LIMITED: the seconds to wait." }),
    ),
    missing: opt(
      Type.Array(VerificationItem, { minItems: 1, description: "With VERIFICATION_INCOMPLETE: what's missing." }),
    ),
  }),
);
