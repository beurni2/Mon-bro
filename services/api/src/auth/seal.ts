// Studio's TOTP secrets at rest (ADR-008; T13): sealed with AES-256-GCM under the API's TOTP_KEY,
// with the account's id as associated data, so a sealed secret copied onto another account's row
// fails to open. A sealed value is the 12-byte nonce, the ciphertext and the 16-byte tag.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const NONCE = 12;
const TAG = 16;

export function seal(key: Buffer, userId: string, secret: Uint8Array): Buffer {
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG });
  cipher.setAAD(Buffer.from(`studio_second_factor:${userId}`, "utf8"));
  const body = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([nonce, body, cipher.getAuthTag()]);
}

/** The secret, or throws when the value was sealed under another key or for another account. */
export function unseal(key: Buffer, userId: string, sealed: Uint8Array): Buffer {
  if (sealed.length <= NONCE + TAG) throw new Error("seal: the sealed value is too short");
  const bytes = Buffer.from(sealed);
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, NONCE), { authTagLength: TAG });
  decipher.setAAD(Buffer.from(`studio_second_factor:${userId}`, "utf8"));
  decipher.setAuthTag(bytes.subarray(bytes.length - TAG));
  return Buffer.concat([decipher.update(bytes.subarray(NONCE, bytes.length - TAG)), decipher.final()]);
}
