// The number's and the code's text rules (src/ui/fields.ts; the contract's +226 numbers).
import { digitsOnly, nationalDigits, pairs, toE164 } from "../src/ui/fields.ts";

describe("fields", () => {
  test("digitsOnly keeps digits, at most the limit", () => {
    expect(digitsOnly("48 29-16a7", 6)).toBe("482916");
    expect(digitsOnly("", 6)).toBe("");
  });

  test("pairs groups a national number as the frames show it", () => {
    expect(pairs("00000027")).toBe("00 00 00 27");
    expect(pairs("0000002")).toBe("00 00 00 2");
    expect(pairs("0")).toBe("0");
  });

  test("nationalDigits drops +226 or 00226 from a pasted or autofilled number", () => {
    expect(nationalDigits("+226 00 00 00 27")).toBe("00000027");
    expect(nationalDigits("00226 00000027")).toBe("00000027");
    expect(nationalDigits("00 00 00 27")).toBe("00000027");
    // Eight digits that happen to start with 226 are a national number, not a prefix.
    expect(nationalDigits("22600002")).toBe("22600002");
    expect(nationalDigits("123456789012")).toBe("12345678");
  });

  test("toE164 accepts eight digits only", () => {
    expect(toE164("00000027")).toBe("+22600000027");
    expect(toE164("0000002")).toBeNull();
    expect(toE164("000000271")).toBeNull();
    expect(toE164("0000002a")).toBeNull();
  });
});
