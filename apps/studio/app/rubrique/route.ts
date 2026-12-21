// The narrow page selector's answer (app/(studio)/destination-tabs.tsx): the page chosen, if it's one
// of a destination's pages (src/destinations.ts), else the overview. Only Studio's own pages, so no
// address can send the operator elsewhere; the page itself checks the session and the roles (T6).
// Studio's proxy has already sent anyone without a session to sign in. The address goes back as a
// path, so the browser stays on the origin it asked: an address built from the request would name
// the server's own host behind Fly's proxy.
import type { NextRequest } from "next/server";

import { isPageAddress } from "../../src/destinations.ts";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest): Response {
  const page = request.nextUrl.searchParams.get("page");
  const to = page !== null && isPageAddress(page) ? page : "/";
  return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store" } });
}
