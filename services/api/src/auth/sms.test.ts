// dev's SMS adapter (ADR-008; docs/plans/stage-0-identity.md, "The API"): a listed test number gets
// its fixed code, any other number a random one, and nothing is ever sent.
import { describe, expect, it } from "vitest";
import { devTestNumbers } from "./sms.ts";
import { testAuth } from "./testing.ts";

describe("dev's test numbers", () => {
  it("give a listed number its fixed code and any other a random six-digit one", () => {
    const sms = devTestNumbers(testAuth({ "+22600000042": "424242" }));
    expect(sms.codeFor("+22600000042")).toBe("424242");
    const codes = new Set(Array.from({ length: 20 }, () => sms.codeFor("+22600000043")));
    for (const code of codes) expect(code).toMatch(/^[0-9]{6}$/u);
    expect(codes.size).toBeGreaterThan(1);
  });

  it("send nothing, to a listed number or any other", async () => {
    const sms = devTestNumbers(testAuth({ "+22600000042": "424242" }));
    await expect(sms.send("+22600000042", "424242", "sign_in")).resolves.toBeUndefined();
    await expect(sms.send("+22600000043", "123456", "payout_account")).resolves.toBeUndefined();
  });
});
