// Studio's proxy (Next 16's `proxy`, formerly middleware): runs before every page and action.
// - Sets the headers of src/headers.ts, with a fresh nonce Next puts on its scripts.
// - Sends anyone without a Studio session to /connexion.
// - Refreshes the session when its access token has under a minute left, so pages always call the
//   API with a live token. Only the API's UNAUTHENTICATED ends the session (ADR-008): a Studio session
//   can't be refreshed past its 12 hours, so the API sends the operator back through the second
//   factor. Any other refusal (a rate limit, a bad request) or no answer leaves the session as it is,
//   and the page goes on with the token it has.
// It runs on every request, prefetches included: each page still checks the session itself.
// A step the page itself sends (Next's `Next-Action`) reads its answer as a step's, so a redirect from
// here would look like a cut connection: it goes on without its session, and ends as every step with
// none does, at the sign-in, which says why.
// The session cookie is sealed (src/seal.ts): one it can't open counts as none.
import { NextResponse, type NextRequest } from "next/server";

import { call, type SessionBody } from "./src/api.ts";
import { storageOrigin } from "./src/config.ts";
import { contentSecurityPolicy, FIXED_HEADERS, nonce as makeNonce } from "./src/headers.ts";
import { seal, unseal } from "./src/seal.ts";
import { COOKIE, COOKIE_OPTIONS, maxAgeUntil, needsRefresh, readSession } from "./src/session.ts";

const PUBLIC = new Set(["/connexion", "/robots.txt", "/icon.svg", "/favicon.ico"]);

export async function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development", storageOrigin());
  const finish = (response: NextResponse) => {
    response.headers.set("Content-Security-Policy", csp);
    for (const [name, value] of Object.entries(FIXED_HEADERS)) response.headers.set(name, value);
    return response;
  };
  // An expired session says so on /connexion; one that can't be opened (another key, a clear
  // value, a cut value) is dropped without a notice, as if there were none.
  const toSignIn = (expired: boolean, forget = expired) => {
    const url = new URL(expired ? "/connexion?motif=session" : "/connexion", request.url);
    const response = NextResponse.redirect(url, 303);
    if (forget) response.cookies.set(COOKIE.session, "", { ...COOKIE_OPTIONS, maxAge: 0 });
    return finish(response);
  };
  const step = request.method === "POST" && request.headers.has("next-action");

  const path = request.nextUrl.pathname;
  let refreshed: SessionBody | null = null;
  let ended = false;
  if (!PUBLIC.has(path) && !path.startsWith("/Mon_Bro_")) {
    const session = readSession(
      (await unseal(COOKIE.session, request.cookies.get(COOKIE.session)?.value)) ?? undefined,
    );
    if (session === null && !step) return toSignIn(false, request.cookies.has(COOKIE.session));
    ended = session === null;
    if (session !== null && needsRefresh(session)) {
      // The refresh is bound to the installation that signed in (ADR-008): without its cookie the
      // session can't be refreshed, so it ends now rather than when its access token runs out.
      const installation = request.cookies.get(COOKIE.installation)?.value;
      const result =
        installation === undefined
          ? null
          : await call<SessionBody>("refreshSession", {
              method: "post",
              path: "/v1/auth/refresh",
              body: { refresh_token: session.refresh_token, installation_id: installation },
              mock: request.cookies.get(COOKIE.mock)?.value,
            });
      if (result?.ok === true) refreshed = result.data;
      ended = result === null || (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED");
      if (ended && !step) return toSignIn(true);
    }
  }

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  let stored: string | null = null;
  if (refreshed !== null) {
    stored = await seal(COOKIE.session, JSON.stringify({ ...refreshed, received_at: Date.now() }));
    request.cookies.set(COOKIE.session, stored);
    headers.set("cookie", request.cookies.toString());
  }
  if (ended) {
    request.cookies.delete(COOKIE.session);
    headers.set("cookie", request.cookies.toString());
  }
  const response = NextResponse.next({ request: { headers } });
  if (ended) response.cookies.set(COOKIE.session, "", { ...COOKIE_OPTIONS, maxAge: 0 });
  if (refreshed !== null && stored !== null) {
    response.cookies.set(COOKIE.session, stored, {
      ...COOKIE_OPTIONS,
      maxAge: maxAgeUntil(refreshed.refresh_expires_at, { ...refreshed, received_at: Date.now() }),
    });
  }
  return finish(response);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
