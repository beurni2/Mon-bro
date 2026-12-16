// The pickup code's credential (spec §14; T13; docs/plans/stage-2-reservations.md section 2): six digits
// from a CSPRNG, kept as a keyed digest, which the handover checks a code against without opening any
// copy, and as a separately encrypted copy, which only getPickupCode opens, for the reservation's buyer.
// Two subkeys are derived from PICKUP_KEY (HKDF-SHA-256, one per use), so the digest's key never
// encrypts and the copy's never hashes, and the sign-in's keys never touch a code. Both are bound to the
// reservation's id, so a credential copied onto another reservation neither matches nor opens. Nothing
// here logs, and no error quotes a code.

import { hkdfSync } from "node:crypto";
import { sealFor, unsealFor } from "./auth/seal.ts";
import { keyedHash, newCode, sameHash } from "./auth/tokens.ts";

/** The two subkeys of PICKUP_KEY. */
export interface PickupKeys {
  readonly digest: Buffer;
  readonly seal: Buffer;
}

const SUBKEY = 32;
const CODE = /^[0-9]{6}$/u;

function subkey(pickupKey: Buffer, use: string): Buffer {
  return Buffer.from(hkdfSync("sha256", pickupKey, Buffer.alloc(0), `monbro pickup code ${use} v1`, SUBKEY));
}

/** The subkeys, derived once at start from the configuration's PICKUP_KEY. */
export function pickupKeys(pickupKey: Buffer): PickupKeys {
  return { digest: subkey(pickupKey, "digest"), seal: subkey(pickupKey, "seal") };
}

/** A new code: six digits, each from `crypto.randomInt`, so none is likelier than another. */
export function newPickupCode(): string {
  return newCode();
}

/** The code's keyed digest for its reservation, as `app.pickup_credential.digest` keeps it. 32 bytes. */
export function pickupDigest(keys: PickupKeys, reservationId: string, code: string): Buffer {
  return keyedHash(keys.digest, "pickup_code", reservationId, code);
}

/** Whether `code` is the one `digest` was made from for this reservation, compared in constant time. */
export function pickupCodeMatches(keys: PickupKeys, reservationId: string, digest: Uint8Array, code: string): boolean {
  return CODE.test(code) && sameHash(pickupDigest(keys, reservationId, code), digest);
}

/**
 * A code as a handover's record for retries keeps it (redeemPurchase; the contract's Redemption): its keyed
 * digest under the digest subkey, bound to the purchase and labelled apart from a credential's, as hex, so
 * the record's hash never holds an unkeyed hash of six digits (T13). Any text is digested as sent: the
 * contract's pattern has refused anything but six digits before the handler runs.
 */
export function redemptionDigest(keys: PickupKeys, purchaseId: string, code: string): string {
  return keyedHash(keys.digest, "pickup_redemption", purchaseId, code).toString("hex");
}

/** The code's encrypted copy for its reservation, as `app.pickup_credential.sealed` keeps it. */
export function sealPickupCode(keys: PickupKeys, reservationId: string, code: string): Buffer {
  return sealFor(keys.seal, `pickup_code:${reservationId}`, Buffer.from(code, "utf8"));
}

/** The code from its copy, or throws when the copy was sealed for another reservation or under another key. */
export function openPickupCode(keys: PickupKeys, reservationId: string, sealed: Uint8Array): string {
  const code = unsealFor(keys.seal, `pickup_code:${reservationId}`, sealed).toString("utf8");
  if (!CODE.test(code)) throw new Error("pickup: the sealed copy doesn't hold a code");
  return code;
}
