// Espace Pro's five tabs (spec §18; ux §01), entered from Moi and open only to a signed-in account:
// a guest is asked to sign in, and lands here after (T19), with B03 over it if the profile is
// incomplete (src/prefs/gate.tsx).
// Leaving the mode goes back to the buyer's place in Moi, and Espace Pro's screens leave the stack.
import { Redirect, Tabs } from "expo-router";

import { proTabs } from "../../src/nav/tabs.ts";
import { usePreferencesGate } from "../../src/prefs/gate.tsx";
import { useSession } from "../../src/session/SessionProvider.tsx";
import { makeTabBar } from "../../src/ui/TabBar.tsx";

const items = proTabs();
const TabBar = makeTabBar(items);

export default function ProTabs() {
  const { session } = useSession();
  usePreferencesGate();
  if (session.status === "loading") return null;
  if (session.status !== "signedIn")
    return <Redirect href={{ pathname: "/connexion", params: { next: "/pro/accueil" } }} />;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      {items.map((item) => (
        <Tabs.Screen key={item.name} name={item.name} options={{ title: item.label }} />
      ))}
    </Tabs>
  );
}
