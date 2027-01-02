// How the site reads an answer of the API's (T9): field by field, by the name the contract gives each, and
// checked, so that what the contract adds later never reaches a page unread (src/storefront.ts, src/plan.ts).

/** The contract's id pattern (packages/contracts/src/common.ts ID_PATTERN; src/storefront.test.ts
 * checks they agree). An id outside it is never sent to the API. */
const PUBLIC_ID = /^[A-Za-z0-9_-]{1,64}$/u;

export const isPublicId = (value: string): boolean => PUBLIC_ID.test(value);

const INSTANT = /^((?!00)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/u;

export type Fields = Readonly<Record<string, unknown>>;

export const record = (value: unknown): Fields | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;

/** A field of the answer, by the name its contract type gives it (each call names the type with
 * `satisfies` or a typed key, so a field renamed there fails typecheck here). */
export function field(from: Fields, key: string): unknown {
  return Object.hasOwn(from, key) ? from[key] : undefined;
}

export const words = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

export const refName = (value: unknown): string | null => {
  const ref = record(value);
  return ref === null ? null : words(field(ref, "name"));
};

/** An instant as the contract writes one, that the calendar has: `Date.parse` alone reads 31 November
 * as 1 December, and 24:00 as the next day. The years before 100, which JavaScript's dates can't tell
 * from the 1900s, aren't one. */
export function isInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const [, seconds, fraction = ""] = INSTANT.exec(value) ?? [];
  const at = Date.parse(value);
  return (
    seconds !== undefined &&
    !Number.isNaN(at) &&
    new Date(at).toISOString() === `${seconds}.${fraction.padEnd(3, "0")}Z`
  );
}

export const isSize = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1;

export const oneOf = <T extends string>(all: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (all as readonly string[]).includes(value);
export const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** An image's address at the storage prefix the site's CSP allows (src/headers.ts), and nowhere
 * else. It's checked and kept as the browser will ask for it, its "." and ".." segments resolved,
 * since that is what the CSP checks; the prefix starts "https://" (src/config.ts storagePrefix). */
export function storedUrl(value: unknown, storage: string | null): string | null {
  if (typeof value !== "string" || storage === null) return null;
  let href: string;
  try {
    href = new URL(value).href;
  } catch {
    return null;
  }
  return href.startsWith(storage) ? href : null;
}

/** A contract instant in the domain's whole epoch microseconds. */
export const microseconds = (instant: string): bigint => BigInt(Date.parse(instant)) * 1000n;
