// The sign-in's configuration (ADR-008; T57): keys of the right size, test numbers on dev only, and
// no error that quotes a value.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { readAuthConfig, readTestCodes } from "./config.ts";
import { devTestNumbers } from "./sms.ts";

const key = () => randomBytes(32).toString("base64url");

describe("the sign-in's configuration", () => {
  it("takes three different random 32-byte keys, and refuses anything else without quoting it", () => {
    const sessionKey = key();
    const config = readAuthConfig("dev", { SESSION_KEY: sessionKey, TOTP_KEY: key(), PICKUP_KEY: key() });
    expect(config.sessionKey).toHaveLength(32);
    expect(config.testCodes.size).toBe(0);
    expect(config.pickupKey).toHaveLength(32);
    for (const env of [
      { TOTP_KEY: key(), PICKUP_KEY: key() },
      { SESSION_KEY: "short-secret-value", TOTP_KEY: key(), PICKUP_KEY: key() },
      { SESSION_KEY: randomBytes(31).toString("base64url"), TOTP_KEY: key(), PICKUP_KEY: key() },
      { SESSION_KEY: sessionKey, TOTP_KEY: sessionKey, PICKUP_KEY: key() },
      { SESSION_KEY: Buffer.alloc(32).toString("base64url"), TOTP_KEY: key(), PICKUP_KEY: key() },
      { SESSION_KEY: key(), TOTP_KEY: Buffer.alloc(32, 7).toString("base64url"), PICKUP_KEY: key() },
      // The pickup code's own key (slice 5): there, random, and neither of the other two.
      { SESSION_KEY: sessionKey, TOTP_KEY: key() },
      { SESSION_KEY: sessionKey, TOTP_KEY: key(), PICKUP_KEY: "short-secret-value" },
      { SESSION_KEY: sessionKey, TOTP_KEY: key(), PICKUP_KEY: sessionKey },
      { SESSION_KEY: key(), TOTP_KEY: sessionKey, PICKUP_KEY: sessionKey },
    ]) {
      let message = "";
      try {
        readAuthConfig("dev", env);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/^auth: /u);
      expect(message).not.toContain("short-secret-value");
      expect(message).not.toContain(sessionKey);
    }
  });

  it("reads dev's test numbers and codes, and prod refuses them", () => {
    const codes = readTestCodes("+22600000001:123456, +22600000002:654321");
    expect([...codes]).toEqual([
      ["+22600000001", "123456"],
      ["+22600000002", "654321"],
    ]);
    expect(() =>
      readAuthConfig("prod", {
        SESSION_KEY: key(),
        TOTP_KEY: key(),
        PICKUP_KEY: key(),
        DEV_TEST_CODES: "+22600000001:123456",
      }),
    ).toThrow(/prod refuses DEV_TEST_CODES/u);
    expect(readAuthConfig("prod", { SESSION_KEY: key(), TOTP_KEY: key(), PICKUP_KEY: key() }).testCodes.size).toBe(0);
  });

  it("refuses a malformed or repeated pair, naming its place, never its number", () => {
    for (const bad of [
      "+22500000001:123456",
      "+22600000001:12345",
      "+22600000001",
      "+22600000001:123456,+22600000001:111111",
    ]) {
      let message = "";
      try {
        readTestCodes(bad);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message, bad).toMatch(/pair \d/u);
      expect(message, bad).not.toMatch(/0000000|123456|12345/u);
    }
  });

  it("gives a test number its fixed code on dev, and any other number a random one", () => {
    const sms = devTestNumbers(
      readAuthConfig("dev", {
        SESSION_KEY: key(),
        TOTP_KEY: key(),
        PICKUP_KEY: key(),
        DEV_TEST_CODES: "+22600000001:123456",
      }),
    );
    expect(sms.codeFor("+22600000001")).toBe("123456");
    expect(sms.codeFor("+22600000009")).toMatch(/^[0-9]{6}$/u);
  });
});
