// Instants between the API and Postgres at Postgres's own precision, the microsecond (T1): written
// as UTC text with six decimals for a `timestamptz` parameter, read back as epoch microseconds
// (`(EXTRACT(EPOCH FROM column) * 1000000)::int8::text` in a query), so nothing is rounded on the way.

import type { ServerNow } from "./clock.ts";

/** `us` as UTC text with six decimals, for a `timestamptz` parameter. */
export function pgInstant(us: bigint): string {
  const ms = us / 1000n - (us % 1000n < 0n ? 1n : 0n);
  const rest = us - ms * 1000n;
  return `${new Date(Number(ms)).toISOString().slice(0, -1)}${String(rest).padStart(3, "0")}Z`;
}

/** `now` moved on by `ms` milliseconds, in epoch microseconds. */
export function later(now: ServerNow | bigint, ms: number): bigint {
  const at = typeof now === "bigint" ? now : now.epochMicroseconds;
  return at + BigInt(ms) * 1000n;
}

/** Epoch microseconds from the text of such a column; null stays null. */
export function fromMicros(value: unknown): bigint | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "bigint") {
    throw new Error("instants: a microsecond column didn't come back as a number");
  }
  return BigInt(value);
}

/** The contract's instant (UTC to the millisecond, truncated) of epoch microseconds. */
export function contractInstant(us: bigint): string {
  const ms = us / 1000n - (us % 1000n < 0n ? 1n : 0n);
  return new Date(Number(ms)).toISOString();
}
