// M01 · Inscription's stack (src/pro/RegisterFlow.tsx): the business, then the first branch, then
// the application saved, without the tab bar, as handoff 1's F21 to F23 draw them. Open only to a
// signed-in account: a guest is asked to sign in and lands in Espace Pro after (T19). Each step is
// its own screen, so Android's Back and iOS's swipe go back one step; the first step is kept on the
// phone as it's left (src/pro/kept.ts).
import { Redirect, Stack } from "expo-router";

import { useSession } from "../../src/session/SessionProvider.tsx";
import { color } from "../../src/ui/theme.ts";

export default function InscriptionStack() {
  const { session } = useSession();
  if (session.status === "loading") return null;
  if (session.status !== "signedIn")
    return <Redirect href={{ pathname: "/connexion", params: { next: "/pro/accueil" } }} />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.cream } }} />;
}
