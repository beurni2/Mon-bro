// Secrets the API hands out and checks: tokens, codes and their keyed hashes (ADR-008; T13, T21).
// A token is 32 random bytes in base64url behind a prefix that says what it is for; a code, six
// random digits. The database keeps only HMAC-SHA256 under the API's SESSION_KEY, so a reader of
// the database alone can't use a token or recover a code (a six-digit code's plain hash would fall
// to a million guesses). Hashes are compared in constant time.

import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** What a token is for: an access token, a refresh token, a second factor's step. */
export type TokenKind = "mba" | "mbr" | "mbf";

const TOKEN = /^(mba|mbr|mbf)_[A-Za-z0-9_-]{43}$/u;

/** A new token of `kind`: its prefix, then 32 random bytes in base64url. */
export function newToken(kind: TokenKind): string {
  return `${kind}_${randomBytes(32).toString("base64url")}`;
}

/** True when `token` has the form of a token of `kind`; a token of another kind never passes. */
export function isToken(token: string, kind: TokenKind): boolean {
  return TOKEN.test(token) && token.startsWith(`${kind}_`);
}

/**
 * HMAC-SHA256 under `key` of the parts, each length-prefixed so that no two lists of parts give the
 * same input. 32 bytes.
 */
export function keyedHash(key: Buffer, ...parts: readonly string[]): Buffer {
  const mac = createHmac("sha256", key);
  for (const part of parts) {
    const bytes = Buffer.from(part, "utf8");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    mac.update(length).update(bytes);
  }
  return mac.digest();
}

/** Equal hashes, compared in constant time; hashes of different lengths are never equal. */
export function sameHash(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Six random digits, each from `crypto.randomInt`, so none is likelier than another. */
export function newCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** The code's keyed hash, tied to its challenge so a hash can't be moved to another one. */
export function codeHash(key: Buffer, challengeId: string, code: string): Buffer {
  return keyedHash(key, "code", challengeId, code);
}

/** A token's keyed hash, as the database keeps it. */
export function tokenHash(key: Buffer, token: string): Buffer {
  return keyedHash(key, "token", token);
}

/** The random seed a spent refresh token keeps, from which its successors are derived. */
export function newSeed(): Buffer {
  return randomBytes(32);
}

/**
 * The tokens that follow a refresh token, derived from it, the key and the random seed stored on the
 * spent token's row: a retry with the same refresh token within the contract's 30 seconds answers
 * the same pair, which the database can't give back since it keeps only hashes. Computing them takes
 * all three, so neither the key with an old token, nor a copy of the database, gives the chain.
 */
export function successorTokens(
  key: Buffer,
  refreshToken: string,
  seed: Uint8Array,
): { access: string; refresh: string } {
  const salt = Buffer.from(seed).toString("base64url");
  const derive = (kind: TokenKind) =>
    `${kind}_${keyedHash(key, "successor", kind, salt, refreshToken).toString("base64url")}`;
  return { access: derive("mba"), refresh: derive("mbr") };
}
