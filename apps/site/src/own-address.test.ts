// The site's own address for a share image's link (src/own-address.ts): as the visitor reached it, or none.
import { describe, expect, it } from "vitest";

import { ownAddress } from "./own-address.ts";

const at = (headers: Record<string, string>) => ownAddress(new Headers(headers));

describe("ownAddress", () => {
  it("is the host and the scheme the visitor came by", () => {
    expect(at({ host: "monbro-site-dev.fly.dev", "x-forwarded-proto": "https" })).toBe(
      "https://monbro-site-dev.fly.dev",
    );
    expect(at({ host: "localhost:3100", "x-forwarded-proto": "http" })).toBe("http://localhost:3100");
    expect(at({ host: "localhost:3100" })).toBe("http://localhost:3100");
    expect(at({ host: "Mon-Bro.example", "x-forwarded-proto": "https,http" })).toBe("https://mon-bro.example");
  });

  it("is none for a host that isn't one", () => {
    for (const host of ["", "a b", "evil.example/path", "a@b", "[::1]:3100", "x".repeat(300), "a:123456"]) {
      expect(at({ host }), host).toBeNull();
    }
  });
});
