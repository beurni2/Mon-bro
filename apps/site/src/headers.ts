// The headers every page of the public site carries (docs/TECH-DESIGN.md section 5): a strict
// content security policy with a fresh nonce for Next's own scripts and no third-party script,
// no referrer, no framing. Images and a shop's recording come from the site itself and from the one
// Storage prefix src/config.ts storagePrefix reads, and from nowhere else.

export function contentSecurityPolicy(nonce: string, dev: boolean, storage: string | null = null): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self'${dev ? " 'unsafe-inline'" : ` 'nonce-${nonce}'`}`,
    `img-src 'self'${storage === null ? "" : ` ${storage}`}`,
    `media-src 'self'${storage === null ? "" : ` ${storage}`}`,
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export const FIXED_HEADERS: Readonly<Record<string, string>> = {
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  // In no search engine's list before the site has its own domain (app/robots.ts, FQ15).
  "X-Robots-Tag": "noindex",
  // HTTPS only, for two years, before the founder's own domain replaces fly.dev (FQ15), whose .dev
  // is HTTPS-only in every browser already. Browsers ignore it over plain HTTP (RFC 6797 §8.1). Not
  // includeSubDomains: the site may sit on the domain's apex, and its subdomains aren't the site's.
  "Strict-Transport-Security": "max-age=63072000",
};

export function nonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64");
}
