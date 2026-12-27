"use server";
// Signing out of Studio (src/sign-out.ts): the API revokes the session, then Studio forgets its
// cookies, whatever the API answered.
import { redirect } from "next/navigation";

import { takeAsked } from "../../src/cookies.ts";
import { endSession } from "../../src/sign-out.ts";

export async function signOut(): Promise<null> {
  await endSession();
  // Whoever signs in next starts at « À traiter ».
  await takeAsked();
  redirect("/connexion?motif=fin");
}
