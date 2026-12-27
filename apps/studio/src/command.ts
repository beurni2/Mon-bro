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
/** An act on a Plan d'offre takes fewer (S06), since its shop reads it on a phone. */
export const PLAN_REASON_MAX = 300;

/** The reason as Studio sends it, trimmed, or null when there's none or it's longer than `max`. Studio asks
 * a reason for every change (ux §19's review lists the operator's reason). */
export function cleanReason(typed: string, max: number = REASON_MAX): string | null {
  const reason = typed.trim();
  return reason.length === 0 || reason.length > max ? null : reason;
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

/** One press of a form's button, as the page marks what it sends (app/use-step.ts): it's sent again as
 * it was when the connection to Studio drops, so a command it makes keeps one key (T54). */
export interface Press {
  /** The key of a command this press makes, when its form holds none yet or its words changed. */
  readonly key: string;
  /** Sent before, with no answer in the browser: it may have been recorded. */
  readonly again: boolean;
  /** Its key was made here, for a form that holds none: pressed twice, the form gets two. */
  readonly made?: true;
}

/** The names a form carries its press under. */
export const PRESS = { key: "press", again: "press-again" } as const;

/** The press a form was sent by: the page's own, or the key its form holds before the page's scripts run
 * (app/(studio)/press-key.tsx); a new one for a form that holds none, whose state has a key (`keyFor`). */
export function pressOf(form: FormData | null): Press {
  const key = form?.get(PRESS.key);
  const again = form?.get(PRESS.again) === "1";
  return typeof key === "string" && UUID.test(key) ? { key, again } : { key: crypto.randomUUID(), again, made: true };
}

/** The same press, for the second command it makes: a key of its own, as steady as the first. */
export function secondOf(press: Press): Press {
  const digit = (parseInt(press.key.charAt(0), 16) ^ 1).toString(16);
  return { ...press, key: digit + press.key.slice(1) };
}

/**
 * The key to send a body with (T54): the form's own while the body is the same, so a double press
 * or a retry after a lost answer returns the first receipt; the press's for the form's first send, or
 * once the body changed (an edited reason), since the same key with another body is
 * IDEMPOTENCY_MISMATCH. If the first attempt had gone through, the new key meets the applied preview's
 * refusal, never a second change. A changed body whose press holds no key takes one made of the form's
 * own and the body: the same form sent twice before the page's scripts run stays one command.
 */
export async function keyFor(current: CommandKey | undefined, digest: string, press: Press): Promise<CommandKey> {
  const same = current !== undefined && (current.sentFor === null || current.sentFor === digest);
  if (same) return { key: current.key, sentFor: digest };
  const key = current !== undefined && press.made === true ? await keyOfBoth(current.key, digest) : press.key;
  return { key, sentFor: digest };
}

/** A key as steady as the key and the digest it's made of: a hash of the two, so words changed and changed
 * back never meet a key already sent with others. */
async function keyOfBoth(key: string, digest: string): Promise<string> {
  const bytes = Buffer.from(await digestOf([key, digest]), "base64url").subarray(0, 16);
  // A version 4 UUID's fixed bits.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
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
 * leaves the doubt as it was. A press sent again was first an attempt with no answer.
 */
export function unansweredAfter(
  previous: string | undefined,
  key: string,
  answered: boolean | null,
  press?: Press,
): string | undefined {
  const before = press?.again === true ? unansweredAfter(previous, key, false) : previous;
  if (answered === null) return before;
  if (answered) return before === key ? undefined : before;
  return before === undefined || before === key ? key : "*";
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

/** What a step that ended says of an earlier attempt still in doubt. */
export const uncertainIf = (doubt: boolean): { uncertain?: true } => (doubt ? { uncertain: true } : {});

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
