// A payout account's whole number (T13; FQ129): sealed for its own account, under subkeys of PICKUP_KEY that no other use
// has, and remembered for a retry by a digest that says nothing of it.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { changeDigest, openNumber, payoutKeys, sealNumber } from "./money/payout-number.ts";
import { pickupKeys } from "./pickup-codes.ts";

const PHONE = "+22670123412";

describe("a payout account's number", () => {
  it("has two subkeys of its own, the same each time", () => {
    const key = randomBytes(32);
    const [payout, pickup] = [payoutKeys(key), pickupKeys(key)];
    const all = [payout.digest, payout.seal, pickup.digest, pickup.seal, key].map((each) => each.toString("hex"));
    expect(new Set(all).size).toBe(5);
    expect(payout.seal).toHaveLength(32);
    expect(payoutKeys(key)).toEqual(payout);
  });

  it("opens for its own account alone, under its own key alone, and shows nothing of it", () => {
    const keys = payoutKeys(randomBytes(32));
    const sealed = sealNumber(keys, "pac_a", PHONE);
    expect(openNumber(keys, "pac_a", sealed)).toBe(PHONE);
    expect(sealed.includes(Buffer.from(PHONE.slice(4)))).toBe(false);
    expect(sealNumber(keys, "pac_a", PHONE).equals(sealed)).toBe(false);
    expect(() => openNumber(keys, "pac_b", sealed)).toThrow();
    expect(() => openNumber(payoutKeys(randomBytes(32)), "pac_a", sealed)).toThrow();
  });

  it("is remembered by a digest bound to the shop, the field and the key", () => {
    const keys = payoutKeys(randomBytes(32));
    const digest = changeDigest(keys, "mer_a", "phone", PHONE);
    expect(digest).toMatch(/^[0-9a-f]{64}$/u);
    expect(changeDigest(keys, "mer_a", "phone", PHONE)).toBe(digest);
    const others = [
      changeDigest(keys, "mer_b", "phone", PHONE),
      changeDigest(keys, "mer_a", "code", PHONE),
      changeDigest(keys, "mer_a", "phone", "+22670123413"),
      changeDigest(payoutKeys(randomBytes(32)), "mer_a", "phone", PHONE),
    ];
    expect(others).not.toContain(digest);
  });
});
