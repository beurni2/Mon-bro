// Espace Pro's five tabs (spec §18; ux §01), entered from Moi and open only to a signed-in account.
// Leaving the mode goes back to the buyer's place in Moi, and Espace Pro's screens leave the stack.
import { Redirect, Tabs } from "expo-router";

import { proTabs } from "../../src/nav/tabs.ts";
import { useSession } from "../../src/session/SessionProvider.tsx";
import { makeTabBar } from "../../src/ui/TabBar.tsx";

const items = proTabs();
const TabBar = makeTabBar(items);

export default function ProTabs() {
  const { session } = useSession();
  if (session.status === "loading") return null;
  if (session.status !== "signedIn") return <Redirect href="/connexion" />;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      {items.map((item) => (
        <Tabs.Screen key={item.name} name={item.name} options={{ title: item.label }} />
      ))}
    </Tabs>
  );
}
