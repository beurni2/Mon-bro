// The public site's proxy (Next 16's `proxy`): the headers of src/headers.ts on every page, with a
// fresh nonce Next puts on its own scripts. The site writes nothing and holds no session.
import { NextResponse, type NextRequest } from "next/server";

import { contentSecurityPolicy, FIXED_HEADERS, nonce as makeNonce } from "./src/headers.ts";

export function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  for (const [name, value] of Object.entries(FIXED_HEADERS)) response.headers.set(name, value);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
