// The rules Studio's commands share (T1, T54): the reason an operator types, the Idempotency-Key a
// command carries across its retries, and the time a preview or a link has left, counted on the
// API's clock. S01's geography (./geography.ts), S02's catalogue (./catalog.ts) and S03's
// verification (./verification.ts) use them; src/geography.test.ts and src/catalog.test.ts test
// them.
import type { ApiResult } from "./api.ts";

/** Seconds a preview or a document's link had left when the API answered, on the API's clock (T1):
 * the page counts down from there with the browser's monotonic clock, never comparing its own date
 * to `expires_at`. */
export function secondsLeft(preview: { readonly expires_at: string; readonly server_time: string }): number {
  return Math.max(0, (Date.parse(preview.expires_at) - Date.parse(preview.server_time)) / 1000);
}

/** The contract's reason: 1 to 500 characters, starting and ending with a non-space. */
export const REASON_MAX = 500;

/** The reason as Studio sends it, trimmed, or null when there's none or it's too long. Studio asks
 * a reason for every change (ux §19's review lists the operator's reason). */
export function cleanReason(typed: string): string | null {
  const reason = typed.trim();
  return reason.length === 0 || reason.length > REASON_MAX ? null : reason;
}

/** The first `length` UTF-16 units of `text`, never ending inside a surrogate pair. */
export function clip(text: string, length: number): string {
  const cut = text.slice(0, length);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/** A command's key and the body it was last sent with (its digest). */
export interface CommandKey {
  readonly key: string;
  /** The digest of the body the key was last sent with; null before the first send. */
  readonly sentFor: string | null;
}

/**
 * The key to send a body with (T54): the same key while the body is the same, so a double press
 * or a retry after a lost answer returns the first receipt; a new key once the body changed (an
 * edited reason), since the same key with another body is IDEMPOTENCY_MISMATCH. If the first
 * attempt had gone through, the new key meets the applied preview's refusal, never a second change.
 */
export function keyFor(current: CommandKey, digest: string, makeKey: () => string): CommandKey {
  if (current.sentFor === null || current.sentFor === digest) return { key: current.key, sentFor: digest };
  return { key: makeKey(), sentFor: digest };
}

/** A body's digest, to tell whether a retry sends the same body. */
export async function digestOf(body: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Buffer.from(hash).toString("base64url");
}

/**
 * The key of a command's attempt that got no answer, which may have been applied: after an attempt
 * sent with `key`, the attempt still in doubt. An answer to the same key settles it (the API returns
 * the first receipt for a key it applied, T54); an answer to another key (the body was edited since)
 * settles nothing about the first, and "*" stands for several keys in doubt. An attempt refused before
 * its key was looked up (`answered` null: a throttle or a role's refusal, `answerOf`) wasn't made, and
 * leaves the doubt as it was.
 */
export function unansweredAfter(
  previous: string | undefined,
  key: string,
  answered: boolean | null,
): string | undefined {
  if (answered === null) return previous;
  if (answered) return previous === key ? undefined : previous;
  return previous === undefined || previous === key ? key : "*";
}

/**
 * Whether an error answer to the key in doubt settles that attempt as not made. Three don't:
 * - a key conflict (409 IDEMPOTENCY_MISMATCH): the API keeps a key's receipt only for a command it
 *   made, so a conflict on the key in doubt says a command was made under it;
 * - a throttle (429 RATE_LIMITED): a limit is checked before the key is looked up, so it says nothing
 *   of the first attempt. The API throttles no Studio command yet; this assumes any future limit is
 *   checked there, the safe reading.
 * - a refusal of the role (403 FORBIDDEN), which the API gives a caller who lost the role even when it
 *   holds that key's receipt (T6): the refused view says the earlier send may have been recorded. One
 *   FORBIDDEN settles it: S04's naming the operator's own account, on which nothing opens (ADR-058;
 *   app/(studio)/assistance/comptes/steps.ts).
 * A session's end (UNAUTHENTICATED) says nothing of it either, and ends the step.
 */
export function settlesDoubt(code: string): boolean {
  return code !== "RATE_LIMITED" && code !== "IDEMPOTENCY_MISMATCH" && code !== "FORBIDDEN";
}

/**
 * What an answer says of the attempt it answers, for `unansweredAfter`: true when it settles it (a
 * success, or an error answer that settlesDoubt names); false when it leaves it in doubt (no answer,
 * or a key conflict); null when it says the attempt wasn't made: a throttle or a role's refusal, which
 * say nothing of the key, so a send refused with no doubt before it leaves none, and one in doubt
 * before it stays so (the API lane's rule for any limiter on a command: its 429 comes before the
 * command's transaction, never after a commit).
 */
export function answerOf(result: ApiResult<unknown>): boolean | null {
  if (result.ok) return true;
  if (result.kind === "unreachable") return false;
  const { code } = result.error;
  return code === "RATE_LIMITED" || code === "FORBIDDEN" ? null : settlesDoubt(code);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** The attempt in doubt as the browser sent it back: a UUID or "*", else none. */
export function unansweredOf(value: unknown): { unanswered?: string } {
  return value === "*" || (typeof value === "string" && UUID.test(value)) ? { unanswered: value } : {};
}

/** The keys a record's other forms were last sent with, by form: an operator who goes from one to the
 * other and back sends the same words under the same key (T54). */
export type OtherKeys<V extends string> = Readonly<Partial<Record<V, CommandKey>>>;

/** The key a form starts from, and the other forms' own, once a step was taken in the same form or in
 * another. */
export function keysFor<V extends string>(
  from: { readonly view: V; readonly command?: CommandKey; readonly others?: OtherKeys<V> },
  view: V,
): { readonly command?: CommandKey; readonly others?: OtherKeys<V> } {
  const others: Partial<Record<V, CommandKey>> = { ...from.others };
  if (from.command !== undefined) others[from.view] = from.command;
  const command = others[view];
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  delete others[view];
  return {
    ...(command === undefined ? {} : { command }),
    ...(Object.keys(others).length === 0 ? {} : { others }),
  };
}

/** digestOf's SHA-256 in base64url. */
const DIGEST = /^[A-Za-z0-9_-]{43}$/u;

/** A command's key as the browser sent it back (`useActionState` keeps it in the page): a UUID, and
 * the digest it was last sent with or null; anything else is null. */
export function commandOf(value: unknown): CommandKey | null {
  if (typeof value !== "object" || value === null) return null;
  const { key, sentFor } = value as { readonly key?: unknown; readonly sentFor?: unknown };
  if (typeof key !== "string" || !UUID.test(key)) return null;
  if (!(sentFor === null || (typeof sentFor === "string" && DIGEST.test(sentFor)))) return null;
  return { key, sentFor };
}

/** The other forms' keys as the browser sent them back, for the forms the record has. */
export function otherKeysOf<V extends string>(value: unknown, views: readonly V[]): { others?: OtherKeys<V> } {
  if (typeof value !== "object" || value === null) return {};
  const keys = views.flatMap((view) => {
    const command = commandOf((value as Readonly<Record<string, unknown>>)[view]);
    return command === null ? [] : [[view, command] as const];
  });
  return keys.length === 0 ? {} : { others: Object.fromEntries(keys) as Partial<Record<V, CommandKey>> };
}
