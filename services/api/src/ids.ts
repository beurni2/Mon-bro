// New ids (spec §26: opaque primary keys; the contract's id, ID_PATTERN; db/migrations/0002). A
// prefix that names the kind of thing, and 128 random bits, so an id says nothing of when or how
// many things were made, and knowing one grants nothing (T7). Never a sequence or anything
// time-ordered. Taken from Tadayo's packages/domain/src/ids.ts (beurni2/tadayo at 9e4fda0, ADR-018).

import { randomBytes } from "node:crypto";

const PREFIX = /^[a-z][a-z0-9]{0,15}$/u;

/** `usr_` and the like, then 16 random bytes in base64url: at most 39 characters, all of the id's alphabet. */
export function newId(prefix: string): string {
  if (!PREFIX.test(prefix)) throw new Error("ids: a prefix is 1 to 16 lowercase letters and digits, from a letter");
  return `${prefix}_${randomBytes(16).toString("base64url")}`;
}
