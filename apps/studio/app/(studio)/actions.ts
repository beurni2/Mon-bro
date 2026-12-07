"use server";
// Signing out of Studio: the API revokes the session, then Studio forgets its cookies, whatever the
// API answered, so a failed call never leaves the browser signed in.
import { redirect } from "next/navigation";

import { call } from "../../src/api.ts";
import { forgetSignIn, mockCookie, sessionState } from "../../src/cookies.ts";

export async function signOut(): Promise<void> {
  const session = await sessionState();
  if (session !== null) {
    await call("signOut", {
      method: "post",
      path: "/v1/auth/sign-out",
      token: session.access_token,
      mock: await mockCookie(),
    });
  }
  await forgetSignIn();
  redirect("/connexion?motif=fin");
}
