// A payout account's whole number (T13; FQ129; docs/plans/stage-4-payout-account.md section 3): sealed for its account
// while the partner is asked about it, and only the worker opens it. A request that carries a number and a code is
// remembered for its retries by their keyed digests, never by them. Both keys are subkeys of PICKUP_KEY (HKDF-SHA-256,
// one per use), as the pickup codes' are (../pickup-codes.ts), so a new sign-in key voids no account being checked.

import { hkdfSync } from "node:crypto";
import { sealFor, unsealFor } from "../auth/seal.ts";
import { keyedHash } from "../auth/tokens.ts";

export interface PayoutKeys {
  readonly digest: Buffer;
  readonly seal: Buffer;
}
const subkey = (key: Buffer, use: string) =>
  Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), `monbro payout account ${use} v1`, 32));

/** The subkeys, derived from the configuration's PICKUP_KEY. */
export const payoutKeys = (pickupKey: Buffer): PayoutKeys => ({
  digest: subkey(pickupKey, "digest"),
  seal: subkey(pickupKey, "seal"),
});

/** The number, sealed for one account: on another's row, it doesn't open. */
export const sealNumber = (keys: PayoutKeys, accountId: string, phone: string): Buffer =>
  sealFor(keys.seal, `payout_account:${accountId}`, Buffer.from(phone, "utf8"));
export const openNumber = (keys: PayoutKeys, accountId: string, sealed: Uint8Array): string =>
  unsealFor(keys.seal, `payout_account:${accountId}`, sealed).toString("utf8");

/** A field of a change, as its request's record keeps it: a keyed digest, bound to the shop and to the field. */
export const changeDigest = (keys: PayoutKeys, merchantId: string, field: "code" | "phone", value: string): string =>
  keyedHash(keys.digest, "payout_account_change", merchantId, field, value).toString("hex");
