// The rules Studio's commands share (T1, T54): the reason an operator types, the Idempotency-Key a
// command carries across its retries, and the time a preview or a link has left, counted on the
// API's clock. S01's geography (./geography.ts) and S03's verification (./verification.ts) use
// them; src/geography.test.ts tests them.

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
