// How Studio's money pages read an answer of the API (T9, T38): each field picked and checked, and the answer
// refused whole when one isn't what Studio reads, so that a page says it's unavailable rather than show a sum
// without its state. src/payments.ts and src/refunds.ts read with it, and their tests test it.
import { isInstant } from "./instant.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
/** Our references: "Q7MX-3KDP". */
const REFERENCE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/u;
/** The contract's cursor: 1 to 512 characters. */
const CURSOR_MAX = 512;
/** The contract's longest reference of the partner's. */
export const REFERENCE_MAX = 128;
const LONG_TEXT = 5000;
export const LIST_MAX = 100;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" && value.length <= LONG_TEXT ? value : null;
export const flag = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null);
/** An amount in whole francs (T38), as the API gave it. */
export const amount = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;
/** An amount that may be below 0: a balance, or what one side has more or less than the other. */
export const signed = (value: unknown): number | null => (Number.isSafeInteger(value) ? (value as number) : null);
export const count = amount;
/** How many pieces of something: one at least. */
export const pieces = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 1 ? (value as number) : null;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;
/** A day in Ouagadougou as the contract writes it ("2026-12-07"), a real one. */
export function dayOf(value: unknown): string | null {
  if (typeof value !== "string" || !DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}
export const instant = (value: unknown): string | null => (isInstant(value) ? value : null);
export const ours = (value: unknown): string | null =>
  typeof value === "string" && REFERENCE.test(value) ? value : null;
export const theirs = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" && value.length <= REFERENCE_MAX ? value : null;
export const oneOf =
  <T extends string>(choices: readonly T[]) =>
  (value: unknown): T | null =>
    choices.find((choice) => choice === value) ?? null;

/** An answer Studio can't read whole: the page says it couldn't be read, rather than show a part. */
class Unread extends Error {}

/** Refuses the answer: its fields each read, but they contradict each other. */
export function unread(): never {
  throw new Unread();
}

/** Two things an answer says must agree; else it isn't one Studio can show. */
export function agree(holds: boolean): void {
  if (!holds) unread();
}

/** A field that must be there. */
export function must<T>(value: unknown, pick: (value: unknown) => T | null): T {
  const picked = pick(value);
  if (picked === null) throw new Unread();
  return picked;
}
/** A field that may be absent, null then; present, it must read. */
export const may = <T>(value: unknown, pick: (value: unknown) => T | null): T | null =>
  value === undefined ? null : must(value, pick);
/** A text to show that may be absent. The contract gives it no shortest length: a blank one is absent too, rather
 * than hide the whole page. */
export const mayText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() === "" ? null : may(value, text);
/** A list, each of whose items must read. */
export function each<T>(value: unknown, pick: (value: unknown) => T, max = Infinity): readonly T[] {
  if (!Array.isArray(value) || value.length > max) throw new Unread();
  return value.map((item: unknown) => pick(item));
}
export function record(value: unknown): Readonly<Record<string, unknown>> {
  if (!isRecord(value)) throw new Unread();
  return value;
}
/** What `read` makes of an answer, or null when a field isn't one Studio reads. */
export function whole<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (error instanceof Unread) return null;
    throw error;
  }
}

/** An id as the contract writes them ("pay_debby_riz"), or null. */
export const idOf = (value: unknown): string | null => (typeof value === "string" && ID.test(value) ? value : null);

/** A page of a list: its items, the cursor of the next one, and the API's time. */
export const pickPage = <T>(
  value: unknown,
  pick: (value: unknown) => T,
): { readonly items: readonly T[]; readonly next: string | null; readonly serverTime: string } | null =>
  whole(() => {
    const page = record(value);
    return {
      items: each(page["items"], pick, LIST_MAX),
      next: may(page["next_cursor"], (v) =>
        typeof v === "string" && v.length >= 1 && v.length <= CURSOR_MAX ? v : null,
      ),
      serverTime: must(page["server_time"], instant),
    };
  });

/** The operator behind a step or a follow-up, by their name alone (src/operators.ts); "" when the account has none. */
export const operatorOf = (value: unknown): string | null =>
  isRecord(value) ? (text(value["display_name"]) ?? "") : null;

/** The part whoever reads has in it themselves (the contract's YourPart; FQ150): they made that purchase or have a place in
 * that plan, or they hold a role at that shop. They read it all, and another person decides. */
export type YourPart = "buyer" | "shop";
/** That part, null for nearly everyone. */
export const yourPartIn = (value: Readonly<Record<string, unknown>>): YourPart | null =>
  may(value["your_part"], oneOf<YourPart>(["buyer", "shop"]));

/** A record's version, as the API gives it. */
export const versionIn = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 1 ? (value as number) : null;
/** The version a form of the page sends back ("3"), or null for anything Studio wouldn't send. */
export const versionOf = (value: unknown): number | null =>
  typeof value === "string" && /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : null;
