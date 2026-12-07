"use server";
// Signing out of Studio (src/sign-out.ts): the API revokes the session, then Studio forgets its
// cookies, whatever the API answered.
import { redirect } from "next/navigation";

import { endSession } from "../../src/sign-out.ts";

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/connexion?motif=fin");
}
