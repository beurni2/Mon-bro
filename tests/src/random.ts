// Random ids, names and tags for the tests' own rows, written in letters only (a to p, four random
// bits each). With no digit, none can read as a phone number where a shop's published text refuses
// one (T13), and no planted sign-in code or number can sit inside one in an answer the privacy
// matrix scans, rows the database suites leave behind included (the append-only history stays).
import { randomBytes } from "node:crypto";

/** `bytes` random bytes written as letters, a to p. */
export function letters(bytes: number): string {
  return randomBytes(bytes)
    .toString("hex")
    .replace(/[0-9a-f]/gu, (digit) => "abcdefghijklmnop".charAt(parseInt(digit, 16)));
}

/** An id with `prefix`, 128 random bits in letters. */
export function randomId(prefix: string): string {
  return `${prefix}_${letters(16)}`;
}
