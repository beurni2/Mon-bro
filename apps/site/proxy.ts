// The public site's proxy (Next 16's `proxy`): the headers of src/headers.ts on every page, with a
// fresh nonce Next puts on its own scripts, and the Storage prefix W03's photos load from. The site
// writes nothing and holds no session.
//
// A storefront link that doesn't exist for the public (unknown, unpublished or malformed: T7, T16)
// is rewritten here to the site's one missing page, so it answers 404 with that page rendered on the
// server, exactly as any other missing address. Next 16 renders a page's own notFound() in the
// browser alone (an empty body without JavaScript; docs/LIMITATIONS.md), so this read waits as long
// as the page's would, and the page keeps notFound() only for a storefront unpublished between this
// read and its own. A read with no usable answer is passed on (src/api.ts PROBE_HEADER), so the page
// says "Service indisponible" without waiting a second time.
import { NextResponse, type NextRequest } from "next/server";

import { PROBE_HEADER, probeStorefront } from "./src/api.ts";
import { storagePrefix } from "./src/config.ts";
import { contentSecurityPolicy, FIXED_HEADERS, nonce as makeNonce } from "./src/headers.ts";

/** A path no route serves: Next answers it with app/not-found.tsx and 404. */
const MISSING_PAGE = "/introuvable";
const STOREFRONT = /^\/boutique\/([^/]+)\/?$/u;

/** The `public_id` of a storefront's address, decoded, or null for any other address. */
export function storefrontId(pathname: string): string | null {
  const match = STOREFRONT.exec(pathname);
  if (match === null) return null;
  try {
    return decodeURIComponent(match[1] ?? "");
  } catch {
    return "";
  }
}

export async function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development", storagePrefix());
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  // Only this proxy says what its read found: never a visitor.
  headers.delete(PROBE_HEADER);
  const id = storefrontId(request.nextUrl.pathname);
  const outcome = id === null ? null : await probeStorefront(id);
  if (outcome === "unavailable") headers.set(PROBE_HEADER, "unavailable");
  const response =
    outcome === "missing"
      ? NextResponse.rewrite(new URL(MISSING_PAGE, request.url), { request: { headers } })
      : NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  for (const [name, value] of Object.entries(FIXED_HEADERS)) response.headers.set(name, value);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
