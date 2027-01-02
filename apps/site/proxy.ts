// The public site's proxy (Next 16's `proxy`): the headers of src/headers.ts on every page, with a
// fresh nonce Next puts on its own scripts, and the Storage prefix the photos load from. The site
// holds no session, and writes nothing but one more visit to a shop's page (src/config.ts).
//
// A shop's or a plan's link that doesn't exist for the public (unknown, unpublished or malformed: T7, T16)
// is rewritten here to the site's one missing page, so it answers 404 with that page rendered on the
// server, exactly as any other missing address. Next 16 renders a page's own notFound() in the
// browser alone (an empty body without JavaScript; docs/LIMITATIONS.md), so this read waits as long
// as the page's would, and the page keeps notFound() only for one unpublished between this
// read and its own. A read with no usable answer is « Service indisponible » with 503, without waiting a
// second time. The page still says it with 200, and noindex, when only its own read fails.
import { NextResponse, type NextRequest } from "next/server";

import { probe, PROBE_HEADER, type PageKind } from "./src/api.ts";
import { ownUrl, storagePrefix } from "./src/config.ts";
import { contentSecurityPolicy, FIXED_HEADERS, nonce as makeNonce } from "./src/headers.ts";

/** A path no route serves: Next answers it with app/not-found.tsx and 404. */
const MISSING_PAGE = "/introuvable";
const PAGES: Readonly<Record<string, PageKind>> = {
  boutique: "storefront",
  "plan-offre": "plan",
  "plan-achat": "buyingPlan",
};
/** `/<kind>/<id>`, and a shop's poster under it. */
const PAGE = /^\/([a-z-]+)\/([^/]+?)(\/affiche)?\/?$/u;

/** What a shop's (W03), its poster's or a plan's (W01, W04) address names, its id decoded; null for any other address. */
export function pageOf(pathname: string): { readonly kind: PageKind; readonly id: string } | null {
  const [, first = "", second = "", poster] = PAGE.exec(pathname) ?? [];
  const kind = Object.hasOwn(PAGES, first) ? PAGES[first] : undefined;
  if (kind === undefined || (poster !== undefined && kind !== "storefront")) return null;
  try {
    return { kind, id: decodeURIComponent(second) };
  } catch {
    return { kind, id: "" };
  }
}

/** Whether an address's escapes decode: Next answers 500 to one whose don't, wherever it leads. */
function isAddress(pathname: string): boolean {
  try {
    decodeURIComponent(pathname);
    return true;
  } catch {
    return false;
  }
}

/** This server's own word to itself, new at each start: no visitor can send it. */
const TO_MYSELF = `myself-${makeNonce()}`;

/** « Service indisponible » as the page renders it, answered 503, so that a messenger or a robot never keeps
 * it as the page (spec §21). A page can't set its own status in Next 16, so the site asks itself for it: the
 * same address, whose read is already known. Null when that fails, and the page is then served as it is. */
async function answeredUnavailable(pathname: string): Promise<Response | null> {
  try {
    const page = await fetch(`${ownUrl()}${pathname}`, {
      headers: { accept: "text/html", [PROBE_HEADER]: TO_MYSELF },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3_000),
    });
    if (page.status !== 200) return null;
    const headers = new Headers({ ...FIXED_HEADERS, "Retry-After": "60" });
    for (const name of ["Content-Type", "Content-Security-Policy", "Cache-Control"]) {
      const value = page.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    return new NextResponse(await page.text(), { status: 503, headers });
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development", storagePrefix());
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  // Only this proxy says what its read found: never a visitor.
  const known = headers.get(PROBE_HEADER) === TO_MYSELF;
  headers.delete(PROBE_HEADER);
  const { pathname } = request.nextUrl;
  const page = pageOf(pathname);
  const outcome = !isAddress(pathname)
    ? "missing"
    : page === null
      ? null
      : known
        ? "unavailable"
        : await probe(page.kind, page.id);
  if (outcome === "unavailable") {
    if (!known) {
      const answer = await answeredUnavailable(pathname);
      if (answer !== null) return answer;
    }
    headers.set(PROBE_HEADER, "unavailable");
  }
  const response =
    outcome === "missing"
      ? NextResponse.rewrite(new URL(MISSING_PAGE, request.url), { request: { headers } })
      : NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  for (const [name, value] of Object.entries(FIXED_HEADERS)) response.headers.set(name, value);
  return response;
}

export const config = { matcher: ["/((?!_next/static).*)"] };
