// TOTP (RFC 6238, over RFC 4226) as authenticator apps compute it, checked against the RFCs' own
// test vectors, with the server's window and the rule that no code works twice (T21).
import { describe, expect, it } from "vitest";
import { acceptedStep, base32, hotp, otpauthUri, stepAt } from "./totp.ts";

// RFC 4226 and RFC 6238's SHA-1 secret: the ASCII "12345678901234567890".
const SECRET = Buffer.from("12345678901234567890", "ascii");
const us = (seconds: number) => BigInt(seconds) * 1_000_000n;

describe("TOTP", () => {
  it("gives RFC 4226's HOTP values", () => {
    const expected = [
      "755224",
      "287082",
      "359152",
      "969429",
      "338314",
      "254676",
      "287922",
      "162583",
      "399871",
      "520489",
    ];
    expected.forEach((code, counter) => {
      expect(hotp(SECRET, BigInt(counter))).toBe(code);
    });
  });

  it("gives RFC 6238's SHA-1 values at its test times, to eight digits", () => {
    const vectors: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
      [20000000000, "65353130"],
    ];
    for (const [seconds, code] of vectors) expect(hotp(SECRET, stepAt(us(seconds)), 8), String(seconds)).toBe(code);
  });

  it("takes a code of the current step or the one on either side, never one used before", () => {
    const now = us(1_234_567_890);
    const step = stepAt(now);
    expect(acceptedStep(SECRET, hotp(SECRET, step), now, null)).toBe(step);
    expect(acceptedStep(SECRET, hotp(SECRET, step - 1n), now, null)).toBe(step - 1n);
    expect(acceptedStep(SECRET, hotp(SECRET, step + 1n), now, null)).toBe(step + 1n);
    expect(acceptedStep(SECRET, hotp(SECRET, step - 2n), now, null)).toBeNull();
    expect(acceptedStep(SECRET, hotp(SECRET, step + 2n), now, null)).toBeNull();
    // The same code again, or an older step's, once a step is used.
    expect(acceptedStep(SECRET, hotp(SECRET, step), now, step)).toBeNull();
    expect(acceptedStep(SECRET, hotp(SECRET, step - 1n), now, step - 1n)).toBeNull();
    expect(acceptedStep(SECRET, hotp(SECRET, step + 1n), now, step)).toBe(step + 1n);
    for (const bad of ["", "12345", "1234567", "abcdef", " 12345"])
      expect(acceptedStep(SECRET, bad, now, null)).toBeNull();
  });

  it("writes the secret in base32 and the link authenticator apps read", () => {
    expect(base32(Buffer.from("foobar", "ascii"))).toBe("MZXW6YTBOI");
    expect(base32(SECRET)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    const uri = new URL(otpauthUri(SECRET, "••42"));
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.host).toBe("totp");
    expect(decodeURIComponent(uri.pathname)).toBe("/Mon Bro Studio:••42");
    expect(Object.fromEntries(uri.searchParams)).toEqual({
      secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
      issuer: "Mon Bro Studio",
      algorithm: "SHA1",
      digits: "6",
      period: "30",
    });
  });
});
