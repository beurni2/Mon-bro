// The site's own address as this visitor reached it: "https://monbro-site-dev.fly.dev". A share image's link
// must be whole (Open Graph), and the site is given no address of its own to repeat (FQ15: its domain is to
// come). The answer is made for this request alone and never kept, so a made-up host misleads only its author.

const HOST = /^[a-z0-9.-]{1,253}(?::\d{1,5})?$/iu;

/** Null for a request that names no usable host. */
export function ownAddress(headers: Headers): string | null {
  const host = headers.get("host") ?? "";
  // Fly's proxy, and Next's own server without one, say how the visitor came.
  const secure = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  return HOST.test(host) ? `${secure ? "https" : "http"}://${host.toLowerCase()}` : null;
}
