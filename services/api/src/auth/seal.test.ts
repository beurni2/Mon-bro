// Studio's TOTP secrets at rest (ADR-008; T13): sealed for one account under one key.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { seal, unseal } from "./seal.ts";

describe("a sealed TOTP secret", () => {
  it("opens with its key and its account, and with nothing else", () => {
    const key = randomBytes(32);
    const secret = randomBytes(20);
    const sealed = seal(key, "usr_a", secret);
    expect(sealed.includes(secret)).toBe(false);
    expect(unseal(key, "usr_a", sealed).equals(secret)).toBe(true);
    expect(() => unseal(key, "usr_b", sealed)).toThrow();
    expect(() => unseal(randomBytes(32), "usr_a", sealed)).toThrow();
    const tampered = Buffer.from(sealed);
    tampered[14] = (tampered[14] ?? 0) ^ 1;
    expect(() => unseal(key, "usr_a", tampered)).toThrow();
    expect(seal(key, "usr_a", secret).equals(sealed)).toBe(false);
  });
});
