// Studio's proxy (Next 16's `proxy`, formerly middleware): runs before every page and action.
// - Sets the headers of src/headers.ts, with a fresh nonce Next puts on its scripts.
// - Sends anyone without a Studio session to /connexion, which opens the page they asked for once they're
//   signed in (src/asked.ts), and anyone who has a session on from /connexion.
// - Opens a page a link from another site asks for again, from Studio itself (`reopen`, below).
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
import { ASKED_FOR, ownPage } from "./src/asked.ts";
import { storageOrigin } from "./src/config.ts";
import { contentSecurityPolicy, FIXED_HEADERS, nonce as makeNonce } from "./src/headers.ts";
import { seal, unseal } from "./src/seal.ts";
import { COOKIE, COOKIE_OPTIONS, maxAgeUntil, needsRefresh, readSession } from "./src/session.ts";
import { t } from "./src/page-strings.ts";

const PUBLIC = new Set(["/connexion", "/robots.txt", "/icon.svg", "/favicon.ico"]);

/** The one cookie a link from another site carries: it says nothing but that the page was opened again. */
const REOPENED = { ...COOKIE_OPTIONS, sameSite: "lax" } as const;

/**
 * A browser holds a SameSite=Strict cookie back from a page another site's link asks for: a message, a pull
 * request. Someone signed in would read the sign-in there, reloaded or not. This page only asks for the same
 * address again, from Studio itself, and the session comes with it.
 */
const reopen = () => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0">
<title>${t("app.name")}</title>
</head>
<body><p><a href="">${t("signin.open")}</a></p></body>
</html>
`;

export async function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const csp = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development", storageOrigin());
  const finish = (response: NextResponse) => {
    response.headers.set("Content-Security-Policy", csp);
    for (const [name, value] of Object.entries(FIXED_HEADERS)) response.headers.set(name, value);
    if (request.cookies.has(COOKIE.reopened)) response.cookies.set(COOKIE.reopened, "", { ...REOPENED, maxAge: 0 });
    return response;
  };
  // An expired session says so on /connexion; one that can't be opened (another key, a clear
  // value, a cut value) is dropped without a notice, as if there were none.
  const toSignIn = async (expired: boolean, forget = expired) => {
    const url = new URL(expired ? "/connexion?motif=session" : "/connexion", request.url);
    const response = NextResponse.redirect(url, 303);
    if (forget) response.cookies.set(COOKIE.session, "", { ...COOKIE_OPTIONS, maxAge: 0 });
    await keepAsked(response);
    return finish(response);
  };
  const step = request.method === "POST" && request.headers.has("next-action");

  const path = request.nextUrl.pathname;
  // The page to open once signed in: the one asked for, or the one whose step finds no session here.
  const keepAsked = async (response: NextResponse) => {
    const asked = request.method === "GET" || step ? ownPage(path + request.nextUrl.search) : null;
    if (asked === null) return;
    response.cookies.set(COOKIE.asked, await seal(COOKIE.asked, asked), { ...COOKIE_OPTIONS, maxAge: ASKED_FOR });
  };

  // Once: the mark it leaves, which a link from another site does carry, says that the address has just been
  // opened again, so a browser that holds the cookies back again gets the sign-in. Never the way out: such a
  // link signs no one out (src/asked.ts).
  const fromElsewhere =
    request.method === "GET" &&
    request.headers.get("sec-fetch-site") === "cross-site" &&
    request.headers.get("sec-fetch-dest") === "document";
  if (
    fromElsewhere &&
    !request.cookies.has(COOKIE.session) &&
    !request.cookies.has(COOKIE.reopened) &&
    (path === "/connexion" || ownPage(path) !== null)
  ) {
    const response = new NextResponse(reopen(), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    response.cookies.set(COOKIE.reopened, "1", { ...REOPENED, maxAge: 10 });
    return finish(response);
  }

  const kept = async (name: string) => (await unseal(name, request.cookies.get(name)?.value)) ?? undefined;
  // Someone signed in has nothing to do at the sign-in: on to the page asked for, or « À traiter ».
  if (path === "/connexion" && request.method === "GET" && readSession(await kept(COOKIE.session)) !== null) {
    const asked = ownPage((await kept(COOKIE.asked)) ?? "") ?? "/a-traiter";
    const response = NextResponse.redirect(new URL(asked, request.url), 303);
    response.cookies.set(COOKIE.asked, "", { ...COOKIE_OPTIONS, maxAge: 0 });
    return finish(response);
  }

  let refreshed: SessionBody | null = null;
  let ended = false;
  if (!PUBLIC.has(path) && !path.startsWith("/Mon_Bro_")) {
    const session = readSession(await kept(COOKIE.session));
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
  if (ended) {
    response.cookies.set(COOKIE.session, "", { ...COOKIE_OPTIONS, maxAge: 0 });
    await keepAsked(response);
  }
  if (refreshed !== null && stored !== null) {
    response.cookies.set(COOKIE.session, stored, {
      ...COOKIE_OPTIONS,
      maxAge: maxAgeUntil(refreshed.refresh_expires_at, { ...refreshed, received_at: Date.now() }),
    });
  }
  return finish(response);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
