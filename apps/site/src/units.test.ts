// The site's headers and strings.
import { describe, expect, it } from "vitest";

import { contentSecurityPolicy } from "./headers.ts";
import { t } from "./strings.ts";

describe("headers", () => {
  it("allow no inline script or style in production, and only this origin", () => {
    const csp = contentSecurityPolicy("abc", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).toContain("default-src 'self'");
  });
});

describe("strings", () => {
  it("returns the file's copy", () => {
    expect(t("home.tagline")).toBe("Cherche mieux. Compare les prix. Paie moins, ensemble.");
  });
});
