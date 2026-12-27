// The page someone asked for before signing in: Studio keeps its address through the sign-in's steps
// (src/session.ts COOKIE.asked), and opens it once they're done.

/** How long a sign-in may take before it opens « À traiter » instead, in seconds. */
export const ASKED_FOR = 30 * 60;

/** Longer than any page's address, and well under what a sealed cookie may hold (src/seal.ts). */
const LONGEST = 1500;

/** Where the sign-in itself lives, and the way out: neither is a page to come back to. */
const NOT_A_PAGE = new Set(["/", "/connexion", "/deconnexion"]);

/** A path as it reads, whatever is written with a percent sign; null when that can't be read. */
function decoded(path: string): string | null {
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

/**
 * `address` as one of Studio's own pages, path and query, or null: nothing that a browser would read as
 * another site's (« //… », a backslash, a scheme), no file, and nothing of the sign-in's own.
 */
export function ownPage(address: string): string | null {
  if (address.length > LONGEST || !/^\/[^\\\s]*$/u.test(address)) return null;
  const here = "https://studio.invalid";
  const url = URL.canParse(address, here) ? new URL(address, here) : null;
  // Read again once resolved: « /.//elsewhere » resolves to « //elsewhere », which names a site.
  if (url === null || url.origin !== here || url.pathname.startsWith("//")) return null;
  const path = decoded(url.pathname);
  if (path === null || NOT_A_PAGE.has(path) || path.includes(".")) return null;
  // Next adds its own mark to the address of a page it reads from within a page.
  if (url.searchParams.has("_rsc")) url.searchParams.delete("_rsc");
  return url.pathname + url.search;
}
