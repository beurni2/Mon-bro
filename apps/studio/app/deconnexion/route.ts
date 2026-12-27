// Where the overview sends a session the API no longer takes: UNAUTHENTICATED (the session ended)
// or FORBIDDEN (no Studio role left, and the overview opens to any of the three). A server
// component can't change cookies, so the page redirects here: the session is revoked at the API,
// its cookies go (src/sign-out.ts), and the sign-in says why (ADR-008; T21).
// The proxy lets through only a request that carries a session cookie, and the cookies are
// SameSite=Strict: a link from another site arrives without them, and proxy.ts, which opens such a link's
// page again from Studio, never does it for this one. So no link signs anyone out.
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";

import { endSession } from "../../src/sign-out.ts";

/** The reasons the sign-in shows (app/connexion/page.tsx); anything else is a plain sign-out. */
const MOTIFS: ReadonlySet<string> = new Set(["session", "refus"]);

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<never> {
  const motif = request.nextUrl.searchParams.get("motif");
  await endSession();
  redirect(`/connexion?motif=${motif !== null && MOTIFS.has(motif) ? motif : "fin"}`);
}
