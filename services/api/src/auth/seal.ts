// Secrets at rest (ADR-008; T13), sealed with AES-256-GCM: Studio's TOTP secrets under the API's TOTP_KEY,
// with the account's id as associated data, so a sealed secret copied onto another account's row fails to
// open; and the pickup codes' copies (../pickup-codes.ts), under their own subkey, with the reservation's
// id. A sealed value is the 12-byte nonce, the ciphertext and the 16-byte tag.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const NONCE = 12;
const TAG = 16;

/** `secret` sealed under `key` for `bound` (the associated data: what it belongs to). */
export function sealFor(key: Buffer, bound: string, secret: Uint8Array): Buffer {
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG });
  cipher.setAAD(Buffer.from(bound, "utf8"));
  const body = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([nonce, body, cipher.getAuthTag()]);
}

/** The secret, or throws when the value was sealed under another key or for another `bound`. */
export function unsealFor(key: Buffer, bound: string, sealed: Uint8Array): Buffer {
  if (sealed.length <= NONCE + TAG) throw new Error("seal: the sealed value is too short");
  const bytes = Buffer.from(sealed);
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, NONCE), { authTagLength: TAG });
  decipher.setAAD(Buffer.from(bound, "utf8"));
  decipher.setAuthTag(bytes.subarray(bytes.length - TAG));
  return Buffer.concat([decipher.update(bytes.subarray(NONCE, bytes.length - TAG)), decipher.final()]);
}

/** A Studio account's TOTP secret, sealed for that account. */
export function seal(key: Buffer, userId: string, secret: Uint8Array): Buffer {
  return sealFor(key, `studio_second_factor:${userId}`, secret);
}

/** The secret, or throws when the value was sealed under another key or for another account. */
export function unseal(key: Buffer, userId: string, sealed: Uint8Array): Buffer {
  return unsealFor(key, `studio_second_factor:${userId}`, sealed);
}
