// The pickup code's credential (spec §14; T13): a digest and a copy bound to one reservation, under two
// subkeys of PICKUP_KEY, neither of which is the key itself or the other.
import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  newPickupCode,
  openPickupCode,
  pickupCodeMatches,
  pickupDigest,
  pickupKeys,
  sealPickupCode,
} from "./pickup-codes.ts";

describe("a pickup code's credential", () => {
  it("derives two different subkeys from PICKUP_KEY, the same each time, neither the key itself", () => {
    const key = randomBytes(32);
    const keys = pickupKeys(key);
    expect(keys.digest).toHaveLength(32);
    expect(keys.seal).toHaveLength(32);
    expect(keys.digest.equals(keys.seal)).toBe(false);
    expect(keys.digest.equals(key) || keys.seal.equals(key)).toBe(false);
    expect(pickupKeys(key).digest.equals(keys.digest)).toBe(true);
    expect(pickupKeys(randomBytes(32)).digest.equals(keys.digest)).toBe(false);
  });

  it("makes six digits, every digit in every place", () => {
    const seen = Array.from({ length: 6 }, () => new Set<string>());
    for (let i = 0; i < 2_000; i += 1) {
      const code = newPickupCode();
      expect(code).toMatch(/^[0-9]{6}$/u);
      for (let place = 0; place < code.length; place += 1) seen[place]?.add(code.charAt(place));
    }
    for (const digits of seen) expect(digits.size).toBe(10);
  });

  it("matches the code it was made from for its reservation alone, under its key alone", () => {
    const keys = pickupKeys(randomBytes(32));
    const digest = pickupDigest(keys, "res_a", "042917");
    expect(digest).toHaveLength(32);
    expect(pickupCodeMatches(keys, "res_a", digest, "042917")).toBe(true);
    expect(pickupCodeMatches(keys, "res_a", digest, "042918")).toBe(false);
    expect(pickupCodeMatches(keys, "res_b", digest, "042917")).toBe(false);
    expect(pickupCodeMatches(pickupKeys(randomBytes(32)), "res_a", digest, "042917")).toBe(false);
    for (const bad of ["42917", "0429170", " 042917", "04291a", ""]) {
      expect(pickupCodeMatches(keys, "res_a", digest, bad)).toBe(false);
    }
    // Not a bare HMAC of the code under the key, nor under the sealing subkey.
    expect(digest.equals(createHmac("sha256", keys.digest).update("042917").digest())).toBe(false);
    expect(pickupDigest({ digest: keys.seal, seal: keys.seal }, "res_a", "042917").equals(digest)).toBe(false);
  });

  it("opens its copy for its reservation alone, under its key alone, and the copy never shows the code", () => {
    const keys = pickupKeys(randomBytes(32));
    const sealed = sealPickupCode(keys, "res_a", "042917");
    expect(sealed.includes(Buffer.from("042917"))).toBe(false);
    expect(sealed.length).toBe(12 + 6 + 16);
    expect(openPickupCode(keys, "res_a", sealed)).toBe("042917");
    expect(() => openPickupCode(keys, "res_b", sealed)).toThrow();
    expect(() => openPickupCode(pickupKeys(randomBytes(32)), "res_a", sealed)).toThrow();
    expect(sealPickupCode(keys, "res_a", "042917").equals(sealed)).toBe(false);
    let message = "";
    try {
      openPickupCode(keys, "res_b", sealed);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain("042917");
  });
});
