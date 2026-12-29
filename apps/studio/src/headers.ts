// The headers every Studio answer carries (docs/TECH-DESIGN.md section 5; spec §32): a strict
// content security policy with a fresh nonce for Next's own scripts and nothing from another origin
// but the project's storage, by its paths: images from its public derivatives and the originals it
// signs for review, a shop's recording from the address signed for it, and uploads to the URLs it signs
// for them, nothing else of Supabase (src/config.ts storageOrigin; ADR-046; T15); no caching (every page holds staff data), no referrer to any other
// origin, no framing, and no indexing. The upload's `PUT` follows no redirect (CSP ignores a path
// once redirected), and the images are plain requests.

/** `storage`: the one storage origin, or null for none. */
export function contentSecurityPolicy(nonce: string, dev: boolean, storage: string | null = null): string {
  const images = storage === null ? "" : ` ${storage}/storage/v1/object/public/ ${storage}/storage/v1/object/sign/`;
  const sounds = storage === null ? "" : ` ${storage}/storage/v1/object/sign/`;
  const uploads = storage === null ? "" : ` ${storage}/storage/v1/object/upload/sign/`;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self'${dev ? " 'unsafe-inline'" : ` 'nonce-${nonce}'`}`,
    `img-src 'self'${images}`,
    `media-src 'self'${sounds}`,
    "font-src 'self'",
    `connect-src 'self'${uploads}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export const FIXED_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "private, no-store",
  // Never a referrer to another origin. Within Studio, `same-origin` lets the browser send the
  // `Origin` of a form posted before the page's JavaScript runs: under `no-referrer` it sends
  // "null", and Next refuses the server action as a cross-site request.
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  // HTTPS only, for two years, before the founder's own domain replaces fly.dev (FQ15), whose .dev
  // is HTTPS-only in every browser already. Browsers ignore it over plain HTTP (RFC 6797 §8.1).
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
};

export function nonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64");
}
