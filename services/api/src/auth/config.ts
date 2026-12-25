// The sign-in's configuration (ADR-008; docs/plans/stage-0-identity.md, "Tokens and secrets"):
// read once at start from the process's environment, and refused whole if anything is off, so the
// API never runs half-configured.
// - SESSION_KEY: the key of every code's and token's keyed hash, 32 random bytes in base64url.
// - TOTP_KEY: the key that seals Studio's TOTP secrets, 32 random bytes in base64url.
// - PICKUP_KEY: the pickup codes' own key (slice 5; T13), 32 random bytes in base64url, apart from the
//   other two so that a new sign-in key never voids a code: ../pickup-codes.ts derives its two subkeys, and
//   ../money/payout-number.ts two others, for a payout account's number while the partner checks it.
// - DEV_TEST_CODES (`dev` only): the founder's test numbers and their fixed codes, as
//   `+226XXXXXXXX:NNNNNN` pairs separated by commas. `prod` refuses to start with it set.
// Slice 8b sets them on `dev` as Fly secrets, generated inside an `ops` run, never printed (T57).
// No error here quotes a value.

import type { Environment } from "../time/clock.ts";

export interface AuthConfig {
  readonly sessionKey: Buffer;
  readonly totpKey: Buffer;
  readonly pickupKey: Buffer;
  /** `dev`'s test numbers and their codes; empty everywhere else. */
  readonly testCodes: ReadonlyMap<string, string>;
}

const KEY = /^[A-Za-z0-9_-]{43}$/u;
const PAIR = /^(\+226[0-9]{8}):([0-9]{6})$/u;

/** A 32-byte key from its base64url text, or throws naming the variable, never its value. */
export function readKey(name: string, text: string | undefined): Buffer {
  if (text === undefined || !KEY.test(text)) {
    throw new Error(`auth: ${name} must be 32 random bytes in base64url (43 characters)`);
  }
  const key = Buffer.from(text, "base64url");
  if (key.length !== 32) throw new Error(`auth: ${name} must be 32 random bytes in base64url (43 characters)`);
  // A placeholder (all zeros, "AAAA…") is 32 bytes too, but not random.
  if (key.every((byte) => byte === key[0])) throw new Error(`auth: ${name} is one byte repeated, not random`);
  return key;
}

/** `dev`'s test numbers and codes, or throws on a malformed or repeated pair, never quoting one. */
export function readTestCodes(text: string): Map<string, string> {
  const codes = new Map<string, string>();
  for (const [index, pair] of text.split(",").entries()) {
    const match = PAIR.exec(pair.trim());
    if (!match?.[1] || !match[2]) {
      throw new Error(`auth: DEV_TEST_CODES's pair ${String(index + 1)} isn't +226 and 8 digits, a colon and 6 digits`);
    }
    if (codes.has(match[1])) throw new Error(`auth: DEV_TEST_CODES lists a number twice (pair ${String(index + 1)})`);
    codes.set(match[1], match[2]);
  }
  return codes;
}

export function readAuthConfig(
  environment: Environment,
  env: Readonly<Record<string, string | undefined>>,
): AuthConfig {
  const sessionKey = readKey("SESSION_KEY", env["SESSION_KEY"]);
  const totpKey = readKey("TOTP_KEY", env["TOTP_KEY"]);
  const pickupKey = readKey("PICKUP_KEY", env["PICKUP_KEY"]);
  if (sessionKey.equals(totpKey)) throw new Error("auth: SESSION_KEY and TOTP_KEY must differ");
  if (pickupKey.equals(sessionKey) || pickupKey.equals(totpKey)) {
    throw new Error("auth: PICKUP_KEY must differ from SESSION_KEY and TOTP_KEY");
  }
  const listed = env["DEV_TEST_CODES"];
  if (environment === "prod") {
    if (listed !== undefined) throw new Error("auth: prod refuses DEV_TEST_CODES: test numbers exist only on dev");
    return { sessionKey, totpKey, pickupKey, testCodes: new Map() };
  }
  const testCodes = listed === undefined || listed === "" ? new Map<string, string>() : readTestCodes(listed);
  return { sessionKey, totpKey, pickupKey, testCodes };
}
