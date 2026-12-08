// The SCRAM verifier db/bootstrap.sql takes in place of the password (scram.ts). The vector was
// computed apart, with Python's hashlib and hmac (RFC 5802's StoredKey and ServerKey), from RFC
// 7677's example password and salt; tests/src/db/ops.test.ts shows Postgres signs in with one.
import { describe, expect, it } from "vitest";
import { scramVerifier } from "./scram.ts";

describe("the SCRAM verifier", () => {
  it("matches a vector computed apart", () => {
    expect(scramVerifier("pencil", Buffer.from("W22ZaJ0SNY7soEsUEjb6gQ==", "base64"))).toBe(
      "SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$WG5d8oPm3OtcPnkdi4Uo7BkeZkBFzpcXkuLmtbsT4qY=:wfPLwcE6nTWhTAmQ7tl2KeoiWGPlZqQxSrmfPwDl2dU=",
    );
  });

  it("salts each verifier afresh, and holds no trace of the password", () => {
    const one = scramVerifier("abcdef-ghijkl-mnopqr");
    const two = scramVerifier("abcdef-ghijkl-mnopqr");
    expect(one).toMatch(/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$/u);
    expect(one).not.toBe(two);
    expect(one).not.toContain("abcdef");
  });

  it("takes printable ASCII only, which SASLprep leaves as it is", () => {
    expect(() => scramVerifier("pässword-with-umlaut")).toThrow(/printable ASCII/u);
    expect(() => scramVerifier("line\nbreak")).toThrow(/printable ASCII/u);
  });
});
