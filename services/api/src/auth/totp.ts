// The second factor's codes (spec §32: staff MFA; ADR-008; T21): TOTP, RFC 6238, over HOTP, RFC
// 4226, with SHA-1, six digits and 30-second steps, which every authenticator app reads from an
// `otpauth://totp/` link. A code is taken for the step of real time (the database's clock without
// dev's offset, as the app counts, ADR-039) or the step on either side (a phone's clock that's a
// little off), and never for a step at or before the last one used, so no code works twice. Checked against RFC 6238's own test vectors (totp.test.ts).

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** A new secret: 20 random bytes, SHA-1's length, as RFC 4226 recommends. */
export function newSecret(): Buffer {
  return randomBytes(20);
}

/** RFC 4648's base32, without padding, as `otpauth://` links write a secret. */
export function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32.charAt((value << (5 - bits)) & 31);
  return out;
}

/** HOTP (RFC 4226) for `counter`, with `digits` digits. */
export function hotp(secret: Uint8Array, counter: bigint, digits = DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(counter);
  const mac = createHmac("sha1", secret).update(message).digest();
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/** The time step of an instant given in epoch microseconds. */
export function stepAt(epochMicroseconds: bigint): bigint {
  return epochMicroseconds / 1_000_000n / BigInt(STEP_SECONDS);
}

/**
 * The step `code` belongs to, among the step of `epochMicroseconds` and the one on either side, if
 * it's later than `lastUsedStep`; otherwise null. Every candidate is compared in constant time.
 */
export function acceptedStep(
  secret: Uint8Array,
  code: string,
  epochMicroseconds: bigint,
  lastUsedStep: bigint | null,
): bigint | null {
  if (!/^[0-9]{6}$/u.test(code)) return null;
  const now = stepAt(epochMicroseconds);
  let found: bigint | null = null;
  for (const step of [now - 1n, now, now + 1n]) {
    if (step < 0n) continue;
    const match = timingSafeEqual(Buffer.from(hotp(secret, step)), Buffer.from(code));
    if (match && found === null && (lastUsedStep === null || step > lastUsedStep)) found = step;
  }
  return found;
}

/** The link an authenticator app reads (Google's Key Uri Format): issuer, label, secret, SHA-1, 6, 30. */
export function otpauthUri(secret: Uint8Array, label: string): string {
  const issuer = "Mon Bro Studio";
  const path = encodeURIComponent(`${issuer}:${label}`);
  const query = new URLSearchParams({
    secret: base32(secret),
    issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${path}?${query.toString()}`;
}
