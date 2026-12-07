// Studio's proxy (Next 16's `proxy`, formerly middleware): runs before every page and action.
// - Sets the headers of src/headers.ts, with a fresh nonce Next puts on its scripts.
// - Sends anyone without a Studio session to /connexion.
// - Refreshes the session when its access token has under a minute left, so pages always call the
//   API with a live token; a refused refresh ends the session (ADR-008). A Studio session can't be
//   refreshed past its 12 hours, so the API sends the operator back through the second factor.
import { NextResponse, type NextRequest } from "next/server";

import { call, type SessionBody } from "./src/api.ts";
import { contentSecurityPolicy, FIXED_HEADERS, nonce as makeNonce } from "./src/headers.ts";
import { COOKIE, COOKIE_OPTIONS, maxAgeUntil, needsRefresh, readSession } from "./src/session.ts";

const PUBLIC = new Set(["/connexion", "/robots.txt", "/icon.svg", "/favicon.ico"]);

export async function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const finish = (response: NextResponse) => {
    response.headers.set("Content-Security-Policy", csp);
    for (const [name, value] of Object.entries(FIXED_HEADERS)) response.headers.set(name, value);
    return response;
  };
  const toSignIn = (expired: boolean) => {
    const url = new URL(expired ? "/connexion?motif=session" : "/connexion", request.url);
    const response = NextResponse.redirect(url, 303);
    if (expired) response.cookies.set(COOKIE.session, "", { ...COOKIE_OPTIONS, maxAge: 0 });
    return finish(response);
  };

  const path = request.nextUrl.pathname;
  let refreshed: SessionBody | null = null;
  if (!PUBLIC.has(path) && !path.startsWith("/Mon_Bro_")) {
    const session = readSession(request.cookies.get(COOKIE.session)?.value);
    if (session === null) return toSignIn(false);
    if (needsRefresh(session)) {
      const installation = request.cookies.get(COOKIE.installation)?.value;
      const result = await call<SessionBody>("refreshSession", {
        method: "post",
        path: "/v1/auth/refresh",
        body: { refresh_token: session.refresh_token, installation_id: installation },
        mock: request.cookies.get(COOKIE.mock)?.value,
      });
      if (result.ok) refreshed = result.data;
      else if (result.kind === "error") return toSignIn(true);
      // Unreachable: the page goes on with the token it has, and shows the API's answer.
    }
  }

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  let stored: string | null = null;
  if (refreshed !== null) {
    stored = JSON.stringify({ ...refreshed, received_at: Date.now() });
    request.cookies.set(COOKIE.session, stored);
    headers.set("cookie", request.cookies.toString());
  }
  const response = NextResponse.next({ request: { headers } });
  if (refreshed !== null && stored !== null) {
    response.cookies.set(COOKIE.session, stored, {
      ...COOKIE_OPTIONS,
      maxAge: maxAgeUntil(refreshed.refresh_expires_at, { ...refreshed, received_at: Date.now() }),
    });
  }
  return finish(response);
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
